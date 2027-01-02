// The corners of a page that shows an app's window, filled where the window is rounder than the page. It reaches only a few
// points past its page (HostEngine `crop`), so past its curve what lies behind it was seen, and along the curve the light
// line the window server draws round a window: a black dot of 1.4 pt by each end of a light app's title bar (2026-12-23).
// Each row of such a corner is drawn from what lies right beside it, past that line, by the window server as
// AppColorFill.swift's are: the app's own colours, live, no pixel of them Margin's. Without its layers: the system's window
// colour where the window leaves the page see-through, the line as it is.
//
// It lies under the page's ground, whose hole is all that's seen of it: nothing here is cut to the page's own corners.
import AppKit

// One corner of such a window, in points from it inwards: `x` from the window's side, `y` from its top, or its foot.
nonisolated struct AppColorCorner: Equatable {
    var at: CGPoint // in the view it's drawn in, from the top left
    var right = false, foot = false // which of the four
    var past: CGSize // how far the window reaches past the page there: where the page starts
    var radius: CGFloat // the window's own, as it's taken to be (`radii`)
    var page: CGFloat = 0 // the page's own there; 0: square

    static let line: CGFloat = 1.5 // the light line along a window's edge, about a point, and half a one to spare
    static let usual: CGFloat = 16 // every window's with title buttons, with a toolbar or without (macOS 27; the tests ask AppKit)
    static let most: CGFloat = 28 // no window's is more (macOS 26's, with a toolbar: 26)

    // How round each of a window's corners is taken to be, from the top left clockwise: as read, and never less than a window
    // with title buttons has. Not read (nil, or no such number): as one with title buttons. (Not as round as any, to be safe:
    // what's drawn past the window's own curve is drawn over the app's, an icon in its status bar, its sidebar's own corner.)
    static func radii(read: [CGFloat]?, titled: Bool) -> [CGFloat] {
        (0..<4).map { i in
            guard let read, i < read.count, (0...most).contains(read[i]) else { return usual }
            return titled ? max(usual, read[i]) : read[i]
        }
    }

    // Those of a page that shows `window` in `hole`, its own corners `page`. All of it from the top left of the view they're
    // drawn in. (None of a window smaller than its page: the page round it follows its curve, MarginWindowController `rimless`.)
    static func around(_ hole: CGRect, page: [CGFloat], window: CGRect, radii: [CGFloat]) -> [AppColorCorner] {
        (0..<4).compactMap { i in
            let right = i == 1 || i == 2, foot = i > 1
            let past = CGSize(width: right ? window.maxX - hole.maxX : hole.minX - window.minX, height: foot ? window.maxY - hole.maxY : hole.minY - window.minY)
            let c = AppColorCorner(at: CGPoint(x: right ? window.maxX : window.minX, y: foot ? window.maxY : window.minY), right: right, foot: foot,
                                   past: past, radius: i < radii.count ? radii[i] : 0, page: i < page.count ? page[i] : 0)
            return c.isSeen ? c : nil
        }
    }

    // macOS draws the corner as a continuous curve, a little off a circle's: a circle half a point rounder lies inside both.
    private var round: CGFloat { radius + 0.5 }
    // How far in that is in the row at `y`, or a line that far `inside` it.
    private func curve(_ y: CGFloat, inside: CGFloat = 0) -> CGFloat {
        let up = round - y, inner = round - inside
        guard up > 0 else { return inside }
        return up < inner ? round - (inner * inner - up * up).squareRoot() : round
    }
    // Where the window's own colours start in that row: past its curve, and past the light line along it.
    func start(_ y: CGFloat) -> CGFloat { curve(y, inside: Self.line) }

    // Whether any of that is in the page: not where the page's own corner is as round.
    var isSeen: Bool {
        guard min(past.width, past.height) > 0.5 else { return false }
        let x = round - past.width - page, y = round - past.height - page
        return x > 0 && y > 0 && hypot(x, y) + page > round - Self.line + 0.25
    }

    // What's drawn: a row a point, each from under the page's edge to a point and a half past where the window's colours start,
    // all of it what lies there: the last half point of it, by the middle of the row. (What a layer reads comes a point at a
    // time, each mixed with the next: nearer the line, some of it came too. Each row a point over the next: an edge is
    // drawn softened. And a layer reads only within what it draws: a bit out of sight, further in than the widest row.)
    var cells: [AppColorSheet.Cell] {
        let (left, top) = (past.width - 1, past.height)
        func from(_ y: CGFloat) -> CGRect { CGRect(x: start(y) + 1, y: y + 0.45, width: 0.5, height: 0.1) }
        return [.init(from: from(top), to: CGRect(x: start(top) + 1.5, y: top - 2, width: 2, height: 1))]
            + stride(from: top, to: start(past.width), by: 1).map { y in
                let above: CGFloat = y == top ? 1 : 0
                return .init(from: from(y), to: CGRect(x: left, y: y - above, width: start(y) + 1.5 - left, height: 2 + above))
            }
    }
    // What that takes, and what it's read from.
    var box: CGRect {
        cells.reduce(CGRect.null) { $0.union($1.to) }.insetBy(dx: -AppColorSheet.margin, dy: -AppColorSheet.margin).integral
    }
    // What the window leaves see-through of it, for one colour: none of the app's own is under it, nor what's read.
    var open: [CGPoint] {
        let (x, y) = (past.width, past.height), end = curve(x)
        return [CGPoint(x: x - 1, y: end), CGPoint(x: x - 1, y: y - 1), CGPoint(x: curve(y), y: y - 1)]
            + stride(from: y, to: end, by: 1).map { CGPoint(x: curve($0), y: $0) } + [CGPoint(x: x, y: end)]
    }

    // `r` of its own points in a view `height` tall, y from the bottom.
    func place(_ r: CGRect, _ height: CGFloat) -> CGRect {
        CGRect(x: right ? at.x - r.maxX : at.x + r.minX, y: foot ? height - at.y + r.minY : height - at.y - r.maxY, width: r.width, height: r.height)
    }
}

