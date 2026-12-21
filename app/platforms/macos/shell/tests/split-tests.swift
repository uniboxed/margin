// Split View (docs/PEEK-SPLIT.md §4), part of tests.swift's run: the library's splits shown by the session on the real
// engine and the stand-in world. A split's item picked shows the whole split (main: its first web pane, in its
// profile's main window; a profile's other web panes in `#pane1`…, each opened at its page; an app as itself), the
// picked one focused, each pane at its `<m-pane>` as the window's page lays it out; another item picked parks the
// panes; a pane focused by a press; ⌘W closes the focused pane, the split going on, then ending at one; a divider's
// drag placing each window at its new rect; idle pane windows closed. The engine's side: a drag's frame tells Margin's
// window every pane's rect at once (its holes follow), and each visible host's off-screen budget is its own.
import AppKit
import Foundation

func splitTests() {
    splitEngineTests()
    splitSessionTests()
}

private func splitEngineTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-split-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let placement = HostPlacement(page: page, area: FakeHostWorld.display)
    let left = CGRect(x: 276, y: 41, width: 610, height: 933), right = CGRect(x: 894, y: 41, width: 610, height: 933)
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    func world(_ n: Int) -> (FakeHostWorld, HostEngine) {
        let w = FakeHostWorld()
        let e = HostEngine(system: w, marker: folder.appendingPathComponent("\(n)/\(HostMarker.fileName)"), pid: 1)
        return (w, e)
    }
    func open(_ e: HostEngine, _ t: HostTarget) { _ = hostRun { await e.open(app: t, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } }
    func split(_ e: HostEngine) -> [HostID: HostResult] {
        hostRun { await e.setLayout(main: textEdit, mainRect: left, extras: [HostExtra(target: notes, role: .pane, rect: right)], focused: nil, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
    }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }

    // ---- a divider's drag: each step publishes one coherent set of pane rects ----
    do {
        let (w, e) = world(1)
        var told: [[HostShownWindow]] = []
        e.hostedWindows = { told.append($0) }
        open(e, textEdit)
        _ = split(e)
        let edit = window(w, "com.apple.TextEdit"), n = window(w, "com.apple.Notes")
        let on = e.dragging(true)
        let left2 = CGRect(x: 276, y: 41, width: 410, height: 933), right2 = CGRect(x: 694, y: 41, width: 810, height: 933)
        let mark = told.count
        e.follow(placement, rects: [textEdit.id: left2, notes.id: right2])
        check("split: a pointer sample alone never moves the openings before the live pump accepts the frame",
              on && told.count == mark)
        _ = hostRun { await w.sleep(0.05); return true }
        let batch = told.dropFirst(mark)
        check("split: a divider's frame publishes both rects together, once",
              batch.count == 1 && batch.last == [HostShownWindow(window: edit, rect: left2, role: .main, z: 0, focused: true, frame: left2), HostShownWindow(window: n, rect: right2, role: .pane, z: 1, focused: false, frame: right2)],
              "\(batch)")
        check("split: …and the windows follow (window-mode windows, placed at their rects)", w.bounds(window: edit) == left2 && w.bounds(window: n) == right2,
              "\(String(describing: w.bounds(window: edit))) \(String(describing: w.bounds(window: n)))")
        let count = told.count
        e.follow(placement, rects: [textEdit.id: left2, notes.id: right2])
        check("split: the same frame again: nothing said (no work for a frame that changed nothing)", told.count == count)
        _ = e.dragging(false)
        _ = hostRun { await e.pageRectChanged(placement, rects: [textEdit.id: left2, notes.id: right2]) }
        check("split: let go: each at its rect from now", e.visible[notes.id]?.rect == right2 && e.hosts[textEdit.id]?.rect == left2 && w.bounds(window: n) == right2)
    }

    // ---- each visible host's own off-screen budget: the pane's tries never use up main's ----
    do {
        let (w, e) = world(2)
        w.autoOnScreen = true
        open(e, textEdit)
        _ = split(e)
        let edit = window(w, "com.apple.TextEdit"), n = window(w, "com.apple.Notes")
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        defer { Diagnostics.echo = echo }
        func polls(_ k: Int) { for _ in 0..<k { w.clock += 0.25; e.poll(); _ = hostRun { await w.sleep(0.001); return true } } }
        // (A window-mode window off screen in Margin's Space, at rest: the reconciler's, its app brought forward.)
        func acted(_ id: HostID) -> Bool { lines.contains { $0.hasPrefix("host: \(id): shown, window mode window") && $0.contains("off screen") && $0.contains("→ bring forward (activate)") } }
        // The pane's window off screen though it's in Margin's Space (its app ordered it out): acted on, once this show.
        w.orderedOut.insert(n)
        polls(3)
        let paneActed = acted(notes.id)
        w.orderedOut.remove(n)
        polls(2)
        // Then main's, in the same show: its own look acts too, its first rung its own (before 2026-11-21 the pane's
        // act was the show's only one).
        lines = []
        w.orderedOut.insert(edit)
        polls(3)
        let mainActed = acted(textEdit.id)
        let mainRefused = lines.contains { $0.hasPrefix("host: \(textEdit.id):") && $0.contains("→ fallback") }
        w.orderedOut.remove(edit)
        check("split: each visible host's own budget: the pane brought forward, then main in the same show (never refused by the pane's try)",
              paneActed && mainActed && !mainRefused, "\(paneActed) \(mainActed) \(mainRefused) \(lines.filter { $0.contains("off screen") }.suffix(4))")
    }
}

private func splitSessionTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    let dataRoot = tempFolder("split")
    defer { try? FileManager.default.removeItem(at: dataRoot) }
    let library = Library.open(dataRoot: dataRoot, background: false)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "s\(n)x" } }
    let w = FakeHostWorld()
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    let clock = 1000.0
    session.now = { clock }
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
    // The page lays out the split of the item in front (the one asked for, else the one shown), as Margin's renderer
    // does; `ratios`: as the divider was dragged (the library's otherwise).
    var dragged: [CGFloat]?
    window.splitShown = {
        guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
        let saved = ((library.values["splits"] as? JSONObject)?[s.id] as? JSONObject)?["ratios"] as? [Double] ?? []
        return (s.id, s.panes, s.vertical, dragged ?? saved.map { CGFloat($0) })
    }
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }
    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    let edit = library.items(space: home).first { $0.value["url"] as? String == "app://com.apple.TextEdit" }?.id ?? ""
    links.profiles = ["s-default"]
    w.launchWindows = 0 // (Safari started with no window of its own: its copy's are its only ones, each accounted for)
    for url in ["https://a.example/", "https://b.example/", "https://c.example/"] { run { _ = library.perform("newTab", ["windowId": 1, "url": url]) } }
    func item(_ url: String) -> String { library.items(space: home).first { $0.value["url"] as? String == url }?.id ?? "" }
    let a = item("https://a.example/"), b = item("https://b.example/"), c = item("https://c.example/")
    let safari = HostTarget.safariWindow("s-default").id, pane1 = HostTarget.safariWindow("s-default", .pane(1)).id, editId = HostTarget.app("com.apple.TextEdit").id
    func bounds(_ id: HostID) -> CGRect? { engine.hosts[id].flatMap { w.bounds(window: $0.window) } }
    // (Shown in Margin's Space: its window there, its app not hidden. Parked: its app hidden, or, a window of the shown
    // one's Safari (the process stays), left behind the one shown.)
    func inMargin(_ id: HostID) -> Bool { engine.hosts[id].map { $0.phase == .shown && w.spaces(window: $0.window) == [FakeHostWorld.marginSpace] && !w.hidden.contains($0.pid) } ?? false }
    func parked(_ id: HostID) -> Bool {
        guard let h = engine.hosts[id], h.phase == .parked else { return false }
        if w.hidden.contains(h.pid) { return true }
        guard let s = engine.shown, let top = engine.hosts[s].flatMap({ w.raised.firstIndex(of: $0.window) }) else { return false }
        return w.raised.firstIndex(of: h.window).map { $0 > top } ?? true
    }
    func panes() -> [String: CGRect] { Dictionary(uniqueKeysWithValues: (window.paneLayout?.panes ?? []).map { ($0.item, $0.rect) }) }
    check("split session: set up: three web items in the profile's main window, TextEdit open", !a.isEmpty && !b.isEmpty && !c.isEmpty && !edit.isEmpty && session.shown[1] == c)

    // ---- a split made: the whole split shown, the pane added focused ----
    var mark = links.asked.count
    run { _ = library.perform("createSplit", ["windowId": 1, "panes": [a, edit]]) }
    let sp = library.split(ofItem: a)?.id ?? ""
    var rects = panes()
    check("split session: a split made: shown whole, the web pane in the profile's main window at its <m-pane>, TextEdit at its own",
          session.layout[1]?.split == sp && session.layout[1]?.main == a && bounds(safari) == rects[a] && bounds(editId) == rects[edit] && inMargin(safari) && inMargin(editId)
          && rects[a].map { $0.maxX < (rects[edit]?.minX ?? 0) } == true, "\(String(describing: session.layout[1])) \(rects) \(String(describing: bounds(safari))) \(String(describing: bounds(editId)))")
    check("split session: …the pane added focused (the keys, the sidebar's highlight), a's tab shown in the main window",
          session.shown[1] == edit && engine.shown == editId && links.asked.dropFirst(mark).contains { $0.type == "hostShow" && $0.payload["itemId"] as? String == a && int($0.payload["windowId"]) == 90 },
          "\(String(describing: session.shown[1])) \(String(describing: engine.shown))")
    let live = drawnState(session)
    let tabs = ((live["openTabs"] as? JSONObject)?["tabs"] as? JSONObject) ?? [:]
    func tab(_ i: String) -> JSONObject? { tabs[String(session.number(ofItem: i))] as? JSONObject }
    check("split session: what the UI draws: the focused pane active, the other visible", tab(edit)?["active"] as? Bool == true && tab(a)?["visible"] as? Bool == true)

    // ---- a third pane, a web page of the same profile: its own pane window, opened at its page ----
    mark = links.asked.count
    run { _ = library.perform("addToSplit", ["windowId": 1, "tabId": b, "splitId": sp]) }
    rects = panes()
    let opened = links.asked.dropFirst(mark).first { $0.type == "newWindow" }
    check("split session: a pane of the same profile: a pane window asked of its copy AROUND its item's tab open in the main window (`itemId`: no blank first page, whose address field keeps Safari's toolbar down; blank only for an older copy), never the new-tab page",
          opened?.payload["itemId"] as? String == b && opened?.payload["url"] as? String == "about:blank" && session.safariWindows[SafariKey("s-default", .pane(1))] == 91
          && links.asked.dropFirst(mark).contains { $0.type == "hostShow" && $0.payload["itemId"] as? String == b && int($0.payload["windowId"]) == 91 }, "\(links.types(since: mark)) \(session.safariWindows)")
    check("split session: …three panes at their rects, b focused in its pane window",
          bounds(safari) == rects[a] && bounds(editId) == rects[edit] && bounds(pane1) == rects[b] && inMargin(pane1) && session.shown[1] == b && engine.shown == pane1
          && session.open[b]?.host == pane1 && engine.visible.count == 3, "\(rects) \(String(describing: bounds(pane1))) \(engine.visible)")

    // ---- a fourth, never opened: its pane window opened at its page; then removed from the split: the rest shown ----
    run { _ = library.perform("addItem", ["spaceId": home, "windowId": 1, "url": "https://d.example/", "title": "D"]) }
    let d = item("https://d.example/")
    mark = links.asked.count
    // (The engine's slow step said to the session, as the shell wires it: a pane's first open.)
    engine.loading = { session.loading($0) }
    let pageLoadings = window.loadings.count, paneLoadings = window.paneLoadingsSaid.count
    run { _ = library.perform("addToSplit", ["windowId": 1, "tabId": d, "splitId": sp]) }
    engine.loading = nil
    let pane2 = HostTarget.safariWindow("s-default", .pane(2)).id
    let paneSaid = Array(window.paneLoadingsSaid.dropFirst(paneLoadings))
    // (The panes shown placed again around it are each under their own box's loader too.)
    let paneItems = Set([a, edit, b, d])
    check("split session: a pane's first open beside the panes shown: its loader over its own box only (its item, its name), never the whole page area's",
          window.loadings.count == pageLoadings && paneSaid.suffix(2).map(\.item) == [d, nil] && paneSaid.suffix(2).first?.label == "D" && paneSaid.suffix(2).first?.app == safariIdentifier
          && paneSaid.enumerated().allSatisfy { $0.offset % 2 == 0 ? $0.element.item.map(paneItems.contains) == true : $0.element.item == nil },
          "\(window.loadings.dropFirst(pageLoadings)) \(paneSaid)")
    let openedD = links.asked.dropFirst(mark).first { $0.type == "newWindow" }
    check("split session: a pane never opened: its pane window opened at its page (the keys in its page, never the new-tab page)",
          !d.isEmpty && openedD?.payload["url"] as? String == "https://d.example/" && engine.visible.count == 4 && session.shown[1] == d && bounds(pane2) == panes()[d],
          "\(links.types(since: mark)) \(String(describing: openedD?.payload))")
    run { _ = library.perform("removeFromSplit", ["windowId": 1, "tabId": d]) }
    rects = panes()
    check("split session: Remove from Split View: the rest shown, its next pane focused, the removed one's window closed (no split needs it)",
          library.split(sp)?.panes == [a, edit, b] && session.shown[1] == b && engine.visible.count == 3 && engine.hosts[pane2] == nil && session.safariWindows[SafariKey("s-default", .pane(2))] == nil
          && bounds(pane1) == rects[b] && inMargin(pane1) && inMargin(editId), "\(engine.visible)")

    // ---- an item outside it: shown alone, the panes parked; the split kept ----
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": c]) }
    check("split session: an item outside the split: shown alone, the panes' windows parked, the split kept for next time",
          session.shown[1] == c && session.layout[1] == nil && engine.visible.count == 1 && engine.shown == safari && parked(pane1) && parked(editId) && library.split(sp)?.panes == [a, edit, b],
          "\(String(describing: session.shown[1])) \(engine.visible)")

    // ---- a pane picked again (the sidebar's capsule): the whole split, that pane focused, its window reused ----
    mark = links.asked.count
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": a]) }
    rects = panes()
    check("split session: a pane picked: the whole split again, it focused, no window made again",
          session.layout[1]?.split == sp && session.shown[1] == a && engine.shown == safari && bounds(pane1) == rects[b] && bounds(editId) == rects[edit] && inMargin(pane1) && inMargin(editId)
          && !links.types(since: mark).contains("newWindow"), "\(links.types(since: mark)) \(String(describing: session.layout[1]))")

    // ---- an item outside it of the SAME profile picked while main has the focus (the real screen, 2026-11-21: only the
    // copy's hostShow in the main window, a tab switch, the engine never asked: msu.edu shown in the split's top pane's
    // rect, the other pane and Notes left on screen). Every show path: shown alone at the page area, the panes parked. ----
    func leftAlone(_ label: String, _ shownItem: String) {
        check("split session: \(label) of the main pane's own profile, main focused: shown alone at the page area, the other panes' windows parked, the split kept",
              session.shown[1] == shownItem && session.layout[1] == nil && engine.visible.count == 1 && engine.shown == safari && engine.visible[safari]?.rect == nil
              && bounds(safari) == window.hostedPlacement?.page && parked(pane1) && parked(editId) && library.split(sp)?.panes == [a, edit, b],
              "\(String(describing: session.shown[1])) \(String(describing: session.layout[1])) \(engine.visible) \(String(describing: bounds(safari)))")
    }
    func splitAgain() {
        run { _ = library.perform("activateTab", ["windowId": 1, "tabId": a]) }
        check("split session: …the split's main pane picked again: the whole split, main focused", session.layout[1]?.split == sp && engine.shown == safari && engine.visible.count == 3)
    }
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": c]) }
    leftAlone("a sidebar pick (activateTab)", c)
    splitAgain()
    session.cycled(windowId: 1)
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": c]) }
    leftAlone("the next/previous-tab key's pick", c)
    splitAgain()
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://e.example/"]) }
    leftAlone("a new tab (the palette's address)", item("https://e.example/"))
    splitAgain()
    let fav = library.perform("addFavorite", ["windowId": 1, "url": "https://fav.example/", "title": "Fav"]).result as? String ?? ""
    run { _ = library.perform("openFavorite", ["windowId": 1, "favoriteId": fav]) }
    let favItem = library.items().first { $0.value["url"] as? String == "https://fav.example/" }?.id ?? ""
    check("split session: (a favorite made and opened)", !fav.isEmpty && !favItem.isEmpty, "\(fav) \(favItem)")
    leftAlone("a favorite opened", favItem)
    splitAgain()
    rects = panes()

    // ---- a press in a pane: it's focused ----
    session.pagePressed(window, at: CGPoint(x: rects[edit]!.midX, y: rects[edit]!.midY))
    run { await Task.yield() }
    hostRun { await session.idle(); for _ in 0..<5 { await Task.yield() } }
    check("split session: a press in another pane focuses it (the keys and the sidebar's highlight), nothing moved",
          session.shown[1] == edit && engine.shown == editId && session.layout[1]?.focused == edit && bounds(safari) == rects[a], "\(String(describing: session.shown[1]))")

    // ---- a field of Margin's let go of the keys (the palette closed): the focused pane has them again, never another ----
    let editWindowNumber = engine.hosts[editId]?.window ?? 0
    session.fieldClosed(window)
    hostRun { for _ in 0..<10 { await Task.yield() } }
    check("split session: the keys back after a field of Margin's: the focused pane's app fronted last (never main's)",
          w.calls.last { $0.hasPrefix("activate") }?.hasSuffix(" \(editWindowNumber)") == true, "\(w.calls.suffix(4))")

    // ---- a press the pane click tap gave its pane's window the keys for (PaneClickTap.swift): focused here as a press is
    // (the keys, the sidebar's highlight), nothing fronted again (that would flip the app in front mid-click) ----
    let mainWindowNumber = engine.hosts[safari]?.window ?? 0
    var mark2 = w.calls.count
    var changes = 0
    let onChange = session.onChange
    session.onChange = { changes += 1; onChange?() }
    session.paneClicked(window, PaneClickResult(window: mainWindowNumber, pid: engine.hosts[safari]?.pid ?? 0, outcome: .delivered(already: false), ms: 7, number: 41))
    hostRun { await session.idle(); for _ in 0..<5 { await Task.yield() } }
    check("split session: a press the pane click tap focused: that pane focused (the keys, the sidebar's highlight), nothing fronted, nothing moved",
          session.shown[1] == a && engine.shown == safari && session.layout[1]?.focused == a && changes > 0
          && !w.calls.dropFirst(mark2).contains { $0.hasPrefix("activate") || $0.hasPrefix("frontmost") } && bounds(safari) == rects[a],
          "\(String(describing: session.shown[1])) \(w.calls.dropFirst(mark2))")
    mark2 = w.calls.count
    session.paneClicked(window, PaneClickResult(window: editWindowNumber, pid: engine.hosts[editId]?.pid ?? 0, outcome: .notKey, ms: 120, number: 42))
    session.paneClicked(window, PaneClickResult(window: editWindowNumber, pid: engine.hosts[editId]?.pid ?? 0, outcome: .covered(PaneClickCover(window: 7, pid: 9, layer: 101)), ms: 1, number: 43))
    hostRun { await session.idle(); for _ in 0..<5 { await Task.yield() } }
    check("split session: …one let go as before (not key in time, covered): nothing done by the tap's word (the monitor's press does it the usual way)",
          session.shown[1] == a && engine.shown == safari && w.calls.count == mark2, "\(w.calls.dropFirst(mark2))")
    session.paneClicked(window, PaneClickResult(window: editWindowNumber, pid: engine.hosts[editId]?.pid ?? 0, outcome: .delivered(already: true), ms: 0.4, number: 44))
    hostRun { await session.idle(); for _ in 0..<5 { await Task.yield() } }
    session.onChange = onChange
    check("split session: …its window key already (Margin's word behind): focused here the same way, nothing fronted",
          session.shown[1] == edit && engine.shown == editId && session.layout[1]?.focused == edit && !w.calls.dropFirst(mark2).contains { $0.hasPrefix("activate") || $0.hasPrefix("frontmost") },
          "\(String(describing: session.shown[1])) \(w.calls.dropFirst(mark2))")

    // ---- a divider dragged (window-mode windows: each follows it live, at its new rect every frame) ----
    window.followingPage = false
    var dragSaid: [String] = []
    Diagnostics.echo = { dragSaid.append($0) }
    session.sidebarResizing(window, true, divider: true)
    Diagnostics.echo = { _ in }
    // (The real screen's log, 2026-11-21, said "the sidebar's edge dragged … the hosted window follows it live" for a
    // divider's drag.)
    check("split session: a divider's drag said as one, with how many windows follow it (all three live: window-mode windows)",
          dragSaid.contains { $0.contains("a split's divider dragged in Margin's window 1: 3 hosted windows follow it live") }
          && !dragSaid.contains { $0.contains("sidebar's edge") } && session.following && window.followingPage, "\(dragSaid)")
    dragged = [1, 2, 1]
    session.pageRectChanged(window) // (a frame of the drag: followed live)
    run {}
    let mid = panes()
    let followed = mid[a] != rects[a] && bounds(safari) == mid[a] && bounds(editId) == mid[edit] && bounds(pane1) == mid[b]
    session.sidebarResizing(window, false)
    run {}
    let after = panes()
    // (Before 2026-11-21 the focused pane's placing out of full screen and in made it the layout alone: the others
    // were never placed, and dropped out of the layout.)
    check("split session: a divider dragged: each window at its new rect as it's dragged, still there at the release, the layout kept",
          followed && after == mid && bounds(safari) == after[a] && bounds(editId) == after[edit] && bounds(pane1) == after[b] && session.layout[1]?.mainRect == after[a]
          && engine.visible.count == 3 && engine.shown == editId && !session.following,
          "\(followed) \(mid) \(after) \(String(describing: bounds(safari))) \(String(describing: bounds(editId))) \(engine.visible)")
    dragged = nil

    // ---- ⌘W on the focused pane: the split goes on with the rest, its next pane focused ----
    run { _ = library.perform("closeTab", ["windowId": 1, "tabId": edit]) }
    rects = panes()
    check("split session: ⌘W on the focused pane: it's closed, the split shown with the rest, its next pane focused",
          library.split(sp)?.panes == [a, b] && session.layout[1]?.split == sp && session.shown[1] == b && !engine.isHosted(editId) && bounds(safari) == rects[a] && bounds(pane1) == rects[b],
          "\(String(describing: library.split(sp))) \(String(describing: session.layout[1])) \(String(describing: session.shown[1]))")

    // ---- ⌘W again: one pane left, shown alone (its tab moved back into the main window) ----
    mark = links.asked.count
    run { _ = library.perform("closeTab", ["windowId": 1, "tabId": b]) }
    check("split session: ⌘W on the last but one: the split ends, the one left shown alone in the profile's main window",
          library.split(sp) == nil && session.layout[1] == nil && session.shown[1] == a && engine.shown == safari && engine.visible.count == 1 && bounds(safari) == window.hostedPlacement?.page
          && links.asked.dropFirst(mark).contains { $0.type == "hostClose" && $0.payload["itemId"] as? String == b }, "\(String(describing: session.layout[1])) \(engine.visible)")

    // ---- the split ended: its pane window, needed by no split now, closed at once (not 15 minutes on: a split still
    // there keeps it for 15 minutes, core/session/events.rs `sweep_pane_windows`, its tests there) ----
    run {}
    check("split session: the split ended, its pane window needed by no split: closed by its copy at once, no 15 minutes' wait",
          session.safariWindows[SafariKey("s-default", .pane(1))] == nil && links.asked.dropFirst(mark).contains { $0.type == "closeWindow" && int($0.payload["windowId"]) == 91 },
          "\(session.safariWindows) \(links.types(since: mark))")

    // ---- a pane window goes with its profile's main window ----
    run { _ = library.perform("createSplit", ["windowId": 1, "panes": [a, c]]) }
    let paneAgain = session.safariWindows[SafariKey("s-default", .pane(1))]
    mark = links.asked.count
    session.hostEvent(.windowClosed(safari))
    run {}
    check("split session: the profile's main window gone: its pane window closed by its copy with it",
          paneAgain != nil && session.safariWindows[SafariKey("s-default", .pane(1))] == nil && links.asked.dropFirst(mark).contains { $0.type == "closeWindow" && int($0.payload["windowId"]) == paneAgain },
          "\(String(describing: paneAgain)) \(session.safariWindows) \(links.types(since: mark))")
}
