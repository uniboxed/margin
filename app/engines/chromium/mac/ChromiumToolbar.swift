// Chrome's and Edge's own controls for a page Margin hosts, for the page toolbar's buttons (ui/behaviors/toolbar.ts): their
// Extensions button and its menu, where an extension is opened, and the developer tools' menu items. Through Accessibility,
// as Safari's (SafariChrome.swift): AXPress on the browser's own buttons, never a click, a key or a look into the page.
// Read on macOS 27.3 with Playwright's Chrome for Testing 159, 2026-12-26:
// - a window's AXToolbar has its buttons, a group with the address field, and after it a group whose last pop-up button is
//   Extensions, whatever its language calls it, and the others the extensions pinned there, each called by its name with what
//   it may do on the page on a line of its own;
// - Brave's has its Shields' and Rewards' buttons in the address field's group (Brave 1.101, 2026-12-27);
// - its menu is a window of the browser's own, a button in it for each extension, called by the extension's name, and over a
//   site by what it may do there too (Chrome's "Reader, Ask on every visit. …", Edge 159's "Reader Allowed only when clicked").

import AppKit
import ApplicationServices

/// Chrome's and Edge's: a site's settings and the extensions are pages of its own, which its copy opens.
nonisolated struct ChromiumTools: PageBrowserTools {
    let browser: ChromiumBrowser
    private static let ax = ChromiumToolbarAX()

    func extensions(copy: String, pid: pid_t) -> [BrowserExtension]? { ChromiumExtensions.enabled(browser, copy: copy) }
    func press(_ its: BrowserExtension?, of all: [BrowserExtension], pid: pid_t, window: Int) async -> Int? {
        if let its, its == ChromiumExtensions.shields { return await Self.ax.openInAddress(its.name, pid: pid, window: window) }
        return await Self.ax.open(its?.name, of: all.map(\.name), pid: pid, window: window)
    }
    func opensLast(copy: String) -> Bool { ChromiumExtensions.opensLast(browser, copy: copy) }
    func newWindow(pid: pid_t, window: Int) async -> Bool { await Self.ax.newWindow(pid: pid, window: window) }
    func open(_ tool: SafariTool, pid: pid_t, window: Int) async -> Bool? {
        switch tool {
        case .inspector: return await Self.ax.open(.inspector, pid: pid, window: window)
        case .console: return await Self.ax.open(.console, pid: pid, window: window)
        default: return nil
        }
    }
}

