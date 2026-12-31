// The first click in another pane goes through (PaneClickTap.swift), part of tests.swift's run: the tap's decision for
// every kind of press (a pane without the keys, the one with them, Margin's own UI over the page, a card open, ⌘ and ⌃,
// another button held, a field of Margin's with the keys, another window over the pane); the hold on a stand-in
// focuser and a pipe of events as the window server hands them (the press let go only once its window is key, every
// event once and in order: a click, a double-click, a drag from the other pane; the cap; a window key already; across
// apps; covered; the claims the monitor's press is matched by); the tap's mask (left presses only); and the engine's
// bookkeeping for a press the tap focused (its window key already: nothing fronted, the one shown and the holes' focus
// follow). The tap's life in a real Margin window (made at two visible, gone at one, on a Space change, at quit) is
// e2e-split.swift's.
import AppKit
import Foundation

// A stand-in for Accessibility's quick focus, on a clock of its own: each read costs `readCost`, a focus asked takes
// `keyAfter` to make its window key (nil: never), and the log has each focus ask (the pipe adds each event delivered).
final class FakePaneFocus: PaneFocusing, @unchecked Sendable {
    var clock = 100.0
    var front: pid_t = 501
    var focusedOf: [pid_t: Int] = [501: 10]
    var keyAfter: Double? = 0.006
    var readCost = 0.0003
    var unread = false
    var cover: PaneClickCover?
    var onPanelHit: (@Sendable (CGPoint, PaneClickScene.Panel) -> Bool)?
    var log: [String] = []
    private(set) var keyReads = 0
    private(set) var coverAsks = 0
    private(set) var warmed: [[Int]] = []
    private var asked: (at: Double, pid: pid_t, window: Int)?
    func now() -> Double { clock }
    func pause(_ seconds: Double) { clock += seconds }
    // All panes active: apps kept active by records (AppKit in them says it's active: AXFrontmost true), the window
    // server's front process (nil: no such read, Accessibility's word alone).
    var axActive: Set<pid_t> = []
    var serverFront: pid_t?
    func keyState(pid: pid_t, until: Double) -> (front: Bool, window: Int?)? {
        keyReads += 1
        clock += readCost
        if let a = asked, let after = keyAfter, clock - a.at >= after { front = a.pid; focusedOf[a.pid] = a.window; if serverFront != nil { serverFront = a.pid } }
        return unread ? nil : (front == pid || axActive.contains(pid), focusedOf[pid])
    }
    func frontProcess() -> pid_t? { serverFront }
    func makeFront(pid: pid_t, window: Int) -> Bool {
        log.append("makeFront \(window)")
        clock += 0.0003
        front = pid
        if serverFront != nil { serverFront = pid }
        focusedOf[pid] = window
        return true
    }
    func focus(pid: pid_t, window: Int, frontmost: Bool, until: Double) -> Bool {
        log.append("focus \(window)\(frontmost ? " frontmost" : "")")
        asked = (clock, pid, window)
        clock += 0.0005
        return true
    }
    func cover(at point: CGPoint, above window: Int, except: [Int]) -> PaneClickCover? {
        coverAsks += 1
        return cover.flatMap { except.contains($0.window) ? nil : $0 }
    }
    func panelHit(at point: CGPoint, panel: PaneClickScene.Panel) -> Bool {
        onPanelHit?(point, panel) == true
    }
    func warm(_ panes: [PaneClickScene.Pane]) { warmed.append(panes.map(\.window)) }
    // A window that lies under another pane's (docs/PEEK-SPLIT.md §4b): the keys without a raise (its window key `keyAfter` later, as a focus), each
    // event delivered as a record (`delivers` false: no records, routed as before), the window's top left.
    var delivers = true
    var up: Set<Int> = [] // pages' windows with their title bars past the screen's line
    func isUp(_ window: Int) -> Bool { up.contains(window) }
    var origins: [Int: CGPoint] = [:]
    var hit: Bool? // what the pointer really goes to at a press, under a window listed over the whole pane (nil: no answer)
    func paneHit(at point: CGPoint, window: Int, own: [Int]) -> Bool? { hit }
    var isFree = true // the keys may go from pane to pane (pane-hover-tests.swift)
    func free(_ panes: [PaneClickScene.Pane], ours: Bool, until: Double) -> Bool { log += ours ? ["with Margin"] : []; return isFree }
    var strange: Set<pid_t> = [] // whose windows are in front of all of these
    func strange(above window: Int, besides: Set<pid_t>) -> Bool { !strange.subtracting(besides).isEmpty }
    func keysOnly(pid: pid_t, window: Int, from: [Int]) -> Bool {
        guard delivers else { return false }
        log.append("keys only \(window)")
        asked = (clock, pid, window)
        clock += 0.0003
        return true
    }
    func deliver(_ event: CGEvent, pid: pid_t, window: Int, origin: CGPoint) -> Bool {
        guard delivers else { return false }
        log.append("deliver \(event.type.rawValue) to \(window) at \(Int(event.location.x - origin.x)),\(Int(event.location.y - origin.y))")
        return true
    }
    func windowBounds(_ window: Int) -> CGRect? { origins[window].map { CGRect(origin: $0, size: CGSize(width: 900, height: 940)) } }
    // A press on Margin's own panel (panel-press-tests.swift): an event made afresh (`PanelEvents.make`, checked made),
    // logged at its point in the panel (top left); `panelDelivers` false: refused.
    var panelDelivers = true
    func deliverToPanel(_ event: CGEvent, pid: pid_t, window: Int, content: CGRect) -> Bool {
        guard panelDelivers, PanelEvents.make(from: event, window: window, content: content) != nil else { return false }
        log.append("panel \(event.type.rawValue) to \(window) at \(Int(event.location.x - content.minX)),\(Int(event.location.y - content.minY))")
        return true
    }
}

