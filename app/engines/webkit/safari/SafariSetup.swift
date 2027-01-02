// Safari's own settings that suit Margin (app/shared/ui/browsers/needs.ts EXTRAS), asked for in Set Up once pages can open: its
// Compact tabs, and Margin for its new windows and tabs. Read as Safari has them saved where macOS lets Margin (Full Disk
// Access), else as last set or seen here. Set as the person presses the step's button, with the same controls of Safari's they
// would use, by Accessibility. Where that doesn't work Safari's settings stay in front, and the step says what to press
// (`byHand`).

import AppKit
import ApplicationServices

nonisolated enum SafariSetup {
    enum Wish: String, CaseIterable, Sendable {
        case compact, newTabs
        var key: String { "setup." + rawValue }
        // Its pane of Safari's settings, by its place among them (their names are in the person's language).
        var pane: Int { self == .newTabs ? 0 : 1 }
    }

    static func has(_ wish: Wish) -> Bool {
        SafariBare.saved().map { has(wish, saved: $0) } ?? UserDefaults.standard.bool(forKey: wish.key)
    }
    static func has(_ wish: Wish, saved: (String) -> Any?) -> Bool {
        switch wish {
        case .compact:
            if let style = saved(SafariBare.layoutKeys[0]) as? NSNumber { return style.intValue == SafariBare.layoutNames.firstIndex(of: "Compact") }
            return (saved(SafariBare.layoutKeys[1]) as? NSNumber)?.boolValue == false // (27.0 has only this one)
        case .newTabs: return pages.allSatisfy { ((saved($0) as? [String: Any])?["DefaultProfile"] as? String)?.hasPrefix(marginExtensionIdentifier) == true }
        }
    }
    // The extension whose page a new tab and a new window open, by profile (27.3).
    static let pages = ["IdentifierOfExtensionWithOverridePageForNewTabs", "IdentifierOfExtensionWithOverridePageForNewWindows"]

    @MainActor static var turn = 0 // the press that's being done now
    static func note(_ wish: Wish, _ on: Bool = true) { UserDefaults.standard.set(on, forKey: wish.key) }

    // A copy of Margin's in Safari saw its own page open for a new tab or window nobody opened it for (extension's
    // `reportEvent`): each says one of the two, and Safari's question sets both.
    static let seenPages = ["marginNewTabPage", "marginNewWindowPage"]
}

