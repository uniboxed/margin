// The colours of an app's own window carried over the parts of Margin's page around it, and over its three buttons, by the
// window server: backdrop layers (what a blurred material draws with), each with a mesh that draws what lies at one spot of
// the window somewhere else. The window server draws them as it draws any material, live. Margin is given no pixel of it and
// asks for no Screen Recording (measured with two processes' windows on 27.3, 2026-12-22: the same colour within 1 in 255;
// decisions/2026-12-22-windowed-apps-stay-put.md).
//
// `CABackdropLayer`, `CAMeshTransform`, `CAFilter` and the layer's `meshTransform` are private (docs/PRIVATE-APIS.md row 59).
// Without them, or by `MarginAppColors` NO: the system's window colour and material.
import AppKit
import ObjectiveC

// The part of the screen a set of sheets covers, always drawn as one. As an app changes, the window server draws only that
// part of the screen again, and gives a backdrop only that part to read: a sheet that draws it somewhere else was drawn from
// nothing. An app scrolling took the page's colour and the cover over its buttons away, see-through until Margin's window was
// next drawn itself (Tirth, 2026-12-22, Phone). A blur has the window server draw everything within its reach again with what
// changed, so a blur that reaches right across, too faint to see and coarse enough to cost next to nothing, goes with each
// set. (Tried on 27.3 with the live screen read as a stream, a list scrolling in part of a window: with none, or a filter on
// the sheets themselves, parts gone or left as they were; with it, every frame right. A screenshot never shows it: the whole
// screen is drawn for one.)
enum AppColorReach {
    private typealias MakeFilter = @convention(c) (AnyClass, Selector, NSString) -> Unmanaged<AnyObject>?
    private static let filterMaker = NSSelectorFromString("filterWithType:")

    static func filter() -> NSObject? {
        guard let type = NSClassFromString("CAFilter"), let method = class_getClassMethod(type, filterMaker) else { return nil }
        let make = unsafeBitCast(method_getImplementation(method), to: MakeFilter.self)
        guard let filter = make(type, filterMaker, "gaussianBlur")?.takeUnretainedValue() as? NSObject else { return nil }
        filter.setValue(1000.0, forKey: "inputRadius")
        filter.setValue(true, forKey: "inputNormalizeEdges")
        return filter
    }
    // Over its set, the set's own size. All of them share one reading of the screen: each with its own had the window server
    // read the whole screen again for each (with the sheets' own below, a quarter of what an app scrolling cost).
    static func layer() -> CALayer? {
        guard AppColorSheet.available, let layer = (NSClassFromString("CABackdropLayer") as? CALayer.Type)?.init(), let filter = filter() else { return nil }
        layer.setValue(true, forKey: "windowServerAware")
        layer.setValue("margin.reach", forKey: "groupName")
        layer.setValue(0.05, forKey: "scale")
        layer.filters = [filter]
        layer.opacity = 0.002 // (less than one step of a colour; none at all and it isn't drawn)
        layer.anchorPoint = .zero
        layer.actions = AppColorSheet.still
        return layer
    }
}

// One backdrop layer and its mesh.
final class AppColorSheet {
    private struct Vertex { var from: CGPoint; var x, y, z: Double }
    private struct Face { var i0, i1, i2, i3: UInt32; var w0, w1, w2, w3: Float }
    private typealias MakeMesh = @convention(c) (AnyClass, Selector, UInt, UnsafeRawPointer, UInt, UnsafeRawPointer, NSString) -> Unmanaged<AnyObject>?
    private static let meshMaker = NSSelectorFromString("meshTransformWithVertexCount:vertices:faceCount:faces:depthNormalization:")

    // Whether this macOS has what it takes (looked up once): never in the tests.
    static let available: Bool = {
        guard !PrivateCalls.inTests, !PublicOnly.on, UserDefaults.standard.object(forKey: "MarginAppColors") as? Bool != false,
              let backdrop = NSClassFromString("CABackdropLayer") as? CALayer.Type, let mesh = NSClassFromString("CAMeshTransform"),
              backdrop.instancesRespond(to: NSSelectorFromString("setWindowServerAware:")),
              backdrop.instancesRespond(to: NSSelectorFromString("setGroupName:")),
              CALayer.instancesRespond(to: NSSelectorFromString("setMeshTransform:")),
              class_getClassMethod(mesh, AppColorSheet.meshMaker) != nil else { return false }
        return AppColorReach.filter() != nil
    }()

