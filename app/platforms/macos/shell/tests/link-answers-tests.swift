// A link from another app, Margin the default browser (docs/LINK-ROUTING.md, decisions/2026-12-23-links-and-small-windows.md),
// part of tests.swift's run: it opens where the person is. In Margin, in a card over what's shown; elsewhere, in a small window
// of its own there, while what Margin shows stays as it is; else as a new row in Margin's window. The session with the engine,
// and the shell's part up to where it asks macOS (which app is in front, which Desktop is shown: only on the real screen).
import AppKit
import Foundation

func linkAnswersTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    linkAnswers()
    linkSmallWindow()
    linkBeforeMargin()
    linkFromBeside()
}

// The display's part without the menu bar, where a small window may go.
private let screen = CGRect(x: 0, y: 34, width: 1512, height: 948)

// A link opened, the person `from` there (as the shell says it, "": Margin's window comes for it): Margin's answer.
private func opens(_ s: Sidebar, _ url: String, from front: String) -> (way: String, frame: CGRect?, id: String?) {
    var said: (way: String, frame: CGRect?, id: String?) = ("", nil, nil)
    s.rig.run { s.rig.session.openLink(url, windowId: nil, front: front, area: front.isEmpty ? nil : screen) { said = ($0, $1, $2) }; await s.rig.w.sleep(0.05) }
    return said
}

// ---- in Margin's window ----

private func linkAnswers() {
    let s = Sidebar("links"), r = s.rig, w = r.w, session = r.session
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    var settings: JSONObject = [:]
    session.uiSettings = { settings }
    s.add("Notes")
    r.run { s.pick("Notes") }
    let notes = r.engine.shownWindow ?? 0
    func rows() -> Set<String> { Set(s.library.items().compactMap { $0.value["url"] as? String }) }
    let first = rows()

    var said = opens(s, "https://card.example/", from: "margin")
    let card = r.engine.hosts[HostTarget.safariWindow("s-default", .card).id]?.window ?? 0
    check("a link while the person is in Margin: a card with its page over the app shown, with the keys; that app still there under it, no new row",
          said.way == "card" && r.seen == [card, notes] && s.keys == "Safari" && session.shown[1] == s["Notes"] && rows() == first, "\(said) \(r.seen) \(s.said)")
    r.run { s.pick("Notes") }
    check("a link's card, a row picked: the card gone", s.shows("Notes") && rows() == first, s.said)

    // A new row in front, its page there with the keys. (Each time its page is another one.)
    settings = ["quickWindows": false]
    let cases: [(what: String, from: String, before: () -> Void)] = [
        ("Margin comes for it (hidden, or no window of its there)", "", {}), ("small windows off in Settings, the person elsewhere", "elsewhere", {}),
        ("the person in Margin, its launcher shown", "margin", { session.openLauncher(windowId: 1, settings: false) }),
        ("small windows on, Safari's copy can't make one", "elsewhere", { settings = [:] }),
    ]
    for (n, c) in cases.enumerated() {
        r.run { s.pick("Notes"); await w.sleep(1); c.before() }
        let url = "https://row\(n).example/", had = rows()
        said = opens(s, url, from: c.from)
        let item = session.shown[1]
        check("a link, \(c.what): a new row, its page shown with the keys", said.way == "item" && rows().subtracting(had) == [url]
              && item.flatMap { its in s.library.items().first { $0.id == its } }?.value["url"] as? String == url
              && item.flatMap { session.open[$0]?.host }.map { r.engine.shown == $0 && r.rests($0) } == true && s.keys == "Safari", "\(said) \(s.said)")
    }
    let had = rows()
    for url in ["ftp://files.example/", "javascript:alert(1)", "file:///etc/hosts"] {
        said = opens(s, url, from: "margin")
        check("a link that is no web address (\(url.prefix { $0 != ":" })): refused, nothing opened", said.way == "refused" && rows() == had, "\(said)")
    }

    // Margin hidden (⌘H): what it shows is out of sight with it, and the link's page is there as it comes back.
    r.run { s.pick("Notes") }
    r.run { r.margin.hide(); await w.sleep(1) }
    session.openLink("https://hidden.example/", windowId: nil) { said = ($0, $1, $2) }
    r.pass(1) // (not run to its end: its page waits for Margin)
    let hidden = r.seen
    r.run { r.margin.back(); await w.sleep(1) }
    check("a link while Margin is hidden: nothing seen before it's back, then the link's page with the keys", said.way == "item" && hidden.isEmpty && s.keys == "Safari"
          && r.seen == [r.engine.shownWindow ?? 0] && r.engine.shown == HostTarget.safariWindow("s-default").id && r.rests(HostTarget.safariWindow("s-default").id), "\(said) \(hidden) \(s.said)")
}

