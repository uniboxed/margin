// The engine (HostEngine.swift) with other apps as they are: slow, stuck, of a size of their own, asking about unsaved work,
// quitting, open already, on another Desktop. On the stand-in's world with the kit of windowed-engine-tests.swift, part of
// tests.swift's run; what every app does (opened, switched to, side by side, closed) is checked there. "Mail" and the others
// that macOS doesn't have here are apps of the test's own (test.Mail).
import AppKit
import Foundation
import MarginCore

private let mail = "test.Mail"
private typealias Sets = (FakeHostWorld) -> Void

private extension HostRig {
    // `names` opened, each once, the last one shown, for longer than anything of an app's start still goes on.
    convenience init(_ first: String, _ more: String..., marker: URL? = nil, sets: Sets = { _ in }) {
        self.init(marker: marker)
        sets(world)
        for n in [first] + more { open(n) }
        waits(1)
    }
    func waits(_ seconds: Double) { let world = world; hostRun { await world.sleep(seconds) } } // (in one step: `pass`, a frame at a time, costs far more)
    func sooner() { (engine.options.launchWait, engine.options.windowWait) = (4, 5) } // (given up after 10 s and 12: this long is enough here)
    func count(_ call: String) -> Int { world.acts.filter { $0.hasPrefix(call) }.count }
    func runs(_ name: String) -> Bool { world.pid(bundle(name)) != 0 }
    // The places a person sees its window in while `body` runs.
    func places(_ name: String, _ body: () -> Void) -> [CGRect] {
        var seen: [CGRect] = []
        world.onClock = { [weak self] in
            guard let self, let f = frame(name), inView.prefix(while: { $0 != "Margin" }).contains(name), f != seen.last else { return }
            seen.append(f)
        }
        body()
        world.onClock = nil
        return seen
    }
}
private let gaveUp = HostResult.failed(.superseded, "another item was picked")
private let notInFront = HostResult.failed(.place, "its window didn't come in front")
private let openOutside = HostResult.failed(.outside, "\(mail) is already open outside Margin. Its windows were left in place.")

func engineAppsTests() {
    comingUp()
    givenUp()
    neverInFront()
    ownSizes()
    ownStates()
    fullAtStart()
    windowsClosed()
    rowsClosed()
    ending()
    marginQuits()
    afterACrash()
    personsOwn()
    otherDesktops()
    foundHere()
}

// ---- how one comes up ----

private func comingUp() {
    // Slow, a splash first, no window until its Dock icon is clicked, stuck: its loader over the page until its window is
    // there, asked for once, and nothing told of what went before.
    let slow: [(String, Sets, ClosedRange<Double>)] = [
        ("its window 3 s late", { $0.windowTakes[mail] = 3 }, 3.1...3.3),
        ("a splash for a second, its window after that", { $0.splash[mail] = (CGSize(width: 400, height: 300), 1) }, 0.3...0.5),
        ("a splash, its window long after", { ($0.splash[mail], $0.windowTakes[mail]) = ((CGSize(width: 400, height: 300), 1), 2.5) }, 2.6...2.8),
        ("no window until its Dock icon is clicked", { $0.windowOnClick = [mail] }, 1.6...1.9),
        ("it hangs for 3 s as it starts", { $0.hangsAtStart[mail] = 3 }, 3...3.3),
        ("its window there 1.5 s before Accessibility lists it", { $0.listedAfter[mail] = 1.5 }, 0.3...0.6),
    ]
    for (what, sets, takes) in slow {
        let r = HostRig("Notes", sets: sets), t0 = r.world.clock, got = r.open("Mail"), took = r.world.clock - t0 - HostRig.moment
        check("coming up: \(what): shown as it comes", got == .shown(r.id("Mail"), placed: true) && takes.contains(took) && r.loading.suffix(2) == ["Mail", ""], "\(got) after \(took) s, \(r.loading)")
        r.waits(4)
        r.shows("coming up: ...\(what): over the page, with the keys", "Mail")
        check("coming up: ...\(what): started once, nothing else told", r.count("launch \(mail)") == 1 && r.told.suffix(4) == ["parked Notes", "opened Mail", "revealed Mail", "shown Mail"], "\(r.told)")
    }
    // Nothing to show: said, the keys Margin's. What comes all the same later is taken in where it's no trouble, under Margin's
    // page; and its next pick shows it.
    let none: [(String, Sets, HostResult, ClosedRange<Double>)] = [
        ("it shows no window", { $0.windowless = [mail] }, .failed(.window, "showed no window"), 5...5.3),
        ("it can't be started", { $0.fail = ["launch"] }, .failed(.launch, "couldn't be started"), 0...0.05),
        ("it takes 6 s to start", { $0.startTakes[mail] = 6 }, .failed(.launch, "didn't start within 4 s"), 4...4.1),
    ]
    for (what, sets, why, takes) in none {
        let r = HostRig("Notes"), t0 = r.world.clock
        r.sooner()
        sets(r.world)
        let got = r.open("Mail"), took = r.world.clock - t0 - HostRig.moment
        check("coming up: \(what): said so", got == why && takes.contains(took) && r.told.last?.hasPrefix("failed Mail") == true, "\(got) after \(took) s")
        r.shows("coming up: ...\(what): nothing seen, the keys Margin's")
        r.open("Notes")
        r.waits(10)
        if r.runs("Mail"), r.world.windows(of: r.pid("Mail")).isEmpty { r.world.newWindow(of: r.pid("Mail")) }
        r.waits(1)
        r.shows("coming up: ...\(what): another picked since: that one stays in view", "Notes")
        guard r.runs("Mail") else { continue }
        check("coming up: ...\(what): there after all: under Margin's page, in its place", r.order == "Notes, Margin, Mail" && r.fits("Mail"), "\(r.order) \(r.at("Mail"))")
        let did = r.during { r.open("Mail") }
        r.shows("coming up: ...\(what): and shown at its next pick", "Mail")
        check("coming up: ...\(what): not started again", !did.calls.contains { $0.hasPrefix("launch") }, "\(did.calls)")
    }
    // (The person clicked its Dock icon: they want to see it.)
    do {
        let r = HostRig("Notes", sets: { $0.windowless = [mail] })
        r.sooner()
        r.open("Mail")
        r.world.newWindow(of: r.pid("Mail"))
        r.world.openFromOutside(r.pid("Mail"))
        r.waits(1)
        r.shows("coming up: its window made by a click on its Dock icon, long after: its row picked", "Mail")
    }
}

// ---- another one picked meanwhile ----

private func givenUp() {
    // At each step of its start: asked for, its process there, its window, that placed, brought in front.
    for ms in [0, 60, 150, 360, 380, 390, 405, 420] {
        let r = HostRig(), first = r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.open("Notes")
        r.waits(1)
        r.shows("given up: another picked \(ms) ms after an app new here: that one, with the keys", "Notes")
        check("given up: ...\(ms) ms: the first is there too, under Margin's page, and nothing failed", r.order == "Notes, Margin, Mail" && r.fits("Mail") && r.told.allSatisfy { !$0.hasPrefix("failed") }
              && (first.result == gaveUp || ms > 390), "\(r.order) \(r.at("Mail")) \(r.told) \(String(describing: first.result))")
    }
    // Many make themselves the front app as they come; and the first one picked again, as it goes to and fro.
    for ms in [150, 380] {
        let r = HostRig("Calculator", sets: { $0.comesForward = [mail] })
        r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.open("Notes")
        r.shows("given up: \(ms) ms after one that puts itself in front: the one picked has the keys", "Notes")
        r.waits(1)
        r.shows("given up: ...\(ms) ms: and keeps them", "Notes")
    }
    for ms in [30, 200, 385] {
        let r = HostRig("Calculator")
        r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.pick("Notes")
        r.waits(0.05)
        r.open("Mail")
        r.waits(1)
        r.shows("given up: another picked after \(ms) ms, then the first again: that one", "Mail")
        check("given up: ...\(ms) ms: started once", r.count("launch \(mail)") == 1)
    }
    // At a switch, which takes 24 ms; and quicker than any is done, as with an arrow key held in the sidebar.
    let r = HostRig("Mail", "Calculator", "Notes")
    for ms in [0, 4, 8, 14, 20, 26] {
        r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.open("Calculator")
        r.shows("given up: another picked \(ms) ms into a switch: that one", "Calculator")
        r.open("Notes")
    }
    for name in ["Mail", "Calculator", "Notes", "Mail", "Calculator"] { r.pick(name); r.waits(0.015) }
    r.waits(0.5)
    r.shows("given up: five picked 15 ms apart: the last", "Calculator")
    check("given up: ...nothing told as failed", !r.told.contains { $0.hasPrefix("failed") }, "\(r.told)")
    // A split of it and another, given up for another tab of the page that's shown: that asks for no window, and what's placed
    // next (the sidebar, the split's own page area) put the one shown at the half it was to have.
    for (shown, other) in [("page", "Notes"), ("Notes", "Mail")] {
        var late = 0
        defer { check("given up: ...a split of \(shown) and \(other) given up under way too", late > 0) }
        for ms in [0, 2, 4, 6, 8, 10] {
            let r = HostRig(other, shown), t0 = r.world.clock, pane = r.panes(2)
            let got = r.run { await r.engine.setLayout(main: r.target(shown), mainRect: pane[0], extras: [HostExtra(target: r.target(other), role: .pane, rect: pane[1])], focused: r.id(shown),
                                                       in: r.placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: r.world.current, wanted: { r.world.clock - t0 < Double(ms) / 1000 }) }
            r.waits(0.5)
            guard got?[r.id(shown)] == gaveUp else { continue } // (there by then)
            if ms > 0 { late += 1 }
            r.pageGoes(r.placement.page)
            r.shows("given up: \(shown) shown, a split of it and \(other) given up after \(ms) ms: \(shown) alone still", shown)
            check("given up: ...\(ms) ms: over the whole page area at the next placing", r.fits(shown), "\(r.at(shown)) \(String(describing: got))")
        }
    }
}