    // How far inside its layer a sheet reads: at the layer's own edge what it reads is mixed with nothing.
    nonisolated static let margin: CGFloat = 4

    let layer: CALayer
    private var shown: (CGRect, [Cell])?

    // One part of the layer (`to`) showing what lies at `from`, both in its own points.
    struct Cell: Equatable { var from: CGRect; var to: CGRect }

    // `group`: the sheets of one name share one reading of the screen.
    init?(group: String) {
        guard Self.available, let made = (NSClassFromString("CABackdropLayer") as? CALayer.Type)?.init() else { return nil }
        layer = made
        layer.setValue(true, forKey: "windowServerAware")
        layer.setValue(group, forKey: "groupName")
        layer.anchorPoint = .zero
        layer.actions = AppColorSheet.still
    }
    static let still: [String: any CAAction] = ["position", "bounds", "meshTransform", "hidden", "opacity", "contents", "path", "mask", "sublayers", "colors", "locations"]
        .reduce(into: [:]) { $0[$1] = NSNull() }

    // `frame` in its superlayer; the cells within the layer's bounds, their y as the layer's.
    func show(frame: CGRect, cells: [Cell]) {
        guard frame.width >= 1, frame.height >= 1, !cells.isEmpty else { layer.isHidden = true; shown = nil; return }
        layer.isHidden = false
        if let shown, shown.0 == frame, shown.1 == cells { return }
        shown = (frame, cells)
        var vertices: [Vertex] = [], faces: [Face] = []
        let w = frame.width, h = frame.height
        for c in cells {
            let i = UInt32(vertices.count)
            for (f, t) in [(CGPoint(x: c.from.minX, y: c.from.minY), CGPoint(x: c.to.minX, y: c.to.minY)), (CGPoint(x: c.from.maxX, y: c.from.minY), CGPoint(x: c.to.maxX, y: c.to.minY)),
                           (CGPoint(x: c.from.maxX, y: c.from.maxY), CGPoint(x: c.to.maxX, y: c.to.maxY)), (CGPoint(x: c.from.minX, y: c.from.maxY), CGPoint(x: c.to.minX, y: c.to.maxY))] {
                vertices.append(Vertex(from: CGPoint(x: f.x / w, y: f.y / h), x: t.x / w, y: t.y / h, z: 0))
            }
            faces.append(Face(i0: i, i1: i + 1, i2: i + 2, i3: i + 3, w0: 0, w1: 0, w2: 0, w3: 0))
        }
        guard let type = NSClassFromString("CAMeshTransform"), let method = class_getClassMethod(type, Self.meshMaker) else { return }
        let make = unsafeBitCast(method_getImplementation(method), to: MakeMesh.self)
        guard let transform = make(type, Self.meshMaker, UInt(vertices.count), vertices, UInt(faces.count), faces, "none")?.takeUnretainedValue() else { return }
        layer.frame = frame
        layer.setValue(transform, forKey: "meshTransform")
    }
}

// The page around an app's window, all of it one colour, the app's own background as it is now: of the colours at three of the
// window's corners the middle one, each of red, green and blue on its own, blended by the window server. One corner over
// something else (a sidebar, a toolbar's end, a photo or a line of text scrolled there) is outvoted by the other two, and
// nothing can run out across the page. (It first carried each edge on outwards, a sidebar's too. Calculator's history is
// glass, a little different at each point of its edge: patches and stripes over half the page, and its keys' colours
// streaked across it as it opened. Tirth, 2026-12-22.)
final class AppColorFill {
    static var available: Bool { AppColorSheet.available }

    // The greater of (the lesser of two corners) and (the third, no more than the greater of them): the middle one.
    private let low = CALayer(), first, second, third, lowFirst, lowSecond: AppColorSheet, reaches: [CALayer]
    let layer = CALayer()
    private var shown: Plan?

