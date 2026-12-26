// Pages' pictures while Safari's toolbar is in (PageStills.swift), part of tests.swift's run: what may be drawn into one,
// where Margin takes the pointer over them, and when they come and go.
import AppKit
import ImageIO

func pageStillsTests() {
    drawnInto()
    glazed()
    overThePage()
    comeAndGo()
}

// A page as its copy sends it: `boxes` on grey, `height` its own (a page is shorter under Safari's toolbar), as PNG.
private let across = 320, tall = 480, short = 452
private func drawn(_ height: Int, _ boxes: [(CGRect, CGFloat)], ground: CGFloat = 0.5) -> String {
    let c = CGContext(data: nil, width: across, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue)!
    c.setFillColor(CGColor(srgbRed: ground, green: ground, blue: ground, alpha: 1))
    c.fill(CGRect(x: 0, y: 0, width: across, height: height))
    for (r, tone) in boxes {
        c.setFillColor(CGColor(srgbRed: tone, green: tone, blue: tone, alpha: 1))
        c.fill(CGRect(x: r.minX, y: CGFloat(height) - r.maxY, width: r.width, height: r.height))
    }
    let data = NSMutableData(), to = CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(to, c.makeImage()!, nil)
    CGImageDestinationFinalize(to)
    return "data:image/png;base64," + (data as Data).base64EncodedString()
}
private func tone(_ image: CGImage?, _ x: Int, _ y: Int) -> Int? {
    guard let image, let one = image.cropping(to: CGRect(x: x, y: y, width: 1, height: 1)) else { return nil }
    var out: [UInt8] = [0, 0, 0, 0]
    let c = CGContext(data: &out, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue)
    c?.draw(one, in: CGRect(x: 0, y: 0, width: 1, height: 1))
    return Int(out[1])
}
private func until(_ seconds: Double = 5, _ done: () -> Bool) {
    let end = Date().addingTimeInterval(seconds)
    while !done(), Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.002)) }
}

