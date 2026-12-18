// A split's first open (fix/split-first-open-panes), part of tests.swift's run: the library, the session, the real
// engine on the stand-in world, in the order of Tirth's complaint, 2026-12-01: "When it first loads, it shows one loader
// with no split view and then loads the split view." Calculator shown alone; a split of TextEdit and Notes picked, neither
// app running. Before: the page area's one loader ("Opening …") from the pick until both windows were in, then the
// split. Now: the split drawn at once with a loader in each pane, never the page area's; each pane's hole opened only
// once its own window is in place in it; Calculator never seen through the new split's boxes.
//
// Margin's window here is the stand-in (hosted-tests.swift `FakeHostedWindow`) with its holes placed by the real core
// page (PageCore, margin-core page/mod.rs and page/cover.rs) from what the session tells it, as MarginWindowController
// does, the page's layout report the split's as its page lays it out: each change read as a frame, seen only when the
// screen isn't frozen.
import AppKit
import Foundation
import MarginCore

func splitFirstOpenTests() {
    let label = "split first open"
    let echo = Diagnostics.echo
    var lines: [String] = []
    Diagnostics.echo = { lines.append($0) }
    defer { Diagnostics.echo = echo }
    let dataRoot = tempFolder("split-first-open")
    defer { try? FileManager.default.removeItem(at: dataRoot) }
    // (The library as the last session left it: Calculator, and a split of TextEdit and Notes.)
    let library = Library.open(dataRoot: dataRoot, background: false)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "sf\(n)x" } }
    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    func add(_ bundle: String, _ name: String) -> String {
        (library.perform("addItem", ["windowId": 1, "spaceId": home, "target": ItemTarget.app(bundleId: bundle, name: name).json]).result as? JSONObject)?["tabId"] as? String ?? ""
    }
    let calcItem = add("com.apple.calculator", "Calculator"), te = add("com.apple.TextEdit", "TextEdit"), notes = add("com.apple.Notes", "Notes")
    _ = library.perform("createSplit", ["windowId": 1, "panes": [te, notes]])
    let sp = library.split(ofItem: te)?.id ?? ""

    let w = FakeHostWorld()
    // (Safari restores no window of its own as it starts: only Margin's are placed. The other apps start with theirs.)
    w.onStartedWindow = { [unowned w] n in if w.wins[n].flatMap({ w.apps[$0.pid]?.bundle }) == "com.apple.Safari" { w.closeWindow(n) } }
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    session.now = { 1000 + w.clock }
    session.appName = { ["com.apple.calculator": "Calculator", "com.apple.TextEdit": "TextEdit", "com.apple.Notes": "Notes"][$0] }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.onEvent = { session.hostEvent($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.hostedClosed = { session.hostedClosed($0) }
    engine.hostedWindows = { session.hostedWindows($0) }
    engine.onMinimum = { session.minimum($0) }
    engine.loading = { session.loading($0) }
    window.splitShown = {
        guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
        return (s.id, s.panes, s.vertical, [])
    }
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }

    // ---- set up: Calculator shown alone; TextEdit and Notes not running ----
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": calcItem]) }
    let calcTarget = HostTarget.app("com.apple.calculator"), teTarget = HostTarget.app("com.apple.TextEdit"), notesTarget = HostTarget.app("com.apple.Notes")
    let calcWindow = engine.hosts[calcTarget.id]?.window ?? -1
    let calcBounds = w.bounds(window: calcWindow) ?? .null
    check("\(label): set up: Calculator shown alone, the split's apps not running",
          !sp.isEmpty && engine.shown == calcTarget.id && session.shown[1] == calcItem && !calcBounds.isNull
          && w.running(bundleId: "com.apple.TextEdit").isEmpty && w.running(bundleId: "com.apple.Notes").isEmpty,
          "split \(sp) shown \(String(describing: engine.shown)) \(String(describing: session.shown[1]))")

    // ---- Margin's window's holes, placed by the real core page from what the session tells it ----
    let model = PageCore(pointerEvery: 0.05)
    model.configure(grace: nil, switchGrace: nil, startupLabel: "", order: false, raised: 1000, normal: 0)
    model.setFullScreen(true)
    let content = FakeHostWorld.display
    // (The page's layout report: the split's panes as its page lays them out, once it does; in the content's space.)
    var reported = ""
    func report() {
        var panes = ""
        if let l = window.paneLayout {
            let list = l.panes.map { p in
                let r = p.rect.offsetBy(dx: -content.minX, dy: -content.minY)
                return #"{"id":"\#(p.item)","rect":[\#(Int(r.minX)),\#(Int(r.minY)),\#(Int(r.width)),\#(Int(r.height))]}"#
            }
            panes = #","split":"\#(l.split)","panes":[\#(list.joined(separator: ","))]"#
        }
        let geometry = #"{"insets":{"left":260,"top":8,"right":8,"bottom":8},"radius":6,"radii":[6,6,6,6],"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true\#(panes)}"#
        guard geometry != reported else { return }
        reported = geometry
        _ = Array(geometry.utf8).withUnsafeBufferPointer { model.setLayout($0) }
    }
    report()
    _ = model.setHosting(true)
    _ = model.update(content: content, display: content)
    _ = model.setHosted(calcWindow)
    model.setHostedFrame(calcBounds)
    _ = model.settle(now: w.clock)
    _ = model.placeHole(content: content)
    check("\(label): (the core page's hole: Calculator's bounds)", model.holes == [calcBounds], "\(model.holes)")

    // Each change said to Margin's window, as a frame: frozen or not, the page card's state, the holes, the panes still
    // loading as its page is told them, and each pane's window's bounds now.
    struct Frame { let what: String; let frozen: Bool; let state: String; let holes: [CGRect]; let loading: [String]; let panes: [String: CGRect]; let placed: [String: CGRect]; let calc: CGRect? }
    var frames: [Frame] = []
    var graceUntil: Double?
    func settled(_ s: MarginSettled) { graceUntil = s.grace ? s.deadline : nil }
    func loadingNow() -> [String] {
        let m = model.panesCoverMessage
        return [te, notes].filter { m.contains(#""item":"\#($0)""#) }
    }
    func frame(_ what: String) {
        if let g = graceUntil, w.clock >= g { graceUntil = nil; _ = model.graceOver() }
        report()
        _ = model.placeHole(content: content)
        let msg = model.stateMessage
        let state = ["loading", "shown", "empty", "elsewhere"].first { msg.contains(#""state":"\#($0)""#) } ?? "?"
        let panes = Dictionary(uniqueKeysWithValues: (window.paneLayout?.panes ?? []).map { ($0.item, $0.rect) })
        var placed: [String: CGRect] = [:]
        for (item, t) in [(te, teTarget), (notes, notesTarget)] { if let h = engine.hosts[t.id], let b = w.bounds(window: h.window) { placed[item] = b } }
        // (Calculator's window where it is now, while it's still on screen in Margin's Space (its app not hidden yet): never
        // to be seen through the split.)
        let calc = w.shows(calcWindow) && w.spaces(window: calcWindow) == [FakeHostWorld.marginSpace] ? w.bounds(window: calcWindow) : nil
        frames.append(Frame(what: what, frozen: w.frozen, state: state, holes: model.holes, loading: loadingNow(), panes: panes, placed: placed, calc: calc))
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
        case "setPanesCover":
            if model.setPanesCover(window.panesCoverSaid.last ?? "[]") { settled(model.settle(now: w.clock)) }
        case "setLoading":
            _ = model.setLoading(window.loading, app: nil)
            settled(model.settle(now: w.clock))
        default: // ("setShowing")
            _ = model.setShowing(window.showing, app: nil, pace: window.showingPace)
            settled(model.settle(now: w.clock))
        }
        frame(what)
    }
    w.onReveal = { frame("reveal") }

    // ---- the split picked (its first pane's row) ----
    let slow = window.slowShowings.count, covers = window.panesCoverSaid.count
    lines = []
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": te]) }
    w.onReveal = nil
    window.onSaid = nil
    let teWindow = engine.hosts[teTarget.id]?.window ?? -1, notesWindow = engine.hosts[notesTarget.id]?.window ?? -1
    let panes = Dictionary(uniqueKeysWithValues: (window.paneLayout?.panes ?? []).map { ($0.item, $0.rect) })
    check("\(label): the split shown whole, both windows at their panes",
          session.layout[1]?.split == sp && engine.visible.count == 2 && panes.count == 2
          && w.bounds(window: teWindow) == panes[te] && w.bounds(window: notesWindow) == panes[notes],
          "layout \(String(describing: session.layout[1])) visible \(engine.visible) panes \(panes) \(lines.filter { $0.contains("layout") || $0.contains("loader") }.prefix(12))")
    let said = Array(window.panesCoverSaid.dropFirst(covers))
    check("\(label): its panes covered at the pick (each with its name and icon's app), over once its show is",
          said.count == 2 && said.first.map { $0.contains(#""item":"\#(te)""#) && $0.contains(#""label":"TextEdit""#) && $0.contains(#""app":"com.apple.Notes""#) } == true
          && said.last == "[]", "\(said)")
    check("\(label): said in the log: its split drawn at once, each pane its own loader",
          lines.contains { $0.contains("\(te): picked in Margin's window 1: its split drawn at once, each pane its own loader") },
          "\(lines.filter { $0.contains("picked") })")
    let seen = frames.filter { !$0.frozen }
    let from = frames.firstIndex { $0.what == "setPanesCover" } ?? frames.count
    let covered = frames[from...].filter { !$0.frozen }
    check("\(label): the pick's moment held: its panes covered under it, let go before anything opened",
          frames.indices.contains(from) && frames[from].frozen && lines.contains { $0.contains("a pick's hold of the screen let go") },
          "\(frames.map { "\($0.what)\($0.frozen ? " (frozen)" : "")" })")
    check("\(label): never the page area's loader (no slow show said, its card never `loading` from the pick on)",
          window.slowShowings.count == slow && !covered.isEmpty && covered.allSatisfy { $0.state == "shown" },
          "\(window.showings.suffix(4)) \(seen.map { "\($0.what) \($0.state)" })")
    // Every hole seen lies in a pane whose own window is in place there (its bounds hold the hole): never a hole in a
    // gap, over a pane still opening, or over Calculator.
    func inPlace(_ f: Frame, _ hole: CGRect) -> Bool {
        f.panes.contains { item, pane in
            pane.contains(hole) && f.placed[item].map { $0.contains(hole) && $0.intersection(pane).equalTo(pane) || $0 == pane } == true
        }
    }
    let bad = covered.filter { f in f.holes.contains { h in !inPlace(f, h) || f.calc.map { !h.intersection($0).isNull } == true } }
    check("\(label): each pane's hole opens only once its window is in place in it (never Calculator, never a gap)",
          bad.isEmpty, "\(bad.map { "\($0.what): holes \($0.holes) placed \($0.placed) panes \($0.panes)" })")
    // A pane's loader goes only once its hole is open (the ground's hole first, then its page told).
    let early = covered.filter { f in [te, notes].contains { item in !f.loading.contains(item) && f.loading.count < 2 && !f.holes.contains { h in f.panes[item]?.contains(h) == true } } && !f.loading.isEmpty }
    check("\(label): a pane's loader never gone before its hole is open", early.isEmpty,
          "\(early.map { "\($0.what): loading \($0.loading) holes \($0.holes)" })")
    // Pane by pane: a frame with one pane's window let through while the other's loader is still up.
    let one = covered.contains { $0.holes.count == 1 && $0.loading.count == 1 }
    check("\(label): the panes come in one by one: a frame with one pane's window shown, the other still loading",
          one, "\(covered.map { "\($0.what): holes \($0.holes.count) loading \($0.loading)" })")
    let last = frames.last
    check("\(label): at the end: both panes' holes, nothing loading, the page card shown",
          last?.holes.count == 2 && last?.loading.isEmpty == true && last?.state == "shown" && last?.calc == nil,
          "\(String(describing: last.map { "\($0.what) \($0.state) \($0.holes) \($0.loading)" }))")
}