    init?() {
        // (They share one reading of the screen: with one each, an app scrolling cost the GPU about four times as much more.)
        let group = "margin.around." + UUID().uuidString, sheets = (0..<5).compactMap { _ in AppColorSheet(group: group) }
        reaches = (0..<4).compactMap { _ in AppColorReach.layer() }
        guard sheets.count == 5, reaches.count == 4 else { return nil }
        (first, second, third, lowFirst, lowSecond) = (sheets[0], sheets[1], sheets[2], sheets[3], sheets[4])
        for l in [layer, low] { l.anchorPoint = .zero; l.actions = AppColorSheet.still }
        second.layer.compositingFilter = "lightenBlendMode"
        third.layer.compositingFilter = "darkenBlendMode"
        lowSecond.layer.compositingFilter = "darkenBlendMode"
        low.compositingFilter = "lightenBlendMode"
        for l in [lowFirst.layer, lowSecond.layer] { low.addSublayer(l) }
        for l in [first.layer, second.layer, third.layer, low] + reaches { layer.addSublayer(l) }
    }

    // `frame` in its superlayer; the window within it, y from the bottom.
    // (`above`: a page whose window's title bar lies over it: that strip alone. `beside`: such a one's sides and what's under it.)
    // (`but`: what lies over the window, a preview's card.)
    func show(frame: CGRect, window: CGRect, sizing: Bool = false, above: Bool = false, beside: Bool = false, but: CGRect? = nil) {
        if layer.frame != frame { layer.frame = frame }
        let next = above ? Self.above(window, in: frame.size) : beside ? Self.beside(window, in: frame.size) : Self.around(window, in: frame.size, sizing: sizing, but: but)
        guard next != shown else { return }
        shown = next
        for l in [first, second, third, lowFirst, lowSecond].map(\.layer) + [low] + reaches { l.isHidden = next == nil }
        guard let next else { return }
        low.frame = CGRect(origin: .zero, size: frame.size)
        for (i, sheets) in [[first, lowFirst], [second, lowSecond], [third]].enumerated() {
            // (Each one's own layer only just round its corner's spot, what it draws far outside it: the least to read.)
            let spot = next.spots[i], own = spot.insetBy(dx: -2 * AppColorSheet.margin, dy: -2 * AppColorSheet.margin)
            let cells = next.parts.map { AppColorSheet.Cell(from: spot.offsetBy(dx: -own.minX, dy: -own.minY), to: $0.offsetBy(dx: -own.minX, dy: -own.minY)) }
            for s in sheets { s.show(frame: own, cells: cells) }
        }
        for (i, reach) in reaches.enumerated() { reach.isHidden = i >= next.parts.count; if i < next.parts.count { reach.frame = next.parts[i] } }
    }

