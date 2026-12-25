import AppKit

// The view of a picture over the screen (OwnDesktop.swift): every press is its own (nothing under it is meant to be
// pressed then), but in the places cut out of it.
final class ScreenCoverView: NSView {
    var pressed: ((NSEvent) -> Void)?
    private var holes: [CGRect] = []
    override func hitTest(_ point: NSPoint) -> NSView? { frame.contains(point) && !holes.contains { $0.contains(point) } ? self : nil }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { pressed?(event) }
    override func rightMouseDown(with event: NSEvent) {}
    override func otherMouseDown(with event: NSEvent) {}
    override func scrollWheel(with event: NSEvent) {}

    // (Nothing drawn there: the window server gives a press there to what's under it.)
    static let corner: CGFloat = 26 // a sheet's own (macOS 27)
    func cut(_ rects: [CGRect]) {
        guard rects != holes else { return }
        holes = rects
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        guard !rects.isEmpty else { layer?.mask = nil; return }
        let mask = CAShapeLayer(), path = CGMutablePath()
        path.addRect(bounds)
        for r in rects { let c = min(Self.corner, r.width / 2, r.height / 2); path.addRoundedRect(in: r, cornerWidth: c, cornerHeight: c) }
        (mask.frame, mask.path, mask.fillRule) = (bounds, path, .evenOdd)
        layer?.mask = mask
    }
}
