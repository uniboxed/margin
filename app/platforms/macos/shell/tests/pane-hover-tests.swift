// The pane the pointer comes into has the keys, with no click (PaneHover.swift, PaneClickTap.swift `hovered`), part of
// tests.swift's run: when it's asked for (come into, not on its way through, no button down, no field of Margin's with the
// keys), and what the tap's thread does with it on a stand-in focuser (nothing raised, one word to Margin, a press right after).
import AppKit
import Foundation

private let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
private let left = CGRect(x: 276, y: 77, width: 610, height: 897), right = CGRect(x: 894, y: 77, width: 610, height: 897)
private let divider = CGRect(x: 886, y: 77, width: 8, height: 897), bars = [CGRect(x: 276, y: 41, width: 610, height: 36), CGRect(x: 894, y: 41, width: 610, height: 36)]
private let inRight = CGPoint(x: 1200, y: 500), inLeft = CGPoint(x: 500, y: 500), inSidebar = CGPoint(x: 100, y: 500)
private func scene(focused: Int? = 10, under: Bool = false, field: Bool = false, card: CGRect? = nil) -> PaneClickScene {
    var panes: [PaneClickScene.Pane] = [.init(rect: left, pid: 501, window: 10), .init(rect: right, pid: 502, window: 20)]
    panes[1].under = under
    if let card { panes.append(.init(rect: card, pid: 501, window: 30, card: true)) }
    return PaneClickScene(panes: panes, focused: focused, slot: Slot(rect: page, radius: 12, hits: [divider] + bars, captureAll: false, holes: [left, right]), marginWindows: [5, 6], fieldHasKeys: field)
}

func paneHoverTests() {
    paneHoverAskTests()
    paneHoverKeysTests()
    paneHoverWhoTests()
}

// Who has the keys is asked of the other apps only: Margin's own windows, asked off the main thread, ended it (2026-12-27).
private func paneHoverWhoTests() {
    @Sendable nonisolated func pid(of e: AXUIElement) -> pid_t { var p: pid_t = -7; return AXUIElementGetPid(e, &p) == .success ? p : -7 }
    let made = PaneBox<[pid_t]>([]), its = getpid()
    let done = DispatchSemaphore(value: 0)
    Thread { made.value = [pid(of: axApp(its)), pid(of: axApp(1))]; done.signal() }.start()
    _ = done.wait(timeout: .now() + 5)
    check("accessibility: Margin's own element is made on the main thread alone; off it one of no app, and any other app's as asked", pid(of: axApp(its)) == its && made.value == [-7, 1], "\(made.value)")
    let menu = Int(CGWindowLevelForKey(.popUpMenuWindow)), over = Int(CGWindowLevelForKey(.assistiveTechHighWindow))
    let all: [PaneClick.Over] = [.init(pid: 9, layer: over, alpha: 1), .init(pid: 7, layer: 25, alpha: 1), .init(pid: 5, layer: 25, alpha: 1), .init(pid: 7, layer: 24, alpha: 1), .init(pid: 8, layer: 25, alpha: 0),
                                 .init(pid: 501, layer: 3, alpha: 1), .init(pid: 6, layer: 8, alpha: 1), .init(pid: 4, layer: 0, alpha: 1)]
    check("pane hover: asked whether they have the keys: the other apps with a window over the ordinary ones, each once; never Margin (5), the split's (501), one seen through or one that only lies over",
          PaneClick.mayHaveKeys(all, besides: [5, 501]) == [7, 6], "\(PaneClick.mayHaveKeys(all, besides: [5, 501]))")
    check("pane hover: a menu open, of the split's apps or Margin's; not another app's, nor one seen through",
          PaneClick.menuOpen([.init(pid: 501, layer: menu, alpha: 1)], of: [5, 501]) && !PaneClick.menuOpen([.init(pid: 7, layer: menu, alpha: 1), .init(pid: 501, layer: menu, alpha: 0), .init(pid: 501, layer: 3, alpha: 1)], of: [5, 501]))
}

