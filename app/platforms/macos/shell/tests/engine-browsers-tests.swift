// The engine with the browsers' windows (HostSafari.swift, HostBrowser.swift) on the stand-in's world (fake-host-world.swift),
// part of tests.swift's run: Safari started out of sight and without its toolbars, a page's window asked of its profile's
// copy, pages made ahead, a page's own popups, Safari's questions, the person's own Safari, its windows that are no page's,
// Safari gone, a small window for a link from another app, and Chrome's and Edge's pages.
import AppKit
import Foundation
import MarginCore

private let safari = FakeHostWorld.safari, here = FakeHostWorld.marginSpace, theirs = FakeHostWorld.desktop

private extension HostRig {
    var its: pid_t { world.pid(safari) } // the Safari that runs
    func times(_ call: String) -> Int { world.calls.filter { $0.hasPrefix(call) }.count }
    func waits(_ seconds: Double) { let world = world; run { await world.sleep(seconds) } } // (`pass` with no step at each frame: a long one)
    // Safari on with nothing picked, as Margin's launch starts it, and Margin's regular look going.
    func safariOn(_ seconds: Double = 1) {
        run { await self.engine.startBehind(bundleId: safari) }
        margin.soon()
        waits(seconds)
    }
    func shows(_ label: String, all names: [String]) { names.isEmpty ? shows(label) : names.count == 1 ? shows(label, names[0]) : shows(label, names[0], names[1]) }
    // A pick that's wanted for as long as this says.
    func picks(_ name: String, while wanted: @escaping () -> Bool) {
        let target = target(name)
        Task { _ = await engine.open(app: target, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: wanted) }
    }
    // The space in front has this profile: its next pages may be made before they're picked.
    func nextPages(_ profile: String?) {
        engine.pagesAhead = { [weak self] in self.flatMap { r in profile.map { ($0, FakeHostWorld.marginWindow, r.placement) } } }
    }
}

func engineBrowsersTests() {
    safariStarts()
    pageWindows()
    safariToolbars()
    pagesMadeAhead()
    pagesPopups()
    safariQuestions()
    ownSafari()
    nobodysWindows()
    safariEnds()
    smallWindows()
    chromiumPages()
    chromiumToolbar()
    chromiumFindField()
    splitLeft()
    marginQuits()
    foundHere()
}

// ---- what these found wrong as they were written, each put right since (2026-12-23) ----

private func foundHere() {
    // `outOfView` looks for Margin's window among what's on the screen, and until something had been picked the engine didn't
    // know which one that is: nothing was made ahead after Margin's start, though `pagesReady` meant to (its `aimed`).
    do {
        let r = HostRig(), w = r.world
        r.nextPages("Work")
        r.safariOn(5)
        check("found: Margin just started, Safari on, nothing picked yet: the space's next page is made", r.copy.asked == ["Work", "Work"] && w.hidden.isEmpty,
              "\(r.copy.asked), hidden \(w.hidden)")
    }
    // `isGone` took a page's window that isn't on the screen and isn't in its copy's list for a closed one. The copy answers
    // first and says its list a call of Safari's later (handlers.ts `newWindow`), and a Safari just started is hidden still
    // (macOS says it isn't, of one with no Dock icon): a list 20 ms after the answer lost its first page.
    do {
        let r = HostRig(), w = r.world, copy = r.copy
        var answered: [Int: Double] = [:]
        r.engine.requestSafariWindow = { p in let made = await copy.request(p); if let made { answered[made.id] = w.clock }; return made }
        r.engine.safariCopyWindows = { _ in copy.windowOf.compactMap { id, n in w.clock < answered[id, default: .infinity] + 0.05 ? nil : w.bounds(window: n).map { (id, $0) } } }
        r.open("page Work")
        r.shows("found: Safari's first page, its copy's list of windows 50 ms after its answer: shown", "page Work")
    }
    // `answered` brings Safari in front with its question, and `frontChanged` took that for Safari in front by itself (a page of
    // its is held, none is shown): Margin's again 5 ms later, and the keys that would answer it were Margin's.
    do {
        let r = HostRig(), w = r.world
        r.open("page")
        r.open("Notes")
        r.waits(1)
        w.asks(r.its)
        r.pick("page Work")
        r.waits(2)
        check("found: Safari asks something, a new page of its picked while an app is shown: its question has the keys", w.front == r.its && w.keys == w.questions[r.its]?.window,
              "\(r.order), \(r.front) in front, keys \(r.keys)")
        w.answers(r.its)
    }
}

// ---- Safari started ----

private func safariStarts() {
    // The windows it brings by itself (its first one, its last session's back) come before or while the page's does.
    for late in [0.25, 0.5, 0.6] {
        let r = HostRig(), w = r.world
        var hiddenThen: Bool?
        w.onLaunch = { hiddenThen = w.hidden.contains($0) }
        (w.launchWindows, w.windowTakes[safari]) = (3, late)
        r.open("page")
        r.waits(2)
        r.shows("safari: its last windows back \(late) s after its start: the page picked is what's seen", "page")
        check("safari: ...they stay under Margin's base", r.inView.dropFirst(2).filter { $0.hasPrefix("Safari") }.count == 3, r.order)
        guard late == 0.25 else { continue }
        check("safari: ...started hidden, its toolbars out and an empty first window, for this run alone", hiddenThen == true
              && w.lastArguments == r.engine.options.appArguments + FakeHostWorld.bareSafari + ["-NSConvolutionOverride1", "0.01", "-NewWindowBehavior", "1"] + SafariBare.startsPlain, "hidden \(String(describing: hiddenThen)), \(w.lastArguments)")
    }
    // A key held as it starts is read by Safari as its own (⌥ opens its last session): waited for, and said.
    do {
        let r = HostRig(), w = r.world
        var said: [String] = []
        r.engine.onKeysHeld = { id, _, keys in said.append("\(id.map(r.name) ?? "none") \(keys?.joined() ?? "let go")") }
        w.held = ["⌥"]
        let p = r.pick("page")
        r.waits(2)
        check("safari: a key held as it's to start: waited for, and said", r.times("launch") == 0 && said == ["page ⌥"], "\(w.calls) \(said)")
        w.held = []
        r.ends(p)
        r.shows("safari: ...let go: the page", "page")
        check("safari: ...said once each", said == ["page ⌥", "page let go"], "\(said)")
    }
}

// ---- a page's window ----

private func pageWindows() {
    // What can go wrong between a pick and its window: said on its row, its loader gone and the keys Margin's; and the next pick
    // of it, all well again, shows the page.
    let cases: [(what: String, breaks: (HostRig) -> Void, mends: (HostRig) -> Void, why: String, within: Double)] = [
        ("its copy never links", { r in r.engine.safariLinked = { _, _ in false } }, { $0.copy.wire($0.engine) }, "Safari's extension didn't link", 1),
        ("its copy's link goes as it's asked", { r in r.engine.requestSafariWindow = { _ in nil } }, { $0.copy.wire($0.engine) }, "Safari's extension wasn't asked for a window (no link)", 1),
        ("Safari makes no window", { $0.copy.makesWindow = false; $0.engine.options.windowWait = 2 }, { $0.copy.makesWindow = true }, "no new Safari window within 2 s", 3),
        ("Safari can't be started", { $0.world.fail = ["launch"] }, { $0.world.fail = [] }, "couldn't be started", 1),
    ]
    for c in cases {
        let r = HostRig()
        c.breaks(r)
        let step: HostStep = c.why == "couldn't be started" ? .launch : c.why.contains("link") ? .link : .window, got = r.open("page")
        check("page: \(c.what): said, in good time", got == .failed(step, c.why) && r.world.clock < c.within, "\(got) after \(r.world.clock) s")
        r.shows("page: ...nothing shown, the keys Margin's")
        check("page: ...its loader gone", r.loading.last == "" && r.loading.first == "page", "\(r.loading)")
        r.waits(1)
        c.mends(r)
        r.open("page")
        r.shows("page: ...all well again: shown at its next pick", "page")
    }
    // Margin's extension turned off in Safari, as macOS said it while its copy was waited for: that, so its card can.
    do {
        let r = HostRig()
        r.engine.safariLinked = { _, _ in false }
        r.engine.safariExtensionOff = { true }
        let got = r.open("page")
        check("page: Margin's extension turned off in Safari: said as that", got == .failed(.extensionOff, "Margin's extension is off in Safari"), "\(got)")
    }
    // A copy that links late (its first link in a new Safari took 5 s): the loader until then, then the page.
    do {
        let r = HostRig()
        r.copy.linksAfter = 5
        let p = r.pick("page")
        r.waits(4)
        check("page: its copy slow to link: its loader up, no window asked for yet", p.result == nil && r.loading == ["page"] && r.copy.asked.isEmpty, "\(r.loading) \(r.copy.asked)")
        r.ends(p)
        r.shows("page: ...linked: shown", "page")
    }
    // A window that came although it was given up: its copy is asked to close it, so none is left behind.
    do {
        let r = HostRig()
        r.copy.makesWindow = false
        r.engine.options.windowWait = 1
        r.open("page")
        check("page: a window that never came is closed by its copy should it come yet",
              r.copy.closed == [7914] && r.margin.events.contains { if case .releasedSafariWindow(nil, .main, 7914) = $0 { true } else { false } }, "\(r.copy.closed) \(r.told)")
    }
    // Two new windows for one ask (one of Safari's own came as well): the page's is where its copy says.
    do {
        let r = HostRig(), w = r.world
        r.safariOn()
        let p = r.pick("page")
        var other = 0
        w.after(0.2) { other = w.newWindow(of: r.its, CGRect(x: 400, y: 200, width: 900, height: 700)) }
        r.ends(p)
        r.shows("page: another window of Safari's came with it: the page's own is shown", "page")
        check("page: ...the other left as it is, under Margin's base",
              w.bounds(window: other) == CGRect(x: 400, y: 200, width: 900, height: 700) && r.window("page") == r.copy.windowOf[7914], "\(r.engine.r(w.bounds(window: other))) \(r.order)")
    }
    // Picked twice while it opens: one window.
    do {
        let r = HostRig(), first = r.pick("page")
        r.pass(0.5)
        r.open("page")
        r.shows("page: picked again while it opens: shown", "page")
        check("page: ...one window asked for", r.copy.asked.count == 1 && first.result == .failed(.superseded, "another item was picked"), "\(r.copy.asked) \(first.result as Any)")
    }
    // Another item picked before it's asked for: nothing is made for nobody. After: kept, there at its next pick.
    for (when, asked) in [(0.2, 0), (0.5, 1)] {
        let r = HostRig()
        let p = r.pick("page")
        r.pass(when)
        r.open("Notes")
        r.waits(2)
        r.shows("page: an app picked \(asked == 0 ? "before" : "after") its window was asked for: the app is shown", "Notes")
        check("page: ...\(asked == 0 ? "no window made" : "its window kept, under Margin's base")",
              r.copy.asked.count == asked && p.result == .failed(.superseded, "another item was picked"), "\(r.copy.asked) \(p.result as Any)")
        r.open("page")
        r.shows("page: ...and the page at its next pick", "page")
        check("page: ...one window in all", r.copy.asked.count == 1, "\(r.copy.asked)")
    }
    // Its row closed while it opens: its window goes as it comes.
    do {
        let r = HostRig()
        var wanted = true
        r.picks("page") { wanted }
        r.pass(0.5)
        wanted = false
        r.close("page")
        r.waits(3)
        r.shows("page: its row closed while it opens: nothing shown")
        check("page: ...the window that came is closed by its copy", r.copy.asked.count == 1 && !r.copy.isOpen(7914) && r.engine.hosts.isEmpty, "\(r.copy.closed) \(r.engine.hosts.keys)")
    }
    // All of Margin hidden while it opens: nothing of Safari's comes up alone, and the page is there as Margin is back.
    do {
        let r = HostRig(), p = r.pick("page")
        r.pass(0.2)
        r.margin.hide()
        r.waits(3)
        check("page: Margin hidden while it opens: nothing of it on the screen, no window asked for yet", r.inView.isEmpty && r.copy.asked.isEmpty && p.result == nil, "\(r.order) \(r.copy.asked)")
        r.margin.back()
        r.ends(p)
        r.waits(1)
        r.shows("page: ...Margin back: the page", "page")
    }
    // Its row closed while its copy can't close it (its link down): never seen again, and closed once the copy can.
    do {
        let r = HostRig()
        r.open("page")
        r.waits(1)
        let n = r.window("page")
        r.copy.closes = false
        r.close("page")
        r.waits(3)
        r.shows("page: its row closed, its copy not able to close it: not seen all the same")
        r.copy.closes = true
        r.waits(3)
        check("page: ...closed once its copy can", r.world.wins[n] == nil && Set(r.copy.closed) == [7914], "\(r.copy.closed) \(r.order)")
        let asked = r.copy.closed.count
        r.waits(10)
        check("page: ...and not asked for again", r.copy.closed.count == asked, "\(r.copy.closed)")
    }
    // Two profiles: one Safari, a window each; gone from and back to as apps are; one closed never brings the other in its place.
    do {
        let r = HostRig(), w = r.world
        r.open("page")
        r.open("page Work")
        r.shows("page: one of another profile", "page Work")
        check("page: ...a window of its own, in the same Safari", r.copy.asked == [nil, "Work"] && r.times("launch") == 1 && r.order.hasPrefix("page Work, Margin, "), "\(r.copy.asked) \(r.order)")
        r.waits(1)
        let loads = r.loading.count, did = r.during { r.open("page") }
        r.shows("page: ...back to the first profile's", "page")
        check("page: ...a switch as an app's: no loader, no window moved", r.loading.count == loads && !did.calls.contains { $0.hasPrefix("frame") }, "\(did.calls) \(r.loading)")
        r.waits(1)
        w.closeWindow(r.window("page"))
        r.waits(1)
        r.shows("page: one that closes itself: nothing shown, not the other profile's page")
        check("page: ...told", r.told.last == "window closed page" && r.engine.isHosted(r.id("page Work")), "\(r.told)")
        r.close("page Work")
        r.waits(2)
        check("page: the last one closed: Safari runs on", w.processRuns(pid: r.its) && r.times("terminate") == 0, "\(w.calls.suffix(4))")
        r.open("page")
        r.shows("page: ...the next page opens in it", "page")
        check("page: ...no Safari started anew", r.times("launch") == 1)
    }
}

