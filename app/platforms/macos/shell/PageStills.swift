// A page's own picture in its place while Safari's toolbar is in (HostSafari `overToolbar`), so nothing in Margin moves.
//
// A site's settings and an extension's panel open from Safari's toolbar only. It's shown for as long as one is open, out of
// sight, and as macOS lets no window lie higher, every page of Safari's starts lower meanwhile, and is a little shorter.
// Over each of them is its picture as it was, taken by its profile's copy (`hostPicture`: the browser's own call, no screen
// recording), open only where that panel is. What goes on in the page, a video, is drawn in it four times a second
// (`StillPicture`). A press anywhere but in the panel closes it, as Safari's own does: none reaches the page underneath,
// which isn't where it seems to be. The pictures go once each page is back, as large as in its picture.
//
// None to be had (a private window, a warning of Safari's own, a protected film, no answer in time): that page is as Safari
// shows it. Glass in a page (`backdrop-filter`) is sharp in a picture: such a page's fades in, and every one fades out.
import AppKit
import ImageIO

// One page's picture, and what may be drawn into it. Its page is laid out again for the lower window: what stands at its
// foot or in its middle moves there, and in the picture nothing may. So of what changes from one look to the next (tiles
// of 16 px that touch: under one row of toolbar a page moves by more), only that is drawn whose whole surroundings are
// where they are in the picture. A page that turned into another at one go, and stays that (its zoom changed in the panel),
// is drawn whole.
actor StillPicture {
    nonisolated static let tile = 16
    private struct Look { let context: CGContext, width: Int, height: Int }
    private var shown: Look?, last: Look?
    private var moving: Set<Int> = []
    private var turned = false // most of it changed since the look before: another page, or one in motion all over
    private var rests = 0 // looks since the page was last laid out: one may be taken halfway through that

    static func image(_ dataURL: String) -> CGImage? {
        guard dataURL.utf8.count <= 48 * 1024 * 1024, let comma = dataURL.firstIndex(of: ","), dataURL.hasPrefix("data:image/"),
              let bytes = Data(base64Encoded: String(dataURL[dataURL.index(after: comma)...])),
              let source = CGImageSourceCreateWithData(bytes as CFData, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }
    private static func look(_ image: CGImage) -> Look? {
        let space = image.colorSpace.flatMap { $0.model == .rgb ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)!
        guard let c = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4, space: space,
                                bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        c.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        return Look(context: c, width: image.width, height: image.height)
    }

    func first(_ dataURL: String) -> CGImage? { Self.image(dataURL).flatMap(first) }
    func first(_ image: CGImage) -> CGImage? {
        guard let look = Self.look(image), let copy = Self.look(image) else { return nil }
        (shown, last, moving, rests, turned) = (look, copy, [], 0, false)
        return look.context.makeImage()
    }
    // The page once more: whether it's as large as in its picture again, and the picture where something was drawn in it.
    func again(_ dataURL: String) -> (whole: Bool, image: CGImage?) { Self.image(dataURL).map(again) ?? (false, nil) }
    func again(_ image: CGImage) -> (whole: Bool, image: CGImage?) {
        guard let shown, let was = last, image.width == shown.width, let look = Self.look(image) else { return (false, nil) }
        last = look
        let whole = look.height == shown.height
        guard look.height == was.height else { (moving, rests, turned) = ([], 0, false); return (whole, nil) }
        rests += 1
        guard rests > 2, let a = look.context.data, let b = was.context.data, let c = shown.context.data else { return (whole, nil) }
        let side = Self.tile, across = (look.width + side - 1) / side, down = (min(look.height, shown.height) + side - 1) / side, row = look.width * 4
        func same(_ x: UnsafeMutableRawPointer, _ y: UnsafeMutableRawPointer, _ t: Int) -> Bool {
            let left = t % across * side * 4, bytes = min(side * 4, row - left), top = t / across * side
            for line in top..<min(top + side, look.height, shown.height) where memcmp(x + line * row + left, y + line * row + left, bytes) != 0 { return false }
            return true
        }
        var fresh: Set<Int> = []
        for t in 0..<across * down where !same(a, b, t) { fresh.insert(t) }
        if fresh.count > across * down / 2 { turned = true } else if turned, fresh.count < across * down / 20 {
            // (Turned into another at one go, and it stays that: its zoom changed in the panel, or loaded again. All of it, its
            // last line carried on to the foot.)
            (turned, moving) = (false, [])
            for line in 0..<shown.height { memcpy(c + line * row, a + min(line, look.height - 1) * row, row) }
            return (whole, shown.context.makeImage())
        }
        guard !fresh.isEmpty else { return (whole, nil) }
        moving.formUnion(fresh)
        var left = moving, drawn = false
        while let start = left.first {
            var its = [start], next = [start], stays = true, edge = false
            left.remove(start)
            while let t = next.popLast() {
                for (dx, dy) in [(-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)] {
                    let x = t % across + dx, y = t / across + dy, n = y * across + x
                    guard x >= 0, y >= 0, x < across, y < down else { continue }
                    if left.remove(n) != nil { its.append(n); next.append(n) } else if !moving.contains(n) { edge = true; if stays, !same(a, c, n) { stays = false } }
                }
            }
            // (All of the page in motion: nothing says whether it's in its place.)
            guard stays, edge, its.contains(where: fresh.contains) else { continue }
            for t in its {
                let from = t % across * side * 4, bytes = min(side * 4, row - from), top = t / across * side
                for line in top..<min(top + side, look.height, shown.height) { memcpy(c + line * row + from, a + line * row + from, bytes) }
            }
            drawn = true
        }
        return (whole, drawn ? shown.context.makeImage() : nil)
    }
}

// The pictures in Margin's window, under its page (the theme's) and over all else in the holes.
final class PageStills: NSView {
    // `rect`: what's seen of its page, `page`: where all of it starts (from the top left); `pane`: the place it was for.
    struct Still { let rect: CGRect, radii: [CGFloat], page: CGPoint, scale: CGFloat, pane: CGRect, card: Bool; let layer: CALayer; let picture: CALayer; let shade: CALayer }
    private(set) var stills: [Int: Still] = [:]
    private(set) var opening: CGRect?
    static let round: CGFloat = 18 // a popover's corners
    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.backgroundColor = .clear
        isHidden = true
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
    override var isOpaque: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil } // (Margin's page over it takes the pointer: `hits`)

    // Where Margin takes the pointer: over them, but not in the panel.
    var hits: [CGRect] { stills.values.flatMap { s in opening.map { MarginWindowController.subtract(s.rect, $0) } ?? [s.rect] } }

    static let fade = 0.1
    func show(_ window: Int, _ image: CGImage, fades: Bool = false, rect: CGRect, radii: [CGFloat], page: CGPoint, scale: CGFloat, pane: CGRect, card: Bool) {
        drop([window])
        let l = CALayer(), picture = CALayer(), shade = CALayer()
        l.masksToBounds = true
        picture.contentsScale = scale
        shade.shadowColor = .black
        (shade.shadowOpacity, shade.shadowRadius, shade.shadowOffset) = (0.32, 11, CGSize(width: 0, height: -5))
        for i in [l, picture, shade] { i.actions = Dictionary(uniqueKeysWithValues: ["contents", "opacity", "bounds", "position", "hidden", "path", "shadowPath", "mask"].map { ($0, NSNull()) }) }
        l.addSublayer(picture)
        l.addSublayer(shade)
        l.zPosition = card ? 1 : 0
        stills[window] = Still(rect: rect, radii: radii, page: page, scale: scale, pane: pane, card: card, layer: l, picture: picture, shade: shade)
        picture.contents = image
        layer?.addSublayer(l)
        isHidden = false
        draw()
        if fades { l.add(Self.fades(from: 0, to: 1), forKey: "fade") }
    }
    private static func fades(from: Float, to: Float) -> CABasicAnimation {
        let a = CABasicAnimation(keyPath: "opacity")
        (a.fromValue, a.toValue, a.duration, a.timingFunction) = (from, to, fade, CAMediaTimingFunction(name: .easeOut))
        return a
    }
    func update(_ window: Int, _ image: CGImage) { stills[window]?.picture.contents = image }
    private var leaving = 0
    func drop(_ windows: [Int], fades: Bool = false) {
        let its = windows.compactMap { stills.removeValue(forKey: $0)?.layer }
        if stills.isEmpty { opening = nil }
        guard fades, !its.isEmpty else {
            its.forEach { $0.removeFromSuperlayer() }
            return isHidden = stills.isEmpty && leaving == 0
        }
        leaving += 1
        CATransaction.begin()
        CATransaction.setCompletionBlock { MainActor.assumeIsolated {
            its.forEach { $0.removeFromSuperlayer() }
            self.leaving -= 1
            if self.stills.isEmpty, self.leaving == 0 { self.isHidden = true }
        } }
        for l in its { l.opacity = 0; l.add(Self.fades(from: 1, to: 0), forKey: "fade") }
        CATransaction.commit()
    }
    func open(_ r: CGRect?) {
        guard r != opening, !stills.isEmpty else { return }
        opening = r
        draw()
    }
    override func layout() { super.layout(); if !isHidden { draw() } }

    private func draw() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        for s in stills.values {
            // (The layers' y is from the bottom.)
            let size = s.rect.size
            s.layer.frame = CGRect(x: s.rect.minX, y: bounds.height - s.rect.maxY, width: size.width, height: size.height)
            if let c = s.picture.contents {
                let image = c as! CGImage, w = CGFloat(image.width) / s.scale, h = CGFloat(image.height) / s.scale
                s.picture.frame = CGRect(x: s.page.x - s.rect.minX, y: s.rect.maxY - s.page.y - h, width: w, height: h)
            }
            var flip = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: size.height)
            let mask = s.layer.mask as? CAShapeLayer ?? CAShapeLayer(), all = WindowGroundView.outline(CGRect(origin: .zero, size: size), radii: s.radii)
            let its = opening.map { WindowGroundView.outline($0.offsetBy(dx: -s.rect.minX, dy: -s.rect.minY), radii: Array(repeating: Self.round, count: 4)) }
            mask.path = (its.map { all.subtracting($0) } ?? all).copy(using: &flip)
            s.layer.mask = mask
            // (Its own shadow is Safari's, on the page underneath.)
            s.shade.isHidden = its == nil
            s.shade.shadowPath = its?.copy(using: &flip)
        }
    }
}

