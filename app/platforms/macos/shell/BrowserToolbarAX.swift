// What Margin reads and presses of a browser's own toolbar, windows and menus for a page it hosts (Chrome's and Edge's:
// app/engines/chromium/mac/ChromiumToolbar.swift, Firefox's: app/engines/gecko/mac/GeckoToolbar.swift), through
// Accessibility: AXPress on the browser's own buttons, never a click, a key or a look into the page.

import AppKit
import ApplicationServices

/// An extension with a button in its browser.
nonisolated struct BrowserExtension: Equatable, Sendable {
    let id: String // `chrome-extension:<its id>`, `moz-extension:<its id>`
    let name: String // as the browser's own menu calls it
    let waits: Double // how long after a press something of it may take to come up (HostEngine `overBrowserToolbar`)
}

/// What a page's browser does for the page toolbar's buttons, one other than Safari (MarginWindowController `browserTool`).
nonisolated protocol PageBrowserTools: Sendable {
    /// Its extensions with a button, in the profile the page is in (`copy`: the id Margin's own there goes by). Nil: not readable.
    func extensions(copy: String, pid: pid_t) -> [BrowserExtension]?
    /// One of them pressed in that window's toolbar (nil: the menu they're in), of `all`: that menu's window, 0 for none; nil: no
    /// such button.
    func press(_ its: BrowserExtension?, of all: [BrowserExtension], pid: pid_t, window: Int) async -> Int?
    /// Whether it opens the person's last windows again, into the first ordinary window made in a run: the page's, for its toolbar.
    func opensLast(copy: String) -> Bool
    /// Its own New Window, which opens them where they were.
    func newWindow(pid: pid_t, window: Int) async -> Bool
    /// A site's permissions, its extensions' page or the developer tools, of the page in that window. Nil: the page's copy opens
    /// it (`hostBrowserPage`).
    func open(_ tool: SafariTool, pid: pid_t, window: Int) async -> Bool?
}

nonisolated extension PageBrowserTools {
    func opensLast(copy: String) -> Bool { false }
    func newWindow(pid: pid_t, window: Int) async -> Bool { false }
}

nonisolated class BrowserToolbarAX: @unchecked Sendable {
    enum Tool: Equatable, Sendable { case inspector, console }

    let acts = DispatchQueue(label: "margin.host.browser.acts", qos: .userInteractive)

    func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }
    func element(_ e: AXUIElement, _ name: String) -> AXUIElement? {
        guard let v = attr(e, name), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        return (v as! AXUIElement)
    }
    func str(_ e: AXUIElement, _ name: String) -> String { (attr(e, name) as? String) ?? "" }
    func kids(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
    func role(_ e: AXUIElement) -> String { str(e, kAXRoleAttribute) }
    func name(_ e: AXUIElement) -> String { let t = str(e, kAXTitleAttribute); return t.isEmpty ? str(e, kAXDescriptionAttribute) : t }
    func press(_ e: AXUIElement) -> Bool { (attr(e, kAXEnabledAttribute) as? Bool) != false && AXUIElementPerformAction(e, kAXPressAction as CFString) == .success }
    func windows(_ app: AXUIElement) -> [AXUIElement] { (attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? [] }
    func number(_ e: AXUIElement) -> Int? {
        var n: CGWindowID = 0
        return windowNumber(e, &n) == .success && n > 0 ? Int(n) : nil
    }
    // The window with the keys, or the main one, when it's `wanted`. (The list of all of them is asked for only when it's
    // neither: just after a window came or went, Chrome waits 0.2 s for the window server before it gives that, 2026-12-26.)
    func front(_ app: AXUIElement, _ wanted: (Int) -> Bool) -> AXUIElement? {
        for name in [kAXFocusedWindowAttribute, kAXMainWindowAttribute] {
            if let w = element(app, name), let n = number(w), wanted(n) { return w }
        }
        return nil
    }
    // A menu's item is for the window in front of its browser's: this one brought there, where another is (a page over it).
    func ahead(_ app: AXUIElement, _ window: Int) {
        guard element(app, kAXMainWindowAttribute).flatMap(number) != window,
              let its = windows(app).first(where: { number($0) == window }) else { return }
        AXUIElementPerformAction(its, kAXRaiseAction as CFString)
        AXUIElementSetAttributeValue(its, kAXMainAttribute as CFString, kCFBooleanTrue)
        let t0 = Date()
        while Date().timeIntervalSince(t0) < 0.3, element(app, kAXMainWindowAttribute).flatMap(number) != window { usleep(10_000) }
    }
    // Its windows on screen, the front one first, as the window server has them: no wait for the browser.
    static func onScreen(_ pid: pid_t) -> [(number: Int, bounds: CGRect)] {
        (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap { w in
            guard (w[kCGWindowOwnerPID as String] as? Int).map(pid_t.init) == pid, let n = w[kCGWindowNumber as String] as? Int,
                  let b = (w[kCGWindowBounds as String] as? NSDictionary).flatMap({ CGRect(dictionaryRepresentation: $0) }) else { return nil }
            return (n, b)
        }
    }
    // Everything under it that `keep`s, the nearest first: never into the page (its own tree is large, and is only built when
    // it's asked for).
    func find(under root: AXUIElement, deep: Int, most: Int = 400, _ keep: (AXUIElement, String) -> Bool) -> [AXUIElement] {
        var level = kids(root), out: [AXUIElement] = [], seen = 0
        for _ in 0..<deep where !level.isEmpty {
            var next: [AXUIElement] = []
            for e in level {
                seen += 1
                guard seen <= most else { return out }
                let r = role(e)
                if keep(e, r) { out.append(e) } else if r != "AXWebArea" { next += kids(e) }
            }
            level = next
        }
        return out
    }
    func settingsMenu(_ pid: pid_t) async -> Bool {
        await act { [self] in
            let application = app(pid)
            guard let item = menuItem(application, key: ",", []) else { return false }
            return press(item)
        } ?? false
    }

    // An item of its menu bar's by its key, the same in every language.
    func menuItem(_ app: AXUIElement, key: String, _ modifiers: AXMenuItemModifiers) -> AXUIElement? {
        guard let bar = element(app, kAXMenuBarAttribute) else { return nil }
        let wanted = Int(modifiers.rawValue)
        return find(under: bar, deep: 6, most: 1500) { e, role in
            role == "AXMenuItem" && self.str(e, kAXMenuItemCmdCharAttribute) == key && self.attr(e, kAXMenuItemCmdModifiersAttribute) as? Int == wanted
        }.first
    }
    func app(_ pid: pid_t) -> AXUIElement {
        let app = axApp(pid)
        AXUIElementSetMessagingTimeout(app, 0.35)
        return app
    }

    /// On the acts' own queue: nil in the tests, and with no Accessibility.
    func act<T: Sendable>(_ work: @escaping @Sendable () -> T?) async -> T? {
        guard !PrivateCalls.inTests, SafariAX.trusted else { return nil }
        return await withCheckedContinuation { c in acts.async { c.resume(returning: work()) } }
    }
}
