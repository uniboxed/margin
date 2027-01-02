// A web page: a Safari window of Margin's own, set over the page area as an app's is, its title bar under Margin's toolbar.
//
// - Safari is a run of Margin's own: hidden, no Dock icon, every toolbar it gives a window started hidden
//   (SafariBare.swift). The person's own, open already, is left alone: the session asks whether to restart it.
// - A window is asked of its profile's copy of the extension, one at a time: it's the one that wasn't there before.
// - Safari still draws a new window with its toolbar, until View › Tab Layout is switched away and back once: every
//   window's toolbar is made again then, hidden for good. Only while no page of its is seen: each would jump.
// - One process holds every page: its windows are told apart by their numbers.

import AppKit

extension HostEngine {
    final class SafariRun {
        let app: HostApp
        let ax: HostAX
        let pinned: Bool // its toolbars started hidden
        let asks = Turns() // one new window at a time
        let presses = Turns() // its toolbars made again, and a page of its coming into view
        var title: CGFloat = 32 // how much of a window is above its page, once its toolbar is gone
        var stays = (times: 0, at: 0.0) // its toolbars stayed in its windows whatever was tried: how often in a row, and when last
        var tops = (until: 0.0, at: -10.0, reads: false) // how much is above its pages with them: looked at all the time until then, and when last (`keepsTops`)
        var others: Set<Int> = [] // its windows that aren't pages' (the one it starts with): under Margin's base
        var popups: [Int: (host: HostID, item: String?)] = [:] // the ones a page opened: over that page, shown with it
        var out = false // on screen, under Margin's base
        var shuts = false // ...and to go now, what hangs there or not
        var lends = false // its toolbars are in its windows for a moment (`overToolbar`)
        var hung: (window: Int, rect: CGRect)? // ...and what hangs from one of them meanwhile
        var asksNow = false // it asks something as it starts, in front for that
        var repairAt: Double
        var firstBy = 0.0 // the window it opens as it starts is there by then
        init(app: HostApp, ax: HostAX, pinned: Bool, repairAt: Double) { (self.app, self.ax, self.pinned, self.repairAt) = (app, ax, pinned, repairAt) }
    }
    enum SafariStart { case on(SafariRun), failed(HostStep, String) }
    // A window no longer hosted, still to be closed by its copy (one not confirmed: asked again).
    struct Leaving { let profile: String?; let copy: Int; let pid: pid_t; let window: Int?; var asked = -10.0, tries = 0 }
    // The windows Safari's menu opened only to wake a profile: the first new one after a press, for a while, is that press's.
    struct Woken { var pid: pid_t; var known: Set<Int>; var until = 0.0; var presses: [String] = []; var windows: [(number: Int, profile: String)] = [] }

    var given: (step: HostStep, why: String) { (.superseded, quitting ? "Margin is quitting" : "another item was picked") }
    // Why a page has no window: its browser that runs on didn't do it (`step`), or it's gone, which is all there is to say.
    func noWindow(_ pid: pid_t, _ step: HostStep, _ why: String) -> Outcome {
        sys.processRuns(pid: pid) ? .failed(step, why) : .failed(.ended, "quit while it was starting")
    }
    // (A private window's toolbar is its own: a press for the others would move it too.)
    private var pageSeen: Bool { visible.keys.contains { hosts[$0]?.ofSafari == true } }

    // ---- Safari itself ----

    private var runningSafari: HostApp? { sys.running(bundleId: options.safariBundle).first { sys.processRuns(pid: $0.pid) } }

    // Margin's Safari, started if it isn't running. One start, however many wait for it.
    func safariOn(for id: HostID? = nil) async -> SafariStart {
        if let run = safari, sys.processRuns(pid: run.app.pid) { return .on(run) }
        if let under = safariStarting { return await under.value }
        let start = Task { let end = await startSafari(for: id); safariStarting = nil; return end }
        safariStarting = start
        return await start.value
    }

    private func startSafari(for id: HostID?) async -> SafariStart {
        let bundle = options.safariBundle, t0 = sys.now()
        if let step = lacksAccess { return .failed(step, "Accessibility is off for Margin.") }
        await recovered()
        await closing[bundle]?.value
        // (One that ended is still listed for a moment.)
        while !sys.running(bundleId: bundle).isEmpty, runningSafari == nil, sys.now() - t0 < 3 { await sys.sleep(options.every) }
        if let app = runningSafari {
            guard launched[app.pid]?.identifies(app) == true else { return .failed(.outside, "\(bundle) is already open outside Margin. Its windows were left in place.") }
            return .on(take(app, pinned: isPinned(app)))
        }
        await letsGo(id, bundle)
        guard !quitting else { return .failed(given.step, given.why) }
        // (Safari opens a window as it starts whatever it's told, with the person's home page: an empty one here, for this run
        // of it alone. 125 MB and a page over the network less, 2026-12-23.)
        let t1 = sys.now(), bare = options.safariBareArguments(), arguments = options.appArguments + (bare.arguments ?? []) + options.squareArguments + ["-NewWindowBehavior", "1"] + SafariBare.startsPlain
        let asked = hidesFromDock() ? sys.launchDockless(bundleId: bundle, arguments: arguments, hidden: true) : sys.launchDocked(bundleId: bundle, arguments: arguments, hidden: true)
        guard asked else { return .failed(.launch, "couldn't be started") }
        var found: HostApp?
        while found == nil, sys.now() - t1 < options.launchWait { // (Margin quitting too: it's quit with the rest)
            found = runningSafari
            if found == nil { await sys.sleep(0.005) }
        }
        guard let app = found else { return .failed(.launch, "didn't start within \(Int(options.launchWait)) s") }
        launched[app.pid] = app
        saveMarker()
        staysHere(app)
        note("Safari started in \(ms(t1)) ms, its toolbars \(bare.arguments == nil ? "as they are" : "hidden for this run") (\(bare.why))")
        let run = take(app, pinned: bare.arguments?.isEmpty == false)
        run.firstBy = sys.now() + options.safariFirstWindow
        return .on(run)
    }
    // An app reads the keys held as it starts: waited for until they're let go, its loader saying which.
    func letsGo(_ id: HostID?, _ bundle: String, _ counts: (String) -> Bool = { _ in true }) async {
        let t0 = sys.now()
        var said = false
        while !quitting, sys.now() - t0 < 30, case let keys = sys.heldModifierKeys().filter(counts), !keys.isEmpty {
            if !said { said = true; onKeysHeld?(id, bundle, keys) }
            await sys.sleep(0.05)
        }
        if said { onKeysHeld?(id, bundle, nil) }
    }
    private func take(_ app: HostApp, pinned: Bool) -> SafariRun {
        let run = SafariRun(app: app, ax: sys.accessibility(), pinned: pinned, repairAt: sys.now() + 60)
        safari = run
        watch(app.pid)
        stays?()
        onBare?(pinned)
        return run
    }
    // The windows a Margin that ended without its quit had its pages in, its browsers running on: Margin's as they were, each
    // shown again at its item's next pick, its page as it was left. The session is told which is whose (`cameBack`). A
    // preview's, whose card is gone, closes.
    func takesBack(_ pages: [HostMarker.Page]) {
        guard sys.trusted else { return }
        for p in pages {
            guard let app = launched[p.pid], let target = p.target, let at = target.copyWindow, hosts[target.id] == nil,
                  sys.serverWindows(pid: p.pid)?.contains(where: { $0.number == p.number }) == true else { continue }
            if at.role == .card { leaving.append(Leaving(profile: at.profile, copy: p.copy, pid: p.pid, window: p.number)); continue }
            let first = !hosts.values.contains { $0.pid == p.pid }, ax: HostAX
            if case .safariWindow = target {
                guard app.bundleId == options.safariBundle else { continue }
                ax = (safari ?? take(app, pinned: isPinned(app))).ax
            } else { ax = hosts.values.first { $0.pid == p.pid }?.ax ?? sys.accessibility() }
            let h = Host(id: target.id, target: target, app: app, byMargin: true, ax: ax, window: HostWindow(number: p.number, fullScreen: false), at: sys.now())
            (h.copy, h.top, h.bare) = (p.copy, p.top, target.itemPage != nil || safari?.pinned != true)
            hosts[h.id] = h
            back.append(p)
            if first, !h.isSafari { hasWindow?(p.pid); watch(p.pid) }
            note("\(h.id): its window \(p.number) taken back")
        }
        guard !back.isEmpty else { return }
        stays?()
        restack?()
        cameBack?(back)
    }
    // Whether it's a browser that ran on from the last Margin: what's open in it wasn't opened again by itself.
    func ranOn(_ pid: pid_t) -> Bool { leftOver.contains(pid) }
    private func isPinned(_ app: HostApp) -> Bool { !SafariBare.pinnedIdentifiers(arguments: sys.processArguments(pid: app.pid) ?? []).isEmpty }
    // It quit by itself.
    func safariQuit() {
        guard let run = safari else { return }
        (safari, woken, roams) = (nil, nil, false)
        leaving.removeAll { $0.pid == run.app.pid }
        unwatch(run.app.pid)
        onBare?(false)
        if run.pinned { repair(final: true) }
    }
    // What a pinned Safari saved of its hidden toolbars, put back as the person has it (SafariBare `repair`).
    private func repair(final: Bool) {
        let put = options.safariBareRepair
        Task.detached(priority: .utility) { _ = put([], final) }
    }

