// A page's title bar out of its page (PageLift.swift), part of tests.swift's run: what its app is told and in which order, on
// a stand-in for one browser's AppKit; and the engine with it on the stand-in's world (fake-host-world.swift): pages up there,
// kept there, put down again, and covered as before where macOS or the browser doesn't go along.
import AppKit
import Foundation

private let safari = FakeHostWorld.safari

func pageLiftTests() {
    told()
    followed()
    dragged()
    doesNotWork()
    broughtForward()
    engineLifts()
    engineFallsBack()
    engineKeeps()
    engineLeaves()
    engineToolbars()
}

// ---- one browser's AppKit, as measured on 27.3 (2026-12-31) ----

// It hears what's posted `late` s after, has a window at the line unless its edge is pulled, and the window server has it where
// it is a frame later. Its edge let go of within a frame of its last place, it's put at the line again. (`follows`: pulled at the line, it
// goes back there with the pull's next step, a frame later. `slips`: put there, it's at the line again by itself, once: 1 of 30 new
// sizes in Edge, 24 ms after. `edges`: the pull's next step gives it the height it was pulled at, once: 1 of 4 first places in Chrome.)
nonisolated private final class OneBrowser: @unchecked Sendable {
    var clock = 100.0, late = 0.003, wakes = false, busyTill = 0.0, answers = true, hears = true, follows = false, slips = false, edges = false // (`wakes`: late only until it has heard something)
    var placed = 0.0, frame = CGRect(x: 0, y: 300, width: 800, height: 600), server = CGRect(x: 0, y: 300, width: 800, height: 600)
    var least: CGFloat = 0, asked = 0 // no lower than that; how often it was asked for a size
    var told: [String] = [], kept = false, pulled = false, held = false, dragged = false, tops: [CGFloat] = []
    var later: [(at: Double, does: () -> Void)] = []
    static let line: CGFloat = 34, high: CGFloat = 1000
    private(set) var lifts: PageLifts!, lift: PageLift!
    init() {
        lifts = PageLifts(wait: { [unowned self] in passes($0) }, clock: { [unowned self] in clock }, after: { [unowned self] s, does in later.append((clock + s, does)) })
        lifts.bounds = { [unowned self] _ in server }
        lifts.pressed = { _ in false }
        lift = PageLift(window: 7) { [unowned self] step, size in
            told.append("\(step)")
            guard hears else { return }
            later.append((max(clock + late, busyTill), { [unowned self] in heard(step, size) }))
        }
    }
    private func heard(_ step: PageLift.Step, _ size: CGSize) {
        if wakes { late = 0.002 }
        switch step {
        case .dragBegins: dragged = true
        case .press: held = size == frame.size // (its lower edge: only where that is)
        case .pull:
            pulled = held
            if held, edges {
                edges = false
                let high = frame.height
                later.append((clock + 0.03, { [unowned self] in if pulled { puts(CGRect(x: frame.minX, y: frame.minY, width: frame.width, height: high)) } }))
            }
            guard held, follows, frame.minY == Self.line else { break }
            later.append((clock + 0.0166, { [unowned self] in if pulled { puts(CGRect(x: frame.minX, y: Self.line, width: frame.width, height: frame.height)) } }))
        case .letGo:
            let was = pulled
            (pulled, held) = (false, false)
            if was, clock - placed < 0.0166 { puts(frame) }
        case .dragEnds: dragged = false
        }
    }
    func passes(_ s: Double) {
        let end = clock + s
        while let i = later.indices.filter({ later[$0].at <= end }).min(by: { later[$0].at < later[$1].at }) {
            let next = later.remove(at: i)
            clock = max(clock, next.at)
            next.does()
        }
        clock = end
    }
    func puts(_ f: CGRect) {
        var f = f
        f.size.height = max(f.height, least)
        if !pulled { f = CGRect(x: f.minX, y: max(f.minY, Self.line), width: f.width, height: min(f.height, Self.high - Self.line)) }
        (frame, placed) = (f, clock)
        later.append((clock + 0.012, { [unowned self] in server = f; tops.append(f.minY) }))
        if slips, pulled {
            slips = false
            later.append((clock + 0.012, { [unowned self] in puts(CGRect(x: f.minX, y: Self.line, width: f.width, height: f.height)) }))
        }
    }
    var hand: PageLift.Hand {
        .init(puts: { [unowned self] f, size in if size { asked += 1 }; puts(CGRect(origin: f.origin, size: size ? f.size : frame.size)) },
              says: { [unowned self] in clock = max(clock, busyTill); passes(0.0005); return answers ? frame : nil })
    }
    func goes(_ f: CGRect, on: Bool = false) { lifts.puts(lift, at: f, goesOn: on, hand) { asked += 1; puts(f) } }
    func comes() -> Bool { lifts.again(7, hand) { puts(CGRect(origin: CGPoint(x: frame.minX, y: Self.line), size: CGSize(width: frame.width, height: min(frame.height, Self.high - Self.line)))) } }
    static let up = CGRect(x: 0, y: 2, width: 800, height: 990)
}

