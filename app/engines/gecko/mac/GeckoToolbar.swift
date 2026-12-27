// Firefox's own controls for a page Margin hosts, for the page toolbar's buttons (ui/behaviors/toolbar.ts), through
// Accessibility as Chrome's and Edge's (ChromiumToolbar.swift): AXPress on its own buttons and menu items. Read on macOS 27.3
// with Firefox Developer Edition 163, 2026-12-26:
// - its buttons have names of their own there, the same in every language (AXDOMIdentifier): an add-on's is `<widget>-BAP`,
//   in the toolbar (`nav-bar`) where it's pinned, else in the panel of the Extensions button, which is in the same window's tree;
// - it builds that tree only once an app asks for its application's role, and keeps it until it quits: asked for here, as one of
//   these buttons is pressed, never before;
// - what a site may do is in its Page Info window (⌘I), its settings and its extensions in tabs, which its copy puts in a
//   window over the page (extension/background/hosted.ts `ownPage`).

import AppKit
import ApplicationServices

nonisolated struct GeckoTools: PageBrowserTools {
    private static let ax = GeckoToolbarAX()

    func extensions(copy: String, pid: pid_t) -> [BrowserExtension]? { GeckoExtensions.enabled(pid: pid) }
    func press(_ its: BrowserExtension?, of all: [BrowserExtension], pid: pid_t, window: Int) async -> Int? { await Self.ax.open(its?.id, pid: pid, window: window) }
    func open(_ tool: SafariTool, pid: pid_t, window: Int) async -> Bool? {
        switch tool {
        case .permissions: return await Self.ax.site(pid: pid, window: window)
        case .settings: return await Self.ax.extensions(pid: pid, window: window)
        case .inspector: return await Self.ax.open(.inspector, pid: pid, window: window)
        case .console: return await Self.ax.open(.console, pid: pid, window: window)
        default: return nil
        }
    }
}

