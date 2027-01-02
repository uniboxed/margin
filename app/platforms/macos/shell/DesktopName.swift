// Margin's own Desktop called "Margin" in Mission Control.
//
// macOS numbers its Desktops and lets nobody name one, neither a person nor an app. So while Mission Control is open a
// small window of Margin's with its name on it lies over that number, in its very place: read through Accessibility from
// macOS's own row (`DesktopCalls.Plate`). Presses go through it. A row that isn't as known (another macOS): none, and the
// number stays as macOS has it.
//
// The row comes down from over the display's top edge with the fingers, and goes back up there; Accessibility gives the place
// it comes to rest in from the start. So the name goes along with it by the row's own motion (`Slide`, measured on 27.3).
//
// Nothing runs meanwhile. Mission Control is known of
// - as the fingers begin to swipe, or its key goes down (SwipeTap): the name is there from the row's first moment;
// - opened any other way (a corner of the screen, its icon in the Dock): it puts "transient" windows away, and macOS says so
//   of Margin's `sentry`, a point of a window, nearly clear (27.3, 2026-12-23: 0.3 s after the row came, when it's at rest).
//   There's no other notice of it left: the Dock's (`AXExposeShowAllWindows`) isn't sent any more, and Accessibility's own
//   tell nothing of the row. It's only ever on the Desktop shown, put there a moment after that one has come: on every
//   Desktop, as it was at first, it was Margin's window on an empty one too, so macOS made Margin the app in front there
//   and went back to its Desktop, or brought its panel along (a swipe there, the last app on it quit or hidden).
//
// Opened out of an app's full screen, that Space shrinks to its picture in the row with every window on it. So a window that can't be
// on one stands ready then (`Cover.over`), as long as there's something else on each of the other Desktops, and goes as the
// fingers go sideways.
import AppKit

// Something on its way to where it belongs as macOS's own things go there: a spring with nothing to swing.
nonisolated struct Settling: Equatable {
    private(set) var at: Double, speed = 0.0
    init(_ at: Double) { self.at = at }

    // (The spring's own course over that time, whatever the display's pace.)
    mutating func step(_ dt: Double, to: Double, _ w: Double) {
        let d = at - to, v = speed + w * d, fall = exp(-w * dt)
        at = to + (d + v * dt) * fall
        speed = (speed - w * v * dt) * fall
        if abs(at - to) < 0.003, abs(speed) < 0.05 { (at, speed) = (to, 0) }
    }
    func isStill(at to: Double) -> Bool { at == to && speed == 0 }
}

// How far the row is up over the display's top edge (0: at rest, 1: all of it), a step at a time. It goes after the fingers, and
// once they're off to where it ends, more slowly (27.3, 2026-12-24: filmed at four speeds and held at four places, within
// three points).
nonisolated struct Slide: Equatable {
    private var its: Settling
    var up: Double { its.at }
    init(up: Double) { its = Settling(up) }
    // By itself, that long after it set off.
    init(opens: Bool, for seconds: Double) {
        its = Settling(opens ? 1 : 0)
        step(max(0, seconds), fingers: nil, open: opens)
    }
    // How long ago it set off, by how much of the way is behind it.
    static func since(_ part: Double) -> Double? {
        guard part > 0, part < 0.98 else { return nil }
        var low = 0.0, high = 0.4
        for _ in 0..<30 { let t = (low + high) / 2; if 1 - (1 + 25 * t) * exp(-25 * t) < part { low = t } else { high = t } }
        return low
    }

    // The same by two moments of it, `dt` apart: `ratio`, the way behind it then to the one before.
    static func since(ratio: Double, after dt: Double) -> Double? {
        func gone(_ t: Double) -> Double { 1 - (1 + 25 * t) * exp(-25 * t) }
        guard ratio > 1.05, dt > 0 else { return nil }
        var low = 0.0005, high = 0.4
        for _ in 0..<30 { let t = (low + high) / 2; if gone(t + dt) / gone(t) > ratio { low = t } else { high = t } }
        return low + dt
    }

    // `fingers`: how far their swipe is. `open`: Mission Control was as they came down, or is as it's left alone.
    mutating func step(_ dt: Double, fingers: Double?, open: Bool) {
        if let far = fingers.map({ min(1, abs($0)) }) { its.step(dt, to: open ? far : 1 - far, 50) } else { its.step(dt, to: open ? 0 : 1, 25) }
    }
    func isStill(open: Bool) -> Bool { its.isStill(at: open ? 0 : 1) }
}

// The very frame in which Mission Control sets off by itself, opened by a key or closed: every window in it is drawn smaller, or
// larger again, by the same course as the row's and in the same frames (27.3, 2026-12-24), and the window server says how large
// each is just now (`CGWindowListCopyWindowInfo`, any app's, no permission asked for).
nonisolated final class SetsOff: @unchecked Sendable {
    private let queue = DispatchQueue(label: "margin.sets-off", qos: .userInteractive)
    // The largest few windows on the screen and their widths.
    static func windows() -> [CGWindowID: Double] {
        let all = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap { w -> (CGWindowID, CGRect)? in
            guard let n = w[kCGWindowNumber as String] as? CGWindowID, let level = w[kCGWindowLayer as String] as? Int, (0...1).contains(level), let b = w[kCGWindowBounds as String] as? NSDictionary,
                  let r = CGRect(dictionaryRepresentation: b), r.width > 300, r.height > 200 else { return nil }
            return (n, r)
        }
        return Dictionary(all.sorted { $0.1.width * $0.1.height > $1.1.width * $1.1.height }.prefix(4).map { ($0.0, Double($0.1.width)) }) { a, _ in a }
    }
    static func widths(_ of: [CGWindowID]) -> [CGWindowID: Double] { places(of).mapValues { Double($0.width) } }
    // Where they're drawn just now.
    static func places(_ of: [CGWindowID]) -> [CGWindowID: CGRect] {
        let ids = of.map { UnsafeRawPointer(bitPattern: UInt($0)) } as [UnsafeRawPointer?]
        var its: [CGWindowID: CGRect] = [:]
        ids.withUnsafeBufferPointer { p in
            guard let list = CFArrayCreate(nil, UnsafeMutablePointer(mutating: p.baseAddress), p.count, nil) else { return }
            for w in CGWindowListCreateDescriptionFromArray(list) as? [[String: Any]] ?? [] {
                if let n = w[kCGWindowNumber as String] as? CGWindowID, let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b) { its[n] = r }
            }
        }
        return its
    }
    // Opened: the first change is the first step. Closed: from `rest`, to `full`. `beat`: a frame's moment, and how far they are apart.
    // The moment it set off as seen on the display.
    func watch(_ was: [CGWindowID: Double], full: [CGWindowID: Double]? = nil, beat: @escaping @Sendable () -> (at: Double, every: Double), then: @escaping @Sendable (Double) -> Void) {
        guard !was.isEmpty else { return }
        queue.async {
            let t0 = ProcessInfo.processInfo.systemUptime, ids = Array(was.keys)
            var last = full == nil ? was : Self.widths(ids), first: (n: CGWindowID, gone: Double, at: Double)?
            while case let now = ProcessInfo.processInfo.systemUptime, now - t0 < 0.4 {
                let its = Self.widths(ids)
                if let n = ids.first(where: { its[$0] != nil && last[$0] != nil && its[$0] != last[$0] }), let w = its[n] {
                    var b = beat()
                    while b.at < t0 - 0.05, ProcessInfo.processInfo.systemUptime - now < 0.03 { usleep(300); b = beat() } // (the display's own beat, not one of long ago)
                    let seen = b.at + ((now - b.at) / b.every).rounded(.up) * b.every
                    if let full { // (which step it is: by how far it has come)
                        if let whole = full[n], let rest = was[n], abs(whole - rest) > 40, let t = Slide.since((w - rest) / (whole - rest)) { return then(seen - t) }
                        // (Another Desktop's by now, its windows' own widths not known: by two steps.)
                        if full[n] == nil, let rest = was[n], abs(w - rest) > 1 {
                            if let f = first, f.n == n, seen > f.at, let t = Slide.since(ratio: (w - rest) / f.gone, after: seen - f.at) { return then(seen - t) }
                            if first == nil { first = (n, w - rest, seen) }
                        }
                    } else if w < last[n]! { return then(seen - b.every) }
                }
                last = its
                usleep(700)
            }
        }
    }
}

