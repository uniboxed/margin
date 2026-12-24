// The trackpad's swipe from one Desktop to the next, heard as it begins, before the Dock hears of it.
//
// Two apps with a Dock icon side by side with Stage Manager on are on every Desktop (StageStay). The Dock takes its picture of
// the Desktop that comes in as the fingers start to move, those two in it, and macOS says that the Desktop has changed only
// as it's over: half a second and more they were seen on the person's own Desktop (2026-12-24). So they're put back on
// Margin's Desktop in between: by a tap on the session's events that holds this one record until it's done, well under a
// millisecond. One that only listens is too late every time, the Dock hears of the swipe at the same moment.
//
// And the swipe up into Mission Control and down out of it, how far along it is: macOS has no other word of it until it has
// settled, half a second later, and until then its own number for Margin's Desktop could be read (DesktopName.swift).
//
// Records of the Dock's swipe only (CGEventType 30, the window server's; its fields as in PipGestureTap.swift): while two
// such apps are shown or Margin has a Desktop of its own, nothing at all otherwise. Every one of them goes on untouched. Its own thread and run loop, never the main thread's: a main thread at work
// held the swipe.
import AppKit

nonisolated enum DockSwipe {
    static let eventType: UInt32 = 30
    static let kindField = CGEventField(rawValue: 110)!, motionField = CGEventField(rawValue: 123)!, phaseField = CGEventField(rawValue: 132)!, progressField = CGEventField(rawValue: 124)!
    static let kind: Int64 = 23, sideways: Int64 = 1, upright: Int64 = 2 // (Mission Control's)
    enum Heard: Sendable { case up, across, landed } // for Margin's name in Mission Control: up or down, from one Desktop to another, and that one over
    enum Step: Equatable, Sendable { case moves, ends(givenUp: Bool) }
    static func step(kind: Int64, motion: Int64, phase: Int64, along: Int64 = sideways) -> Step? {
        guard kind == Self.kind, motion == along else { return nil }
        return phase & 8 != 0 ? .ends(givenUp: true) : phase & 4 != 0 ? .ends(givenUp: false) : phase & 3 != 0 ? .moves : nil
    }
}

// How far a swipe up or down is just now, 1 all the way (below 0 down). Nil: no fingers.
nonisolated final class Fingers: @unchecked Sendable {
    private let lock = NSLock()
    private var far: Double?
    var now: Double? { lock.lock(); defer { lock.unlock() }; return far }
    // True: they've just come down.
    func at(_ step: DockSwipe.Step, _ progress: Double) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        let first = far == nil && step == .moves
        far = step == .moves && progress.isFinite ? progress : nil
        return first
    }
}

nonisolated final class SwipeTap: @unchecked Sendable {
    private let lock = NSLock()
    private var on = false, upright = false, display = CGRect.null, going = false, crossing = false, made = false
    private var rises: (@Sendable (DockSwipe.Heard) -> Void)?
    let fingers = Fingers()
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
        turn()
    }
    // Swipes up and down too: told on its thread. Nil: no more.
    func hears(upright begins: (@Sendable (DockSwipe.Heard) -> Void)?) {
        lock.lock()
        defer { lock.unlock() }
        (rises, upright) = (begins, begins != nil)
        turn()
    }
    private func turn() { // (locked)
        let on = self.on || upright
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
        CGEvent.tapEnable(tap: new, enable: on || upright)
        lock.unlock()
        said("the trackpad's swipes: heard as they begin (into Mission Control; between Desktops while two apps with a Dock icon are side by side)")
        withExtendedLifetime(self) { CFRunLoopRun() }
    }

    private func came(_ type: CGEventType, _ event: CGEvent) {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            lock.lock()
            defer { lock.unlock() }
            if on || upright, let port { CGEvent.tapEnable(tap: port, enable: true) }
            return
        }
        guard type.rawValue == DockSwipe.eventType else { return }
        let kind = event.getIntegerValueField(DockSwipe.kindField), motion = event.getIntegerValueField(DockSwipe.motionField), phase = event.getIntegerValueField(DockSwipe.phaseField)
        if let step = DockSwipe.step(kind: kind, motion: motion, phase: phase, along: DockSwipe.upright) {
            lock.lock()
            let begins = rises
            lock.unlock()
            if fingers.at(step, event.getDoubleValueField(DockSwipe.progressField)) { begins?(.up) }
            return
        }
        guard let step = DockSwipe.step(kind: kind, motion: motion, phase: phase) else { return }
        lock.lock()
        // (Its first record, whichever that is: one can begin before it's known which way it goes.)
        let was = going, begun = on && !was && step == .moves && CGEvent(source: nil).map { display.contains($0.location) } != false
        going = begun || was && step == .moves
        let turns = crossing != (step == .moves), tells = rises
        crossing = step == .moves
        lock.unlock()
        if turns { tells?(step == .moves ? .across : .landed) }
        if begun { begins(); heard(true, false) } else if was, case .ends(let givenUp) = step { heard(false, givenUp) }
    }
}
