// Margin's own Desktop called "Margin" in Mission Control.
//
// macOS numbers its Desktops and lets nobody name one, neither a person nor an app. So while Mission Control is open a
// small window of Margin's with its name on it lies over that number, in its very place: read through Accessibility from
// macOS's own row (`DesktopCalls.Plate`). Presses go through it. A row that isn't as known (another macOS): none, and the
// number stays as macOS has it.
//
// The row comes down from over the display's top edge with the fingers, and goes back up there; Accessibility gives the place
// it comes to rest in from the start. So the name goes along with it by the row's own motion (`Slide`, measured on 27.3).
//
// Nothing runs meanwhile. Mission Control is known of
// - as the fingers begin to swipe (SwipeTap): the name is there from the row's first moment;
// - opened any other way (its key, a corner of the screen, the Dock): it puts "transient" windows away, and macOS says so
//   of Margin's `sentry`, a point of a window, nearly clear (27.3, 2026-12-23: 0.3 s after the row came, when it's at rest).
//   There's no other notice of it left: the Dock's (`AXExposeShowAllWindows`) isn't sent any more, and Accessibility's own
//   tell nothing of the row. It's only ever on the Desktop shown, put there a moment after that one has come: on every
//   Desktop, as it was at first, it was Margin's window on an empty one too, so macOS made Margin the app in front there
//   and went back to its Desktop, or brought its panel along (a swipe there, the last app on it quit or hidden).
import AppKit

// Something on its way to where it belongs as macOS's own things go there: a spring with nothing to swing.
nonisolated struct Settling: Equatable {
    private(set) var at: Double, speed = 0.0
    init(_ at: Double) { self.at = at }

    // (The spring's own course over that time, whatever the display's pace.)
    mutating func step(_ dt: Double, to: Double, _ w: Double) {
        let d = at - to, v = speed + w * d, fall = exp(-w * dt)
        at = to + (d + v * dt) * fall
        speed = (speed - w * v * dt) * fall
        if abs(at - to) < 0.003, abs(speed) < 0.05 { (at, speed) = (to, 0) }
    }
    func isStill(at to: Double) -> Bool { at == to && speed == 0 }
}

// How far the row is up over the display's top edge (0: at rest, 1: all of it), a step at a time. It goes after the fingers, and
// once they're off to where it ends, more slowly (27.3, 2026-12-24: filmed at four speeds and held at four places, within
// three points).
nonisolated struct Slide: Equatable {
    private var its: Settling
    var up: Double { its.at }
    init(up: Double) { its = Settling(up) }

    // `fingers`: how far their swipe is. `open`: Mission Control was as they came down, or is as it's left alone.
    mutating func step(_ dt: Double, fingers: Double?, open: Bool) {
        if let far = fingers.map({ min(1, abs($0)) }) { its.step(dt, to: open ? far : 1 - far, 50) } else { its.step(dt, to: open ? 0 : 1, 25) }
    }
    func isStill(open: Bool) -> Bool { its.isStill(at: open ? 0 : 1) }
}

final class DesktopName {
    private let own: OwnDesktop
    private let sentry: NSPanel
    private lazy var cover = Cover()
    private var notes: [(from: NotificationCenter, NSObjectProtocol)] = []
    private var looking = false, isOpen = false, shown: DesktopCalls.Plate?, seen: DesktopCalls.Plate?
    private let queue = DispatchQueue(label: "margin.desktop-name", qos: .userInteractive)
    var overview: (Bool) -> Void = { _ in } // Mission Control's row there, and gone: the moment it begins to close
    var closed: () -> Void = {} // it's over: Desktops may have come and gone
    // The swipe in and out of it, heard as it begins.
    var fingers: Fingers?
    private var slide: Slide?, wasOpen = false, pace: CADisplayLink?, last = 0.0
    private var turn: (from: CGPoint, left: Settling)? // the row opens to its pictures, or closes to its names: where the name was, and how much of the way is left
    private var aside = Settling(0) // the pictures of an opened one back to its middle as Mission Control closes
    private static let easy = 16.5 // (how fast both are)
    private var late = 0.0 // (an open row sets off a little after the fingers)
    private var way = 1.0 // the swipe that opened it: up, or down for the front app's windows alone

