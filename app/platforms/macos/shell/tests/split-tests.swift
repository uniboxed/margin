// Split View as a person has it (docs/PEEK-SPLIT.md §4), part of tests.swift's run: the library, the session and the real
// engine on the stand-in's world (`HostedRig`). A split made, grown, left for another item and picked again; the keys in
// its halves; its divider dragged; a half with no room, one whose app doesn't start, one whose app ends; its halves closed;
// one app in two splits. The kit at the top (`SplitRig`) is that of the preview card's and the first open's tests too.
import AppKit
import Foundation

// ---- the kit ----

// A library of one space and Margin's window over it, everything said by name: "a" is a web page (https://a.example/, of
// Safari's one profile), "TextEdit" an app, "card" the preview's card. Each step runs to its end and a moment more.
final class SplitRig {
    let r: HostedRig, library: Library, home: String
    var space: String // the one in front: names are those of its rows
    var ratios: [CGFloat] = [] // as the divider was dragged (none: even)
    private let folder: URL
    private static var made = 0
    var w: FakeHostWorld { r.w }
    var window: FakeHostedWindow { r.window }

    init(_ world: FakeHostWorld = FakeHostWorld()) {
        Self.made += 1
        folder = tempFolder("split-\(Self.made)")
        library = Library.open(dataRoot: folder) // (its file written meanwhile: waited for at each change, that was most of a test's time)
        var n = 0
        library.randomIds = { (0..<4).map { _ in n += 1; return "s\(n)x" } }
        r = HostedRig(library, world, names: ["com.apple.TextEdit": "TextEdit", "com.apple.Notes": "Notes", "com.apple.calculator": "Calculator"])
        home = ((library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"]).result as? JSONObject)?["spaceId"] as? String) ?? ""
        space = home
        r.links.profiles = ["s-default"]
        // (Its page lays out the split of the item in front, the one asked for else the one shown.)
        r.window.splitShown = { [unowned self] in
            guard let front = r.session.requested[1] ?? r.session.shown[1], let s = library.split(ofItem: front) else { return nil }
            return (s.id, s.panes, s.vertical, ratios)
        }
    }
    func ends() { FakeHostedWindow.guide = nil; try? FileManager.default.removeItem(at: folder) }

    // ---- names ----
    func bundle(_ name: String) -> String {
        if let known = w.installed.first(where: { FakeHostWorld.name($0) == name }) { return known }
        w.installed.insert("test.\(name)")
        return "test.\(name)"
    }
    func isApp(_ name: String) -> Bool { name.first?.isUppercase == true }
    func item(_ name: String) -> String {
        let url = isApp(name) ? "app://\(bundle(name))" : "https://\(name).example/"
        return library.items(space: space).first { $0.value["url"] as? String == url }?.id ?? ""
    }
    func host(_ name: String) -> HostID {
        name == "card" ? HostTarget.safariWindow("s-default", .card).id : isApp(name) ? HostTarget.app(bundle(name)).id : r.session.open[item(name)]?.host ?? HostID(raw: "none")
    }
    func number(_ name: String) -> Int { r.engine.hosts[host(name)]?.window ?? 0 } // its window's
    func pid(_ name: String) -> pid_t { isApp(name) ? w.pid(bundle(name)) : w.pid(FakeHostWorld.safari) }
    // A window's name: an app's; for one of Safari's, the page whose tab its copy last showed in it.
    func name(ofWindow n: Int) -> String {
        guard let id = r.links.windows.first(where: { $0.value == n })?.key else { return w.name(n) }
        let last = r.links.asked.last { $0.type == "hostShow" && int($0.payload["windowId"]) == id || $0.type == "hostPromotePeek" && int($0.payload["toWindowId"]) == id }
        guard let its = (last?.payload["toItemId"] ?? last?.payload["itemId"]) as? String else { return "an empty page" }
        guard its != "peek-card" else { return "card" }
        let url = library.items().first { $0.id == its }?.value["url"] as? String ?? "closed"
        return URL(string: url)?.host?.replacingOccurrences(of: ".example", with: "") ?? url
    }

    // ---- what a person does ----
    func does(_ what: String, _ args: JSONObject) { let library = library; r.run { _ = library.perform(what, args.merging(["windowId": 1]) { a, _ in a }) } }
    func opens(_ names: String...) {
        for n in names { if isApp(n) { r.run { [self] in r.session.openApp(bundle(n), windowId: 1) } } else { does("newTab", ["url": "https://\(n).example/"]) } }
    }
    func adds(_ name: String) { // a row, never opened
        let its: JSONObject = isApp(name) ? ["target": ItemTarget.app(bundleId: bundle(name), name: name).json] : ["url": "https://\(name).example/", "title": name.uppercased()]
        does("addItem", its.merging(["spaceId": space]) { a, _ in a })
    }
    func goes(to new: String) { // a new space, in front
        let library = library
        r.run { [self] in space = ((library.perform("createSpace", ["windowId": 1, "name": new, "emoji": "🗂"]).result as? JSONObject)?["spaceId"] as? String) ?? "" }
    }
    func picks(_ name: String) { does("activateTab", ["tabId": item(name)]) }
    func splits(_ names: String...) { does("createSplit", ["panes": names.map { item($0) }]) }
    func joins(_ name: String, _ other: String) { does("addToSplit", ["tabId": item(name), "splitId": split(other)]) } // beside `other`
    func leaves(_ name: String) { does("removeFromSplit", ["tabId": item(name)]) }
    func closes(_ name: String) { does("closeTab", ["tabId": item(name)]) }
    func split(_ name: String) -> String { library.split(ofItem: item(name))?.id ?? "" }
    func panes(_ name: String) -> [String] { (library.split(ofItem: item(name))?.panes ?? []).map { id in ["a", "b", "c", "d", "e", "TextEdit", "Notes", "Big"].first { item($0) == id } ?? id } }
    // What Margin's page asks for: ⌘W is its `closeTab`.
    @discardableResult func asks(_ what: String, _ args: JSONObject = [:]) -> Bool {
        let source = LibraryWindowSource(library: library, session: r.session, profileSource: DataSetWindowSource(data: DataSets(root: tempFolder("split-profile")), library: library, pick: { nil }))
        var ok: Bool?
        r.run { ok = source.perform(what, args.merging(["windowId": 1]) { a, _ in a })?["ok"] as? Bool }
        return ok == true
    }
    // What was asked of the world, and of Safari's copy, while `body` ran; of the copy, the asks of one type (`asks`).
    typealias Did = (calls: [String], asked: [(type: String, payload: JSONObject)])
    func during(_ body: () -> Void) -> Did {
        let calls = w.acts.count, asked = r.links.asked.count
        body()
        return (Array(w.acts.dropFirst(calls)), r.links.asked.dropFirst(asked).map { ($0.type, $0.payload) })
    }

    // A click in the middle of a pane: macOS brings its window in front, and Margin's own watch of presses tells the session.
    func clicks(_ name: String) {
        let at = CGPoint(x: box(name).midX, y: box(name).midY)
        r.run { [self] in w.personClicks(number(name), at: at); r.session.pagePressed(window, at: at) }
    }

    // ---- what they see ----
    // Which boxes don't have their own window in front in the middle of them, right now.
    var strays: [String] {
        let list = w.order().filter { $0 != FakeHostWorld.marginPanel }
        return (window.visibleSaid.last ?? []).compactMap { b in
            let top = list.first { w.bounds(window: $0)?.contains(CGPoint(x: b.rect.midX, y: b.rect.midY)) == true }
            return top == b.window ? nil : "\(top.map(name(ofWindow:)) ?? "nothing") in \(name(ofWindow: b.window))'s box"
        }
    }
    // Its box in the page: its part of the split, the card's place, or the whole page area.
    func box(_ name: String) -> CGRect {
        let page = window.hostedPlacement?.page ?? .zero
        return name == "card" ? window.cardRect ?? HostedSession.defaultCardRect(page: page) : window.paneLayout?.panes.first { $0.item == item(name) }?.rect ?? page
    }
    // These and nothing else over Margin's ground, the first with the keys (a card in front too), each over its box and let
    // through there, no loader left; the first of them lit in the sidebar (under a card, the one that had the keys before).
    // With none, Margin's own page and its keys. What isn't so is said.
    func shows(_ label: String, _ names: String...) {
        var wrong: [String] = []
        let seen = r.seen.map(name(ofWindow:)), told = window.visibleSaid.last ?? []
        if seen.sorted() != names.sorted() || names.first == "card" && seen.first != "card" { wrong.append("in view: \(seen)") }
        if w.front != names.first.map(pid) ?? FakeHostWorld.own { wrong.append("the front app: \(w.front.map { "\($0)" } ?? "none")") }
        if let first = names.first, w.keys != number(first) { wrong.append("the keys: \(w.keys.map(name(ofWindow:)) ?? "none")") }
        if r.session.shown[1] != names.first(where: { $0 != "card" }).map({ item($0) }) { wrong.append("lit in the sidebar: \(r.session.shown[1] ?? "nothing")") }
        for n in names {
            if !r.rests(host(n), in: box(n)) { wrong.append("\(n) at \(r.engine.r(w.bounds(window: number(n)))), its box \(r.engine.r(box(n)))") }
            guard names.count > 1, told.first(where: { $0.window == number(n) }).map({ $0.rect == box(n) && $0.focused == (n == names[0]) }) != true else { continue }
            wrong.append("\(n) let through at \(r.engine.r(told.first { $0.window == number(n) }?.rect))")
        }
        if told.count != (names.count > 1 ? names.count : 0) || window.hosted != names.first.map(number) {
            wrong.append("let through: \(told.map { name(ofWindow: $0.window) }), \(window.hosted.map(name(ofWindow:)) ?? "nothing")")
        }
        if window.loading != nil || window.showing != nil || window.paneLoadingsSaid.last?.item != nil || (window.panesCoverSaid.last ?? "[]") != "[]" {
            wrong.append("a loader left: \(window.loading ?? window.showing ?? window.paneLoadingsSaid.last?.item ?? window.panesCoverSaid.last ?? "")")
        }
        if w.frozen { wrong.append("the screen held still") }
        check(label, wrong.isEmpty, wrong.joined(separator: "; "))
    }
}

// The shade over the panes while a divider is dragged (`SplitResizePreview`), as Margin's window has one: a test's.
extension FakeHostedWindow {
    static var guide: SplitResizePreview?
    var dividerPreview: SplitResizePreview? { Self.guide }
}

func splitTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    let s = SplitRig()
    defer { s.ends() }
    splitMade(s)
    splitKeys(s)
    splitDivider(s)
    splitArranged(s)
    splitClosed(s)
    splitPaneFails()
    splitPaneEnds()
    splitSameApp()
    splitLeast()
}

func asks(_ did: SplitRig.Did, _ type: String) -> [JSONObject] { did.asked.filter { $0.type == type }.map(\.payload) }

// Made, grown, left for another item and picked again: at the end a, TextEdit and b side by side, a with the keys.
private func splitMade(_ s: SplitRig) {
    s.opens("TextEdit", "a", "b", "c")
    s.splits("a", "TextEdit")
    s.shows("split: made of a page and an app: side by side, the one added with the keys", "TextEdit", "a")
    // No room for a third (under 220 pt, 2026-11-21): said, and nothing else happens.
    s.ratios = [12, 12, 1]
    var did = s.during { s.joins("b", "a") }
    s.ratios = []
    s.shows("split: a third pane with no room for it: the two as they were", "TextEdit", "a")
    check("split: ...said in the window, no window made for it, out of the split",
          s.window.pushed.last { $0.contains("toast") }?.contains("Not enough room for") == true && asks(did, "newWindow").isEmpty && s.panes("a") == ["a", "TextEdit"],
          "\(s.window.pushed.suffix(2)) \(did.asked) \(s.panes("a"))")
    // A second page of the same profile: a Safari window of its own, made round its tab as it is. (Made with a new-tab page
    // first, that one's address field held Safari's toolbar down over the page, 2026-11-21.)
    did = s.during { s.joins("b", "a") }
    s.shows("split: a second page of the profile put beside them", "b", "a", "TextEdit")
    check("split: ...in a window made round its tab",
          asks(did, "newWindow").map { $0["itemId"] as? String } == [s.item("b")] && asks(did, "newWindow").first?["url"] as? String == "about:blank" && s.host("b") != s.host("a"), "\(did.asked)")
    let live = (drawnState(s.r.session)["openTabs"] as? JSONObject)?["tabs"] as? JSONObject ?? [:]
    func tab(_ n: String) -> JSONObject? { live[String(s.r.session.number(ofItem: s.item(n)))] as? JSONObject }
    check("split: ...its row drawn with the one with the keys lit, the others as seen",
          tab("b")?["active"] as? Bool == true && ["a", "TextEdit"].allSatisfy { tab($0)?["active"] as? Bool != true && tab($0)?["visible"] as? Bool == true }, "\(live)")
    // One never opened: at its page at once, its loader over its own part alone.
    s.adds("d")
    let (whole, over) = (s.window.loadings.count, s.window.paneLoadingsSaid.count)
    did = s.during { s.joins("d", "a") }
    s.shows("split: a page never opened put beside them", "d", "a", "b", "TextEdit")
    let loaders = s.window.paneLoadingsSaid.dropFirst(over)
    check("split: ...its window opened at its page, a loader with its name over its own part, never over the others or the whole page",
          asks(did, "newWindow").map { $0["url"] as? String } == ["https://d.example/"] && s.window.loadings.count == whole
          && loaders.map(\.item) == [s.item("d"), nil] && loaders.first?.label == "D", "\(did.asked) \(Array(loaders)) \(s.window.loadings.dropFirst(whole))")
    did = s.during { s.leaves("d") }
    s.shows("split: Remove from Split View: the rest side by side, the next with the keys", "b", "a", "TextEdit")
    check("split: ...the window it had there closed", asks(did, "closeWindow").count == 1 && !s.panes("a").contains("d"), "\(did.asked)")
    // An item outside it, of the very Safari window its first page is in, picked from its row, by the next-tab key or as a new
    // tab: over the whole page. (Only its tab was switched, 2026-11-21: it stood in that page's part, the rest still beside it.)
    let away: [(String, String, () -> Void)] = [
        ("its row picked", "c", { s.picks("c") }), ("the next-tab key", "c", { s.r.session.cycled(windowId: 1); s.picks("c") }), ("a new tab", "e", { s.opens("e") }),
    ]
    for (how, name, goes) in away {
        s.picks("a")
        goes()
        s.shows("split: an item outside it, \(how): it alone, over the whole page", name)
        check("split: ...the split kept (\(how))", s.panes("a") == ["a", "TextEdit", "b"], "\(s.panes("a"))")
    }
    // Back by one of its panes: all of it, as it was, in one step.
    var late: [String] = []
    s.w.onReveal = { late = s.strays }
    did = s.during { s.picks("a") }
    s.w.onReveal = nil
    s.shows("split: one of its panes picked: all of it again, that one with the keys", "a", "b", "TextEdit")
    check("split: ...no window made or laid out again but the one that was away",
          asks(did, "newWindow").isEmpty && !did.calls.contains { $0.hasPrefix("frame \(s.number("b")) ") || $0.hasPrefix("frame \(s.number("TextEdit")) ") }, "\(did.calls)")
    check("split: ...each in its own part as the screen, held still for it, goes on", late.isEmpty, "\(late)")
}

// The keys: with the pane clicked, and back to it after a field of Margin's. TextEdit has them at the end.
private func splitKeys(_ s: SplitRig) {
    var did = s.during { s.clicks("TextEdit") }
    s.shows("split: a click in another pane: that one has the keys and is lit", "TextEdit", "a", "b")
    check("split: ...nothing moved", !did.calls.contains { $0.hasPrefix("frame") }, "\(did.calls)")
    s.r.margin.wantsKeys = true
    s.r.run { s.w.comesFront(FakeHostWorld.own) }
    let held = s.w.front
    s.r.margin.wantsKeys = false
    s.r.run { s.r.session.fieldClosed(s.window) }
    s.shows("split: the palette opened and closed: the keys back with the pane that had them", "TextEdit", "a", "b")
    check("split: ...(they were Margin's meanwhile)", held == FakeHostWorld.own, "\(held ?? 0)")
    // The first click in another pane goes through to it (PaneClickTap.swift): the tap has given that window the keys and says
    // so. Nothing is brought in front again, which changed the front app in the middle of the click. One it let go says nothing.
    let outcomes: [(String, PaneClickResult.Outcome, String)] = [
        ("not its key window in time", .notKey, "TextEdit"),
        ("something over it there", .covered(PaneClickCover(window: 7, pid: 9, layer: 101)), "TextEdit"),
        ("gone through", .delivered(already: false), "a"),
    ]
    for (what, outcome, keys) in outcomes {
        if keys == "a" { s.r.run { s.w.personClicks(s.number("a"), at: CGPoint(x: s.box("a").midX, y: s.box("a").midY)) } }
        did = s.during { s.r.run { s.r.session.paneClicked(s.window, PaneClickResult(window: s.number("a"), pid: s.pid("a"), outcome: outcome, ms: 7, number: 41)) } }
        s.shows("split: a first click in another pane, \(what): \(keys) has the keys", keys, keys == "a" ? "TextEdit" : "a", "b")
        check("split: ...nothing asked for it (\(what))", did.calls.isEmpty, "\(did.calls)")
    }
    s.clicks("TextEdit")
}

// Its divider dragged: by the pointer the windows stay where they are till it's let go (decisions/2026-12-21-split-resize-preview.md);
// by a key's step or the sidebar's edge they follow.
private func splitDivider(_ s: SplitRig) {
    let names = ["a", "TextEdit", "b"], were = names.map { s.w.bounds(window: s.number($0)) }
    func frames(_ calls: [String]) -> [String] { calls.filter { $0.hasPrefix("frame") } }
    // (A shade over each pane as the drag begins, as MarginWindowController `splitPreview` has it.)
    let panel = NSView(frame: s.window.hostedPlacement?.page ?? .zero), ground = NSView()
    panel.addSubview(ground)
    let guide = SplitResizePreview(ground: ground, content: panel.frame, panes: s.window.paneLayout?.panes ?? [], items: Set(names.map { s.item($0) }))
    func shades() -> Int { (Mirror(reflecting: guide).descendant("shades") as? [NSView])?.count ?? -1 }
    FakeHostedWindow.guide = guide
    let shaded = shades()
    var did = s.during {
        for left in [1.2, 1.5, 2] { s.ratios = [left, 1, 1]; s.r.session.pageRectChanged(s.window); s.r.pass(1.0 / 60) }
    }
    check("split: its divider dragged: shaded, no window moved before it's let go",
          shaded == 3 && shades() == 3 && did.calls.isEmpty && names.map { s.w.bounds(window: s.number($0)) } == were, "\(shaded) \(shades()) \(did.calls)")
    var under: [Int] = []
    s.w.onCall = { if $0.hasPrefix("frame") { under.append(shades()) } }
    did = s.during {
        s.r.session.sidebarResizing(s.window, true, divider: true)
        s.r.session.pageRectChanged(s.window)
        guide.released()
        s.r.session.sidebarResizing(s.window, false, divider: true)
        s.r.run()
    }
    s.w.onCall = nil
    FakeHostedWindow.guide = nil
    s.shows("split: ...let go: each over its new part, the keys where they were", "TextEdit", "a", "b")
    check("split: ...placed once, under the shade, which goes then", frames(did.calls).count == 3 && under == [3, 3, 3] && shades() == 0, "\(did.calls) \(under) \(shades())")
    // Live: one app that lays itself out slowly holds none of the others (Notes beside Safari, 2026-11-21), and each is over
    // its part at the end, wherever its last frame came from.
    let slow = s.bundle("TextEdit")
    s.w.sizeTakes[slow] = 0.3
    var followed: [CGFloat] = []
    did = s.during {
        s.r.session.sidebarResizing(s.window, true, divider: true)
        for left in stride(from: 1.9, through: 1, by: -0.1) {
            s.ratios = [CGFloat(left), 1, 1]
            s.r.session.pageRectChanged(s.window)
            s.r.pass(1.0 / 30)
            followed.append((s.w.bounds(window: s.number("a"))?.maxX ?? 0) - s.box("a").maxX)
        }
    }
    let lagged = s.w.bounds(window: s.number("TextEdit"))?.minX != s.box("TextEdit").minX - 4
    s.r.run { s.r.session.sidebarResizing(s.window, false, divider: true) }
    s.w.sizeTakes[slow] = nil
    s.shows("split: followed live, one app slow: each over its part at the end", "TextEdit", "a", "b")
    check("split: ...the quick one was with it all the way, never short of its edge", lagged && followed.allSatisfy { $0 >= 0 && $0 < 150 }, "\(lagged) \(followed)")
    s.ratios = []
}

// Stacked and side by side again; two of its panes swapped (TextEdit, a, b then).
private func splitArranged(_ s: SplitRig) {
    let page = s.window.hostedPlacement?.page.width
    s.does("toggleSplitAxis", ["splitId": s.split("a")])
    s.shows("split: stacked: each over its new part, the keys where they were", "TextEdit", "a", "b")
    check("split: ...(one above the other)", s.box("a").width == page && s.box("TextEdit").minY > s.box("a").maxY, "\(s.box("a")) \(s.box("TextEdit"))")
    s.does("toggleSplitAxis", ["splitId": s.split("a")])
    let was = s.box("a")
    s.does("swapSplit", ["splitId": s.split("a"), "a": 0, "b": 1])
    s.shows("split: side by side again, two of them swapped: each over its new part", "TextEdit", "a", "b")
    check("split: ...(the one in the other's place)", s.box("TextEdit") == was, "\(s.box("TextEdit")) \(was)")
}

// Its panes closed: the one with the keys, then the last but one; one taken out of it; all of it by ⌘W.
private func splitClosed(_ s: SplitRig) {
    s.closes("TextEdit")
    s.shows("split: the pane with the keys closed: the rest side by side, the next with the keys", "a", "b")
    s.closes("a")
    s.shows("split: one pane left: it alone, over the whole page", "b")
    check("split: ...no split any more", s.split("b").isEmpty)
    // The window its second page was in is kept out of sight for the next page put beside another.
    let did = s.during { s.splits("b", "c") }
    s.shows("split: two pages of one profile, the second picked before: side by side", "c", "b")
    check("split: ...no window made for it", asks(did, "newWindow").isEmpty, "\(did.asked)")
    s.does("breakOutSplit", ["tabId": s.item("b")])
    s.shows("split: a pane taken out of it: it alone, over the whole page", "b")
    // (⌘W closed only one of its apps, 2026-12-06: a split is one row of the list.)
    s.splits("b", "c")
    s.asks("closeTab")
    s.shows("split: ⌘W: all of it closed, the tab before it alone", "e")
    check("split: ...(both its pages)", s.item("b").isEmpty && s.item("c").isEmpty)
}

// An app that doesn't start stays in the split, its part saying so with a way to try again: never the end of a split made
// (Tirth, 2026-11-29). Tried again as it's picked.
private func splitPaneFails() {
    let whys: [(String, (FakeHostWorld) -> Void, (FakeHostWorld) -> Void)] = [
        ("never starts", { $0.neverStarts.insert("com.apple.Notes") }, { $0.neverStarts = [] }),
        ("has no window", { $0.windowless.insert("com.apple.Notes") }, { $0.windowless.remove("com.apple.Notes"); $0.quitNow($0.pid("com.apple.Notes")) }),
    ]
    for (why, breaks, mends) in whys {
        let s = SplitRig()
        defer { s.ends() }
        s.opens("a")
        s.adds("Notes")
        breaks(s.w)
        s.splits("a", "Notes")
        s.shows("split: an app that \(why): the page beside it in its own part, with the keys", "a")
        check("split: ...still a split, that part saying so (\(why))",
              s.panes("a") == ["a", "Notes"] && s.window.panesUnopenedSaid.last == [s.item("Notes")] && s.box("a").width < 700, "\(s.panes("a")) \(s.window.panesUnopenedSaid)")
        mends(s.w)
        s.picks("Notes")
        s.shows("split: ...tried again: there, with the keys (\(why))", "Notes", "a")
        check("split: ...that part said to be all right (\(why))", s.window.panesUnopenedSaid.last == [], "\(s.window.panesUnopenedSaid)")
    }
}

// An app in it ends by itself (quit from its own menu, or crashed): the rest stay where they are, lit and with the keys.
private func splitPaneEnds() {
    let s = SplitRig()
    defer { s.ends() }
    s.opens("TextEdit", "a", "b")
    s.splits("a", "TextEdit")
    s.picks("a")
    s.r.run { s.w.personQuits(s.pid("TextEdit")) }
    s.shows("split: an app beside the page with the keys ends: the page as it was", "a")
    s.window.layout = PageLayout(left: 320, top: 8, right: 8, bottom: 8, radius: 6, radii: [6, 6, 6, 6], width: 1512, height: 949, mode: "fullscreen")
    s.r.run { s.r.session.pageRectChanged(s.window) }
    s.shows("split: ...the sidebar made wider then: still over its part", "a")
    s.picks("TextEdit")
    s.shows("split: ...its part picked: started again", "TextEdit", "a")
    s.joins("b", "a")
    s.picks("TextEdit")
    s.r.run { s.w.personQuits(s.pid("TextEdit")) }
    let next = s.r.engine.shown == s.host("b") ? ["b", "a"] : ["a", "b"]
    s.shows("split: the app with the keys ends: another pane has them, and is lit", next[0], next[1])
    s.picks("TextEdit")
    s.r.run { s.w.personQuits(s.pid("a")) }
    s.shows("split: Safari ends: the app in its part, with the keys", "TextEdit")
    s.picks("a")
    s.shows("split: ...a page of its picked: all of it again", "a", "TextEdit", "b")
}

// One app in two splits, a row of its in each of two spaces: its one window goes to whichever is shown.
private func splitSameApp() {
    let s = SplitRig()
    defer { s.ends() }
    s.opens("TextEdit", "a")
    s.splits("a", "TextEdit")
    let n = s.number("TextEdit"), first = s.w.bounds(window: n)
    s.goes(to: "Work")
    s.adds("TextEdit")
    s.adds("w")
    s.splits("TextEdit", "w")
    s.shows("split: an app in another split too: in its part of that one", "w", "TextEdit")
    check("split: ...its one window, at another place", s.number("TextEdit") == n && s.w.windows(of: s.pid("TextEdit")) == [n] && s.w.bounds(window: n) != first)
    s.space = s.home
    s.picks("TextEdit")
    s.shows("split: ...and back in the first one", "TextEdit", "a")
    check("split: ...where it was", s.w.bounds(window: n) == first)
}

// An app that can't get as narrow as its part: the page is told how wide it has to be, and makes the part so.
private func splitLeast() {
    let s = SplitRig()
    defer { s.ends() }
    s.w.minSize[s.bundle("TextEdit")] = CGSize(width: 800, height: 300)
    s.opens("a", "TextEdit")
    s.splits("TextEdit", "a")
    let at = s.w.bounds(window: s.number("TextEdit")), its = s.box("TextEdit")
    check("split: an app wider than its part: from its part's edge, under the page beside it, how wide it has to be said",
          at?.minX == its.minX - 4 && at?.width == 800 && s.strays.isEmpty && s.window.paneMinimumsSaid.last == [s.item("TextEdit"): CGSize(width: 792, height: 0)],
          "\(String(describing: at)) \(its) \(s.strays) \(s.window.paneMinimumsSaid)")
    s.ratios = [792, 444]
    s.r.run { s.r.session.pageRectChanged(s.window) }
    s.shows("split: ...its part made as wide: each over its own", "a", "TextEdit")
}
