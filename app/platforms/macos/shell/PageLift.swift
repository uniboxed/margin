// A page's title bar really out of its page's area (docs/WINDOWED-HOSTING.md "The title bar out of the page"): its window
// lies higher than macOS lets one be put, the browser's own strip behind the band over Margin or past the screen's edge.
//
// It's the browser's own AppKit that keeps a window's top at the menu bar's line, never the window server: as a place is asked
// for, and again as it hears that the window moved. Not of a window whose edge is being pulled, and not of one being dragged:
// so its app hears both begin, that window's place is asked for by Accessibility as ever, and the pull ends. It stays there then,
// its app knowing where it is, until the app itself brings it forward or is asked for another place.
//
// Public calls only (NSEvent, `CGEvent.postToPid`, Accessibility), heard by that one app: the pointer doesn't move, no window
// comes in front, no key goes anywhere. The two numbers of the drag's beginning and end are in no header of Apple's
// (docs/PRIVATE-APIS.md "Also used"): where they're no longer right the window is put back at the line, which the engine sees
// (HostEngine `place`), and Margin covers the title bar as it did before. Nothing of it is waited for longer than a moment.

import AppKit

nonisolated struct PageLift: @unchecked Sendable { // (its events are made and posted by whoever has it, one at a time)
    // `MarginNoLift` YES: title bars covered, as before.
    static let on = !PrivateCalls.inTests && !UserDefaults.standard.bool(forKey: "MarginNoLift")
    static let dragBegins: Int16 = 20, dragEnds: Int16 = 21
    // How long all of them take to reach its app (s), which is then asked something, answered only once it's free. (A pull comes
    // with the display's next frame, or as soon as something follows it: `dragBegins` said again. 27.3, 2026-12-31.)
    // `first`: a window's first, or its app not told anything this way for a while: 4 s later one in four came late.
    static let beat = 0.008, first = 0.02

    let window: Int
    private let post: @Sendable (Step, CGSize) -> Void
    enum Step: CaseIterable, Sendable { case dragBegins, press, pull, letGo, dragEnds }

    init?(pid: pid_t, window: Int) {
        guard pid > 1, pid != getpid(), window > 0 else { return nil }
        self.init(window: window) { Self.event($0, window, $1, CGDisplayBounds(CGMainDisplayID()).height)?.postToPid(pid) }
    }
    init(window: Int, post: @escaping @Sendable (Step, CGSize) -> Void) { (self.window, self.post) = (window, post) }

    // (`size`: the window's as it hears it. The press is a point above its lower edge, in the middle: nothing but that edge
    // hears it. Another app's window: AppKit takes the place as one on the screen, from its lower left.)
    private static func event(_ step: Step, _ window: Int, _ size: CGSize, _ high: CGFloat) -> CGEvent? {
        let now = ProcessInfo.processInfo.systemUptime
        func mouse(_ type: NSEvent.EventType, _ up: CGFloat) -> CGEvent? {
            NSEvent.mouseEvent(with: type, location: NSPoint(x: size.width / 2, y: high - (size.height - up)), modifierFlags: [], timestamp: now,
                               windowNumber: window, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)?.cgEvent
        }
        func drag(_ its: Int16) -> CGEvent? {
            NSEvent.otherEvent(with: .appKitDefined, location: .zero, modifierFlags: [], timestamp: now, windowNumber: window, context: nil, subtype: its, data1: 0, data2: 0)?.cgEvent
        }
        switch step {
        case .dragBegins: return drag(dragBegins)
        case .press: return mouse(.leftMouseDown, 1)
        case .pull: return mouse(.leftMouseDragged, 0)
        case .letGo: return mouse(.leftMouseUp, 0)
        case .dragEnds: return drag(dragEnds)
        }
    }

    func begins(_ size: CGSize) { for step in [Step.dragBegins, .press, .pull, .dragBegins] { post(step, size) } }
    func ends(_ size: CGSize) { post(.letGo, size) }
    func undone() { post(.dragEnds, .zero) }

    // What its app is asked meanwhile (HostAX): that window put somewhere, sized too or only moved, and where it says it has it.
    struct Hand { let puts: (CGRect, _ size: Bool) -> Void, says: () -> CGRect? }
}

