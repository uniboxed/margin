// What the windowed design works out without a screen, part of tests.swift's run: how much of a window attached to an app's
// own is drawn (HostEngine `room`), how far a pane reaches while the page area is dragged and where a window was then
// (`reached`, `since`), each window's share of the page area (`shares`), the Desktop to go back to and where Margin's name
// lies over Mission Control's (DesktopCalls), the display its window belongs on (OwnDisplay), the colour beside a page that
// hasn't reached its card (AppColorFill), and when a click and the ⌘ key ended (InputTimes).
import AppKit

func windowedTests() {
    // As measured on 27.3 (2026-12-23): a popover's window, an alert's (75 pt larger on each side), a save panel's (as drawn).
    func same(_ a: NSEdgeInsets?, _ b: NSEdgeInsets?) -> Bool { a.map { a in b.map { a.top == $0.top && a.left == $0.left && a.bottom == $0.bottom && a.right == $0.right } ?? false } ?? (b == nil) }
    let alert = CGRect(x: 436, y: 463, width: 410, height: 246), save = CGRect(x: 221, y: 431, width: 840, height: 311)
    check("windowed app: a window of its own beside its page isn't let through", HostEngine.room(.other, alert) == nil)
    check("windowed app: a popover is let through without its arrow's room", same(HostEngine.room(.popover, CGRect(x: 173, y: 186, width: 346, height: 266)), NSEdgeInsets(top: 12.5, left: 12.5, bottom: 12.5, right: 12.5)))
    check("windowed app: an alert is let through without its shadow's room", same(HostEngine.room(.sheet(CGRect(x: 511, y: 538, width: 260, height: 96)), alert), NSEdgeInsets(top: 75, left: 75, bottom: 75, right: 75)))
    check("windowed app: a save panel is let through whole", same(HostEngine.room(.sheet(save), save), NSEdgeInsets()))
    check("windowed app: a sheet whose place isn't told, or lies past its window, is let through whole",
          same(HostEngine.room(.sheet(nil), save), NSEdgeInsets()) && same(HostEngine.room(.sheet(CGRect(x: 100, y: 463, width: 410, height: 246)), save), NSEdgeInsets()) && same(HostEngine.room(.sheet(.zero), save), NSEdgeInsets()))

    // When the mouse button and ⌘ were let go (InputTimes: macOS's own word of it is up to a second late).
    let times = InputTimes()
    check("windowed app: no click and no ⌘ yet", times.clicked(within: 60, now: 1) == nil && !times.command(within: 60, now: 1))
    times.took(.leftMouseUp, command: false, at: 10, point: CGPoint(x: 294, y: 80))
    check("windowed app: a click is told with its place, for as long as asked", times.clicked(within: 1, now: 10.5) == CGPoint(x: 294, y: 80) && times.clicked(within: 1, now: 11.1) == nil)
    times.took(.flagsChanged, command: false, at: 20, point: .zero)
    check("windowed app: ⇧ let go isn't ⌘ let go", !times.command(within: 1, now: 20.1))
    times.took(.flagsChanged, command: true, at: 21, point: .zero)
    check("windowed app: ⌘ held counts until its end is heard, for 20 s at most", times.command(within: 0.5, now: 21.1) && times.command(within: 0.5, now: 30) && !times.command(within: 0.5, now: 42))
    times.took(.flagsChanged, command: false, at: 31, point: .zero)
    check("windowed app: ⌘ let go is told for as long as asked", times.command(within: 0.5, now: 31.4) && !times.command(within: 0.5, now: 31.6) && times.clicked(within: 22, now: 31) == CGPoint(x: 294, y: 80))

    // The page area 1000 wide from 290, dragged by the sidebar's edge to 390 and back.
    func pane(_ x: CGFloat, _ to: CGFloat) -> CGRect { CGRect(x: x, y: 74, width: to - x, height: 1000) }
    let wide = pane(290, 1290), narrow = pane(390, 1290)
    check("windowed app: at rest a pane is where it is", HostEngine.reached(wide, of: wide, lately: []) == wide)
    check("windowed app: the sidebar made wider, its window reaches under it as far as it did", HostEngine.reached(narrow, of: narrow, lately: [wide, pane(340, 1290)]) == wide)
    check("windowed app: made narrower, it's at its new place at once", HostEngine.reached(wide, of: wide, lately: [narrow]) == wide)
    // A split's halves, the divider 8 pt wide: beside the other pane each is where it was, on the page's own side as far as ever.
    let left = pane(390, 836), right = pane(844, 1290)
    check("windowed app: beside another pane it's where its pane was",
          HostEngine.reached(left, of: narrow, lately: [pane(290, 786), pane(340, 811)]) == pane(290, 786) && HostEngine.reached(right, of: narrow, lately: [pane(794, 1290)]) == pane(794, 1290))
    check("windowed app: a pane too narrow to have been one stays as it is", HostEngine.reached(right, of: narrow, lately: [pane(1260, 1290)]) == right)

    let places: [(at: Double, pane: CGRect)] = [(1, wide), (2, pane(320, 1290)), (3, narrow)]
    func at(_ t: Double) -> [Double] { MarginWindowController.since(t, places).map(\.at) }
    check("windowed app: the places since a moment, the one it was in then with them", at(0.5) == [1, 2, 3] && at(1.9) == [1, 2, 3] && at(2) == [2, 3] && at(9) == [3], "\(at(0.5)) \(at(1.9)) \(at(2)) \(at(9))")
    check("windowed app: no places yet: none", MarginWindowController.since(1, []).isEmpty)
    // The page's ground behind a pane's window that lies over the rest of another's.
    func pane(_ n: Int, _ x: CGFloat, _ y: CGFloat, under: Bool = false, _ role: HostRole = .pane) -> HostShownWindow { .init(window: n, rect: CGRect(x: x, y: y, width: 392, height: 392), role: role, z: 0, focused: n == 1, under: under) }
    let plates = MarginWindowController.platesUnder
    check("plates: none where nothing lies under another", plates([pane(1, 0, 0), pane(2, 400, 0)]).isEmpty && plates([]).isEmpty)
    check("plates: behind the one beside it, not behind the one before it", plates([pane(1, 0, 0), pane(2, 400, 0, under: true), pane(3, 800, 0)]) == [3])
    check("plates: in a grid, behind what's right of it and below", plates([pane(1, 0, 0), pane(2, 400, 0, under: true), pane(3, 0, 400), pane(4, 400, 400)]) == [4] && plates([pane(1, 0, 0, under: true), pane(2, 400, 0), pane(3, 0, 400), pane(4, 400, 400)]) == [2, 3, 4])
    check("plates: two under others: behind each that lies over one", plates([pane(1, 0, 0, under: true), pane(2, 400, 0, under: true), pane(3, 800, 0)]) == [2, 3])
    check("plates: never behind a preview's card, a page", plates([pane(1, 0, 0, under: true), pane(2, 400, 0), pane(9, 100, 100, .card)]) == [2])

    let area = CGRect(x: 290, y: 74, width: 1412, height: 1025)
    check("windowed app: one alone has all of the page area", MarginWindowController.shares(area, [CGRect(x: 881, y: 383, width: 230, height: 408)]) == [area])
    let two = MarginWindowController.shares(area, [CGRect(x: 286, y: 70, width: 850, height: 1033), CGRect(x: 1136, y: 70, width: 570, height: 1033)])
    check("windowed app: side by side each up to the middle between them", two == [CGRect(x: 290, y: 74, width: 846, height: 1025), CGRect(x: 1136, y: 74, width: 566, height: 1025)], "\(two)")
    let over = MarginWindowController.shares(area, [CGRect(x: 286, y: 70, width: 1420, height: 500), CGRect(x: 286, y: 580, width: 1420, height: 523)])
    check("windowed app: one over the other the same", over == [CGRect(x: 290, y: 74, width: 1412, height: 501), CGRect(x: 290, y: 575, width: 1412, height: 524)], "\(over)")

    // Two displays, the laptop's and another, that one's cable pulled and plugged in again.
    typealias One = OwnDisplay.One
    let own = One(id: "laptop", frame: CGRect(x: 0, y: 0, width: 1710, height: 1107)), other = One(id: "other", frame: CGRect(x: 1710, y: 0, width: 2560, height: 1440))
    var its = OwnDisplay()
    func goes(_ all: [One], desktop: String? = nil, lies: Int?) -> String? {
        guard let i = its.pick(all, desktop: desktop, lies: lies) else { return nil }
        its.takes(all[i], of: all)
        return all[i].id
    }
    check("Margin's display: the one its window lies on", goes([own, other], lies: 1) == "other")
    let alone = goes([own], lies: 0), back = goes([own, other], lies: 0)
    check("Margin's display: that one gone: another, and back on it as it's there again", alone == "laptop" && back == "other", "\(alone ?? "") \(back ?? "")")
    let moved = One(id: "other", frame: CGRect(x: -2560, y: 0, width: 2560, height: 1440))
    check("Margin's display: the arrangement changed: still that one, whatever lies there by now", goes([own, moved], lies: 0) == "other")
    check("Margin's display: nothing changed: where it lies, dragged there in Mission Control", goes([own, moved], lies: 0) == "laptop" && goes([own, moved], lies: 0) == "laptop")
    check("Margin's display: its Desktop's before any of these", goes([own, moved], desktop: "other", lies: 0) == "other" && goes([own], desktop: "other", lies: 0) == "laptop"
          && goes([own, moved], desktop: "laptop", lies: 0) == "laptop" && goes([own, moved], desktop: "other", lies: 0) == "other")
    check("Margin's display: none to be had", OwnDisplay().pick([], desktop: nil, lies: nil) == nil)

    typealias Space = DesktopCalls.Space
    func space(_ id: UInt64, _ isDesktop: Bool = true) -> Space { Space(id: id, isDesktop: isDesktop, uuid: "\(id)") }
    let row = DesktopCalls.Display(name: "main", current: 9, spaces: [space(1), space(4), space(9), space(18, false), space(7)])
    check("own Desktop: back to the one the person was on last", row.home(last: 7, beside: 9, own: [9]) == 7 && row.home(last: 1, beside: 9, own: [9]) == 1)
    check("own Desktop: that one gone, or never one: the one beside it", row.home(last: 55, beside: 9, own: [9]) == 4 && row.home(last: 18, beside: 9, own: [9]) == 4 && row.home(last: 9, beside: 9, own: [9]) == 4)
    check("own Desktop: none before it: the next one", DesktopCalls.Display(name: "main", current: 9, spaces: [space(9), space(18, false), space(7)]).home(last: 0, beside: 9, own: [9]) == 7)
    check("own Desktops, several: back to none of them", row.home(last: 4, beside: 9, own: [4, 9]) == 1 && row.home(last: 7, beside: 4, own: [4, 9, 7]) == 1
          && DesktopCalls.Display(name: "main", current: 9, spaces: [space(9), space(4)]).home(last: 4, beside: 9, own: [4, 9]) == nil)
    check("own Desktop: no other: none", DesktopCalls.Display(name: "main", current: 9, spaces: [space(9)]).home(last: 0, beside: 9, own: [9]) == nil)

    // Mission Control's row on 27.3, closed and opened: a button's place is its middle's there, before that its corner's.
    let closed = DesktopCalls.Plate(name: "Desktop 2", row: CGRect(x: 0, y: 34, width: 1710, height: 73.5), button: CGRect(x: 900, y: 44, width: 166, height: 127))
    check("own Desktop: its name's place in a closed row", closed.map { !$0.opened && $0.middle.x == 900 && abs($0.middle.y - (107.5 - 11.7)) < 0.01 && $0.room == 166 } ?? false, "\(String(describing: closed))")
    let corner = DesktopCalls.Plate(name: "Desktop 2", row: CGRect(x: 0, y: 34, width: 1710, height: 165.5), button: CGRect(x: 840, y: 60, width: 160, height: 130))
    check("own Desktop: and in an opened one, by its corner", corner.map { $0.opened && $0.middle.x == 920 && abs($0.middle.y - (190 - 11.7)) < 0.01 } ?? false, "\(String(describing: corner))")
    check("own Desktop: no name, a button not drawn yet or outside the row: none", DesktopCalls.Plate(name: "", row: CGRect(x: 0, y: 34, width: 1710, height: 73.5), button: CGRect(x: 900, y: 44, width: 166, height: 127)) == nil
          && DesktopCalls.Plate(name: "Desktop 2", row: CGRect(x: 0, y: 34, width: 1710, height: 73.5), button: CGRect(x: 900, y: 70, width: 10, height: 10)) == nil
          && DesktopCalls.Plate(name: "Desktop 2", row: CGRect(x: 0, y: 34, width: 1710, height: 73.5), button: CGRect(x: 2400, y: 40, width: 120, height: 60)) == nil)
    check("own Desktop: a press on its picture or its name takes it, one beside it or under the row doesn't", corner.map { c in
        [CGPoint(x: 845, y: 70), CGPoint(x: 920, y: 120), CGPoint(x: 995, y: 188)].allSatisfy(c.holds) && ![CGPoint(x: 835, y: 120), CGPoint(x: 1005, y: 120), CGPoint(x: 920, y: 200), CGPoint(x: 920, y: 20)].contains(where: c.holds)
    } ?? false)
    check("own Desktop: an opened row's place isn't kept", corner?.kept == nil && closed?.kept != nil)
    if let closed {
        let c = closed.cover(40, number: 58)
        check("own Desktop: the name covers the number, never more than the button", c.width == 64 && abs(c.midX - 900) <= 0.5 && c.minY < closed.baseline - 11 && c.maxY > closed.baseline + 4 && c.maxY < 108 && closed.cover(400, number: 58).width == 166, "\(c)")
        let o = corner?.cover(40, number: 58) ?? .zero
        check("own Desktop: ...in an opened row too, clear of the picture above it", o.width == 64 && abs(o.midX - 920) <= 0.5 && o.minY > 171 && o.minY < 173 && o.maxY > 186, "\(o)")
    }

    // Its place in the row: lit on the Desktop shown's pill; an opened row's pictures back to its middle as it closes.
    let first = CGRect(x: 508, y: 97, width: 169, height: 129), last = CGRect(x: 1021, y: 97, width: 169, height: 129)
    let open = DesktopCalls.Plate(name: "Desktop 2", row: CGRect(x: 0, y: 0, width: 1710, height: 165.5), button: CGRect(x: 679, y: 97, width: 169, height: 129), ends: (first, last))
    check("own Desktop: an opened row goes back to its middle, one that fills it stays", open?.aside == 90.5 && open?.rise == 169.5
          && DesktopCalls.Plate(name: "Desktop 2", row: CGRect(x: 0, y: 0, width: 1710, height: 165.5), button: CGRect(x: 279, y: 97, width: 169, height: 129), ends: (CGRect(x: 108, y: 97, width: 169, height: 129), CGRect(x: 1521, y: 97, width: 169, height: 129)))?.aside == 0
          && closed?.aside == 0, "\(String(describing: open))")
    if let lit = DesktopCalls.Plate(name: "Desktop 2", row: CGRect(x: 0, y: 0, width: 1710, height: 73.5), button: CGRect(x: 803, y: 9, width: 87, height: 127), lit: true) {
        // Kept for the next opening, whichever Desktop is shown by then.
        let kept = lit.kept, again = kept.flatMap { DesktopCalls.Plate(kept: $0, lit: true) }, other = kept.flatMap { DesktopCalls.Plate(kept: $0, lit: false) }
        check("own Desktop's name: a closed row's place kept and read again", again == lit && other?.lit == false && other?.middle == lit.middle && other?.room == lit.room, "\(String(describing: again))")
        check("own Desktop's name: what's kept but not as it should be is none", DesktopCalls.Plate(kept: [:], lit: true) == nil && DesktopCalls.Plate(kept: ["name": "Desktop 2", "at": [1.0, 2.0]], lit: true) == nil
              && DesktopCalls.Plate(kept: ["name": "", "at": [803.0, 53.0, 169.0, 0.0, 73.5]], lit: true) == nil && DesktopCalls.Plate(kept: ["name": "Desktop 2", "at": [803.0, .nan, 169.0, 0.0, 73.5]], lit: true) == nil)
        let glides = CoverShape(lit, own: 46, number: 67, pill: false, still: false, turns: false, glides: true), way = CoverShape(lit, own: 46, number: 67, pill: false, still: false, turns: false)
        check("own Desktop's name: on its way by itself it covers a frame's worth more above and below", glides.whole.minY < way.whole.minY && glides.whole.maxY > way.whole.maxY && glides.whole.width == way.whole.width)
        let pill = CoverShape(lit, own: 46, number: 67, pill: true, still: false, turns: false, glides: true), slow = CoverShape(lit, own: 46, number: 67, pill: true, still: false, turns: false)
        check("own Desktop's name: the pill's number is covered further up and down on its way by itself", pill.whole == slow.whole && slow.past.isNull && pill.part(803, 39) == 1 && pill.part(803, 83) == 1 && pill.part(760, 43) == 0 && pill.part(803, 33) == 0 && slow.part(803, 43) == 0, "\(pill)")
        check("own Desktop: the shown one's number has its pill", lit.lit && lit.pill(number: 67) == CGRect(x: 759.5, y: 49, width: 87, height: 24) && lit.rise == 77.5, "\(lit.pill(number: 67))")
        let on = CoverShape(lit, own: 46, number: 67, pill: true, still: true, turns: false)
        check("own Desktop: the name's ground: all of the pill, nothing past it, its corners as round", on.part(760.2, 62) == 1 && on.part(803, 49.5) == 1 && on.part(803, 72.5) == 1 && on.part(758.5, 62) == 0 && on.part(803, 74) == 0 && on.part(760, 49.5) < 0.1, "\(on)")
        let off = CoverShape(lit, own: 46, number: 67, pill: false, still: true, turns: false)
        check("own Desktop: ...or whole over the number, less and less past it", off.part(803, 62) == 1 && off.part(803 - 33, 62) == 1 && off.part(off.whole.minX - 2, 62) > 0 && off.part(off.whole.minX - 2, 62) < 1 && off.part(off.area.minX, 62) == 0, "\(off)")
        if let m = on.mask(scale: 2) {
            let r = NSBitmapImageRep(cgImage: m)
            func at(_ x: Int, _ y: Int) -> CGFloat { r.colorAt(x: x, y: y)?.alphaComponent ?? -1 } // (from the top)
            check("own Desktop: ...its picture", m.width == Int(on.area.width * 2) && m.height == Int(on.area.height * 2) && at(m.width / 2, m.height / 2) == 1 && at(0, 0) == 0)
        } else { check("own Desktop: the name's ground made", false) }
    } else { check("own Desktop: the shown one's place read", false) }
    if let open {
        let its = CoverShape(open, own: 40, number: 58, pill: false, still: true, turns: false), way = CoverShape(open, own: 40, number: 58, pill: false, still: false, turns: true)
        check("own Desktop: ...clear of the pictures in an opened row, further on the way", its.area.minY > open.middle.y - 14 && way.whole.width > its.whole.width && way.whole.height > its.whole.height, "\(its) \(way)")
    }

    // The row and the name on it, step by step: with the fingers, on by itself, given up.
    func slides(_ s: inout Slide, _ seconds: Double, _ fingers: Double?, open: Bool, by dt: Double = 1 / 120) { for _ in 0..<Int((seconds / dt).rounded()) { s.step(dt, fingers: fingers, open: open) } }
    var row1 = Slide(up: 1)
    slides(&row1, 0.3, 0.4, open: false)
    check("Mission Control's row: it follows the fingers", abs(row1.up - 0.6) < 0.01, "\(row1.up)")
    slides(&row1, 0.1, nil, open: true)
    check("Mission Control's row: ...on by itself, without a jump", row1.up > 0.05 && row1.up < 0.5 && !row1.isStill(open: true), "\(row1.up)")
    slides(&row1, 0.6, nil, open: true)
    check("Mission Control's row: ...at rest", row1.up == 0 && row1.isStill(open: true))
    slides(&row1, 0.3, 0.7, open: true)
    check("Mission Control's row: closed, the fingers down again", abs(row1.up - 0.7) < 0.01)
    slides(&row1, 0.7, nil, open: false)
    check("Mission Control's row: ...gone", row1.up == 1 && row1.isStill(open: false))
    var slow = Slide(up: 1), fast = Slide(up: 1)
    slides(&slow, 0.1, nil, open: true, by: 1 / 60)
    slides(&fast, 0.1, nil, open: true, by: 1 / 120)
    check("Mission Control's row: the same at any display's pace", abs(slow.up - fast.up) < 0.001, "\(slow.up) \(fast.up)")

    // By itself, opened or closed by a key: when it set off, by how far it has come.
    let gone = Slide(opens: false, for: 0.05), come = Slide(opens: true, for: 0.05)
    check("Mission Control's row: by itself, as far open as closed", abs(gone.up + come.up - 1) < 0.001 && gone.up > 0.3 && gone.up < 0.4 && Slide(opens: true, for: -1).up == 1, "\(gone.up) \(come.up)")
    let again = Slide.since(gone.up), further = Slide(opens: false, for: 0.05 + 1 / 60.0)
    check("Mission Control's row: ...when it set off, by how far it is", again.map { abs($0 - 0.05) < 0.001 } == true && Slide.since(0) == nil && Slide.since(0.99) == nil, "\(String(describing: again))")
    let byTwo = Slide.since(ratio: further.up / gone.up, after: 1 / 60.0)
    check("Mission Control's row: ...or by two steps", byTwo.map { abs($0 - 0.05 - 1 / 60.0) < 0.002 } == true && Slide.since(ratio: 1, after: 0.016) == nil && Slide.since(ratio: 2, after: 0) == nil, "\(String(describing: byTwo))")

    // One Desktop to the next in there: the Dock's steps from where it's let go (measured on 27.3, a frame apart).
    var course = SlideAlong.Course(at: -998, speed: -2398, way: 1774, back: false), steps: [Double] = []
    for _ in 0..<12 { course = course.after(1 / 60.0); steps.append(course.at) }
    check("Mission Control's Desktops: on to the next as the Dock goes", course.to == -1774 && zip(steps, [-1051, -1113, -1177, -1242, -1305, -1364, -1419, -1469, -1514, -1554, -1589, -1619]).allSatisfy { abs($0 - $1) < 7 }, "\(steps)")
    check("Mission Control's Desktops: back, given up or let go near", SlideAlong.Course(at: 300, speed: 900, way: 1774, back: true).to == 0 && SlideAlong.Course(at: 300, speed: 900, way: 1774, back: false).to == 1774 && SlideAlong.Course(at: -300, speed: 0, way: 1774, back: false).to == -1774)
    let seen = SlideAlong.Course(from: steps[1], to: steps[2], way: 1774, frame: 1 / 60.0)
    check("Mission Control's Desktops: its course by two steps of it", seen.map { $0.to == -1774 && abs($0.after(1 / 60.0).at - steps[3]) < 1 } == true && SlideAlong.Course(from: 5, to: 5, way: 1774, frame: 1 / 60.0) == nil, "\(String(describing: seen))")

    // The strip at the menu bar: black, whatever Margin's ground is; the ground over the window's first points.
    do {
        let band = DesktopLook.Band(NSRect(x: 0, y: 1000, width: 200, height: 34))
        band.show(DesktopLook.Band.Look(["cols": 1, "rows": 1, "colors": [250, 240, 230], "below": 8.0, "fade": 0.0]))
        func at(_ y: Int) -> [CGFloat] { // (from its top, points)
            guard let root = band.contentView?.layer, let c = CGContext(data: nil, width: 200, height: 42, bitsPerComponent: 8, bytesPerRow: 800, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return [] }
            root.layoutIfNeeded()
            root.render(in: c)
            guard let p = c.data?.bindMemory(to: UInt8.self, capacity: 800 * 42) else { return [] }
            return (0..<4).map { CGFloat(p[y * 800 + 400 + $0]) }
        }
        check("full screen look: the menu bar's strip is black", at(1) == [0, 0, 0, 255] && at(33) == [0, 0, 0, 255], "\(at(1)) \(at(33))")
        check("full screen look: ...Margin's ground under it, no further", (at(35).first ?? 0) > 100, "\(at(35))")
    }

    // The menu bar out of sight on Margin's Desktop by itself, where no camera and so no strip is above Margin.
    do {
        var said: [String] = [], later: [@MainActor () -> Void] = [], takes = true, refused = 0
        let bar = BarAway(show: { much, space in said.append("\(space) \((much * 100).rounded() / 100)"); return takes }, wait: { _, then in later.append(then) })
        bar.refused = { refused += 1 }
        func runs() { while !later.isEmpty { later.removeFirst()() } }
        bar.only([7])
        check("menu bar: out of sight at once on Margin's Desktop", said == ["7 0.0"] && bar.much == [7: 0], "\(said)")
        bar.only([7])
        check("menu bar: ...said again at each look", said == ["7 0.0", "7 0.0"])
        said = []
        bar.only([], slowly: true)
        bar.only([], slowly: true) // (looked at again on the way: the same way once)
        runs()
        check("menu bar: the pointer at the top, it's faded in, then as macOS has it", said.first == "7 0.13" && said.count == BarAway.steps && said.last == "7 -1.0" && bar.much.isEmpty, "\(said)")
        said = []
        bar.only([7], slowly: true)
        later.removeFirst()()
        bar.only([], slowly: true)
        runs()
        check("menu bar: the pointer back before it was gone: in again from where it was", said.prefix(3) == ["7 0.88", "7 0.75", "7 0.78"] && said.last == "7 -1.0" && bar.much.isEmpty, "\(said)")
        said = []
        bar.only([7, 9])
        bar.only([9])
        check("menu bar: each Desktop's by itself", bar.much == [9: 0] && said.contains("7 -1.0") && !said.contains("9 -1.0"), "\(said)")
        said = []
        bar.saysAgain(for: BarAway.every * 3)
        bar.saysAgain(for: BarAway.every * 3) // (the sentry's word and the row's both come)
        runs()
        check("menu bar: said again all the while Mission Control goes, and no longer", said == ["9 0.0", "9 0.0", "9 0.0", "9 0.0"], "\(said)")
        said = []
        bar.saysAgain(for: BarAway.every * 3)
        bar.hide(false, on: 9, slowly: true) // (the pointer at the top meanwhile)
        runs()
        check("menu bar: ...not over one that's being brought down", said.first == "9 0.0" && said.dropFirst().allSatisfy { $0 != "9 0.0" } && said.last == "9 -1.0" && bar.much.isEmpty, "\(said)")
        bar.only([9])
        bar.allBack()
        check("menu bar: all back as Margin goes", bar.much.isEmpty && said.last == "9 -1.0")
        said = []
        bar.only([0])
        check("menu bar: never every Desktop's at once", said.isEmpty && bar.much.isEmpty)
        takes = false
        bar.only([7])
        check("menu bar: not taken by macOS: said once, nothing kept", refused == 1 && bar.much.isEmpty)

        let screen = CGRect(x: 0, y: 0, width: 1440, height: 900)
        func at(_ y: CGFloat, band: CGFloat, bar: CGFloat, above: Bool = false) -> Bool { DesktopLook.arrives(CGPoint(x: 700, y: y), in: screen, band: band, bar: bar, above: { _ in above }) }
        check("menu bar: it comes as the pointer is at the very top", at(0, band: 0, bar: 30) && at(1, band: 0, bar: 30) && !at(3, band: 0, bar: 30) && at(0, band: 34, bar: 0) && !at(3, band: 34, bar: 0))
        check("menu bar: a few points more under another display, a strip's whole height", at(3, band: 0, bar: 30, above: true) && !at(8, band: 0, bar: 30, above: true) && at(30, band: 34, bar: 0, above: true))
        check("menu bar: a press goes through one that's out of sight, never through one that's there",
              PaneClick.away(layer: 24, [5, PaneClick.menuBar]) && !PaneClick.away(layer: 24, [5]) && !PaneClick.away(layer: 101, [5, PaneClick.menuBar]))
    }

    // A page's card 800 × 600 and its window: reaching it all round, nothing to fill; short of it on a side, that side.
    let card = CGSize(width: 800, height: 600)
    check("windowed app: a page that fills its card has nothing beside it", AppColorFill.beside(CGRect(x: -4, y: -4, width: 808, height: 608), in: card) == nil)
    let short = AppColorFill.beside(CGRect(x: -4, y: 40, width: 744, height: 600), in: card)
    check("windowed app: a page short of its card is filled on that side", short.map { p in p.parts.contains { $0.minX <= 740 && $0.maxX >= 800 && $0.minY <= 0.5 && $0.maxY >= 599.5 } && !p.parts.contains { $0.minX < 700 && $0.maxX > 100 && $0.minY < 500 && $0.maxY > 100 } } ?? false, "\(String(describing: short))")
}
