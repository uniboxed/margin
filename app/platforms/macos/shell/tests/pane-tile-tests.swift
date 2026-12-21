// A split's panes as tiles of Margin's group (decisions/2026-12-19-split-panes-as-tiles.md), part of host-tests.swift's
// run on the stand-in world with the Dock's add-tile: each pane taken in as a tile and laid out at its pane by its own
// gap and right reservation, the base's width never changed, no tile ever laid below its window's minimum on the way
// (`FakeHostWorld.layGroup`: macOS lays out only the base and the tile after it, every other tile keeping its rect).
// Three panes side by side, a divider's drag, stacked, back to main alone, a pane closed: out of the group first, so
// no placeholder is left in Margin's Space.
import AppKit
import Foundation

func paneTileTests(grouped: () -> (FakeHostWorld, HostEngine, URL)) {
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    var placement = HostPlacement(page: page, area: FakeHostWorld.display)
    placement.display = FakeHostWorld.display
    func pid(_ w: FakeHostWorld, _ bundle: String) -> pid_t { w.running(bundleId: bundle).first?.pid ?? 0 }
    final class Lines { var all: [String] = [] }
    func listen() -> (Lines, () -> Void) {
        let l = Lines(), echo = Diagnostics.echo
        Diagnostics.echo = { l.all.append($0) }
        return (l, { Diagnostics.echo = echo })
    }
    func near(_ w: FakeHostWorld, _ e: HostEngine, _ id: HostID, _ r: CGRect) -> Bool {
        e.hosts[id].flatMap { w.bounds(window: $0.window) }.map { HostLayout.near($0, r, within: 1) } == true
    }
    func at(_ w: FakeHostWorld, _ e: HostEngine, _ id: HostID) -> String {
        e.hosts[id].flatMap { w.bounds(window: $0.window) }.map { "\(Int($0.minX)),\(Int($0.minY)) \(Int($0.width))×\(Int($0.height))" } ?? "none"
    }
    func shown(_ r: [HostID: HostResult], _ id: HostID) -> Bool { if case .shown? = r[id] { return true }; return false }

    let main = HostTarget.safariWindow(nil), pane1 = HostTarget.safariWindow(nil, .pane(1)), pane2 = HostTarget.safariWindow(nil, .pane(2))
    let third = ((page.width - 16) / 3).rounded(.down)
    let r0 = CGRect(x: page.minX, y: page.minY, width: third, height: page.height)
    let r1 = CGRect(x: r0.maxX + 8, y: page.minY, width: third, height: page.height)
    let r2 = CGRect(x: r1.maxX + 8, y: page.minY, width: page.maxX - r1.maxX - 8, height: page.height)

    let (w, e, _) = grouped()
    w.launchWindows = 0
    w.serverPlaceholders = true // (macOS 27.3: a window closed among three tiles or more stays a placeholder of the window server's)
    let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
    copy.wire(e)
    e.requestRoleWindow = { p, _ in copy.request(p) }
    var bands: [CGFloat?] = []
    e.onBand = { window, band in
        if window == FakeHostWorld.marginWindow { bands.append(band) }
        return 0
    }
    let space = FakeHostWorld.marginSpace
    func layout(_ mainRect: CGRect?, _ extras: [HostExtra], focused: HostID) -> [HostID: HostResult] {
        hostRun { await e.setLayout(main: main, mainRect: mainRect, extras: extras, focused: focused, in: placement,
                                    marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
    }

    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        var asks = 0
        e.requestSafariWindow = { profile in
            asks += 1
            return asks == 1 ? nil : copy.request(profile)
        }
        e.requestRoleWindow = { p, _ in copy.request(p) }
        let opened = hostRun { await e.setLayout(main: main, mainRect: r0, extras: [HostExtra(target: pane1, role: .pane, rect: r1)],
                                                 focused: pane1.id, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        check("pane tiles: first Safari ask failed, the one retry admits main alone before opening its neighbour",
              asks == 2 && [main, pane1].allSatisfy { shown(opened, $0.id) && e.hosts[$0.id]?.direct != nil },
              "asks \(asks), \(opened)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        var restored = false
        w.onCompanion = { [unowned w] in
            w.onCompanion = nil
            let process = pid(w, "com.apple.Safari")
            w.lsGone.insert(process)
            w.onClock = { [unowned w] in
                w.onClock = nil
                w.lsGone.remove(process)
                restored = true
            }
        }
        let result = hostRun { await e.setLayout(main: main, mainRect: r0, extras: [HostExtra(target: pane1, role: .pane, rect: r1)],
                                                focused: pane1.id, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        check("pane tiles: Safari vanishes from LaunchServices for one read during admission, both windows still become tiles",
              restored && [main, pane1].allSatisfy { shown(result, $0.id) && e.hosts[$0.id]?.direct != nil })
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    // A browser tile beside a regular app. Changing the tile's trailing
    // reservation needs neither a transfer nor a display hold, in either direction.
    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        _ = hostRun { await e.open(app: main, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) }
        let edit = HostTarget.app("com.apple.TextEdit")
        w.launchWindows = 1
        w.notFullScreen.insert("com.apple.TextEdit")
        func pair(_ delta: CGFloat) -> [HostID: CGRect] {
            let left = CGRect(x: page.minX, y: page.minY, width: 610 + delta, height: page.height)
            return [main.id: left, edit.id: CGRect(x: left.maxX + 8, y: page.minY, width: 610 - delta, height: page.height)]
        }
        let open = hostRun { await e.setLayout(main: main, mainRect: pair(0)[main.id],
            extras: [HostExtra(target: edit, role: .pane, rect: pair(0)[edit.id]!)], focused: main.id, in: placement,
            marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        let holds = w.freezes, moves = w.directMoves
        var tracked = e.dragging(true)
        for delta: CGFloat in [28, -32, 12] {
            let rects = pair(delta)
            e.follow(placement, rects: rects)
            hostRun { await w.sleep(0.055) }
            tracked = tracked && near(w, e, main.id, rects[main.id]!) && near(w, e, edit.id, rects[edit.id]!)
        }
        _ = e.dragging(false)
        check("mixed split: browser tile and regular app resize live both ways without transfers or display holds",
              tracked && e.hosts[main.id]?.direct != nil && e.hosts[edit.id]?.mode == .window && holds == w.freezes && moves == w.directMoves,
              "\(open), main \(at(w, e, main.id)), app \(at(w, e, edit.id)), holds \(w.freezes - holds), moves \(w.directMoves - moves)")
        w.autoOnScreen = true
        w.byRaise = true
        w.raised = [main, edit].compactMap { e.hosts[$0.id]?.window }
        let released = hostRun { await e.pageRectChanged(placement, rects: pair(12)) }
        check("mixed split: release at the verified positions needs no display hold",
              released == true && w.freezes == holds && !w.frozen && w.directMoves == moves)
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    // ---- three panes side by side, opened together with main ----
    let (lines, done) = listen()
    let three = layout(r0, [HostExtra(target: pane1, role: .pane, rect: r1), HostExtra(target: pane2, role: .pane, rect: r2)], focused: pane1.id)
    let base = w.tiles[space]?.first
    let baseWidth = base.flatMap { w.tileRects[$0]?.width }
    check("pane tiles: three Safari panes opened as a split: each a tile of Margin's group (no window mode), each at its pane",
          [main, pane1, pane2].allSatisfy { shown(three, $0.id) && e.hosts[$0.id]?.direct != nil && e.hosts[$0.id]?.mode != .window }
          && near(w, e, main.id, r0) && near(w, e, pane1.id, r1) && near(w, e, pane2.id, r2) && w.tiles[space]?.count == 4,
          "\(three) \(at(w, e, main.id)) \(at(w, e, pane1.id)) \(at(w, e, pane2.id)) tiles \(w.tiles[space] ?? []) \(lines.all.filter { $0.contains("native result") || $0.contains("failed") || $0.contains("declined") }.suffix(8))")
    check("pane tiles: no tile laid out below its window's minimum on the way, nothing taken out", w.laidTooSmall.isEmpty, "\(w.laidTooSmall)")
    check("pane tiles: no toolbar room said for panes taken in as tiles (nothing of Safari's toolbar to lie under)",
          !bands.isEmpty && bands.allSatisfy { $0 == nil }, "\(bands)")
    done()

    // ---- a divider's drag: the two panes beside it follow, the third and the base kept ----
    let moves0 = w.directMoves, freezes0 = w.freezes, sync0 = w.groupSync.count
    // (Margin's window told each tick's tiles landed while the tick's freeze still holds: its holes placed again where
    // the windows are, revealed with them.)
    var landedFrozen: [Bool] = []
    e.liveFrameLanded = { [unowned w] _ in landedFrozen.append(w.frozen) }
    let on = e.dragging(true)
    e.follow(placement, rects: [main.id: r0, pane1.id: r1, pane2.id: r2])
    _ = hostRun { await w.sleep(0.05); return true }
    check("pane tiles: repeating the current geometry never holds the display or writes a divider",
          w.freezes == freezes0 && w.directMoves == moves0 && w.groupSync.count == sync0)
    var frames: [(CGRect, CGRect)] = []
    for step in 1...6 {
        let d = CGFloat(step) * 20
        let a = CGRect(x: r0.minX, y: r0.minY, width: r0.width + d, height: r0.height)
        let b = CGRect(x: r1.minX + d, y: r1.minY, width: r1.width - d, height: r1.height)
        frames.append((a, b))
        e.follow(placement, rects: [main.id: a, pane1.id: b, pane2.id: r2])
        _ = hostRun { await w.sleep(0.05); return true }
    }
    let (a, b) = frames.last!
    check("pane tiles: a divider dragged: both panes beside it follow to the drag's last frame, the third kept where it is",
          on && near(w, e, main.id, a) && near(w, e, pane1.id, b) && near(w, e, pane2.id, r2),
          "\(at(w, e, main.id)) \(at(w, e, pane1.id)) \(at(w, e, pane2.id))")
    // (Each frame's tiles under one freeze, revealed once they're at their rects; the third pane, already at its rect,
    // never moved in: two moves a frame at most.)
    check("pane tiles: the drag's frames each under a freeze, revealed after; only the two panes that change moved in",
          w.freezes > freezes0 && !w.frozen && w.directMoves - moves0 <= 2 * frames.count,
          "freezes \(w.freezes - freezes0), frozen \(w.frozen), moves \(w.directMoves - moves0)")
    check("pane tiles: each tick's holes placed again where its tiles landed, before its freeze lets go",
          landedFrozen.filter { $0 }.count >= frames.count / 2, "\(landedFrozen)")
    let liveWrites = w.groupSync.dropFirst(sync0)
    check("pane tiles: a column drag starts on the previous tick's last tile, one transfer per step after the first",
          w.directMoves - moves0 <= frames.count + 1 && liveWrites.count == 2 * frames.count,
          "moves \(w.directMoves - moves0), writes \(liveWrites.count)")
    check("pane tiles: submit the whole row without a separate shell drawing fence per window", liveWrites.allSatisfy { $0 == nil })
    e.liveFrameLanded = nil
    _ = e.dragging(false)
    let endFreezes = w.freezes
    _ = hostRun { await e.pageRectChanged(placement, rects: [main.id: a, pane1.id: b, pane2.id: r2]) }
    // (The drag's end places each pane again: under one freeze, as a layout's are, never a pane shown mid-way.)
    check("pane tiles: the drag's end places the panes again under one freeze, revealed after",
          w.freezes == endFreezes + 1 && !w.frozen, "freezes \(w.freezes - endFreezes), frozen \(w.frozen)")
    check("pane tiles: the base's width the same through the drag, nothing laid out below a minimum",
          base.flatMap { w.tileRects[$0]?.width } == baseWidth && w.laidTooSmall.isEmpty, "\(String(describing: baseWidth)) \(w.laidTooSmall)")

    // ---- stacked: main on top, the first pane below it, the second pane parked ----
    let half = ((page.height - 8) / 2).rounded(.down)
    let top = CGRect(x: page.minX, y: page.minY, width: page.width, height: half)
    let bottom = CGRect(x: page.minX, y: page.minY + half + 8, width: page.width, height: page.height - half - 8)
    let stacked = layout(top, [HostExtra(target: pane1, role: .pane, rect: bottom)], focused: main.id)
    check("pane tiles: stacked: main on top and the pane below it, each at its own, the dropped pane parked and still a member",
          shown(stacked, main.id) && shown(stacked, pane1.id) && near(w, e, main.id, top) && near(w, e, pane1.id, bottom)
          && e.hosts[pane2.id]?.phase == .parked && e.hosts[pane2.id]?.direct != nil && w.laidTooSmall.isEmpty,
          "\(stacked) \(at(w, e, main.id)) \(at(w, e, pane1.id)) \(String(describing: e.hosts[pane2.id]?.phase)) \(w.laidTooSmall)")

    // ---- main alone again ----
    let alone = layout(nil, [], focused: main.id)
    check("pane tiles: main alone again: at the page area as a lone show, the panes parked members",
          shown(alone, main.id) && near(w, e, main.id, page) && e.hosts[pane1.id]?.phase == .parked && e.hosts[pane1.id]?.direct != nil,
          "\(alone) \(at(w, e, main.id)) \(String(describing: e.hosts[pane1.id]?.phase))")

    // ---- a pane closed: out of the group as a pair before its window closes ----
    let paneTile = e.hosts[pane1.id]?.direct?.tile
    hostRun { await e.close(pane1.id) }
    check("pane tiles: a pane closed with four tiles in: its tile out of Margin's Space, no placeholder left there",
          e.hosts[pane1.id] == nil && paneTile != nil && w.tiles[space]?.contains(paneTile!) == false
          && !(w.tiles[space] ?? []).contains { t in w.tileWindow[t].map { w.wins[$0]?.pid == FakeHostWorld.serverPid } ?? true },
          "tiles \(w.tiles[space] ?? []) \(w.tileWindow)")
    hostRun { await e.quitAll() }
    withExtendedLifetime(copy) {}

    // One full-width pane and three below. Every window changes on a row drag. Reversing
    // the drag must not expose a partially placed row or move the last tile away and back.
    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        let all = [main, pane1, pane2, HostTarget.safariWindow(nil, .pane(3))]
        func grid(_ delta: CGFloat) -> [CGRect] {
            var above = top
            above.size.height += delta
            return [above] + [r0, r1, r2].map {
                CGRect(x: $0.minX, y: bottom.minY + delta, width: $0.width, height: bottom.height - delta)
            }
        }
        let start = grid(0)
        var original = start
        original[0].size.height -= 22
        for i in 1..<original.count { original[i].origin.y += 22; original[i].size.height -= 22 }
        e.measuredSplit = { [unowned e] _ in
            let rows = e.hosts[main.id] == nil ? original : start
            return ("same", rows.enumerated().map { PagePane(item: String($0.offset), rect: $0.element) })
        }
        let opening = zip(all.dropFirst(), original.dropFirst()).map { HostExtra(target: $0, role: .pane, rect: $1) }
        let opened = hostRun { await e.setLayout(main: main, mainRect: original[0], extras: opening, focused: pane1.id,
                                                  in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        check("pane tiles: toolbar band gone while main opened, the remaining panes open at the new row heights",
              zip(all, start).allSatisfy { near(w, e, $0.id, $1) })
        e.measuredSplit = nil
        let moves = w.directMoves
        let steps: [CGFloat] = [-24, -48, -12, 16, 44, 0]
        var whole = true
        var expected = start
        var readings = 0
        e.liveFrameLanded = { [unowned w, unowned e] _ in
            guard w.frozen else { return }
            readings += 1
            whole = whole && zip(all, expected).allSatisfy { near(w, e, $0.id, $1) }
        }
        let began = e.dragging(true)
        for delta in steps {
            expected = grid(delta)
            e.follow(placement, rects: Dictionary(uniqueKeysWithValues: zip(all.map(\.id), expected)))
            _ = hostRun { await w.sleep(0.05); return true }
        }
        _ = e.dragging(false)
        check("pane tiles: four windows move as one row in both directions, with only three transfers per tick",
              began && all.allSatisfy { shown(opened, $0.id) } && readings == steps.count && whole &&
              w.directMoves - moves == steps.count * 3 && !w.frozen && w.laidTooSmall.isEmpty && w.tiles[space]?.count == 5,
              "\(opened), \(readings) landings, whole \(whole), \(w.directMoves - moves) transfers, \(w.laidTooSmall)")

        w.exitsLeftovers = true
        w.tiles[7091] = [7092]
        w.tileWindow[7092] = 97092
        w.placeholders.insert(7092)
        let beforeExit = w.calls.count
        hostRun { await e.exitLeftovers(marginWindow: FakeHostWorld.marginWindow, marginSpace: { space }, shown: { true }) }
        check("pane tiles: a late placeholder cleanup never switches Spaces after a split appears",
              !w.calls.dropFirst(beforeExit).contains { $0.hasPrefix("show ") || $0.hasPrefix("exit ") } && w.tiles[7091] == [7092])
        w.tiles[7091] = nil
        w.tileWindow[7092] = nil
        w.placeholders.remove(7092)
        // All four windows must follow every step, even before release and
        // when reversing. The openings and the windows agree before reveal.
        var pageFrames = 0
        var presented = true
        var displayFrames = 0
        e.presentLiveFrame = { [unowned w] in
            displayFrames += 1
            presented = presented && !w.frozen && displayFrames == pageFrames
            await w.sleep(0.008)
        }
        e.hostedWindows = { [unowned w] list in
            if list.count == all.count && w.frozen {
                pageFrames += 1
                presented = presented && list.allSatisfy { h in w.bounds(window: h.window) == h.frame }
            }
        }
        let before = w.directMoves, freezes = w.freezes
        let follows = e.dragging(true)
        for delta in steps.dropLast() {
            expected = grid(delta)
            e.follow(placement, rects: Dictionary(uniqueKeysWithValues: zip(all.map(\.id), expected)))
            _ = hostRun { await w.sleep(0.03); return true }
        }
        _ = e.dragging(false)
        let end = grid(44)
        check("pane tiles: each actual Safari window resized before release, all four at their panes every presentation",
              follows && presented && pageFrames == steps.count - 1 && whole && readings == 2 * steps.count - 1 &&
              displayFrames == pageFrames && !w.frozen && w.freezes - freezes == pageFrames && w.directMoves - before == pageFrames * 3 &&
              zip(all, end).allSatisfy { near(w, e, $0.id, $1) },
              "frames \(pageFrames), moves \(w.directMoves - before), freezes \(w.freezes - freezes)")
        e.presentLiveFrame = nil
        let atRelease = w.freezes
        var refocused = 0
        if let h = e.shown.flatMap({ e.hosts[$0] }) {
            w.front = h.pid
            w.focused[h.pid] = h.window
        }
        // The lower panes' toolbar zones overlap the upper pane. Model the actual
        // front-to-back order too, independently of Safari's focused window.
        w.autoOnScreen = true
        w.byRaise = true
        w.raised = (Array(all.dropFirst()) + [main]).compactMap { e.hosts[$0.id]?.window }
        e.safariFocus = { _, _ in refocused += 1; return true }
        let placed = hostRun { await e.pageRectChanged(placement, rects: Dictionary(uniqueKeysWithValues: zip(all.map(\.id), end))) }
        check("pane tiles: a verified, ordered final row needs no second display hold on release",
              placed == true && atRelease == w.freezes && !w.frozen && zip(all, end).allSatisfy { near(w, e, $0.id, $1) })
        check("pane tiles: an already focused Safari pane needs no second focus request on release", refocused == 0)
        // If Safari has put the top row in front instead, focus alone isn't sufficient.
        w.raised.reverse()
        expected = start
        _ = e.dragging(true)
        e.follow(placement, rects: Dictionary(uniqueKeysWithValues: zip(all.map(\.id), start)))
        _ = hostRun { await w.sleep(0.02); return true }
        _ = e.dragging(false)
        let reordered = hostRun { await e.pageRectChanged(placement, rects: Dictionary(uniqueKeysWithValues: zip(all.map(\.id), start))) }
        check("pane tiles: release still repairs an overlap when focus alone looks right",
              reordered == true && refocused > 0 && w.raised.first == e.hosts[pane1.id]?.window && w.raised.last == e.hosts[main.id]?.window)
        _ = e.dragging(true)
        expected = grid(16)
        let count = w.freezes
        e.follow(placement, rects: Dictionary(uniqueKeysWithValues: zip(all.map(\.id), grid(36))))
        e.follow(placement, rects: Dictionary(uniqueKeysWithValues: zip(all.map(\.id), expected)))
        _ = hostRun { await w.sleep(0.1); return true }
        _ = e.dragging(false)
        check("pane tiles: two requests together send only the latest row with a balanced hold",
              !w.frozen && w.freezes == count + 1 && zip(all, expected).allSatisfy { near(w, e, $0.id, $1) })
        _ = e.dragging(true)
        _ = e.dragging(false)
        _ = hostRun { await w.sleep(0.1); return true }
        check("pane tiles: cancelling before the first frame leaves no display hold", !w.frozen && !e.liveOn)
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    // ---- Margin quits for another build (an install) with a split of Safari panes whose question state it can't read:
    // that Safari stays Margin's in the marker, for the next build's recovery to ask it to quit, never "already open
    // outside Margin" to it (the real Mac, 2026-12-20 15:43:51). An ordinary quit leaves it to the person, as before. ----
    for update in [true, false] {
        let (w, e, markerURL) = grouped()
        w.launchWindows = 0
        w.serverPlaceholders = true
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        let opened = hostRun { await e.setLayout(main: main, mainRect: r0, extras: [HostExtra(target: pane1, role: .pane, rect: r1), HostExtra(target: pane2, role: .pane, rect: r2)],
                                                 focused: pane1.id, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        let safari = pid(w, "com.apple.Safari")
        e.quitForAnotherBuild = update
        // (Read as it returns from the single Space, unread once it's out of full screen: the real Mac's pane3.)
        w.unreadablePrompt = { [unowned w] n in w.wins[n]?.fullScreen == false }
        let (lines, done) = listen()
        hostRun { await e.quitAll() }
        w.unreadablePrompt = nil
        let marked = HostMarker.read(markerURL)?.apps.contains { $0.pid == safari } == true
        let unverified = lines.all.contains { $0.contains("its app left running, not asked to quit") }
        check(update ? "pane tiles: Margin quits for another build, its Safari unverified: left running, still Margin's in the marker for the next build"
                     : "pane tiles: an ordinary quit, its Safari unverified: left running and to the person, not in the marker",
              shown(opened, main.id) && unverified && w.apps[safari] != nil && marked == update,
              "\(opened) unverified \(unverified) running \(w.apps[safari] != nil) marked \(marked) \(lines.all.filter { $0.contains("Safari") || $0.contains("unverified") || $0.contains("left running") }.suffix(6))")
        done()
        withExtendedLifetime(copy) {}
        // The next build: its recovery quits that Safari, and what waits for the recovery (the browser made ready at
        // launch, the link's messages: ShellHost `startHost`) sees no Safari after it, never the last build's taken for
        // the person's (the real Mac 2026-12-20 16:15:07.649).
        guard update else { continue }
        let next = HostEngine(system: w, marker: markerURL, pid: 2)
        next.recovery = Task { [weak next] in
            await next?.recover()
            next?.recovery = nil
        }
        let during = next.recovery != nil
        let after = hostRun { () -> (Bool, HostSafariRun?) in
            await next.recovered()
            return (next.recovery == nil, next.safariRun())
        }
        check("pane tiles: the next build's recovery quits the Safari the last build kept, and what waits for it sees none running",
              during && after?.0 == true && after?.1 == nil && w.apps[safari] == nil,
              "during \(during) after \(String(describing: after)) running \(w.apps[safari] != nil)")
    }

    // ---- panes Safari opens in full screen, each in a Space of its own (its main window a member: every new window of
    // Safari's then, the real Mac 2026-12-19): taken into the group from there as tiles, never refused ----
    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        func layout(_ mainRect: CGRect?, _ extras: [HostExtra], focused: HostID) -> [HostID: HostResult] {
            hostRun { await e.setLayout(main: main, mainRect: mainRect, extras: extras, focused: focused, in: placement,
                                        marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        }
        // (Main opened as the app opens it, alone, a member of the group.)
        let alone = hostRun { await e.open(app: main, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) }
        check("pane tiles: (main opened alone first: a member)", alone == .shown(main.id, placed: true) && e.hosts[main.id]?.direct != nil,
              "\(String(describing: alone)) \(at(w, e, main.id)) \(String(describing: e.hosts[main.id]?.mode))")
        copy.opensFullScreen = true
        copy.opensSettling = 1.0 // (each still on its way in a second after it's born: its Space's join refused until then)
        let (lines, done) = listen()
        let three = layout(r0, [HostExtra(target: pane1, role: .pane, rect: r1), HostExtra(target: pane2, role: .pane, rect: r2)], focused: pane1.id)
        done()
        check("pane tiles: panes Safari opened in full screen, each in a Space of its own and still on its way in: taken in from there once settled, each a tile at its pane",
              [main, pane1, pane2].allSatisfy { shown(three, $0.id) && e.hosts[$0.id]?.direct != nil }
              && near(w, e, main.id, r0) && near(w, e, pane1.id, r1) && near(w, e, pane2.id, r2) && w.tiles[space]?.count == 4
              && !lines.all.contains { $0.contains("declined after transition") || $0.contains("admission stopped") }
              && lines.all.filter { $0.contains("settled in") && $0.contains("then taken in") }.count == 2,
              "\(three) \(at(w, e, main.id)) \(at(w, e, pane1.id)) \(at(w, e, pane2.id)) tiles \(w.tiles[space] ?? []) direct \([main, pane1, pane2].map { e.hosts[$0.id]?.direct?.tile ?? 0 }) modes \([main, pane1, pane2].map { String(describing: e.hosts[$0.id]?.mode) }) \(lines.all.filter { $0.contains("host:") }.suffix(30))")
        // Margin's quit with the copies unlinked (an install's: the extension reloads): their exits not taken, never
        // waited for 3 s each, so its Safari is asked to quit soon (still quitting when the new build started, 2026-12-19).
        copy.answersFullScreen = false
        let t0 = w.clock
        hostRun { await e.quitAll() }
        check("pane tiles: Margin's quit with the copies unlinked: the exits not taken aren't waited for",
              w.clock - t0 < 3, "\(w.clock - t0) s")
        withExtendedLifetime(copy) {}
    }

    // ---- Safari with no toolbar (SafariBare.swift, decisions/2026-12-20-safari-bare-built.md) ----
    // Its Safari started with its toolbar configurations pinned hidden: every window's toolbar made again before each new
    // window is taken in (main by the Dock's tile, each pane by the Dock's tile or from the Space it was born in), never
    // again at the poll once each was; its page told Safari's windows are bare. One that wasn't pinned: never made again.
    for born in [false, true] {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        let pin = ["-NSToolbar Configuration BrowserToolbarIdentifier-v6", "{\"TB Is Shown\"=0;}"]
        e.options.safariBareArguments = { (pin, "a test's") }
        let repairs = BareRepairs()
        e.options.safariBareRepair = { repairs.ask($0, $1) }
        var bare: [Bool] = []
        e.onBare = { bare.append($0) }
        let mine = born ? "born in its own Space" : "the Dock's tile"
        let alone = hostRun { await e.open(app: main, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) }
        let p = pid(w, "com.apple.Safari")
        check("bare (\(mine)): Safari started with its toolbar configurations pinned hidden, after Margin's own arguments",
              w.lastArguments == e.options.safariArguments + pin, "\(w.lastArguments)")
        let made = w.calls.firstIndex(of: "rebuild toolbars \(p)"), tile = w.calls.firstIndex { $0.hasPrefix("dockTile ") }
        check("bare (\(mine)): main's toolbar made again before the Dock takes its window in",
              alone == .shown(main.id, placed: true) && made != nil && tile != nil && made! < tile!, "\(String(describing: alone)) \(w.calls)")
        if born {
            copy.opensFullScreen = true
            copy.opensSettling = 1.0
        }
        let before = w.calls.count
        let three = hostRun { await e.setLayout(main: main, mainRect: r0, extras: [HostExtra(target: pane1, role: .pane, rect: r1), HostExtra(target: pane2, role: .pane, rect: r2)],
                                                focused: pane1.id, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        let added = Array(w.calls[before...])
        check("bare (\(mine)): each new pane's toolbar made again before it's taken in, once each",
              [main, pane1, pane2].allSatisfy { shown(three, $0.id) && e.hosts[$0.id]?.direct != nil }
              && added.filter { $0 == "rebuild toolbars \(p)" }.count == 2, "\(three) \(added.filter { $0.hasPrefix("rebuild") || $0.hasPrefix("dockTile") })")
        let count = w.calls.filter { $0.hasPrefix("rebuild toolbars") }.count
        for _ in 0..<3 {
            e.poll()
            _ = hostRun { await w.sleep(2.5); return true }
        }
        check("bare (\(mine)): nothing made again at the poll once each window was", w.calls.filter { $0.hasPrefix("rebuild toolbars") }.count == count)
        check("bare (\(mine)): its page told Safari's windows have no toolbar, once", bare == [true], "\(bare)")
        let asked = repairs.asked
        check("bare (\(mine)): the pinned configuration's saved settings checked while Safari runs, every 5 s at most",
              !asked.isEmpty && asked.count <= 3 && asked.allSatisfy { $0.ids == ["BrowserToolbarIdentifier-v6"] && !$0.after }, "\(asked)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    // A pane's show under a bare freeze (no screen cover: none in the stand-in, as on the real Mac with a pane that isn't
    // a Safari page's showing through), its Safari's toolbars made again in 1 s inside it: never held past the watchdog's
    // 1.7 s (the second pane of a split ran 1.7–2.9 s under one, the real Mac 2026-12-20, the rest of its way in seen).
    // Its window on its Desktop, Margin's Space current: renewed after the rebuild. Born in a Space of its own, current
    // then: not there (the screen would show that Space), at its placing, in Margin's Space. A quick rebuild: none.
    for (takes, born) in [(1.0, false), (1.0, true), (0.0, false)] {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        e.options.safariBareArguments = { (["-NSToolbar Configuration BrowserToolbarIdentifier-v6", "{\"TB Is Shown\"=0;}"], "a test's") }
        e.options.safariBareRepair = { _, _ in [] }
        _ = hostRun { await e.open(app: main, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) }
        copy.opensFullScreen = born
        copy.opensSettling = born ? 0.5 : 0
        w.rebuildTakes = takes
        w.frozenFor = []
        let (lines, done) = listen()
        let r = hostRun { await e.setLayout(main: main, mainRect: r0, extras: [HostExtra(target: pane1, role: .pane, rect: r1)],
                                            focused: pane1.id, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        done()
        let renewed = lines.all.filter { $0.contains("the freeze renewed after") }
        let longest = w.frozenFor.max() ?? 0
        let mine = born ? "born in its own Space" : "on its Desktop"
        check("bare (\(mine)): a pane's toolbar made again in \(takes) s under its show's bare freeze: \(takes > 0 ? "the freeze renewed \(born ? "as it's placed" : "after it"), none held past 1.7 s" : "nothing renewed")",
              shown(r, pane1.id) && e.hosts[pane1.id]?.direct != nil && !w.frozen && longest < 1.7
              && (takes > 0 ? renewed.count == 1 && renewed[0].contains(born ? "in Margin's Space" : "toolbar made again") : renewed.isEmpty),
              "\(r) frozen for \(w.frozenFor) \(renewed) \(lines.all.filter { $0.contains("rebuild") || $0.contains("made again") || $0.contains("freeze") }.suffix(6))")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        var bare: [Bool] = []
        e.onBare = { bare.append($0) }
        let repairs = BareRepairs()
        e.options.safariBareRepair = { repairs.ask($0, $1) }
        _ = hostRun { await e.open(app: main, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) }
        e.poll()
        _ = hostRun { await w.sleep(2.5); return true }
        check("bare: a Safari not started pinned (no Full Disk Access, or turned off): its toolbar never made again, its page never told, its settings never checked",
              w.lastArguments == e.options.safariArguments && !w.calls.contains { $0.hasPrefix("rebuild toolbars") } && bare.isEmpty && repairs.asked.isEmpty,
              "\(w.lastArguments) \(bare) \(repairs.asked)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    // The check once a pinned Safari is gone (decisions/2026-12-20-safari-repair-marker-and-card-cache.md): at once,
    // whenever the last check was (never held by the 5 s between checks); one asked while a check is under way runs as
    // soon as that one ends; heard from its exit (NSWorkspace's notice) or read by a look with nothing hosted (`bareTick`,
    // the timer's: the poll stops with nothing hosted).
    func pinnedSafari(_ repairs: BareRepairs) -> (FakeHostWorld, HostEngine, FakeSafariCopy, pid_t) {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        e.options.safariBareArguments = { (["-NSToolbar Configuration BrowserToolbarIdentifier-v6", "{\"TB Is Shown\"=0;}"], "a test's") }
        e.options.safariBareRepair = { repairs.ask($0, $1) }
        _ = hostRun { await e.open(app: main, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) }
        return (w, e, copy, pid(w, "com.apple.Safari"))
    }
    // (A check runs off the engine's queue: real time to come back.)
    func settled(_ done: () -> Bool) -> Bool {
        let until = Date().addingTimeInterval(5)
        while !done(), Date() < until { RunLoop.main.run(until: Date().addingTimeInterval(0.002)) }
        return done()
    }
    do {
        let repairs = BareRepairs()
        let (w, e, copy, p) = pinnedSafari(repairs)
        e.poll()
        let first = settled { repairs.asked.count == 1 }
        w.quitNow(p) // (the person quits Safari, a second after the last check)
        let after = settled { repairs.asked.count == 2 }
        check("bare: a pinned Safari quit within 5 s of the last check: its settings checked again at once, as the one after it's gone",
              first && after && repairs.asked.last?.after == true && repairs.asked.first?.after == false, "\(repairs.asked)")
        e.poll()
        _ = hostRun { await w.sleep(6); return true }
        e.poll()
        e.bareTick()
        check("bare: …and never again once it's gone", settled { true } && repairs.asked.count == 2, "\(repairs.asked)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        let repairs = BareRepairs()
        let (w, e, copy, p) = pinnedSafari(repairs)
        repairs.hold()
        e.poll()
        _ = settled { repairs.waiting }
        w.quitNow(p) // (its exit heard while the check is under way)
        repairs.release()
        let both = settled { repairs.asked.count == 2 }
        check("bare: a pinned Safari quit while a check was under way: checked again, as the one after it's gone, once that one ended",
              both && repairs.asked.map(\.after) == [false, true], "\(repairs.asked)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        let repairs = BareRepairs()
        let (w, e, copy, p) = pinnedSafari(repairs)
        e.bareTick()
        let one = settled { repairs.asked.count == 1 }
        _ = hostRun { await w.sleep(2); return true }
        e.bareTick()
        let held = settled { true } && repairs.asked.count == 1
        _ = hostRun { await w.sleep(4); return true }
        e.bareTick()
        let two = settled { repairs.asked.count == 2 }
        check("bare: the timer's look while a pinned Safari runs (the poll's or not): checked every 5 s at most",
              one && held && two && repairs.asked.allSatisfy { !$0.after }, "\(repairs.asked)")
        // (Its process gone with no notice heard: the next look's read.)
        let saved = w.onAppQuit
        w.onAppQuit = nil
        w.quitNow(p)
        w.onAppQuit = saved
        e.bareTick()
        check("bare: a pinned Safari gone with its exit unheard: checked at once by the next look, as the one after it's gone",
              settled { repairs.asked.count == 3 } && repairs.asked.last?.after == true, "\(repairs.asked)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    // ---- two Safari panes' keys (margin-core host/chrome.rs) ----
    // Two panes of a split, each a tile in full screen, a strip read as its toolbar out over each, the keys in main: the
    // pane's keys read `elsewhere`. Its page was given them, which made its window key and main's keys elsewhere; the
    // hand-back to main lost its race with Safari's own move, and they went back and forth at ~30 Hz (the real Mac,
    // 2026-12-19 22:56:21 for 28.8 s and 23:38:24 for 48.1 s, Margin's window lifted and its bar on and off with it).
    // Never now: only a window whose own keys are in its address field has its page given them. A clear strip (alpha 0,
    // the real one: "OUT over its window by 32 pt … alpha 0.00") isn't out at all.
    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        w.toolbarAbove = ["com.apple.Safari"]
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        var said: [(id: HostID, json: String?)] = []
        e.onChrome = { said.append(($0, $1)) }
        let half = ((page.width - 8) / 2).rounded(.down)
        let left = CGRect(x: page.minX, y: page.minY, width: half, height: page.height)
        let right = CGRect(x: left.maxX + 8, y: page.minY, width: page.maxX - left.maxX - 8, height: page.height)
        let two = hostRun { await e.setLayout(main: main, mainRect: left, extras: [HostExtra(target: pane1, role: .pane, rect: right)], focused: main.id,
                                              in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        let p = pid(w, "com.apple.Safari")
        let m = e.hosts[main.id]?.window ?? -1, n = e.hosts[pane1.id]?.window ?? -1
        // (Each its own full-screen toolbar window, resting above it: the stand-in's tiles are made without.)
        w.makeToolbar(for: m)
        w.makeToolbar(for: n)
        check("pane keys: set up: two Safari panes, each a tile in full screen with its own toolbar",
              shown(two, main.id) && shown(two, pane1.id) && e.hosts[main.id]?.mode == .fullScreen && e.hosts[pane1.id]?.mode == .fullScreen
              && w.toolbarOf[m] != nil && w.toolbarOf[n] != nil,
              "\(two) \([main, pane1].map { String(describing: e.hosts[$0.id]?.mode) }) \(w.toolbarOf) \(m) \(n)")
        func look() {
            hostRun {
                while e.busy { await Task.yield() }
                if let watched = w.chromeWatched[p] { watched() } else { e.poll() }
                while e.chromeBusy { await Task.yield() }
            }
        }
        e.poll()
        look()
        w.keyFollowsFocus = true
        w.handBackTakes = false
        w.keyReads = ("page", "elsewhere")
        w.focused[p] = m
        w.toolbarOut.formUnion([m, n])
        let focused0 = w.pageFocused.count, said0 = said.count
        for _ in 0..<60 {
            look()
            w.clock += 0.033
        }
        check("pane keys: a strip out over each pane, the keys in main: the other's page never given them, the keys never moved",
              w.pageFocused.count == focused0 && w.focused[p] == m && !w.activeCalls.contains("focusWithoutRaise \(p) \(m)"),
              "\(w.pageFocused.dropFirst(focused0)) \(String(describing: w.focused[p]))")
        let covers = said.dropFirst(said0)
        check("pane keys: …each strip covered by Margin's bar, said once each, never on and off",
              covers.count == 2 && Set(covers.map(\.id)) == [main.id, pane1.id] && covers.allSatisfy { $0.json?.contains("\"bar\":52") == true },
              "\(covers)")
        // (A clear strip over each instead: not out, so nothing drawn and the keys left.)
        if let t = w.toolbarOf[m] { w.transparentWindows.insert(t) }
        if let t = w.toolbarOf[n] { w.transparentWindows.insert(t) }
        let focused1 = w.pageFocused.count
        for _ in 0..<10 {
            look()
            w.clock += 0.033
        }
        let last = { (id: HostID) in said.last { $0.id == id }.map { $0.json } ?? nil }
        check("pane keys: …a clear strip over each: not out, nothing drawn, the keys left",
              last(main.id) == nil && last(pane1.id) == nil && w.pageFocused.count == focused1 && w.focused[p] == m,
              "\(said.suffix(4)) \(w.pageFocused.dropFirst(focused1))")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    // ---- macOS taking the group apart (decisions/2026-12-20-split-drag-keeps-its-tiles.md): every member into a
    // full-screen Space of its own at once (the real Mac 2026-12-20, a divider's drag). Kept members, every placing's
    // return was refused and each show brought those Spaces forward. The poll ends each membership where it stands and
    // asks its item shown again; that show takes main back in alone first, then each pane from its own Space: the same
    // windows, tiles at their panes again, no window mode, nothing new asked of the copy. ----
    do {
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let all = [main, pane1, pane2]
        func lay() -> [HostID: HostResult] {
            hostRun { await e.setLayout(main: main, mainRect: r0, extras: [HostExtra(target: pane1, role: .pane, rect: r1), HostExtra(target: pane2, role: .pane, rect: r2)],
                                        focused: pane1.id, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: space) } ?? [:]
        }
        let first = lay()
        let windows = all.map { e.hosts[$0.id]?.window ?? 0 }
        let asked = copy.asked.count
        check("taken apart: the split's fixture, three tiles",
              all.allSatisfy { shown(first, $0.id) && e.hosts[$0.id]?.direct != nil } && w.tiles[space]?.count == 4, "\(first)")
        for n in windows { w.dissolve(n) }
        let (lines, done) = listen()
        events = []
        e.poll()
        let said = events.filter { if case .dissolved = $0 { return true }; return false }
        check("taken apart: the poll ends each membership where it stands and asks its item shown again, once",
              all.allSatisfy { e.hosts[$0.id]?.direct == nil && e.hosts[$0.id]?.dissolvedTo != nil } && said.count == 1
              && w.tiles[space] == [FakeHostWorld.marginTile],
              "\(all.map { String(describing: e.hosts[$0.id]?.direct?.tile) }) \(said) tiles \(w.tiles[space] ?? [])")
        let again = lay()
        done()
        check("taken apart: shown again, main taken back in alone first, then each pane from its own Space: the same windows, tiles at their panes",
              all.allSatisfy { shown(again, $0.id) && e.hosts[$0.id]?.direct != nil && e.hosts[$0.id]?.mode != .window && e.hosts[$0.id]?.dissolvedTo == nil }
              && all.map { e.hosts[$0.id]?.window ?? 0 } == windows && copy.asked.count == asked
              && near(w, e, main.id, r0) && near(w, e, pane1.id, r1) && near(w, e, pane2.id, r2) && w.tiles[space]?.count == 4
              && lines.all.contains { $0.contains("taken back in alone first") }
              && lines.all.filter { $0.contains("left the single Space on its own") && $0.contains("of its own") }.count == 3,
              "\(again) \(at(w, e, main.id)) \(at(w, e, pane1.id)) \(at(w, e, pane2.id)) tiles \(w.tiles[space] ?? []) modes \(all.map { String(describing: e.hosts[$0.id]?.mode) }) \(lines.all.filter { $0.contains("host:") }.suffix(14))")
        check("taken apart: no tile laid out below its window's minimum on the way back", w.laidTooSmall.isEmpty, "\(w.laidTooSmall)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
}

// What a test's SafariBare repair was asked (HostEngine's `safariBareRepair`, called off the engine's queue): the
// identifiers, and whether its Safari was gone. `hold`: the next ask waits for `release` (a check under way).
nonisolated final class BareRepairs: @unchecked Sendable {
    private let lock = NSLock()
    private var list: [(ids: [String], after: Bool)] = []
    private var gate: DispatchSemaphore? // (the next ask's)
    private var waitingOn: DispatchSemaphore? // (the ask waiting now)
    func ask(_ ids: [String], _ after: Bool) -> [String] {
        lock.lock()
        let g = gate
        gate = nil
        waitingOn = g
        lock.unlock()
        g?.wait()
        lock.lock(); list.append((ids, after)); waitingOn = nil; lock.unlock()
        return []
    }
    func hold() { lock.lock(); gate = DispatchSemaphore(value: 0); lock.unlock() }
    func release() { lock.lock(); let g = waitingOn ?? gate; gate = nil; lock.unlock(); g?.signal() }
    var waiting: Bool { lock.lock(); defer { lock.unlock() }; return waitingOn != nil }
    var asked: [(ids: [String], after: Bool)] { lock.lock(); defer { lock.unlock() }; return list }
}