// The windows of one app that are up there, or being put there (HostAX): one thing at a time, off the main thread. The pull of a
// page area that's being dragged goes on for all of its steps, and ends by itself a moment after the last.
nonisolated final class PageLifts: @unchecked Sendable {
    private struct Up { var lift: PageLift, frame: CGRect, pulled = false, steps = 0 }
    private var all: [Int: Up] = [:]
    private let known = NSLock(), one = NSLock() // (`one`: held while its app is asked something)
    private let wait: (Double) -> Void, clock: () -> Double, after: (Double, @escaping @Sendable () -> Void) -> Void
    var bounds: (@Sendable (Int) -> CGRect?)? // the window server's own, never its app's word
    // The person's button held in that window: text being selected would end with the pull's own release.
    var pressed: (Int) -> Bool = { _ in false }
    var falls: ((Int, Bool) -> Void)? // one that was up there is about to be seen at the line as it's put elsewhere; and it's up again
    var said: (@Sendable (String) -> Void)? // for Margin's log: one that came late
    // A pull ends that long after its last step (s): let go of before its place was the window server's, it went down again.
    static let dragged = 0.25, settles = 0.05
    // Looked at for longer than a frame after it was last put there, and for so long at most in all. Brought forward, it's down again
    // in the next one; and given another size, now and then: 1 of 30 in a test Edge, 24 ms after (2026-12-31).
    static let looks = 0.026, atMost = 0.2
    // Of one answer's or one wait's time no more counts toward that: a busy app (a Safari with a new tab just opened, 2027-01-02)
    // answered one question late, and all of the time was gone with nothing tried again. Given up after `longest` all the same.
    static let counts = 0.07, longest = 1.0
    private var told = -1.0, beat = PageLift.beat // when its app last heard any of it, and how long this one takes: more once it came late, less again by and by (under `one`)

    init(wait: @escaping (Double) -> Void = { usleep(useconds_t($0 * 1e6)) }, clock: @escaping () -> Double = { ProcessInfo.processInfo.systemUptime },
         after: @escaping (Double, @escaping @Sendable () -> Void) -> Void = { DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + $0, execute: $1) }) {
        (self.wait, self.clock, self.after) = (wait, clock, after)
        pressed = { [weak self] n in
            CGEventSource.buttonState(.hidSystemState, button: .left) && CGEvent(source: nil).map { at in self?.bounds?(n)?.contains(at.location) == true } == true
        }
    }

    // All of them, whichever app's (a press in one, on the tap's thread: PaneClickTap).
    final class Windows: @unchecked Sendable {
        private let lock = NSLock()
        private var all: Set<Int> = []
        func contains(_ n: Int) -> Bool { lock.lock(); defer { lock.unlock() }; return all.contains(n) }
        fileprivate func says(_ n: Int, _ up: Bool) { lock.lock(); defer { lock.unlock() }; if up { all.insert(n) } else { all.remove(n) } }
    }
    static let up = Windows()

    private func read<T>(_ body: (inout [Int: Up]) -> T) -> T { known.lock(); defer { known.unlock() }; return body(&all) }
    func frame(_ window: Int) -> CGRect? { read { $0[window]?.frame } }

    // Its place asked for (`does`) while its app takes it as pulled. The pull always ends, whatever its app answers. (`goesOn`:
    // a drag's step, more to come.)
    func puts<T>(_ lift: PageLift, at frame: CGRect, goesOn: Bool = false, _ hand: PageLift.Hand, _ does: () -> T) -> T {
        one.lock()
        defer { one.unlock() }
        let was = read { all in
            let was = all[lift.window]
            all[lift.window] = Up(lift: lift, frame: frame, pulled: true, steps: (was?.steps ?? 0) + 1)
            return was
        }
        Self.up.says(lift.window, true)
        let hears = was?.pulled == true || begins(lift, hand)
        let its = does()
        if hears, !goesOn || was?.pulled != true {
            var fell = false
            stays(lift, frame, hand, looks: goesOn ? 0 : Self.looks) { // (a drag's next step is there at once)
                if was != nil, !fell { fell = true; falls?(lift.window, true) }
            }
            if fell { falls?(lift.window, false) }
        }
        rests(lift.window, goesOn ? Self.dragged : Self.settles)
        return its
    }
    // Up there already, and about to be brought forward (`does`): its app puts it back at the line with that. False: it isn't one.
    // (Pressed in just now: left as it is, that press brings it forward by itself.)
    func again(_ window: Int, _ hand: PageLift.Hand, _ does: () -> Void) -> Bool {
        guard frame(window) != nil else { return false }
        if pressed(window) { return true }
        one.lock()
        defer { one.unlock() }
        guard let up = read({ all -> Up? in let was = all[window]; all[window]?.pulled = true; all[window]?.steps += 1; return was }) else { return false }
        guard up.pulled || begins(up.lift, hand) else { does(); ends(window); return true } // (it doesn't answer: nothing more asked)
        // (Made lower too, with less room under the line than it's high.)
        let was = CGRect(origin: up.frame.origin, size: hand.says()?.size ?? up.frame.size)
        does()
        hand.puts(was, hand.says().map { abs($0.height - was.height) > 1 } ?? false)
        stays(up.lift, was, hand)
        ends(window, hand)
        return true
    }
    // Put in an ordinary place: not taken as dragged any more either.
    func down(_ window: Int) {
        guard frame(window) != nil else { return }
        one.lock()
        defer { one.unlock() }
        ends(window)
        read { $0.removeValue(forKey: window) }?.lift.undone()
        Self.up.says(window, false)
    }
    // (Its window closed, or its app gone.)
    func gone(_ window: Int) { if read({ $0.removeValue(forKey: window) }) != nil { Self.up.says(window, false) } }

    // Its app says at once where it has it: at the line still, it hadn't heard the pull, busy, so it's pulled once more, with more
    // time for it. The window server has it there a frame later, 6 to 22 ms, or never, both places in one frame: now and then it
    // kept the lower one, its app sure of the upper. It's moved by a point and back then.
    // Its size as well, asked for once more: while it was at the line it was as high as from there to the display's edge at most,
    // and a pull heard late takes the edge along, back to where that was (a test Chrome, 1 of 4 first places). (`its`: what its
    // app made of it then, a size of its own: left at that.)
    private func stays(_ lift: PageLift, _ frame: CGRect, _ hand: PageLift.Hand, looks: Double = PageLifts.looks, _ late: () -> Void = {}) {
        let t0 = clock()
        var last = t0, its: CGSize?, pace = beat, missed = false, spent = 0.0, at = t0, pulls = 0, slowest = 0.0, top: CGFloat?
        defer { if pulls > 0 { said?("a window's title bar past the screen's line: pulled \(pulls) more time\(pulls == 1 ? "" : "s") in \(Int((clock() - t0) * 1000)) ms (\(Int(slowest * 1000)) ms its longest step), \(top.map { abs($0 - frame.minY) <= 1 ? "up by then" : "still at \(Int($0)), not \(Int(frame.minY))" } ?? "no answer")") } }
        func differs(_ a: CGSize, _ b: CGSize) -> Bool { abs(a.height - b.height) > 1 || abs(a.width - b.width) > 1 }
        func puts() {
            hand.puts(frame.offsetBy(dx: 0, dy: 1), false)
            hand.puts(frame, false)
            last = clock()
        }
        func goesOn() -> Bool {
            let now = clock()
            slowest = max(slowest, now - at)
            (spent, at) = (spent + min(now - at, Self.counts), now)
            return spent < Self.atMost && now - t0 < Self.longest
        }
        while goesOn() {
            let word = hand.says()
            top = word?.minY
            guard let says = word else { return }
            if abs(says.minY - frame.minY) > 1 {
                pulls += 1
                late()
                lift.ends(says.size)
                (pace, missed) = (min(pace * 2, 0.06), true)
                guard begins(lift, hand, pace) else { return }
                puts()
            } else if differs(says.size, frame.size), its.map({ differs(says.size, $0) }) ?? true {
                hand.puts(frame, true)
                (its, last) = (hand.says()?.size, clock())
            } else if let at = bounds?(lift.window), abs(at.minY - frame.minY) > 1 {
                if clock() - last > 0.02 { puts() }
            } else if clock() - last >= (missed ? Self.looks : looks) {
                beat = missed ? min(beat * 1.5, PageLift.first) : max(beat * 0.95, PageLift.beat)
                return
            }
            wait(0.0015)
        }
    }
    private func size(_ window: Int, _ hand: PageLift.Hand?) -> CGSize { (hand?.says() ?? bounds?(window) ?? frame(window))?.size ?? .zero }
    // (False: its app doesn't answer.)
    private func begins(_ lift: PageLift, _ hand: PageLift.Hand, _ pace: Double? = nil) -> Bool {
        lift.begins(size(lift.window, hand))
        wait(pace ?? (clock() - told > 1 ? PageLift.first : beat))
        told = clock()
        return hand.says() != nil
    }
    private func ends(_ window: Int, _ hand: PageLift.Hand? = nil) {
        let its = read { all -> PageLift? in
            guard all[window]?.pulled == true else { return nil }
            all[window]?.pulled = false
            return all[window]?.lift
        }
        its?.ends(size(window, hand))
    }
    private func rests(_ window: Int, _ s: Double) {
        let steps = read { $0[window]?.steps }
        after(s) { [weak self] in
            guard let self, steps == self.read({ $0[window]?.steps }) else { return }
            self.one.lock()
            defer { self.one.unlock() }
            if steps == self.read({ $0[window]?.steps }) { self.ends(window) }
        }
    }
}
