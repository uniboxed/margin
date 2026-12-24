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
    func becomesFront(pid: pid_t, window: Int) -> Bool { !refused && calls.setFront(pid: pid, window: window) }
    // All its windows in front, in the order they have, the keys to the one that had them.
    func allFront(pid: pid_t) -> Bool { !refused && calls.setFront(pid: pid, window: 0, options: HostPrivate.allWindows | HostPrivate.userGenerated) }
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
        guard !refused, let own = calls.record(of: event),
              let record = PaneRecords.delivered(own, window: window, local: CGPoint(x: p.x - origin.x, y: p.y - origin.y)) else { return false }
        return send(record, to: pid)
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
