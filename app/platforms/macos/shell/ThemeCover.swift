// The old theme's picture over Margin's page while a switch to a space with another theme draws the new one under it
// (app/shared/host/overlay.ts `swapTheme`, app/shared/ui/space-switch-motion.ts): the page asks with its `cover`
// message (OverlayWebView.swift's bridge), step by step:
// - `show`: its window's picture as it is now (the window server's; else WKWebView's own snapshot), put over its web
//   view, nothing changing on screen. Answered `true` once it's there (the page draws the new theme only then); "none":
//   no picture now (the page draws it without one, never with a view transition).
// - `cut` (a box, its corners): the picture cut out there, where the page card is as it moves (the hosted window and
//   the card's frame under it show through); none: not cut.
// - `reveal` (a circle's centre, its radii from and to, a time; a `style`): the picture gone in a circle growing from
//   there, once what the page drew under it is on screen (WebKit's next presentation update); with a style of
//   CoverEffects.swift's (Settings › Appearance, "Space transition"), taken apart that way instead, from the same
//   centre (the card's), cut out at the card as the picture is (never over the card), the circle where Metal can't;
//   `fade`: faded out, ease in and out; `off`: gone at once. Answered when it has gone.
// - `warm`: the effects' shaders made now (the page asks once a style other than the circle is chosen), so the first
//   switch doesn't wait for them.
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
    // (The same cut for an effect's layer: a mask is one layer's only.)
    private let effectCut = CAShapeLayer()
    // Each `show` its own number: a step for one that's gone (ended, replaced) does nothing.
    private var number = 0
    private var cap: Timer?
    private var revealDone: ((Bool) -> Void)?
    // The reveal under way (an effect at its `movesFrom`, the circle as it starts growing), and who waits for it (the
    // page's `underway` step: its card moves then).
    private var isUnderway = false
    private var underwayWaiters: [(Bool) -> Void] = []
    private let say: (String) -> Void
    private let haptic: () -> Void
    // The picture shown (an effect takes it apart) and the effect running, if one is.
    private var image: CGImage?
    private var effect: CoverEffect?
    private(set) var shows = 0
    private(set) var effects: [String] = [] // (each effect run, by its style: the app's tests read it)
    var isUp: Bool { view != nil }
    // The screen held still by a freeze (HostSystem's freezer: a hosted window changing Spaces behind it, at most its
    // watchdog's 1.7 s): nothing drawn meanwhile is seen. A reveal asked meanwhile starts once it's shown again, an effect
    // under way stops its clock until then: the whole of it is seen, never its last frames alone (2026-12-09: a cloth of
    // 1.77 s run under a 1.75 s freeze as a Safari window was first opened, its last few frames all that showed).
    private(set) var held = false
    private var afterHold: [() -> Void] = []

    init(say: @escaping (String) -> Void, haptic: @escaping () -> Void = {}) {
        self.say = say
        self.haptic = haptic
        for layer in [holder, picture] { layer.actions = ThemeCover.noActions }
        circleMask.fillRule = .evenOdd
        cutMask.fillRule = .evenOdd
        effectCut.fillRule = .evenOdd
        effectCut.actions = ThemeCover.noActions
        circleMask.actions = ThemeCover.noActions
        cutMask.actions = ThemeCover.noActions
        picture.contentsGravity = .resize
        holder.addSublayer(picture)
    }

    private static let noActions: [String: CAAction] = ["path": NSNull(), "contents": NSNull(), "bounds": NSNull(), "position": NSNull(), "frame": NSNull(), "mask": NSNull(), "hidden": NSNull()]

    // The picture over `webView` (in its superview, right above it). `done(true)` once it's on screen. The window
    // server's picture of its window as it's on screen (`windowPicture`: 3-4 ms, nothing of the page's process; its
    // glass too); else, WebKit's snapshot of the page (55-150 ms, painted again on the page's own thread meanwhile:
    // measured 2026-12-08, the switch's start that much later).
    func show(over webView: WKWebView, done: @escaping (Bool) -> Void) {
        endNow()
        guard let parent = webView.superview, webView.window != nil, webView.bounds.width > 0, webView.bounds.height > 0 else { return done(false) }
        number += 1
        let mine = number
        self.webView = webView
        let from = CFAbsoluteTimeGetCurrent()
        if let cg = ThemeCover.windowPicture(of: webView) {
            put(cg, over: webView, in: parent, mine: mine)
            say("theme cover: up in \(ThemeCover.ms(since: from)) ms (\(cg.width)×\(cg.height), its window's picture)")
            return done(true)
        }
        let configuration = WKSnapshotConfiguration()
        configuration.afterScreenUpdates = false
        webView.takeSnapshot(with: configuration) { [weak self] image, error in
            MainActor.assumeIsolated {
                guard let self, mine == self.number else { return done(false) }
                guard let image, let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
                      webView.superview === parent, webView.window != nil else {
                    self.say("theme cover: no picture of its page (\(error.map { "\($0.localizedDescription)" } ?? "not in its window")): none")
                    return done(false)
                }
                self.put(cg, over: webView, in: parent, mine: mine)
                self.say("theme cover: up in \(ThemeCover.ms(since: from)) ms (\(cg.width)×\(cg.height), WebKit's snapshot)")
                done(true)
            }
        }
    }

    private static func ms(since from: CFAbsoluteTime) -> Int { Int((CFAbsoluteTimeGetCurrent() - from) * 1000) }

    private func put(_ cg: CGImage, over webView: WKWebView, in parent: NSView, mine: Int) {
        let view = CoverView(frame: webView.frame)
        view.autoresizingMask = [.width, .height]
        view.wantsLayer = true
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        view.layer?.addSublayer(holder)
        holder.frame = view.bounds
        holder.mask = nil
        holder.isHidden = false
        holder.opacity = 1
        picture.frame = view.bounds
        picture.mask = nil
        picture.contentsScale = webView.window?.backingScaleFactor ?? 2
        picture.contents = cg
        picture.isHidden = false
        image = cg
        parent.addSubview(view, positioned: .above, relativeTo: webView)
        CATransaction.commit()
        CATransaction.flush()
        self.view = view
        shows += 1
        // (A page that never ends it: gone on its own. A switch is over within a second; drawing a theme that's slow, a
        // few.)
        cap = Timer.scheduledTimer(withTimeInterval: 6, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, mine == self.number, self.view != nil else { return }
                self.say("theme cover: not ended by its page within 6 s: gone")
                self.endNow()
            }
        }
    }

    // CGWindowListCreateImage (public, its Swift name withdrawn from the SDK since macOS 14: looked up by name). An app's
    // own window needs no Screen Recording permission.
    private typealias WindowImage = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
    private static let windowImage: WindowImage? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage").map { unsafeBitCast($0, to: WindowImage.self) }

    // The window server's picture of a window of Margin's as on screen, whole, at its backing scale (ScreenCover's).
    static func wholePicture(of window: NSWindow) -> CGImage? {
        guard window.windowNumber > 0, let windowImage else { return nil }
        return windowImage(.null, 8, UInt32(window.windowNumber), 1 | 8)?.takeRetainedValue()
    }

    // The window server's picture of the web view's window as on screen, at its backing scale, cut to the web view's
    // frame in it (its see-through parts kept). Nil: none, or not the window's size (WebKit's snapshot instead).
    static func windowPicture(of webView: WKWebView) -> CGImage? {
        guard let window = webView.window, window.windowNumber > 0, let windowImage else { return nil }
        // (This window alone (8), its bounds without its shadow (1), at its best resolution (8).)
        guard let image = windowImage(.null, 8, UInt32(window.windowNumber), 1 | 8)?.takeRetainedValue() else { return nil }
        let scale = window.backingScaleFactor
        let size = window.frame.size
        guard abs(CGFloat(image.width) - size.width * scale) <= 1, abs(CGFloat(image.height) - size.height * scale) <= 1 else { return nil }
        let r = webView.convert(webView.bounds, to: nil)
        let crop = CGRect(x: r.minX * scale, y: (size.height - r.maxY) * scale, width: r.width * scale, height: r.height * scale).integral
        if crop == CGRect(x: 0, y: 0, width: image.width, height: image.height) { return image }
        return image.cropping(to: crop)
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
            effectCut.frame = view.bounds
            effectCut.path = cutMask.path
            effect?.layer.mask = effectCut
        } else {
            picture.mask = nil
            effect?.layer.mask = nil
        }
        CATransaction.commit()
    }

    // The effects' shaders made (the first effect then needs no wait for them).
    func warm() { CoverGPU.shared?.warm() }

    // The picture gone in a circle at (x, y) from r0 to r1 over `ms` (or taken apart in `style`, from there), once the
    // page's drawing under it is on screen. `done(true)` when it has gone (false: the cover went first).
    func reveal(x: CGFloat, y: CGFloat, r0: CGFloat, r1: CGFloat, ms: Double, style: String? = nil, done: @escaping (Bool) -> Void) {
        guard view != nil, let webView else { return done(false) }
        revealDone?(false)
        revealDone = done
        tellUnderway(false)
        isUnderway = false
        let mine = number
        ThemeCover.afterPresentation(webView) { [weak self] in
            self?.whenShown { [weak self] in self?.begin(x: x, y: y, r0: r0, r1: r1, ms: ms, style: style, mine: mine, webView: webView) }
        }
    }

    // `start` now, or once the screen is shown again if a freeze holds it still (`hold`).
    func whenShown(_ start: @escaping () -> Void) {
        if held { afterHold.append(start) } else { start() }
    }

    // Held (true) while a freeze holds the screen still, let go (false) once it's shown again (the shell's, from the freezer's
    // reports: Margin's own reveal or its watchdog's).
    func hold(_ on: Bool) {
        guard on != held else { return }
        held = on
        effect?.held = on
        if isUp { say("theme cover: \(on ? "the screen held still (a freeze): its reveal waits" : "the screen shown again: its reveal goes on")") }
        guard !on else { return }
        let waiting = afterHold
        afterHold = []
        for start in waiting { start() }
    }

    private func begin(x: CGFloat, y: CGFloat, r0: CGFloat, r1: CGFloat, ms: Double, style: String?, mine: Int, webView: WKWebView) {
        guard mine == self.number, let view = self.view else { return }
        // (Its window not on screen: nothing to see grow; at its end at once.)
        guard webView.window?.occlusionState.contains(.visible) == true, ms > 0 else {
            self.holder.isHidden = true
            self.tellUnderway(true)
            if let done = self.revealDone { self.revealDone = nil; done(true) }
            return
        }
        // (Off: the picture gone at once, the new theme as it's drawn; the page's card still moves to its new place.)
        if style == "off" {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            self.holder.isHidden = true
            CATransaction.commit()
            self.tellUnderway(true)
            if let done = self.revealDone { self.revealDone = nil; done(true) }
            return
        }
        // (Ease-in/out: the picture faded out over `ms`, ease in and out, still cut out at the card as it moves: never
        // over it.)
        if style == "fade" {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            let fade = CABasicAnimation(keyPath: "opacity")
            fade.fromValue = 1
            fade.toValue = 0
            fade.duration = max(0, ms) / 1000
            fade.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            self.holder.opacity = 0
            CATransaction.setCompletionBlock { [weak self] in
                MainActor.assumeIsolated {
                    guard let self, mine == self.number, let done = self.revealDone else { return }
                    self.revealDone = nil
                    done(true)
                }
            }
            self.holder.add(fade, forKey: "fade")
            CATransaction.commit()
            self.tellUnderway(true)
            return
        }
        if let style, let kind = CoverStyle(rawValue: style), self.runEffect(kind, x: x, y: y, inner: r0, in: view, mine: mine) { return }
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
        self.tellUnderway(true)
    }

    // The picture taken apart in `kind` (CoverEffects.swift) over it, its own layer hidden as the effect's first frame (the
    // picture as it is) is shown; at its end nothing of it left, the reveal answered. False: no effect here (the circle).
    private func runEffect(_ kind: CoverStyle, x: CGFloat, y: CGFloat, inner: CGFloat, in view: CoverView, mine: Int) -> Bool {
        guard let image, let scale = view.window?.backingScaleFactor else { return false }
        let from = CFAbsoluteTimeGetCurrent()
        guard let fx = CoverEffect.make(style: kind, image: image, size: view.bounds.size, scale: scale, origin: CGPoint(x: x, y: y), inner: inner,
                                        notch: ThemeCover.notch(in: view), haptic: haptic) else {
            say("theme cover: no \(kind.rawValue) effect here (no Metal): the circle")
            return false
        }
        effect = fx
        fx.held = held
        effects.append(kind.rawValue)
        if effects.count > 20 { effects.removeFirst() }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        holder.mask = nil
        holder.addSublayer(fx.layer)
        fx.layer.frame = view.bounds
        // (Cut out at the card as the picture is: the effect around the card, never over it.)
        if picture.mask != nil {
            effectCut.frame = view.bounds
            effectCut.path = cutMask.path
            fx.layer.mask = effectCut
        }
        CATransaction.commit()
        fx.start(in: view, firstShown: { [weak self] in self?.picture.isHidden = true },
                 underway: { [weak self] in if let self, mine == self.number { self.tellUnderway(true) } }) { [weak self] finished in
            guard let self, mine == self.number else { return }
            self.say("theme cover: \(kind.rawValue) \(finished ? "done" : "stopped") in \(ThemeCover.ms(since: from)) ms, \(fx.frames) frame(s)")
            self.holder.isHidden = true
            self.dropEffect()
            if let done = self.revealDone { self.revealDone = nil; done(finished) }
        }
        return true
    }

    private func dropEffect() {
        guard let fx = effect else { return }
        effect = nil
        fx.stop()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        fx.layer.mask = nil
        fx.layer.removeFromSuperlayer()
        CATransaction.commit()
    }

    // Where the camera is, at the view's top (its x in the view): the notch's middle when the view's screen has one
    // under it, else the view's top middle.
    static func notch(in view: NSView) -> CGPoint {
        let b = view.bounds
        var x = b.midX
        if let window = view.window, let screen = window.screen, let left = screen.auxiliaryTopLeftArea, let right = screen.auxiliaryTopRightArea {
            let middle = window.convertPoint(fromScreen: NSPoint(x: (left.maxX + right.minX) / 2, y: screen.frame.maxY))
            let p = view.convert(middle, from: nil)
            if p.x > b.minX + 40 && p.x < b.maxX - 40 { x = p.x }
        }
        return CGPoint(x: x, y: 0)
    }

    // `reply(true)` once the reveal is under way (now, if it is), false if none is running or it's gone first.
    func whenUnderway(_ reply: @escaping (Bool) -> Void) {
        if isUnderway { return reply(true) }
        guard revealDone != nil else { return reply(false) }
        underwayWaiters.append(reply)
    }

    // The reveal under way (true), or gone without (false): those waiting told.
    private func tellUnderway(_ yes: Bool) {
        if yes { isUnderway = true }
        let waiting = underwayWaiters
        underwayWaiters = []
        for reply in waiting { reply(yes) }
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
        afterHold = [] // (a reveal waiting for the screen is this cover's: gone with it)
        cap?.invalidate()
        cap = nil
        if let done = revealDone { revealDone = nil; done(false) }
        tellUnderway(false)
        dropEffect()
        image = nil
        guard let view else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        circleMask.removeAllAnimations()
        holder.removeAnimation(forKey: "fade")
        holder.opacity = 1
        holder.isHidden = false
        holder.mask = nil
        picture.mask = nil
        picture.contents = nil
        picture.isHidden = false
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
