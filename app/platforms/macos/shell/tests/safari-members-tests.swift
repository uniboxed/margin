// A Safari profile's window and the Safari Margin started, on the route from macOS 27 (an ordinary window, Safari's
// process placed in Margin's Space), part of tests.swift's run: the host engine against the stand-in world.
// - A close (a failed open's, a row's) quits a Safari Margin started only when no window of the person's is open in it.
// (A launch that restored windows of its own is declined on this route, every window of the process not accounted
// for: `controlledLaunch`; Safari's restored windows closed before Margin's window is asked: hosted-tests.swift,
// "hosted restored". The members route, a window opened in Margin's Space asked into full screen from its Desktop, and
// a window-mode window's full-screen toolbar never parked as a strip, were the old route's: gone with it.)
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
    func world(_ name: String) -> (FakeHostWorld, HostEngine, FakeSafariCopy) {
        let w = FakeHostWorld()
        w.appVersions["com.apple.Safari"] = version
        let e = HostEngine(system: w, marker: folder.appendingPathComponent("\(name)/\(HostMarker.fileName)"), pid: 1)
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

    // ---- a failed open, a row's close: Safari Margin started quit only when nothing of the person's is open in it ----
    do {
        let (w, e, copy) = world("failed")
        w.launchWindows = 0
        w.fail.insert("assign") // (its process not placed in Margin's Space: the open fails)
        let r = open(e, profile)
        let failed: Bool = { if case .failed? = r { return true }; return false }()
        // (Its placement failed: the Safari Margin started for it is quit once its copy closed its window, never left
        // running with no window and no Dock icon, forgotten.)
        check("safari members: a failed open, nothing else open in the Safari Margin started: its window closed by its copy, then that Safari quit",
              failed && copy.closed == [7914] && safari(w) == nil && e.launched.isEmpty && clean(w), "\(String(describing: r)) running \(String(describing: safari(w)))")
    }
    // ...one of the person's windows open in it since (another profile's, on their Desktop): never quit, their window
    // untouched.
    do {
        let (w, e, copy) = world("failed-theirs")
        w.launchWindows = 0
        w.fail.insert("assign")
        var other = 0
        e.requestSafariWindow = { [unowned copy] p in
            let made = copy.request(p)
            // (The person's window, made after Margin's: never one Safari restored as it started.)
            if other == 0, let pid = safari(w) {
                other = w.nextWindow
                w.nextWindow += 1
                w.wins[other] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop], frame: CGRect(x: 200, y: 120, width: 900, height: 700))
                w.apps[pid]?.windows.append(other)
            }
            return made
        }
        let r = open(e, profile)
        let failed: Bool = { if case .failed? = r { return true }; return false }()
        check("safari members: a failed open with the person's own Safari window open in the Safari Margin started: its window closed by its copy, Safari left running, their window untouched",
              failed && copy.closed == [7914] && safari(w) != nil && other != 0 && w.wins[other] != nil && w.spaces(window: other) == [FakeHostWorld.desktop]
              && !w.calls.contains { $0.hasPrefix("terminate") }, "\(String(describing: r)) running \(String(describing: safari(w))) \(w.calls)")
    }
    // ...the person's own Safari, running before Margin: never quit by a failed open.
    do {
        let (w, e, copy) = world("failed-person")
        let pid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        w.fail.insert("assign")
        let r = open(e, profile)
        check("safari members: the person's own Safari: never quit by a failed open",
              { if case .failed? = r { return true }; return false }() && safari(w) == pid && w.apps[pid] != nil && !w.calls.contains("terminate \(pid)") && copy.closed.count <= 1,
              "\(String(describing: r)) \(w.calls)")
    }
    for theirs in [false, true] {
        let (w, e, copy) = world("closed-\(theirs)")
        w.launchWindows = 0
        let r = open(e, profile)
        let pid = safari(w) ?? 0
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
            check("safari members: its item closed, nothing else open in the Safari Margin started: closed by its copy, then Safari quit",
                  r == .shown(profile.id, placed: true) && copy.closed == [7914] && safari(w) == nil && clean(w),
                  "\(String(describing: r)) running \(String(describing: safari(w))) \(quitLine)")
        }
    }
}
