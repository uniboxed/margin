// The old theme's picture over Margin's page while a switch to a space with another theme draws the new one under it
// (app/shared/host/overlay.ts `swapTheme`, app/shared/ui/space-switch-motion.ts): the page asks with its `cover`
// message (OverlayWebView.swift's bridge), step by step:
// - `show`: its web view's picture as it is now (WKWebView's own snapshot), put over it, nothing changing on screen.
//   Answered true once it's there (the page draws the new theme only then); false: none (the page does without).
// - `cut` (a box, its corners): the picture cut out there, where the page card is as it moves (the hosted window and
//   the card's frame under it show through); none: not cut.
// - `reveal` (a circle's centre, its radii from and to, a time): the picture gone in a circle growing from there, once
//   what the page drew under it is on screen (WebKit's next presentation update). Answered when the circle has grown.
// - `end`: the picture gone (after the page's next presentation update: what it drew last is on screen first).
// Before 2026-12-08 the page's own view transition was the picture (WebKit's): each one kept its pictures of the window
// for good, ~46 MB a switch at 1512 × 982 (WebKit's ViewTransition never lets go of its captured elements; nothing a
// page does frees them, a garbage collection included), Margin's page at 2.5 GB after a few minutes of switches. This
// one is the app's: let go of when it ends, about 24 MB of Margin.app's own while it's up. A mechanism only: where and
// when, the page's.
import AppKit
import QuartzCore
import WebKit

@MainActor
final class ThemeCover {
    // The box the page says, in its coordinates (top left), with its corners (top left, clockwise).
    struct Box: Equatable {
        var left: CGFloat, top: CGFloat, width: CGFloat, height: CGFloat
        var radii: [CGFloat]
    }

    private weak var webView: WKWebView?
    private var view: CoverView?
    private let holder = CALayer()
    private let picture = CALayer()
    private let circleMask = CAShapeLayer()
    private let cutMask = CAShapeLayer()
    // Each `show` its own number: a step for one that's gone (ended, replaced) does nothing.
    private var number = 0
    private var cap: Timer?
    private var revealDone: ((Bool) -> Void)?
    private let say: (String) -> Void
    private(set) var shows = 0
    var isUp: Bool { view != nil }

    init(say: @escaping (String) -> Void) {
        self.say = say
        for layer in [holder, picture] { layer.actions = ThemeCover.noActions }
        circleMask.fillRule = .evenOdd
        cutMask.fillRule = .evenOdd
        circleMask.actions = ThemeCover.noActions
        cutMask.actions = ThemeCover.noActions
        picture.contentsGravity = .resize
        holder.addSublayer(picture)
    }

    private static let noActions: [String: CAAction] = ["path": NSNull(), "contents": NSNull(), "bounds": NSNull(), "position": NSNull(), "frame": NSNull(), "mask": NSNull(), "hidden": NSNull()]

    // The picture over `webView` (in its superview, right above it). `done(true)` once it's on screen.
    func show(over webView: WKWebView, done: @escaping (Bool) -> Void) {
        endNow()
        guard let parent = webView.superview, webView.window != nil, webView.bounds.width > 0, webView.bounds.height > 0 else { return done(false) }
        number += 1
        let mine = number
        self.webView = webView
        let configuration = WKSnapshotConfiguration()
        configuration.afterScreenUpdates = false
        let from = CFAbsoluteTimeGetCurrent()
        webView.takeSnapshot(with: configuration) { [weak self] image, error in
            MainActor.assumeIsolated {
                guard let self, mine == self.number else { return done(false) }
                guard let image, let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
                      webView.superview === parent, webView.window != nil else {
                    self.say("theme cover: no picture of its page (\(error.map { "\($0.localizedDescription)" } ?? "not in its window")): none")
                    return done(false)
                }
                let view = CoverView(frame: webView.frame)
                view.autoresizingMask = [.width, .height]
                view.wantsLayer = true
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                view.layer?.addSublayer(self.holder)
                self.holder.frame = view.bounds
                self.holder.mask = nil
                self.picture.frame = view.bounds
                self.picture.mask = nil
                self.picture.contentsScale = webView.window?.backingScaleFactor ?? 2
                self.picture.contents = cg
                parent.addSubview(view, positioned: .above, relativeTo: webView)
                CATransaction.commit()
                CATransaction.flush()
                self.view = view
                self.shows += 1
                // (A page that never ends it: gone on its own. A switch is over within a second; drawing a theme
                // that's slow, a few.)
                self.cap = Timer.scheduledTimer(withTimeInterval: 6, repeats: false) { [weak self] _ in
                    MainActor.assumeIsolated {
                        guard let self, mine == self.number, self.view != nil else { return }
                        self.say("theme cover: not ended by its page within 6 s: gone")
                        self.endNow()
                    }
                }
                self.say("theme cover: up in \(Int((CFAbsoluteTimeGetCurrent() - from) * 1000)) ms (\(cg.width)×\(cg.height))")
                done(true)
            }
        }
    }

