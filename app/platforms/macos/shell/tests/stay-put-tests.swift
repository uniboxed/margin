// A hosted app's window never leaves its place (StayPut.swift), part of tests.swift's run: what Accessibility says of a
// place in a title bar, read; a pull there held from its first point; one anywhere else tried by 2 pt and held once its
// window went (put back, nothing more of the pull passed on), let go once it didn't and its app has answered; a busy app
// waited for; a second click in a title bar, a corner's; what's learned of an app, and kept.
import AppKit

// A window an app moves by what it's sent, some time after it came; and Accessibility's word on what lies there.
private final class StandInWindow: PaneFocusing, @unchecked Sendable {
    var clock = 50.0
    var frame = CGRect(x: 286, y: 70, width: 1420, height: 1033)
    var under: GroundLook.Under? // what `look` answers at once (nil: nothing yet)
    var asked = 0 // looks
    var cover: PaneClickCover?
    var answers = 0.004 // its app's word comes that long after it's asked (`.infinity`: never)
    var backs: [CGRect] = []
    private var word: (AppAnswer, at: Double)?
    func now() -> Double { clock }
    func pause(_ s: Double) { clock += s }
    func keyState(pid: pid_t, until: Double) -> (front: Bool, window: Int?)? { (true, 10) }
    func focus(pid: pid_t, window: Int, frontmost: Bool, until: Double) -> Bool { true }
    func cover(at point: CGPoint, above window: Int, except: [Int]) -> PaneClickCover? { cover }
    func panelHit(at point: CGPoint, panel: PaneClickScene.Panel) -> Bool { false }
    func warm(_ panes: [PaneClickScene.Pane]) {}
    func windowBounds(_ window: Int) -> CGRect? { frame }
    func look(at point: CGPoint, _ its: PaneClickScene.Stay, top: CGFloat) -> GroundLook? {
        asked += 1
        let look = GroundLook()
        if let under { look.set(under) }
        return look
    }
    func asks(pid: pid_t) -> AppAnswer? {
        let a = AppAnswer()
        word = (a, clock + answers)
        return a
    }
    func putBack(pid: pid_t, window: Int, _ f: CGRect, size: Bool) { backs.append(f); frame = f }
    func pass(_ s: Double) {
        clock += s
        if let w = word, clock >= w.at { w.0.came(w.at); word = nil }
    }
}

