// What the host engine (HostEngine.swift) runs on: the system's (RealHostSystem), or a test's stand-in
// (tests/fake-host-world.swift). Every write here is to an app or a window Margin holds, or to its own: raised, placed,
// hidden, told to keep to Margin's Desktop, quit. The frame a window of the person's own had is recorded by the engine, which
// gives it back. Nothing posts a click or a key a person would.

import AppKit
import ApplicationServices
import os

// A window attached to one of a hosted app's (its body for Accessibility: a popover's leaves out its arrow's room all round).
// What a window attached to an app's own is, by that app's word; a sheet with where it's drawn (its window can be larger).
enum AttachedWindow: Equatable { case popover, sheet(CGRect?), other }

// A display in the window server's coordinates (top left): whole, what the menu bar and the Dock leave of it, and how high its
// menu bar is.
struct HostScreen: Equatable { let all: CGRect, free: CGRect, bar: CGFloat }

// Margin's picture over the screen as an app leaves a full screen of its own (HostEngine `veil`), but for these places (top left).
enum HostVeil: Equatable { case up(through: [CGRect]), down }

// Which apps go into a full screen by themselves as they start, kept as the ordinary starts left until one is forgotten. Not
// at the first: Apple TV did at one start and not at the next (2026-12-25), so that one always counts.
enum FullAtStart {
    static let key = "MarginFullScreenAtStart", ordinary = 5
    static func goes(_ bundle: String, _ left: Int?) -> Bool { bundle == "com.apple.TV" || (left ?? 0) > 0 }
    static func after(_ left: Int?, full: Bool) -> Int { full ? ordinary : max(0, (left ?? 0) - 1) }
}

protocol HostSystem: AnyObject {
    // ---- time ----
    func now() -> Double // seconds, monotonic
    func sleep(_ seconds: Double) async

    // ---- apps ----
    func running(bundleId: String) -> [HostApp]
    func app(pid: pid_t) -> HostApp? // nil: not running
    // Whether the process itself still runs (kill(pid, 0)), whatever NSWorkspace says of the app. A UIKit (Catalyst) app
    // attempting termination with no window in any user Space (2026-11-17, Maps: `isAttemptingTermination` twice, still
    // running) was heard as quit while its process went on: "quit" is only ever this saying no.
    func processRuns(pid: pid_t) -> Bool
    func policy(pid: pid_t) -> HostPolicy?
    // Started with no Dock icon (only a fresh launch). True: asked; the engine waits for its pid.
    func launchDockless(bundleId: String, arguments: [String], hidden: Bool) -> Bool
    // Opened with its Dock icon (docked.rs): a fresh launch, or a running instance started with no Dock icon made a
    // regular app in place. True: asked.
    func launchDocked(bundleId: String, arguments: [String], hidden: Bool) -> Bool
    func terminate(pid: pid_t) -> Bool // a polite quit (the app may ask about unsaved work), never a forced one
    var onAppQuit: ((pid_t) -> Void)? { get set }
    // Whether it's hidden (nil: not running). An app started with no Dock icon is started hidden (LaunchServices' hide
    // option): a hidden app's windows aren't in Accessibility's list, and some apps make or expose their window only
    // once they're unhidden (Dictionary, 2026-11-15: its window read by the window server, never by Accessibility).
    func isHidden(pid: pid_t) -> Bool?
    // Unhidden (NSRunningApplication.unhide: never activated). True: asked.
    func unhide(pid: pid_t) -> Bool
    // A Dock-icon click on a running app (kAEReopenApplication, an Apple event straight to its process, never through
    // LaunchServices: an open there promotes an app Margin started with no Dock icon to a Dock app, 2026-11-15): the app
    // orders its main window in, or makes a new one (Maps running with no window, 2026-11-17 15:19). True: sent.
    func reopen(pid: pid_t) -> Bool

    // ---- what the engine asks beside its own Accessibility (HostAX) ----
    // Every Safari window's toolbar made again from its saved configuration (View › Tab Layout switched away and back,
    // SafariAX; SafariBare.swift): whether it was, the person's layout back, and what was done or why not (the log's).
    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String)
    // The other layout alone, with Safari's toolbars in its windows, and the person's back, without them.
    func showSafariToolbars(pid: pid_t) async -> (done: Bool, said: String)
    func hideSafariToolbars(pid: pid_t) async -> (done: Bool, said: String)
    // The arguments a process was started with (its own, after its executable's path); nil: unread.
    func processArguments(pid: pid_t) -> [String]?
    // The front app's pid now (NSWorkspace's), for the log; nil: unread.
    func frontApp() -> pid_t?
    // The modifier keys held now, by name ("control", "option", "shift", "command"; margin-core host/keys.rs): an app
    // started while some are held reads them as it starts (Music's safe mode with ⌥⌘).
    func heldModifierKeys() -> [String]
    func pointer() -> CGPoint? // the pointer, top-left coordinates (nil: unread)
    // Whether its app asks something over `window` now, by Accessibility's word: a sheet hanging from that window (an
    // AXSheet among its children) or a modal window of its app's up (AXModal: an app-modal alert, a modal dialog). The
    // observed model doesn't see either on macOS 27 (the real screen, 2026-12-01): the NSWindow Accessibility names for a
    // sheet or an alert stays off screen, and what's on screen is another window of its app's, 150 pt bigger, that
    // Accessibility doesn't know (read as "another window of its app"). Nil: unread.
    func asking(pid: pid_t, window: Int) async -> Bool?

    // ---- the window server ----
    // Every window of `pid` on every Space (CGWindowListCopyWindowInfo .optionAll): Accessibility lists only the
    // current Space's windows, so a window that opened on another one (Safari's, asked for while Margin's full-screen
    // Space is current) is found here. Nil: no list.
    func serverWindows(pid: pid_t) -> [ServerWindow]?
    // Every app's windows on screen now (the current Spaces'), front to back; nil: no list. One read, for the poll's
    // look for another app's window in Margin's Space (HostEngine `look`).
    func onScreenWindows() -> [ServerWindow]?
    // One window's own word (CGWindowListCopyWindowInfo .optionIncludingWindow): whether it's on screen, and its alpha.
    // Nil: gone or unread. The poll's second read before it acts on a window missing from the on-screen list.
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)?
    // The screen locked, the display asleep, or the session not the one on the console: the on-screen list says nothing
    // of where Margin's windows should be then.
    func screenAway() -> Bool
    func bounds(window: Int) -> CGRect? // model bounds, top-left coordinates; nil: gone or unknown
    // Waits until its bounds are others than `seen`, `seconds` at most: they are, nil: they never were (or it's gone).
    func changed(window: Int, from seen: CGRect?, within seconds: Double) async -> CGRect?
    func spaces(window: Int) -> [UInt64]? // its user Spaces (a private Space isn't one); nil: unknown
    // Whether a window is ordered in (drawn on some Space) or ordered out (drawn nowhere, whatever Spaces it's listed
    // in: a window its app closed but keeps listed, FaceTime's; a spare never shown). Nil: unread, or gone.
    func orderedIn(window: Int) -> Bool?
    // The window server's group, including this window. Nil when unknown.
    func associatedWindows(_ window: Int) -> [Int]?
    func corners(window: Int) -> [CGFloat]? // its four corners' radii; nil: unknown
    // What that app has at a point, a window attached to one of its, by its own word (nil: it didn't answer).
    func attached(pid: pid_t, at point: CGPoint) async -> AttachedWindow?

    // ---- what the windowed engine asks for itself ----
    func accessibility() -> HostAX // for one app, on a queue of its own (a stand-in's plays its windows)
    func hide(pid: pid_t) // NSRunningApplication.hide
    func bundleURL(pid: pid_t) -> URL?
    // Stage Manager is on; and an app with a Dock icon can be put on every Desktop (StageStay), and told from one without.
    var stageManager: Bool { get }
    var marksStages: Bool { get }
    func screens() -> [HostScreen] // the main one first
    var spansDisplays: Bool { get } // one Desktop over all of them ("Displays have separate Spaces" off)
    var typing: Bool { get } // keys pressed until just now (not with ⌘: a ⌘-Tab)
    func clicked(within seconds: Double) -> CGPoint? // where the pointer's button was let go that lately (nil: it wasn't)
    func hearsCommand(_ then: @escaping @MainActor (Bool) -> Void) // told when ⌘ goes down and up, from now on
    func commandKey(within seconds: Double) -> Bool // ⌘ is held, or was let go that lately (⌘-Tab)
    func order() -> [Int] // the numbers of the windows on the screen, front to back
    var buttonsDown: Bool { get } // a mouse button is held
    var trusted: Bool { get } // Accessibility is on for Margin
    func spaceType(_ space: UInt64) -> Int?
    func spaceExists(_ space: UInt64) -> Bool? // listed by the managed displays (what Mission Control shows)
    func currentSpace(onDisplayOf space: UInt64) -> UInt64?
    var goesToWindows: Bool { get } // macOS goes to the Desktop of an app that comes in front (System Settings › Desktop & Dock)
    func besides(space: UInt64) -> (left: Bool, right: Bool)? // another one on either side of it on its display

    // ---- process placement ----
    func assign(_ app: HostApp, to space: UInt64) -> Bool
    func keepsDesktop(bundle: String) -> Bool // the person gave it a Desktop, or all of them (Dock icon › Options)
    func setHidden(_ hidden: Bool, for app: HostApp) async -> Bool

    // ---- the freeze ----
    func freeze() -> Bool
    func reveal()
    // Whether the screen is frozen now (its freezer's watchdog reveals it after ~1.7 s by itself).
    var freezeLive: Bool { get }

    // ---- outside opens: LaunchServices' codes for one app ----
    func watchOpens(pid: pid_t, _ heard: @escaping (Int32) -> Void) -> Bool
    func stopWatchingOpens(pid: pid_t)

    // ---- the front app, as the window server has it (PanesActive.swift) ----
    func frontProcess() -> pid_t? // the window server's front process (nil: unread)
    // That app the front one, none of its windows moved (a raise is one step then). False: not there, or refused.
    func becomesFront(pid: pid_t, window: Int) -> Bool
    func allFront(pid: pid_t) -> Bool // the app in front with every window it has, in their order
    func takesKeys(pid: pid_t, window: Int) // its key window, once it's raised
    func keysOnly(pid: pid_t, window: Int, from: [Int]) -> Bool // the front app and its key window, every window left where it lies (`from`: its others that may have them)
    var frontsAtOnce: Bool { get } // both are there
}