private func told() {
    let b = OneBrowser(), t0 = b.clock
    b.goes(OneBrowser.up)
    check("title bar: past the line, at its full size", b.server == OneBrowser.up && b.frame == OneBrowser.up, "\(b.server)")
    check("title bar: ...in good time, never seen at the line", b.clock - t0 < 0.06 && b.tops.allSatisfy { $0 == 2 }, "\(b.clock - t0) s, \(b.tops)")
    check("title bar: ...known as up there", b.lifts.frame(7) == OneBrowser.up && PageLifts.up.contains(7))
    b.passes(0.1)
    check("title bar: ...its edge let go of, still taken as dragged", b.told == ["dragBegins", "press", "pull", "dragBegins", "letGo"] && !b.pulled && b.dragged, "\(b.told)")
    b.told = []
    b.puts(CGRect(x: 0, y: 60, width: 800, height: 900))
    b.lifts.down(7)
    b.passes(0.1)
    check("title bar: down again: taken as dragged no more", b.told == ["dragEnds"] && !b.dragged && b.lifts.frame(7) == nil && !PageLifts.up.contains(7), "\(b.told)")
    b.lifts.down(7)
    check("title bar: ...said once", b.told.count == 1)
    // One that's busy hears it late: pulled once more, at its full size all the same.
    for late in [0.012, 0.025, 0.045] {
        let b = OneBrowser()
        b.late = late
        b.goes(OneBrowser.up)
        b.passes(0.2)
        check("title bar: a browser \(Int(late * 1000)) ms late: up all the same", b.server == OneBrowser.up && !b.pulled, "\(b.server) \(b.told)")
        let ends = b.told.filter { $0 == "letGo" }.count, begins = b.told.filter { $0 == "press" }.count
        check("title bar: ...every press let go of", ends == begins && b.told.last == "letGo", "\(b.told)")
        b.lifts.gone(7)
    }
    // Late twice, it's given as much time from then on: not seen at the line again.
    do {
        let b = OneBrowser()
        b.late = 0.014
        b.goes(OneBrowser.up)
        b.lifts.falls = { [unowned b] _, down in b.told.append(down ? "falls" : "is up") }
        for i in 1...6 {
            b.passes(0.3)
            (b.tops, b.told) = ([], [])
            b.goes(CGRect(x: 0, y: 2, width: 800 - CGFloat(i * 10), height: 990))
            b.passes(0.2)
            check("title bar: a browser that's late, size \(i): up\(i > 2 ? ", waited for, never seen at the line" : "")", (i < 3 || b.tops.allSatisfy { $0 == 2 }) && b.server.width == 800 - CGFloat(i * 10), "\(b.tops) \(b.server)")
            check("title bar: ...the screen held still for it only where it's down", b.told.filter { $0 == "falls" || $0 == "is up" } == (b.tops.contains(34) ? ["falls", "is up"] : []), "\(b.told) \(b.tops)")
        }
        b.lifts.gone(7)
    }
}

