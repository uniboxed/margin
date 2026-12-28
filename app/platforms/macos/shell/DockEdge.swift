// On Margin's Desktop the Dock stays away at the display's edge too (Tirth, 2026-12-28: "when i go to bottom edge, dock shouldn't
// be opening at all"). Hidden by Margin or by the person, it came up over the page whenever the pointer reached that edge.
//
// macOS has no word for that while another app is in front, as the apps Margin shows mostly are (`.hideDock` counts for the
// front app alone), and a person's own Dock settings aren't Margin's to change. Measured on 27.3: the Dock comes up after 0.28 s with
// the pointer in the edge's last 2 points, or where its next push would take it there. So the pointer is held 4 points off it, and
// the push with it: a tap on the session's moves and drags, on a thread of its own, on only while Margin's Desktop is shown and
// the pointer within `near` of that edge; a few numbers compared for each move there, nothing anywhere else.
//
// Not where another display lies beyond the edge (the pointer goes on to it), nor in a corner that does something (System
// Settings › Desktop & Dock › Hot Corners).
import AppKit

nonisolated struct DockEdge: Equatable, Sendable {
    enum Side: String, Sendable { case bottom, left, right }
    static let off: CGFloat = 4, near: CGFloat = 250, corner: CGFloat = 6
    var side = Side.bottom
    var screen: CGRect // top left
    var beyond: [CGRect] = [] // the other displays
    var corners: Set<String> = [] // the ones that do something: "tl", "tr", "bl", "br"

    func isNear(_ at: CGPoint) -> Bool { screen.insetBy(dx: -1, dy: -1).contains(at) && distance(at) < Self.near }
    private func distance(_ at: CGPoint) -> CGFloat {
        switch side { case .bottom: screen.maxY - at.y; case .left: at.x - screen.minX; case .right: screen.maxX - at.x }
    }
    // Where a move goes instead, and its push. Nil: as it is.
    func held(_ at: CGPoint, push: CGVector = .zero) -> (at: CGPoint, push: CGVector)? {
        let out = side == .bottom ? push.dy : side == .left ? -push.dx : push.dx, gap = distance(at)
        guard gap - max(0, out) < Self.off, screen.insetBy(dx: -1, dy: -1).contains(at), !goesOn(at), !inCorner(at) else { return nil }
        let left = max(0, gap - Self.off).rounded(.down)
        var to = at, less = push
        switch side {
        case .bottom: to.y = min(at.y, screen.maxY - Self.off); less.dy = min(push.dy, left)
        case .left: to.x = max(at.x, screen.minX + Self.off); less.dx = max(push.dx, -left)
        case .right: to.x = min(at.x, screen.maxX - Self.off); less.dx = min(push.dx, left)
        }
        return (to, less)
    }
    private func goesOn(_ at: CGPoint) -> Bool {
        let past = switch side {
        case .bottom: CGPoint(x: at.x, y: screen.maxY + 1)
        case .left: CGPoint(x: screen.minX - 1, y: at.y)
        case .right: CGPoint(x: screen.maxX + 1, y: at.y)
        }
        return beyond.contains { $0.contains(past) }
    }
    private func inCorner(_ at: CGPoint) -> Bool {
        let up = at.y < screen.minY + Self.corner, down = at.y > screen.maxY - Self.corner
        let left = at.x < screen.minX + Self.corner, right = at.x > screen.maxX - Self.corner
        return (up || down) && (left || right) && corners.contains((up ? "t" : "b") + (left ? "l" : "r"))
    }

    // As the Dock is set just now, on the display given.
    static func now(on screen: CGRect, others: [CGRect]) -> DockEdge {
        func its(_ key: String) -> Any? { CFPreferencesCopyAppValue(key as CFString, "com.apple.dock" as CFString) }
        // (0 and 1: nothing set there.)
        let corners = ["tl", "tr", "bl", "br"].filter { ((its("wvous-\($0)-corner") as? NSNumber)?.intValue ?? 0) > 1 }
        return DockEdge(side: (its("orientation") as? String).flatMap(Side.init) ?? .bottom, screen: screen, beyond: others, corners: Set(corners))
    }
}

nonisolated final class DockEdgeTap: @unchecked Sendable {
    private let lock = NSLock()
    private var edge: DockEdge?, port: CFMachPort?, made = false
    @MainActor private var near = false, last: DockEdge?

    // The pointer is at `at`, on the display `screen` whose whole Desktop is Margin's (nil: none there, or not the one shown).
    @MainActor func moved(_ at: CGPoint, in screen: CGRect?) {
        guard let screen else { return letGo() }
        if last?.screen != screen { last = Self.read(screen) }
        guard last?.isNear(at) == true else { return letGo() }
        guard !near else { return }
        near = true
        last = Self.read(screen) // (as it's set now)
        turn(last)
        // (Already in it: come faster than this, or with this Desktop.)
        if NSEvent.pressedMouseButtons == 0, let to = last?.held(at)?.at, to != at {
            CGWarpMouseCursorPosition(to)
            CGAssociateMouseAndMouseCursorPosition(1) // (or the mouse is still for the next quarter of a second)
        }
    }
    @MainActor func letGo() {
        guard near else { return }
        near = false
        turn(nil)
    }
    @MainActor private static func read(_ screen: CGRect) -> DockEdge {
        DockEdge.now(on: screen, others: NSScreen.screens.map { ScreenGeometry.appKitRect($0.frame) }.filter { $0 != screen })
    }

    private func turn(_ edge: DockEdge?) {
        lock.lock()
        defer { lock.unlock() }
        self.edge = edge
        if let port { return CGEvent.tapEnable(tap: port, enable: edge != nil) }
        guard edge != nil, !made, !PrivateCalls.inTests else { return }
        made = true
        let t = Thread { [self] in run() }
        (t.name, t.qualityOfService) = ("margin.dock-edge", .userInteractive)
        t.start()
    }
    private func run() {
        let kinds: [CGEventType] = [.mouseMoved, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged]
        let new = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap, eventsOfInterest: kinds.reduce(0) { $0 | 1 << CGEventMask($1.rawValue) }, callback: { _, type, event, info in
            if let info { Unmanaged<DockEdgeTap>.fromOpaque(info).takeUnretainedValue().came(type, event) }
            return Unmanaged.passUnretained(event)
        }, userInfo: Unmanaged.passUnretained(self).toOpaque())
        guard let new else { // (Accessibility refused it: asked again the next time the pointer is near)
            lock.lock()
            made = false
            lock.unlock()
            return
        }
        CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(nil, new, 0), .commonModes)
        lock.lock()
        port = new
        CGEvent.tapEnable(tap: new, enable: edge != nil)
        lock.unlock()
        DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.note("desktop: the Dock stays away at its edge (the pointer held \(Int(DockEdge.off)) points off it)") } }
        withExtendedLifetime(self) { CFRunLoopRun() }
    }
    private func came(_ type: CGEventType, _ event: CGEvent) {
        lock.lock()
        defer { lock.unlock() }
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if edge != nil, let port { CGEvent.tapEnable(tap: port, enable: true) }
            return
        }
        let push = CGVector(dx: Double(event.getIntegerValueField(.mouseEventDeltaX)), dy: Double(event.getIntegerValueField(.mouseEventDeltaY)))
        guard let to = edge?.held(event.location, push: push) else { return }
        if to.at != event.location { event.location = to.at }
        if to.push.dx != push.dx { event.setIntegerValueField(.mouseEventDeltaX, value: Int64(to.push.dx)) }
        if to.push.dy != push.dy { event.setIntegerValueField(.mouseEventDeltaY, value: Int64(to.push.dy)) }
    }
}
