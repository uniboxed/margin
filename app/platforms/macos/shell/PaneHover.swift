// The pane of a split the pointer is in has the keys, with no click (decisions/2026-12-27-focus-follows-the-pointer.md).
//
// The pointer is heard already, by `PointerWatch`; nothing more is listened to and nothing is read at a move but the panes'
// rects. A pane has to be come into: a pane picked with the keys keeps them while the pointer lies still, or moves about, in
// another. It has them once the pointer has been in it for two looks (0.1 s) and isn't on its way through, so a pane crossed
// isn't flashed. Then the press tap's thread gives them (PaneClickTap.swift `hovered`): as before a press in it, nothing raised,
// and a press meanwhile waits for it. Refused there (a menu open, a button down, the keys in another window), it's asked again as
// the pointer moves on, and twice by itself (an app slow to answer).

import AppKit

final class PaneHover {
    static let look = 0.05, asksAgain = 0.15, looksBack = 0.4, back = 2
    static let through = 40.0 // points in one look: on its way to somewhere else
    static let slip = 12.0 // after a button is let go: a selection pulled past its pane's edge stays that pane's

    var ask: ((CGPoint) -> Void)?
    var scene: () -> PaneClickScene? = { nil }
    var now: () -> Double = { ProcessInfo.processInfo.systemUptime }
    var after: (Double, @escaping () -> Void) -> Void = { s, then in DispatchQueue.main.asyncAfter(deadline: .now() + s) { MainActor.assumeIsolated(then) } }

    private var pane: Int? // the window of the one it's in
    private var wanted = false // come into, and not seen with the keys since
    private var at = CGPoint.zero, inside = CGPoint.zero, seen = CGPoint.zero
    private var letGo: CGPoint?
    private var looks = 0, looking = false, asked = -Double.infinity, asks = 0

    func moved(_ p: CGPoint, held: Bool) {
        if held { (letGo, pane, wanted) = (p, nil, false); return }
        let scene = scene()
        if scene?.fieldHasKeys == true { return } // (as it was, once that's closed)
        if let from = letGo {
            guard hypot(p.x - from.x, p.y - from.y) > Self.slip else { return }
            letGo = nil
        }
        let its = Self.pane(at: p, scene)
        if its?.window != pane { (pane, wanted, seen, looks, asks) = (its?.window, its != nil, p, 0, 0) }
        guard wanted, let its else { return }
        guard scene?.focused != its.window else { wanted = false; return }
        (at, inside) = (p, its.point)
        guard !looking, now() - asked >= Self.asksAgain else { return }
        lookSoon()
    }

    private func lookSoon() {
        looking = true
        after(Self.look) { [weak self] in
            guard let self else { return }
            looking = false
            guard wanted else { return }
            looks += 1
            let far = hypot(at.x - seen.x, at.y - seen.y) > Self.through
            seen = at
            if looks < 2 || far { return lookSoon() }
            give()
        }
    }

    private func give() {
        asked = now(); asks += 1
        ask?(inside)
        guard asks <= Self.back, let pane else { return }
        after(Self.looksBack) { [weak self, asked] in
            guard let self, wanted, self.pane == pane, self.asked == asked, !looking, let scene = scene(), !scene.fieldHasKeys else { return }
            if scene.focused == pane { wanted = false } else { give() }
        }
    }

    // The pane the pointer is in, and the point of its window that stands for it: where it is, or for Margin's own bar over a page
    // the page's top under it.
    static func pane(at p: CGPoint, _ scene: PaneClickScene?) -> (window: Int, point: CGPoint)? {
        guard let scene, p.x.isFinite, p.y.isFinite else { return nil }
        let panes = scene.panes.contains(where: \.card) ? scene.panes.filter(\.card) : scene.panes
        if PassThrough.pageGets(p, scene.slot) { return panes.last { $0.rect.contains(p) }.map { ($0.window, p) } }
        guard let bar = scene.slot?.hits.last(where: { $0.contains(p) }), bar.height <= 64,
              let its = panes.last(where: { abs($0.rect.minY - bar.maxY) <= 4 && $0.rect.minX - 4 <= bar.minX && bar.maxX <= $0.rect.maxX + 4 }) else { return nil }
        return (its.window, CGPoint(x: min(max(p.x, its.rect.minX + 1), its.rect.maxX - 1), y: its.rect.minY + 1))
    }
}