// One Desktop slides to the next inside Mission Control. The row stands still there, and every window goes along with its Desktop,
// the name's too, one that's on all of them or not. So the name goes the other way in it by as much, in the very frame (27.3,
// 2026-12-24, filmed: a frame's worth off once in fifty or so, and nothing is drawn between the two Desktops, where the row's own is seen
// for the frame or two that takes):
// - with the fingers, as the tap hears of them, before the Dock does (`fingers`): the Dock goes to that place at once too;
// - once they're off, the window server says where the window is (`CGWindowListCopyWindowInfo`), and the moment that changes is
//   known: once a display frame, at the same point of it for as long as a slide lasts.
nonisolated final class SlideAlong: @unchecked Sendable {
    // The Dock's own spring once the fingers are off (27.3: fitted to its steps, within six points over the whole way).
    struct Course: Equatable {
        static let pace = 13.6
        var at: Double, speed: Double, to: Double
        // Let go of there: on to the next Desktop, or back.
        init(at: Double, speed: Double, way: Double, back: Bool) {
            (self.at, self.speed) = (at, speed)
            to = back ? 0 : (abs(speed) > way / 8 ? speed > 0 : at > 0) ? way : -way
        }
        // Seen at two places a frame apart: its end is the next one that way.
        init?(from was: Double, to now: Double, way: Double, frame: Double) {
            guard now != was, way > 0, frame > 0, abs(now - was) < way / 3 else { return nil }
            let end = now > was ? ((now / way).rounded(.down) + 1) * way : ((now / way).rounded(.up) - 1) * way
            let d = was - end, fall = exp(-Self.pace * frame), q = ((now - end) / fall - d) / frame
            (at, speed, to) = (now, (q - Self.pace * d - Self.pace * q * frame) * fall, end)
        }
        func after(_ dt: Double) -> Course {
            var its = self
            let d = at - to, q = speed + Self.pace * d, fall = exp(-Self.pace * dt)
            (its.at, its.speed) = (to + (d + q * dt) * fall, (speed - Self.pace * q * dt) * fall)
            return its
        }
    }
    static let gap = 64.0 // between two Desktops
    private static let reach = 0.75 // how far a whole swipe of the fingers takes it, of the way to the next
    private let lock = NSLock()
    private var layer: CALayer?, other: CALayer?, far: CALayer?, window: CGWindowID = 0, home = 0.0, way = 0.0
    private var beat = 0.0, frame = 1.0 / 60 // the display's
    private var put = 0.0, going = false
    private var held = false, base = 0.0, began = 0.0, told = 0.0 // the fingers
    private var gives = false // ...past the last Desktop, less and less: as it's seen then
    private var edge = (left: false, right: false) // the Desktop shown has none that way
    private var begun = false // the Dock's first step has been seen
    private var course: Course? // and after them
    private var awaited = 0.0 // a key's: how long it's waited for
    var moved: @Sendable () -> Void = {} // it slides, or has come to rest
    var leaves: @Sendable () -> Void = {} // ...with Mission Control closed

    private static func now() -> Double { CACurrentMediaTime() }
    private static func place(_ window: CGWindowID) -> Double? {
        let its = (CGWindowListCopyWindowInfo([.optionIncludingWindow], window) as? [[String: Any]])?.first?[kCGWindowBounds as String] as? NSDictionary
        return its.flatMap { CGRect(dictionaryRepresentation: $0) }.map { Double($0.minX) }
    }
    // Mission Control is open: what's drawn in `layer`, of a window that's `home` from the left where it rests. `other`: the same again,
    // for the window as it comes in with the other Desktop: it's back where it rests in one step then, and that one's there by then.
    // `far`: again, in a window that many Desktops further right (`Cover.reaches`).
    func opens(_ layer: CALayer, other: CALayer, far: CALayer?, window: CGWindowID, home: Double, way: Double) {
        lock.lock()
        defer { lock.unlock() }
        (self.layer, self.other, self.far, self.window, self.home, self.way) = (layer, other, far, window, home, way)
    }
    // Which way there's no other Desktop, from the one shown.
    func ends(left: Bool, right: Bool) { lock.withLock { edge = (left, right) } }
    func shuts() {
        lock.lock()
        defer { lock.unlock() }
        if put != 0 { puts(0) }
        (layer, other, far, held) = (nil, nil, nil, false)
    }
    // A frame of the display. Whether it slides by now: gone to by the keyboard, nothing else tells.
    func ticks(_ at: Double, _ frame: Double) {
        lock.lock()
        (beat, self.frame) = (at, max(frame, 1.0 / 240))
        let its = layer != nil && !going ? (window, home) : nil
        lock.unlock()
        if let its, let x = Self.place(its.0), abs(x - its.1) > 0.5 { goes() }
    }
    var slides: Bool { lock.lock(); defer { lock.unlock() }; return going }

    // (Locked, both.)
    private func puts(_ x: Double) {
        put = x
        guard let layer else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        layer.sublayerTransform = CATransform3DMakeTranslation(-x, 0, 0)
        far?.sublayerTransform = CATransform3DMakeTranslation(-x, 0, 0)
        other?.opacity = x == 0 ? 0 : 1
        other?.sublayerTransform = CATransform3DMakeTranslation(x < 0 ? -x - way : way - x, 0, 0)
        CATransaction.commit()
        CATransaction.flush()
    }
    private func phase(_ t: Double) -> Double { let p = (t - beat).truncatingRemainder(dividingBy: frame); return p < 0 ? p + frame : p }

    // The fingers' swipe, on the tap's thread before the Dock hears of it. `speed`: as they let go.
    func fingers(_ step: DockSwipe.Step, _ progress: Double, speed: Double, begins: Bool) {
        lock.lock()
        guard layer != nil, progress.isFinite, speed.isFinite else { lock.unlock(); if begins { leaves() }; return }
        // (The window server makes its picture right after the display's beat. What comes in that moment could be in it here and not
        // there, and the Dock takes a thousandth of a second to it: right after, for both.)
        let p = phase(Self.now()), wait = p > frame - 0.0014 ? frame - p + 0.0009 : p < 0.0009 ? 0.0009 - p : 0
        if wait > 0 {
            lock.unlock()
            usleep(UInt32(wait * 1e6))
            lock.lock()
        }
        let t = Self.now()
        if begins { (base, held, gives, began, begun, course) = (put, true, false, t, false, nil) }
        if held, !begun, put == 0, progress > 0 ? edge.left : progress < 0 && edge.right { gives = true }
        if case .ends(let back) = step {
            if held { course = Course(at: put, speed: gives ? 0 : speed * Self.reach * way, way: way, back: back || gives) }
            held = false
        } else if held {
            told = t
            // (The Dock's own first step comes a little later: that one as it's seen.)
            if begun && t - began > 0.02 || t - began > 0.035, !gives { puts(base + Self.reach * way * progress) }
        }
        lock.unlock()
        if begins { goes() }
    }

    // A key that goes a Desktop on, on its way to the Dock.
    func pressed() {
        lock.lock()
        let open = layer != nil
        if open { awaited = Self.now() + 0.25 }
        lock.unlock()
        if open { goes() } else { leaves() }
    }

    // Along with it till it rests.
    private func goes() {
        lock.lock()
        let first = !going && layer != nil
        going = going || first
        lock.unlock()
        guard first else { return }
        let t = Thread { [self] in follows() }
        (t.name, t.qualityOfService) = ("margin.slide-along", .userInteractive)
        t.start()
        moved()
    }
    private func follows() {
        // (Off a full-screen app's Space the window is drawn as if it had been on the first Desktop all along: whole Desktops
        // further left, till it's at rest again.)
        var whole: Double?
        var seen = 0.0, still = Self.now(), before = Self.now(), ahead = false
        // The Dock makes a step once a frame, at the same point of it each time: when the next one comes, at the earliest and the latest.
        var next: (from: Double, to: Double)?
        while true {
            lock.lock()
            let (its, from, asked, hand, way) = (window, home, told, held, max(1, way)), open = layer != nil, beside = far == nil
            // (One right at the beat: the answer that it was made comes after the window server's picture. So it's there a little
            // before the Dock then, where that will be.)
            let near = next.map { let p = phase($0.to); return p > frame - 0.0015 || p < 0.0008 } == true
            if near, !ahead, !held, let c = course, let next, next.to - Self.now() < 0.003 { puts(c.after(frame).at); ahead = true }
            lock.unlock()
            guard open else { break }
            // (Nothing comes till then.)
            if let next, !hand, case let wait = next.from - (near && !ahead ? 0.0025 : 0.001) - Self.now(), wait > 0 { usleep(UInt32(min(wait, 0.02) * 1e6)); if near, !ahead { continue } }
            guard let at = Self.place(its).map({ $0 - from }) else { break }
            // (One Desktop further and no full-screen app's: it was opened with the slide before that nearly over, whose end is a whole
            // one away from where the window rests. Taken for at rest there, the name was gone for a frame.)
            if whole == nil, at != 0 { let n = (at / way).rounded(); whole = beside && abs(n) == 1 ? 0 : n * way }
            let x = at == 0 ? 0 : at - (whole ?? 0)
            let t = Self.now()
            lock.lock()
            if x != seen {
                if hand || held {
                    // (Not what a swipe has moved since it was asked.)
                    if held, told == asked, t - told > 0.002, abs(x - put) > 3, t - began > 0.03 { gives = true }
                    // (Its first step is that far, or a finger's step behind. Much less: there's no Desktop that way.)
                    if held, !begun, abs(put - base) > 20, abs(x - base) < abs(put - base) * 0.4 { gives = true }
                    begun = true
                    if gives || t - began < 0.03, x != put { puts(x) }
                    next = nil
                } else {
                    let then = course?.after(frame)
                    if var then, abs(then.at - x) < 4 { then.at = x; course = then } else { course = Course(from: seen, to: x, way: way, frame: frame) }
                    if abs(x - put) > (ahead ? 4 : 0) { puts(x) }
                    let its = (from: max(before, next?.from ?? 0), to: min(t, next?.to ?? t))
                    next = its.from < its.to ? (its.from + frame, its.to + frame) : (before + frame, t + frame)
                }
                (seen, still, ahead) = (x, t, false)
            } else if let its = next, t > its.to + 0.004 { next = (its.from + frame, its.to + frame); ahead = false } // (none came)
            before = t
            let over = !held && x == 0 && t - still > 0.1 && t > awaited
            lock.unlock()
            if over { break }
            usleep(t - still > 0.3 ? 4000 : 200) // (fingers held still)
        }
        lock.lock()
        if !held, put != 0 { puts(0) }
        (going, course, edge) = (false, nil, (false, false))
        lock.unlock()
        moved()
    }
}