// ---- Safari's toolbar for a moment (`overToolbar`) ----

private func toolbarForAMoment() {
    // What's pressed there opens over the page: the toolbar is in, drawn over, until that has closed.
    let cases: [(what: String, press: Bool, opens: Bool, noLent: Bool, answer: Bool?)] = [
        ("an extension with a popover", true, true, false, true),
        ("a button that only does something", true, false, false, true),
        ("no such button", false, false, false, false),
        ("a Safari with every layout's toolbar hidden", true, true, true, nil),
    ]
    for c in cases {
        let r = HostRig(), w = r.world
        r.open("page")
        r.waits(1)
        let n = r.window("page"), was = r.frame("page"), top = r.engine.titleInView(n)
        w.noLent = c.noLent
        var held: [String] = []
        r.engine.holdPage = { _, _, on in held.append("\(on.map(String.init) ?? "drawn") \(w.toolbars.contains(n))"); return true }
        var answer: Bool??, popover: Int?, during: (toolbar: Bool, top: CGFloat?) = (false, nil), drawnBefore: CGFloat?
        w.onCall = { if $0 == "toolbars in" { drawnBefore = r.engine.titleInView(n) } }
        Task {
            answer = .some(await r.engine.overToolbar(n) {
                during = (w.toolbars.contains(n), r.engine.titleInView(n))
                if c.opens { popover = w.attach(.popover, to: n, CGRect(x: 700, y: 60, width: 300, height: 400)) }
                return c.press
            })
        }
        r.waits(c.noLent ? 1.5 : 0.5)
        check("toolbar for a moment: \(c.what): \(c.answer.map { $0 ? "pressed" : "not there" } ?? "none came")", answer == .some(c.answer), "\(String(describing: answer))")
        check("toolbar for a moment: \(c.what): drawn over before it's there", (drawnBefore ?? 0) > (top ?? 0), "\(drawnBefore ?? 0)")
        if c.answer != nil { check("...pressed once it's there, all of it drawn over", during.toolbar && during.top == 85, "\(during)") }
        if c.opens, !c.noLent {
            r.waits(5)
            check("toolbar for a moment: ...there as long as what it opened is", w.toolbars.contains(n) && r.times("toolbars out") == 0)
            if let popover {
                check("toolbar for a moment: ...open to it over the toolbar, its arrow and shadow left out", r.engine.hungOver == HostHung(rect: CGRect(x: 713, y: 73, width: 274, height: 374), radius: 18), "\(String(describing: r.engine.hungOver))")
                w.wins[popover]?.alpha = 0.7
                r.waits(0.05)
                check("toolbar for a moment: ...shut as it fades, the toolbar still there", r.engine.hungOver == nil && w.toolbars.contains(n))
                w.closeWindow(popover)
            }
        }
        r.waits(2)
        check("toolbar for a moment: ...then out again, the page as it was", !w.toolbars.contains(n) && r.times("toolbars out") == 1 && r.engine.titleInView(n) == top && r.frame("page") == was,
              "\(w.toolbars) \(r.at("page")) \(String(describing: r.engine.titleInView(n)))")
        r.shows("toolbar for a moment: ...the page shown", "page")
        check("toolbar for a moment: \(c.what): what's on the page held before it comes, and before it goes", held == (c.noLent ? ["true false"] : ["true false", "false true"]), "\(held)")
    }
    // A press in Margin beside the panel closes it: the toolbar out, the page where it was. Later ones do nothing.
    do {
        let r = HostRig(), w = r.world
        r.open("page")
        r.waits(1)
        let n = r.window("page"), was = r.frame("page")
        Task { _ = await r.engine.overToolbar(n) { w.attach(.popover, to: n, CGRect(x: 700, y: 60, width: 300, height: 400)); return true } }
        r.waits(1)
        check("toolbar for a moment: the panel open, before the press beside it", w.toolbars.contains(n) && r.engine.hungOver != nil)
        r.engine.shutToolbar()
        r.waits(0.5)
        check("toolbar for a moment: a press beside the panel: the toolbar out, the page back", !w.toolbars.contains(n) && r.engine.hungOver == nil && r.frame("page") == was, "\(String(describing: r.frame("page"))) \(String(describing: was))")
        r.engine.shutToolbar()
        r.waits(0.5)
        check("toolbar for a moment: ...once only", r.times("toolbars out") == 1)
    }
    // Safari's own warning over a page: only a page shown is looked at.
    do {
        let r = HostRig(), w = r.world
        r.open("Notes")
        r.open("page")
        r.waits(1)
        w.warned = [r.window("page")]
        func warns(_ id: String) -> Bool? { var said: Bool?; Task { said = await r.engine.warns(r.target(id).id) }; r.waits(0.1); return said }
        check("a warning of Safari's own: over the page shown", warns("page") == true)
        r.open("Notes")
        r.waits(1)
        check("a warning of Safari's own: not looked for behind an app, nor in one", warns("page") == false && warns("Notes") == false)
    }
    // Something else picked with it open: that comes as ever, and the toolbar goes at once.
    do {
        let r = HostRig(), w = r.world
        r.open("Notes")
        r.open("page")
        r.waits(1)
        let n = r.window("page")
        Task { _ = await r.engine.overToolbar(n) { _ = w.attach(.popover, to: n, CGRect(x: 700, y: 60, width: 300, height: 400)); return true } }
        r.waits(1)
        r.open("Notes")
        r.waits(1)
        r.shows("toolbar for a moment: an app picked meanwhile", "Notes")
        check("toolbar for a moment: ...out at once", !w.toolbars.contains(n) && r.times("toolbars out") == 1)
        r.open("page")
        r.shows("toolbar for a moment: ...the page back as it was", "page")
        check("toolbar for a moment: ...a new page meanwhile isn't held up", { r.open("page Work"); return r.inView.first == "page Work" }(), "\(r.order)")
    }
}

// ---- Safari's toolbars ----

private func safariToolbars() {
    toolbarForAMoment()
    // It can leave them at first (its menus not up yet), or for good: tried again, and the page shown in any case.
    let cases: [(what: String, breaks: (FakeHostWorld) -> Void, stays: Bool)] = [
        ("once", { $0.keepToolbars = 1 }, false),
        ("whatever is tried", { $0.keepToolbars = 99 }, true),
        ("its menu refused", { $0.fail = ["rebuild"] }, true),
    ]
    for (what, breaks, stays) in cases {
        let r = HostRig()
        breaks(r.world)
        r.open("page")
        r.shows("toolbar: kept by Safari \(what): the page is shown, in its place", "page")
        check("toolbar: ...\(stays ? "with it, above its place" : "without it")", r.world.toolbars.contains(r.window("page")) == stays && r.world.clock < 5, "\(r.at("page")) after \(r.world.clock) s")
    }
    // Back in a page that's shown. Making them again moves every window of Safari's: not while a page is seen, nor under its
    // sheet. As soon as it's out of sight, and then it's back without.
    do {
        let r = HostRig(), w = r.world
        w.onCall = { if $0.hasPrefix("focus page"), let n = Int($0.dropFirst(11)) { w.toolbars.insert(n) } }
        r.open("page")
        r.waits(1)
        let n = r.window("page"), made = r.times("rebuild")
        check("toolbar: back in a page as it's first shown (the test's own)", w.toolbars.contains(n))
        w.asks(r.its, over: n)
        r.waits(20)
        check("toolbar: ...left while the page is seen, a sheet over it", r.times("rebuild") == made && r.inView.count > 2 && r.inView[1] == "page" && r.inView[2] == "Margin",
              "\(r.order) \(r.times("rebuild"))")
        w.answers(r.its)
        r.open("Notes")
        r.waits(4)
        r.shows("toolbar: ...an app picked", "Notes")
        check("toolbar: ...out of the page meanwhile, in one go", !w.toolbars.contains(n) && r.times("rebuild") == made + 1, "\(r.times("rebuild") - made)")
        r.open("page")
        r.shows("toolbar: ...the page back without it", "page")
    }
}

// ---- pages made before they're picked ----

private func pagesMadeAhead() {
    do {
        let r = HostRig(), w = r.world
        r.nextPages("Work")
        r.open("Notes")
        r.safariOn(5)
        let made = r.copy.windowOf.values.sorted()
        r.shows("ahead: an app shown, Safari on: nothing else seen", "Notes")
        check("ahead: ...a window made for the space's next page, and one for a page beside it", r.copy.asked == ["Work", "Work"] && r.copy.roles == [.main, .pane(1)],
              "\(r.copy.asked) \(r.copy.roles)")
        check("ahead: ...without toolbars, in one go", made.count == 2 && w.toolbars.isDisjoint(with: made) && r.times("rebuild") == 1, "\(w.toolbars) \(r.times("rebuild"))")
        let loads = r.loading.count, t0 = w.clock
        r.open("page Work")
        r.shows("ahead: the page picked", "page Work")
        check("ahead: ...at once, as a switch: no loader, no window asked for", r.loading.count == loads && r.copy.asked.count == 2 && w.clock - t0 - HostRig.moment < 0.1,
              "\(w.clock - t0) \(r.loading)")
        r.waits(1)
        r.split(["page Work", "page Work#pane1"], focused: "page Work#pane1")
        r.shows("ahead: ...and one put beside it", "page Work#pane1", "page Work")
        check("ahead: ...the same", r.copy.asked.count == 2 && r.loading.count == loads, "\(r.copy.asked) \(r.loading)")
        let pid = r.its
        r.quit()
        check("ahead: Margin quits: both closed by their copy, then Safari quits", Set(r.copy.closed) == [7914, 7915] && !w.processRuns(pid: pid), "\(r.copy.closed) \(w.calls.suffix(4))")
    }
    // One that came as the toolbars were being taken out: its own went too, and nobody was told (the page before gone, bare ground
    // and loaders over it all as the first split since the start was made, 2026-12-29). One that has its toolbar still: out first.
    for has in [false, true] {
        let r = HostRig(), w = r.world
        r.nextPages("Work")
        r.open("Notes")
        r.safariOn(5)
        r.open("page Work")
        r.waits(1)
        guard let second = r.engine.hosts[r.id("page Work#pane1")] else { check("ahead: the one beside it is there", false, "\(r.order)"); continue }
        second.bare = false
        if has { w.toolbars.insert(second.window) }
        let loads = r.loading.count, rebuilt = r.times("rebuild")
        r.split(["page Work", "page Work#pane1"], focused: "page Work#pane1")
        r.shows("ahead: not known to have no toolbar\(has ? ", with one still" : ""): beside the page", "page Work#pane1", "page Work")
        check("ahead: ...\(has ? "its toolbar out first, behind its loader" : "at once, nothing covered for it")", (r.loading.count == loads) == !has && r.times("rebuild") == rebuilt + (has ? 1 : 0)
              && w.toolbars.isEmpty && second.bare, "\(r.loading) \(r.times("rebuild")) \(w.toolbars)")
    }
    // One gone before it's picked (the person closed it from Safari's Window menu, or its copy started anew): made anew then.
    do {
        let r = HostRig()
        r.nextPages("Work")
        r.open("Notes")
        r.safariOn(5)
        r.nextPages(nil)
        r.world.closeWindow(r.window("page Work"))
        r.open("page Work")
        r.shows("ahead: one that went before it was picked: another in its place", "page Work")
    }
    // Never where it would be seen as it comes in, nor in the way.
    let away: [(what: String, (HostRig) -> Void, (HostRig) -> Void)] = [
        ("a small app is shown, the page round it", { $0.open("Calculator") }, { $0.open("Notes") }),
        ("another app's window is in front", { r in r.world.comesFront(r.world.start("test.Mail", in: here)) }, { r in r.clicks("Notes") }),
        ("the person is on another Desktop", { r in r.world.start("test.Mail"); r.world.personSwipes(to: theirs) }, { $0.world.personSwipes(to: here) }),
    ]
    for (what, goes, back) in away {
        let r = HostRig()
        r.open("Notes")
        goes(r)
        r.waits(1)
        r.nextPages("Work")
        r.safariOn(6)
        check("ahead: \(what): nothing made", r.copy.asked.isEmpty, "\(r.copy.asked) \(r.order)")
        back(r)
        r.waits(6)
        check("ahead: ...and then it is", r.copy.asked == ["Work", "Work"], "\(r.copy.asked) \(r.order)")
    }
}

// ---- a page's own windows, and Safari's questions ----