nonisolated final class PaneBox<T>: @unchecked Sendable {
    var value: T
    init(_ value: T) { self.value = value }
}

func paneClickTests() {
    paneClickColourTests()
    panelPressTests() // panel-press-tests.swift: a press on Margin's own panel never takes the keyboard (docs/SIDEBAR-PRESS.md)
    paneClickDecisionTests()
    paneClickHoldTests()
    paneClickUnderTests()
    paneClickFrontTests()
    paneClickEngineTests()
}

// A split of two side by side in a 1228×933 page area at 276,41: the left pane (window 10, pid 501) has the keys, the
// right one (window 20) is Safari's too (pid 501) or another app's (pid 502); the divider's 8 pt in the gap is Margin's.
private let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
private let left = CGRect(x: 276, y: 41, width: 610, height: 933), right = CGRect(x: 894, y: 41, width: 610, height: 933)
private let divider = CGRect(x: 886, y: 41, width: 8, height: 933)
private func scene(rightPid: pid_t = 501, focused: Int? = 10, hits: [CGRect] = [divider], captureAll: Bool = false, field: Bool = false) -> PaneClickScene {
    PaneClickScene(panes: [.init(rect: left, pid: 501, window: 10), .init(rect: right, pid: rightPid, window: 20)], focused: focused,
                   slot: Slot(rect: page, radius: 12, hits: hits, captureAll: captureAll, holes: [left, right]), marginWindows: [5, 6], fieldHasKeys: field)
}
private let inRight = CGPoint(x: 1200, y: 500), inLeft = CGPoint(x: 500, y: 500)