// ---- one that won't come in front ----

private func neverInFront() {
    do {
        let r = HostRig("Mail", "Notes"), pid = r.pid("Mail"), t0 = r.world.clock
        r.world.hangs(pid, for: 5)
        let got = r.open("Mail")
        check("stuck: an app that answers nothing is picked: said so after 1.5 s", got == notInFront && (1.5...1.7).contains(r.world.clock - t0 - HostRig.moment), "\(got) \(r.world.clock - t0)")
        r.shows("stuck: ...what was shown before is there, with the keys", "Notes")
        r.waits(6)
        r.shows("stuck: ...still so once it answers again, late as it is", "Notes")
        r.open("Mail")
        r.shows("stuck: ...then it's there at its next pick", "Mail")
    }
    // The one shown has a window of its own over it (its settings): over it still, once it's back. That one went under Margin's
    // page, till its row was picked again.
    do {
        let r = HostRig("Mail", "Notes"), its = r.world.newWindow(of: r.pid("Notes"), CGRect(x: 600, y: 300, width: 500, height: 400))
        r.waits(1)
        check("stuck: its own window over the one shown", r.inView.prefix(2) == ["Notes 2", "Notes"], r.order)
        r.world.hangs(r.pid("Mail"), for: 5)
        r.open("Mail")
        r.waits(3)
        check("stuck: ...there again after a pick that failed, over it", r.inView.prefix(2) == ["Notes 2", "Notes"] && r.world.wins[its]?.out == false, r.order)
    }
    do {
        let r = HostRig("Mail")
        r.world.hangs(r.pid("Mail"), for: 4)
        r.pageGoes(CGRect(x: 400, y: 74, width: 1302, height: 1025))
        r.waits(8)
        r.shows("stuck: the sidebar made wider meanwhile: in its new place once it answers again", "Mail")
    }
    // (Its window isn't raised by Accessibility's action: its app made the front one brings it.)
    do {
        let r = HostRig("Mail", "Notes")
        r.world.unraisable.insert(r.window("Mail"))
        r.open("Mail")
        r.shows("stuck: a window that takes no raise: in front all the same", "Mail")
    }
}

// ---- sizes of its own ----

private func ownSizes() {
    func size(_ w: CGFloat, _ h: CGFloat) -> CGSize { CGSize(width: w, height: h) }
    // Where it is over the page, and once the sidebar is hidden (the page 200 pt wider).
    let kinds: [(String, Sets, String, String)] = [
        ("one size", { $0.fixedSize[mail] = size(480, 632) }, "756,271 480×632", "656,271 480×632"),
        ("one size, wider than the page", { $0.fixedSize[mail] = size(1500, 700) }, "286,237 1500×700", "146,237 1500×700"),
        ("a largest size", { $0.maxSize[mail] = size(900, 700) }, "546,237 900×700", "446,237 900×700"),
        ("a smallest size, wider than the page", { $0.minSize[mail] = size(1500, 600) }, "286,70 1500×1033", "86,70 1620×1033"),
        ("a shape of its own, half as wide as high", { $0.aspect[mail] = 0.5 }, "738,70 517×1033", "638,70 517×1033"),
        ("it says it can be sized, and keeps its size", { ($0.minSize[mail], $0.maxSize[mail]) = (size(408, 760), size(408, 760)) }, "792,207 408×760", "692,207 408×760"),
    ]
    for (what, sets, there, wider) in kinds {
        let r = HostRig("Mail", sets: sets)
        r.shows("its own size: \(what): shown", "Mail")
        check("its own size: ...\(what): in the middle of the page", r.at("Mail") == there, r.at("Mail"))
        r.open("Notes")
        r.waits(1)
        let seen = r.places("Mail") { r.open("Mail"); r.waits(1) }
        check("its own size: ...\(what): not moved again at a switch back", seen.map { r.engine.r($0) } == [there], "\(seen)")
        r.pageGoes(CGRect(x: 90, y: 74, width: 1612, height: 1025))
        r.waits(1)
        check("its own size: ...\(what): in the middle again with the sidebar hidden", r.at("Mail") == wider, r.at("Mail"))
    }
    // The page can be made no narrower than an app shown takes (the sidebar's edge stops there).
    do {
        let r = HostRig("Mail", sets: { $0.minSize[mail] = size(1500, 600) })
        check("its own size: a smallest one is known to the page", r.engine.minimum(of: r.id("Mail"))?.width == 1492 && r.margin.minimums > 0, "\(String(describing: r.engine.minimum(of: r.id("Mail"))))")
    }
}

// ---- into a full screen by itself as it starts (Apple TV, 2026-12-25) ----

private func fullAtStart() {
    // `asks`: with a sheet on it 0.3 s later.
    func rig(asks: Bool, known: Bool = false, after wait: Double = 0) -> (HostRig, () -> [HostVeil]) {
        let r = HostRig("Notes")
        var veils: [HostVeil] = []
        r.world.goesAlong = true
        r.engine.goesFull = { _ in known }
        r.engine.veilChanged = { if veils.last != $0 { veils.append($0) } }
        r.world.onStartedWindow = { [weak r] n in
            guard let w = r?.world, let pid = w.wins[n]?.pid, w.apps[pid]?.bundle == mail else { return }
            func goes() { w.applyFullScreen(pid: pid, window: n, true) }
            if wait == 0 { goes() } else { w.after(wait) { goes() } }
            if asks { w.after(wait + 0.3) { w.asks(pid, over: n) } }
        }
        return (r, { veils })
    }
    func gone(_ r: HostRig, _ veils: [HostVeil]) -> Bool { veils.last == .down && !r.world.frozen && r.world.wins[r.window("Mail")]?.fullScreen == false && r.world.current == FakeHostWorld.marginSpace }
    // (Its window there before it goes: found as an ordinary one, being put in place, or shown already.)
    for wait in [0.05, 0.12, 0.3, 0.8, 1.5] { for asks in [false, true] {
        let (r, veils) = rig(asks: asks, after: wait)
        r.pick("Mail")
        r.pass(5)
        if asks { r.world.answers(r.pid("Mail")); r.pass(4) }
        r.shows("full screen \(wait) s after its window\(asks ? ", a question on it" : ""): over the page, with the keys", "Mail")
        check("full screen \(wait) s after its window\(asks ? ", a question on it" : ""): the veil gone", gone(r, veils()), "\(veils()) \(r.world.frozen)")
    } }
    do { // (Later than that it's the person's: a film's own button.)
        let (r, veils) = rig(asks: false, after: 5)
        r.open("Mail")
        r.pass(8)
        check("full screen long after its start: left in it", r.world.wins[r.window("Mail")]?.fullScreen == true && veils().isEmpty, "\(veils())")
    }
    for known in [false, true] {
        let (r, veils) = rig(asks: false, known: known)
        var told: [Bool] = [], loose = 0
        r.engine.wentFull = { _, full in told.append(full) }
        // (Out of it only with Margin's Desktop in view, or its way out is seen over everything.)
        r.world.onClock = { [weak r] in
            guard let w = r?.world, let n = w.main[r?.pid("Mail") ?? 0], w.wins[n]?.fullScreen == false, veils().last == .down, w.wins[n]?.frame == FakeHostWorld.defaultFrame, w.inView(n) else { return }
            loose += 1
        }
        r.open("Mail")
        r.world.onClock = nil
        r.shows("full screen at its start\(known ? ", known to" : ""): it comes up over the page, with the keys", "Mail")
        r.waits(1)
        check("full screen at its start\(known ? ", known to" : ""): under Margin's veil, which is gone after, and told", gone(r, veils()) && veils().first == .up(through: []) && told == [true] && loose == 0, "\(veils()) \(told) \(loose)")
    }
    do { // known to, and it comes up as an ordinary window
        let r = HostRig("Notes")
        var told: [Bool] = [], veils: [HostVeil] = []
        r.engine.goesFull = { _ in true }
        r.engine.wentFull = { _, full in told.append(full) }
        r.engine.veilChanged = { if veils.last != $0 { veils.append($0) } }
        r.open("Mail")
        r.shows("full screen at its start: no longer: over the page all the same", "Mail")
        r.waits(1)
        check("full screen at its start: no longer: told, the veil gone", told == [false] && veils.last == .down && !r.world.frozen, "\(told) \(veils)")
    }
    do { // remembered, and not forgotten at the first ordinary start
        var left: Int? = FullAtStart.after(nil, full: true), starts = 0
        while FullAtStart.goes("com.example.films", left), starts < 20 { left = FullAtStart.after(left, full: false); starts += 1 }
        check("full screen at its start: forgotten after five ordinary ones in a row", starts == 5 && FullAtStart.after(1, full: true) == 5, "\(starts)")
        check("full screen at its start: Apple TV always counts, an unknown app doesn't", FullAtStart.goes("com.apple.TV", 0) && !FullAtStart.goes("com.example.films", nil))
    }
    do { // it asks something: as long as the person takes, seen where it is
        let (r, veils) = rig(asks: true)
        let files = r.world.start("test.Files", in: FakeHostWorld.desktop)
        let p = r.pick("Mail")
        r.pass(12)
        let pid = r.pid("Mail"), at = r.world.questions[pid].flatMap { r.world.wins[$0.window]?.frame }
        check("a question in its full screen: waited for, seen through the veil, the keys its own", p.result == nil && at != nil && veils().last == .up(through: [at ?? .zero]) && r.world.front == pid && !r.world.frozen, "\(veils()) \(String(describing: p.result))")
        r.world.answers(pid)
        r.world.after(0.4) { [weak r] in r?.world.comesFront(files) } // (macOS puts another in front as its full screen goes)
        r.pass(4)
        r.shows("a question in its full screen: answered: over the page, with the keys", "Mail")
        check("a question in its full screen: answered: the veil gone", gone(r, veils()), "\(veils())")
    }
    do { // another item picked meanwhile, then this one again
        let (r, veils) = rig(asks: true)
        r.pick("Mail")
        r.pass(3)
        r.pick("Notes")
        r.pass(3)
        r.shows("a question in its full screen: another item picked: that one", "Notes")
        check("a question in its full screen: another item picked: Margin's Desktop, no veil", veils().last == .down && r.world.current == FakeHostWorld.marginSpace && !r.world.frozen, "\(veils())")
        r.pick("Mail")
        r.pass(3)
        check("a question in its full screen: picked again: the question again", veils().last.map { if case .up(let t) = $0 { !t.isEmpty } else { false } } == true && r.world.front == r.pid("Mail"), "\(veils())")
        r.world.answers(r.pid("Mail"))
        r.pass(4)
        r.shows("a question in its full screen: picked again and answered: over the page", "Mail")
        check("a question in its full screen: ...the veil gone", gone(r, veils()), "\(veils())")
    }
    do { // the person goes to another app meanwhile, and comes back
        let (r, veils) = rig(asks: true)
        let files = r.world.start("test.Files", in: FakeHostWorld.desktop)
        r.pick("Mail")
        r.pass(3)
        r.world.personTabs(to: files)
        r.world.current = FakeHostWorld.desktop
        r.pass(0.3)
        check("a question in its full screen: another app picked: the veil gone at once, that app left in front", veils().last == .down && r.world.front == files && !r.world.frozen, "\(veils())")
        r.pass(3)
        check("a question in its full screen: ...and it stays so", veils().last == .down && r.world.front == files && r.world.current == FakeHostWorld.desktop, "\(veils())")
        r.world.current = FakeHostWorld.marginSpace
        r.world.comesFront(FakeHostWorld.own)
        r.pass(3)
        check("a question in its full screen: ...back in Margin: the question again", veils().last.map { if case .up(let t) = $0 { !t.isEmpty } else { false } } == true && r.world.front == r.pid("Mail"), "\(veils())")
        r.world.answers(r.pid("Mail"))
        r.pass(4)
        r.shows("a question in its full screen: ...answered: over the page", "Mail")
        check("a question in its full screen: ...no veil left", gone(r, veils()), "\(veils())")
    }
    do { // it quits while it asks
        let (r, veils) = rig(asks: true)
        r.pick("Mail")
        r.pass(3)
        r.world.answers(r.pid("Mail"), quits: true)
        r.pass(4)
        check("a question in its full screen: it quits: the veil gone, Margin's Desktop", veils().last == .down && !r.world.frozen && r.world.current == FakeHostWorld.marginSpace, "\(veils())")
    }
}