private func pagesPopups() {
    // A sign-in window a page opened: over that page and gone with it, never over an app or another page.
    do {
        let r = HostRig(), w = r.world
        r.open("page")
        r.waits(1)
        let popup = w.newWindow(of: r.its, CGRect(x: 700, y: 300, width: 500, height: 600))
        r.waits(1)
        check("popup: a window a page opened: over it, with the keys", Array(r.inView.prefix(3)) == ["Safari 3", "page", "Margin"] && w.keys == popup, "\(r.order), keys \(r.keys)")
        for other in ["Notes", "page Work"] {
            r.open(other)
            r.waits(1)
            r.shows("popup: \(other == "Notes" ? "an app" : "another profile's page") picked: the popup is gone with its page", other)
            r.open("page")
            r.waits(1)
            check("popup: ...back with it", Array(r.inView.prefix(3)) == ["Safari 3", "page", "Margin"], r.order)
        }
        w.personCloses(popup)
        r.waits(1)
        r.shows("popup: ...closed: its page has the keys again", "page")
    }
    // Two items share a profile's window, a tab each: the popup is the one's that opened it.
    do {
        let r = HostRig(), w = r.world
        var item = "bank", asked: Set<String> = [], closed: Set<String> = []
        r.engine.itemIn = { _ in item }
        r.engine.askedFor = { asked }
        r.engine.itemOpen = { !closed.contains($0) }
        r.open("page")
        r.waits(1)
        w.newWindow(of: r.its, CGRect(x: 700, y: 300, width: 500, height: 600))
        r.waits(1)
        func picks(_ next: String) { asked = [next]; r.engine.itemsChanged(); r.open("page"); (item, asked) = (next, []); r.engine.itemsChanged(); r.waits(1) }
        picks("news")
        r.shows("popup: another item of the same window picked: the popup isn't over that one", "page")
        picks("bank")
        check("popup: ...back over its own item's page", Array(r.inView.prefix(3)) == ["Safari 3", "page", "Margin"], r.order)
        closed = ["bank"]
        picks("news")
        check("popup: ...its item closed: over that window's next page, not lost where nobody sees it", Array(r.inView.prefix(3)) == ["Safari 3", "page", "Margin"], r.order)
    }
}

private func safariQuestions() {
    func asksAtStart() -> HostRig { let r = HostRig(), w = r.world; w.onLaunch = { if w.apps[$0]?.bundle == safari { w.asks($0) } }; return r }
    // Safari asks something as it starts: in front with it until it's answered, then the page.
    do {
        let r = asksAtStart(), w = r.world, p = r.pick("page")
        r.waits(5)
        check("question: asked as Safari starts: Safari is in front with it", r.front == "Safari" && w.questions[r.its].map { w.order().first == $0.window } == true && p.result == nil
              && r.loading == ["page"], "\(r.order), \(r.front) in front, \(p.result as Any)")
        w.answers(r.its)
        r.ends(p)
        r.shows("question: ...answered: the page", "page")
    }
    // One nobody can answer (Accessibility knows it, no window of it is on the screen): said on the page's row, at once, and
    // its next pick asks again.
    do {
        let r = asksAtStart(), w = r.world, before = w.onLaunch
        w.onLaunch = { before?($0); if let q = w.questions[$0] { w.wins[q.window]?.alpha = 0 } }
        let got = r.open("page")
        check("question: one that isn't on the screen: said on the page's row, not waited for",
              got == .failed(.safariQuestion, "Safari needs an answer. Open Safari to respond, then try again.") && w.clock < 3 && r.loading.last == "",
              "\(got) after \(w.clock) s \(r.loading)")
        w.answers(r.its)
        r.open("page")
        r.shows("question: ...over: its next pick shows it", "page")
    }
    // One that comes later (a page asks for the microphone, a download), as another profile's page is picked: answered first.
    do {
        let r = HostRig(), w = r.world
        r.open("page")
        r.waits(1)
        w.asks(r.its)
        let p = r.pick("page Work")
        r.waits(2)
        check("question: up as another profile's page is picked: Safari in front with it",
              w.front == r.its && w.questions[r.its].map { w.order().first == $0.window } == true && r.copy.asked.count == 1, "\(r.order), \(r.front) in front")
        w.answers(r.its)
        r.ends(p)
        r.shows("question: ...answered: that page", "page Work")
    }
    // A question while nothing of Safari's was picked is the person's to find: a page made ahead never brings Safari in front.
    do {
        let r = asksAtStart()
        r.nextPages("Work")
        r.open("Notes")
        r.safariOn(20)
        check("question: asked while an app is shown: the app keeps the front and the keys, no page is made",
              r.front == "Notes" && r.keys == "Notes" && r.engine.shown == r.id("Notes") && r.copy.asked.isEmpty, "\(r.order), keys \(r.keys), \(r.copy.asked)")
    }
}

// ---- the person's own Safari, open already ----

private func ownSafari() {
    // Left as it is (its page's card says so, margin-core session/outside.rs): also as Margin quits.
    do {
        let r = HostRig(), w = r.world, p = w.start(safari, windows: 2), before = w.windows(of: p).map { w.wins[$0]?.frame }
        let got = r.open("page")
        check("own Safari: open already: said on the page's row", got == .failed(.outside, "com.apple.Safari is already open outside Margin. Its windows were left in place."), "\(got)")
        r.shows("own Safari: ...nothing shown, the keys Margin's")
        r.waits(5)
        r.quit()
        check("own Safari: ...left alone, as Margin quits too", w.processRuns(pid: p) && w.windows(of: p).map { w.wins[$0]?.frame } == before
              && w.windows(of: p).allSatisfy { w.wins[$0]?.spaces == [theirs] } && !w.calls.contains { $0.contains("\(p)") }, "\(w.calls)")
    }
    // Quit, as the person had Margin ask it, or by themselves: the page then opens in one of Margin's.
    do {
        let r = HostRig(), w = r.world, p = w.start(safari)
        r.open("page")
        check("own Safari: read as theirs", r.engine.safariRun() == HostSafariRun(pid: p, hosting: false, hosted: false))
        w.quitNow(p)
        r.open("page")
        check("own Safari: gone: Margin's own started", r.its != p && r.engine.safariRun().map { $0.pid == r.its && $0.hosting } == true, "\(w.calls)")
        r.shows("own Safari: ...the page in it", "page")
        check("own Safari: ...without its toolbar", !w.toolbars.contains(r.window("page")))
    }
    // Margin's own in front for the person (its Extensions settings, from a page's card), until they're back in Margin.
    do {
        let r = HostRig(), w = r.world
        r.safariOn()
        // (Whether Margin has the window keys there: ShellHostedGlue `updateHostedKeys`.)
        func margins() -> Bool {
            ShortcutSet.guardsAppKeys(quitting: false, frontPid: r.its, ownPid: FakeHostWorld.own, hostedPids: r.engine.pids, personsPid: r.engine.personsBrowser, marginWindowOpen: true, marginOnCurrentSpace: true)
        }
        let before = margins()
        _ = r.run { Task { await r.engine.safariForPerson() }; await w.sleep(1) }
        check("own Safari: Margin's shown to the person: in front, to be used", r.front == "Safari", "\(r.front) \(w.calls.suffix(4))")
        check("own Safari: ...⌘W, ⌘M and ⌘H its own there, nothing of it being shown in Margin", before && !margins(), "\(before) \(margins())")
        w.personTabs(to: FakeHostWorld.own)
        r.waits(3)
        check("own Safari: ...Margin's again once they're back", margins(), "\(r.front)")
    }
    // The window opened for them (its Extensions settings): that one in front, Safari another app meanwhile, whose windows Margin's
    // stay under (taken for one of Margin's own, it was put behind Margin as it came, 2026-12-31).
    for page in [false, true] {
        let r = HostRig(), w = r.world, on = page ? ", a page of its shown" : ""
        if page { r.open("page") } else { r.safariOn() }
        var turns: [pid_t?] = [], settings = 0
        r.engine.personsTurn = { [weak r] in turns.append(r?.engine.forPerson.keys.first) }
        _ = r.run { Task { _ = await r.engine.safariForPerson { settings = w.newWindow(of: r.its, CGRect(x: 300, y: 200, width: 836, height: 600), in: here) } }; await w.sleep(1.5) }
        check("own Safari: its settings opened for the person\(on): that window in front, Safari not Margin's", settings != 0 && w.order().first { $0 != FakeHostWorld.marginPanel } == settings && r.front == "Safari" && r.engine.isLent(r.its) && turns == [r.its],
              "\(settings) \(w.order()) \(r.front) \(turns)")
        // Closed: back in Margin by itself.
        w.personCloses(settings)
        r.waits(2)
        check("own Safari: ...closed: Margin in front again\(on), Safari its own", (page ? r.front == "Safari" : r.front == "Margin") && !r.engine.isLent(r.its) && turns.count == 2 && turns[1] == nil, "\(r.front) \(turns)")
    }
    // The first time that window takes a second to come: its pages stay under Margin all the while, and after (they came over
    // Margin's own page as the whole app was asked for, and stayed there, 2026-12-31).
    do {
        let r = HostRig(), w = r.world
        r.open("page")
        r.run { await r.engine.leave(desk: 0); await w.sleep(0.5) }
        let pages = Set(w.windows(of: r.its))
        var settings = 0, over = 0
        func looks() { let o = w.order(), base = o.firstIndex(of: FakeHostWorld.marginWindow) ?? 0; if o[..<base].contains(where: pages.contains) { over += 1 } }
        _ = r.run {
            Task { _ = await r.engine.safariForPerson { Task { await w.sleep(1.2); settings = w.newWindow(of: r.its, CGRect(x: 300, y: 200, width: 836, height: 600), in: here) } } }
            for _ in 0..<50 { await w.sleep(0.05); looks() }
        }
        check("own Safari: its settings a second late: in front as they come, none of its pages over Margin's own", !pages.isEmpty && settings != 0 && r.front == "Safari" && over == 0
              && w.order().first { $0 != FakeHostWorld.marginPanel } == settings, "\(pages) \(settings) \(w.order()) \(r.front) \(over)")
        w.personCloses(settings)
        r.waits(2)
        looks()
        check("own Safari: ...closed: Margin in front, its pages under it", r.front == "Margin" && over == 0, "\(r.front) \(w.order()) \(over)")
    }
    do {
        let r = HostRig()
        var opened = false
        let its = r.run { await r.engine.safariForPerson { opened = true } }
        check("own Safari: none of Margin's runs: left to macOS", its == false && !opened)
    }
    // A step of Set Up done in another app, that one the active app still: Margin in front again by itself, with none of its pages;
    // with a page shown, or as it quits, it isn't (2026-12-31).
    do {
        let r = HostRig(), w = r.world
        let pid = w.personOpens("test.Other")
        r.waits(1)
        let before = w.front == pid
        let back = r.engine.comesBack(FakeHostWorld.marginWindow)
        check("a step done in another app: Margin in front again", before && back && r.front == "Margin", "\(before) \(back) \(r.front)")
        let other = w.personOpens("test.Other")
        r.waits(1)
        let all = w.front == other && r.engine.comesBack(FakeHostWorld.marginWindow, all: true)
        check("a step done in another app: ...with all its windows, where the one wasn't enough", all && r.front == "Margin", r.front)
        r.open("page")
        check("a step done in another app: a page shown: left to the usual way", !r.engine.comesBack(FakeHostWorld.marginWindow) && r.front == "Safari", r.front)
    }
}

// ---- its windows that are no page's ----

private func nobodysWindows() {
    // Whose restored windows Margin may close as Safari starts: only its own Safari's, and none while that asks something.
    do {
        let r = HostRig(), w = r.world
        r.safariOn()
        check("restored: Margin's Safari: its last windows may be closed", r.run { await r.engine.canCloseRestoredSafari(pid: r.its) } == true)
        w.asks(r.its)
        check("restored: ...not while it asks something", r.run { await r.engine.canCloseRestoredSafari(pid: r.its) } == false)
        let other = HostRig(), p = other.world.start(safari)
        check("restored: never the person's own", other.run { await other.engine.canCloseRestoredSafari(pid: p) } == false)
    }
    // ...closed as their profile links, by the session (SafariWaker.swift; joined: hosted-tests.swift `HostedRig`): Safari would
    // bring them back each time. The page picked is Margin's own window, and stays.
    do {
        let root = tempFolder("restored-windows")
        defer { try? FileManager.default.removeItem(at: root) }
        let library = Library.open(dataRoot: root, background: false), links = FakeHostedLinks(), r = HostedRig(library, links: links), w = r.w
        var back: [Int: Int] = [:] // by their copy's ids
        w.windowless.remove(safari)
        w.launchWindows = 2
        w.onStartedWindow = { n in
            back[5 + back.count] = n
            guard back.count == 2 else { return } // (their copy links once they're there)
            (links.restored["s-default"], links.windowsOf["s-default"], links.profiles) = ([5, 6], [5, 6], ["s-default"])
        }
        let closes = links.onCloseWindow
        links.onCloseWindow = { id in
            guard let n = back.removeValue(forKey: id) else { closes?(id); return }
            w.closeWindow(n)
            links.windowsOf["s-default"]?.removeAll { $0 == id }
        }
        _ = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
        r.run { _ = library.perform("newTab", ["windowId": 1, "url": "https://a.example/"]) }
        r.pass(2)
        let page = HostTarget.safariWindow("s-default").id, n = r.engine.window(of: page) ?? 0
        check("restored: its last session's windows closed as their profile links, the page picked shown",
              back.isEmpty && links.asked.filter { $0.type == "closeWindow" }.count == 2 && r.seen == [n] && r.rests(page) && w.keys == n, "\(back) \(links.asked.map(\.type)) \(w.seen)")
    }
    // The window Safari's menu opens so that a profile's copy links: never seen, never taken for a page or its popup, and
    // closed once that copy has made Margin's own.
    do {
        let r = HostRig(), w = r.world
        r.open("Notes")
        r.safariOn(3)
        r.engine.hideWoken(bundleId: safari, profile: "Work")
        let woken = w.newWindow(of: r.its)
        r.waits(1)
        r.shows("woken: a window opened only so its profile links: not seen", "Notes")
        check("woken: ...known as that profile's", r.engine.wokenWindows(bundleId: safari, profile: "Work") == 1 && r.engine.wokenWindows(bundleId: safari, profile: "Home") == 0)
        r.open("page Work")
        r.shows("woken: ...the page picked is Margin's own window", "page Work")
        check("woken: ...not that one", r.window("page Work") != woken && r.engine.safari?.popups.isEmpty == true, "\(r.window("page Work")) \(r.engine.safari?.popups ?? [:])")
        let closed = r.run { await r.engine.closeWoken(bundleId: safari, profile: "Work") }
        r.pass(0.5)
        check("woken: ...closed, and nothing else of Safari's", closed?.closed == 1 && closed?.left == 0 && w.wins[woken] == nil && w.windows(of: r.its).count == 2,
              "\(String(describing: closed)) \(r.order)")
        r.shows("woken: ...the page still there with its keys", "page Work")
    }
    // The menu isn't pressed over a page that's seen: that window would come in front of it.
    do {
        let r = HostRig()
        r.open("page")
        var pressed = 0
        let seen = r.run { await r.engine.pressAway(bundleId: safari) { pressed += 1; return true } }
        r.open("Notes")
        let away = r.run { await r.engine.pressAway(bundleId: safari) { pressed += 1; return true } }
        check("woken: not opened over a page that's seen, but once an app is", seen == false && away == true && pressed == 1, "\(String(describing: seen)) \(String(describing: away)) \(pressed)")
    }
    // The copy started again (an update, its settings) and numbers its windows anew: a page's is found by its place, unless
    // another lies there too, and is closed by its new number.
    do {
        let r = HostRig(), w = r.world
        var anew = 0
        r.engine.safariCopyWindows = { [copy = r.copy] _ in copy.windowOf.compactMap { id, n in w.bounds(window: n).map { (id + anew, $0) } } }
        r.engine.closeSafariWindow = { [copy = r.copy] _, id in await copy.close(id - anew) }
        r.open("page Work")
        r.waits(1)
        anew = 100
        check("copy anew: its page's window found by its place", r.engine.copyWindowByPlace(r.id("page Work"), profile: "Work") == 8014)
        r.open("page Work#card")
        check("copy anew: ...not with another page of its right there", r.engine.copyWindowByPlace(r.id("page Work"), profile: "Work") == nil, "\(r.at("page Work")) \(r.at("page Work#card"))")
        r.open("page Work")
        r.close("page Work")
        r.waits(1)
        check("copy anew: ...and closed by its new number", r.copy.closed == [7914], "\(r.copy.closed)")
    }
    // One its copy can't close, its number lost: by its own button after the last ask, never one that's held.
    do {
        let r = HostRig()
        r.open("page Work")
        r.open("Notes")
        r.waits(1)
        let n = r.window("page Work")
        r.copy.closes = false
        r.close("page Work")
        r.waits(6)
        let kept = r.world.wins[n] != nil
        r.waits(12)
        check("copy lost: a page's window it can't close goes by its own button in the end", kept && r.world.wins[n] == nil && r.world.calls.contains("close \(n)") && !r.engine.hasLeftSafariWindows, "\(kept) \(r.copy.closed)")
        r.shows("copy lost: ...what's shown stays", "Notes")
    }
    // Margin hidden and shown again since, over an app: Safari stays hidden a while then, though macOS says it isn't, and a page
    // whose old number the new list lacks was taken for one the person closed.
    for over in [["Notes"], ["Calculator"], ["Notes", "Mail"]] {
        let r = HostRig(), what = over.joined(separator: " and ")
        var anew = 0
        r.engine.safariCopyWindows = { [copy = r.copy, w = r.world] _ in copy.windowOf.compactMap { id, n in w.bounds(window: n).map { (id + anew, $0) } } }
        r.engine.safariCopyLink = { _ in "run \(anew)" }
        r.open("page Work")
        r.waits(3)
        if over.count == 1 { r.open(over[0]) } else { r.split(over) }
        r.waits(2)
        anew = 100
        let told = r.told.count
        r.margin.hide()
        r.waits(1)
        r.margin.back()
        r.waits(6)
        check("copy anew: hidden and shown again over \(what): its page still held", r.host("page Work") != nil && !r.told.dropFirst(told).contains { $0.contains("closed") }, "\(r.told.dropFirst(told))")
        r.open("page Work")
        r.shows("copy anew: ...and seen as it's picked", "page Work")
        // (Its new number found in the new list: from there it's told by that one again, closed and listed by macOS a while yet.)
        _ = r.engine.copyWindowByPlace(r.id("page Work"), profile: "Work")
        r.waits(3)
        r.world.wins[r.window("page Work")]?.out = true
        r.copy.windowOf[7914] = nil
        r.waits(4)
        check("copy anew: ...closed after that: its row rests", r.host("page Work") == nil && r.told.contains("window closed page Work"), "\(r.told.suffix(3))")
    }
}

// ---- Safari gone: quit by its own menu, or crashed ----

private func safariEnds() {
    let cases: [(what: String, opens: (HostRig) -> Void, left: [String])] = [
        ("its page shown", { $0.open("page") }, []),
        ("its page out of sight", { $0.open("page"); $0.open("Notes") }, ["Notes"]),
        ("its page beside an app", { $0.split(["page", "Notes"]) }, ["Notes"]),
        ("a popup over its page", { r in r.open("page"); r.waits(1); r.world.newWindow(of: r.its, CGRect(x: 700, y: 300, width: 500, height: 600)); r.waits(1) }, []),
        ("two profiles' pages side by side", { $0.split(["page", "page Work"], focused: "page Work") }, []),
    ]
    for c in cases {
        let r = HostRig(), w = r.world
        var bare: [Bool] = [], repaired: [Bool] = []
        r.engine.onBare = { bare.append($0) }
        r.engine.options.safariBareRepair = { _, final in MainActor.assumeIsolated { repaired.append(final) }; return [] }
        c.opens(r)
        r.waits(2)
        let started = r.times("launch \(safari)")
        w.personQuits(r.its)
        r.waits(1)
        r.shows("Safari gone, \(c.what): \(c.left.isEmpty ? "nothing shown, the keys Margin's" : "the app stays, with the keys")", all: c.left)
        check("Safari gone: ...told of its pages alone", r.told.contains("quit page") && !r.told.contains("quit Notes") && !r.engine.hosts.values.contains { $0.isSafari }, "\(r.told)")
        check("Safari gone: ...its toolbars given back to the person", bare == [true, false] && repaired.last == true, "\(bare) \(repaired)")
        r.open("page")
        r.shows("Safari gone: ...started anew at the next pick", "page")
        check("Safari gone: ...one start each time", started == 1 && r.times("launch \(safari)") == 2, "\(started) \(r.times("launch \(safari)"))")
    }
    // Gone while a page's window is on its way: said at once, its next pick starts it anew.
    do {
        let r = HostRig(), p = r.pick("page")
        r.pass(0.55)
        r.world.personQuits(r.its)
        let t0 = r.world.clock
        r.ends(p)
        check("Safari gone, its page on the way: said soon, not after the whole wait, and as that: never that it didn't answer",
              p.result == .failed(.ended, "quit while it was starting") && r.world.clock - t0 < 1 && r.loading.last == "", "\(p.result as Any) after \(r.world.clock - t0) s")
        r.open("page")
        r.shows("Safari gone: ...there at its next pick", "page")
    }
}

// ---- a small window for a link from another app ----

private extension HostRig {
    // A link clicked in another app: the session has Safari open a small window for it where the person is (`quickPending`),
    // which is known as it's there (`quickWindows`), and brought in front.
    func linkClicked(after seconds: Double = 0.4) -> Int {
        engine.quickPending = 1
        pass(seconds)
        let small = world.newWindow(of: its, CGRect(x: 420, y: 160, width: 880, height: 700))
        let pid = its, ax = world.accessibility()
        _ = world.becomesFront(pid: pid, window: small)
        run { _ = await ax.raise(pid: pid, window: small, allowed: { true }) }
        pass(0.3)
        engine.quickWindows = [small]
        engine.quickPending = 0
        pass(0.3)
        return small
    }
    func smallCloses(_ small: Int, from: pid_t) {
        world.closeWindow(small)
        pass(0.2)
        engine.quickWindows = []
        engine.givesFront(to: from)
        pass(0.5)
    }
}

private func smallWindows() {
    // The person is in Mail on their own Desktop, Margin on its own with a page, an app, or a split with a page shown.
    let cases: [(what: String, opens: (HostRig) -> Void, shown: [String])] = [
        ("a page shown", { $0.open("page") }, ["page"]),
        ("an app shown, a page out of sight", { $0.open("page"); $0.open("Notes") }, ["Notes"]),
        ("a page beside an app", { $0.split(["Notes", "page"]) }, ["Notes", "page"]),
    ]
    for c in cases {
        let r = HostRig(), w = r.world, mail = w.start("test.Mail")
        c.opens(r)
        r.waits(8)
        w.personSwipes(to: theirs)
        r.waits(1)
        let small = r.linkClicked(), at = w.bounds(window: small)
        r.waits(8)
        check("link: \(c.what) in Margin: its small window is where the person is, with the keys", w.current == theirs && w.wins[small]?.spaces == [theirs]
              && r.order == "\(w.name(small)), Mail" && w.keys == small, "\(r.order), keys \(r.keys), on \(w.wins[small]?.spaces ?? [])")
        check("link: ...it stays as it came, no page nor popup of Margin's", w.bounds(window: small) == at && !r.engine.hosts.values.contains { $0.window == small }
              && r.engine.safari?.popups.isEmpty == true && !r.engine.heldWindows.contains(small), "\(r.engine.r(w.bounds(window: small)))")
        check("link: ...Margin's page still on Margin's Desktop", w.wins[r.window("page")]?.spaces == [here])
        r.smallCloses(small, from: mail)
        check("link: ...closed: the app it was clicked in is in front again", r.front == "Mail" && r.order == "Mail" && w.current == theirs, "\(r.order), \(r.front) in front")
        check("link: ...Safari's windows open in Margin again", w.assigned[r.its] == here, "\(w.assigned)")
        w.personSwipes(to: here)
        r.waits(1)
        r.shows("link: ...and Margin as it was", all: c.shown)
    }
    // A page picked in Margin while the small window is still open there: in Margin, not beside it.
    do {
        let r = HostRig(), w = r.world, mail = w.start("test.Mail")
        r.open("Notes")
        r.safariOn(8)
        w.personSwipes(to: theirs)
        r.waits(1)
        let small = r.linkClicked()
        let p = r.pick("page")
        r.waits(3)
        check("link: a page picked with another Desktop shown: not opened there", p.result == nil && r.copy.asked.isEmpty && r.order == "\(w.name(small)), Mail", "\(r.order) \(r.copy.asked)")
        w.personSwipes(to: here)
        r.ends(p)
        r.waits(1)
        r.shows("link: ...shown once Margin's Desktop is", "page")
        check("link: ...the small window left on the person's", w.wins[small]?.spaces == [theirs] && w.wins[r.window("page")]?.spaces == [here])
        r.smallCloses(small, from: mail)
    }
    // Two links in a row: Safari is back on Margin's Desktop only once the last of their windows has closed.
    do {
        let r = HostRig(), w = r.world, mail = w.start("test.Mail")
        r.open("page")
        r.waits(8)
        w.personSwipes(to: theirs)
        r.pass(0.5)
        let one = r.linkClicked(), two = w.newWindow(of: r.its, CGRect(x: 460, y: 200, width: 880, height: 700))
        r.engine.quickWindows = [one, two]
        w.closeWindow(one)
        r.engine.quickWindows = [two]
        r.waits(3)
        check("link: two in a row, one closed: the other stays where the person is", w.wins[two]?.spaces == [theirs] && w.assigned[r.its] == nil && r.inView.first == w.name(two),
              "\(r.order) \(w.assigned)")
        r.smallCloses(two, from: mail)
        r.waits(2)
        check("link: ...the last one closed: Safari's windows open in Margin again", w.assigned[r.its] == here && r.front == "Mail", "\(w.assigned), \(r.front) in front")
    }
    // Margin hidden while it's open: an app hides as a whole, so Safari stays for it till it's closed.
    do {
        let r = HostRig(), w = r.world, mail = w.start("test.Mail")
        r.open("Notes")
        r.open("page")
        r.waits(8)
        w.personSwipes(to: theirs)
        r.pass(0.5)
        let small = r.linkClicked()
        r.margin.hide()
        r.waits(3)
        check("link: Margin hidden with its small window open: that stays, the rest goes", r.order == "\(w.name(small)), Mail" && w.hidden.contains(r.pid("Notes")), "\(r.order), \(w.hidden) hidden")
        // (Hidden for good: another app used, then the small window again.)
        w.comesFront(mail)
        r.waits(1)
        _ = w.becomesFront(pid: r.its, window: small)
        r.waits(3)
        check("link: ...clicked again after another app: Margin stays hidden", r.margin.hidden && r.engine.hidden && r.front == "Safari" && w.hidden.contains(r.pid("Notes")) && w.current == theirs,
              "\(r.order), \(r.front) in front, \(w.hidden) hidden, Margin \(r.margin.hidden ? "hidden" : "back")")
        r.smallCloses(small, from: mail)
        r.waits(1)
        check("link: ...closed: Safari hides too, the app it was clicked in in front", w.hidden.contains(r.its) && r.front == "Mail" && r.order == "Mail", "\(r.order), \(w.hidden) hidden, \(r.front) in front")
        w.personSwipes(to: here)
        r.margin.back()
        r.waits(2)
        r.shows("link: ...Margin back: its page as it was", "page")
    }
    // (Safari stays the front app then: nothing waits for it to go.)
    do {
        let r = HostRig(), w = r.world
        _ = w.start("test.Mail")
        r.open("Notes")
        r.open("page")
        r.waits(8)
        w.personSwipes(to: theirs)
        r.pass(0.5)
        _ = r.linkClicked()
        check("link: with its small window open, Safari isn't among what goes with Margin", !r.engine.goAway.contains(r.its) && r.engine.goAway.contains(r.pid("Notes")) && r.engine.pids.contains(r.its))
        let t0 = w.clock
        r.run { await r.engine.hideAll() }
        check("link: ...hidden: not waited for", w.clock - t0 < 0.15 && r.engine.isFront(r.its), "\(Int((w.clock - t0) * 1000)) ms")
    }
    // Margin quits hidden, its small window still open: what it gives back to the person stays in view as that one closes.
    do {
        let r = HostRig(), w = r.world, mail = w.start("test.Mail")
        r.open("Mail", takeOutside: true)
        r.open("page")
        r.waits(8)
        w.personSwipes(to: theirs)
        r.pass(0.5)
        _ = r.linkClicked()
        r.margin.hide()
        r.waits(3)
        check("link: Margin hidden: the person's own app it had taken in too", w.hidden.contains(mail))
        let its = r.its
        Task { while w.processRuns(pid: its) { await w.sleep(0.01) }; r.engine.quickWindows = [] }
        r.quit()
        r.waits(2)
        check("link: ...and Margin quits: that one there again", !w.processRuns(pid: its) && !w.hidden.contains(mail) && w.processRuns(pid: mail), "\(w.hidden) hidden")
    }
    // ⌘Q in the small window: that's all of Margin's Safari. The person stays where they are, and Margin rests its page.
    do {
        let r = HostRig(), w = r.world, mail = w.start("test.Mail", front: true)
        w.comesFront(FakeHostWorld.own)
        r.open("page")
        r.waits(8)
        w.personSwipes(to: theirs)
        r.pass(0.5)
        _ = r.linkClicked()
        w.personQuits(r.its)
        r.engine.quickWindows = []
        r.waits(2)
        check("link: Safari quit in its small window: the person stays where they are", w.current == theirs && w.front == mail && r.order == "Mail" && r.told.last == "quit page",
              "\(r.order), \(r.front) in front, \(r.told)")
        w.personSwipes(to: here)
        r.waits(1)
        r.shows("link: ...Margin with nothing shown, its keys its own")
        r.open("page")
        r.shows("link: ...and the page at its next pick", "page")
    }
    // Margin on the person's own Desktop, a page of its shown: the small window over Margin is no popup of that page's.
    do {
        let r = HostRig(desktop: false), w = r.world
        r.open("page")
        r.waits(2)
        let small = r.linkClicked()
        r.waits(2)
        check("link: over Margin's own window, a page shown: in front with the keys, no popup of the page's",
              Array(r.inView.prefix(3)) == [w.name(small), "page", "Margin"] && w.keys == small && r.engine.safari?.popups.isEmpty == true, "\(r.order), keys \(r.keys)")
        w.closeWindow(small)
        r.engine.quickWindows = []
        r.waits(1)
        r.shows("link: ...closed: the page has the keys", "page")
    }
    // One that opens while a page's window is on its way: neither is taken for the other.
    do {
        let r = HostRig(desktop: false), w = r.world
        r.open("Notes")
        r.safariOn(3)
        let p = r.pick("page")
        r.pass(0.1)
        r.engine.quickPending = 1
        let small = w.newWindow(of: r.its, CGRect(x: 420, y: 160, width: 880, height: 700))
        r.pass(0.05)
        r.engine.quickWindows = [small]
        r.engine.quickPending = 0
        r.ends(p)
        check("link: a small window while a page opens: the page is Margin's own window",
              r.window("page") == r.copy.windowOf[7914] && w.bounds(window: small) == CGRect(x: 420, y: 160, width: 880, height: 700), "\(r.window("page")) \(small)")
    }
}

// ---- Chrome's and Edge's pages ----

// A page of theirs for each web item: a popup window its browser's copy makes (mail, news, …).
private final class Chromium {
    let r: HostRig, copy: FakeSafariCopy, bundle: String, browser: String
    var items: [String?] = [], roles: [SafariRole] = [], behinds: [Bool] = [], own: [String: Int] = [:], links = true
    init(_ r: HostRig, _ browser: String = "chrome") {
        (self.r, self.browser, bundle) = (r, browser, HostTarget.itemBrowser(browser)!.bundle)
        let w = r.world, bundle = bundle
        w.installed.insert(bundle)
        if browser != "firefox" { w.windowless.insert(bundle) } // (it opens one of its own at its start)
        copy = FakeSafariCopy(w, pid: { let p = w.pid(bundle); return p == 0 ? nil : p })
        copy.nextId = 31
        let safaris = r.engine.closeSafariWindow
        r.engine.requestBrowserWindow = { [weak self] profile, item, role, behind in
            self?.items.append(item)
            self?.roles.append(role)
            self?.behinds.append(behind)
            // (Its page opened it in a popup already, over its own window.)
            if let self, let n = self.own.removeValue(forKey: item ?? "") {
                let id = self.copy.nextId
                self.copy.nextId += 1
                self.copy.windowOf[id] = n
                return HostSafariWindow(id: id, bounds: w.bounds(window: n), there: true)
            }
            return await self?.copy.request(profile)
        }
        // (Firefox's extensions don't run while it's hidden.)
        r.engine.browserLinked = { [weak self] in $0 == browser && self?.links == true && (browser != "firefox" || w.calls.contains { $0.hasPrefix("show ") }) }
        r.engine.itemToolbar = { [weak self] _, item, on, at, background in await self?.toolbar(item, on, at, background) }
        r.engine.closeSafariWindow = { [weak self] profile, id in profile == self?.profile ? await self?.copy.close(id) == true : await safaris?(profile, id) == true }
    }
    // Its toolbar in an item's window: an ordinary window round the page, its popup gone; and back.
    var barred: Set<Int> { withBar.filter { copy.windowOf[$0] != nil } } // its ids of those that have it now
    private var withBar: Set<Int> = []
    var above: CGFloat = 87, beside: CGFloat = 0, frame: CGFloat = 0 // what's above a page there, beside it, and round both
    var behind = false // another tab in front of the item's there
    var refusesToolbar = false, refusesPopups = 0, asides: [Bool] = []
    private func toolbar(_ item: String, _ on: Bool?, _ at: CGRect?, _ background: Bool) async -> HostToolbarWindow? {
        guard let h = r.engine.hosts[target(item).id], let id = h.copy, let old = copy.windowOf[id], let b = r.world.bounds(window: old) else { return nil }
        await r.world.sleep(0.004)
        guard let on, on != barred.contains(id) else {
            let bar = barred.contains(id)
            return HostToolbarWindow(window: HostSafariWindow(id: id, bounds: b), page: CGSize(width: b.width - (bar ? beside + 2 * frame : 0), height: b.height - (bar ? above + frame : 32)), color: .systemTeal, behind: bar && behind)
        }
        if on, refusesToolbar { return nil }
        if !on, refusesPopups > 0 { refusesPopups -= 1; return nil }
        asides.append(background)
        await r.world.sleep(0.03)
        let next = copy.nextId, frame = at ?? b
        copy.nextId += 1
        copy.windowOf[next] = r.world.newWindow(of: pid, frame)
        copy.windowOf[id] = nil
        withBar.remove(id)
        if on { withBar.insert(next) }
        r.world.closeWindow(old)
        return HostToolbarWindow(window: HostSafariWindow(id: next, bounds: frame), page: nil)
    }
    var profile: String { "\(browser)-default" }
    var pid: pid_t { r.world.pid(bundle) }
    func target(_ item: String) -> HostTarget { .browserWindow(browser, profile, item) }
    func window(_ item: String) -> Int { r.engine.hosts[target(item).id]?.window ?? 0 }
    @discardableResult func open(_ item: String) -> HostResult {
        let r = r, target = target(item)
        let got = r.run { await r.engine.open(app: target, in: r.placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true }) }
        r.pass(HostRig.moment)
        return got ?? .failed(.window, "never ended")
    }
    func close(_ item: String) { let r = r, id = target(item).id; r.run { await r.engine.close(id) }; r.waits(1) }
    // Beside an app, that one on the left; the page has the keys.
    func beside(_ app: String, _ item: String) {
        let r = r, its = target(item), panes = r.panes(2)
        r.run { _ = await r.engine.setLayout(main: r.target(app), mainRect: panes[0], extras: [HostExtra(target: its, role: .pane, rect: panes[1])], focused: its.id, in: r.placement,
                                             marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true }) }
        r.pass(HostRig.moment)
    }
    // Over the page area, its title bar above it under Margin's cover, in front with the keys, Margin's base right under it.
    func shows(_ label: String, _ item: String) {
        let w = r.world, n = window(item), page = HostRig.page
        check(label, r.engine.shown == target(item).id && w.bounds(window: n) == CGRect(x: page.minX - 1, y: page.minY - 33, width: page.width + 2, height: page.height + 34)
              && w.order().dropFirst().prefix(2) == [n, FakeHostWorld.marginWindow] && w.front == pid && w.keys == n && r.engine.titleInView(n) == 33,
              "\(r.engine.r(w.bounds(window: n))) \(r.order), \(r.front) in front, keys \(r.keys), title \(r.engine.titleInView(n) ?? -1)")
    }
}

private func chromiumPages() {
    for browser in ["chrome", "edge", "firefox"] {
        let r = HostRig(), c = Chromium(r, browser), w = r.world, name = HostEngine.browserName(browser)
        let got = c.open("mail")
        c.shows("\(name): a page opened: over the page area, its title bar above it", "mail")
        check("\(name): ...told as shown", got == .shown(c.target("mail").id, placed: true) && r.loading.last == "", "\(got) \(r.loading)")
        r.waits(1)
        check("\(name): ...started with no window left but the page's, \(browser == "firefox" ? "its Dock icon its own doing" : "and no Dock icon")", w.lastArguments == (browser == "firefox" ? ["-private-window"] + r.engine.options.appArguments : ["--no-startup-window"]) + ["-NSConvolutionOverride1", "0.01"]
              && w.policy(pid: c.pid) == (browser == "firefox" ? .regular : .accessory) && w.windows(of: c.pid) == [c.window("mail")] && r.engine.startWindows.isEmpty, "\(w.lastArguments) \(w.windows(of: c.pid))")
        // A macOS that doesn't take the square corners: as an app's of its own, its round ones under Margin's panel.
        do {
            let r = HostRig(), c = Chromium(r, browser), page = HostRig.page
            r.world.takesSquare = false
            c.open("mail")
            let f = r.world.bounds(window: c.window("mail"))
            check("\(name): ...its corners round for all that: they're out of sight", f == CGRect(x: page.minX - 2, y: page.minY - 33, width: page.width + 4, height: page.height + 41), "\(r.engine.r(f))")
        }
        guard browser == "chrome" else { continue }
        c.open("news")
        c.shows("Chrome: another item: a window of its own", "news")
        check("Chrome: ...in the same browser, each asked for its item", c.items == ["mail", "news"] && r.times("launch") == 1 && c.window("mail") != c.window("news"), "\(c.items)")
        r.waits(1)
        let did = r.during { c.open("mail") }
        c.shows("Chrome: ...back to the first", "mail")
        check("Chrome: ...as any switch, no window asked for nor moved", c.items.count == 2 && !did.calls.contains { $0.hasPrefix("frame") }, "\(did.calls)")
        c.close("mail")
        r.shows("Chrome: a page closed: nothing shown")
        check("Chrome: ...by its copy, the other's left", c.copy.closed == [31] && w.windows(of: c.pid) == [c.window("news")], "\(c.copy.closed) \(r.order)")
        c.close("news")
        check("Chrome: the last one closed: it runs on for the next", w.processRuns(pid: c.pid) && r.times("terminate") == 0)
        c.open("mail")
        c.shows("Chrome: ...which opens in it", "mail")
        r.open("Notes")
        r.waits(1)
        let pid = c.pid
        r.quit()
        let close = w.calls.lastIndex(of: "copy close 33") ?? .max, quit = w.calls.firstIndex(of: "terminate \(pid)") ?? -1
        check("Chrome: Margin quits: its page closed first (it would open it again), then it quits", close < quit && !w.processRuns(pid: pid), "\(w.calls.suffix(6))")
    }
    // The window Firefox starts with: under what's shown, never a page's, closed once its copy has linked, else at the end.
    do {
        let r = HostRig(), c = Chromium(r, "firefox"), w = r.world
        r.engine.options.startWindowWait = 5
        r.open("Notes")
        c.links = false
        r.run { _ = await r.engine.start(bundleId: c.bundle) }
        r.pass(1)
        let first = w.windows(of: c.pid)
        check("Firefox: started hidden, and shown once its window is there", r.times("show \(c.pid)") == 1 && w.isHidden(pid: c.pid) == false, "\(w.calls)")
        check("Firefox: started for its copy: its own window under what's shown", first.count == 1 && Array(w.order().dropFirst().prefix(2)) == [r.window("Notes"), FakeHostWorld.marginWindow] && r.engine.hosts.count == 1, "\(r.order)")
        c.links = true
        r.waits(1)
        check("Firefox: ...closed as its copy links, the app shown left with the keys", w.windows(of: c.pid).isEmpty && w.processRuns(pid: c.pid) && w.keys == r.window("Notes"), "\(r.order), keys \(r.keys)")
        c.open("mail")
        c.shows("Firefox: ...then a page", "mail")
        r.quit()
        check("Firefox: ...and it quits with Margin", !w.processRuns(pid: c.pid))
    }
    do {
        let r = HostRig(), c = Chromium(r, "firefox"), w = r.world
        r.engine.options.startWindowWait = 2
        c.links = false
        r.run { _ = await r.engine.start(bundleId: c.bundle) }
        r.waits(4)
        check("Firefox: Margin's add-on not in it: its window closed all the same", w.windows(of: c.pid).isEmpty && r.engine.startWindows.isEmpty, "\(r.order)")
    }
    // ...its settings asked for: not held up till then (half a minute, then "Firefox didn't open", 2026-12-31). They come up in the
    // window it started with, in front.
    do {
        let r = HostRig(), c = Chromium(r, "firefox"), w = r.world
        c.links = false
        r.engine.options.browserArguments = { ["--profile", "/\($0)"] }
        r.run { _ = await r.engine.start(bundleId: c.bundle) }
        check("Firefox: started with the profile it was used with last, where it says one", w.lastArguments.contains("--profile") && w.lastArguments.contains("/firefox"), "\(w.lastArguments)")
        let t0 = w.now()
        r.run { await r.engine.startWindowGone(c.pid) }
        let first = w.windows(of: c.pid)
        check("Firefox: Margin's add-on not in it, its settings asked for: its first window kept, after 8 s", first.count == 1 && (8...9).contains(w.now() - t0), "\(first) \(w.now() - t0)")
        _ = r.run { await r.engine.browserForPerson(c.bundle) {} }
        r.waits(40)
        check("Firefox: ...in front with them, and not closed later", w.windows(of: c.pid) == first && r.front == "Firefox", "\(r.order) \(r.front)")
    }
    // Margin's own, its settings opened from Margin: that window in front, not under Margin's as any other of its is, until it's
    // closed (2026-12-31: Safari's alone was, and Firefox's came up where nobody saw it).
    for id in ["chrome", "edge", "firefox"] {
        for page in [false, true] {
            let r = HostRig(), c = Chromium(r, id), w = r.world, on = page ? ", a page of its shown" : ""
            r.engine.options.startWindowWait = 5
            if page { c.open("mail") } else { r.run { _ = await r.engine.start(bundleId: c.bundle) } }
            r.run { await r.engine.startWindowGone(c.pid) }
            check("\(id): started from Margin's Settings\(on): the window it starts with is gone before its settings are asked for", page || w.windows(of: c.pid).isEmpty, "\(r.order)")
            var turns = 0, settings = 0
            r.engine.personsTurn = { turns += 1 }
            let its = r.run { await r.engine.browserForPerson(c.bundle) { settings = w.newWindow(of: c.pid, CGRect(x: 300, y: 200, width: 836, height: 600), in: here) } }
            r.waits(1.5)
            check("\(id): its settings opened for the person\(on): that window in front, another app meanwhile", its == true && settings != 0 && w.order().first { $0 != FakeHostWorld.marginPanel } == settings
                  && w.frontApp() == c.pid && r.engine.isLent(c.pid) && turns == 1 && r.engine.hosts.count == (page ? 1 : 0), "\(settings) \(w.order()) \(r.front) \(turns) \(r.engine.hosts.count)")
            w.personCloses(settings)
            r.waits(2)
            check("\(id): ...closed: Margin in front again\(on)", w.frontApp() == (page ? c.pid : FakeHostWorld.own) && !r.engine.isLent(c.pid) && turns == 2, "\(r.front) \(turns)")
        }
    }
    do {
        let r = HostRig()
        var opened = false
        check("Edge: none of Margin's runs: left to macOS", r.run { await r.engine.browserForPerson("com.microsoft.edgemac") { opened = true } } == false && !opened)
    }
    // Beside an app: each in its half, the page's title bar above it, both in front of Margin.
    do {
        let r = HostRig(), c = Chromium(r), w = r.world, half = r.panes(2)[1]
        c.beside("Notes", "mail")
        let n = c.window("mail")
        check("Chrome: a page beside an app: each in its half, the page with the keys", Array(w.order().dropFirst()) == [n, r.window("Notes"), FakeHostWorld.marginWindow] && w.keys == n
              && r.fits("Notes", r.panes(2)[0]) && w.bounds(window: n) == CGRect(x: half.minX - 1, y: half.minY - 33, width: half.width + 2, height: half.height + 34),
              "\(r.order), keys \(r.keys), \(r.at("Notes")) \(r.engine.r(w.bounds(window: n)))")
    }
    // Two new windows in the very same place (Firefox opens the person's last window where the page's is asked for): the one made last.
    do {
        let r = HostRig(), c = Chromium(r, "firefox"), w = r.world
        c.open("mail")
        r.waits(1)
        let there = Set(w.windows(of: c.pid)), at = CGRect(x: 300, y: 120, width: 1000, height: 700)
        let first = w.newWindow(of: c.pid, at), last = w.newWindow(of: c.pid, at)
        check("Firefox: two new windows in one place: the page's is the one made last", first < last && r.engine.newWindow(c.pid, besides: there, near: at) == last
              && r.engine.newWindow(c.pid, besides: there, near: nil) == nil && r.engine.newWindow(c.pid, besides: there.union([last]), near: nil) == first, "\(first) \(last)")
    }
    // A link of its page opened behind it, and one whose page came in a popup of its own (Firefox's).
    for own in [false, true] {
        let browser = own ? "firefox" : "chrome", r = HostRig(), c = Chromium(r, browser), w = r.world, name = HostEngine.browserName(browser)
        c.open("mail")
        r.waits(1)
        let shown = c.window("mail"), told = r.told.count
        if own { c.own["news"] = w.newWindow(of: c.pid, w.bounds(window: shown)) }
        let its = c.own["news"], made = w.windows(of: c.pid).count
        let id = r.run { await r.engine.openBehind(c.target("news"), in: r.placement, marginWindow: FakeHostWorld.marginWindow) }
        r.waits(1)
        check("\(name): a link opened behind its page: ready out of sight\(own ? ", the window it came in" : ""), asked for without the keys",
              id?.0 == c.target("news").id && c.behinds == [false, true] && (its == nil || its == c.window("news")) && w.windows(of: c.pid).count == made + (own ? 0 : 1), "\(String(describing: id)) \(c.behinds) \(w.windows(of: c.pid))")
        check("\(name): ...the page shown as it was, with its keys", r.engine.shown == c.target("mail").id && r.told.dropFirst(told) == ["opened \(c.target("news").id.raw)"] && w.keys == shown
              && Array(w.order().dropFirst().prefix(2)) == [shown, FakeHostWorld.marginWindow], "\(r.order), keys \(r.keys) \(r.told)")
        c.open("news")
        c.shows("\(name): ...picked: shown at once", "news")
    }
    // A page's new tab in front: its window is there in the page's place already, made by its copy round the popup the page
    // opened, which may be seen going. Taken over where it is: no loader between the two, and Margin's base never over either.
    for (browser, comes) in [("chrome", true), ("brave", true), ("brave", false)] {
        let r = HostRig(), c = Chromium(r, browser), w = r.world, name = HostEngine.browserName(browser)
        c.open("mail")
        r.waits(1)
        let shown = c.window("mail"), loads = r.loading.count, at = w.bounds(window: shown)!
        let there = Set(w.windows(of: c.pid)), going = w.newWindow(of: c.pid, CGRect(x: at.minX, y: at.minY + 6, width: at.width, height: at.height - 6))
        check("\(name): a page's new tab: the popup the page opened, alone there, isn't its window", r.engine.newWindow(c.pid, besides: there, near: at, exactly: true) == nil
              && r.engine.newWindow(c.pid, besides: there, near: at) == going)
        let its = w.newWindow(of: c.pid, at)
        check("\(name): ...the one in the page's place is", r.engine.newWindow(c.pid, besides: there, near: at, exactly: true) == its)
        c.own["news"] = its
        if comes { r.engine.comesOver(c.target("news").id) }
        let did = r.during { c.open("news") }
        w.closeWindow(going)
        r.waits(0.5)
        c.shows("\(name): ...shown", "news")
        check("\(name): ...\(comes ? "with no loader" : "with a loader, not told that it comes over the page")", c.window("news") == its && (r.loading.count == loads) == comes, "\(r.loading) \(did.calls)")
        check("\(name): ...the page before left as it was, for the next pick", c.window("mail") == shown && w.windows(of: c.pid).contains(shown))
        check("\(name): ...told of no more once it's shown", r.engine.inPlace == nil)
        c.open("mail")
        c.shows("\(name): ...and back", "mail")
    }
    // Told that one comes over the page, however its open ends: over with it, and by itself with none. (Left on, a window of the
    // browser's own over its page was never stepped aside for again.)
    for ends in ["there already", "failed", "quitting", "no open"] {
        let r = HostRig(), c = Chromium(r, "brave"), w = r.world, id = c.target("news").id
        if ends == "there already" { c.open("news") }
        c.open("mail")
        r.waits(1)
        if ends == "failed" { c.copy.makesWindow = false; r.engine.options.windowWait = 2 }
        r.engine.comesOver(id)
        let told = r.engine.inPlace, pid = c.pid
        switch ends {
        case "no open":
            r.waits(1)
            check("Brave: told a page comes over, its open not there yet: waited for", r.engine.inPlace?.id == id)
            r.waits(1.5)
        case "quitting":
            r.quit()
            c.open("news")
        default: c.open("news")
        }
        check("Brave: told a page comes over, \(ends): over with it", told?.id == id && told?.pid == pid && r.engine.inPlace == nil, "\(String(describing: told)) \(String(describing: r.engine.inPlace))")
        guard ends == "there already" || ends == "no open" else { continue }
        let page = w.bounds(window: c.window(ends == "no open" ? "mail" : "news"))!
        let own = w.newWindow(of: c.pid, CGRect(x: page.minX - 150, y: page.minY + 200, width: 500, height: 400)) // (over the sidebar too: one wholly over the page is that page's)
        r.waits(1)
        check("Brave: ...a window of its own over the page is seen, and let in front", r.margin.letIn == own, "\(String(describing: r.margin.letIn)) \(own)")
    }
    // The preview card in one of them: the profile's window in the card's role, over the item's page (it had no role in its id,
    // and the card was never laid out, 2026-12-27).
    for browser in ["chrome", "firefox", "brave"] {
        let r = HostRig(), c = Chromium(r, browser), w = r.world, name = HostEngine.browserName(browser), over = CGRect(x: 600, y: 200, width: 700, height: 600)
        c.open("mail")
        r.waits(1)
        let mail = c.target("mail"), card = HostTarget.browserWindow(browser, c.profile, nil, .card)
        r.run { _ = await r.engine.setLayout(main: mail, mainRect: nil, extras: [HostExtra(target: card, role: .card, rect: over)], focused: card.id, in: r.placement,
                                             marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true }) }
        r.waits(0.5)
        let h = r.engine.hosts[card.id], f = w.bounds(window: h?.window ?? 0)
        check("\(name): a preview card: the profile's window asked for in its role", c.items == ["mail", nil] && c.roles == [.main, .card] && h?.card == true, "\(c.items) \(c.roles)")
        check("\(name): ...over the item's page, with the keys", f.map { abs($0.minX - over.minX) <= 2 && abs($0.maxY - over.maxY) <= 8 && $0.minY < over.minY } == true && Array(w.order().dropFirst().prefix(2)) == [h?.window ?? 0, c.window("mail")]
              && w.keys == h?.window, "\(r.engine.r(f)) \(r.order), keys \(r.keys)")
    }
    // What can go wrong, said by its name.
    let cases: [(what: String, breaks: (Chromium) -> Void, step: HostStep, why: String)] = [
        ("its copy doesn't link", { $0.r.engine.requestBrowserWindow = { _, _, _, _ in nil } }, .link, "Chrome's extension wasn't asked for a window (no link)"),
        ("it makes no window", { $0.copy.makesWindow = false; $0.r.engine.options.windowWait = 2 }, .window, "no new Chrome window within 2 s"),
        ("the person's own is open", { $0.r.world.start($0.bundle) }, .outside, "com.google.Chrome is already open outside Margin. Its windows were left in place."),
    ]
    for c in cases {
        let r = HostRig(), its = Chromium(r)
        c.breaks(its)
        let got = its.open("mail")
        check("Chrome: \(c.what): said", got == .failed(c.step, c.why), "\(got)")
        r.shows("Chrome: ...nothing shown, the keys Margin's")
        guard c.step == .outside else { continue }
        r.quit()
        check("Chrome: ...left alone, as Margin quits too",
              r.world.processRuns(pid: its.pid) && r.times("terminate") == 0 && r.world.wins[r.world.windows(of: its.pid)[0]]?.spaces == [theirs], "\(r.world.calls)")
    }
    // It quits by its own menu, or crashes, a page of its shown and one of Safari's out of sight.
    do {
        let r = HostRig(), c = Chromium(r)
        r.open("page")
        c.open("mail")
        r.waits(1)
        r.world.personQuits(c.pid)
        r.waits(1)
        r.shows("Chrome: quit by itself: nothing shown, the keys Margin's, not Safari's page in its place")
        check("Chrome: ...told of its own page alone", r.told.last == "quit \(c.target("mail").id.raw)" && r.engine.isHosted(r.id("page")), "\(r.told)")
        c.open("mail")
        c.shows("Chrome: ...started anew at the next pick", "mail")
    }
}

