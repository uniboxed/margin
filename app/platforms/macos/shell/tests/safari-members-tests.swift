// A Safari profile on the members route (routes.rs: its full-screen window a plain member of Margin's Space, sized when
// it's shown, behind a cover), part of tests.swift's run: the host engine against the stand-in world with tiles on and
// the profile held at members, as the real Mac had it on 2026-12-05 17:17-17:25 (a test build's adoption loop held the
// second profile there, and every open of it failed from then on).
// - Safari opened Margin's window inside Margin's Space (its other window a member there, or restored into it), a normal
//   window in a full-screen Space: macOS gives such a window no full-screen Space of its own ("no full-screen Space of
//   its own within 6 s"). Asked from its display's Desktop, it goes full screen and is placed.
// - A window-mode Safari window (adopted so) carries its full-screen toolbar: never parked as a strip, which takes its
//   window out of Margin's Space each time ("found out of Margin's Space … brought back", "strip … 3 times within 5 s").
// - A close (a failed open's, a row's) quits a Safari Margin started only when no window of the person's is open in it
//   (what Safari restored as it started, below Margin's first window, is Margin's to close).
// (Safari's restored windows closed before Margin's window is asked: hosted-tests.swift, "hosted restored".)
import AppKit
import Foundation

func safariMembersTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-safari-members-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let version = "27.2 (22625.2.8.11.9)"
    let profile = HostTarget.safariWindow("Personal")
    // (Every world kept to the end: an engine's late tasks call its copy, held unowned.)
    var kept: [AnyObject] = []
    defer { _ = kept }
    func world(_ name: String, held: Bool = true) -> (FakeHostWorld, HostEngine, FakeSafariCopy) {
        let w = FakeHostWorld()
        w.tilesOn = true
        w.appVersions["com.apple.Safari"] = version
        let e = HostEngine(system: w, marker: folder.appendingPathComponent("\(name)/\(HostMarker.fileName)"), pid: 1)
        e.options.privateRetire = 0
        // (Held at members for this version of Safari, as routes.json had it: the profile's identity is its main id.)
        if held {
            _ = e.core.stepDown(now: 0, bundle: profile.id.main.raw, version: version, from: .tiles, available: [.tiles, .members], why: "adopt 148902 3 times within 5 s")
        }
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        kept += [w, e, copy]
        return (w, e, copy)
    }
    let page = CGRect(x: 270, y: 41, width: 1234, height: 933)
    func open(_ e: HostEngine, _ t: HostTarget) -> HostResult? {
        hostRun { await e.open(app: t, in: HostPlacement(page: page, area: FakeHostWorld.display), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func clean(_ w: FakeHostWorld) -> Bool { w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && w.dropped == 0 && w.destroyedWithWindows == 0 && !w.frozen }
    func safari(_ w: FakeHostWorld) -> pid_t? { w.running(bundleId: "com.apple.Safari").first?.pid }
    final class Lines { var all: [String] = [] }
    func listen() -> (Lines, () -> Void) {
        let l = Lines()
        let was = Diagnostics.echo
        Diagnostics.echo = { l.all.append($0) }
        return (l, { Diagnostics.echo = was })
    }

    // ---- its window opened in Margin's Space: from the Desktop, placed as a member ----
    for held in [true, false] {
        let route = held ? "held at members" : "on tiles"
        let (w, e, copy) = world("in-margin-\(held)", held: held)
        // (macOS: a window standing in a full-screen Space, Margin's or another's, is given no full-screen Space of its own.)
        w.desktopOnlyFullScreen = ["com.apple.Safari"]
        w.launchWindows = 0
        copy.opensIn = FakeHostWorld.marginSpace
        let (lines, done) = listen()
        let r = open(e, profile)
        done()
        let host = e.hosts[profile.id], n = host?.window ?? 0
        check("safari members: \(route), its window opened in Margin's Space: shown, \(held ? "a member" : "a tile") at the page area in Margin's Space",
              r == .shown(profile.id, placed: true) && host?.member == true && (held ? w.wins[n]?.member == true && host?.tile == nil : w.wins[n]?.tiled == true && host?.tile != nil)
              && w.spaces(window: n) == [FakeHostWorld.marginSpace]
              && w.bounds(window: n) == page && copy.fullScreens == ["7914 on"] && w.refusedAsks == 0 && clean(w),
              "\(String(describing: r)) member \(String(describing: host?.member)) spaces \(String(describing: w.spaces(window: n))) at \(String(describing: w.bounds(window: n))) \(copy.fullScreens) refused \(w.refusedAsks) \(lines.all.filter { $0.contains("safari:") }.suffix(6))")
        check("safari members: \(route): …asked from its display's Desktop (moved there first, said)",
              w.calls.contains("move \(n) \(FakeHostWorld.desktop)") && lines.all.contains { $0.contains("stood in Margin's Space, not full screen there") },
              "\(w.calls.filter { $0.hasPrefix("move \(n)") })")
        if held {
            check("safari members: held: never a tile, said held", host?.tile == nil && host?.noTiles == true && lines.all.contains { $0.contains("held at members") },
                  "\(String(describing: host?.tile)) \(String(describing: host?.noTiles))")
            // Parked and shown again: an instant switch, its copy not asked again.
            _ = open(e, .app("com.apple.Notes"))
            let back = hostRun { await e.show(profile.id) }
            check("safari members: held: parked and shown again, in Margin's Space at the page area, its full screen not asked again",
                  back == .shown(profile.id, placed: true) && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.bounds(window: n) == page && copy.fullScreens == ["7914 on"] && clean(w),
                  "\(String(describing: back)) \(copy.fullScreens)")
        }
    }

    // ---- window mode (its app's window adopted so, the window still full screen): its toolbar is its own ----
    do {
        let (w, e, _) = world("window-mode")
        w.launchWindows = 0
        w.toolbarAbove = ["com.apple.Safari"]
        let r = open(e, profile)
        let host = e.hosts[profile.id], n = host?.window ?? 0
        let toolbar = w.toolbarOf[n] ?? 0
        func run(_ seconds: Double) {
            let end = w.clock + seconds
            var next = w.clock
            while w.clock + 1e-9 < end {
                w.clock += 0.05
                w.advance()
                if w.clock + 1e-9 >= next { e.poll(); next += 0.25 }
                _ = hostRun { await w.sleep(0.001); return true }
            }
        }
        run(1) // (shown a while, its toolbar seen with it)
        // (As the adoption of a replaced window leaves it, 2026-12-05 17:22:17: window mode, its window still full screen in
        // Margin's Space at the page area, its full-screen toolbar with it.)
        host?.mode = .window
        w.calls = []
        let (lines, done) = listen()
        run(3)
        done()
        check("safari members: window mode, its window still full screen: its own toolbar never parked as a strip, the window kept in Margin's Space",
              r == .shown(profile.id, placed: true) && toolbar != 0 && !w.calls.contains { $0.hasPrefix("move \(toolbar) ") } && w.spaces(window: n) == [FakeHostWorld.marginSpace]
              && !lines.all.contains { $0.contains("park strip \(toolbar)") || $0.contains("found out of Margin's Space") },
              "\(String(describing: r)) toolbar \(toolbar) \(w.calls.filter { $0.hasPrefix("move ") }) \(lines.all.filter { $0.contains("strip") }.suffix(4))")
    }

    // ---- a failed open, a row's close: Safari Margin started quit only when nothing of the person's is open in it ----
    do {
        let (w, e, copy) = world("failed")
        w.launchWindows = 0
        copy.fullScreenWorks = false
        let r = open(e, profile)
        let failed: Bool = { if case .failed(.fullScreen, _)? = r { return true }; return false }()
        check("safari members: a failed open, nothing else open in the Safari Margin started: closed by its copy, then Safari quit",
              failed && copy.closed == [7914] && safari(w) == nil && clean(w), "\(String(describing: r)) running \(String(describing: safari(w)))")
    }
    for theirs in [false, true] {
        let (w, e, copy) = world("closed-\(theirs)")
        // (Safari's window it restored as Margin started it, below Margin's: Margin's to close, never a reason to keep it.)
        w.launchWindows = 1
        let r = open(e, profile)
        let pid = safari(w) ?? 0
        let restored = w.apps[pid]?.windows.first ?? 0
        // (A window of Safari's the person opened since, on their Desktop: another profile's.)
        var other = 0
        if theirs {
            other = w.nextWindow
            w.nextWindow += 1
            w.wins[other] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop], frame: CGRect(x: 200, y: 120, width: 900, height: 700))
            w.apps[pid]?.windows.append(other)
        }
        let (lines, done) = listen()
        hostRun { await e.close(profile.id) }
        hostRun { await e.closesOver() }
        done()
        let quitLine = lines.all.first { $0.contains("closed (") } ?? ""
        if theirs {
            check("safari members: its item closed with the person's own Safari window open: closed by its copy, Safari left running, their window untouched",
                  r == .shown(profile.id, placed: true) && copy.closed == [7914] && safari(w) == pid && w.spaces(window: other) == [FakeHostWorld.desktop] && clean(w),
                  "\(String(describing: r)) running \(String(describing: safari(w))) \(quitLine)")
        } else {
            check("safari members: its item closed, only what Safari restored below Margin's window open: closed by its copy, then Safari quit",
                  r == .shown(profile.id, placed: true) && restored != 0 && copy.closed == [7914] && safari(w) == nil && clean(w),
                  "\(String(describing: r)) running \(String(describing: safari(w))) \(quitLine)")
        }
    }
}
