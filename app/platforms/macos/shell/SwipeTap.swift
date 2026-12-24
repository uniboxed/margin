// The trackpad's swipe from one Desktop to the next, heard as it begins, before the Dock hears of it.
//
// Two apps with a Dock icon side by side with Stage Manager on are on every Desktop (StageStay). The Dock takes its picture of
// the Desktop that comes in as the fingers start to move, those two in it, and macOS says that the Desktop has changed only
// as it's over: half a second and more they were seen on the person's own Desktop (2026-12-24). So they're put back on
// Margin's Desktop in between: by a tap on the session's events that holds this one record until it's done, well under a
// millisecond. One that only listens is too late every time, the Dock hears of the swipe at the same moment.
//
// Records of the Dock's swipe only (CGEventType 30, the window server's; its fields as in PipGestureTap.swift), and only
// while two such are shown: nothing at all is heard otherwise. Every one of them goes on untouched. Its own thread and run
// loop, never the main thread's: a main thread at work held the swipe.
import AppKit

nonisolated enum DockSwipe {
    static let eventType: UInt32 = 30
    static let kindField = CGEventField(rawValue: 110)!, motionField = CGEventField(rawValue: 123)!, phaseField = CGEventField(rawValue: 132)!
    static let kind: Int64 = 23, sideways: Int64 = 1 // (2: up and down, Mission Control's)
    enum Step: Equatable, Sendable { case moves, ends(givenUp: Bool) }
    static func step(kind: Int64, motion: Int64, phase: Int64) -> Step? {
        guard kind == Self.kind, motion == sideways else { return nil }
        return phase & 8 != 0 ? .ends(givenUp: true) : phase & 4 != 0 ? .ends(givenUp: false) : phase & 3 != 0 ? .moves : nil
    }
}

nonisolated final class SwipeTap: @unchecked Sendable {
    private let lock = NSLock()
    private var on = false, display = CGRect.null, going = false, made = false
    private var port: CFMachPort?
    private let begins: @Sendable () -> Void // on its thread, before the swipe goes on
    private let heard: @Sendable (_ begun: Bool, _ givenUp: Bool) -> Void
    private let said: @Sendable (String) -> Void

    init(begins: @escaping @Sendable () -> Void, heard: @escaping @Sendable (_ begun: Bool, _ givenUp: Bool) -> Void, said: @escaping @Sendable (String) -> Void) {
        (self.begins, self.heard, self.said) = (begins, heard, said)
    }

    // `display`: Margin's, from the main one's top left. A swipe with the pointer on another one changes that one's Desktop.
    func listen(_ on: Bool, on display: CGRect) {
        lock.lock()
        defer { lock.unlock() }
        self.display = display
        guard on != self.on else { return }
        self.on = on
        if !on { going = false }
        if let port { return CGEvent.tapEnable(tap: port, enable: on) }
        guard on, !made else { return }
        made = true
        let t = Thread { [self] in run() }
        (t.name, t.qualityOfService) = ("margin.swipe-tap", .userInteractive)
        t.start()
    }

    private func run() {
        let new = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap, eventsOfInterest: CGEventMask(1) << CGEventMask(DockSwipe.eventType), callback: { _, type, event, info in
            if let info { Unmanaged<SwipeTap>.fromOpaque(info).takeUnretainedValue().came(type, event) }
            return Unmanaged.passUnretained(event)
        }, userInfo: Unmanaged.passUnretained(self).toOpaque())
        guard let new else {
            // (Accessibility refused it: asked again the next time two are shown.)
            lock.lock()
            made = false
            lock.unlock()
            return said("swipes between Desktops: not heard as they begin (Accessibility refused the tap)")
        }
        CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(nil, new, 0), .commonModes)
        lock.lock()
        port = new
        CGEvent.tapEnable(tap: new, enable: on)
        lock.unlock()
        said("swipes between Desktops: heard as they begin while two apps with a Dock icon are side by side")
        withExtendedLifetime(self) { CFRunLoopRun() }
    }

    private func came(_ type: CGEventType, _ event: CGEvent) {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            lock.lock()
            defer { lock.unlock() }
            if on, let port { CGEvent.tapEnable(tap: port, enable: true) }
            return
        }
        guard type.rawValue == DockSwipe.eventType, let step = DockSwipe.step(kind: event.getIntegerValueField(DockSwipe.kindField), motion: event.getIntegerValueField(DockSwipe.motionField), phase: event.getIntegerValueField(DockSwipe.phaseField)) else { return }
        lock.lock()
        // (Its first record, whichever that is: one can begin before it's known which way it goes.)
        let was = going, begun = on && !was && step == .moves && CGEvent(source: nil).map { display.contains($0.location) } != false
        going = begun || was && step == .moves
        lock.unlock()
        if begun { begins(); heard(true, false) } else if was, case .ends(let givenUp) = step { heard(false, givenUp) }
    }
}
