// The windowed engine (HostEngine.swift, HostSafari.swift) on the stand-in's world (fake-host-world.swift), part of
// tests.swift's run: an app opened, switched to and from, given up for another, of a size of its own; a page of Safari's;
// a split; a row closed; an app that quits; all of Margin hidden, and quit. The kit at the top is what every test of the
// engine is written with.
import AppKit
import Foundation
import MarginCore

// ---- the kit ----

// One Margin on a display of 1710×1107 with its page area at 290,74 1412×1025: the engine wired as the app wires it
// (`FakeMargin`), on a world of its own, with a Safari profile's copy. Everything is said by name: an app by its own
// ("Notes" is com.apple.Notes; any other is an app too, "Big" is test.Big), a page of Safari's as "page", "page#card",
// "page#pane1", "page Work" (its profile), "page Work#pane2". Each step runs on the world's clock to its end and a moment
// more, as a person takes, before it returns.
final class HostRig {
    static let page = CGRect(x: 290, y: 74, width: 1412, height: 1025)
    let world = FakeHostWorld(), engine: HostEngine, margin: FakeMargin, copy: FakeSafariCopy
    var placement = HostPlacement(page: HostRig.page, area: CGRect(x: 0, y: 34, width: 1710, height: 1073), display: FakeHostWorld.screen)
    private(set) var loading: [String] = [] // whose loader is up, "" as it goes
    private(set) var said: [String] = [] // the engine's own log
    var picksForward = true // an app brought forward from outside has its row picked, as the session does
    var pageLeft = true // the page is still the empty one a row left as its app's window went (the session's to say)

    // `desktop`: Margin on a Desktop of its own (else on the person's). `publicOnly`: macOS's public calls alone (no app in
    // front without its windows, no app on every Desktop). `toolbars`: Safari as the person has it, not started without them.
    init(desktop: Bool = true, publicOnly: Bool = false, stageManager: Bool = false, toolbars: Bool = false, marker: URL? = nil) {
        (world.frontsAtOnce, world.marksStages, world.stageManager) = (!publicOnly, !publicOnly, stageManager)
        engine = HostEngine(system: world, marker: marker, pid: FakeHostWorld.own, observation: world)
        copy = FakeSafariCopy(world)
        margin = FakeMargin(world, engine, desktop: desktop)
        copy.wire(engine)
        if !toolbars { engine.options.safariBareArguments = { (FakeHostWorld.bareSafari, "a test's") } }
        engine.loading = { [weak self] id in if let self { loading.append(id.map(name) ?? "") } }
        engine.comesBack = { [weak self] bundle, late in
            guard let self, !late || pageLeft else { return false }
            pick(FakeHostWorld.name(bundle))
            return true
        }
        let tells = engine.onEvent
        engine.onEvent = { [weak self] e in tells?(e); if case .broughtForward(let id) = e, let self, picksForward { pick(name(id)) } }
        Diagnostics.echo = { [weak self] in self?.said.append($0) }
        if ProcessInfo.processInfo.environment["MARGIN_RIG_PRINTS"] != nil { prints() }
    }

