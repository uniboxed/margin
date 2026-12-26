// A page's own picture in its place while Safari's toolbar is in (HostSafari `overToolbar`), so nothing in Margin moves.
//
// A site's settings and an extension's panel open from Safari's toolbar only. It's shown for as long as one is open, out of
// sight, and as macOS lets no window lie higher, every page of Safari's starts lower meanwhile, and is a little shorter.
// Over each of them is its picture as it was, taken by its profile's copy (`hostPicture`: the browser's own call, no screen
// recording), open only where that panel is. What goes on in the page is drawn in it, as fast as pictures come while
// something moves (`StillPicture`), its glass blurred as Safari does (`Glass`); a film playing is seen through it, live, held where
// it was by the page's script (content/page-still.ts), a protected one too. A press anywhere but in the panel closes it, as
// Safari's own does: none reaches the page underneath, which isn't where it seems to be. The pictures go once each page is
// back, as large as in its picture.
//
// None to be had (a warning of Safari's own, no answer in time): that page is seen as it is, lower while the panel is open, and
// a plain sheet lies over it as it goes there and back.
import AppKit
import ImageIO

// What a page says of its picture (content/page-still.ts), in its own points.
nonisolated struct PageSays: Sendable {
    struct Film: Sendable { let at: CGRect, round: CGFloat, maybe: Bool }
    var width: CGFloat = 0, page = "", glass: [Glass] = [], sharp = false, films: [Film] = []
    init() {}
    init(_ o: [String: Any]?) {
        guard let o, let w = Self.number(o["width"]), w >= 1 else { return }
        width = w
        page = String((o["page"] as? String ?? "").prefix(64))
        sharp = o["sharp"] as? Bool == true
        glass = (o["glass"] as? [[String: Any]] ?? []).prefix(6).compactMap(Glass.init)
        films = (o["films"] as? [[String: Any]] ?? []).prefix(4).compactMap { f in
            Self.box(f["at"]).map { Film(at: $0, round: max(0, Self.number(f["round"]) ?? 0), maybe: f["maybe"] as? Bool == true) }
        }
    }
    static func number(_ v: Any?) -> CGFloat? { (v as? NSNumber).map { CGFloat($0.doubleValue) }.flatMap { $0.isFinite && abs($0) < 1e6 ? $0 : nil } }
    static func box(_ v: Any?) -> CGRect? {
        guard let a = v as? [Any], a.count == 4 else { return nil }
        let n = a.compactMap(number)
        return n.count == 4 && n[2] > 0 && n[3] > 0 ? CGRect(x: n[0], y: n[1], width: n[2], height: n[3]) : nil
    }
}