final class DesktopName {
    private let own: OwnDesktop.One
    var n: Int { own.n } // (its Desktop's number)
    private let sentry: NSPanel
    private lazy var cover = Cover()
    private var notes: [(from: NotificationCenter, NSObjectProtocol)] = []
    private var looking = false, isOpen = false, shown: DesktopCalls.Plate?, seen: DesktopCalls.Plate?
    private let queue = DispatchQueue(label: "margin.desktop-name", qos: .userInteractive), asks = DispatchQueue(label: "margin.desktop-name.asks", qos: .userInteractive)
    var overview: (Bool) -> Void = { _ in } // Mission Control's row there, and gone: the moment it begins to close
    var closed: () -> Void = {} // it's over: Desktops may have come and gone
    private(set) var opens = false // the fingers go up for it, or its key was pressed, and its row isn't there yet
    var gaveUp: () -> Void = {} // ...nor came
    var arrives: () -> Void = {} // ...with a Desktop just swiped to
    // The front app's windows alone (App Exposé, a swipe down or its key), and over again. (The sentry is away from that too.)
    var alone: (Bool) -> Void = { _ in }
    private(set) var isAlone = false { didSet { if isAlone != oldValue { alone(isAlone) } } }
    var inSight: () -> Void = {} // what was over its Desktop begins to go: either of the two, or anything else of macOS's
    // The swipe in and out of it, heard as it begins.
    var fingers: Fingers?
    private var slide: Slide?, wasOpen = false, pace: CADisplayLink?, last = 0.0
    private var turn: (from: CGPoint, left: Settling)? // the row opens to its pictures, or closes to its names: where the name was, and how much of the way is left
    private var aside = Settling(0) // the pictures of an opened one back to its middle as Mission Control closes
    private static let easy = 16.5 // (how fast both are)
    private var held: Double? // the fingers a frame ago: as the row follows them while a slide to another Desktop isn't over yet, and closing
    private var behindBy: Double { !wasOpen ? 0.65 : shown?.opened == true ? 0.1 : 0.9 } // ...so much of one
    private var late = 0.0 // (an open row sets off a little after the fingers)
    private var way = 1.0 // the swipe that opened it: up, or down for the front app's windows alone

    fileprivate static func window(_ rect: NSRect, level: NSWindow.Level, _ behavior: NSWindow.CollectionBehavior) -> NSPanel {
        let p = NSPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = level
        p.collectionBehavior = behavior.union(behavior.contains(.fullScreenPrimary) ? .ignoresCycle : [.fullScreenAuxiliary, .ignoresCycle])
        (p.isOpaque, p.hasShadow, p.backgroundColor, p.animationBehavior) = (false, false, .clear, .none)
        (p.isReleasedWhenClosed, p.hidesOnDeactivate, p.canHide, p.ignoresMouseEvents) = (false, false, false, true)
        return p
    }