extension HostSystem {
    func assign(_ app: HostApp, to space: UInt64) -> Bool { false }
    func keepsDesktop(bundle: String) -> Bool { false }
    func setHidden(_ hidden: Bool, for app: HostApp) async -> Bool { false }
    // (A stand-in that doesn't play it: never given.)
    func launchDocked(bundleId: String, arguments: [String], hidden: Bool) -> Bool { false }
    // (A stand-in that doesn't play it: not sent.)
    func reopen(pid: pid_t) -> Bool { false }
    // (A stand-in that doesn't play it: unread.)
    func frontApp() -> pid_t? { nil }
    // (A stand-in that doesn't play Safari's toolbars: not made again, unread.)
    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) { (false, "not played") }
    func showSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) { (false, "not played") }
    func hideSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) { (false, "not played") }
    func processArguments(pid: pid_t) -> [String]? { nil }
    // (A stand-in that doesn't play the keyboard: nothing held.)
    func heldModifierKeys() -> [String] { [] }
    func pointer() -> CGPoint? { nil }
    // (A stand-in that doesn't play it: unread, the observed model's word alone.)
    func asking(pid: pid_t, window: Int) async -> Bool? { nil }
    // (A stand-in that doesn't play it: no list, so no other window is ever let in front.)
    func onScreenWindows() -> [ServerWindow]? { nil }
    func changed(window: Int, from seen: CGRect?, within seconds: Double) async -> CGRect? {
        let until = now() + seconds
        while let b = bounds(window: window) {
            if b != seen { return b }
            guard now() < until else { break }
            await sleep(1.0 / 120)
        }
        return nil
    }
    // (A stand-in that doesn't play them: the app's word is the process's; no window's own read.)
    func processRuns(pid: pid_t) -> Bool { app(pid: pid) != nil }
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)? { nil }
    func orderedIn(window: Int) -> Bool? { nil }
    func associatedWindows(_ window: Int) -> [Int]? { nil }
    func corners(window: Int) -> [CGFloat]? { nil }
    func attached(pid: pid_t, at point: CGPoint) async -> AttachedWindow? { .other }
    func accessibility() -> HostAX { HostAX() }
    func hide(pid: pid_t) {}
    func bundleURL(pid: pid_t) -> URL? { nil }
    var stageManager: Bool { false }
    var marksStages: Bool { true }
    func screens() -> [HostScreen] { [] }
    var spansDisplays: Bool { false }
    func besides(space: UInt64) -> (left: Bool, right: Bool)? { nil }
    var goesToWindows: Bool { false }
    var typing: Bool { false }
    func clicked(within seconds: Double) -> CGPoint? { nil }
    func hearsCommand(_ then: @escaping @MainActor (Bool) -> Void) {}
    func order() -> [Int] { (onScreenWindows() ?? []).map(\.number) }
    var buttonsDown: Bool { false }
    var trusted: Bool { true }
    func screenAway() -> Bool { false }
    func frontProcess() -> pid_t? { nil }
    func becomesFront(pid: pid_t, window: Int) -> Bool { false }
    func allFront(pid: pid_t) -> Bool { false }
    func takesKeys(pid: pid_t, window: Int) {}
    func keysOnly(pid: pid_t, window: Int, from: [Int]) -> Bool { false }
    var frontsAtOnce: Bool { false }
}

// ---- the real one ----

// What Ask reads of a text field (SmartChat.swift).
nonisolated struct ChatSample: Sendable {
    let text: String
    let identity: String
    // Held only while comparing a native editor. AX operations stay on HostAX's queue.
    struct Editor: @unchecked Sendable {
        let field: AXUIElement
        let document: String?
        let title: String?
    }
    var editor: Editor? = nil
}

