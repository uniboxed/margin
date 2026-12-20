// Safari's menus through Accessibility (the permission Margin asks for at launch): a profile's new window, pressed
// from File › New Window › "New <name> Window" (ShellProfiles.swift openProfileWindow, for a hosted Safari window of a
// profile whose copy isn't running), and Safari's View › Show Sidebar item, read and pressed (ShellSafariSidebar.swift:
// Safari's sidebar kept hidden in the windows Margin hosts). Every call is made on one queue, never the main thread:
// Safari answers on its own main thread, which a page's layout can keep busy. Titles are compared and dropped: never
// logged, never written. Refuses under MARGIN_APP_TESTS (no test reads the real Safari).

import AppKit
import ApplicationServices

final class SafariAX: @unchecked Sendable {
    static var trusted: Bool { !PrivateCalls.inTests && AXIsProcessTrusted() }

    /// Asks macOS to show its Accessibility prompt (the person grants it in System Settings); its answer said. Once a
    /// run, as Shell is made. From 27.3 Accessibility is granted per target app, asked for all applications here (the
    /// hosted apps and Safari being any app). On 27.3 the prompt shows only for an app with Apple's
    /// com.apple.developer.assistive-technology entitlement, which Margin doesn't have: any other ask, this one or a
    /// first read of another app's window, is recorded as "recently denied" and nothing is shown (2026-12-17). There
    /// Privacy & Security › Accessibility lists only such apps; Margin is turned on by hand under its System & App
    /// Protection Overrides.
    static func askOnce() {
        guard !PrivateCalls.inTests, !asked else { return }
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
            let app = AXUIElementCreateApplication(pid)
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

    // ---- Safari's own sidebar (ShellSafariSidebar.swift) ----
    // Its View › Show Sidebar item (⇧⌘L), known by its identifier in any language; its title flips while the sidebar
    // is open ("Hide Sidebar"). Read and pressed on the Accessibility queue, the menu never opened: the same as
    // the menu command, nothing shown moving.
    private var sidebarItem: (pid: pid_t, element: AXUIElement)?

    private func sidebarMenuItem(_ pid: pid_t) -> AXUIElement? {
        if let kept = sidebarItem, kept.pid == pid { return kept.element }
        func attr(_ e: AXUIElement, _ a: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.5)
        guard let barValue = attr(app, kAXMenuBarAttribute), CFGetTypeID(barValue) == AXUIElementGetTypeID() else { return nil }
        let bar = barValue as! AXUIElement
        for top in (attr(bar, kAXChildrenAttribute) as? [AXUIElement]) ?? [] {
            for menu in (attr(top, kAXChildrenAttribute) as? [AXUIElement]) ?? [] {
                for item in (attr(menu, kAXChildrenAttribute) as? [AXUIElement]) ?? [] where attr(item, "AXIdentifier") as? String == "ShowSidebar" {
                    sidebarItem = (pid, item)
                    return item
                }
            }
        }
        return nil
    }

    /// The Show Sidebar item's title now (nil: not found, or not trusted).
    func sidebarMenuTitle(pid: pid_t, done: @escaping @MainActor (String?) -> Void) {
        guard Self.trusted else { return done(nil) }
        queue.async { [self] in
            var title: String?
            if let item = sidebarMenuItem(pid) {
                var v: AnyObject?
                if AXUIElementCopyAttributeValue(item, kAXTitleAttribute as CFString, &v) == .success { title = v as? String } else { sidebarItem = nil }
            }
            DispatchQueue.main.async { MainActor.assumeIsolated { done(title) } }
        }
    }

    // ---- Safari's toolbars made again (SafariBare.swift) ----
    // View › Tab Layout (its items known by their identifiers in any language: TabBarStyleCompact, …Separate, …Vertical,
    // the one in use marked) switched to another layout and back: Safari makes every window's toolbar again from its
    // saved configuration (the launch arguments' hidden one). The menu is never opened. The layout the person had (the one
    // marked) is pressed back straight after, again if that press isn't taken (three times at most).

    /// Whether they were made again with the person's layout back, and what was done or why not (the log's).
    func rebuildToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void) {
        guard Self.trusted else { return done(false, "Accessibility isn't on") }
        queue.async {
            func attr(_ e: AXUIElement, _ a: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil }
            func kids(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
            func finish(_ ok: Bool, _ said: String) { DispatchQueue.main.async { MainActor.assumeIsolated { done(ok, said) } } }
            let app = AXUIElementCreateApplication(pid)
            // (Each press waits for Safari's main thread, which makes every window's toolbar again in it.)
            AXUIElementSetMessagingTimeout(app, 3)
            guard let barValue = attr(app, kAXMenuBarAttribute), CFGetTypeID(barValue) == AXUIElementGetTypeID() else { return finish(false, "its menu bar didn't read") }
            var layouts: [String: AXUIElement] = [:]
            search: for top in kids(barValue as! AXUIElement) {
                for menu in kids(top) {
                    for item in kids(menu) where attr(item, "AXIdentifier") as? String == "TabBarStyle" {
                        for sub in kids(item) { for i in kids(sub) { if let id = attr(i, "AXIdentifier") as? String, id.hasPrefix("TabBarStyle") { layouts[id] = i } } }
                        break search
                    }
                }
            }
            func marked() -> String? {
                layouts.first { (attr($0.value, "AXMenuItemMarkChar") as? String).map { !$0.isEmpty } == true }?.key
            }
            func name(_ id: String?) -> String { id.map { String($0.dropFirst("TabBarStyle".count)) } ?? "none" }
            guard let start = marked() else { return finish(false, layouts.isEmpty ? "View › Tab Layout not found" : "no Tab Layout marked") }
            let other = start == "TabBarStyleCompact" ? "TabBarStyleSeparate" : "TabBarStyleCompact"
            guard let away = layouts[other], let back = layouts[start] else { return finish(false, "Tab Layout's \(name(other)) not found") }
            guard AXUIElementPerformAction(away, kAXPressAction as CFString) == .success else { return finish(false, "Tab Layout's \(name(other)) didn't press") }
            // (The mark isn't kept up to date until the menu is shown: each press's own answer says it was taken.)
            for tries in 1...3 {
                if AXUIElementPerformAction(back, kAXPressAction as CFString) == .success {
                    return finish(true, "Tab Layout \(name(start)) → \(name(other)) → \(name(start))\(tries > 1 ? " (pressed back \(tries) times)" : "")")
                }
                usleep(100_000)
            }
            finish(false, "the person's Tab Layout (\(name(start))) not pressed back: left at \(name(other))")
        }
    }

    /// The Show Sidebar item pressed (its title now its "Hide Sidebar": Safari's sidebar closes). False: not pressed.
    func pressSidebarMenu(pid: pid_t, done: @escaping @MainActor (Bool) -> Void) {
        guard Self.trusted else { return done(false) }
        queue.async { [self] in
            var pressed = false
            if let item = sidebarMenuItem(pid) {
                pressed = AXUIElementPerformAction(item, kAXPressAction as CFString) == .success
                if !pressed { sidebarItem = nil }
            }
            DispatchQueue.main.async { MainActor.assumeIsolated { done(pressed) } }
        }
    }
}
