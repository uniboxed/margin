// The front app changed in one step (HostEngine.swift `fronts`): the window server makes an app its front process, which has
// the keyboard and the menu bar, with one of its windows or with all of them, and that window is made its app's key one by
// the window server's event records (PaneRecords.swift, `SLPSPostEventRecordTo`, as yabai and AltTab do).
//
// Off: the part's calls or its records' layout (HostCalls.swift's launch line), a record refused once (said once, off for
// the run). Then the front app changes through Accessibility alone.

import AppKit

// The system's (HostSystem.swift `RealHostSystem`), from any thread.
nonisolated final class PaneActivator: @unchecked Sendable {
    private let calls: HostPrivate
    private let lock = NSLock()
    private var refusedCode: Int32?
    private let said: @Sendable (String) -> Void

    init(calls: HostPrivate, said: @escaping @Sendable (String) -> Void) {
        self.calls = calls
        self.said = said
    }

    // A record refused once: off for the run.
    var refused: Bool {
        lock.lock()
        defer { lock.unlock() }
        return refusedCode != nil
    }

    func frontProcess() -> pid_t? { calls.frontProcess() }

    // An app made the front one with `window`, then that window its key one, raised by Accessibility between the two: it
    // alone then comes in front, in one step. (With no records the app was in front with no key window at all, and each
    // raise after left the keys where they had been: a probe app of two processes, 2026-12-23.)
    func becomesFront(pid: pid_t, window: Int) -> Bool { fronts(pid, window, HostPrivate.userGenerated) }
    // All its windows in front, in the order they have, the keys to the one that had them.
    func allFront(pid: pid_t) -> Bool { fronts(pid, 0, HostPrivate.allWindows | HostPrivate.userGenerated) }
    private func fronts(_ pid: pid_t, _ window: Int, _ options: UInt32) -> Bool {
        let why = refused ? "off since a record was refused" : calls.frontError(pid: pid, window: window, options: options)
        lock.lock()
        defer { lock.unlock() }
        inTheWay = why
        return why == nil
    }
    // What was in the way of the last of the two (nil: nothing was), for the log.
    private var inTheWay: String?
    var frontRefusal: String? {
        lock.lock()
        defer { lock.unlock() }
        return inTheWay
    }
    func takesKeys(pid: pid_t, window: Int) {
        _ = send(PaneRecords.makeKey(window: window, down: true), to: pid)
        _ = send(PaneRecords.makeKey(window: window, down: false), to: pid)
    }

    // The app in front with `window` its key one, and none of its windows moved: that one stays under what lies over it (a
    // split's window larger than its pane, HostEngine `piles`). An ordinary activation, a raise or a routed click all put it on top.
    // `from`: that app's own windows that may have them now. With their app in front already, Safari's two pages of a split, nothing
    // else took them from the one: a press given to the other was only the click that made it key, 2026-12-24.
    func keysOnly(pid: pid_t, window: Int, from: [Int]) -> Bool {
        if !refused, !from.isEmpty, frontProcess() == pid {
            for n in from { _ = send(PaneRecords.active(window: n, false), to: pid) }
            usleep(2000) // (both at once, every third time the app kept the keys where they were)
            _ = send(PaneRecords.active(window: window, true), to: pid)
        }
        guard !refused, calls.setFront(pid: pid, window: window, options: HostPrivate.noWindows) else { return false }
        takesKeys(pid: pid, window: window)
        return !refused
    }
    // A mouse event given to `window`, whose upper left is at `origin`, as its own record: not routed, so nothing is raised.
    func deliver(_ event: CGEvent, pid: pid_t, window: Int, origin: CGPoint) -> Bool {
        let p = event.location
        guard !refused, let its = Self.unordered(event) else { return false }
        // (Kept till the record is sent: it points at parts of its event, and freed before, the send crashed.)
        return withExtendedLifetime(its) {
            guard let own = calls.record(of: its),
                  let record = PaneRecords.delivered(own, window: window, local: CGPoint(x: p.x - origin.x, y: p.y - origin.y)) else { return false }
            return send(record, to: pid)
        }
    }

    // Its event number the lowest there is. The window server remembers the number of the last press it routed itself, and AppKit asks for
    // the window of a press with a higher one to be put in front: to it a press given here, never routed, is always newer, and all of the
    // window lay over the pane beside it for 0.15 s (27.3, 2026-12-27). None (0) isn't low enough: the numbers are 16 bits and go below
    // zero after 32767 presses. A press posted by a program has none, so no test showed it.
    static let lowestNumber = Int64(Int16.min)
    static func unordered(_ event: CGEvent) -> CGEvent? {
        let e = event.copy()
        e?.setIntegerValueField(.mouseEventNumber, value: lowestNumber)
        return e
    }

    // (Nil: not sent, its process gone. A code: refused by the window server: said once, off for the run.)
    private func send(_ record: [UInt8], to pid: pid_t) -> Bool {
        guard let code = calls.post(record, to: pid) else { return false }
        guard code != 0 else { return true }
        lock.lock()
        let first = refusedCode == nil
        if first { refusedCode = code }
        lock.unlock()
        if first { said("panes active: the window server refused a record (error \(code)): off for the run, the front app changes through Accessibility alone") }
        return false
    }
}