    // ---- a page's window ----

    // Its window: Safari on, its profile's copy linked, a window asked of it and found. Given up for another pick before
    // it's asked for, never after: it's kept for the next pick of it.
    func openSafari(_ id: HostID, _ profile: String?, _ role: SafariRole, rect: CGRect?, for o: Opening) async -> Outcome {
        let t0 = sys.now()
        func givenUp() -> Bool { quitting || !o.ahead && (o.picks == 0 || o.wanted?() == false) }
        let run: SafariRun
        switch await safariOn(for: id) {
        case .failed(let step, let why): return .failed(step, why)
        case .on(let on): run = on
        }
        let onIn = ms(t0)
        guard !givenUp() else { return .failed(given.step, given.why) }
        // (Given up as soon as nobody waits for it: else it counted as opening for good, and coming back to Margin did nothing.)
        var gave = false
        let linked = await safariLinked?(profile) { if givenUp() { gave = true }; return !gave } == true
        guard !gave, !givenUp() else { return .failed(given.step, given.why) }
        guard linked else { return safariExtensionOff?() == true ? .failed(.extensionOff, "Margin's extension is off in Safari") : noWindow(run.app.pid, .link, "Safari's extension didn't link") }
        let linkedIn = ms(t0)
        return await run.asks.take {
            guard !givenUp() else { return .failed(given.step, given.why) }
            if await sys.asking(pid: run.app.pid, window: 0) == true {
                // (Nobody's pick, a page made ahead: Safari never comes in front for that.)
                if o.ahead, o.picks == 0 { return .failed(given.step, given.why) }
                if await !answered(run, givenUp) { return givenUp() ? .failed(given.step, given.why) : noWindow(run.app.pid, .safariQuestion, "Safari needs an answer. Open Safari to respond, then try again.") }
            }
            return await newPage(id, profile, role, rect: rect, run, ahead: { o.ahead && o.picks == 0 }, givenUp, "Safari \(onIn) ms, linked \(linkedIn) ms", since: t0)
        }
    }

    // Safari asks the person something as it starts (its last windows, a page's permission): in front until it's answered.
    // (Not for one that isn't on the screen: such a question was there by Accessibility alone, and nobody could answer it.)
    private func answered(_ run: SafariRun, _ givenUp: () -> Bool) async -> Bool {
        let pid = run.app.pid, t0 = sys.now()
        note("Safari is asking something as it starts")
        run.asksNow = true
        defer { run.asksNow = false }
        _ = sys.unhide(pid: pid)
        _ = await run.ax.frontmost(pid: pid) { true }
        while sys.now() - t0 < 60, !givenUp(), sys.processRuns(pid: pid) {
            await sys.sleep(0.2)
            if await sys.asking(pid: pid, window: 0) == false { return true }
            if sys.now() - t0 > 0.5, sys.serverWindows(pid: pid)?.contains(where: { $0.onScreen && $0.alpha > 0 && $0.layer == Int(CGWindowLevelForKey(.modalPanelWindow)) }) != true { return false }
        }
        return false
    }

    private func newPage(_ id: HostID, _ profile: String?, _ role: SafariRole, rect: CGRect?, _ run: SafariRun, ahead: () -> Bool, _ givenUp: () -> Bool, _ before: String, since t0: Double) async -> Outcome {
        let pid = run.app.pid
        await untilShown { !givenUp() && sys.processRuns(pid: pid) } // (Margin hidden, Safari with it)
        while roams, desktopAway, !givenUp(), sys.processRuns(pid: pid) { await sys.sleep(0.05) } // (it would come up where the person is)
        // (A hidden app's new window is never drawn.)
        asleep.remove(pid)
        await comesOutHere(run.app) { !givenUp() }
        // (With a Dock icon, Stage Manager puts a new window of its in the strip unless it's the active app, drawn small: it
        // wasn't found there, 2026-12-24. On every stage while it's made; with public calls only in front for it, picked.)
        let flies = hides && staged(pid)
        if flies, sys.marksStages {
            starting[pid] = id
            onEveryStage(pid)
        } else if flies {
            guard !ahead() else { return .failed(given.step, given.why) }
            run.asksNow = true
            _ = await run.ax.frontmost(pid: pid) { true }
        }
        defer {
            if starting[pid] == id { starting[pid] = nil }
            if flies { run.asksNow = false }
        }
        await comesUpHere(run.app) { !givenUp() }
        let there = Set((sys.serverWindows(pid: pid) ?? []).map(\.number)).union((await run.ax.windows(pid: pid) ?? []).map(\.number))
        let t1 = sys.now()
        guard let made = role == .main ? await requestSafariWindow?(profile) : await requestRoleWindow?(profile, role) else {
            return givenUp() ? .failed(given.step, given.why) : noWindow(pid, .link, "Safari's extension wasn't asked for a window (no link)")
        }
        var number: Int?
        let t2 = sys.now() // (the ask can wait for a link that went down)
        while number == nil, sys.now() - t2 < options.windowWait, sys.processRuns(pid: pid), !quitting {
            number = newWindow(pid, besides: there, near: made.bounds)
            if number == nil { await sys.sleep(options.every) }
        }
        guard let number, cameUpHere(number) else {
            emit(.releasedSafariWindow(profile, role, made.id))
            leaving.append(Leaving(profile: profile, copy: made.id, pid: pid, window: number))
            closeLeaving()
            if flies, !quitting, !visible.keys.contains(where: { hosts[$0]?.pid == pid }) {
                if beside.contains(pid) { await offStages(pid) } else if isFront(pid) { await afterLoss() }
            }
            return quitting ? .failed(given.step, given.why) : noWindow(pid, .window, "no new Safari window within \(Int(options.windowWait)) s")
        }
        let foundIn = ms(t1)
        let window = await run.ax.window(pid: pid, number: number) ?? HostWindow(number: number, fullScreen: false)
        let h = Host(id: id, target: .safariWindow(profile, role), app: run.app, byMargin: true, ax: run.ax, window: window, at: sys.now())
        (h.copy, h.top, h.bare, h.toolbar, h.rect) = (made.id, run.title, !run.pinned, !run.pinned, rect)
        if !run.pinned, let head = await run.ax.safariHead(pid: pid, window: number)?.page { h.top = head }
        hosts[id] = h
        // (Ordered in by Safari itself: under Margin's base again, and under what's shown.)
        restack?()
        if !visible.isEmpty { raiseShown(anyway: true) }
        // (At its page's size from the start: the page is laid out once.)
        let placed = await place(h)
        if flies, sys.marksStages { await offStages(pid) }
        if run.pinned { run.repairAt = min(run.repairAt, sys.now() + 3) }
        count("opened")
        emit(.opened(id, ms: ms(t0)))
        note("\(id): open: \(before), its window \(number) \(foundIn) ms after the ask, in place \(ms(t0)) ms (\(r(sys.bounds(window: number)))\(placed ? "" : ", its own size"))")
        return .ready(h)
    }
    // The browser's window that wasn't there before: where its copy says it is, else the only one.
    // (`exactly`: that place alone will do.)
    func newWindow(_ pid: pid_t, besides there: Set<Int>, near bounds: CGRect?, exactly: Bool = false) -> Int? {
        // (Its own bounds: the list's are as it's drawn, small in Stage Manager's strip.)
        let new = (sys.serverWindows(pid: pid) ?? []).filter { w in
            w.layer == 0 && !there.contains(w.number) && !quickWindows.contains(w.number) && !hosts.values.contains { $0.window == w.number }
        }.map { (number: $0.number, bounds: sys.bounds(window: $0.number) ?? $0.bounds) }.filter { $0.bounds.width >= 200 && $0.bounds.height >= 200 }
        // (Two there, one of the person's own put in the same place: the one made last.)
        if let bounds, let w = new.filter({ near($0.bounds, bounds, 4) }).max(by: { $0.number < $1.number }) { return w.number }
        return new.count == 1 && !quickComes && !exactly ? new[0].number : nil
    }