    // ---- names ----
    func bundle(_ name: String) -> String {
        if let known = world.installed.first(where: { FakeHostWorld.name($0) == name }) { return known }
        world.installed.insert("test.\(name)")
        return "test.\(name)"
    }
    func target(_ name: String) -> HostTarget {
        guard name.hasPrefix("page") else { return .app(bundle(name)) }
        let parts = name.dropFirst(4).split(separator: "#", omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespaces) }
        let role = parts.count < 2 ? SafariRole.main : parts[1] == "card" ? .card : .pane(Int(parts[1].dropFirst(4)) ?? 1)
        return .safariWindow(parts[0].isEmpty ? nil : parts[0], role)
    }
    func id(_ name: String) -> HostID { target(name).id }
    func name(_ id: HostID) -> String {
        if id.raw.hasPrefix("app:") { return FakeHostWorld.name(String(id.raw.dropFirst(4))) }
        guard case .safariWindow(let profile, let role)? = engine.hosts[id]?.target ?? named[id] else { return id.raw }
        return "page" + (profile.map { " \($0)" } ?? "") + (role == .main ? "" : role == .card ? "#card" : "#pane\(id.raw.last!)")
    }
    private var named: [HostID: HostTarget] = [:] // the pages asked for (one closed has a name still)

    // ---- what the session asks for, as it does ----

    @discardableResult func run<T>(_ body: @escaping () async -> T) -> T? { hostRun(body) }
    func pass(_ seconds: Double) { let world = world; hostRun { await world.pass(seconds) } }
    static let moment = 0.1

    // A row picked, not waited for: the newest pick alone is wanted still. `pass` lets it go on; `result` is there once it's over.
    final class Pick { fileprivate(set) var result: HostResult? }
    private var newest = 0
    @discardableResult func pick(_ name: String, takeOutside: Bool = false) -> Pick {
        newest += 1
        let mine = newest, p = Pick(), target = target(name)
        named[target.id] = target
        Task { p.result = await engine.open(app: target, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: world.current, takeOutside: takeOutside, wanted: { self.newest == mine }) }
        return p
    }
    @discardableResult func open(_ name: String, takeOutside: Bool = false) -> HostResult { ends(pick(name, takeOutside: takeOutside)) }
    @discardableResult func ends(_ p: Pick) -> HostResult {
        let world = world
        hostRun { while p.result == nil { await world.sleep(0.004) }; await world.sleep(Self.moment) }
        return p.result ?? .failed(.window, "never ended")
    }
    // Side by side with 8 pt between (`panes`), the first or `focused` with the keys.
    func panes(_ count: Int) -> [CGRect] {
        let p = placement.page, width = ((p.width - 8 * CGFloat(count - 1)) / CGFloat(count)).rounded(.down)
        return (0..<count).map { CGRect(x: p.minX + CGFloat($0) * (width + 8), y: p.minY, width: width, height: p.height) }
    }
    @discardableResult func split(_ names: [String], focused: String? = nil) -> [String: HostResult] {
        lays(zip(names, panes(names.count)).enumerated().map { ($1.0, $0 == 0 ? .main : .pane, $1.1) }, focused: focused)
    }
    // Any layout: each one's name, its part and its place (none: the page area). A page with a preview's card over it:
    // [("page", .main, nil), ("page#card", .card, rect)].
    @discardableResult func lays(_ items: [(name: String, role: HostRole, rect: CGRect?)], focused: String? = nil) -> [String: HostResult] {
        newest += 1
        let mine = newest, targets = items.map { target($0.name) }
        for t in targets { named[t.id] = t }
        let got: [HostID: HostResult] = hostRun { [self] in
            let extras = zip(targets, items).dropFirst().map { HostExtra(target: $0, role: $1.role, rect: $1.rect ?? placement.page) }
            let got = await engine.setLayout(main: targets[0], mainRect: items[0].rect, extras: extras, focused: focused.map(id) ?? targets[0].id, in: placement,
                                             marginWindow: FakeHostWorld.marginWindow, marginSpace: world.current, wanted: { self.newest == mine })
            await world.sleep(Self.moment)
            return got
        } ?? [:]
        return Dictionary(uniqueKeysWithValues: got.map { (name($0), $1) })
    }
    @discardableResult func focus(_ name: String) -> Bool { hostRun { [self] in let ok = await engine.focus(id(name)); await world.sleep(Self.moment); return ok } ?? false }
    func close(_ name: String) { hostRun { [self] in await engine.close(id(name)); await world.sleep(Self.moment) } } // its row closed
    func quit(keeping: Set<pid_t> = []) { hostRun { [self] in await engine.quitAll(keeping: keeping) } } // Margin quits
    // The person clicks in a shown app's window (its middle, or `at`): macOS brings that one in front, and the session gives it
    // the keys, its pane the focused one (core session/presses.rs).
    func clicks(_ name: String, at p: CGPoint? = nil) {
        let f = frame(name) ?? .zero, p = p ?? CGPoint(x: f.midX, y: f.midY)
        world.personClicks(window(name), at: p)
        hostRun { [self] in
            if engine.visible.count > 1, let under = engine.visibleHost(at: p), under != engine.shown { await engine.focus(under) } else { await engine.activateShown(at: p) }
            await world.sleep(Self.moment)
        }
    }
    // The page area at another place (`panes`: a split's parts with it): there at once; or dragged there, a frame at each of
    // these (`every`: s from one to the next; `held`: the mouse button down, and up while the last three are still on their
    // way), and let go at the last.
    func pageGoes(_ page: CGRect, panes: [String: CGRect] = [:]) { hostRun { [self] in await lands(page, panes) } }
    func drags(_ pages: [CGRect], panes: [[String: CGRect]] = [], every: Double = 1.0 / 60, held: Bool = false) {
        hostRun { [self] in
            if held { world.buttonsDown = true }
            engine.dragging(true)
            for (i, p) in pages.enumerated() {
                if held, i == pages.count - 3 { world.buttonsDown = false }
                engine.follow(goes(p), rects: rects(panes.isEmpty ? [:] : panes[i]))
                await world.sleep(every)
            }
            engine.dragging(false)
            await lands(pages.last ?? placement.page, panes.last ?? [:])
        }
    }
    private func goes(_ page: CGRect) -> HostPlacement { placement = HostPlacement(page: page, area: placement.area, display: placement.display); return placement }
    private func rects(_ panes: [String: CGRect]) -> [HostID: CGRect] { Dictionary(uniqueKeysWithValues: panes.map { (id($0), $1) }) }
    private func lands(_ page: CGRect, _ panes: [String: CGRect]) async { _ = await engine.pageRectChanged(goes(page), rects: rects(panes)); await world.sleep(Self.moment) }

    // ---- what's there ----

    func host(_ name: String) -> HostEngine.Host? { engine.hosts[id(name)] }
    func pid(_ name: String) -> pid_t { host(name)?.pid ?? world.pid(name.hasPrefix("page") ? FakeHostWorld.safari : bundle(name)) }
    func window(_ name: String) -> Int { host(name)?.window ?? world.apps[pid(name)]?.windows.first ?? 0 } // the one held, else its app's first
    func frame(_ name: String) -> CGRect? { world.bounds(window: window(name)) }
    // Every window in view, front to back: "Notes, Margin, TextEdit" (Margin's base: its panel, always first, isn't in it. An
    // app's second window is "Notes 2", a sheet of its "Notes's sheet".) The front app, and the window with the keys.
    var inView: [String] { world.order().filter { $0 != FakeHostWorld.marginPanel }.map(name(ofWindow:)) }
    var order: String { inView.joined(separator: ", ") }
    var front: String { world.front.map { p in p == FakeHostWorld.own ? "Margin" : world.apps[p].map { FakeHostWorld.name($0.bundle) } ?? "\(p)" } ?? "none" }
    var keys: String { world.keys.map(name(ofWindow:)) ?? "none" }
    func name(ofWindow n: Int) -> String { engine.hosts.values.first { $0.window == n }.map { name($0.id) } ?? world.name(n) }
    // What the engine told so far: "opened Notes", "revealed Notes", "shown Notes", "parked TextEdit", "closed Notes", "failed
    // Notes: quit", "quit Notes" (not by Margin), "window closed Notes", "brought forward Notes".
    var told: [String] { margin.events.map(text) }
    private func text(_ e: HostEvent) -> String {
        switch e {
        case .opened(let id, _): "opened \(name(id))"
        case .revealed(let id): "revealed \(name(id))"
        case .shown(let id, _): "shown \(name(id))"
        case .parked(let id): "parked \(name(id))"
        case .closed(let id): "closed \(name(id))"
        case .failed(let id, let step, _): "failed \(name(id)): \(step.rawValue)"
        case .quitByUser(let id): "quit \(name(id))"
        case .windowClosed(let id): "window closed \(name(id))"
        case .broughtForward(let id): "brought forward \(name(id))"
        default: "\(e)"
        }
    }
    // What was asked of the system and the apps (`FakeHostWorld.acts`), and told, while `body` ran.
    func during(_ body: () -> Void) -> (calls: [String], told: [String]) {
        let acts = world.acts.count, events = margin.events.count
        body()
        return (Array(world.acts.dropFirst(acts)), Array(told.dropFirst(events)))
    }

    // To look into a test that fails: from here on every ask, the engine's own log, and what's in view, in front and with the
    // keys at each change of it, printed with the world's time. (MARGIN_RIG_PRINTS=1: every test's.)
    func prints() {
        let world = world
        func say(_ s: String) { print(String(format: "  %.3f  ", world.clock) + s) }
        func seen() -> String { "  \(order) | front \(front) | keys \(keys)" }
        var last = seen()
        print("  ----")
        say(last)
        world.onCall = { say($0) }
        world.onClock = { [weak self] in if self != nil, seen() != last { last = seen(); say(last) } }
        Diagnostics.echo = { [weak self] in self?.said.append($0); say($0) }
    }

    // ---- checks ----

    // Shown, and as it should lie: the engine says these, the first one the focused; in view that one in front of all, the
    // others next, then Margin's base, and what else is held behind that; its app the front one and its window the one with the
    // keys; each over its part of the page; the screen not held still. With none: Margin's own page in front, its keys Margin's.
    // What isn't so is said. (`top`: after a drag a split's last part lies over the others, HostEngine `pileAhead`.)
    func shows(_ label: String, _ names: String..., top: String? = nil) {
        var wrong: [String] = []
        let shown = engine.visible.keys.map(name).sorted()
        let list = world.order().filter { $0 != FakeHostWorld.marginPanel && world.attachments[$0] == nil }.map(name(ofWindow:)) // (a sheet is one with its window)
        if shown != names.sorted() || engine.shown.map(name) != names.first { wrong.append("the engine shows \(shown), \(engine.shown.map(name) ?? "none") the focused one") }
        if list.first != top ?? names.first ?? "Margin" || Set(list.prefix(names.count)) != Set(names) || list.dropFirst(names.count).first != "Margin" { wrong.append("in view: \(order)") }
        if world.front != names.first.map(pid) ?? FakeHostWorld.own { wrong.append("the front app: \(front)") }
        if let first = names.first, world.keys != window(first), world.keys.flatMap({ world.attachments[$0]?.to }) != window(first) { wrong.append("the keys: \(keys)") }
        for n in names {
            let pane = engine.visible[id(n)]?.rect ?? placement.page
            if !fits(n, pane) { wrong.append("\(n) at \(at(n)), not \(engine.r(rest(n, in: pane) ?? pane))") }
            if world.strip.contains(pid(n)) { wrong.append("\(n) in Stage Manager's strip") }
        }
        if world.frozen { wrong.append("the screen held still") }
        check(label, wrong.isEmpty, wrong.joined(separator: "; "))
    }
    func at(_ name: String) -> String { engine.r(frame(name)) } // "286,70 1420×1033", "gone"
    // Where its window rests over a part of the page, by default the page area (`FakeMargin.rest`).
    func rest(_ name: String, in pane: CGRect? = nil) -> CGRect? {
        guard let h = host(name), frame(name) != nil else { return nil }
        return margin.rest(h, in: pane ?? placement.page)
    }
    func fits(_ name: String, _ pane: CGRect? = nil) -> Bool { rest(name, in: pane).map { engine.near(frame(name), $0) } ?? false }
}

