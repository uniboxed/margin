// Chrome's and Edge's own controls for a page Margin hosts, for the page toolbar's buttons (ui/behaviors/toolbar.ts): their
// Extensions button and its menu, where an extension is opened, and the developer tools' menu items. Through Accessibility,
// as Safari's (SafariChrome.swift): AXPress on the browser's own buttons, never a click, a key or a look into the page.
// Read on macOS 27.3 with Playwright's Chrome for Testing 159, 2026-12-26:
// - a window's AXToolbar has its buttons, a group with the address field, and after it a group whose last pop-up button is
//   Extensions, whatever its language calls it;
// - its menu is a window of the browser's own, a button in it for each extension, called by the extension's name, and over a
//   site by what it may do there too (Chrome's "Reader, Ask on every visit. …", Edge 159's "Reader Allowed only when clicked").

import AppKit
import ApplicationServices

nonisolated final class ChromiumToolbarAX: @unchecked Sendable {
    enum Tool: Equatable, Sendable { case inspector, console }

    private let acts = DispatchQueue(label: "margin.host.chromium.acts", qos: .userInteractive)

    private func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }
    private func str(_ e: AXUIElement, _ name: String) -> String { (attr(e, name) as? String) ?? "" }
    private func kids(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
    private func role(_ e: AXUIElement) -> String { str(e, kAXRoleAttribute) }
    private func name(_ e: AXUIElement) -> String { let t = str(e, kAXTitleAttribute); return t.isEmpty ? str(e, kAXDescriptionAttribute) : t }
    private func press(_ e: AXUIElement) -> Bool { (attr(e, kAXEnabledAttribute) as? Bool) != false && AXUIElementPerformAction(e, kAXPressAction as CFString) == .success }
    private func windows(_ app: AXUIElement) -> [AXUIElement] { (attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? [] }
    private func number(_ e: AXUIElement) -> Int? {
        var n: CGWindowID = 0
        return windowNumber(e, &n) == .success && n > 0 ? Int(n) : nil
    }
    // Everything under it that `keep`s, the nearest first: never into the page (its own tree is large, and is only built when
    // it's asked for).
    private func find(under root: AXUIElement, deep: Int, most: Int = 400, _ keep: (AXUIElement, String) -> Bool) -> [AXUIElement] {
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
    private func extensionsButton(_ window: AXUIElement) -> AXUIElement? {
        guard let bar = find(under: window, deep: 10, { $1 == "AXToolbar" }).first else { return nil }
        let parts = kids(bar)
        guard let address = parts.firstIndex(where: { role($0) == "AXGroup" && !find(under: $0, deep: 4) { $1 == "AXTextField" }.isEmpty }),
              let group = parts[(address + 1)...].first(where: { role($0) == "AXGroup" }) else { return nil }
        return kids(group).last { role($0) == "AXPopUpButton" }
    }

    /// Whether a button of the menu's is the extension's called `its`: its name, alone or with more after a space or a mark of
    /// any script's, and not another's of `all` whose longer name begins like it ("Reader" and "Reader Plus").
    static func calls(_ label: String, _ its: String, of all: [String] = []) -> Bool {
        func begins(_ name: String) -> Bool { !name.isEmpty && label.hasPrefix(name) && label.dropFirst(name.count).first.map { $0.isPunctuation || $0.isWhitespace } ?? true }
        return begins(its) && !all.contains { $0.count > its.count && begins($0) }
    }

    /// The browser's Extensions menu opened from that window's toolbar, and in it the extension called `its` (nil: the menu
    /// alone; `all`: every one there is). One it can't tell for sure (none of that name, or two): the menu stays, for the person to pick from. The menu's
    /// window (0: not seen); nil: no such button.
    func open(_ its: String?, of all: [String] = [], pid: pid_t, window: Int) async -> Int? {
        guard !PrivateCalls.inTests, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            acts.async { [self] in
                let app = AXUIElementCreateApplication(pid), t0 = Date()
                AXUIElementSetMessagingTimeout(app, 0.35)
                var button: AXUIElement?
                while button == nil, Date().timeIntervalSince(t0) < 1 { // (a window just made)
                    button = windows(app).first { number($0) == window }.flatMap { extensionsButton($0) }
                    if button == nil { usleep(15_000) }
                }
                let there = Set(windows(app).compactMap { number($0) })
                guard let button, press(button) else { return c.resume(returning: nil) }
                let t1 = Date()
                var menu = 0
                while Date().timeIntervalSince(t1) < 1 {
                    let new = windows(app).filter { w in number(w).map { !there.contains($0) } ?? false }
                    menu = new.first.flatMap(number) ?? menu
                    guard let its else { if menu != 0 { break }; usleep(20_000); continue }
                    let rows = new.flatMap { find(under: $0, deep: 14) { r, role in role == "AXButton" && Self.calls(self.name(r), its, of: all) } }
                    if rows.count == 1 { _ = press(rows[0]); break }
                    if rows.count > 1 { break }
                    usleep(20_000)
                }
                c.resume(returning: menu)
            }
        }
    }

    /// The developer tools, by the browser's own menu: found by their keys (⌥⌘I, ⌥⌘J), the same in every language.
    func open(_ tool: Tool, pid: pid_t) async -> Bool {
        guard !PrivateCalls.inTests, AXIsProcessTrusted() else { return false }
        let key = tool == .inspector ? "I" : "J"
        return await withCheckedContinuation { c in
            acts.async { [self] in
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 0.35)
                guard let value = attr(app, kAXMenuBarAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() else { return c.resume(returning: false) }
                let option = Int(AXMenuItemModifiers.option.rawValue)
                let item = find(under: value as! AXUIElement, deep: 6, most: 1500) { e, role in
                    role == "AXMenuItem" && self.str(e, kAXMenuItemCmdCharAttribute) == key && self.attr(e, kAXMenuItemCmdModifiersAttribute) as? Int == option
                }.first
                c.resume(returning: item.map(press) ?? false)
            }
        }
    }
}