    // The picture cut out at `box` (nil: not cut).
    func cut(_ box: Box?) {
        guard let view else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if let box {
            cutMask.frame = view.bounds
            cutMask.path = ThemeCover.cutPath(box, in: view.bounds.size)
            picture.mask = cutMask
        } else {
            picture.mask = nil
        }
        CATransaction.commit()
    }

    // The picture gone in a circle at (x, y) from r0 to r1 over `ms`, once the page's drawing under it is on screen.
    // `done(true)` when it has grown (false: the cover went first).
    func reveal(x: CGFloat, y: CGFloat, r0: CGFloat, r1: CGFloat, ms: Double, done: @escaping (Bool) -> Void) {
        guard view != nil, let webView else { return done(false) }
        revealDone?(false)
        revealDone = done
        let mine = number
        ThemeCover.afterPresentation(webView) { [weak self] in
            guard let self, mine == self.number, let view = self.view else { return }
            // (Its window not on screen: nothing to see grow; at its end at once.)
            guard webView.window?.occlusionState.contains(.visible) == true, ms > 0 else {
                self.holder.isHidden = true
                if let done = self.revealDone { self.revealDone = nil; done(true) }
                return
            }
            let size = view.bounds.size
            let from = ThemeCover.circlePath(x: x, y: y, r: max(0, r0), in: size)
            let to = ThemeCover.circlePath(x: x, y: y, r: max(0, r1), in: size)
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            self.circleMask.frame = view.bounds
            self.circleMask.path = to
            self.holder.mask = self.circleMask
            let grow = CABasicAnimation(keyPath: "path")
            grow.fromValue = from
            grow.toValue = to
            grow.duration = max(0, ms) / 1000
            // (The page's REVEAL_EASE, cubic-bezier(0.4, 0, 0.2, 1).)
            grow.timingFunction = CAMediaTimingFunction(controlPoints: 0.4, 0, 0.2, 1)
            CATransaction.setCompletionBlock { [weak self] in
                MainActor.assumeIsolated {
                    guard let self, mine == self.number, let done = self.revealDone else { return }
                    self.revealDone = nil
                    done(true)
                }
            }
            self.circleMask.add(grow, forKey: "reveal")
            CATransaction.commit()
        }
    }

    // Gone, once what the page drew last is on screen.
    func end() {
        guard view != nil, let webView else { return endNow() }
        let mine = number
        ThemeCover.afterPresentation(webView) { [weak self] in
            guard let self, mine == self.number else { return }
            self.endNow()
        }
    }

    // Gone now (another `show`, the window closing, its page gone or out of its window).
    func endNow() {
        number += 1
        cap?.invalidate()
        cap = nil
        if let done = revealDone { revealDone = nil; done(false) }
        guard let view else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        circleMask.removeAllAnimations()
        holder.isHidden = false
        holder.mask = nil
        picture.mask = nil
        picture.contents = nil
        holder.removeFromSuperlayer()
        CATransaction.commit()
        view.removeFromSuperview()
        self.view = nil
    }