private func drawnInto() {
    // A film at the top, something fixed to the foot: `film`, `foot` what they show now.
    func its(_ height: Int, film: CGFloat, foot: CGFloat, down: CGFloat = 0) -> String {
        drawn(height, [(CGRect(x: 70, y: 70 + down, width: 100, height: 60), film), (CGRect(x: 40, y: height - 60, width: 200, height: 40), foot)])
    }
    func play(_ looks: [String], pages: [String] = []) -> (first: CGImage?, said: [StillPicture.Again]) {
        var out: (CGImage?, [StillPicture.Again]) = (nil, []), over = false
        Task {
            let picture = StillPicture()
            func says(_ i: Int) -> PageSays { PageSays(["width": 160, "page": i < pages.count ? pages[i] : ""]) }
            out.0 = await picture.first(looks[0], says(0))
            for (i, l) in looks.enumerated().dropFirst() { out.1.append(await picture.again(l, says(i))) }
            over = true
        }
        until { over }
        return out
    }
    let start = its(tall, film: 0.1, foot: 0.9), under = its(short, film: 0.1, foot: 0.9)
    do {
        let r = play([start, under, under, under, its(short, film: 0.8, foot: 0.9), start])
        check("page's picture: as it was", tone(r.first, 100, 100) == 26 && tone(r.first, 100, 440) == 230, "\(String(describing: tone(r.first, 100, 100)))")
        check("page's picture: the page laid out again under the toolbar: nothing drawn", r.said.prefix(3).allSatisfy { $0.image == nil && !$0.whole })
        check("page's picture: a film goes on in it, the foot as it was", tone(r.said[3].image, 100, 100) == 204 && tone(r.said[3].image, 100, 440) == 230)
        check("page's picture: as large as in it again: said", r.said[4].whole)
    }
    // Its foot lies higher now, and its middle by half of that: drawn where they are in the picture, and nowhere else.
    let foot = play([start, under, under, under, its(short, film: 0.1, foot: 0.3)])
    check("page's picture: what stands at the foot goes on there", tone(foot.said[3].image, 100, 422) == 77 && tone(foot.said[3].image, 100, 458) == 77 && tone(foot.said[3].image, 100, 418) == 128 && tone(foot.said[3].image, 100, 462) == 128,
          "\([418, 422, 458, 462].map { tone(foot.said[3].image, 100, $0) ?? -1 })")
    func mid(_ height: Int, _ t: CGFloat) -> String { drawn(height, [(CGRect(x: 0, y: 0, width: across, height: 30), 0.2), (CGRect(x: 70, y: height / 2 - 30, width: 100, height: 60), t)]) }
    let middle = play([mid(tall, 0.1), mid(short, 0.1), mid(short, 0.1), mid(short, 0.1), mid(short, 0.8)]).said[3].image
    check("page's picture: ...and what stands in the middle", [208, 212, 268, 272].map { tone(middle, 100, $0) ?? -1 } == [128, 204, 204, 128], "\([208, 212, 268, 272].map { tone(middle, 100, $0) ?? -1 })")
    // (Scrolled by itself meanwhile: nothing around it is where it could be.)
    func far(_ height: Int, _ by: Int, _ t: CGFloat) -> String {
        drawn(height, (0..<40).map { (CGRect(x: 0, y: $0 * 24 - by, width: across, height: 24), CGFloat($0 * 7 % 11) / 11) } + [(CGRect(x: 70, y: 120, width: 100, height: 60), t)])
    }
    let gone = play([far(tall, 0, 0.1), far(short, 300, 0.1), far(short, 300, 0.1), far(short, 300, 0.1), far(short, 300, 0.8)]).said[3].image
    check("page's picture: what isn't found in it isn't drawn", tone(gone, 100, 150) != 204, "\(tone(gone, 100, 150) ?? -1)")
    // A map beside its list, down to the page's foot.
    func map(_ height: Int, _ t: CGFloat) -> String { drawn(height, [(CGRect(x: 0, y: 0, width: across, height: 32), 0.2), (CGRect(x: 96, y: 32, width: 224, height: height - 32), t)]) }
    let its2 = play([map(tall, 0.1), map(short, 0.1), map(short, 0.1), map(short, 0.1)] + [0.4, 0.5, 0.6, 0.7].map { map(short, $0) }, pages: Array(repeating: "1", count: 8)).said.last?.image
    check("page's picture: a map goes on down to its foot, the list and the bar as they were",
          [(200, 40), (200, 300), (200, 478), (40, 300), (200, 20)].map { tone(its2, $0.0, $0.1) ?? -1 } == [179, 179, 179, 128, 51], "\([(200, 40), (200, 300), (200, 478), (40, 300), (200, 20)].map { tone(its2, $0.0, $0.1) ?? -1 })")
    // A map that keeps its middle where it is, under a bar at the foot: what the bar covers of it now stays as it was.
    func barred(_ height: Int, _ bar: Int, _ more: CGFloat) -> String {
        var boxes: [(CGRect, CGFloat)] = []
        for y in -16..<16 { for x in 0..<20 { boxes.append((CGRect(x: x * 16, y: height / 2 + y * 16, width: 16, height: 16), 0.5 + CGFloat((x * 7 + y * 5 + 200) % 9) / 40 + more)) } }
        return drawn(height, boxes + [(CGRect(x: 0, y: height - bar, width: across, height: bar), 0.1)])
    }
    for bar in 44...60 {
        let its = play([barred(tall, bar, 0), barred(short, bar, 0), barred(short, bar, 0), barred(short, bar, 0), barred(short, bar, 0.01), barred(short, bar, 0.1)], pages: Array(repeating: "1", count: 6))
        let over = stride(from: 4, to: across, by: 8).flatMap { x in (380..<tall - bar).filter { (tone(its.said.last?.image, x, $0) ?? 0) < 100 } }, foot = tone(its.said.last?.image, 100, tall - 10)
        check("page's picture: a map under a bar of \(bar): none of the bar in it, and it goes on", over.isEmpty && foot == 26 && abs((tone(its.said.last?.image, 100, 200) ?? 0) - (tone(its.first, 100, 200) ?? 0) - 25) <= 1,
              "\(over.count) at \(Set(over).sorted()), \(foot ?? -1)")
    }
    let other = drawn(short, [(CGRect(x: 0, y: 0, width: 300, height: 200), 0.2)], ground: 1), turned = play([start, under, under, under, other, other])
    check("page's picture: another page at one go: once it stays, all of it, down to the foot",
          turned.said[3].image == nil && tone(turned.said[4].image, 100, 100) == 51 && tone(turned.said[4].image, 100, 300) == 255 && tone(turned.said[4].image, 100, 478) == 255)
    let busy = (0..<4).map { drawn(short, [(CGRect(x: 0, y: 0, width: 320, height: 452), CGFloat($0) / 4)]) }
    let game = play([start, under, under, under] + busy + busy, pages: Array(repeating: "1", count: 12)).said
    check("page's picture: one in motion all over goes on, down to its foot, once it's sure it is", game.prefix(5).allSatisfy { $0.image == nil } && tone(game.last?.image, 100, 100) == 191 && game.last?.image?.height == short && game.last?.moves == true,
          "\(game.map { tone($0.image, 100, 440) ?? -1 })")
    let new = play([start, under, under, under, other, other], pages: ["1", "1", "1", "1", "2", "2"]).said
    check("page's picture: another page, as that one says itself: at once, all of it", tone(new[3].image, 100, 100) == 51 && tone(new[3].image, 100, 478) == 255)
    let bad = play(["data:image/jpeg;base64,AAAA", "none"])
    check("page's picture: what isn't one: none, not back", bad.first == nil && !bad.said[0].whole)
}