// ---- the stand-in itself: macOS 27.3 as it was measured (2026-12-23), which the engine's steps rest on ----

private func hostWorldTests() {
    let here = FakeHostWorld.marginSpace
    // The order. (Margin in front: its front window is its panel, a level up.)
    do {
        let w = FakeHostWorld(), ax = w.accessibility()
        let notes = w.start("com.apple.Notes", windows: 2, in: here), edit = w.start("com.apple.TextEdit", in: here)
        let (one, two) = (w.windows(of: notes)[1], w.windows(of: notes)[0]) // "Notes", "Notes 2"
        check("stand-in: a new window with Margin in front: over all at its level", w.seen == "TextEdit, Notes 2, Notes, Margin", w.seen)
        var took = 0.0
        hostRun { let t0 = w.clock; _ = await ax.raise(pid: notes, window: one, allowed: { true }, then: { MainActor.assumeIsolated { took = w.clock - t0 } }) }
        check("stand-in: raised with Margin in front: over all at its level, 14 to 30 ms", w.seen == "Notes, TextEdit, Notes 2, Margin" && (0.014...0.030).contains(took) && w.front == FakeHostWorld.own, "\(w.seen) \(took)")
        check("stand-in: an app made the front one at once: none of its windows moved", w.becomesFront(pid: edit, window: 52) && w.front == edit && w.frontApp() == FakeHostWorld.own && w.seen == "Notes, TextEdit, Notes 2, Margin", "\(w.front ?? 0) \(w.seen)")
        hostRun { await w.pass(0.01) }
        check("stand-in: ...the workspace says so a few ms after", w.frontApp() == edit)
        hostRun { ax.raiseNow(pid: notes, window: one) { true }; await w.pass(0.1) }
        check("stand-in: raised with another app in front: right under that one's front window", w.seen == "TextEdit, Notes, Notes 2, Margin", w.seen)
        w.puts(FakeHostWorld.marginWindow, over: 52)
        hostRun { ax.raiseNow(pid: edit, window: 52) { true }; await w.pass(0.1) }
        check("stand-in: raised, its app the front one: over all", w.seen == "TextEdit, Margin, Notes, Notes 2", w.seen)
        w.puts(FakeHostWorld.marginWindow, under: two)
        hostRun { await ax.makeMain(pid: notes, window: two) }
        check("stand-in: made its app's main one: in front of its others, where they lie", w.seen == "TextEdit, Notes 2, Notes, Margin" && w.main[notes] == two, w.seen)
        hostRun { _ = await ax.frontmost(pid: notes) { true } }
        check("stand-in: its app in front by Accessibility: every window of its, the main one first", w.seen == "Notes 2, Notes, TextEdit, Margin" && w.front == notes && w.keys == two, "\(w.seen) \(w.keys ?? 0)")
        check("stand-in: ...and at once, the same", w.allFront(pid: edit) && w.allFront(pid: notes) && w.seen == "Notes 2, Notes, TextEdit, Margin", w.seen)
        w.frontsAtOnce = false
        check("stand-in: with public calls only neither is there", !w.becomesFront(pid: edit, window: 52) && !w.allFront(pid: edit) && w.frontProcess() == nil && w.front == notes)
    }
    // Hidden and back; and an app that ends.
    do {
        let w = FakeHostWorld(), ax = w.accessibility()
        let notes = w.start("com.apple.Notes", in: here), edit = w.start("com.apple.TextEdit", policy: .accessory, in: here, front: true), n = w.windows(of: edit)[0]
        hostRun { _ = await ax.setHidden(true, for: w.app(pid: edit)!) }
        check("stand-in: hidden: off the screen, its place still known, the app active before it in front", w.seen == "Notes, Margin" && w.orderedIn(window: n) == false && w.bounds(window: n) == FakeHostWorld.defaultFrame && w.front == FakeHostWorld.own, "\(w.seen) \(w.front ?? 0)")
        w.hides(notes)
        check("stand-in: ...macOS says so only of one with a Dock icon", w.isHidden(pid: notes) == true && w.isHidden(pid: edit) == false)
        w.comesOut(notes)
        w.comesFront(notes)
        hostRun { _ = await ax.setHidden(false, for: w.app(pid: edit)!) }
        check("stand-in: back: right under the front app's window", w.seen == "Notes, TextEdit, Margin" && w.front == notes, w.seen)
        var quit: pid_t?
        w.onAppQuit = { quit = $0 }
        w.comesFront(edit)
        check("stand-in: asked to quit, it runs on for a moment", w.terminate(pid: edit) && w.processRuns(pid: edit))
        hostRun { await w.pass(0.2) }
        check("stand-in: ...then it's gone, its window too, the app before it in front", !w.processRuns(pid: edit) && quit == edit && w.seen == "Notes, Margin" && w.front == notes, "\(w.seen) \(w.front ?? 0)")
    }
    // Another Desktop shown.
    do {
        let w = FakeHostWorld(), safari = w.start(FakeHostWorld.safari, policy: .accessory, in: here), page = w.windows(of: safari)[0]
        let small = w.newWindow(of: safari, in: FakeHostWorld.desktop)
        w.personSwipes(to: FakeHostWorld.desktop)
        check("stand-in: the person's Desktop shown: its windows alone, the front one with the keys", w.seen == "Safari 2" && w.front == safari && w.keys == small, "\(w.seen) \(w.keys ?? 0)")
        w.closeWindow(small)
        w.personSwipes(to: here)
        check("stand-in: ...and back", w.seen == "Safari, Margin" && w.front == safari && w.keys == page, "\(w.seen) \(w.keys ?? 0)")
    }
    // Places and sizes, and an app that hangs.
    do {
        let w = FakeHostWorld(), ax = w.accessibility()
        w.minSize["com.apple.Notes"] = CGSize(width: 500, height: 400)
        let notes = w.start("com.apple.Notes", in: here), calc = w.start("com.apple.calculator", in: here), n = w.windows(of: notes)[0], c = w.windows(of: calc)[0]
        hostRun { _ = await ax.setFrame(pid: notes, window: n, CGRect(x: 10, y: 5, width: 300, height: 900), size: true); _ = await ax.setFrame(pid: calc, window: c, CGRect(x: 10, y: 100, width: 900, height: 900), size: true) }
        check("stand-in: no window's top above the menu bar's band; no smaller than its app lets it", w.bounds(window: n) == CGRect(x: 10, y: 34, width: 500, height: 900), "\(w.bounds(window: n) ?? .null)")
        check("stand-in: one of a fixed size moved only", w.bounds(window: c) == CGRect(x: 10, y: 100, width: 230, height: 408), "\(w.bounds(window: c) ?? .null)")
        w.hangs(notes, for: 5)
        let t0 = w.clock
        let e = hostRun { await ax.setFrame(pid: notes, window: n, CGRect(x: 50, y: 50, width: 600, height: 600), size: true) }
        check("stand-in: an app that hangs: no answer, given up", e == .cannotComplete && w.clock - t0 >= Double(HostAX.answers) && w.bounds(window: n)?.minX == 10, "\(e?.rawValue ?? 0) \(w.clock - t0)")
        hostRun { await w.pass(5) }
        check("stand-in: ...what it was asked done once it goes on", w.bounds(window: n)?.minX == 50, "\(w.bounds(window: n) ?? .null)")
    }
    // An app started: no process at first, then no window, then one that's not in front. A question: a sheet, one with its window.
    do {
        let w = FakeHostWorld(), ax = w.accessibility()
        w.asksAtQuit = ["com.apple.Notes"]
        _ = w.launchDockless(bundleId: "com.apple.Notes", arguments: [], hidden: false)
        var seen: [String] = []
        hostRun { for _ in 0..<40 { await w.pass(0.01); let s = w.pid("com.apple.Notes") == 0 ? "none" : w.windows(of: w.pid("com.apple.Notes")).isEmpty ? "runs" : "its window"; if s != seen.last { seen.append(s) } } }
        let notes = w.pid("com.apple.Notes"), n = w.windows(of: notes).first ?? 0
        check("stand-in: an app started: its process, then its window, Margin still in front", seen == ["none", "runs", "its window"] && w.front == FakeHostWorld.own && w.policy(pid: notes) == .accessory, "\(seen)")
        _ = w.terminate(pid: notes)
        hostRun { await w.pass(0.2) }
        let of = hostRun { [await ax.asking(pid: notes, window: n), await ax.asking(pid: notes, window: 0)] } ?? []
        check("stand-in: it asks as it quits: a sheet, said of that window alone", w.processRuns(pid: notes) && of == [true, false] && w.seen == "Notes's sheet, Notes, Margin", "\(of) \(w.seen)")
        w.puts(FakeHostWorld.marginWindow, over: n)
        w.puts(FakeHostWorld.marginWindow, under: w.questions[notes]?.window ?? 0)
        check("stand-in: ...nothing goes between the two", w.seen == "Notes's sheet, Notes, Margin", w.seen)
    }
    // Stage Manager: one app with a Dock icon at a time, unless it's on every Desktop.
    do {
        let w = FakeHostWorld()
        w.stageManager = true
        let notes = w.start("com.apple.Notes", in: here, front: true), edit = w.start("com.apple.TextEdit", in: here), calc = w.start("com.apple.calculator", policy: .accessory, in: here)
        check("stand-in: Stage Manager: one that opens behind is in its strip, one with no Dock icon isn't", w.strip == [edit], "\(w.strip)")
        w.comesFront(edit)
        w.comesFront(calc)
        check("stand-in: ...as the other comes in front they change places", w.strip == [notes] && (w.onScreenWindows()?.first { $0.pid == notes }?.bounds.width ?? 0) < 200, "\(w.strip)")
        w.everywhere = [notes, edit]
        check("stand-in: ...both on every Desktop: both on the stage", w.strip.isEmpty)
        w.everywhere = [notes]
        check("stand-in: ...one off that again goes to the strip", w.strip == [edit], "\(w.strip)")
    }
}

