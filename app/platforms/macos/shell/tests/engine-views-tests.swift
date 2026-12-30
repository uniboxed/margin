// What a person sees of the apps and pages Margin shows (HostEngine.swift) once there's more to it than one app after the
// other, part of tests.swift's run, on the kit of windowed-engine-tests.swift: splits, the keys going between their parts, a
// preview's card, the page area dragged, what comes in front of it all and goes again, Margin hidden or another Desktop
// shown, what's attached to a window shown, Stage Manager. What was seen on the way counts as much as how it ends: `parts`.
import AppKit
import Foundation
import MarginCore

func engineViewsTests() {
    sideBySideTests()
    paneTests()
    cardTests()
    dragTests()
    underTests()
    frontTests()
    awayTests()
    attachedTests()
    stageTests()
    foundHere()
}

// ---- what these add to the kit ----

private extension HostRig {
    func shows(_ label: String, all n: [String], top: String? = nil) {
        switch n.count {
        case 1: shows(label, n[0], top: top)
        case 2: shows(label, n[0], n[1], top: top)
        case 3: shows(label, n[0], n[1], n[2], top: top)
        default: shows(label, n[0], n[1], n[2], n[3], top: top)
        }
    }
    // Whose window is seen in the middle of each of these places while `body` runs, at each change of it ("Margin": the page's
    // bare ground there). Not while the screen is held still: what's under that nobody sees.
    func parts(_ places: [CGRect], _ body: () -> Void) -> [[String]] {
        var seen: [[String]] = []
        func look() {
            guard !world.frozen else { return }
            let order = world.order().filter { $0 != FakeHostWorld.marginPanel }
            let now = places.map { p in order.first { world.bounds(window: $0)?.contains(CGPoint(x: p.midX, y: p.midY)) == true }.map(name(ofWindow:)) ?? "nothing" }
            if now != seen.last { seen.append(now) }
        }
        let before = world.onClock
        world.onClock = { before?(); look() }
        look()
        body()
        look()
        world.onClock = before
        return seen
    }
    // Time goes by with nobody looking (`pass`: at every frame of it).
    func later(_ seconds: Double) { let world = world; run { await world.sleep(seconds) } }
    // Several opened one after the other, the last one shown, and a second later.
    func has(_ names: [String]) { for n in names { open(n) }; later(1) }
    // Both in their parts, the first with the keys, whichever of the two lies over the other: one was too large for its part before.
    func inTheirs(_ label: String, _ first: String, _ second: String) {
        let fit = [first, second].allSatisfy { n in engine.visible[id(n)]?.rect.map { fits(n, $0) } == true }
        check(label, fit && Set(inView.prefix(2)) == [first, second] && keys == first && front == first && !world.frozen, "\(at(first)) \(at(second)) | \(order) | \(front) | \(keys)")
    }
    func comesBack() { engine.comeBack(); later(0.6) }
    func frames(_ calls: [String], of name: String) -> Int { calls.filter { $0.hasPrefix("frame \(window(name)) ") }.count }
}

// The screen held still: how long, each time.
private final class Holds {
    private(set) var each: [Double] = []
    private(set) var since: Double?
    init(_ w: FakeHostWorld) {
        w.onFreeze = { [weak self, unowned w] in self?.since = w.clock }
        w.onReveal = { [weak self, unowned w] in if let self, let s = since { each.append(w.clock - s); since = nil } }
    }
    func once(under most: Double) -> Bool { each.count == 1 && since == nil && each[0] < most }
}

private func publicly(_ on: Bool) -> String { on ? ", public calls only" : "" }

// The screen held still from a pick that changes how the page is laid out (margin-core session/screen.rs asks for it before the
// row is drawn): the split's line lay over the page before, and that page's tab changed under it, for 130 ms (2026-12-23).
private func heldFromThePick() {
    func rig(stageManager: Bool = false) -> HostRig { let r = HostRig(stageManager: stageManager); r.has(["Notes", "TextEdit", "Mail"]); return r }
    do {
        let r = rig(), holds = Holds(r.world), token = r.engine.holdPick()
        r.later(0.07)
        r.split(["Notes", "TextEdit"])
        check("a pick's hold: the screen still from the pick on, its split's own step under the same hold", token != nil && r.world.frozen && holds.each.isEmpty && r.world.freezes == 1, "\(holds.each) \(r.world.freezes)")
        r.run { await r.engine.releasePick(token ?? 0) }
        r.shows("a pick's hold: ...the split there as it's let go", "Notes", "TextEdit")
        check("a pick's hold: ...let go once, within 0.5 s", holds.once(under: 0.5), "\(holds.each)")
        r.run { await r.engine.releasePick(token ?? 0) }
        check("a pick's hold: ...let go again: nothing", r.world.reveals == 1, "\(r.world.reveals)")
    }
    // Two picks one after the other: still until the second one's show is over. And none more once it has been held for long.
    do {
        let r = rig(), holds = Holds(r.world), first = r.engine.holdPick()
        r.later(0.05)
        let second = r.engine.holdPick()
        r.run { await r.engine.releasePick(first ?? 0) }
        check("a pick's hold: a second pick under it: held for that one too", first != nil && second != nil && first != second && r.world.frozen && r.world.freezes == 1)
        r.run { await r.engine.releasePick(second ?? 0) }
        check("a pick's hold: ...let go with the last", holds.once(under: 0.5) && !r.world.frozen, "\(holds.each)")
        let long = r.engine.holdPick()
        r.later(0.35)
        check("a pick's hold: another pick once it's been held for long: none for that one", long != nil && r.engine.holdPick() == nil && r.world.frozen)
        r.later(0.3)
        check("a pick's hold: never let go by its show: after half a second all the same", !r.world.frozen && holds.each.last.map { $0 < 0.55 } == true, "\(holds.each)")
        let next = r.engine.holdPick()
        r.run { await r.engine.releasePick(long ?? 0) }
        check("a pick's hold: ...the next pick's isn't let go by that one's end", next != nil && r.world.frozen)
        r.run { await r.engine.releasePick(next ?? 0) }
        check("a pick's hold: ...but by its own", !r.world.frozen)
        let more = r.engine.holdPick(most: 1.2)
        r.later(1.1)
        check("a longer hold: a browser's last windows opening: still held", more != nil && r.world.frozen)
        r.later(0.2)
        check("a longer hold: ...and no longer than that", !r.world.frozen)
    }
    // Something's to be seen before its show is over: let go at once.
    for (what, happens) in [
        ("a window to open first, its loader over the page", { (r: HostRig) in r.pass(0); _ = r.pick("Slow"); r.pass(0.2) }),
        ("Margin hidden", { (r: HostRig) in r.margin.hide(); r.pass(0.1) }),
        ("its app doesn't answer", { (r: HostRig) in r.world.hangs(r.pid("TextEdit"), for: 3); _ = r.pick("TextEdit"); r.pass(0.45) }),
    ] {
        let r = rig(), holds = Holds(r.world)
        r.world.windowTakes["test.Slow"] = 2
        let token = r.engine.holdPick()
        happens(r)
        check("a pick's hold: \(what): let go", token != nil && !r.world.frozen && holds.once(under: 0.5), "\(holds.each) \(r.world.frozen)")
    }
    // ...but not before that loader's on the screen, and never another pick's, made meanwhile.
    do {
        let r = rig(), holds = Holds(r.world)
        r.pick("Mail")
        r.margin.draws = 0.04
        r.world.windowTakes["test.Slow"] = 2
        let token = r.engine.holdPick()
        r.pass(0)
        _ = r.pick("Slow")
        r.pass(0.06)
        check("a pick's hold: a window to open first: the page before it still there until its loader's drawn", token != nil && r.world.frozen && holds.each.isEmpty, "\(holds.each)")
        let next = r.engine.holdPick()
        r.pass(0.1)
        check("a pick's hold: ...another pick's meanwhile: held on for that one", next != nil && r.world.frozen && r.world.freezes == 1, "\(holds.each) \(r.world.freezes)")
        r.run { await r.engine.releasePick(next ?? 0) }
        check("a pick's hold: ...until its own show is over", holds.once(under: 0.5) && !r.world.frozen, "\(holds.each)")
    }
    // A page slow to draw: waited for, nobody sees it. One that never says so: let go all the same.
    for (takes, least, most) in [(0.25, 0.25, 0.3), (9.0, 0.4, 0.5)] {
        let r = rig(), holds = Holds(r.world), token = r.engine.holdPick()
        r.margin.draws = takes
        r.run { await r.engine.releasePick(token ?? 0) }
        check("a pick's hold: a page that draws within \(takes) s: let go once it has, or after 0.4 s", holds.once(under: most) && holds.each[0] >= least, "\(holds.each)")
    }
    // Never taken where the person isn't looking at Margin, nor where the window server gives none.
    for (what, before) in [
        ("with public calls only", { (r: HostRig) in r.world.frontsAtOnce = false }),
        ("the window server refuses", { (r: HostRig) in r.world.fail = ["freeze"] }),
        ("Margin hidden", { (r: HostRig) in r.margin.hide(); r.pass(0.5) }),
        ("another app in front", { (r: HostRig) in r.world.start("test.Files"); r.world.comesFront(r.world.pid("test.Files")); r.pass(0.5) }),
        ("on another Desktop", { (r: HostRig) in r.world.start("test.Files"); r.world.personSwipes(to: FakeHostWorld.desktop); r.pass(1) }),
    ] {
        let r = rig()
        before(r)
        let were = r.world.freezes
        check("a pick's hold: \(what): none", r.engine.holdPick() == nil && r.world.freezes == were && !r.world.frozen, "\(r.world.freezes) \(were)")
    }
}

// ---- side by side ----