    init(_ own: OwnDesktop.One) {
        self.own = own
        // (Over the band at the top and what else is Margin's: it's told as unseen when something covers it too.)
        let edge = NSScreen.screens.first?.frame ?? .zero
        sentry = Self.window(NSRect(x: edge.minX, y: edge.midY, width: 2, height: 2), level: NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1), [.transient, .moveToActiveSpace])
        along.moved = { [weak self] in DispatchQueue.main.async { MainActor.assumeIsolated {
            guard let self else { return }
            (self.rests, self.slid) = (false, self.slid || self.along.slides)
        } } }
        along.leaves = { [weak self] in DispatchQueue.main.async { MainActor.assumeIsolated { self?.leaves() } } }
        sentry.backgroundColor = NSColor(white: 0.5, alpha: 0.02) // (none at all and macOS doesn't count it as seen)
        let spaces = NSWorkspace.shared.notificationCenter
        notes = [(.default, NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: sentry, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.changed() } }),
                 (spaces, spaces.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.follows() } })]
        stands()
    }
    // Its Desktop is gone, the window that had it closed: no name any more.
    func goes() {
        spaces += 1
        isGone = true
        pace?.invalidate()
        pace = nil
        along.shuts()
        sentry.orderOut(nil)
        cover.everywhere(false)
        cover.leaves()
    }
    private var isGone = false
    // (Both on the Desktop shown, a moment after that has come.)
    private func stands() {
        guard !isGone else { return }
        sentry.orderFrontRegardless()
        own.looks()
        sideways = 0
        if slide == nil { covers() } // (or once it's closed)
        // (What it's drawn with takes 20 ms the first time: not as it opens.)
        if slide == nil, let s = screen, let plate = known(on: s) { cover.prepares(plate) }
    }
    private var stood = false // the name's window is on the Space shown
    private func covers() {
        stood = true
        guard let beside = own.besideFull() else { return covers(over: false) }
        let mine = spaces
        asks.async { [weak self] in
            let used = beside()
            DispatchQueue.main.async { MainActor.assumeIsolated { if let self, mine == self.spaces, self.stood { self.covers(over: used) } } }
        }
    }
    private func covers(over: Bool, both: Bool = false) {
        cover.waits(on: screen, over: over, both: both)
        if slide == nil { cover.everywhere(false) }
        guard isOpen else { return }
        cover.everywhere(true)
        cover.goes(with: along, way: gap)
        rests = false
    }
    // Mission Control opens within that moment and it isn't on all of them (`leaves`): at once then, or macOS's number is seen for as long
    // as it's open. (Ordered in this late it fades in, over a quarter of a second.)
    private func hurries() {
        let full = own.besideFull()
        // (On its way to a full-screen app's Space, not there yet: the row comes down over it as on a Desktop, for the usual one.)
        guard cover.isEverywhere ? sideways == 0 && full != nil && !cover.isOver : !stood || sideways > 0 else { return }
        spaces += 1
        (sideways, stood) = (0, true)
        if let full, full() { return covers(over: true, both: cover.isEverywhere) }
        covers(over: false)
        cover.everywhere(true)
    }
    private func stands(in seconds: Double) {
        spaces += 1
        let mine = spaces
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in if let self, mine == spaces { stands() } }
    }
    private var screen: NSScreen? {
        own.display.flatMap { id in NSScreen.screens.first { ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == id } } ?? NSScreen.screens.first
    }
    deinit { for (center, note) in notes { center.removeObserver(note) } }

    private var spaces = 0
    private var sideways = 0.0 // when the fingers began to, or a key, till the other Desktop is there
    private func follows() {
        sentry.orderOut(nil)
        isAlone = false
        sideways = 0
        if slide == nil, !cover.isEverywhere { stood = false; cover.leaves() }
        // (A full-screen app's Space: there it's another window, `Cover.over`.)
        if slide == nil, cover.isEverywhere, own.besideFull() != nil { covers() }
        stands(in: 0.4)
        // (Opened a moment before macOS said so of the Desktop.)
        if slide != nil, !isOpen, !cover.isEverywhere { stood = false; hurries() }
    }
    // The fingers have begun to go sideways, or a key. Up again right after, Mission Control has the name from its first moment only if
    // its window is on that Desktop by then: so it's on all of them till the slide is over. Not with one of them empty: on its way there
    // macOS would take Margin for the app in front. (Given up: as it was after.)
    private func leaves() {
        guard slide == nil else { return }
        sideways = ProcessInfo.processInfo.systemUptime
        own.looks()
        if cover.isOver {
            cover.leaves()
            stood = false
        }
        stands(in: 1.2)
        guard let beside = own.beside() else { return }
        asks.async { [weak self] in
            guard beside() else { return }
            DispatchQueue.main.async { MainActor.assumeIsolated {
                guard let self, self.slide == nil else { return }
                self.cover.roams(on: self.screen)
                self.stood = true
            } }
        }
    }

    // (Unseen for any other reason, a display asleep: Mission Control isn't open, and that's the end of it.)
    private func changed() {
        guard sentry.isVisible else { return }
        guard sentry.occlusionState.contains(.visible) else {
            look()
            if !isAlone, !isOpen, slide == nil, DesktopCalls.isOpen { isAlone = true }
            return
        }
        inSight()
        // (Its windows are on their way back for a third of a second.)
        if isAlone, slide == nil { DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { [weak self] in if let self, slide == nil, sentry.occlusionState.contains(.visible) { isAlone = false } } }
    }
    let along = SlideAlong() // (one Desktop to the next in there)

    private static let sets = 0.012 // how long after its key the row sets off
    var wasShown: Bool { shown?.lit != false } // Margin's Desktop was the one shown, as it began to close
    private var awaited = 0.0
    private let off = SetsOff(), beat = Beat()
    private var full: [CGWindowID: Double] = [:], small: [CGWindowID: Double] = [:] // the windows' widths before it opened, and in it
    private var setOff: Double? // when, by the display
    private var waitsFor = 0.0 // ...till it's known, no longer than this
    nonisolated final class Beat: @unchecked Sendable {
        private let lock = NSLock()
        private var its = (at: ProcessInfo.processInfo.systemUptime, every: 1.0 / 60)
        var now: (at: Double, every: Double) { get { lock.withLock { its } } set { lock.withLock { its = newValue } } }
    }
    private func sets(_ was: [CGWindowID: Double], full: [CGWindowID: Double]? = nil) {
        (setOff, waitsFor) = (nil, ProcessInfo.processInfo.systemUptime + 0.12)
        off.watch(was, full: full, beat: { [beat] in beat.now }) { [weak self] at in DispatchQueue.main.async { MainActor.assumeIsolated {
            guard let self, ProcessInfo.processInfo.systemUptime < self.waitsFor else { return } // (too late: it's another's)
            self.setOff = at
            if let link = self.pace, self.last != 0 { self.step(link, ahead: link.duration) } // (into the very next frame, where it will be then)
        } } }
    }
    // Opened by its key: the row comes down by itself. Nothing came of it: the look says so.
    func pressed() {
        guard !own.isAtWork, own.there, !isOpen, slide == nil else { return }
        opens = true
        (slide, wasOpen, late, awaited) = (Slide(up: 1), false, Self.sets, ProcessInfo.processInfo.systemUptime + 0.7)
        full = SetsOff.windows()
        if !full.isEmpty { sets(full) }
        let soon = !stood || !sentry.isVisible, moves = ProcessInfo.processInfo.systemUptime - sideways < 1 // (macOS doesn't take the key then)
        if !moves {
            if soon { arrives() }
            hurries()
            guesses(soon)
        }
        look()
        runs()
    }
    // It has begun to close: by itself the row is on its way before Margin can tell how far, and with the fingers macOS sets off one to three frames
    // after them. So its cover is higher for the first tenth of a second.
    private var leftAt = 0.0
    private var isLeaving: Bool { ProcessInfo.processInfo.systemUptime - leftAt < 0.1 }
    // The fingers have begun to go up or down.
    func swiped() {
        guard !own.isAtWork, own.there else { return }
        wasOpen = isOpen
        if slide == nil, !wasOpen { (slide, opens) = (Slide(up: 1), true); full = SetsOff.windows() }
        late = wasOpen ? 0.06 : 0
        held = wasOpen || sideways > 0 ? 0 : nil
        if !wasOpen {
            let soon = !stood || sideways > 0 || !sentry.isVisible
            if soon { arrives() }
            hurries()
            guesses(soon)
        }
        look()
        runs()
    }

    // The row can be read a twentieth of a second after it has set off, two or three frames with macOS's number in them. So till then
    // the name is where it was at rest the last time, with the same Desktops (whichever is shown) and the pointer not up there, where the row opens.
    // (Kept for the first time after a start too, by what the row is made of.)
    private var before: (row: [UInt64], frame: CGRect, plate: [String: Any])?, guessed = 0.0
    private static let places = "MarginDesktopNamePlaces"
    private func kind(_ frame: CGRect) -> String { "\(own.kinds) \(Int(frame.width))x\(Int(frame.height))" }
    private func keeps(_ plate: DesktopCalls.Plate, _ frame: CGRect) {
        guard let its = plate.kept, case let row = own.row, row.count > 1 else { return }
        let these = Array(row.dropLast()), was = before
        before = (these, frame, its)
        if let was, was.row == these, was.frame == frame, NSDictionary(dictionary: was.plate).isEqual(to: its) { return }
        var all = UserDefaults.standard.dictionary(forKey: Self.places) ?? [:]
        if all.count > 7 { all = [:] }
        all[kind(frame)] = its
        UserDefaults.standard.set(all, forKey: Self.places)
    }
    private func known(on s: NSScreen) -> DesktopCalls.Plate? {
        guard case let row = own.row, row.count > 1 else { return nil }
        let its = before.flatMap { $0.frame == s.frame && $0.row == Array(row.dropLast()) ? $0.plate : nil } ?? UserDefaults.standard.dictionary(forKey: Self.places)?[kind(s.frame)] as? [String: Any]
        return its.flatMap { DesktopCalls.Plate(kept: $0, lit: own.isShown) }
    }
    private func guesses(_ soon: Bool) {
        // (Not out of the front app's windows alone, where the sentry is away and no row comes. `soon`: it isn't back yet.)
        guard shown == nil, !cover.isOver, soon || sentry.occlusionState.contains(.visible), let s = screen, NSEvent.mouseLocation.y < s.frame.maxY - 60, let plate = known(on: s) else { return }
        (shown, guessed) = (plate, ProcessInfo.processInfo.systemUptime)
        strip = strip || plate.lit || own.besideFull() != nil
    }

    private func look() {
        guard !looking, !own.isAtWork, let reader = own.plate() else { return }
        looking = true
        queue.async { [weak self] in
            var last: DesktopCalls.Plate?, missing = 0, known = false
            let t0 = ProcessInfo.processInfo.systemUptime
            func tell(_ plate: DesktopCalls.Plate?) { last = plate; DispatchQueue.main.async { MainActor.assumeIsolated { self?.show(plate) } } }
            // (Its row can still be on its way, half a second and more when macOS is busy; one that never comes isn't as known. Gone for two looks: closed, or a
            // Desktop just made or taken away.)
            while true {
                let been = ProcessInfo.processInfo.systemUptime - t0
                if let now = reader.read() {
                    (missing, known) = (0, true)
                    if now != last { tell(now) }
                } else {
                    missing += 1
                    if last != nil { tell(nil) }
                    if missing > 3, known || been > 0.6, !DesktopCalls.isOpen || !known && been > 3 { break }
                }
                usleep(been < 20 ? 8_000 : 25_000)
            }
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.show(nil); self?.looking = false; self?.gone = false; self?.closed() } }
        }
    }

    private var gone = false // ...with another Desktop: its row can be read for a moment more
    var opened: (_ foot: CGFloat?) -> Void = { _ in } // the row is open down to there (nil: closed): presses in it are wanted (`picks`)
    // A press in the row, another Desktop's picture perhaps: that one grows to the display from there, over the row, which stays till it's
    // covered. The name's window, on all of them, went into it, and macOS's number was there for three or four frames. So it's this Desktop's
    // alone by then. (Nothing came of it: on all of them again.)
    private var picked = 0.0, pickedOn: UInt64?
    private var hasGone: Bool { bound && !isOpen && own.row.last != pickedOn }
    fileprivate(set) var bound = false
    func picks() {
        guard isOpen, !bound, slide?.up == 0, !along.slides, cover.binds() else { return }
        (bound, picked, pickedOn) = (true, ProcessInfo.processInfo.systemUptime, own.row.last)
        func look() {
            guard bound, isOpen else { return }
            guard ProcessInfo.processInfo.systemUptime - picked > 0.5, NSEvent.pressedMouseButtons == 0 else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { look() } }
            bound = false
            cover.everywhere(true)
            cover.goes(with: along, way: gap)
        }
        look()
    }
    // Its own button taken along with the pointer. macOS takes a Desktop to the display it's let go over, but for the one shown:
    // that one goes back to its place (27.0.1 and 27.3, 2027-01-02). So Margin has it there then, unless macOS did by itself.
    var letGo: (_ over: CGDirectDisplayID) -> Void = { _ in }
    private var grabbed = false
    func grabs() {
        guard !grabbed, isOpen, !own.isAtWork, own.isShown, NSScreen.screens.count > 1, let from = own.display,
              shown?.holds(ScreenGeometry.topLeftPoint(NSEvent.mouseLocation)) == true else { return }
        grabbed = true
        func look() {
            guard NSEvent.pressedMouseButtons & 1 == 0 else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.02) { look() } }
            let at = NSEvent.mouseLocation, over = NSScreen.screens.first { $0.frame.contains(at) }?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
            guard let to = over?.uint32Value, to != from, DesktopCalls.isOpen else { return grabbed = false }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [self] in
                grabbed = false
                if !own.isAtWork, own.isShown, own.display == from { letGo(to) }
            }
        }
        look()
    }
    // What Mission Control's row says. Nil: there's none, or it has begun to close.
    private func show(_ plate: DesktopCalls.Plate?) {
        guard !gone || plate == nil else { return }
        let was = isOpen
        if own.isAtWork || plate == nil { if was { opened(nil) } } else if let plate, !was || plate.opened != seen?.opened { opened(plate.top + plate.row) }
        if isOpen != (plate != nil) { isOpen.toggle(); overview(isOpen); opens = false }
        seen = own.isAtWork ? nil : plate // (Margin's own, under its cover)
        if own.isAtWork { return ends() }
        if plate != nil { isAlone = false }
        if let plate, !was {
            Diagnostics.note("own Desktop: its name in Mission Control, over \"\(plate.name)\"\(slide == nil ? "" : ", from the swipe's first moment")")
            if slide == nil { slide = Slide(up: 0) } // (neither a swipe nor a key: it's at rest by now)
            (awaited, guessed) = (0, 0)
            hurries()
            if !plate.opened, cover.isOver { cover.wasNone() }
            strip = strip || plate.lit || own.besideFull() != nil
            cover.everywhere(true)
            cover.goes(with: along, way: gap)
            slid = false
        }
        if let plate, plate != shown {
            if let shown, shown.opened != plate.opened, slide?.up == 0 { turn = (place(of: shown), Settling(1)) }
            shown = plate
            draw()
        }
        // (Closed by a press on another Desktop in the row: that one grows to the display from there, this window in it.)
        if was, plate == nil, let shown, shown.lit != own.isShown { gone = true; return ends() }
        if was, plate == nil, slide?.up == 0, fingers?.now == nil { // (closed by itself)
            late = 0.018
            leftAt = ProcessInfo.processInfo.systemUptime
            draw()
            if !small.isEmpty { sets(small, full: full) }
        }
        if was != isOpen || fingers?.now != nil || turn != nil { runs() }
    }
    private func ends() {
        pace?.invalidate()
        (pace, slide, shown, turn, aside, guessed, held, strip) = (nil, nil, nil, nil, Settling(0), 0, nil, false)
        (small, setOff, waitsFor, front, leftAt) = ([:], nil, 0, nil, 0)
        glide(nil)
        along.shuts()
        bound = false
        cover.hide()
        if own.beside() == nil { cover.everywhere(false) } // (or a moment later, `stands`: it may be on another Desktop by now)
        (way, stood) = (1, false)
        if isAlone, !sentry.isVisible || sentry.occlusionState.contains(.visible) { isAlone = false } // (given up)
        if opens { opens = false; gaveUp() }
        stands(in: 0.4)
    }
    private var gap: Double { Double(screen?.frame.width ?? 0) + SlideAlong.gap }
    private var slid = false // to another Desktop, since it was opened
    private var strip = false // it was opened over the black strip at the top, Margin's or a full-screen app's

    // ---- along with the row ----

    private func runs() {
        guard pace == nil, slide != nil else { return }
        last = 0
        pace = screen?.displayLink(target: self, selector: #selector(steps))
        pace?.add(to: .main, forMode: .common)
    }
    @objc private func steps(_ link: CADisplayLink) { step(link, ahead: 0) }
    private func step(_ link: CADisplayLink, ahead: Double) {
        let target = link.targetTimestamp + ahead
        guard var its = slide, !hasGone else { return ends() }
        if guessed > 0, case let been = ProcessInfo.processInfo.systemUptime - guessed, been > 0.15, been > 3 || !DesktopCalls.isOpen { (shown, guessed) = (nil, 0); cover.hide() } // (there's no row)
        var far = fingers?.now
        let dt = last == 0 ? link.duration : target - last
        func gone(_ far: Double) -> Double { (wasOpen && shown?.opened == true ? 0.9 : 1) * (wasOpen ? max(0, -far * way) : max(0, far * way)) }
        if let was = held {
            // (Off again: it has caught up in the same frame.)
            if let now = far { (far, held) = (was + (now - was) * (1 - behindBy), now) } else { its.step(behindBy * dt, fingers: gone(was), open: wasOpen); held = nil }
        }
        last = target
        beat.now = (link.timestamp, link.duration)
        // (The fingers off, it's macOS's word whether it opens; no row yet: nothing to be seen of it either. On the way it came
        // from there's nothing more to open.)
        let open = far == nil ? seen != nil || guessed > 0 || ProcessInfo.processInfo.systemUptime < awaited : wasOpen
        if let far, !wasOpen, far != 0 { way = far < 0 ? -1 : 1; if far < 0 { isAlone = true } }
        if way < 0, guessed > 0 { (shown, guessed) = (nil, 0); cover.hide() } // (down, to the front app's windows alone: no row)
        let on = max(0, min(dt, 0.1) - late), goes = far.map(gone)
        var waits = false, begins = false
        if far == nil, let at = setOff {
            begins = open
            (setOff, waitsFor, late, glides) = (nil, 0, 0, nil)
            its = Slide(opens: open, for: target - at)
        } else if far == nil, waitsFor > ProcessInfo.processInfo.systemUptime, open || seen == nil { // (not off yet, as far as is known)
            waits = true
            if !open { its.step(on, fingers: goes, open: open) }
        } else { its.step(on, fingers: goes, open: open) }
        if its != slide { rests = false }
        if wasOpen, far != nil, slide?.up == 0, its.up > 0 { leftAt = ProcessInfo.processInfo.systemUptime }
        slide = its
        let closes = goes.map { wasOpen && $0 > 0 } ?? (!open && shown != nil)
        late = max(0, late - dt)
        // (By itself from here on: macOS moves it, whatever Margin's main thread is at. The apps come back at the same time.)
        if far != nil || open && (waits || late > 0) || shown == nil || behind || its.isStill(open: open) { glide(nil) } else if glides != open { glide(open, its, from: target + link.duration + late, begins: begins) } // (as seen: a frame later than what's drawn)
        aside.step(on, to: closes ? 1 : 0, Self.easy)
        turn?.left.step(on, to: 0, Self.easy)
        if turn?.left.isStill(at: 0) == true { turn = nil }
        // (Every frame for as long as it's open: nothing else says that a Desktop has begun to slide.)
        if isOpen { along.ticks(link.timestamp, link.duration) }
        let still = far == nil && turn == nil && its.isStill(open: open) && (!open || aside.isStill(at: 0))
        guard still else { return draw() }
        if !open { ends() } else if !rests {
            (rests, strip) = (true, own.besideFull() != nil) // (for the way back, from the one shown by then)
            draw()
            if let shown, !cover.isOver, let f = screen?.frame { keeps(shown, f) }
            measures()
            if !along.slides { settles() }
        } else if loose, !along.slides, !isLeaving {
            // (Its row opened or closed since: the shape on the way was left, a grey patch over the picture's edge. And the windows are of another size.)
            draw()
            measures()
        }
    }
    private func measures() {
        small = SetsOff.windows()
        for n in small.keys { if let w = NSApp.window(withWindowNumber: Int(n)) { full[n] = Double(w.frame.width) } } // (of the Desktop it was opened on they're known)
    }
    // At rest on a Desktop, or on a full-screen app's Space.
    private func settles() {
        let row = own.row
        guard let on = row.last, let i = row.dropLast().firstIndex(of: on), let screen else { return }
        if cover.isOver {
            // (Opened from there, macOS slides as if from the first one.)
            along.ends(left: false, right: false)
            cover.turns(slid, on: screen)
            if !slid { return }
            cover.goes(with: along, way: gap)
            draw()
        }
        along.ends(left: i == 0, right: i == row.count - 2)
        cover.reaches(own.besideFull() != nil && NSScreen.screens.count == 1 ? i : 0, of: gap, on: screen, with: along)
        draw()
    }

    private var glides: Bool? // on its way by itself: open, or closed
    private func glide(_ open: Bool?, _ from: Slide = Slide(up: 0), from at: Double = 0, begins: Bool = false) {
        guard glides != open else { return }
        glides = open
        guard let open, let shown else { return cover.glides(nil) }
        // (Opened by its key, macOS drops a frame as it begins, and this is drawn a frame late for the first two of it: so much further on there.)
        let frame = 1.0 / 60
        cover.glides((0..<72).map { n in
            var its = from
            let t = Double(n) / 120
            its.step(t + (begins ? frame * min(1, max(0, (3 * frame - t) / (2 * frame))) : 0), fingers: nil, open: open)
            return its.up * Double(shown.rise)
        }, every: 1.0 / 120, from: at)
    }
    private var rests = false // drawn as it is at rest
    private var loose = false // the last time it was drawn, that was in its shape on the way

    private func place(of plate: DesktopCalls.Plate) -> CGPoint {
        let to = CGPoint(x: plate.middle.x + plate.aside * aside.at, y: plate.baseline)
        return turn.map { CGPoint(x: to.x + ($0.from.x - to.x) * $0.left.at, y: to.y + ($0.from.y - to.y) * $0.left.at) } ?? to
    }

    // As far as the app's window is in front of the name, on its way: from where to where that's free. Nil: not at all.
    private var front: CGRect?
    private func free(_ plate: DesktopCalls.Plate) -> ClosedRange<CGFloat>? {
        let its = plate.pill(number: 60).insetBy(dx: -8, dy: 0), all = -CGFloat.greatestFiniteMagnitude...CGFloat.greatestFiniteMagnitude
        let now = SetsOff.places(Array(full.keys)).values.filter { $0.minY < its.maxY && $0.maxY > its.minY }.max { $0.width < $1.width }, was = front
        front = now
        guard let now else { return all }
        // (Seen a frame later: gone on as it did. Coming nearer: rather a moment too long than the number.)
        let last = was.map { $0.width > now.width ? $0 : now } ?? now
        let left = 2 * now.minX - last.minX, right = 2 * now.maxX - last.maxX
        if left > its.minX { return all.lowerBound...left }
        return right < its.maxX ? right...all.upperBound : nil
    }

    // Opened out of a full-screen app: that goes to its picture in the row, in front of it. (With the slide to it just over, macOS has
    // the row come down with names alone now and then, over everything as on a Desktop.)
    private var behind: Bool { cover.isOver && shown?.opened != false }

    private func draw() {
        guard let plate = shown, let slide else { return }
        // (What's drawn at a frame is seen at the next.)
        // (Out of a full-screen app, which goes to its picture in it or comes from there, the row stands still behind that.)
        let far = behind ? 0 : min(1, max(0, slide.up)), up = glides == nil ? far : 0, at = behind ? CGPoint(x: plate.middle.x, y: plate.baseline) : place(of: plate), still = far == 0 && turn == nil && at.x == plate.middle.x && !along.slides && !isLeaving
        loose = !still
        // (As dim as the row's names, which are under the black strip at the top while that fades, on Margin's Desktop and over a full-screen app.)
        guard let free = behind && (!rests || !isOpen) ? free(plate) : -CGFloat.greatestFiniteMagnitude...CGFloat.greatestFiniteMagnitude else { return cover.hide() }
        cover.show(plate, in: free, still: still, turns: turn != nil, glides: isLeaving || glides != nil && !plate.opened, off: CGSize(width: at.x - plate.middle.x, height: at.y - plate.baseline - up * plate.rise), light: plate.lit || strip ? 1 - 0.7 * far : 1)
    }
}

// (As the row's own names are drawn. Smoothed, as text is on most Macs, this one looked bold beside them.)
private final class Plain: NSTextField {
    override func draw(_ dirtyRect: NSRect) {
        NSGraphicsContext.current?.cgContext.setAllowsFontSmoothing(false)
        super.draw(dirtyRect)
    }
}

// What lies over the number, and Margin's name on that: one window along the display's top edge and past it on both sides, on the Desktop shown and empty
// until it's of use. It stays where it is, what's in it goes along with the row: moved itself, macOS drew it a tenth of a second
// late there, and one ordered in then it fades in, over a quarter of a second.
//
// - The number softened away by glass that has no colour of its own (`clears`): the row's exactly, whatever is behind it, where
//   every material as macOS has them makes a patch with an edge (2026-12-24: clear glass darker, an effect view grey).
// - Its letters softened away by themselves before, by the same glass in their shape, so their white isn't spread out in it. (In a
//   grey as they were at first, that one was seen on a strongly coloured picture.) Not on the way, when they're a little ahead or behind.
// - The Desktop shown has its number on a light pill, in a closed row: then it's all of the pill, to its very edge.
private final class Cover {
    // One such window. `signs`: the second for `SlideAlong`, as the window comes in with another Desktop.
    private final class Pane {
        let panel: NSPanel, signs: [Sign]
        private let part = NSView()
        var aside = 0.0 // how far it stands from where it's seen
        init(_ behavior: NSWindow.CollectionBehavior, signs n: Int) {
            panel = DesktopName.window(NSRect(x: 0, y: 0, width: 400, height: Cover.deep), level: NSWindow.Level(rawValue: Int(CGShieldingWindowLevel())), behavior)
            panel.contentView?.wantsLayer = true
            signs = (0..<n).map { _ in Sign() }
            part.wantsLayer = true
            part.layer?.masksToBounds = true
            panel.contentView?.addSubview(part)
            for s in signs {
                part.addSubview(s)
                s.isHidden = true
            }
            if n > 1 { signs[1].alphaValue = 0 }
        }
        func stands(_ frame: NSRect, aside: Double = 0) {
            let its = frame.offsetBy(dx: aside, dy: 0)
            self.aside = aside
            if panel.frame != its { panel.setFrame(its, display: false) }
            for s in signs { s.frame = NSRect(origin: .zero, size: its.size) }
            shows()
            panel.orderFrontRegardless()
        }
        // Up over the display's top edge by so many points, one after another.
        func glides(_ by: [Double]?, every: Double, from: Double) {
            guard let layer = part.layer else { return }
            layer.removeAnimation(forKey: "glides")
            guard let by else { return }
            let a = CAKeyframeAnimation(keyPath: "sublayerTransform.translation.y")
            (a.values, a.duration, a.beginTime) = (by, every * Double(by.count - 1), layer.convertTime(from, from: nil))
            (a.calculationMode, a.fillMode, a.isRemovedOnCompletion) = (.linear, .both, false)
            layer.add(a, forKey: "glides")
        }
        // What's between those two alone (the main display's points).
        func shows(_ free: ClosedRange<CGFloat> = -CGFloat.greatestFiniteMagnitude...CGFloat.greatestFiniteMagnitude) {
            let w = panel.frame.width, from = min(w, max(0, free.lowerBound - panel.frame.minX)), to = max(from, min(w, free.upperBound - panel.frame.minX))
            let its = NSRect(x: from, y: 0, width: to - from, height: panel.frame.height)
            if part.frame != its { part.frame = its; part.bounds = its }
        }
    }
    private let usual = Pane([.stationary, .moveToActiveSpace], signs: 2) // (a stationary one doesn't count as covered)
    // With a full-screen app shown, whose Space goes into its picture as Mission Control opens, and every window on it too: one that's on
    // all the Desktops and can't be there. It's seen in full from the first moment (27.3, 2026-12-24).
    private lazy var over = Pane([.stationary, .canJoinAllSpaces, .fullScreenPrimary], signs: 2)
    // For a slide off a full-screen app's Space in there, where the usual one is drawn whole Desktops further left.
    private lazy var far = Pane([.stationary, .canJoinAllSpaces], signs: 1)
    private var hasOver = false, hasFar = false // (made, each when it's first of use)
    private(set) var isOver = false
    private var now: Pane { isOver ? over : usual }
    private var panes: [Pane] { [now] + (hasFar && far.aside != 0 ? [far] : []) }

    static let deep: CGFloat = 200 // (an opened row is 165 high)
    private func place(on screen: NSScreen) -> NSRect {
        let f = screen.frame
        // (As far past the display as the name goes in it while the Desktops slide; most of it on this display, or it's another's. No
        // wider than macOS draws a window: 16384 of the display's points, 27.3.)
        let past = max(0, min(f.width * 0.8, (16000 / screen.backingScaleFactor - f.width) / 2)).rounded(.down)
        return NSRect(x: f.minX - past, y: f.maxY - Self.deep, width: f.width + 2 * past, height: Self.deep)
    }
    // `over`: with a full-screen app shown.
    // `both`: the usual one stays too.
    func waits(on screen: NSScreen?, over full: Bool = false, both: Bool = false) {
        guard let screen else { return }
        if hasOver, isOver, !full { over.panel.orderOut(nil) }
        if full { hasOver = true; if both { for s in usual.signs { s.isHidden = true } } else { usual.panel.orderOut(nil) } }
        isOver = full
        now.stands(place(on: screen))
    }
    // The usual one after all, if it's still there.
    func wasNone() {
        guard isEverywhere else { return }
        for s in over.signs { s.isHidden = true }
        over.panel.orderOut(nil)
        isOver = false
    }
    func goes(with along: SlideAlong, way: Double) {
        guard let layer = now.signs[0].layer, let other = now.signs[1].layer else { return }
        along.opens(layer, other: other, far: hasFar && far.aside != 0 ? far.signs[0].layer : nil, window: CGWindowID(now.panel.windowNumber), home: Double(now.panel.frame.minX), way: way)
    }
    // Opened from a full-screen app and at rest: the usual one is there too by then, nothing in it yet. `over`: that one from now on.
    func turns(_ over: Bool, on screen: NSScreen) {
        if !over || !usual.panel.isVisible {
            usual.stands(place(on: screen))
            everywhere(true)
        }
        if over { hide(); isOver = false }
    }
    // At rest on the Space that many from the first. 0: a Desktop.
    func reaches(_ n: Int, of way: Double, on screen: NSScreen, with along: SlideAlong) {
        guard n > 0 || hasFar && far.aside != 0 else { return }
        hasFar = true
        if n > 0 { far.stands(place(on: screen), aside: Double(n) * way) } else { drops() }
        goes(with: along, way: way)
    }
    private func drops() {
        guard hasFar else { return }
        far.aside = 0
        far.signs[0].isHidden = true
        far.panel.orderOut(nil)
    }
    // While Mission Control is open: on every Desktop, or it would slide away with the one shown as another is swiped to.
    func everywhere(_ on: Bool) {
        if !on { drops() }
        let its: NSWindow.CollectionBehavior = on ? .canJoinAllSpaces : .moveToActiveSpace, panel = usual.panel
        guard !panel.collectionBehavior.contains(its), !on || panel.isVisible else { return }
        panel.collectionBehavior = panel.collectionBehavior.subtracting([.canJoinAllSpaces, .moveToActiveSpace]).union(its)
    }
    // On the Desktop shown alone, as it stands. False: not the one that's seen.
    func binds() -> Bool {
        guard !isOver, !(hasFar && far.aside != 0), isEverywhere else { return false }
        everywhere(false)
        usual.panel.orderFrontRegardless() // (or it's gone from a Desktop that isn't Margin's)
        return true
    }
    var isEverywhere: Bool { usual.panel.isVisible && usual.panel.collectionBehavior.contains(.canJoinAllSpaces) }
    // On its way to another Desktop.
    func roams(on screen: NSScreen?) {
        guard let screen, !isEverywhere else { return }
        if !usual.panel.isVisible { usual.stands(place(on: screen)) }
        isOver = false
        everywhere(true)
    }
    func hide() {
        for s in usual.signs + (hasOver ? over.signs : []) + (hasFar ? far.signs : []) { s.isHidden = true }
    }
    func glides(_ by: [Double]?, every: Double = 0, from: Double = 0) { for p in panes { p.glides(by, every: every, from: from) } }
    func leaves() {
        hide()
        usual.panel.orderOut(nil)
        if hasOver { over.panel.orderOut(nil) }
    }
    private var ready: DesktopCalls.Plate?
    func prepares(_ plate: DesktopCalls.Plate) {
        guard ready != plate else { return }
        ready = plate
        Sign.prepares(plate, usual.panel.backingScaleFactor)
    }
    func show(_ plate: DesktopCalls.Plate, in free: ClosedRange<CGFloat>, still: Bool, turns: Bool, glides: Bool, off: CGSize, light: Double) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        now.shows(free)
        for p in panes {
            let its = ScreenGeometry.appKitRect(p.panel.frame.offsetBy(dx: -p.aside, dy: 0))
            for s in p.signs {
                s.isHidden = false
                s.show(plate, in: its, scale: p.panel.backingScaleFactor, still: still, turns: turns, glides: glides, off: off, light: light)
            }
        }
    }
}
private final class Sign: NSView {
    private let letters = Clear(), back = Clear(), text = Plain(labelWithString: "Margin")
    private var made: CoverShape?, inked: (String, CGFloat)?