// ---- the kit's other steps and options, each once ----

private func hostRigTests() {
    // A click in a split's other half, then in the focused one; and back by one from another app, over whose window both are again.
    do {
        let r = HostRig(), mail = r.world.start("test.Mail", in: FakeHostWorld.marginSpace)
        r.split(["Notes", "TextEdit"])
        r.pass(1)
        r.clicks("TextEdit")
        r.shows("kit: a click in the other half: it has the keys", "TextEdit", "Notes")
        r.world.personTabs(to: mail)
        r.pass(1)
        check("kit: another app in front", r.front == "Mail" && r.inView.first == "Mail", "\(r.order), \(r.front) in front")
        r.clicks("Notes")
        r.pass(1)
        r.shows("kit: ...a click in one half: both back over it", "Notes", "TextEdit")
    }
    // A preview's card over a page: a window of the same Safari's, right over its place.
    do {
        let r = HostRig(), card = CGRect(x: 600, y: 200, width: 700, height: 600)
        r.open("page")
        r.lays([("page", .main, nil), ("page#card", .card, card)], focused: "page#card")
        r.shows("kit: a card over a page, with the keys", "page#card", "page")
        r.close("page#card")
        r.pass(1)
        r.shows("kit: ...closed: the page again", "page")
        // (A card without a bar: as much of its title bar above it as Margin's own can cover, the rest in it.)
        let whole = card.minY - (r.frame("page#card")?.minY ?? 0)
        r.engine.cardRoom = { min($0, 12) }
        r.lays([("page", .main, nil), ("page#card", .card, card)], focused: "page#card")
        let f = r.frame("page#card") ?? .zero
        check("kit: a card without a bar: 12 points of its title bar above it, its other edges on the card's", whole > 12 && f == CGRect(x: card.minX, y: card.minY - 12, width: card.width, height: card.height + 12), "\(f), \(whole) before")
    }
    // The page area wider at once, then dragged back.
    do {
        let r = HostRig()
        r.open("Notes")
        r.pageGoes(CGRect(x: 80, y: 74, width: 1622, height: 1025))
        r.shows("kit: the page area wider: its app with it", "Notes")
        let did = r.during { r.drags(stride(from: 90, through: 290, by: 20).map { CGRect(x: $0, y: 74, width: 1702 - $0, height: 1025) }) }
        r.shows("kit: ...dragged back, the app at its edge", "Notes")
        check("kit: ...moved at each frame of it", did.calls.filter { $0.hasPrefix("frame") }.count > 8 && r.frame("Notes")?.minX == 286, "\(did.calls)")
    }
    // Public calls only: no app in front without its windows.
    do {
        let r = HostRig(publicOnly: true)
        r.open("Notes")
        r.open("TextEdit")
        r.pass(1)
        let did = r.during { r.open("Notes") }
        r.shows("kit: public calls only: a switch", "Notes")
        check("kit: ...by Accessibility alone", did.calls.first == "frontmost \(r.pid("Notes"))" && !did.calls.contains { $0.hasPrefix("front ") }, "\(did.calls)")
    }
    // On the person's own Desktop, their app's window there.
    do {
        let r = HostRig(desktop: false)
        r.world.start("test.Mail")
        r.open("Notes")
        r.shows("kit: on the person's Desktop", "Notes")
        check("kit: ...no app assigned to one", r.order == "Notes, Margin, Mail" && !r.world.calls.contains { $0.hasPrefix("assign") && !$0.hasSuffix(" 0") }, "\(r.order) \(r.world.calls)")
    }
    // Stage Manager on, apps with their Dock icons: none left in its strip, the one before hidden.
    for publicOnly in [false, true] {
        let r = HostRig(publicOnly: publicOnly, stageManager: true)
        r.engine.hidesFromDock = { false }
        r.open("Notes")
        r.open("TextEdit")
        r.shows("kit: Stage Manager\(publicOnly ? ", public calls only" : ""): a second app", "TextEdit")
        r.pass(1)
        r.open("Notes")
        r.shows("kit: ...back to the first", "Notes")
        check("kit: ...the other hidden, not in the strip", r.world.strip.isEmpty && r.world.hidden == [r.pid("TextEdit")], "\(r.world.strip) \(r.world.hidden)")
    }
    // An app opened from outside while another is shown: its row picked, as the session does.
    do {
        let r = HostRig()
        r.open("Notes")
        r.open("TextEdit")
        r.pass(4)
        r.world.openFromOutside(r.pid("Notes"))
        r.pass(1)
        r.shows("kit: opened by its Dock icon: its row picked", "Notes")
    }
    // To the person's Desktop by a swipe, and back.
    do {
        let r = HostRig()
        r.world.start("test.Mail")
        r.open("Notes")
        r.pass(2)
        r.world.personSwipes(to: FakeHostWorld.desktop)
        r.pass(1)
        check("kit: the person's Desktop shown: nothing of Margin's there", r.order == "Mail" && r.front == "Mail" && r.keys == "Mail", "\(r.order), \(r.front) in front")
        r.world.personSwipes(to: FakeHostWorld.marginSpace)
        r.pass(1)
        r.shows("kit: ...and Margin's again: as it was", "Notes")
    }
    // An app's own second window, a sheet, a popover.
    do {
        let r = HostRig()
        r.open("Notes")
        let own = r.world.newWindow(of: r.pid("Notes"), CGRect(x: 600, y: 300, width: 500, height: 400))
        r.pass(0.5)
        check("kit: a second window of its app's: over it, with the keys", r.order == "Notes 2, Notes, Margin" && r.keys == "Notes 2", "\(r.order) \(r.keys)")
        r.world.personCloses(own)
        r.world.attach(.popover, to: r.window("Notes"), CGRect(x: 240, y: 200, width: 300, height: 300))
        r.pass(0.5)
        check("kit: a popover past the page: seen through Margin there", r.order == "Notes's popover, Notes, Margin" && r.margin.through == [CGRect(x: 252.5, y: 212.5, width: 275, height: 275)], "\(r.order) \(r.margin.through)")
    }
}