    // Safari's toolbar out of these windows, for good (every window of its at once). Nothing while a page of its is seen.
    func makeBare(_ list: [Host]) async {
        guard let run = safari, list.contains(where: { $0.isSafari && !$0.bare }) else { return }
        await run.presses.take {
            let left = list.filter { $0.isSafari && !$0.bare && hosts[$0.id] === $0 }
            guard !left.isEmpty, !pageSeen else { return }
            // (One that has no such menu, as 27.0's, or won't: not tried for each page again, which waits for it.)
            let t0 = sys.now(), pid = run.app.pid, most = run.stays.times == 0 ? 3 : run.stays.times < Self.staysAfter || t0 - run.stays.at > 300 ? 0.5 : 0
            var said = "", pressed = 0, still = left, tries: [Int] = []
            func look() async {
                for h in still {
                    guard let head = await run.ax.safariHead(pid: pid, window: h.window) else { continue }
                    if !head.toolbar { still.removeAll { $0 === h } }
                }
            }
            await look()
            while !still.isEmpty, pressed < 3, sys.now() - t0 < most, sys.processRuns(pid: pid), !quitting {
                let t1 = sys.now(), (done, what) = await sys.rebuildSafariToolbars(pid: pid)
                said = what
                if done { pressed += 1 } // (else its menus aren't up yet)
                // (A toolbar can take half a second to go: each press moves every window of Safari's.)
                let t2 = sys.now()
                repeat { await look(); if !still.isEmpty { await sys.sleep(0.01) } } while !still.isEmpty && sys.now() - t2 < (done ? 0.6 : 0.1)
                tries.append(ms(t1))
            }
            if most > 0 { run.stays = still.isEmpty ? (0, 0) : (run.stays.times + 1, sys.now()) }
            for h in left where !still.contains(where: { $0 === h }) { (h.bare, h.toolbar) = (true, false) }
            // (A press is for every window there is: one more of its that has lost its toolbar with these.)
            for h in hosts.values where h.isSafari && !h.bare && !still.contains(where: { $0 === h }) {
                if await run.ax.safariHead(pid: pid, window: h.window)?.toolbar == false { (h.bare, h.toolbar) = (true, false) }
            }
            for h in left {
                // (Its page isn't there to be read for a moment after its window is: the last one's then.)
                if let top = await run.ax.safariHead(pid: pid, window: h.window)?.page, top >= 0, top < 200 {
                    h.top = top
                    if h.bare { run.title = top }
                }
                if !h.bare {
                    (h.bare, h.toolbar) = (true, true)
                    if most > 0 { count("a toolbar kept"); note("\(h.id): Safari's toolbar is still in its window (\(said)): \(Int(h.top)) pt above its page") }
                }
            }
            if pressed > 0 { toolbarsMade() }
            if pressed > 0 { note("Safari's toolbar out of \(left.count) window\(left.count == 1 ? "" : "s") in \(ms(t0)) ms (\(said); \(tries.map { "\($0)" }.joined(separator: " + ")) ms): \(Int(run.title)) pt above the page") }
        }
    }

    // A window that came as the others' toolbars were being taken out lost its own with them, and nobody was told. Seen as it's
    // asked for, before anything is covered for it: the first split since Margin's start, that window its second pane's, had
    // the page before gone, bare ground and loaders over all of it for 0.2 s, for nothing (filmed, 2026-12-29).
    func seesBare(_ ids: [HostID]) async {
        guard let run = safari, run.pinned, !run.lends else { return }
        for h in ids.compactMap({ hosts[$0] }) where h.isSafari && !h.bare {
            if await run.ax.safariHead(pid: h.pid, window: h.window)?.toolbar == false, hosts[h.id] === h { (h.bare, h.toolbar) = (true, false) }
        }
    }

    // A page's window read once more after its first show: one with a toolbar all the same is made again as soon as no page
    // is seen (`makeAhead`), and is out of view with it until then.
    func checkBare(_ list: [Host]) async {
        guard let run = safari, !run.lends else { return }
        for h in list where hosts[h.id] === h && h.bare && run.pinned {
            guard await h.ax.safariHead(pid: h.pid, window: h.window)?.toolbar == true, hosts[h.id] === h, !run.lends else { continue }
            h.toolbar = true
            guard run.stays.times < Self.staysAfter else { continue }
            h.bare = false
            count("a toolbar came back")
            note("\(h.id): has Safari's toolbar: out of it once it's out of sight")
        }
        await fits(list.filter(\.toolbar))
    }
    private static let staysAfter = 2

    // ---- a Safari that keeps its toolbar ----

    // Its toolbar is Margin's to hide only with Full Disk Access (SafariBare), and where View › Tab Layout is there to have it
    // made again (27.0 has none): on any other Mac each page's window has it for good, and a row of tabs under it from its
    // second tab on. All of that goes up out of its page with the title bar (HostEngine `lifts`). Its page is as much higher or
    // lower in its window as that row comes or goes, and nothing tells of it: read every half second while it's shown, and all
    // the time for a moment after a tab came or went (`topsChange`).
    func keepsTops() {
        guard let run = safari, !run.tops.reads, !run.lends, !quitting, !hidden, pagesSeen(run).contains(where: \.toolbar) else { return }
        let now = sys.now()
        guard now < run.tops.until || now - run.tops.at > 0.45 else { return }
        run.tops.reads = true
        Task {
            repeat {
                run.tops.at = sys.now()
                await fits(pagesSeen(run).filter(\.toolbar))
                if sys.now() < run.tops.until { await sys.sleep(0.05) }
            } while sys.now() < run.tops.until && safari === run && !run.lends && !quitting && !hidden
            run.tops.reads = false
        }
    }
    func topsChange() {
        guard let run = safari else { return }
        run.tops.until = sys.now() + 1.5
        keepsTops()
    }
    // (Read twice: its window moved between one of its places and the other, and it was neither.)
    private func fits(_ list: [Host]) async {
        for h in list {
            func read() async -> CGFloat? {
                guard safari?.lends == false, hosts[h.id] === h, !following, !h.writing, let top = await h.ax.safariHead(pid: h.pid, window: h.window)?.page, top >= 0, top < 200 else { return nil }
                return top
            }
            guard let top = await read(), abs(top - h.top) > 0.5, let again = await read(), abs(again - top) < 0.5, safari?.lends == false, hosts[h.id] === h else { continue }
            note("\(h.id): \(Int(top)) pt above its page, \(Int(h.top)) before")
            h.top = top
            guard visible[h.id] != nil else { continue }
            boundsChanged?(h.window)
            _ = await serial { await place(h) }
        }
    }