// All of them in one of Margin's windows, a split's too, in one view.
final class AppColorCorners: NSView {
    private(set) var corners: [AppColorCorner] = []
    private let plain = CAShapeLayer(), group = "margin.corners." + UUID().uuidString
    private var live: [(sheet: AppColorSheet, reach: CALayer)] = []
    private var drawn: ([AppColorCorner], CGSize) = ([], .zero)

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        isHidden = true
        plain.actions = AppColorSheet.still
        layer?.addSublayer(plain)
        colour()
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
    override var isOpaque: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    // (Two windows in one place, an app taking another's: one corner, as round as the rounder.)
    func show(_ next: [AppColorCorner]) {
        corners = next.reduce(into: []) { list, c in
            if let i = list.firstIndex(where: { $0.at == c.at && $0.right == c.right && $0.foot == c.foot }) {
                list[i].radius = max(list[i].radius, c.radius)
            } else { list.append(c) }
        }
        draw()
    }
    override func layout() {
        super.layout()
        draw()
    }

    private func draw() {
        isHidden = corners.isEmpty
        guard !corners.isEmpty, drawn.0 != corners || drawn.1 != bounds.size else { return }
        drawn = (corners, bounds.size)
        let height = bounds.height, path = CGMutablePath()
        for c in corners {
            path.addLines(between: c.open.map { c.place(CGRect(origin: $0, size: .zero), height).origin })
            path.closeSubpath()
        }
        // (Under the app's own colours too: were they ever not drawn, the corner is that, never what's behind the window.)
        plain.frame = bounds
        plain.path = path
        // (Those along one edge of the page share a reading of the screen, as wide as they're apart: with one for all four, or
        // for a split's one above the other, it was as big as the page, at twice the cost.)
        let edges = Set(corners.map(\.at.y)).sorted()
        while live.count < corners.count, let sheet = AppColorSheet(group: group), let reach = AppColorReach.layer() {
            layer?.insertSublayer(sheet.layer, above: plain)
            layer?.addSublayer(reach)
            live.append((sheet, reach))
        }
        for (i, l) in live.enumerated() {
            let c = i < corners.count ? corners[i] : nil, box = c.map { $0.place($0.box, height) } ?? .zero
            func own(_ r: CGRect) -> CGRect { c.map { $0.place(r, height).offsetBy(dx: -box.minX, dy: -box.minY) } ?? .zero }
            if let c, let edge = edges.firstIndex(of: c.at.y) { l.sheet.layer.setValue(group + ".\(edge)", forKey: "groupName") }
            l.sheet.show(frame: box, cells: c?.cells.map { .init(from: own($0.from), to: own($0.to)) } ?? [])
            l.reach.isHidden = c == nil
            l.reach.frame = box
        }
    }