private func paneClickDecisionTests() {
    // (Overlays at the assistive-technology level and above let the pointer through: never a cover. The real Mac,
    // 2026-11-21: a keep-awake app's full-screen windows at layer 2147483628 had every held press let go.)
    check("pane click: a window at an overlay's level (assistive tech and above: 1500, shielding 2147483628, cursor 2147483630) is never a cover; a menu (101), a sheet (3), the Dock (20) or a system dialog (1000) is",
          PaneClick.overlay(layer: 2147483628) && PaneClick.overlay(layer: 2147483630) && PaneClick.overlay(layer: Int(CGWindowLevelForKey(.assistiveTechHighWindow)))
          && !PaneClick.overlay(layer: 101) && !PaneClick.overlay(layer: 3) && !PaneClick.overlay(layer: 20) && !PaneClick.overlay(layer: 1000) && !PaneClick.overlay(layer: 0),
          "overlay from \(PaneClick.overlayLayer)")
    var coverAsks = 0
    func decide(_ p: CGPoint, _ s: PaneClickScene?, flags: CGEventFlags = [], buttons: Bool = false, focused: Int?? = nil, cover: PaneClickCover? = nil) -> PaneClick.Decision {
        PaneClick.decide(p, flags: flags, otherButtons: buttons, scene: s, focused: focused ?? s?.focused) { _ in coverAsks += 1; return cover }
    }
    let rightPane = PaneClickScene.Pane(rect: right, pid: 501, window: 20)
    check("pane click: a press in the pane without the keys: held, its window made key (the one under the point, its app's pid)", decide(inRight, scene()) == .hold(rightPane))
    coverAsks = 0
    check("pane click: …in the pane with the keys: passes (it has them), nothing read", decide(inLeft, scene()) == .pass(.focused) && coverAsks == 0)
    check("pane click: …another app's pane: held with that app's pid", decide(inRight, scene(rightPid: 502)) == .hold(.init(rect: right, pid: 502, window: 20)))
    check("pane click: Shift+click and ⌥-click in the other pane: held (Shift+click's Preview takes one click now)",
          decide(inRight, scene(), flags: .maskShift) == .hold(rightPane) && decide(inRight, scene(), flags: .maskAlternate) == .hold(rightPane))
    check("pane click: ⌘-click and ⌃-click: pass as before (Safari takes them in a window without the keys already)",
          decide(inRight, scene(), flags: .maskCommand) == .pass(.modifier) && decide(inRight, scene(), flags: [.maskControl, .maskShift]) == .pass(.modifier))
    check("pane click: another button held (a right drag, a chord): passes", decide(inRight, scene(), buttons: true) == .pass(.button))
    check("pane click: a field of Margin's has the keys (the palette): passes as before", decide(inRight, scene(field: true)) == .pass(.field))
    check("pane click: on the divider (Margin's hit in the gap), its drag included: Margin's, passes", decide(CGPoint(x: 890, y: 500), scene()) == .pass(.margin))
    check("pane click: on a hit of Margin's over a pane (a menu, the card's bar, a notice): passes",
          decide(inRight, scene(hits: [divider, CGRect(x: 1100, y: 400, width: 300, height: 200)])) == .pass(.margin))
    check("pane click: the sidebar, the frame outside the page area: passes", decide(CGPoint(x: 100, y: 500), scene()) == .pass(.margin) && decide(CGPoint(x: 1200, y: 20), scene()) == .pass(.margin))
    check("pane click: the palette or a menu over the whole window (captureAll): passes", decide(inRight, scene(captureAll: true)) == .pass(.margin))
    check("pane click: a rounded corner of the page card outside it: passes", decide(CGPoint(x: 1503, y: 973), scene()) == .pass(.margin))
    // (Stacked: the 52 pt band above the lower pane isn't a hole.)
    let top = CGRect(x: 276, y: 41, width: 1228, height: 430), bottom = CGRect(x: 276, y: 531, width: 1228, height: 443)
    let stacked = PaneClickScene(panes: [.init(rect: top, pid: 501, window: 10), .init(rect: bottom, pid: 501, window: 20)], focused: 10,
                                 slot: Slot(rect: page, radius: 0, hits: [], holes: [top, bottom]), marginWindows: [5])
    check("pane click: stacked: the band between the panes passes (Margin's), the lower pane held",
          decide(CGPoint(x: 700, y: 500), stacked) == .pass(.margin) && decide(CGPoint(x: 700, y: 700), stacked) == .hold(.init(rect: bottom, pid: 501, window: 20)))
    check("pane click: no split up (no scene, no panes): passes", decide(inRight, nil) == .pass(.noPanes) && decide(inRight, PaneClickScene()) == .pass(.noPanes))
    check("pane click: the tap's own word ahead of Margin's (the window it just gave the keys): that pane passes, the other is held",
          decide(inRight, scene(), focused: .some(20)) == .pass(.focused) && decide(inLeft, scene(), focused: .some(20)) == .hold(.init(rect: left, pid: 501, window: 10)))
    check("pane click: nothing known to have the keys: a pane press is held (its window's read says)", decide(inLeft, scene(focused: nil)) == .hold(.init(rect: left, pid: 501, window: 10)))
    var noPid = scene()
    noPid.panes[1].pid = 0
    check("pane click: a pane whose app isn't known: passes", decide(inRight, noPid) == .pass(.margin))
    // Another window over the pane at the point (a menu or popup of any app, a sheet, the Dock, a banner): as before.
    coverAsks = 0
    let menu = PaneClickCover(window: 77, pid: 501, layer: 101)
    check("pane click: a menu or popup over the other pane at the point: passes as before (asked only for a press it would hold)",
          decide(inRight, scene(), cover: menu) == .covered(rightPane, menu) && coverAsks == 1)
    _ = decide(inLeft, scene(), cover: menu)
    _ = decide(CGPoint(x: 890, y: 500), scene(), cover: menu)
    _ = decide(inRight, scene(), flags: .maskCommand, cover: menu)
    check("pane click: …never read for a press that passes anyway (the focused pane, Margin's UI, ⌘)", coverAsks == 1)

    // A card open over the split (docs/PEEK-SPLIT.md §2): only the card's page counts; the dim around it is Margin's.
    let card = CGRect(x: 500, y: 150, width: 800, height: 700)
    let withCard = PaneClickScene(panes: [.init(rect: left, pid: 501, window: 10), .init(rect: right, pid: 501, window: 20), .init(rect: card, pid: 501, window: 30, card: true)],
                                  focused: 10, slot: Slot(rect: page, radius: 12, hits: [CGRect(x: 500, y: 110, width: 800, height: 40)], holes: [card]), marginWindows: [5])
    check("pane click: a card open: a press in its page with main's keys: held (the card's window)", decide(CGPoint(x: 900, y: 500), withCard) == .hold(.init(rect: card, pid: 501, window: 30, card: true)))
    check("pane click: …the dim around it (Margin's, it closes the card) and the card's bar: pass",
          decide(CGPoint(x: 300, y: 500), withCard) == .pass(.margin) && decide(CGPoint(x: 1400, y: 900), withCard) == .pass(.margin) && decide(CGPoint(x: 900, y: 120), withCard) == .pass(.margin))
    var cardOnly = withCard
    cardOnly.slot?.holes = nil
    check("pane click: …only the card's page counts even if a pane's rect is listed under it", decide(CGPoint(x: 300, y: 500), cardOnly) == .pass(.margin))
    var cardFocused = withCard
    cardFocused.focused = 30
    check("pane click: …the card with the keys: passes", decide(CGPoint(x: 900, y: 500), cardFocused) == .pass(.focused))
}

