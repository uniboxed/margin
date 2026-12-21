// The theme cover's geometry (ThemeCover.swift), part of tests.swift's run, nothing on screen: the page's boxes read
// from its message, and the masks' paths in the view's layer (bottom left) from the page's top-left coordinates. And its
// effects (CoverEffects.swift), drawn off screen: every style's shaders compile, its first frame is the picture exactly
// and its last nothing of it.
import AppKit
import Foundation
import Metal

@MainActor
func themeCoverTests() {
    let size = CGSize(width: 1000, height: 600)
    let card = ThemeCover.Box(left: 300, top: 100, width: 400, height: 300, radii: [10, 10, 10, 10])
    let cut = ThemeCover.cutPath(card, in: size)
    // (Even-odd: the picture shown outside the card, cut out inside it.)
    let shown = { (path: CGPath, x: CGFloat, yTop: CGFloat) in path.contains(CGPoint(x: x, y: size.height - yTop), using: .evenOdd) }
    check("theme cover: the cut shows the picture outside the card, not inside it",
          shown(cut, 20, 20) && shown(cut, 299, 250) && !shown(cut, 500, 250) && !shown(cut, 301, 101 + 9) && shown(cut, 701, 250))
    check("theme cover: the cut from the page's top (a card near the top cut near the layer's top)",
          !shown(cut, 500, 105) && shown(cut, 500, 95) && !shown(cut, 500, 395) && shown(cut, 500, 405))
    check("theme cover: the card's corners rounded (the corner's very point shows the picture)", shown(cut, 300.5, 100.5) && shown(cut, 699.5, 399.5))
    let big = ThemeCover.cutPath(ThemeCover.Box(left: 0, top: 0, width: 40, height: 20, radii: [100, 100, 100, 100]), in: size)
    check("theme cover: a radius too big for its box at most half its shorter side", !shown(big, 20, 10) && shown(big, 0.5, 0.5))
    check("theme cover: an empty box cuts nothing", shown(ThemeCover.cutPath(ThemeCover.Box(left: 10, top: 10, width: 0, height: 50, radii: []), in: size), 10, 30))

    let circle = ThemeCover.circlePath(x: 500, y: 100, r: 50, in: size)
    check("theme cover: the circle shows the picture outside it, from the page's top",
          !shown(circle, 500, 100) && !shown(circle, 540, 100) && shown(circle, 560, 100) && shown(circle, 500, 160) && shown(circle, 20, 580))
    check("theme cover: a circle of 0 hides nothing", shown(ThemeCover.circlePath(x: 500, y: 300, r: 0, in: size), 500, 300.5))

    let read = ThemeCover.box(["left": 1.5, "top": 2, "width": 30, "height": 40, "radii": [1, 2, 3, 4]] as [String: Any])
    check("theme cover: a box read from the page", read == ThemeCover.Box(left: 1.5, top: 2, width: 30, height: 40, radii: [1, 2, 3, 4]), "\(String(describing: read))")
    check("theme cover: not a box: none", ThemeCover.box(nil) == nil && ThemeCover.box(["left": 1, "top": 2, "width": 3] as [String: Any]) == nil
          && ThemeCover.box(["left": "1", "top": 2, "width": 3, "height": 4] as [String: Any]) == nil && ThemeCover.box(NSNull()) == nil)
    check("theme cover: a box's negative size taken as none, its missing corners as square",
          ThemeCover.box(["left": 0, "top": 0, "width": -5, "height": 4] as [String: Any]) == ThemeCover.Box(left: 0, top: 0, width: 0, height: 4, radii: []))

    var told: Bool?
    ThemeCover(say: { _ in }).whenUnderway { told = $0 }
    check("theme cover: under way asked with no reveal running: no, at once", told == false, "\(String(describing: told))")

    // Held by a freeze (the screen still: nothing drawn is seen): a reveal waits for it to be shown again, then starts.
    let held = ThemeCover(say: { _ in })
    var started = 0
    held.whenShown { started += 1 }
    check("theme cover: not held, a reveal starts at once", started == 1)
    held.hold(true)
    held.whenShown { started += 1 }
    held.hold(true)
    check("theme cover: held, a reveal waits (held again: still waiting)", started == 1 && held.held)
    held.hold(false)
    check("theme cover: shown again, the reveal that waited starts, once", started == 2 && !held.held)
    held.hold(false)
    check("theme cover: let go again, nothing more", started == 2)
    held.hold(true)
    held.whenShown { started += 1 }
    held.endNow()
    held.hold(false)
    check("theme cover: a reveal waiting goes with its cover (ended meanwhile: never started)", started == 2)

    // An effect's clock stopped while held, going on from where it was.
    var clock = CoverClock()
    clock.start(at: 10)
    check("cover clock: runs from its start", abs(clock.elapsed(at: 10.25) - 0.25) < 1e-9)
    clock.hold(at: 10.25)
    clock.hold(at: 10.5)
    check("cover clock: held, it stands where it was (held twice: from the first)", abs(clock.elapsed(at: 11.5) - 0.25) < 1e-9 && clock.held)
    clock.letGo(at: 11.95)
    check("cover clock: let go, it goes on from there (the 1.7 s held not counted)", abs(clock.elapsed(at: 12.05) - 0.35) < 1e-9 && !clock.held)
    clock.letGo(at: 13)
    check("cover clock: let go when not held, nothing changes", abs(clock.elapsed(at: 13.05) - 1.35) < 1e-9)
    var late = CoverClock()
    late.hold(at: 1)
    late.start(at: 2)
    late.letGo(at: 3)
    check("cover clock: started while held, it runs only from its let go", abs(late.elapsed(at: 3.5) - 0.5) < 1e-9, "\(late.elapsed(at: 3.5))")
    check("cover clock: never before its start", CoverClock().elapsed(at: -5) == 0)

    coverEffectTests()
}