// When the pictures come and go. One for all of Margin's windows: Safari's toolbar comes into every window of Safari's.
final class PageHold {
    // (`limits`: asked what the picture can't show too; `glass`: such a thing is in it.)
    struct Page { let window: Int; let ask: (_ limits: Bool) async -> (data: String, glass: Bool)? }
    var show: ((Int, CGImage, _ fades: Bool) -> Bool)? // in the window that shows it; false: it doesn't fit there
    var update: ((Int, CGImage) -> Void)?
    var drop: (([Int], _ fades: Bool) -> Void)?
    var sleep: (Double) async -> Void = { try? await Task.sleep(nanoseconds: UInt64($0 * 1e9)) }
    var now: () -> Double = { ProcessInfo.processInfo.systemUptime }
    static let wait = 0.7, every = 0.25, back = 1.5
    private(set) var held: [Int: StillPicture] = [:]
    private var pages: [Page] = []
    private var holds = 0, turn = 0

    // Every page's picture over it, on the screen before this returns. Nothing is asked twice: with the toolbar in already
    // the pages aren't in their places.
    func take(_ all: [Page]) async {
        holds += 1
        turn += 1
        guard holds == 1 else { return }
        let t0 = now(), mine = turn, wanted = all.filter { held[$0.window] == nil }
        var left = wanted.count, fades = false
        for p in wanted {
            Task {
                defer { left -= 1 }
                guard let its = await p.ask(true) else { return Diagnostics.note("a page's picture: none given") }
                let picture = StillPicture()
                // (Late, the toolbar may be in: none then.)
                guard let image = await picture.first(its.data), turn == mine, now() - t0 < Self.wait else { return Diagnostics.note("a page's picture: too late, or not one") }
                guard show?(p.window, image, its.glass) == true else { return Diagnostics.note("a page's picture: no place for it") }
                held[p.window] = picture
                fades = fades || its.glass
            }
        }
        while left > 0, now() - t0 < Self.wait { await sleep(0.005) }
        if turn == mine { turn += 1 }
        pages = all.filter { held[$0.window] != nil }
        Diagnostics.note("\(held.count) of \(all.count) pages held as they are in \(Int((now() - t0) * 1000)) ms")
        guard !held.isEmpty else { return }
        CATransaction.flush()
        await sleep(fades ? PageStills.fade + 0.02 : 0.034)
        let this = turn
        Task { await follow(this) }
    }
    private func follow(_ this: Int) async {
        while turn == this, holds > 0, !held.isEmpty {
            await sleep(Self.every)
            for p in pages {
                guard turn == this, let picture = held[p.window], let data = await p.ask(false)?.data else { continue }
                if let image = await picture.again(data).image, turn == this, held[p.window] != nil { update?(p.window, image) }
            }
        }
    }
    // The toolbar's out and the pages are placed: each picture goes as its page is as large as in it.
    func letGo() {
        holds = max(0, holds - 1)
        guard holds == 0 else { return }
        turn += 1
        let this = turn, t0 = now()
        guard !held.isEmpty else { return }
        Task {
            while turn == this, !held.isEmpty, now() - t0 < Self.back {
                for p in pages {
                    guard turn == this, let picture = held[p.window], let data = await p.ask(false)?.data else { continue }
                    if await picture.again(data).whole, turn == this { gone([p.window], fades: true) }
                }
                if !held.isEmpty { await sleep(0.03) }
            }
            if turn == this { gone(Array(held.keys), fades: true) }
        }
    }
    // (No longer shown, or its place is another: at once.)
    func gone(_ windows: [Int], fades: Bool = false) {
        let its = windows.filter { held.removeValue(forKey: $0) != nil }
        if !its.isEmpty { drop?(its, fades) }
    }
}
