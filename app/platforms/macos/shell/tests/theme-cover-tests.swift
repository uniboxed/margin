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
    check("cover effects: the cloth's hand drawn", HandArt.image(scale: 2).map { $0.width == 280 && $0.height == 420 } ?? false)
    check("cover effects: a style the page names read, another none", CoverStyle(rawValue: "cloth") == .cloth && CoverStyle(rawValue: "circle") == nil && CoverStyle(rawValue: "") == nil)
}
