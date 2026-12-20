// The preview card over a split (docs/PEEK-SPLIT.md §2 and §4 together), part of tests.swift's run: the library, the real
// engine on the stand-in world and a stand-in copy. A split of a web page and TextEdit shown whole; a page's click opens
// a card over it: three visible (main, the pane, the card), the split's layout kept, the focused pane still the
// window's item shown. ⌘W with the card focused closes only the card (the split goes on, nothing of it closed); a
// change of the page area places all three again, each at its own rect (the panes at their new <m-pane>s, the card at
// its new <m-preview-page>); a press on the dimmed page closes the card, the split left as it was.
import AppKit
import Foundation

func peekSplitTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    let dataRoot = tempFolder("peek-split")
    defer { try? FileManager.default.removeItem(at: dataRoot) }
    let library = Library.open(dataRoot: dataRoot, background: false)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "q\(n)x" } }
    let w = FakeHostWorld()
    // (Safari restores no window of its own as it starts: only Margin's are placed. The other apps start with theirs.)
    w.onStartedWindow = { [unowned w] n in if w.wins[n].flatMap({ w.apps[$0.pid]?.bundle }) == "com.apple.Safari" { w.closeWindow(n) } }
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    session.now = { 1000 }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    session.appName = { $0 == "com.apple.TextEdit" ? "TextEdit" : nil }
    engine.requestSafariWindow = { await session.requestSafariWindow($0) }
    engine.requestRoleWindow = { await session.requestSafariWindow($0, role: $1) }
    engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
    engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
    engine.safariLinked = { await session.safariLinked($0) }
    engine.onEvent = { session.hostEvent($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.hostedWindows = { session.hostedWindows($0) }
    engine.onMinimum = { session.minimum($0) }
    engine.loading = { session.loading($0) }
    var copyWindows: [Int: Int] = [:]
    links.onNewWindow = { id, _ in
        guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
        w.apps[pid]?.windows.append(n)
        copyWindows[id] = n
    }
    links.onSetWindowState = { id, on in
        guard let n = copyWindows[id], let pid = w.wins[n]?.pid else { return }
        w.applyFullScreen(pid: pid, window: n, on)
    }
    links.onCloseWindow = { id in if let n = copyWindows.removeValue(forKey: id) { w.closeWindow(n) } }
    // (The page lays out the split of the item in front, as Margin's renderer does.)
    window.splitShown = {
        guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
        return (s.id, s.panes, s.vertical, [])
    }
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }
    let source = LibraryWindowSource(library: library, session: session, profileSource: DataSetWindowSource(data: DataSets(root: tempFolder("peek-split-profile")), library: library, pick: { nil }))
    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    let edit = library.items(space: home).first { $0.value["url"] as? String == "app://com.apple.TextEdit" }?.id ?? ""
    links.profiles = ["s-default"]
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://a.example/"]) }
    let a = library.items(space: home).first { $0.value["url"] as? String == "https://a.example/" }?.id ?? ""
    run { _ = library.perform("createSplit", ["windowId": 1, "panes": [a, edit]]) }
    let sp = library.split(ofItem: a)?.id ?? ""
    let safari = HostTarget.safariWindow("s-default").id, editId = HostTarget.app("com.apple.TextEdit").id, cardId = HostTarget.safariWindow("s-default", .card).id
    func bounds(_ id: HostID) -> CGRect? { engine.hosts[id].flatMap { w.bounds(window: $0.window) } }
    func inMargin(_ id: HostID) -> Bool { engine.hosts[id].map { w.spaces(window: $0.window) == [FakeHostWorld.marginSpace] } ?? false }
    // (The card parked: its window left in Margin's Space, as it shares its Safari with main's pane, shown.)
    func cardParked() -> Bool { engine.hosts[cardId]?.phase == .parked && engine.visible[cardId] == nil && inMargin(cardId) }
    func panes() -> [String: CGRect] { Dictionary(uniqueKeysWithValues: (window.paneLayout?.panes ?? []).map { ($0.item, $0.rect) }) }
    let later = { Date().timeIntervalSince1970 * 1000 + 5000 }
    check("peek over a split: set up: a split of a web page and TextEdit shown whole, TextEdit focused",
          session.layout[1]?.split == sp && !sp.isEmpty && engine.visible.count == 2 && session.shown[1] == edit, "\(String(describing: session.layout[1]))")

    // ---- a card over the split: three visible, the split's layout kept ----
    var rects = panes()
    let card = CGRect(x: 400, y: 160, width: 900, height: 650)
    window.cardRect = card
    run { session.peekOpen(profile: "s-default", windowId: 90, msg: ["id": "ps-1", "url": "https://docs.example.org/", "notAfter": later()]) }
    check("peek over a split: the card over both panes, focused; each pane still at its <m-pane>, the split's layout kept, the focused pane the window's item shown",
          engine.visible.count == 3 && engine.shown == cardId && bounds(cardId) == card && inMargin(cardId) && bounds(safari) == rects[a] && bounds(editId) == rects[edit]
          && inMargin(safari) && inMargin(editId) && session.layout[1]?.split == sp && session.layout[1]?.extras.map(\.role) == [.pane, .card] && session.shown[1] == edit,
          "\(engine.visible) \(String(describing: session.layout[1])) \(String(describing: bounds(cardId)))")

    // ---- ⌘W with the card focused: only the card closes ----
    var out: JSONObject?
    let closesBefore = links.asked.filter { $0.type == "hostClose" }.count
    run { out = source.perform("closeTab", ["windowId": 1]) }
    check("peek over a split: ⌘W with the card focused closes only the card: the split goes on (both panes visible at their rects, its layout, TextEdit focused again), nothing of it closed",
          out?["ok"] as? Bool == true && session.cards.isEmpty && cardParked() && engine.visible.count == 2 && session.layout[1]?.split == sp && session.layout[1]?.extras.map(\.role) == [.pane]
          && bounds(safari) == rects[a] && bounds(editId) == rects[edit] && session.shown[1] == edit && engine.shown == editId && library.split(sp)?.panes == [a, edit]
          && links.asked.filter { $0.type == "hostClose" }.count == closesBefore, "\(engine.visible) \(String(describing: session.layout[1])) \(String(describing: engine.shown))")

    // ---- a page-area change with all three visible: each placed again at its own new rect ----
    run { session.peekOpen(profile: "s-default", windowId: 90, msg: ["id": "ps-2", "url": "https://docs.example.org/two", "notAfter": later()]) }
    check("peek over a split: the card again (its parked window back), three visible", engine.visible.count == 3 && bounds(cardId) == card)
    window.layout = PageLayout(left: 320, top: 8, right: 8, bottom: 8, radius: 6, radii: [6, 6, 6, 6], width: 1512, height: 949, mode: "fullscreen")
    let card2 = CGRect(x: 440, y: 160, width: 860, height: 650)
    window.cardRect = card2
    run { session.pageRectChanged(window) }
    rects = panes()
    check("peek over a split: the page area changed: all three placed again, the panes at their new <m-pane>s, the card at its new <m-preview-page>, still three visible, the card focused",
          engine.visible.count == 3 && bounds(safari) == rects[a] && bounds(editId) == rects[edit] && bounds(cardId) == card2 && rects[a]?.minX == window.hostedPlacement?.page.minX
          && engine.shown == cardId && session.layout[1]?.split == sp && session.layout[1]?.extras.first { $0.role == .card }?.rect == card2,
          "\(rects) \(String(describing: bounds(safari))) \(String(describing: bounds(editId))) \(String(describing: bounds(cardId))) \(engine.visible)")

    // ---- a press on the dimmed page: the card closes, the split as it was ----
    run { session.caughtPress(window, at: CGPoint(x: 300, y: 100)) }
    check("peek over a split: a press around the card closes it; the split stays shown at its rects",
          session.cards.isEmpty && cardParked() && engine.visible.count == 2 && session.layout[1]?.split == sp && bounds(safari) == rects[a] && bounds(editId) == rects[edit],
          "\(engine.visible) \(String(describing: session.layout[1]))")

    // ---- a preview from a split's SECOND Safari pane (its own window): taken, the card opened over the split for that
    // pane's item (the real screen, 2026-11-21: refused, "not a window Margin hosts", only main's window was taken) ----
    run { _ = library.perform("removeFromSplit", ["windowId": 1, "tabId": edit]) }
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://b.example/"]) }
    let b = library.items(space: home).first { $0.value["url"] as? String == "https://b.example/" }?.id ?? ""
    run { _ = library.perform("createSplit", ["windowId": 1, "panes": [a, b]]) }
    let paneCopy = session.safariWindows[SafariKey("s-default", .pane(1))]
    // (b, the page seen as the split was made, keeps its profile's main window; a, the other, in its own Safari window
    // (pane1): fix/split-drop-smooth, core session/layouts.rs `split_main`.)
    check("peek from a pane: set up: a split of two web pages, the page seen kept in main's window, the other in its own Safari window (pane1)",
          paneCopy != nil && paneCopy != 90 && engine.visible.count == 2 && library.split(ofItem: b) != nil && session.layout[1]?.main == b
          && session.layout[1]?.extras.first { $0.role == .pane }?.item == a, "\(session.safariWindows) \(engine.visible) \(String(describing: session.layout[1]))")
    window.cardRect = card
    // The page's answers since a mark, once one has come: the core asks each from a task of its own, which the session's
    // idle never waits for (core/session/exec.rs `idle`), so on a loaded Mac it came after `run` returned (CI's, 2026-12-11:
    // ps-4's refusal; peek-session-tests' `pageAnswers`, 2026-12-03). Turned until it's in, 5 s of real time at most.
    func answered(since mark: Int) -> [JSONObject] {
        let until = Date().addingTimeInterval(5)
        func got() -> [JSONObject] { links.asked.filter { $0.type == "peekAnswer" }.dropFirst(mark).map(\.payload) }
        while got().isEmpty, Date() < until { run {}; RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        return got()
    }
    let answers = links.asked.filter { $0.type == "peekAnswer" }.count
    run { session.peekOpen(profile: "s-default", windowId: paneCopy, msg: ["id": "ps-3", "url": "https://docs.example.org/three", "notAfter": later()]) }
    check("peek from a pane: a click in the pane's own window is taken (answered ok): the card over the split, focused, its opener that pane's item",
          answered(since: answers).contains { $0["ok"] as? Bool == true } && engine.visible.count == 3 && engine.shown == cardId
          && session.cards["s-default"]?.opener == a, "\(links.asked.dropFirst(answers).map(\.type)) \(engine.visible) \(String(describing: session.cards["s-default"]))")
    // (A window of that profile Margin doesn't host: still refused.)
    let before = links.asked.filter { $0.type == "peekAnswer" }.count
    run { session.peekOpen(profile: "s-default", windowId: 4242, msg: ["id": "ps-4", "url": "https://docs.example.org/four", "notAfter": later()]) }
    check("peek from a pane: a window of the profile Margin doesn't host: refused",
          answered(since: before).contains { $0["ok"] as? Bool == false }, "\(links.asked.dropFirst(before).map(\.type))")
}