// Those controls, in Safari's settings window: its panes' buttons are all its bar has. The panes and menus are known by their
// place and their identifiers, never by names in the person's language; Margin's own name is the same in all of them.
nonisolated final class SafariSetupAX: BrowserToolbarAX, @unchecked Sendable {
    // Whether that window is there.
    func isOpen(_ pid: pid_t) async -> Bool { await act { [self] in settings(of(pid)) != nil } ?? false }
    // Its pane shown and the wish set there, if it isn't already: "" once it is, else what was in the way (the log's).
    func sets(_ wish: SafariSetup.Wish, _ pid: pid_t) async -> String {
        await act { [self] in
            let app = of(pid)
            return switch wish {
            case .compact: compact(app)
            case .newTabs: pages(app)
            }
        } ?? "no Accessibility"
    }
    // Whether it's set, as its pane says it while it's shown (nil: another pane, or none).
    func reads(_ wish: SafariSetup.Wish, _ pid: pid_t) async -> Bool? {
        await act { [self] in
            guard let its = settings(of(pid)) else { return nil }
            switch wish {
            case .compact: return layout(its.window, of(pid)).flatMap(isOn)
            case .newTabs:
                let menus = Self.menus.compactMap { menu($0, its.window) }
                return menus.count == Self.menus.count ? menus.allSatisfy(isMargin) : nil
            }
        } ?? nil
    }
    func closes(_ pid: pid_t) async {
        _ = await act { [self] in settings(of(pid)).flatMap { element($0.window, kAXCloseButtonAttribute) }.map(press) }
    }

    private func of(_ pid: pid_t) -> AXUIElement {
        let app = app(pid)
        AXUIElementSetMessagingTimeout(app, 2)
        return app
    }
    private func settings(_ app: AXUIElement) -> (window: AXUIElement, panes: [AXUIElement])? {
        for w in windows(app) where !str(w, "AXIdentifier").hasPrefix("SafariWindow") {
            let panes = kids(w).first { role($0) == "AXToolbar" }.map(kids)?.filter { role($0) == "AXButton" } ?? []
            if panes.count > 7 { return (w, panes) }
        }
        return nil
    }
    // Something in its pane, that pane pressed again while it isn't there: Safari may go back to another a moment after.
    private func shown(_ app: AXUIElement, _ pane: Int, _ find: (AXUIElement) -> AXUIElement?) -> AXUIElement? {
        for _ in 0..<4 {
            guard let its = settings(app), its.panes.indices.contains(pane) else { return nil }
            var found = find(its.window)
            if found == nil, press(its.panes[pane]) { _ = until(0.7) { found = settings(app).flatMap { find($0.window) }; return found != nil } }
            if let found { return found }
        }
        return nil
    }
    private func until(_ most: Double, _ met: () -> Bool) -> Bool {
        let t0 = ProcessInfo.processInfo.systemUptime
        while ProcessInfo.processInfo.systemUptime - t0 < most {
            if met() { return true }
            usleep(50_000)
        }
        return met()
    }

    // General › "New windows open with" and "New tabs open with".
    private static let menus = ["NewWindowsPreferenceDropdownMenu", "NewTabsPreferenceDropdownMenu"]
    private func menu(_ id: String, _ window: AXUIElement) -> AXUIElement? {
        find(under: window, deep: 8) { e, role in role == "AXPopUpButton" && self.str(e, "AXIdentifier") == id }.first
    }
    private func isMargin(_ menu: AXUIElement) -> Bool { str(menu, kAXValueAttribute) == "Margin" }
    private func pages(_ app: AXUIElement) -> String {
        for id in Self.menus {
            guard let its = shown(app, SafariSetup.Wish.newTabs.pane, { self.menu(id, $0) }) else { return "\(id) not found" }
            if isMargin(its) { continue }
            guard press(its) else { return "\(id) didn't press" }
            var item: AXUIElement?
            guard until(1.5, { item = kids(its).flatMap(kids).first { name($0) == "Margin" }; return item != nil }), let item, press(item) else {
                // (Margin isn't one of them, turned off meanwhile: the menu left as it was.)
                AXUIElementPerformAction(its, kAXCancelAction as CFString)
                return "Margin isn't in \(id)"
            }
            guard until(1.5, { isMargin(its) }) else { return "\(id) didn't take Margin" }
        }
        return ""
    }

    // Tabs › Tab layout: Compact's picture, known by its identifier (`CompactTabBarLayoutCheckBox`, 27.0), else by the name the
    // same layout has in Safari's View menu (looked for only then: that's every item of every menu, and 27.0 hasn't this one).
    private func layout(_ window: AXUIElement, _ app: AXUIElement) -> AXUIElement? {
        func choice(_ its: (AXUIElement) -> Bool) -> AXUIElement? {
            find(under: window, deep: 10) { e, role in ["AXRadioButton", "AXButton", "AXCheckBox", "AXImage"].contains(role) && its(e) }.first
        }
        if let known = choice({ str($0, "AXIdentifier").contains("Compact") }) { return known }
        let word = element(app, kAXMenuBarAttribute).flatMap { bar in
            find(under: bar, deep: 6, most: 1500) { e, role in role == "AXMenuItem" && self.str(e, "AXIdentifier") == "TabBarStyleCompact" }.first.map(name)
        }
        return word.flatMap { word in choice { name($0) == word } }
    }
    private func isOn(_ choice: AXUIElement) -> Bool? { (attr(choice, kAXValueAttribute) as? Int).map { $0 == 1 } ?? attr(choice, kAXSelectedAttribute) as? Bool }
    // (Already so: left alone. Its menu's item pressed twice in a row leaves a row of tabs in every window for good.)
    private func compact(_ app: AXUIElement) -> String {
        guard let its = shown(app, SafariSetup.Wish.compact.pane, { self.layout($0, app) }) else { return "Compact not found" }
        if isOn(its) == true { return "" }
        guard press(its) else { return "Compact didn't press" }
        guard until(1.5, { isOn(its) != false }) else { return "Compact pressed, and not on" }
        // (As it says now, its pane shown again if Safari left it meanwhile.)
        return shown(app, SafariSetup.Wish.compact.pane, { self.layout($0, app) }).flatMap(isOn) != false ? "" : "Compact off again"
    }
}