// The pointer on a clock of its own: moves of 8 ms each, what's waited for run when its time comes.
private final class HoverRig {
    let h = PaneHover()
    var s: PaneClickScene?
    var clock = 10.0, asked: [CGPoint] = [], gives = true
    private var waiting: [(at: Double, then: () -> Void)] = []
    init(_ s: PaneClickScene?) {
        self.s = s
        h.now = { [unowned self] in clock }
        h.after = { [unowned self] s, then in waiting.append((clock + s, then)) }
        h.scene = { [unowned self] in self.s }
        h.ask = { [unowned self] p in
            asked.append(p)
            if gives { self.s?.focused = p.x > 890 ? 20 : 10 }
        }
    }
    func wait(_ seconds: Double) {
        let end = clock + seconds
        while let i = waiting.indices.min(by: { waiting[$0].at < waiting[$1].at }), waiting[i].at <= end {
            let w = waiting.remove(at: i)
            clock = max(clock, w.at)
            w.then()
        }
        clock = end
    }
    func go(_ from: CGPoint, _ to: CGPoint, _ seconds: Double, held: Bool = false) {
        let n = max(1, Int(seconds / 0.008))
        for k in 1...n { let f = CGFloat(k) / CGFloat(n); h.moved(CGPoint(x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f), held: held); wait(0.008) }
    }
}

private func paneHoverAskTests() {
    do {
        let r = HoverRig(scene())
        r.go(inLeft, inRight, 0.3); r.wait(1)
        check("pane hover: come into the other pane and staying: asked for once, where the pointer is", r.asked == [inRight], "\(r.asked)")
        r.go(inRight, CGPoint(x: 1210, y: 520), 0.2); r.wait(1)
        check("pane hover: ...and on in it: not again", r.asked.count == 1, "\(r.asked)")
        r.s?.focused = 10 // (picked with the keys)
        r.go(CGPoint(x: 1210, y: 520), CGPoint(x: 1000, y: 700), 0.4); r.wait(1)
        check("pane hover: the other pane picked with the keys keeps them while the pointer moves about in this one", r.asked.count == 1, "\(r.asked)")
        r.go(CGPoint(x: 1000, y: 700), inSidebar, 0.3); r.go(inSidebar, inRight, 0.6); r.wait(1)
        check("pane hover: ...till it's come into again", r.asked.count == 2 && r.asked.last == inRight, "\(r.asked)")
    }
    do {
        let r = HoverRig(scene(focused: 20))
        r.go(inRight, inSidebar, 0.25); r.wait(1)
        check("pane hover: a pane crossed on the way to the sidebar never has the keys", r.asked.isEmpty, "\(r.asked)")
        r.go(inSidebar, inLeft, 0.25); r.wait(0.02)
        let early = r.asked.count
        r.wait(0.15)
        check("pane hover: ...the pane it comes to rest in has them within 0.15 s", early == 0 && r.asked == [inLeft], "\(early) \(r.asked)")
    }
    do {
        let r = HoverRig(scene())
        r.go(inLeft, inRight, 0.3, held: true); r.wait(1)
        check("pane hover: a button held (a drag from one pane into the other): nothing", r.asked.isEmpty, "\(r.asked)")
        r.go(inRight, CGPoint(x: inRight.x + 5, y: inRight.y + 5), 0.05); r.wait(1)
        check("pane hover: ...nor as it's let go", r.asked.isEmpty, "\(r.asked)")
        r.go(inRight, CGPoint(x: inRight.x + 40, y: inRight.y), 0.1); r.wait(1)
        check("pane hover: ...but once the pointer goes on from there", r.asked.count == 1, "\(r.asked)")
    }
    do {
        let r = HoverRig(scene(field: true))
        r.go(inLeft, inRight, 0.3); r.wait(1)
        let open = r.asked.count
        r.s?.fieldHasKeys = false
        r.go(inRight, CGPoint(x: inRight.x + 9, y: inRight.y), 0.1); r.wait(1)
        check("pane hover: a field of Margin's with the keys (the palette) keeps them; once it's closed the pane come into meanwhile has them", open == 0 && r.asked.count == 1, "\(open) \(r.asked)")
    }
    do {
        let r = HoverRig(scene())
        r.gives = false // (an app slow to answer, or a menu open)
        r.go(inLeft, inRight, 0.3); r.wait(3)
        check("pane hover: refused, or an app slow to answer: asked twice more by itself, never without end", r.asked.count == 3, "\(r.asked.count)")
        r.gives = true
        r.go(inRight, CGPoint(x: inRight.x + 9, y: inRight.y), 0.1); r.wait(1)
        check("pane hover: ...and again as the pointer moves on", r.asked.count == 4, "\(r.asked.count)")
    }
    do {
        let r = HoverRig(nil)
        r.go(inLeft, inRight, 0.3); r.wait(1)
        check("pane hover: no split: nothing asked for", r.asked.isEmpty)
        let bar = PaneHover.pane(at: CGPoint(x: 1000, y: 55), scene())
        check("pane hover: Margin's own bar over a page counts as that pane, by the page's top under it; the divider and the sidebar as none",
              bar?.window == 20 && bar?.point == CGPoint(x: 1000, y: 78) && PaneHover.pane(at: CGPoint(x: 890, y: 500), scene()) == nil && PaneHover.pane(at: inSidebar, scene()) == nil, "\(String(describing: bar))")
        let over = scene(card: CGRect(x: 600, y: 150, width: 600, height: 700))
        check("pane hover: a card over the split: only the card", PaneHover.pane(at: CGPoint(x: 900, y: 500), over)?.window == 30 && PaneHover.pane(at: CGPoint(x: 300, y: 500), over) == nil)
    }
}

