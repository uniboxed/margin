// The corners where a windowed app's window is rounder than its page, filled (AppColorCorners.swift), part of tests.swift's
// run. For every radius from 0 to 28, macOS's own corner (SwiftUI's continuous curve is the same one) and a circle's, and
// each way a page cuts a window: nothing of what's behind the window, or of the light line along its edge, is left in the
// page, and every row is read clear of both. Then which corners are filled, how round a window is taken to be (and that none
// of macOS's is rounder, by AppKit), and the view: never the pointer's, one corner for two windows in one place, the system's
// window colour alone in the tests. The colours themselves are the window server's, on the screen only.
import AppKit
import SwiftUI

// As round as the window it fills.
@available(macOS 27, *)
private final class WholeWindow: NSView {
    override var cornerConfiguration: NSViewCornerConfiguration? { .corners(radius: .containerConcentric) }
}

func appCornerTests() {
    // A window with its top left corner at 0,0, `less` that much along its edge; where it begins in the row at `y`.
    func shape(_ r: CGFloat, _ style: RoundedCornerStyle, less: CGFloat = 0) -> CGPath {
        Path(roundedRect: CGRect(x: 0, y: 0, width: 200, height: 160).insetBy(dx: less, dy: less), cornerRadius: max(0, r - less), style: style).cgPath
    }
    func begins(_ path: CGPath, _ y: CGFloat) -> CGFloat {
        var (out, within) = (CGFloat(0), CGFloat(64))
        for _ in 0..<13 {
            let x = (out + within) / 2
            if path.contains(CGPoint(x: x, y: y)) { within = x } else { out = x }
        }
        return within
    }
    let styles: [RoundedCornerStyle] = [.continuous, .circular]

    // How far it reaches into a page the window goes 4 pt past: along the page's edge, without and with the line.
    let reach: [(r: CGFloat, open: CGFloat, line: CGFloat)] = [(10, 0, 0), (16, 1.4, 3.9), (20, 4, 6.7), (26, 8.1, 11.3)]
    for style in styles {
        let found = reach.map { (max(0, begins(shape($0.r, style), 4) - 4), max(0, begins(shape($0.r, style, less: 1.5), 4) - 4)) }
        check("windowed app: how far its corner reaches into its page, \(style == .circular ? "a circle's" : "macOS's own")",
              zip(reach, found).allSatisfy { abs($0.open - $1.0) < 0.1 && abs($0.line - $1.1) < 0.1 }, "\(found)")
    }

    // Every radius, each way a page cuts a window: 4 pt past it; its own edge there (drawn over 3 pt, `rimless`); the hole to a
    // point from its side (a drag of the sidebar, `reached`: that side is under the sidebar, so a quarter of a point is let go).
    // Drawn a point past the line: an edge is softened.
    var left: [String] = [], unclear: [String] = [], rows = 0
    for style in styles {
        for r in stride(from: CGFloat(0), through: 28, by: 1) {
            let own = shape(r, style), inside = shape(r, style, less: 1), clear = shape(r, style, less: 1.9)
            let edges = stride(from: CGFloat(3.25), to: 48, by: 0.5).map { (y: $0, open: begins(own, $0), line: begins(inside, $0)) }
            for past in [CGSize(width: 4, height: 4), CGSize(width: 4, height: 3), CGSize(width: 3, height: 4), CGSize(width: 1, height: 4)] {
                let c = AppColorCorner(at: .zero, past: past, radius: r), cells = c.isSeen ? c.cells : [], open = CGMutablePath(), under = past.width < 3
                if c.isSeen { open.addLines(between: c.open); open.closeSubpath() }
                for e in edges where e.y > past.height && e.line > past.width + (under ? 0.25 : 0.01) {
                    rows += 1
                    let drawn = cells.filter { $0.to.minX < past.width && $0.to.minY <= e.y && e.y < $0.to.maxY }.map(\.to.maxX).max() ?? 0
                    let plain = under || e.open <= past.width || [past.width + 0.01, (past.width + e.open) / 2, e.open - 0.01].allSatisfy { open.contains(CGPoint(x: $0, y: e.y)) }
                    if drawn < e.line + 1 || !plain { left.append("\(r) \(past) row \(e.y): \(e), drawn to \(drawn), plain \(plain)") }
                }
                // (Its first is out of sight: only for what's read to lie within what's drawn.)
                let all = cells.reduce(CGRect.null) { $0.union($1.to) }
                for (i, cell) in cells.enumerated() {
                    let f = cell.from, row = i == 0 ? past.height : past.height + CGFloat(i - 1)
                    let its = [CGPoint(x: f.minX, y: f.minY), CGPoint(x: f.maxX, y: f.maxY), CGPoint(x: f.minX, y: f.maxY)].allSatisfy { clear.contains($0) }
                    if !its || f.minY <= row || f.maxY >= row + 1 || !all.contains(f) || f.maxX > all.maxX - 0.5 || !c.box.insetBy(dx: 4, dy: 4).contains(f) || (i == 0 && cell.to.maxY >= past.height) {
                        unclear.append("\(r) \(past) \(i): \(cell)")
                    }
                }
            }
        }
    }
    check("windowed app: whatever its radius, 0 to 28, nothing behind it is left in its page's corner, nor of the light line along its edge", left.isEmpty && rows > 1000, "\(left.count) of \(rows): \(left.prefix(4))")
    check("windowed app: each row of a corner read from beside it, clear of that line and of the layer's edge", unclear.isEmpty, "\(unclear.count): \(unclear.prefix(4))")

    // Left out only where there's nothing to fill: the page's own corner hides it, or the window's is square.
    var bare: [String] = [], kept = 0
    for page in [CGFloat(0), 6, 6.25, 10, 12, 16, 20] {
        let hole = WindowGroundView.outline(CGRect(x: 4, y: 4, width: 192, height: 152), radii: [page, page, page, page])
        for r in stride(from: CGFloat(0), through: 28, by: 1) where !AppColorCorner(at: .zero, past: CGSize(width: 4, height: 4), radius: r, page: page).isSeen {
            kept += 1
            for style in styles {
                let inside = shape(r, style, less: 1)
                for x in stride(from: CGFloat(4.25), to: 24, by: 0.5) { for y in stride(from: CGFloat(4.25), to: 24, by: 0.5) {
                    let p = CGPoint(x: x, y: y)
                    if hole.contains(p), !inside.contains(p) { bare.append("page \(page), \(r) at \(p)") }
                } }
            }
        }
    }
    check("windowed app: a corner is left as it is only where the page's own is as round", bare.isEmpty && kept > 60, "\(bare.prefix(4)) of \(kept)")

    // Which corners: `c` in words, for a window and its hole.
    let page = CGRect(x: 240, y: 52, width: 1000, height: 700), arcadia: [CGFloat] = [0, 0, 6.25, 6.25], usual: [CGFloat] = [16, 16, 16, 16]
    func filled(_ window: CGRect, _ card: CGRect? = nil, _ corners: [CGFloat] = arcadia, radii: [CGFloat] = usual) -> [String] {
        let card = card ?? page, opening = window.intersection(card)
        let seen = MarginWindowController.rimless(opening, radii: corners, card: card, window: window, corners: radii)
        return AppColorCorner.around(seen.rect, page: seen.radii, window: window, radii: radii).map {
            "\($0.foot ? "foot" : "top") \($0.right ? "right" : "left") \(Int($0.past.width))x\(Int($0.past.height))"
        }
    }
    let past = page.insetBy(dx: -4, dy: -4)
    check("windowed app: one that fills its page: the two upper corners, the page's own rounder ones below hiding the others", filled(past) == ["top left 4x4", "top right 4x4"], "\(filled(past))")
    check("windowed app: a rounder one, or a square page: all four",
          filled(past, radii: [26, 26, 26, 26]).count == 4 && filled(past, nil, [0, 0, 0, 0]) == ["top left 4x4", "top right 4x4", "foot right 4x4", "foot left 4x4"])
    let small = CGRect(x: 600, y: 200, width: 230, height: 408)
    check("windowed app: a small one in its page: none, the page round it follows its curve; its corners not read, it doesn't, and they're filled",
          filled(small).isEmpty && filled(small, radii: [26, 26, 26, 26]).isEmpty && AppColorCorner.around(small.insetBy(dx: 3, dy: 3), page: [0, 0, 0, 0], window: small, radii: AppColorCorner.radii(read: nil, titled: true)).count == 4)
    check("windowed app: a square window: none", filled(past, nil, [0, 0, 0, 0], radii: [0, 0, 0, 0]).isEmpty && filled(small, radii: [0, 0, 0, 0]).isEmpty)
    check("windowed app: as wide as its page and not as high: its lower corners too, between its own foot and the page's sides",
          filled(CGRect(x: 236, y: 48, width: 1008, height: 500)) == ["top left 4x4", "top right 4x4", "foot right 4x3", "foot left 4x3"], "\(filled(CGRect(x: 236, y: 48, width: 1008, height: 500)))")
    check("windowed app: one that goes on far past its page on the right: only the corner in it", filled(CGRect(x: 236, y: 48, width: 1300, height: 708)) == ["top left 4x4"])
    let half = CGRect(x: 240, y: 52, width: 496, height: 700), other = CGRect(x: 744, y: 52, width: 496, height: 700)
    check("windowed app: each half of a split its own, the ones by the gap too",
          filled(half.insetBy(dx: -4, dy: -4), half, [0, 0, 0, 6.25]) == ["top left 4x4", "top right 4x4", "foot right 4x4"]
              && filled(other.insetBy(dx: -4, dy: -4), other, [0, 0, 6.25, 0]) == ["top left 4x4", "top right 4x4", "foot left 4x4"])

    // How round it's taken to be.
    check("windowed app: its corners as read; not read, or no such number: as one with title buttons",
          AppColorCorner.radii(read: [16, 16, 20, 20], titled: true) == [16, 16, 20, 20] && AppColorCorner.radii(read: nil, titled: true) == usual && AppColorCorner.radii(read: nil, titled: false) == usual
              && AppColorCorner.radii(read: [20, 20], titled: true) == [20, 20, 16, 16] && AppColorCorner.radii(read: [.nan, -1, 200, .infinity], titled: true) == usual)
    // (Asked of a window made and never shown, the second with a toolbar: macOS 26 drew that one rounder, 26.)
    if #available(macOS 27, *) {
        let found = [false, true].flatMap { toolbar -> [CGFloat] in
            let size = NSRect(x: 0, y: 0, width: 600, height: 400), whole = WholeWindow(frame: size)
            let window = NSWindow(contentRect: size, styleMask: [.titled, .closable, .resizable, .fullSizeContentView], backing: .buffered, defer: true)
            window.isReleasedWhenClosed = false
            if toolbar { window.toolbar = NSToolbar(identifier: "corners") }
            window.contentView = whole
            window.layoutIfNeeded()
            return whole.effectiveCornerRadii.map { [$0.topLeft, $0.topRight, $0.bottomRight, $0.bottomLeft] } ?? []
        }
        check("windowed app: no window of macOS's with title buttons is rounder than one is taken to be",
              found.count == 8 && found.allSatisfy { (1...AppColorCorner.usual).contains($0) }, "\(found)")
    }
    check("windowed app: square only with no title buttons", AppColorCorner.radii(read: [0, 0, 0, 0], titled: false) == [0, 0, 0, 0] && AppColorCorner.radii(read: [0, 0, 4.9e-324, 11], titled: true) == usual)

    // The view: each corner where it is in it, y from the bottom.
    let view = AppColorCorners(frame: NSRect(x: 0, y: 0, width: 1280, height: 800))
    check("windowed app: no corner to fill: nothing shown", view.isHidden)
    let all = AppColorCorner.around(page, page: [], window: past, radii: usual)
    view.show(all)
    let beside = [CGPoint(x: 240.5, y: 52.5), CGPoint(x: 1239.5, y: 52.5), CGPoint(x: 1239.5, y: 751.5), CGPoint(x: 240.5, y: 751.5)].map { CGPoint(x: $0.x, y: 800 - $0.y) }
    check("windowed app: each corner drawn just within the page's",
          all.count == 4 && zip(all, beside).allSatisfy { c, p in
              c.cells.contains { c.place($0.to, 800).contains(p) } && c.cells.allSatisfy { c.place(c.box, 800).contains(c.place($0.to, 800)) } && c.box.width < 20 && c.box.height < 20
          }, "\(all.map { $0.place($0.box, 800) })")
    check("windowed app: its corners never take the pointer, and no colour layer in the tests: the plain colour",
          !view.isHidden && view.corners == all && view.hitTest(NSPoint(x: 240.5, y: 747.5)) == nil && !view.isOpaque && view.layer?.sublayers?.count == 1)
    if let layer = view.layer, let ctx = CGContext(data: nil, width: 1280, height: 800, bitsPerComponent: 8, bytesPerRow: 1280 * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) {
        layer.render(in: ctx)
        func alpha(_ x: Int, _ y: Int) -> Int { ctx.data.map { Int($0.load(fromByteOffset: (y * 1280 + x) * 4 + 3, as: UInt8.self)) } ?? -1 }
        let open = [(240, 52), (1239, 52), (1239, 751), (240, 751)].map { alpha($0.0, $0.1) }, own = [(243, 52), (240, 55), (1236, 52), (240, 748), (640, 400)].map { alpha($0.0, $0.1) }
        check("windowed app: that colour where the window leaves the page see-through, nowhere past it",
              open.allSatisfy { $0 > 200 } && own == [0, 0, 0, 0, 0], "\(open) \(own)")
    }
    view.show(all + AppColorCorner.around(page, page: [], window: past, radii: [20, 12, 20, 12]))
    check("windowed app: two in one place, one taking the other's: one corner, as round as the rounder", view.corners.map(\.radius) == [20, 16, 20, 16], "\(view.corners.map(\.radius))")
    view.show([])
    check("windowed app: gone with it", view.isHidden && view.corners.isEmpty)

    // A preview card's lower corners: each row past the curve from what's beside the card, never from the card's page or the
    // dark line round its window.
    let r: CGFloat = 12, cells = CardCorners.cells(r)
    check("preview card: its curve starts at its radius' height and ends that far in",
          CardCorners.curve(r, r) == 0 && CardCorners.curve(0, r) == r && abs(CardCorners.curve(r * (1 - 0.5.squareRoot()), r) - r * (1 - 0.5.squareRoot())) < 0.001)
    let outside = stride(from: 0.25, to: 12, by: 0.5).flatMap { y in stride(from: 0.25, to: 12, by: 0.5).map { CGPoint(x: $0, y: y) } }.filter { $0.x < CardCorners.curve($0.y, r) }
    check("preview card: all that's past its curve is drawn, from beside it at that height",
          !outside.isEmpty && outside.allSatisfy { p in cells.dropFirst().contains { $0.to.contains(p) && abs($0.from.midY - p.y) <= 1.5 } }
              && cells.dropFirst().allSatisfy { $0.from.maxX <= -2 && cells[0].to.contains($0.from) } && cells[0].from == cells[0].to, "\(cells)")
    let card = CardCorners(frame: NSRect(x: 0, y: 0, width: 1280, height: 800))
    card.show(CGRect(x: 300, y: 100, width: 700, height: 500), radius: r)
    check("preview card: without its layers its corners stay as its window is, nothing drawn, the pointer never taken",
          card.isHidden && card.card != nil && card.radius == r && card.hitTest(NSPoint(x: 301, y: 201)) == nil)
    card.show(nil, radius: r)
    check("preview card: closed: gone", card.isHidden && card.card == nil)
}