// ---- minimized, or in a full screen of its own ----

private func ownStates() {
    func fills(_ r: HostRig, _ n: Int) { // the person's ⌃⌘F, or its green button
        let pid = r.pid("Mail")
        r.world.applyFullScreen(pid: pid, window: n, true, slides: false)
        for note in [HostAXNote.moved, .resized] { r.world.note(note, pid, n) }
    }
    // As it was left the last time.
    let left: [(String, (FakeHostWorld, Int) -> Void)] = [
        ("in full screen: out of it", { w, n in w.applyFullScreen(pid: w.wins[n]?.pid ?? 0, window: n, true, slides: false) }),
        ("minimized: back", { w, n in w.wins[n]?.minimized = true }),
    ]
    for (what, sets) in left {
        let r = HostRig("Notes")
        r.world.onStartedWindow = { [weak r] n in if let r { sets(r.world, n) } }
        r.open("Mail")
        r.shows("its own state: it comes up \(what), over the page", "Mail")
    }
    do {
        let r = HostRig("Mail")
        fills(r, r.window("Mail"))
        r.waits(3)
        r.shows("its own state: made full screen while shown: out of it, over the page again", "Mail")
    }
    // A film's own button, in a page or an app, long after it came: left in it, back in its place once it's out.
    for beside in [false, true] {
        let r = HostRig("Notes", "Mail"), n = r.window("Mail"), pid = r.pid("Mail"), what = "its own state: into a full screen by its own button\(beside ? ", beside another" : "")"
        if beside { r.split(["Mail", "Notes"], focused: "Mail") }
        r.waits(5)
        let at = r.world.bounds(window: n)
        var veils = 0, said: Set<Int> = []
        r.engine.veilChanged = { if case .up = $0 { veils += 1 } }
        r.engine.fulls = { said = $0 }
        func goes(_ on: Bool) {
            r.world.applyFullScreen(pid: pid, window: n, on)
            for note in [HostAXNote.moved, .resized] { r.world.note(note, pid, n) }
        }
        let did = r.during { goes(true); r.waits(20) }
        check("\(what): left in it", r.world.wins[n]?.fullScreen == true && !r.world.inView(FakeHostWorld.marginWindow), "\(did.calls)")
        check("\(what): ...nothing raised or placed meanwhile", !did.calls.contains { $0.hasPrefix("frame") || $0.hasPrefix("raise") || $0.hasPrefix("fullScreen") }, "\(did.calls)")
        goes(false)
        r.waits(3)
        check("\(what): over: in its place", r.engine.near(r.world.bounds(window: n), at ?? .zero) && r.world.inView(FakeHostWorld.marginWindow) && r.engine.shown == r.id("Mail") && veils == 0, "\(r.engine.r(r.world.bounds(window: n))) \(veils)")
        // Margin's Desktop swiped to with the film still on: it goes on there, and its row goes back to it.
        goes(true)
        r.waits(5)
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        let back = r.during { r.waits(5) }
        check("\(what): ...Margin's Desktop swiped to: still in it, nothing asked of it", r.world.wins[n]?.fullScreen == true && r.world.inView(FakeHostWorld.marginWindow) && !back.calls.contains { $0.hasPrefix("frame") || $0.hasPrefix("fullScreen") }, "\(back.calls)")
        check("\(what): ...its place says so", said == [n], "\(said)")
        hostRun { _ = await r.engine.focus(r.id("Mail")) }
        r.waits(1)
        check("\(what): ...its row picked: at it again", r.world.wins[n]?.fullScreen == true && r.world.front == pid && veils == 0, "\(String(describing: r.world.front))")
        goes(false)
        r.waits(3)
        goes(true)
        r.waits(5)
        check("\(what): ...no more once Margin's Desktop is left", said.isEmpty, "\(said)")
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.waits(5)
        let told = said
        goes(false)
        r.waits(3)
        check("\(what): ...over by itself with Margin's Desktop shown: nothing said of it any more", told == [n] && said.isEmpty, "\(told) \(said)")
        check("\(what): ...over: in its place again", r.engine.near(r.world.bounds(window: n), at ?? .zero), "\(r.engine.r(r.world.bounds(window: n)))")
    }
    do {
        let r = HostRig("Notes", "Mail")
        r.world.personMinimizes(r.window("Mail"))
        r.waits(1)
        r.shows("its own state: minimized while shown: back, with the keys", "Mail")
    }
}

// ---- its window closed, by the person or by itself ----

