// The hosting core's stage 3, end to end off screen: the behaviour scenarios of docs/HOSTING-CORE.md, played by the
// stand-in world (behaviour-world.swift's BehaviourWorld over FakeHostWorld, with the real Mac's pacing of full screen,
// `staged`), hosted by the engine through its public API on the route from macOS 27 (the single full-screen Space's
// group, the Dock's add-tile, ordinary windows placed by process placement: behaviour-world.swift's `joinGroup`), the
// shell's poll every 250 ms. Part of tests.swift's run (`hostBehaviourTests`).
//
// The scenarios aren't stated here: they're the real-screen suite's own list, defined once for both worlds
// (tools/screen-tests/apps/Chameleon/BehaviourScenarios.swift `behaviourScenarios`, compiled in by
// tools/app-tests/run.sh). Each is played step by step (its switches, hosted, the desired state, its own steps, held or
// its item closed, its item removed) and judged by the same rule the suite judges by (`BehaviourRule.judge`), over what
// this world reads; what only this world reads (what the engine let in front of Margin's window, Mission Control
// listing Margin's Space only, the screen not frozen) is added, as BehaviourScenarios.swift lists. A scenario the stand-in
// can't play is marked there, `screenOnly`, with its reason, and said here. Below them: the engine's own mechanism read
// for some scenarios (`engineChecks`, by name), and variants only this world plays (world knobs no Chameleon switch has).
//
// Which of these failed on the engine before the reconciler (the stage-2 tree with these files): DECISIONS.md's entry
// for stage 3 says how it was checked and which.
import AppKit
import Foundation

func hostBehaviourTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-behaviour-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let placement = HostPlacement(page: page, area: FakeHostWorld.display)
    let chameleon = chameleonBundle(3), plain = chameleonBundle(plainCopy)
    let margin = FakeHostWorld.marginSpace
    let checksBefore = passed + failures
    var made = 0

    final class Run {
        let w: FakeHostWorld
        let b: BehaviourWorld
        let e: HostEngine
        var lines: [String] = []
        var letInFront: Int?
        var events: [HostEvent] = []
        init(w: FakeHostWorld, b: BehaviourWorld, e: HostEngine) { self.w = w; self.b = b; self.e = e }
    }
    func make(_ bundle: String, _ raw: [String: String], group: Bool = true, _ configure: (FakeHostWorld) -> Void = { _ in }) -> Run {
        made += 1
        let w = FakeHostWorld()
        w.launchInCurrent = true // (an app started with no Dock icon opens its windows in the current Space: Margin's)
        w.staged = true // (full screen as the real Mac paces it: the early path)
        w.autoOnScreen = true // (the on-screen list: the current Space's windows)
        let b = BehaviourWorld(w)
        b.add(bundle, raw)
        if bundle != plain { b.add(plain, [:]) }
        configure(w)
        let e = HostEngine(system: w, marker: folder.appendingPathComponent("\(made)/\(HostMarker.fileName)"), pid: 1, observation: FakeObservation(w))
        e.observer.schedule = { _, run in run() }
        if group {
            joinGroup(w, e)
            // (A member's window its app closed: on macOS 27.3 the placeholder left in its tile is the window server's,
            // never its app's window (decisions/2026-12-18-placeholder-tiles.md); the stand-in's own placeholder is its
            // app's, as the tiles route saw it: its tile goes instead.)
            w.closeLeavesPlaceholder = false
        }
        let r = Run(w: w, b: b, e: e)
        e.others = { r.letInFront = $0 }
        e.onEvent = { r.events.append($0) }
        return r
    }
    var keep: [Run] = [] // (the world holds its behaviours weakly)
    func open(_ r: Run, _ bundle: String) -> HostResult? {
        hostRun { await r.e.open(app: .app(bundle), in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: margin) }
    }
    func show(_ r: Run, _ bundle: String) -> HostResult? { hostRun { await r.e.show(HostTarget.app(bundle).id) } }
    // The shell's poll every 250 ms for `seconds`, the stand-in's clock and behaviours moved with it, what the poll asked
    // of the engine's queue run to its end after each (no operation of the test's own in between: the look for other
    // windows tells a window that came with an operation from one the person opened).
    func run(_ r: Run, _ seconds: Double, each: () -> Void = {}) {
        var t = 0.0
        while t < seconds - 1e-9 {
            r.w.clock += 0.25
            r.w.advance()
            r.b.tick()
            r.e.poll()
            let until = Date().addingTimeInterval(5)
            var calm = 0
            while calm < 5, Date() < until {
                RunLoop.main.run(until: Date().addingTimeInterval(0.001))
                calm = r.e.busy ? 0 : calm + 1
            }
            each()
            t += 0.25
        }
    }
    // What this world reads of the app, for the shared rule: its windows (FakeHostWorld's), where they are, the person's
    // (BehaviourWorld's `kept`), a full-screen window's own toolbar (known to the world). Running: its process, whatever
    // NSWorkspace says (an app that attempted termination runs on). A user Space: any window not parked (Margin's Space
    // too: BehaviourScenarios.swift's differences).
    func facts(_ r: Run, _ bundle: String) -> BehaviourFacts {
        let w = r.w
        var f = BehaviourFacts(running: false, page: page, marginSpace: margin, stripWidth: FakeHostWorld.display.width, windows: [])
        guard let pid = w.apps.values.first(where: { $0.bundle == bundle })?.pid, w.processRuns(pid: pid) else { return f }
        f.running = true
        f.windows = (w.apps[pid]?.windows ?? []).sorted().map { n in
            BehaviourWindow(n: n, frame: w.bounds(window: n) ?? .zero, onScreen: w.shows(n), spaces: w.spaces(window: n) ?? [],
                            inUserSpace: w.wins[n].map { $0.priv == nil && !$0.spaces.isEmpty } ?? false, kept: r.b.kept.contains(n),
                            minimized: w.minimized.contains(n), ownToolbar: w.toolbarHost(n) != nil || w.stripHost(n) != nil)
        }
        return f
    }
    // The desired state: the shared rule, and what only this world reads (BehaviourScenarios.swift's differences).
    func desired(_ r: Run, _ bundle: String, _ o: BehaviourOutcome = BehaviourOutcome()) -> (ok: Bool, why: String) {
        let f = facts(r, bundle)
        let j = BehaviourRule.judge(f, o)
        guard j.running else { return (false, "not running") }
        let w = r.w
        var problems: [String] = []
        if j.mains.count != 1 { problems.append("\(j.mains.count) main windows \(o.framed ? "inside" : "at") the page area (\(f.windows.map { "\($0.n) \(Int($0.frame.minX)),\(Int($0.frame.minY)) \(Int($0.frame.width))×\(Int($0.frame.height)) \($0.onScreen ? "on" : "off") \(w.wins[$0.n].map { $0.priv != nil ? "parked" : "\($0.spaces)" } ?? "?")" }))") }
        if !j.leftovers.isEmpty { problems.append("leftovers in user Spaces \(j.leftovers.map(\.n))") }
        // (A full-screen window's own toolbar resting above its frame, behind Margin's panel, out of the page area: known to
        // the world, `ownToolbar`; the stand-in's page is wider than 0.8 of the display, so its place can't tell it.)
        if !j.strips.isEmpty { problems.append("strips on screen \(j.strips.map(\.n))") }
        // This world's own reads: what the engine let in front of Margin's window (only the person's window beside it, and
        // never over the sidebar), Mission Control listing Margin's Space only, the screen not frozen.
        if let n = r.letInFront {
            let side = CGRect(x: FakeHostWorld.display.minX, y: FakeHostWorld.display.minY, width: page.minX - FakeHostWorld.display.minX, height: FakeHostWorld.display.height)
            let i = (w.bounds(window: n) ?? .zero).intersection(side)
            if !r.b.kept.contains(n) || (!i.isNull && i.width > 8 && i.height > 8) { problems.append("\(n) let in front of Margin's window") }
        }
        // Full-screen Spaces: Margin's, the person's, and a direct guest's own return Space (owned by its app) when it
        // came from one; nothing else, even for the parked copy (a guest the Dock admitted fresh has none).
        let homes = r.e.hosts.values.filter { $0.direct != nil }.compactMap(\.directHome)
        let strays = Set(w.tiles.keys).subtracting(w.theirSpaces).subtracting(homes).subtracting([margin])
        let unowned = r.e.hosts.values.filter { h in h.direct != nil && h.directHome.map { w.owner[$0] != h.pid } == true }
        if !strays.isEmpty || !unowned.isEmpty {
            problems.append("unexpected full-screen Spaces \(w.tiles.keys.sorted()), guest homes \(homes)")
        }
        if w.frozen { problems.append("the screen frozen") }
        return (problems.isEmpty, problems.isEmpty ? "main \(j.mains[0].n)" : problems.joined(separator: "; "))
    }
    // The desired state at every poll for `seconds` (`except`: reads to leave out, the moment after an app's own change).
    func held(_ r: Run, _ bundle: String, _ seconds: Double, _ o: BehaviourOutcome = BehaviourOutcome(), except: (Run) -> Bool = { _ in false }) -> (ok: Bool, why: String) {
        var reads = 0, good = 0
        var first: String?
        run(r, seconds) {
            guard !except(r) else { return }
            reads += 1
            let d = desired(r, bundle, o)
            if d.ok { good += 1 } else if first == nil { first = String(format: "%.2f: ", r.w.clock) + d.why }
        }
        return (good == reads && reads > 0, "\(good) of \(reads) reads\(first.map { "; first miss \($0)" } ?? "")")
    }
    func listen(_ r: Run) -> () -> Void {
        let echo = Diagnostics.echo
        Diagnostics.echo = { r.lines.append($0); echo?($0) }
        return { Diagnostics.echo = echo }
    }
    func said(_ r: Run, _ what: String) -> Int { r.lines.filter { $0.contains(what) }.count }
    func finish(_ r: Run) {
        hostRun { await r.e.quitAll() }
        r.w.clock += 1
        r.w.advance()
    }
    let shown = { (r: HostResult?) -> Bool in if case .shown? = r { return true }; return false }

    // ---- the shared scenarios (BehaviourScenarios.swift), each played step by step through BehaviourWorld ----
    // The stand-in's own bound on a scenario's `settles`: polled exactly, an app's change is adopted within two polls
    // (tighter than the scenario's, which allows for the real screen's 0.5 s reads and its log's latency).
    let standInSettle = 0.55
    // Window-mode scenarios the outcome wants only inside the page area (AppKit keeps the window under the menu bar's band
    // on screen): the stand-in has no band, so it also wants them at the page area, held 5 s more.
    let atPageInStandIn: Set<String> = ["replacesWindow-every", "noFullScreen"]
    // An app's own change the engine can only answer at its next poll: the stand-in reads at every poll, right after the
    // app's change in it, so a hold leaves out that one read (the line BehaviourWorld says for it, within the same poll).
    // ordersOut-after: its window ordered out while shown, brought back once two reads have seen it off screen and the
    // rungs have run (activate's wait, then its reopen): the reads until then, within a second of the change, left out
    // (the real screen's 0.5 s reads land on that moment only by chance; its expect reads again once Margin's correction
    // is over).
    let samePollChange: [String: String] = ["ordersOut-after": "ordered out"]
    let changeSettles = 1.0
    // The engine's own mechanism, read for some scenarios after their end (Margin's log lines, the world's calls): how it
    // got there, which only this world can read. Each names a shared scenario (checked).
    struct Played { let r: Run; let bundle: String; let pid: pid_t; let id: HostID }
    let engineChecks: [String: (Played) -> (String, Bool, String)] = [
        "restore-display": { p in
            let w = p.r.w
            return ("the document crossed displays and the other app stayed put",
                    said(p.r, "positioned launch window") == 1 && w.tiles[701] == [702] &&
                    w.tileWindow[702] == 703 && w.otherCurrent == 701, "\(w.calls)")
        },
        "windowless": { p in ("its app left running, its item closed once (the engine's close its item), never a reopen", p.r.w.processRuns(pid: p.pid) && said(p.r, "→ close its item") == 1 && said(p.r, "→ reopen") == 0,
                              "\(p.r.events) \(p.r.lines.filter { $0.contains("→") || $0.contains("gone") })") },
        "ordersOut-untilActive": { p in ("its window ordered in only once its app is active: made the front app as its launch's window is awaited, found, hosted, no rung of bring forward needed",
                                         p.r.b.said.contains { $0.contains("activated: ") && $0.contains(" ordered in") } && said(p.r, "→ bring forward") == 0,
                                         "\(p.r.lines.filter { $0.contains("bring forward") || $0.contains("failed") || $0.contains("launch") }) \(p.r.b.said)") },
        "ordersOut-after": { p in ("ordered out by its app while shown (in Margin's Space, off screen; its app the front app): its app's reopen ordering it in again, on screen", said(p.r, "on screen 0 ms after reopen") == 1,
                                   "\(p.r.lines.filter { $0.contains("→") || $0.contains("after activate") || $0.contains("after reopen") || $0.contains("placed again") } + p.r.b.said.filter { $0.contains("ordered") })") },
        "replacesWindow-every": { p in ("each new window adopted in place of the old one (\(said(p.r, "adopted in place of")) times), still hosted", said(p.r, "adopted in place of") >= 3 && p.r.e.isHosted(p.id),
                                        "\(p.r.lines.filter { $0.contains("adopt") || $0.contains("→") }.suffix(6))") },
        // (On macOS 27 its full-screen strip is its window's own toolbar window, at its tile's top band, in its Space: left
        // with it, never parked, the loop guard never asked: decisions/2026-12-18-route27-windows.md.)
        "strip": { p in ("its full-screen strip left with its window as its own toolbar: never parked, never moved to window mode",
                         said(p.r, "→ park strip") == 0 && said(p.r, "within 5 s") == 0 && p.r.e.mode(of: p.id) == .fullScreen,
                         "\(p.r.lines.filter { $0.contains("strip") || $0.contains("within 5 s") })") },
        // (Its second restored window, its twin: minimized, as Margin takes a leftover out of sight on macOS 27.)
        "restore-normal": { p in ("its second restored window minimized once, out of sight", said(p.r, "→ park leftover") == 1 && said(p.r, "minimized (out of sight") == 1,
                                  "\(p.r.lines.filter { $0.contains("leftover") || $0.contains("minimized") })") },
        "replacesWindow-twin": { p in ("its twin minimized once, out of sight", said(p.r, "→ park leftover") == 1 && said(p.r, "minimized (out of sight") == 1,
                                       "\(p.r.lines.filter { $0.contains("leftover") || $0.contains("minimized") })") },
        "attached-strip": { p in
            let lines = p.r.lines.filter { $0.contains("strip") }
            return ("its attached toolbar moved only with its window", lines.contains { $0.contains("×32") }
                    && said(p.r, "→ park strip") == 0 && said(p.r, "out of Margin's Space") == 0, "\(lines.prefix(6))")
        },
        "noFullScreen": { p in ("window mode, its app made the front app (AXFrontmost) as it's shown, no rung of bring forward needed", p.r.e.mode(of: p.id) == .window && said(p.r, "→ bring forward") == 0 && p.r.w.calls.contains("frontmost \(p.pid)"),
                                "\(p.r.lines.filter { $0.contains("→") || $0.contains("screen") })") },
        "fixedSize": { p in ("window mode, its app made the front app (AXFrontmost) as it's shown, no rung of bring forward needed", p.r.e.mode(of: p.id) == .window && said(p.r, "→ bring forward") == 0 && p.r.w.calls.contains("frontmost \(p.pid)"),
                             "\(p.r.lines.filter { $0.contains("→") || $0.contains("screen") })") },
    ]
    // Scenarios the route from macOS 27 declines by design: an app that restores its windows in full screen as it launches,
    // more than its one window (HostEngine's `tryDirect`: a restored launch is admitted only with one verified window), is
    // never placed: its open fails, said, its restored full-screen windows left in their own Spaces.
    let declined: Set<String> = ["restore-both", "restore-code"]
    // Scenarios the route from macOS 27 doesn't reach the desired state in yet, said, not played (each with its reason):
    // what's expected of it stays the shared scenario's. None since decisions/2026-12-18-route27-windows.md.
    let routeGaps: [String: String] = [:]
    let names = behaviourScenarios.map(\.name)
    check("behaviour scenarios: \(names.count), each name once, every engine check and stand-in exception naming one of them",
          Set(names).count == names.count && Set(engineChecks.keys).isSubset(of: names) && atPageInStandIn.isSubset(of: names)
          && Set(samePollChange.keys).isSubset(of: names) && declined.isSubset(of: names) && Set(routeGaps.keys).isSubset(of: names), "\(names)")
    var played = 0
    var screenOnly: [String] = []
    for s in behaviourScenarios {
        if case .screenOnly(let why) = s.standIn {
            screenOnly.append(s.name)
            check("behaviour \(s.name): screen only, its reason said", !why.isEmpty)
            print("  (behaviour \(s.name): screen only: \(why))")
            continue
        }
        if let why = routeGaps[s.name] {
            print("  (behaviour \(s.name): not reached on the route from macOS 27 yet: \(why))")
            continue
        }
        played += 1
        let bundle = chameleonBundle(s.copy)
        let id = HostTarget.app(bundle).id
        // (The real Mac's window mode, 2026-11-17: a window that can't go full screen stays off screen in Margin's Space
        // until its app is made the front app (AXFrontmost): the world as it is, for every scenario.)
        let r = make(bundle, s.switches, group: !s.parsed.otherDisplay) {
            $0.windowedHiddenInFullScreen = true
            $0.frontShows = true
            if s.parsed.strip == .clipped { $0.tilesOn = true }
        }
        if s.parsed.otherDisplay {
            r.e.options.directTiles = true
            r.w.staged = false
            r.w.tilesOn = true
        }
        keep.append(r)
        let done = listen(r)
        let label = "behaviour \(s.name) (\(s.parsed.on.joined(separator: " ")))"
        let settle = s.outcome.settles
        let change = samePollChange[s.name]
        let except: (Run) -> Bool = { r in
            (settle.flatMap { st in r.b.lastSaid(bundle, st.line).map { r.w.clock - $0 < min(st.seconds, standInSettle) } } ?? false)
                || (change.flatMap { line in r.b.lastSaid(bundle, line).map { r.w.clock - $0 < changeSettles } } ?? false)
        }
        var pid: pid_t = 0
        var callsAtShow = 0
        _ = open(r, plain) // (the plain copy first: what a park shows instead)
        steps: for step in s.steps {
            switch step {
            case .setSwitches, .prime: break // (set as the world was made: BehaviourWorld plays a primed restore from the switch itself)
            case .host where declined.contains(s.name):
                let result = open(r, bundle)
                run(r, 1)
                pid = r.w.running(bundleId: bundle).first?.pid ?? 0
                let full = (r.w.apps[pid]?.windows ?? []).filter { r.w.wins[$0]?.fullScreen == true }
                let own = full.allSatisfy { n in r.w.spaces(window: n).map { $0.count == 1 && $0 != [margin] && r.w.owner[$0[0]] == pid } ?? false }
                check("\(label): declined (more than its one window restored as it launched): its open failed, said; nothing of it hosted, its restored full-screen windows left in their own Spaces",
                      result == .failed(.windowMode, "Could not safely place this app in Margin. Its other windows were left alone.") && !r.e.isHosted(id)
                      && !full.isEmpty && own && r.events.contains { if case .failed(id, .windowMode, _) = $0 { return true }; return false },
                      "\(String(describing: result)) \(full.map { "\($0) \(r.w.spaces(window: $0) ?? [])" }) \(r.lines.filter { $0.contains(bundle) }.suffix(4))")
                done()
                finish(r)
                break steps
            case .host:
                let result = open(r, bundle)
                run(r, 1)
                pid = r.w.running(bundleId: bundle).first?.pid ?? 0
                callsAtShow = r.w.calls.count
                check("\(label): hosted, the engine says it's shown", shown(result), "\(String(describing: result)) \(r.lines.filter { $0.contains("→") })")
            case .switchesRead:
                check("\(label): its switches read, none refused", s.parsed.errors.isEmpty && !s.parsed.on.isEmpty && r.b.switches[bundle] == s.parsed, "\(s.parsed.errors)")
            case .restored(let count):
                check("\(label): it restored exactly \(count) window(s)", r.b.said.contains { $0.hasPrefix(bundle + " ") && $0.contains(" restored \(count) ") }, "\(r.b.said)")
            case .expectDocument:
                let d = desired(r, bundle)
                check("\(label): the document fills the page immediately", d.ok && r.b.replacedAt[pid] != nil && r.e.mode(of: id) == .fullScreen, d.why)
            case .expectDesired:
                let d = desired(r, bundle, s.outcome)
                check("\(label): the desired state: \(d.why)", d.ok)
            case .showPlain:
                _ = show(r, plain)
            case .wait(let secs, _):
                run(r, secs)
            case .expectRunning:
                let running = r.w.running(bundleId: bundle).first.map { r.w.processRuns(pid: $0.pid) } ?? r.w.apps.values.contains { $0.bundle == bundle }
                check("\(label): still running, still hosted", running && r.e.isHosted(id))
            case .showAgain(let maxMs):
                let t0 = r.w.clock
                let back = show(r, bundle)
                let took = r.w.clock - t0
                check("\(label): shown again by a switch (\(Int(took * 1000)) ms\(maxMs.map { ", \($0) ms or less" } ?? ""))", shown(back) && maxMs.map { took * 1000 <= Double($0) } != false, "\(String(describing: back))")
            case .askExtraWindow:
                check("\(label): its extra window asked of it, made", r.b.openExtra(bundle: bundle) != nil)
            case .holdDesired(let secs):
                let last = s.then.contains(.expectDocument) ? BehaviourOutcome() : s.outcome
                let h = held(r, bundle, secs, last, except: except)
                check("\(label): held \(Int(secs)) s: \(h.why)", h.ok)
            case .expectItemClosed:
                let onScreen = r.b.inUserSpaces(pid).filter { r.w.shows($0) }
                let reopened = r.w.calls.dropFirst(callsAtShow).contains("reopen \(pid)")
                check("\(label): its window closed by its app and no other came: its item closed (the engine's windowClosed), nothing of it shown, nothing reopened",
                      r.events.contains(.windowClosed(id)) && !r.e.isHosted(id) && r.e.shown == nil && onScreen.isEmpty && !reopened,
                      "\(r.events) \(onScreen) \(r.lines.filter { $0.contains("→") || $0.contains("gone") })")
            case .forget:
                if atPageInStandIn.contains(s.name) {
                    var at = s.outcome
                    at.framed = false
                    let h = held(r, bundle, 5, at, except: except)
                    check("\(label): at the page area (the stand-in has no menu bar's band), held 5 s: \(h.why)", h.ok)
                }
                done()
                if let c = engineChecks[s.name] {
                    let (what, ok, detail) = c(Played(r: r, bundle: bundle, pid: pid, id: id))
                    check("\(label): \(what)", ok, detail)
                }
                // (Restored by AppKit, its windows kept at quit: never closed by Margin, its app asked to quit with them.)
                if let rs = s.parsed.restore, rs.via == .system {
                    let mine = r.w.apps[pid]?.windows ?? []
                    r.w.calls = []
                    finish(r)
                    check("\(label): its restored windows never closed by Margin (its app keeps its windows at quit), its app asked to quit; nothing left",
                          mine.count == rs.count && !mine.contains { r.w.calls.contains("close \($0)") } && r.w.apps[pid] == nil && r.w.listsMarginOnly,
                          "\(mine) \(r.w.calls)")
                } else {
                    finish(r)
                    if s.parsed.otherDisplay {
                        check("\(label): both displays restored on quit", r.w.listsMarginOnly &&
                              r.w.otherCurrent == 701 && r.w.frameAtQuit[bundle] == FakeHostWorld.remoteFrame, "\(r.w.calls)")
                    }
                }
            }
        }
    }
    print("  (behaviour scenarios: \(played) of \(behaviourScenarios.count) played off screen\(screenOnly.isEmpty ? "" : ", screen only: \(screenOnly.joined(separator: ", "))"))")

    // ---- variants only this world plays: world knobs no Chameleon switch has, or a real-screen story replayed ----
    // Chameleon 1 shown plain first (what a park shows instead), then Chameleon 3 with the switches.
    func scenario(_ raw: [String: String], group: Bool = true, _ configure: (FakeHostWorld) -> Void = { _ in }) -> (Run, HostResult?) {
        let r = make(chameleon, raw, group: group, configure)
        keep.append(r)
        let done = listen(r)
        _ = open(r, plain)
        let result = open(r, chameleon)
        run(r, 1)
        done()
        return (r, result)
    }
    // (Two windows restored in full screen by AppKit, kept at quit (the screen suite's restore-code asks them of its app):
    // declined as restore-code is, its windows left where AppKit restored them, never closed or moved by Margin.)
    do {
        let (r, result) = scenario(["restore": "2:fullscreen"])
        let name = "restore 2:fullscreen"
        let id = HostTarget.app(chameleon).id
        let pid = r.w.running(bundleId: chameleon).first?.pid ?? 0
        let mine = r.w.apps[pid]?.windows ?? []
        let own = mine.allSatisfy { n in r.w.wins[n]?.fullScreen == true && r.w.spaces(window: n).map { $0.count == 1 && $0 != [margin] && r.w.owner[$0[0]] == pid } ?? false }
        check("behaviour \(name): declined (two windows restored in full screen as it launched): its open failed, nothing of it hosted, both left in their own Spaces, nothing of them moved or closed",
              result == .failed(.windowMode, "Could not safely place this app in Margin. Its other windows were left alone.") && !r.e.isHosted(id) && mine.count == 2 && own
              && !r.w.calls.contains { c in mine.contains { c == "close \($0)" || c.hasPrefix("move \($0) ") || c.hasPrefix("frame \($0) ") } },
              "\(String(describing: result)) \(mine.map { "\($0) \(r.w.spaces(window: $0) ?? [])" }) \(r.w.calls)")
        finish(r)
    }

    // The launcher's fixed welcome window goes away while a document is loading. Its main
    // window needs its own placement immediately, without another sidebar selection.
    for delay in [0.0, 1.5] {
        let (r, _) = scenario(["windowless": "YES", "noFullScreen": "YES", "fixedSize": "480x632"])
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        let old = r.e.hosts[id]?.window ?? 0
        let pid = r.w.wins[old]?.pid ?? 0
        r.w.closeWindow(old)
        run(r, delay)
        let n = r.w.nextWindow
        r.w.nextWindow += 1
        r.w.notFullScreen.remove(chameleon)
        r.w.fixedSize[chameleon] = nil
        r.w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [margin], frame: FakeHostWorld.defaultFrame)
        r.w.apps[pid]?.windows.append(n)
        r.w.main[pid] = n
        r.w.calls = []
        run(r, 3)
        done()
        let h = r.e.hosts[id]
        check("host: fixed chooser replaced after \(delay)s: the project admitted into the single Space once (the Dock's add-tile, no full-screen ask) on the same row",
              h?.window == n && h?.mode == .fullScreen && h?.direct != nil && h?.phase == .shown && h?.retryFullScreen == false
              && r.w.calls.filter { $0.hasPrefix("dockTile \(n) ") }.count == 1 && !r.w.calls.contains("fullScreen true \(n)") && !r.events.contains(.windowClosed(id)),
              "\(r.lines.suffix(12)) \(r.w.calls.suffix(15))")
        finish(r)
    }

    // A project can be the only new main but in no Space while the old window
    // is still listed. Activating or reopening the chooser here loses the project.
    // (On this route nothing moves a window in no Space into one: the row handed to it, kept, out of sight until its app
    // orders it in, then shown by the next pick.)
    do {
        let (r, _) = scenario(["windowless": "YES", "noFullScreen": "YES", "fixedSize": "480x632"])
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        let old = r.e.hosts[id]?.window ?? 0
        let pid = r.w.wins[old]?.pid ?? 0
        r.w.calls = []
        r.w.openFromOutside(pid)
        r.w.orderedOut.insert(old)
        run(r, 1)
        r.w.closedWins.insert(old)
        r.w.onDestroyed?(pid, old)
        let n = r.w.nextWindow
        r.w.nextWindow += 1
        r.w.notFullScreen.remove(chameleon)
        r.w.fixedSize[chameleon] = nil
        r.w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [], frame: FakeHostWorld.defaultFrame)
        r.w.apps[pid]?.windows.append(n)
        r.w.main[pid] = n
        run(r, 4)
        let h = r.e.hosts[id]
        check("host: ordered-out chooser hands its row to the unplaced new main, with no reopen or restart, its item kept",
              h?.window == n && h?.pid == pid && r.e.isHosted(id)
              && !r.w.calls.contains(where: { $0.hasPrefix("reopen ") || $0.hasPrefix("terminate ") })
              && !r.events.contains(.windowClosed(id)),
              "\(r.lines.suffix(12)) \(r.w.calls.suffix(15))")
        r.w.wins[n]?.spaces = [r.w.current] // (its app orders it in)
        let back = show(r, chameleon)
        run(r, 1)
        done()
        check("host: …ordered in by its app, the next pick shows it in Margin's Space, still no reopen or restart",
              shown(back) && r.e.hosts[id]?.window == n && r.e.hosts[id]?.phase == .shown && r.w.spaces(window: n) == [margin]
              && !r.w.calls.contains(where: { $0.hasPrefix("reopen ") || $0.hasPrefix("terminate ") }),
              "\(String(describing: back)) \(r.lines.suffix(8)) \(r.w.calls.suffix(10))")
        finish(r)
    }

    // ---- the person's ⌘W on a member of the single Space (Chameleon 1 plain): its item closed after the grace, not before ----
    do {
        let (r, _) = scenario(["windowless": "YES"]) // (an app that runs on with no window: its last one closed doesn't quit it)
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        let n = r.e.hosts[id]?.window ?? 0
        r.w.closeWindow(n)
        run(r, 0.75)
        let during = r.e.isHosted(id) && !r.events.contains(.windowClosed(id))
        run(r, 1.5)
        done()
        check("host: a window the person closes (⌘W) in a full-screen member: its item kept for the grace (a replacement would be adopted), then closed, nothing reopened",
              during && r.events.contains(.windowClosed(id)) && !r.e.isHosted(id) && said(r, "→ reopen") == 0, "\(during) \(r.events) \(r.lines.filter { $0.contains("→") })")
        finish(r)
    }

    // ---- a full-screen window's own toolbar window resting above its frame (Safari, the real-apps run of 2026-11-17 19:17:
    // its toolbar window 74772 at the page's width above 74770, in the same Space, moved by the window server with it;
    // parked as a strip, it took the hosted window out of Margin's Space each time, brought back, parked again, until
    // the show was given up): the app's own, never parked, moved or reordered; the window held through a switch ----
    do {
        let (r, result) = scenario([:]) { $0.toolbarAbove = [chameleon] }
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        let hosted = r.e.hosts[id]?.window ?? 0
        let toolbar = r.w.toolbarOf[hosted] ?? 0
        let h1 = held(r, chameleon, 5)
        let away = show(r, plain)
        run(r, 1)
        // (Parked, a member of the single Space stays where it is, under Margin's page: its toolbar with it.)
        let parkedTogether = r.e.hosts[id]?.phase == .parked && r.w.spaces(window: hosted) == [margin] && r.w.spaces(window: toolbar) == [margin]
        let back = show(r, chameleon)
        let h2 = held(r, chameleon, 5)
        done()
        let moved = r.w.calls.filter { $0.hasPrefix("move \(toolbar) ") }
        check("behaviour toolbar above its frame: its own toolbar window (same Space, at its top edge) left alone: never parked, moved or reordered by Margin, the window at the page area held 5 s: \(h1.why)",
              shown(result) && toolbar != 0 && h1.ok && said(r, "→ park strip") == 0 && moved.isEmpty && r.w.spaces(window: toolbar) == [margin],
              "toolbar \(toolbar) \(String(describing: r.w.bounds(window: toolbar))) moves \(moved) \(r.lines.filter { $0.contains("→") || $0.contains("out of Margin's Space") })")
        check("behaviour toolbar above its frame: through a switch away and back (parked with its window, in again with it), held 5 s: \(h2.why)",
              shown(away) && shown(back) && parkedTogether && h2.ok && said(r, "→ park strip") == 0 && said(r, "out of Margin's Space") == 0, "\(r.lines.filter { $0.contains("→") || $0.contains("out of Margin's Space") })")
        finish(r)
    }

    // ---- a hosted app's other windows out of sight on macOS 27 (decisions/2026-12-18-route27-windows.md): a leftover
    // minimized and brought back as its row closes, one the person brings back from the Dock left to them, a stray strip
    // that can't be minimized left as it is after one try, the loop guard never asked ----
    do {
        let (r, result) = scenario([:])
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        let pid = r.w.running(bundleId: chameleon).first?.pid ?? 0
        // (A window of its own across the display's top in Margin's Space, borderless (no minimize button): not its
        // window's toolbar, not at its frame.)
        let stray = r.w.nextWindow
        r.w.nextWindow += 1
        var x = FakeHostWorld.Win(pid: pid, spaces: [margin], frame: FakeHostWorld.stripFrame)
        x.canFullScreen = false
        x.axRole = "AXWindow/AXUnknown"
        r.w.wins[stray] = x
        r.w.apps[pid]?.windows.append(stray)
        run(r, 6)
        done()
        check("behaviour stray strip: one that can't be minimized tried once and left as it is, said; never asked again, the loop guard never asked, its app still a member",
              shown(result) && said(r, "→ park strip \(stray)") == 1 && said(r, "its strip \(stray) not minimized") == 1 && said(r, "within 5 s") == 0
              && r.e.mode(of: id) == .fullScreen && r.e.isHosted(id) && r.w.wins[stray] != nil && !r.w.minimized.contains(stray),
              "\(r.lines.filter { $0.contains("strip") || $0.contains("within 5 s") })")
        finish(r)
    }
    do {
        let (r, result) = scenario(["restore": "2:normal:system"])
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        let pid = r.w.running(bundleId: chameleon).first?.pid ?? 0
        let hosted = r.e.hosts[id]?.window ?? 0
        let leftover = (r.w.apps[pid]?.windows ?? []).first { $0 != hosted && r.w.minimized.contains($0) } ?? 0
        let first = leftover != 0 && said(r, "its leftover \(leftover) minimized") == 1
        // (The person brings it back from the Dock: theirs from then on.)
        r.w.minimized.remove(leftover)
        r.w.wins[leftover]?.minimized = false
        run(r, 3)
        check("behaviour leftover: minimized once (out of sight); brought back from the Dock by the person: left as it is, said, never minimized again",
              shown(result) && first && said(r, "its window \(leftover) Margin minimized is back on screen") == 1 && said(r, "→ park leftover \(leftover)") == 1
              && !r.w.minimized.contains(leftover) && r.w.shows(leftover),
              "\(leftover) \(r.lines.filter { $0.contains("leftover") || $0.contains("minimized") })")
        done()
        finish(r)
    }
    // ---- a member whose app replaces its window, its tile left with the window server's placeholder (three tiles or
    // more on macOS 27.3): its membership ends there (the tile buried as a placeholder), the new window admitted in its
    // place each time, never moved to window mode ----
    do {
        let (r, result) = scenario(["replacesWindow": "every:4"]) { $0.closeLeavesPlaceholder = true }
        r.w.closeLeavesPlaceholder = true
        r.w.serverPlaceholders = true
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        run(r, 13)
        done()
        let h = held(r, chameleon, 2)
        check("behaviour replacesWindow every:4, its tile kept with the window server's placeholder: each new window adopted into the single Space in its old one's place, the old tile kept as a placeholder, never window mode: \(h.why)",
              shown(result) && said(r, "adopted in place of") >= 3 && said(r, "(a member of the single Space)") >= 3
              && said(r, "kept as a placeholder") >= 3 && said(r, "within 5 s") == 0 && r.e.mode(of: id) == .fullScreen && h.ok,
              "\(r.lines.filter { $0.contains("adopt") || $0.contains("placeholder") || $0.contains("within 5 s") })")
        finish(r)
    }
    for home in [false, true] {
        let (r, _) = scenario(["restore": "2:normal:system"])
        let done = listen(r)
        let id = HostTarget.app(chameleon).id
        let pid = r.w.running(bundleId: chameleon).first?.pid ?? 0
        let hosted = r.e.hosts[id]?.window ?? 0
        let leftover = (r.w.apps[pid]?.windows ?? []).first { $0 != hosted && r.w.minimized.contains($0) } ?? 0
        // (Home: its Desktop's by then, as a window-mode app's assignment back takes its windows; else still in Margin's
        // Space, where it'd come back over Margin's page.)
        if home { r.w.wins[leftover]?.spaces = [FakeHostWorld.desktop] }
        hostRun { await r.e.close(id) }
        done()
        check(home ? "behaviour leftover: its row closed: the leftover Margin minimized brought back on its Desktop"
                   : "behaviour leftover: its row closed: the leftover Margin minimized, still in Margin's Space, left in the Dock, said",
              leftover != 0 && (home ? r.w.calls.contains("restore \(leftover)") && said(r, "its window \(leftover) Margin minimized brought back") == 1
                                     : !r.w.calls.contains("restore \(leftover)") && said(r, "its window \(leftover) Margin minimized left in the Dock") == 1),
              "\(leftover) \(r.lines.filter { $0.contains("minimized") || $0.contains("closed") }) \(r.w.calls.filter { $0.hasPrefix("restore") })")
        finish(r)
    }

    // (An app that comes forward only on its own reopen, as the Phone's UIKit did: the activate rung, then the reopen rung.)
    do {
        let (raw, name, framed) = (["noFullScreen": "YES"], "noFullScreen", false)
        let (r, result) = scenario(raw) { $0.windowedHiddenInFullScreen = true; $0.reopenShows = true }
        let done = listen(r)
        run(r, 3)
        let d = desired(r, chameleon, BehaviourOutcome(framed: framed))
        done()
        check("behaviour \(name), shown only after its own reopen: brought forward (activated, then a Dock-icon click), on screen inside the page area: \(d.why)",
              shown(result) && d.ok && said(r, "→ bring forward (reopen)") == 1, "\(r.lines.filter { $0.contains("→") || $0.contains("screen") })")
        finish(r)
    }
    do {
        let (r, result) = scenario(["noFullScreen": "YES"]) { $0.windowedHiddenInFullScreen = true }
        let done = listen(r)
        run(r, 4)
        done()
        let id = HostTarget.app(chameleon).id
        let n = r.e.hosts[id]?.window ?? 0
        let pid = r.w.wins[n]?.pid ?? 0
        check("behaviour noFullScreen, never on screen in Margin's Space: the rungs tried once each, then the fallback within its budget: parked (its app hidden), nothing shown, the item kept, the show said failed; its window never moved",
              shown(result) && r.e.shown == nil && r.e.isHosted(id) && r.w.hidden.contains(pid) && !r.w.calls.contains { $0.hasPrefix("move \(n) ") } && r.events.contains(.unshown(id)) && r.events.contains { if case .failed(id, .windowMode, _) = $0 { return true }; return false }
              && r.lines.filter({ $0.contains("→ fallback") }).count == 1 && r.lines.filter({ $0.contains("→ bring forward") }).count == 2,
              "\(r.events) \(r.lines.filter { $0.contains("→") })")
        finish(r)
    }
    // ---- a switch's time: its window in and the one before out, said done then, its app brought in front after it, never
    // counted in it (Tirth, 2026-12-06: "show the next tab instantly"; the real screen: its app's answer 54-242 ms of every
    // app switch), the next operation after that activation. Ordinary windows (no group): a group's switch focuses its
    // member through the group, with no activation of its own. ----
    do {
        let (r, _) = scenario([:], group: false)
        let done = listen(r)
        r.w.activateLag = 0.08
        let t0 = r.w.clock, calls0 = r.w.calls.count
        let back = show(r, plain)
        let took = r.w.clock - t0
        let line = r.lines.last { $0.contains("host: app:\(plain) switched in") }
        let ms = line.flatMap { l in l.range(of: #"switched in (\d+) ms"#, options: .regularExpression).map { Int(l[$0].split(separator: " ")[2]) ?? 9999 } } ?? 9999
        let pid = r.w.running(bundleId: plain).first?.pid ?? 0
        check("host: a switch is said done once its window is in and the one before out, without its app's slow raise (\(ms) ms said, \(Int(took * 1000)) ms)",
              shown(back) && ms < 80 && took >= 0.08, "\(String(describing: line))")
        run(r, 0.5)
        let fronted = line?.contains("its app in front 80 ms after") ?? false
        check("host: … its app in front after it (asked once, said)", fronted && r.w.calls.dropFirst(calls0).filter { $0 == "frontmost \(pid)" }.count == 1 && r.w.front == pid,
              "\(r.lines.filter { $0.contains("in front") }) \(String(describing: r.w.front))")
        // The next operation waits for that activation: a switch back never has its app overtaken by the one before's.
        r.w.activateLag = 0.3
        _ = show(r, chameleon)
        let other = r.w.running(bundleId: chameleon).first?.pid ?? 0
        let mark = r.w.calls.count
        _ = show(r, plain)
        run(r, 0.5)
        done()
        let otherDone = r.w.activatedAt.last { $0.pid == other }?.at ?? Int.max
        let plainDone = r.w.activatedAt.last { $0.pid == pid }?.at ?? -1
        check("host: … a switch right after another: nothing of it done before the one before's activation is over, its own after (never overtaken)",
              otherDone <= mark && plainDone > mark && r.w.front == pid,
              "\(otherDone) \(mark) \(plainDone) \(r.w.activatedAt) \(String(describing: r.w.front))")
        finish(r)
    }
    print("  (host behaviour checks: \(passed + failures - checksBefore))")
}