// Glass, sharp as the browser gives it, against the same page as Safari shows it.
private func glazed() {
    // Stripes of 20 px under a bar of see-through white (0.6), a word on it.
    func page(_ word: Bool) -> String {
        let bar = CGRect(x: 0, y: 0, width: across, height: 80)
        var boxes: [(CGRect, CGFloat)] = stride(from: 0, to: across, by: 40).map { (CGRect(x: $0, y: 0, width: 20, height: tall), 0) }
        boxes += stride(from: 0, to: across, by: 20).map { (CGRect(x: CGFloat($0), y: bar.minY, width: 20, height: bar.height), $0 % 40 == 0 ? 0.6 : 1) }
        if word { boxes.append((CGRect(x: 104, y: 30, width: 4, height: 24), 0)) }
        return drawn(tall, boxes, ground: 1)
    }
    func says(_ more: [String: Any] = [:]) -> PageSays {
        PageSays(["width": 160, "page": "1", "glass": [["at": [0, 0, 160, 40], "round": 0, "blur": 20, "words": [[50, 14, 6, 14, 0, 0, 0]]].merging(more) { $1 }]])
    }
    func first(_ s: String, _ p: PageSays) -> CGImage? {
        var out: CGImage?, over = false
        Task { out = await StillPicture().first(s, p); over = true }
        until { over }
        return out
    }
    let plain = first(page(false), PageSays()), its = first(page(true), says())
    check("page's picture: its glass sharp by itself", tone(plain, 10, 40) == 153 && tone(plain, 30, 40) == 255)
    let tones = [150, 170, 190, 210].map { tone(its, $0, 40) ?? -1 }
    check("page's picture: its glass blurred, even as it is there", tones.allSatisfy { abs($0 - 204) < 6 }, "\(tones)")
    check("page's picture: ...the page under and beside it as it was", tone(its, 10, 100) == 0 && tone(its, 30, 100) == 255)
    check("page's picture: ...a word on it still there, nothing of the stripes around it", (tone(its, 106, 40) ?? 99) < 8 && abs((tone(its, 112, 40) ?? 0) - 204) < 14, "\(tone(its, 106, 40) ?? -1) \(tone(its, 112, 40) ?? -1)")
    // (Safari painted it dark: its colour isn't the page's. And a sign as large as its button.)
    let other = first(page(true), says(["words": [[50, 14, 6, 14, 255, 0, 0]]])), wide = first(page(true), says(["words": [[0, 0, 160, 40, 0, 0, 0]]]))
    check("page's picture: ...one in another colour than the page says", (tone(other, 106, 40) ?? 99) < 8 && abs((tone(other, 112, 40) ?? 0) - 204) < 14, "\(tone(other, 106, 40) ?? -1) \(tone(other, 112, 40) ?? -1)")
    check("page's picture: ...one with its box all over the glass", (tone(wide, 106, 40) ?? 99) < 8 && abs((tone(wide, 210, 40) ?? 0) - 204) < 6, "\(tone(wide, 106, 40) ?? -1) \(tone(wide, 210, 40) ?? -1)")
    check("page's picture: ...what's solid on it left alone", tone(first(page(true), says(["solid": [[70, 0, 20, 40]]])), 150, 40) == 255)
    check("page's picture: ...and its round corners", tone(first(page(true), says(["round": 20])), 1, 1) == 153)
    check("page's says: what it can't mean is nothing", PageSays(["width": "wide"]).width == 0 && PageSays(["width": 100, "glass": [["at": [1, 2]]], "films": [["at": [0, 0, -4, 4]], "x"]]).films.isEmpty
          && PageSays(["width": 100, "glass": [["at": [1, 2]]]]).glass.isEmpty)
}