// Glass (`backdrop-filter`) in a page: sharp in the browser's picture, blurred here. The glass's own colour isn't needed: it's
// even, so the blur of what's seen is what's seen of the blur. `parts` (a button's own, see-through ground) are blurred each
// by itself, `solid` stays, and `words` are drawn again over it: their pixels are those near their colour.
nonisolated struct Glass: Sendable {
    struct Box: Sendable { let at: CGRect, round: CGFloat }
    struct Word: Sendable { let at: CGRect, ink: SIMD3<Float> } // (blue, green, red, as the picture's bytes)
    let at: Box, blur: CGFloat, saturate: CGFloat, brightness: CGFloat, parts: [Box], words: [Word], solid: [Box]
    init?(_ o: [String: Any]) {
        guard let r = PageSays.box(o["at"]), let b = PageSays.number(o["blur"]), b >= 0 else { return nil }
        (at, blur) = (Box(at: r, round: max(0, PageSays.number(o["round"]) ?? 0)), min(b, 200))
        (saturate, brightness) = (min(4, max(0, PageSays.number(o["saturate"]) ?? 1)), min(4, max(0, PageSays.number(o["brightness"]) ?? 1)))
        func lists(_ k: String) -> [(CGRect, [CGFloat])] {
            (o[k] as? [Any] ?? []).prefix(400).compactMap { v in
                guard let a = v as? [Any], a.count >= 4, let r = PageSays.box(Array(a.prefix(4))) else { return nil }
                return (r, a.dropFirst(4).compactMap(PageSays.number))
            }
        }
        parts = lists("parts").prefix(100).map { Box(at: $0.0, round: max(0, $0.1.first ?? 0)) }
        solid = lists("solid").map { Box(at: $0.0, round: max(0, $0.1.first ?? 0)) }
        words = lists("words").map { r, c in Word(at: r, ink: c.count == 3 ? SIMD3(Float(c[2]), Float(c[1]), Float(c[0])) : .zero) }
    }

    private typealias Pixels = (x0: Int, y0: Int, x1: Int, y1: Int)
    // Into `to` (BGRX, `row` bytes a line), from `from`, the same picture sharp. `scale`: its pixels in a point of the page's.
    func draw(from: UnsafePointer<UInt8>, to: UnsafeMutablePointer<UInt8>, row: Int, width: Int, height: Int, scale: CGFloat) {
        func pixels(_ r: CGRect) -> Pixels {
            let q = CGRect(x: r.minX * scale, y: r.minY * scale, width: r.width * scale, height: r.height * scale)
            return (min(width, max(0, Int(q.minX.rounded()))), min(height, max(0, Int(q.minY.rounded()))), min(width, max(0, Int(q.maxX.rounded()))), min(height, max(0, Int(q.maxY.rounded()))))
        }
        let all = pixels(at.at), w = all.x1 - all.x0, h = all.y1 - all.y0
        guard w > 1, h > 1, w * h < 4_000_000, blur > 0 || saturate != 1 || brightness != 1 else { return }
        func each(_ p: Pixels, grow: Int = 0, _ line: (_ xs: Range<Int>, _ y: Int) -> Void) {
            let xs = max(0, p.x0 - grow - all.x0)..<max(max(0, p.x0 - grow - all.x0), min(w, p.x1 + grow - all.x0))
            guard !xs.isEmpty else { return }
            for y in max(0, p.y0 - grow - all.y0)..<max(max(0, p.y0 - grow - all.y0), min(h, p.y1 + grow - all.y0)) { line(xs, y) }
        }
        // (How much a line `y` of a box with round corners is short of it at each end.)
        func short(_ b: Box, _ y: Int) -> CGFloat {
            let r = min(b.round, b.at.width / 2, b.at.height / 2) * scale, py = CGFloat(y + all.y0) + 0.5, dy = max(b.at.minY * scale + r - py, py - (b.at.maxY * scale - r))
            return r < 1 || dy <= 0 ? 0 : r - max(0, r * r - dy * dy).squareRoot()
        }
        // Whose each pixel is: the glass (1), a part of it (2…), left as it is (0); and how much of it, at a round edge.
        var owner = [UInt8](repeating: 0, count: w * h), much = [Float](repeating: 1, count: w * h)
        func fill(_ b: Box, _ v: UInt8) {
            let p = pixels(b.at)
            each(p) { xs, y in
                let lack = short(b, y), cut = Int(lack), from = max(xs.lowerBound, p.x0 + cut - all.x0), to = min(xs.upperBound, p.x1 - cut - all.x0)
                guard from < to else { return }
                for x in from..<to { owner[y * w + x] = v; much[y * w + x] = 1 }
                if lack > 0 { for x in [from, to - 1] { much[y * w + x] = Float(1 - (lack - CGFloat(cut))) } }
            }
        }
        fill(at, 1)
        for (i, p) in parts.enumerated() { fill(p, UInt8(i + 2)) }
        for b in solid { fill(b, 0) }
        // Which word's each pixel may be (0: none): near its colour, or beside such a one. Its colour not found there (Safari
        // painted the page dark): all of its box, and what stands out most from the glass is its colour.
        var word = [UInt16](repeating: 0, count: w * h), inks = words.map { Optional($0.ink) }
        func pixel(_ x: Int, _ y: Int) -> SIMD3<Float> { let p = from + (y + all.y0) * row + (x + all.x0) * 4; return SIMD3(Float(p[0]), Float(p[1]), Float(p[2])) }
        for (i, it) in words.enumerated() {
            let p = pixels(it.at)
            var least: Float = 255
            each(p) { xs, y in for x in xs { let d = pixel(x, y) - it.ink; least = min(least, max(abs(d.x), abs(d.y), abs(d.z))) } }
            if least > 40 { inks[i] = nil }
            each(p, grow: least > 40 ? 2 : 0) { xs, y in
                for x in xs {
                    if least <= 40 {
                        let d = pixel(x, y) - it.ink
                        guard max(abs(d.x), abs(d.y), abs(d.z)) < 90 else { continue }
                        for b in max(0, y - 2)...min(h - 1, y + 2) { for a in max(0, x - 2)...min(w - 1, x + 2) { word[b * w + a] = UInt16(i + 1) } }
                    } else { word[y * w + x] = UInt16(i + 1) }
                }
            }
        }
        // Each part apart: the blur of its pixels with no word on them, and the words over it.
        for me in 0...parts.count {
            let p = me == 0 ? all : pixels(parts[me - 1].at), x0 = max(p.x0, all.x0), y0 = max(p.y0, all.y0), pw = min(p.x1, all.x1) - x0, ph = min(p.y1, all.y1) - y0
            guard pw > 0, ph > 0, let ground = Ground(pw, ph, sigma: blur * scale, { x, y in
                let i = (y + y0 - all.y0) * w + x + x0 - all.x0
                return owner[i] == UInt8(me + 1) && word[i] == 0 ? from + (y + y0) * row + (x + x0) * 4 : nil
            }, { c in
                guard saturate != 1 || brightness != 1 else { return c }
                let grey = SIMD3<Float>(repeating: 0.2126 * c.z + 0.7152 * c.y + 0.0722 * c.x)
                return (grey + (c - grey) * Float(saturate)) * Float(brightness)
            }) else { continue }
            func its(_ line: (_ x: Int, _ y: Int, _ word: Int) -> Void) {
                for y in 0..<ph { for x in 0..<pw { let i = (y + y0 - all.y0) * w + x + x0 - all.x0; if owner[i] == UInt8(me + 1) { line(x, y, Int(word[i])) } } }
            }
            var most = [Int: (far: Float, ink: SIMD3<Float>)]()
            if inks.contains(where: { $0 == nil }) {
                its { x, y, i in
                    guard i > 0, inks[i - 1] == nil, let u = ground[x, y] else { return }
                    let c = pixel(x + x0 - all.x0, y + y0 - all.y0), d = c - u, far = max(abs(d.x), abs(d.y), abs(d.z))
                    if far > most[i]?.far ?? 0 { most[i] = (far, c) }
                }
            }
            its { x, y, i in
                guard var c = ground[x, y] else { return }
                if i > 0, let ink = inks[i - 1] ?? most[i]?.ink {
                    let d = ink - c, length = (d * d).sum()
                    if length > 900 { c += d * min(1, max(0, (((pixel(x + x0 - all.x0, y + y0 - all.y0) - c) * d).sum() / length - 0.12) / 0.88)) }
                }
                let k = much[(y + y0 - all.y0) * w + x + x0 - all.x0], out = to + (y + y0) * row + (x + x0) * 4
                if k < 1 { let was = pixel(x + x0 - all.x0, y + y0 - all.y0); c = was + (c - was) * k }
                (out[0], out[1], out[2]) = (UInt8(min(255, max(0, c.x + 0.5))), UInt8(min(255, max(0, c.y + 0.5))), UInt8(min(255, max(0, c.z + 0.5))))
            }
        }
    }

    // A blurred ground, from those pixels that are its (`nil`: not), made small first where the blur is wide.
    private struct Ground {
        private var s: [SIMD4<Float>], small: Int, w: Int, h: Int
        init?(_ across: Int, _ down: Int, sigma: CGFloat, _ its: (Int, Int) -> UnsafePointer<UInt8>?, _ filter: (SIMD3<Float>) -> SIMD3<Float>) {
            small = max(1, min(8, Int(sigma / 3)))
            (w, h) = ((across + small - 1) / small, (down + small - 1) / small)
            s = [SIMD4<Float>](repeating: .zero, count: w * h)
            var any = false
            for y in 0..<down { for x in 0..<across { if let p = its(x, y) { s[y / small * w + x / small] += SIMD4(Float(p[0]), Float(p[1]), Float(p[2]), 1); any = true } } }
            guard any else { return nil }
            // (Three box blurs are a Gaussian one, near enough.)
            let reach = max(0, Int(((Float(sigma) / Float(small) * 1.88 - 1) / 2).rounded()))
            if reach > 0 { for _ in 0..<3 { Glass.box(&s, w, h, reach) } }
            for i in s.indices {
                let n = s[i].w
                if n > 0.001 { s[i] = SIMD4(filter(SIMD3(s[i].x, s[i].y, s[i].z) / n), 1) } else { s[i] = .zero }
            }
        }
        subscript(_ x: Int, _ y: Int) -> SIMD3<Float>? {
            let fx = max(0, (Float(x) + 0.5) / Float(small) - 0.5), fy = max(0, (Float(y) + 0.5) / Float(small) - 0.5)
            let ax = min(w - 1, Int(fx)), ay = min(h - 1, Int(fy)), bx = min(w - 1, ax + 1), by = min(h - 1, ay + 1), tx = fx - Float(ax), ty = fy - Float(ay)
            let c = (s[ay * w + ax] * (1 - tx) + s[ay * w + bx] * tx) * (1 - ty) + (s[by * w + ax] * (1 - tx) + s[by * w + bx] * tx) * ty
            return c.w > 0.001 ? SIMD3(c.x, c.y, c.z) / c.w : nil
        }
    }
    // What's outside counts for nothing (Safari's blur stays within the glass too).
    private static func box(_ s: inout [SIMD4<Float>], _ w: Int, _ h: Int, _ reach: Int) {
        var line = [SIMD4<Float>](repeating: .zero, count: max(w, h))
        s.withUnsafeMutableBufferPointer { s in line.withUnsafeMutableBufferPointer { line in
            func pass(_ count: Int, _ start: Int, _ step: Int) {
                var sum = SIMD4<Float>.zero
                for i in 0..<min(count, reach) { sum += s[start + i * step] }
                for i in 0..<count {
                    if i + reach < count { sum += s[start + (i + reach) * step] }
                    if i - reach - 1 >= 0 { sum -= s[start + (i - reach - 1) * step] }
                    line[i] = sum
                }
                for i in 0..<count { s[start + i * step] = line[i] }
            }
            for y in 0..<h { pass(w, y * w, 1) }
            for x in 0..<w { pass(h, x, w) }
        } }
    }
}

