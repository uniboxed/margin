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