    fileprivate static func window(_ rect: NSRect, level: NSWindow.Level, _ behavior: NSWindow.CollectionBehavior) -> NSPanel {
        let p = NSPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = level
        p.collectionBehavior = behavior.union([.fullScreenAuxiliary, .ignoresCycle])
        (p.isOpaque, p.hasShadow, p.backgroundColor, p.animationBehavior) = (false, false, .clear, .none)
        (p.isReleasedWhenClosed, p.hidesOnDeactivate, p.canHide, p.ignoresMouseEvents) = (false, false, false, true)
        return p
    }

    init(_ own: OwnDesktop) {
        self.own = own
        // (Over the band at the top and what else is Margin's: it's told as unseen when something covers it too.)
        let edge = NSScreen.screens.first?.frame ?? .zero
        sentry = Self.window(NSRect(x: edge.minX, y: edge.midY, width: 2, height: 2), level: NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1), [.transient, .moveToActiveSpace])
        sentry.backgroundColor = NSColor(white: 0.5, alpha: 0.02) // (none at all and macOS doesn't count it as seen)
        let spaces = NSWorkspace.shared.notificationCenter
        notes = [(.default, NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: sentry, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.changed() } }),
                 (spaces, spaces.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.follows() } })]
        stands()
    }
    // (Both on the Desktop shown, a moment after that has come.)
    private func stands() {
        sentry.orderFrontRegardless()
        cover.waits(on: screen)
    }
    private var screen: NSScreen? {
        own.display.flatMap { id in NSScreen.screens.first { ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == id } } ?? NSScreen.screens.first
    }
    deinit { for (center, note) in notes { center.removeObserver(note) } }

    private var spaces = 0
    private func follows() {
        sentry.orderOut(nil)
        if slide == nil { cover.leaves() }
        spaces += 1
        let mine = spaces
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in if let self, mine == spaces { stands() } }
    }

    // (Unseen for any other reason, a display asleep: Mission Control isn't open, and that's the end of it.)
    private func changed() {
        if sentry.isVisible, !sentry.occlusionState.contains(.visible) { look() }
    }
    func swiped(_ what: DockSwipe.Heard) {
        switch what {
        case .up: swiped()
        // (Every window goes along with its Desktop then, one that's on all of them too, and the row stands still.)
        case .across: if isOpen { crossing += 1; isCrossing = true; cover.hide() }
        case .landed:
            let mine = crossing
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in if let self, mine == crossing { isCrossing = false; draw() } }
        }
    }
    private var crossing = 0, isCrossing = false

    // The fingers have begun to go up or down.
    private func swiped() {
        guard !own.isAtWork, own.there else { return }
        wasOpen = isOpen
        if slide == nil, !wasOpen { slide = Slide(up: 1) }
        late = wasOpen ? shown?.opened == true ? 0.05 : 0.015 : 0
        look()
        runs()
    }

    private func look() {
        guard !looking, !own.isAtWork, let reader = own.plate() else { return }
        looking = true
        queue.async { [weak self] in
            var last: DesktopCalls.Plate?, missing = 0, known = false
            let t0 = ProcessInfo.processInfo.systemUptime
            func tell(_ plate: DesktopCalls.Plate?) { last = plate; DispatchQueue.main.async { MainActor.assumeIsolated { self?.show(plate) } } }
            // (Its row can still be on its way; one that never comes isn't as known. Gone for two looks: closed, or a
            // Desktop just made or taken away.)
            while true {
                let been = ProcessInfo.processInfo.systemUptime - t0
                if let now = reader.read() {
                    (missing, known) = (0, true)
                    if now != last { tell(now) }
                } else {
                    missing += 1
                    if last != nil { tell(nil) }
                    if missing > 3, !known && been > 0.6 || !DesktopCalls.isOpen { break }
                }
                usleep(been < 20 ? 8_000 : 25_000)
            }
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.show(nil); self?.looking = false; self?.closed() } }
        }
    }

    // What Mission Control's row says. Nil: there's none, or it has begun to close.
    private func show(_ plate: DesktopCalls.Plate?) {
        let was = isOpen
        if isOpen != (plate != nil) { isOpen.toggle(); overview(isOpen) }
        seen = own.isAtWork ? nil : plate // (Margin's own, under its cover)
        if own.isAtWork { return ends() }
        if let plate, !was {
            Diagnostics.note("own Desktop: its name in Mission Control, over \"\(plate.name)\"\(slide == nil ? "" : ", from the swipe's first moment")")
            if slide == nil { slide = Slide(up: 0) } // (no swipe: it's at rest by now)
            cover.everywhere(true)
        }
        if let plate, plate != shown {
            if let shown, shown.opened != plate.opened, slide?.up == 0 { turn = (place(of: shown), Settling(1)) }
            shown = plate
            draw()
        }
        if was != isOpen || fingers?.now != nil || turn != nil { runs() }
    }
    private func ends() {
        pace?.invalidate()
        (pace, slide, shown, turn, aside, isCrossing) = (nil, nil, nil, nil, Settling(0), false)
        cover.hide()
        cover.everywhere(false)
        way = 1
    }

    // ---- along with the row ----

    private func runs() {
        guard pace == nil, slide != nil else { return }
        last = 0
        pace = screen?.displayLink(target: self, selector: #selector(steps))
        pace?.add(to: .main, forMode: .common)
    }
    @objc private func steps(_ link: CADisplayLink) {
        guard var its = slide else { return ends() }
        let far = fingers?.now, dt = last == 0 ? link.duration : link.targetTimestamp - last
        last = link.targetTimestamp
        // (The fingers off, it's macOS's word whether it opens; no row yet: nothing to be seen of it either. On the way it came
        // from there's nothing more to open.)
        let open = far == nil ? seen != nil : wasOpen
        if let far, !wasOpen, far != 0 { way = far < 0 ? -1 : 1 }
        let on = max(0, min(dt, 0.1) - late), goes = far.map { wasOpen ? max(0, -$0 * way) : max(0, $0 * way) }
        its.step(on, fingers: goes, open: open)
        slide = its
        let closes = goes.map { wasOpen && $0 > 0 } ?? (!open && shown != nil)
        late = max(0, late - dt)
        aside.step(on, to: closes ? 1 : 0, Self.easy)
        turn?.left.step(on, to: 0, Self.easy)
        if turn?.left.isStill(at: 0) == true { turn = nil }
        draw()
        guard far == nil, turn == nil, its.isStill(open: open), !open || aside.isStill(at: 0) else { return }
        if open { pace?.invalidate(); pace = nil } else { ends() }
    }

    private func place(of plate: DesktopCalls.Plate) -> CGPoint {
        let to = CGPoint(x: plate.middle.x + plate.aside * aside.at, y: plate.baseline)
        return turn.map { CGPoint(x: to.x + ($0.from.x - to.x) * $0.left.at, y: to.y + ($0.from.y - to.y) * $0.left.at) } ?? to
    }

    private func draw() {
        guard !isCrossing, let plate = shown, let slide else { return }
        let up = min(1, max(0, slide.up)), at = place(of: plate), still = up == 0 && turn == nil && at.x == plate.middle.x
        // (As dim on its own Desktop as the row's names, which are under the black strip at the top while that fades.)
        cover.show(plate, still: still, turns: turn != nil, off: CGSize(width: at.x - plate.middle.x, height: at.y - plate.baseline - up * plate.rise), light: plate.lit ? 1 - 0.7 * up : 1)
    }
}

// (As the row's own names are drawn. Smoothed, as text is on most Macs, this one looked bold beside them.)
private final class Plain: NSTextField {
    override func draw(_ dirtyRect: NSRect) {
        NSGraphicsContext.current?.cgContext.setAllowsFontSmoothing(false)
        super.draw(dirtyRect)
    }
}

// What lies over the number, and Margin's name on that: one window along the display's top edge, on the Desktop shown and empty
// until it's of use. It stays where it is, what's in it goes along with the row: moved itself, macOS drew it a tenth of a second
// late there, and one ordered in then it fades in, over a quarter of a second.
//
// - The number softened away by glass that has no colour of its own (`clears`): the row's exactly, whatever is behind it, where
//   every material as macOS has them makes a patch with an edge (2026-12-24: clear glass darker, an effect view grey).
// - Its letters under that in a grey, so their white isn't spread out in it. (A tenth of what's softened there: whichever grey
//   it is hardly matters.) Not on the way, when they're a little ahead or behind.
// - The Desktop shown has its number on a light pill, in a closed row: then it's all of the pill, to its very edge.
private final class Cover {
    private let panel: NSPanel, ink = Plain(labelWithString: ""), back = NSView(), glass: NSView, shape = CALayer(), text = Plain(labelWithString: "Margin")
    private var made: CoverShape?, inked: (String, CGFloat, Bool)?

    init() {
        panel = DesktopName.window(NSRect(x: 0, y: 0, width: 400, height: Self.deep), level: NSWindow.Level(rawValue: Int(CGShieldingWindowLevel())), [.stationary, .moveToActiveSpace]) // (a stationary one doesn't count as covered)
        if #available(macOS 26, *) {
            let g = NSGlassEffectView()
            (g.style, g.cornerRadius) = (.clear, 0)
            glass = g
        } else { glass = NSView() }
        glass.appearance = NSAppearance(named: .darkAqua) // (its names are white on any picture)
        panel.contentView?.wantsLayer = true
        back.wantsLayer = true
        back.layer?.mask = shape
        back.addSubview(glass)
        text.textColor = .white
        for v in [ink, back, text] { panel.contentView?.addSubview(v) }
        hide()
    }
    static let deep: CGFloat = 200 // (an opened row is 165 high)
    func waits(on screen: NSScreen?) {
        guard let f = screen?.frame else { return }
        let its = NSRect(x: f.minX, y: f.maxY - Self.deep, width: f.width, height: Self.deep)
        if panel.frame != its { panel.setFrame(its, display: false) }
        panel.orderFrontRegardless()
    }
    // While Mission Control is open: on every Desktop, or it would slide away with the one shown as another is swiped to.
    func everywhere(_ on: Bool) {
        let its: NSWindow.CollectionBehavior = on ? .canJoinAllSpaces : .moveToActiveSpace
        guard !panel.collectionBehavior.contains(its) else { return }
        panel.collectionBehavior = panel.collectionBehavior.subtracting([.canJoinAllSpaces, .moveToActiveSpace]).union(its)
    }
    func hide() { for v in [ink, back, text] { v.isHidden = true } }
    func leaves() { hide(); panel.orderOut(nil) }

    // The glass's own filter taken for what it is without its colours, its edge's bend and its light: what's behind it softened.
    // (macOS makes it anew now and then: looked at each time. Not as known, another macOS: clear glass as it comes.)
    private static let neutral: [String: Any] = ["inputFaceColorMatrixWhite": 1.0, "inputFaceColorMatrixBlack": 0.0, "inputFaceColorMatrixFillColor": CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 0),
                                                 "inputInnerRefractionAmount": 0.0, "inputKeyFillHighlightAmount": 0.0, "inputBlurRadius": 12.0]
    private weak var its: CALayer?
    private func clears() {
        func find(_ l: CALayer) -> CALayer? { Self.filter(of: l) != nil ? l : l.sublayers?.lazy.compactMap(find).first }
        if its.map({ Self.filter(of: $0) == nil }) ?? true { its = glass.layer.flatMap(find) }
        guard let its, let f = Self.filter(of: its), (f.value(forKey: "inputFaceColorMatrixWhite") as? Double) != 1,
              let keys = f.value(forKey: "inputKeys") as? [String], Self.neutral.keys.allSatisfy(keys.contains) else { return }
        for (k, v) in Self.neutral { its.setValue(v, forKeyPath: "filters.glassBackground." + k) }
    }
    private static func filter(of l: CALayer) -> NSObject? {
        l.filters?.lazy.compactMap { $0 as? NSObject }.first { $0.responds(to: NSSelectorFromString("inputKeys")) && $0.responds(to: NSSelectorFromString("name")) && $0.value(forKey: "name") as? String == "glassBackground" }
    }

    // `off`: how far from where the row's at rest it is (points, down). `turns`: the row opens or closes.
    func show(_ plate: DesktopCalls.Plate, still: Bool, turns: Bool, off: CGSize, light: Double) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        let window = ScreenGeometry.appKitRect(panel.frame), scale = panel.backingScaleFactor
        func fine(_ v: CGFloat) -> CGFloat { (v * scale).rounded() / scale } // (whole points of the display)
        func put(_ label: NSTextField, baseline: CGFloat) {
            label.setFrameOrigin(NSPoint(x: fine(plate.middle.x + off.width - window.minX - label.frame.width / 2), y: fine(window.maxY - baseline - off.height) - label.baselineOffsetFromBottom))
        }
        if text.font?.pointSize != plate.size { text.font = .systemFont(ofSize: plate.size); text.sizeToFit() }
        let pill = plate.lit && !plate.opened && !turns
        if inked.map({ $0 != (plate.name, plate.size, pill) }) ?? true {
            inked = (plate.name, plate.size, pill)
            let grey = NSColor(white: pill ? 0.75 : 0.55, alpha: 1)
            ink.attributedStringValue = NSAttributedString(string: plate.name, attributes: [.font: NSFont.systemFont(ofSize: plate.size), .foregroundColor: grey, .strokeColor: grey, .strokeWidth: -6]) // (a touch heavier than they are)
            ink.sizeToFit()
        }
        func wide(_ s: String) -> CGFloat { (s as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: plate.size)]).width }
        let to = CoverShape(plate, own: wide("Margin"), number: wide(plate.name), pill: pill, still: still, turns: turns)
        back.frame = NSRect(x: fine(to.area.minX + off.width - window.minX), y: fine(window.maxY - to.area.maxY - off.height), width: to.area.width, height: to.area.height)
        (shape.frame, glass.frame) = (back.bounds, back.bounds)
        if made != to { (made, shape.contents) = (to, to.mask(scale: scale)) }
        put(text, baseline: plate.baseline)
        put(ink, baseline: plate.baseline)
        text.alphaValue = light
        (back.isHidden, text.isHidden, ink.isHidden) = (false, false, !still)
        back.layoutSubtreeIfNeeded()
        clears()
    }
}

