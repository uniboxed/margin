// Where the person was as a link from another app came (docs/LINK-ROUTING.md "Where an outside link opens"; margin-core
// session/links.rs `LinkFrom`): in Margin (one of its windows on the active Space, Margin or the app it shows the
// active one), or elsewhere (another app in front, Margin with no window on screen). And the display they're on, where
// a quick window opens. Mechanism only: the core decides what that means.
//
// A link's own open event can make Margin the active app before it's handed over (LaunchServices activates the browser
// it opens a link in), so the front is read from what was active before that activation: the app activated last
// before Margin, while Margin's activation came with no press or key of the person's in Margin since (`personSince`).
// (Its window in view on another display, Margin has the app it shows in front by then: `left`, what was in front a moment ago.)

import AppKit

@MainActor
final class LinkFront {
    private var observers: [NSObjectProtocol] = []
    private var monitor: Any?
    // The app active before Margin's last activation, and whether the person pressed or typed in Margin since.
    private(set) var beforeMargin: pid_t?
    private(set) var personSince = false
    private var personAt = -Double.infinity
    // The apps in front lately, and since when: the newest last.
    private var fronts: [(pid: pid_t, since: Double)] = []
    private(set) var cameFrom: pid_t? // the last link's
    var area: CGRect? // where it was clicked
    var shown: () -> Set<pid_t> = { [] } // the apps Margin shows
    private let me = ProcessInfo.processInfo.processIdentifier