    // What's drawn round a window, `window` its bounds within `size`: the three spots read (two on the right, by the bottom
    // corner and further in along the top; the bottom left corner: a sidebar is on the left, a toolbar on top), and the
    // page's four parts, over its rim too. Nil: too small a window. Each spot is clear of the light line the window server
    // draws round a window, of its corner's curve and of a scroll bar. (Not two at the right edge: an app that sizes its
    // own window has left that edge a frame or two before this is told, and the page took the colour behind it by turns.
    // While it does, `sizing`, neither is.)
    struct Plan: Equatable { var spots: [CGRect]; var parts: [CGRect] }
    // A page's top edge carried on up to its card's: three spots of its first line, by both ends and between them (a line of
    // text or a picture that passes under one is outvoted).
    nonisolated static func above(_ page: CGRect, in size: CGSize) -> Plan? {
        let p = page.intersection(CGRect(origin: .zero, size: size))
        guard p.width > 120, p.height > 40, size.height - p.maxY > 0.5 else { return nil }
        func at(_ x: CGFloat) -> CGRect { CGRect(x: x - 0.25, y: p.maxY - 1.25, width: 0.5, height: 0.5) }
        return Plan(spots: [at(p.maxX - 24), at(p.minX + (p.width * 0.3).rounded()), at(p.minX + 3)],
                    parts: [CGRect(x: 0, y: p.maxY - 0.5, width: size.width, height: size.height - p.maxY + 0.5)])
    }
    // Its sides, where its window doesn't reach its card's (it comes late as the page area changes), and under it: in its own
    // background, as round an app, up to its first line.
    nonisolated static func beside(_ page: CGRect, in size: CGSize) -> Plan? {
        guard var plan = around(page, in: size, sizing: true) else { return nil }
        let p = page.intersection(CGRect(origin: .zero, size: size))
        plan.parts = [CGRect(x: 0, y: 0, width: p.minX + 1, height: p.maxY), CGRect(x: p.maxX - 1, y: 0, width: size.width - p.maxX + 1, height: p.maxY),
                      CGRect(x: 0, y: 0, width: size.width, height: p.minY + 1)].filter { $0.width > 1.25 && $0.height > 1.25 }
        return plan.parts.isEmpty ? nil : plan
    }
    // (`but`: what lies over the window. A spot under it is read elsewhere: another of the corners, or a middle of an edge. None
    // clear of it, the window isn't seen: nil.)
    nonisolated static func around(_ window: CGRect, in size: CGSize, sizing: Bool = false, but: CGRect? = nil) -> Plan? {
        let corner: CGFloat = 10, spot = CGSize(width: 20, height: 6)
        let page = CGRect(origin: .zero, size: size), w = window.intersection(page)
        guard w.width > 3 * spot.width, w.height > 4 * corner else { return nil }
        func at(_ x: CGFloat, _ y: CGFloat) -> CGRect { CGRect(x: x - 0.25, y: y - 0.25, width: 0.5, height: 0.5) }
        let inner = w.insetBy(dx: corner, dy: corner), left = w.minX + (sizing ? max(spot.width, (w.width * 0.15).rounded()) : spot.width)
        let within = w.maxX - max(spot.width, (w.width * 0.3).rounded()), right = sizing ? within : w.maxX - spot.width
        // (Each a point over the next: an edge is drawn softened, and two that only meet let what's under them through.)
        // (Sized, the upper one in the middle: with its title bar's and one over a line of text, two of three were dark, and so was
        // the strip beside a window that came late, 2026-12-24.)
        var spots = [at(right, w.minY + spot.height), at(within, sizing ? w.midY : w.maxY - spot.height), at(left, w.minY + spot.height)]
        if let over = but?.insetBy(dx: -8, dy: -8), spots.contains(where: over.intersects) {
            let (low, high) = (w.minY + spot.height, w.maxY - spot.height), (first, last) = (w.minX + spot.width, w.maxX - spot.width)
            let clear = (spots + [at(last, high), at(first, high), at(w.midX, low), at(last, w.midY), at(first, w.midY), at(w.midX, high)]).filter { !over.intersects($0) }
            guard !clear.isEmpty else { return nil }
            spots = (0..<3).map { clear[min($0, clear.count - 1)] }
        }
        return Plan(spots: spots,
                    parts: [CGRect(x: 0, y: 0, width: size.width, height: inner.minY + 1),
                            CGRect(x: 0, y: inner.maxY - 1, width: size.width, height: size.height - inner.maxY + 1),
                            CGRect(x: 0, y: inner.minY, width: inner.minX, height: inner.height),
                            CGRect(x: inner.maxX, y: inner.minY, width: size.width - inner.maxX, height: inner.height)])
    }
}

// An app's three buttons painted out: each filled from what lies right round it, each side blended into the others, live.
// Only the buttons: around and between them is the app's own window, so what it shows through its toolbar (a list sliding
// under it) is still seen there, and goes on across them.
final class AppColorPatch: NSView {
    nonisolated static let grow: CGFloat = 1.5 // past a button's bounds: its softened edge
    nonisolated static let gap: CGFloat = 1 // the line past that it's read from
    nonisolated enum Side: CaseIterable { case below, above, left, right }

