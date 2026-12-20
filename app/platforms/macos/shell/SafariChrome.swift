// Safari's own chrome over a hosted window, through Accessibility (margin-core host/chrome.rs: the rules; this file:
// the reads, the presses, the watch). Read on the real screen, 2026-11-29 (Safari 27.2, macOS 27.2):
// - the keys: the app's focused element (AXFocusedUIElement), placed by its ancestors: a text field in the window's
//   AXToolbar is its address field ("smart search field"), anything under the "Find Banner" group its find field,
//   anything under a page dialog the dialog's, anything under the AXWebArea its page. Focused in another window of the
//   app's: `elsewhere` (that window's own first responder isn't readable).
// - a sheet: an AXSheet child of the window (Print, Save As, Export as PDF).
// - `alert`, `confirm`, `prompt`: an AXGroup of subrole AXDialog in its AXTabGroup: its value the message, its first
//   AXStaticText Safari's "From “…”:", its AXButtons ("Close"; "Cancel", "OK"), a prompt's AXTextField.
// - (the window's children: its AXSplitGroup (its AXTabGroup, and the find banner when it's up) and a group holding its
//   AXToolbar.)
// - the leave-page question: a window of the app's of subrole AXDialog (description "alert"): its two AXStaticTexts
//   ("From “…”:", the message), its AXButtons ("Stay on Page", "Leave Page").
// - the find banner: an AXGroup "Find Banner" in the window's split group (43 pt high): its AXSearchField's value, the count
//   Safari shows as the title of the field's "cancel" button ("1 match").
// - The events (AXObserver on the app): the focused element changed (a dialog, the find field or the address field
//   taking the keys: at once), a window or sheet created, the focused window changed; and while a dialog or the find
//   banner is up, its field's value, the count's title, and each one destroyed (gone: its cover goes at once). A sheet's own notification can come seconds late (Safari
//   busy drawing the print preview): the window server's toolbar read in the poll is the sheet's sign.
// Never a click, never a key: values read, AXPress on Safari's own buttons, AXFocused on its fields.

import AppKit
import ApplicationServices