private func windowsClosed() {
    // Its only one: its row rests and the keys are Margin's, and it isn't asked for another. (Just opened too, by its red
    // button: only one that goes by itself then is waited for, a chooser as its document comes.) Its next pick shows it again.
    let ways: [(String, Sets, Double, ClosedRange<Double>, String)] = [
        ("its only window closed", { _ in }, 30, 0.4...0.7, "window closed Mail"),
        ("closed just after it was opened", { _ in }, 5, 0.4...0.7, "window closed Mail"),
        ("its app hides as its red button is pressed", { ($0.keepsClosed, $0.hidesOnClose) = ([mail], [mail]) }, 30, 0...0.7, "window closed Mail"),
        ("its app keeps the window, off the screen", { $0.keepsClosed = [mail] }, 30, 0.4...0.7, "window closed Mail"),
        ("its app quits with its last window", { $0.quitsWithLastWindow = [mail] }, 30, 0...0.7, "quit Mail"),
    ]
    for (what, sets, old, takes, told) in ways {
        let r = HostRig("Notes", "Mail", sets: sets)
        r.waits(old)
        let t0 = r.world.clock
        var at: Double?
        let events = r.margin.events.count
        r.world.onClock = { if at == nil, r.margin.events.count > events { at = r.world.clock - t0 } }
        let did = r.during { r.world.personCloses(r.window("Mail")); r.waits(5) }
        r.world.onClock = nil
        check("closed: \(what): its row rests", at.map(takes.contains) == true && did.told == [told], "\(did.told) after \(at ?? -1) s")
        r.shows("closed: ...\(what): the keys Margin's")
        check("closed: ...\(what): Margin still there, no window asked for", !r.margin.hidden && !did.calls.contains { $0.hasPrefix("reopen") || $0.hasPrefix("launch") }, "\(did.calls)")
        let got = r.open("Mail")
        r.shows("closed: ...\(what): there at its next pick", "Mail")
        check("closed: ...\(what): told", got == .shown(r.id("Mail"), placed: true) && r.count("launch \(mail)") == (told == "quit Mail" ? 2 : 1), "\(got)")
    }
    // It has another: that one in its place, at once.
    do {
        let r = HostRig("Mail")
        r.waits(30)
        let second = r.world.newWindow(of: r.pid("Mail")), t0 = r.world.clock
        r.world.personCloses(r.window("Mail"))
        while r.window("Mail") != second, r.world.clock - t0 < 5 { r.waits(0.01) }
        check("closed: its next window takes its place", r.world.clock - t0 < 0.1, "\(r.world.clock - t0) s")
        r.waits(1)
        r.shows("closed: ...over the page, with the keys", "Mail")
        check("closed: ...its row stays as it was", r.told == ["opened Mail", "revealed Mail", "shown Mail"], "\(r.told)")
    }
    // One that stood a while (a chooser), gone by itself, and its next window seconds later: shown as it comes, unless they picked
    // something else since or had closed it by hand.
    for (how, closes, picks, shown) in [("by itself", false, false, true), ("by itself, another one picked since", false, true, false), ("by hand", true, false, false)] {
        let r = HostRig("Notes", "Mail"), pid = r.pid("Mail")
        r.waits(30)
        if closes { r.world.personCloses(r.window("Mail")) } else { r.world.closeWindow(r.window("Mail")) }
        r.waits(3)
        if picks { r.open("Notes") } else { r.shows("closed: after 30 s, \(how): the keys Margin's") }
        let next = r.world.newWindow(of: pid)
        r.waits(3)
        if shown { r.shows("closed: ...\(how): its next window 3 s later: over the page, with the keys", "Mail") }
        else if picks { r.shows("closed: ...\(how): its next window 3 s later: what's shown stays", "Notes") }
        else { r.shows("closed: ...\(how): its next window 3 s later: nothing shown by itself") }
        check("closed: ...\(how): it's the one its row has now", r.window("Mail") == next && r.engine.isHosted(r.id("Mail")), "\(r.window("Mail")), not \(next)")
    }
    // The page isn't that empty one any more (Settings open in it, or a space with nothing in it): what's there stays.
    do {
        let r = HostRig("Mail"), pid = r.pid("Mail")
        r.waits(30)
        r.world.closeWindow(r.window("Mail"))
        r.waits(3)
        r.pageLeft = false
        let next = r.world.newWindow(of: pid)
        r.waits(3)
        r.shows("closed: its next window 3 s later, Settings open meanwhile: nothing shown by itself")
        check("closed: ...its row has it all the same", r.window("Mail") == next && r.engine.isHosted(r.id("Mail")), "\(r.window("Mail")), not \(next)")
    }
    // It asks first: nothing goes until that's answered.
    do {
        let r = HostRig("Notes", "Mail", sets: { $0.asksAtClose = [mail] })
        r.waits(30)
        r.world.personCloses(r.window("Mail"))
        r.waits(2)
        r.shows("closed: it asks about unsaved work: there with its question", "Mail")
        check("closed: ...its question over it", r.order.hasPrefix("Mail's sheet, Mail, "), r.order)
        r.world.answers(r.pid("Mail"))
        r.world.closeWindow(r.window("Mail"))
        r.waits(2)
        r.shows("closed: ...answered: its row rests")
        check("closed: ...told", r.told.last == "window closed Mail", "\(r.told)")
    }
    // Out of sight, by itself; and one half of a split.
    do {
        let r = HostRig("Mail", "Notes")
        r.waits(30)
        r.world.closeWindow(r.window("Mail"))
        let did = r.during { r.waits(3) }
        r.shows("closed: one out of sight closes its window: nothing moves", "Notes")
        check("closed: ...its row rests", did.told == ["window closed Mail"] && did.calls.isEmpty, "\(did)")
        r.split(["Notes", "Calculator"])
        r.waits(30)
        r.world.personCloses(r.window("Notes"))
        r.waits(2)
        r.shows("closed: one half of a split: the other has the keys", "Calculator")
    }
}

// ---- its row closed: it's asked to quit ----

private func rowsClosed() {
    // It lives on without its window (a menu bar app), asking nothing: out of the way, and used as it is at its next pick.
    do {
        let r = HostRig("Notes", "Mail", sets: { $0.runsOn = [mail] }), pid = r.pid("Mail")
        r.close("Mail")
        r.waits(8)
        r.shows("row closed: one that runs on all the same: gone from view")
        check("row closed: ...asked three times, a second apart, and nothing told", r.count("terminate \(pid)") == 3 && r.told.last == "closed Mail", "\(r.told)")
        r.open("Mail")
        r.shows("row closed: ...shown at its next pick", "Mail")
        check("row closed: ...the same one, not started again", r.pid("Mail") == pid && r.count("launch \(mail)") == 1)
        r.close("Mail")
        r.world.closeWindow(r.world.windows(of: pid)[0])
        r.waits(8)
        r.open("Mail")
        r.shows("row closed: ...its window gone too: a new one of it", "Mail")
        check("row closed: ...still the same one", r.pid("Mail") == pid && r.count("launch \(mail)") == 1)
    }
    // Stuck, or slow to go: picked again meanwhile, it's waited for and started anew.
    for (what, sets) in [("stuck for 8 s", { w in w.hangs(w.pid(mail), for: 8) }), ("a second to quit", { $0.quitTakes[mail] = 1 })] as [(String, Sets)] {
        let r = HostRig("Notes", "Mail"), pid = r.pid("Mail")
        sets(r.world)
        r.close("Mail")
        r.open("Notes")
        r.shows("row closed: \(what): another one is shown meanwhile", "Notes")
        let got = r.open("Mail")
        r.shows("row closed: ...\(what): picked again: there", "Mail")
        check("row closed: ...\(what): a new one of it", got == .shown(r.id("Mail"), placed: true) && r.pid("Mail") != pid && r.count("launch \(mail)") == 2 && !r.world.processRuns(pid: pid), "\(got)")
    }
    // It asks about unsaved work: back with its row, wherever the person is by now, each time it's closed until it's answered.
    for alert in [false, true] {
        let what = alert ? "in a window of its own" : "in a sheet"
        let r = HostRig("Notes", "Mail", sets: { $0.asksAtQuit = [mail]; $0.asksByAlert = alert ? [mail] : [] }), pid = r.pid("Mail")
        r.open("Notes")
        for time in ["", " again"] {
            r.close("Mail")
            r.waits(1.5)
            check("row closed: it asks \(what)\(time): in front with its question",
                  r.engine.shown == r.id("Mail") && r.front == "Mail" && r.inView.first == r.world.name(r.world.questions[pid]?.window ?? 0) && r.told.contains("failed Mail: quit"),
                  "\(r.order), \(r.front) in front")
        }
        r.world.answers(pid)
        r.waits(1)
        r.shows("row closed: ...answered with no: it stays", "Mail")
        r.open("Notes")
        r.world.openFromOutside(pid)
        r.waits(1)
        r.shows("row closed: ...and its Dock icon shows it, as before", "Mail")
        r.world.asksAtQuit = []
        r.close("Mail")
        r.waits(1)
        check("row closed: ...closed once more, nothing to ask: quit", !r.world.processRuns(pid: pid))
        r.shows("row closed: ...the keys Margin's")
    }
    // ...over another window of its than the page's, wherever that one lay: in front with it.
    for (what, under) in [("under its page", true), ("over its page", false)] {
        let r = HostRig("Notes", "Mail", sets: { $0.asksAtQuit = [mail] }), pid = r.pid("Mail")
        let draft = r.world.newWindow(of: pid, CGRect(x: 500, y: 200, width: 700, height: 500))
        r.world.asksOver[mail] = draft
        if under { r.world.puts(draft, under: r.window("Mail")) }
        r.open("Notes")
        r.close("Mail")
        r.waits(1.5)
        let q = r.world.name(r.world.questions[pid]?.window ?? 0)
        check("row closed: it asks over its second window, \(what) before: that one in front with its question, the page behind it",
              r.engine.shown == r.id("Mail") && r.front == "Mail" && Array(r.inView.prefix(4)) == [q, "Mail 2", "Mail", "Margin"], "\(r.order), \(r.front) in front")
    }
    // As it still starts: it quits as it comes, and never takes the keys.
    for ms in [50, 200, 380] {
        let r = HostRig("Notes"), p = r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.pick("Notes")
        r.close("Mail")
        r.waits(3)
        r.shows("row closed: \(ms) ms into its start: the other one is shown", "Notes")
        check("row closed: ...it's gone", !r.runs("Mail") && !r.engine.isHosted(r.id("Mail")) && p.result != nil, "\(r.world.apps.keys) \(String(describing: p.result))")
    }
    do {
        let r = HostRig("Notes", sets: { $0.startTakes[mail] = 6 })
        r.sooner()
        r.open("Mail")
        r.open("Notes")
        r.close("Mail")
        r.waits(5)
        r.shows("row closed: before its process came, 6 s late: nothing of it seen", "Notes")
        check("row closed: ...quit as it came", r.count("terminate") == 1 && !r.runs("Mail"), "\(r.world.acts.suffix(3))")
    }
    // One out of sight goes without a touch to what's shown; a half of a split leaves the keys to the other.
    do {
        let r = HostRig("Mail", "Notes"), pid = r.pid("Mail"), did = r.during { r.close("Mail"); r.waits(1) }
        check("row closed: one out of sight: asked to quit, nothing else done", did.calls == ["terminate \(pid)"] && did.told == ["closed Mail"], "\(did)")
        r.shows("row closed: ...what's shown stays", "Notes")
        r.split(["Mail", "Notes"])
        r.close("Mail")
        r.waits(1)
        r.shows("row closed: the focused half of a split: the other has the keys, in its half", "Notes")
    }
}

