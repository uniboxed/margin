// Safari's menus through Accessibility (the permission Margin asks for at launch): a profile's new window, pressed
// from File › New Window › "New <name> Window" (ShellProfiles.swift openProfileWindow, for a hosted Safari window of a
// profile whose copy isn't running), and View › Tab Layout switched away and back (SafariBare.swift). Every call is made
// on one queue, never the main thread: Safari answers on its own main thread, which a page's layout can keep busy.
// Titles are compared and dropped: never logged, never written. Refuses under MARGIN_APP_TESTS (no test reads the real
// Safari).

import AppKit
import ApplicationServices
import os

final class SafariAX: @unchecked Sendable {
    private nonisolated static let deferred = OSAllocatedUnfairLock(initialState: false)
    nonisolated static func deferCheck(_ value: Bool) { deferred.withLock { $0 = value } }
    nonisolated static var mayCheck: Bool { !PrivateCalls.inTests && !deferred.withLock { $0 } }
    nonisolated static var trusted: Bool { mayCheck && AXIsProcessTrusted() }

    /// A partial grant can cover the browser without covering the other apps or Mission Control.
    static var accessState: String {
        guard trusted else { return "off" }
        if #available(macOS 27.3, *) {
            let all = [kAXTrustedCheckOptionTargetBundleIdentifier as String: kAXTrustedCheckTargetAllApplications]
            if !AXIsProcessTrustedWithOptions(all as CFDictionary) { return "some" }
        }
        return "on"
    }

    /// Asks macOS to show its Accessibility prompt (the person grants it in System Settings); its answer said. Once a
    /// run, as Shell is made. From 27.3 Accessibility is granted per target app, asked for all applications here (the
    /// hosted apps and Safari being any app). On 27.3 the prompt shows only for an app with Apple's
    /// com.apple.developer.assistive-technology entitlement, which Margin doesn't have: any other ask, this one or a
    /// first read of another app's window, is recorded as "recently denied" and nothing is shown (2026-12-17). There
    /// Privacy & Security › Accessibility lists only such apps; Margin is turned on by hand under its System & App
    /// Protection Override: for every app, or for Safari, each app it's to host and WindowManager (whose Mission Control
    /// makes Margin's own Desktop: DesktopCalls.swift asks for that one, and without it there's no Desktop of its own).
    static func askOnce() {
        guard mayCheck, !asked else { return }
        asked = true
        var options: [String: Any] = ["AXTrustedCheckOptionPrompt": true]
        if #available(macOS 27.3, *) {
            options[kAXTrustedCheckOptionTargetBundleIdentifier as String] = kAXTrustedCheckTargetAllApplications
        }
        let trusted = AXIsProcessTrustedWithOptions(options as CFDictionary)
        Diagnostics.note(trusted ? "Accessibility: on" : "Accessibility: not granted: the system's prompt asked")
    }
    nonisolated(unsafe) private static var asked = false

    private let queue = DispatchQueue(label: "margin.ax", qos: .userInitiated)

    /// Safari's File › New Window › "New <name> Window" pressed (the menu Safari has for each profile), on the
    /// Accessibility queue. `done(true)` on the main thread once pressed; false if the item isn't there.
    func newWindow(pid: pid_t, profileName: String, done: @escaping @MainActor (Bool) -> Void) {
        guard Self.trusted else { DispatchQueue.main.async { MainActor.assumeIsolated { done(false) } }; return }
        queue.async {
            func attr(_ e: AXUIElement, _ a: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil }
            func kids(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
            func title(_ e: AXUIElement) -> String { (attr(e, kAXTitleAttribute) as? String) ?? "" }
            let app = axApp(pid)
            AXUIElementSetMessagingTimeout(app, 1)
            var pressed = false
            if let bar = attr(app, kAXMenuBarAttribute) {
                // (The menu's names are English in an English Safari; the File menu is the second in any language.)
                let menus = kids(bar as! AXUIElement)
                let file = menus.first { title($0) == "File" } ?? (menus.count > 1 ? menus[1] : nil)
                let items = file.map { kids($0).flatMap(kids) } ?? []
                let want = "New \(profileName) Window"
                let sub = items.flatMap { kids($0).flatMap(kids) }
                if let item = (sub + items).first(where: { title($0) == want }) {
                    pressed = AXUIElementPerformAction(item, kAXPressAction as CFString) == .success
                }
            }
            DispatchQueue.main.async { MainActor.assumeIsolated { done(pressed) } }
        }
    }

    // ---- Safari's toolbars made again (SafariBare.swift) ----
    // View › Tab Layout (its items known by their identifiers in any language: TabBarStyleCompact, …Separate, …Vertical)
    // switched to another layout and back: Safari makes every window's toolbar again from its saved configuration (the
    // launch arguments' hidden one). The menu is never opened. The layout the person had (SafariBare `layout`) is pressed
    // back straight after, again if that press isn't taken (three times at most).

    /// Whether they were made again with the person's layout back, and what was done or why not (the log's).
    func rebuildToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void) {
        guard Self.trusted else { return done(false, "Accessibility isn't on") }
        queue.async {
            let (ok, said) = self.layoutAway(pid).flatMap { self.layoutBack($0) }
            DispatchQueue.main.async { MainActor.assumeIsolated { done(ok, said) } }
        }
    }

    /// The other Tab Layout alone, whose toolbar isn't hidden (SafariBare `lent`), until `hideToolbars`: whether it was
    /// pressed, and what was done or why not. (An extension opens only from its button there: HostSafari `overToolbar`.)
    func showToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void) {
        guard Self.trusted else { return done(false, "Accessibility isn't on") }
        queue.async {
            var ok = false, said = ""
            switch self.layoutAway(pid) {
            case .away(let l): (self.lent, ok, said) = (l, true, "Tab Layout \(l.start) → \(l.other)")
            case .not(let why): said = why
            }
            DispatchQueue.main.async { MainActor.assumeIsolated { done(ok, said) } }
        }
    }
    func hideToolbars(done: @escaping @MainActor (Bool, String) -> Void) {
        queue.async {
            let (ok, said) = self.lent.map { self.layoutBack($0) } ?? (false, "no toolbar was shown")
            if ok { self.lent = nil }
            DispatchQueue.main.async { MainActor.assumeIsolated { done(ok, said) } }
        }
    }

    private struct Layouts { let pid: pid_t, start: String, other: String, back: AXUIElement }
    private enum Away {
        case away(Layouts), not(String)
        func flatMap(_ f: (Layouts) -> (Bool, String)) -> (Bool, String) {
            switch self { case .away(let l): return f(l); case .not(let why): return (false, why) }
        }
    }
    private var lent: Layouts? // (on its queue)

    private func layoutAway(_ pid: pid_t) -> Away {
        func attr(_ e: AXUIElement, _ a: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil }
        func kids(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
        let app = axApp(pid)
        // (Each press waits for Safari's main thread, which makes every window's toolbar again in it.)
        AXUIElementSetMessagingTimeout(app, 3)
        guard let barValue = attr(app, kAXMenuBarAttribute), CFGetTypeID(barValue) == AXUIElementGetTypeID() else { return .not("its menu bar didn't read") }
        var layouts: [String: AXUIElement] = [:]
        search: for top in kids(barValue as! AXUIElement) {
            for menu in kids(top) {
                for item in kids(menu) where attr(item, "AXIdentifier") as? String == "TabBarStyle" {
                    for sub in kids(item) { for i in kids(sub) { if let id = attr(i, "AXIdentifier") as? String, id.hasPrefix("TabBarStyle") { layouts[id] = i } } }
                    break search
                }
            }
        }
        func name(_ id: String) -> String { String(id.dropFirst("TabBarStyle".count)) }
        let marked = layouts.first(where: { (attr($0.value, "AXMenuItemMarkChar") as? String).map { !$0.isEmpty } == true })?.key
        guard let start = SafariBare.layout(marked: marked.map(name), there: layouts.keys.map(name)).map({ "TabBarStyle" + $0 }) else {
            return .not(layouts.isEmpty ? "View › Tab Layout not found" : "no Tab Layout marked")
        }
        let other = start == "TabBarStyleCompact" ? "TabBarStyleSeparate" : "TabBarStyleCompact"
        guard let away = layouts[other], let back = layouts[start] else { return .not("Tab Layout's \(name(other)) not found") }
        SafariBare.noteLayout()
        guard AXUIElementPerformAction(away, kAXPressAction as CFString) == .success else { return .not("Tab Layout's \(name(other)) didn't press") }
        return .away(Layouts(pid: pid, start: name(start), other: name(other), back: back))
    }
    private func hasToolbar(_ pid: pid_t) -> Bool {
        func list(_ e: AXUIElement, _ a: String) -> [AXUIElement]? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v as? [AXUIElement] : nil }
        let app = axApp(pid)
        AXUIElementSetMessagingTimeout(app, 3)
        guard let windows = list(app, kAXWindowsAttribute), !windows.isEmpty else { return true } // (none to tell by: pressed again)
        return windows.contains { w in
            (list(w, kAXChildrenAttribute) ?? []).contains { var v: AnyObject?; return AXUIElementCopyAttributeValue($0, kAXRoleAttribute as CFString, &v) == .success && v as? String == "AXToolbar" }
        }
    }
    private func layoutBack(_ l: Layouts) -> (Bool, String) {
        // (The mark isn't kept up to date until the menu is shown: each press's own answer says it was taken.)
        for tries in 1...3 {
            if AXUIElementPerformAction(l.back, kAXPressAction as CFString) == .success {
                SafariBare.layoutIsBack()
                return (true, "Tab Layout \(l.start) → \(l.other) → \(l.start)\(tries > 1 ? " (pressed back \(tries) times)" : "")")
            }
            usleep(100_000)
            // (No answer, and taken all the same: pressed twice in a row, Safari leaves a row of tabs in its windows for good,
            // the pages 38 pt lower, 2026-12-26. Taken, no window has a toolbar any longer.)
            if !hasToolbar(l.pid) { SafariBare.layoutIsBack(); return (true, "Tab Layout \(l.start) → \(l.other) → \(l.start) (taken without an answer)") }
        }
        return (false, "the person's Tab Layout (\(l.start)) not pressed back: left at \(l.other)")
    }
}