    // WebKit's next presentation update of the web view (its private call; without it, the next display frame's). Its
    // window not on screen: at once (nothing of it is seen, and a hidden page may draw nothing for a long while).
    private static func afterPresentation(_ webView: WKWebView, _ then: @escaping @MainActor () -> Void) {
        let selector = NSSelectorFromString("_doAfterNextPresentationUpdate:")
        guard webView.window?.occlusionState.contains(.visible) == true else {
            return DispatchQueue.main.async { MainActor.assumeIsolated { then() } }
        }
        if webView.responds(to: selector) {
            let block: @convention(block) () -> Void = { MainActor.assumeIsolated { then() } }
            webView.perform(selector, with: block)
        } else {
            DispatchQueue.main.async { MainActor.assumeIsolated { then() } }
        }
    }

    // ---- paths, in the view's layer (bottom left) from the page's coordinates (top left) ----

    private static func flip(_ height: CGFloat) -> CGAffineTransform { CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: height) }

    // The whole view and, inside it, the circle (even-odd: shown outside the circle).
    static func circlePath(x: CGFloat, y: CGFloat, r: CGFloat, in size: CGSize) -> CGPath {
        let path = CGMutablePath()
        path.addRect(CGRect(origin: .zero, size: size))
        path.addEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r), transform: flip(size.height))
        return path
    }

    // The whole view and, inside it, the box with its corners (even-odd: shown outside the box). Each radius at most
    // half the box's shorter side, as CSS draws one that can't fit (ui/background.ts `boxPath`).
    static func cutPath(_ box: Box, in size: CGSize) -> CGPath {
        let path = CGMutablePath()
        path.addRect(CGRect(origin: .zero, size: size))
        guard box.width > 0, box.height > 0 else { return path }
        let most = min(box.width, box.height) / 2
        let r = (0..<4).map { i in max(0, min(most, i < box.radii.count ? box.radii[i] : 0)) }
        let (x, y, w, h) = (box.left, box.top, box.width, box.height)
        let t = flip(size.height)
        let inner = CGMutablePath()
        inner.move(to: CGPoint(x: x + r[0], y: y))
        inner.addLine(to: CGPoint(x: x + w - r[1], y: y))
        inner.addArc(tangent1End: CGPoint(x: x + w, y: y), tangent2End: CGPoint(x: x + w, y: y + r[1]), radius: r[1])
        inner.addLine(to: CGPoint(x: x + w, y: y + h - r[2]))
        inner.addArc(tangent1End: CGPoint(x: x + w, y: y + h), tangent2End: CGPoint(x: x + w - r[2], y: y + h), radius: r[2])
        inner.addLine(to: CGPoint(x: x + r[3], y: y + h))
        inner.addArc(tangent1End: CGPoint(x: x, y: y + h), tangent2End: CGPoint(x: x, y: y + h - r[3]), radius: r[3])
        inner.addLine(to: CGPoint(x: x, y: y + r[0]))
        inner.addArc(tangent1End: CGPoint(x: x, y: y), tangent2End: CGPoint(x: x + r[0], y: y), radius: r[0])
        inner.closeSubpath()
        path.addPath(inner, transform: t)
        return path
    }

    // A box from the page's message (nil: none, or not one).
    static func box(_ value: Any?) -> Box? {
        guard let o = value as? [String: Any] else { return nil }
        let n = { (k: String) -> CGFloat? in (o[k] as? NSNumber).map { CGFloat(truncating: $0) }.flatMap { $0.isFinite ? $0 : nil } }
        guard let left = n("left"), let top = n("top"), let width = n("width"), let height = n("height") else { return nil }
        let radii = (o["radii"] as? [Any] ?? []).prefix(4).map { ($0 as? NSNumber).map { CGFloat(truncating: $0) }.flatMap { $0.isFinite ? $0 : nil } ?? 0 }
        return Box(left: left, top: top, width: max(0, width), height: max(0, height), radii: radii)
    }
}

// The cover's view: draws only its layers, never takes the pointer.
private final class CoverView: NSView {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override var isOpaque: Bool { false }
}