    // What lies on one side of each button drawn across it, less and less of it further away: from above it to its foot,
    // over what comes from below; from its left and its right to its middle, over both.
    private final class Fill {
        let side: Side, sheet: AppColorSheet, layer = CALayer(), mask = CALayer()
        private var fades: [CAGradientLayer] = []
        init(_ side: Side, _ sheet: AppColorSheet) {
            (self.side, self.sheet) = (side, sheet)
            for l in [layer, mask] { l.anchorPoint = .zero; l.actions = AppColorSheet.still }
            layer.addSublayer(sheet.layer)
            if side != .below { layer.mask = mask }
        }
        func show(_ buttons: [CGRect], in bounds: CGRect, within: CGRect?, rows: [AppColorSheet.Cell] = []) {
            layer.frame = bounds
            mask.frame = bounds
            sheet.show(frame: bounds, cells: rows.isEmpty ? AppColorPatch.cells(buttons, side, within: within) : rows)
            guard side != .below else { return }
            while fades.count < buttons.count {
                let fade = CAGradientLayer()
                fade.actions = AppColorSheet.still
                fade.colors = [CGColor(gray: 0, alpha: 1), CGColor(gray: 0, alpha: 0)]
                (fade.startPoint, fade.endPoint) = side == .above ? (CGPoint(x: 0.5, y: 1), CGPoint(x: 0.5, y: 0))
                    : side == .left ? (CGPoint(x: 0, y: 0.5), CGPoint(x: 0.5, y: 0.5)) : (CGPoint(x: 1, y: 0.5), CGPoint(x: 0.5, y: 0.5))
                mask.addSublayer(fade)
                fades.append(fade)
            }
            for (i, fade) in fades.enumerated() {
                fade.isHidden = i >= buttons.count
                if i < buttons.count { fade.frame = buttons[i].insetBy(dx: -AppColorPatch.grow, dy: -AppColorPatch.grow) }
            }
        }
    }
    private let shape = CAShapeLayer(), fills: [Fill], reach: CALayer
    private var shown: ([CGRect], CGRect?, CGRect?, Moving) = ([], nil, nil, .no), over: CGRect?