// Put elsewhere while it's late, its app going back to the line with the pull's next step: looked at for as long, and up in the end.
private func followed() {
    for late in [0.012, 0.02, 0.03] {
        let b = OneBrowser()
        b.goes(OneBrowser.up)
        b.passes(0.5)
        (b.late, b.wakes, b.follows, b.tops, b.told) = (late, true, true, [], [])
        let t0 = b.clock, to = CGRect(x: 0, y: 2, width: 700, height: 990)
        b.goes(to)
        let took = b.clock - t0
        b.passes(0.2)
        check("title bar: another size, \(Int(late * 1000)) ms late, back at the line with the pull: up in the end", b.server == to && b.frame == to, "\(b.server) \(b.tops)")
        check("title bar: ...in good time, every press let go of", took < 0.25 && b.told.last == "letGo" && b.told.filter { $0 == "press" }.count == b.told.filter { $0 == "letGo" }.count, "\(took) s, \(b.told)")
        b.lifts.gone(7)
    }
    let b = OneBrowser(), to = CGRect(x: 0, y: 2, width: 700, height: 990)
    b.edges = true
    b.goes(OneBrowser.up)
    b.passes(0.5)
    check("title bar: as high as before again with the pull's next step: at its full size in the end", b.server == OneBrowser.up && b.frame == OneBrowser.up, "\(b.server)")
    // One with a size of its own: asked for that once more, no longer.
    let own = OneBrowser(), t0 = own.clock
    own.least = 995
    own.goes(OneBrowser.up)
    check("title bar: a window with a size of its own: up, asked for the size once more only", own.frame.minY == 2 && own.frame.height == 995 && own.asked == 2 && own.clock - t0 < 0.08, "\(own.frame) \(own.asked) times \(own.clock - t0) s")
    own.passes(0.1)
    own.lifts.gone(7)
    (b.slips, b.tops, b.told) = (true, [], [])
    b.lifts.falls = { [unowned b] _, down in b.told.append(down ? "falls" : "is up") }
    b.goes(to)
    b.passes(0.2)
    check("title bar: another size, at the line again by itself a moment later: put up once more", b.server == to && b.frame == to && b.tops.contains(34), "\(b.server) \(b.tops)")
    check("title bar: ...with the screen held still for it", b.told.contains("falls") && b.told.contains("is up"), "\(b.told)")
    b.lifts.gone(7)
}

// The page area dragged: one pull for all of its steps, let go of a moment after the last.
private func dragged() {
    let b = OneBrowser()
    b.goes(OneBrowser.up)
    b.passes(0.5)
    (b.told, b.tops) = ([], [])
    for i in 1...30 {
        b.goes(CGRect(x: CGFloat(i * 5), y: 2, width: 800 - CGFloat(i * 5), height: 990), on: true)
        b.passes(1.0 / 60)
    }
    check("title bar: a drag: up at every step", !b.tops.isEmpty && b.tops.allSatisfy { $0 == 2 }, "\(b.tops)")
    check("title bar: ...one pull for all of it", b.told == ["dragBegins", "press", "pull", "dragBegins"], "\(b.told)")
    b.passes(0.4)
    check("title bar: ...let go of once it's over", b.told.last == "letGo" && b.told.filter { $0 == "letGo" }.count == 1 && !b.pulled, "\(b.told)")
    b.lifts.gone(7)
    check("title bar: its window gone: known no more, told nothing", b.told.last == "letGo" && !PageLifts.up.contains(7))
}

// Nothing of it heard, or no answer at all: given up in a moment, every press let go of, nothing left held.
private func doesNotWork() {
    do {
        let b = OneBrowser(), t0 = b.clock
        b.hears = false
        b.goes(OneBrowser.up)
        check("title bar: a browser this does nothing with: given up in good time", b.clock - t0 < 0.3 && b.server.minY == OneBrowser.line, "\(b.clock - t0) s")
        b.passes(0.3)
        check("title bar: ...every press let go of", b.told.filter { $0 == "press" }.count == b.told.filter { $0 == "letGo" }.count, "\(b.told)")
        b.lifts.down(7)
    }
    do {
        let b = OneBrowser(), t0 = b.clock
        b.answers = false
        b.goes(OneBrowser.up)
        check("title bar: a browser that doesn't answer: asked no more", b.clock - t0 < 0.05 && b.told.filter { $0 == "press" }.count == 1, "\(b.clock - t0) s, \(b.told)")
        b.passes(0.3)
        check("title bar: ...its edge let go of", b.told.last == "letGo", "\(b.told)")
        _ = b.comes()
        check("title bar: ...nor as it's brought forward", b.told.last == "letGo", "\(b.told)")
        b.lifts.down(7)
    }
    // Busy for longer than all of it may take, a new tab of its just opening: it answers late, and hears only then what it was
    // told. Tried once more, and up.
    for busy in [0.15, 0.3, 0.6] {
        let b = OneBrowser()
        b.goes(CGRect(x: 0, y: 2, width: 800, height: 950))
        b.passes(0.5)
        b.late = 0.01
        b.busyTill = b.clock + busy
        let t0 = b.clock
        b.goes(OneBrowser.up)
        b.passes(0.1)
        check("title bar: a browser busy for \(busy) s: up all the same", b.server == OneBrowser.up && b.clock - t0 < busy + 0.45, "\(b.server), \(b.clock - t0) s, \(b.told.count)")
        check("title bar: ...every press let go of", b.told.filter { $0 == "press" }.count == b.told.filter { $0 == "letGo" }.count, "\(b.told)")
        b.lifts.down(7)
    }
    // (The window server's own word missing: its app's is enough.)
    let b = OneBrowser()
    b.lifts.bounds = { _ in nil }
    b.goes(OneBrowser.up)
    b.passes(0.1)
    check("title bar: up with no word of the window server's", b.server == OneBrowser.up)
    b.lifts.down(7)
}