// A split of a browser's pages left for a third page of it: the screen held still from the pick is only let go with that one in
// front, with Stage Manager on too and the browser an app with a Dock icon (Firefox): it's on the stage already.
private func splitLeft() {
    for (browser, stage) in [("chrome", true), ("firefox", false), ("firefox", true)] {
        let r = HostRig(stageManager: stage), its = Chromium(r, browser), w = r.world, page = HostRig.page, what = "\(browser)'s split left for a page of its own\(stage ? ", with Stage Manager" : "")"
        for i in ["news", "mail", "maps"] { its.open(i) }
        if browser == "firefox" { w.apps[its.pid]?.policy = .regular }
        let a = CGRect(x: page.minX, y: page.minY, width: page.width, height: 400), b = CGRect(x: page.minX, y: a.maxY + 34, width: page.width, height: page.height - 434)
        r.run {
            _ = await r.engine.setLayout(main: its.target("news"), mainRect: a, extras: [HostExtra(target: its.target("mail"), role: .pane, rect: b)], focused: its.target("news").id, in: r.placement,
                                         marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true })
        }
        r.waits(2)
        var first: [Int?] = []
        w.onReveal = { first.append(w.order().first { $0 != FakeHostWorld.marginPanel }) }
        let token = r.engine.holdPick(), were = w.freezes
        its.open("maps")
        r.run { await r.engine.releasePick(token ?? 0) }
        r.waits(0.5)
        check("\(what): held still until it's in front", token != nil && w.freezes == were && first == [its.window("maps")] && !w.frozen, "\(first) \(its.window("maps")) \(r.order)")
        its.shows("\(what): ...and there", "maps")
    }
}