    // The window colour of the light or dark it's in now: the system's, as an app's with none of its own.
    private func colour() {
        effectiveAppearance.performAsCurrentDrawingAppearance { plain.fillColor = NSColor.windowBackgroundColor.cgColor }
    }
    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        colour()
    }
}

// A preview card's lower corners. The theme draws its card round; the card's page is a window of its own behind it, square
// there, so a bit of the page stood past each curve. Each row of that bit is drawn from what lies right beside the card: the
// page behind it, which Margin's page then dims with the rest of it. Without its layers: square, as the window is.
final class CardCorners: NSView {
    private(set) var card: CGRect? // the card's page, from the top left
    private(set) var radius: CGFloat = 0
    private let shape = CAShapeLayer(), group = "margin.card." + UUID().uuidString
    private var live: [(sheet: AppColorSheet, reach: CALayer)] = []
    private var drawn: (CGRect?, CGFloat, CGSize) = (nil, 0, .zero)

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        isHidden = true
        shape.actions = AppColorSheet.still
        layer?.mask = shape
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
    override var isOpaque: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    func show(_ card: CGRect?, radius: CGFloat) {
        (self.card, self.radius) = (card, radius)
        draw()
    }
    override func layout() {
        super.layout()
        draw()
    }

    nonisolated static let beside: CGFloat = 3 // what's read lies this far from the card, clear of its window's own light edge
    // How far in the curve is in the row `y` above the card's foot.
    nonisolated static func curve(_ y: CGFloat, _ r: CGFloat) -> CGFloat { y >= r ? 0 : r - (r * r - (r - y) * (r - y)).squareRoot() }
    // One corner, `x` from the card's side inwards and `y` from its foot up: each row, a point high, drawn from beside the card;
    // and what's read drawn where it is, out of sight (a layer reads only within what it draws).
    nonisolated static func cells(_ r: CGFloat) -> [AppColorSheet.Cell] {
        [.init(from: CGRect(x: -beside - 1, y: -1, width: 2, height: r + 2), to: CGRect(x: -beside - 1, y: -1, width: 2, height: r + 2))]
            + stride(from: CGFloat(0), to: r, by: 1).map { y in
                .init(from: CGRect(x: -beside - 0.25, y: y + 0.45, width: 0.5, height: 0.1), to: CGRect(x: -2, y: y - 1.5, width: curve(y, r) + 3.5, height: 3))
            }
    }

    private func draw() {
        let on = card != nil && radius > 0.5 && AppColorSheet.available && bounds.width > 0
        isHidden = !on
        guard on, let card, drawn != (card, radius, bounds.size) else { return }
        drawn = (card, radius, bounds.size)
        while live.count < 2, let sheet = AppColorSheet(group: group), let reach = AppColorReach.layer() {
            layer?.addSublayer(sheet.layer)
            layer?.addSublayer(reach)
            live.append((sheet, reach))
        }
        let foot = bounds.height - card.maxY, r = min(radius, card.width / 2, card.height / 2), path = CGMutablePath(), cells = Self.cells(r)
        let whole = cells.reduce(CGRect.null) { $0.union($1.to) }.insetBy(dx: -AppColorSheet.margin, dy: -AppColorSheet.margin)
        for (i, l) in live.enumerated() {
            let right = i == 1
            func place(_ c: CGRect) -> CGRect { CGRect(x: right ? card.maxX - c.maxX : card.minX + c.minX, y: foot + c.minY, width: c.width, height: c.height) }
            let box = place(whole)
            func own(_ c: CGRect) -> CGRect { place(c).offsetBy(dx: -box.minX, dy: -box.minY) }
            l.sheet.show(frame: box, cells: cells.map { .init(from: own($0.from), to: own($0.to)) })
            l.reach.frame = box
            // (What's outside the curve, to the card's own corner, and the dark hairline macOS draws round the window there.)
            let x = right ? card.maxX : card.minX, dx: CGFloat = right ? -1 : 1
            path.move(to: CGPoint(x: x, y: foot + r))
            path.addArc(tangent1End: CGPoint(x: x, y: foot), tangent2End: CGPoint(x: x + dx * r, y: foot), radius: r)
            for p in [CGPoint(x: x + dx * r, y: foot - 1), CGPoint(x: x - dx, y: foot - 1), CGPoint(x: x - dx, y: foot + r)] { path.addLine(to: p) }
            path.closeSubpath()
        }
        shape.frame = bounds
        shape.path = path
    }
}