// ---- what this kit found wrong as it was written, each put right since (2026-12-23) ----

private func foundHere() {
    // `quitAll` asked for a question of window 0: a sheet over a document's window wasn't seen that way (HostAX `asking`).
    do {
        let r = HostRig(publicOnly: true, stageManager: true)
        r.world.asksAtQuit = [r.bundle("TextEdit")]
        r.open("TextEdit")
        r.open("Notes")
        let pid = r.pid("TextEdit")
        r.quit()
        check("found: Margin quits, a hidden app of its asks about unsaved work: out of hiding, in front", !r.world.hidden.contains(pid) && r.world.front == pid, "hidden \(r.world.hidden), \(r.front) in front; \(r.world.calls.suffix(4))")
    }
    // `minds` went round without a wait once the window it read was gone.
    do {
        let r = HostRig()
        r.open("Notes")
        r.pass(2)
        r.world.personClicks(r.window("Notes"), at: CGPoint(x: 302, y: 86))
        r.world.personCloses(r.window("Notes"))
        var reads = 0
        r.world.onClock = { reads += 1 }
        r.pass(0.6)
        check("found: a window closed by its red button: not read over and over", reads < 400, "\(reads) steps of the clock in 0.6 s")
    }
    // `setLayout` waited for its items one after the other, and a page nobody waited for yet was given up.
    do {
        let r = HostRig()
        r.world.windowTakes[r.bundle("Notes")] = 2
        var asked: Double?
        r.world.onClock = { if asked == nil, !r.copy.asked.isEmpty { asked = r.world.clock } }
        r.split(["Notes", "page"])
        check("found: a slow app and a page side by side: the page asked for meanwhile", (asked ?? 99) < 1, "asked for at \(asked ?? -1) s, there at \(r.world.clock - HostRig.moment) s")
    }
    // Safari started hidden, its windows not on the screen, and macOS says of one with no Dock icon that it isn't hidden. And
    // Margin's base went over the first of the two as it came, before the second was there: asked for again one by one, 0.4 s on.
    do {
        let r = HostRig()
        r.open("TextEdit")
        r.pass(2)
        r.split(["Notes", "page"])
        check("found: a split's page, the first of its Safari's: in at once", r.engine.counts["a split raised one by one"] == nil, "\(r.engine.counts)")
    }
    // ...and picked away from before it was out of hiding: not found hidden at the next picks, it never came (2026-12-24).
    for stage in [false, true] {
        let r = HostRig(stageManager: stage)
        r.open("TextEdit")
        r.pass(2)
        _ = r.pick("page")
        while r.world.running(bundleId: FakeHostWorld.safari).isEmpty { r.pass(0.02) }
        _ = r.pick("TextEdit")
        r.pass(1)
        let got = r.open("page")
        r.pass(1)
        check("found: a page picked away from as Safari started\(stage ? ", Stage Manager on" : ""): there at the next pick", got == .shown(r.id("page"), placed: true) && !r.world.hidden.contains(r.pid("page")), "\(got) \(r.world.hidden)")
        r.shows("found: ...in front, with the keys", "page")
        let s = HostRig(stageManager: stage)
        s.open("page")
        s.pass(1)
        s.open("TextEdit")
        s.pass(1)
        s.world.hides(s.pid("page"), asStarted: true)
        s.split(["TextEdit", "page"])
        s.pass(1)
        check("found: a split with a Safari hidden as it started\(stage ? ", Stage Manager on" : ""): both there, asked for once", s.world.seen.contains("Safari") && s.world.seen.contains("TextEdit") && s.engine.counts["a split raised one by one"] == nil, "\(s.world.seen) \(s.engine.counts)")
    }
    // `focusPages` gave each new page its window's keys, and the last one's were kept: the focused one was in front already, and let be.
    do {
        let r = HostRig()
        r.split(["page", "page#pane1"])
        r.pass(1)
        r.shows("found: two new pages side by side: the keys with the focused one", "page", "page#pane1")
    }
    // A Safari with its toolbars (they aren't Margin's to hide): a page's top was read once, before its page was there.
    do {
        let r = HostRig(toolbars: true)
        r.open("page")
        r.pass(1)
        r.shows("found: a page with Safari's toolbar: that's above its place too", "page")
    }
    // LaunchServices' list missed a Safari at one look while its process ran on (the real Mac, 2026-11-25 12:49:44): `appRuns`
    // took that for a quit, and the wait for its profile's link (SafariWaker `linked`) ended there.
    do {
        let r = HostRig()
        r.open("page")
        r.world.lsGone = [r.pid("page")]
        check("found: a Safari missing from the workspace's list while its process runs: it runs", r.world.processRuns(pid: r.pid("page")) && r.engine.appRuns(bundleId: FakeHostWorld.safari) == true)
    }
    // The window Safari's menu opened so a profile's copy links, closed once that copy has made Margin's own, with Safari still
    // hidden (as Margin starts it): a hidden app lists none of its windows by Accessibility but its main one, so its button was
    // never pressed, and it was counted as closed for good. Out of hiding first now, under Margin's window.
    do {
        let r = HostRig(), w = r.world
        w.windowless = [FakeHostWorld.safari]
        r.engine.pagesAhead = { [weak r] in r.map { ("s-own", FakeHostWorld.marginWindow, $0.placement) } } // (as the session says it)
        let pid = r.run { await r.engine.start(bundleId: FakeHostWorld.safari) }??.pid ?? 0
        r.engine.hideWoken(bundleId: FakeHostWorld.safari, profile: "s-own")
        let n = w.newWindow(of: pid)
        r.pass(0.5)
        let known = r.engine.wokenWindows(bundleId: FakeHostWorld.safari, profile: "s-own")
        w.newWindow(of: pid)
        let closed = r.run { await r.engine.closeWoken(bundleId: FakeHostWorld.safari, profile: "s-own") }
        r.pass(1)
        check("found: the window that woke a profile, closed while Safari is hidden: gone", known == 1 && closed?.closed == 1 && w.wins[n] == nil, "known \(known), said \(String(describing: closed)), \(w.acts.suffix(3))")
    }
    // `place`: an app that refused its new frame for a moment had its old size learnt as its smallest, and that for good.
    do {
        let r = HostRig()
        r.open("Notes")
        r.world.fail = ["frame"]
        r.pageGoes(CGRect(x: 500, y: 74, width: 1202, height: 1025))
        r.world.fail = []
        r.pageGoes(CGRect(x: 600, y: 74, width: 1102, height: 1025))
        check("found: an app that refused a frame once and takes the next: no smallest size of its own", r.fits("Notes") && r.engine.minimum(of: r.id("Notes")) == nil, "\(r.at("Notes")), smallest \(String(describing: r.engine.minimum(of: r.id("Notes"))))")
    }
    // An app that takes its shown window off the screen and keeps it (the Phone's; the real Mac, 2026-11-17 19:08): nothing looked
    // for that, so an empty page stayed its row's, and every pick of it from then on failed. Its row rests now, as for one closed.
    do {
        let r = HostRig()
        r.open("Notes")
        r.pass(30)
        r.world.wins[r.window("Notes")]?.out = true
        r.pass(5)
        let there = r.told.contains("window closed Notes") && !r.world.calls.contains { $0.hasPrefix("reopen") }, seen = r.order
        r.open("TextEdit")
        let again = r.open("Notes")
        check("found: a shown window its app takes off the screen: its row told, and not asked for again by itself; there at its next pick",
              there && again == .shown(r.id("Notes"), placed: true), "\(seen) with \(r.told.last ?? "") the last told; picked again: \(again)")
    }
}