// A browser's find field hangs from the top of its page, half of it past that: seen through Margin's toolbar just there, for as
// long as it's up. What's within the page, or at its foot (the line with a link's address), is nothing to Margin.
private func chromiumFindField() {
    for browser in ["chrome", "edge", "brave"] {
        let r = HostRig(), its = Chromium(r, browser), w = r.world
        its.open("mail")
        r.waits(1)
        let page = r.placement.page, n = its.window("mail")
        let cases: [(what: String, frame: CGRect, seen: Bool)] = [
            ("its find field", CGRect(x: page.maxX - 400, y: page.minY - 20, width: 380, height: 42), true),
            ("a question of its own", CGRect(x: page.minX + 20, y: page.minY - 24, width: 330, height: 160), true),
            ("a small one within the page", CGRect(x: page.maxX - 400, y: page.minY + 10, width: 380, height: 42), false),
            ("the line with a link's address", CGRect(x: page.minX, y: page.maxY - 24, width: 300, height: 26), false),
        ]
        for c in cases {
            let a = w.attach(.other, to: n, c.frame)
            r.waits(2)
            check("\(browser): \(c.what): \(c.seen ? "seen through Margin where it is" : "nothing seen through Margin")", r.margin.through == (c.seen ? [c.frame] : []) && r.margin.letIn == nil, "\(r.margin.through)")
            w.closeWindow(a)
            r.waits(0.1)
            its.shows("\(browser): \(c.what): gone: its page as before", "mail")
            check("\(browser): \(c.what): gone: Margin whole again at once", r.margin.through.isEmpty, "\(r.margin.through)")
        }
    }
}