// ---- it ends by itself: ⌘Q in it, or it crashed ----

private func ending() {
    func failed(_ r: HostResult) -> Bool { if case .failed = r { true } else { false } }
    // While it starts: said, nothing left behind, the keys Margin's, and its next pick starts it anew.
    for ms in [130, 300, 375, 392, 410] {
        let r = HostRig("Notes"), p = r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.world.quitNow(r.pid("Mail"))
        let got = r.ends(p)
        r.waits(2)
        check("ended: \(ms) ms into its start: said so", failed(got) && r.told.contains { $0.hasPrefix("failed Mail") } && !r.engine.isHosted(r.id("Mail")), "\(got) \(r.told)")
        r.shows("ended: ...\(ms) ms: the keys Margin's")
        r.open("Mail")
        r.shows("ended: ...\(ms) ms: picked again: there", "Mail")
    }
    // While it's switched to; the one before as another starts; out of sight; and with the person in another app.
    do {
        let r = HostRig("Mail", "Notes"), p = r.pick("Mail")
        r.waits(0.01)
        r.world.quitNow(r.pid("Mail"))
        let got = r.ends(p)
        r.waits(1)
        r.shows("ended: in the middle of a switch to it: what was shown before, with the keys", "Notes")
        check("ended: ...said, as an app that quit", failed(got) && r.told.last == "quit Mail", "\(got) \(r.told)")
        let next = r.pick("Mail")
        r.waits(0.2)
        r.world.quitNow(r.pid("Notes"))
        r.ends(next)
        r.waits(1)
        r.shows("ended: the one shown, as another starts: that one", "Mail")
        r.open("Notes")
        let did = r.during { r.world.personQuits(r.pid("Mail")); r.waits(1) }
        r.shows("ended: one out of sight: nothing moves", "Notes")
        check("ended: ...told", did.told == ["quit Mail"] && did.calls.isEmpty, "\(did)")
        let pages = r.world.start("test.Pages", in: FakeHostWorld.marginSpace)
        r.world.personTabs(to: pages)
        r.waits(2)
        r.world.quitNow(r.pid("Notes"))
        r.waits(1)
        check("ended: with the person in another app: that one keeps the front and the keys",
              r.order == "Pages, Margin" && r.front == "Pages" && r.keys == "Pages" && r.told.last == "quit Notes", "\(r.order), keys \(r.keys), \(r.told)")
    }
    // Side by side: the other stays in its part, with the keys. As they're laid out: the one that's left is shown all the same.
    for gone in ["Notes", "Mail"] {
        let r = HostRig(), other = gone == "Mail" ? "Notes" : "Mail"
        r.split(["Notes", "Mail"])
        r.waits(1)
        r.world.personQuits(r.pid(gone))
        r.waits(1)
        r.shows("ended: \(gone == "Notes" ? "the focused" : "the other") half of a split: \(other) has the keys, in its half", other)
        r.open(other)
        r.shows("ended: ...then alone over the whole page", other)
    }
    for ms in [200, 380, 410] {
        let r = HostRig("Calculator")
        r.world.after(Double(ms) / 1000) { r.world.quitNow(r.world.pid(mail)) }
        let got = r.split(["Notes", "Mail"])
        r.waits(1)
        r.shows("ended: \(ms) ms into a split's start: the other is shown in its half", "Notes")
        check("ended: ...\(ms) ms: said of the one",
              got["Notes"] == .shown(r.id("Notes"), placed: true) && got["Mail"] != .shown(r.id("Mail"), placed: true) && r.told.contains { $0.hasPrefix("failed Mail") }, "\(got)")
    }
}

// ---- Margin quits ----

private let marker = FileManager.default.temporaryDirectory.appendingPathComponent("margin-engine-apps-\(ProcessInfo.processInfo.processIdentifier).json")
private func isMarked() -> [HostMarker.App] { HostMarker.read(marker)?.apps ?? [] }

private func marginQuits() {
    defer { try? FileManager.default.removeItem(at: marker) }
    do {
        _ = HostRig("Mail", "Notes", marker: marker)
        check("Margin quits: what it started is on record as long as it runs", isMarked().map(\.bundleId) == [mail, "com.apple.Notes"] && isMarked().allSatisfy { $0.quitAsked == nil }, "\(isMarked())")
    }
    // Those it started are asked to quit. One that doesn't: Margin goes all the same, and leaves word of it.
    let ways: [(String, Sets, gone: Bool, ClosedRange<Double>)] = [
        ("they quit", { _ in }, true, 0...0.2),
        ("one takes 2 s", { $0.quitTakes[mail] = 2 }, true, 2...2.1),
        ("one is stuck", { $0.hangs($0.pid(mail), for: 60) }, false, 3...4),
        ("one lives on", { $0.runsOn = [mail] }, false, 3...3.5),
        ("one lives on, its window kept", { ($0.runsOn, $0.keepsClosed) = ([mail], [mail]) }, false, 3...3.5),
        ("one asks, in a window of its own", { ($0.asksAtQuit, $0.asksByAlert) = ([mail], [mail]) }, false, 0.5...0.7),
    ]
    for (what, sets, gone, takes) in ways {
        let r = HostRig("Mail", "Notes", marker: marker), pid = r.pid("Mail"), t0 = r.world.clock
        sets(r.world)
        r.quit()
        check("Margin quits: \(what): so long and no longer",
              takes.contains(r.world.clock - t0) && r.world.processRuns(pid: pid) != gone && !r.runs("Notes"), "\(r.world.clock - t0) s, \(r.world.apps.keys)")
        check("Margin quits: ...\(what): \(gone ? "nothing left on record" : "left on record, as asked already")",
              isMarked().map(\.pid) == (gone ? [] : [pid]) && isMarked().allSatisfy { $0.quitAsked == true }, "\(isMarked())")
        guard !gone else { continue }
        check("Margin quits: ...\(what): on no Desktop in particular any more", r.world.assigned.isEmpty, "\(r.world.assigned)")
        // (HostsMachine, that answers its quit with "canceled": its window was left on the person's Desktop till 2026-12-24.)
        if what.hasPrefix("one lives on") { check("Margin quits: ...\(what): none of its windows left in view", !r.world.wins.contains { $0.value.pid == pid && r.world.orderedIn(window: $0.key) == true }, r.order) }
        guard let q = r.world.questions[pid] else { continue }
        check("Margin quits: ...\(what): its question in front", r.front == "Mail" && r.keys == r.world.name(q.window) && r.world.hidden.isEmpty, "\(r.order), keys \(r.keys)")
    }
    // One picked just before.
    for ms in [50, 300, 385] {
        let r = HostRig("Notes", marker: marker), p = r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.quit()
        r.waits(10)
        check("Margin quits: \(ms) ms into an app's start: that one quits too", r.world.apps.isEmpty && isMarked().isEmpty && p.result == gaveUp, "\(r.world.apps.keys) \(String(describing: p.result))")
    }
    // One the person wants to keep: with its Dock icon again, on their own Desktop.
    do {
        let r = HostRig("Mail", "Notes", marker: marker), pid = r.pid("Mail"), n = r.window("Mail")
        r.quit(keeping: [pid])
        check("Margin quits: one that's kept: it runs on with a Dock icon, seen, on the person's Desktop",
              r.world.processRuns(pid: pid) && r.world.policy(pid: pid) == .regular && !r.world.hidden.contains(pid) && r.world.spaces(window: n) == [FakeHostWorld.desktop],
              "\(String(describing: r.world.policy(pid: pid))) \(r.world.spaces(window: n) ?? [])")
        check("Margin quits: ...not asked to quit, the other is, nothing on record", r.count("terminate \(pid)") == 0 && !r.runs("Notes") && isMarked().isEmpty, "\(r.world.acts.suffix(4))")
    }
    // One that runs on with its window closed (Music, as it plays): among those the person is asked about, and kept as any other.
    do {
        let r = HostRig("Notes", "Mail", marker: marker), pid = r.pid("Mail")
        r.world.personCloses(r.window("Mail"))
        r.waits(2)
        check("Margin quits: one that runs on with no window is among those it asks about",
              r.engine.quitApps().map(\.app.pid) == [r.pid("Notes"), pid] && r.engine.quitApps().allSatisfy(\.byMargin), "\(r.engine.quitApps())")
        r.quit(keeping: [pid])
        check("Margin quits: ...kept: it runs on with a Dock icon, the other one quits",
              r.world.processRuns(pid: pid) && r.world.policy(pid: pid) == .regular && r.count("terminate \(pid)") == 0 && !r.runs("Notes") && isMarked().isEmpty, "\(r.world.acts.suffix(4)) \(isMarked())")
    }
    // The person's own: back where it was, on the Desktop it was on, or on the one they were on if that's gone; seen again if
    // it was hidden for another (Stage Manager, both with a Dock icon).
    let froms: [(String, UInt64, gone: Bool, stages: Bool)] = [
        ("their Desktop", FakeHostWorld.desktop, false, true), ("another Desktop", 3, false, false), ("a Desktop that's gone since", 3, true, false),
    ]
    for (what, from, gone, stages) in froms {
        let r = HostRig(stageManager: stages, marker: marker)
        r.engine.hidesFromDock = { !stages }
        r.world.spaceTypes[3] = 0
        let pid = r.world.start(mail, in: from), n = r.world.windows(of: pid)[0]
        r.open("Mail", takeOutside: true)
        let was = [HostMarker.Window(number: n, pid: pid, appLaunchedAt: r.world.apps[pid]?.launchedAt, bundleId: mail, personApp: true, frame: FakeHostWorld.defaultFrame, originalSpace: from, resizable: true)]
        check("the person's own app taken in: on record at once, as it was, from \(what)", isMarked().isEmpty && HostMarker.read(marker)?.windows == was, "\(String(describing: HostMarker.read(marker)))")
        r.open("Notes")
        check("Margin quits: the person's own app isn't on record as Margin's, but as it was, from \(what)", isMarked().map(\.bundleId) == ["com.apple.Notes"]
              && HostMarker.read(marker)?.windows == was, "\(String(describing: HostMarker.read(marker)))")
        check("Margin quits: ...hidden for another with Stage Manager on alone", r.world.hidden.contains(pid) == stages)
        if gone { r.world.spaceTypes[3] = nil }
        r.quit()
        check("Margin quits: the person's own, from \(what): there again, at its place and size, running on",
              r.world.spaces(window: n) == [gone ? FakeHostWorld.desktop : from] && r.world.bounds(window: n) == FakeHostWorld.defaultFrame && r.count("terminate \(pid)") == 0
              && !r.world.hidden.contains(pid) && r.world.assigned.isEmpty, "\(r.world.spaces(window: n) ?? []) \(r.at("Mail")) \(r.world.assigned)")
    }
}