// A stand-in for the old theme's picture: a ground with stripes and dots, see-through where the page card is.
@MainActor
private func stubPicture(width: Int, height: Int, scale: CGFloat) -> CGImage? {
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let ctx = CGContext(data: nil, width: Int(CGFloat(width) * scale), height: Int(CGFloat(height) * scale), bitsPerComponent: 8, bytesPerRow: 0, space: space,
                              bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
    ctx.scaleBy(x: scale, y: scale)
    ctx.setFillColor(CGColor(srgbRed: 0.95, green: 0.7, blue: 0.3, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
    ctx.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 0.7))
    for i in 0..<10 { ctx.fill(CGRect(x: 10, y: CGFloat(height) - 30 - CGFloat(i) * 26, width: 90, height: 16)) }
    ctx.setFillColor(CGColor(srgbRed: 0.1, green: 0.1, blue: 0.2, alpha: 0.4))
    for x in stride(from: 6, to: width, by: 12) { for y in stride(from: 6, to: height, by: 12) { ctx.fillEllipse(in: CGRect(x: CGFloat(x), y: CGFloat(y), width: 2, height: 2)) } }
    ctx.setBlendMode(.clear)
    ctx.fill(CGRect(x: 120, y: 10, width: CGFloat(width) - 130, height: CGFloat(height) - 20))
    return ctx.makeImage()
}

@MainActor
private func pixels(_ image: CGImage) -> [UInt8] {
    var out = [UInt8](repeating: 0, count: image.width * image.height * 4)
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let ctx = CGContext(data: &out, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4, space: space,
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return out }
    ctx.setBlendMode(.copy)
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    return out
}

// A window's picture as the cover takes it: its ground, a sidebar of rows on the left, the page card cut out.
private func windowPicture(width: Int, height: Int, card: CGRect) -> CGImage? {
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                              bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
    ctx.setFillColor(CGColor(srgbRed: 0.95, green: 0.7, blue: 0.3, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
    ctx.setFillColor(CGColor(srgbRed: 0.1, green: 0.1, blue: 0.2, alpha: 1))
    for i in 0..<28 { ctx.fill(CGRect(x: 16, y: CGFloat(height) - 40 - CGFloat(i) * 30, width: 260, height: 14)) }
    for x in stride(from: 4, to: width, by: 16) { for y in stride(from: 4, to: height, by: 16) { ctx.fill(CGRect(x: x, y: y, width: 3, height: 3)) } }
    ctx.setBlendMode(.clear)
    ctx.fill(card)
    return ctx.makeImage()
}

@MainActor
func coverEffectTests() {
    // (A Mac with no Metal device: nothing to check, the circle there. One with a device must compile every shader.)
    guard MTLCreateSystemDefaultDevice() != nil else { return print("note: no Metal device here: the cover's effects not checked") }
    check("cover effects: the shaders compile", CoverGPU.shared != nil, CoverGPU.compileError ?? "")
    guard CoverGPU.shared != nil else { return }
    let w = 360, h = 220, scale: CGFloat = 2
    guard let picture = stubPicture(width: w, height: h, scale: scale) else { return check("cover effects: a stand-in picture", false) }
    let source = pixels(picture)
    for style in CoverStyle.allCases {
        let fx = CoverEffect.make(style: style, image: picture, size: CGSize(width: w, height: h), scale: scale,
                                  origin: CGPoint(x: 240, y: 110), inner: 100, notch: CGPoint(x: 180, y: 0))
        guard let fx else { check("cover effects: \(style.rawValue) made", false); continue }
        let first = fx.snapshot(at: 0).map(pixels) ?? []
        let firstOff = first.count == source.count ? stride(from: 0, to: source.count, by: 4).filter { k in (0..<4).contains { abs(Int(first[k + $0]) - Int(source[k + $0])) > 2 } }.count : -1
        check("cover effects: \(style.rawValue)'s first frame is the picture exactly", firstOff == 0, "\(firstOff) pixel(s) off")
        let middle = fx.snapshot(at: 0.5).map(pixels) ?? []
        let moved = middle.count == source.count && stride(from: 0, to: source.count, by: 4).contains { k in (0..<4).contains { abs(Int(middle[k + $0]) - Int(source[k + $0])) > 8 } }
        check("cover effects: \(style.rawValue) half way, the picture changed", moved)
        let last = fx.snapshot(at: 1).map(pixels) ?? []
        let left = last.count == source.count ? stride(from: 3, to: last.count, by: 4).filter { last[$0] > 2 }.count : -1
        check("cover effects: \(style.rawValue)'s last frame leaves nothing of it", left == 0, "\(left) pixel(s) left")
        check("cover effects: \(style.rawValue) takes a second or two at most", style.seconds > 0.5 && style.seconds <= 2)
    }
    // Each effect's moment the page's card moves (`movesFrom`): the picture visibly coming apart by then, the card's
    // move (0.32 s, ui/space-switch-motion.ts CARD_MS) over before the effect ends, with time to spare. On a window's
    // picture (how far each has gone at a moment depends on the size).
    let card = CGRect(x: 320, y: 16, width: 1104, height: 868)
    if let window = windowPicture(width: 1440, height: 900, card: card) {
        let whole = pixels(window)
        let opaque = stride(from: 0, to: whole.count, by: 4).filter { whole[$0 + 3] > 200 }
        for style in CoverStyle.allCases {
            let fx = CoverEffect.make(style: style, image: window, size: CGSize(width: 1440, height: 900), scale: 1,
                                      origin: CGPoint(x: card.midX, y: 900 - card.midY), inner: card.height / 2, notch: CGPoint(x: 720, y: 0))
            let at = fx?.snapshot(at: style.movesFrom).map(pixels) ?? []
            let gone = at.count == whole.count ? Double(opaque.filter { k in (0..<4).contains { abs(Int(at[k + $0]) - Int(whole[k + $0])) > 24 } }.count) / Double(opaque.count) : -1
            check("cover effects: \(style.rawValue) visibly coming apart as the card moves", gone >= 0.3, String(format: "%.0f%% changed at %.2f", gone * 100, style.movesFrom))
            check("cover effects: \(style.rawValue) still going as the card's move ends", (1 - style.movesFrom) * style.seconds >= 0.32 + 0.1)
        }
    } else {
        check("cover effects: a window's picture", false)
    }
    check("cover effects: a style the page names read, another none", CoverStyle(rawValue: "cloth") == .cloth && CoverStyle(rawValue: "circle") == nil && CoverStyle(rawValue: "") == nil)
}

// The screen's cover over a page area that shows a hosted window (ScreenCover.swift `composite`, MarginWindows
// `coverPage`): the page's picture drawn under Margin's where its window is, at its own shape from the window's bottom.
@MainActor
func screenCoverCompositeTests() {
    func image(_ w: Int, _ h: Int, _ fill: (CGContext) -> Void) -> CGImage {
        let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        fill(ctx)
        return ctx.makeImage()!
    }
    // (Margin's picture of a 100 × 50 pt display at 2×: opaque, but for a hole at 20,10 (top left) 60 × 30 pt.)
    let display = CGRect(x: 0, y: 0, width: 100, height: 50)
    let margin = image(200, 100) { c in
        c.setFillColor(CGColor(red: 0, green: 0, blue: 1, alpha: 1))
        c.fill(CGRect(x: 0, y: 0, width: 200, height: 100))
        c.clear(CGRect(x: 40, y: 100 - 20 - 60, width: 120, height: 60))
    }
    let red = image(30, 15) { c in c.setFillColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: 30, height: 15)) }
    func pixel(_ img: CGImage, _ x: Int, _ yTop: Int) -> [UInt8] {
        var px = [UInt8](repeating: 0, count: 4)
        let ctx = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(),
                            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.draw(img, in: CGRect(x: -x, y: -(img.height - 1 - yTop), width: img.width, height: img.height))
        return px
    }
    check("screen cover: Margin's picture with a hosted window showing through is see-through", !ScreenCover.opaque(margin))
    // The window at the hole's frame, its page's picture its shape (2:1): drawn there, under Margin's.
    let whole = ScreenCover.composite(margin, display: display, under: [(red, CGRect(x: 20, y: 10, width: 60, height: 30))])
    check("screen cover: the page's picture under Margin's fills the hole: opaque, the page in the hole, Margin's around it",
          whole.map { ScreenCover.opaque($0) && pixel($0, 100, 50)[0] > 240 && pixel($0, 100, 50)[2] < 10 && pixel($0, 5, 5)[2] > 240 && pixel($0, 5, 5)[0] < 10 } == true)
    // A page shorter than its window (Safari's toolbar over its top): from the window's bottom, its top left see-through.
    let short = ScreenCover.composite(margin, display: display, under: [(red, CGRect(x: 20, y: 10, width: 60, height: 40))])
    check("screen cover: a page's picture shorter than its window drawn from its bottom; the rest still see-through (no cover)",
          short.map { !ScreenCover.opaque($0) && pixel($0, 100, 75)[0] > 240 && pixel($0, 100, 25)[3] < 10 } == true)
    // Margin's opaque backdrop behind the hosted window (its own window, green): under the page's picture, never over it.
    // (The channels read through the device colour space: a pure colour's others are near 0, not 0.)
    let backdrop = image(200, 100) { c in c.setFillColor(CGColor(red: 0, green: 1, blue: 0, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: 200, height: 100)) }
    let backed = ScreenCover.composite(margin, behind: backdrop, display: display, under: [(red, CGRect(x: 20, y: 10, width: 60, height: 40))])
    check("screen cover: Margin's windows behind the hosted window drawn under its page's picture: the page in front of them, they show where it doesn't reach",
          backed.map { ScreenCover.opaque($0) && pixel($0, 100, 75)[0] > 240 && pixel($0, 100, 75)[1] < 80 && pixel($0, 100, 25)[1] > 200 && pixel($0, 100, 25)[0] < 80 && pixel($0, 5, 5)[2] > 240 } == true)
    check("screen cover: nothing under it: Margin's own picture, still see-through", ScreenCover.composite(margin, display: display, under: []).map { !ScreenCover.opaque($0) } == true)
    // Whether a page picture covers the page area's holes (MarginWindows.CoverPage `covers`).
    let page = MarginWindows.CoverPage(shell: 1, window: 7, image: red, frame: CGRect(x: 20, y: 10, width: 60, height: 30), at: Date())
    check("screen cover: a page's picture covers the holes inside its window's frame, not one outside it, not none",
          page.covers(CGRect(x: 20, y: 10, width: 60, height: 30), []) && page.covers(nil, [CGRect(x: 30, y: 15, width: 10, height: 10)])
          && !page.covers(CGRect(x: 20, y: 10, width: 60, height: 30), [CGRect(x: 0, y: 0, width: 10, height: 10)]) && !page.covers(nil, []))
    // A split's panes (decisions/2026-12-20-split-pane-under-cover.md): a picture each, every hole inside one of their
    // windows' frames; a hole none of them reaches, not covered. Drawn back to front, the page area's holes all filled.
    let left = CGRect(x: 20, y: 10, width: 28, height: 30), right = CGRect(x: 52, y: 10, width: 28, height: 30)
    let green = image(14, 15) { c in c.setFillColor(CGColor(red: 0, green: 1, blue: 0, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: 14, height: 15)) }
    let tallRed = image(14, 15) { c in c.setFillColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: 14, height: 15)) }
    let split = MarginWindows.CoverPage(shell: 1, parts: [.init(window: 7, image: tallRed, frame: left), .init(window: 8, image: green, frame: right)], at: Date())
    check("screen cover: a split's pictures cover each pane's hole inside its own window's frame, not a hole between or outside them",
          split.covers(nil, [left, right]) && split.covers(left, [right.insetBy(dx: 2, dy: 2)])
          && !split.covers(nil, [left, CGRect(x: 40, y: 10, width: 20, height: 30)]) && !split.covers(nil, [left, right, CGRect(x: 85, y: 10, width: 10, height: 10)]))
    let drawing = WindowGroundView(frame: display)
    let panes = [HostShownWindow(window: 7, rect: left, role: .main, z: 0, focused: true, frame: left),
                 HostShownWindow(window: 8, rect: right, role: .pane, z: 1, focused: false, frame: right)]
    check("resize: partial or duplicate pictures never open a hole",
          !drawing.beginResize(page.parts, hosts: panes) && !drawing.beginResize([split.parts[0], split.parts[0]], hosts: panes) && !drawing.drawingResize)
    let began = drawing.beginResize(split.parts.reversed(), hosts: panes)
    var moved = panes
    moved[0].rect.size.width -= 6
    moved[1].rect.origin.x -= 6
    moved[1].rect.size.width += 6
    moved[1].frame = moved[1].rect
    drawing.resize(moved, content: display)
    let clips = drawing.layer?.sublayers?.filter(\.masksToBounds) ?? []
    check("resize: each picture clipped to its moving pane, keeping its own scale and window, with no animation",
          began && clips.count == 2 && clips[0].frame == CGRect(x: 46, y: 10, width: 34, height: 30) &&
          clips[1].frame == CGRect(x: 20, y: 10, width: 22, height: 30) &&
          clips.allSatisfy { $0.animationKeys() == nil && $0.sublayers?.first?.bounds.size == left.size })
    drawing.endResize()
    check("resize: each picture removed together", !drawing.drawingResize && clips.allSatisfy { $0.superlayer == nil })
    let gapped = image(200, 100) { c in
        c.setFillColor(CGColor(red: 0, green: 0, blue: 1, alpha: 1))
        c.fill(CGRect(x: 0, y: 0, width: 200, height: 100))
        c.clear(CGRect(x: 40, y: 100 - 20 - 60, width: 56, height: 60))
        c.clear(CGRect(x: 104, y: 100 - 20 - 60, width: 56, height: 60))
    }
    let both = ScreenCover.composite(gapped, display: display, under: split.parts.map { ($0.image, $0.frame) })
    check("screen cover: a split's pictures under Margin's fill both holes: opaque, each pane its own, Margin's between them",
          both.map { ScreenCover.opaque($0) && pixel($0, 60, 50)[0] > 240 && pixel($0, 140, 50)[1] > 200 && pixel($0, 140, 50)[0] < 80 && pixel($0, 100, 50)[2] > 240 } == true)
    // A cut pane (its window wider than its pane, tucked under the pane beside it): its picture drawn behind that pane's,
    // as the window server has them, never over it (a split grown, 2026-12-20: it lay over its neighbour, then jumped).
    let wide = CGRect(x: 20, y: 10, width: 50, height: 30), cut = CGRect(x: 40, y: 10, width: 40, height: 30)
    let parts: [MarginWindows.CoverPage.Part] = [.init(window: 7, image: tallRed, frame: wide), .init(window: 8, image: green, frame: cut)]
    let ordered = MarginWindows.CoverPage.backToFront(parts, front: [99, 7, 8])
    let tucked = ScreenCover.composite(gapped, display: display, under: ordered.map { ($0.image, $0.frame) })
    check("screen cover: a split's pictures drawn back to front as the window server has them: the cut pane's under its neighbour where they overlap",
          ordered.map(\.window) == [8, 7] && tucked.map { pixel($0, 120, 50)[0] > 240 && pixel($0, 150, 50)[1] > 200 } == true
          && MarginWindows.CoverPage.backToFront(parts, front: []).map(\.window) == [7, 8]
          && MarginWindows.CoverPage.backToFront(parts, front: [8]).map(\.window) == [7, 8],
          "\(ordered.map(\.window))")
}