// Chrome's and Edge's own toolbar for a moment (`overBrowserToolbar`): an ordinary window round the page, then a popup again.
private func chromiumToolbar() {
    let cases: [(what: String, press: Bool, opens: Bool)] = [("an extension with a panel", true, true), ("one that only does something", true, false), ("no such button", false, false)]
    for browser in ["chrome", "edge"] {
        for c in cases {
            let r = HostRig(), its = Chromium(r, browser), w = r.world, what = "\(browser)'s toolbar: \(c.what)"
            its.open("mail")
            r.waits(1)
            let was = its.window("mail")
            var answer: Bool??, pressed = 0, top: CGFloat?, panel: Int?, covers: [String] = []
            r.engine.covers = { _, color, part in covers.append(color.map { "\($0 == .systemTeal ? "its own" : "another")\(part == nil ? "" : ", in part")" } ?? "none") }
            Task {
                answer = .some(await r.engine.overBrowserToolbar(was, waits: 1.2) { n in
                    (pressed, top) = (n, r.engine.titleInView(n))
                    if c.opens { panel = w.attach(.popover, to: n, CGRect(x: 1200, y: 100, width: 300, height: 400)) }
                    return c.press ? 0 : nil
                })
            }
            r.waits(0.3)
            check("\(what): \(c.press ? "pressed" : "not there")", answer == .some(c.press) && pressed != was && pressed != 0, "\(String(describing: answer)) \(pressed) \(was)")
            check("...in a window with the toolbar, all of it drawn over", top == 88, "\(String(describing: top))")
            if c.opens, let panel {
                r.waits(5)
                let n = its.window("mail")
                check("\(what): ...there as long as its panel is", its.barred == [r.engine.hosts[its.target("mail").id]!.copy!] && n == pressed && w.order().contains(panel) && r.engine.shown == its.target("mail").id, "\(r.order)")
                check("\(what): ...open to it over the toolbar", r.engine.hungOver == HostHung(rect: CGRect(x: 1200, y: 100, width: 300, height: 400), radius: 12), "\(String(describing: r.engine.hungOver))")
                w.closeWindow(panel)
            }
            r.waits(2)
            its.shows("\(what): ...then the page as it was, in a popup again", "mail")
            check("\(what): ...its page's own colour over it both times, and off again", covers == (c.press ? ["its own", "none", "its own", "none"] : ["its own", "its own", "none"]), "\(covers)")
            check("\(what): ...told of nothing gone, no other window left", its.barred.isEmpty && w.windows(of: its.pid) == [its.window("mail")] && !r.told.contains { $0.hasPrefix("closed") || $0.hasPrefix("windowClosed") } && r.engine.hungOver == nil,
                  "\(r.told) \(w.windows(of: its.pid))")
            its.close("mail")
            check("\(what): ...closed by its copy as any page", w.windows(of: its.pid).isEmpty, "\(w.windows(of: its.pid))")
        }
    }
    // Pressed in the browser's own menu: its panel comes after that has gone. None picked: out again a little after it.
    for picks in [true, false] {
        let r = HostRig(), its = Chromium(r), w = r.world, what = "Chrome's menu, \(picks ? "an extension picked" : "nothing picked")", at = CGRect(x: 1100, y: 100, width: 300, height: 400)
        its.open("mail")
        r.waits(1)
        var menu = 0, covers: [String] = []
        r.engine.covers = { _, color, part in covers.append(color == nil ? "none" : part == nil ? "all" : "part") }
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in menu = w.attach(.popover, to: n, at); await w.sleep(0.15); return menu } }
        r.waits(4)
        check("\(what): the page seen as soon as it's drawn, all but where the menu comes", covers == ["all", "part", "none"], "\(covers)")
        check("\(what): the toolbar there as long as the menu", its.barred.count == 1 && r.engine.hungOver?.rect == at)
        w.closeWindow(menu)
        r.waits(0.8)
        check("\(what): ...and a little after", its.barred.count == 1)
        if picks {
            let panel = w.attach(.popover, to: its.window("mail"), CGRect(x: 1200, y: 100, width: 300, height: 400))
            w.panelPages[panel] = CGRect(x: 7, y: 5, width: 286, height: 386)
            r.waits(4)
            check("\(what): ...as long as its panel, the edge Chrome draws round it covered", its.barred.count == 1 && r.engine.hungOver == HostHung(rect: CGRect(x: 1206.5, y: 104.5, width: 287, height: 395.5), radius: 0), "\(String(describing: r.engine.hungOver))")
            w.closeWindow(panel)
            r.waits(0.5)
        } else { r.waits(1) }
        check("\(what): ...then out", its.barred.isEmpty && r.engine.hungOver == nil)
        its.shows("\(what): ...a popup again", "mail")
    }
    // The person's bookmarks shown there: as much more is drawn over. A side panel: there until it's closed.
    do {
        let r = HostRig(), its = Chromium(r)
        its.above = 120
        its.open("mail")
        r.waits(1)
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { _ in (its.beside, its.frame) = (320, 8); return 0 } }
        r.waits(6)
        check("Chrome's toolbar: bookmarks under it drawn over too", r.engine.titleInView(its.window("mail")) == 121, "\(String(describing: r.engine.titleInView(its.window("mail"))))")
        check("Chrome's toolbar: there as long as a side panel is", its.barred.count == 1)
        check("Chrome's toolbar: ...the frame it draws round both then out of sight too", r.engine.pageFramed(its.window("mail")) == 8, "\(String(describing: r.engine.pageFramed(its.window("mail"))))")
        let there = its.window("mail")
        var again: Int?
        Task { _ = await r.engine.overBrowserToolbar(there, waits: 1.2) { n in again = n; return 0 } }
        r.waits(0.5)
        check("Chrome's toolbar: ...another extension opened from it as it is", again == there && its.window("mail") == there && its.barred.count == 1)
        (its.beside, its.frame) = (0, 0)
        r.waits(1.5)
        its.shows("Chrome's toolbar: ...then a popup again", "mail")
        check("Chrome's toolbar: ...told of nothing gone", its.barred.isEmpty && r.engine.pageFramed(its.window("mail")) == nil)
    }
    // Its tabs at the side, or Brave's sidebar, beside every page there: no side panel. The toolbar out once the panel's closed, or
    // the browser's settings opened in the page's own window (Brave, 2026-12-27). A side panel beside them: there as long as it is.
    do {
        let r = HostRig(), its = Chromium(r, "brave")
        (its.above, its.beside) = (120, 250)
        its.open("mail")
        r.waits(1)
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { _ in 0 } }
        r.waits(0.8)
        check("Brave's toolbar, its tabs at the side: in, its bookmarks drawn over", its.barred.count == 1 && r.engine.titleInView(its.window("mail")) == 121, "\(its.barred.count) \(String(describing: r.engine.titleInView(its.window("mail"))))")
        r.waits(2)
        its.shows("Brave's toolbar, its tabs at the side: out again", "mail")
        check("Brave's toolbar, its tabs at the side: ...none left", its.barred.isEmpty)
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { _ in its.beside = 250 + 320; return 0 } }
        r.waits(6)
        check("Brave's toolbar, its tabs at the side: there as long as a side panel is", its.barred.count == 1)
        its.beside = 250
        r.waits(1.5)
        check("Brave's toolbar, its tabs at the side: ...then out", its.barred.isEmpty)
    }
    // Edge's frame round the page there: read the first time, its window that much larger from the start the next. What's on the
    // page is held in its place before each change, by its copy.
    do {
        let r = HostRig(), its = Chromium(r, "edge"), w = r.world
        (its.above, its.frame) = (80, 4)
        var held: [String] = []
        r.engine.holdPage = { profile, copy, on in held.append("\(on.map(String.init) ?? "drawn") \(its.barred.count) \(profile == its.profile && (on == nil ? its.copy.windowOf[copy] != nil : its.copy.windowOf[copy] == its.window("mail")))"); return true }
        its.open("mail")
        r.waits(1)
        let popup = w.bounds(window: its.window("mail")) ?? .zero
        for time in ["the first time", "again"] {
            held = []
            var panel = 0, made = CGRect.zero
            Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in made = w.bounds(window: n) ?? .zero; panel = w.attach(.popover, to: n, CGRect(x: 1200, y: 100, width: 300, height: 400)); return 0 } }
            r.waits(1)
            let n = its.window("mail")
            check("Edge's frame, \(time): out of sight on three sides", r.engine.pageFramed(n) == 4 && made.minX == popup.minX - 4 && made.width == popup.width + 8 && made.maxY == popup.maxY + 4 && r.engine.titleInView(n) == 81,
                  "\(r.engine.r(made)) \(r.engine.r(popup)) \(String(describing: r.engine.titleInView(n)))")
            w.closeWindow(panel)
            r.waits(1)
            check("Edge's frame, \(time): ...none in its popup", r.engine.pageFramed(its.window("mail")) == nil && w.bounds(window: its.window("mail")) == popup, "\(r.engine.r(w.bounds(window: its.window("mail"))))")
            check("Edge's toolbar, \(time): what's on the page held before it comes, and before it goes; asked each time whether it's drawn", held == ["true 0 true", "drawn 1 true", "false 1 true", "drawn 0 true"], "\(held)")
        }
    }
    // Its last window goes as the panel opens, and macOS gives the keys to none: they aren't given back to the page just then
    // (the panel shut again). Once the panel has come and gone, as ever.
    do {
        let r = HostRig(), its = Chromium(r), w = r.world
        its.beside("Notes", "mail")
        r.waits(1)
        var menu = 0, taken: [String] = [], pressed = false
        Task {
            _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 0.5) { n in
                menu = w.attach(.popover, to: n, CGRect(x: 1100, y: 100, width: 300, height: 400))
                w.focused[its.pid] = menu
                w.calls = []
                w.closeWindow(menu)
                w.focused[its.pid] = nil
                await w.sleep(0.1)
                (taken, pressed) = (w.calls.filter { $0.hasPrefix("keys") || $0.hasPrefix("raise") }, true)
                return menu
            }
        }
        r.waits(3)
        check("A panel on its way in a split: the page takes no keys back meanwhile", pressed && taken.isEmpty, "\(taken)")
        check("...and has them once it's over", its.barred.isEmpty && w.keys == its.window("mail"), "\(r.keys)")
    }
    // In a split's pane narrower than Chrome makes such a window: it opens to fit before the toolbar comes (the page's part,
    // `widens`), and is told to go back once the panel's gone. One wide enough: told the same, nothing waited for.
    for left: CGFloat in [360, 640] {
        let r = HostRig(), its = Chromium(r), w = r.world, page = HostRig.page, what = "A panel in a pane \(Int(left)) wide"
        its.open("mail")
        func laid(_ width: CGFloat) async {
            let a = CGRect(x: page.minX, y: page.minY, width: width, height: page.height), b = CGRect(x: a.maxX + 8, y: page.minY, width: page.width - width - 8, height: page.height)
            _ = await r.engine.setLayout(main: its.target("mail"), mainRect: a, extras: [HostExtra(target: r.target("Notes"), role: .pane, rect: b)], focused: its.target("mail").id, in: r.placement,
                                         marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true })
        }
        r.run { await laid(left) }
        r.waits(0.5)
        var asked: [String] = [], panel = 0, made = CGRect.zero
        r.engine.widens = { needs in
            asked.append(needs.map { "\($0.key) \(Int($0.value.width))" }.first ?? "back")
            if left < 500 { Task { await laid(needs.isEmpty ? left : 500) } }
        }
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in made = w.bounds(window: n) ?? .zero; panel = w.attach(.popover, to: n, CGRect(x: 420, y: 160, width: 200, height: 300)); return 0 } }
        r.waits(1)
        let notes = w.windows(of: w.pid(r.bundle("Notes"))).first.flatMap { w.bounds(window: $0) } ?? .zero
        check("\(what): the window with the toolbar as wide as its pane then, nothing over the one beside it", made.width == max(left, 500) + 2 && made.maxX <= notes.minX + 2 && its.barred.count == 1,
              "\(r.engine.r(made)) \(r.engine.r(notes))")
        check("\(what): the page asked to open it", asked == ["mail 500"], "\(asked)")
        w.closeWindow(panel)
        r.waits(1.5)
        check("\(what): ...and to put it back, the page as wide as it was", asked.first == "mail 500" && asked.count > 1 && asked.dropFirst().allSatisfy { $0 == "back" } && its.barred.isEmpty
              && w.bounds(window: its.window("mail"))?.width == left + 2, "\(asked) \(r.engine.r(w.bounds(window: its.window("mail"))))")
    }
    // The same in one lower than that (`ItemBrowser.barred`): the page is held by how much lower it gets, too little in a window
    // its browser made taller than was asked. In Firefox, which makes it as low as any pane: not opened.
    for (browser, high) in [("chrome", CGFloat(200)), ("chrome", 500), ("firefox", 200)] {
        let r = HostRig(), its = Chromium(r, browser), w = r.world, page = HostRig.page, what = "A panel in \(browser)'s pane \(Int(high)) high", opens = browser == "chrome" && high < 375
        its.open("mail")
        func laid(_ height: CGFloat) async {
            let a = CGRect(x: page.minX, y: page.minY, width: page.width, height: height), b = CGRect(x: page.minX, y: a.maxY + 8, width: page.width, height: page.height - height - 8)
            _ = await r.engine.setLayout(main: its.target("mail"), mainRect: a, extras: [HostExtra(target: r.target("Notes"), role: .pane, rect: b)], focused: its.target("mail").id, in: r.placement,
                                         marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true })
        }
        r.run { await laid(high) }
        r.waits(0.5)
        var need: CGFloat = -1, panel = 0, made = CGRect.zero
        r.engine.widens = { needs in
            guard let n = needs["mail"]?.height else { if opens { Task { await laid(high) } }; return }
            need = n
            if n > high { Task { await laid(n) } }
        }
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in made = w.bounds(window: n) ?? .zero; panel = w.attach(.popover, to: n, CGRect(x: 420, y: 160, width: 200, height: 300)); return 0 } }
        r.waits(1)
        check("\(what): \(opens ? "opened first, by just what its window lacks" : "as it is")", opens ? made.height == 375 && need > high : made.height < 375 || high > 375, "\(r.engine.r(made)) \(need)")
        if !opens { check("\(what): ...no more height asked", need == 0, "\(need)") }
        w.closeWindow(panel)
        r.waits(1.5)
        check("\(what): ...as high as it was after", its.barred.isEmpty && r.engine.hosts[its.target("mail").id]?.rect?.height == high, "\(String(describing: r.engine.hosts[its.target("mail").id]?.rect))")
    }
    // The browser has an ordinary window of the person's behind the page (Brave opens their last ones at the first press): macOS
    // gives that one the keys as the toolbar's closes, some ms after the page's own had them. One in front of the page keeps them.
    for (late, lies) in [(0.01, "between it and Margin's base"), (0.05, "behind Margin"), (0.2, "between it and Margin's base"), (0.05, "in front of it")] {
        let r = HostRig(), its = Chromium(r), w = r.world, what = "Chrome's toolbar out again, a window of its \(lies) given the keys \(Int(late * 1000)) ms later"
        its.open("mail")
        r.waits(1)
        var panel = 0, theirs = 0
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in panel = w.attach(.popover, to: n, CGRect(x: 1200, y: 100, width: 300, height: 400)); return 0 } }
        r.waits(1)
        w.onDestroyed = { _, n in
            guard n != panel, theirs == 0 else { return }
            theirs = w.newWindow(of: its.pid, CGRect(x: 400, y: 200, width: 700, height: 500), quietly: true)
            w.after(late) {
                if lies == "in front of it" { w.puts(theirs, over: its.window("mail")) } else if lies == "behind Margin" { w.puts(theirs, under: FakeHostWorld.marginWindow) } else { w.puts(theirs, under: its.window("mail")) }
                w.takesKeys(pid: its.pid, window: theirs)
            }
        }
        w.closeWindow(panel)
        r.waits(0.7)
        check("\(what): \(lies == "in front of it" ? "left with it" : "the page has them again")", theirs != 0 && w.front == its.pid && w.keys == (lies == "in front of it" ? theirs : its.window("mail")), "\(r.order), keys \(r.keys)")
    }
    // An extension that opens a page of its own, in front of the item's in its window: into another window at once.
    do {
        let r = HostRig(), its = Chromium(r)
        its.open("mail")
        r.waits(1)
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { _ in its.behind = true; return 0 } }
        r.waits(0.6)
        check("Chrome's toolbar: a page of the extension's own in front: out at once, not once a panel has had its time", its.barred.isEmpty)
        its.shows("Chrome's toolbar: ...the page as it was", "mail")
    }
    // Beside another page of the same browser's: that one's window had the keys for a moment as the panel was on its way (raised
    // with it), was taken for the pane in use, and the panel shut as it came. Once it's there, its keys count again (⌘`).
    do {
        let r = HostRig(), its = Chromium(r), w = r.world, panes = r.panes(2), mail = its.target("mail"), news = its.target("news")
        its.open("news")
        its.open("mail")
        r.run { _ = await r.engine.setLayout(main: mail, mainRect: panes[0], extras: [HostExtra(target: news, role: .pane, rect: panes[1])], focused: mail.id, in: r.placement,
                                             marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true }) }
        r.waits(1)
        var turned: [HostID] = [], panel = 0
        r.engine.onTurn = { turned.append($0) }
        @MainActor func raised() async {
            _ = await r.engine.hosts[news.id]?.ax.raise(pid: its.pid, window: its.window("news")) { true }
            _ = w.keysOnly(pid: its.pid, window: its.window("news"), from: [])
        }
        Task {
            _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in
                await raised()
                await w.sleep(0.4)
                panel = w.attach(.popover, to: n, CGRect(x: 500, y: 100, width: 300, height: 400))
                return 0
            }
        }
        r.waits(3)
        check("Chrome's toolbar in a split: the other page's window with the keys meanwhile: not the pane in use for that", turned.isEmpty && its.barred.count == 1 && w.order().contains(panel), "\(turned) \(r.order)")
        w.closeWindow(panel)
        r.waits(2)
        check("Chrome's toolbar in a split: ...then as it was", its.barred.isEmpty && r.engine.shown == mail.id && Set(r.engine.visible.keys) == [mail.id, news.id], "\(r.order)")
        r.run { await raised() }
        r.waits(1)
        check("Chrome's toolbar in a split: ...its keys counted again after", turned == [news.id], "\(turned)")
    }
    // In the lower pane its toolbar goes no higher than its title bar did, its page lower for that: it stood over the pane above.
    // In the upper one there's room. The other pane pressed with the panel open: closed.
    for low in [true, false] {
        let r = HostRig(), its = Chromium(r), w = r.world, page = HostRig.page, what = "Chrome's toolbar in the \(low ? "lower" : "upper") pane"
        let halves = [CGRect(x: page.minX, y: page.minY, width: page.width, height: 400), CGRect(x: page.minX, y: page.minY + 440, width: page.width, height: page.height - 440)]
        let mail = its.target("mail"), notes = r.target("Notes")
        r.open("Notes")
        its.open("mail")
        r.run { _ = await r.engine.setLayout(main: mail, mainRect: halves[low ? 1 : 0], extras: [HostExtra(target: notes, role: .pane, rect: halves[low ? 0 : 1])], focused: mail.id, in: r.placement,
                                             marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true }) }
        r.waits(1)
        let popup = w.bounds(window: its.window("mail")) ?? .zero
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in _ = w.attach(.popover, to: n, CGRect(x: 1200, y: low ? 600 : 400, width: 300, height: 300)); return 0 } }
        r.waits(1)
        let its88 = w.bounds(window: its.window("mail")) ?? .zero
        check("\(what): \(low ? "as high as its title bar was" : "all of it above its page")", its.barred.count == 1 && its88.maxY == popup.maxY && (low ? its88 == popup : its88.minY == popup.minY - 55 || its88.minY < popup.minY), "\(r.engine.r(popup)) \(r.engine.r(its88))")
        // (The upper one's panel goes on over the gap and the bar of the pane below, which Margin draws in front.)
        check("\(what): its panel whole, Margin out of its way where it reaches past its pane", r.margin.through == (low ? [] : [CGRect(x: 1200, y: 400, width: 300, height: 300)]), "\(r.margin.through)")
        r.run { await r.engine.focus(notes.id) }
        r.waits(1)
        check("\(what): ...Margin whole again after it", r.margin.through.isEmpty, "\(r.margin.through)")
        check("\(what): ...the other pane pressed: closed", its.barred.isEmpty && r.engine.hungOver == nil && r.engine.shown == notes.id, "\(its.barred) \(r.order)")
        check("\(what): ...its page where it was", w.bounds(window: its.window("mail")) == popup, "\(r.engine.r(w.bounds(window: its.window("mail"))))")
    }
    // A press in Margin beside the panel; another item picked, one opened anew, its row closed, with it open.
    for what in ["a press beside it", "an app picked", "another page opened", "its row closed"] {
        let r = HostRig(), its = Chromium(r), w = r.world
        r.open("Notes")
        its.open("mail")
        r.waits(1)
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 1.2) { n in _ = w.attach(.popover, to: n, CGRect(x: 1200, y: 100, width: 300, height: 400)); return 0 } }
        r.waits(1)
        check("Chrome's toolbar: a panel open, before \(what)", its.barred.count == 1 && r.engine.hungOver != nil)
        switch what {
        case "an app picked": r.open("Notes")
        case "another page opened": its.open("news")
        case "its row closed": its.close("mail")
        default: r.engine.shutToolbar()
        }
        r.waits(1)
        check("Chrome's toolbar: \(what): out at once", its.barred.isEmpty && r.engine.hungOver == nil, "\(its.barred)")
        switch what {
        case "an app picked":
            r.shows("Chrome's toolbar: ...the app shown", "Notes")
            check("Chrome's toolbar: ...the page's window made out of sight, without the keys", its.asides == [false, true], "\(its.asides)")
            its.open("mail")
            its.shows("Chrome's toolbar: ...the page back as it was", "mail")
        case "another page opened": its.shows("Chrome's toolbar: ...that page shown", "news")
        case "its row closed": check("Chrome's toolbar: ...nothing of its left", !w.windows(of: its.pid).contains { w.bounds(window: $0) != nil }, "\(w.windows(of: its.pid))")
        default: its.shows("Chrome's toolbar: ...the page back", "mail")
        }
    }
    // Its copy or browser refusing: the page stays as it is; back, asked again.
    do {
        let r = HostRig(), its = Chromium(r)
        its.open("mail")
        r.waits(1)
        its.refusesToolbar = true
        let was = its.window("mail")
        var answer: Bool??
        Task { answer = .some(await r.engine.overBrowserToolbar(was, waits: 1.2) { _ in 0 }) }
        r.waits(1)
        check("Chrome's toolbar: refused: said, nothing pressed", answer == .some(nil) && its.window("mail") == was)
        its.shows("Chrome's toolbar: ...the page as it was", "mail")
        (its.refusesToolbar, its.refusesPopups) = (false, 2)
        Task { _ = await r.engine.overBrowserToolbar(was, waits: 0.2) { _ in 0 } }
        r.waits(2)
        its.shows("Chrome's toolbar: no popup at first: asked again", "mail")
        its.refusesPopups = 9
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 0.2) { _ in 0 } }
        r.waits(3)
        check("Chrome's toolbar: never a popup again: the page shown, all of the toolbar drawn over", r.engine.shown == its.target("mail").id && r.engine.titleInView(its.window("mail")) == 88)
        its.refusesPopups = 0
        Task { _ = await r.engine.overBrowserToolbar(its.window("mail"), waits: 0.2) { _ in 0 } }
        r.waits(2)
        its.shows("Chrome's toolbar: ...out of it the next time", "mail")
    }
}