// A pane whose window lies partly under the one beside it (`Pane.under`): macOS raises a window at any press it routes to it, so
// each press there is given to that window as its own record, with its drags and its release, and not passed on.
private func paneClickUnderTests() {
    func event(_ t: CGEventType, _ p: CGPoint, number: Int = 0) -> CGEvent {
        let right = [CGEventType.rightMouseDown, .rightMouseUp, .rightMouseDragged].contains(t)
        let e = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: right ? .right : .left)!
        e.setIntegerValueField(.mouseEventNumber, value: Int64(number))
        return e
    }
    func rig(focused: Int = 10, field: Bool = false) -> (PaneClickCore, FakePaneFocus, PaneBox<[PaneClickResult]>, PaneBox<[CGPoint]>) {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([]), gave = PaneBox<[CGPoint]>([])
        f.origins = [20: CGPoint(x: 604, y: 37)]
        let c = PaneClickCore(focuser: f, report: { r in said.value.append(r) })
        c.gave = { p, _ in gave.value.append(p) }
        c.buttonHeld = { _ in true }
        var s = scene(rightPid: 502, focused: focused, field: field)
        s.panes[1].under = true
        c.update(s)
        return (c, f, said, gave)
    }
    do {
        let (c, f, said, gave) = rig()
        let taken = [c.event(.leftMouseDown, event(.leftMouseDown, inRight, number: 5)), c.event(.leftMouseDragged, event(.leftMouseDragged, inLeft)), c.event(.leftMouseUp, event(.leftMouseUp, inLeft))]
        check("pane click under: a press there: its window has the keys with nothing raised, then the press, its drags and its release, each at its place in that window; none passed on",
              taken == [true, true, true] && f.log == ["keys only 20", "deliver 1 to 20 at 596,463", "deliver 6 to 20 at -104,463", "deliver 2 to 20 at -104,463"], "\(taken) \(f.log)")
        check("pane click under: ...said once to Margin, which never hears it otherwise, and claimed",
              said.value.map(\.outcome) == [.delivered(already: false)] && said.value.first?.crossApp == true && gave.value == [inRight] && c.claimed(number: 5, at: .zero), "\(said.value) \(gave.value)")
        f.log = []
        _ = c.event(.leftMouseDown, event(.leftMouseDown, inRight, number: 6))
        _ = c.event(.leftMouseUp, event(.leftMouseUp, inRight))
        check("pane click under: the next one: its keys are there, no word of it", f.log == ["deliver 1 to 20 at 596,463", "deliver 2 to 20 at 596,463"] && said.value.count == 1 && gave.value.count == 2, "\(f.log)")
        f.log = []
        let menu = [c.event(.rightMouseDown, event(.rightMouseDown, inRight)), c.event(.rightMouseUp, event(.rightMouseUp, inRight))]
        check("pane click under: a right click too", menu == [true, true] && f.log == ["deliver 3 to 20 at 596,463", "deliver 4 to 20 at 596,463"], "\(f.log)")
        f.log = []
        check("pane click under: a release after it's over goes on as it came", !c.event(.leftMouseUp, event(.leftMouseUp, inRight)) && f.log.isEmpty, "\(f.log)")
    }
    // The pane beside it as before; a menu over it there; the palette open; no records.
    do {
        let (c, f, _, gave) = rig(focused: 20)
        check("pane click under: a press in the pane beside it, which lies over it: held and passed on as any",
              !c.event(.leftMouseDown, event(.leftMouseDown, inLeft)) && f.log == [] && gave.value.isEmpty || f.log == ["focus 10"], "\(f.log)")
        let (c2, f2, said2, _) = rig()
        f2.cover = PaneClickCover(window: 77, pid: 502, layer: 101)
        check("pane click under: a menu over it at the point: that one's, passed on", !c2.event(.leftMouseDown, event(.leftMouseDown, inRight)) && !f2.log.contains { $0.hasPrefix("deliver") } && said2.value.count == 1, "\(f2.log)")
        let (c3, f3, _, _) = rig(field: true)
        check("pane click under: a field of Margin's with the keys: passed on, its panel closes by it", !c3.event(.leftMouseDown, event(.leftMouseDown, inRight)) && f3.log.isEmpty, "\(f3.log)")
        let (c4, f4, _, gave4) = rig()
        f4.delivers = false
        check("pane click under: the records not there: passed on", !c4.event(.leftMouseDown, event(.leftMouseDown, inRight)) && gave4.value.isEmpty && !f4.log.contains { $0.hasPrefix("deliver") }, "\(f4.log)")
    }
    // Another app's window in front of them: all of the split up first, that pane's keys with it, then the press. Not so in time:
    // its keys as ever. Its keys there already, or only the split's own apps' windows in front: nothing is waited for.
    for (label, whose, focused, comes, wants) in [
        ("up first, with its keys", 777, 10, 0.12, ["up 20", "deliver 1 to 20 at 596,463"]),
        ("up, its keys not with it", 777, 10, -0.12, ["up 20", "keys only 20", "deliver 1 to 20 at 596,463"]),
        ("not up in time", 777, 10, 9, ["up 20", "keys only 20", "deliver 1 to 20 at 596,463"]),
        ("the keys there already", 777, 20, 0.12, ["deliver 1 to 20 at 596,463"]),
        ("only a window of the split's own", 501, 10, 0.12, ["keys only 20", "deliver 1 to 20 at 596,463"]),
    ] as [(String, pid_t, Int, Double, [String])] {
        let (c, f, said, _) = rig(focused: focused)
        if focused == 20 { (f.front, f.focusedOf) = (502, [502: 20]) }
        f.strange = [whose]
        c.comesUp = { window, done in
            f.log.append("up \(window)")
            guard abs(comes) < 1 else { return }
            f.clock += abs(comes)
            if comes > 0 { (f.front, f.focusedOf[502]) = (502, window) }
            done()
        }
        let t0 = f.clock, taken = c.event(.leftMouseDown, event(.leftMouseDown, inRight, number: 7)), took = f.clock - t0
        check("pane click under: another app's window in front: \(label)", taken && f.log == wants && took < (abs(comes) < 1 ? 0.15 : 0.45), "\(f.log) in \(took)")
        check("pane click under: ...\(label): said as any", said.value.map(\.outcome) == [.delivered(already: focused == 20)] || focused == 20 && said.value.isEmpty, "\(said.value)")
    }
}