// ---- what a Margin that ended without its quit left ----

private func afterACrash() {
    defer { try? FileManager.default.removeItem(at: marker) }
    // A Mail the last Margin started, on the Desktop of its own that one had (it's used again), and this Margin's start.
    // (`again`: it ended a few seconds after it had taken Mail back itself.)
    func left(asked: Bool? = nil, launchedAt: Double? = nil, again: Bool = false, stages: Bool = false, _ sets: Sets = { _ in }) -> (r: HostRig, pid: pid_t) {
        let r = HostRig(stageManager: stages, marker: marker), pid = r.world.start(r.bundle("Mail"), policy: .accessory, in: FakeHostWorld.marginSpace)
        sets(r.world)
        _ = HostMarker(pid: 77, apps: [HostMarker.App(pid: pid, bundleId: mail, launchedAt: launchedAt ?? r.world.apps[pid]?.launchedAt, quitAsked: asked)],
                       backAt: again ? Date().timeIntervalSince1970 - 5 : nil).write(marker)
        r.run { await r.engine.recover(); r.engine.stayHere() }
        return (r, pid)
    }
    for stages in [false, true] {
        let (r, pid) = left(stages: stages), what = stages ? ", Stage Manager on" : ""
        r.waits(1)
        check("after a crash: an app it left is Margin's still, not asked to quit, on record\(what)",
              r.count("terminate") == 0 && r.engine.launchedPid(bundleId: mail) == pid && isMarked().map(\.pid) == [pid], "\(r.world.acts) \(isMarked())")
        r.shows("after a crash: ...out of sight until it's picked\(what)")
        let got = r.open("Mail")
        r.shows("after a crash: ...picked: there\(what)", "Mail")
        check("after a crash: ...the same one, as it was left\(what)", got == .shown(r.id("Mail"), placed: true) && r.pid("Mail") == pid && r.count("launch") == 0, "\(got)")
        r.quit()
        check("after a crash: ...it quits with Margin\(what)", !r.world.processRuns(pid: pid) && !FileManager.default.fileExists(atPath: marker.path), "\(isMarked())")
    }
    do {
        let r = HostRig(marker: marker), pid = r.world.start(r.bundle("Mail"), policy: .accessory, in: FakeHostWorld.marginSpace)
        _ = HostMarker(pid: 77, apps: [HostMarker.App(pid: pid, bundleId: mail, launchedAt: r.world.apps[pid]?.launchedAt)]).write(marker)
        r.engine.recovery = Task { await r.engine.recover(); r.engine.recovery = nil }
        r.open("Mail")
        r.shows("after a crash: picked as Margin starts: there", "Mail")
        check("after a crash: ...the same one, never open outside Margin", r.pid("Mail") == pid)
    }
    do {
        let (r, pid) = left(again: true)
        r.waits(1)
        check("after a second crash right after it: the app quits, and the record goes",
              !r.world.processRuns(pid: pid) && isMarked().isEmpty && !FileManager.default.fileExists(atPath: marker.path), "\(isMarked())")
        r.open("Mail")
        r.shows("after a second crash: ...picked: there", "Mail")
    }
    do {
        let (r, pid) = left(again: true) { $0.quitTakes[mail] = 0.8 }, got = r.open("Mail")
        r.shows("after a second crash: picked while it still quits: waited for, there", "Mail")
        check("after a second crash: ...a new one of it", got == .shown(r.id("Mail"), placed: true) && r.pid("Mail") != pid, "\(got)")
    }
    do {
        let (r, pid) = left(again: true) { $0.runsOn = [mail] }
        r.waits(8)
        check("after a second crash: one that won't quit: Margin's still, on record", r.engine.launchedPid(bundleId: mail) == pid && isMarked().map(\.pid) == [pid], "\(isMarked())")
        r.open("Mail")
        r.shows("after a second crash: ...shown at its pick", "Mail")
    }
    // (Asked as the last Margin quit, and here still: with its question, or in the menu bar.)
    do {
        let (r, pid) = left(asked: true)
        r.waits(1)
        check("after a quit: one that ran on isn't asked again", r.count("terminate") == 0 && r.engine.launchedPid(bundleId: mail) == pid, "\(r.world.acts)")
        r.open("Mail")
        r.shows("after a quit: ...it's Margin's still: shown at its pick", "Mail")
    }
    do {
        let (r, pid) = left(launchedAt: 5)
        r.waits(1)
        check("after a crash: another app with that number by now: left alone", r.world.processRuns(pid: pid) && r.world.acts.isEmpty && isMarked().isEmpty, "\(r.world.acts)")
        check("after a crash: ...it's the person's", r.open("Mail") == openOutside)
    }
    // Its Safari: what looks at it as Margin starts waits till it's gone, or it was taken for the person's.
    do {
        let r = HostRig(marker: marker), safari = r.engine.options.safariBundle, pid = r.world.start(safari, policy: .accessory, in: FakeHostWorld.marginSpace)
        r.world.quitTakes[safari] = 1
        _ = HostMarker(pid: 77, apps: [HostMarker.App(pid: pid, bundleId: safari, launchedAt: r.world.apps[pid]?.launchedAt)], backAt: Date().timeIntervalSince1970 - 5).write(marker)
        var over = false
        r.engine.recovery = Task { await r.engine.recover(); (r.engine.recovery, over) = (nil, true) }
        r.waits(0.5)
        check("after a second crash: its Safari still quitting: the recovery goes on, the record there", !over && isMarked().map(\.pid) == [pid])
        check("after a second crash: ...it's no Safari of the person's to ask about", r.engine.safariRun() == nil)
        let got = r.open("page")
        check("after a second crash: ...a page picked meanwhile comes in a new one, over a second later", got == .shown(r.id("page"), placed: true) && over && !r.world.processRuns(pid: pid), "\(got)")
    }
    // The person's own, taken in by a Margin that ended: as it was before that, seen again, on their Desktop.
    let was = CGRect(x: 200, y: 150, width: 900, height: 700)
    for (what, desktop, own) in [("their Desktop", FakeHostWorld.desktop, true), ("another Desktop", 3 as UInt64, true), ("one that's gone since", 9 as UInt64, true), ("their Desktop, Margin with none of its own", FakeHostWorld.desktop, false)] {
        let r = HostRig(desktop: own, marker: marker), pid = r.world.start(mail, in: FakeHostWorld.marginSpace), n = r.world.windows(of: pid)[0], app = r.world.app(pid: pid)!
        r.world.spaceTypes[3] = 0
        r.world.wins[n]?.frame = CGRect(x: 286, y: 70, width: 1420, height: 1033)
        r.world.hides(pid)
        _ = r.world.assign(app, to: FakeHostWorld.marginSpace)
        _ = HostMarker(pid: 77, windows: [HostMarker.Window(number: n, pid: pid, appLaunchedAt: app.launchedAt, bundleId: mail, personApp: true, frame: was, originalSpace: desktop, resizable: true)]).write(marker)
        r.run { await r.engine.recover() }
        r.waits(1)
        check("after a crash: the person's own is given back as it was, from \(what)", r.world.bounds(window: n) == was && r.world.spaces(window: n) == [desktop == 9 ? FakeHostWorld.desktop : desktop]
              && !r.world.hidden.contains(pid) && r.world.processRuns(pid: pid) && r.world.assigned[pid] ?? 0 == 0 && !FileManager.default.fileExists(atPath: marker.path),
              "\(String(describing: r.world.bounds(window: n))) \(r.world.spaces(window: n) ?? []) \(r.world.assigned) \(r.world.hidden)")
        check("after a crash: ...and its window is no sign that Margin's Desktop is the person's, \(what)", r.engine.itsApps.contains(pid))
        check("after a crash: ...it's open outside Margin, \(what)", r.open("Mail") == openOutside)
    }
    do {
        let r = HostRig(marker: marker), last = r.world.start("test.Margin", windows: 0), pid = r.world.start(r.bundle("Mail"), policy: .accessory)
        _ = HostMarker(pid: last, apps: [HostMarker.App(pid: pid, bundleId: mail, launchedAt: r.world.apps[pid]?.launchedAt)]).write(marker)
        r.run { await r.engine.recover() }
        r.waits(1)
        check("after a crash: the Margin on record still runs: its apps are its own", r.world.acts.isEmpty && isMarked().map(\.pid) == [pid], "\(r.world.acts) \(isMarked())")
    }
}