// One page's picture, and what goes on in it. Its page is laid out again for the lower window: what stands at its top is
// where it was, what stands at its foot is higher, what's in its middle by half of that. So once the page rests it's found
// for each square of the picture how much higher its place in the page is now (`Field`), and from then on each is drawn from
// there and nowhere else, as that changes. One not found stays as it was. A page in motion all over that only fits
// drawn taller, a game, is seen so. One that turned into another (loaded again, its zoom changed in the panel) is drawn as it is.
actor StillPicture {
    nonisolated static let tile = 16
    private struct Look { let context: CGContext, width: Int, height: Int; var bytes: UnsafeMutablePointer<UInt8> { context.data!.assumingMemoryBound(to: UInt8.self) } }
    // `shown`: as the browser gives it, what's compared; `glazed`: with its glass blurred, what's seen (nil: it has none).
    private var shown: Look?, glazed: Look?, last: Look?
    private var glass: [Glass] = [], scale: CGFloat = 1, page = ""
    private var field: Field?
    private var turned = false // most of it changed since the look before: another page, or one in motion all over
    private var busy = 0 // looks in a row it did
    private var other = false // it's another page than the first one
    private var rests = 0 // looks since the page was last laid out: one may be taken halfway through that
    private var flows = false // in motion all over, and sure of it: each look is what's seen, as it comes
    private var data = "" // the last look: the same again says that nothing moves

    static func image(_ dataURL: String) -> CGImage? {
        guard dataURL.utf8.count <= 48 * 1024 * 1024, let comma = dataURL.firstIndex(of: ","), dataURL.hasPrefix("data:image/"),
              let bytes = Data(base64Encoded: String(dataURL[dataURL.index(after: comma)...])),
              let source = CGImageSourceCreateWithData(bytes as CFData, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }
    private static func look(_ image: CGImage, height: Int? = nil) -> Look? {
        let height = height ?? image.height
        let space = image.colorSpace.flatMap { $0.model == .rgb ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)!
        guard let c = CGContext(data: nil, width: image.width, height: height, bitsPerComponent: 8, bytesPerRow: image.width * 4, space: space,
                                bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue), c.data != nil else { return nil }
        c.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: height))
        return Look(context: c, width: image.width, height: height)
    }

    func first(_ dataURL: String, _ says: PageSays = PageSays()) -> CGImage? { Self.image(dataURL).flatMap { first($0, says) } }
    func first(_ image: CGImage, _ says: PageSays = PageSays()) -> CGImage? {
        guard let look = Self.look(image), let copy = Self.look(image) else { return nil }
        (shown, last, glazed, field, rests, turned, busy, other) = (look, copy, nil, nil, 0, false, 0, false)
        (flows, data) = (false, "")
        (glass, page, scale) = (says.glass, says.page, says.width >= 1 ? CGFloat(image.width) / says.width : 1)
        if !glass.isEmpty { glazed = Self.look(image) }
        return seen(0..<look.height)
    }
    var across: CGFloat { CGFloat(shown?.width ?? 0) } // its pixels
    // Its colour, if it's all of one: an empty page, or a warning of Safari's over it, which Safari leaves out of the picture.
    var plain: CGColor? {
        guard let shown, memcmp(shown.bytes, shown.bytes + 4, shown.width * shown.height * 4 - 4) == 0, let space = shown.context.colorSpace else { return nil }
        return CGColor(colorSpace: space, components: [2, 1, 0].map { CGFloat(shown.bytes[$0]) / 255 } + [1])
    }
    // A frame that may hold a protected film: it does if it's black in the picture.
    func black(_ r: CGRect) -> Bool {
        guard let shown else { return false }
        let q = CGRect(x: r.minX * scale, y: r.minY * scale, width: r.width * scale, height: r.height * scale).insetBy(dx: 4, dy: 4).intersection(CGRect(x: 0, y: 0, width: shown.width, height: shown.height))
        guard q.width >= 1, q.height >= 1 else { return false }
        for i in 1...12 { for j in 1...12 {
            let p = shown.bytes + Int(q.minY + q.height * CGFloat(i) / 13) * shown.width * 4 + Int(q.minX + q.width * CGFloat(j) / 13) * 4
            if max(p[0], p[1], p[2]) > 2 { return false }
        } }
        return true
    }
    // The picture with these lines of it changed.
    private func seen(_ lines: Range<Int>) -> CGImage? {
        guard let shown else { return nil }
        guard let glazed else { return shown.context.makeImage() }
        let row = shown.width * 4
        memcpy(glazed.bytes + lines.lowerBound * row, shown.bytes + lines.lowerBound * row, lines.count * row)
        for g in glass where Int(g.at.at.minY * scale) < lines.upperBound && Int((g.at.at.maxY * scale).rounded(.up)) > lines.lowerBound {
            g.draw(from: shown.bytes, to: glazed.bytes, row: row, width: shown.width, height: shown.height, scale: scale)
        }
        return glazed.context.makeImage()
    }

    // The page once more: whether it's as large as in its picture again, whether something moves, and the picture where something was drawn in it.
    struct Again { var whole = false, moves = false; var image: CGImage? }
    func again(_ dataURL: String, _ says: PageSays = PageSays()) -> Again {
        guard let shown, let was = last, let image = Self.image(dataURL), image.width == shown.width else { return Again() }
        var out = Again(whole: image.height == shown.height)
        if !says.page.isEmpty, !page.isEmpty, says.page != page { (page, other, flows, glass, glazed) = (says.page, true, false, [], nil) }
        let new = dataURL != data
        data = dataURL
        if flows {
            (out.moves, out.image) = (new, new && !out.whole ? image : nil)
            return out
        }
        // (A few after it was laid out are counted, the same or not.)
        if !new, rests > 3, !turned { return out }
        guard let look = Self.look(image) else { return out }
        last = look
        guard look.height == was.height else { (field, rests, turned, busy) = (nil, 0, false, 0); return out }
        rests += 1
        let side = Self.tile, across = (look.width + side - 1) / side, down = (min(look.height, shown.height) + side - 1) / side, row = look.width * 4
        let a = look.bytes, b = was.bytes, c = shown.bytes, lines = min(look.height, shown.height)
        guard rests > 2 else { return out }
        func same(_ x: UnsafeMutablePointer<UInt8>, _ y: UnsafeMutablePointer<UInt8>, _ t: Int) -> Bool {
            let left = t % across * side * 4, bytes = min(side * 4, row - left), top = t / across * side
            for line in top..<min(top + side, lines) where memcmp(x + line * row + left, y + line * row + left, bytes) != 0 { return false }
            return true
        }
        // (All of it, its last line carried on to the foot.)
        func all() -> CGImage? {
            for line in 0..<shown.height { memcpy(c + line * row, a + min(line, look.height - 1) * row, row) }
            return seen(0..<shown.height)
        }
        var fresh = [Bool](repeating: false, count: across * down), many = 0
        for t in fresh.indices where !same(a, b, t) { fresh[t] = true; many += 1 }
        out.moves = many > 0
        if other {
            if out.moves || rests == 3 { out.image = all() }
            return out
        }
        // A page that says nothing itself (one of Safari's own): most of it another at one go, and it stays that.
        busy = many > across * down / 2 ? busy + 1 : 0
        if page.isEmpty {
            if busy > 0 { turned = true } else if turned, many < across * down / 20 { (turned, field) = (false, nil); out.image = all(); return out }
        }
        if field == nil {
            let taller = Self.look(image, height: shown.height)
            field = withExtendedLifetime(taller) { Field(now: a, look.height, was: c, shown.height, row: row, taller: taller?.bytes) }
        }
        guard let field, many > 0 else { return out }
        if field.stretched, busy > 0 {
            // (The screen itself draws it as tall as the picture is.)
            if busy >= 3, glass.isEmpty { flows = true; out.image = image }
            return out
        }
        guard !turned else { return out }
        let square = Field.side
        var drawn: Range<Int>?
        for y in 0..<field.down {
            let top = y * square, end = min(top + square, shown.height)
            var x = 0
            while x < field.across {
                let k = field[x, y], start = x
                x += 1
                guard k >= 0, end - k <= look.height, top >= k else { continue }
                let t0 = (top - k) / side * across, t1 = min(down - 1, (end - 1 - k) / side) * across
                func new(_ x: Int) -> Bool { let c = x * square / side; return fresh[t0 + c] || fresh[t1 + c] }
                guard new(start) else { continue }
                while x < field.across, field[x, y] == k, new(x) { x += 1 }
                let from = start * square * 4, bytes = min(x * square * 4, row) - from
                for line in top..<end { memcpy(c + line * row + from, a + (line - k) * row + from, bytes) }
                drawn = drawn.map { min($0.lowerBound, top)..<max($0.upperBound, end) } ?? top..<end
            }
        }
        out.image = drawn.flatMap(seen)
        return out
    }
}

