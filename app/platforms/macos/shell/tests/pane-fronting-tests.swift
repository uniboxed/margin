// A split pane's first open as the real screen had it, 2026-11-21 14:29:59–14:30:00 (fix/pane-fronting), part of
// tests.swift's run: the library, the session, the real engine on the stand-in world (host-tests.swift `FakeHostWorld`,
// the real Mac's pacing, its window server's order by the raises) and a stand-in copy playing Safari:
// - the pane's new window: Accessibility's raise never takes for it; it opens on a blank page with the keys in its
//   address field until the copy moves the item's tab in from main's window (`hostShow`), and then Safari puts main's
//   window back in front of it;
// - then the page reports its panes' rects again (the session's `pageRectChanged`, as the real page does after a
//   layout), which fronted the pane a second time on the real screen.
// Each pane an ordinary window (window mode, process placement), at its rect.
// A. one first open fronts once: panes don't overlap (side by side, or stacked), so their order isn't chased (no raise
//    again), the focused pane only given the keys;
// B. the pane's loader is lifted only once its tab is in and its page has the keys;
// C. main kept until the pane is in.
import AppKit
import Foundation

func paneFrontingTests() {
    paneFrontingCase(stacked: false)
    paneFrontingCase(stacked: true)
}

// `stacked`: the stand-in's 8 pt gap between the panes (else side by side).
private func paneFrontingCase(stacked: Bool) {
    let name = stacked ? "pane fronting (stacked, an 8 pt gap)" : "pane fronting"
    let echo = Diagnostics.echo
    var lines: [String] = []
    Diagnostics.echo = { lines.append($0) }
    defer { Diagnostics.echo = echo }
    let dataRoot = tempFolder("pane-fronting")
    defer { try? FileManager.default.removeItem(at: dataRoot) }
    let library = Library.open(dataRoot: dataRoot, background: false)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "pf\(n)x" } }
    let w = FakeHostWorld()
    w.staged = true
    w.launchWindows = 0 // (Safari started with no window of its own: its copy's are its only ones, each accounted for)
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    session.now = { 1000 }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.requestSafariWindow = { await session.requestSafariWindow($0) }
    engine.requestRoleWindow = { await session.requestSafariWindow($0, role: $1) }
    engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
    engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
    engine.safariFocus = { await session.safariFocus($0, $1) }
    engine.safariLinked = { await session.safariLinked($0) }
    engine.onEvent = { session.hostEvent($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.hostedWindows = { session.hostedWindows($0) }
    engine.onMinimum = { session.minimum($0) }
    engine.onAppMinimums = { session.appMinimumsChanged() }
    engine.loading = { session.loading($0) }
    var copyWindows: [Int: Int] = [:]
    var playing = false // (Safari's ways from the split's set-up on)
    var mainWindow = -1
    links.onNewWindow = { id, payload in
        guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
        w.apps[pid]?.windows.append(n)
        if payload["fullscreen"] as? Bool == true { w.bornFullScreen(n, switchAfter: 0.3); w.serverFrom[n] = w.clock + 0.4 }
        if playing {
            // (Made behind main, its raise never taking; a blank first page, the keys in its address field.)
            w.raised.append(n)
            w.unraisable.insert(n)
            w.toolbarOut.insert(n)
            w.pageListedAt[n] = w.clock + 0.2 // (its page listed to Accessibility a little after the window: the real screen)
        } else {
            w.raised.insert(n, at: 0)
        }
        copyWindows[id] = n
    }
    links.onSetWindowState = { id, on in
        guard let n = copyWindows[id], let pid = w.wins[n]?.pid else { return }
        w.applyFullScreen(pid: pid, window: n, on)
    }
    links.onCloseWindow = { id in if let n = copyWindows.removeValue(forKey: id) { w.closeWindow(n) } }
    links.onFocusWindow = { _ in } // (Safari asked to put its window in front: it didn't take on the real screen)
    var shownIn: [Int] = []
    links.onHostShow = {
        guard playing, let id = int(links.asked.last?.payload["windowId"]), let n = copyWindows[id] else { return }
        shownIn.append(n)
        guard n != mainWindow else { return }
        // (The item's tab moved in from main's window; Safari puts main's window back in front of the pane's, unasked.)
        w.raised.removeAll { $0 == mainWindow }
        w.raised.insert(mainWindow, at: 0)
    }
    window.splitShown = {
        guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
        return (s.id, s.panes, s.vertical, [])
    }
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }
    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    links.profiles = ["s-default"]
    for url in ["https://a.example/", "https://b.example/"] { run { _ = library.perform("newTab", ["windowId": 1, "url": url]) } }
    func item(_ url: String) -> String { library.items(space: home).first { $0.value["url"] as? String == url }?.id ?? "" }
    let a = item("https://a.example/"), b = item("https://b.example/")
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": a]) }
    let safari = HostTarget.safariWindow("s-default").id, pane1 = HostTarget.safariWindow("s-default", .pane(1)).id
    func win(_ id: HostID) -> Int { engine.hosts[id]?.window ?? -1 }
    func bounds(_ id: HostID) -> CGRect? { engine.hosts[id].flatMap { w.bounds(window: $0.window) } }
    mainWindow = win(safari)
    check("\(name): set up: a web page shown alone in its profile's main window, a window at the page area",
          session.shown[1] == a && engine.visible.count == 1 && engine.hosts[safari]?.mode == .window && bounds(safari) == window.hostedPlacement?.page && mainWindow > 0,
          "\(engine.visible) \(String(describing: bounds(safari)))")

    // ---- the split made from it, b (open in main's window) as its new pane, focused ----
    w.autoOnScreen = true
    w.byRaise = true
    playing = true
    let mainWas = bounds(safari)
    var mainMovedEarly = false, paneInAt: Double?
    // (The pane's loader lifted: when, its tab shown in it by then, its page given the keys by then.)
    var lifted: (at: Double, tabIn: Bool, pageKeys: Bool)?
    var paneWindow = -1
    window.onPaneLoading = {
        guard window.paneLoadingsSaid.last?.item == nil, window.paneLoadingsSaid.dropLast().last?.item == b, lifted == nil else { return }
        let n = win(pane1)
        lifted = (w.clock, shownIn.contains(n), w.pageFocused.contains(n))
    }
    w.onClock = {
        let paneIn = engine.hosts[pane1].map { h in w.spaces(window: h.window) == [FakeHostWorld.marginSpace] && h.rect.map { w.bounds(window: h.window) == $0 } == true } ?? false
        if paneIn, paneInAt == nil { paneInAt = w.clock }
        if paneInAt == nil, !w.frozen, let now = bounds(safari), now != mainWas { mainMovedEarly = true }
    }
    let freezes = w.frozenFor.count
    let mark = w.calls.count, asks = links.asked.count
    lines = []
    let t0 = w.clock
    run { _ = library.perform("createSplit", ["windowId": 1, "panes": [a, b], "axis": stacked ? "vertical" : "horizontal"]) }
    let layoutEnd = w.clock
    paneWindow = win(pane1)
    // (The page's next report of its panes' rects, as the real page sends after a layout: the session places them again.)
    let reportAt = w.clock
    run { session.pageRectChanged(window) }
    let reportMs = Int((w.clock - reportAt) * 1000)
    w.onClock = nil
    let raisedAgain = lines.filter { $0.contains("\(pane1), focused, not in front") || $0.contains("\(pane1): still not in front after its raise") }
    let paneCopy = session.safariWindows[SafariKey("s-default", .pane(1))]
    let copyAsked = links.asked.dropFirst(asks).filter { $0.type == "hostFocusWindow" }
    let activations = w.calls.dropFirst(mark).filter { $0.hasPrefix("activate") }
    check("\(name): (the split shown, the pane focused, both windows at their rects)",
          session.layout[1]?.split != nil && engine.visible.count == 2 && engine.shown == pane1 && paneWindow > 0 && engine.hosts[pane1]?.mode == .window
          && bounds(safari) == engine.visible[safari]?.rect && bounds(pane1) == engine.visible[pane1]?.rect && engine.visible[pane1]?.rect != nil,
          "\(String(describing: session.layout[1])) \(engine.visible)")
    // (The pick's moment first, its panes covered under it, let go before anything opens: screen.rs `PickHold::Panes`.
    // Main's window placed at its pane's rect before the pane's is framed: the page seen resized at once, the pane coming
    // in beside it (layout_run.rs step 3, 2026-12-20).)
    let framed = w.calls.dropFirst(mark).filter { $0.hasPrefix("frame ") }
    let paneFramed = framed.firstIndex { $0.hasPrefix("frame \(paneWindow) ") }, mainFramed = framed.firstIndex { $0.hasPrefix("frame \(mainWindow) ") }
    check("\(name) C: main laid out at its pane's rect before the pane's window was framed, the pick's hold let go before anything opened",
          w.frozenFor.dropFirst(freezes).first == 0 && paneFramed != nil && mainFramed.map { $0 < paneFramed! } == true,
          "\(w.frozenFor.dropFirst(freezes)) \(mainMovedEarly) \(framed)")
    check("\(name) A: panes that don't overlap (side by side, or stacked: ordinary windows, no toolbar of their own above them), one first open fronts once: never raised again, its copy asked only to pick its window among Safari's (never as a raise's fallback)",
          raisedAgain.isEmpty && paneCopy != nil && copyAsked.allSatisfy { int($0.payload["windowId"]) == paneCopy },
          "raised again \(raisedAgain.count), copy asked \(copyAsked.map { $0.payload }): \(lines.filter { $0.contains("front") })")
    check("\(name) A: …the page's next report of its panes doesn't front it again either (Safari put main in front: not chased, the panes don't overlap)",
          !lines.contains { $0.contains("raised again") } && w.inFront(mainWindow, of: paneWindow) == true,
          "\(w.raised)")
    check("\(name) A: …the focused pane has the keys (its app made active, its window last)",
          activations.last?.hasSuffix(" \(paneWindow)") == true && engine.shown == pane1, "\(activations.suffix(4))")
    // (Its window asked of its copy as the normal window it's hosted as (window mode): never in full screen first, then
    // out of it again, about 400 ms of each first open (decisions/2026-12-18-route27-panes.md).)
    let windowAsks = links.asked.dropFirst(asks).filter { $0.type == "newWindow" }
    check("\(name): the pane's window asked of its copy as a normal window, never asked into or out of full screen",
          windowAsks.count == 1 && windowAsks.allSatisfy { $0.payload["fullscreen"] as? Bool == false }
          && !links.asked.dropFirst(asks).contains { $0.type == "setWindowState" }
          && !w.calls.dropFirst(mark).contains { $0.hasPrefix("fullScreen ") && $0.hasSuffix(" \(paneWindow)") },
          "\(windowAsks.map { $0.payload }) \(w.calls.dropFirst(mark).filter { $0.hasPrefix("fullScreen") })")
    // (Safari keeps the keys in a new window's address field whatever comes after (the real screen, 2026-11-21: a pane
    // made at its page, or around its tab): its page given them under its loader, then the keys back to the focused pane.)
    check("\(name) B: the pane's loader lifted only once its tab was in and its page had the keys, the keys back to the focused pane",
          lifted.map { $0.tabIn && $0.pageKeys } == true && window.paneLoadingsSaid.last?.item == nil && lines.contains { $0.contains("new windows' pages given their keys") },
          "\(String(describing: lifted)) \(window.paneLoadingsSaid.suffix(3).map { $0.item ?? "nil" }) focused pages \(w.pageFocused)")
    let liftMs = lifted.map { Int(($0.at - t0) * 1000) } ?? -1
    Diagnostics.echo = echo
    print("  (\(name), the stand-in: the layout \(Int((layoutEnd - t0) * 1000)) ms, the pane revealed at \(liftMs) ms, the page's next report \(reportMs) ms; raised again \(raisedAgain.count), copy asked \(copyAsked.count), \(activations.count) activations)")
}
