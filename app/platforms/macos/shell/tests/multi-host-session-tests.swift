// More than one item, and more than one Margin window, the session's side (HostedSession `setLayout`, docs/PEEK-SPLIT.md §1,
// SPEC-HOST §16), part of tests.swift's run: a Margin window's layout of library items on the real engine and the stand-in
// world (each page's window its profile's in its role: main's, or a card's), what its sidebar draws of it, the restored-window
// sweep sparing every role's window; then two Margin windows over one library, an item shown in one and picked in the other.
import AppKit
import Foundation

func multiHostSessionTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    layoutSessionTests()
    twoWindowsTests()
}

// ---- one Margin window's layout ----

private func layoutSessionTests() {
    let s = Sidebar("multi-host"), r = s.rig, session = r.session, engine = r.engine, links = r.links
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    s.add("TextEdit", "a.example", "b.example")
    for name in ["TextEdit", "a.example", "b.example"] { r.run { s.pick(name) } }
    let a = s["a.example"], b = s["b.example"], edit = s["TextEdit"], app = s.id("TextEdit")
    let main = HostTarget.safariWindow("s-default").id, card = HostTarget.safariWindow("s-default", .card).id
    let left = CGRect(x: 260, y: 41, width: 618, height: 933), right = CGRect(x: 886, y: 41, width: 618, height: 933)
    let over = CGRect(x: 360, y: 106, width: 1044, height: 803)

    // Side by side: the page in the profile's window (its tab changed there, no second window made), the app beside it.
    var mark = links.asked.count
    let halves = HostedLayout(main: a, mainRect: left, extras: [HostedLayout.Extra(item: edit, role: .pane, rect: right)], focused: a)
    r.run { await session.setLayout(window: 1, main: a, mainRect: left, extras: halves.extras) }
    let shows = links.asked.dropFirst(mark).filter { $0.type == "hostShow" }.map(\.payload)
    check("a page and an app side by side: the page's tab shown in the window there is, no second one opened",
          links.types(since: mark) == ["hostShow"] && int(shows.first?["windowId"]) == 90 && shows.first?["itemId"] as? String == a, "\(links.types(since: mark)) \(shows)")
    check("a page and an app side by side: each at rest over its half, both told to Margin's window, kept as one layout", r.rests(main, in: left) && r.rests(app, in: right) && r.seen.count == 2
          && r.window.hosted == engine.hosts[main]?.window && session.layout[1] == halves && session.shown[1] == a, "\(s.said) \(String(describing: session.layout[1]))")
    let tabs = (drawnState(session)["openTabs"] as? JSONObject)?["tabs"] as? JSONObject ?? [:]
    let row = { (item: String) in tabs[String(session.number(ofItem: item))] as? JSONObject }
    check("a page and an app side by side: in the sidebar the focused row is the chosen one, the other marked as in view, a third not",
          row(a)?["active"] as? Bool == true && row(edit)?["visible"] as? Bool == true && row(edit)?["active"] as? Bool == false && row(b)?["visible"] == nil, "\(tabs)")

    // The preview card: the other page over it, in a window of its own of the same profile.
    mark = links.asked.count
    r.run { await session.setLayout(window: 1, main: a, extras: [HostedLayout.Extra(item: b, role: .card, rect: over)], focused: b) }
    let its = engine.hosts[card]?.window ?? 0
    check("a card over a page: the page's window asked first, the card's made for it and its tab shown there", links.types(since: mark) == ["hostShow", "newWindow", "hostShow"]
          && session.safariWindows == [SafariKey("s-default"): 90, SafariKey("s-default", .card): 91] && int(links.asked.last?.payload["windowId"]) == 91,
          "\(links.types(since: mark)) \(session.safariWindows)")
    check("a card over a page: in front with the keys, the page over the whole page area under it, the app out of sight", r.seen == [its, engine.hosts[main]?.window ?? 0] && r.rests(card, in: over)
          && r.rests(main, in: HostedRig.page) && s.keys == "Safari" && session.shown[1] == b && engine.shown == card && engine.hosts[app]?.phase == .parked, "\(s.said) \(r.seen)")

    // A later link of the same run of Safari lists Margin's own windows as restored too (core session/restored.rs).
    (links.epochs["s-default"], links.restored["s-default"]) = ("e2", [90, 91, 7])
    mark = links.asked.count
    r.run { session.sweepRestoredSafariWindows() }
    check("a card over a page, Safari's copy linked again: no window of Margin's closed as one Safari restored", !links.types(since: mark).contains("closeWindow") && r.seen.count == 2,
          "\(links.types(since: mark))")

    r.run { s.pick("TextEdit") }
    check("a card over a page, a row picked: that one alone over the page, the layout gone", s.shows("TextEdit") && session.layout.isEmpty, "\(s.said) \(session.layout)")
}

