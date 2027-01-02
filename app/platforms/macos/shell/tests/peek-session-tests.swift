// The preview card and Quick Tab as a person has them (HostedPeek.swift, docs/PEEK-SPLIT.md §2, §3), part of tests.swift's
// run, on split-tests.swift's rig (`SplitRig`, the card's name there "card"). Over a page: opened, closed each way it can be,
// kept with the page it's over, made a tab, refused; its window's own life; Quick Tab's field, its search, and with nothing
// shown under it. Over a split: peek-split-tests.swift.
import AppKit
import Foundation

extension SplitRig {
    // A link pressed for a preview in a page of Safari's window `window` (its copy's id; 90: the profile's main one). The answer
    // is what that page is told: after a no, or none in time, it opens the link itself.
    @discardableResult func previews(_ url: String, in window: Int = 90, inTime: Double = 5) -> Bool? {
        r.run { [self] in r.session.peekOpen(profile: "s-default", windowId: window, msg: ["id": "to \(url)", "url": url, "notAfter": (Date().timeIntervalSince1970 + inTime) * 1000]) }
        guard let last = r.links.asked.last(where: { $0.type == "peekAnswer" })?.payload, last["id"] as? String == "to \(url)" else { return nil }
        return last["ok"] as? Bool
    }
    var cardWindow: Int? { r.session.safariWindows[SafariKey("s-default", .card)] } // its copy's id of the card's window
    // Esc ("close") or ⌘↩ ("expand") in the card's page; the page it's at now, a link followed in it.
    func cardKey(_ key: String) { r.run { [self] in r.session.cardKey(profile: "s-default", windowId: cardWindow, key: key) } }
    func cardGoes(to url: String, _ title: String) { r.run { [self] in r.session.cardPage(profile: "s-default", windowId: cardWindow, msg: ["url": url, "title": title]) } }
    func pressesAround() { r.run { [self] in r.session.caughtPress(window, at: CGPoint(x: 300, y: 100)) } } // on the dimmed page
    // The card as Margin's page was told of it, `nil` as it's gone, since its `mark`th word.
    func cardSaid(since mark: Int) -> [JSONObject?] {
        window.pushed.dropFirst(mark).compactMap { (try? JSONSerialization.jsonObject(with: Data($0.utf8))) as? JSONObject }
            .filter { $0["type"] as? String == "peek" }.map { $0["peek"] as? JSONObject }
    }
}

func peekSessionTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    let s = SplitRig()
    defer { s.ends() }
    s.r.run { s.r.session.littleArcGo(windowId: 1, url: "https://a.example/", spaceId: s.home) }
    s.shows("quick tab: with nothing shown to be over: what's chosen is a new tab", "a")
    s.opens("b")
    s.window.cardRect = CGRect(x: 360, y: 150, width: 1044, height: 700)
    peekOpens(s)
    peekCloses(s)
    peekKept(s)
    peekRefused(s)
    peekWindowEnds(s)
    quickTab(s)
}

private func peekOpens(_ s: SplitRig) {
    let mark = s.window.pushed.count, loaders = s.window.loadings.count, url = "https://docs.example/guide"
    var answer: Bool?
    let did = s.during { answer = s.previews(url) }
    s.shows("peek: a link pressed for a preview: its page in a card over the page, with the keys", "card", "b")
    check("peek: ...its page answered at once, before anything is opened", answer == true && did.asked.first?.type == "peekAnswer", "\(String(describing: answer)) \(did.asked.map(\.type))")
    // (Made with a new-tab page first, its address field would hold Safari's toolbar down over the card.)
    let shown = asks(did, "hostShow").filter { $0["role"] as? String == "card" }
    check("peek: ...in a window made at that page",
          asks(did, "newWindow").map { $0["url"] as? String } == [url] && shown.map { $0["url"] as? String } == [url] && shown.first?["fresh"] as? Bool == true, "\(did.asked)")
    let said = s.cardSaid(since: mark)
    check("peek: ...its own loader till it's there, never the page's",
          said.first??["loading"] as? Bool == true && said.last??["loading"] as? Bool == false && s.window.loadings.count == loaders, "\(said)")
    check("peek: ...no row of its own in the sidebar", ((drawnState(s.r.session)["openTabs"] as? JSONObject)?["tabs"] as? JSONObject)?.count == 2 && s.library.items(space: s.home).count == 2)
}

private func peekCloses(_ s: SplitRig) {
    let ways: [(String, () -> Void)] = [
        ("⌘W", { s.asks("closeTab") }),
        ("a press on the dimmed page around it", { s.pressesAround() }),
        ("Esc in its page", { s.cardKey("close") }),
        ("its link opened by the page itself, the answer too late there", { s.r.run { s.r.session.peekCancel(profile: "s-default", msg: ["id": "to https://docs.example/more"]) } }),
    ]
    for (how, closes) in ways {
        if s.r.session.cards.isEmpty { s.previews("https://docs.example/more") }
        let mark = s.window.pushed.count, did = s.during(closes)
        s.shows("peek: \(how): the card gone, the page under it with the keys", "b")
        check("peek: ...only the card's tab closed, Margin's page told first (\(how))",
              asks(did, "hostCardClose").count == 1 && asks(did, "hostClose").isEmpty && s.cardSaid(since: mark).first.map { $0 == nil } == true && s.library.items(space: s.home).count == 2,
              "\(did.asked) \(s.cardSaid(since: mark))")
    }
    let did = s.during { s.previews("https://docs.example/again") }
    s.shows("peek: a preview again: the card over the page", "card", "b")
    check("peek: ...in its window as it was, at the new page",
          asks(did, "newWindow").isEmpty && asks(did, "hostShow").last.map { $0["fresh"] as? Bool == true && $0["url"] as? String == "https://docs.example/again" } == true, "\(did.asked)")
    s.r.margin.wantsKeys = true
    s.r.run { s.w.comesFront(FakeHostWorld.own) }
    s.r.margin.wantsKeys = false
    s.r.run { s.r.session.fieldClosed(s.window) }
    s.shows("peek: the palette opened and closed: the keys back with the card", "card", "b")
}