// Which points of the glass are seen (points, from the main display's top left): all of `whole`, less and less over `edge` past it.
struct CoverShape: Equatable {
    let area: CGRect, whole: CGRect, edge: CGFloat, round: CGFloat

    // On the way it goes on above and below the number, which is a little ahead or behind.
    init(_ plate: DesktopCalls.Plate, own: CGFloat, number: CGFloat, pill: Bool, still: Bool, turns: Bool) {
        if pill {
            // (Only what's in its area is softened: nothing of the row into the pill.)
            (whole, edge, round) = (plate.pill(number: number).insetBy(dx: still ? 0 : -0.5, dy: still ? 0 : -3.5), 0, 5)
            area = whole.integral
        } else {
            // (The names of an opened row have their pictures right above them: none of those into it.)
            let letters = plate.cover(own, number: number)
            (whole, edge, round) = (letters.insetBy(dx: still ? 0 : -6, dy: still ? 0 : turns ? -4 : -3), plate.opened ? 3 : 4, 0)
            area = whole.insetBy(dx: -8, dy: -edge).integral
        }
    }
    func part(_ x: Double, _ y: Double) -> Double {
        if edge > 0 {
            let dx = max(whole.minX - x, x - whole.maxX, 0), dy = max(whole.minY - y, y - whole.maxY, 0)
            let t = max(0, 1 - (dx * dx + dy * dy).squareRoot() / edge)
            return t * t * (3 - 2 * t)
        }
        // (A point of the display wide where it ends.)
        let dx = max(whole.minX + round - x, x - whole.maxX + round, 0), dy = max(whole.minY + round - y, y - whole.maxY + round, 0)
        let far = round - (dx > 0 && dy > 0 ? (dx * dx + dy * dy).squareRoot() : max(dx, dy))
        return min(1, max(0, far * 2 + 0.5))
    }
    func mask(scale: CGFloat) -> CGImage? {
        let w = Int(area.width * scale), h = Int(area.height * scale)
        guard w > 0, h > 0, let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
              let its = c.data?.bindMemory(to: UInt8.self, capacity: w * h * 4) else { return nil }
        for y in 0..<h { // (from the top)
            for x in 0..<w { its[(y * w + x) * 4 + 3] = UInt8(255 * part(area.minX + (Double(x) + 0.5) / scale, area.minY + (Double(y) + 0.5) / scale)) }
        }
        return c.makeImage()
    }
}
