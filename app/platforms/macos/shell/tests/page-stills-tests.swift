// Pages' pictures while Safari's toolbar is in (PageStills.swift), part of tests.swift's run: what may be drawn into one,
// where Margin takes the pointer over them, and when they come and go.
import AppKit
import ImageIO

func pageStillsTests() {
    drawnInto()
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
    func play(_ looks: [String]) -> (first: CGImage?, said: [(whole: Bool, image: CGImage?)]) {
        var out: (CGImage?, [(Bool, CGImage?)]) = (nil, []), over = false
        Task {
            let picture = StillPicture()
            out.0 = await picture.first(looks[0])
            for l in looks.dropFirst() { out.1.append(await picture.again(l)) }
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
    // (Its foot lies higher now: what changes in there would be drawn at the wrong place.)
    let foot = play([start, under, under, under, its(short, film: 0.1, foot: 0.3)])
    check("page's picture: what stands elsewhere now isn't drawn", foot.said[3].image == nil)
    let moved = play([start, its(short, film: 0.1, foot: 0.9, down: 28), its(short, film: 0.1, foot: 0.9, down: 28), its(short, film: 0.1, foot: 0.9, down: 28), its(short, film: 0.8, foot: 0.9, down: 28)])
    check("page's picture: ...nor a film in the middle of the page, which moved with it", moved.said[3].image == nil)
    let other = drawn(short, [(CGRect(x: 0, y: 0, width: 300, height: 200), 0.2)], ground: 1), turned = play([start, under, under, under, other, other])
    check("page's picture: another page at one go: once it stays, all of it, down to the foot",
          turned.said[3].image == nil && tone(turned.said[4].image, 100, 100) == 51 && tone(turned.said[4].image, 100, 300) == 255 && tone(turned.said[4].image, 100, 478) == 255)
    let busy = (0..<4).map { drawn(short, [(CGRect(x: 0, y: 0, width: 320, height: 452), CGFloat($0) / 4)]) }
    check("page's picture: one in motion all over stays as it was", play([start, under, under, under] + busy).said.allSatisfy { $0.image == nil })
    let bad = play(["data:image/jpeg;base64,AAAA", "none"])
    check("page's picture: what isn't one: none, not back", bad.first == nil && !bad.said[0].whole)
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
        var shows: [Int] = [], drops: [(windows: [Int], fades: Bool)] = [], asked = 0
        var back = true, answers = true, place = true, slow = 0.0
        let whole = drawn(tall, []), lower = drawn(short, [])
        init() {
            hold.show = { n, _, _ in if self.place { self.shows.append(n) }; return self.place }
            hold.drop = { self.drops.append(($0, $1)) }
        }
        func page(_ n: Int) -> PageHold.Page {
            .init(window: n) { _ in
                self.asked += 1
                if self.slow > 0 { try? await Task.sleep(nanoseconds: UInt64(self.slow * 1e9)) }
                return self.answers ? (self.back ? self.whole : self.lower, false) : nil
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
        check("page's picture: \(what): ...nor put there later", r.hold.held.isEmpty && r.shows.isEmpty && r.drops.isEmpty)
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