// ---- open already: the person's own ----

private func personsOwn() {
    defer { try? FileManager.default.removeItem(at: marker) }
    // Taken in as they ask for it, however it is just then.
    let ways: [(String, (FakeHostWorld, pid_t, Int) -> Void)] = [
        ("on another Desktop", { _, _, _ in }),
        ("hidden", { w, pid, _ in w.hides(pid) }),
        ("minimized", { w, _, n in w.personMinimizes(n) }),
        ("in full screen", { w, pid, n in w.applyFullScreen(pid: pid, window: n, true, slides: false) }),
        ("with no window", { w, _, n in w.closeWindow(n) }),
    ]
    for (what, sets) in ways {
        let r = HostRig(), pid = r.world.start(r.bundle("Mail"))
        sets(r.world, pid, r.world.windows(of: pid)[0])
        r.waits(1)
        r.open("Mail", takeOutside: true)
        r.waits(1)
        r.shows("the person's own: \(what), asked for: over the page, with the keys", "Mail")
        check("the person's own: ...\(what): the same one", r.pid("Mail") == pid && r.count("launch") == 0)
    }
    // Beside another in a split there's no card to ask on: taken in at once, and theirs again as Margin quits.
    do {
        let r = HostRig(marker: marker), pid = r.world.start(r.bundle("Mail")), n = r.world.windows(of: pid)[0]
        r.split(["Mail", "Notes"])
        r.waits(1)
        r.shows("the person's own, in a split: both there", "Mail", "Notes")
        check("the person's own, in a split: the same one", r.pid("Mail") == pid)
        r.quit()
        check("the person's own, in a split: Margin quits: it runs on at its place and size, the other one quits",
              r.world.processRuns(pid: pid) && r.world.bounds(window: n) == FakeHostWorld.defaultFrame && r.count("terminate \(pid)") == 0 && !r.runs("Notes"), "\(r.at("Mail"))")
    }
    // It put its window away itself (off the screen, kept, and not hidden to macOS), and keeps one it never showed, in no Space:
    // nothing to hold, so its window is asked for, as by its Dock icon (HostsMachine, 2026-12-24: "showed no window").
    for spare in [false, true] {
        let r = HostRig(marker: marker), pid = r.world.start(r.bundle("Mail")), n = r.world.windows(of: pid)[0], what = spare ? ", one never shown kept too" : ""
        r.world.keepsClosed.insert(r.bundle("Mail"))
        if spare { r.world.newWindow(of: pid, CGRect(x: 0, y: 607, width: 500, height: 500), quietly: true) { ($0.spaces, $0.out) = ([], true) } }
        r.world.closeWindow(n)
        r.waits(1)
        let did = r.during { r.split(["Mail", "Notes"]) }
        r.waits(1)
        check("the person's own, its window put away\(what): asked for it once", did.calls.filter { $0 == "reopen \(pid)" }.count == 1, "\(did.calls)")
        r.shows("the person's own, its window put away\(what): ...both there", "Mail", "Notes")
        check("the person's own, its window put away\(what): ...that window", r.window("Mail") == n)
    }
    // Its row closed: it's theirs again, as it was, and never asked to quit. Its later windows come up wherever they are.
    for seen in [true, false] {
        let r = HostRig(marker: marker)
        r.world.spaceTypes[3] = 0
        let pid = r.world.start(r.bundle("Mail"), in: 3), n = r.world.windows(of: pid)[0], what = seen ? "" : ", out of sight then"
        r.open("Mail", takeOutside: true)
        if !seen { r.open("Notes") }
        r.waits(1)
        r.close("Mail")
        check("the person's own: its row closed\(what): on its own Desktop, at its place and size",
              r.world.spaces(window: n) == [3] && r.world.bounds(window: n) == FakeHostWorld.defaultFrame && !r.world.hidden.contains(pid),
              "\(r.world.spaces(window: n) ?? []) \(r.world.bounds(window: n) ?? .null)")
        if seen { r.shows("the person's own: ...the keys Margin's") } else { r.shows("the person's own: ...what's shown stays", "Notes") }
        r.waits(1)
        check("the person's own: ...it runs on, on no Desktop in particular", r.world.processRuns(pid: pid) && r.count("terminate") == 0 && r.world.assigned[pid] == nil, "\(r.world.assigned)")
        check("the person's own: ...off the record\(what)", HostMarker.read(marker)?.windows.isEmpty != false && isMarked().map(\.bundleId) == (seen ? [] : ["com.apple.Notes"]), "\(String(describing: HostMarker.read(marker)))")
        check("the person's own: ...left alone until it's asked for again", r.open("Mail") == openOutside)
    }
    // It has two, and the one over the page is closed: the other one there, which gets its own place back, not that one's.
    do {
        let r = HostRig(marker: marker), pid = r.world.start(r.bundle("Mail"))
        r.world.newWindow(of: pid, CGRect(x: 500, y: 200, width: 700, height: 500), in: FakeHostWorld.desktop)
        r.open("Mail", takeOutside: true)
        r.waits(1)
        let held = r.window("Mail"), other = r.world.windows(of: pid).first { $0 != held } ?? 0, was = r.world.bounds(window: other)
        r.world.personCloses(held)
        r.waits(2)
        check("the person's own: the window held closed: its other one held", r.window("Mail") == other)
        check("the person's own: ...and on record, at its own place", HostMarker.read(marker)?.windows.map(\.number) == [other] && HostMarker.read(marker)?.windows.first?.frame == was, "\(String(describing: HostMarker.read(marker)))")
        r.shows("the person's own: ...over the page, with the keys", "Mail")
        r.close("Mail")
        r.waits(1)
        check("the person's own: ...its row closed: that one where it was, as large as it was", was != nil && r.world.bounds(window: other) == was && r.world.spaces(window: other) == [FakeHostWorld.desktop],
              "\(r.engine.r(r.world.bounds(window: other))), not \(r.engine.r(was))")
    }
    // Its window has two tabs, and the other one is picked: each is a window of its own to macOS, in the same place. The place
    // it gets back is the one it had before Margin.
    do {
        let r = HostRig(marker: marker), pid = r.world.start(r.bundle("Mail"))
        r.open("Mail", takeOutside: true)
        r.waits(1)
        let held = r.window("Mail"), tab = r.world.newWindow(of: pid, r.world.bounds(window: held) ?? .zero)
        r.world.wins[held]?.out = true
        r.waits(3)
        check("the person's own: another tab of its window: that one held", r.window("Mail") == tab)
        check("the person's own: ...on record at the place it had before Margin", HostMarker.read(marker)?.windows.map(\.number) == [tab] && HostMarker.read(marker)?.windows.first?.frame == FakeHostWorld.defaultFrame, "\(String(describing: HostMarker.read(marker)))")
        r.close("Mail")
        r.waits(1)
        check("the person's own: ...its row closed: there, as large as it was", r.world.bounds(window: tab) == FakeHostWorld.defaultFrame, "\(r.engine.r(r.world.bounds(window: tab)))")
    }
    // Its window closed: theirs again too. Quit, then picked: Margin starts its own.
    do {
        let r = HostRig(marker: marker), pid = r.world.start(r.bundle("Mail"))
        r.open("Mail", takeOutside: true)
        r.waits(1)
        r.world.personCloses(r.window("Mail"))
        r.waits(2)
        check("the person's own: its window closed: off the record", HostMarker.read(marker) == nil, "\(String(describing: HostMarker.read(marker)))")
        r.shows("the person's own: its window closed: the keys Margin's")
        check("the person's own: ...it's theirs again", r.told.last == "window closed Mail" && r.world.assigned[pid] == nil && r.engine.launched.isEmpty, "\(r.told) \(r.world.assigned)")
        r.world.newWindow(of: pid, in: FakeHostWorld.desktop)
        r.waits(1)
        check("the person's own: ...a new window of it isn't taken", r.engine.hosts.isEmpty)
        r.world.personQuits(pid)
        r.waits(1)
        r.open("Mail")
        r.shows("the person's own: quit since, and picked: one of Margin's", "Mail")
        check("the person's own: ...with no Dock icon", r.engine.launchedPid(bundleId: mail) == r.pid("Mail") && r.world.policy(pid: r.pid("Mail")) == .accessory)
    }
}

// ---- another Desktop ----

