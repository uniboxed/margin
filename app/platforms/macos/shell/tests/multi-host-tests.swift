// Several of Margin's items in view at once (docs/PEEK-SPLIT.md: a split's panes, a preview's card), what the shell itself does
// for them, part of tests.swift's run: the ids of a card's and a pane's window; where the pointer goes through Margin's window;
// the ground's cut-outs. How the engine lays them out and what a person sees of it is engine-views-tests.swift's.
import AppKit
import Foundation
import MarginCore

func multiHostTests() {
    // A page's window by its profile and its part. The log never has the profile's name.
    do {
        let main = HostTarget.safariWindow("Work").id, card = HostTarget.safariWindow("Work", .card).id, pane = HostTarget.safariWindow(nil, .pane(2)).id
        check("several: a card's and a pane's id: their page's with the part after it",
              main.raw == "safari:Work" && card.raw == "safari:Work#card" && pane.raw == "safari:#pane2" && HostTarget.safariWindow("Work", .main).id == main,
              "\(main.raw) \(card.raw) \(pane.raw)")
        check("several: ...logged with the part, never the profile's name",
              card.description == main.description + "#card" && card.description.hasPrefix("safari:p") && !card.description.contains("Work") && pane.description == "safari:default#pane2",
              "\(card.description) \(pane.description)")
    }
    let page = CGRect(x: 290, y: 74, width: 1412, height: 1025), window = CGRect(x: 0, y: 34, width: 1710, height: 1073)
    let left = CGRect(x: 290, y: 74, width: 702, height: 1025), right = CGRect(x: 1000, y: 74, width: 702, height: 1025), card = CGRect(x: 600, y: 200, width: 700, height: 600)
    // Who has the pointer: what's shown where it's seen, Margin everywhere else. A press goes where the pointer does.
    do {
        let menu = CGRect(x: 300, y: 80, width: 200, height: 300), popover = CGRect(x: 200, y: 400, width: 180, height: 200)
        let split = Slot(rect: page, radius: 10, hits: [menu], holes: [left, right]), one = Slot(rect: page, radius: 10), carded = Slot(rect: page, radius: 10, holes: [card])
        let past = Slot(rect: page, radius: 10, hits: [menu], holes: [left, right], beyond: [popover])
        let cases: [(what: String, slot: Slot, at: CGPoint, through: Bool)] = [
            ("one shown: anywhere in the page", one, CGPoint(x: 996, y: 500), true),
            ("one shown: the sidebar", one, CGPoint(x: 250, y: 450), false),
            ("a split: its left part", split, CGPoint(x: 700, y: 500), true),
            ("a split: its right part", split, CGPoint(x: 1300, y: 500), true),
            ("a split: the divider between them", split, CGPoint(x: 996, y: 500), false),
            ("a split: a menu of Margin's over a part", split, CGPoint(x: 350, y: 200), false),
            ("a card open: the card", carded, CGPoint(x: 900, y: 500), true),
            ("a card open: the page round it (a press there closes it)", carded, CGPoint(x: 400, y: 900), false),
            ("an app's popover over the sidebar: there", past, CGPoint(x: 250, y: 450), true),
            ("an app's popover over the sidebar: the sidebar beside it", past, CGPoint(x: 250, y: 700), false),
        ]
        for c in cases {
            let way = PassThrough.pressWay(c.at, content: window, slot: c.slot, controls: nil, fullScreen: false, keysStay: true)
            check("pointer: \(c.what): \(c.through ? "the app's" : "Margin's")",
                  PassThrough.pageGets(c.at, c.slot) == c.through && (way == .through) == c.through, "\(PassThrough.pageGets(c.at, c.slot)) \(way)")
        }
        // (Its see-through parts are filled there: the window server gives the pointer to what's under a clear pixel.)
        let filled = CatchRegion.of(frame: window, slot: carded)
        func fills(_ p: CGPoint) -> Bool { filled.contains(CGPoint(x: p.x - window.minX, y: p.y - window.minY), in: window.size) }
        check("pointer: a card open: the page round it filled, the card not", fills(CGPoint(x: 400, y: 900)) && !fills(CGPoint(x: 900, y: 500)), "\(filled)")
    }
    // The holes in Margin's ground: one over another isn't filled again (even-odd), so a card adds only what's in no hole yet.
    do {
        let corners: [CGFloat] = [10, 10, 10, 10], l: [CGFloat] = [10, 0, 0, 10], r: [CGFloat] = [0, 10, 10, 0]
        typealias Hole = WindowGroundView.Hole
        let over = MarginWindowController.groundHoles([(page, corners), (card, [])]), between = MarginWindowController.groundHoles([(left, l), (right, r), (card, [])])
        check("ground: a card over one page: its hole alone", over == [Hole(rect: page, radii: corners)], "\(over)")
        check("ground: a card over two parts: theirs, and the divider under the card",
              between == [Hole(rect: left, radii: l), Hole(rect: right, radii: r),
                          Hole(rect: CGRect(x: left.maxX, y: card.minY, width: right.minX - left.maxX, height: card.height), radii: [])], "\(between)")
    }
}
