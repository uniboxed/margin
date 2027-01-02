// The engine never fights an app, nor the person, without end (HostEngine.swift `putBack`, `strayed`), part of
// tests.swift's run: a window that moves or sizes itself is put back, one that keeps at it is let be, a page area changed
// again and again is followed to its last place; and nothing goes on, nor is left to do at quit, with nothing hosted.
import AppKit
import Foundation

private extension HostRig {
    // Its app moves or sizes its window by itself.
    func sizes(_ name: String, to f: CGRect) {
        let n = window(name)
        world.wins[n]?.frame = f
        for note in [HostAXNote.moved, .resized] { world.note(note, pid(name), n) }
    }
    func frames(_ calls: [String]) -> Int { calls.filter { $0.hasPrefix("frame") }.count }
}

func loopGuardTests() {
    // One that moves its window once: back, its keys kept; in a split in its own part, the other left alone. (On real Safari,
    // 2026-11-21: main went to the whole page area with the pane still beside it.)
    do {
        let r = HostRig()
        r.split(["Notes", "Mail"])
        r.pass(1)
        for name in ["Notes", "Mail"] {
            let other = r.window(name == "Notes" ? "Mail" : "Notes")
            let did = r.during { r.sizes(name, to: CGRect(x: 300, y: 200, width: 700, height: 500)); r.pass(1) }
            r.shows("loop guard: \(name == "Notes" ? "the focused" : "the other") half of a split moves itself: back in its part, the focus kept", "Notes", "Mail")
            check("loop guard: ...the other one not touched, no change told", !did.calls.contains { $0.contains(" \(other) ") } && did.told.isEmpty, "\(did)")
        }
        r.open("Notes")
        r.pageGoes(CGRect(x: 330, y: 74, width: 1372, height: 1025))
        r.shows("loop guard: ...then alone, the sidebar made wider: over all of the page area, not its part", "Notes")
    }
    // One that wants another size each time it's placed (Weather, 2026-11-18: 54 rounds in 18 s): the third time in ten seconds it
    // has it, in the middle of the page, and nothing goes on.
    do {
        let r = HostRig(), its = CGSize(width: 900, height: 700)
        r.open("Mail")
        r.pass(1)
        var asked: [Int] = []
        for _ in 0..<8 { asked.append(r.frames(r.during { if r.frame("Mail")?.size != its { r.sizes("Mail", to: CGRect(x: 300, y: 200, width: 900, height: 700)) }; r.pass(1) }.calls)) }
        check("loop guard: an app that sizes itself again each time it's placed: left at its size after three times",
              r.at("Mail") == "546,237 900×700" && asked.suffix(4).allSatisfy { $0 == 0 }, "\(r.at("Mail")), \(asked)")
        r.open("Notes")
        r.open("Mail")
        r.shows("loop guard: ...and shown at a switch back", "Mail")
    }
    // One out of sight whose window comes over what's shown, again and again: under it again each time, but no more than six
    // times in five seconds.
    do {
        let r = HostRig()
        r.open("Mail")
        r.open("Notes")
        r.pass(1)
        let did = r.during { for _ in 0..<40 { r.world.puts(r.window("Mail"), over: r.window("Notes")); r.pass(0.1) } }
        check("loop guard: a window that comes over the page without end: put back a few times, then let be",
              (1...6).contains(did.calls.filter { $0.hasPrefix("raise") }.count) && did.told.isEmpty, "\(did)")
        r.open("Notes")
        r.pass(6)
        r.world.puts(r.window("Mail"), over: r.window("Notes"))
        r.pass(2)
        r.shows("loop guard: ...once more much later: put back", "Notes")
    }
    // The person's own changes are never one: a page area changed eight times in a second is followed to its last place.
    do {
        let r = HostRig()
        r.open("Mail")
        r.pass(1)
        for left in [300, 320, 340, 360, 340, 320, 300, 280] as [CGFloat] { r.pageGoes(CGRect(x: left, y: 74, width: 1702 - left, height: 1025)) }
        r.shows("loop guard: the page area changed eight times in a second: there at the last", "Mail")
        let did = r.during { r.pass(5) }
        check("loop guard: ...and nothing goes on after", did.calls.isEmpty && did.told.isEmpty, "\(did)")
    }
    nothingHosted()
}

// Quitting with nothing hosted: nothing to do for the engine, before the first app and once the last one is gone.
private func nothingHosted() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-loop-guard-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let marker = folder.appendingPathComponent(HostMarker.fileName), marked = { FileManager.default.fileExists(atPath: marker.path) }
    let r = HostRig(marker: marker), e = r.engine
    check("quit: nothing to do before the first app", !e.needsQuitCleanup && !marked())
    r.open("Mail")
    let before = e.needsQuitCleanup && marked()
    r.world.personQuits(r.pid("Mail"))
    r.pass(1)
    check("quit: the last app quit by itself: nothing to look at, nothing left to do, nothing on record",
          before && !e.hasHosts && e.nextPoll(links: false) == nil && !e.needsQuitCleanup && !marked(), "before \(before), hosts \(e.hasHosts), record \(marked())")
    // What the shell makes of it: it stops without the engine's own quit.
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
    check("quit: ...Margin stops at once, no app asked for anything", stopped && !e.quitting && !marked(), "stopped \(stopped), quitting \(e.quitting)")
}
