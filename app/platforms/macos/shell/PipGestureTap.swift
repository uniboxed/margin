// Picture in picture's pinch (docs/PICTURE-IN-PICTURE.md; the panel: PipPanel.swift): the trackpad's magnify over its
// panel, caught by an event tap of its own while there's a picture in picture, because neither the panel nor Margin
// ever gets it otherwise (measured on the real Mac, 2026-12-05, a panel made as this one is, a pinch posted over it; the
// lab and its numbers: decisions/2026-12-05-picture-in-picture-anywhere.md):
//
// - **The window server gives a gesture to the app in front**, not to the app whose window is under the pointer (a
//   scroll and a press go by the pointer: two fingers and a drag on the panel always worked). With Safari (Margin's
//   hosted page), Notes or any other app in front, Margin never got a magnify: not its panel, not a global monitor.
// - **AppKit gives a magnify to its key window only**: with Margin the active app, its application had the event (a
//   local monitor saw it, for the panel's window) but never sent it to the panel, which is never key (PipPanel); a
//   panel made key got it. So the panel's own `magnify(with:)` (OverlayWebView `onMagnify`) is never called in use.
//
// So, while the panel exists: a tap on the session's events at their head, on gesture events only (CGEventType 29, the
// window server's gesture records: a magnify is its kind 8, a rotate 5, a series' start and end 61 and 62). A magnify
// that begins with the pointer over the panel is the panel's until it ends: taken from the app in front (it would zoom
// its own page under the panel otherwise; the rotate that comes with the fingers too) and given to the panel's page as
// a scale since it began (`pipPinch`), from the record's own phase and step (the ones AppKit's magnify carries). Everything else goes on as it came, untouched:
// one comparison per gesture record, nothing for any other event. Taking one needs Accessibility, which Margin has (the
// press tap's: PaneClickTap.swift); without it no tap is made (a listening one gets no gesture records without a grant:
// checked from an app with none), and a pinch reaches the panel only while Margin is the active app, through Margin's
// own events (`PipPanelController`'s local monitor). Its own thread and run loop, never the main thread's.

import AppKit

nonisolated enum PipGesture {
    /// The window server's gesture record's fields (CGEventField raw values: its kind, a magnify's step, its phase).
    static let kindField = CGEventField(rawValue: 110)!
    static let magnifyField = CGEventField(rawValue: 113)!
    static let phaseField = CGEventField(rawValue: 132)!
    static let gestureType: UInt32 = 29
    static let magnify: Int64 = 8
    static let rotate: Int64 = 5
    /// Its phase (the window server's: began 1, changed 2, ended 4, cancelled 8, may begin 128).
    static func began(_ phase: Int64) -> Bool { phase & 1 != 0 }

    /// A magnify record as the main thread is given it: its phase and its step (the magnification since the last).
    struct Record: Sendable {
        let phase: Int64
        let step: Double
        init(_ event: CGEvent) {
            phase = event.getIntegerValueField(PipGesture.phaseField)
            step = event.getDoubleValueField(PipGesture.magnifyField)
        }
    }
    static func over(_ phase: Int64) -> Bool { phase & (4 | 8) != 0 }

    /// Whether a gesture record is the panel's (taken from the app in front, given to the panel), and whether a pinch on
    /// it goes on after it: a magnify that began over the panel, until it ends; a rotate during it. `over`: the pointer
    /// over the panel now. A magnify going on with no beginning seen (the tap made mid-pinch) is the panel's while the
    /// pointer is over it.
    static func take(kind: Int64, phase: Int64, over: Bool, pinching: Bool) -> (take: Bool, pinching: Bool) {
        switch kind {
        case magnify:
            if began(phase) { return (over, over) }
            let mine = pinching || over
            return (mine, mine && !Self.over(phase))
        case rotate:
            return (pinching, pinching)
        default:
            return (false, pinching)
        }
    }
}