// Accessibility, on a queue of its own (an app answers on its main thread, which may be busy): each window's
// element kept once found, since an app lists only the active Space's windows.
nonisolated class HostAX: @unchecked Sendable { // (a stand-in's plays its own windows)
    private let queue = DispatchQueue(label: "margin.host.ax", qos: .userInitiated)
    private var elements: [Int: (pid: pid_t, element: AXUIElement)] = [:] // on the queue only
    private var launchingUntil: [pid_t: Date] = [:] // on the queue only: apps whose reads wait 0.2 s at most (`launching`)
    func launching(pid: pid_t, for seconds: Double) {
        queue.async { self.launchingUntil[pid] = seconds > 0 ? Date().addingTimeInterval(seconds) : nil }
    }
    // How long a read of `pid` waits for its app (on the queue).
    private func timeout(_ pid: pid_t) -> Float { (launchingUntil[pid].map { $0 > Date() } ?? false) ? 0.2 : 1 }
    // (Each window asked by itself has macOS's own limit otherwise, 6 s, and a switch waits for it: an app that hung held
    // every switch for 40 s.)
    static let answers: Float = 1
    let refuses = PrivateCalls.inTests

    private func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    private func settable(_ e: AXUIElement, _ name: String) -> Bool {
        var settable: DarwinBoolean = false
        return AXUIElementIsAttributeSettable(e, name as CFString, &settable) == .success && settable.boolValue
    }

    // A window Margin can host: a standard one, or one whose AXFullScreen is settable. Nil: neither, or gone.
    // Its green button there and enabled (the zoom button an app with no Dock icon has, or the full-screen one).
    private func zoomable(_ w: AXUIElement) -> Bool {
        for name in [kAXZoomButtonAttribute as String, kAXFullScreenButtonAttribute as String] {
            guard let v = attr(w, name), CFGetTypeID(v) == AXUIElementGetTypeID() else { continue }
            AXUIElementSetMessagingTimeout(v as! AXUIElement, Self.answers)
            if (attr(v as! AXUIElement, kAXEnabledAttribute) as? Bool) != false { return true }
        }
        return false
    }

    private func describe(_ w: AXUIElement, _ number: Int) -> HostWindow? {
        guard (attr(w, kAXRoleAttribute) as? String) == kAXWindowRole else { return nil }
        let fullScreen = settable(w, "AXFullScreen")
        guard fullScreen || (attr(w, kAXSubroleAttribute) as? String) == kAXStandardWindowSubrole else { return nil }
        return HostWindow(number: number, fullScreen: (attr(w, "AXFullScreen") as? Bool) == true, canFullScreen: fullScreen,
                          resizable: settable(w, kAXSizeAttribute), zoomable: zoomable(w), minimized: (attr(w, kAXMinimizedAttribute) as? Bool) == true)
    }

    // Any element of the app's whose window number is `number`: its windows, its main and focused ones, its children.
    // Kept once found (read and set through it after, as a listed one).
    private func find(_ pid: pid_t, _ number: Int) -> HostWindow? {
        func loose(_ w: AXUIElement) -> HostWindow {
            let role = [attr(w, kAXRoleAttribute) as? String, attr(w, kAXSubroleAttribute) as? String].compactMap { $0 }.joined(separator: "/")
            return HostWindow(number: number, fullScreen: (attr(w, "AXFullScreen") as? Bool) == true, canFullScreen: settable(w, "AXFullScreen"),
                              resizable: settable(w, kAXSizeAttribute), zoomable: zoomable(w), minimized: (attr(w, kAXMinimizedAttribute) as? Bool) == true, role: role.isEmpty ? nil : role,
                              modal: role == "AXWindow/AXDialog" && (attr(w, "AXModal") as? Bool) == true)
        }
        let app = axApp(pid)
        AXUIElementSetMessagingTimeout(app, timeout(pid))
        var candidates = (attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
        for name in [kAXMainWindowAttribute, kAXFocusedWindowAttribute] {
            if let v = attr(app, name), CFGetTypeID(v) == AXUIElementGetTypeID() { candidates.append(v as! AXUIElement) }
        }
        candidates += (attr(app, kAXChildrenAttribute) as? [AXUIElement]) ?? []
        for w in candidates {
            var n: CGWindowID = 0
            AXUIElementSetMessagingTimeout(w, Self.answers)
            guard windowNumber(w, &n) == .success, Int(n) == number else { continue }
            elements[number] = (pid, w)
            return loose(w)
        }
        return nil
    }

    func window(pid: pid_t, number: Int) async -> HostWindow? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in queue.async { c.resume(returning: self.find(pid, number)) } }
    }

    private func read(_ pid: pid_t) -> [HostWindow]? {
        let app = axApp(pid)
        AXUIElementSetMessagingTimeout(app, timeout(pid))
        guard let list = attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return nil }
        var out: [HostWindow] = []
        for w in list {
            var n: CGWindowID = 0
            AXUIElementSetMessagingTimeout(w, Self.answers) // (before its first read)
            guard windowNumber(w, &n) == .success, n > 0, let window = describe(w, Int(n)) else { continue }
            elements[Int(n)] = (pid, w)
            out.append(window)
        }
        // Kept windows not listed now (on another Space) are still read through their element.
        for (number, kept) in elements where kept.pid == pid && !out.contains(where: { $0.number == number }) {
            if let window = describe(kept.element, number) { out.append(window) } else { elements[number] = nil }
        }
        return out.sorted { $0.number < $1.number }
    }

    private func element(_ pid: pid_t, _ number: Int) -> AXUIElement? {
        if let kept = elements[number], kept.pid == pid { return kept.element }
        _ = read(pid)
        // (On a Desktop that isn't the current Space its app lists no windows; its main one is still told.)
        if elements[number]?.pid != pid { _ = find(pid, number) }
        return elements[number].flatMap { $0.pid == pid ? $0.element : nil }
    }

    func windows(pid: pid_t) async -> [HostWindow]? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in queue.async { c.resume(returning: self.read(pid)) } }
    }

    func focusPage(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let w = self.element(pid, window) else { return c.resume(returning: false) }
                // (Its web area: window → split group → tab group → groups → scroll area → AXWebArea, a few levels; walked
                // breadth first, at most 64 elements read.)
                // (The toolbar's own items skipped: the page is under the window's split group.)
                var queue: [AXUIElement] = [w], read = 0
                // (6 s for each element else, up to 64 of them: Safari hanging midway held every switch to a page of its for minutes.)
                let until = Date() + 2
                while !queue.isEmpty, read < 64, Date() < until {
                    let e = queue.removeFirst()
                    AXUIElementSetMessagingTimeout(e, Self.answers)
                    read += 1
                    let role = self.attr(e, kAXRoleAttribute) as? String
                    if role == "AXWebArea" {
                        return c.resume(returning: AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success)
                    }
                    if role == "AXToolbar" { continue }
                    queue.append(contentsOf: (self.attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [])
                }
                c.resume(returning: false)
            }
        }
    }

    // A Safari window's head: whether its toolbar is in it (a child of its window), and from its top edge down to its page
    // (nil: no page to read yet). A toolbar's own children are never read.
    func safariHead(pid: pid_t, window: Int) async -> (toolbar: Bool, page: CGFloat?)? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                guard let w = self.element(pid, window), let kids = self.attr(w, kAXChildrenAttribute) as? [AXUIElement], let origin = self.point(w, kAXPositionAttribute) else { return c.resume(returning: nil) }
                var toolbar = false, page: CGFloat?, read = 0
                var next: [(AXUIElement, AXUIElement?)] = kids.map { ($0, nil) }
                let until = Date() + 2 // (as `focusPage`)
                while !next.isEmpty, read < 96, page == nil {
                    guard Date() < until else { return c.resume(returning: nil) }
                    let (e, scroll) = next.removeFirst()
                    AXUIElementSetMessagingTimeout(e, Self.answers)
                    let role = self.attr(e, kAXRoleAttribute) as? String
                    read += 1
                    if role == "AXToolbar" { toolbar = true; continue }
                    if role == "AXWebArea" { page = self.point(scroll ?? e, kAXPositionAttribute).map { $0.y - origin.y }; continue }
                    next += ((self.attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []).map { ($0, role == "AXScrollArea" ? e : scroll) }
                }
                // (The page found first: the toolbar, a child of the window, may not have been reached.)
                if !toolbar, page != nil { toolbar = kids.contains { (self.attr($0, kAXRoleAttribute) as? String) == "AXToolbar" } }
                c.resume(returning: (toolbar, page))
            }
        }
    }
    // Where the inside of an extension's panel lies in its window (Chrome's and Edge's), from its top left corner: they draw
    // the panel's edge and shadow round it in the same window. The browser's own frames only, never its page, whose tree the
    // browser builds for whoever asks. Nil: none there (yet).
    func panelPage(pid: pid_t, window: Int) async -> CGRect? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                func frame(_ e: AXUIElement) -> CGRect? {
                    var size = CGSize.zero
                    guard let at = self.point(e, kAXPositionAttribute), let v = self.attr(e, kAXSizeAttribute), CFGetTypeID(v) == AXValueGetTypeID(), AXValueGetValue(v as! AXValue, .cgSize, &size) else { return nil }
                    return CGRect(origin: at, size: size)
                }
                guard let w = self.element(pid, window), let all = frame(w) else { return c.resume(returning: nil) }
                var next = (self.attr(w, kAXChildrenAttribute) as? [AXUIElement]) ?? [], read = 0
                while !next.isEmpty, read < 24 {
                    let e = next.removeFirst()
                    read += 1
                    guard let its = frame(e), its.width > 0, its.height > 0, self.attr(e, kAXRoleAttribute) as? String == "AXGroup" else { continue }
                    let left = its.minX - all.minX, top = its.minY - all.minY
                    if (1...24).contains(left), (1...24).contains(top), abs(all.maxX - its.maxX - left) <= 2, (0...30).contains(all.maxY - its.maxY) {
                        return c.resume(returning: its.offsetBy(dx: -all.minX, dy: -all.minY))
                    }
                    next += (self.attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []
                }
                c.resume(returning: nil)
            }
        }
    }
    // Whether Safari shows a warning of its own over that window's page ("This Connection Is Not Secure"): nothing is said
    // of one anywhere, the tab only goes on loading. Its words and buttons are then straight in the page's place (window →
    // split group → tab group → groups), with no scroll area or page beside them. (A PDF's is a group of its own.)
    func safariWarns(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let w = self.element(pid, window) else { return c.resume(returning: false) }
                let until = Date() + 1
                func kids(_ e: AXUIElement) -> [(AXUIElement, String)] {
                    ((self.attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []).prefix(12).map { k in
                        AXUIElementSetMessagingTimeout(k, Self.answers)
                        return (k, Date() < until ? self.attr(k, kAXRoleAttribute) as? String ?? "" : "")
                    }
                }
                var at = kids(w).first { $0.1 == "AXSplitGroup" }?.0
                at = at.flatMap { kids($0).first { $0.1 == "AXTabGroup" }?.0 }
                for _ in 0..<4 {
                    guard let e = at, Date() < until else { break }
                    let own = kids(e), roles = Set(own.map(\.1))
                    if roles.contains("AXButton"), roles.contains("AXStaticText") { return c.resume(returning: roles.isDisjoint(with: ["AXScrollArea", "AXWebArea"])) }
                    at = own.count == 1 && own[0].1 == "AXGroup" ? own[0].0 : nil
                }
                c.resume(returning: false)
            }
        }
    }
    private func point(_ e: AXUIElement, _ name: String) -> CGPoint? {
        guard let v = attr(e, name), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
        var p = CGPoint.zero
        return AXValueGetValue(v as! AXValue, .cgPoint, &p) ? p : nil
    }

    func setFullScreen(pid: pid_t, window: Int, _ on: Bool) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: false) }
                c.resume(returning: AXUIElementSetAttributeValue(e, "AXFullScreen" as CFString, on ? kCFBooleanTrue : kCFBooleanFalse) == .success)
            }
        }
    }

    func isFullScreen(pid: pid_t, window: Int) async -> Bool? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: nil) }
                c.resume(returning: self.attr(e, "AXFullScreen") as? Bool)
            }
        }
    }

    func mainWindow(pid: pid_t) async -> Int? { await appWindow(pid, kAXMainWindowAttribute) }

    // A selection, an explicit excerpt, or a comparison with that same focused editor.
    // If the editor doesn't support a bounded range read, never fall back to its entire value.
    func chatSample(pid: pid_t, window: Int, excerpt: Bool, comparing: Bool = false,
                    expected: ChatSample? = nil) async -> ChatSample? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = axApp(pid)
                AXUIElementSetMessagingTimeout(app, 0.4)
                guard let focus = self.attr(app, kAXFocusedUIElementAttribute), CFGetTypeID(focus) == AXUIElementGetTypeID() else { return c.resume(returning: nil) }
                let field = focus as! AXUIElement
                AXUIElementSetMessagingTimeout(field, 0.4) // (each element has a limit of its own, else macOS's 6 s)
                var number: CGWindowID = 0
                guard let owner = self.attr(field, kAXWindowAttribute), CFGetTypeID(owner) == AXUIElementGetTypeID(),
                      AXUIElementSetMessagingTimeout(owner as! AXUIElement, 0.4) == .success,
                      windowNumber(owner as! AXUIElement, &number) == .success, Int(number) == window,
                      self.attr(field, kAXSubroleAttribute) as? String != kAXSecureTextFieldSubrole,
                      self.attr(field, "AXProtectedContent") as? Bool != true,
                      self.attr(owner as! AXUIElement, "AXProtectedContent") as? Bool != true else { return c.resume(returning: nil) }
                if !excerpt {
                    let text = self.attr(field, kAXSelectedTextAttribute) as? String
                    return c.resume(returning: text.map { ChatSample(text: String($0.prefix(1800)), identity: "") })
                }
                guard self.attr(field, kAXRoleAttribute) as? String == kAXTextAreaRole,
                      let length = self.attr(field, kAXNumberOfCharactersAttribute) as? Int, length >= 0 else { return c.resume(returning: nil) }
                var editor: ChatSample.Editor?
                if comparing {
                    let w = owner as! AXUIElement
                    let document = self.attr(w, kAXDocumentAttribute) as? String
                    let title = self.attr(w, kAXTitleAttribute) as? String
                    if let expected {
                        guard let original = expected.editor, CFEqual(original.field, field),
                              original.document == document, original.title == title else { return c.resume(returning: nil) }
                    }
                    editor = ChatSample.Editor(field: field, document: document, title: title)
                }
                let id = expected?.identity ?? UUID().uuidString
                if length == 0 { return c.resume(returning: ChatSample(text: "", identity: id, editor: editor)) }
                var range = CFRange(location: 0, length: min(1800, length))
                var value: CFTypeRef?
                guard let parameter = AXValueCreate(.cfRange, &range),
                      AXUIElementCopyParameterizedAttributeValue(field, kAXStringForRangeParameterizedAttribute as CFString,
                                                                 parameter, &value) == .success,
                      let text = value as? String else { return c.resume(returning: nil) }
                c.resume(returning: ChatSample(text: String(text.prefix(1800)), identity: id, editor: editor))
            }
        }
    }

    func focusedWindow(pid: pid_t) async -> Int? { await appWindow(pid, kAXFocusedWindowAttribute) }

    // The number of the app's window an attribute of its element names (its main or focused window).
    private func appWindow(_ pid: pid_t, _ name: String) async -> Int? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = axApp(pid)
                AXUIElementSetMessagingTimeout(app, self.timeout(pid))
                guard let v = self.attr(app, name), CFGetTypeID(v) == AXUIElementGetTypeID() else { return c.resume(returning: nil) }
                var n: CGWindowID = 0
                guard windowNumber(v as! AXUIElement, &n) == .success, n > 0 else { return c.resume(returning: nil) }
                c.resume(returning: Int(n))
            }
        }
    }

    // Ask only for standard title controls on a visible window. Relative coordinates follow the
    // hosted window while it moves. No edits to another process's controls or style mask.
    // Nil: the app didn't answer (busy), which says nothing of its buttons; empty: it answered and has none.
    // One thing is read after another, so a window moved meanwhile (another theme's page area came in as it opened) had its
    // first button right and the others off by the way it went, their covers beside them (2026-12-28): read again then, and
    // nil for one still on the move after that.
    func titleButtons(pid: pid_t, window: Int) async -> [CGRect]? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                var silent = false
                func value(_ element: AXUIElement, _ name: String) -> AnyObject? {
                    var v: AnyObject?
                    let e = silent ? .cannotComplete : AXUIElementCopyAttributeValue(element, name as CFString, &v)
                    if e != .success, e != .noValue, e != .attributeUnsupported { silent = true }
                    return e == .success ? v : nil
                }
                func position(_ element: AXUIElement) -> CGPoint? {
                    var point = CGPoint.zero
                    guard let v = value(element, kAXPositionAttribute), CFGetTypeID(v) == AXValueGetTypeID(),
                          AXValueGetValue(v as! AXValue, .cgPoint, &point) else { return nil }
                    return point
                }
                guard let element = self.element(pid, window), var origin = position(element) else { return c.resume(returning: nil) }
                let keys = [kAXCloseButtonAttribute, kAXMinimizeButtonAttribute, kAXZoomButtonAttribute, kAXFullScreenButtonAttribute]
                for _ in 0..<3 {
                    let listed = keys.compactMap { key -> CGRect? in
                        guard let button = value(element, key), CFGetTypeID(button) == AXUIElementGetTypeID() else { return nil }
                        let control = button as! AXUIElement
                        AXUIElementSetMessagingTimeout(control, Self.answers)
                        var size = CGSize.zero
                        guard let point = position(control), let v = value(control, kAXSizeAttribute),
                              CFGetTypeID(v) == AXValueGetTypeID(), AXValueGetValue(v as! AXValue, .cgSize, &size) else { return nil }
                        return CGRect(x: point.x - origin.x, y: point.y - origin.y, width: size.width, height: size.height)
                    }
                    guard let now = position(element), !silent else { break }
                    if now == origin { return c.resume(returning: listed) }
                    origin = now
                }
                c.resume(returning: nil)
            }
        }
    }

    // The cache stays on its own queue. Only the resolved element goes to a worker.
    // The engine serializes writes to that window and drains them before placement or return.
    private struct FrameTarget: @unchecked Sendable {
        let element: AXUIElement
        // `placed`: told as soon as its place is asked for, before a size its app can take long over.
        func apply(_ frame: CGRect, size: Bool, from: CGRect?, placed: (@Sendable () -> Void)?) -> AXError {
            var origin = frame.origin, extent = frame.size
            guard let p = AXValueCreate(.cgPoint, &origin), let s = AXValueCreate(.cgSize, &extent) else { return .failure }
            var first = AXError.success
            func set(_ name: String, _ v: AXValue) {
                let r = AXUIElementSetAttributeValue(element, name as CFString, v)
                if r != .success, first == .success { first = r }
            }
            // Keep the final position write after a resize. AppKit can shift the window to
            // keep it on screen. Skip redundant initial moves and size writes while dragging.
            // One that grows is sized first and then moved, one that gets smaller moved first: its far edge never leaves the
            // page's, and its buttons move in one quick step, not before or after an app's slow layout.
            let grows = size && from.map { $0.width < extent.width - 0.5 && $0.minX > origin.x } == true
            if from?.origin != origin, !grows { set(kAXPositionAttribute, p) }
            if first == .cannotComplete { return first }
            if !grows { placed?() }
            if size, from?.size != extent {
                set(kAXSizeAttribute, s)
                set(kAXPositionAttribute, p)
            }
            if grows {
                placed?()
                // (Sized where it was, macOS cut it at the display's edge: right only now.)
                set(kAXSizeAttribute, s)
            }
            return first
        }
    }

    func setFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool, live: Bool = false, from: CGRect? = nil, placed: (@Sendable () -> Void)? = nil) async -> AXError {
        guard !refuses, AXIsProcessTrusted(), frame.width.isFinite, frame.height.isFinite, frame.minX.isFinite, frame.minY.isFinite else { return .cannotComplete }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: .invalidUIElement) }
                let target = FrameTarget(element: e)
                guard live else { return c.resume(returning: target.apply(frame, size: size, from: nil, placed: placed)) }
                DispatchQueue.global(qos: .userInitiated).async {
                    c.resume(returning: target.apply(frame, size: size, from: from, placed: placed))
                }
            }
        }
    }

    // The window found again by its number (its windows, its main and focused ones, its children: as a first look), the
    // element found kept in place of the old one. Not found (not listed now): the old one kept as it was.
    func refresh(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                let old = self.elements[window]
                self.elements[window] = nil
                let found = self.find(pid, window) != nil
                if !found { self.elements[window] = old }
                c.resume(returning: found)
            }
        }
    }

    // The app made the front app: AXFrontmost on its application element (an attribute, never a click).
    func frontmost(pid: pid_t, allowed: @escaping @Sendable () -> Bool) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                let app = axApp(pid)
                AXUIElementSetMessagingTimeout(app, self.timeout(pid))
                guard allowed() else { return c.resume(returning: false) }
                c.resume(returning: AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success)
            }
        }
    }

    // A window raised only, nobody waiting for it: asked from any queue.
    func raiseNow(pid: pid_t, window: Int, allowed: @escaping @Sendable () -> Bool) {
        queue.async {
            guard !self.refuses, allowed(), let e = self.element(pid, window) else { return }
            _ = AXUIElementPerformAction(e, kAXRaiseAction as CFString)
        }
    }
    // The window raised and made its app's main one (actions and attributes, never a click). (`then`: the moment its app
    // has answered the raise, on this queue.)
    func raise(pid: pid_t, window: Int, allowed: @escaping @Sendable () -> Bool, then: (@Sendable () -> Void)? = nil) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        let late = DispatchTime.now() + 1.5
        return await withCheckedContinuation { c in
            queue.async {
                // (Asked long ago, behind others its app never answered: a dozen of them held the next placing of its window.)
                guard DispatchTime.now() < late, let e = self.element(pid, window), allowed() else { return c.resume(returning: false) }
                let said = AXUIElementPerformAction(e, kAXRaiseAction as CFString), raised = said == .success
                if raised { then?() }
                guard said != .cannotComplete, allowed() else { return c.resume(returning: false) }
                _ = AXUIElementSetAttributeValue(e, kAXMainAttribute as CFString, kCFBooleanTrue)
                c.resume(returning: raised)
            }
        }
    }

    // Made its app's main one: in front of that app's others, where they lie, so it's the one that comes as the app is
    // brought in front. (A raise puts it right under the active app's window: between a split's two apps, seen beside one of
    // them for two frames, 2026-12-23.)
    func makeMain(pid: pid_t, window: Int) async {
        guard !refuses, AXIsProcessTrusted() else { return }
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            queue.async {
                if let e = self.element(pid, window) { _ = AXUIElementSetAttributeValue(e, kAXMainAttribute as CFString, kCFBooleanTrue) }
                c.resume()
            }
        }
    }

    // The accessory policy can refuse NSRunningApplication.hide(). Change visibility
    // on the AX queue, with a bounded timeout and a fresh check of the launch.
    func setHidden(_ hidden: Bool, for launch: HostApp) async -> Bool {
        guard !refuses, launch.pid > 1, launch.pid != getpid(), AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let running = NSRunningApplication(processIdentifier: launch.pid),
                      launch.identifies(RealHostSystem.hostApp(running))
                else { return c.resume(returning: false) }
                let app = axApp(launch.pid)
                AXUIElementSetMessagingTimeout(app, 0.35)
                let ok = AXUIElementSetAttributeValue(app, kAXHiddenAttribute as CFString, hidden ? kCFBooleanTrue : kCFBooleanFalse)
                c.resume(returning: ok == .success)
            }
        }
    }

    // Public calls only, Stage Manager on: the apps `now` out of hiding, `front` in front, `out` into hiding, in one go.
    // An app slides only out of the strip: fully back before it's asked to the front, it has nothing to slide from.
    // AXHidden answers once the app is back (40 to 150 ms); NSRunningApplication's unhide() answers at once, and every
    // switch slid (0 of 8 against 9 of 9 on the real screen, 2026-12-23).
    func inPlace(_ now: [pid_t], front: pid_t, out: [pid_t]) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            // (On no app's own queue: behind what waits there for one that hangs, a second each, it held every switch.)
            DispatchQueue.global(qos: .userInteractive).async {
                func app(_ p: pid_t) -> AXUIElement { let a = axApp(p); AXUIElementSetMessagingTimeout(a, 0.6); return a }
                for p in now.filter({ $0 != front }) { AXUIElementSetAttributeValue(app(p), kAXHiddenAttribute as CFString, kCFBooleanFalse) }
                // (It doesn't answer: nothing is hidden for it. What was shown went, and nothing came in its place.)
                if AXUIElementSetAttributeValue(app(front), kAXHiddenAttribute as CFString, kCFBooleanFalse) == .cannotComplete { return c.resume(returning: false) }
                let ok = AXUIElementSetAttributeValue(app(front), kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success
                // (At once, not once the new one is seen in front: Stage Manager had begun its slide by then, 28 of 28.)
                // (One after the other: two at once, and one comes straight back as the other goes. But none waited for longer than
                // 0.2 s: one that hangs can't hide, and held the switch for 0.6 s.)
                for p in out {
                    let gone = DispatchSemaphore(value: 0)
                    DispatchQueue.global(qos: .userInteractive).async { AXUIElementSetAttributeValue(app(p), kAXHiddenAttribute as CFString, kCFBooleanTrue); gone.signal() }
                    _ = gone.wait(timeout: .now() + 0.2)
                }
                // (Hidden while still the active one, macOS may make Margin active in its place: asked again until the
                // new one is, every 20 ms, not `bring`'s 0.4 s.)
                let t0 = ProcessInfo.processInfo.systemUptime
                var steady = 0
                while steady < 3, ProcessInfo.processInfo.systemUptime - t0 < 0.35 {
                    if NSWorkspace.shared.frontmostApplication?.processIdentifier == front || (self.attr(app(front), kAXFrontmostAttribute) as? Bool) == true { steady += 1 } else {
                        steady = 0
                        AXUIElementSetAttributeValue(app(front), kAXFrontmostAttribute as CFString, kCFBooleanTrue)
                    }
                    usleep(steady > 0 ? 6000 : 20000)
                }
                c.resume(returning: ok)
            }
        }
    }

    // Its close button pressed (an action, never a click): Accessibility's answer (`.success`: taken), or `.noValue`
    // when the window or its close button isn't found.
    func close(pid: pid_t, window: Int) async -> AXError {
        guard !refuses, AXIsProcessTrusted() else { return .apiDisabled }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window), let b = self.attr(e, kAXCloseButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() else { return c.resume(returning: .noValue) }
                c.resume(returning: AXUIElementPerformAction(b as! AXUIElement, kAXPressAction as CFString))
            }
        }
    }

    // Whether its app asks something (HostSystem `asking`): a window of its that's modal (AXModal), or, unless `window` is 0,
    // a sheet over any of them (an AXSheet among its children). `window`: the one shown, modal or not no question itself
    // (`anyWindow`: none in particular). Its reads wait 0.25 s at most (an app busy elsewhere). Nil: the app doesn't answer.
    static let anyWindow = -1
    func asking(pid: pid_t, window: Int) async -> Bool? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = axApp(pid)
                AXUIElementSetMessagingTimeout(app, 0.25)
                guard let list = self.attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return c.resume(returning: nil) }
                func isSheet(_ e: AXUIElement) -> Bool { (self.attr(e, kAXRoleAttribute) as? String) == kAXSheetRole }
                func hasSheet(_ w: AXUIElement) -> Bool { ((self.attr(w, kAXChildrenAttribute) as? [AXUIElement]) ?? []).contains(where: isSheet) }
                var listed = Set<Int>()
                for w in list {
                    var n: CGWindowID = 0
                    AXUIElementSetMessagingTimeout(w, 0.25) // (6 s else)
                    if windowNumber(w, &n) == .success { listed.insert(Int(n)) }
                    if window == 0 || Int(n) != window, isSheet(w) || (self.attr(w, "AXModal") as? Bool) == true { return c.resume(returning: true) }
                    if window != 0, hasSheet(w) { return c.resume(returning: true) }
                }
                // (One on another Desktop, or of an app that's hidden, isn't listed: as it's known here.)
                c.resume(returning: window != 0 && self.elements.contains { $0.value.pid == pid && !listed.contains($0.key) && hasSheet($0.value.element) })
            }
        }
    }

    private func frame(of e: AXUIElement) -> CGRect? {
        var size = CGSize.zero
        guard let p = point(e, kAXPositionAttribute), let s = attr(e, kAXSizeAttribute), CFGetTypeID(s) == AXValueGetTypeID(), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
        return CGRect(origin: p, size: size)
    }
    // What its app asks, and where (top left): the sheets on its windows (one on another's too), and its modal windows. Nil:
    // the app doesn't answer. (An AXSheet's frame is the sheet as drawn, its window's is larger.)
    func questions(pid: pid_t) async -> [CGRect]? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = axApp(pid)
                AXUIElementSetMessagingTimeout(app, 0.25)
                guard let list = self.attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return c.resume(returning: nil) }
                var all: [CGRect] = []
                func sheets(on w: AXUIElement, _ depth: Int = 0) {
                    AXUIElementSetMessagingTimeout(w, 0.25)
                    for e in (self.attr(w, kAXChildrenAttribute) as? [AXUIElement]) ?? [] where (self.attr(e, kAXRoleAttribute) as? String) == kAXSheetRole {
                        if let f = self.frame(of: e) { all.append(f) }
                        if depth < 3 { sheets(on: e, depth + 1) }
                    }
                }
                var listed = Set<Int>()
                for w in list {
                    var n: CGWindowID = 0
                    if windowNumber(w, &n) == .success { listed.insert(Int(n)) }
                    sheets(on: w)
                    if (self.attr(w, "AXModal") as? Bool) == true, let f = self.frame(of: w) { all.append(f) }
                }
                // (One on another Desktop isn't listed: as it's known here.)
                for (n, e) in self.elements where e.pid == pid && !listed.contains(n) { sheets(on: e.element) }
                c.resume(returning: all)
            }
        }
    }

    // Brought back (AXMinimized cleared).
    func restore(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: false) }
                c.resume(returning: AXUIElementSetAttributeValue(e, kAXMinimizedAttribute as CFString, kCFBooleanFalse) == .success)
            }
        }
    }
    func forget(pid: pid_t) { queue.async { self.elements = self.elements.filter { $0.value.pid != pid } } }
}