// ---- the main paths ----

func windowedEngineTests() {
    hostWorldTests()
    hostRigTests()
    foundHere()
    // An app opened: started with no Dock icon, its window set over the page, in front with the keys, and told as shown.
    do {
        let r = HostRig(), got = r.open("Notes")
        r.shows("windowed: an app opened is over the page, in front, with the keys", "Notes")
        check("windowed: ...4 pt larger than the page on each side", r.frame("Notes") == CGRect(x: 286, y: 70, width: 1420, height: 1033), r.at("Notes"))
        check("windowed: ...started with no Dock icon", r.world.calls.first == "launch com.apple.Notes" && r.world.policy(pid: r.pid("Notes")) == .accessory, "\(r.world.calls.prefix(3))")
        check("windowed: ...told as opened, revealed and shown", got == .shown(r.id("Notes"), placed: true) && r.told == ["opened Notes", "revealed Notes", "shown Notes"], "\(got) \(r.told)")
        check("windowed: ...its loader up until then", r.loading == ["Notes", ""], "\(r.loading)")
        r.pass(3)
        r.shows("windowed: ...and it stays so", "Notes")
    }
    // A second one opened, then back and forth: the one before stays where it is, under Margin's base, and a switch is its
    // app in front, its window raised and the keys, with no window moved and no loader.
    do {
        let r = HostRig()
        r.open("Notes")
        r.open("TextEdit")
        r.shows("windowed: a second app opened is in front", "TextEdit")
        check("windowed: ...the first under Margin's base, over the page still", r.order == "TextEdit, Margin, Notes" && r.fits("Notes"), "\(r.order) \(r.at("Notes"))")
        r.pass(1)
        for (to, other) in [("Notes", "TextEdit"), ("TextEdit", "Notes"), ("Notes", "TextEdit")] {
            let loads = r.loading.count, pid = r.pid(to), n = r.window(to), t0 = r.world.clock + HostRig.moment
            let did = r.during { r.open(to) }
            r.shows("windowed: switched to \(to)", to)
            check("windowed: ...in one step, no window moved", did.calls == ["front \(pid) \(n)", "raise \(n)", "main \(n)", "keys \(pid) \(n)"] && r.order == "\(to), Margin, \(other)", "\(did.calls) \(r.order)")
            check("windowed: ...told, and no loader", did.told == ["parked \(other)", "revealed \(to)", "shown \(to)"] && r.loading.count == loads, "\(did.told) \(r.loading)")
            check("windowed: ...within 50 ms", r.world.clock - t0 < 0.05, "\(r.world.clock - t0)")
            r.pass(1)
        }
    }
    // Picked again while it still starts: one start for both picks, the newest is told.
    do {
        let r = HostRig()
        r.world.windowTakes["com.apple.Notes"] = 1
        let first = r.pick("Notes")
        r.pass(0.4)
        let again = r.open("Notes")
        r.shows("windowed: an app picked again while it starts", "Notes")
        check("windowed: ...started once, the newest pick told", r.world.calls.filter { $0.hasPrefix("launch") }.count == 1 && again == .shown(r.id("Notes"), placed: true) && first.result == .failed(.superseded, "another item was picked"), "\(r.world.calls) \(again) \(first.result as Any)")
    }
    // Another picked while it still starts: that one is shown and keeps the keys; the first goes on by itself, and is there at
    // once for its next pick.
    do {
        let r = HostRig()
        r.world.windowTakes["com.apple.Notes"] = 1
        let first = r.pick("Notes")
        r.pass(0.3)
        r.open("TextEdit")
        r.shows("windowed: another app picked while the first starts", "TextEdit")
        check("windowed: ...the first pick given up", first.result == .failed(.superseded, "another item was picked"), "\(first.result as Any)")
        r.pass(2)
        r.shows("windowed: ...still shown with the keys once the first is there", "TextEdit")
        check("windowed: ...that one under Margin's base, over the page", r.order == "TextEdit, Margin, Notes" && r.fits("Notes"), "\(r.order) \(r.at("Notes"))")
        let did = r.during { r.open("Notes") }
        r.shows("windowed: ...and there at its next pick", "Notes")
        check("windowed: ...as at any switch", !did.calls.contains { $0.hasPrefix("launch") || $0.hasPrefix("frame") } && r.loading.last == "", "\(did.calls) \(r.loading)")
    }
    // An app of a size of its own: in the middle of the page, Margin's ground round it.
    do {
        let r = HostRig()
        r.open("Calculator")
        r.shows("windowed: an app of a fixed size is shown", "Calculator")
        check("windowed: ...in the middle of the page, at its own size", r.frame("Calculator") == CGRect(x: 881, y: 383, width: 230, height: 408), r.at("Calculator"))
        r.open("Notes")
        r.pass(1)
        let did = r.during { r.open("Calculator") }
        r.shows("windowed: ...and at a switch back to it", "Calculator")
        check("windowed: ...not moved again", !did.calls.contains { $0.hasPrefix("frame") }, "\(did.calls)")
    }
    // A page of Safari's: a window its profile's copy opens, with no toolbar, its title bar above the page (under Margin's own
    // toolbar); its page has the keys. Closed by its copy, and Safari runs on.
    do {
        let r = HostRig(), got = r.open("page")
        r.shows("windowed: a page is shown, its title bar above it", "page")
        let n = r.window("page"), pid = r.pid("page")
        check("windowed: ...told", got == .shown(r.id("page"), placed: true) && r.told == ["opened page", "revealed page", "shown page"], "\(got) \(r.told)")
        check("windowed: ...no toolbar in it", !r.world.toolbars.contains(n) && r.frame("page") == CGRect(x: 289, y: 41, width: 1414, height: 1059), "\(r.world.toolbars) \(r.at("page"))")
        check("windowed: ...Safari started hidden, with no Dock icon", r.world.calls.first == "launch com.apple.Safari" && r.world.policy(pid: pid) == .accessory, "\(r.world.calls.prefix(3))")
        r.pass(0.5)
        check("windowed: ...its page has its window's keys", r.world.pageFocused == [n], "\(r.world.pageFocused)")
        r.close("page")
        r.pass(1)
        check("windowed: ...closed by its copy", r.copy.closed == [7914] && r.world.bounds(window: n) == nil && r.told.last == "closed page", "\(r.copy.closed) \(r.told)")
        check("windowed: ...Safari runs on for the next one", r.world.processRuns(pid: pid) && !r.world.calls.contains("terminate \(pid)"), "\(r.world.calls.suffix(6))")
        r.shows("windowed: ...nothing shown, the keys Margin's")
    }
    // Two apps side by side, 8 pt between them: both in front, the focused one with the keys; the other focused; one closed.
    do {
        let r = HostRig(), got = r.split(["Notes", "TextEdit"])
        r.shows("windowed: two apps side by side", "Notes", "TextEdit")
        check("windowed: ...told as shown, both", got == ["Notes": .shown(r.id("Notes"), placed: true), "TextEdit": .shown(r.id("TextEdit"), placed: true)], "\(got)")
        check("windowed: ...each over its half", r.frame("Notes") == CGRect(x: 286, y: 70, width: 710, height: 1033) && r.frame("TextEdit") == CGRect(x: 996, y: 70, width: 710, height: 1033), "\(r.at("Notes")) \(r.at("TextEdit"))")
        r.pass(1)
        check("windowed: the other half focused", r.focus("TextEdit"))
        r.shows("windowed: ...it has the keys, both still in front", "TextEdit", "Notes")
        r.close("Notes")
        r.pass(1)
        r.shows("windowed: ...the first closed: the second stays in its half, with the keys", "TextEdit")
    }
    // A row closed: its app quits, and nothing is shown.
    do {
        let r = HostRig()
        r.open("Notes")
        let pid = r.pid("Notes")
        r.close("Notes")
        r.shows("windowed: a row closed: nothing shown, the keys Margin's")
        r.pass(1)
        check("windowed: ...its app quits, asked once", !r.world.processRuns(pid: pid) && r.world.calls.filter { $0 == "terminate \(pid)" }.count == 1 && r.told.last == "closed Notes", "\(r.world.calls) \(r.told)")
        r.open("Notes")
        r.shows("windowed: ...started anew at its next pick", "Notes")
    }
    // One that asks about unsaved work as it quits: back in front with its question.
    do {
        let r = HostRig()
        r.world.asksAtQuit = ["com.apple.TextEdit"]
        r.open("Notes")
        r.open("TextEdit")
        let pid = r.pid("TextEdit")
        r.close("TextEdit")
        r.shows("windowed: a row closed with another held: nothing shown")
        r.pass(1.5)
        r.shows("windowed: an app that asks as it quits is back with its question", "TextEdit")
        check("windowed: ...told, and still running", r.told.contains("failed TextEdit: quit") && r.world.processRuns(pid: pid) && r.world.questions[pid] != nil, "\(r.told)")
        r.world.answers(pid, quits: true)
        r.pass(1)
        r.shows("windowed: ...gone once it's answered")
        check("windowed: ...told as quit", r.told.last == "quit TextEdit", "\(r.told)")
    }
    // The person quits it, or it crashes: its row rests, the keys are Margin's.
    do {
        let r = HostRig()
        r.open("Notes")
        r.world.personQuits(r.pid("Notes"))
        r.pass(0.5)
        r.shows("windowed: an app that quits by itself: nothing shown, the keys Margin's")
        check("windowed: ...told", r.told.last == "quit Notes" && r.engine.hosts.isEmpty, "\(r.told)")
    }
    // One that ends just after the person went on to another app: they stay there.
    for split in [false, true] {
        let r = HostRig()
        for n in ["TextEdit", "Notes"] { r.open(n) }
        if split { r.split(["Notes", "TextEdit"], focused: "Notes") }
        r.pass(2)
        _ = r.world.start("test.Else")
        r.pass(0.5)
        r.world.personSwipes(to: FakeHostWorld.desktop)
        let there = r.world.front
        r.pass(0.4)
        let did = r.during { r.world.personQuits(r.pid("Notes")); r.pass(3) }
        check("windowed: \(split ? "one of a split's apps" : "an app") that quits just after the person went to another Desktop: they stay there", r.world.current == FakeHostWorld.desktop && r.world.front == there && there != nil && !did.calls.contains { $0.hasPrefix("front") }, "\(r.world.current) \(r.world.front ?? 0) \(there ?? 0) \(did.calls)")
    }
    // All of Margin hidden and back: what it holds goes with it, and is back as it was.
    do {
        let r = HostRig()
        r.open("Notes")
        r.open("TextEdit")
        r.pass(1)
        r.margin.hide()
        r.pass(1)
        check("windowed: Margin hidden: all it holds hidden with it", r.inView.isEmpty && r.world.hidden.isSuperset(of: [r.pid("Notes"), r.pid("TextEdit"), 1]), "\(r.order) \(r.world.hidden)")
        r.margin.back()
        r.pass(1)
        r.shows("windowed: ...shown again: back as it was", "TextEdit")
        check("windowed: ...the other under Margin's base", r.order == "TextEdit, Margin, Notes", r.order)
    }
    // Margin quits: the apps it started quit; one of the person's is given back its place and its size, and runs on.
    do {
        let r = HostRig(), its = r.world.start("com.apple.TextEdit"), n = r.world.windows(of: its)[0]
        let left = r.open("TextEdit")
        check("windowed: an app open already is left alone, unless it's asked for", left == .failed(.outside, "com.apple.TextEdit is already open outside Margin. Its windows were left in place.") && r.world.bounds(window: n) == FakeHostWorld.defaultFrame, "\(left)")
        r.open("TextEdit", takeOutside: true)
        r.shows("windowed: ...taken in once it is", "TextEdit")
        r.open("Notes")
        let notes = r.pid("Notes")
        r.quit()
        check("windowed: Margin quits: the app it started with it", !r.world.processRuns(pid: notes), "\(r.world.calls.suffix(8))")
        check("windowed: ...the person's own runs on, its window where it was, on its Desktop", r.world.processRuns(pid: its) && r.world.bounds(window: n) == FakeHostWorld.defaultFrame && r.world.wins[n]?.spaces == [FakeHostWorld.desktop], "\(r.engine.r(r.world.bounds(window: n))) \(r.world.wins[n]?.spaces ?? [])")
    }
}
