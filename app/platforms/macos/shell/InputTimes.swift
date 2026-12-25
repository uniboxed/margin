// When the person last let the mouse button go, and the ⌘ key. macOS's own word of it (`CGEventSource
// .secondsSinceLastEventType`) is brought up to date once a second only (27.3, 2026-12-23): a click or a ⌘-Tab of just now
// was mostly missed. The moments and the click's place, nothing else: no other key is looked at. (A monitor gets keys only
// with Accessibility on, which hosting needs anyway.)

import AppKit

final class InputTimes {
    private(set) var clicked: (at: Double, point: CGPoint)? // the left button let go: when, where (top left)
    private var held: Double? // ⌘ held since then, as far as Margin has heard
    private var command: Double? // ⌘ let go
    private var monitors: [Any] = []
    var commandChanged: ((Bool) -> Void)? // ⌘ down, or let go
    var listens: Bool { !monitors.isEmpty }

    static var now: Double { ProcessInfo.processInfo.systemUptime } // (an event's own clock)

    func start() {
        guard !listens else { return }
        let which: NSEvent.EventTypeMask = [.leftMouseUp, .flagsChanged]
        let take: (NSEvent) -> Void = { [weak self] event in
            self?.took(event.type, command: event.modifierFlags.contains(.command), at: event.timestamp, point: ScreenGeometry.topLeftPoint(NSEvent.mouseLocation))
        }
        if let m = NSEvent.addGlobalMonitorForEvents(matching: which, handler: { event in MainActor.assumeIsolated { take(event) } }) { monitors.append(m) }
        if let m = NSEvent.addLocalMonitorForEvents(matching: which, handler: { event in take(event); return event }) { monitors.append(m) }
    }

    func took(_ type: NSEvent.EventType, command down: Bool, at: Double, point: CGPoint) {
        if type == .leftMouseUp { clicked = (at, point); return }
        guard down != (held != nil) else { return }
        if down { held = at } else { (held, command) = (nil, at) }
        commandChanged?(down)
    }

    func clicked(within seconds: Double, now: Double = InputTimes.now) -> CGPoint? { clicked.flatMap { now - $0.at < seconds ? $0.point : nil } }
    // (Or held still, as far as Margin has heard: the word that a ⌘-Tab let it go came 12 ms after the app it picked was in
    // front. One held for long isn't believed: its end can be lost, in a password field say.)
    func command(within seconds: Double, now: Double = InputTimes.now) -> Bool {
        held.map { now - $0 < 20 } ?? command.map { now - $0 < seconds } ?? false
    }
}