nonisolated final class GeckoToolbarAX: BrowserToolbarAX, @unchecked Sendable {
    private func id(_ e: AXUIElement) -> String { str(e, "AXDOMIdentifier") }
    private func under(_ e: AXUIElement, _ name: String, deep: Int) -> AXUIElement? { find(under: e, deep: deep) { e, _ in self.id(e) == name }.first }
    // (Its role asked for: see above.)
    private func awake(_ pid: pid_t) -> AXUIElement {
        let app = app(pid)
        _ = role(app)
        return app
    }
    private func until<T>(_ seconds: Double, _ get: () -> T?) -> T? {
        let t0 = Date()
        while true {
            if let its = get() { return its }
            guard Date().timeIntervalSince(t0) < seconds else { return nil }
            usleep(12_000)
        }
    }

    /// The add-on pressed: its own button in that window's toolbar where it's pinned, else its row in the Extensions button's
    /// panel (no `its`: that panel alone). That panel's window (0: none, or not seen); nil: no such button.
    func open(_ its: String?, pid: pid_t, window: Int) async -> Int? {
        let button = its.map { GeckoExtensions.widget($0) + "-BAP" }
        return await act { [self] in
            let app = awake(pid)
            // (A window just made: its toolbar is there a little after it.)
            guard let (main, bar) = until(1, { () -> (AXUIElement, AXUIElement)? in
                guard let w = front(app, { $0 == window }) ?? windows(app).first(where: { number($0) == window }), let main = under(w, "main-window", deep: 1) else { return nil }
                return under(main, "nav-bar", deep: 1).flatMap { kids($0).isEmpty ? nil : (main, $0) }
            }) else { return nil }
            if let button, let own = under(bar, button, deep: 3) { return press(own) ? 0 : nil }
            let there = Set(Self.onScreen(pid).map(\.number))
            guard let all = under(bar, "unified-extensions-button", deep: 3), press(all) else { return nil }
            let row = until(1) { () -> AXUIElement? in
                guard let panel = under(main, "unified-extensions-panel", deep: 1) else { return nil }
                return button == nil ? panel : under(panel, button!, deep: 5)
            }
            let menu = Self.onScreen(pid).first { !there.contains($0.number) && $0.bounds.width >= 80 && $0.bounds.height >= 40 }?.number ?? 0
            // (Not in it: the panel stays, for the person to pick from.)
            if button != nil, let row { _ = press(row) }
            return menu
        }
    }

    /// The developer tools, by its menu (⌥⌘I); its console is a tab of theirs.
    func open(_ tool: Tool, pid: pid_t, window: Int) async -> Bool {
        await act { [self] in
            let app = tool == .console ? awake(pid) : app(pid)
            // (They're a page of Firefox's own, below the site's in its tab.)
            func console() -> AXUIElement? {
                front(app) { $0 == window }.flatMap { under($0, "tabbrowser-tabpanels", deep: 3) }
                    .flatMap { find(under: $0, deep: 3) { e, _ in self.id(e).hasSuffix("-devtools-toolbox") }.first }
                    .flatMap { kids($0).first { role($0) == "AXWebArea" } }.flatMap { under($0, "toolbox-tab-webconsole", deep: 6) }
            }
            ahead(app, window)
            if tool == .console, let tab = console() { return press(tab) } // (there already)
            guard let item = menuItem(app, key: "I", .option), press(item) else { return false }
            if tool == .console, let tab = until(3, console) { _ = press(tab) }
            return true
        } ?? false
    }

    /// Its list of extensions, by its menu: ⇧⌘A, or ⇧⌘E since Firefox 163.
    func extensions(pid: pid_t, window: Int) async -> Bool {
        await act { [self] in
            let app = app(pid)
            // (In the Tools menu, which Page Info's key tells from the others.)
            guard let info = menuItem(app, key: "I", []), let tools = element(info, kAXParentAttribute) else { return nil }
            ahead(app, window)
            return kids(tools).first { ["A", "E"].contains(str($0, kAXMenuItemCmdCharAttribute)) && attr($0, kAXMenuItemCmdModifiersAttribute) as? Int == Int(AXMenuItemModifiers.shift.rawValue) }.map(press)
        } ?? false
    }

    /// What the site may do: Page Info at its Permissions, over the page, until another window of its browser's has the
    /// keys.
    func site(pid: pid_t, window page: Int) async -> Bool {
        let window = await act { [self] () -> Int? in
            let app = awake(pid), there = Set(Self.onScreen(pid).map(\.number))
            ahead(app, page)
            guard let info = menuItem(app, key: "I", []), press(info) else { return nil }
            guard let w = until(2, { () -> AXUIElement? in
                // (Open already: that one comes in front.)
                element(app, kAXFocusedWindowAttribute).flatMap { w in under(w, "permTab", deep: 4) != nil ? w : nil }
            }), let n = number(w) else { return nil }
            let all = Self.onScreen(pid)
            if !there.contains(n), let over = all.first(where: { $0.number == page })?.bounds, let now = all.first(where: { $0.number == n })?.bounds {
                var at = CGPoint(x: (over.midX - now.width / 2).rounded(), y: (over.minY + max(24, (over.height - now.height) / 3)).rounded())
                if let v = AXValueCreate(.cgPoint, &at) { AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, v) }
            }
            if let tab = under(w, "permTab", deep: 4) { _ = press(tab) }
            return n
        }
        guard let window else { return false }
        Task.detached { [self] in await goes(window, pid) }
        return true
    }
    // (Behind its page it would be there for good, unseen.)
    private func goes(_ window: Int, _ pid: pid_t) async {
        while true {
            try? await Task.sleep(nanoseconds: 500_000_000)
            let over = await act { [self] () -> Bool? in
                let app = app(pid)
                guard let now = element(app, kAXFocusedWindowAttribute).flatMap(number) else { return kill(pid, 0) != 0 || !Self.onScreen(pid).contains { $0.number == window } }
                guard now != window else { return false }
                if let w = windows(app).first(where: { number($0) == window }), let close = element(w, kAXCloseButtonAttribute) { _ = press(close) }
                return true
            }
            if over != false { return }
        }
    }
}