@_silgen_name("_AXUIElementGetWindow") nonisolated private func chromeWindowNumber(_ element: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError

nonisolated struct HostChromeDialog: Equatable, Sendable {
    var kind: String // "alert", "confirm", "prompt", "leave"
    var from: String
    var message: String
    var value: String?
    var buttons: [String]
    var window: Int? // the leave-page question's own window (the others are in the hosted window's tab)
    var rect: CGRect? = nil // Safari's own dialog's box from the hosted window's top left (Margin's card covers it whole)
}

nonisolated struct HostChromeFind: Equatable, Sendable {
    var value: String
    var matches: String
    var height: Double
}

nonisolated struct HostChromeRead: Equatable, Sendable {
    var focus: String // margin-core chrome.rs `Focus`: "page", "address", "dialog", "find", "other", "elsewhere"
    var sheet: Bool
    var dialog: HostChromeDialog?
    var find: HostChromeFind?
}

// One of Margin's covers acted on: Safari's own control under it pressed or given the keys.
nonisolated enum HostChromeAction: Equatable, Sendable {
    case press(String) // a page dialog's button, by its title
    case focusField // a prompt's text field given the keys
    case findPrevious, findNext, findDone
    case focusFind // the find field given the keys
}

extension HostChromeAction {
    // As the page asks it (behaviors/chrome.ts: `{ item, action, title }`), nil: not one.
    init?(page payload: [String: Any]) {
        switch payload["action"] as? String {
        case "press":
            guard let title = payload["title"] as? String, !title.isEmpty, title.count <= 64 else { return nil }
            self = .press(title)
        case "focusField": self = .focusField
        case "findPrevious": self = .findPrevious
        case "findNext": self = .findNext
        case "findDone": self = .findDone
        case "focusFind": self = .focusFind
        default: return nil
        }
    }
}

private struct CreatedWindow: @unchecked Sendable { let element: AXUIElement }

nonisolated final class SafariChromeAX: @unchecked Sendable {
    private let queue = DispatchQueue(label: "margin.host.chrome", qos: .userInitiated)
    // (Presses on their own queue: a click on Margin's cover never waits behind a read Safari answers slowly.)
    private let acts = DispatchQueue(label: "margin.host.chrome.acts", qos: .userInteractive)
    // On the main thread only.
    private var observers: [pid_t: AXObserver] = [:]
    private var heard: [pid_t: () -> Void] = [:]
    private var watched: [pid_t: [AXUIElement]] = [:] // a prompt's or the find banner's elements whose values are followed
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
        return chromeWindowNumber(e, &n) == .success && n > 0 ? Int(n) : nil
    }
    private func frame(_ e: AXUIElement) -> CGRect? {
        var p = CGPoint.zero, z = CGSize.zero
        guard let pv = attr(e, kAXPositionAttribute), CFGetTypeID(pv) == AXValueGetTypeID(),
              let sv = attr(e, kAXSizeAttribute), CFGetTypeID(sv) == AXValueGetTypeID() else { return nil }
        AXValueGetValue(pv as! AXValue, .cgPoint, &p)
        AXValueGetValue(sv as! AXValue, .cgSize, &z)
        return CGRect(origin: p, size: z)
    }
    private func height(_ e: AXUIElement) -> Double {
        var s = CGSize.zero
        guard let v = attr(e, kAXSizeAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return 0 }
        AXValueGetValue(v as! AXValue, .cgSize, &s)
        return Double(s.height)
    }
    // Breadth first under `e`, at most `limit` elements read, never into a page (its own content isn't Safari's chrome).
    private func first(under e: AXUIElement, limit: Int = 200, _ match: (AXUIElement) -> Bool) -> AXUIElement? {
        var q = kids(e), read = 0
        while !q.isEmpty, read < limit {
            let x = q.removeFirst()
            read += 1
            if match(x) { return x }
            let r = role(x)
            if r == "AXWebArea" || r == "AXScrollArea" && first(under: x, limit: 4, { role($0) == "AXWebArea" }) != nil { continue }
            q += kids(x)
        }
        return nil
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
    // The app's leave-page question (a window of its own), or nil: the window its "window created" event named (on the queue:
    // its list of windows and its focused window leave the question out in the reads right as it's presented, the real
    // screen 2026-11-29, and nothing more is said after), else its focused window, else its list's.
    private var created: [pid_t: AXUIElement] = [:] // on the queue only
    private func alertWindow(_ app: AXUIElement, pid: pid_t) -> AXUIElement? {
        let isAlert = { (e: AXUIElement) in self.subrole(e) == "AXDialog" && self.str(e, kAXDescriptionAttribute) == "alert" }
        if let c = created[pid] {
            if isAlert(c) { return c }
            created[pid] = nil
        }
        if let f = attr(app, kAXFocusedWindowAttribute), CFGetTypeID(f) == AXUIElementGetTypeID(), isAlert(f as! AXUIElement) { return (f as! AXUIElement) }
        return ((attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []).first(where: isAlert)
    }
    // (In the window's split group, beside its tab group: the real screen, 2026-11-29; the window's own children looked at
    // too.)
    private func findBanner(_ w: AXUIElement) -> AXUIElement? {
        let isBanner = { (e: AXUIElement) in self.role(e) == "AXGroup" && self.str(e, kAXDescriptionAttribute) == "Find Banner" }
        let top = kids(w)
        if let b = top.first(where: isBanner) { return b }
        for g in top where role(g) == "AXSplitGroup" { if let b = kids(g).first(where: isBanner) { return b } }
        return nil
    }

    private func dialog(_ d: AXUIElement, leave: Bool, window: Int?, in w: AXUIElement) -> (HostChromeDialog, [AXUIElement]) {
        let all = kids(d)
        let texts = all.filter { role($0) == "AXStaticText" }.map { str($0, kAXValueAttribute) }
        let buttons = all.filter { role($0) == "AXButton" }.map { str($0, kAXTitleAttribute) }.filter { !$0.isEmpty }
        let field = all.first { role($0) == "AXTextField" }
        let from = texts.first ?? ""
        let message = leave ? (texts.dropFirst().first ?? "") : ((attr(d, kAXValueAttribute) as? String) ?? texts.dropFirst().first ?? "")
        let kind = leave ? "leave" : field != nil ? "prompt" : buttons.count <= 1 ? "alert" : "confirm"
        let value = field.map { (attr($0, kAXValueAttribute) as? String) ?? "" }
        let rect: CGRect? = { guard let f = frame(d), let o = frame(w) else { return nil }; return f.offsetBy(dx: -o.minX, dy: -o.minY) }()
        return (HostChromeDialog(kind: kind, from: from, message: message, value: value, buttons: buttons, window: window, rect: rect), field.map { [$0] } ?? [])
    }

    private func focus(_ app: AXUIElement, _ w: AXUIElement, dialogWindow: AXUIElement?) -> String {
        guard let f = attr(app, kAXFocusedUIElementAttribute), CFGetTypeID(f) == AXUIElementGetTypeID() else { return "unread" }
        let el = f as! AXUIElement
        if let mine = attr(el, kAXWindowAttribute), CFGetTypeID(mine) == AXUIElementGetTypeID() {
            let win = mine as! AXUIElement
            if let dw = dialogWindow, CFEqual(win, dw) { return "dialog" }
            if !CFEqual(win, w) { return "elsewhere" }
        }
        var e: AXUIElement? = el, depth = 0
        let leafRole = role(el)
        while let x = e, depth < 40 {
            let r = role(x)
            if r == "AXToolbar" { return leafRole == "AXTextField" ? "address" : "other" }
            if r == "AXGroup" && str(x, kAXDescriptionAttribute) == "Find Banner" { return "find" }
            if r == "AXGroup" && subrole(x) == "AXDialog" { return "dialog" }
            if r == "AXWebArea" { return "page" }
            if r == "AXSheet" { return "other" }
            if r == "AXWindow" { return leafRole == "AXWindow" ? "page" : "other" }
            e = attr(x, kAXParentAttribute).flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
            depth += 1
        }
        return "other"
    }

    // What Safari shows over the window now; nil: unreadable (no Accessibility, the window not listed).
    func read(pid: pid_t, window: Int) async -> HostChromeRead? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        let result: (HostChromeRead, [AXUIElement])? = await withCheckedContinuation { c in
            queue.async {
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 0.5)
                guard let w = self.windowElement(app, window) else { return c.resume(returning: nil) }
                var follow: [AXUIElement] = []
                var dialog: HostChromeDialog?
                // (The leave-page question first: the page's script waits on it, so nothing that reads into the page is
                // asked while it's up (the real screen, 2026-11-29: 4.5 s a read, each call into the page timing out);
                // the keys are the question's then.)
                let alert = self.alertWindow(app, pid: pid)
                if let a = alert {
                    dialog = self.dialog(a, leave: true, window: self.number(a), in: w).0
                    follow.append(a)
                } else if let d = self.tabDialog(w) {
                    let (got, fields) = self.dialog(d, leave: false, window: nil, in: w)
                    dialog = got
                    follow += [d] + fields
                }
                var find: HostChromeFind?
                if let b = self.findBanner(w), let field = self.first(under: b, limit: 20, { self.subrole($0) == "AXSearchField" }) {
                    let count = self.first(under: field, limit: 10) { self.role($0) == "AXButton" && self.str($0, kAXDescriptionAttribute) == "cancel" }
                    find = HostChromeFind(value: self.str(field, kAXValueAttribute), matches: count.map { self.str($0, kAXTitleAttribute) } ?? "", height: self.height(b))
                    follow += [b, field]
                    if let count { follow.append(count) }
                }
                let sheet = self.kids(w).contains { self.role($0) == "AXSheet" }
                let read = HostChromeRead(focus: alert != nil ? "dialog" : self.focus(app, w, dialogWindow: alert), sheet: sheet, dialog: dialog, find: find)
                c.resume(returning: (read, follow))
            }
        }
        guard let (read, follow) = result else { return nil }
        await MainActor.run { self.follow(pid, follow) }
        return read
    }

    // Safari's control under one of Margin's covers acted on. True: Accessibility took it.
    func act(pid: pid_t, window: Int, _ action: HostChromeAction) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        let created = await withCheckedContinuation { c in queue.async { c.resume(returning: self.created[pid].map { CreatedWindow(element: $0) }) } }
        return await withCheckedContinuation { c in
            acts.async {
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 0.5)
                guard let w = self.windowElement(app, window) else { return c.resume(returning: false) }
                let press: (AXUIElement?) -> Bool = { $0.map { AXUIElementPerformAction($0, kAXPressAction as CFString) == .success } ?? false }
                let give: (AXUIElement?) -> Bool = { $0.map { AXUIElementSetAttributeValue($0, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success } ?? false }
                let isAlert = { (e: AXUIElement) in self.subrole(e) == "AXDialog" && self.str(e, kAXDescriptionAttribute) == "alert" }
                let alert = created.map(\.element).flatMap { isAlert($0) ? $0 : nil }
                    ?? ((self.attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []).first(where: isAlert)
                let dialog = alert ?? self.tabDialog(w)
                let banner = self.findBanner(w)
                switch action {
                case .press(let title):
                    c.resume(returning: press(dialog.flatMap { d in self.kids(d).first { self.role($0) == "AXButton" && self.str($0, kAXTitleAttribute) == title } }))
                case .focusField:
                    c.resume(returning: give(dialog.flatMap { d in self.kids(d).first { self.role($0) == "AXTextField" } }))
                case .findPrevious, .findNext:
                    let name = action == .findPrevious ? "find previous" : "find next"
                    c.resume(returning: press(banner.flatMap { b in self.first(under: b, limit: 30) { self.str($0, kAXDescriptionAttribute) == name } }))
                case .findDone:
                    c.resume(returning: press(banner.flatMap { b in self.first(under: b, limit: 30) { self.role($0) == "AXButton" && self.str($0, kAXTitleAttribute) == "Done" } }))
                case .focusFind:
                    c.resume(returning: give(banner.flatMap { b in self.first(under: b, limit: 20) { self.subrole($0) == "AXSearchField" } }))
                }
            }
        }
    }

    // ---- the watch (main thread) ----

    private static let appNotes = [kAXFocusedUIElementChangedNotification, kAXWindowCreatedNotification, kAXSheetCreatedNotification, kAXFocusedWindowChangedNotification]
    // (Its value and title as typed or counted; destroyed: the dialog or the find banner gone, the cover with it at once
    // (the real screen, 2026-11-29 20:07: the find bar's Done left Margin's up 1.5 s, till the poll).)
    private static let fieldNotes = [kAXValueChangedNotification, kAXTitleChangedNotification, kAXUIElementDestroyedNotification]

    // `heard` on the main thread at each of the app's chrome events. True: watched.
    @MainActor func watch(pid: pid_t, _ heard: @escaping () -> Void) -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        self.heard[pid] = heard
        if observers[pid] != nil { return true }
        var ob: AXObserver?
        let callback: AXObserverCallback = { observer, element, note, refcon in
            guard let refcon else { return }
            let me = Unmanaged<SafariChromeAX>.fromOpaque(refcon).takeUnretainedValue()
            let createdWindow = (note as String) == kAXWindowCreatedNotification
            MainActor.assumeIsolated { me.fired(observer, created: createdWindow ? element : nil) }
        }
        guard AXObserverCreate(pid, callback, &ob) == .success, let ob else { return false }
        let app = AXUIElementCreateApplication(pid)
        let me = Unmanaged.passUnretained(self).toOpaque()
        for n in Self.appNotes { _ = AXObserverAddNotification(ob, app, n as CFString, me) }
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(ob), .defaultMode)
        observers[pid] = ob
        return true
    }

    @MainActor func unwatch(pid: pid_t) {
        follow(pid, [])
        queue.async { self.created[pid] = nil }
        heard[pid] = nil
        guard let ob = observers.removeValue(forKey: pid) else { return }
        let app = AXUIElementCreateApplication(pid)
        for n in Self.appNotes { _ = AXObserverRemoveNotification(ob, app, n as CFString) }
        CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(ob), .defaultMode)
    }

    @MainActor private func fired(_ observer: AXObserver, created window: AXUIElement?) {
        guard let pid = observers.first(where: { $0.value === observer })?.key else { return }
        // (The window an event says was created, kept for the reads (on their queue) before they're asked; carried there
        // boxed: an element is only ever used on that queue from then.)
        if let window {
            let box = CreatedWindow(element: window)
            queue.async { self.created[pid] = box.element }
        }
        heard[pid]?()
    }

    // The elements whose values are followed now (a prompt's field, the find field and its count): the old ones let go.
    @MainActor private func follow(_ pid: pid_t, _ elements: [AXUIElement]) {
        let old = watched[pid] ?? []
        if old.count == elements.count, zip(old, elements).allSatisfy({ CFEqual($0, $1) }) { return }
        if let ob = observers[pid] {
            for e in old { for n in Self.fieldNotes { _ = AXObserverRemoveNotification(ob, e, n as CFString) } }
            let me = Unmanaged.passUnretained(self).toOpaque()
            for e in elements { for n in Self.fieldNotes { _ = AXObserverAddNotification(ob, e, n as CFString, me) } }
        }
        watched[pid] = elements.isEmpty ? nil : elements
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

    // Read from or pressed on the window's toolbar (its extension buttons), not the menu bar.
    var onToolbar: Bool {
        switch self {
        case .extensions, .button: return true
        default: return false
        }
    }

    static func extensionID(_ id: String) -> Bool {
        // AX identifiers vary between Safari versions. An unidentified toolbar button (even one
        // whose label is an extension's name) must never turn into a shortcut.
        guard (1...200).contains(id.utf8.count), !id.contains(where: { $0.isWhitespace }) else { return false }
        let lower = id.lowercased()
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