// ---- two Margin windows over one library ----

// (An app has one window, and Safari one for a profile: an item is over one of Margin's windows at a time. The other one shows a
// card with its name in its place, and the item comes over there as it's picked or that window is clicked.)
private func twoWindowsTests() {
    let s = Sidebar("two-windows"), r = s.rig, w = r.w, session = r.session
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    let one = r.window, two = FakeHostedWindow(id: 2, number: 77)
    w.wins[two.number] = FakeHostWorld.Win(pid: FakeHostWorld.own, spaces: [FakeHostWorld.marginSpace])
    session.window = { id in id == nil || id == 1 ? one : id == 2 ? two : nil }
    session.windowIds = { [1, 2] }
    s.add("Notes", "TextEdit", "a.example")
    for name in ["TextEdit", "a.example", "Notes"] { r.run { s.pick(name) } }

    // `its`: the item over that Margin window; `card`: the one named on the other's card.
    func over(_ here: FakeHostedWindow, _ name: String, card: String?) -> Bool {
        let there = here === one ? two : one, host = session.open[s[name]]?.host
        return session.shown[here.id] == s[name] && r.engine.marginWindow == here.number && here.hosting && here.elsewhere == nil && here.showing == nil
            && r.seen.filter { $0 != two.number } == [host.flatMap { r.engine.hosts[$0]?.window }].compactMap { $0 } && s.keys == (Sidebar.apps[name] == nil ? "Safari" : name)
            && !there.hosting && there.elsewhere == card && session.shown[there.id] == nil
    }
    var said: String { "\(s.said) window \(r.engine.marginWindow), cards \(one.elsewhere ?? "none") and \(two.elsewhere ?? "none"), seen \(r.seen)" }
    check("two Margin windows: set up: Notes over the first, the second with nothing", over(one, "Notes", card: nil), said)
    let launches = w.calls.filter { $0.hasPrefix("launch") }.count
    let cases: [(what: String, does: () -> Void, here: FakeHostedWindow, name: String, card: String)] = [
        ("Notes picked in the second", { s.pick("Notes", in: 2) }, two, "Notes", "Notes"),
        ("the first one clicked", { session.focused(1) }, one, "Notes", "Notes"),
        ("another app picked in the second", { s.pick("TextEdit", in: 2) }, two, "TextEdit", "Notes"),
        ("the first one clicked again", { session.focused(1) }, one, "Notes", "TextEdit"),
        ("a page picked in the second", { s.pick("a.example", in: 2) }, two, "a.example", "Notes"),
        ("that page picked in the first", { s.pick("a.example") }, one, "a.example", "a.example"),
    ]
    for c in cases {
        r.run { c.does() }
        check("two Margin windows, \(c.what): it's over that window with the keys, a card with \(c.card) in the other", over(c.here, c.name, card: c.card), said)
    }
    check("two Margin windows: nothing started again, no second window of Safari's", w.calls.filter { $0.hasPrefix("launch") }.count == launches
          && session.safariWindows == [SafariKey("s-default"): 90], "\(session.safariWindows)")
    let mark = w.acts.count
    r.run { s.close("a.example") }
    check("two Margin windows, a row closed that both had: the one before it in the first, no card for it left in the second", over(one, "TextEdit", card: nil), "\(said) \(w.acts.dropFirst(mark))")

    // Its window closed (the red button): what it showed goes out of sight, still open, and shows in the other at a pick.
    r.run { s.pick("Notes", in: 2) }
    r.run { await withCheckedContinuation { k in session.windowClosing(two) { k.resume() } }; session.windowClosed(2) }
    session.window = { id in id == nil || id == 1 ? one : nil }
    session.windowIds = { [1] }
    check("two Margin windows, the one with the item closed: nothing over the other but its own page, the item still open", s.isOpen("Notes") && w.processRuns(pid: s.pid("Notes"))
          && r.engine.shown == nil, said)
    r.run { s.pick("Notes") }
    check("two Margin windows, the one with the item closed: it's over the other at a pick, not started again", s.shows("Notes") && s.launches("Notes") == 1, said)
}
