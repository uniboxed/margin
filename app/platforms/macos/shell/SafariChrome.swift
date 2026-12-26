// Safari's own tools for a hosted window, through Accessibility: the items of its Safari and Develop menus, its extensions'
// buttons in the window's AXToolbar. Read on the real screen, 2026-11-29 (Safari 27.2, macOS 27.2):
// - `alert`, `confirm`, `prompt`: an AXGroup of subrole AXDialog in its AXTabGroup.
// - a sheet: an AXSheet child of the window (Print, Save As, Export as PDF).
// - (the window's children: its AXSplitGroup (its AXTabGroup, and the find banner when it's up) and a group holding its
//   AXToolbar.)
// Never a click, never a key: AXPress on Safari's own buttons and menu items.

import AppKit
import ApplicationServices

nonisolated final class SafariChromeAX: @unchecked Sendable {
    private let acts = DispatchQueue(label: "margin.host.chrome.acts", qos: .userInteractive)
    let refuses = PrivateCalls.inTests

    private func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }
    private func str(_ e: AXUIElement, _ name: String) -> String { (attr(e, name) as? String) ?? "" }
    private func kids(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
    private func role(_ e: AXUIElement) -> String { str(e, kAXRoleAttribute) }
    private func subrole(_ e: AXUIElement) -> String { str(e, kAXSubroleAttribute) }
    private func number(_ e: AXUIElement) -> Int? {
        var n: CGWindowID = 0
        return windowNumber(e, &n) == .success && n > 0 ? Int(n) : nil
    }

    private func windowElement(_ app: AXUIElement, _ number: Int) -> AXUIElement? {
        ((attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []).first { self.number($0) == number }
    }

    // A page dialog in the window's tab, or nil: one of its tab group's own children, never looked for inside the page (a
    // page whose script waits on a dialog answers nothing: each read into it waits out the timeout).
    private func tabDialog(_ w: AXUIElement) -> AXUIElement? {
        guard let tabs = kids(w).first(where: { role($0) == "AXSplitGroup" }).flatMap({ g in kids(g).first { role($0) == "AXTabGroup" } }) else { return nil }
        return kids(tabs).first { self.role($0) == "AXGroup" && self.subrole($0) == "AXDialog" }
    }
}

// On-demand only. Safari owns site grants, developer features and extension popovers. Never search
// page content, request access, send keystrokes or accept an arbitrary menu title from the overlay.
nonisolated enum SafariTool: Equatable, Sendable {
    case permissions, settings, inspector, console, extensions, button(String)

    init?(_ action: String, id: String?) {
        switch action {
        case "permissions": self = .permissions
        case "settings": self = .settings
        case "inspector": self = .inspector
        case "console": self = .console
        case "extensions": self = .extensions
        case "extension":
            guard let id, Self.extensionID(id) else { return nil }
            self = .button(id)
        default: return nil
        }
    }

    // What opens from the window's toolbar: its extension buttons, and a site's settings, whose popover hangs from it (the
    // menu's own press does nothing in a window without one).
    var needsToolbar: Bool {
        switch self {
        case .extensions, .button, .permissions: return true
        default: return false
        }
    }

    static func extensionID(_ id: String) -> Bool {
        // AX identifiers vary between Safari versions. An unidentified toolbar button (even one
        // whose label is an extension's name) must never turn into a shortcut.
        // (Its team's id may follow it: `WebExtension-com.example.app.Extension (TEAMID)`.)
        let name = id.hasSuffix(")") ? id.range(of: " (", options: .backwards).map { id[..<$0.lowerBound] } ?? id[...] : id[...]
        guard (1...200).contains(id.utf8.count), !name.contains(where: { $0.isWhitespace }) else { return false }
        let lower = name.lowercased()
        return lower.contains("extension") && (lower.contains(".") || lower.contains(":"))
    }

    func matches(menu: String, title: String, host: String) -> Bool {
        switch self {
        case .permissions:
            return menu == "Safari" && ["Settings for This Website…", "Settings for \(host)…",
                "Settings for \(host.hasPrefix("www.") ? String(host.dropFirst(4)) : host)…"].contains(title)
        case .settings: return menu == "Safari" && title == "Settings…"
        case .inspector: return menu == "Develop" && ["Show Web Inspector", "Toggle Web Inspector"].contains(title)
        case .console: return menu == "Develop" && title == "Show JavaScript Console"
        default: return false
        }
    }
}

extension SafariChromeAX {
    nonisolated struct Button: Sendable { let id: String; let name: String }

    // nil means unavailable. Re-resolve even a pinned button on every press, in the same focused window.
    func toolbar(pid: pid_t, window: Int, host: String, tool: SafariTool) async -> [Button]? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            acts.async { [self] in
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 0.35)
                func focused() -> Bool {
                    guard let value = attr(app, kAXFocusedWindowAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() else { return false }
                    return number(value as! AXUIElement) == window
                }
                func press(_ e: AXUIElement) -> Bool {
                    (attr(e, kAXEnabledAttribute) as? Bool) == true && focused() && AXUIElementPerformAction(e, kAXPressAction as CFString) == .success
                }
                guard focused(), let w = windowElement(app, window), tabDialog(w) == nil, !kids(w).contains(where: { role($0) == "AXSheet" }) else {
                    return c.resume(returning: nil)
                }
                switch tool {
                case .extensions, .button:
                    guard let bar = (kids(w) + kids(w).filter { role($0) == "AXGroup" }.flatMap(kids)).first(where: { role($0) == "AXToolbar" }) else {
                        return c.resume(returning: nil)
                    }
                    var rows: [(Button, AXUIElement)] = []
                    var todo = kids(bar)
                    var count = 0
                    while let e = todo.popLast(), count < 100 {
                        count += 1
                        switch role(e) {
                        case "AXGroup": todo += kids(e)
                        case "AXButton", "AXMenuButton":
                            let id = str(e, kAXIdentifierAttribute)
                            guard SafariTool.extensionID(id) else { continue }
                            let title = str(e, kAXTitleAttribute)
                            let name = title.isEmpty ? str(e, kAXDescriptionAttribute) : title
                            guard !name.isEmpty, name.utf8.count <= 96 else { continue }
                            rows.append((Button(id: id, name: name), e))
                        default: continue
                        }
                    }
                    let counts = Dictionary(grouping: rows, by: { $0.0.id })
                    if case .button(let id) = tool {
                        guard let found = counts[id], found.count == 1, press(found[0].1) else { return c.resume(returning: nil) }
                        return c.resume(returning: [])
                    }
                    c.resume(returning: rows.reversed().compactMap { counts[$0.0.id]?.count == 1 ? $0.0 : nil })
                default:
                    guard let value = attr(app, kAXMenuBarAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() else { return c.resume(returning: nil) }
                    for top in kids(value as! AXUIElement) {
                        let menu = str(top, kAXTitleAttribute)
                        guard menu == "Safari" || menu == "Develop" else { continue }
                        for item in kids(top).flatMap(kids) where tool.matches(menu: menu, title: str(item, kAXTitleAttribute), host: host) {
                            return c.resume(returning: press(item) ? [] : nil)
                        }
                    }
                    c.resume(returning: nil)
                }
            }
        }
    }
}