    static func make() -> AppColorPatch? {
        let group = "margin.buttons." + UUID().uuidString
        let fills = Side.allCases.compactMap { side in AppColorSheet(group: group).map { Fill(side, $0) } }
        guard fills.count == Side.allCases.count, let reach = AppColorReach.layer() else { return nil }
        return AppColorPatch(fills, reach)
    }
    private init(_ fills: [Fill], _ reach: CALayer) {
        (self.fills, self.reach) = (fills, reach)
        super.init(frame: .zero)
        wantsLayer = true
        shape.actions = AppColorSheet.still
        layer?.mask = shape
        for f in fills { layer?.addSublayer(f.layer) }
        layer?.addSublayer(reach)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    // Whether `buttons` are the places of a window on the move, and which way it goes.
    nonisolated enum Moving { case no, across, upOrDown }
    // `buttons` in its superview's points (y from the bottom), painted out only `within` the part of it that shows the window.
    // `moving`: they're the places of a window on the move, where it was and where it goes, and it's at one of them. From
    // below alone then: at the other place their left side can lie outside the window and their upper one on its round
    // corner, and what's behind the window was drawn across the title bar. Up or down, each row from its own (`rows`).
    // `from`: the part they may be filled from (nil: that one). `but`: what lies over the window (a preview's card).
    func cover(_ buttons: [CGRect], within: CGRect? = nil, from: CGRect? = nil, but: CGRect? = nil, moving: Moving = .no) {
        guard let part = Self.part(buttons) else { isHidden = true; return }
        for f in fills where f.side != .below && f.layer.isHidden != (moving != .no) { f.layer.isHidden = moving != .no }
        isHidden = false
        if frame != part { frame = part }
        let local = buttons.map { $0.offsetBy(dx: -part.minX, dy: -part.minY) }, bounds = CGRect(origin: .zero, size: part.size)
        // (Nil: neither they nor the lines they're read from reach past it.)
        let far = Self.grow + Self.gap
        func cut(_ r: CGRect?) -> CGRect? { r.map { $0.offsetBy(dx: -part.minX, dy: -part.minY) }.flatMap { w in local.allSatisfy { w.contains($0.insetBy(dx: -far, dy: -far)) } ? nil : w } }
        let clip = cut(within), read = cut(from ?? within)
        let card = but.map { $0.offsetBy(dx: -part.minX, dy: -part.minY) }.flatMap { $0.intersects(bounds) ? $0 : nil }
        guard local != shown.0 || clip != shown.1 || read != shown.2 || moving != shown.3 || card != over else { return }
        (shown, over) = ((local, clip, read, moving), card)
        let path = CGMutablePath()
        for b in local { path.addEllipse(in: b.insetBy(dx: -Self.grow, dy: -Self.grow)) }
        shape.frame = bounds
        let seen = clip.map { path.intersection(CGPath(rect: $0, transform: nil)) } ?? path
        shape.path = card.map { seen.subtracting(CGPath(rect: $0, transform: nil)) } ?? seen
        reach.frame = bounds
        let rows = moving == .upOrDown ? Self.rows(local, within: read) : []
        for f in fills { f.show(local, in: bounds, within: read, rows: f.side == .below ? rows : []) }
    }
    // The places of a window that goes up or down: each row drawn from its own colour, just right of the last button (or left
    // of the first), at whatever height the window is by then. (From the line below each place they were filled with the
    // app's own body on its title bar, and with the title bar on its body: dots all through a drag of a stacked split's
    // divider, 2026-12-24.) None where neither line is the window's.
    nonisolated static func rows(_ buttons: [CGRect], within: CGRect? = nil) -> [AppColorSheet.Cell] {
        let all = buttons.reduce(CGRect.null) { $0.union($1) }
        guard !all.isNull else { return [] }
        let to = all.insetBy(dx: -grow, dy: -grow)
        let lines = [CGRect(x: to.maxX, y: to.minY, width: gap, height: to.height), CGRect(x: to.minX - gap, y: to.minY, width: gap, height: to.height)]
        guard let line = lines.first(where: { l in within.map { l.minX >= $0.minX && l.maxX <= $0.maxX } != false }) else { return [] }
        return [.init(from: line.insetBy(dx: gap / 4, dy: 0), to: to), .init(from: line, to: line)]
    }
    // What they and the lines they're read from take.
    nonisolated static func part(_ buttons: [CGRect]) -> CGRect? {
        let all = buttons.reduce(CGRect.null) { $0.union($1) }
        guard !all.isNull, all.width > 0, all.height > 0 else { return nil }
        let past = grow + gap + AppColorSheet.margin
        return all.insetBy(dx: -past, dy: -past)
    }
    // Every button drawn from the half point line on one side of it (y from the bottom), and that line where it is.
    // (A layer reads only within what it draws: the line is drawn as it is, outside the shape.)
    // While one app takes another's place both apps' buttons are painted out, and one's lie over the lines round the
    // other's: such a line isn't read (the new app's red, yellow and green were smeared where the last one's had been,
    // for up to six frames, 2026-12-22). What's under the other sides is always drawn: from the first side that's clear.
    // `within`: past it is Margin's own ground, which a layer reads as well: no line from there.
    nonisolated static func cells(_ buttons: [CGRect], _ side: Side, within: CGRect? = nil) -> [AppColorSheet.Cell] {
        buttons.flatMap { b -> [AppColorSheet.Cell] in
            let to = b.insetBy(dx: -grow, dy: -grow), others = buttons.filter { $0 != b }.map { $0.insetBy(dx: -grow, dy: -grow) }
            // (Two that lie over each other so that none of its own is clear: past them both.)
            var clump = to
            func line(_ side: Side) -> CGRect {
                switch side {
                case .above: CGRect(x: to.minX, y: clump.maxY, width: to.width, height: gap)
                case .below: CGRect(x: to.minX, y: clump.minY - gap, width: to.width, height: gap)
                case .left: CGRect(x: to.minX - gap, y: to.minY, width: gap, height: to.height)
                case .right: CGRect(x: to.maxX, y: to.minY, width: gap, height: to.height)
                }
            }
            func clear(_ side: Side) -> Bool {
                let line = line(side)
                return !others.contains { $0.intersects(line) } && within.map { w in
                    // (Above and below it's as wide as the button: enough that some of it shows.)
                    switch side {
                    case .above, .below: line.minY >= w.minY && line.maxY <= w.maxY
                    case .left, .right: line.minX >= w.minX && line.maxX <= w.maxX
                    }
                } != false
            }
            let read: Side
            if side == .below {
                if let own = [Side.below, .above, .left, .right].first(where: clear) { read = own } else {
                    clump = others.filter { $0.intersects(to) }.reduce(to) { $0.union($1) }
                    read = [.below, .above].first(where: clear) ?? .below
                }
            } else if clear(side) { read = side } else { return [] }
            let line = line(read), from: CGRect
            switch read {
            case .above, .below: from = line.insetBy(dx: 0, dy: gap / 4)
            case .left, .right: from = line.insetBy(dx: gap / 4, dy: 0)
            }
            return [.init(from: from, to: to), .init(from: line, to: line)]
        }
    }
}