private func paneClickHoldTests() {
    // ---- Margin's base (5) behind the panes: by a window no press moves, where there's one between ----
    func at(_ list: [Int], last: Int) -> String { MarginWindowController.behind(list, base: 5, last: last).map { "\($0.over ? "over" : "under") \($0.window)" } ?? "there" }
    check("pane click base: right behind the panes: left; another app's windows between: over the first of them, never said by a pane",
          at([10, 20, 5, 77], last: 20) == "there" && at([10, 20, 77, 78, 5], last: 20) == "over 77")
    check("pane click base: over a pane, or not listed: under the last pane", at([10, 5, 20], last: 20) == "under 20" && at([10, 20], last: 20) == "under 20")
    func core(_ f: FakePaneFocus, _ said: PaneBox<[PaneClickResult]>) -> PaneClickCore {
        let c = PaneClickCore(focuser: f, report: { r in said.value.append(r) })
        c.update(scene())
        return c
    }
    func press(_ p: CGPoint, number: Int = 0, flags: CGEventFlags = []) -> PaneClickCore.Press { .init(point: p, flags: flags, number: number, otherButtons: false) }

    // ---- within one app (Safari and Safari): its window made its app's main one, no front app asked ----
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        let c = core(f, said)
        let t0 = f.clock
        let r = c.pressed(press(inRight, number: 41))
        check("pane click hold: in one app: its window made key (no front app asked), the press let go once it is, in about the time it took",
              f.log == ["focus 20"] && r?.outcome == .delivered(already: false) && r?.crossApp == false && r?.window == 20 && (r?.ms ?? 0) >= 6 && (r?.ms ?? 99) < 9
              && f.clock - t0 < 0.01 && said.value == [r!], "\(f.log) \(String(describing: r))")
        check("pane click hold: …its press claimed (the monitor's own path leaves it) once, by its event number", c.claimed(number: 41, at: .zero) && !c.claimed(number: 41, at: inRight))
        check("pane click hold: …a press it didn't hold isn't claimed", !c.claimed(number: 42, at: inRight))
    }
    // ---- across apps (Notes had the keys): its app made the front app too ----
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        f.front = 502
        f.focusedOf = [502: 99, 501: 10]
        let c = core(f, said)
        c.update(scene(rightPid: 501, focused: 99))
        let r = c.pressed(press(inRight))
        check("pane click hold: across apps: its app made the front app, its window made key, then let go", f.log == ["focus 20 frontmost"] && r?.outcome == .delivered(already: false) && r?.crossApp == true,
              "\(f.log) \(String(describing: r))")
    }
    // ---- its title bar out of its page (PageLift): made its app's main one it would come down under the press, so the keys alone ----
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        f.up = [20]
        let c = core(f, said), r = c.pressed(press(inRight))
        check("pane click hold: a page whose title bar is out of view: the keys with nothing raised, then let go", f.log == ["keys only 20"] && r?.outcome == .delivered(already: false), "\(f.log) \(String(describing: r))")
    }
    do { // (no records here: as ever, and put back up by the engine)
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        (f.up, f.delivers) = ([20], false)
        let c = core(f, said), r = c.pressed(press(inRight))
        check("pane click hold: ...with no way to: made the main one as ever", f.log == ["focus 20"] && r?.outcome == .delivered(already: false), "\(f.log) \(String(describing: r))")
    }
    // ---- key already (Margin's word behind): let go at once, nothing asked ----
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        f.focusedOf = [501: 20]
        let c = core(f, said)
        let r = c.pressed(press(inRight, number: 7))
        check("pane click hold: its window key already: let go at once, nothing asked, Margin told (its word was behind)",
              f.log.isEmpty && r?.outcome == .delivered(already: true) && f.keyReads == 1 && (r?.ms ?? 99) < 1 && c.claimed(number: 7, at: .zero), "\(f.log) \(String(describing: r))")
    }
    // ---- never key: the cap, then as before ----
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        f.keyAfter = nil
        let c = core(f, said)
        let t0 = f.clock
        let r = c.pressed(press(inRight, number: 9))
        let held = f.clock - t0
        check("pane click hold: not key within the cap (120 ms): let go as before, said, not claimed (the monitor's press focuses it the usual way)",
              r?.outcome == .notKey && held >= 0.12 && held < 0.122 && !c.claimed(number: 9, at: inRight) && said.value.count == 1 && f.log == ["focus 20"], "\(held) \(String(describing: r))")
        check("pane click hold: …the key read every 1 ms meanwhile (about 120 reads, never a busy loop)", f.keyReads > 80 && f.keyReads < 130, "\(f.keyReads)")
    }
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        f.unread = true
        let c = core(f, said)
        let r = c.pressed(press(inRight))
        check("pane click hold: Accessibility unreadable (its app busy): its app asked to the front too, then the cap, as before",
              f.log == ["focus 20 frontmost"] && r?.outcome == .notKey, "\(f.log) \(String(describing: r))")
    }
    // ---- covered, passes ----
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        f.cover = PaneClickCover(window: 77, pid: 501, layer: 101)
        let c = core(f, said)
        let r = c.pressed(press(inRight, number: 3))
        check("pane click hold: a menu over the pane at the point: let go at once, nothing asked, said (its window, pid, layer), not claimed",
              r?.outcome == .covered(PaneClickCover(window: 77, pid: 501, layer: 101)) && f.log.isEmpty && f.keyReads == 0 && !c.claimed(number: 3, at: inRight) && said.value.count == 1)
        f.cover = PaneClickCover(window: 6, pid: 1, layer: 0)
        check("pane click hold: …Margin's own windows over the panes never count as a cover", c.pressed(press(inRight))?.outcome == .delivered(already: false))
    }
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        let c = core(f, said)
        let none = [c.pressed(press(inLeft)), c.pressed(press(CGPoint(x: 890, y: 500))), c.pressed(press(inRight, flags: .maskCommand)), c.pressed(press(CGPoint(x: 100, y: 100)))]
        check("pane click hold: the focused pane, the divider, ⌘, the sidebar: let go untouched, nothing read, nothing said",
              none.allSatisfy { $0 == nil } && f.keyReads == 0 && f.coverAsks == 0 && f.log.isEmpty && said.value.isEmpty)
        c.update(nil)
        check("pane click hold: no split up any more (nil): every press passes", c.pressed(press(inRight)) == nil && f.log.isEmpty)
    }

    // ---- the pipe: events as the window server hands them through the tap (only presses reach it, each held in place) ----
    enum Event { case down(CGPoint, Int), drag(CGPoint), up(CGPoint) }
    func pipe(_ c: PaneClickCore, _ f: FakePaneFocus, _ events: [Event]) {
        for (i, e) in events.enumerated() {
            switch e {
            case .down(let p, let n): c.pressed(press(p, number: n)); f.log.append("down \(i)")
            case .drag: f.clock += 0.008; f.log.append("drag \(i)")
            case .up: f.clock += 0.008; f.log.append("up \(i)")
            }
        }
    }
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        let c = core(f, said)
        pipe(c, f, [.down(inRight, 11), .up(inRight), .down(inRight, 12), .up(inRight)])
        check("pane click pipe: a double-click in the other pane: its window key before the first press goes on, the second press straight through (no second focus), every event once and in order",
              f.log == ["focus 20", "down 0", "up 1", "down 2", "up 3"] && said.value.count == 1 && c.claimed(number: 11, at: .zero) && !c.claimed(number: 12, at: .zero), "\(f.log)")
    }
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        let c = core(f, said)
        pipe(c, f, [.down(inRight, 1), .drag(CGPoint(x: 1210, y: 510)), .drag(CGPoint(x: 1300, y: 600)), .drag(CGPoint(x: 1400, y: 700)), .up(CGPoint(x: 1400, y: 700))])
        check("pane click pipe: a drag from the other pane (text selection): held at its press only, every drag and the release after it, in order",
              f.log == ["focus 20", "down 0", "drag 1", "drag 2", "drag 3", "up 4"], "\(f.log)")
    }
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        let c = core(f, said)
        pipe(c, f, [.down(inRight, 1), .up(inRight)])
        // (Margin's word still the old one, a hole's change published before its bookkeeping: the window given the keys still counts.)
        c.update(scene(focused: 10))
        pipe(c, f, [.down(inRight, 2), .up(inRight)])
        check("pane click pipe: a scene published before Margin's word caught up: the window just given the keys still has them (no second focus)", f.log.filter { $0.hasPrefix("focus") } == ["focus 20"], "\(f.log)")
        c.update(scene(focused: 20))
        pipe(c, f, [.down(inLeft, 3), .up(inLeft)])
        check("pane click pipe: Margin's word caught up, then a click back in the first pane: that one held and made key", f.log.filter { $0.hasPrefix("focus") } == ["focus 20", "focus 10"], "\(f.log)")
        f.clock += 3
        c.update(scene(focused: 20))
        f.focusedOf[501] = 10
        pipe(c, f, [.down(inLeft, 4)])
        check("pane click pipe: …its own word only for 2 s: after that Margin's again", f.log.filter { $0.hasPrefix("focus") } == ["focus 20", "focus 10"] && said.value.last?.outcome == .delivered(already: true), "\(f.log)")
    }
    // ---- the claims: by number, by point when there's none, gone after a second ----
    do {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        let c = core(f, said)
        c.pressed(press(inRight, number: 0))
        check("pane click claims: a press with no event number matched by its point (within 4 pt), once", !c.claimed(number: 0, at: CGPoint(x: 1210, y: 500)) && c.claimed(number: 0, at: CGPoint(x: 1202, y: 502)) && !c.claimed(number: 0, at: inRight))
        c.update(scene(focused: 10))
        f.clock += 3
        c.pressed(press(inRight, number: 5))
        f.clock += 1.5
        check("pane click claims: one never heard by the monitor forgotten after a second", !c.claimed(number: 5, at: inRight))
    }
    // ---- the panes' elements looked up ahead as the panes change, not for a focus change ----
    do {
        let f = FakePaneFocus()
        let c = PaneClickCore(focuser: f, report: { _ in })
        c.update(scene())
        c.update(scene(focused: 20))
        c.update(nil)
        check("pane click: the panes' windows warmed as they change (not at a focus change), dropped with the split", f.warmed == [[10, 20], []], "\(f.warmed)")
    }
    let buttons: [CGEventType] = [.leftMouseDown, .leftMouseUp, .leftMouseDragged, .rightMouseDown, .rightMouseUp, .rightMouseDragged, .otherMouseDown, .otherMouseUp, .otherMouseDragged]
    let never: [CGEventType] = [.mouseMoved, .scrollWheel, .keyDown, .keyUp, .flagsChanged]
    check("pane click tap: its mask is every button's presses, drags and releases (a cut pane's press goes on as records); moves, scrolls and keys never reach it",
          buttons.allSatisfy { PaneClickTap.mask & (CGEventMask(1) << CGEventMask($0.rawValue)) != 0 } && never.allSatisfy { PaneClickTap.mask & (CGEventMask(1) << CGEventMask($0.rawValue)) == 0 })
    // (The monitor's press is matched by its event number: AppKit's eventNumber is the event's mouseEventNumber. Made
    // here, never posted.)
    if let cg = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: CGPoint(x: 10, y: 10), mouseButton: .left) {
        cg.setIntegerValueField(.mouseEventNumber, value: 4321)
        check("pane click claims: a press's AppKit event number is its mouseEventNumber (how the monitor's press is matched)", NSEvent(cgEvent: cg)?.eventNumber == 4321,
              "\(String(describing: NSEvent(cgEvent: cg)?.eventNumber))")
    } else { check("pane click claims: (a press event made)", false) }
    // What a press that passes costs the tap (the common case: a click in the focused pane, on Margin's own UI).
    do {
        let f = FakePaneFocus()
        let c = PaneClickCore(focuser: f, report: { _ in })
        c.update(scene())
        let n = 200_000
        let t0 = Date()
        for i in 0..<n { _ = c.pressed(press(i % 2 == 0 ? inLeft : CGPoint(x: 890, y: 500))) }
        let us = Date().timeIntervalSince(t0) / Double(n) * 1e6
        print("  (pane click: a press that passes (the focused pane, the divider) costs \(String(format: "%.2f", us)) µs in the tap's decision on the stand-in, \(n) presses; nothing read, nothing said)")
        check("pane click: a press that passes reads nothing and asks nothing", f.keyReads == 0 && f.coverAsks == 0, "\(f.keyReads) key reads, \(f.coverAsks) cover asks")
        motion("pane click: a press that passes costs the tap's decision under 20 µs (the stand-in)", us < 20, "\(us)")
    }
}

