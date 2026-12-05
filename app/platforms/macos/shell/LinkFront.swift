// Where the person was as a link from another app came (docs/LINK-ROUTING.md "Where an outside link opens"; margin-core
// session/links.rs `LinkFrom`): in Margin (one of its windows on the active Space, Margin or the app it shows the
// active one), or elsewhere (another app in front, Margin with no window on screen). And the display they're on, where
// a quick window opens. Mechanism only: the core decides what that means.
//
// A link's own open event can make Margin the active app before it's handed over (LaunchServices activates the browser
// it opens a link in), so the front is read from what was active before that activation: the app activated last
// before Margin, while Margin's activation came with no press or key of the person's in Margin since (`personSince`).

import AppKit

@MainActor
final class LinkFront {
    private var observers: [NSObjectProtocol] = []
    private var monitor: Any?
    // The app active before Margin's last activation, and whether the person pressed or typed in Margin since.
    private(set) var beforeMargin: pid_t?
    private(set) var personSince = false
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
            }
        })
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown, .keyDown]) { [weak self] e in
            self?.personSince = true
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
        return now
    }

    /// `margin` when a Margin window is on the active Space and visible, and the person was in Margin or in an app
    /// Margin shows there (`shownApps`: its visible hosts' apps); else `elsewhere`.
    func front(marginOnScreen: Bool, shownApps: Set<pid_t>) -> String {
        guard marginOnScreen, let app = frontApp() else { return "elsewhere" }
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
}