    init() {
        super.init(frame: .zero)
        wantsLayer = true
        text.textColor = .white
        for v in [letters, back, text] { addSubview(v) }
    }
    required init?(coder: NSCoder) { nil }

    // `off`: how far from where the row's at rest it is (points, down). `turns`: the row opens or closes.
    func show(_ plate: DesktopCalls.Plate, in window: CGRect, scale: CGFloat, still: Bool, turns: Bool, glides: Bool, off: CGSize, light: Double) {
        func fine(_ v: CGFloat) -> CGFloat { (v * scale).rounded() / scale } // (whole points of the display)
        let font = NSFont.systemFont(ofSize: plate.size), middle = plate.middle.x + off.width - window.minX, line = window.maxY - plate.baseline - off.height
        if text.font?.pointSize != plate.size { text.font = font; text.sizeToFit() }
        let number = Self.wide(plate.name, font), pill = plate.lit && !plate.opened && !turns
        let to = CoverShape(plate, own: Self.wide("Margin", font), number: number, pill: pill, still: still, turns: turns, glides: glides)
        back.frame = NSRect(x: fine(to.area.minX + off.width - window.minX), y: fine(window.maxY - to.area.maxY - off.height), width: to.area.width, height: to.area.height)
        back.shape.frame = back.bounds
        if made != to { (made, back.shape.contents) = (to, Self.mask(to, scale)) }
        text.setFrameOrigin(NSPoint(x: fine(middle - text.frame.width / 2), y: fine(line) - text.baselineOffsetFromBottom))
        text.alphaValue = light
        letters.isHidden = !still
        if still {
            letters.frame = back.frame
            let size = CGSize(width: number.rounded(.up) + 6, height: (plate.size * 1.6).rounded(.up)), under = (plate.size * 0.4).rounded()
            if inked.map({ $0 != (plate.name, plate.size) }) ?? true { (inked, letters.shape.contents) = ((plate.name, plate.size), Self.picture(plate.name, font, size, under: under, scale: scale)) }
            letters.shape.frame = CGRect(x: fine(middle - number / 2) - 3 - letters.frame.minX, y: fine(line) - under - letters.frame.minY, width: size.width, height: size.height)
        }
        for v in [letters, back] where !v.isHidden { v.clears() }
    }
    private static func wide(_ s: String, _ font: NSFont) -> CGFloat { (s as NSString).size(withAttributes: [.font: font]).width }
    // Its shapes in a row that comes down: with the fingers, by itself, and at rest.
    static func prepares(_ plate: DesktopCalls.Plate, _ scale: CGFloat) {
        let font = NSFont.systemFont(ofSize: plate.size)
        for (still, glides) in [(false, false), (false, true), (true, false)] {
            _ = mask(CoverShape(plate, own: wide("Margin", font), number: wide(plate.name, font), pill: plate.lit, still: still, turns: false, glides: glides), scale)
        }
    }
    // (Milliseconds each, and the same few again.)
    private static var masks: [(shape: CoverShape, scale: CGFloat, its: CGImage?)] = []
    private static func mask(_ shape: CoverShape, _ scale: CGFloat) -> CGImage? {
        if let known = masks.first(where: { $0.shape == shape && $0.scale == scale }) { return known.its }
        let new = shape.mask(scale: scale)
        masks = masks.suffix(11) + [(shape, scale, new)]
        return new
    }
    // Its letters, a touch heavier than they are.
    private static func picture(_ s: String, _ font: NSFont, _ size: CGSize, under: CGFloat, scale: CGFloat) -> CGImage? {
        guard let c = CGContext(data: nil, width: Int(size.width * scale), height: Int(size.height * scale), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        c.scaleBy(x: scale, y: scale)
        c.setAllowsFontSmoothing(false)
        c.textPosition = CGPoint(x: 3, y: under)
        CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: NSColor.white, .strokeColor: NSColor.white, .strokeWidth: -10])), c)
        return c.makeImage()
    }
}