// The engine's side of a press the tap focused: Margin's word follows (the one shown, the holes' focus), nothing fronted.
// What the window server says of the front app counts, beside Accessibility's word: a press on that app's own pane has its
// keys already, one on another app's makes it the front one.
private func paneClickFrontTests() {
    func press(_ p: CGPoint, number: Int = 0) -> PaneClickCore.Press { .init(point: p, flags: [], number: number, otherButtons: false) }
    func focuser(server: pid_t?, front: pid_t, active: Set<pid_t>) -> FakePaneFocus {
        let f = FakePaneFocus()
        f.front = front
        f.serverFront = server
        f.axActive = active
        f.focusedOf = [501: 10, 502: 20]
        return f
    }
    // ---- the front app's own pane: still the fast path ----
    do {
        let f = focuser(server: 502, front: 502, active: [501]), said = PaneBox<[PaneClickResult]>([])
        let c = PaneClickCore(focuser: f, report: { said.value.append($0) })
        c.update(scene(rightPid: 502, focused: 10))
        let r = c.pressed(press(inRight))
        check("pane click: a press on the front app's own pane (Margin's word behind): key already for both Accessibility and the window server, nothing asked",
              f.log.isEmpty && r?.outcome == .delivered(already: true), "\(f.log) \(String(describing: r))")
    }
    // ---- across apps: AXFrontmost ----
    do {
        let f = focuser(server: 501, front: 501, active: []), said = PaneBox<[PaneClickResult]>([])
        let c = PaneClickCore(focuser: f, report: { said.value.append($0) })
        c.update(scene(rightPid: 502, focused: 10))
        let r = c.pressed(press(inRight))
        check("pane click: across apps: the other one made the front one by Accessibility",
              f.log == ["focus 20 frontmost"] && r?.outcome == .delivered(already: false) && f.serverFront == 502, "\(f.log) \(String(describing: r))")
    }
    // ---- a press at no finite point (a make-key record's) ----
    check("pane click: a press at no finite point (a make-key record's, never a person's) passes",
          PaneClick.decide(CGPoint(x: CGFloat.nan, y: CGFloat.nan), flags: [], otherButtons: false, scene: scene(rightPid: 502), focused: 10) { _ in nil } == .pass(.margin))
}