private func sideBySideTests() {
    // Two to four, apps and pages, each there already, after another app: every part of the page changes in the same moment,
    // the screen held still for that alone. Asked for again, and at rest, nothing is asked of any app (two pages side by side
    // took the keys from each other 30 times a second, 2026-12-19).
    for publicOnly in [false, true] {
        let r = HostRig(publicOnly: publicOnly), sets = [["Notes", "TextEdit"], ["page", "Notes"], ["page", "page#pane1"], ["Notes", "page", "TextEdit"], ["page", "Notes", "page#pane1", "TextEdit"]]
        r.has(["page", "page#pane1", "Notes", "TextEdit"])
        for names in publicOnly ? sets.dropLast() : sets[...] {
            let what = "split of \(names.joined(separator: ", "))\(publicly(publicOnly))"
            r.open("Mail")
            r.later(0.5)
            let holds = Holds(r.world), seen = r.parts(r.panes(names.count)) { r.split(names) }
            r.shows("\(what): each in its part, the first with the keys", all: names)
            if !publicOnly {
                check("\(what): ...every part changes at once", seen == [names.map { _ in "Mail" }, names], "\(seen)")
                check("\(what): ...the screen held once, for less than 0.2 s", holds.once(under: 0.2), "\(holds.each)")
            } else { check("\(what): ...the screen never held", holds.each.isEmpty && !r.world.calls.contains("freeze")) }
            // (What's out of sight may be set to the page's size meanwhile.)
            let did = r.during { r.split(names); r.later(10) }.calls.filter { c in !c.hasPrefix("frame") || names.contains { c.hasPrefix("frame \(r.window($0)) ") } }
            check("\(what): ...asked for again, and ten seconds on: nothing asked of its apps", did.isEmpty, "\(did)")
        }
    }
    // One of a split slow to start: the others in their parts meanwhile, to be used; then all of it, the keys where the person is.
    for moves in [false, true] {
        let r = HostRig()
        r.world.startTakes["test.Slow"] = 5
        var early: [String] = [], keys = ""
        let watch = Task { await r.world.sleep(2.5); early = r.inView; if moves { _ = await r.engine.focus(r.id("TextEdit")) }; await r.world.sleep(0.5); keys = r.keys }
        r.split(["Slow", "Notes", "TextEdit"])
        _ = watch
        check("split: one slow to start: the others there meanwhile\(moves ? ", used" : "")", early.contains("Notes") && early.contains("TextEdit") && !early.contains("Slow") && keys == (moves ? "TextEdit" : "Notes"), "\(early) \(keys)")
        r.pass(1)
        check("split: ...then all three, the keys \(moves ? "where the person is" : "as picked")", ["Slow", "Notes", "TextEdit"].allSatisfy { r.inView.contains($0) } && r.keys == (moves ? "TextEdit" : "Slow"), "\(r.inView) \(r.keys) \(r.told.suffix(4))")
    }
    // An app that isn't there yet beside the one shown: that one goes to its part at once and stays, a loader over the rest.
    do {
        let r = HostRig(), halves = r.panes(2)
        r.open("Notes")
        var at = ""
        r.world.onStartedWindow = { _ in at = r.at("Notes") }
        let seen = r.parts([halves[0]]) { r.split(["Notes", "TextEdit"]) }
        r.shows("split: an app started beside the one shown", "Notes", "TextEdit")
        check("split: ...that one in its half meanwhile, never away, the loader the other's",
              seen == [["Notes"]] && at == "286,70 710×1033" && r.loading.suffix(2) == ["TextEdit", ""], "\(seen) \(at) \(r.loading)")
    }
    // One whose app doesn't answer: the other in its part all the same, the screen not held for it, and its box says so. Once
    // the app goes on it does what it was asked for then: it stays out of sight.
    for publicOnly in [false, true] {
        let r = HostRig(publicOnly: publicOnly)
        r.has(["Notes", "TextEdit", "Mail"])
        let holds = Holds(r.world), t0 = r.world.clock
        r.world.hangs(r.pid("TextEdit"), for: 8)
        let got = r.split(["Notes", "TextEdit"])
        r.shows("split: one app hangs\(publicly(publicOnly)): the other in its part", "Notes")
        check("split: ...that one said to have failed, within 4 s",
              got["Notes"] == .shown(r.id("Notes"), placed: true) && got["TextEdit"] == .failed(.place, "its window didn't come in front")
              && r.at("Notes") == "286,70 710×1033" && r.world.clock - t0 < 4,
              "\(got) \(r.at("Notes")) \(r.world.clock - t0) s")
        check("split: ...the screen not held longer than 0.5 s for it",
              holds.each.isEmpty == publicOnly && holds.since == nil && holds.each.allSatisfy { $0 < 0.5 }, "\(holds.each) \(holds.since ?? 0)")
        r.later(9)
        r.shows("split: ...the same once it answers again", "Notes")
        r.split(["Notes", "TextEdit"])
        r.shows("split: ...and both at the next pick", "Notes", "TextEdit")
    }
    // Something else happens while the screen is held for it: let go all the same, and what can be shown is.
    let meanwhile: [(String, (HostRig) -> Void, String)] = [("one of its apps quits", { $0.world.personQuits($0.pid("TextEdit")) }, "Notes"), ("another row is picked", { $0.pick("Mail") }, "Mail")]
    for (what, happens, left) in meanwhile {
        let r = HostRig()
        r.has(["Notes", "TextEdit", "Mail"])
        let holds = Holds(r.world)
        r.world.onCall = { [unowned w = r.world] in if $0 == "freeze" { w.after(0.005) { happens(r) } } }
        r.split(["Notes", "TextEdit"])
        r.later(1)
        r.world.onCall = nil
        r.shows("split: \(what) as it comes in: \(left) shown", left)
        check("split: ...the screen let go within 0.5 s", !holds.each.isEmpty && holds.since == nil && holds.each.allSatisfy { $0 < 0.5 }, "\(holds.each) \(holds.since ?? 0)")
    }
    // The hold refused by the window server: a split comes in all the same.
    do {
        let r = HostRig()
        r.has(["Notes", "page", "Mail"])
        r.world.fail = ["freeze"]
        r.split(["Notes", "page"])
        r.shows("split: the screen can't be held: there all the same", "Notes", "page")
    }
    // Split, and then one of the two alone: the other app is as large as the page again, ready for its pick. A page's window
    // that's only ever a part of a split keeps its half: made as large, its page laid itself out again in view the next time.
    do {
        let r = HostRig(), half = r.panes(2)[1]
        r.has(["Mail", "page", "page#pane1", "Notes"])
        r.split(["page", "page#pane1"])
        r.later(1)
        let was = r.at("page#pane1")
        r.open("page")
        r.later(3)
        check("split: one page of the two shown alone: the other's window keeps its half", r.at("page#pane1") == was && r.frame("page#pane1")?.width ?? 0 < half.width + 12, "\(was) \(r.at("page#pane1"))")
        let did = r.during { r.split(["page", "page#pane1"]) }
        r.shows("split: ...and both again", "page", "page#pane1")
        check("split: ...that one not placed again for it", r.frames(did.calls, of: "page#pane1") == 0, "\(did.calls)")
        r.split(["Mail", "Notes"])
        r.later(1)
        r.open("Mail")
        r.later(3)
        check("split: one app of the two shown alone: the other is as large as the page", r.fits("Notes"), r.at("Notes"))
    }
    // A small app in the middle of the page: the one before is never seen round it, nor through the page's hole for it (a piece
    // of a map stood in the Calculator's place for 50 ms, 2026-12-23): the screen held still for that alone. One that hangs
    // doesn't hold it for long, and with the hold refused it comes in all the same.
    let its = CGRect(x: 881, y: 383, width: 230, height: 408), beside = CGRect(x: 300, y: 90, width: 100, height: 100)
    for before in [["Notes"], ["Notes", "TextEdit"]] {
        let what = "a small app after \(before.joined(separator: " and "))"
        func rig() -> HostRig { let r = HostRig(); r.has(["Calculator", "TextEdit", "Notes"]); if before.count > 1 { r.split(before) }; r.later(1); return r }
        do {
            let r = rig(), holds = Holds(r.world), seen = r.parts([its, beside]) { r.open("Calculator") }
            r.shows("\(what): shown", "Calculator")
            check("\(what): ...it and the page round it at once", seen.count == 2 && seen.last == ["Calculator", "Margin"], "\(seen)")
            check("\(what): ...the screen held once, for less than 0.2 s", holds.once(under: 0.2), "\(holds.each)")
            let back = r.parts([its, beside]) { r.open("Notes") }
            check("\(what): ...and a larger one after it: at once too", back == [["Calculator", "Margin"], ["Notes", "Notes"]] && holds.each.count == 2 && holds.each[1] < 0.2, "\(back) \(holds.each)")
        }
        do {
            let r = rig(), holds = Holds(r.world)
            r.world.hangs(r.pid("Calculator"), for: 1.2)
            r.open("Calculator")
            r.shows("\(what): its app hangs for a second: there all the same", "Calculator")
            check("\(what): ...the screen not held longer than 0.5 s for it", holds.since == nil && holds.each.allSatisfy { $0 < 0.5 }, "\(holds.each) \(holds.since ?? 0)")
        }
        do {
            let r = rig()
            r.world.fail = ["freeze"]
            r.open("Calculator")
            r.shows("\(what): the screen can't be held: there all the same", "Calculator")
        }
    }
    heldFromThePick()
    // A second page whose window never comes: the first in its half, not away for good.
    do {
        let r = HostRig()
        r.has(["page"])
        r.copy.makesWindow = false
        let got = r.split(["page", "page#pane1"])
        r.shows("split: a second page that can't be made: the first in its half", "page")
        check("split: ...the other's box says so",
              got["page"] == .shown(r.id("page"), placed: true) && got["page#pane1"]?.isFailed == true && r.frame("page")?.width == 704, "\(got) \(r.at("page"))")
    }
    // One of them alone again: over the whole page before the page's hole is (the hole first showed bare ground there for
    // 70 ms, 2026-12-23).
    for (name, other) in [("Notes", "TextEdit"), ("page", "Notes")] {
        let r = HostRig()
        r.has([name, other])
        r.split([name, other])
        var told: [String] = []
        let tells = r.engine.hostedWindows
        r.engine.hostedWindows = { told.append($0.isEmpty ? r.at(name) : "\($0.count)"); tells?($0) }
        let seen = r.parts(r.panes(2)) { r.open(name) }
        r.shows("split: \(name) alone again: the whole page", name)
        check("split: ...there before the page's hole grows, no bare ground", told == [r.at(name)] && seen == [[name, other], [name, name]], "\(told) \(seen)")
    }
}

private extension HostResult {
    var isFailed: Bool { if case .failed = self { true } else { false } }
}

// ---- its parts ----

private func paneTests() {
    // The keys to each part in turn: nothing moves, none is out of sight for a moment.
    for publicOnly in [false, true] {
        let r = HostRig(publicOnly: publicOnly)
        r.has(["page", "page#pane1", "Notes", "TextEdit"])
        for names in [["Notes", "TextEdit"], ["page", "Notes"], ["page", "page#pane1"], ["Notes", "page", "TextEdit"]] {
            r.split(names)
            for n in names.dropFirst() + [names[0]] {
                var ok = false, did: (calls: [String], told: [String]) = ([], [])
                let seen = r.parts(r.panes(names.count)) { did = r.during { ok = r.focus(n) } }
                r.shows("parts of \(names.joined(separator: ", "))\(publicly(publicOnly)): \(n) focused", all: [n] + names.filter { $0 != n })
                // (With public calls only an app comes in front with every window it has, over the others for a moment.)
                check("parts: ...none of them moved\(publicOnly ? "" : ", the others in view all the while")",
                      ok && (publicOnly || seen == [names]) && names.allSatisfy { r.frames(did.calls, of: $0) == 0 }, "\(ok) \(seen) \(did.calls)")
            }
        }
    }
    // ⌘` is Safari's own: from one page of a split to the other. That one's part is told to be the focused one.
    do {
        let r = HostRig()
        r.has(["page", "page#pane1"])
        r.split(["page", "page#pane1"])
        r.later(1)
        var turned: [String] = []
        r.engine.onTurn = { id in turned.append(r.name(id)); Task { await r.engine.focus(id, fronted: true) } }
        r.keysTurn(to: "page#pane1")
        r.shows("parts: ⌘` from one page to the other: it's the focused one", "page#pane1", "page")
        check("parts: ...told once", turned == ["page#pane1"], "\(turned)")
    }
    // A window of an app's own lying over the other half: a press in it is its app's, whose page isn't put over it.
    do {
        let r = HostRig()
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"], focused: "TextEdit")
        let own = r.world.newWindow(of: r.pid("Notes"), CGRect(x: 1050, y: 300, width: 500, height: 400)), at = CGPoint(x: 1300, y: 500)
        r.pass(1)
        r.world.personClicks(own, at: at)
        let under = r.engine.visibleHost(at: at)
        r.run { if let under { await r.engine.focus(under) } }
        r.pass(0.5)
        check("parts: a press in an app's own window over the other half: its part has the keys, that window in front",
              under == r.id("Notes") && r.engine.shown == under && r.keys == "Notes 2" && r.inView.first == "Notes 2" && Set(r.inView.prefix(3)) == ["Notes 2", "Notes", "TextEdit"],
              "\(r.order) | \(r.keys) | \(under?.raw ?? "none")")
    }
    // One part given to another app, there already or not: the other part stays as it is.
    for ready in [true, false] {
        let r = HostRig(), what = ready ? "an app that's there" : "an app that has to start"
        r.has((ready ? ["Mail"] : []) + ["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.later(1)
        var did: (calls: [String], told: [String]) = ([], [])
        let seen = r.parts([r.panes(2)[0]]) { did = r.during { r.split(["Notes", "Mail"]) } }
        r.shows("parts: the second half given to \(what)", "Notes", "Mail")
        check("parts: ...the first never away, not moved, the one before under Margin's base",
              seen == [["Notes"]] && r.frames(did.calls, of: "Notes") == 0 && r.inView.last == "TextEdit" && did.told.contains("parked TextEdit"), "\(seen) \(did.calls) \(r.order)")
    }
    // The one with the keys goes: its row closed, or its app quits by itself. The others stay in their parts, one with the keys.
    for quits in [false, true] {
        let r = HostRig()
        r.has(["Notes", "page", "TextEdit"])
        r.split(["Notes", "page", "TextEdit"], focused: "TextEdit")
        r.later(1)
        var did: (calls: [String], told: [String]) = ([], [])
        let pid = r.pid("TextEdit"), seen = r.parts(Array(r.panes(3).prefix(2))) {
            did = r.during { if quits { r.world.personQuits(pid) } else { r.close("TextEdit") }; r.pass(1) }
        }
        r.shows("parts: \(quits ? "an app that quits" : "a row closed"): the other two in their parts", "page", "Notes")
        check("parts: ...neither away for a moment, nor moved",
              seen == [["Notes", "page"]] && !did.calls.contains { $0.hasPrefix("frame") } && did.told.contains(quits ? "quit TextEdit" : "closed TextEdit")
                  && !r.world.processRuns(pid: pid), "\(seen) \(did)")
    }
    // An app of one size: in the middle of its part, there as much with the keys as without.
    do {
        let r = HostRig()
        r.has(["Notes", "Calculator"])
        r.split(["Notes", "Calculator"])
        r.shows("parts: an app of one size: in the middle of its half", "Notes", "Calculator")
        check("parts: ...at its own size", r.at("Calculator") == "1236,383 230×408", r.at("Calculator"))
        r.focus("Calculator")
        r.shows("parts: ...with the keys", "Calculator", "Notes")
    }
    // A window its app moves or sizes, or the person pulls away: back over its own part, once no button is held.
    for (names, role, mover) in [(["Notes", "TextEdit"], HostRole.pane, "TextEdit"), (["page", "Notes"], .pane, "page"), (["Notes", "page#card"], .card, "Notes")] {
        let r = HostRig(), rects = role == .card ? [HostRig.page, CGRect(x: 600, y: 200, width: 700, height: 600)] : r.panes(2)
        r.has(names)
        r.lays([(names[0], .main, rects[0]), (names[1], role, rects[1])], focused: names[1])
        r.later(1)
        r.world.buttonsDown = true
        r.world.moves(r.window(mover), to: CGRect(x: 500, y: 300, width: 640, height: 480))
        r.pass(1)
        check("parts: \(mover) pulled at: left alone while the button is held", r.at(mover) == "500,300 640×480", r.at(mover))
        r.world.buttonsDown = false
        r.pass(1)
        r.shows("parts: ...then back over its part\(role == .card ? ", under the card" : "")", names[1], names[0])
    }
}

private extension HostRig {
    // ⌘` pressed in an app with two windows shown: macOS puts the other one in front, with the keys.
    func keysTurn(to name: String) {
        let n = window(name), pid = pid(name)
        world.puts(n, over: window(self.name(engine.shown!)))
        (world.main[pid], world.focused[pid]) = (n, n)
        world.note(.focused, pid, n)
        pass(1)
    }
}

// ---- a preview's card ----

private func cardTests() {
    // Over an app, a page, a split: what's under it stays as it is, and has its keys back once the card is closed.
    for (under, publicOnly) in [(["Notes"], false), (["Notes"], true), (["page"], false), (["Notes", "TextEdit"], false), (["page", "Notes"], false)] {
        let r = HostRig(publicOnly: publicOnly), card = CGRect(x: 600, y: 200, width: 700, height: 600)
        let what = "card over \(under.joined(separator: " and "))\(publicly(publicOnly))", panes = under.count > 1 ? r.panes(2) : [HostRig.page]
        r.has(under)
        if under.count > 1 { r.split(under); r.later(1) }
        // (Each one's part beside the card: at the page's left and right.)
        let beside = [CGRect(x: 300, y: 100, width: 200, height: 900), CGRect(x: 1400, y: 100, width: 200, height: 900)].prefix(under.count)
        let all = zip(under, panes).enumerated().map { ($1.0, $0 == 0 ? HostRole.main : .pane, Optional($1.1)) } + [("page#card", .card, card)]
        let first = r.parts(Array(beside)) { r.lays(all, focused: "page#card") }
        r.shows("\(what): in front, with the keys", all: ["page#card"] + under.reversed())
        // (A page of Safari's is out of sight while Safari opens another window: that one's toolbar pushes it down first.)
        if under[0] != "page", !publicOnly { check("\(what): ...what's under it never away", first == [under], "\(first)") }
        check("\(what): ...right over its place, the pointer there the card's",
              r.at("page#card") == "600,167 700×633" && r.engine.visibleHost(at: CGPoint(x: 900, y: 500)) == r.id("page#card"), r.at("page#card"))
        r.later(1)
        var did: (calls: [String], told: [String]) = ([], [])
        let seen = r.parts(Array(beside)) { did = r.during { r.close("page#card"); r.focus(under[0]); r.later(1) } }
        r.shows("\(what): closed: as before, with the keys", all: under)
        check("\(what): ...nothing moved, nothing away", seen == [under] && !did.calls.contains { $0.hasPrefix("frame") }, "\(seen) \(did.calls)")
    }
}

// ---- the page area moved ----

private func dragTests() {
    // The sidebar dragged wider and back, then narrower: what's shown reaches the sidebar's edge at every frame (a strip of bare
    // ground stood there, 2026-12-23), never past the page's other side, and rests exactly over its part at the end.
    let r = HostRig()
    r.has(["page", "TextEdit", "Notes"])
    for names in [["Notes"], ["page"], ["Notes", "page"], ["page", "TextEdit", "Notes"]] {
        let what = names.joined(separator: ", ")
        if names.count > 1 { r.split(names) } else { r.open(names[0]) }
        r.later(1)
        // How long a strip of the page's ground was bare, at the sidebar's edge or at the other side.
        var edges: [CGFloat] = [290], since: Double?, bare = 0.0
        let before = r.world.onClock
        r.world.onClock = {
            before?()
            edges.append(r.placement.page.minX)
            guard let left = r.frame(names[0]), let right = r.frame(names.last!) else { return }
            let whole = left.minX <= edges.suffix(6).max()! + 1 && right.maxX >= HostRig.page.maxX - 1 && min(left.maxY, right.maxY) >= HostRig.page.maxY - 1
            if let from = since { bare = max(bare, r.world.clock - from) }
            since = whole ? nil : since ?? r.world.clock
        }
        let ways = [stride(from: 290, through: 420, by: 10), stride(from: 420, through: 80, by: -20)].flatMap { $0.map { CGFloat($0) } }
        let pages = ways.map { CGRect(x: $0, y: 74, width: 1702 - $0, height: 1025) }
        let did = r.during { r.drags(pages, panes: names.count == 1 ? [] : pages.map { page in
            let w = (page.width - 8 * CGFloat(names.count - 1)) / CGFloat(names.count)
            return Dictionary(uniqueKeysWithValues: names.enumerated().map { ($1, CGRect(x: page.minX + CGFloat($0) * (w + 8), y: page.minY, width: w, height: page.height).integral) })
        }) }
        r.world.onClock = before
        r.shows("sidebar dragged beside \(what): over its part at the end", all: names, top: names.last)
        check("sidebar dragged: ...no bare ground beside it for as long as a frame", bare < 1.0 / 60, "\(bare) s")
        check("sidebar dragged: ...each follows at every other frame at least",
              names.allSatisfy { r.frames(did.calls, of: $0) > pages.count / 2 }, "\(names.map { r.frames(did.calls, of: $0) }) of \(pages.count)")
        r.pageGoes(HostRig.page, panes: names.count == 1 ? [:] : Dictionary(uniqueKeysWithValues: zip(names, r.panes(names.count))))
    }
    // A divider dragged with a third part beside it: that one isn't touched. Of the two, the app follows as the page does, and
    // one that keeps a size of its own is set in the middle of its part once it's over.
    do {
        let r = HostRig(), p = r.panes(3)
        r.has(["Notes", "Calculator", "page"])
        r.split(["Notes", "Calculator", "page"])
        r.pass(1)
        let steps = stride(from: CGFloat(5), through: 200, by: 5).map { x in
            ["Notes": CGRect(x: p[0].minX, y: 74, width: p[0].width + x, height: 1025), "Calculator": CGRect(x: p[1].minX + x, y: 74, width: p[1].width - x, height: 1025), "page": p[2]]
        }
        let t0 = r.world.clock
        var calls: [(what: String, at: Double)] = []
        r.world.onCall = { calls.append(($0, r.world.clock - t0)) }
        r.drags(steps.map { _ in HostRig.page }, panes: steps)
        r.world.onCall = nil
        func of(_ n: String) -> [Double] { calls.filter { $0.what.hasPrefix("frame \(r.window(n)) ") }.map(\.at) }
        r.shows("divider dragged: each over its part at the end", "Notes", "Calculator", "page", top: "page")
        check("divider dragged: ...one follows, the small app only once it's over, the third untouched",
              of("Notes").count > 20 && of("Calculator").allSatisfy { $0 > Double(steps.count) / 60 - 0.001 } && !of("Calculator").isEmpty && of("page").isEmpty,
              "\(of("Notes").count) \(of("Calculator")) \(of("page"))")
    }
    // What's out of sight is set to the page's new size too, once that has held for half a second: a switch moves nothing then.
    // The other parts of a split it was in: their own.
    do {
        let r = HostRig()
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.open("Mail")
        r.pass(1)
        let wide = CGRect(x: 90, y: 74, width: 1612, height: 1025)
        r.drags([CGRect(x: 190, y: 74, width: 1512, height: 1025), wide])
        check("page moved: those out of sight not touched as it goes", r.at("Notes") == "286,70 710×1033", r.at("Notes"))
        r.pass(1)
        let did = r.during { r.split(["Notes", "TextEdit"]) }
        r.shows("page moved: a split that was out of sight: each in its part", "Notes", "TextEdit")
        check("page moved: ...there before it was picked", !did.calls.contains { $0.hasPrefix("frame") }, "\(did.calls)")
    }
    // An app that takes no less than so much, in a smaller half: its least size told, for the page to lay its parts by.
    do {
        let r = HostRig()
        r.world.minSize["test.Big"] = CGSize(width: 900, height: 600)
        r.has(["Big", "Notes"])
        r.split(["Big", "Notes"])
        let least = r.engine.minimum(of: r.id("Big"))
        check("page moved: an app wider than its half: its least size told once",
              least == CGSize(width: 892, height: 0) && r.margin.minimums == 1 && r.engine.minimum(of: r.id("Notes")) == nil, "\(String(describing: least)) \(r.margin.minimums)")
        r.pageGoes(HostRig.page, panes: ["Big": CGRect(x: 290, y: 74, width: 892, height: 1025), "Notes": CGRect(x: 1190, y: 74, width: 512, height: 1025)])
        r.inTheirs("page moved: ...the parts laid by that: both in theirs", "Big", "Notes")
        check("page moved: ...neither over the other", r.at("Big") == "286,70 900×1033", r.at("Big"))
    }
    // Such an app that answers first and takes its new size after Margin looked (HostsMachine, 2026-12-24): its whole page isn't
    // learnt as the smallest it takes, its own is, a moment later.
    for late in [0.05, 0.16, 0.4] {
        let r = HostRig()
        r.world.minSize["test.Big"] = CGSize(width: 900, height: 600)
        r.has(["Big", "Notes"])
        r.world.sizesLate["test.Big"] = late
        r.split(["Big", "Notes"])
        let first = r.engine.minimum(of: r.id("Big"))
        r.pass(1.5)
        let least = r.engine.minimum(of: r.id("Big"))
        check("page moved: an app wider than its half, there \(late) s after it answered: its least size right",
              first?.width ?? 892 == 892 && least == CGSize(width: 892, height: 0), "\(String(describing: first)), then \(String(describing: least))")
        r.pageGoes(HostRig.page, panes: ["Big": CGRect(x: 290, y: 74, width: 892, height: 1025), "Notes": CGRect(x: 1190, y: 74, width: 512, height: 1025)])
        r.pass(1)
        r.inTheirs("page moved: ...the parts laid by that: both in theirs", "Big", "Notes")
    }
    // One that takes any size, late too: none learnt. And one whose smallest grows less again: not held to what it was.
    do {
        let r = HostRig()
        r.has(["Slow", "Notes"])
        r.world.sizesLate["test.Slow"] = 0.3
        r.split(["Slow", "Notes"])
        r.pass(1.5)
        check("page moved: an app that takes its half late: no least size of its own", r.engine.minimum(of: r.id("Slow")) == nil, "\(String(describing: r.engine.minimum(of: r.id("Slow"))))")
        r.inTheirs("page moved: ...both in theirs", "Slow", "Notes")
    }
    // A page made ahead for a split's other half stays that half as the page area goes, its picks too (it drifted wider at each).
    do {
        let r = HostRig(), wide = CGRect(x: 90, y: 74, width: 1612, height: 1025)
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.open("Mail")
        let half = r.engine.hosts[r.id("Notes")]?.rect
        for _ in 0..<4 {
            r.placement = HostPlacement(page: wide, area: r.placement.area, display: r.placement.display)
            r.open("Mail")
            r.placement = HostPlacement(page: HostRig.page, area: r.placement.area, display: r.placement.display)
            r.pageGoes(HostRig.page)
        }
        check("page moved: a part out of sight, the page set by picks and by itself: where it was", half.map { r.engine.near(r.engine.hosts[r.id("Notes")]?.rect, $0) } == true, "\(r.engine.r(half)), then \(r.engine.r(r.engine.hosts[r.id("Notes")]?.rect))")
    }
}

// ---- a pane smaller than its app goes ----

// What of an app's window is too much for its pane lies out of sight: past the display, under the sidebar, or under the window
// beside it, which stays over it whoever has the keys (HostEngine `piles`).
private func underTests() {
    let p = HostRig.page
    func side(_ n: CGFloat, of all: CGFloat) -> CGRect { let w = ((p.width - 8 * (all - 1)) / all).rounded(.down); return CGRect(x: p.minX + n * (w + 8), y: p.minY, width: w, height: p.height) }
    func big(_ size: CGSize, publicOnly: Bool = false) -> HostRig { let r = HostRig(publicOnly: publicOnly); r.world.minSize["test.Big"] = size; r.has(["Big", "Notes", "TextEdit"]); return r }
    // `low` under `high`, both over Margin's base, the front app, the keys.
    func lies(_ label: String, _ r: HostRig, _ high: String, over low: String, keys: String) {
        let v = r.inView, base = v.firstIndex(of: "Margin") ?? 0
        check(label, (v.firstIndex(of: high) ?? 99) < (v.firstIndex(of: low) ?? -1) && (v.firstIndex(of: low) ?? 99) < base && r.keys == keys && r.front == keys && !r.world.frozen, "\(r.order) | \(r.front) | \(r.keys)")
    }
    // From its pane's corner: past the display's edge at the page's end, under the one beside it from any other.
    do {
        let r = big(CGSize(width: 900, height: 600))
        r.split(["Notes", "Big"])
        let last = r.frame("Big")!
        r.split(["Big", "Notes"])
        let first = r.frame("Big")!
        check("under: from its pane's corner, as wide as it goes no smaller than", first.width == 900 && first.minX == p.minX - 4 && last.width == 900 && last.minX == side(1, of: 2).minX - 4, "\(r.engine.r(first)) \(r.engine.r(last))")
        check("under: ...how wide it has to be is told, and its pane goes as small as any", r.engine.minimum(of: r.id("Big"))?.width == 892 && r.engine.floor(of: r.id("Big")) == nil)
        lies("under: ...under the one beside it, with the keys", r, "Notes", over: "Big", keys: "Big")
        r.pass(2)
        check("under: ...and nothing more is asked of it", r.during { r.pass(5) }.calls.isEmpty)
    }
    // Out of hiding with Stage Manager on macOS has it whole on the display: the last of four stood 660 points too far left,
    // over the two before it, and stayed (2026-12-24). And moved with no word of it: back at the next look.
    do {
        let r = HostRig(stageManager: true)
        r.world.minSize["test.Big"] = CGSize(width: 1020, height: 600)
        r.has(["Big", "Notes", "TextEdit", "Mail"])
        r.split(["Notes", "TextEdit", "Mail", "Big"], focused: "Big")
        check("under: the last of four, out of hiding: in its pane, past the display's end", r.frame("Big")?.minX == side(3, of: 4).minX - 4, "\(r.at("Big")), its pane \(side(3, of: 4))")
        r.pass(1)
        r.world.wins[r.window("Big")]!.frame.origin.x = 690
        r.engine.poll()
        r.pass(1)
        check("under: ...moved with no word of it: back at the next look", r.frame("Big")?.minX == side(3, of: 4).minX - 4, r.at("Big"))
        check("under: ...once for a place it can't be moved from", { r.world.unmovable.insert(r.window("Big")); r.world.wins[r.window("Big")]!.frame.origin.x = 690; r.engine.poll(); r.pass(1); return r.during { for _ in 0..<4 { r.engine.poll(); r.pass(1) } }.calls.filter { $0.hasPrefix("frame") }.isEmpty }())
    }
    // With another display at that edge, macOS has a window that's more than half past it on that one, and it jumps there
    // (2026-12-25): its pane keeps room for half of it, and with less it lies further left, under the pane beside it.
    do {
        let r = HostRig(), end = FakeHostWorld.screen.maxX
        r.world.minSize["test.Big"] = CGSize(width: 1020, height: 600)
        r.has(["Big", "Notes", "TextEdit", "Mail"])
        r.split(["Notes", "TextEdit", "Mail", "Big"], focused: "Big")
        check("beside a display: none there, past the edge by most of it", r.frame("Big").map { $0.midX > end } == true && r.engine.floor(of: r.id("Big")) == nil, r.at("Big"))
        r.world.otherScreens = [HostScreen(all: CGRect(x: end, y: 0, width: 1920, height: 1080), free: CGRect(x: end, y: 25, width: 1920, height: 1055), bar: 25)]
        r.engine.displaysChanged()
        r.pass(1)
        check("beside a display: one connected: more than half of it on Margin's", r.frame("Big").map { $0.midX < end && $0.midX > end - 8 } == true, r.at("Big"))
        lies("beside a display: ...under the pane beside it", r, "Mail", over: "Big", keys: "Big")
        check("beside a display: ...and its pane goes no smaller than half of it", r.engine.floor(of: r.id("Big")).map { (500...520).contains($0.width) && $0.height == 0 } == true && r.engine.floor(of: r.id("Mail")) == nil, "\(String(describing: r.engine.floor(of: r.id("Big"))))")
        check("beside a display: ...nothing more is asked of it", r.during { r.pass(5) }.calls.isEmpty)
        r.split(["Notes", "Big"])
        check("beside a display: a wide pane: from its corner, as ever", r.frame("Big")?.minX == side(1, of: 2).minX - 4, r.at("Big"))
        r.world.otherScreens = []
        r.engine.displaysChanged()
        check("beside a display: gone: as small as any again", r.engine.floor(of: r.id("Big")) == nil)
    }
    // Margin's Desktop moved over to another display: a window that didn't take its new size there, still at its old one.
    do {
        let r = HostRig()
        r.has(["TextEdit", "Notes"])
        r.shows("before its display changes", all: ["Notes"])
        let there = CGRect(x: 1710, y: 0, width: 1920, height: 1080), page = CGRect(x: 1986, y: 70, width: 1632, height: 1000), was = r.frame("Notes")!
        r.world.otherScreens = [HostScreen(all: there, free: there.insetBy(dx: 0, dy: 25), bar: 25)]
        r.placement = HostPlacement(page: page, area: there, display: there)
        r.engine.follow(r.placement)
        r.pass(0.1)
        r.world.wins[r.window("Notes")]!.frame = CGRect(x: page.midX - was.width / 2, y: page.minY, width: was.width, height: was.height)
        r.pass(2)
        check("another display: placed again once it's over there", r.frame("Notes").map { abs($0.width - page.width - 8) <= 1 && abs($0.minX - page.minX + 4) <= 1 } == true, r.at("Notes"))
    }
    // ...and opened only a while after.
    do {
        let r = HostRig()
        r.has(["TextEdit", "Notes"])
        r.shows("before its display changes, another Desktop shown", all: ["Notes"])
        r.world.start("test.Files")
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(1)
        let there = CGRect(x: 1710, y: 0, width: 1920, height: 1080), page = CGRect(x: 1986, y: 70, width: 1632, height: 1000), was = r.frame("Notes")!
        r.world.otherScreens = [HostScreen(all: there, free: there.insetBy(dx: 0, dy: 25), bar: 25)]
        r.placement = HostPlacement(page: page, area: there, display: there)
        r.engine.follow(r.placement)
        r.pass(0.1)
        r.world.wins[r.window("Notes")]!.frame = CGRect(x: page.midX - was.width / 2, y: page.minY, width: was.width, height: was.height)
        r.pass(8)
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.pass(1.5)
        check("another display: opened a while after: placed again then", r.frame("Notes").map { abs($0.width - page.width - 8) <= 1 && abs($0.minX - page.minX + 4) <= 1 } == true, r.at("Notes"))
    }
    // On a second display with the main one to its right: macOS leaves a window where it was that would be a fifth over the edge.
    do {
        let r = HostRig(), there = CGRect(x: -1920, y: 0, width: 1920, height: 1080), page = CGRect(x: -1440, y: 70, width: 1432, height: 1002)
        r.world.minSize["test.Big"] = CGSize(width: 1020, height: 600)
        r.world.otherScreens = [HostScreen(all: there, free: there.insetBy(dx: 0, dy: 25), bar: 25)]
        r.placement = HostPlacement(page: page, area: there, display: there)
        r.has(["Big", "Notes", "TextEdit", "Mail"])
        r.split(["Notes", "TextEdit", "Mail", "Big"], focused: "Big")
        r.pass(1)
        check("on a second display, the main one beside it: four fifths of it on Margin's", r.frame("Big").map { $0.maxX > 0 && $0.maxX < 1020 * 0.2 && $0.maxX > 1020 * 0.2 - 8 } == true, r.at("Big"))
        check("on a second display, the main one beside it: ...as its pane's floor has it", r.engine.floor(of: r.id("Big")).map { (806...830).contains($0.width) } == true, "\(String(describing: r.engine.floor(of: r.id("Big"))))")
    }
    // A swipe with the keys in the one under: the one over it has the stage, so that stays, the front app as well. (The other hidden
    // as the front app, macOS made this one it and went back to Margin's Desktop, 2026-12-24.)
    do {
        let r = HostRig(stageManager: true)
        r.engine.hidesFromDock = { false }
        r.world.minSize["test.Big"] = CGSize(width: 900, height: 600)
        r.has(["Big", "Notes"])
        r.split(["Big", "Notes"], focused: "Notes")
        r.later(1)
        r.focus("Big")
        r.later(1)
        r.margin.swipeBegins()
        r.pass(0.6)
        check("under: a swipe with the keys in the one under: the one over it stays, in front, the other hidden for good", r.world.hidden == [r.pid("Big")] && r.world.front == r.pid("Notes"), "\(r.world.hidden) \(r.world.front ?? 0) \(r.order)")
        r.engine.swipeEnded(givenUp: true)
        r.pass(2)
        lies("under: ...given up: both there, its keys back", r, "Notes", over: "Big", keys: "Big")
    }
    // Cut by macOS while another Desktop is shown, the Dock up there: nothing is asked of it until the person is back.
    do {
        let r = HostRig()
        r.has(["Notes"])
        r.split(["page", "page#pane1"])
        r.world.start("test.Else")
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(1)
        let n = r.window("page"), whole = r.world.wins[n]!.frame
        let away = r.during { r.world.moves(n, to: CGRect(origin: whole.origin, size: CGSize(width: whole.width, height: whole.height - 70))); for _ in 0..<6 { r.engine.poll(); r.pass(1) } }
        check("under: a window cut on another Desktop: left so there", !away.calls.contains { $0.hasPrefix("frame") }, "\(away.calls.suffix(4))")
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.pass(1)
        check("under: ...whole again on Margin's", r.world.wins[n]!.frame == whole, "\(r.world.wins[n]!.frame)")
    }
    // Apps that come in front slower than one that answers does: waited for, each by itself (a pane said its app couldn't be
    // opened, 2026-12-24).
    do {
        let r = big(CGSize(width: 900, height: 600))
        r.world.raiseTakes = 0.35
        r.split(["Notes", "Big", "TextEdit"])
        r.pass(3)
        lies("under: slow to come in front: all there, in their order", r, "TextEdit", over: "Big", keys: "Notes")
        check("under: ...none given up", r.engine.counts["a pile waited for its last"] ?? 0 > 0 && ["Notes", "Big", "TextEdit"].allSatisfy { r.order.contains($0) }, "\(r.engine.counts) \(r.order)")
    }
    // An arrow pressed in a pane without the keys: its page has the new panes first, the engine hears 0.09 s later, with the keys
    // for it. As it was until all of it is there (its hold went as the rest began: each app on its way was seen, 2026-12-24).
    for stage in [false, true] {
        let r = HostRig(stageManager: stage), holds = Holds(r.world)
        r.world.minSize["test.Big"] = CGSize(width: 900, height: 600)
        if stage { r.engine.hidesFromDock = { false } }
        r.has(["Big", "Notes", "TextEdit"])
        r.split(["Notes", "Big", "TextEdit"])
        r.later(1)
        let had = holds.each.count
        r.world.raiseTakes = 0.05
        let seen = r.parts([350, 700, 1100].map { CGRect(x: p.minX + $0, y: p.midY, width: 2, height: 2) }) {
            let rects = [CGRect(x: p.minX, y: p.minY, width: 250, height: p.height), CGRect(x: p.minX + 258, y: p.minY, width: 892, height: p.height), CGRect(x: p.minX + 1158, y: p.minY, width: p.width - 1158, height: p.height)]
            r.engine.panesMove()
            r.later(0.03)
            r.engine.askedFor = { ["big"] }
            r.run { _ = await r.engine.pageRectChanged(r.placement, rects: [r.id("Notes"): rects[0], r.id("Big"): rects[1], r.id("TextEdit"): rects[2]]) }
            r.lays([("Notes", .main, rects[0]), ("Big", .pane, rects[1]), ("TextEdit", .pane, rects[2])], focused: "Big")
            r.engine.askedFor = { [] }
            r.later(0.3)
        }
        check("under: opened by its arrow\(stage ? ", with Stage Manager" : ""): as before, then all of it", seen.count == 2 && holds.each.count == had + 1 && (holds.each.last ?? 9) < 0.5 && !r.world.frozen && r.keys == "Big", "\(seen) \(holds.each) \(r.order)")
    }
    // A press given to it with another app's window up there: one that isn't where Margin is changes nothing, one that
    // is goes behind it all before that one has the keys. (Any window counted, one far off the display too, and only after the press:
    // the app over it was the front one again for 0.12 s, and the whole of the one pressed went pale and back, HostsMachine under
    // Warp, 2026-12-26.)
    let there = CGRect(x: side(1, of: 3).minX + 40, y: 300, width: 200, height: 200)
    for (what, at, covers, active) in [("off the display", CGRect(x: -10000, y: -10000, width: 300, height: 200), false, false),
                                       ("on another display", CGRect(x: 1800, y: 200, width: 600, height: 400), false, false),
                                       ("over its pane", there, true, false), ("over its pane, that app the front one", there, true, true),
                                       ("over the sidebar alone", CGRect(x: 20, y: 300, width: 200, height: 200), true, false)] {
        let r = big(CGSize(width: 900, height: 600))
        r.split(["Notes", "Big", "TextEdit"], focused: "TextEdit")
        r.pass(2)
        let its = r.world.start("test.Aside", windows: 0), n = r.world.newWindow(of: its, at, in: FakeHostWorld.marginSpace, quietly: true)
        r.world.puts(n, over: r.window("TextEdit"))
        if active { r.world.comesFront(its); r.pass(1) }
        var fronts: [String] = []
        let before = r.world.onClock, name = { r.world.front == r.pid("Big") ? "Big" : r.world.front == r.pid("TextEdit") ? "TextEdit" : "another" }
        r.world.onClock = { before?(); if !r.world.frozen, fronts.last != name() { fronts.append(name()) } } // (as they're seen)
        let did = r.during {
            r.run { await r.engine.comesUp(for: r.window("Big")) }
            if name() != "Big" { _ = r.world.keysOnly(pid: r.pid("Big"), window: r.window("Big"), from: []) }
            r.run { _ = await r.engine.focus(r.id("Big"), fronted: true) }
            r.pass(1)
        }
        r.world.onClock = before
        lies("under: pressed with another app's window \(what): the keys", r, "TextEdit", over: "Big", keys: "Big")
        if covers {
            let list = r.world.order()
            check("under: ...that one behind it all", ["Notes", "Big", "TextEdit"].allSatisfy { list.firstIndex(of: r.window($0))! < list.firstIndex(of: n)! }, r.order)
            check("under: ...the front app once, and to stay, all else behind a still screen", fronts == ["Big"] && did.calls.first == "freeze", "\(fronts) \(did.calls)")
        } else {
            check("under: ...the front app all along, nothing raised", fronts == ["Big"] && !did.calls.contains { $0.hasPrefix("raise") || $0.hasPrefix("front") }, "\(fronts) \(did.calls)")
        }
    }
    // Its keys come and go: nothing is raised for them. Put on top by its app, or by macOS: under again.
    do {
        let r = big(CGSize(width: 900, height: 600))
        r.split(["Notes", "Big", "TextEdit"])
        lies("under: in the middle: under the one after it", r, "TextEdit", over: "Big", keys: "Notes")
        r.pass(1)
        let did = r.during { r.focus("Big") }
        lies("under: ...given the keys: under it still", r, "TextEdit", over: "Big", keys: "Big")
        check("under: ...nothing raised for it", !did.calls.contains { $0.hasPrefix("raise") }, "\(did.calls)")
        r.focus("Notes")
        lies("under: ...another one has them", r, "TextEdit", over: "Big", keys: "Notes")
        r.focus("Big")
        r.pass(1)
        r.world.personClicks(r.window("Big"))
        r.pass(0.3)
        lies("under: ...on top by a click macOS routed: under it again", r, "TextEdit", over: "Big", keys: "Big")
        r.pass(6)
        r.focus("Notes")
        r.pass(1.5)
        r.world.personTabs(to: r.pid("Big"))
        r.pass(0.5)
        lies("under: ...in front by ⌘Tab: under it again", r, "TextEdit", over: "Big", keys: "Big")
        r.pass(6)
        r.focus("Notes")
        r.pass(1.5)
        r.world.personPicksInDock(r.pid("Big"))
        r.pass(0.2)
        lies("under: ...by its Dock icon, its window on top a moment later: under it again at once", r, "TextEdit", over: "Big", keys: "Big")
        r.pass(6)
        let menu = r.world.opensMenu(in: r.window("Big"))
        let open = r.during { r.pass(4) }
        check("under: ...on top with a menu open in it: left so, or the menu would close", open.calls.isEmpty && r.keys == "Big", "\(open.calls)")
        r.world.closeWindow(menu)
        r.world.typing = true
        check("under: ...nor while one types: a key would be another app's", r.during { r.pass(3) }.calls.isEmpty)
        r.world.typing = false
        r.pass(0.4)
        lies("under: ...and under it again as that's closed", r, "TextEdit", over: "Big", keys: "Big")
        r.open("Mail")
        r.pass(1)
        r.split(["Notes", "Big", "TextEdit"], focused: "Big")
        lies("under: ...gone from view and back with the keys", r, "TextEdit", over: "Big", keys: "Big")
        r.pass(1)
        r.world.comesFront(FakeHostWorld.own)
        r.pass(0.5)
        r.comesBack()
        lies("under: ...Margin's Dock icon clicked", r, "TextEdit", over: "Big", keys: "Big")
        r.pass(3)
        check("under: ...and it rests then", r.during { r.pass(5) }.calls.isEmpty)
        r.world.start("test.Else")
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(2)
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.pass(1)
        lies("under: ...a swipe away and back, macOS has the one on top in front: the keys back", r, "TextEdit", over: "Big", keys: "Big")
    }
    // Put right between two looks at the order (a raise on its way): nothing left to raise, and no crash (2026-12-24).
    do {
        let r = big(CGSize(width: 900, height: 600))
        r.split(["Notes", "Big", "TextEdit"], focused: "Big")
        r.pass(1)
        let low = r.window("Big"), high = r.window("TextEdit")
        for read in 1...10 {
            r.world.personClicks(low)
            var left = read
            r.world.onOrder = {
                guard let a = r.world.stack.firstIndex(of: low), let b = r.world.stack.firstIndex(of: high), a < b else { return }
                left -= 1
                if left == 0 { r.world.puts(high, over: low) }
            }
            r.pass(1)
            r.world.onOrder = nil
            r.pass(6)
        }
        lies("under: put right by another as it was looked at", r, "TextEdit", over: "Big", keys: "Big")
    }
    // Two pages of Safari's, one app: the one with the keys under the other.
    do {
        let r = HostRig()
        r.has(["Notes"])
        r.split(["page", "page#pane1"])
        r.world.wins[r.window("page")]?.minSize = CGSize(width: 900, height: 500)
        let w: CGFloat = 500, first = CGRect(x: p.minX, y: p.minY, width: w, height: p.height), rest = CGRect(x: p.minX + w + 8, y: p.minY, width: p.width - w - 8, height: p.height)
        r.pageGoes(p, panes: ["page": first, "page#pane1": rest])
        r.pass(1)
        check("under: two pages of one browser: the first under the second, with the keys", r.inView.prefix(2) == ["page#pane1", "page"] && r.keys == "page", "\(r.order) | \(r.keys)")
        r.focus("page#pane1")
        r.focus("page")
        r.pass(6)
        let menu = r.world.opensMenu(in: r.window("page"))
        let open = r.during { r.pass(2) }
        check("under: ...with a menu open in it: the other over it at once, the app in front as it was", r.inView.filter { $0.hasPrefix("page") }.prefix(2) == ["page#pane1", "page"] && !open.calls.contains { $0.hasPrefix("front") }, "\(r.order) \(open.calls)")
        r.world.closeWindow(menu)
        r.pass(1)
        check("under: ...and after they went to and fro", r.inView.prefix(2) == ["page#pane1", "page"] && r.keys == "page", "\(r.order) | \(r.keys)")
        // The app keeps its keys where they were, the first time it's asked.
        r.focus("page#pane1")
        r.pass(1)
        r.world.keepsKeys = 1
        r.focus("page")
        r.pass(1)
        check("under: ...the app slow to give them: asked again", r.world.keepsKeys == 0 && r.keys == "page", "\(r.world.keepsKeys) \(r.keys)")
        // To the person's Desktop and back: macOS puts the app's main one on top as Margin's comes in.
        r.world.start("test.Else")
        for has in ["page", "page#pane1"] {
            r.focus(has)
            r.pass(1)
            r.world.personSwipes(to: FakeHostWorld.desktop)
            r.pass(2)
            var over = 0.0, last = r.world.clock
            r.world.onClock = { if r.inView.first == "page" { over += r.world.clock - last }; last = r.world.clock }
            r.world.personSwipes(to: FakeHostWorld.marginSpace)
            r.pass(1)
            r.world.onClock = nil
            check("under: ...a swipe away and back with the keys in \(has == "page" ? "the one under" : "the one over it"): never over the other, the keys back", over == 0 && r.inView.prefix(2) == ["page#pane1", "page"] && r.keys == has, "\(over) \(r.order) | \(r.keys)")
        }
    }
    // One over the other: the upper one's rest goes under the lower one, its top in view.
    do {
        let r = big(CGSize(width: 500, height: 800))
        let h = ((p.height - 8) / 2).rounded(.down), up = CGRect(x: p.minX, y: p.minY, width: p.width, height: h), down = CGRect(x: p.minX, y: p.minY + h + 8, width: p.width, height: h)
        r.lays([("Big", .main, up), ("Notes", .pane, down)], focused: "Big")
        let f = r.frame("Big")!
        check("under: above another: its top where it was, its rest past its pane", f.minY == p.minY - 4 && f.height == 800, r.engine.r(f))
        lies("under: above another: under that one, with the keys", r, "Notes", over: "Big", keys: "Big")
        r.focus("Notes")
        lies("under: ...and without", r, "Notes", over: "Big", keys: "Notes")
        r.lays([("Notes", .main, up), ("Big", .pane, down)], focused: "Big")
        check("under: the lower one: past the display's edge, under none", r.frame("Big")!.minY == down.minY - 4 && r.order.hasPrefix("Big, Notes"), "\(r.at("Big")) \(r.order)")
    }
    // Dragged past what it takes and back: its end stays at its pane's.
    do {
        let r = big(CGSize(width: 900, height: 600))
        r.split(["Big", "Notes"])
        r.pageGoes(p, panes: ["Big": CGRect(x: p.minX, y: p.minY, width: 1000, height: p.height), "Notes": CGRect(x: p.minX + 1008, y: p.minY, width: p.width - 1008, height: p.height)])
        r.pass(1)
        check("under: with room for it again: in its pane", r.at("Big") == "\(Int(p.minX - 4)),\(Int(p.minY - 4)) 1008×\(Int(p.height + 8))", r.at("Big"))
        // (Seen in the other's pane it would lie over it.)
        var over = 0.0, last = r.world.clock
        r.world.onClock = {
            defer { last = r.world.clock }
            guard let f = r.frame("Big"), let pane = r.engine.visible[r.id("Notes")]?.rect, f.maxX > pane.minX + 30, r.inView.first == "Big" else { return }
            over += r.world.clock - last
        }
        let widths: [Int] = Array(stride(from: 1000, through: 400, by: -20)) + Array(repeating: 400, count: 20) + Array(stride(from: 400, through: 1000, by: 20))
        r.drags(widths.map { _ in p }, panes: widths.map { w in ["Big": CGRect(x: p.minX, y: p.minY, width: CGFloat(w), height: p.height), "Notes": CGRect(x: p.minX + CGFloat(w) + 8, y: p.minY, width: p.width - CGFloat(w) - 8, height: p.height)] })
        r.world.onClock = nil
        r.pass(1)
        check("under: a divider past what it takes and back: never over the pane beside it, whole again at the end",
              over < 0.06 && r.at("Big") == "\(Int(p.minX - 4)),\(Int(p.minY - 4)) 1008×\(Int(p.height + 8))", "\(over) \(r.at("Big"))")
    }
    // The first time past it, its least not known yet, over another one (nothing is raised while the mouse button is down: the
    // rest of its window lay over the pane below till the divider was let go, 2026-12-24). The keys stay.
    for keys in ["Big", "Notes"] {
        let r = big(CGSize(width: 600, height: 600))
        func halves(_ h: CGFloat) -> [String: CGRect] { ["Big": CGRect(x: p.minX, y: p.minY, width: p.width, height: h), "Notes": CGRect(x: p.minX, y: p.minY + h + 8, width: p.width, height: p.height - h - 8)] }
        r.lays([("Big", .main, halves(700)["Big"]), ("Notes", .pane, halves(700)["Notes"])], focused: keys)
        r.later(1)
        var over = 0.0, last = r.world.clock
        r.world.onClock = {
            defer { last = r.world.clock }
            guard let f = r.frame("Big"), let pane = r.engine.visible[r.id("Notes")]?.rect, f.maxY > pane.minY + 30, r.inView.first == "Big" else { return }
            over += r.world.clock - last
        }
        let heights = Array(stride(from: 700, through: 300, by: -10)) + Array(repeating: 300, count: 20)
        r.world.buttonsDown = true
        r.drags(heights.map { _ in p }, panes: heights.map { halves(CGFloat($0)) })
        r.world.buttonsDown = false
        r.world.onClock = nil
        check("under: a divider past what it takes for the first time, \(keys) with the keys: never over the pane below", over == 0 && r.keys == keys && r.front == keys, "\(over) \(r.keys) \(r.front) \(r.order)")
    }
    // A slow app beside one that goes no smaller, their divider dragged there and back: each of the two was under the other, and
    // both were raised in turn as it was let go (2026-12-24). In order at each moment, nothing raised.
    for by in [0.04, 0.12, 0.3] {
        let r = big(CGSize(width: 700, height: 600))
        r.world.sizesLate["com.apple.Notes"] = by
        func halves(_ w: CGFloat) -> [String: CGRect] { ["Big": CGRect(x: p.minX, y: p.minY, width: w, height: p.height), "Notes": CGRect(x: p.minX + w + 8, y: p.minY, width: p.width - w - 8, height: p.height)] }
        r.lays([("Big", .main, halves(640)["Big"]), ("Notes", .pane, halves(640)["Notes"])], focused: "Notes")
        r.later(2)
        var over = 0, told = 0
        r.engine.repiled = { told += 1 }
        r.world.onClock = { if r.inView.first != "Notes" { over += 1 } }
        r.world.calls = []
        let there = Array(stride(from: 640, through: 400, by: -24)), back = Array(stride(from: 400, through: 640, by: 24))
        for widths in [there, back, there + back] {
            r.drags(widths.map { _ in p }, panes: widths.map { halves(CGFloat($0)) }, every: 0.008, held: true)
            r.later(1)
        }
        r.world.onClock = nil
        check("under: an app \(by) s late beside one that goes no smaller, their divider dragged: in order at each moment, none raised",
              over == 0 && r.engine.counts["a pile made one by one"] == nil && r.engine.counts["a split's windows piled again"] == nil && !r.world.calls.contains { $0.hasPrefix("raise") } && r.keys == "Notes", "\(over) \(r.engine.counts) \(r.world.calls.filter { $0.hasPrefix("raise") }.prefix(6)) \(r.keys) \(r.order)")
        check("under: ...what lies between the two put right after it", told > 0, "\(told)")
    }
    // One of a fixed size in a smaller pane; its least known.
    do {
        let r = HostRig()
        r.world.fixedSize["test.Fixed"] = CGSize(width: 857, height: 553)
        r.has(["Fixed", "Notes"])
        r.split(["Notes", "Fixed"])
        check("under: of a fixed size, larger than its pane: from its pane's start, its size told", r.frame("Fixed")?.minX == side(1, of: 2).minX - 4 && r.engine.minimum(of: r.id("Fixed"))?.width == 849,
              "\(r.at("Fixed")) \(String(describing: r.engine.minimum(of: r.id("Fixed"))))")
    }
    // With public calls only nothing can be kept under another with the keys: a pane stops at its app's own least size.
    do {
        let r = big(CGSize(width: 900, height: 600), publicOnly: true)
        r.split(["Big", "Notes"])
        check("under: public calls only: its pane stops there", r.engine.floor(of: r.id("Big"))?.width == 892)
    }
}

// ---- what comes in front, and goes again ----

private func frontTests() {
    let here = FakeHostWorld.marginSpace, over = CGRect(x: 600, y: 300, width: 500, height: 400)
    // Another app's window over Margin, and gone by each way it can: as before, every part, the keys where they were.
    let ways: [(String, (HostRig, pid_t) -> Void)] = [("is left by Margin's Dock icon", { r, _ in r.world.comesFront(FakeHostWorld.own) }),
                                                      ("is hidden", { $0.world.personHides($1) }), ("quits", { $0.world.personQuits($1) })]
    for names in [["Notes"], ["page", "Notes"]] {
        let r = HostRig(), files = r.world.start("test.Files", in: here)
        r.has(names)
        if names.count > 1 { r.split(names) }
        for (way, goes) in ways {
            r.later(1)
            r.world.personTabs(to: files)
            r.pass(0.5)
            check("another app over \(names.joined(separator: " and ")): with its keys, what's shown right behind it",
                  r.keys == "Files" && Array(r.inView.prefix(names.count + 1)) == ["Files"] + names, "\(r.order) | \(r.keys)")
            goes(r, files)
            r.pass(1)
            r.shows("another app over it \(way): as before", all: names)
        }
    }
    // One of Margin's own that's out of sight: in front by itself, what's shown is in front again; its Dock icon clicked, its
    // row is picked. Safari's icon says nothing of which page.
    for names in [["Notes"], ["Notes", "TextEdit"]] {
        let r = HostRig()
        r.has(["page", "Mail"] + names)
        if names.count > 1 { r.split(names) }
        r.later(4)
        r.world.comesFront(r.pid("Mail"))
        r.later(2)
        r.shows("an app out of sight makes itself the front one: what's shown again", all: names)
        r.world.openFromOutside(r.pid("page"))
        r.later(2)
        r.shows("Safari's Dock icon with no page of its shown: what's shown again", all: names)
        r.world.openFromOutside(r.pid("Mail"))
        r.pass(1)
        r.shows("an app out of sight, its Dock icon clicked: its row picked", "Mail")
    }
    // Gone to another app before a pick is there: that one keeps the front and the keys, the pick in its place behind it.
    for names in [["Slow"], ["Slow", "Notes"]] {
        let r = HostRig(), files = r.world.start("test.Files", in: here)
        r.world.windowTakes["test.Slow"] = 1
        r.has(["Notes", "TextEdit"])
        r.world.after(0.4) { r.world.personTabs(to: files) }
        if names.count > 1 { r.split(names) } else { r.open(names[0]) }
        r.pass(0.5)
        check("a pick there with another app in front: that one left in front with its keys",
              r.front == "Files" && r.keys == "Files" && r.inView.first == "Files" && Set(r.inView.dropFirst().prefix(names.count)) == Set(names), "\(r.order) | \(r.keys)")
        r.world.comesFront(FakeHostWorld.own)
        r.pass(1)
        r.shows("...there with the keys once Margin is in front again", all: names)
    }
    // A window of the app's own (its settings): goes with its app and comes back over it; closed, its app has the keys again
    // (with no Dock icon macOS gives them to no window, 2026-12-23).
    do {
        let r = HostRig()
        r.has(["TextEdit", "Notes"])
        let own = r.world.newWindow(of: r.pid("Notes"), over)
        r.pass(1)
        r.open("TextEdit")
        r.shows("an app left with its settings open: neither in sight", "TextEdit")
        r.open("Notes")
        check("...and back: its settings over it", r.order == "Notes 2, Notes, Margin, TextEdit", r.order)
        r.world.personCloses(own)
        r.pass(1)
        r.shows("...closed: the app has the keys again", "Notes")
    }
    // That window minimized: macOS makes another app the front one for it.
    do {
        let r = HostRig(), files = r.world.start("test.Files", in: here)
        r.has(["Notes"])
        let own = r.world.newWindow(of: r.pid("Notes"), over)
        r.pass(1)
        r.world.personMinimizes(own)
        r.world.comesFront(files)
        r.pass(1)
        r.shows("an app's settings minimized: the app in front again, not another", "Notes")
    }
    // A window from under the page over it (⌘` in Safari brings one up): what's shown again.
    for (stray, shown) in [("TextEdit", ["Notes"]), ("page", ["page#pane1", "Notes"])] {
        let r = HostRig()
        r.has([stray] + shown)
        if shown.count > 1 { r.split(shown); r.later(1) }
        r.world.puts(r.window(stray), over: r.window(shown[0]))
        r.world.note(.focused, r.pid(stray), r.window(stray))
        r.pass(1)
        r.shows("a window from under the page comes over it: what's shown again", all: shown)
    }
    // The page beside an app in front, all its browser's windows a moment after it: the one made ready ahead lies over the app's
    // pane, and is out of it at once, not at the next look (up to 2 s of black, 2026-12-25).
    do {
        let r = HostRig(), names = ["page", "Notes"]
        r.has(["page#pane1"] + names)
        r.split(names)
        // (How long it stood there went by when the next look came: so several times over.)
        var stood: [Double] = []
        func clicked(_ name: String) {
            r.world.comesFront(r.pid(name), windows: false)
            r.run { _ = await r.engine.focus(r.id(name), fronted: true) }
        }
        for since in [1.2, 2, 2.4, 0.3, 0.3, 0.3, 0.3, 3.1] {
            clicked("Notes")
            r.later(since)
            clicked("page")
            r.pass(0.04)
            r.world.puts(r.window("page#pane1"), over: r.window("Notes"))
            var t = 0.0
            while t < 3, r.world.order().firstIndex(of: r.window("Notes"))! > r.world.order().firstIndex(of: r.window("page#pane1"))! { r.pass(0.01); t += 0.01 }
            stood.append(t)
        }
        check("a page made ready ahead over a split's app as its browser comes in front: under it again within 0.15 s, each of several times", stood.allSatisfy { $0 < 0.15 }, "\(stood)")
        r.pass(1)
        r.shows("...and out of view a moment after", all: names)
    }
    // Mission Control closed with one of a split's under Margin's base (macOS had raised the other alone): in front again, once all have landed.
    do {
        let r = HostRig(), names = ["TextEdit", "Notes"]
        r.has(names)
        r.split(names)
        r.later(1)
        var landing = true
        r.engine.landing = { landing }
        r.world.puts(FakeHostWorld.marginWindow, over: r.window("Notes"))
        let was = r.order
        r.engine.look()
        r.pass(0.3)
        check("a split's window under Margin's base as Mission Control closes: left till all have landed", r.order == was && was == "TextEdit, Margin, Notes", "\(was) | \(r.order)")
        landing = false
        r.engine.look()
        r.pass(1)
        r.shows("...in front again then", all: names)
    }
    // macOS deaf to it for half a second (its Desktop just opened on another display): asked again soon, not five seconds on.
    do {
        let r = HostRig(), names = ["TextEdit", "Notes"]
        r.has(names)
        r.split(names)
        r.later(1)
        r.world.puts(FakeHostWorld.marginWindow, over: r.window("Notes"))
        r.world.raiseDeaf = r.world.clock + 0.5
        r.engine.look()
        r.pass(1.2)
        r.shows("a split's window under Margin's base, none raised for half a second: in front again", all: names)
    }
    // An app that's out of sight here, worked in with a window of its own on another display: left to it.
    do {
        let r = HostRig()
        r.world.otherScreens = [HostScreen(all: CGRect(x: 1710, y: 0, width: 1920, height: 1080), free: CGRect(x: 1710, y: 25, width: 1920, height: 1055), bar: 25)]
        r.has(["Mail", "Notes"])
        let there = r.world.newWindow(of: r.pid("Mail"), CGRect(x: 2000, y: 200, width: 700, height: 500))
        r.later(3)
        r.world.personClicks(there)
        r.pass(1)
        check("a window of an app of Margin's on another display clicked: it keeps the keys, what's shown stays",
              r.keys == "Mail 2" && r.engine.shown == r.id("Notes") && r.order == "Mail 2, Notes, Margin, Mail", "\(r.order) | \(r.keys)")
        // All its windows brought in front (an activation does that), Margin's own one of them over what's shown.
        r.world.personClicks(r.window("Notes"))
        r.later(6)
        r.world.comesFront(r.pid("Mail"))
        r.pass(1)
        check("a window of an app of Margin's on another display, all of the app in front: what's shown over Margin's one again",
              r.keys == "Mail 2" && r.engine.shown == r.id("Notes") && r.world.order().firstIndex(of: r.window("Notes"))! < r.world.order().firstIndex(of: r.window("Mail"))!, "\(r.order) | \(r.keys)")
        check("a window of an app of Margin's on another display: Margin's own of that app never taken for the one with the keys", r.engine.unseen == [r.window("Mail")], "\(r.engine.unseen)")
    }
}

// ---- Margin hidden, or left ----

private func awayTests() {
    // Hidden with a split shown, and back.
    for publicOnly in [false, true] {
        let r = HostRig(publicOnly: publicOnly), names = ["page", "Notes"]
        r.has(["TextEdit"] + names)
        r.split(names)
        r.later(1)
        r.margin.hide()
        r.pass(1)
        check("Margin hidden with a split shown\(publicly(publicOnly)): nothing of it left in view", r.inView.isEmpty, r.order)
        r.margin.back()
        r.pass(1)
        r.shows("Margin hidden\(publicly(publicOnly)): ...and back: the split as it was", all: names)
    }
    // Hidden while an app is on its way: never seen by itself, there once Margin is back.
    do {
        let r = HostRig()
        r.has(["Notes"])
        r.world.windowTakes["test.Slow"] = 1
        let p = r.pick("Slow")
        r.pass(0.2)
        r.margin.hide()
        r.pass(3)
        check("Margin hidden as an app opens: not seen by itself", r.inView.isEmpty && p.result == nil, "\(r.order) \(String(describing: p.result))")
        r.margin.back()
        r.ends(p)
        r.pass(1)
        r.shows("Margin hidden as an app opens: ...there once Margin is back", "Slow")
    }
    // ⌘H in the app in front takes all of Margin. One hidden from outside that isn't the front one is back in its part.
    do {
        let r = HostRig()
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.later(2)
        r.world.personHides(r.pid("Notes"))
        r.pass(1)
        check("⌘H in the app shown: all of Margin with it", r.margin.hidden && r.inView.isEmpty, "\(r.margin.hidden) \(r.order)")
        r.margin.back()
        r.pass(1)
        r.shows("⌘H in the app shown: ...back: as it was", "Notes", "TextEdit")
        r.later(2)
        r.world.personHides(r.pid("TextEdit"))
        r.pass(1)
        r.shows("the other half hidden from its Dock icon: back in its part", "Notes", "TextEdit")
        check("the other half hidden: ...Margin not with it", !r.margin.hidden)
    }
    // An app of Margin's opened while Margin is hidden: Margin back with it, its row picked.
    do {
        let r = HostRig()
        r.has(["Notes", "TextEdit"])
        r.margin.hide()
        r.later(2)
        r.world.openFromOutside(r.pid("Notes"))
        r.pass(1)
        r.shows("an app of Margin's opened while Margin is hidden: Margin back, that one shown", "Notes")
    }
    // To the person's Desktop by a swipe, and back: nothing is asked of any app but its place. An app of Margin's picked there
    // by ⌘-Tab is shown as macOS goes to Margin's Desktop for it.
    for names in [["Notes"], ["page", "Notes"]] {
        let r = HostRig()
        r.world.start("test.Files")
        r.has(["TextEdit"] + names)
        if names.count > 1 { r.split(names) }
        r.later(2)
        let did = r.during {
            r.world.personSwipes(to: FakeHostWorld.desktop)
            r.pass(1)
            check("a swipe to another Desktop: nothing of Margin's there", r.order == "Files" && r.keys == "Files", "\(r.order) | \(r.keys)")
            r.world.personSwipes(to: FakeHostWorld.marginSpace)
            r.pass(1)
        }
        r.shows("a swipe to another Desktop: ...and back: as it was", all: names)
        check("a swipe to another Desktop: ...no window moved", !did.calls.contains { $0.hasPrefix("frame") || $0.hasPrefix("hide") }, "\(did.calls)")
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.later(2)
        r.world.personTabs(to: r.pid("TextEdit"))
        r.pass(0.05)
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.pass(1)
        r.shows("another Desktop: ⌘-Tab to an app of Margin's that's out of sight: shown", "TextEdit")
    }
}

// ---- what hangs from a window shown ----

private func attachedTests() {
    // Past the page it's seen through Margin just where it's drawn, never the room its window has round that; within the page
    // Margin has nothing to do. A save panel wider than its half of a split was cut off by the sidebar (2026-12-23).
    let alert = CGRect(x: 180, y: 300, width: 560, height: 420), drawn = CGRect(x: 255, y: 345, width: 410, height: 270), save = CGRect(x: 191, y: 110, width: 900, height: 500)
    let cases: [(what: String, split: Bool, kind: AttachedWindow, frame: CGRect, seen: [CGRect])] = [
        ("a popover within the page", false, .popover, CGRect(x: 600, y: 300, width: 300, height: 200), []),
        ("a popover up over Margin's toolbar", false, .popover, CGRect(x: 700, y: 40, width: 300, height: 200), [CGRect(x: 712.5, y: 52.5, width: 275, height: 175)]),
        ("an alert over the sidebar, its shadow's room round it", false, .sheet(drawn), alert, [drawn]),
        ("a save panel that says nothing of its room", false, .sheet(nil), save, [save]),
        ("a save panel wider than its half", true, .sheet(nil), save, [save]),
        ("a popover from one half over the other", true, .popover, CGRect(x: 900, y: 300, width: 300, height: 200), [CGRect(x: 912.5, y: 312.5, width: 275, height: 175)]),
        ("the button beside a selection", false, .other, CGRect(x: 230, y: 500, width: 160, height: 80), []),
    ]
    for split in [false, true] {
        let r = HostRig(), shown = split ? ["Notes", "TextEdit"] : ["Notes"]
        r.has(shown.reversed())
        if split { r.split(shown) }
        for c in cases where c.split == split {
            let a = r.world.attach(c.kind, to: r.window("Notes"), c.frame)
            r.later(2)
            check("attached: \(c.what): \(c.seen.isEmpty ? "nothing seen through Margin" : "seen through Margin just where it's drawn")",
                  r.margin.through == c.seen && r.margin.letIn == nil, "\(r.margin.through)")
            r.shows("attached: \(c.what): its app as before", all: shown)
            // On its way out, Margin is whole again at once: its bare ground was seen where the popover had been.
            r.world.wins[a]?.alpha = 0.7
            r.pass(0.04)
            check("attached: \(c.what): fading: Margin whole at once", r.margin.through.isEmpty, "\(r.margin.through)")
            r.world.closeWindow(a)
            r.later(1)
            check("attached: \(c.what): ...and so it stays", r.margin.through.isEmpty)
        }
    }
    // A second window of the app's own past the page (its settings): in front of Margin for as long as it reaches out, unless
    // it proves to be one with its app's window (macOS lets nothing between the two).
    do {
        let r = HostRig(), past = CGRect(x: 150, y: 300, width: 500, height: 400)
        r.has(["Notes"])
        let own = r.world.newWindow(of: r.pid("Notes"), past)
        r.pass(0.5)
        check("an app's settings over the sidebar: in front of Margin", r.margin.letIn == own && r.margin.through.isEmpty, "\(r.margin.letIn ?? 0)")
        r.world.moves(own, to: past.offsetBy(dx: 450, dy: 0))
        r.pass(0.5)
        check("...pulled into the page: Margin in front again", r.margin.letIn == nil)
        r.world.moves(own, to: past)
        r.pass(0.5)
        r.engine.standsWith(own)
        r.pass(0.5)
        check("...one with its app's window after all: seen through Margin or not at all, never in front of it",
              r.margin.letIn == nil && r.order == "Notes 2, Notes, Margin", "\(r.margin.letIn ?? 0) \(r.order)")
        let other = r.world.newWindow(of: r.pid("Notes"), past)
        r.pass(0.5)
        let there = r.margin.letIn
        r.world.personCloses(other)
        r.pass(0.5)
        check("...another one, closed: Margin in front again", there == other && r.margin.letIn == nil, "\(there ?? 0) \(r.margin.letIn ?? 0)")
    }
}

// ---- Stage Manager on, the apps with their Dock icons ----

private func stageTests() {
    // A browser with a Dock icon too ("Hide apps from the Dock" off, or macOS has no way to start one without): a new window
    // of an app that isn't the active one goes to the strip, drawn small and listed so: it wasn't found for 12 s, and the page
    // never came (2026-12-24).
    for publicOnly in [false, true] {
        let r = HostRig(publicOnly: publicOnly, stageManager: true), what = "Stage Manager\(publicOnly ? ", public calls only" : "")"
        r.engine.hidesFromDock = { false }
        r.has(["Notes"])
        let t0 = r.world.clock
        r.open("page")
        r.shows("\(what): a page of a Safari with a Dock icon", "page")
        check("\(what): ...as soon as anywhere", r.world.clock - t0 < 4, "\(r.world.clock - t0) s")
        r.open("page Work")
        r.shows("\(what): ...a page of another profile of its", "page Work")
        r.open("Notes")
        r.open("page Home")
        r.shows("\(what): ...a third, asked for with an app shown", "page Home")
        r.pass(2)
        check("\(what): ...none left in the strip or on every Desktop", r.world.strip.isEmpty && r.world.everywhere.isEmpty, "\(r.world.strip) \(r.world.everywhere)")
        r.open("Notes")
        r.shows("\(what): ...and an app again", "Notes")
    }
    // Left for a page: the apps hidden one after the other, the one that had the stage last. None of them comes in front as another goes.
    do {
        let r = HostRig(stageManager: true)
        r.has(["page", "Notes", "TextEdit", "Mail"])
        for n in ["Notes", "TextEdit", "Mail"] { r.world.apps[r.pid(n)]?.policy = .regular } // (the person's own; Safari has no Dock icon)
        r.split(["Notes", "TextEdit", "Mail"])
        for n in ["Mail", "TextEdit", "Notes"] {
            r.focus(n)
            r.pass(0.6)
            var came = Set<pid_t>()
            r.open("page")
            r.world.onClock = { if let f = r.world.front, f != r.pid("page"), f != FakeHostWorld.own { came.insert(f) } }
            r.pass(1.5)
            r.world.onClock = nil
            check("Stage Manager: a split left for a page, \(n) in front before: the page stays in front, the apps hidden", came.isEmpty && r.world.hidden == [r.pid("Notes"), r.pid("TextEdit"), r.pid("Mail")], "\(came) \(r.world.hidden)")
            r.split(["Notes", "TextEdit", "Mail"])
        }
    }
    // ...and macOS makes an app of the person's the front one as the last of them goes, or Margin with several windows of its: the
    // page's keys back. Not from one they clicked.
    for (clicked, margins) in [(false, false), (true, false), (false, true)] {
        let r = HostRig(stageManager: true), all = ["Notes", "TextEdit", "Mail"], finder = r.world.start("test.Finder", in: FakeHostWorld.desktop)
        r.has(["page"] + all)
        for n in all { r.world.apps[r.pid(n)]?.policy = .regular }
        r.split(all)
        r.pass(1.2)
        r.open("page")
        var once = false
        r.world.onClock = {
            guard !once, r.world.hidden == Set(all.map(r.pid)) else { return }
            once = true
            if clicked { (r.world.pointerAt, r.world.clickedAt) = (CGPoint(x: 800, y: 1090), r.world.clock) }
            r.world.comesFront(margins ? FakeHostWorld.own : finder, windows: false)
        }
        r.pass(0.7)
        r.world.onClock = nil
        check("Stage Manager: \(margins ? "Margin" : "an app of the person's") in front as the last of a split's hides\(clicked ? ", clicked: left to them" : ": the page has the keys again")",
              once && r.world.front == (clicked ? finder : r.pid("page")), "\(once) \(r.world.front ?? 0), page \(r.pid("page")), Finder \(finder)")
    }
    // What Margin brings in front takes the keys: a field of Margin's in use (a tab's name double-clicked) has them back. Not
    // from an app the person clicked, one in front by itself, or one of theirs.
    do {
        let r = HostRig()
        r.has(["Notes", "Mail"])
        r.open("Mail")
        r.pass(2)
        check("keys kept: an app in front for a while keeps them", !r.engine.bringsFront)
        r.open("Notes")
        check("keys kept: one Margin just brought in front: the field's again", r.engine.bringsFront && r.front == "Notes", r.front)
        (r.world.pointerAt, r.world.clickedAt) = (CGPoint(x: 800, y: 500), r.world.clock)
        check("keys kept: ...clicked: left to it", !r.engine.bringsFront)
        (r.world.pointerAt, r.world.clickedAt) = (CGPoint(x: 60, y: 500), r.world.clock)
        check("keys kept: ...the click in the sidebar that picked it isn't one on it", r.engine.bringsFront)
        r.world.comesFront(r.world.start("test.Finder", in: FakeHostWorld.desktop), windows: false)
        check("keys kept: ...an app of the person's in front: left to it", !r.engine.bringsFront)
    }
    // ...and picked again just as they're being hidden: shown first, they hid then, and their panes stayed empty.
    do {
        let r = HostRig(stageManager: true), all = ["Notes", "TextEdit", "Mail"]
        r.has(["page"] + all)
        for n in all { r.world.apps[r.pid(n)]?.policy = .regular }
        r.world.hideTakes = 0.12
        var lost: [String] = []
        for after in stride(from: 0.38, through: 0.5, by: 0.004) {
            r.split(all)
            r.pass(1.2)
            r.open("page")
            r.pass(after)
            r.split(all)
            r.pass(1)
            let gone = all.filter { !r.world.inView(r.window($0)) }
            if !gone.isEmpty { lost.append("\(Int(after * 1000)) ms: \(gone.joined(separator: ", "))") }
        }
        check("Stage Manager: a split picked again as its apps are being hidden: all of them there", lost.isEmpty, "\(lost)")
    }
    // Two side by side: both on its stage for as long as they're seen, none in its strip or on another Desktop; then hidden.
    do {
        let r = HostRig(stageManager: true)
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit", "Mail"])
        let two: Set<pid_t> = [r.pid("Notes"), r.pid("TextEdit")]
        r.split(["Notes", "TextEdit"])
        r.shows("Stage Manager: two apps side by side", "Notes", "TextEdit")
        r.pass(1)
        check("Stage Manager: ...the stage is the front one's, the other on every one; the one before hidden", r.world.everywhere == [r.pid("TextEdit")] && r.world.hidden == [r.pid("Mail")], "\(r.world.everywhere) \(r.world.hidden)")
        r.focus("TextEdit")
        r.shows("Stage Manager: ...the other half focused", "TextEdit", "Notes")
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(1)
        check("Stage Manager: ...neither on another Desktop", r.inView.isEmpty, r.order)
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.pass(1)
        r.shows("Stage Manager: ...both there again back on Margin's", "TextEdit", "Notes")
        r.open("Mail")
        r.pass(1)
        r.shows("Stage Manager: ...another app picked", "Mail")
        check("Stage Manager: ...both hidden, on Margin's Desktop alone, none in the strip",
              r.world.hidden == two && r.world.everywhere.isEmpty && r.world.strip.isEmpty, "\(r.world.hidden) \(r.world.everywhere) \(r.world.strip)")
    }
    // A swipe with two side by side: the one in front stays and slides away with its Desktop, the other is hidden at once with
    // its pane filled, neither ever on the next Desktop (both were seen there for half a second, 2026-12-24). Both there again
    // as the person is back, or as the swipe is given up. With neither in front both are hidden.
    for (what, front) in [("goes through", true), ("is given up", true), ("ends where it began", true), ("goes through, Margin in front", false), ("is given up, Margin in front", false)] {
        let r = HostRig(stageManager: true)
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit", "Mail"])
        r.split(["Notes", "TextEdit"])
        r.focus("TextEdit")
        r.later(2)
        if !front { r.margin.wantsKeys = true; r.world.comesFront(FakeHostWorld.own); r.pass(1) }
        let notes = r.pid("Notes"), text = r.pid("TextEdit"), mail = r.pid("Mail"), both: Set = [notes, text]
        r.margin.swipeBegins()
        r.pass(0.1)
        check("a swipe that \(what): \(front ? "the one in front there, the other hidden" : "both hidden"), its pane filled",
              r.world.hidden == (front ? [notes, mail] : [notes, text, mail]) && r.world.strip.isEmpty && r.world.everywhere.isEmpty
              && r.margin.filled == Set(both.filter { !front || $0 == notes }.flatMap { r.world.windows(of: $0) }), "\(r.world.hidden) \(r.world.strip) \(r.world.everywhere) \(r.margin.filled)")
        if what.hasPrefix("goes through") {
            r.engine.swipeEnded(givenUp: false)
            r.pass(0.5)
            r.world.personSwipes(to: FakeHostWorld.desktop)
            r.pass(0.02)
            check("a swipe that \(what): ...nothing of them on the next Desktop as it's there", r.inView.isEmpty, r.order)
            r.pass(3)
            check("a swipe that \(what): ...nor later, the one in front left as it is", r.inView.isEmpty && r.world.hidden.contains(text) == !front, "\(r.order) \(r.world.hidden)")
            r.world.personSwipes(to: FakeHostWorld.marginSpace)
        } else { r.engine.swipeEnded(givenUp: what.hasPrefix("is given up")) }
        r.pass(1.5)
        r.shows("a swipe that \(what): ...both there again", "TextEdit", "Notes")
        check("a swipe that \(what): ...the stage is the front one's, the other on every one, no pane filled", r.world.everywhere == [notes] && r.world.strip.isEmpty && r.margin.filled.isEmpty, "\(r.world.everywhere) \(r.world.strip) \(r.margin.filled)")
    }
    // No room for the least each takes: the last one is cut at the page's end. Out of hiding macOS has it whole on the display,
    // too far in: its pane is filled until it's in its place, and that's at once (0.4 s, 2026-12-24).
    for givenUp in [false, true] {
        let r = HostRig(stageManager: true), what = givenUp ? "given up" : "and back"
        r.engine.hidesFromDock = { false }
        r.world.minSize[r.bundle("Notes")] = CGSize(width: 1020, height: 600)
        r.world.minSize[r.bundle("TextEdit")] = CGSize(width: 480, height: 600)
        r.has(["Notes", "TextEdit"])
        let page = r.placement.page
        r.lays([("Notes", .main, CGRect(x: page.minX, y: page.minY, width: 1012, height: page.height)), ("TextEdit", .pane, CGRect(x: page.minX + 1020, y: page.minY, width: 472, height: page.height))])
        r.later(2)
        let n = r.window("TextEdit"), place = r.world.bounds(window: n) ?? .zero
        check("a swipe \(what), one cut at the page's end: past the display's edge", place.maxX > FakeHostWorld.screen.maxX + 20, "\(place)")
        r.margin.swipeBegins()
        r.pass(0.1)
        r.engine.swipeEnded(givenUp: givenUp)
        if !givenUp {
            r.pass(0.5)
            r.world.personSwipes(to: FakeHostWorld.desktop)
            r.pass(1)
            r.world.personSwipes(to: FakeHostWorld.marginSpace)
        }
        var bare = 0, there: Double?
        for i in 0..<400 {
            r.pass(0.005)
            let right = r.world.inView(n) && r.engine.near(r.world.bounds(window: n), place), filled = r.margin.filled.contains(n)
            if r.world.inView(n), !right, !filled { bare += 1 }
            if right, !filled, there == nil { there = Double(i) * 0.005 }
        }
        check("a swipe \(what), one cut at the page's end: never seen out of its place", bare == 0, "\(bare) looks")
        check("a swipe \(what), one cut at the page's end: ...there soon, and it stays", there.map { $0 < (givenUp ? 0.7 : 0.35) } == true && r.engine.near(r.world.bounds(window: n), place) && r.margin.filled.isEmpty,
              "\(String(describing: there)) \(r.at("TextEdit")) \(r.margin.filled)")
    }
    // One begun as the one before is given up, and one with a single app shown, which slides as any window does.
    do {
        let r = HostRig(stageManager: true)
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit"])
        check("a swipe with one app shown: not listened for", !r.engine.hearsSwipes)
        r.split(["Notes", "TextEdit"])
        r.later(2)
        check("a swipe with two side by side: listened for", r.engine.hearsSwipes)
        r.margin.swipeBegins()
        r.pass(0.1)
        r.engine.swipeEnded(givenUp: true)
        r.pass(0.2)
        r.margin.swipeBegins()
        r.pass(0.3)
        check("a swipe begun as the last is given up: still hidden", r.world.everywhere.isEmpty && !r.margin.filled.isEmpty, "\(r.world.everywhere) \(r.margin.filled)")
        r.engine.swipeEnded(givenUp: true)
        r.pass(1.5)
        r.shows("a swipe begun as the last is given up: ...both there again", "Notes", "TextEdit")
        r.margin.hide()
        r.pass(1)
        check("Margin hidden: no swipe listened for", !r.engine.hearsSwipes)
        r.margin.back()
        r.pass(2)
        r.shows("Margin shown again after it: both there", "Notes", "TextEdit")
        check("Margin shown again after it: none in the strip", r.world.strip.isEmpty, "\(r.world.strip) \(r.world.everywhere)")
        // (The stage nobody's now: put back at a swipe both go, so both are hidden.)
        r.margin.swipeBegins()
        r.pass(0.1)
        check("a swipe with the stage nobody's: both hidden, both panes filled", r.world.hidden == [r.pid("Notes"), r.pid("TextEdit")] && r.margin.filled.count == 2 && r.world.strip.isEmpty, "\(r.world.hidden) \(r.margin.filled) \(r.world.strip)")
        r.engine.swipeEnded(givenUp: true)
        r.pass(1.5)
        r.shows("a swipe with the stage nobody's: ...both there again", "Notes", "TextEdit")
        check("a swipe with the stage nobody's: ...the front one's since", r.world.everywhere == [r.pid("TextEdit")] && r.world.strip.isEmpty, "\(r.world.everywhere) \(r.world.strip)")
    }
    // Another app in front on Margin's Desktop as the person swipes away: on the way back it's in front still, the two behind it
    // and under Margin's page. One whose window is on the person's own Desktop is over nothing here, whatever's said of it.
    for own in [false, true] {
        let r = HostRig(stageManager: true), what = own ? "one from the person's Desktop said to be there" : "another app over it"
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.focus("TextEdit")
        let files = r.world.start("test.Files", in: own ? FakeHostWorld.desktop : FakeHostWorld.marginSpace), its = r.world.windows(of: files)
        if own { r.world.lingers = Set(its); for n in its { r.world.puts(n, over: FakeHostWorld.marginWindow) } } else { r.world.comesFront(files) }
        r.pass(1)
        r.margin.swipeBegins()
        r.pass(0.1)
        r.engine.swipeEnded(givenUp: false)
        r.pass(0.5)
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(1)
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        let settle = r.engine.restack
        var settled = 0
        r.engine.restack = { settled += 1; settle?() }
        r.pass(1.5)
        if own { r.shows("a swipe and back, \(what): both there, in front", "TextEdit", "Notes") } else {
            check("a swipe and back, \(what): that in front still, both behind it", r.keys == "Files" && r.inView.first == "Files" && Set(r.inView.prefix(3)) == ["Files", "Notes", "TextEdit"], "\(r.order) | \(r.keys)")
            check("a swipe and back, \(what): ...and Margin's page looked at after", settled > 0)
        }
        check("a swipe and back, \(what): ...neither in the strip, no pane filled", r.world.strip.subtracting([files]).isEmpty && r.margin.filled.isEmpty, "\(r.world.strip) \(r.margin.filled)")
    }
    // Margin's Desktop picked in Mission Control: all of it is drawn small for a moment as it comes, and none is taken for one
    // in the strip. One Stage Manager does put there then, the half that was hidden or the one in front, is asked for again
    // with its pane filled till it's back.
    for (what, goes) in [("", nil), (", the hidden half put in the strip", "Notes"), (", the one in front put in the strip", "TextEdit")] as [(String, String?)] {
        let r = HostRig(stageManager: true)
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.focus("TextEdit")
        r.later(2)
        r.margin.swipeBegins()
        r.pass(0.1)
        r.engine.swipeEnded(givenUp: false)
        r.pass(0.5)
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(1)
        let text = r.pid("TextEdit")
        r.world.zoom = 0.43
        var gone = false
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        for _ in 0..<20 { r.pass(0.01); gone = gone || r.world.hidden.contains(text) }
        r.world.zoom = 1
        check("picked in Mission Control\(what): the one in front never hidden for being drawn small", !gone)
        r.pass(0.1)
        if let goes {
            r.world.strip.insert(r.pid(goes))
            r.pass(0.1)
            check("picked in Mission Control\(what): its pane filled", r.margin.filled == Set(r.world.windows(of: r.pid(goes))), "\(r.margin.filled)")
        }
        r.pass(1)
        r.shows("picked in Mission Control\(what): both there", "TextEdit", "Notes")
        check("picked in Mission Control\(what): ...none in the strip, no pane filled", r.world.strip.isEmpty && r.margin.filled.isEmpty, "\(r.world.strip) \(r.margin.filled)")
    }
    // Another app picked by ⌘Tab or its Dock icon, on another Desktop: hidden as macOS sets out, not once it's there. (Not for
    // one with a window here too, nor where macOS doesn't go; one it didn't go to after all: both back.)
    for (what, goes, comes) in [("goes", true, true), ("doesn't go to in the end", true, false), ("never goes to", false, false)] {
        let r = HostRig(stageManager: true)
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.later(2)
        r.world.goesAlong = goes
        let files = r.world.start("test.Files")
        r.world.comesFront(files, windows: false)
        r.pass(0.1)
        let gone = !r.inView.contains("Notes") && !r.inView.contains("TextEdit")
        check("another app picked that macOS \(what): \(goes ? "none of the two seen as it sets out" : "both stay")", gone == goes, r.order)
        if comes { r.world.personSwipes(to: FakeHostWorld.desktop); r.pass(1); r.world.personSwipes(to: FakeHostWorld.marginSpace) }
        r.pass(3)
        if goes { r.shows("another app picked that macOS \(what): ...both there again", all: ["Notes", "TextEdit"]) }
        check("another app picked that macOS \(what): ...in view", r.inView.contains("Notes") && r.inView.contains("TextEdit"), r.order)
    }
    // One seen on another display clicked: macOS goes nowhere, so nothing is hidden, nor taken in front again.
    do {
        let r = HostRig(stageManager: true), there: UInt64 = 77
        r.world.otherScreens = [HostScreen(all: CGRect(x: 1710, y: 0, width: 1920, height: 1080), free: CGRect(x: 1710, y: 25, width: 1920, height: 1055), bar: 25)]
        (r.world.goesAlong, r.world.elsewhere) = (true, [there])
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.later(2)
        let files = r.world.start("test.Files", windows: 0)
        let its = r.world.newWindow(of: files, CGRect(x: 2000, y: 200, width: 700, height: 500), in: there)
        r.world.strip.remove(files) // (on that display's own stage)
        let did = r.during { r.world.personClicks(its); r.pass(4) }
        check("an app clicked on another display: it keeps the keys, the two stay", r.keys == "Files" && r.inView.contains("Notes") && r.inView.contains("TextEdit") && !did.calls.contains { $0.hasPrefix("hide") }, "\(r.order) | \(r.keys) | \(did.calls)")
    }
    // With Stage Manager off nothing of it is needed: no swipe is listened for, and none is hidden as the person goes.
    do {
        let r = HostRig()
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.later(2)
        check("Stage Manager off: two side by side: no swipe listened for", !r.engine.hearsSwipes)
        let did = r.during { r.world.personSwipes(to: FakeHostWorld.desktop); r.pass(1); r.world.personSwipes(to: FakeHostWorld.marginSpace); r.pass(1) }
        check("Stage Manager off: ...none hidden on the way there and back", !did.calls.contains { $0.hasPrefix("hide") }, "\(did.calls)")
        r.shows("Stage Manager off: ...both there", "Notes", "TextEdit")
    }
    // Another app's window in front of Margin (a file opened from it): the app shown stays in its place behind that, not in the
    // strip (it flew in again as Margin came back, 0.4 s, 2026-12-23). In front again, and alone, it's on Margin's Desktop only:
    // on every one, it slid along to the next at a swipe.
    for back in ["⌘-Tab to it", "Margin's Dock icon"] {
        let r = HostRig(stageManager: true)
        r.engine.hidesFromDock = { false }
        r.has(["Notes"])
        let files = r.world.start("test.Files", in: FakeHostWorld.marginSpace)
        r.world.comesFront(files)
        r.pass(1)
        check("Stage Manager: another app over it: the app in its place behind that one",
              r.order == "Files, Notes, Margin" && r.world.strip.isEmpty && r.fits("Notes") && r.keys == "Files", "\(r.order) \(r.world.strip) \(r.at("Notes"))")
        if back == "Margin's Dock icon" { r.world.comesFront(FakeHostWorld.own) } else { r.world.personTabs(to: r.pid("Notes")) }
        r.pass(1)
        r.shows("Stage Manager: ...back by \(back)", "Notes")
        check("Stage Manager: ...on Margin's Desktop alone again", r.world.everywhere.isEmpty && r.engine.marked.isEmpty, "\(r.world.everywhere)")
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(1)
        check("Stage Manager: ...so not on another one", !r.inView.contains("Notes"), r.order)
    }
}

// ---- what these found wrong as they were written, each put right since (2026-12-23) ----

private func foundHere() {
    let here = FakeHostWorld.marginSpace
    // Two pages of Safari's among four, public calls only: called off between the two raises of its last round, the engine was
    // left with the wrong one in front, and asked again for all of it at the same pick.
    do {
        let r = HostRig(publicOnly: true), names = ["page", "Notes", "page#pane1", "TextEdit"]
        r.has(names + ["Mail"])
        r.split(names)
        r.shows("found: four side by side, two of them pages, public calls only: the focused page in front", all: names)
        let did = r.during { r.split(names) }
        check("found: ...the same again: nothing asked", did.calls.isEmpty, "\(did.calls.count) asks")
    }
    // An app of Margin's with a Dock icon that's out of sight, picked by ⌘-Tab: its row, as from its Dock icon (decided
    // 2026-12-07). It was taken for one that came by itself: what was shown was back, whatever was picked.
    do {
        let r = HostRig()
        r.engine.hidesFromDock = { false }
        r.has(["Notes", "TextEdit"])
        r.later(4)
        r.world.held = ["command"]
        r.world.personTabs(to: r.pid("Notes"))
        r.later(2)
        r.shows("found: ⌘-Tab to an app of Margin's that's out of sight: its row picked", "Notes")
    }
    // The other half's app picked by its Dock icon or ⌘-Tab: it had the keys, and Margin still said the first one was in use.
    do {
        let r = HostRig()
        r.has(["Notes", "TextEdit"])
        r.split(["Notes", "TextEdit"])
        r.engine.onTurn = { id in Task { await r.engine.focus(id, fronted: true) } }
        r.later(4)
        r.world.openFromOutside(r.pid("TextEdit"))
        r.later(2)
        r.shows("found: a split's other app opened by its Dock icon: its part the focused one", "TextEdit", "Notes")
    }
    // A small app shown, and one out of sight in front by itself for a moment: Margin's base went back under the small one at
    // the next regular look only, and the other's window stood in the page round it until then.
    do {
        let r = HostRig()
        r.has(["Mail", "Calculator"])
        r.later(4)
        let t0 = r.world.clock
        var since = 0.0
        let before = r.world.onClock
        r.world.onClock = { before?(); if r.inView.prefix(2) == ["Calculator", "Mail"] { since = r.world.clock - t0 } }
        r.world.comesFront(r.pid("Mail"))
        r.pass(2)
        r.world.onClock = before
        check("found: an app out of sight in front by itself: not seen round a small one shown once that's back", since < 0.1, "until \(since) s after")
    }
    // A split picked as Margin quits: an app of it was started, for nobody (`open` guarded against that, `setLayout` didn't).
    do {
        let r = HostRig()
        r.has(["Notes"])
        r.world.quitTakes["com.apple.Notes"] = 0.5
        r.run {
            let quits = Task { await r.engine.quitAll() }
            await r.world.sleep(0.1)
            _ = await r.engine.setLayout(main: r.target("TextEdit"), extras: [HostExtra(target: r.target("Mail"), role: .pane, rect: r.panes(2)[1])], in: r.placement,
                                         marginWindow: FakeHostWorld.marginWindow, marginSpace: here)
            await quits.value
        }
        check("found: a split picked as Margin quits: no app started for it",
              !r.world.calls.contains { $0.hasPrefix("launch") && !$0.contains("Notes") }, "\(r.world.calls.filter { $0.hasPrefix("launch") })")
    }
    // ⌘` with a preview's card over its page: macOS puts the page over the card, and it stayed so.
    do {
        let r = HostRig(), card = CGRect(x: 600, y: 200, width: 700, height: 600)
        r.engine.onTurn = { id in Task { await r.engine.focus(id, fronted: true) } }
        r.has(["page"])
        r.lays([("page", .main, nil), ("page#card", .card, card)], focused: "page#card")
        r.later(1)
        r.keysTurn(to: "page")
        r.later(2)
        check("found: ⌘` with a card over its page: the card still seen in its place", r.inView.first == "page#card", r.order)
    }
    // ⌘` in three apps, one of them on top because the others go no smaller than over it: macOS's next one is always the second in
    // its order, which with that one on top is the one that has the keys (2026-12-25: press after press, nothing).
    do {
        let r = HostRig()
        var out = 0, more = false
        r.engine.turnsTo = { id in Task { await r.engine.focus(id) } }
        r.engine.onTurn = { id in Task { await r.engine.focus(id, fronted: true) } }
        r.engine.turnsOut = { out += 1; return more }
        for n in ["test.Big", "test.Mid"] { r.world.minSize[n] = CGSize(width: 600, height: 500) }
        let half = r.panes(2), top = half.map { CGRect(x: $0.minX, y: $0.minY, width: $0.width, height: 200) }
        let low = CGRect(x: half[0].minX, y: half[0].minY + 210, width: half[1].maxX - half[0].minX, height: half[0].height - 210)
        r.has(["Big", "Mid", "Notes"])
        r.lays([("Big", .main, top[0]), ("Mid", .pane, top[1]), ("Notes", .pane, low)], focused: "Notes")
        r.later(1)
        // (As macOS turns: the second in the order in front of all, with its app.)
        func press() -> String {
            r.world.command(true)
            let n = r.world.order().filter { n in ["Big", "Mid", "Notes"].contains { r.window($0) == n } }[1]
            let pid = r.pid(r.name(ofWindow: n))
            _ = r.world.becomesFront(pid: pid, window: n)
            r.world.puts(n, over: r.world.order().first { $0 != FakeHostWorld.marginPanel }!)
            r.later(0.2)
            r.world.command(false)
            r.later(1.5)
            return r.front
        }
        let seen = (0..<6).map { _ in press() }
        check("⌘` in three apps that lie over one another: every one of them has its turn, and never nothing",
              Set(seen.prefix(3)).count >= 2 && Set(seen) == ["Big", "Mid", "Notes"] && zip(["Notes"] + seen, seen).allSatisfy { $0 != $1 }, "\(seen)")
        check("⌘` ...what has to be on top is there after each", r.inView.first == "Notes", r.order)
        (more, out) = (true, 0)
        for _ in 0..<4 { _ = press() }
        check("⌘` ...past the last of them: the next Margin window asked for", out > 0, "\(out)")
        // An app that raises its window by itself, no ⌘ held: put right as before, the keys where they are.
        let had = r.front, asked = out
        r.world.commandLetGo = nil
        r.later(6)
        r.world.puts(r.window("Big"), over: r.window("Notes"))
        r.pass(3)
        check("⌘` ...none pressed: no turn", r.front == had && out == asked && r.inView.first == "Notes", "\(r.front) \(r.order)")
    }
    // Under another Margin window, in use now: not raised over that one's page (2026-12-25).
    do {
        let r = HostRig()
        r.has(["Notes"])
        r.later(1)
        r.engine.inUse = { false }
        r.world.puts(FakeHostWorld.marginWindow, over: r.window("Notes"))
        let from = r.world.calls.count
        r.pass(4)
        check("several windows: what's under the one in use isn't raised over it", !r.world.calls.dropFirst(from).contains { $0.hasPrefix("raise") }, "\(r.world.calls.dropFirst(from))")
    }
    // Shown behind a new window of Margin's, small over it and in use (⌘N): picked by its Dock icon or ⌘Tab, what shows it is in
    // use again (it stayed behind the new one, 2026-12-30). In front by itself, or with the one it's in in use: nothing to turn to.
    for (way, turns) in [("by its Dock icon", true), ("by ⌘Tab", true), ("by itself", false), ("by ⌘Tab, its window the one in use", false)] {
        let r = HostRig()
        r.has(["Notes"])
        r.later(1)
        var turned: [String] = []
        r.engine.inUse = { !way.hasSuffix("in use") ? false : true }
        r.engine.onTurn = { turned.append(r.name($0)) }
        r.margin.wantsKeys = true // (the new one's: Margin in front gives them to no app)
        r.world.comesFront(FakeHostWorld.own)
        r.pass(3)
        turned = []
        switch way {
        case "by its Dock icon": r.world.openFromOutside(r.pid("Notes"))
        case "by itself": r.world.comesFront(r.pid("Notes"))
        default:
            r.world.command(true)
            r.world.personTabs(to: r.pid("Notes"))
            r.world.command(false)
        }
        r.pass(0.5)
        check("a new window over it, the app shown picked \(way): \(turns ? "its own window in use again, told once" : "no turn")", turned == (turns ? ["Notes"] : []), "\(turned) \(r.front)")
    }
}