private func paneHoverKeysTests() {
    func rig(_ s: PaneClickScene) -> (PaneClickCore, FakePaneFocus, PaneBox<[PaneClickResult]>) {
        let f = FakePaneFocus(), said = PaneBox<[PaneClickResult]>([])
        f.origins = [20: CGPoint(x: 604, y: 37)]
        let c = PaneClickCore(focuser: f, report: { r in said.value.append(r) })
        c.update(s)
        return (c, f, said)
    }
    for under in [false, true] {
        let (c, f, said) = rig(scene(under: under))
        c.hovered(inRight, ours: false)
        check("pane hover: its window has the keys, nothing raised and nothing pressed\(under ? ", under its neighbour too" : ""); said once, as the pointer's",
              f.log == ["keys only 20"] && f.front == 502 && said.value.count == 1 && said.value.first?.hover == true && said.value.first?.outcome == .delivered(already: false) && said.value.first?.window == 20,
              "\(f.log) \(said.value)")
        f.log = []
        let e = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: inRight, mouseButton: .left)!
        let taken = c.event(.leftMouseDown, e)
        check("pane hover: a press right after\(under ? " there" : ""), before Margin's word: the keys asked for no second time", !f.log.contains { $0.hasPrefix("focus") || $0.hasPrefix("keys") } && taken == under, "\(taken) \(f.log)")
        _ = c.event(.leftMouseUp, CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: inRight, mouseButton: .left)!)
    }
    do {
        let (c, f, said) = rig(scene())
        c.hovered(inRight, ours: true)
        check("pane hover: the keys with Margin: said to what asks for them, which then never asks Margin", f.log == ["with Margin", "keys only 20"] && said.value.count == 1, "\(f.log)")
    }
    do {
        let (c, f, said) = rig(scene())
        f.isFree = false
        c.hovered(inRight, ours: false)
        check("pane hover: a menu open, a button down or the keys in another window: left there, nothing said", f.log.isEmpty && said.value.isEmpty, "\(f.log)")
        f.isFree = true
        c.hovered(inLeft, ours: false); c.hovered(inSidebar, ours: false)
        check("pane hover: the pane with the keys, or Margin's own part: nothing", f.log.isEmpty && said.value.isEmpty, "\(f.log)")
        f.cover = PaneClickCover(window: 99, pid: 900, layer: 0)
        c.hovered(inRight, ours: false)
        check("pane hover: another window over the pane there: nothing", f.log.isEmpty && said.value.isEmpty, "\(f.log) \(said.value)")
        f.cover = nil; f.keyAfter = nil
        c.hovered(inRight, ours: false)
        check("pane hover: an app that doesn't take them in time: said as such, not taken for the one with the keys", said.value.map(\.outcome) == [.notKey] && said.value.first?.hover == true, "\(said.value)")
    }
    do {
        let (c, f, _) = rig(scene())
        f.delivers = false // (the window server's records refused on this macOS)
        c.hovered(inRight, ours: false)
        let (u, g, _) = rig(scene(under: true))
        g.delivers = false
        u.hovered(inRight, ours: false)
        check("pane hover: without the window server's records by Accessibility, but for a pane under its neighbour, which would come over it",
              f.log == ["focus 20 frontmost"] && g.log.isEmpty, "\(f.log) \(g.log)")
    }
}