    // ---- Safari's toolbar, for a moment ----

    // An extension opens from its button on Safari's toolbar and nowhere else, and a site's settings hang from it too: with
    // it hidden, the menu's own press for those did nothing (27.3, 2026-12-25). So the toolbar is there for as long as what
    // `press` opened is: the other Tab Layout, whose toolbar isn't hidden (SafariBare `lent`), then the person's again.
    // Margin draws over it as over the title bar (`titleInView`): from before it's there until after it's gone. Its page
    // starts lower meanwhile: that toolbar is to be seen (`lifts`). One that's in its window for good (`keepsTops`) only comes
    // down for that, or what's pressed opened past the screen's edge. Nil: no toolbar came (a Safari started by an older Margin).
    func overToolbar(_ window: Int, _ press: @escaping () async -> Bool) async -> Bool? {
        guard let run = safari, let h = hosts.values.first(where: { $0.window == window && $0.isSafari }) else { return nil }
        return await withCheckedContinuation { c in
            Task {
                await run.presses.take {
                    guard safari === run, visible[h.id] != nil, !quitting else { return c.resume(returning: false) }
                    let t0 = sys.now(), pid = run.app.pid, own = await h.ax.safariHead(pid: pid, window: window)?.toolbar == true
                    guard own || run.pinned else { return c.resume(returning: nil) }
                    let before = Dictionary(uniqueKeysWithValues: hosts.values.filter(\.isSafari).map { ($0.id, $0.top) })
                    (run.lends, run.shuts) = (true, false)
                    defer { run.lends = false }
                    // (As tall as it can be, its row of tabs too: which it is can't be known before. One up there comes down by as much.)
                    tops(run, own ? 2 * (h.top + 1) : Self.lentTop)
                    await holds(pagesSeen(run), true)
                    if own, !busy { await placePages(run) }
                    let (asked, said) = own ? (true, "its own") : await sys.showSafariToolbars(pid: pid)
                    var there = false
                    while asked, !there, sys.now() - t0 < 1, sys.processRuns(pid: pid) {
                        there = await h.ax.safariHead(pid: pid, window: window)?.toolbar == true
                        if !there { await sys.sleep(0.01) }
                    }
                    if there {
                        await readTops(run, until: { own ? $0 >= 0 : $0 > run.title + 1 }, else: own ? before[h.id] ?? Self.lentTop : Self.lentTop)
                        // (A switch under way places its windows itself, and may be waiting for this turn.)
                        if !busy { await placePages(run) }
                        let pressed = await press(), t1 = sys.now()
                        note("\(h.id): Safari's toolbar in for \(pressed ? "a press" : "a press that wasn't taken") in \(ms(t0)) ms, \(Int(h.top)) pt above the page")
                        c.resume(returning: pressed)
                        // (Nothing says that it closed. One that opens nothing, a button that just does something, is waited for once.)
                        var opened = false, alpha = 0.0
                        while pressed, !run.shuts, safari === run, visible[h.id] != nil, !quitting, sys.processRuns(pid: pid) {
                            let its = hangs(from: window, of: pid), up = its != nil
                            if up, !opened { opened = true; look() }
                            // (Fading as it closes: shut before it's gone, or the toolbar is seen there.)
                            let open = its.flatMap { $0.alpha < alpha - 0.01 ? nil : $0.bounds }
                            alpha = max(alpha, its?.alpha ?? 0)
                            if run.hung?.rect != open { run.hung = open.map { (window, $0) }; hungChanged(window) }
                            if !up, opened || sys.now() - t1 > 1.2 { break }
                            if shown != h.id { break } // (a press in the split's other pane)
                            await sys.sleep(0.03)
                        }
                    }
                    if run.hung != nil { run.hung = nil; hungChanged(window) }
                    if there { await holds(pagesSeen(run), false) }
                    let t2 = sys.now(), (gone, how) = asked && !own ? await sys.hideSafariToolbars(pid: pid) : (true, said)
                    if gone, there, !own {
                        while sys.now() - t2 < 1, sys.processRuns(pid: pid), await h.ax.safariHead(pid: pid, window: window)?.toolbar == true { await sys.sleep(0.01) }
                    }
                    if gone {
                        for h in hosts.values where h.isSafari && h.pid == pid { tops(h, before[h.id] ?? run.title) }
                    } else {
                        count("a toolbar kept")
                        for h in hosts.values where h.isSafari { (h.bare, h.toolbar) = (false, true) }
                    }
                    note("\(h.id): Safari's toolbar \(there ? "out again in \(ms(t2)) ms" : "didn't come") (\(how))")
                    if !there { c.resume(returning: nil) }
                }
                run.lends = false
                await placePages(run)
                if pagesSeen(run).contains(where: \.toolbar) { topsChange() }
            }
        }
    }
    // A press in Margin beside the panel: closed (it goes with the toolbar).
    func shutToolbar() { lent?.shuts = true; if let run = safari, run.lends { run.shuts = true } }
    // Safari's own warning over the page of an item shown now (HostAX `safariWarns`).
    func warns(_ id: HostID) async -> Bool {
        guard let run = safari, let h = hosts[id], h.isSafari, h.pid == run.app.pid, visible[id] != nil else { return false }
        return await h.ax.safariWarns(pid: h.pid, window: h.window)
    }
    private func pagesSeen(_ run: SafariRun) -> [Host] { visible.keys.compactMap { hosts[$0] }.filter { $0.isSafari && $0.pid == run.app.pid } }
    private func tops(_ run: SafariRun, _ top: CGFloat) { for h in hosts.values where h.isSafari && h.pid == run.app.pid { tops(h, top) } }
    private func readTops(_ run: SafariRun, until good: (CGFloat) -> Bool, else other: CGFloat) async {
        for h in pagesSeen(run) {
            let t0 = sys.now()
            var top = other
            // (A warning of Safari's own has no page to read.)
            while sys.now() - t0 < 0.15 {
                if let read = await h.ax.safariHead(pid: h.pid, window: h.window)?.page, read < 200, good(read) { top = read; break }
                await sys.sleep(0.01)
            }
            if h.top != top { h.top = top; boundsChanged?(h.window) }
        }
    }
    private func placePages(_ run: SafariRun) async {
        _ = await serial { for h in pagesSeen(run) { await place(h) } }
    }
    // Something of Safari's hangs from that window: a popover, a menu's window aside (and the line with a link's address).
    func hangs(from window: Int, of pid: pid_t) -> ServerWindow? {
        let own = Set(heldWindows)
        return (sys.serverWindows(pid: pid) ?? []).first { w in
            w.onScreen && w.alpha > 0 && w.number != window && !own.contains(w.number) && w.bounds.width >= 80 && w.bounds.height >= 40
                && sys.associatedWindows(w.number).map { $0.contains(window) } ?? true
        }
    }
    private static let lentTop: CGFloat = 90
    // (That popover without its arrow and the room for its shadow. Chrome's or Edge's: `whileOpen`.)
    var hungOver: HostHung? { lent?.hung ?? safari?.hung.map { HostHung(rect: $0.rect.insetBy(dx: 13, dy: 13), radius: 18) } }
    // ...as far as it lies past the page it hangs over.
    var hungPast: [CGRect] {
        guard let hung = hungOver?.rect, let page = (lent?.hung != nil ? lent.flatMap { hosts[$0.id] } : hosts.values.first { $0.window == safari?.hung?.window })?.rect,
              !page.insetBy(dx: -1, dy: -1).contains(hung) else { return [] }
        return [hung]
    }
    func hungChanged(_ window: Int) {
        boundsChanged?(window)
        saysThrough()
    }

    // New pages given their windows' keys (a new window has them in its address field), then the focused one in front again.
    func focusPages(_ ids: [HostID]) async -> String? {
        // (The focused one last: each has its app's keys as it's done.)
        let list = ids.compactMap { hosts[$0] }.filter { $0.isSafari && visible[$0.id] != nil }.sorted { ($0.id == shown ? 1 : 0) < ($1.id == shown ? 1 : 0) }
        guard !list.isEmpty else { return nil }
        let t0 = sys.now()
        var taken = 0
        for h in list {
            // (A page still on its way over a slow network: as long as Safari has the keys, so nobody took them elsewhere.)
            while visible[h.id] != nil, sys.now() - t0 < 1.5 || sys.now() - t0 < 12 && sys.frontApp() == h.pid && shown == h.id {
                if await h.ax.focusPage(pid: h.pid, window: h.window) { taken += 1; break }
                await sys.sleep(sys.now() - t0 < 1.5 ? 0.05 : 0.25)
            }
        }
        if visible.count > 1, let id = shown {
            _ = await focus(id)
            // (In front already, nothing was asked of it: the keys were the new page's beside it.)
            if let h = hosts[id], h.isSafari, isFront(h.pid), let n = await h.ax.focusedWindow(pid: h.pid), n != h.window, visible.keys.contains(where: { hosts[$0]?.window == n }) {
                await raise(h.pid, h.window, h.ax)
            }
        }
        let line = "\(taken) of \(list.count) new pages given their keys in \(ms(t0)) ms"
        note(line)
        return line
    }

    // ---- a page's window closed ----

    // By the person or its page: said at once, no other window of Safari's in its place.
    func pageGone(_ h: Host) async {
        guard hosts[h.id] === h else { return }
        guard sys.processRuns(pid: h.pid) else { return appQuit(h.pid) }
        let front = sys.frontApp() == h.pid, seen = visible[h.id] != nil
        drop(h)
        note("\(h.id): its window closed")
        emit(.windowClosed(h.id))
        if front, seen { await afterLoss() }
    }
    // Gone: the window server has no window of its number; a page's, which it lists a while after it's closed: drawn
    // nowhere, and its copy doesn't know it either.
    func isGone(_ h: Host) -> Bool {
        guard sys.bounds(window: h.window) != nil else { return true }
        if h.isPrivate { return visible[h.id] == nil && privateGone(h) } // (one in view: `missing`)
        guard h.isPage, let copy = h.copy, let profile = h.target.copyWindow?.profile, let listed = safariCopyWindows?(profile) else { return false }
        // (Its copy says its list a little after its answer: one that has never been in it isn't closed, and a Safari just
        // started is still hidden. Its first page was given up for that. Nor does the old number of a copy that has started
        // again since say anything: its pages went, with Safari hidden still after Margin came back over an app.)
        let link = safariCopyLink?(profile) ?? ""
        if listed.contains(where: { $0.id == copy }) { h.listed = link; return false }
        return h.listed == link && sys.isHidden(pid: h.pid) == false && sys.orderedIn(window: h.window) == false
    }
    // The windows let go, closed by their copies: their browser runs on for the next page.
    func closeLeaving() {
        for (i, l) in leaving.enumerated() where sys.now() - l.asked > 2 {
            leaving[i].asked = sys.now()
            leaving[i].tries += 1
            let last = l.tries >= 5
            Task {
                let closed = await closeSafariWindow?(l.profile, l.copy) == true
                if !closed, last {
                    // (Its copy has numbered its windows anew, or doesn't answer: by its own close button, as a popup's.)
                    var byHand = false
                    if let n = l.window, sys.bounds(window: n) != nil, !hosts.values.contains(where: { $0.window == n }) { byHand = await sys.accessibility().close(pid: l.pid, window: n) == .success }
                    note("a page's window (its copy's \(l.copy)) wasn't closed after 6 asks: \(byHand ? "closed by its button" : "left")")
                }
                if closed || last { leaving.removeAll { $0.pid == l.pid && $0.copy == l.copy } }
            }
        }
    }

    // Margin quits: its pages' windows closed by their copies (Safari would open them again at its next start), then
    // Safari itself, and its saved toolbars as the person has them. (Kept open, it would have none: it quits as well.)
    func quitSafari(_ run: SafariRun, keeping: Bool) async {
        let t0 = sys.now(), pid = run.app.pid
        // (A page still being made is seen to its end first: its window closed just as Safari was asked to quit, and Safari
        // stayed in its quit for good, with no window left, 2026-12-24.)
        while run.asks.held, sys.now() - t0 < 2 { await sys.sleep(0.01) }
        let its = hosts.values.filter { $0.pid == pid }
        let pages = its.compactMap { h in h.copy.map { (h.target.copyWindow?.profile, $0) } } + leaving.filter { $0.pid == pid }.map { ($0.profile, $0.copy) }
        for h in its { h.looking?.cancel(); hosts[h.id] = nil }
        unwatch(pid)
        let closes = pages.map { p in Task { await closeSafariWindow?(p.0, p.1) == true } }
        for n in run.popups.keys where sys.bounds(window: n) != nil { _ = await run.ax.close(pid: pid, window: n) } // (no copy's: by their own close buttons)
        var closed = 0
        for c in closes where await c.value { closed += 1 }
        var asks = false
        let ended = await quits(pid, within: 12) { asks = await run.ax.asking(pid: pid, window: HostAX.anyWindow) == true; return asks }
        // (It asks something, a download under way: left to the person, in front.)
        if asks { _ = sys.unhide(pid: pid); _ = await run.ax.frontmost(pid: pid) { true } }
        if run.pinned {
            let put = options.safariBareRepair
            _ = await Task.detached(priority: .userInitiated) { put([], ended) }.value
        }
        safari = nil
        leaving.removeAll { $0.pid == pid }
        note("quit: \(closed) of \(pages.count) of Margin's Safari windows closed, Safari \(ended ? "quit" : "didn't quit") in \(ms(t0)) ms")
    }

    // ---- windows made before they're asked for ----

    // A new window has Safari's toolbar until the press, which moves every page seen, and takes half a second: so the
    // window of the space's profile, and one for a page put beside another, are made while none of its pages is seen, out of
    // sight with no toolbar and a blank page. A first page, or a split's second one, then comes as a switch does.
    // (Nothing picked since Margin's start: its window and its page area aren't known here yet, and nothing was made ahead.)
    private func aimAhead() async {
        guard marginWindow == 0, let next = await pagesAhead?(), let p = next.placement, marginWindow == 0 else { return }
        aimed(p, next.window)
    }
    private func makeAhead() {
        guard let run = safari, run.pinned, ahead == nil, !busy, !quickComes, outOfView, clear?() != false, sys.now() - changedAt > 1, sys.now() > aheadAfter else { return }
        ahead = Task {
            defer { ahead = nil }
            await pagesReady()
            // (Once for both: each time moves every window of Safari's. And one left with its toolbar, a page seen meanwhile.)
            let late = hosts.values.filter { $0.isSafari && !$0.bare && opening[$0.id] == nil }
            if !late.isEmpty { await makeBare(late) }
        }
    }
    private func pagesReady() async {
        guard let next = await pagesAhead?(), safariCopyWindows?(next.profile) != nil else { return }
        for role in [SafariRole.main, .pane(1)] {
            let target = HostTarget.safariWindow(next.profile, role), page = placement.page
            guard hosts[target.id] == nil, opening[target.id] == nil, page.width > 0 else { continue }
            guard !quitting, !busy, outOfView else { return }
            let half = CGRect(x: page.midX, y: page.minY, width: page.width / 2, height: page.height).integral
            let o = ready(target, rect: role == .main ? nil : half, takeOutside: false, ahead: true)
            while o.outcome == nil { await sys.sleep(0.05) }
            guard case .ready(let h)? = o.outcome else { return aheadAfter = sys.now() + 30 } // (not now: again later)
            note("\(h.id): made ahead")
        }
    }
    // Nothing of Safari's can be seen as it comes in under the active app's window: nothing shown, or an app alone that fills
    // the page and has the keys.
    private var outOfView: Bool {
        guard let list = sys.onScreenWindows(), list.contains(where: { $0.number == marginWindow }) else { return false } // (on another Desktop they'd be all there is)
        guard let id = shown, !visible.isEmpty else { return visible.isEmpty && isFront(own) } // (another app in front: they'd be seen right behind it)
        guard visible.count == 1, ownOver().isEmpty, let h = hosts[id], !h.isSafari, sys.frontApp() == h.pid else { return false }
        return near(sys.bounds(window: h.window), visible[id]?.rect ?? placement.page, Self.crop + 40)
    }

    // Safari starts hidden, and none of its windows is on screen until it's told otherwise (macOS says it isn't hidden all
    // the same): each page would come up with its first show. So it's out of hiding as soon as nothing of it can be seen:
    // under Margin's page with nothing shown, or an app that fills it. Its windows come in under the active app's; Margin's
    // base goes over them at once.
    // (Not before its first window is there: that one then came over a split picked meanwhile, and stayed, 2026-12-23.)
    private func outOfHiding(_ run: SafariRun) { if comesOut(run) { Task { await out(run) } } }
    private func comesOut(_ run: SafariRun) -> Bool {
        guard !run.out, !busy, outOfView, (sys.serverWindows(pid: run.app.pid) ?? []).contains(where: { $0.layer == 0 && $0.bounds.width >= 200 && $0.bounds.height >= 200 }) else { return false }
        run.out = true
        return true
    }
    // Of an app with no Dock icon macOS says that it isn't hidden, however it is, and of a Safari started hidden not even that its
    // windows are ordered out: only that none is on the screen. (A page picked before that was out never came, 2026-12-24.)
    func unseenDockless(_ pid: pid_t, _ window: Int) -> Bool { sys.policy(pid: pid) != .regular && sys.windowOnScreen(window)?.onScreen == false }
    private func out(_ run: SafariRun) async {
        await comesUpHere(run.app) { !quitting } // (`comesOutHere`)
        guard await sys.setHidden(false, for: run.app) else { run.out = false; return }
        Task { for wait in [0, 0.05, 0.15, 0.4] { await sys.sleep(wait); look(); restack?() } }
    }

    // ---- its windows that aren't pages' ----

    // One that comes while a page is shown with Safari in front is that page's: a sign-in window it opened, Safari's own
    // Settings. It's over its page whenever that's shown, never over another. Any other stays under Margin's base.
    func sortWindows(_ list: [ServerWindow]) {
        guard let run = safari else { return }
        countWoken() // (first: one opened only to wake a profile is no page's)
        let pages = Set(hosts.values.map(\.window))
        func there(_ n: Int) -> Bool { !pages.contains(n) && sys.bounds(window: n) != nil }
        run.others = run.others.filter(there)
        run.popups = run.popups.filter { there($0.key) }
        // (Only on Margin's Desktop, over or under its base: one elsewhere is the person's, or a page's of theirs there.)
        guard !quickComes, let base = list.first(where: { $0.number == marginWindow })?.bounds else { return }
        let page = shown.flatMap { hosts[$0]?.isSafari == true && sys.frontApp() == run.app.pid ? $0 : nil }
        for w in list where w.pid == run.app.pid && w.isWindow && w.bounds.intersects(base) && !pages.contains(w.number) && !quickWindows.contains(w.number) && !run.others.contains(w.number) && run.popups[w.number] == nil && !passing(w) {
            guard let page else { run.others.insert(w.number); continue }
            run.popups[w.number] = (page, itemIn?(page))
            count("a page's own window")
            note("\(page): a window of its own (\(w.number), \(r(w.bounds))): kept over its page")
        }
    }
    // The ones over their page now, and the ones that wait under Margin's base with theirs. (Its page closed: over that
    // window's next one until the person closes it, never closed for them nor left where nobody sees it.)
    private func inPlace(_ p: (host: HostID, item: String?)) -> Bool { page(of: p) != nil }
    private func page(of p: (host: HostID, item: String?)) -> HostID? {
        let pages = visible.keys.filter { hosts[$0]?.isSafari == true }
        guard let its = p.item, itemOpen(its) else { return pages.first { $0 == p.host } }
        return pages.first { itemIn?($0) == its } ?? pages.first { $0 == p.host && itemIn?($0) == nil }
    }
    func popupPage(_ n: Int) -> HostID? { safari?.popups[n].flatMap(page(of:)) }
    var popupsShown: Set<Int> { Set((safari?.popups ?? [:]).filter { inPlace($0.value) }.keys) }
    var popupsAway: [Int] { (safari?.popups ?? [:]).filter { !inPlace($0.value) }.map(\.key) }
    // Over their page again, in the order they have (its page raised went over them; one clicked behind it comes back too).
    func raisePopups(_ list: [Int]) async {
        guard let run = safari else { return }
        for n in list { await raise(run.app.pid, n, run.ax) }
    }

    // ---- its regular look ----
    func pollSafari() {
        guard let run = safari else { return }
        if roams { roam() }
        if marginWindow == 0 { Task { await aimAhead() } }
        outOfHiding(run)
        countWoken()
        makeAhead()
        keepsTops()
        if run.pinned, sys.now() > run.repairAt { run.repairAt = sys.now() + 60; repair(final: false) }
    }
    // Safari kept on Margin's Desktop would take a small window for a link there, and the person along: on none in particular
    // while one is on its way or open. (Nor while a window a page of its opened is left where it was.)
    func roam() {
        guard let app = safari?.app else { return }
        if quickComes || !quickWindows.isEmpty {
            guard !roams else { return }
            roams = true
            _ = sys.assign(app, to: 0)
        } else if roams, !(sys.serverWindows(pid: app.pid) ?? []).contains(where: { w in
            w.isWindow && sys.orderedIn(window: w.number) == true && sys.spaces(window: w.number).map { !$0.isEmpty && !$0.contains(where: isOwn) } == true
        }) {
            roams = false
            staysHere(app)
        }
    }
    // A browser's window on its way: one being made, one opened only to wake a profile, one let go.
    func passing(_ w: ServerWindow) -> Bool {
        if browserAsks[w.pid]?.held == true || startWindows[w.pid]?.contains(w.number) == true || leaving.contains(where: { $0.window == w.number }) { return true }
        guard let run = safari, w.pid == run.app.pid else { return false }
        return run.asks.held || woken?.windows.contains { $0.number == w.number } == true
    }

    // ---- what the session's own Safari parts ask (SafariWaker, the core) ----

    // Safari on, for a profile's link or the launch's preparation. The person's own, open already: that one.
    func start(bundleId: String) async -> HostApp? {
        guard !quitting else { return nil }
        if HostTarget.isItemBrowser(bundle: bundleId) { if case .on(let app) = await browserOn(bundleId) { return app }; return nil }
        guard bundleId == options.safariBundle else { return nil }
        if case .on(let run) = await safariOn() { return run.app }
        return runningSafari
    }
    func startBehind(bundleId: String) async -> (app: HostApp?, why: String) {
        guard bundleId == options.safariBundle else { return (nil, "not Safari") }
        guard !quitting else { return (nil, "Margin quits") }
        guard runningSafari == nil, safariStarting == nil else { return (nil, "Safari runs already") }
        guard sys.heldModifierKeys().isEmpty else { return (nil, "keys are held") }
        guard !sys.screenAway() else { return (nil, "the screen is away") }
        switch await safariOn() {
        case .on(let run): return (run.app, "")
        case .failed(_, let why): return (nil, why)
        }
    }
    // (None while one the last Margin left is on its way out, `recover`: a page picked then waits for that, `open`, and nobody
    // is asked about a Safari "open outside Margin".)
    func safariRun() -> HostSafariRun? {
        guard closing[options.safariBundle] == nil, let app = runningSafari else { return nil }
        return HostSafariRun(pid: app.pid, hosting: launched[app.pid]?.identifies(app) == true, hosted: hosts.values.contains { $0.pid == app.pid })
    }
    // One of Margin's own browsers in front for the person, a window of its own to do something in (its settings, its Extensions),
    // until they're back in Margin: it has no Dock icon to go to it by, and is hidden as it starts. `opens` brings that window
    // up. All the while it counts as another app: taken for Margin's own, that window was put under Margin's as it came
    // (2026-12-31). Back as that window is in front. False: none of Margin's to do it with.
    func browserForPerson(_ bundle: String, _ opens: () async -> Void) async -> Bool {
        if bundle == options.safariBundle { return await safariForPerson(opens) }
        guard HostTarget.isItemBrowser(bundle: bundle), let pid = launchedPid(bundleId: bundle) else { return false }
        await showsPerson(pid, sys.accessibility(), HostTarget.itemBrowser(bundle: bundle)?.name ?? bundle, true, opens) {}
        return true
    }
    // (As it is, nothing opened in it.)
    @discardableResult func safariForPerson() async -> Bool { await safariForPerson(waits: false) {} }
    @discardableResult func safariForPerson(waits: Bool = true, _ opens: () async -> Void) async -> Bool {
        guard let run = safari, sys.processRuns(pid: run.app.pid), !run.asksNow || forPerson[run.app.pid] != nil else { return false }
        run.asksNow = true
        await showsPerson(run.app.pid, run.ax, "Safari", waits, opens) { run.asksNow = false }
        return true
    }
    private func showsPerson(_ pid: pid_t, _ ax: HostAX, _ name: String, _ waits: Bool, _ opens: () async -> Void, over: @escaping () -> Void) async {
        // (Pressed again while it's theirs, another of its windows maybe.)
        if forPerson[pid] != nil {
            forPerson[pid] = await inFrontForPerson(pid, ax, waits, opens) ?? 0
            return
        }
        let t0 = sys.now()
        note("\(name) in front for the person")
        forPerson[pid] = 0
        personsTurn?()
        _ = sys.unhide(pid: pid)
        forPerson[pid] = await inFrontForPerson(pid, ax, waits, opens) ?? 0
        Task {
            while !quitting, sys.processRuns(pid: pid), sys.now() - t0 < 600, sys.now() - t0 < 2 || !isFront(own) {
                // (Closed: nothing of its is left to be in front for, and they're back in Margin.)
                if let n = forPerson[pid], n != 0, sys.orderedIn(window: n) != true {
                    forPerson[pid] = 0
                    if isFront(pid) {
                        // (Margin's own again first: its page goes over that browser's there and then, not once Margin is in front.)
                        forPerson[pid] = nil
                        over()
                        personsTurn?()
                        CATransaction.flush() // (there and then: Margin takes 60 ms to become the front app, and its windows moved only after)
                        return await backFrom(pid, name)
                    }
                }
                // (Looked at closely while it's there: as it closes, macOS puts the app's next window in front, a page of Margin's,
                // and it was seen for as long as nobody looked, half a second, 2026-12-31.)
                await sys.sleep(forPerson[pid] ?? 0 != 0 && isFront(pid) ? 0.008 : 0.25)
            }
            forPerson[pid] = nil
            over()
            personsTurn?()
        }
    }
    // Margin itself in front, a step the person took in another app done (Set Up): by the window server, AppKit's own way is
    // refused while that app is the active one. `window`: its window, not told here before a page or an app was shown. `all`: with
    // every window it has, the one before not enough. False: a page or an app is shown, or it can't be done so.
    func comesBack(_ window: Int, all: Bool = false) -> Bool {
        let not = quitting ? "Margin quits" : shown.map { "\($0) is shown" } ?? ((all ? sys.allFront(pid: own) : givesFront(to: own, window)) ? nil : "refused: \(sys.frontRefusal ?? "no window")")
        restack?()
        CATransaction.flush()
        note("a step in another app done: " + (not.map { "Margin not brought in front by the window server (\($0))\(hidden ? ", hidden" : "")" } ?? "Margin in front again\(all ? ", with all its windows" : "")"))
        return not == nil
    }
    // Its window closed: what Margin shows in front again, else Margin itself, that browser's pages under it. (Looked at till it's so:
    // Safari stayed the front app with its pages over Margin's own page, 2026-12-31.)
    private func backFrom(_ pid: pid_t, _ name: String) async {
        let t0 = sys.now(), page = shown
        if page != nil { comeBack(); await returning?.value }
        var asked = 0
        while page == nil, !quitting, !hidden, isFront(pid), asked < 3 {
            // (By the window server first, then as everywhere else.)
            if asked > 0 || !givesFront(to: own, marginWindow) { await keysHome() }
            asked += 1
            let since = sys.now()
            while !isFront(own), isFront(pid), sys.now() - since < 0.3 { await sys.sleep(0.02) }
        }
        restack?()
        CATransaction.flush()
        note("\(name)'s window for the person closed: \(page.map { "\($0)" } ?? "Margin") in front again: \(page == nil ? isFront(own) : !isFront(own)) after \(Int((sys.now() - t0) * 1000)) ms, asked \(asked) times")
    }
    // The window it opened alone, the foremost of its that's no page of Margin's: with the whole app, its pages and the empty window
    // it starts with came over Margin too. None to be seen: the app.
    private func inFrontForPerson(_ pid: pid_t, _ ax: HostAX, _ waits: Bool, _ opens: () async -> Void) async -> Int? {
        func its() -> [ServerWindow] {
            var pages = Set(hosts.values.map(\.window)).union(startWindows[pid] ?? [])
            if let run = safari, run.app.pid == pid { pages.formUnion(run.popups.keys) }
            return (sys.serverWindows(pid: pid) ?? []).filter { $0.isWindow && !pages.contains($0.number) && sys.orderedIn(window: $0.number) == true }.sorted { $0.order < $1.order }
        }
        // (Its app the front one first, then the window raised: raised before that, Firefox's stayed under Margin's, the front app
        // with nothing of it to be seen, 2026-12-31. Looked at till it's over them.)
        func over(_ window: Int) -> Bool {
            let all = (sys.onScreenWindows() ?? []).map(\.number)
            guard let its = all.firstIndex(of: window) else { return false }
            return all.firstIndex(of: marginWindow).map { its < $0 } ?? true
        }
        func brings(_ window: Int?) async {
            guard let window else { _ = await ax.frontmost(pid: pid) { true }; return }
            for _ in 0..<4 where !quitting && sys.bounds(window: window) != nil {
                if !sys.becomesFront(pid: pid, window: window) { _ = await ax.frontmost(pid: pid) { true } }
                // (Found again: Safari's settings have the number they had when they open again, and the element kept was the closed
                // one's. Nothing was raised, and they stayed under Margin's, one opening in two, 2026-12-31.)
                _ = await ax.refresh(pid: pid, window: window)
                await raise(pid, window, ax)
                let t = sys.now()
                while !(over(window) && isFront(pid)), sys.now() - t < 0.15 { await sys.sleep(0.01) }
                if over(window), isFront(pid) { return }
            }
            note("window \(window) of pid \(pid) for the person: not over Margin's")
        }
        let there = its(), before = Set(there.map(\.number))
        await opens()
        guard waits else { // (nothing on its way: what it has)
            await brings(there.first?.number)
            return there.first?.number
        }
        // (Open already: no new one comes, and it's the foremost, just asked for. One made for the first time can take a second or more:
        // the whole app, asked for meanwhile, had its pages over Margin, 2026-12-31.)
        let t0 = sys.now()
        var window: Int?
        while !quitting, sys.processRuns(pid: pid), sys.now() - t0 < (window == nil ? 4 : 2), isFront(pid) || isFront(own) || window == nil {
            let now = its()
            if let new = now.first(where: { !before.contains($0.number) })?.number {
                await brings(new)
                return new
            }
            // (The one that was the foremost already: it may be another of its, that one still on its way.)
            if window == nil, let first = now.first?.number, sys.now() - t0 > (first == there.first?.number ? 1.5 : 0.4) {
                window = first
                await brings(first)
            }
            await sys.sleep(0.05)
        }
        if window == nil, !quitting, isFront(pid) || isFront(own) { await brings(nil) }
        return window
    }
    // Whose turn it is changed with no app coming in front (it was there already): asked again (DesktopLook `front`).
    func isLent(_ pid: pid_t) -> Bool { forPerson[pid] != nil }
    // One of them while it's theirs, Margin showing nothing of it: ⌘W, ⌘M and ⌘H there are its own.
    var personsBrowser: pid_t? {
        forPerson.keys.first { pid in isFront(pid) && !hosts.values.contains { $0.pid == pid } }
    }
    // The empty window a browser starts with closed again (HostBrowser.swift `dropsStart`): what's asked of it then has its own.
    // Its copy says nothing in that time, Margin's extension not in it: that window is the person's then.
    func startWindowGone(_ pid: pid_t, within: Double = 8) async {
        let t0 = sys.now()
        while !quitting, sys.processRuns(pid: pid), startWindows[pid] != nil {
            if sys.now() - t0 > within, startWindows[pid]?.isEmpty == false { startWindows[pid] = nil }
            await sys.sleep(0.05)
        }
    }
    func canCloseRestoredSafari(pid: pid_t) async -> Bool {
        guard !quitting, let app = launched[pid], app.bundleId == options.safariBundle, app.identifies(sys.app(pid: pid)),
              await sys.asking(pid: pid, window: 0) == false else { return false }
        return !quitting && app.identifies(sys.app(pid: pid))
    }

    // A window Safari's menu opens only so a profile's copy links: known as the one new since the press, kept under
    // Margin's base until its copy closes it.
    func hideWoken(bundleId: String, profile: String) {
        guard let app = runningSafari else { return }
        var w = woken.flatMap { $0.pid == app.pid ? $0 : nil } ?? Woken(pid: app.pid, known: [])
        w.known.formUnion((sys.serverWindows(pid: app.pid) ?? []).map(\.number))
        w.until = sys.now() + 10
        w.presses.append(profile)
        woken = w
    }
    func stopHidingWoken(bundleId: String) { countWoken(); woken?.presses = [] }
    func releaseWoken(bundleId: String) { countWoken(); if woken?.windows.isEmpty != false { woken = nil } }
    func wokenWindows(bundleId: String, profile: String) -> Int { countWoken(); return woken?.windows.filter { $0.profile == profile }.count ?? 0 }
    // Its window would come in front of the page of Safari's that's shown: once that one is away (its loader comes first).
    func pressAway(bundleId: String, _ press: () -> Bool) async -> Bool {
        let t0 = sys.now()
        while pageSeen, !quitting, sys.now() - t0 < 0.6 { await sys.sleep(0.008) }
        guard !quitting, !pageSeen, press() else { _ = woken?.presses.popLast(); return false }
        return true
    }
    private func countWoken() {
        guard var w = woken, !w.presses.isEmpty else { return }
        if sys.now() > w.until || !sys.processRuns(pid: w.pid) { w.presses = [] }
        var came = false
        for win in sys.serverWindows(pid: w.pid) ?? [] where !w.presses.isEmpty && win.layer == 0 && win.bounds.width >= 100 && win.bounds.height >= 100 && !w.known.contains(win.number)
            && !quickWindows.contains(win.number) && !hosts.values.contains(where: { $0.window == win.number }) {
            w.known.insert(win.number)
            w.windows.append((win.number, w.presses.removeFirst()))
            came = true
        }
        woken = w
        if came { restack?(); raiseShown(anyway: true) }
    }
    // As the profile's copy numbers them, each by its place: only one that's alone there.
    func wokenCopies(profile: String) -> [Int] {
        countWoken()
        guard let its = woken?.windows.filter({ $0.profile == profile }), !its.isEmpty, let listed = safariCopyWindows?(profile) else { return [] }
        return its.compactMap { w in
            guard let place = sys.bounds(window: w.number), case let there = listed.filter({ near($0.bounds, place) }), there.count == 1 else { return nil }
            return there[0].id
        }
    }
    // Closed by its own close button, found by its number: never another window of the profile's.
    // (A Safari that's hidden still, as it starts, lists none of its windows but the front one, so there's no button to press:
    // out of hiding first, where nothing of it can be seen. Else it's `left`, and tried again. It was counted as closed.)
    func closeWoken(bundleId: String, profile: String) async -> (closed: Int, left: Int) {
        countWoken()
        guard let w = woken else { return (0, 0) }
        let its = w.windows.filter { $0.profile == profile }.map(\.number)
        await aimAhead()
        if let run = safari, run.app.pid == w.pid, its.contains(where: { sys.orderedIn(window: $0) == false || unseenDockless(w.pid, $0) }), comesOut(run) { await out(run) }
        var closed = 0, left = 0
        for n in its {
            if !hosts.values.contains(where: { $0.window == n }), sys.bounds(window: n) != nil {
                let seen = sys.orderedIn(window: n) != false && !unseenDockless(w.pid, n)
                let took = await (safari?.ax ?? sys.accessibility()).close(pid: w.pid, window: n) == .success
                let t0 = sys.now()
                while seen || took, sys.orderedIn(window: n) == true, sys.now() - t0 < 1 { await sys.sleep(0.02) }
                guard sys.bounds(window: n) == nil || sys.orderedIn(window: n) != true && (seen || took) else { left += 1; continue }
            }
            closed += 1
            woken?.windows.removeAll { $0.number == n }
        }
        return (closed, left)
    }

    // A page's window found again among its copy's by its place, after the copy started again with new ids: the one there,
    // with no other page of its profile's there too.
    func copyWindowByPlace(_ id: HostID, profile: String) -> Int? {
        guard let h = hosts[id], h.isSafari, let place = sys.bounds(window: h.window), let listed = safariCopyWindows?(profile) else { return nil }
        let there = listed.filter { near($0.bounds, place) }
        guard there.count == 1, !hosts.values.contains(where: { $0 !== h && $0.target.copyWindow?.profile == h.target.copyWindow?.profile && $0.isSafari && near(sys.bounds(window: $0.window), place) }) else { return nil }
        h.copy = there[0].id
        return there[0].id
    }
}