    func start() {
        guard observers.isEmpty else { return }
        var front = NSWorkspace.shared.frontmostApplication?.processIdentifier
        observers.append(NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] note in
            let pid = (note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.processIdentifier
            MainActor.assumeIsolated {
                guard let self else { return }
                if pid == self.me, front != self.me {
                    self.beforeMargin = front
                    self.personSince = false
                }
                front = pid
                if let pid { self.fronts = self.fronts.suffix(7) + [(pid, ProcessInfo.processInfo.systemUptime)] }
            }
        })
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown, .keyDown]) { [weak self] e in
            self?.personSince = true
            self?.personAt = ProcessInfo.processInfo.systemUptime
            return e
        }
    }

    deinit {
        for o in observers { NSWorkspace.shared.notificationCenter.removeObserver(o) }
        if let monitor { NSEvent.removeMonitor(monitor) }
    }

    /// The app the person was in as the link came: the active one, or (Margin active by the link's own activation,
    /// nothing done in it since) the one active before it.
    func frontApp() -> pid_t? {
        let now = NSWorkspace.shared.frontmostApplication?.processIdentifier
        if now == me, NSApp.isActive, !personSince, let before = beforeMargin { return before }
        guard let now else { return nil }
        return Self.left(fronts, front: now, margins: shown().union([me]), pressed: personAt, now: ProcessInfo.processInfo.systemUptime) ?? now
    }
    // Margin or an app of its in front, for less than a second and nothing `pressed` in Margin since: the other one that was till then.
    nonisolated static func left(_ fronts: [(pid: pid_t, since: Double)], front: pid_t, margins: Set<pid_t>, pressed: Double, now: Double) -> pid_t? {
        guard margins.contains(front), let last = fronts.lastIndex(where: { !margins.contains($0.pid) }), last + 1 < fronts.count else { return nil }
        let came = fronts[last + 1].since
        guard now - came < 1, pressed < came else { return nil }
        return fronts[last].pid
    }

    /// `margin` when a Margin window is on the active Space and visible, and the person was in Margin or in an app
    /// Margin shows there (`shownApps`: its visible hosts' apps); else `elsewhere`.
    func front(marginOnScreen: Bool, shownApps: Set<pid_t>) -> String {
        cameFrom = frontApp()
        guard marginOnScreen, let app = cameFrom else { return "elsewhere" }
        return app == me || shownApps.contains(app) ? "margin" : "elsewhere"
    }

    /// The visible area of the display the pointer is on (a link is clicked where the person is), top-left origin as
    /// the browsers' window bounds have it (the main display's top left is 0, 0).
    static func area() -> CGRect? {
        let at = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { NSMouseInRect(at, $0.frame, false) }) ?? NSScreen.main,
              let main = NSScreen.screens.first else { return nil }
        let v = screen.visibleFrame
        return CGRect(x: v.minX, y: main.frame.maxY - v.maxY, width: v.width, height: v.height)
    }

    /// A quick window the browser just made (its frame as the browser said it, top-left origin) brought in front with the
    /// keys, on the Space the person is on: made its app's main window first (Accessibility: raise, main), then its app
    /// activated. A browser started by Margin has no Dock icon, and its new window, focused or not, stays behind the app
    /// that was in front (with Stage Manager, in its strip); activated with another window main (its window in Margin's
    /// Space), it would take the person there (the real Mac, 2026-12-05). So it's activated only once that window is its
    /// main one; not found or not raised: left where the browser put it, said.
    /// (Asked for as soon as the browser has said its place, before macOS lists it, and Stage Manager may put it elsewhere as
    /// it comes: `number`, its window as that's known, and looked for till it's there, for a second.)
    static func front(bundle: String, frame: CGRect, area: CGRect? = nil, number: WindowNumber = WindowNumber(), alone: ((pid_t, Int?) -> Bool)? = nil, then done: @escaping @MainActor (String) -> Void) {
        guard let app = QuickBars.running(bundle) else {
            return done("its browser isn't running")
        }
        guard AXIsProcessTrusted() else { return done("no Accessibility: left where the browser put it") }
        let pid = app.processIdentifier
        let displays = NSScreen.screens.map { ScreenGeometry.appKitRect($0.frame) }
        DispatchQueue.global(qos: .userInitiated).async {
            var raised = false
            for _ in 0..<80 {
                let now = number.value.flatMap { CGWindowSource().read(of: [pid])?.first { [n = $0] w in w.number == n }?.bounds }
                raised = raiseWindow(pid: pid, frame: now ?? frame)
                if raised { break }
                usleep(25_000)
            }
            // (Asked till it's there: the first time, made that moment, it takes no place.)
            if raised, displays.count > 1, let area {
                DispatchQueue.global(qos: .userInitiated).async {
                    for wait in [0, 30, 30, 60, 100, 200, 300] as [UInt32] {
                        usleep(wait * 1000)
                        guard let n = number.value, let now = CGWindowSource().read(of: [pid])?.first(where: { $0.number == n })?.bounds, let place = place(now, in: area, displays) else { continue }
                        let moved = QuickBarAX.window(pid: pid, frame: now).map { QuickBarAX.move($0, to: place) }
                        // (Its place on that display's own Desktop is behind what's there.)
                        usleep(30_000)
                        if moved == true, let there = CGWindowSource().read(of: [pid])?.first(where: { $0.number == n })?.bounds { _ = raiseWindow(pid: pid, frame: there) }
                        Diagnostics.note("link: its window at \(Int(now.minX)) \(Int(now.minY)), on another display than the person: to \(Int(place.x)) \(Int(place.y)) (\(moved == true ? "moved" : "not taken"))")
                    }
                }
            }
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard raised else { return done("its window not found: left where the browser put it") }
                    if alone?(pid, number.value) != true { app.activate() }
                    done("in front")
                }
            }
        }
    }

    // On another display than the person's (`area`, where the link was clicked): Safari opens one where its own window in front is, a
    // page Margin shows there (27.3, 2026-12-25: a link clicked on the laptop came on the other display, over Margin). Then the
    // same place on theirs, whole on it as far as it fits. Nil: it's there.
    nonisolated static func place(_ now: CGRect, in area: CGRect, _ displays: [CGRect]) -> CGPoint? {
        func on(_ r: CGRect) -> CGRect? { displays.first { $0.contains(CGPoint(x: r.midX, y: r.midY)) } }
        guard let want = on(area), let its = on(now), want != its else { return nil }
        func at(_ v: CGFloat, _ low: CGFloat, _ room: CGFloat) -> CGFloat { max(low, min(low + v, low + room)) }
        return CGPoint(x: at(now.minX - its.minX, area.minX, area.width - now.width), y: at(now.minY - its.minY, area.minY, area.height - now.height))
    }

    nonisolated final class WindowNumber: @unchecked Sendable {
        private let lock = NSLock()
        private var its: Int?
        var value: Int? { get { lock.lock(); defer { lock.unlock() }; return its } set { lock.lock(); its = newValue; lock.unlock() } }
    }

    // The app's window at that frame (within 2 points) raised and made its main window. (Off the main thread: a read
    // waits for the app, at most half a second.)
    nonisolated private static func raiseWindow(pid: pid_t, frame: CGRect) -> Bool {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.5)
        var list: AnyObject?
        guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &list) == .success, let windows = list as? [AXUIElement] else { return false }
        func value<T>(_ w: AXUIElement, _ name: String, _ type: AXValueType, _ empty: T) -> T? {
            var v: AnyObject?
            guard AXUIElementCopyAttributeValue(w, name as CFString, &v) == .success, let v, CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
            var out = empty
            return withUnsafeMutablePointer(to: &out) { AXValueGetValue(v as! AXValue, type, $0) } ? out : nil
        }
        for w in windows {
            guard let at = value(w, kAXPositionAttribute, .cgPoint, CGPoint.zero), let size = value(w, kAXSizeAttribute, .cgSize, CGSize.zero) else { continue }
            let near = abs(at.x - frame.minX) <= 2 && abs(at.y - frame.minY) <= 2 && abs(size.width - frame.width) <= 2 && abs(size.height - frame.height) <= 2
            guard near else { continue }
            let raised = AXUIElementPerformAction(w, kAXRaiseAction as CFString) == .success
            let main = AXUIElementSetAttributeValue(w, kAXMainAttribute as CFString, kCFBooleanTrue) == .success
            return raised || main
        }
        return false
    }
}
