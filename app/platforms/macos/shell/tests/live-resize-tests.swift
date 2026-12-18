// Live resize (docs/HOSTING-CORE.md "Live resize"), part of tests.swift's run: the host engine against the stand-in
// world (host-tests.swift `FakeHostWorld`) on the route from macOS 27: an ordinary window follows a drag of the
// sidebar's edge by Accessibility, one frame in flight; a window's own minimum; and the leftover full-screen Spaces
// swept at launch. (The old tiles route, hosted tiles moved into Margin's Space and sized there, its anchors, its
// fallback and Margin's own tile, went with it; the single Space's group follows a drag by its divider: host-tests.swift.)
import AppKit
import Foundation

func liveResizeTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-live-resize-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    var made = 0
    func world() -> (FakeHostWorld, HostEngine, URL) {
        made += 1
        let w = FakeHostWorld()
        let url = folder.appendingPathComponent("\(made)/\(HostMarker.fileName)")
        let e = HostEngine(system: w, marker: url, pid: 1)
        return (w, e, url)
    }
    func page(_ left: CGFloat) -> CGRect { CGRect(x: left, y: 41, width: 1512 - 8 - left, height: 933) }
    func placed(_ left: CGFloat) -> HostPlacement { HostPlacement(page: page(left), area: FakeHostWorld.display) }
    let textEdit = HostTarget.app("com.apple.TextEdit")
    func open(_ e: HostEngine, _ t: HostTarget, _ left: CGFloat = 276) -> HostResult? {
        hostRun { await e.open(app: t, in: placed(left), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func count(_ w: FakeHostWorld, _ prefix: String, since: Int = 0) -> Int { w.calls.dropFirst(since).filter { $0.hasPrefix(prefix) }.count }
    final class Lines { var all: [String] = [] }
    func listen() -> (Lines, () -> Void) {
        let l = Lines()
        let was = Diagnostics.echo
        Diagnostics.echo = { l.all.append($0) }
        return (l, { Diagnostics.echo = was })
    }

    // ---- an ordinary window: followed live by Accessibility, one frame in flight ----
    do {
        let (w, e, _) = world()
        let ft = HostTarget.app("com.apple.FaceTime")
        _ = open(e, ft)
        let f = window(w, "com.apple.FaceTime")
        let m = w.calls.count
        let follows = e.dragging(true)
        for left in [290.0, 300, 310] { e.follow(placed(CGFloat(left))); _ = hostRun { await w.sleep(0.02); return true } }
        _ = e.dragging(false)
        check("live resize: an ordinary window follows a drag by Accessibility (nothing in or out of full screen, Margin's Space not told a live resize)",
              follows && w.bounds(window: f) == page(310) && count(w, "frame \(f)", since: m) >= 1 && count(w, "fullScreen", since: m) == 0, "\(w.calls.dropFirst(m))")
    }

    // ---- a window's own minimum (docs/HOSTING-CORE.md "A window's minimum size"): where it's placed when the page area
    // is narrower (the layout's rule; the old tiles route read it from a tile as it came in) ----
    do {
        let page1100 = CGRect(x: 404, y: 41, width: 1100, height: 933) // (Notes at its minimum, its right edge the page area's)
        check("min size: HostLayout.fit: the page area when it's big enough; else the minimum, its right edge and top the page area's; never past the area",
              HostLayout.fit(page(276), min: CGSize(width: 1100, height: 500), in: FakeHostWorld.display) == page(276)
              && HostLayout.fit(page(500), min: CGSize(width: 1100, height: 500), in: FakeHostWorld.display) == page1100
              && HostLayout.fit(page(500), min: nil, in: FakeHostWorld.display) == page(500)
              && HostLayout.fit(page(500), min: CGSize(width: 1600, height: 500), in: FakeHostWorld.display) == CGRect(x: 0, y: 41, width: 1512, height: 933)
              && HostLayout.fit(page(276), min: CGSize(width: 900, height: 1000), in: FakeHostWorld.display) == CGRect(x: 276, y: 41, width: 1228, height: 941))
    }

    // ---- dead Spaces at launch (27.3): leftovers (full-screen Spaces nobody owns whose tiles hold no live window: four
    // "Fullscreen" in Mission Control, the real Mac 2026-11-28) handed to the helper (SpaceSweep.swift); nothing sent to
    // the window manager, the shown one and a Space with a live window kept ----
    do {
        let (w, e, _) = world()
        w.tilesOn = true // (full-screen Spaces' tiles read, as the window manager has them on 27.3)
        _ = open(e, textEdit)
        let edit = window(w, "com.apple.TextEdit")
        let dead: UInt64 = 8001, alive: UInt64 = 8002, theirs: UInt64 = 8003, shown: UInt64 = 8004, empty: UInt64 = 8005, held: UInt64 = 8006
        w.tiles[dead] = []
        w.tiles[held] = [8101]
        w.tileWindow[8101] = 99101
        w.placeholders.insert(8101)
        w.tiles[alive] = [8201]
        w.tileWindow[8201] = edit
        w.tiles[theirs] = [8301]
        w.theirSpaces.insert(theirs)
        w.tiles[shown] = [8401]
        w.tileWindow[8401] = 99401
        w.tiles[empty] = []
        w.otherDisplay.insert(shown)
        w.otherCurrent = shown
        let again = HostEngine(system: w, marker: nil, pid: 2)
        let m = w.calls.count
        _ = hostRun { await again.recover(); return true }
        let after = Array(w.calls[m...])
        check("dead Spaces (27.3): the empty leftovers, not shown, go to the helper in one run and are gone",
              after.contains("sweep \(dead),\(empty)") && w.tiles[dead] == nil && w.tiles[empty] == nil, "\(after)")
        check("dead Spaces (27.3): one alone holding a closed window's placeholder tile is left alone (taken over, it stays listed)",
              w.tiles[held] != nil && !after.contains { $0.hasPrefix("sweep") && $0.contains("\(held)") }, "\(after)")
        check("dead Spaces (27.3): no destroy or tile destroy is sent, and the shown one, a live window's and the person's own are kept",
              !after.contains { $0.hasPrefix("destroy") } && w.tiles[alive] != nil && w.tiles[theirs] != nil && w.tiles[shown] != nil
              && !after.contains { $0.hasPrefix("current") }, "\(after)")
    }
    // Two or more holding placeholder tiles (decisions/2026-12-18-gather-placeholder-leftovers.md): handed to the helper with
    // the empty ones, which gathers their tiles into one Space of its own and sweeps the emptied ones: one left.
    do {
        let (w, _, _) = world()
        w.tilesOn = true
        let empty: UInt64 = 8001, a: UInt64 = 8006, b: UInt64 = 8007, c: UInt64 = 8008
        w.tiles[empty] = []
        for (space, tile) in [(a, UInt64(8101)), (b, 8102), (c, 8103)] {
            w.tiles[space] = [tile]
            w.tileWindow[tile] = Int(tile) + 90000
            w.placeholders.insert(tile)
        }
        w.tiles[c]?.append(8104)
        w.tileWindow[8104] = 98104
        w.placeholders.insert(8104)
        let again = HostEngine(system: w, marker: nil, pid: 2)
        let (l, restore) = listen()
        _ = hostRun { await again.sweepAtLaunch(); return true }
        restore()
        let gathered = w.gatheredSpaces.first
        check("dead Spaces (27.3): three holding placeholder tiles go to the helper with the empty one; their tiles gathered into one, the rest gone",
              w.calls.contains("sweep \(empty),\(a),\(b),\(c)") && [empty, a, b, c].allSatisfy { w.tiles[$0] == nil } &&
                  gathered.map { w.tiles[$0] == [8101, 8102, 8103, 8104] } == true &&
                  l.all.contains { $0.contains("3 holding placeholder tiles, 1 now (\(gathered ?? 0))") },
              "\(w.calls.suffix(4)) \(w.tiles) \(l.all.filter { $0.contains("leftover") })")
        _ = hostRun { await again.sweepAtLaunch(); return true }
        check("dead Spaces (27.3): … and that one, alone, left as it is at the next sweep", w.calls.filter { $0.hasPrefix("sweep") }.count == 1 &&
                  gathered.map { w.tiles[$0] != nil } == true, "\(w.calls.suffix(4))")
    }
    do {
        let (w, _, _) = world()
        w.tilesOn = true
        let dead: UInt64 = 8001
        w.tiles[dead] = []
        let clean = HostEngine(system: w, marker: nil, pid: 2)
        _ = hostRun { await clean.sweepAtLaunch(); return true }
        check("dead Spaces (27.3): after a clean quit (no marker) the leftovers are swept at launch too", w.tiles[dead] == nil && w.calls.contains("sweep \(dead)"), "\(w.calls.suffix(5))")
    }
    do {
        let (w, _, _) = world()
        w.tilesOn = true
        let dead: UInt64 = 8001
        w.tiles[dead] = []
        w.fail.insert("sweep")
        let again = HostEngine(system: w, marker: nil, pid: 2)
        again.options.destroyWait = 0.05
        let (l, restore) = listen()
        _ = hostRun { await again.recover(); return true }
        restore()
        check("dead Spaces (27.3): a sweep that doesn't run leaves the Space listed and says so",
              w.tiles[dead] != nil && l.all.contains { $0.contains("0 of 1 removed") && $0.contains("still listed \(dead)") && $0.contains("didn't finish") }, "\(l.all.filter { $0.contains("leftover") })")
    }

    // ---- a leftover holding only placeholders taken away by the Dock's exit under the screen's cover, as Margin's
    // window enters full screen (decisions/2026-12-18-leftover-space-exit.md) ----
    final class Cover { var ups: [Bool] = []; var up = false; var above = true; var refuses = false }
    // A stand-in with Margin's Space current and its tiles read, an engine whose cover is recorded; `leftover` adds a
    // full-screen Space nobody owns holding placeholder tiles (windows no app owns).
    func exitWorld() -> (FakeHostWorld, HostEngine, Cover) {
        let (w, e, _) = world()
        w.tilesOn = true
        let c = Cover()
        e.screenCover = { on in
            if on, c.refuses { return false }
            c.ups.append(on)
            c.up = on
            return on
        }
        e.screenCoverAbove = { c.up && c.above }
        return (w, e, c)
    }
    func leftover(_ w: FakeHostWorld, _ space: UInt64, tiles: [UInt64]) {
        w.tiles[space] = tiles
        for t in tiles { w.tileWindow[t] = Int(t) + 90000; w.placeholders.insert(t) }
    }
    func exit(_ e: HostEngine, shown: @escaping @MainActor () -> Bool = { true }) {
        _ = hostRun { await e.exitLeftovers(marginWindow: FakeHostWorld.marginWindow, marginSpace: { FakeHostWorld.marginSpace }, shown: shown); return true }
    }
    func covered(_ w: FakeHostWorld, _ c: Cover) -> (() -> Void, () -> [String]) {
        var seen: [String] = []
        return ({ w.onCall = { call in if call.hasPrefix("show ") || call.hasPrefix("exit ") || call.hasPrefix("current ") { seen.append("\(call)\(c.up ? " covered" : "")") } } }, { seen })
    }
    let margin = FakeHostWorld.marginSpace
    do {
        let (w, e, c) = exitWorld()
        leftover(w, 8006, tiles: [8101, 8102])
        let (watch, seen) = covered(w, c)
        watch()
        let (l, restore) = listen()
        exit(e)
        restore()
        check("leftover exit: one holding only placeholders made current under the cover, then the Dock's exit with Margin's Space to go to",
              seen() == ["show 8006 hiding \(margin) covered", "exit 8006 8101 98101 \(margin) covered"], "\(seen())")
        check("leftover exit: … the leftover gone, Margin's Space current again, one cover let go after, said",
              w.tiles[8006] == nil && w.current == margin && c.ups == [true, false] && !c.up &&
                  l.all.contains { $0.contains("leftover full-screen Space 8006") && $0.contains("taken away by the Dock's exit") } &&
                  l.all.contains { $0.contains("1 of 1 taken away") }, "\(w.calls.suffix(4)) \(c.ups) \(l.all.filter { $0.contains("leftover") })")
        let m = w.calls.count
        exit(e)
        check("leftover exit: none left: nothing made current, no cover", !w.calls.dropFirst(m).contains { $0.hasPrefix("show") || $0.hasPrefix("exit") } && c.ups == [true, false], "\(w.calls.dropFirst(m))")
    }
    // Which Spaces: never one owned (the person's own full-screen apps), one with a live window, an empty one (the
    // sweep's), one on another display, one with a tile whose window isn't said, nor Margin's own.
    do {
        let (w, e, c) = exitWorld()
        _ = open(e, textEdit)
        let edit = window(w, "com.apple.TextEdit")
        leftover(w, 8006, tiles: [8101])
        leftover(w, 8007, tiles: [8201])
        w.tileWindow[8201] = edit // (a live window)
        leftover(w, 8008, tiles: [8301])
        w.theirSpaces.insert(8008)
        w.owner[8008] = 4242 // (the person's own)
        w.tiles[8009] = [] // (empty: the sweep's)
        w.tiles[8010] = [8401] // (a tile whose window isn't said)
        leftover(w, 700, tiles: [8501])
        w.otherDisplay.insert(700)
        w.otherCurrent = 701
        leftover(w, 8011, tiles: [8601, 8602])
        w.tileWindow[8602] = edit // (a placeholder beside a live window)
        let (watch, seen) = covered(w, c)
        watch()
        exit(e)
        check("leftover exit: only the leftover holding only placeholders on Margin's display is exited; owned, live, empty, unsaid, another display's and mixed ones untouched",
              seen().filter { $0.hasPrefix("exit") } == ["exit 8006 8101 98101 \(margin) covered"] && seen().filter { $0.hasPrefix("show") }.count == 1 &&
                  [8007, 8008, 8009, 8010, 700, 8011].allSatisfy { w.tiles[$0] != nil } && w.tiles[8006] == nil && w.current == margin, "\(seen())")
    }
    // When: only under a cover over the transitions, Margin's window shown, Margin's Space the current one, the exit offered.
    for (name, setUp) in [
        ("no cover", { (w: FakeHostWorld, e: HostEngine, c: Cover) in c.refuses = true }),
        ("a cover that isn't over the transitions", { (w: FakeHostWorld, e: HostEngine, c: Cover) in c.above = false }),
        ("another Space current", { (w: FakeHostWorld, e: HostEngine, c: Cover) in w.current = FakeHostWorld.desktop }),
        ("the exit not offered on this run", { (w: FakeHostWorld, e: HostEngine, c: Cover) in w.exitsLeftovers = false }),
        ("the exit off (MarginLeftoverExit)", { (w: FakeHostWorld, e: HostEngine, c: Cover) in e.options.leftoverExit = false }),
        ("the screen away", { (w: FakeHostWorld, e: HostEngine, c: Cover) in w.away = true }),
    ] as [(String, (FakeHostWorld, HostEngine, Cover) -> Void)] {
        let (w, e, c) = exitWorld()
        leftover(w, 8006, tiles: [8101])
        setUp(w, e, c)
        let m = w.calls.count
        exit(e)
        check("leftover exit: \(name): nothing made current, nothing sent, the leftover left for the next entry",
              !w.calls.dropFirst(m).contains { $0.hasPrefix("show") || $0.hasPrefix("exit") || $0.hasPrefix("sweep") } && w.tiles[8006] != nil && !c.up,
              "\(w.calls.dropFirst(m)) \(c.ups)")
    }
    do {
        let (w, e, c) = exitWorld()
        leftover(w, 8006, tiles: [8101])
        let started = w.clock
        exit(e) { false }
        check("leftover exit: Margin's window never shown: no cover, nothing sent, given up after its wait",
              !w.calls.contains { $0.hasPrefix("show") || $0.hasPrefix("exit") } && c.ups.isEmpty && w.tiles[8006] != nil &&
                  w.clock - started >= e.options.leftoverShownWait - 0.05, "\(w.calls.suffix(3)) \(w.clock - started)")
        var shownAt = 0.0
        let (w2, e2, _) = exitWorld()
        leftover(w2, 8006, tiles: [8101])
        exit(e2) { if shownAt == 0 { shownAt = w2.clock + 0.3 }; return w2.clock >= shownAt }
        check("leftover exit: … shown a moment after the entry: waited for, then exited", w2.tiles[8006] == nil && w2.current == margin, "\(w2.calls.suffix(3))")
    }
    // The stand-in as the Dock is: refused unless the leftover is current, so it's made current first; refused there
    // anyway (or accepted with nothing changed): Margin's Space made current again; two or more such: the fallback,
    // gathered into one by the sweep helper, said.
    do {
        let w = FakeHostWorld()
        w.tilesOn = true
        leftover(w, 8006, tiles: [8101])
        check("leftover exit: the stand-in's Dock refuses a leftover that isn't current, takes it once it is",
              w.exitLeftover(8006, tile: 8101, window: 98101, goto: margin) == false && w.makeCurrent(8006, hiding: margin) &&
                  w.exitLeftover(8006, tile: 8101, window: 98101, goto: margin) == true, "\(w.calls)")
    }
    do {
        let (w, e, c) = exitWorld()
        w.fail.insert("makeCurrent")
        leftover(w, 8006, tiles: [8101])
        exit(e)
        check("leftover exit: not made current: no exit sent, the leftover kept, Margin's Space current, the cover let go",
              !w.calls.contains { $0.hasPrefix("exit") } && w.tiles[8006] != nil && w.current == margin && c.ups == [true, false], "\(w.calls.suffix(3))")
    }
    for how in ["exit", "exitSilent"] {
        let (w, e, c) = exitWorld()
        e.options.leftoverGoneWait = 0.3
        w.fail.insert(how)
        leftover(w, 8006, tiles: [8101])
        leftover(w, 8007, tiles: [8102, 8103])
        let (watch, seen) = covered(w, c)
        watch()
        let (l, restore) = listen()
        exit(e)
        restore()
        let gathered = w.gatheredSpaces.first
        let backs = seen().filter { $0 == "show \(margin) hiding 8006 covered" || $0 == "show \(margin) hiding 8007 covered" }
        check("leftover exit (\(how == "exit" ? "refused" : "accepted, nothing changed")): each made current and exited under the cover, Margin's Space made current again after each",
              seen().filter { $0.hasPrefix("exit") }.count == 2 && backs.count == 2 && seen().allSatisfy { $0.hasSuffix("covered") } && w.current == margin, "\(seen())")
        check("leftover exit (\(how == "exit" ? "refused" : "accepted, nothing changed")): the fallback: both handed to the sweep after the cover went, gathered into one, said",
              w.calls.contains("sweep 8006,8007") && c.ups == [true, false] && gathered.map { w.tiles[$0] == [8101, 8102, 8103] } == true &&
                  w.tiles[8006] == nil && w.tiles[8007] == nil &&
                  l.all.contains { $0.contains("0 of 2 taken away") && $0.contains("handed to the sweep to gather into one") },
              "\(w.calls.suffix(3)) \(c.ups) \(l.all.filter { $0.contains("leftover") })")
    }
    do {
        let (w, e, _) = exitWorld()
        w.fail.insert("exit")
        leftover(w, 8006, tiles: [8101])
        let (l, restore) = listen()
        exit(e)
        restore()
        check("leftover exit: one refused alone: left as it is (no sweep), said", !w.calls.contains { $0.hasPrefix("sweep") } && w.tiles[8006] != nil &&
                  w.current == margin && l.all.contains { $0.contains("refused") } && l.all.contains { $0.contains("still listed") && !$0.contains("gather") },
              "\(l.all.filter { $0.contains("leftover") })")
    }
    do {
        let (w, e, _) = exitWorld()
        for i in 0..<6 { leftover(w, 8006 + UInt64(i), tiles: [8101 + UInt64(i)]) }
        exit(e)
        check("leftover exit: at most leftoverExitLimit (4) a time", w.calls.filter { $0.hasPrefix("exit") }.count == 4 &&
                  (0..<6).filter { w.tiles[8006 + UInt64($0)] == nil }.count == 4 && w.current == margin, "\(w.calls.filter { $0.hasPrefix("exit") })")
    }
}