private func broughtForward() {
    let b = OneBrowser()
    check("title bar: one that isn't up there: brought forward as ever", !b.comes() && b.told.isEmpty)
    b.goes(OneBrowser.up)
    for (late, wakes) in [(0.003, false), (0.02, false), (0.03, false), (0.02, true), (0.03, true), (0.05, true)] {
        b.passes(0.5)
        (b.told, b.tops, b.late, b.wakes) = ([], [], late, wakes)
        let t0 = b.clock
        check("title bar: brought forward, \(Int(late * 1000)) ms late\(wakes ? " at first" : ""): up again, as high as it was", b.comes() && b.server == OneBrowser.up, "\(b.server) \(b.tops)")
        let took = b.clock - t0
        b.passes(0.1)
        check("title bar: ...and it stays there once let go of", b.server == OneBrowser.up, "\(b.server) \(b.tops)")
        check("title bar: ...in good time", took < 0.17, "\(took) s")
        check("title bar: ...every press let go of", b.told.last == "letGo" && b.told.filter { $0 == "press" }.count == b.told.filter { $0 == "letGo" }.count, "\(b.told)")
    }
    // The person's button held in it: nothing told, nothing asked (what they select would end with the pull).
    b.passes(0.5)
    b.told = []
    b.lifts.pressed = { $0 == 7 }
    check("title bar: brought forward with a button held in it: left as it is", b.comes() && b.told.isEmpty && b.frame == OneBrowser.up, "\(b.told) \(b.frame)")
    b.lifts.pressed = { _ in false }
    // The window server keeping the lower place, its app sure of the upper one: moved by a point and back.
    b.passes(0.5)
    (b.late, b.wakes) = (0.003, false)
    b.lifts.bounds = { [unowned b] _ in
        if !b.kept, b.server.minY == 2, b.tops.count > 1 { b.kept = true; b.server.origin.y = OneBrowser.line }
        return b.server
    }
    b.tops = []
    check("title bar: brought forward, down on the screen alone: up again", b.comes() && b.kept && b.server.minY == 2, "\(b.kept) \(b.server)")
    b.passes(0.1)
    check("title bar: ...and it stays there once let go of", b.server.minY == 2, "\(b.server) \(b.tops)")
    b.lifts.down(7)
}

// ---- the engine ----

// The page area up to the band's edge, as with Margin's toolbar hidden.
private func rig(_ lifts: Bool = true, flat: Set<String> = [], toolbars: Bool = false) -> HostRig {
    let r = HostRig(toolbars: toolbars)
    r.placement = HostPlacement(page: CGRect(x: 290, y: FakeHostWorld.bar, width: 1412, height: 1065), area: CGRect(x: 0, y: 34, width: 1710, height: 1073), display: FakeHostWorld.screen)
    r.engine.options.lifts = lifts
    r.margin.lifts = lifts && flat.isEmpty
    r.world.flat = flat
    return r
}
private extension HostRig {
    func waits(_ seconds: Double) { let world = world; run { await world.sleep(seconds) } }
    func top(_ name: String) -> CGFloat { frame(name)?.minY ?? -999 }
    func times(_ call: String) -> Int { world.calls.filter { $0.hasPrefix(call) }.count }
    // Its places asked for past the band's edge.
    func asksUp(_ name: String) -> Int { world.calls.filter { $0.hasPrefix("frame \(window(name)) ") && (Int($0.split(separator: " ")[2].split(separator: ",")[1]) ?? 99) < Int(FakeHostWorld.bar) }.count }
}