// How much lower each square of 8 px of a picture is than the same thing in the page as it's laid out now (-1: not found).
nonisolated struct Field {
    static let side = 8
    let across: Int, down: Int
    private(set) var lower: [Int]
    private(set) var stretched = false // the page fits its picture better drawn taller, or nothing in it was found
    subscript(_ x: Int, _ y: Int) -> Int { lower[y * across + x] }

    // `now`: the page, `was`: its picture, both `row` bytes a line; how high each is. `taller`: the page drawn as tall as the picture.
    init(now a: UnsafePointer<UInt8>, _ nowHeight: Int, was c: UnsafePointer<UInt8>, _ height: Int, row: Int, taller: UnsafePointer<UInt8>?) {
        let side = Self.side, width = row / 4, w = (width + side - 1) / side, h = (height + side - 1) / side, n = w * h, most = max(0, height - nowHeight)
        (across, down) = (w, h)
        lower = [Int](repeating: 0, count: n)
        guard most > 0 else { return }
        let none: Float = 1e6
        // The mean difference of each square's colours from the page's `k` lines higher, over it and those around it.
        func costs(_ k: Int, _ a: UnsafePointer<UInt8>, _ tall: Int) -> (around: [Float], own: [Float]) {
            var one = [Float](repeating: none, count: n)
            for y in 0..<h where y * side >= k && min((y + 1) * side, height) - k <= tall {
                for x in 0..<w {
                    var sum = 0, m = 0
                    // (Its first and last line both: something over it comes in from an edge.)
                    let last = min((y + 1) * side, height) - 1
                    for l in stride(from: y * side, to: last + 2, by: 2) {
                        let line = min(l, last), p = c + line * row, q = a + (line - k) * row
                        for i in stride(from: x * side * 4, to: min((x + 1) * side, width) * 4, by: 8) {
                            sum += abs(Int(p[i]) - Int(q[i])) + abs(Int(p[i + 1]) - Int(q[i + 1])) + abs(Int(p[i + 2]) - Int(q[i + 2]))
                            m += 3
                        }
                    }
                    one[y * w + x] = Float(sum) / Float(max(1, m))
                }
            }
            var out = one
            for y in 0..<h { for x in 0..<w where one[y * w + x] < none {
                var sum: Float = 0, m: Float = 0
                for b in max(0, y - 1)...min(h - 1, y + 1) { for d in max(0, x - 1)...min(w - 1, x + 1) where one[b * w + d] < none { sum += one[b * w + d]; m += 1 } }
                // (Its own as much as all of theirs: at an edge between two that went apart.)
                out[y * w + x] = (sum / m + one[y * w + x]) / 2
            } }
            return (out, one)
        }
        var ks = [0, most, most / 2], all = ks.map { costs($0, a, nowHeight) }
        let fits: Float = 14
        func best(_ i: Int) -> (k: Int, cost: Float, next: Float) {
            var out = (0, none, none)
            for (k, (c, _)) in all.enumerated() { if c[i] < out.1 { out = (k, c[i], out.1) } else if c[i] < out.2 { out.2 = c[i] } }
            return out
        }
        // Something neither at the top, the foot nor the middle (a third of the way down): as much lower as most of the rest is.
        let rest = (0..<n).filter { best($0).cost > fits }
        if rest.count > n / 50, most > 2 {
            var votes = [Int: Int]()
            let few = stride(from: 0, to: rest.count, by: max(1, rest.count / 300)).map { rest[$0] }
            for i in few {
                var least = 6, at = -1
                let x = i % w * side, y = i / w * side
                for k in 1..<most where y >= k + side && y + 2 * side <= height && y + 2 * side - k <= nowHeight && x >= side && x + 2 * side <= width {
                    var sum = 0
                    for line in stride(from: y - side, to: y + 2 * side, by: 3) { let p = c + line * row, q = a + (line - k) * row; for i in stride(from: (x - side) * 4, to: (x + 2 * side) * 4, by: 12) { sum += abs(Int(p[i + 1]) - Int(q[i + 1])) } }
                    if sum / 64 < least { (least, at) = (sum / 64, k) }
                }
                if at > 0 { votes[at, default: 0] += 1 }
            }
            for (k, v) in votes.sorted(by: { ($0.value, $1.key) > ($1.value, $0.key) }).prefix(2) where v * 12 > few.count { ks.append(k); all.append(costs(k, a, nowHeight)) }
        }
        // Sure ones first: they fit in one place and nowhere else.
        let open = -2, lost = -1
        var its = [Int](repeating: lost, count: n), sum: Float = 0
        for i in 0..<n {
            let b = best(i)
            sum += min(b.cost, 60)
            if b.cost <= fits { its[i] = b.next > 2 * b.cost + 1 ? ks[b.k] : open }
        }
        func reaches(_ i: Int, _ k: Int) -> Bool { let y = i / w * side; return y >= k && min(y + side, height) - k <= nowHeight }
        func beside(_ i: Int, _ each: (Int) -> Void) {
            let x = i % w, y = i / w
            if x > 0 { each(i - 1) }; if x + 1 < w { each(i + 1) }; if y > 0 { each(i - w) }; if y + 1 < h { each(i + w) }
        }
        // One that isn't sure, or alone in it, is where most of the sure ones near it are, if it could be: streaks over a map.
        let near = 5
        var counts = [[Int32]](repeating: [Int32](repeating: 0, count: (w + 1) * (h + 1)), count: ks.count) // (sums from the corner on)
        for (k, v) in ks.enumerated() { for y in 0..<h { var line: Int32 = 0; for x in 0..<w { if its[y * w + x] == v { line += 1 }; counts[k][(y + 1) * (w + 1) + x + 1] = counts[k][y * (w + 1) + x + 1] + line } } }
        let first = its
        for y in 0..<h { for x in 0..<w {
            let i = y * w + x, x0 = max(0, x - near), x1 = min(w, x + near + 1), y0 = max(0, y - near) * (w + 1), y1 = min(h, y + near + 1) * (w + 1)
            var total: Int32 = 0, most: Int32 = 0, k = 0
            for c in ks.indices { let m = counts[c][y1 + x1] - counts[c][y0 + x1] - counts[c][y1 + x0] + counts[c][y0 + x0]; total += m; if m > most { (most, k) = (m, c) } }
            guard total >= 12, first[i] != ks[k], Float(most) > Float(total) * (first[i] >= 0 ? 0.85 : 0.7), all[k].around[i] <= (first[i] >= 0 ? fits : 2 * fits) else { continue }
            its[i] = ks[k]
        } }
        // Those that fit nowhere, something in motion: where all that lies right around it fits.
        var seen = [Bool](repeating: false, count: n), queue: [Int] = [], found = 0
        for i in 0..<n where its[i] == lost && !seen[i] {
            var part = [i], at = 0, ring: Set<Int> = []
            seen[i] = true
            while at < part.count { let j = part[at]; at += 1; beside(j) { if its[$0] != lost { ring.insert($0) } else if !seen[$0] { seen[$0] = true; part.append($0) } } }
            guard ring.count > 3 else { continue }
            let fit = all.indices.map { k in ring.reduce(0) { $0 + (all[k].own[$1] < 6 ? 1 : 0) } }, k = all.indices.max { (fit[$0], $1) < (fit[$1], $0) }!
            // (Marked apart from what the next one is judged by. Below the page's foot now: as its foot is.)
            if fit[k] * 5 > ring.count * 4 { for j in part { its[j] = reaches(j, ks[k]) ? -10 - ks[k] : reaches(j, most) ? -10 - most : lost } }
        }
        for i in 0..<n { if its[i] <= -10 { its[i] = -10 - its[i] }; if its[i] >= 0 { queue.append(i) } }
        // Those that fit in more than one place, an even ground: as the nearest of those is.
        var next = 0
        while next < queue.count { let i = queue[next]; next += 1; beside(i) { if its[$0] == open, reaches($0, its[i]) { its[$0] = its[i]; queue.append($0) } } }
        for i in 0..<n {
            if its[i] == open { its[i] = all.indices.first { all[$0].around[i] <= fits }.map { ks[$0] } ?? lost }
            if its[i] >= 0 { found += 1 }
        }
        // One place in the page is seen in one place only: of two that went apart and would both be drawn from it, the one it
        // fits worse is under the other now (a map under its bars), and stays as it was.
        // (Line by line: a square may hold the edge of both, and go with neither or the other one.)
        var whose = [(k: Int32, off: Int32)](repeating: (-1, .max), count: w * nowHeight)
        func lines(_ i: Int, _ k: Int) -> Range<Int> { let y = i / w * side - k; return max(0, y)..<max(0, min(y + side, nowHeight)) }
        func off(_ i: Int, _ k: Int, _ line: Int) -> Int32 {
            guard line + k < height else { return .max }
            let p = c + (line + k) * row, q = a + line * row, from = i % w * side
            var sum = 0, m = 0
            for x in stride(from: from * 4, to: min(from + side, width) * 4, by: 8) {
                sum += abs(Int(p[x]) - Int(q[x])) + abs(Int(p[x + 1]) - Int(q[x + 1])) + abs(Int(p[x + 2]) - Int(q[x + 2]))
                m += 3
            }
            return Int32(sum / max(1, m))
        }
        for i in 0..<n {
            let k = its[i], above = i >= w ? its[i - w] : lost, below = i + w < n ? its[i + w] : lost
            for (it, claims) in [(k, k >= 0), (above, above >= 0 && above != k), (below, below >= 0 && below != k && below != above)] where claims {
                for line in lines(i, it) { let at = line * w + i % w, o = off(i, it, line); if o < whose[at].off { whose[at] = (Int32(it), o) } }
            }
        }
        lower = its
        for i in 0..<n where its[i] >= 0 {
            if lines(i, its[i]).contains(where: { let best = whose[$0 * w + i % w]; return Int(best.k) != its[i] && best.off < 200 && off(i, its[i], $0) > best.off + best.off / 2 + 6 }) { lower[i] = lost }
        }
        stretched = found * 2 < n
        if !stretched, let taller { stretched = costs(0, taller, height).around.reduce(0) { $0 + min($1, 60) } < sum * 0.85 }
    }
}

