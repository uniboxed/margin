// What stands in a pane while its app's window can't be seen there, though the pane can: the colour Margin's base has, and
// the app's icon in the middle.
//
// - Mission Control lays the apps' windows and Margin's out side by side, and leaves the base out (`MarginWindow`): the
//   wallpaper was seen through the page, and with the base there it lay beside Margin's panel, a dark ghost of it
//   (2026-12-24). In its row's small picture of Margin's Desktop the apps' windows aren't drawn at all.
// - Two apps side by side with Stage Manager on: one of them is hidden as a swipe to another Desktop begins
//   (HostEngine `swipeBegan`), its pane still in view while it slides away.
// - A page or an app in a full screen of its own, a film's, with Margin's Desktop swiped to meanwhile: its place says so.
//
// Over everything Margin draws in the holes, under its page; no press ever lands on it. Nothing is drawn and nothing runs
// while it isn't needed.
import AppKit

final class PaneFill: NSView {
    struct Pane { let window: Int, rect: CGRect, radii: [CGFloat]; var words: String? = nil; let icon: () -> NSImage? } // (from the top left)
    private(set) var panes: [Int: CALayer] = [:]

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.backgroundColor = .clear
        isHidden = true
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
    override var isOpaque: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    // `fade`: how long the ones that come and go take.
    func show(_ its: [Pane], color: CGColor, ink: CGColor? = nil, fade: Double) {
        guard !its.isEmpty || !panes.isEmpty else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for (n, l) in panes where !its.contains(where: { $0.window == n }) {
            panes[n] = nil
            Self.fade(l, to: 0, fade) { [weak self] in
                l.removeFromSuperlayer()
                if let self, panes.isEmpty { isHidden = true }
            }
        }
        for p in its {
            // (The layer's y is from the bottom.)
            let frame = CGRect(x: p.rect.minX, y: bounds.height - p.rect.maxY, width: p.rect.width, height: p.rect.height)
            let l = panes[p.window] ?? make(p, fade)
            l.frame = frame
            l.backgroundColor = color
            let mask = l.mask as? CAShapeLayer ?? CAShapeLayer()
            var flip = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: frame.height)
            mask.path = WindowGroundView.outline(CGRect(origin: .zero, size: frame.size), radii: p.radii).copy(using: &flip)
            l.mask = mask
            let side = min(96, (min(frame.width, frame.height) / 3).rounded())
            l.sublayers?.first?.frame = CGRect(x: ((frame.width - side) / 2).rounded(), y: ((frame.height - side) / 2).rounded(), width: side, height: side)
            write(p.words, in: l, under: (frame.height - side) / 2, ink)
        }
        CATransaction.commit()
    }
    private func write(_ words: String?, in l: CALayer, under foot: CGFloat, _ ink: CGColor?) {
        let old = l.sublayers?.compactMap { $0 as? CATextLayer }.first
        guard let words else { old?.removeFromSuperlayer(); return }
        let text = old ?? CATextLayer()
        if old == nil {
            (text.font, text.fontSize, text.alignmentMode, text.truncationMode) = (NSFont.systemFont(ofSize: 13), 13, .center, .end)
            text.contentsScale = window?.backingScaleFactor ?? 2
            l.addSublayer(text)
        }
        (text.string, text.foregroundColor) = (words, ink)
        text.frame = CGRect(x: 12, y: (foot - 12 - 18).rounded(), width: max(0, l.bounds.width - 24), height: 18)
    }
    private func make(_ p: Pane, _ fade: Double) -> CALayer {
        let l = CALayer(), icon = CALayer()
        icon.contents = p.icon().map { $0.layerContents(forContentsScale: window?.backingScaleFactor ?? 2) }
        icon.contentsGravity = .resizeAspect
        l.addSublayer(icon)
        layer?.addSublayer(l)
        panes[p.window] = l
        isHidden = false
        Self.fade(l, to: 1, fade) {}
        return l
    }
    private static func fade(_ l: CALayer, to end: Float, _ seconds: Double, then: @escaping @MainActor () -> Void) {
        let from = l.presentation()?.opacity ?? (end == 1 ? 0 : 1)
        l.opacity = end
        guard seconds > 0 else { l.removeAnimation(forKey: "fade"); return then() }
        let a = CABasicAnimation(keyPath: "opacity")
        (a.fromValue, a.toValue, a.duration) = (end == 1 && l.animation(forKey: "fade") == nil ? 0 : from, end, seconds)
        l.add(a, forKey: "fade")
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { then() }
    }
}