// Glass taken for what it is without its colours, its edge's bend and its light: what's behind it softened, where `shape` is.
private final class Clear: NSView {
    let shape = CALayer()
    private let glass: NSView

    init() {
        if #available(macOS 26, *) {
            let g = NSGlassEffectView()
            (g.style, g.cornerRadius) = (.clear, 0)
            glass = g
        } else { glass = NSView() }
        super.init(frame: .zero)
        glass.appearance = NSAppearance(named: .darkAqua) // (the row's names are white on any picture)
        glass.autoresizingMask = [.width, .height]
        wantsLayer = true
        layer?.mask = shape
        addSubview(glass)
    }
    required init?(coder: NSCoder) { nil }

    // (macOS makes the filter anew now and then: looked at each time. Not as known, another macOS: clear glass as it comes.)
    private static let neutral: [String: Any] = ["inputFaceColorMatrixWhite": 1.0, "inputFaceColorMatrixBlack": 0.0, "inputFaceColorMatrixFillColor": CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 0),
                                                 "inputInnerRefractionAmount": 0.0, "inputKeyFillHighlightAmount": 0.0, "inputBlurRadius": 12.0]
    private weak var its: CALayer?
    func clears() {
        layoutSubtreeIfNeeded()
        func find(_ l: CALayer) -> CALayer? { Self.filter(of: l) != nil ? l : l.sublayers?.lazy.compactMap(find).first }
        if its.map({ Self.filter(of: $0) == nil }) ?? true { its = glass.layer.flatMap(find) }
        guard let its, let f = Self.filter(of: its), (f.value(forKey: "inputFaceColorMatrixWhite") as? Double) != 1,
              let keys = f.value(forKey: "inputKeys") as? [String], Self.neutral.keys.allSatisfy(keys.contains) else { return }
        for (k, v) in Self.neutral { its.setValue(v, forKeyPath: "filters.glassBackground." + k) }
    }
    private static func filter(of l: CALayer) -> NSObject? {
        l.filters?.lazy.compactMap { $0 as? NSObject }.first { $0.responds(to: NSSelectorFromString("inputKeys")) && $0.responds(to: NSSelectorFromString("name")) && $0.value(forKey: "name") as? String == "glassBackground" }
    }
}