// With the page it's over; then a tab of its own.
private func peekKept(_ s: SplitRig) {
    s.picks("a")
    s.shows("peek: another tab picked: the card gone with its page", "a")
    var did = s.during { s.picks("b") }
    s.shows("peek: ...back at that page: the card over it again", "card", "b")
    check("peek: ...as it was left, not loaded again", asks(did, "hostShow").filter { $0["role"] as? String == "card" }.allSatisfy { $0["fresh"] == nil }, "\(did.asked)")
    s.cardGoes(to: "https://c.example/", "Page C")
    did = s.during { s.cardKey("expand") }
    s.shows("peek: expanded: its page a tab of the space, whole", "c")
    check("peek: ...the page it was at by then, its own tab moved",
          asks(did, "hostPromotePeek").map { [$0["fromItemId"], $0["toItemId"]].map { $0 as? String } } == [["peek-card", s.item("c")]]
          && s.library.items(space: s.home).first { $0.id == s.item("c") }?.value["title"] as? String == "Page C",
          "\(did.asked)")
    s.picks("b")
    s.shows("peek: ...the page it was over: no card any more", "b")
}

private func peekRefused(_ s: SplitRig) {
    let cases: [(String, String, Int, Double)] = [
        ("pressed in a window that isn't in Margin", "https://x.example/", 7, 5), ("come too late", "https://y.example/", 90, -1), ("to no web page", "javascript:alert(1)", 90, 5),
    ]
    for (why, url, window, inTime) in cases {
        var answer: Bool?
        let did = s.during { answer = s.previews(url, in: window, inTime: inTime) }
        check("peek: a link \(why): no card, the page told to open it itself",
              answer == false && s.r.session.cards.isEmpty && did.asked.map(\.type) == ["peekAnswer"], "\(String(describing: answer)) \(did.asked)")
    }
}

// Its place where a theme gives it none; its window closed when it isn't used, and with its profile's.
private func peekWindowEnds(_ s: SplitRig) {
    let place = s.window.cardRect, page = s.box("b")
    s.window.cardRect = nil
    s.previews("https://docs.example/")
    s.shows("peek: a theme that has no place for it: the card over the page all the same", "card", "b")
    check("peek: ...in the middle", abs(s.box("card").midX - page.midX) <= 1 && page.contains(s.box("card")), "\(s.box("card")) in \(page)")
    s.window.cardRect = place
    s.asks("closeTab")
    var did = s.during { s.r.run { s.r.session.sweepRestoredSafariWindows() } }
    check("peek: closed a moment ago: its window kept for the next", asks(did, "closeWindow").isEmpty && s.r.engine.isHosted(s.host("card")), "\(did.asked)")
    let its = s.cardWindow
    s.w.clock += HostedSession.cardIdle + 1
    did = s.during { s.r.run { s.r.session.sweepRestoredSafariWindows() } }
    check("peek: not used for 15 minutes: its window closed, no other", asks(did, "closeWindow").map { int($0["windowId"]) } == [its] && !s.r.engine.isHosted(s.host("card")), "\(did.asked)")
    did = s.during { s.previews("https://docs.example/") }
    s.shows("peek: ...the next preview in a new one", "card", "b")
    check("peek: ...(made for it)", asks(did, "newWindow").count == 1, "\(did.asked)")
    s.asks("closeTab")
    s.r.run { await s.r.engine.close(s.host("b")) }
    check("peek: the profile's own window closed: the card's with it",
          !s.r.engine.isHosted(s.host("card")) && s.w.windows(of: s.pid("a")).allSatisfy { s.w.closedWins.contains($0) }, "\(s.w.windows(of: s.pid("a")))")
}

private func quickTab(_ s: SplitRig) {
    s.picks("a")
    s.r.run { s.r.session.littleArcOpened(windowId: 1, spaceId: s.home) }
    let did = s.during { s.asks("closeTab") }
    s.shows("quick tab: ⌘W with its field open: only that closed", "a")
    check("quick tab: ...(the field, and no tab)", s.r.session.littleArcs.isEmpty && asks(did, "hostClose").isEmpty && !s.item("a").isEmpty, "\(did.asked)")
    s.r.run { s.r.session.littleArcOpened(windowId: 1, spaceId: s.home) }
    s.asks("peek.go", ["query": "margin themes", "spaceId": s.home])
    s.shows("quick tab: a search: its results in a card over the page", "card", "a")
    let url = s.r.session.cards["s-default"]?.url ?? ""
    check("quick tab: ...the search engine's page for those words", url.hasPrefix("https://www.google.com/search?") && url.contains("margin%20themes"), url)
}