private func engineLifts() {
    let r = rig()
    r.open("page")
    r.waits(1)
    r.shows("title bar out of the page: it fills its area from the top", "page")
    check("title bar out of the page: ...the strip of it above the band's edge", r.top("page") < FakeHostWorld.bar && r.world.lifted.contains(r.window("page")), r.at("page"))
    check("title bar out of the page: ...how high it is still known, for one that comes down", r.engine.titleInView(r.window("page")) == 33)
    // Off (`MarginNoLift`): covered as before.
    let off = rig(false)
    off.open("page")
    off.waits(1)
    off.shows("title bar covered, this switched off", "page")
    check("title bar covered, this switched off: ...at the band's edge", off.top("page") == FakeHostWorld.bar && off.asksUp("page") == 0, off.at("page"))
    // Another app's window: never.
    r.open("Notes")
    r.waits(0.5)
    r.shows("title bar out of the page: an app's own window as ever", "Notes")
    check("title bar out of the page: ...below the band", r.top("Notes") >= FakeHostWorld.bar, r.at("Notes"))
    r.open("page")
    r.waits(0.5)
    r.shows("title bar out of the page: the page again", "page")
    // The menu bar about to be seen, an app's own: the page behind it out of the bar's strip, and up again as it's shown.
    r.open("Notes")
    r.waits(0.5)
    check("title bar out of the page: behind an app: up there still", r.top("page") < FakeHostWorld.bar, r.at("page"))
    r.engine.clearsBar()
    r.waits(0.3)
    check("title bar out of the page: ...the menu bar about to be seen: out of its way", r.top("page") == FakeHostWorld.bar && !r.world.lifted.contains(r.window("page")), r.at("page"))
    r.shows("title bar out of the page: ...the app shown as it was", "Notes")
    r.open("page")
    r.waits(0.5)
    r.shows("title bar out of the page: ...the page up there again as it's shown", "page")
    check("title bar out of the page: ...its strip above the band's edge", r.top("page") < FakeHostWorld.bar, r.at("page"))
    r.engine.clearsBar()
    r.waits(0.3)
    check("title bar out of the page: ...a page that's shown stays", r.top("page") < FakeHostWorld.bar, r.at("page"))
    // Two side by side: both.
    r.split(["page", "page#pane1"])
    r.waits(1)
    r.shows("title bar out of the page: two side by side", "page", "page#pane1")
    check("title bar out of the page: ...both up there", r.top("page") < FakeHostWorld.bar && r.top("page#pane1") < FakeHostWorld.bar, "\(r.at("page")), \(r.at("page#pane1"))")
    // Stage Manager on: up as ever for a browser with no Dock icon. Given one (something outside opened it), it's one of Stage
    // Manager's, whose windows are kept below the line: covered, and said why, once.
    let staged = rig()
    staged.world.stageManager = true
    staged.open("page")
    staged.waits(1)
    check("title bar out of the page, Stage Manager on", staged.top("page") < FakeHostWorld.bar, staged.at("page"))
    if let pid = staged.host("page")?.pid { staged.world.apps[pid]?.policy = .regular }
    staged.open("Notes")
    staged.waits(0.5)
    staged.open("page")
    staged.waits(1)
    check("title bar covered: its browser one of Stage Manager's by now", staged.top("page") == FakeHostWorld.bar, staged.at("page"))
    check("title bar covered: ...said once", staged.said.filter { $0.contains("has a Dock icon, with Stage Manager on") }.count == 1, "\(staged.said.suffix(4))")
    // With another display above and one Desktop over both it would be seen there.
    let two = rig()
    (two.margin.lifts, two.world.spansDisplays) = (false, true)
    two.world.otherScreens = [HostScreen(all: CGRect(x: 0, y: -1080, width: 1920, height: 1080), free: CGRect(x: 0, y: -1055, width: 1920, height: 1055), bar: 25)]
    two.open("page")
    two.waits(1)
    check("title bar covered with a display above", two.top("page") == FakeHostWorld.bar && two.asksUp("page") == 0, two.at("page"))
}

private func engineFallsBack() {
    let r = rig(flat: [safari])
    let t0 = r.world.clock
    r.open("page")
    check("title bar that stays: its page shown in good time", r.world.clock - t0 < 6, "\(r.world.clock - t0) s")
    r.waits(2)
    r.shows("title bar that stays: covered as before", "page")
    check("title bar that stays: ...said to the window controller", r.engine.titleInView(r.window("page")) == 33 && r.top("page") == FakeHostWorld.bar, r.at("page"))
    check("title bar that stays: ...in Margin's log", r.said.contains { $0.contains("its title bar covered") })
    // Tried again, each time later: a few times in the first minutes, then hardly ever.
    func tries() -> Int { r.said.filter { $0.contains("its title bar covered") }.count }
    r.waits(100)
    check("title bar that stays: ...tried again, less and less often", (4...6).contains(tries()), "\(tries())")
    r.shows("title bar that stays: ...covered all the same", "page")
    // Three in a row: no page of that browser's is tried in between.
    let after = r.asksUp("page")
    for _ in 0..<4 { r.open("Notes"); r.waits(0.3); r.open("page"); r.waits(0.5) }
    check("title bar that stays: three times: its browser left alone in between", r.asksUp("page") == after && r.said.contains { $0.contains("all its browser's pages") }, "\(r.asksUp("page")), \(after)")
    r.shows("title bar that stays: ...the page there all the same", "page")
    // It goes by now: up at the next try, by itself.
    (r.world.flat, r.margin.lifts) = ([], true)
    r.waits(320)
    r.shows("title bar that stayed: up once it goes", "page")
    check("title bar that stayed: ...above the band's edge", r.top("page") < FakeHostWorld.bar, r.at("page"))

    // Its browser busy just as it's placed (a new tab of its, 2027-01-02): covered for a moment, up by itself after it.
    let busy = rig(flat: [safari])
    busy.open("page")
    busy.waits(0.1)
    check("title bar that missed once: covered", busy.top("page") == FakeHostWorld.bar && busy.host("page")?.flat == true, busy.at("page"))
    (busy.world.flat, busy.margin.lifts) = ([], true)
    busy.waits(2)
    busy.shows("title bar that missed once: up a moment later", "page")
    check("title bar that missed once: ...by itself", busy.top("page") < FakeHostWorld.bar && busy.host("page")?.flat == false, busy.at("page"))
    // Missed for a tenth of a second only: put up once more at once, its title bar never covered for it.
    let brief = rig(flat: [safari])
    brief.margin.lifts = true
    brief.world.onCall = { call in
        guard call.hasPrefix("frame "), let y = Int(call.split(separator: " ")[2].split(separator: ",")[1]), y < Int(FakeHostWorld.bar) else { return }
        brief.world.onCall = nil
        brief.world.after(0.05) { brief.world.flat = [] }
    }
    brief.open("page")
    brief.waits(0.1)
    check("title bar that missed for a moment: put up again at once", brief.world.flat.isEmpty && brief.top("page") < FakeHostWorld.bar && brief.host("page")?.flat == false, brief.at("page"))
    check("title bar that missed for a moment: ...said, and never covered", brief.said.contains { $0.contains("once more") } && !brief.said.contains { $0.contains("its title bar covered") }, "\(brief.said.suffix(6))")
    // Not while a button is held.
    let held = rig(flat: [safari])
    held.open("page")
    held.waits(0.1)
    (held.world.flat, held.world.buttonsDown) = ([], true)
    held.waits(3)
    check("title bar that missed once: a button held: left till it's let go of", held.top("page") == FakeHostWorld.bar, held.at("page"))
    (held.world.buttonsDown, held.margin.lifts) = (false, true)
    held.waits(1.5)
    held.shows("title bar that missed once: ...then up", "page")
}

private func engineKeeps() {
    let r = rig(), w = r.world
    r.open("page")
    r.open("page Work")
    r.waits(1)
    r.shows("title bar out of the page: another profile's page", "page Work")
    // Brought forward again and again, by Margin or by its Dock icon: up all the same.
    for i in 0..<5 {
        r.open(i % 2 == 0 ? "page" : "page Work")
        r.waits(0.2)
        r.shows("title bar out of the page: switched \(i + 1) times", i % 2 == 0 ? "page" : "page Work")
    }
    let n = r.window("page")
    var seen: [CGFloat?] = []
    w.onCall = { if $0 == "raise \(n)" { seen.append(r.engine.titleInView(n)) } }
    r.run { _ = await r.host("page")!.ax.raise(pid: r.pid("page"), window: n) { true } }
    r.waits(0.3)
    check("title bar out of the page: down for a moment as it's brought forward, never drawn over then", !seen.isEmpty && seen.allSatisfy { $0 == nil }, "\(seen)")
    r.shows("title bar out of the page: ...and up again", "page")
    check("title bar out of the page: ...its height said again", r.engine.titleInView(n) == 33 && !w.frozen)
    // The page area dragged: up there at every step.
    var tops: Set<CGFloat> = []
    w.onCall = { if $0.hasPrefix("frame \(n) ") { w.after(0.004) { tops.insert(w.bounds(window: n)?.minY ?? -999) } } }
    let page = r.placement.page
    r.drags((1...20).map { CGRect(x: page.minX + CGFloat($0 * 6), y: page.minY, width: page.width - CGFloat($0 * 6), height: page.height) })
    r.waits(0.5)
    w.onCall = nil
    check("title bar out of the page: the page area dragged: never down", !tops.isEmpty && tops.allSatisfy { $0 < FakeHostWorld.bar }, "\(tops)")
    r.shows("title bar out of the page: ...in its place after", "page")
    // Margin hidden and shown: macOS has it at the line, and it goes up again.
    r.margin.hide()
    r.waits(1)
    r.margin.back()
    r.waits(2)
    r.shows("title bar out of the page: Margin hidden and back", "page")
    // Down by itself: put back up.
    w.moves(n, to: r.frame("page")!.offsetBy(dx: 0, dy: 34))
    r.waits(0.1)
    check("title bar out of the page: down by itself: up again in a moment", r.top("page") < FakeHostWorld.bar, r.at("page"))
    r.waits(2)
    r.shows("title bar out of the page: down by itself: up again", "page")
    // Again and again: left there and covered, not fought over.
    w.rises = false
    for _ in 0..<8 where !(r.host("page")?.flat ?? true) { w.moves(n, to: CGRect(origin: CGPoint(x: r.frame("page")!.minX, y: FakeHostWorld.bar), size: r.frame("page")!.size)); r.waits(1.5) }
    r.waits(1)
    r.margin.lifts = false
    r.shows("title bar that won't stay up: covered as before", "page")
    let asked = r.asksUp("page")
    r.waits(10)
    check("title bar that won't stay up: ...and left alone", r.host("page")?.flat == true && r.asksUp("page") == asked)
    (w.rises, r.margin.lifts) = (true, true)
    r.waits(60)
    r.shows("title bar that wouldn't stay up: a minute later: up again", "page")
}

private func engineLeaves() {
    // Its toolbar in for a moment: that's to be seen, so the window is below the band for as long.
    do {
        let r = rig(), w = r.world
        r.open("page")
        r.waits(1)
        let n = r.window("page"), was = r.frame("page")
        var during: CGFloat = -999
        Task { _ = await r.engine.overToolbar(n) { await w.sleep(0.4); during = w.bounds(window: n)?.minY ?? -999; return true } }
        r.waits(0.9)
        check("title bar out of the page: Safari's toolbar for a moment: in view", during >= FakeHostWorld.bar, "\(during)")
        r.waits(4)
        check("title bar out of the page: ...then the page as it was", r.frame("page") == was && !w.toolbars.contains(n), "\(r.at("page"))")
        r.shows("title bar out of the page: ...up again", "page")
    }
    // Margin quits, that browser left running: the person can reach the title bar.
    do {
        let r = rig()
        r.open("page")
        r.waits(1)
        let n = r.window("page")
        r.quit(keeping: [r.pid("page")])
        check("title bar out of the page: Margin quits, its browser runs on: down where it can be reached", (r.world.bounds(window: n)?.minY ?? 99) >= FakeHostWorld.bar, "\(r.engine.r(r.world.bounds(window: n)))")
    }
}

// A Safari whose toolbar isn't Margin's to hide (no Full Disk Access), and one that has it still whatever was tried (27.0: no
// View › Tab Layout): all of it out of the page, its row of tabs too as that comes and goes.
private func engineToolbars() {
    for (what, theirs) in [("not Margin's to hide", true), ("kept whatever is tried", false)] {
        let r = rig(toolbars: theirs), w = r.world
        if !theirs { w.fail = ["rebuild"] }
        let t0 = w.clock
        r.open("page")
        check("Safari's toolbar, \(what): its page shown in good time", w.clock - t0 < 5, "\(w.clock - t0) s")
        r.waits(1.5)
        let n = r.window("page")
        check("Safari's toolbar, \(what): it's there", w.toolbars.contains(n) && w.pageTop(n) == 84)
        r.shows("Safari's toolbar, \(what): out of the page", "page")
        check("Safari's toolbar, \(what): ...all of it above the band's edge", r.top("page") == FakeHostWorld.bar - 85, r.at("page"))
        // Its second tab, by itself and as Margin hears of it.
        for hears in [false, true] {
            w.tabRows.insert(n)
            if hears { r.engine.itemsChanged() }
            r.waits(hears ? 0.3 : 2)
            r.shows("Safari's toolbar, \(what): a row of tabs under it\(hears ? ", heard of" : ""): out of the page", "page")
            check("Safari's toolbar, \(what): ...that much higher", r.top("page") == FakeHostWorld.bar - 123 && r.engine.titleInView(n) == 123, r.at("page"))
            w.tabRows.remove(n)
            if hears { r.engine.itemsChanged() }
            r.waits(hears ? 0.3 : 2)
            r.shows("Safari's toolbar, \(what): the row gone\(hears ? ", heard of" : "")", "page")
        }
        // Away and back: no loader, nothing tried for it again and again.
        r.open("Notes")
        r.waits(8)
        r.open("page")
        r.waits(1)
        r.shows("Safari's toolbar, \(what): an app and back", "page")
        for _ in 0..<4 { r.open("Notes"); r.waits(8); r.open("page"); r.waits(1) }
        let loads = r.loading.count, tried = r.times("rebuild")
        for _ in 0..<3 { r.open("Notes"); r.waits(8); r.open("page"); r.waits(1) }
        check("Safari's toolbar, \(what): ...let be after a few times", r.times("rebuild") == tried && r.loading.count == loads, "\(r.times("rebuild")) \(tried), \(r.loading.count) \(loads)")
        r.shows("Safari's toolbar, \(what): ...the page as it was", "page")
        // One of its buttons pressed: down for as long, drawn over all the time, then up again.
        w.tabRows.insert(n)
        r.waits(2)
        let was = r.frame("page")
        var during: (top: CGFloat, title: CGFloat?) = (-99, nil), answer: Bool??, panel: Int?, seen: [CGFloat] = []
        w.onCall = { if $0.hasPrefix("frame \(n) ") { w.after(0.004) { seen.append((w.bounds(window: n)?.minY ?? -999) + (r.engine.titleInView(n) ?? 0) - 1 - (w.bounds(window: n)?.minY ?? 0) - w.pageTop(n)) } } }
        Task {
            answer = .some(await r.engine.overToolbar(n) {
                during = (r.top("page"), r.engine.titleInView(n))
                panel = w.attach(.popover, to: n, CGRect(x: 700, y: 60, width: 300, height: 400))
                return true
            })
        }
        r.waits(1.5)
        check("Safari's toolbar, \(what): a button of its pressed: pressed in view, drawn over", answer == .some(true) && during.top >= FakeHostWorld.bar && during.title == 123, "\(during) \(String(describing: answer))")
        check("Safari's toolbar, \(what): ...never less drawn over than there is of it", seen.allSatisfy { $0 >= -0.5 }, "\(seen)")
        check("Safari's toolbar, \(what): ...no other Tab Layout for it", r.times("toolbars in") == 0 && r.engine.hungOver != nil)
        if let panel { w.closeWindow(panel) }
        r.waits(2)
        w.onCall = nil
        check("Safari's toolbar, \(what): ...closed: up again as it was", r.frame("page") == was && r.engine.titleInView(n) == 123 && r.engine.hungOver == nil, "\(r.at("page"))")
        r.shows("Safari's toolbar, \(what): ...the page", "page")
    }
    // One whose toolbar Margin hides, and that came back as its page was shown: out of the page at once, out of its window later.
    do {
        let r = rig(), w = r.world
        w.onCall = { if $0.hasPrefix("focus page"), let n = Int($0.dropFirst(11)) { w.toolbars.insert(n) } }
        r.open("page")
        r.waits(1)
        w.onCall = nil
        r.shows("Safari's toolbar back in a page that's shown: out of the page", "page")
        check("Safari's toolbar back in a page that's shown: ...with all of it", w.toolbars.contains(r.window("page")) && r.top("page") == FakeHostWorld.bar - 85, r.at("page"))
        r.open("Notes")
        r.waits(4)
        check("Safari's toolbar back in a page that's shown: ...out of its window once it's out of sight", !w.toolbars.contains(r.window("page")))
        r.open("page")
        r.waits(1)
        r.shows("Safari's toolbar back in a page that's shown: ...then as any page", "page")
        check("Safari's toolbar back in a page that's shown: ...its title bar alone above", r.top("page") == FakeHostWorld.bar - 33, r.at("page"))
    }
}