// Which points of the glass are seen (points, from the main display's top left): all of `whole`, less and less over `edge` past it.
struct CoverShape: Equatable {
    let area: CGRect, whole: CGRect, edge: CGFloat, round: CGFloat
    var fades: CGFloat = 1 // ...so many times as slowly to its sides and below it: the colours of a picture's edge are in what's softened
    var past = CGRect.null // ...and over the pill's number alone, softly, further up and down

    // On the way it goes on above and below the number, which is a little ahead or behind (by itself: up to a frame's worth).
    init(_ plate: DesktopCalls.Plate, own: CGFloat, number: CGFloat, pill: Bool, still: Bool, turns: Bool, glides: Bool = false) {
        if pill {
            // (Only what's in its area is softened: nothing of the row into the pill.)
            (whole, edge, round) = (plate.pill(number: number).insetBy(dx: still ? 0 : -0.5, dy: still ? 0 : -3.5), 0, 5)
            if glides, !still { past = Self.further(plate.cover(own, number: number), aside: 2) }
            area = (past.isNull ? whole : whole.union(past.insetBy(dx: -4, dy: -4))).integral
        } else {
            // (The names of an opened row have their pictures right above them: none of those into it.)
            let letters = plate.cover(own, number: number)
            (whole, edge, round) = (still ? letters : glides && !turns ? Self.further(letters, aside: 6, up: plate.opened ? 29 : 17, down: plate.opened ? 36 : 12) : letters.insetBy(dx: -6, dy: plate.opened ? -7 : turns ? -4 : -3), plate.opened ? 3 : 4, 0)
            if still, plate.opened { fades = 4 }
            let far = max(8, edge * fades)
            area = CGRect(x: whole.minX - far, y: whole.minY - edge, width: whole.width + 2 * far, height: whole.height + edge * (1 + fades)).integral
        }
    }
    // By itself macOS drops a frame of it now and then, two with several windows on that Desktop: the number is higher up then than the name as
    // the row comes down, and lower as it goes. And its first step up is seen a frame before Margin can take it, two steps' worth at times. (An opened row goes further in as long, and a quick swipe waits three frames for it.)
    private static func further(_ r: CGRect, aside: CGFloat, up: CGFloat = 17, down: CGFloat = 12) -> CGRect { CGRect(x: r.minX - aside, y: r.minY - up, width: r.width + 2 * aside, height: r.height + up + down) }
    func part(_ x: Double, _ y: Double) -> Double {
        func soft(_ r: CGRect, _ edge: CGFloat) -> Double {
            let dx = max(r.minX - x, x - r.maxX, 0) / fades, dy = max(r.minY - y, (y - r.maxY) / fades, 0)
            let t = max(0, 1 - (dx * dx + dy * dy).squareRoot() / edge)
            return t * t * (3 - 2 * t)
        }
        if edge > 0 { return soft(whole, edge) }
        // (A point of the display wide where it ends.)
        let dx = max(whole.minX + round - x, x - whole.maxX + round, 0), dy = max(whole.minY + round - y, y - whole.maxY + round, 0)
        let far = round - (dx > 0 && dy > 0 ? (dx * dx + dy * dy).squareRoot() : max(dx, dy))
        return max(min(1, max(0, far * 2 + 0.5)), past.isNull ? 0 : soft(past, 4))
    }
    func mask(scale: CGFloat) -> CGImage? {
        let w = Int(area.width * scale), h = Int(area.height * scale)
        guard w > 0, h > 0, let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
              let its = c.data?.bindMemory(to: UInt8.self, capacity: w * h * 4) else { return nil }
        for y in 0..<h { // (from the top)
            for x in 0..<w { its[(y * w + x) * 4 + 3] = UInt8(255 * part(area.minX + (Double(x) + 0.5) / scale, area.minY + (Double(y) + 0.5) / scale)) }
        }
        return c.makeImage()
    }
}