private func paneClickEngineTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-pane-click-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let placement = HostPlacement(page: page, area: FakeHostWorld.display)
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    let w = FakeHostWorld()
    let e = HostEngine(system: w, marker: folder.appendingPathComponent(HostMarker.fileName), pid: 1)
    var told: [[HostShownWindow]] = []
    e.hostedWindows = { told.append($0) }
    _ = hostRun { await e.open(app: textEdit, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    _ = hostRun { await e.setLayout(main: textEdit, mainRect: left, extras: [HostExtra(target: notes, role: .pane, rect: right)], focused: textEdit.id, in: placement,
                                    marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    let n = e.hosts[notes.id]?.window ?? 0
    check("pane click engine: (a split of TextEdit and Notes, TextEdit focused)", e.shown == textEdit.id && e.visible.count == 2 && n > 0)
    var mark = w.calls.count
    let done = hostRun { await e.focus(notes.id, fronted: true) } ?? false
    let calls = Array(w.calls.dropFirst(mark))
    check("pane click engine: a press the tap focused: Notes the one shown from now, nothing fronted (no app made the front one, no window raised)",
          done && e.shown == notes.id && !calls.contains { $0.hasPrefix("activate") || $0.hasPrefix("frontmost") }, "\(calls)")
    check("pane click engine: …Margin's window told Notes' window has the focus (its holes, its order above it)", told.last?.first { $0.window == n }?.focused == true, "\(String(describing: told.last))")
    w.personClicks(n) // (that press, as the tap let it through: Notes in front, with the keys)
    mark = w.calls.count
    _ = hostRun { await e.focus(textEdit.id) }
    let first = e.hosts[textEdit.id]?.window ?? 0
    check("pane click engine: a press the usual way (the tap off, or its focus not in time): that one's app made the front one, its window raised, by the engine",
          w.calls.dropFirst(mark).contains { $0.hasPrefix("front ") } && w.calls.dropFirst(mark).contains("raise \(first)") && w.order().first { $0 == first || $0 == n } == first && e.shown == textEdit.id,
          "\(w.calls.dropFirst(mark))")
}

private func paneClickColourTests() {
    // The colour round it: the page's four parts and its rim, nothing over its middle, all from three of its corners.
    let win = CGRect(x: 100, y: 50, width: 230, height: 408), size = CGSize(width: 800, height: 600), page = CGRect(origin: .zero, size: size)
    let plan = AppColorFill.around(win, in: size) ?? .init(spots: [], parts: [])
    func isDrawn(_ p: CGPoint) -> Bool { plan.parts.contains { $0.contains(p) } }
    let around = stride(from: 1.0, to: 800, by: 13).flatMap { x in stride(from: 1.0, to: 600, by: 13).map { CGPoint(x: x, y: $0) } }.filter { !win.insetBy(dx: 4, dy: 4).contains($0) }
    check("windowed app: its colour covers the page round it and its rim; never its middle",
          plan.parts.count == 4 && around.allSatisfy(isDrawn) && !isDrawn(CGPoint(x: win.midX, y: win.midY)) && !isDrawn(CGPoint(x: win.minX + 20, y: win.midY)) && plan.parts.allSatisfy { page.contains($0) }, "\(plan)")
    check("windowed app: read by three corners, two of them on the right, past its rim, its corners' curve and a scroll bar",
          plan.spots.count == 3 && plan.spots.filter { $0.minX > win.midX }.count == 2 && plan.spots.allSatisfy { win.insetBy(dx: 18, dy: 5).contains($0) && $0.width == 0.5 && $0.height == 0.5 }, "\(plan.spots)")
    // (Calculator closing its history, read two steps of 49 pt late: at most one of the three is off it.)
    let late = CGRect(x: 100, y: 50, width: 352, height: 408)
    check("windowed app: read a little late as it shrinks: two of the three still on it",
          AppColorFill.around(CGRect(x: 100, y: 50, width: 450, height: 408), in: size).map { $0.spots.filter { !late.contains($0) }.count } == 1)
    check("windowed app: while its app sizes it, neither of the two on the right at its edge: both still on it two steps late",
          AppColorFill.around(CGRect(x: 100, y: 50, width: 450, height: 408), in: size, sizing: true).map { p in p.spots.allSatisfy { late.contains($0) } && p.spots.count == 3 } == true)
    check("windowed app: one that fills its page but for a strip below: only that strip and its rim drawn",
          AppColorFill.around(CGRect(x: 0, y: 83, width: 1392, height: 942), in: CGSize(width: 1392, height: 1025)).map { $0.parts.reduce(0) { $0 + $1.width * $1.height } < 0.15 * 1392 * 1025 } == true)
    // (A preview's card over some of it.)
    func clear(_ over: CGRect) -> [CGPoint]? { AppColorFill.around(win, in: size, but: over).map { $0.spots.map { CGPoint(x: $0.midX, y: $0.midY) } } }
    let low = CGRect(x: 60, y: 0, width: 600, height: 300), most = CGRect(x: 60, y: 90, width: 600, height: 500)
    check("windowed app: a preview's card over some of it: read where it's seen, the same parts drawn",
          [low, most].allSatisfy { o in clear(o)?.count == 3 && clear(o)?.allSatisfy { win.contains($0) && !o.insetBy(dx: -7, dy: -7).contains($0) } == true }
              && AppColorFill.around(win, in: size, but: low)?.parts == plan.parts, "\(String(describing: clear(low))) \(String(describing: clear(most)))")
    check("windowed app: ...as ever with the card clear of its spots, and none with all of it under the card",
          AppColorFill.around(win, in: size, but: CGRect(x: 500, y: 0, width: 200, height: 600)) == plan && clear(page) == nil)
    check("windowed app: too small a window: none", AppColorFill.around(CGRect(x: 0, y: 0, width: 30, height: 30), in: size) == nil)
    // Its buttons: each filled from the lines right round it, never from a button.
    let lights = [19.0, 42, 65].map { CGRect(x: $0, y: 19, width: 14, height: 14) }
    if let part = AppColorPatch.part(lights) {
        let own = lights.map { $0.offsetBy(dx: -part.minX, dy: -part.minY) }, box = CGRect(origin: .zero, size: part.size).insetBy(dx: AppColorSheet.margin, dy: AppColorSheet.margin)
        let sides = AppColorPatch.Side.allCases.map { AppColorPatch.cells(own, $0) }
        check("windowed app: its buttons painted out from what lies right round each, read clear of every button and of the layer's edge",
              sides.allSatisfy { cells in cells.count == 6 && cells.allSatisfy { c in box.contains(c.from) && !own.contains { $0.insetBy(dx: -1, dy: -1).intersects(c.from) } } } &&
              sides.allSatisfy { cells in own.allSatisfy { b in cells.contains { $0.to == b.insetBy(dx: -1.5, dy: -1.5) } } }, "\(sides)")
    }
    // On the move up or down, three heights: each row from its own, right of them all, or left where that's another's.
    let heights = [0.0, 40, 90].flatMap { y in lights.map { $0.offsetBy(dx: 0, dy: y) } }
    let rows = AppColorPatch.rows(heights), narrow = AppColorPatch.rows(heights, within: CGRect(x: 0, y: 0, width: 80, height: 300))
    check("windowed app: going up or down, its buttons are filled row by row, from beside them",
          rows.count == 2 && rows[0].from.minY == rows[0].to.minY && rows[0].from.height == rows[0].to.height && heights.allSatisfy { rows[0].to.contains($0) && $0.maxX + 1 < rows[0].from.minX } &&
          rows[1].from == rows[1].to && rows[1].to.contains(rows[0].from), "\(rows)")
    check("windowed app: ...from their left where what's right of them isn't its own; else none",
          narrow.count == 2 && heights.allSatisfy { narrow[0].from.maxX < $0.minX - 1 } && AppColorPatch.rows(heights, within: CGRect(x: 18, y: 0, width: 62, height: 300)).isEmpty, "\(narrow)")
    check("windowed app: its title controls: the zoom and full-screen button one, others left out",
          MarginWindowController.titleButtons(lights + [lights[2], CGRect(x: 90, y: 12, width: 60, height: 28), CGRect(x: 400, y: 19, width: 14, height: 14)]) == lights)
    check("windowed app: no colour layer in the tests: the plain fill", AppColorFill() == nil && AppColorPatch.make() == nil)
}
