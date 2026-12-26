// Chrome's and Edge's own controls for a page Margin hosts, for the page toolbar's buttons (ui/behaviors/toolbar.ts): their
// Extensions button and its menu, where an extension is opened, and the developer tools' menu items. Through Accessibility,
// as Safari's (SafariChrome.swift): AXPress on the browser's own buttons, never a click, a key or a look into the page.
// Read on macOS 27.3 with Playwright's Chrome for Testing 159, 2026-12-26:
// - a window's AXToolbar has its buttons, a group with the address field, and after it a group whose last pop-up button is
//   Extensions, whatever its language calls it, and the others the extensions pinned there, each called by its name with what
//   it may do on the page on a line of its own;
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
    // The window with the keys, or the main one, when it's `wanted`. (The list of all of them is asked for only when it's
    // neither: just after a window came or went, the browser waits 0.2 s for the window server before it gives that, 2026-12-26.)
    private func front(_ app: AXUIElement, _ wanted: (Int) -> Bool) -> AXUIElement? {
        for name in [kAXFocusedWindowAttribute, kAXMainWindowAttribute] {
            guard let v = attr(app, name), CFGetTypeID(v) == AXUIElementGetTypeID(), case let w = v as! AXUIElement, let n = number(w), wanted(n) else { continue }
            return w
        }
        return nil
    }
    private func number(_ e: AXUIElement) -> Int? {
        var n: CGWindowID = 0
        return windowNumber(e, &n) == .success && n > 0 ? Int(n) : nil
    }
    // Its windows on screen, the front one first, as the window server has them: no wait for the browser.
    private static func onScreen(_ pid: pid_t) -> [(number: Int, bounds: CGRect)] {
        (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap { w in
            guard (w[kCGWindowOwnerPID as String] as? Int).map(pid_t.init) == pid, let n = w[kCGWindowNumber as String] as? Int,
                  let b = (w[kCGWindowBounds as String] as? NSDictionary).flatMap({ CGRect(dictionaryRepresentation: $0) }) else { return nil }
            return (n, b)
        }
    }
    // A window by what's in the middle of it.
    private func windowSeen(_ app: AXUIElement, _ n: Int, _ at: CGRect) -> AXUIElement? {
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(app, Float(at.midX), Float(at.midY), &hit) == .success, let hit else { return nil }
        if number(hit) == n, role(hit) == "AXWindow" { return hit }
        guard let v = attr(hit, kAXWindowAttribute), CFGetTypeID(v) == AXUIElementGetTypeID(), number(v as! AXUIElement) == n else { return nil }
        return (v as! AXUIElement)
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
        guard !PrivateCalls.inTests, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            acts.async { [self] in
                let app = AXUIElementCreateApplication(pid), t0 = Date()
                AXUIElementSetMessagingTimeout(app, 0.35)
                var buttons: (menu: AXUIElement, pinned: [AXUIElement])?
                while buttons == nil, Date().timeIntervalSince(t0) < 1 { // (a window just made)
                    let its = front(app) { $0 == window } ?? (Date().timeIntervalSince(t0) > 0.1 ? windows(app).first { number($0) == window } : nil)
                    buttons = its.flatMap { extensionsButtons($0) }
                    if buttons == nil { usleep(15_000) }
                }
                if let its, let own = buttons?.pinned.filter({ Self.calls(self.name($0), its, of: all) }), own.count == 1, press(own[0]) { return c.resume(returning: 0) }
                let there = Set(Self.onScreen(pid).map(\.number))
                guard let button = buttons?.menu, press(button) else { return c.resume(returning: nil) }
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