func stayPutTests() {
    typealias Found = GroundLook.Found
    func read(_ path: [String], inside: [String] = [], on: Bool = true, single: Bool = false, icon: Bool = false, isTitle: Bool = false, title: Bool = false, toolbar: Bool = false, below: Bool = false) -> GroundLook.Under {
        GroundLook.read(Found(path: path, inside: inside, on: on, single: single, icon: icon, isTitle: isTitle, title: title, toolbar: toolbar, below: below))
    }
    let bar = ["AXToolbar", "AXWindow"]
    check("stay put: a toolbar's empty part, the title and a plain title bar are the window's own",
          read(bar, toolbar: true) == .ground("AXToolbar<AXWindow", sure: true) && read(["AXStaticText"] + bar, isTitle: true, title: true, toolbar: true) == .ground("AXStaticText<AXToolbar<AXWindow", sure: true)
              && read(["AXWindow"], title: true) == .ground("AXWindow", sure: true))
    check("stay put: an item's margin may be", read(bar, inside: ["AXGroup"], toolbar: true) == .ground("AXToolbar<AXWindow<><AXGroup", sure: false))
    check("stay put: a list that goes on under a toolbar may be the toolbar's", read(["AXCell", "AXRow", "AXOutline", "AXScrollArea", "AXWindow"], toolbar: true) == .ground("AXCell<AXRow<AXOutline<AXScrollArea<AXWindow", sure: false))
    check("stay put: a slider, a field in its item, a tab and the document's icon take their pull",
          read(["AXSlider"] + bar, toolbar: true) == .control && read(["AXGroup"] + bar, inside: ["AXTextField"], toolbar: true) == .control
              && read(["AXRadioButton", "AXTabGroup", "AXWindow"], title: true) == .control && read(["AXWindow"], icon: true, title: true) == .control)
    check("stay put: a slider switched off and the only tab are tried, and a button, known as one",
          read(["AXSlider"] + bar, on: false, toolbar: true) == .unknown && read(["AXRadioButton", "AXTabGroup", "AXWindow"], single: true, title: true) == .unknown && read(["AXButton"] + bar, toolbar: true) == .button)
    check("stay put: a title bar the app draws says nothing", read(["AXWindow"]) == .unknown && read(["AXGroup", "AXWindow"]) == .unknown)
    check("stay put: below the bar is the app's", read(["AXScrollArea", "AXWindow"], toolbar: true, below: true) == .content && read(["AXSlider", "AXWindow"], below: true) == .control)
    let w = CGRect(x: 286, y: 70, width: 1420, height: 1033)
    check("stay put: a corner sizes, an edge at the very edge, a page's edge isn't minded",
          StayPut.sizes(CGPoint(x: w.maxX - 9, y: w.maxY - 9), w) && !StayPut.sizes(CGPoint(x: w.maxX - 12, y: w.maxY - 9), w) && StayPut.sizes(CGPoint(x: w.minX + 2, y: 500), w)
              && !StayPut.sizes(CGPoint(x: w.minX + 2, y: 500), w, edges: false) && StayPut.sizes(CGPoint(x: w.maxX - 5, y: w.maxY - 5), w, edges: false))
    check("stay put: a step goes along the way it's pulled the most, no further than the pull", StayPut.step(CGPoint(x: -30, y: 12), 2) == CGPoint(x: -2, y: 0) && StayPut.step(CGPoint(x: 3, y: 40), 9) == CGPoint(x: 0, y: 9)
          && StayPut.step(CGPoint(x: 6, y: 1), 9) == CGPoint(x: 6, y: 0))

    // ---- presses and pulls through the tap ----
    nonisolated final class Out: @unchecked Sendable { var at: [CGPoint] = []; var moved = 0; var pressed = 0 }
    func made(_ f: StandInWindow, page: Bool = false, asks: Bool = true, habits: [String: [String]] = [:]) -> (PaneClickCore, Out) {
        let core = PaneClickCore(focuser: f) { _ in }, out = Out()
        core.habits = WindowHabits(habits)
        core.moved = { _, _ in out.moved += 1 }
        core.onPress = { _ in out.pressed += 1 }
        core.zooms = { true }
        let hole = CGRect(x: 290, y: 74, width: 1412, height: 1025)
        core.update(PaneClickScene(marginWindows: [1, 2], panels: [.init(window: 2, pid: 9, content: CGRect(x: 0, y: 34, width: 1710, height: 1073),
                                                                       slot: Slot(rect: hole), fullScreen: true)],
                                   stay: [.init(window: 10, pid: 501, app: "a.b", hole: hole, frame: f.frame, bar: 32, sizes: true, asks: asks, page: page)]))
        return (core, out)
    }
    func e(_ type: CGEventType, _ p: CGPoint, clicks: Int64 = 1) -> CGEvent {
        let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: .left)!
        e.setIntegerValueField(.mouseEventClickState, value: clicks)
        return e
    }
    // A pull of `by` in 10 steps, 8 ms apart: what of it went on, the press and the release among it. `goes`: its window goes
    // with what came through, that long after.
    // (`past`: only what the pull is longer than that.)
    func pull(_ core: PaneClickCore, _ out: Out, _ f: StandInWindow, from: CGPoint, by: CGPoint, goes: Double? = nil, past: CGFloat = 0, steps: Int = 10, clicks: Int64 = 1) {
        let origin = f.frame
        var queue: [(at: Double, by: CGPoint)] = []
        func send(_ type: CGEventType, _ p: CGPoint) {
            let ev = e(type, p, clicks: clicks)
            if core.event(type, ev) { return }
            out.at.append(ev.location)
            let d = CGPoint(x: ev.location.x - from.x, y: ev.location.y - from.y)
            if type == .leftMouseDragged, let goes, hypot(d.x, d.y) > past { queue.append((f.clock + goes, CGPoint(x: d.x - (d.x > past ? past : 0), y: d.y))) }
        }
        send(.leftMouseDown, from)
        for i in 1...steps {
            f.pass(0.008)
            while let q = queue.first, q.at <= f.clock { queue.removeFirst(); if f.backs.isEmpty { f.frame = origin.offsetBy(dx: q.by.x, dy: q.by.y) } }
            send(.leftMouseDragged, CGPoint(x: from.x + by.x * CGFloat(i) / CGFloat(steps), y: from.y + by.y * CGFloat(i) / CGFloat(steps)))
        }
        send(.leftMouseUp, CGPoint(x: from.x + by.x, y: from.y + by.y))
    }
    let inBar = CGPoint(x: 900, y: 86), inPage = CGPoint(x: 900, y: 600)

    var f = StandInWindow(); f.under = .ground("AXToolbar<AXWindow", sure: true)
    var (core, out) = made(f)
    pull(core, out, f, from: inBar, by: CGPoint(x: 200, y: 60), goes: 0.006)
    check("stay put: a pull at the title bar: only the press and its release go on, both where it was pressed", out.at == [inBar, inBar] && f.frame == w && f.backs.isEmpty && out.pressed == 1, "\(out.at)")

    // (Behind a new window of Margin's, small over it: the same, but what's pressed in the new one is that one's.)
    f = StandInWindow(); f.under = .ground("AXToolbar<AXWindow", sure: true)
    (core, out) = made(f)
    if var scene = core.current {
        (scene.behind, scene.panels, scene.new) = (scene.panels, [], CGRect(x: 500, y: 300, width: 700, height: 500))
        core.update(scene)
        pull(core, out, f, from: inBar, by: CGPoint(x: 200, y: 60), goes: 0.006)
        check("stay put: behind a new window: a pull at its title bar is held as ever", out.at == [inBar, inBar] && f.frame == w && out.pressed == 1, "\(out.at)")
        check("stay put: ...a press on that Margin window's own UI isn't handed to it: macOS's, which brings it in front", PanelPress.target(CGPoint(x: 100, y: 500), scene: scene, otherButtons: false) == nil)
        out.at = []
        pull(core, out, f, from: inPage, by: CGPoint(x: 200, y: 0))
        check("stay put: ...a press in the new window is none of its", out.at.count == 12 && out.at[1].x == inPage.x + 20 && out.pressed == 1, "\(out.at) \(out.pressed)")
    }

    f = StandInWindow(); f.under = .control
    (core, out) = made(f)
    pull(core, out, f, from: inBar, by: CGPoint(x: 100, y: 0))
    check("stay put: a slider's pull goes on as it is", out.at.count == 12 && out.at[1].x == inBar.x + 10 && out.at.last == CGPoint(x: inBar.x + 100, y: inBar.y), "\(out.at)")

    // (An app that moves by its background.)
    f = StandInWindow()
    (core, out) = made(f)
    pull(core, out, f, from: inPage, by: CGPoint(x: 200, y: 0), goes: 0.006)
    check("stay put: a window that goes by its background: 2 pt of the pull went on, it's put back, the release at that step",
          out.at == [inPage, CGPoint(x: 902, y: 600), CGPoint(x: 902, y: 600)] && f.backs == [w] && f.frame == w && f.asked == 0 && out.moved == 2 && core.habits.has("a.b", WindowHabits.body), "\(out.at) \(f.backs)")

    f = StandInWindow()
    (core, out) = made(f)
    pull(core, out, f, from: inPage, by: CGPoint(x: 200, y: 0))
    let first = out.at.firstIndex { abs($0.x - inPage.x) > 2 } ?? 0
    check("stay put: a pull in its content goes on from where the pointer is, within a few steps", (2...6).contains(first) && out.at.last == CGPoint(x: 1100, y: 600) && f.backs.isEmpty, "\(out.at)")

    // A title bar its app draws itself, which follows only a pull of 6 pt and more.
    f = StandInWindow(); f.under = .unknown
    (core, out) = made(f, asks: false)
    pull(core, out, f, from: inBar, by: CGPoint(x: 300, y: 0), goes: 0.02, past: 6, steps: 60)
    check("stay put: a title bar that goes only by a longer pull: 9 pt of it went on, it's put back", f.backs == [w] && f.frame == w && out.at.allSatisfy { abs($0.x - inBar.x) <= 9 }, "\(out.at.map(\.x)) \(f.backs)")
    // (A tab in such a bar.)
    f = StandInWindow(); f.under = .unknown
    (core, out) = made(f, asks: false)
    pull(core, out, f, from: inBar, by: CGPoint(x: 300, y: 0), steps: 60)
    let free = Double(out.at.firstIndex { abs($0.x - inBar.x) > 14 } ?? 0) * 0.008
    check("stay put: a tab pulled in such a bar goes with the pointer within a quarter of a second", (0.1...0.25).contains(free), "\(free)")

    // A busy app: it answers late, and moves its window later still by all it was sent.
    f = StandInWindow(); f.answers = 0.5; f.under = .unknown
    (core, out) = made(f)
    pull(core, out, f, from: inBar, by: CGPoint(x: 200, y: 0), goes: 0.45, steps: 80)
    check("stay put: a busy app is waited for: 2 pt went on", f.backs == [w] && out.at.allSatisfy { abs($0.x - inBar.x) <= 2 }, "\(out.at.map(\.x))")
    f = StandInWindow(); f.answers = .infinity; f.under = .unknown
    (core, out) = made(f)
    pull(core, out, f, from: inBar, by: CGPoint(x: 200, y: 0), steps: 200)
    let after = Double(out.at.firstIndex { abs($0.x - inBar.x) > 2 } ?? 0) * 0.008
    check("stay put: ...but not for ever", (StayPut.busy - 0.02...StayPut.busy + 0.05).contains(after), "\(after)")
    f = StandInWindow(); f.answers = .infinity
    (core, out) = made(f)
    pull(core, out, f, from: inPage, by: CGPoint(x: 200, y: 0), steps: 200)
    check("stay put: a page's pull waits for its busy app no longer than that either", abs(Double(out.at.firstIndex { abs($0.x - inPage.x) > 2 } ?? 0) * 0.008 - StayPut.busy) < 0.05)

    // Learned places, and what's kept of them.
    f = StandInWindow(); f.under = .ground("AXGroup<AXWindow", sure: false)
    (core, out) = made(f)
    nonisolated final class Saved: @unchecked Sendable { var all: [String: [String]]? }
    let kept = Saved()
    core.habits.saved = { kept.all = $0 }
    pull(core, out, f, from: inBar, by: CGPoint(x: 0, y: 90), goes: 0.006)
    f.backs = []; out.at = []
    f.pass(5)
    pull(core, out, f, from: inBar, by: CGPoint(x: 0, y: 90), goes: 0.006)
    check("stay put: a place that has moved the window is held from the first point the next time", out.at == [inBar, inBar] && f.backs.isEmpty && kept.all == nil, "\(out.at)")
    let before = WindowHabits(["a.b": ["AXGroup<AXWindow", WindowHabits.late, WindowHabits.body]])
    check("stay put: between runs only what an app's windows do is kept, no place", before.has("a.b", WindowHabits.late) && before.has("a.b", WindowHabits.body) && !before.has("a.b", "AXGroup<AXWindow"))

    // A second click.
    func second(_ under: GroundLook.Under?, at p: CGPoint, page: Bool = false, zooms: Bool = true, cover: PaneClickCover? = nil) -> Int {
        let f = StandInWindow(); f.under = under; f.cover = cover
        let (core, out) = made(f, page: page)
        core.zooms = { zooms }
        for n in [Int64(1), 2] { for t in [CGEventType.leftMouseDown, .leftMouseUp] { let ev = e(t, p, clicks: n); if !core.event(t, ev) { out.at.append(ev.location) }; f.pass(0.05) } }
        return out.at.count
    }
    let corner = CGPoint(x: 1698, y: 1096)
    check("stay put: a second click in the title bar isn't passed on, nor its release", second(.ground("AXWindow", sure: true), at: inBar) == 2)
    check("stay put: ...it is with macOS's double click there set to nothing, on what may be a button, on a control and in the page",
          second(.ground("AXWindow", sure: true), at: inBar, zooms: false) == 4 && second(.ground("AXGroup<AXWindow", sure: false), at: inBar) == 4 && second(.control, at: inBar) == 4 && second(nil, at: inPage) == 4)
    check("stay put: a second click at a corner isn't passed on, an app's or a page's, unless another window lies there",
          second(nil, at: corner) == 2 && second(nil, at: corner, page: true) == 2 && second(nil, at: corner, cover: PaneClickCover(window: 77, pid: 5, layer: 0)) == 4)

    // A page: its corners only.
    f = StandInWindow()
    (core, out) = made(f, page: true)
    pull(core, out, f, from: inBar, by: CGPoint(x: 100, y: 0))
    let whole = out.at.count
    out.at = []
    pull(core, out, f, from: corner, by: CGPoint(x: -100, y: 0))
    check("stay put: a page's pulls go on untouched, but for one at its window's corner", whole == 12 && out.at == [corner, corner] && f.asked == 0, "\(whole) \(out.at)")

    // A corner from its first point on; one another window lies over is that one's.
    f = StandInWindow()
    (core, out) = made(f)
    pull(core, out, f, from: corner, by: CGPoint(x: 1, y: 0), steps: 1)
    check("stay put: a corner pulled by a single point isn't passed on", out.at == [corner, corner], "\(out.at)")
    f = StandInWindow(); f.cover = PaneClickCover(window: 77, pid: 5, layer: 0)
    (core, out) = made(f)
    pull(core, out, f, from: corner, by: CGPoint(x: -100, y: 0))
    check("stay put: ...with another window over it it goes on as it is", out.at.count == 12 && out.at.last == CGPoint(x: corner.x - 100, y: corner.y) && f.backs.isEmpty, "\(out.at)")

    // A toolbar's button, pulled off to leave it be.
    f = StandInWindow(); f.under = .button
    (core, out) = made(f)
    pull(core, out, f, from: inBar, by: CGPoint(x: 12, y: 60), steps: 3)
    check("stay put: a button let go beside it gets its release there", out.at.last == CGPoint(x: inBar.x + 12, y: inBar.y + 60) && f.backs.isEmpty, "\(out.at)")

    // What isn't the pull's: its app sizes it, or moves it another way.
    for (what, to) in [("grown by its app", w.insetBy(dx: -8, dy: -8)), ("moved another way", w.offsetBy(dx: -40, dy: 0))] {
        f = StandInWindow()
        (core, out) = made(f)
        _ = core.event(.leftMouseDown, e(.leftMouseDown, inPage))
        f.pass(0.008)
        _ = core.event(.leftMouseDragged, e(.leftMouseDragged, CGPoint(x: 910, y: 600)))
        f.frame = to
        f.pass(0.01)
        let on = !core.event(.leftMouseDragged, e(.leftMouseDragged, CGPoint(x: 940, y: 600)))
        check("stay put: a window \(what) during a pull isn't the pull's: it goes on, nothing learned", on && f.backs.isEmpty && !core.habits.has("a.b", WindowHabits.body))
    }
    // (The pointer turned round before the window had gone its two points.)
    f = StandInWindow()
    (core, out) = made(f)
    _ = core.event(.leftMouseDown, e(.leftMouseDown, inPage))
    f.pass(0.008)
    _ = core.event(.leftMouseDragged, e(.leftMouseDragged, CGPoint(x: 904, y: 600)))
    f.frame = w.offsetBy(dx: 2, dy: 0)
    f.pass(0.01)
    let kept2 = core.event(.leftMouseDragged, e(.leftMouseDragged, CGPoint(x: 890, y: 600)))
    check("stay put: a window that went as it was pulled is put back though the pointer has turned round", kept2 && f.backs == [w], "\(f.backs)")

    // A second click that is passed on in a bar may zoom: told.
    nonisolated final class Zoomed: @unchecked Sendable { var windows: [Int] = [] }
    f = StandInWindow(); f.under = .unknown
    (core, out) = made(f, asks: false)
    let zoomed = Zoomed()
    core.zoomed = { zoomed.windows.append($0) }
    for n in [Int64(1), 2] { for t in [CGEventType.leftMouseDown, .leftMouseUp] { _ = core.event(t, e(t, inBar, clicks: n)); f.pass(0.05) } }
    check("stay put: a second click passed on in a bar is told, once", zoomed.windows == [10], "\(zoomed.windows)")

    // Placed anew by Margin during a pull: that's no pull of the window's.
    f = StandInWindow(); f.under = .unknown
    (core, out) = made(f)
    _ = core.event(.leftMouseDown, e(.leftMouseDown, inPage))
    f.pass(0.008)
    _ = core.event(.leftMouseDragged, e(.leftMouseDragged, CGPoint(x: 910, y: 600)))
    f.frame = w.offsetBy(dx: -40, dy: 0)
    var s = core.current!
    s.stay[0].frame = f.frame
    core.update(s)
    f.pass(0.03)
    let took = core.event(.leftMouseDragged, e(.leftMouseDragged, CGPoint(x: 940, y: 600)))
    check("stay put: a window Margin places anew during a pull isn't put back", !took && f.backs.isEmpty)
    // (In two steps: its size only after its place.)
    f.frame.size.width -= 200
    f.pass(0.03)
    let took2 = core.event(.leftMouseDragged, e(.leftMouseDragged, CGPoint(x: 960, y: 600)))
    check("stay put: ...nor at that placing's second step", !took2 && f.backs.isEmpty, "\(f.backs)")
}