// The pictures in Margin's window, under its page (the theme's) and over all else in the holes.
final class PageStills: NSView {
    // `rect`: what's seen of its page, `page`: where all of it starts (from the top left); `pane`: the place it was for.
    struct Still {
        let rect: CGRect, radii: [CGFloat], page: CGPoint, size: CGSize, scale: CGFloat, pane: CGRect, card: Bool; let layer: CALayer; let picture: CALayer; let shade: CALayer
        var films: [Film] = [] // seen through it
    }
    struct Film: Equatable { let at: CGRect, round: CGFloat } // (in the picture's pixels)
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
    func show(_ window: Int, _ image: CGImage, films: [Film] = [], fades: Bool = false, rect: CGRect, radii: [CGFloat], page: CGPoint, scale: CGFloat, pane: CGRect, card: Bool) {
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
        stills[window] = Still(rect: rect, radii: radii, page: page, size: CGSize(width: CGFloat(image.width) / scale, height: CGFloat(image.height) / scale), scale: scale, pane: pane, card: card, layer: l, picture: picture, shade: shade, films: films)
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
    // A plain sheet, where there's no picture (Safari's own warnings: in its colour for them).
    func sheet(_ window: Int, _ color: CGColor, rect: CGRect, radii: [CGFloat], pane: CGRect, card: Bool) {
        let c = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue)
        c?.setFillColor(color)
        c?.fill(CGRect(x: 0, y: 0, width: 1, height: 1))
        guard let dot = c?.makeImage() else { return }
        show(window, dot, fades: true, rect: rect, radii: radii, page: rect.origin, scale: 1, pane: pane, card: card)
        stills[window]?.layer.backgroundColor = color
    }
    func update(_ window: Int, _ image: CGImage?, _ films: [Film]) {
        guard let was = stills[window] else { return }
        if let image { was.picture.contents = image }
        guard films != was.films else { return }
        stills[window]?.films = films
        draw()
    }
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
            // (As large as the first one: a later one that's lower is drawn that much taller.)
            s.picture.frame = CGRect(x: s.page.x - s.rect.minX, y: s.rect.maxY - s.page.y - s.size.height, width: s.size.width, height: s.size.height)
            var flip = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: size.height)
            let mask = s.layer.mask as? CAShapeLayer ?? CAShapeLayer(), all = WindowGroundView.outline(CGRect(origin: .zero, size: size), radii: s.radii)
            let its = opening.map { WindowGroundView.outline($0.offsetBy(dx: -s.rect.minX, dy: -s.rect.minY), radii: Array(repeating: Self.round, count: 4)) }
            var open = its.map { all.subtracting($0) } ?? all
            for f in s.films {
                let r = f.at.applying(CGAffineTransform(scaleX: 1 / s.scale, y: 1 / s.scale)).offsetBy(dx: s.page.x - s.rect.minX, dy: s.page.y - s.rect.minY), round = min(f.round / s.scale, r.width / 2, r.height / 2)
                open = open.subtracting(CGPath(roundedRect: r, cornerWidth: round, cornerHeight: round, transform: nil))
            }
            mask.path = open.copy(using: &flip)
            s.layer.mask = mask
            // (Its own shadow is Safari's, on the page underneath.)
            s.shade.isHidden = its == nil
            s.shade.shadowPath = its?.copy(using: &flip)
        }
    }
}

