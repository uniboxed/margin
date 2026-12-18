// A row's close and the item shown after it (fix/close-next-hold), part of tests.swift's run: the library, the session,
// the real engine on the stand-in world and a stand-in copy, in the order of Tirth's screen, 2026-12-01 01:49:35:
// Calculator (window mode, a fixed-size window centred in the page area) shown alone, its row closed, the library's next
// item a Safari split whose two windows are hosted and parked. What the screen showed: the split's boxes drawn at once,
// empty and see-through, Calculator's window seen through them for ~100 ms (its hole kept by the grace), then the page
// area's loader, then the split. Now: the screen held from the close's request until the split's show is over, the
// close's hide and the split's holes inside it, and Calculator's hole closed at its hide, never kept.
//
// Margin's window here is the stand-in (hosted-tests.swift `FakeHostedWindow`) with its holes placed by the real core
// page (PageCore, margin-core page/mod.rs) from what the session tells it, as MarginWindowController does: each change
// read as a frame, seen only when the screen isn't frozen.
import AppKit
import Foundation
import MarginCore

func closeNextTests() {
    for withHold in [true, false] { closeNextIntoSplit(withHold) }
}

// `withHold`: the stand-in freezer takes holds (as the real one does); false: it refuses them, as an engine that
// couldn't freeze: then only the hole closed at the hide keeps Calculator out of sight.
private func closeNextIntoSplit(_ withHold: Bool) {
    let label = withHold ? "close next" : "close next (no freeze)"
    let echo = Diagnostics.echo
    var lines: [String] = []
    Diagnostics.echo = { lines.append($0) }
    defer { Diagnostics.echo = echo }
    let dataRoot = tempFolder("close-next-\(withHold)")
    defer { try? FileManager.default.removeItem(at: dataRoot) }
    let library = Library.open(dataRoot: dataRoot, background: false)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "cn\(n)x" } }
    let w = FakeHostWorld()
    // (Safari restores no window of its own as it starts: only Margin's are placed. The other apps start with theirs.)
    w.onStartedWindow = { [unowned w] n in if w.wins[n].flatMap({ w.apps[$0.pid]?.bundle }) == "com.apple.Safari" { w.closeWindow(n) } }
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    session.now = { 1000 + w.clock }
    session.appName = { ["com.apple.calculator": "Calculator"][$0] }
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
    engine.hostedClosed = { session.hostedClosed($0) }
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
    window.splitShown = {
        guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
        return (s.id, s.panes, s.vertical, [])
    }
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }

    // ---- set up: a split of two Safari pages shown, then Calculator alone (the split's windows parked) ----
    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    links.profiles = ["s-default"]
    for url in ["https://msu.example/", "https://youtube.example/"] { run { _ = library.perform("newTab", ["windowId": 1, "url": url]) } }
    func item(_ url: String) -> String { library.items(space: home).first { $0.value["url"] as? String == url }?.id ?? "" }
    let a = item("https://msu.example/"), b = item("https://youtube.example/")
    run { _ = library.perform("createSplit", ["windowId": 1, "panes": [a, b]]) }
    let sp = library.split(ofItem: a)?.id ?? ""
    let safari = HostTarget.safariWindow("s-default").id, pane1 = HostTarget.safariWindow("s-default", .pane(1)).id
    let calcTarget = HostTarget.app("com.apple.calculator")
    let calcItem = (library.perform("addItem", ["windowId": 1, "spaceId": home, "target": ItemTarget.app(bundleId: "com.apple.calculator", name: "Calculator").json]).result as? JSONObject)?["tabId"] as? String ?? ""
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": calcItem]) }
    let calc = engine.hosts[calcTarget.id]
    let calcWindow = calc?.window ?? -1
    let calcBounds = w.bounds(window: calcWindow) ?? .null
    check("\(label): set up: Calculator shown alone in window mode (a fixed-size window inside the page area), the split's two Safari windows hosted and parked",
          !sp.isEmpty && engine.shown == calcTarget.id && calc?.mode == .window && engine.visible.count == 1
          && engine.hosts[safari] != nil && engine.hosts[pane1] != nil && session.shown[1] == calcItem
          && !calcBounds.isNull && (window.hostedPlacement?.page.contains(calcBounds) ?? false) && calcBounds.width < 300,
          "split \(sp), shown \(String(describing: engine.shown)) mode \(String(describing: calc?.mode)) visible \(engine.visible) hosts \(engine.hosts.keys.map(\.raw).sorted()) bounds \(calcBounds)")

    // ---- Margin's window's holes, placed by the real core page from what the session tells it ----
    let model = PageCore(pointerEvery: 0.05)
    model.configure(grace: nil, switchGrace: nil, startupLabel: "", order: false, raised: 1000, normal: 0)
    model.setFullScreen(true)
    let geometry = #"{"insets":{"left":260,"top":8,"right":8,"bottom":8},"radius":6,"radii":[6,6,6,6],"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true}"#
    _ = Array(geometry.utf8).withUnsafeBufferPointer { model.setLayout($0) }
    _ = model.setHosting(true)
    let page = model.update(content: FakeHostWorld.display, display: FakeHostWorld.display)?.rect
    _ = model.setHosted(calcWindow)
    model.setHostedFrame(calcBounds)
    _ = model.settle(now: w.clock)
    _ = model.placeHole(content: FakeHostWorld.display)
    check("\(label): (the core page's page area is the stand-in's, Calculator's hole its window's bounds)",
          page == window.hostedPlacement?.page && model.holes == [calcBounds], "\(String(describing: page)) vs \(String(describing: window.hostedPlacement?.page)); holes \(model.holes)")

    // Each change said to Margin's window, as a frame: whether the screen was frozen, the holes then, and whether one of
    // them is open over Calculator's window with no other window (hosted or visible, moved in front of it) covering it.
    struct Frame { let what: String; let frozen: Bool; let holes: [CGRect]; let overCalc: Bool }
    var frames: [Frame] = []
    var graceUntil: Double?
    func settled(_ s: MarginSettled) { graceUntil = s.grace ? s.deadline : nil }
    func frame(_ what: String) {
        if let g = graceUntil, w.clock >= g { graceUntil = nil; _ = model.graceOver() }
        _ = model.placeHole(content: FakeHostWorld.display)
        let holes = model.holes
        let covers = ([window.hosted].compactMap { $0 } + (window.visibleSaid.last ?? []).map(\.window)).filter { $0 != calcWindow }.compactMap { w.bounds(window: $0) }
        let over = holes.contains { h in
            let i = h.intersection(calcBounds)
            return !i.isNull && i.width >= 1 && i.height >= 1 && !covers.contains { $0.contains(i) }
        }
        frames.append(Frame(what: what, frozen: w.frozen, holes: holes, overCalc: over))
    }
    window.onSaid = { what in
        switch what {
        case "setHosted":
            _ = model.setHosted(window.hosted)
            model.setHostedFrame(window.hosted.flatMap { w.bounds(window: $0) })
            settled(model.settle(now: w.clock))
        case "closeHole":
            _ = model.hostedClosed(window.closedHoles.last ?? -1)
        case "setVisibleHosts":
            let list = window.visibleSaid.last ?? []
            _ = model.setVisible(list)
            var frames: [Int: CGRect] = [:]
            for s in list { if let r = w.bounds(window: s.window) { frames[s.window] = r } }
            model.setFrames(frames)
        default: // ("setShowing")
            _ = model.setShowing(window.showing, app: nil, pace: window.showingPace)
            settled(model.settle(now: w.clock))
        }
        frame(what)
    }
    w.onReveal = { frame("reveal") }
    if !withHold { w.fail.insert("freeze") }

    // ---- the close: Calculator's row, the library's next the split ----
    let reveals = w.reveals, freezes = w.freezes, slow = window.slowShowings.count, saidShowing = window.showings.count
    lines = []
    run { _ = library.perform("closeTab", ["windowId": 1, "tabId": calcItem]) }
    w.onReveal = nil
    window.onSaid = nil
    let seen = frames.filter { !$0.frozen }
    check("\(label): the next item is the split (the library's front item after Calculator)",
          session.layout[1]?.split == sp && engine.visible.count == 2 && engine.hosts[calcTarget.id] == nil,
          "layout \(String(describing: session.layout[1]?.split)) visible \(engine.visible) \(lines.filter { $0.contains("closed") || $0.contains("layout") }.prefix(10))")
    check("\(label): Calculator's hole closed at its hide, before it stopped being the window shown (never kept by the grace)",
          window.closedHoles == [calcWindow] && frames.first { $0.what == "closeHole" }.map { $0.holes.allSatisfy { $0.intersection(calcBounds).isNull } } == true,
          "\(window.closedHoles) \(frames.map { "\($0.what)\($0.frozen ? " (frozen)" : ""): \($0.holes)" })")
    check("\(label): no frame seen with a hole open over the closed window",
          !seen.contains { $0.overCalc }, "\(frames.map { "\($0.what)\($0.frozen ? " (frozen)" : "")\($0.overCalc ? " OVER CALCULATOR" : ""): \($0.holes)" })")
    if withHold {
        let firstSaid = frames.first
        check("\(label): the screen held from the close's request: frozen before the hide, its hide and every change after it under the hold, revealed once",
              firstSaid?.what == "closeHole" && firstSaid?.frozen == true && w.freezes == freezes + 1 && w.reveals == reveals + 1 && !w.frozen
              && frames.dropLast().allSatisfy(\.frozen) && frames.last?.what == "reveal",
              "freezes \(w.freezes - freezes) reveals \(w.reveals - reveals) \(frames.map { "\($0.what)\($0.frozen ? " (frozen)" : "")" })")
        let splitSaid = frames.filter { $0.what == "setVisibleHosts" && $0.holes.count == 2 }
        check("\(label): the split's holes drawn only under the hold, and they're what's revealed",
              !splitSaid.isEmpty && splitSaid.allSatisfy(\.frozen) && frames.last?.holes.count == 2 && frames.last?.overCalc == false,
              "\(frames.map { "\($0.what)\($0.frozen ? " (frozen)" : ""): \($0.holes.count)" })")
        check("\(label): never the page area's loader (every window there, its tab answered at once)",
              window.slowShowings.count == slow, "\(window.showings.dropFirst(saidShowing))")
        check("\(label): said in the log: the screen held until the split's show",
              lines.contains { $0.contains("\(calcItem): closed in Margin's window 1: the screen held until") }, "\(lines.filter { $0.contains("held") })")
    }
    w.fail.remove("freeze")
}