// The quick focus of the pane click tap (PaneClickTap.swift), on the tap's own thread while a press waits: a pane's
// window made key through Accessibility, never a click: its app made the front app when it isn't (with that window alone,
// PanesActive.swift; AXFrontmost where that can't be), the
// window its app's main one (AXMain) and raised (AXRaise); key once its app is the front one with that window focused
// (both read from the app itself, every 1 ms by the tap). Only ever the pane's own window, found by its number: never
// a full-screen Safari window's toolbar, which is a window of its own. Each call bounded by the press's time left
// (Accessibility's messaging timeout, set on this class's own elements only: never the system-wide one, which would
// set every element's in Margin, HostAX's too), so a busy app never holds the input past the tap's cap. The panes'
// window elements looked up ahead on a queue of their own (`warm`); on the tap's thread only one missing at a press.
nonisolated final class AXPaneFocus: PaneFocusing, @unchecked Sendable {
    private let lock = NSLock()
    private var elements: [Int: (pid: pid_t, element: AXUIElement)] = [:]
    private let warmQueue = DispatchQueue(label: "margin.pane-click.warm", qos: .utility)
    let refuses = PrivateCalls.inTests
    private let activator: PaneActivator?
    init(activator: PaneActivator? = nil) { self.activator = activator }

    // A press in a split's window that lies under the one beside it: its keys and the press itself, with nothing raised.
    func keysOnly(pid: pid_t, window: Int, from: [Int]) -> Bool { !refuses && activator?.keysOnly(pid: pid, window: window, from: from) == true }
    func deliver(_ event: CGEvent, pid: pid_t, window: Int, origin: CGPoint) -> Bool {
        !refuses && activator?.deliver(event, pid: pid, window: window, origin: origin) == true
    }

    // A press on Margin's own panel: an event made afresh, put in AppKit's own queue in Margin (public calls only: no
    // records, nothing to another app, the window server never told).
    func deliverToPanel(_ event: CGEvent, pid: pid_t, window: Int, content: CGRect) -> Bool {
        !refuses && pid == getpid() && PanelEvents.queue(event, window: window, content: content)
    }

    // A window that stays put (StayPut.swift).
    func windowBounds(_ window: Int) -> CGRect? {
        guard !refuses, let n = CGWindowID(exactly: window), let b = (CGWindowListCopyWindowInfo(.optionIncludingWindow, n) as? [[String: Any]])?.first?[kCGWindowBounds as String],
              CFGetTypeID(b as CFTypeRef) == CFDictionaryGetTypeID() else { return nil }
        return CGRect(dictionaryRepresentation: b as! CFDictionary)
    }
    private let lookQueue = DispatchQueue(label: "margin.stay-put.look", qos: .userInteractive)
    private let backQueue = DispatchQueue(label: "margin.stay-put.back", qos: .userInteractive)
    func look(at point: CGPoint, _ its: PaneClickScene.Stay, top: CGFloat) -> GroundLook? {
        guard !refuses else { return nil }
        let look = GroundLook()
        lookQueue.async { look.set(self.under(point, its, top)) }
        return look
    }
    private func under(_ point: CGPoint, _ its: PaneClickScene.Stay, _ top: CGFloat) -> GroundLook.Under {
        func child(_ v: AnyObject?) -> AXUIElement? { v.flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil } }
        func role(_ e: AXUIElement) -> String { attr(e, kAXRoleAttribute) as? String ?? "" }
        func frame(_ e: AXUIElement) -> CGRect? {
            var at = CGPoint.zero, size = CGSize.zero
            guard let p = attr(e, kAXPositionAttribute), let s = attr(e, kAXSizeAttribute), CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID(),
                  AXValueGetValue(p as! AXValue, .cgPoint, &at), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
            return CGRect(origin: at, size: size)
        }
        func kids(_ e: AXUIElement) -> [AXUIElement] { ((attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []).prefix(60).map { $0 } }
        // A web app: its window alone is asked, for its title. Shown, level with its buttons: an ordinary title bar, with
        // nothing else in it.
        guard its.asks else {
            guard let w = element(pid: its.pid, window: its.window, until: now() + 0.2) else { return .unknown }
            AXUIElementSetMessagingTimeout(w, 0.1)
            if let icon = child(attr(w, kAXProxyAttribute)).flatMap(frame), icon.contains(point) { return .control }
            guard let title = child(attr(w, kAXTitleUIElementAttribute)).flatMap(frame), title.width > 0, abs(title.midY - top - its.bar / 2) < 6 else { return .unknown }
            return .ground("AXWindow", sure: true)
        }
        let app = axApp(its.pid)
        AXUIElementSetMessagingTimeout(app, 0.25)
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(app, Float(point.x), Float(point.y), &hit) == .success, let hit else { return .unknown }
        var found = GroundLook.Found(), window: AXUIElement?, control: AXUIElement?, at: AXUIElement? = hit
        while let e = at, found.path.count < 14 {
            AXUIElementSetMessagingTimeout(e, 0.1)
            let r = role(e)
            guard !r.isEmpty else { return .unknown }
            // (A tab: a radio button of its group's, alone in it or not.)
            if r == "AXTabGroup", found.path.last == "AXRadioButton" { found.single = kids(e).filter { role($0) == "AXRadioButton" }.count == 1 }
            // (Its knob and its arrows don't say whether it's on, it does.)
            if control == nil, r != "AXValueIndicator", GroundLook.pulled.contains(r) { control = e }
            found.path.append(r)
            if r == kAXWindowRole { window = e; break }
            at = child(attr(e, kAXParentAttribute))
        }
        guard let window else { return GroundLook.read(found) }
        func inside(_ e: AXUIElement, _ deep: Int) {
            guard deep > 0, let k = kids(e).first(where: { frame($0)?.contains(point) == true }) else { return }
            let r = role(k)
            found.inside.append(r)
            if control == nil, GroundLook.pulled.contains(r) { control = k }
            inside(k, deep - 1)
        }
        if control == nil, let first = found.path.first, first != kAXWindowRole, GroundLook.grounds.contains(first), first != "AXStaticText", first != "AXImage" { inside(hit, 2) }
        if let control { found.on = attr(control, kAXEnabledAttribute) as? Bool != false }
        // How low its title bar goes: to its toolbar's foot, else twice the middle of its three buttons.
        let bar = kids(window).first { role($0) == "AXToolbar" }
        found.toolbar = bar != nil
        found.below = !found.path.contains("AXToolbar") && point.y >= (bar.flatMap(frame)?.maxY ?? top + its.bar)
        if let title = child(attr(window, kAXTitleUIElementAttribute)) { found.title = true; found.isTitle = CFEqual(title, hit) }
        if !found.below, let icon = child(attr(window, kAXProxyAttribute)).flatMap(frame) { found.icon = icon.contains(point) }
        return GroundLook.read(found)
    }
    // (Whether it's the front app: answered on its main thread, and a web app makes nothing more of it.)
    func asks(pid: pid_t) -> AppAnswer? {
        guard !refuses else { return nil }
        let answer = AppAnswer()
        DispatchQueue.global(qos: .userInteractive).async {
            let app = axApp(pid)
            AXUIElementSetMessagingTimeout(app, Float(StayPut.busy))
            var v: AnyObject?
            if AXUIElementCopyAttributeValue(app, kAXFrontmostAttribute as CFString, &v) != .cannotComplete { answer.came(self.now()) }
        }
        return answer
    }
    func putBack(pid: pid_t, window: Int, _ frame: CGRect, size: Bool) {
        guard !refuses else { return }
        backQueue.async {
            guard let w = self.element(pid: pid, window: window, until: self.now() + 0.2) else { return }
            AXUIElementSetMessagingTimeout(w, 0.2)
            var origin = frame.origin, extent = frame.size
            func to(_ p: CGPoint) { var p = p; if let v = AXValueCreate(.cgPoint, &p) { AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, v) } }
            to(origin)
            // (While the button is down its app still has it where it was, and does nothing: the window server moved it. Put a
            // point beside its place first, it goes: 27.3, 2026-12-23.)
            if let at = self.windowBounds(window)?.origin, abs(at.x - origin.x) >= 0.5 || abs(at.y - origin.y) >= 0.5 {
                to(CGPoint(x: origin.x + (at.x > origin.x ? -1 : 1), y: origin.y))
                to(origin)
            }
            guard size, let s = AXValueCreate(.cgSize, &extent) else { return }
            AXUIElementSetAttributeValue(w, kAXSizeAttribute as CFString, s)
            if let p = AXValueCreate(.cgPoint, &origin) { AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, p) }
        }
    }

    func now() -> Double { Double(clock_gettime_nsec_np(CLOCK_UPTIME_RAW)) / 1e9 }
    func pause(_ seconds: Double) { if seconds > 0 { usleep(useconds_t(seconds * 1e6)) } }

    // A messaging timeout for what's left (5 ms at least, 150 at most); nil: no time left.
    private func timeout(_ until: Double) -> Float? {
        let left = until - now()
        return left <= 0 ? nil : Float(min(0.15, max(0.005, left)))
    }

    private func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    private func number(_ e: AnyObject?) -> Int? {
        guard let e, CFGetTypeID(e) == AXUIElementGetTypeID() else { return nil }
        var n: CGWindowID = 0
        return windowNumber(e as! AXUIElement, &n) == .success && n > 0 ? Int(n) : nil
    }

    func keyState(pid: pid_t, until: Double) -> (front: Bool, window: Int?)? {
        guard !refuses, let t = timeout(until) else { return nil }
        let app = axApp(pid)
        AXUIElementSetMessagingTimeout(app, t)
        guard let front = attr(app, kAXFrontmostAttribute) as? Bool else { return nil }
        guard let t2 = timeout(until) else { return (front, nil) }
        AXUIElementSetMessagingTimeout(app, t2)
        return (front, number(attr(app, kAXFocusedWindowAttribute)))
    }

    // Its element by its number: kept, else read from its app's windows (`until`: the time it may take).
    private func element(pid: pid_t, window: Int, until: Double) -> AXUIElement? {
        lock.lock()
        let kept = elements[window]
        lock.unlock()
        if let kept, kept.pid == pid { return kept.element }
        guard let t = timeout(until) else { return nil }
        let app = axApp(pid)
        AXUIElementSetMessagingTimeout(app, t)
        guard let list = attr(app, kAXWindowsAttribute) as? [AXUIElement], let found = list.first(where: { number($0) == window }) else { return nil }
        lock.lock()
        elements[window] = (pid, found)
        lock.unlock()
        return found
    }

    func focus(pid: pid_t, window: Int, frontmost: Bool, until: Double) -> Bool {
        guard !refuses else { return false }
        // (That window alone, as at a switch: Accessibility's way brings every window of its app, and a page made ready ahead for
        // the other half came over the app there, black, at each click in the page beside it, 2026-12-25.)
        let alone = frontmost && activator?.becomesFront(pid: pid, window: window) == true
        var asked = alone
        if frontmost, !alone, let t = timeout(until) {
            let app = axApp(pid)
            AXUIElementSetMessagingTimeout(app, t)
            asked = AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success
        }
        // (Its app the front one by then with no key window yet: that one has the keys, its element found or not.)
        defer { if alone { activator?.takesKeys(pid: pid, window: window) } }
        guard let w = element(pid: pid, window: window, until: until) else { return asked }
        if let t = timeout(until) {
            AXUIElementSetMessagingTimeout(w, t)
            asked = AXUIElementSetAttributeValue(w, kAXMainAttribute as CFString, kCFBooleanTrue) == .success || asked
        }
        if let t = timeout(until) {
            AXUIElementSetMessagingTimeout(w, t)
            asked = AXUIElementPerformAction(w, kAXRaiseAction as CFString) == .success || asked
        }
        // (A stale element, its window gone from Accessibility's list since: looked up again at the next press.)
        if !asked {
            lock.lock()
            if elements[window]?.element === w { elements[window] = nil }
            lock.unlock()
        }
        return asked
    }

    // The window server's on-screen windows above the pane's, front to back (its own list: no permission), the first
    // that holds the point and shows (alpha above 0), none of Margin's own.
    func cover(at point: CGPoint, above window: Int, except: [Int]) -> PaneClickCover? {
        guard let n = CGWindowID(exactly: window), let list = CGWindowListCopyWindowInfo(.optionOnScreenAboveWindow, n) as? [[String: Any]] else { return nil }
        for w in list {
            guard let number = (w[kCGWindowNumber as String] as? NSNumber)?.intValue, !except.contains(number) else { continue }
            if let alpha = (w[kCGWindowAlpha as String] as? NSNumber)?.doubleValue, alpha <= 0 { continue }
            if PaneClick.overlay(layer: (w[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0) { continue }
            guard let b = w[kCGWindowBounds as String], CFGetTypeID(b as CFTypeRef) == CFDictionaryGetTypeID(),
                  let r = CGRect(dictionaryRepresentation: b as! CFDictionary), r.contains(point) else { continue }
            return PaneClickCover(window: number, pid: (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value ?? 0,
                                  layer: (w[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0, bounds: r)
        }
        return nil
    }

    func strange(above window: Int, besides: Set<pid_t>) -> Bool {
        guard !refuses, let n = CGWindowID(exactly: window), let list = CGWindowListCopyWindowInfo(.optionOnScreenAboveWindow, n) as? [[String: Any]] else { return false }
        func number(_ w: [String: Any], _ key: CFString) -> Double { (w[key as String] as? NSNumber)?.doubleValue ?? 0 }
        return list.contains { w in
            let pid = pid_t(number(w, kCGWindowOwnerPID))
            return number(w, kCGWindowLayer) == 0 && number(w, kCGWindowAlpha) > 0 && pid != getpid() && !besides.contains(pid)
        }
    }

    // (Who the keys are with. Margin knows of itself (`ours`), and only the others are asked, each with a limit of its own: the
    // whole system asked for it asks Margin too, on this thread, and ended it, 2026-12-27.)
    func free(_ panes: [PaneClickScene.Pane], ours: Bool, until: Double) -> Bool {
        guard !refuses, ![CGMouseButton.left, .right, .center].contains(where: { CGEventSource.buttonState(.combinedSessionState, button: $0) }) else { return false }
        let by = min(until, now() + 0.05), pids = Set(panes.map(\.pid))
        if !ours {
            var asked = Set<pid_t>(), its: Int??
            for p in panes where its == nil && asked.insert(p.pid).inserted { if let s = keyState(pid: p.pid, until: by), s.front { its = .some(s.window) } }
            guard let its else { return false }
            // (In a window of that app's own that's no pane: its settings, a question it asks.)
            if let its, !panes.contains(where: { $0.window == its }) { return false }
        }
        let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).map { w in
            func number(_ key: CFString) -> Double { (w[key as String] as? NSNumber)?.doubleValue ?? 0 }
            return PaneClick.Over(pid: pid_t(number(kCGWindowOwnerPID)), layer: Int(number(kCGWindowLayer)), alpha: number(kCGWindowAlpha))
        }
        guard !PaneClick.menuOpen(list, of: pids.union([getpid()])) else { return false }
        // (A search field over everything has them while the pane's app stays the front one, and only its own app says so.)
        for pid in PaneClick.mayHaveKeys(list, besides: pids.union([getpid()])) {
            guard let t = timeout(by) else { return false }
            let app = axApp(pid)
            AXUIElementSetMessagingTimeout(app, min(t, 0.03))
            guard let w = attr(app, kAXFocusedWindowAttribute), CFGetTypeID(w) == AXUIElementGetTypeID() else { continue }
            AXUIElementSetMessagingTimeout(w as! AXUIElement, min(t, 0.03))
            // (An app that isn't in front names its main window there, with no keys: one that floats would keep them for good.)
            if (attr(app, kAXFrontmostAttribute) as? Bool) == true || (attr(w as! AXUIElement, kAXMainAttribute) as? Bool) == false { return false }
        }
        return true
    }

    // The tap runs off the main thread. A busy app must never block the
    // pointer indefinitely. A late reply only signals this one lookup and
    // cannot deliver an event or approve a subsequent click.
    func panelHit(at point: CGPoint, panel: PaneClickScene.Panel) -> Bool {
        guard !refuses, panel.pid == getpid(), panel.window > 0, !Thread.isMainThread else { return false }
        let done = DispatchSemaphore(value: 0)
        let hit = OSAllocatedUnfairLock(initialState: false)
        let until = DispatchTime.now() + .milliseconds(4)
        let main = CFRunLoopGetMain()
        CFRunLoopPerformBlock(main, CFRunLoopMode.commonModes.rawValue) {
            defer { done.signal() }
            MainActor.assumeIsolated {
                guard DispatchTime.now() < until,
                      let target = NSApp.window(withWindowNumber: panel.window) as? MarginPanel,
                      target.isVisible, target.isOnActiveSpace, !target.ignoresMouseEvents,
                      MarginWindowGeometry.content(of: target.frame) == panel.content,
                      NSWindow.windowNumber(at: ScreenGeometry.topLeftPoint(point), belowWindowWithWindowNumber: 0) == panel.window else { return }
                hit.withLock { $0 = true }
            }
        }
        CFRunLoopWakeUp(main)
        return done.wait(timeout: until) == .success && hit.withLock { $0 }
    }

    // (AppKit's hit test, on the main thread, waited for as `panelHit` is.)
    func paneHit(at point: CGPoint, window: Int, own: [Int]) -> Bool? {
        guard !refuses, window > 0, !Thread.isMainThread else { return nil }
        let done = DispatchSemaphore(value: 0)
        let hit = OSAllocatedUnfairLock<Int?>(initialState: nil)
        let until = DispatchTime.now() + .milliseconds(12)
        CFRunLoopPerformBlock(CFRunLoopGetMain(), CFRunLoopMode.commonModes.rawValue) {
            defer { done.signal() }
            MainActor.assumeIsolated {
                guard DispatchTime.now() < until else { return }
                let number = NSWindow.windowNumber(at: ScreenGeometry.topLeftPoint(point), belowWindowWithWindowNumber: 0)
                hit.withLock { $0 = number }
            }
        }
        CFRunLoopWakeUp(CFRunLoopGetMain())
        guard done.wait(timeout: until) == .success, let number = hit.withLock({ $0 }) else { return nil }
        return number == window || own.contains(number)
    }

    func warm(_ panes: [PaneClickScene.Pane]) {
        let keep = Dictionary(panes.map { ($0.window, $0.pid) }, uniquingKeysWith: { a, _ in a })
        lock.lock()
        elements = elements.filter { keep[$0.key] == $0.value.pid }
        let missing = panes.filter { elements[$0.window] == nil }
        lock.unlock()
        guard !refuses, !missing.isEmpty, AXIsProcessTrusted() else { return }
        warmQueue.async {
            for p in missing { _ = self.element(pid: p.pid, window: p.window, until: self.now() + 0.5) }
        }
    }
}

final class RealHostSystem: HostSystem {
    private let calls: HostPrivate
    private let sky: SkyLight
    private let spacesRW: SkyLightSpaces
    private let freezer: Freezer?
    private let input = InputTimes()
    private let sidebarMenu: () -> SidebarMenu?
    private let ax = HostAX()
    private var listeners: [pid_t: UnsafeRawPointer] = [:]
    private var quitObserver: NSObjectProtocol?
    var onAppQuit: ((pid_t) -> Void)?
    // The front app changed in one step (PanesActive.swift): made when its calls passed.
    let activator: PaneActivator?

    // The screen held still by a freeze (true) and shown again (false), as the freezer reports each (a reveal of Margin's
    // or its watchdog's): Margin's own windows' theme covers hold their reveal meanwhile (ShellHost).
    var screenHeld: ((Bool) -> Void)?

    init(calls: HostPrivate, sky: SkyLight, spaces: SkyLightSpaces, freezer: Freezer?, sidebarMenu: @escaping () -> SidebarMenu?) {
        activator = calls.hasPanesActive && !PrivateCalls.inTests
            ? PaneActivator(calls: calls, said: { line in DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.warn(line) } } }) : nil
        self.calls = calls
        self.sky = sky
        self.spacesRW = spaces
        self.freezer = freezer
        self.sidebarMenu = sidebarMenu
        quitObserver = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: .main) { [weak self] note in
            guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else { return }
            let pid = app.processIdentifier
            MainActor.assumeIsolated { self?.onAppQuit?(pid) }
        }
        freezer?.delegate = self
        _ = heard()
    }

    deinit {
        if let quitObserver { NSWorkspace.shared.notificationCenter.removeObserver(quitObserver) }
    }

    func now() -> Double { ProcessInfo.processInfo.systemUptime }
    func sleep(_ seconds: Double) async { try? await Task.sleep(nanoseconds: UInt64(max(0, seconds) * 1_000_000_000)) }

    nonisolated fileprivate static func hostApp(_ a: NSRunningApplication) -> HostApp? {
        guard !a.isTerminated, let bundle = a.bundleIdentifier else { return nil }
        // LaunchServices doesn't always publish launchDate for accessory
        // apps. A PID and bundle alone aren't enough for a whole-app write.
        let started = a.launchDate ?? StartTrace.started(a.processIdentifier)
        return HostApp(pid: a.processIdentifier, bundleId: bundle, launchedAt: started?.timeIntervalSince1970)
    }

    func running(bundleId: String) -> [HostApp] {
        NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).compactMap(Self.hostApp)
    }

    func app(pid: pid_t) -> HostApp? { runningApp(pid).flatMap(Self.hostApp) }
    // (EPERM: it runs, as another user's; ESRCH: gone.)
    func processRuns(pid: pid_t) -> Bool { pid > 0 && (kill(pid, 0) == 0 || errno == EPERM) }

    func policy(pid: pid_t) -> HostPolicy? {
        guard let a = runningApp(pid) else { return nil }
        switch a.activationPolicy {
        case .regular: return .regular
        case .accessory: return .accessory
        case .prohibited: return .prohibited
        @unknown default: return nil
        }
    }

    // A foreground app shipped inside an agent may not have registered with LaunchServices yet.
    var embeddedApp: ((String) -> URL?)?
    private func applicationURL(_ bundleId: String) -> URL? {
        NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId) ?? embeddedApp?(bundleId)
    }

    // Defaults on argv are an AppKit convention. Other runtimes can reject them or open them as document names. So only for
    // macOS's own apps and for a sandboxed one that carries none of those runtimes: a sandboxed app has no command line of its
    // own (a terminal, an editor started from one). The browser has its own contract.
    nonisolated static func acceptsDefaults(_ url: URL) -> Bool {
        let path = url.resolvingSymlinksInPath().path
        if path.hasPrefix("/System/") { return true }
        return argued.withLock { known in
            if let its = known[path] { return its }
            let its = sandboxed(path) && !carriesRuntime(path)
            known[path] = its
            return its
        }
    }
    private nonisolated static let argued = OSAllocatedUnfairLock<[String: Bool]>(initialState: [:])
    private nonisolated static func sandboxed(_ path: String) -> Bool {
        var code: SecStaticCode?, info: CFDictionary?
        guard SecStaticCodeCreateWithPath(URL(fileURLWithPath: path) as CFURL, [], &code) == errSecSuccess, let code,
              SecCodeCopySigningInformation(code, SecCSFlags(rawValue: kSecCSRequirementInformation), &info) == errSecSuccess else { return false }
        return ((info as? [String: Any])?[kSecCodeInfoEntitlementsDict as String] as? [String: Any])?["com.apple.security.app-sandbox"] as? Bool == true
    }
    // Electron, a Chromium or Firefox of its own, Qt, Java, Flutter, Unity.
    nonisolated static func carriesRuntime(_ path: String) -> Bool {
        let its = (try? FileManager.default.contentsOfDirectory(atPath: path + "/Contents/Frameworks")) ?? []
        let runs = ["Electron Framework", "Chromium Embedded", "QtCore", "FlutterMacOS", "UnityPlayer", "libjvm", "nwjs"]
        return its.contains { f in runs.contains { f.hasPrefix($0) } || f.hasSuffix(" Framework.framework") }
            || ["Contents/MacOS/XUL", "Contents/runtime", "Contents/jre", "Contents/Resources/app.asar"].contains { FileManager.default.fileExists(atPath: path + "/" + $0) }
    }

    // (Chrome's, Edge's and Firefox's own: their command line, Host.swift `ItemBrowser`.)
    private func launchArguments(_ arguments: [String], for bundleId: String, at url: URL) -> [String] {
        bundleId == safariIdentifier || HostTarget.isItemBrowser(bundle: bundleId) || Self.acceptsDefaults(url) ? arguments : []
    }

    // Since 27.3 we cannot move an individually hidden launch out of its Space.
    // Keep activation off. An early Safari launch stays hidden until its
    // normal open, which asks the extension for a new window of our own.
    func launchDockless(bundleId: String, arguments: [String], hidden: Bool) -> Bool {
        guard !Self.blocksLaunch(running(bundleId: bundleId), runs: { self.processRuns(pid: $0) }),
              let url = applicationURL(bundleId) else { return false }
        let arguments = launchArguments(arguments, for: bundleId, at: url)
        return calls.launchDockless(url, arguments: arguments, hidden: hidden) { [weak self] ok in
            if !ok { Task { @MainActor [weak self] in
                Diagnostics.warn("host: LaunchServices didn't start \(bundleId) with no Dock icon")
                self?.startsPublicly(bundleId, url, arguments, hidden)
            } }
        }
    }
    // Refused and not running: by the public call.
    private func startsPublicly(_ bundleId: String, _ url: URL, _ arguments: [String], _ hidden: Bool) {
        guard !PrivateCalls.inTests, !PublicOnly.lost.contains(.open), !Self.blocksLaunch(running(bundleId: bundleId), runs: { self.processRuns(pid: $0) }) else { return }
        PublicCalls.start(url, arguments: arguments, hidden: hidden) { ok, error in
            Task { @MainActor in Diagnostics.note("host: \(bundleId) by the public open: \(ok ? "started" : "not started (\((error as NSError?)?.code ?? 0))")") }
        }
    }

    func launchDocked(bundleId: String, arguments: [String], hidden: Bool) -> Bool {
        guard let url = applicationURL(bundleId) else { return false }
        let arguments = launchArguments(arguments, for: bundleId, at: url)
        return calls.launchDocked(url, arguments: arguments, hidden: hidden) { [weak self] ok in
            if !ok { Task { @MainActor [weak self] in
                Diagnostics.note("host: LaunchServices' open of \(bundleId) with its Dock icon answered no (a running instance it made a regular app may answer so)")
                self?.startsPublicly(bundleId, url, arguments, hidden)
            } }
        }
    }

    // Whether an instance already running stops a launch: only one whose process still runs. NSWorkspace can still list
    // an app for a moment after its process ended (2026-11-20 12:16:42: Weather's exit heard, its new launch refused
    // 2 ms on, "couldn't be started with no Dock icon"); the engine waits for that exit, then launches.
    nonisolated static func blocksLaunch(_ listed: [HostApp], runs: (pid_t) -> Bool) -> Bool {
        listed.contains { runs($0.pid) }
    }

    func terminate(pid: pid_t) -> Bool {
        guard !PrivateCalls.inTests, let a = NSRunningApplication(processIdentifier: pid), !a.isTerminated else { return false }
        ax.forget(pid: pid)
        return a.terminate()
    }

    private func runningApp(_ pid: pid_t) -> NSRunningApplication? { NSRunningApplication(processIdentifier: pid).flatMap { $0.isTerminated ? nil : $0 } }
    // The managed Spaces, parsed (SLSCopyManagedDisplaySpaces).
    private func readDisplays() -> [DisplaySpaces]? { spacesRW.displays() }

    func asking(pid: pid_t, window: Int) async -> Bool? { await ax.asking(pid: pid, window: window) }

    func isHidden(pid: pid_t) -> Bool? {
        guard let a = runningApp(pid) else { return nil }
        return a.isHidden
    }

    func setHidden(_ hidden: Bool, for app: HostApp) async -> Bool {
        await ax.setHidden(hidden, for: app)
    }

    func unhide(pid: pid_t) -> Bool {
        guard !PrivateCalls.inTests, let a = NSRunningApplication(processIdentifier: pid), !a.isTerminated else { return false }
        return a.unhide()
    }
    func hide(pid: pid_t) { if !PrivateCalls.inTests { NSRunningApplication(processIdentifier: pid)?.hide() } }
    func bundleURL(pid: pid_t) -> URL? { NSRunningApplication(processIdentifier: pid)?.bundleURL }
    var stageManager: Bool { StageStay.stageManager }
    var marksStages: Bool { StageStay.allowed }
    var spansDisplays: Bool { !NSScreen.screensHaveSeparateSpaces }
    func screens() -> [HostScreen] { NSScreen.screens.map { HostScreen(all: ScreenGeometry.appKitRect($0.frame), free: ScreenGeometry.appKitRect($0.visibleFrame), bar: DesktopLook.top(of: $0)) } }
    // (Only with Accessibility on: without it no key is heard, and macOS could ask the person for one more permission. Given
    // while Margin runs, it listens from the next question on.)
    private func heard() -> InputTimes { if !input.listens, trusted { input.start() }; return input }
    func clicked(within seconds: Double) -> CGPoint? { heard().clicked(within: seconds) }
    func hearsCommand(_ then: @escaping @MainActor (Bool) -> Void) { heard().commandChanged = { down in MainActor.assumeIsolated { then(down) } } }
    func commandKey(within seconds: Double) -> Bool {
        CGEventSource.flagsState(.combinedSessionState).contains(.maskCommand) || heard().command(within: seconds)
    }
    // (Its count is brought up to date once a second only.)
    var typing: Bool { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .keyDown) < 1.1 && !commandKey(within: 1.5) }
    func order() -> [Int] { MarginWindowController.serverOrder() }
    var buttonsDown: Bool { PointerWatch.buttonsDown }
    var trusted: Bool { SafariAX.trusted }

    // Sent off the main thread, its answer waited for (at most `reopenAnswerWait`), never interacting, and what came of
    // it said in the log: answered (the app took it: its handler ran), sent and not answered in time, refused by the
    // system (errAEEventNotPermitted -1743: Automation would need its entitlement and the person's consent), or not
    // delivered (its process gone). Seen 2026-11-17 on the real screen without the apple-events entitlement: Chameleon
    // logged each reopen at once, the Phone's UIKit logged `aevt/rapp` and came forward (a reopen is one of the events
    // a hardened app sends without Automation's consent). True: sent to a running app (the answer is the log's).
    nonisolated static let reopenAnswerWait = 1.0
    private let reopenQueue = DispatchQueue(label: "margin.host.reopen", qos: .userInitiated)
    func reopen(pid: pid_t) -> Bool {
        guard !PrivateCalls.inTests, let a = NSRunningApplication(processIdentifier: pid), !a.isTerminated else { return false }
        let bundle = a.bundleIdentifier ?? "pid \(pid)"
        reopenQueue.async { Self.sendReopen(pid: pid, bundle: bundle) }
        return true
    }
    nonisolated private static func sendReopen(pid: pid_t, bundle: String) {
        let event = NSAppleEventDescriptor(eventClass: AEEventClass(kCoreEventClass), eventID: AEEventID(kAEReopenApplication),
                                           targetDescriptor: NSAppleEventDescriptor(processIdentifier: pid), returnID: AEReturnID(kAutoGenerateReturnID),
                                           transactionID: AETransactionID(kAnyTransactionID))
        guard let desc = event.aeDesc else { return }
        var reply = AEDesc()
        let t0 = ProcessInfo.processInfo.systemUptime
        let err = AESendMessage(desc, &reply, AESendMode(kAEWaitReply | kAENeverInteract), Int(reopenAnswerWait * 60))
        AEDisposeDesc(&reply)
        let ms = Int(((ProcessInfo.processInfo.systemUptime - t0) * 1000).rounded())
        let said: String
        switch Int(err) {
        case Int(noErr): said = "delivered: answered in \(ms) ms"
        case Int(errAETimeout): said = "sent, not answered within \(ms) ms (the app's handler hadn't run)"
        case -1743: said = "REFUSED by the system (error -1743: Automation's entitlement and the person's consent would be needed)"
        case Int(procNotFound), Int(connectionInvalid): said = "not delivered (error \(err): its process is gone)"
        default: said = "error \(err) after \(ms) ms"
        }
        DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.note("host: a reopen (kAEReopenApplication) to \(bundle) (pid \(pid)): \(said)") } }
    }

    func frontApp() -> pid_t? { NSWorkspace.shared.frontmostApplication?.processIdentifier }

    // ---- the front app, as the window server has it ----
    func frontProcess() -> pid_t? { activator?.frontProcess() }
    func becomesFront(pid: pid_t, window: Int) -> Bool { activator?.becomesFront(pid: pid, window: window) ?? false }
    func allFront(pid: pid_t) -> Bool { activator?.allFront(pid: pid) ?? false }
    func takesKeys(pid: pid_t, window: Int) { activator?.takesKeys(pid: pid, window: window) }
    func keysOnly(pid: pid_t, window: Int, from: [Int]) -> Bool { activator?.keysOnly(pid: pid, window: window, from: from) ?? false }
    var frontsAtOnce: Bool { activator?.refused == false }

    func heldModifierKeys() -> [String] {
        // (The session's state: what apps read as they start, the window server's own keys included.)
        let f = CGEventSource.flagsState(.combinedSessionState)
        return [(CGEventFlags.maskControl, "control"), (.maskAlternate, "option"), (.maskShift, "shift"), (.maskCommand, "command")]
            .filter { f.contains($0.0) }.map(\.1)
    }
    func pointer() -> CGPoint? { PointerWatch.location }

    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        guard let menu = sidebarMenu() else { return (false, "Safari's menus aren't pressed here") }
        guard NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return (false, "Safari isn't running") }
        return await withCheckedContinuation { c in menu.rebuildToolbars(pid: pid) { c.resume(returning: ($0, $1)) } }
    }
    func showSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        guard let menu = sidebarMenu() else { return (false, "Safari's menus aren't pressed here") }
        return await withCheckedContinuation { c in menu.showToolbars(pid: pid) { c.resume(returning: ($0, $1)) } }
    }
    func hideSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        guard let menu = sidebarMenu() else { return (false, "Safari's menus aren't pressed here") }
        return await withCheckedContinuation { c in menu.hideToolbars { c.resume(returning: ($0, $1)) } }
    }
    // KERN_PROCARGS2: its argument count, its executable's path, then each argument, NUL-ended (a process of the same
    // user's: no permission).
    func processArguments(pid: pid_t) -> [String]? {
        var mib: [Int32] = [CTL_KERN, KERN_PROCARGS2, pid]
        var size = 0
        guard sysctl(&mib, 3, nil, &size, nil, 0) == 0, size > 4, size < 1 << 22 else { return nil }
        var buf = [UInt8](repeating: 0, count: size)
        guard sysctl(&mib, 3, &buf, &size, nil, 0) == 0, size > 4 else { return nil }
        let argc = Int(buf.withUnsafeBytes { $0.load(as: Int32.self) })
        var i = 4
        while i < size, buf[i] != 0 { i += 1 } // its executable's path
        while i < size, buf[i] == 0 { i += 1 }
        var out: [String] = []
        while i < size, out.count < argc {
            let start = i
            while i < size, buf[i] != 0 { i += 1 }
            out.append(String(decoding: buf[start..<i], as: UTF8.self))
            i += 1
        }
        return out.count == argc ? Array(out.dropFirst()) : nil
    }

    func serverWindows(pid: pid_t) -> [ServerWindow]? { CGWindowSource().read(of: [pid])?.filter { $0.pid == pid } }
    func onScreenWindows() -> [ServerWindow]? { CGWindowSource().onScreen() }
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)? {
        guard number > 0, let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, CGWindowID(number)) as? [[String: Any]],
              let w = list.first(where: { ($0[kCGWindowNumber as String] as? NSNumber)?.intValue == number }) else { return nil }
        return ((w[kCGWindowIsOnscreen as String] as? NSNumber)?.boolValue ?? false, (w[kCGWindowAlpha as String] as? NSNumber)?.doubleValue ?? 1)
    }
    func screenAway() -> Bool {
        if CGDisplayIsAsleep(CGMainDisplayID()) != 0 { return true }
        guard let session = CGSessionCopyCurrentDictionary() as? [String: Any] else { return false }
        if session["CGSSessionScreenIsLocked"] as? Bool == true { return true }
        return session[kCGSessionOnConsoleKey as String] as? Bool == false
    }
    func bounds(window: Int) -> CGRect? { sky.modelBounds(of: window) }
    // Read each millisecond, off the main thread: what follows it is on the screen in the same frame as the window. (Read
    // each 8 ms on the main thread it was a frame behind at every step, the real Mac 2026-12-22. A read is some 10 µs.)
    // (Several windows at once, a split's: one after the other the second was up to 0.2 s behind.)
    nonisolated private static let watching = DispatchQueue(label: "margin.window-sizes", qos: .userInteractive, attributes: .concurrent)
    func changed(window: Int, from seen: CGRect?, within seconds: Double) async -> CGRect? {
        let sky = self.sky, every = useconds_t(PublicOnly.lost.contains(.bounds) ? 8000 : 2000), until = DispatchTime.now().uptimeNanoseconds + UInt64(max(0, seconds) * 1e9)
        return await withCheckedContinuation { done in
            Self.watching.async {
                while let now = sky.modelBounds(of: window) {
                    if now != seen { return done.resume(returning: now) }
                    guard DispatchTime.now().uptimeNanoseconds < until else { break }
                    usleep(every)
                }
                done.resume(returning: nil)
            }
        }
    }
    func spaces(window: Int) -> [UInt64]? { spacesRW.spaces(of: window) }
    func orderedIn(window: Int) -> Bool? { sky.orderedIn(window) }
    func associatedWindows(_ window: Int) -> [Int]? { sky.associatedWindows(window) }
    func corners(window: Int) -> [CGFloat]? { sky.cornerRadii(of: window) }
    func attached(pid: pid_t, at point: CGPoint) async -> AttachedWindow? {
        await withCheckedContinuation { done in
            DispatchQueue.global(qos: .userInteractive).async {
                func value(_ e: AXUIElement, _ name: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil }
                let app = axApp(pid)
                AXUIElementSetMessagingTimeout(app, 0.3)
                var hit: AXUIElement?, role = ""
                let t0 = DispatchTime.now().uptimeNanoseconds
                AXUIElementCopyElementAtPosition(app, Float(point.x), Float(point.y), &hit)
                for _ in 0..<60 { // (a page in a popover lies deep)
                    guard let e = hit, DispatchTime.now().uptimeNanoseconds - t0 < 500_000_000 else { role = ""; break }
                    AXUIElementSetMessagingTimeout(e, 0.1)
                    role = value(e, kAXRoleAttribute) as? String ?? ""
                    if role.isEmpty || role == kAXWindowRole || role == kAXPopoverRole || role == kAXSheetRole { break }
                    hit = value(e, kAXParentAttribute).flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
                }
                guard role == kAXSheetRole, let e = hit else { return done.resume(returning: role == kAXPopoverRole ? .popover : role == kAXWindowRole ? .other : nil) }
                var p = CGPoint.zero, s = CGSize.zero
                func read(_ name: String, _ type: AXValueType, _ into: UnsafeMutableRawPointer) -> Bool { value(e, name).flatMap { CFGetTypeID($0) == AXValueGetTypeID() ? ($0 as! AXValue) : nil }.map { AXValueGetValue($0, type, into) } ?? false }
                done.resume(returning: .sheet(read(kAXPositionAttribute, .cgPoint, &p) && read(kAXSizeAttribute, .cgSize, &s) ? CGRect(origin: p, size: s) : nil))
            }
        }
    }
    func spaceType(_ space: UInt64) -> Int? { calls.spaceType(space) ?? display(of: space)?.spaces.first { $0.id == space }?.type }

    var goesToWindows: Bool { OwnDesktop.goesToWindows }
    func besides(space: UInt64) -> (left: Bool, right: Bool)? {
        guard let all = display(of: space)?.spaces, let at = all.firstIndex(where: { $0.id == space }) else { return nil }
        return (at > 0, at < all.count - 1)
    }
    private func display(of space: UInt64) -> DisplaySpaces? {
        readDisplays()?.first { $0.spaces.contains { $0.id == space } }
    }

    func spaceExists(_ space: UInt64) -> Bool? {
        guard let displays = readDisplays() else { return nil }
        return displays.contains { $0.spaces.contains { $0.id == space } }
    }

    func currentSpace(onDisplayOf space: UInt64) -> UInt64? { display(of: space)?.current }

    func assign(_ launch: HostApp, to space: UInt64) -> Bool {
        guard !PrivateCalls.inTests, launch.launchedAt != nil, launch.identifies(app(pid: launch.pid)) else { return false }
        // (0: none in particular any more.)
        if space != 0 { guard let kind = spaceType(space), kind == ManagedSpace.desktopType || kind == ManagedSpace.fullScreenType else { return false } }
        return sky.assignProcess(launch.pid, to: space)
    }
    func keepsDesktop(bundle: String) -> Bool {
        guard !PrivateCalls.inTests else { return false }
        let its = CFPreferencesCopyValue("app-bindings" as CFString, "com.apple.spaces" as CFString, kCFPreferencesCurrentUser, kCFPreferencesAnyHost) as? [String: Any]
        return its?.keys.contains { $0.caseInsensitiveCompare(bundle) == .orderedSame } == true
    }

    func freeze() -> Bool {
        guard let freezer else { return false }
        if case .frozen = freezer.freeze() { return true }
        return false
    }
    // (Margin's own window's last changes committed first, its ground's holes among them: the screen shows the windows
    // as they are when it's revealed, and a change still waiting for this turn's end would be a frame late.)
    func reveal() {
        if freezer?.isLive == true { CATransaction.flush() }
        freezer?.reveal(.ready)
    }
    var freezeLive: Bool { freezer?.isLive == true }

    func watchOpens(pid: pid_t, _ heard: @escaping (Int32) -> Void) -> Bool {
        guard listeners[pid] == nil else { return true }
        let token = calls.listen(pid: pid) { code in
            DispatchQueue.main.async { MainActor.assumeIsolated { heard(code) } }
        }
        guard let token else { return false }
        listeners[pid] = token
        return true
    }

    func stopWatchingOpens(pid: pid_t) {
        guard let token = listeners.removeValue(forKey: pid) else { return }
        calls.stopListening(token, pid: pid)
    }
}

// (The freezer's reports, on the main actor: a freeze held, or revealed by Margin or by its own watchdog.)
extension RealHostSystem: FreezerDelegate {
    func freezer(_ freezer: Freezer, reported: FreezeReport) {
        switch reported {
        case .froze: screenHeld?(true)
        case let .revealed(_, why, heldMs), let .revealFailed(_, why, _, _, heldMs):
            // (Its watchdog's reveal said, with how long it held: what was under way after it was seen.)
            if why == .watchdog { Diagnostics.warn("host: the freeze let go by its watchdog after \(heldMs) ms: what came after it was seen") }
            // (A watchdog's report comes a moment late, on its way from the freezer's queue: a freeze taken again
            // meanwhile (another split picked) is still holding the screen.)
            if !freezer.isLive { screenHeld?(false) }
        case .freezeFailed: break
        }
    }
}