private func overThePage() {
    let view = PageStills(frame: NSRect(x: 0, y: 0, width: 1000, height: 800)), image = StillPicture.image(drawn(tall, []))!
    func show(_ n: Int, _ x: CGFloat) { view.show(n, image, rect: CGRect(x: x, y: 40, width: 300, height: 700), radii: [0, 0, 6, 6], page: CGPoint(x: x, y: 40), scale: 2, pane: .zero, card: false) }
    check("page's picture: none, nothing taken", view.isHidden && view.hits.isEmpty)
    show(1, 200)
    show(2, 510)
    let all = [CGRect(x: 200, y: 40, width: 300, height: 700), CGRect(x: 510, y: 40, width: 300, height: 700)]
    func takes(_ x: CGFloat, _ y: CGFloat) -> Bool { view.hits.contains { $0.contains(CGPoint(x: x, y: y)) } }
    check("page's picture: each takes the pointer over its page", Set(view.hits.map(\.minX)) == Set(all.map(\.minX)) && !view.isHidden && !takes(505, 100))
    view.open(CGRect(x: 400, y: 60, width: 200, height: 300))
    check("page's picture: not in the panel, over both", !takes(450, 200) && !takes(550, 200) && takes(450, 50) && takes(450, 400) && takes(700, 200) && takes(210, 200))
    let lower = StillPicture.image(drawn(short, []))!
    view.update(1, lower, [])
    check("page's picture: a later one that's lower is drawn as tall as the first", view.stills[1]!.picture.frame.size == CGSize(width: 160, height: 240) && (view.stills[1]!.picture.contents as! CGImage) === lower)
    // A film is seen through it, but not touched.
    let layer = view.stills[1]!.layer
    func sees(_ x: CGFloat, _ y: CGFloat) -> Bool { (layer.mask as? CAShapeLayer)?.path?.contains(CGPoint(x: x, y: 700 - y)) == false }
    view.update(1, nil, [.init(at: CGRect(x: 40, y: 1000, width: 200, height: 100), round: 0)])
    check("page's picture: a film is seen through it, and takes nothing", sees(100, 520) && !sees(100, 480) && !sees(130, 520) && takes(300, 560))
    view.update(1, nil, [])
    check("page's picture: ...until it's gone", !sees(100, 520))
    view.drop([1])
    check("page's picture: gone at once", view.stills.keys.sorted() == [2] && view.layer?.sublayers?.count == 1 && !takes(210, 200))
    view.drop([2], fades: true)
    check("page's picture: fading, it takes nothing any more", view.hits.isEmpty && !view.isHidden && view.opening == nil)
    until(2) { view.isHidden }
    check("page's picture: ...then none", view.isHidden && view.layer?.sublayers?.isEmpty != false)
}