/// The gesture tap: off until `start`, its decision on its own thread from what the main thread published (`frame`:
/// the panel's frame on screen, top left of the main display; nil: none shown).
nonisolated final class PipGestureTap: @unchecked Sendable {
    private let lock = NSLock()
    private var frame: CGRect?
    private var pinching = false
    private var thread: Thread?
    private var loop: CFRunLoop?
    private var port: CFMachPort?
    private var stopped = false
    private let said: @Sendable (String) -> Void
    /// A magnify taken, for the main thread.
    private let heard: @Sendable (PipGesture.Record) -> Void

    init(said: @escaping @Sendable (String) -> Void, heard: @escaping @Sendable (PipGesture.Record) -> Void) {
        self.said = said
        self.heard = heard
    }

    /// Accessibility granted: a tap that takes events can be made.
    static var allowed: Bool { AXIsProcessTrusted() }
    static let mask = CGEventMask(1) << CGEventMask(PipGesture.gestureType)

    func start() {
        lock.lock()
        defer { lock.unlock() }
        guard thread == nil, !stopped else { return }
        let t = Thread { [self] in self.run() }
        t.name = "margin.pip-gesture-tap"
        t.qualityOfService = .userInteractive
        thread = t
        t.start()
    }

    func publish(_ frame: CGRect?) {
        lock.lock()
        self.frame = frame
        if frame == nil { pinching = false }
        lock.unlock()
    }

    private func run() {
        guard let port = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap, eventsOfInterest: Self.mask,
                                           callback: pipGestureTapCallback, userInfo: Unmanaged.passUnretained(self).toOpaque()) else {
            said("picture in picture: its pinch tap wasn't made (Accessibility refused it?): a pinch on it works only while Margin is the active app")
            return
        }
        let source = CFMachPortCreateRunLoopSource(nil, port, 0)
        let loop = CFRunLoopGetCurrent()
        CFRunLoopAddSource(loop, source, .commonModes)
        lock.lock()
        let early = stopped
        if !early {
            self.port = port
            self.loop = loop
        }
        lock.unlock()
        if !early {
            CGEvent.tapEnable(tap: port, enable: true)
            said("picture in picture: its pinch tap on (gesture records only, its own thread): a pinch over it is its own, whichever app is in front")
            CFRunLoopRun()
        }
        CGEvent.tapEnable(tap: port, enable: false)
        CFRunLoopRemoveSource(loop, source, .commonModes)
        CFMachPortInvalidate(port)
        lock.lock()
        self.port = nil
        self.loop = nil
        lock.unlock()
    }

    func stop() {
        lock.lock()
        stopped = true
        frame = nil
        let port = self.port, loop = self.loop
        lock.unlock()
        if let port { CGEvent.tapEnable(tap: port, enable: false) }
        if let loop {
            CFRunLoopPerformBlock(loop, CFRunLoopMode.commonModes.rawValue) { CFRunLoopStop(CFRunLoopGetCurrent()) }
            CFRunLoopWakeUp(loop)
        }
    }

    // On its thread: true: taken (the app in front never gets it).
    fileprivate func heard(_ type: CGEventType, _ event: CGEvent) -> Bool {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            lock.lock()
            let port = self.port, stopped = self.stopped
            lock.unlock()
            // (Turned off by its own stop: left off.)
            guard !stopped else { return false }
            if let port { CGEvent.tapEnable(tap: port, enable: true) }
            said("picture in picture: its pinch tap turned off by macOS (\(type == .tapDisabledByTimeout ? "too slow" : "by input")): on again")
            return false
        }
        guard type.rawValue == PipGesture.gestureType else { return false }
        let kind = event.getIntegerValueField(PipGesture.kindField)
        guard kind == PipGesture.magnify || kind == PipGesture.rotate else { return false }
        let phase = event.getIntegerValueField(PipGesture.phaseField)
        lock.lock()
        let over = frame?.contains(event.location) ?? false
        let (take, next) = PipGesture.take(kind: kind, phase: phase, over: over, pinching: pinching)
        pinching = frame == nil ? false : next
        lock.unlock()
        if take, kind == PipGesture.magnify { heard(PipGesture.Record(event)) }
        return take
    }
}

nonisolated private func pipGestureTapCallback(_ proxy: CGEventTapProxy, _ type: CGEventType, _ event: CGEvent, _ info: UnsafeMutableRawPointer?) -> Unmanaged<CGEvent>? {
    if let info, Unmanaged<PipGestureTap>.fromOpaque(info).takeUnretainedValue().heard(type, event) { return nil }
    return Unmanaged.passUnretained(event)
}