// When the pictures come and go. One for all of Margin's windows: Safari's toolbar comes into every window of Safari's.
final class PageHold {
    struct Look { let data: String; var says = PageSays() }
    // (`again`: its first picture lies over it already.)
    struct Page { let window: Int; let ask: (_ again: Bool) async -> Look? }
    var show: ((Int, CGImage, _ films: [PageStills.Film], _ fades: Bool) -> Bool)? // in the window that shows it; false: it doesn't fit there
    var update: ((Int, CGImage?, _ films: [PageStills.Film]) -> Void)?
    var sheet: ((Int, CGColor?) -> Bool)? // a plain one over it, in the colour of the page (nil: not known)
    var drop: (([Int], _ fades: Bool) -> Void)?
    var sleep: (Double) async -> Void = { try? await Task.sleep(nanoseconds: UInt64($0 * 1e9)) }
    var now: () -> Double = { ProcessInfo.processInfo.systemUptime }
    // `every`: between two looks at a page where nothing moves; `soon`: where something does, at least, and no less than Safari took for the last.
    static let wait = 0.7, every = 0.25, soon = 0.03, back = 1.5
    private(set) var held: [Int: StillPicture] = [:]
    private(set) var sheets: Set<Int> = []
    private var plain: [Int: CGColor] = [:]
    private var pages: [Page] = [], bare: [Int] = [] // with a picture, with none
    private var holds = 0, turn = 0, looks = 0, since = 0.0, drew = 0.0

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
                guard let its = await p.ask(false) else { return Diagnostics.note("a page's picture: none given") }
                let picture = StillPicture()
                // (Late, the toolbar may be in: none then.)
                guard let image = await picture.first(its.data, its.says), turn == mine, now() - t0 < Self.wait else { return Diagnostics.note("a page's picture: too late, or not one") }
                let films = await Self.films(its, picture)
                if films.isEmpty, let color = await picture.plain {
                    if turn == mine { plain[p.window] = color }
                    return Diagnostics.note("a page's picture: all of one colour")
                }
                guard turn == mine, show?(p.window, image, films, its.says.sharp) == true else { return Diagnostics.note("a page's picture: no place for it") }
                held[p.window] = picture
                fades = fades || its.says.sharp
                if !films.isEmpty || !its.says.glass.isEmpty { Diagnostics.note("a page's picture: \(films.count) films seen through it, \(its.says.glass.count) glasses blurred in it") }
            }
        }
        while left > 0, now() - t0 < Self.wait { await sleep(0.005) }
        if turn == mine { turn += 1 }
        pages = all.filter { held[$0.window] != nil }
        bare = all.map(\.window).filter { held[$0] == nil }
        Diagnostics.note("\(held.count) of \(all.count) pages held as they are in \(Int((now() - t0) * 1000)) ms")
        CATransaction.flush()
        if !cover(), !held.isEmpty { await sleep(fades ? PageStills.fade + 0.02 : 0.034) } else if !sheets.isEmpty { await sleep(PageStills.fade + 0.02) }
        guard !held.isEmpty else { return }
        let this = turn
        (looks, since, drew) = (0, now(), 0)
        Task { await follow(this) }
    }
    // Pages with no picture: under a plain sheet while they go lower and come back.
    @discardableResult private func cover() -> Bool {
        for n in bare where !sheets.contains(n) { if sheet?(n, plain[n]) == true { sheets.insert(n) } }
        return !sheets.isEmpty
    }
    private func uncover() {
        guard !sheets.isEmpty else { return }
        drop?(Array(sheets), true)
        sheets = []
    }
    // The pages are in their places under the toolbar (`false`), or the toolbar is about to go (`true`).
    func moves(_ going: Bool) async {
        guard going else { return uncover() }
        if cover() { CATransaction.flush(); await sleep(PageStills.fade + 0.02) }
    }
    // (In the picture's pixels: it says how many the page's own points are.)
    private static func films(_ look: Look, _ picture: StillPicture) async -> [PageStills.Film] {
        guard !look.says.films.isEmpty, look.says.width >= 1 else { return [] }
        let k = await picture.across / look.says.width
        var out: [PageStills.Film] = []
        for f in look.says.films {
            if f.maybe, await !picture.black(f.at) { continue }
            out.append(.init(at: CGRect(x: f.at.minX * k, y: f.at.minY * k, width: f.at.width * k, height: f.at.height * k), round: f.round * k))
        }
        return out
    }
    private func follow(_ this: Int) async {
        while turn == this, holds > 0, !held.isEmpty {
            let t0 = now()
            var moves = false
            for p in pages {
                guard turn == this, let picture = held[p.window], let look = await p.ask(true) else { continue }
                let t1 = now(), its = await picture.again(look.data, look.says), films = await Self.films(look, picture)
                drew += now() - t1
                (moves, looks) = (moves || its.moves, looks + 1)
                if turn == this, held[p.window] != nil { update?(p.window, its.image, films) }
            }
            await sleep(moves ? max(Self.soon, (now() - t0) / 4) : Self.every)
        }
    }
    // The toolbar's out and the pages are placed: each picture goes as its page is as large as in it.
    func letGo() {
        holds = max(0, holds - 1)
        guard holds == 0 else { return }
        turn += 1
        uncover()
        (bare, plain) = ([], [:])
        let this = turn, t0 = now()
        guard !held.isEmpty else { return }
        Diagnostics.note("\(looks) looks at the pages held in \(Int((t0 - since) * 1000)) ms, \(Int(drew * 1000 / Double(max(1, looks)))) ms of each to draw it")
        Task {
            while turn == this, !held.isEmpty, now() - t0 < Self.back {
                for p in pages {
                    guard turn == this, let picture = held[p.window], let look = await p.ask(true) else { continue }
                    if await picture.again(look.data, look.says).whole, turn == this { gone([p.window], fades: true) }
                }
                if !held.isEmpty { await sleep(0.03) }
            }
            if turn == this { gone(Array(held.keys), fades: true) }
        }
    }
    // (No longer shown, or its place is another: at once.)
    func gone(_ windows: [Int], fades: Bool = false) {
        let its = windows.filter { n in let had = held.removeValue(forKey: n) != nil; return sheets.remove(n) != nil || had }
        if !its.isEmpty { drop?(its, fades) }
    }
}