nonisolated final class ChromiumToolbarAX: BrowserToolbarAX, @unchecked Sendable {
    // A window by what's in the middle of it.
    private func windowSeen(_ app: AXUIElement, _ n: Int, _ at: CGRect) -> AXUIElement? {
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(app, Float(at.midX), Float(at.midY), &hit) == .success, let hit else { return nil }
        if number(hit) == n, role(hit) == "AXWindow" { return hit }
        return element(hit, kAXWindowAttribute).flatMap { number($0) == n ? $0 : nil }
    }
    // Straight down to it, it's in the first of the window's parts: the page's part and the tabs' aren't read on the way.
    // (Read in a window just made, those have the browser stand still 0.4 s for the window server, 2026-12-26.)
    private func toolbar(under e: AXUIElement, deep: Int = 10) -> AXUIElement? {
        for k in deep > 0 ? kids(e) : [] {
            switch role(k) {
            case "AXToolbar": return k
            case "AXGroup": if let its = toolbar(under: k, deep: deep - 1) { return its }
            default: break
            }
        }
        return nil
    }
    // A window by its number, one just made too.
    private func itsWindow(_ app: AXUIElement, _ n: Int, since t0: Date) -> AXUIElement? {
        front(app) { $0 == n } ?? (Date().timeIntervalSince(t0) > 0.1 ? windows(app).first { number($0) == n } : nil)
    }
    // The Extensions button, and before it the ones of the extensions the person pinned in the browser itself.
    private func extensionsButtons(_ window: AXUIElement) -> (menu: AXUIElement, pinned: [AXUIElement])? {
        guard let bar = toolbar(under: window) else { return nil }
        let parts = kids(bar)
        guard let address = parts.firstIndex(where: { role($0) == "AXGroup" && !find(under: $0, deep: 4) { $1 == "AXTextField" }.isEmpty }),
              let group = parts[(address + 1)...].first(where: { role($0) == "AXGroup" }) else { return nil }
        let buttons = kids(group).filter { role($0) == "AXPopUpButton" }
        return buttons.last.map { ($0, Array(buttons.dropLast())) }
    }

    /// Whether a button of the menu's is the extension's called `its`: its name, alone or with more after a space or a mark of
    /// any script's, and not another's of `all` whose longer name begins like it ("Reader" and "Reader Plus").
    static func calls(_ label: String, _ its: String, of all: [String] = []) -> Bool {
        func begins(_ name: String) -> Bool { !name.isEmpty && label.hasPrefix(name) && label.dropFirst(name.count).first.map { $0.isPunctuation || $0.isWhitespace } ?? true }
        return begins(its) && !all.contains { $0.count > its.count && begins($0) }
    }

    /// The extension called `its` pressed: its own button in that window's toolbar where it's pinned, else its row in the
    /// browser's Extensions menu, opened from there (nil: the menu alone; `all`: every one there is). One it can't tell for sure (none of that name, or two): the menu stays, for the person to pick from. The menu's
    /// window (0: none, or not seen); nil: no such button.
    func open(_ its: String?, of all: [String] = [], pid: pid_t, window: Int) async -> Int? {
        await act { [self] in
            let app = app(pid), t0 = Date()
            var buttons: (menu: AXUIElement, pinned: [AXUIElement])?
            while buttons == nil, Date().timeIntervalSince(t0) < 1 { // (a window just made)
                buttons = itsWindow(app, window, since: t0).flatMap { extensionsButtons($0) }
                if buttons == nil { usleep(15_000) }
            }
            if let its, let own = buttons?.pinned.filter({ Self.calls(self.name($0), its, of: all) }), own.count == 1, press(own[0]) { return 0 }
            let there = Set(Self.onScreen(pid).map(\.number))
            guard let button = buttons?.menu, press(button) else { return nil }
            let t1 = Date()
            var menu = 0, again = 2, seen = 0, pressed = t1
            while Date().timeIntervalSince(t1) < 1 {
                let fresh = Self.onScreen(pid).filter { !there.contains($0.number) && $0.bounds.width >= 80 && $0.bounds.height >= 40 }
                // (There, and shut before its row was read: the keys went elsewhere just then, right after a window was made.
                // The browser takes no press of the button in the 0.1 s after. Or gone before it was even seen: it's there
                // within 0.03 s otherwise.)
                if fresh.isEmpty, again > 0, menu != 0 || Date().timeIntervalSince(pressed) > 0.2 {
                    if menu != 0 { usleep(120_000) }
                    (menu, again) = (0, again - 1)
                    _ = press(button)
                    pressed = Date()
                    continue
                }
                menu = fresh.first?.number ?? menu
                // (The menu itself wanted: once it has stayed.)
                guard let its else { seen = fresh.isEmpty ? 0 : seen + 1; if seen > 3 { break }; usleep(20_000); continue }
                let new = fresh.first.flatMap { windowSeen(app, $0.number, $0.bounds) }.map { [$0] } ?? (Date().timeIntervalSince(t1) > 0.3 ? windows(app).filter { w in number(w).map { !there.contains($0) } ?? false } : [])
                let rows = new.flatMap { find(under: $0, deep: 14) { r, role in role == "AXButton" && Self.calls(self.name(r), its, of: all) } }
                if rows.count == 1 { _ = press(rows[0]); break }
                if rows.count > 1 { break }
                usleep(20_000)
            }
            return menu
        }
    }

    /// The button called `its` in the address field pressed (Brave's Shields): 0, as for a pinned extension's; nil: not there.
    func openInAddress(_ its: String, pid: pid_t, window: Int) async -> Int? {
        await act { [self] in
            let app = app(pid), t0 = Date()
            while Date().timeIntervalSince(t0) < 1 { // (a window just made)
                if let bar = itsWindow(app, window, since: t0).flatMap({ toolbar(under: $0) }),
                   let button = kids(bar).filter({ role($0) == "AXGroup" }).lazy.flatMap({ [self] in find(under: $0, deep: 4) { $1 == "AXPopUpButton" && Self.calls(self.name($0), its) } }).first {
                    return press(button) ? 0 : nil
                }
                usleep(15_000)
            }
            return nil
        }
    }

    /// A new window, by its menu (⌘N).
    func newWindow(pid: pid_t, window: Int) async -> Bool {
        await act { [self] in
            let app = app(pid)
            ahead(app, window)
            return menuItem(app, key: "N", []).map(press)
        } ?? false
    }

    /// The developer tools, by the browser's own menu: found by their keys (⌥⌘I, ⌥⌘J), the same in every language.
    func open(_ tool: Tool, pid: pid_t, window: Int) async -> Bool {
        await act { [self] in
            let app = app(pid)
            ahead(app, window)
            return menuItem(app, key: tool == .inspector ? "I" : "J", .option).map(press)
        } ?? false
    }
}
