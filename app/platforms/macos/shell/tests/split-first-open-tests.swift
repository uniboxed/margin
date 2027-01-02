// A split's first open, neither app running, part of tests.swift's run, in the order of a complaint of 2026-12-01: "When it
// first loads, it shows one loader with no split view and then loads the split view." Calculator shown alone; then a split of
// Notes and TextEdit. So: the split drawn at once with a loader in each half, never one over the whole page; each half let
// through only once its own window is in its place; Calculator never seen through them.
//
// What Margin's page draws is the real core page's (PageCore, margin-core page/mod.rs and page/cover.rs), told what the session
// tells Margin's window, as MarginWindowController does; looked at whenever something is said and at every step of the clock.
import AppKit
import Foundation
import MarginCore

func splitFirstOpenTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    let s = SplitRig(), w = s.w, window = s.window, names = ["TextEdit", "Notes"]
    defer { s.ends() }
    s.opens("Calculator")
    for n in names { s.adds(n) }
    s.shows("split first open: an app shown alone, the split's two not running", "Calculator")

    let page = PageCore(pointerEvery: 0.05), content = FakeHostWorld.display
    page.configure(grace: nil, switchGrace: nil, startupLabel: "", order: false, raised: 1000, normal: 0)
    page.setFullScreen(true)
    // (Its page's own report of its layout: the split's halves, once it draws them.)
    var reported = ""
    func reports() {
        let panes = window.paneLayout.map { l in
            let list = l.panes.map { p in #"{"id":"\#(p.item)","rect":[\#(Int(p.rect.minX - content.minX)),\#(Int(p.rect.minY - content.minY)),\#(Int(p.rect.width)),\#(Int(p.rect.height))]}"# }
            return #","split":"\#(l.split)","panes":[\#(list.joined(separator: ","))]"#
        } ?? ""
        let layout = #"{"insets":{"left":260,"top":8,"right":8,"bottom":8},"radius":6,"radii":[6,6,6,6],"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true\#(panes)}"#
        guard layout != reported else { return }
        reported = layout
        _ = Array(layout.utf8).withUnsafeBufferPointer { page.setLayout($0) }
    }
    var grace: Double?
    func settles(_ s: MarginSettled) { grace = s.grace ? s.deadline : nil }
    reports()
    _ = page.setHosting(true)
    _ = page.update(content: content, display: content)
    _ = page.setHosted(window.hosted)
    page.setHostedFrame(window.hosted.flatMap { w.bounds(window: $0) })
    _ = page.settle(now: w.clock)
    _ = page.placeHole(content: content)

    // One look: whose loader is up, and what's in view through each hole.
    struct Look: Equatable { var whole: Bool, loaders: [String], through: [String], wrong: [String] }
    var looks: [Look] = []
    func look() {
        guard !w.frozen else { return }
        if let g = grace, w.clock >= g { grace = nil; _ = page.graceOver() }
        reports()
        _ = page.placeHole(content: content)
        let up = page.panesCoverMessage, order = w.order().filter { $0 != FakeHostWorld.marginPanel }
        var l = Look(whole: !page.stateMessage.contains(#""state":"shown""#), loaders: names.filter { up.contains(#""item":"\#(s.item($0))""#) }, through: [], wrong: [])
        for h in page.holes {
            let top = order.first { w.bounds(window: $0)?.contains(CGPoint(x: h.midX, y: h.midY)) == true }.map(s.name(ofWindow:)) ?? "nothing"
            l.through.append(top)
            // (Its own half's, there already, and the hole within that.)
            if !names.contains(top) || !s.box(top).contains(h) || !s.r.rests(s.host(top), in: s.box(top)) {
                l.wrong.append("\(top) at \(s.r.engine.r(w.bounds(window: s.number(top)))) through \(s.r.engine.r(h))")
            }
        }
        if looks.last != l { looks.append(l) }
    }
    window.onSaid = { what in
        switch what {
        case "setHosted":
            _ = page.setHosted(window.hosted)
            page.setHostedFrame(window.hosted.flatMap { w.bounds(window: $0) })
            settles(page.settle(now: w.clock))
        case "closeHole": _ = page.hostedClosed(window.closedHoles.last ?? -1)
        case "setVisibleHosts":
            let list = window.visibleSaid.last ?? []
            _ = page.setVisible(list)
            page.setFrames(Dictionary(list.compactMap { b in w.bounds(window: b.window).map { (b.window, $0) } }, uniquingKeysWith: { a, _ in a }))
        case "setPanesCover": if page.setPanesCover(window.panesCoverSaid.last ?? "[]") { settles(page.settle(now: w.clock)) }
        case "setLoading":
            _ = page.setLoading(window.loading, app: nil)
            settles(page.settle(now: w.clock))
        default:
            _ = page.setShowing(window.showing, app: nil, pace: window.showingPace)
            settles(page.settle(now: w.clock))
        }
        look()
    }
    w.onClock = look
    s.splits("Notes", "TextEdit")
    (w.onClock, window.onSaid) = (nil, nil)
    s.shows("split first open: made: both side by side, the one added with the keys", "TextEdit", "Notes")
    check("split first open: ...drawn at once with a loader in each half", looks.first?.loaders == names && looks.first?.through == [], "\(looks.prefix(2))")
    check("split first open: ...never one loader over the whole page", looks.allSatisfy { !$0.whole }, "\(looks)")
    check("split first open: ...each half let through only with its own window there, never the app before", looks.allSatisfy(\.wrong.isEmpty), "\(looks.flatMap(\.wrong))")
    check("split first open: ...no loader gone before its half is let through", looks.allSatisfy { l in names.allSatisfy { l.loaders.contains($0) || l.through.contains($0) } }, "\(looks)")
    check("split first open: ...at the end both let through, no loader left", looks.last.map { $0.loaders.isEmpty && Set($0.through) == Set(names) } == true, "\(String(describing: looks.last))")
}