// ---- a small window of its own, where the person is ----

private func linkSmallWindow() {
    let s = Sidebar("links-small"), r = s.rig, w = r.w, engine = r.engine, session = r.session
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    s.add("Notes", "a.example")
    for name in ["a.example", "Notes"] { r.run { s.pick(name) } }
    let safari = s.pid("a.example"), page = engine.hosts[HostTarget.safariWindow("s-default").id]?.window ?? 0, shown = engine.shownWindow
    var small = 0
    r.links.onQuickWindow = { ask in
        let n = { (k: String) in CGFloat(truncating: ask[k] as? NSNumber ?? 0) }
        if small == 0 { small = w.newWindow(of: safari, CGRect(x: n("left"), y: n("top"), width: n("width"), height: n("height"))) } else { w.orderIn(small) }
        let b = w.bounds(window: small) ?? .zero
        return ["windowId": 200, "bounds": ["left": b.minX, "top": b.minY, "width": b.width, "height": b.height]]
    }
    // The person on their own Desktop, in Mail; the shell counts the link as on its way, then the window as a small one's.
    w.start("com.apple.mail")
    r.run { w.personSwipes(to: FakeHostWorld.desktop); await w.sleep(1) }
    let before = (rows: s.library.items().count, calls: w.acts.count)
    engine.quickPending += 1
    var said = opens(s, "https://small.example/", from: "elsewhere")
    let there = w.wins[small]?.spaces ?? []
    engine.quickWindows = [small]
    engine.quickPending -= 1
    r.pass(1)
    check("a link while the person is elsewhere: a small window on their Desktop, at the place the answer says", said.way == "quick" && there == [FakeHostWorld.desktop]
          && said.frame == w.bounds(window: small) && said.frame.map(screen.contains) == true, "\(said) \(there)")
    check("a link's small window: no row for it, Margin's Desktop not gone to, what it shows and its page as they were", s.library.items().count == before.rows
          && w.current == FakeHostWorld.desktop && engine.shownWindow == shown && session.shown[1] == s["Notes"]
          && w.wins[page]?.spaces == [FakeHostWorld.marginSpace], "\(s.said) \(w.acts.dropFirst(before.calls))")
    let id = said.id
    said = opens(s, "https://small.example/", from: "elsewhere")
    check("the same link again: its small window in front again, no second one", said.way == "quick" && said.id == id && r.links.types().last == "hostFocusQuick"
          && r.links.types().filter { $0 == "hostQuickWindow" }.count == 1, "\(said) \(r.links.types().suffix(2))")

    // Back in Margin with it still open: it's never taken for a page of its, and stays where it is.
    r.run { w.personSwipes(to: FakeHostWorld.marginSpace); await w.sleep(1) }
    let frame = w.bounds(window: small)
    r.run { s.pick("a.example") }
    check("a small window open, a page picked in Margin: its own window shown, the small one left on the person's Desktop as it is",
          s.shows("a.example") && engine.shownWindow == page && w.wins[small]?.spaces == [FakeHostWorld.desktop] && w.bounds(window: small) == frame, "\(s.said) \(String(describing: w.wins[small]))")

    // Safari as a whole lives on Margin's Desktop but for that time.
    let off = w.assigned[safari]
    r.run { w.closeWindow(small); engine.quickWindows = []; await w.sleep(1) }
    check("the small window closed: Safari's next windows open on Margin's Desktop again", off == nil && w.assigned[safari] == FakeHostWorld.marginSpace && s.shows("a.example"),
          "\(String(describing: off)) \(String(describing: w.assigned[safari]))")
    // A link that never comes to a window: not for good.
    engine.quickPending += 1
    let away = w.assigned[safari]
    r.pass(20)
    check("a link that never got its window: Safari back on Margin's Desktop after a while", away == nil && w.assigned[safari] == FakeHostWorld.marginSpace,
          "\(String(describing: away)) \(String(describing: w.assigned[safari]))")
    engine.quickPending -= 1
}

// ---- a link before Margin has a window for it ----