private func comeAndGo() {
    final class Rig {
        let hold = PageHold()
        var shows: [Int] = [], sheets: [Int] = [], drops: [(windows: [Int], fades: Bool)] = [], asked = 0
        var back = true, answers = true, place = true, slow = 0.0
        var whole = drawn(tall, [(CGRect(x: 9, y: 9, width: 9, height: 9), 0)]), colors: [Int?] = []
        let lower = drawn(short, [])
        init() {
            hold.sheet = { self.sheets.append($0); self.colors.append($1?.components.map { Int(($0[0] * 255).rounded()) }); return true }
            hold.show = { n, _, _, _ in if self.place { self.shows.append(n) }; return self.place }
            hold.drop = { self.drops.append(($0, $1)) }
        }
        func page(_ n: Int) -> PageHold.Page {
            .init(window: n) { _ in
                self.asked += 1
                if self.slow > 0 { try? await Task.sleep(nanoseconds: UInt64(self.slow * 1e9)) }
                return self.answers ? .init(data: self.back ? self.whole : self.lower) : nil
            }
        }
        func take(_ pages: Int...) { var over = false; let its = pages.map(page); Task { await hold.take(its); over = true }; until { over } }
    }
    do {
        let r = Rig()
        r.take(1, 2)
        check("page's picture: each page's over it before the toolbar comes", r.shows.sorted() == [1, 2] && r.hold.held.count == 2)
        r.back = false
        r.hold.letGo()
        until(0.3) { !r.drops.isEmpty }
        check("page's picture: kept while the page isn't back", r.drops.isEmpty)
        r.back = true
        until { r.hold.held.isEmpty }
        check("page's picture: gone as the page is back, softly", r.drops.flatMap(\.windows).sorted() == [1, 2] && r.drops.allSatisfy(\.fades))
    }
    do {
        let r = Rig()
        r.take(1)
        r.take(1) // (another button, the first one's panel still open)
        check("page's picture: not taken of a page under the toolbar", r.shows == [1])
        r.hold.letGo()
        until(0.2) { !r.drops.isEmpty }
        check("page's picture: kept for the second", r.drops.isEmpty)
        r.hold.letGo()
        until { r.hold.held.isEmpty }
        check("page's picture: then gone", r.drops.count == 1)
        r.take(1)
        check("page's picture: taken anew the next time", r.shows == [1, 1])
        r.hold.gone([1])
        check("page's picture: at once for a page no longer shown", r.hold.held.isEmpty && r.drops.last?.fades == false)
        r.hold.letGo()
    }
    for (what, set) in [("none given", { $0.answers = false }), ("no place for it", { $0.place = false }), ("too late", { $0.slow = 1 })] as [(String, (Rig) -> Void)] {
        let r = Rig(), t0 = Date()
        set(r)
        r.take(1)
        check("page's picture: \(what): the page as Safari shows it, held up no longer than \(PageHold.wait) s", r.hold.held.isEmpty && Date().timeIntervalSince(t0) < PageHold.wait + 0.3)
        r.hold.letGo()
        until(what == "too late" ? 0.5 : 0.05) { !r.shows.isEmpty }
        check("page's picture: \(what): ...nor put there later, the sheet gone too", r.hold.held.isEmpty && r.shows.isEmpty && r.sheets == [1] && r.drops.map(\.windows) == [[1]] && r.hold.sheets.isEmpty)
    }
    do {
        let r = Rig()
        func moves(_ going: Bool) { var over = false; Task { await r.hold.moves(going); over = true }; until { over } }
        r.answers = false
        r.take(1)
        check("page's picture: none: a plain sheet as the page goes lower", r.sheets == [1] && r.drops.isEmpty)
        moves(false)
        check("page's picture: none: ...then the page itself, softly", r.drops.map(\.windows) == [[1]] && r.drops.last?.fades == true)
        moves(true)
        check("page's picture: none: ...and the sheet as it comes back", r.sheets == [1, 1] && r.hold.sheets == [1])
        r.hold.letGo()
        check("page's picture: none: ...then gone", r.hold.sheets.isEmpty && r.drops.count == 2)
        r.hold.letGo()
    }
    do {
        let r = Rig()
        r.whole = drawn(tall, [], ground: 0.2)
        r.take(1)
        check("page's picture: all of one colour (Safari leaves its own warnings out): none, but a sheet of that colour", r.hold.held.isEmpty && r.shows.isEmpty && r.colors == [51], "\(r.colors)")
        r.hold.letGo()
        r.answers = false
        r.take(1)
        check("page's picture: ...not of that one the next time", r.colors == [51, nil], "\(r.colors)")
        r.hold.letGo()
    }
    do {
        let r = Rig()
        r.take(1)
        r.back = false
        r.hold.letGo()
        until(PageHold.back + 1) { r.hold.held.isEmpty }
        check("page's picture: a page that never comes back so large: gone all the same", r.hold.held.isEmpty)
    }
}