private func otherDesktops() {
    let (theirs, here) = (FakeHostWorld.desktop, FakeHostWorld.marginSpace)
    // The person goes to another Desktop as it starts, and works in an app there: its window comes up on Margin's, and
    // nothing takes them back. There as they return. (Gone just as it comes in front: `foundHere`.)
    for ms in [50, 200, 380] {
        let r = HostRig("Notes"), pages = r.world.start("test.Pages", in: theirs), p = r.pick("Mail")
        r.waits(Double(ms) / 1000)
        r.world.personSwipes(to: theirs)
        r.waits(3)
        check("another Desktop: the person goes there \(ms) ms into an app's start: left there, with the keys",
              r.world.current == theirs && r.order == "Pages" && r.world.front == pages && r.keys == "Pages", "on \(r.world.current): \(r.order), \(r.front) in front, keys \(r.keys)")
        check("another Desktop: ...\(ms) ms: its window on Margin's, in its place",
              r.world.spaces(window: r.window("Mail")) == [here] && r.fits("Mail"), "\(r.world.spaces(window: r.window("Mail")) ?? []) \(r.at("Mail"))")
        r.world.personSwipes(to: here)
        r.waits(1)
        r.shows("another Desktop: ...\(ms) ms: back: it's there", "Mail")
        check("another Desktop: ...\(ms) ms: nothing failed", p.result == .shown(r.id("Mail"), placed: true), "\(String(describing: p.result))")
    }
    // macOS doesn't know a process at once: asked again until it takes it (2026-12-23: Safari's first window came up on the
    // person's Desktop).
    do {
        let r = HostRig("Notes")
        r.world.start("test.Pages", in: theirs)
        r.world.fail = ["assign"]
        r.world.after(0.6) { r.world.fail = [] }
        r.pick("Mail")
        r.waits(0.05)
        r.world.personSwipes(to: theirs)
        r.waits(3)
        check("another Desktop: macOS takes an app's place late: its window goes to Margin's all the same",
              r.world.spaces(window: r.window("Mail")) == [here] && r.order == "Pages", "\(r.world.spaces(window: r.window("Mail")) ?? []) \(r.order)")
        r.world.personSwipes(to: here)
        r.waits(1)
        r.shows("another Desktop: ...there as the person is back", "Mail")
    }
    // macOS makes an app of Margin's the front one there (another app quit): no reason to leave that Desktop. Picked by ⌘Tab:
    // macOS goes to Margin's, and it's shown.
    do {
        let r = HostRig("Mail", "Notes"), pages = r.world.start("test.Pages", in: theirs)
        r.world.personSwipes(to: theirs)
        r.waits(1)
        r.world.quitNow(pages)
        r.world.comesFront(r.pid("Mail"))
        r.waits(1)
        check("another Desktop: an app of Margin's made the front one there: the person stays", r.world.current == theirs && !r.told.contains("brought forward Mail"), "\(r.world.current) \(r.told)")
        r.world.personSwipes(to: here)
        r.waits(1)
        r.shows("another Desktop: ...Margin's Desktop after that: that app", "Mail")
    }
}

// ---- what these found wrong as they were written, each put right since (2026-12-23) ----

private func foundHere() {
    // `afterLoss` brought what's shown back and never put Margin's base right under it again: a small app shown, the one that
    // came in front by itself was seen round it till the next look.
    do {
        let r = HostRig("Mail", "Calculator")
        r.world.comesFront(r.pid("Mail"))
        r.waits(0.15)
        r.shows("found: another app in front by itself, a small one shown: that one again, and nothing seen round it", "Calculator")
    }
    // `place` asked a window that didn't fill the page from the middle: cut at the display's edge there, it was smaller than it
    // could be, and grew at each of the next switches.
    do {
        let r = HostRig("Mail", sets: { $0.aspect[mail] = 16.0 / 9 })
        r.pageGoes(CGRect(x: 90, y: 74, width: 1612, height: 1025))
        r.waits(1)
        check("found: an app of a shape of its own, the sidebar hidden: as large as it can be, at once", r.at("Mail") == "86,131 1620×911", r.at("Mail"))
    }
    // ...and one a few points short of the page (it's sized by whole lines) went to the page's corner and back at every switch.
    do {
        let r = HostRig("Mail", "Notes", sets: { $0.maxSize[mail] = CGSize(width: 1400, height: 1020) })
        let t0 = r.world.clock, did = r.during { r.open("Mail") }
        check("found: an app a few points smaller than the page: as quick at a switch as any, and not moved",
              r.world.clock - t0 - HostRig.moment < 0.05 && !did.calls.contains { $0.hasPrefix("frame") }, "\(r.world.clock - t0 - HostRig.moment) s, \(did.calls)")
    }
    // `findWindow` waited 1.5 s before its Dock icon was clicked, for one that ran already too.
    do {
        let r = HostRig("Mail", "Notes")
        r.waits(30)
        r.world.closeWindow(r.window("Mail"))
        r.waits(5)
        let t0 = r.world.clock
        r.open("Mail")
        check("found: an app that runs with no window is picked: its Dock icon clicked at once", r.world.clock - t0 - HostRig.moment < 0.6, "\(r.world.clock - t0 - HostRig.moment) s")
    }
    // `hid`: only its red button was known for a window's close. By ⌘W it was taken for ⌘H, which takes all of Margin.
    do {
        let r = HostRig("Notes", "Mail")
        r.waits(30)
        r.world.wins[r.window("Mail")]?.out = true
        r.world.hides(r.pid("Mail"))
        r.waits(2)
        check("found: ⌘W in an app that hides as its window closes: its row rests, Margin stays",
              !r.margin.hidden && r.told.last == "window closed Mail", "Margin \(r.margin.hidden ? "hidden" : "there"), \(r.told.last ?? "")")
    }
    // A window on another Desktop than Margin's: never put there again (`staysHere` is said for 6 s after its start alone), so
    // it was asked in front for 1.5 s and given up, at every pick. Dragged there in Mission Control, or left there by a Margin
    // that crashed, its Desktop gone since, and its app not quitting as the next one asked it to.
    do {
        let r = HostRig("Mail", "Notes")
        r.world.start("test.Pages", in: FakeHostWorld.desktop)
        r.waits(30)
        r.world.wins[r.window("Mail")]?.spaces = [FakeHostWorld.desktop]
        r.open("Mail")
        r.shows("found: an app's window dragged to another Desktop, then its row picked: here again", "Mail")
    }
    do {
        let r = HostRig(marker: marker), pid = r.world.start(r.bundle("Mail"), policy: .accessory)
        defer { try? FileManager.default.removeItem(at: marker) }
        _ = HostMarker(pid: 77, apps: [HostMarker.App(pid: pid, bundleId: mail, launchedAt: r.world.apps[pid]?.launchedAt)]).write(marker)
        r.run { await r.engine.recover(); r.engine.stayHere() }
        r.waits(8)
        r.open("Mail")
        r.shows("found: after a crash, one it left on another Desktop: here at its pick", "Mail")
    }
    // Margin's Desktop made with its window open already: what it shows was on it by the window server's word, its app in front,
    // and on no stage. Asked for the front five times and left so, the page empty.
    do {
        let r = HostRig("Notes", "Mail")
        r.waits(30)
        r.world.offStage = [r.pid("Mail")]
        r.run { await r.engine.afterLoss() }
        r.waits(1)
        r.shows("found: what's shown is on no stage of Margin's Desktop: hidden and shown, it's there", "Mail")
        check("found: ...and Margin isn't taken for hidden by it", !r.margin.hidden)
    }
    // `bring` looked for its window among those on the screen, where it isn't once the person went to another Desktop: asked for
    // 1.5 s, given up, and what was shown before put in front (else Margin), the keys gone from the app they went to. The longer
    // an app takes to come in front, the easier it was met (one busy for 0.3 s here).
    for (what, names, seconds) in [("one that's open", ["Mail", "Notes"], 0.15), ("one that starts", ["Notes"], 0.5)] {
        let r = HostRig()
        for n in names { r.open(n) }
        r.waits(1)
        r.world.raiseTakes = 0.3
        r.world.start("test.Pages", in: FakeHostWorld.desktop)
        r.pick("Mail")
        r.waits(seconds)
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.waits(3)
        check("found: the person goes to another Desktop as the app picked comes in front, \(what): left there, with the keys",
              r.world.current == FakeHostWorld.desktop && r.keys == "Pages", "\(r.front) in front, keys \(r.keys), \(r.told.last ?? "")")
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.waits(1)
        r.shows("...\(what): back: it's there", "Mail")
    }
    // Nothing took in what an app started itself: "Restart to update" in it, or an updater of the same name that starts first.
    // Its window lay over Margin's then, at its own place, and its row said it's open outside Margin.
    for (when, seconds, front) in [("while shown", 2.0, true), ("as it starts", 0.2, true), ("while shown, not in front", 2.0, false)] {
        let r = HostRig("Notes")
        r.pick("Mail")
        r.waits(seconds)
        r.world.quitNow(r.pid("Mail"))
        r.world.after(0.3) { r.world.start(mail, in: FakeHostWorld.marginSpace, front: front, ago: 0) }
        r.waits(4)
        r.shows("found: an app that starts itself anew \(when): its new one in its place, its row as it was", "Mail")
    }
    // A chooser taken off the screen, not closed, as its project comes.
    do {
        let r = HostRig("Mail"), n = r.window("Mail")
        r.world.wins[n]?.out = true
        let project = r.world.newWindow(of: r.pid("Mail"))
        r.waits(5)
        check("found: a chooser its app only takes off the screen: its project in its place",
              r.window("Mail") == project && r.fits("Mail"), "\(r.order), \(r.world.name(project)) at \(r.engine.r(r.world.bounds(window: project)))")
    }
    // It quits between its window's being found and its place: placed on for 0.4 s, and told as opened after it quit.
    do {
        let r = HostRig("Notes"), p = r.pick("Mail")
        r.waits(0.392)
        r.world.quitNow(r.pid("Mail"))
        let t0 = r.world.clock
        r.ends(p)
        check("found: it quits as its window is put in its place: said so at once, and not opened after that",
              r.world.clock - t0 - HostRig.moment < 0.3 && r.told.last != "opened Mail" && r.told.firstIndex(of: "opened Mail") ?? -1 < r.told.firstIndex(of: "quit Mail") ?? 99,
              "\(r.world.clock - t0) s, \(r.told)")
    }
}
