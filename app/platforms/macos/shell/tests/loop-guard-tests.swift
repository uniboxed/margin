// The loop guard (the hosting core's guard.rs and causes.rs; docs/ARCHITECTURE-PLAN.md "Reconciler"), part of
// tests.swift's run: the host engine against the stand-in world on the route from macOS 27 (an ordinary window, its
// app placed in Margin's Space). The person's own changes are never a loop; nothing to clean up at quit before the
// first app, nor once the last one quit on its own. (Weather's loop, an app answering each sizing of its tile, and
// the anchors were the old tiles route's: gone with it.)
import AppKit
import Foundation

func loopGuardTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-loop-guard-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    func world(_ name: String) -> (FakeHostWorld, HostEngine) {
        let w = FakeHostWorld()
        let e = HostEngine(system: w, marker: folder.appendingPathComponent("\(name)/\(HostMarker.fileName)"), pid: 1)
        // (As the observer hears it on the real Mac.)
        w.onDestroyed = { pid, n in e.observer.heard(pid: pid, .destroyed, n) }
        return (w, e)
    }
    func page(_ left: CGFloat) -> CGRect { CGRect(x: left, y: 41, width: 1512 - 8 - left, height: 933) }
    func placed(_ left: CGFloat) -> HostPlacement { HostPlacement(page: page(left), area: FakeHostWorld.display) }
    let notes = HostTarget.app("com.apple.Notes")
    func open(_ e: HostEngine, _ t: HostTarget) -> HostResult? {
        hostRun { await e.open(app: t, in: placed(276), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    // `seconds` of the world's time at the poll's pace (every 0.25 s), the engine's queue run between.
    func run(_ w: FakeHostWorld, _ e: HostEngine, _ seconds: Double) {
        let end = w.clock + seconds
        var next = w.clock
        while w.clock + 1e-9 < end {
            w.clock += 0.05
            w.advance()
            if w.clock + 1e-9 >= next { e.poll(); next += 0.25 }
            _ = hostRun { await w.sleep(0.001); return true }
        }
    }

    // ---- the person's own changes: never a loop ----
    do {
        let (w, e) = world("person")
        var moved: [String] = []
        e.onRoute = { id, why in moved.append("\(id): \(why)") }
        _ = open(e, notes)
        for left in [300, 320, 340, 360, 300, 280] as [CGFloat] { _ = hostRun { await e.pageRectChanged(placed(left)) } }
        run(w, e, 1)
        let host = e.hosts[notes.id]
        check("loop guard: six page area changes in a second (the person's drags): every one sized, nothing stopped, still shown on its route",
              host?.phase == .shown && host?.mode == .window && e.shown == notes.id && moved.isEmpty && w.bounds(window: window(w, "com.apple.Notes")) == page(280),
              "\(String(describing: host?.phase)) \(String(describing: host?.mode)) \(moved) \(String(describing: w.bounds(window: window(w, "com.apple.Notes"))))")
    }

    // ---- quit: no shutdown work with nothing hosted ----
    do {
        let (w, e) = world("quit-empty")
        let marker = folder.appendingPathComponent("quit-empty/\(HostMarker.fileName)")
        check("quit: no shutdown work before the first app", !e.needsQuitCleanup)
        _ = open(e, notes)
        let wasMarked = FileManager.default.fileExists(atPath: marker.path)
        if let pid = e.hosts[notes.id]?.pid { w.quitNow(pid) }
        run(w, e, 1)
        check("quit: the last app quit on its own: no host to poll, nothing left to clean up, the recovery marker cleared",
              wasMarked && !e.hasHosts && e.nextPoll(links: false) == nil && !e.needsQuitCleanup && !FileManager.default.fileExists(atPath: marker.path),
              "marked \(wasMarked) hosts \(e.hasHosts) cleanup \(e.needsQuitCleanup) marker \(FileManager.default.fileExists(atPath: marker.path))")
        // The shell's actual quit decision: it stops without the host's quit.
        var options = Shell.Options()
        options.harness = true
        options.root = testAppRoot
        options.dataRoot = folder
        let shell = Shell(link: SocketLink(), apps: StubApps(), hotKeys: FakeRegistrar(), options: options)
        shell.host = e
        var stopped = false
        shell.stop { stopped = true }
        let until = Date().addingTimeInterval(3)
        while !stopped, Date() < until { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        check("quit: …quitting the empty shell stops it, no host quit needed, no marker left",
              stopped && !e.needsQuitCleanup && !FileManager.default.fileExists(atPath: marker.path), "stopped \(stopped) quitting \(e.quitting)")
    }
}