private func linkBeforeMargin() {
    let s = Sidebar("links-kept"), r = s.rig, session = r.session, window = r.window
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    session.window = { _ in nil }
    let said = opens(s, "https://kept.example/", from: "")
    let none = s.library.items().isEmpty
    session.window = { id in id == nil || id == 1 ? window : nil }
    r.run { session.resumeLast(window); await r.w.sleep(1) }
    let item = s.library.items().first
    check("a link with no window of Margin's: kept, its page shown as one opens", said.way == "kept" && none && item?.value["url"] as? String == "https://kept.example/"
          && session.shown[1] == item?.id && s.keys == "Safari", "\(said) \(none) \(s.said)")

    // The shell, before its session is there (a link that started Margin), then with it.
    let root = tempFolder("links-shell")
    defer { try? FileManager.default.removeItem(at: root) }
    var options = Shell.Options()
    (options.harness, options.root, options.dataRoot, options.hostSystem) = (true, testAppRoot, root, FakeHostWorld())
    let shell = Shell(link: SocketLink(), apps: StubApps(), hotKeys: FakeRegistrar(), options: options)
    defer { shell.stop {} }
    var came: [(String, String)] = [], shows = 0
    shell.opens(["https://one.example/", "https://two.example/"]) { shows += 1 }
    let early = came.count
    shell.openLink = { url, facts, _ in came.append((url, facts.front)) }
    check("links that start Margin: its window shown, each opened once it's ready, in their order, in that window", shows == 1 && early == 0
          && came.map(\.0) == ["https://one.example/", "https://two.example/"] && came.allSatisfy { $0.1.isEmpty }, "\(shows) \(early) \(came)")

    // Running, the person elsewhere, its core answering no small window (here: Margin has no window at all): Margin's is shown
    // after all, and Safari isn't let off its Desktop for one that never comes.
    _ = shell.makeHostedSource()
    let own = shell.openLink
    var facts: Shell.LinkFacts?, ways: [String] = [], pending = -1
    shell.openLink = { url, f, then in (facts, pending) = (f, shell.host?.quickPending ?? -1); own?(url, f) { way, frame, id in ways.append(way); then(way, frame, id) } }
    shows = 0
    hostRun { shell.opens(["https://three.example/"]) { shows += 1 }; for _ in 0..<200 where ways.isEmpty { await Task.yield() } }
    check("a link, the person elsewhere, no small window for it: Margin's own window shown instead, nothing left waiting for one", facts?.front == "elsewhere" && facts?.area != nil && pending == 1
          && ways == ["kept"] && shows == 1 && shell.host?.quickPending == 0, "\(String(describing: facts)) \(pending) \(ways) \(shows) \(shell.host?.quickPending ?? -1)")
}

// ---- from an app on another display, Margin in view on its own ----

// Margin comes in front for the link and gives its app the keys before it's handed over: the person is where they were.
@MainActor private func linkFromBeside() {
    let guest: pid_t = 9, margin: pid_t = 1, notes: pid_t = 2, its: Set<pid_t> = [margin, notes]
    func left(_ fronts: [(pid_t, Double)], pressed: Double = -1) -> pid_t? {
        LinkFront.left(fronts.map { (pid: $0.0, since: $0.1) }, front: fronts.last?.0 ?? 0, margins: its, pressed: pressed, now: 10)
    }
    check("a link from beside Margin: its app in front for a moment: the person is still in the other", left([(guest, 1), (margin, 9.9), (notes, 9.95)]) == guest)
    check("a link from beside Margin: ...in Margin for longer: in Margin", left([(guest, 1), (margin, 5), (notes, 5.05)]) == nil)
    check("a link from beside Margin: ...pressed in Margin meanwhile: in Margin", left([(guest, 1), (margin, 9.5)], pressed: 9.7) == nil)
    check("a link from beside Margin: ...the other one in front: that one", left([(notes, 5), (guest, 9.9)]) == nil && left([(notes, 5)]) == nil)

    // Safari opens it on the display its own window in front is on: a page Margin shows, on the other one.
    let laptop = CGRect(x: 0, y: 0, width: 1710, height: 1107), other = CGRect(x: 1710, y: 0, width: 1920, height: 1080), free = CGRect(x: 0, y: 34, width: 1710, height: 1073)
    func place(_ x: Double, _ y: Double, _ w: Double = 1340, _ h: Double = 926, in area: CGRect = free) -> CGPoint? { LinkFront.place(CGRect(x: x, y: y, width: w, height: h), in: area, [laptop, other]) }
    check("a small window opened on Margin's display: to the person's, the same place there", place(1827, 40) == CGPoint(x: 117, y: 74))
    check("a small window opened on Margin's display: ...whole on it", place(2200, 150) == CGPoint(x: 370, y: 181), "\(String(describing: place(2200, 150)))")
    check("a small window opened on Margin's display: ...as far as it fits", place(1800, 40, 1800, 1050) == CGPoint(x: 0, y: 57), "\(String(describing: place(1800, 40, 1800, 1050)))")
    check("a small window on the person's display: left there", place(117, 57) == nil && place(1944, 57, in: other) == nil)
}