// ---- Margin quits with its Safari ----

private func marginQuits() {
    // Its pages closed by their copies first (it would open them again at its next start), then Safari, then its saved toolbars
    // as the person has them.
    do {
        let r = HostRig(), w = r.world
        var repaired: [Bool] = []
        r.engine.options.safariBareRepair = { _, ended in MainActor.assumeIsolated { repaired.append(ended) }; return [] }
        r.open("page")
        r.open("page Work")
        r.waits(1)
        let pid = r.its
        r.quit()
        let closes = w.calls.indices.filter { w.calls[$0].hasPrefix("copy close") }, quit = w.calls.firstIndex(of: "terminate \(pid)") ?? -1
        check("Margin quits: its pages closed first, then Safari quits", r.copy.closed.sorted() == [7914, 7915] && closes.allSatisfy { $0 < quit } && !w.processRuns(pid: pid), "\(w.calls.suffix(6))")
        check("Margin quits: ...its toolbars given back to the person", repaired.last == true, "\(repaired)")
    }
    // A sign-in window a page opened is closed first too: Safari would bring it back at its next start.
    do {
        let r = HostRig(), w = r.world
        r.open("page")
        r.waits(1)
        let popup = w.newWindow(of: r.its, CGRect(x: 700, y: 300, width: 500, height: 600)), pid = r.its
        r.waits(1)
        r.quit()
        let close = w.calls.firstIndex(of: "close \(popup)") ?? .max, quit = w.calls.firstIndex(of: "terminate \(pid)") ?? -1
        check("Margin quits: a page's popup closed before Safari quits", close < quit && !w.processRuns(pid: pid), "\(w.calls.suffix(5))")
    }
    // A page still being made as Margin quits: its window is closed before Safari is asked to quit. Closed meanwhile, Safari
    // never got to the end of its quit, with no window left, and its extension started Margin again (2026-12-24).
    for since in [0.02, 0.2, 0.3] {
        let r = HostRig(), w = r.world, copy = r.copy
        r.open("page")
        r.open("Notes")
        r.waits(1)
        r.engine.closeSafariWindow = { _, id in let done = await copy.close(id); w.calls.append("closed \(id)"); return done }
        (copy.takes, copy.bounds) = (0.25, CGRect(x: 120, y: 120, width: 100, height: 100)) // (not one it takes for a page's: looked for still)
        let pid = r.its, asked = copy.asked.count
        r.pick("page Work")
        while copy.asked.count == asked { r.pass(0.005) }
        r.pass(since)
        r.quit()
        let quit = w.calls.firstIndex(of: "terminate \(pid)") ?? -1, closed = w.calls.indices.filter { w.calls[$0].hasPrefix("closed ") || w.calls[$0].hasPrefix("copy close") }
        check("Margin quits: a page asked for \(since) s before: its window closed, then Safari quits", Set(copy.closed) == [7914, 7915] && closed.allSatisfy { $0 < quit } && !w.processRuns(pid: pid), "\(copy.closed) \(w.calls.suffix(8))")
    }
    // A Safari that never quits doesn't keep Margin.
    do {
        let r = HostRig(), w = r.world
        w.runsOn = [safari]
        r.open("page")
        let t0 = w.clock
        r.quit()
        check("Margin quits: a Safari that doesn't: given up in good time", w.clock - t0 < 15, "\(w.clock - t0) s")
    }
    // A copy that doesn't answer any more holds nothing up.
    do {
        let r = HostRig()
        r.open("page")
        r.copy.closes = false
        let pid = r.its, t0 = r.world.clock
        r.quit()
        check("Margin quits: a page's copy that doesn't close it: Safari quits all the same", !r.world.processRuns(pid: pid) && r.world.clock - t0 < 2, "\(r.world.clock - t0) s")
    }
    // A download under way: Safari asks, and is left to the person with its question.
    do {
        let r = HostRig(), w = r.world
        (w.asksAtQuit, w.asksByAlert) = ([safari], [safari])
        r.open("page")
        r.open("Notes")
        let pid = r.its
        r.quit()
        check("Margin quits: Safari asks (a download): in front with it, left running", w.processRuns(pid: pid) && w.front == pid && w.questions[pid] != nil && !w.hidden.contains(pid),
              "\(r.order), \(r.front) in front")
    }
}
