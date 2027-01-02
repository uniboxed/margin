// Margin's rows as a person uses them, part of tests.swift's run: one picked fast after another, one closed and what's shown
// next, an app that quits or whose window is closed, the launcher. The library, the session and the engine joined
// (`HostedRig`), on the stand-in window manager's clock. At each step of it what is over the page area is read (`watch`): the
// person sees the item before until the next one is there, or a loader, never the bare page.
import AppKit
import Foundation

// A library of its own with one space, over all of it joined, and what a person does in its sidebar: its rows by the names
// given here ("Notes", or a page's host).
final class Sidebar {
    static let apps = ["Notes": "com.apple.Notes", "TextEdit": "com.apple.TextEdit", "Calculator": "com.apple.calculator"]
    let library: Library, rig: HostedRig, space: String, root: URL
    private(set) var rows: [String: String] = [:]
    // `again`: Margin started anew over the rows of an earlier run. `linked`: Safari's copy links as Safari starts.
    init(_ name: String, again: Sidebar? = nil, linked: Bool = true) {
        if let again {
            (root, library, space, rows) = (again.root, again.library, again.space, again.rows)
        } else {
            root = tempFolder(name)
            library = Library.open(dataRoot: root, background: false)
            space = (library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"]).result as? JSONObject)?["spaceId"] as? String ?? ""
        }
        rig = HostedRig(library, names: Dictionary(uniqueKeysWithValues: Self.apps.map { ($1, $0) } + [(FakeHostWorld.safari, "Safari")]))
        rig.session.options.preparesBrowser = false
        if linked { rig.links.profiles = ["s-default"] }
        let session = rig.session, library = library
        rig.window.splitShown = {
            guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
            return (s.id, s.panes, s.vertical, [])
        }
    }
    func ends() { rig.run { [rig] in await rig.engine.quitAll() } }

    subscript(_ name: String) -> String { rows[name] ?? "" }
    func add(_ names: String...) {
        for name in names {
            var ask: JSONObject = ["windowId": 1, "target": (Self.apps[name].map { ItemTarget.app(bundleId: $0, name: name) } ?? .web(browser: "safari", profile: nil)).json]
            if Self.apps[name] == nil { ask["url"] = "https://\(name)/"; ask["title"] = name }
            rows[name] = (library.perform("addItem", ask).result as? JSONObject)?["tabId"] as? String
        }
    }
    func pick(_ name: String, in window: Int = 1) { _ = library.perform("activateTab", ["windowId": window, "tabId": self[name]]) }
    func close(_ name: String) { _ = library.perform("closeTab", ["windowId": 1, "tabId": self[name]]) }
    func split(_ names: String...) { _ = library.perform("createSplit", ["windowId": 1, "panes": names.map { self[$0] }]) }
    func pid(_ name: String) -> pid_t { rig.w.pid(Self.apps[name] ?? FakeHostWorld.safari) }
    func id(_ name: String) -> HostID { HostTarget.app(Self.apps[name] ?? "").id }
    func has(_ name: String) -> Bool { library.items().contains { $0.id == self[name] } }
    func isOpen(_ name: String) -> Bool { rig.session.open[self[name]] != nil }

    // The windows over Margin's base, the front one first: an app's by its row's name, a page's by the one it shows, any other
    // as the stand-in has it.
    var seen: [String] {
        let s = rig.session, front = Set(s.shown.values).union(s.layout[1]?.items ?? [])
        return rig.seen.map { n in
            guard let h = rig.engine.hosts.values.first(where: { $0.window == n }) else { return rig.w.name(n) }
            return h.isPage ? rows.first { front.contains($0.value) && s.open[$0.value]?.host == h.id }?.key ?? rig.w.name(n) : Self.apps.first { $0.value == h.app.bundleId }?.key ?? rig.w.name(n)
        }
    }
    // What has the keys: "Margin" itself, or an app.
    var keys: String { rig.w.front == FakeHostWorld.own ? "Margin" : rig.w.front.flatMap { rig.w.apps[$0]?.bundle }.map(FakeHostWorld.name) ?? "nobody" }
    // A row shown alone, at rest over the page, with the keys, its loader gone.
    func shows(_ name: String) -> Bool {
        let app = Self.apps[name] != nil ? name : "Safari", host = rig.session.open[self[name]]?.host
        return seen == [name] && rig.session.shown[1] == self[name] && keys == app && host.map { rig.engine.shown == $0 && rig.rests($0) } == true
            && rig.window.hosting && rig.window.showing == nil && rig.window.loading == nil && rig.window.loadingTabs.isEmpty
    }
    var launcher: Bool { seen.isEmpty && !rig.window.hosting && keys == "Margin" && rig.session.shown[1] == nil }
    func launches(_ name: String) -> Int { rig.w.calls.filter { $0 == "launch \(Self.apps[name] ?? FakeHostWorld.safari)" }.count }
    var said: String { "\(seen), \(keys) with the keys, shown \(rows.first { $0.value == rig.session.shown[1] }?.key ?? "nothing"), hosting \(rig.window.hostings), \(rig.session.done.suffix(3))" }

    // Something done, run to its end: what was over the page area at each step (a window, "…" and a loader's name, "launcher"),
    // and for how long nothing was (the page's bare ground).
    func watch(_ does: @escaping () async -> Void) -> (views: [String], bare: Double) {
        var views: [String] = [], bare = 0.0, last = rig.w.clock
        func look() {
            let win = rig.window, now = seen.isEmpty ? (win.showing ?? win.loading).map { "…\($0)" } ?? (win.hosting ? "" : "launcher") : seen.joined(separator: ", ")
            if views.last == "", now == "" { bare += rig.w.clock - last }
            last = rig.w.clock
            if views.last != now { views.append(now) }
        }
        look()
        rig.w.onClock = look
        rig.run(does)
        rig.w.onClock = nil
        look()
        return (views, bare)
    }
}

func rowsTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    rowsPickedFast()
    rowsClosed()
    rowsByThemselves()
}

// ---- one picked fast after another ----

private func rowsPickedFast() {
    let s = Sidebar("rows-fast"), w = s.rig.w
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    s.add("Notes", "TextEdit", "Calculator", "a.example", "b.example")
    let cases: [(what: String, picks: [String], after: Double)] = [
        ("three apps that don't run", ["Notes", "TextEdit", "Calculator"], 0.02), ("a page, an app and a page, Safari not running", ["a.example", "Notes", "b.example"], 0.02),
        ("three that are there", ["Calculator", "a.example", "TextEdit"], 0.02), ("three in the same instant", ["Calculator", "Notes", "a.example"], 0),
        ("one and back again", ["Notes", "a.example"], 0.01),
    ]
    for c in cases {
        let hostings = s.rig.window.hostings.count
        let did = s.watch { for p in c.picks { s.pick(p); if c.after > 0 { await w.sleep(c.after) } } }
        check("rows picked fast, \(c.what): the last one shown, with the keys", s.shows(c.picks.last!), s.said)
        check("rows picked fast, \(c.what): no launcher and no bare page on the way", did.bare < 0.02 && !s.rig.window.hostings.dropFirst(hostings).contains(false), "\(did)")
    }
    check("rows picked fast: each app started once, one passed over there at its next pick", ["Notes", "TextEdit", "Calculator", "a.example"].allSatisfy { s.launches($0) == 1 },
          "\(w.calls.filter { $0.hasPrefix("launch") })")
}

// ---- one closed, and what's shown next ----

private func rowsClosed() {
    let s = Sidebar("rows-closed"), r = s.rig, w = r.w, window = r.window
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    s.add("Notes", "TextEdit", "Calculator", "a.example", "b.example")
    for name in ["Notes", "TextEdit"] { r.run { s.pick(name) } }

    var hostings = window.hostings.count
    var did = s.watch { s.close("TextEdit") }
    check("row closed: the one used before it shown, with the keys, no launcher and no bare page on the way", s.shows("Notes") && did.bare < 0.03 && window.hostings.count == hostings,
          "\(did) \(s.said)")
    check("row closed: its app quits (Margin started it), its row gone", !w.processRuns(pid: s.pid("TextEdit")) && !s.has("TextEdit"), "\(w.calls.suffix(8))")

    // 2026-12-01 01:49:35: Calculator closed, a split of two pages next: Calculator was seen through the split's two holes for a
    // tenth of a second. Its hole goes first, and nothing of it is seen once a page is there.
    r.run { s.split("a.example", "b.example") }
    r.run { s.pick("Calculator") }
    let itsWindow = r.windowOf("com.apple.calculator"), holes = window.closedHoles.count
    var order: [String] = []
    window.onSaid = { order.append($0) }
    did = s.watch { s.close("Calculator") }
    window.onSaid = nil
    check("row closed, a split next: both pages in view, one with the keys", Set(s.seen) == ["a.example", "b.example"] && s.keys == "Safari" && r.session.layout[1]?.items.count == 2
          && did.bare < 0.03, "\(did) \(s.said)")
    check("row closed, a split next: the hole over its window closed first", order.first == "closeHole" && Array(window.closedHoles.dropFirst(holes)) == [itsWindow], "\(order) \(window.closedHoles)")
    check("row closed, a split next: none of it seen beside them", !did.views.contains { $0.contains("Calculator") && $0.contains("example") }, "\(did.views)")

    let front = r.session.shown[1] == s["a.example"] ? "a.example" : "b.example", other = front == "a.example" ? "b.example" : "a.example"
    did = s.watch { s.close(front) }
    check("row closed, half of a split: the other half alone over the whole page, never the bare page", s.shows(other) && r.session.layout[1] == nil && did.bare == 0, "\(did) \(s.said)")

    let calls = w.acts.count
    did = s.watch { s.close("Notes") }
    r.pass(1)
    check("row closed, not the one shown: what's shown not touched, that app gone", did.views == [other] && s.shows(other) && !w.processRuns(pid: s.pid("Notes"))
          && !w.acts.dropFirst(calls).contains { $0.hasPrefix("front") || $0.hasPrefix("raise") || $0.hasPrefix("keys") }, "\(did) \(w.acts.dropFirst(calls))")

    // (Its copy leaves a blank page in the window Margin has of Safari's.)
    did = s.watch { s.close(other) }
    check("row closed, a page and the last one: Margin's own page, with the keys; nothing of Safari left over it", s.launcher && s.library.items().isEmpty, "\(did) \(s.said)")

    s.add("Notes", "TextEdit")
    r.run { s.pick("TextEdit") }
    did = s.watch { s.close("TextEdit") }
    hostings = window.hostings.count
    check("row closed, the one next never opened: its loader, then it", s.shows("Notes") && did.views.contains("…Notes") && did.bare < 0.03, "\(did) \(s.said)")
    did = s.watch { s.close("Notes") }
    check("row closed, an app and the last one: Margin's own page, with the keys", s.launcher && s.library.items().isEmpty && window.hostings.dropFirst(hostings) == [false], "\(did) \(s.said)")

    // Closed before its app was there: it goes as soon as it can be asked to, and no window of its comes over what's shown.
    s.add("Notes", "Calculator")
    r.run { s.pick("Notes") }
    did = s.watch { s.pick("Calculator"); await w.sleep(0.05); s.close("Calculator"); await w.sleep(1) }
    check("row closed while its app still starts: the one before it shown again, that app gone", s.shows("Notes") && !w.processRuns(pid: s.pid("Calculator"))
          && !r.engine.isHosted(s.id("Calculator")), "\(did) \(s.said) \(w.calls.suffix(6))")

    // Its window closed by the person, its app still there with no Dock icon: it goes with its row.
    r.pass(25)
    r.run { w.personCloses(r.windowOf("com.apple.Notes")); await w.sleep(1) }
    let ran = w.processRuns(pid: s.pid("Notes"))
    r.run { s.close("Notes") }
    r.pass(1)
    check("row closed, its window closed before: its app quits with it, never left running unseen", ran && !w.processRuns(pid: s.pid("Notes")), "ran \(ran) \(w.calls.suffix(3))")

    // It asks about unsaved work instead: its row is there again, in front, for the question.
    s.add("Notes", "TextEdit")
    w.asksAtQuit = ["com.apple.TextEdit"]
    r.run { s.pick("Notes") }
    r.run { s.pick("TextEdit") }
    r.run { s.close("TextEdit"); await w.sleep(2) }
    let back = s.library.items().first { $0.value["url"] as? String == "app://com.apple.TextEdit" }?.id
    check("row closed, its app asks about unsaved work: its row back, the question in front with the keys", back != nil && r.session.shown[1] == back && r.engine.shown == s.id("TextEdit")
          && s.keys == "TextEdit"
          && s.seen.first == "TextEdit's sheet", "\(s.said)")
    w.asksAtQuit = []
}

// ---- an app that quits by itself, a window the person closes, the launcher ----

private func rowsByThemselves() {
    let s = Sidebar("rows-themselves"), r = s.rig, w = r.w, window = r.window
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    s.add("Notes", "TextEdit", "a.example")
    // Its row rests: still in the list, nothing open for it, and there again at a click. (`closes`: its red button, ⌘W, its app
    // running on with no window; it isn't started a second time then.)
    for closes in [false, true] {
        let what = closes ? "its window closed by the person" : "its app quit by the person"
        func goes(_ name: String) { if closes { w.personCloses(r.windowOf(Sidebar.apps[name]!)) } else { w.personQuits(s.pid(name)) } }
        for name in ["Notes", "TextEdit"] { r.run { s.pick(name) } }
        r.pass(25) // (a new app's next window is waited for: a splash goes, its own comes)
        var did = s.watch { goes("Notes"); await w.sleep(1) }
        check("\(what), out of sight: its row rests, what's shown not touched", did.views == ["TextEdit"] && s.shows("TextEdit") && s.has("Notes") && !s.isOpen("Notes"), "\(did) \(s.said)")
        did = s.watch { goes("TextEdit"); await w.sleep(1) }
        check("\(what), shown: its row rests, Margin's own page there with the keys", s.launcher && s.has("TextEdit") && !s.isOpen("TextEdit") && did.bare < 0.6, "\(did) \(s.said)")
        let before = s.launches("TextEdit")
        r.run { s.pick("TextEdit") }
        check("\(what): there again at a click on its row", s.shows("TextEdit") && s.launches("TextEdit") == before + (closes ? 0 : 1), "\(s.said) \(w.calls.suffix(5))")
    }
    // One closed soon after its app opened may be a splash, the app's own window still to come (3 s are given to it).
    var did = s.watch { w.personCloses(r.windowOf("com.apple.TextEdit")); await w.sleep(4) }
    check("its window closed by the person soon after it opened: its loader or Margin's own page there, never an empty one for seconds", s.launcher && !s.isOpen("TextEdit") && did.bare < 1,
          "\(did) \(s.said)")
    // Closed just as Margin moves it (the sidebar dragged): once taken for a window only out of sight, its row kept as open with
    // nothing there.
    r.run { s.pick("TextEdit") }
    r.pass(25)
    let number = r.windowOf("com.apple.TextEdit")
    w.onCall = { if $0.hasPrefix("frame \(number) ") { w.onCall = nil; w.personCloses(number) } }
    r.run { window.layout.left = 320; r.session.pageRectChanged(window); await w.sleep(1) }
    check("its window closed by the person just as Margin moves it: its row rests, Margin's own page there", w.wins[number] == nil && s.launcher && s.has("TextEdit") && !s.isOpen("TextEdit"), s.said)
    r.run { window.layout.left = HostedRig.page.minX; r.session.pageRectChanged(window) }

    // Half of a split: the other half stays where it is, with the keys; whole again at a click on its row.
    r.run { s.split("Notes", "TextEdit") }
    r.run { s.pick("TextEdit") }
    let half = w.bounds(window: r.engine.window(of: s.id("Notes")) ?? 0)
    did = s.watch { w.personQuits(s.pid("TextEdit")) }
    check("half of a split quit by the person: the other stays in its half, with the keys", s.seen == ["Notes"] && s.keys == "Notes"
          && w.bounds(window: r.engine.window(of: s.id("Notes")) ?? 0) == half && window.hosting && did.bare == 0,
          "\(did) \(s.said)")
    r.run { s.pick("TextEdit") }
    check("half of a split quit by the person: whole again at a click on its row", s.seen == ["TextEdit", "Notes"] && s.keys == "TextEdit" && r.rests(s.id("Notes"))
          && r.rests(s.id("TextEdit")), s.said)

    // The launcher (Archive, a new item): what's shown goes out of sight and stays as it is; back at once with no loader.
    r.run { s.pick("a.example") }
    let page = r.engine.shownWindow
    did = s.watch { r.session.openLauncher(windowId: 1, settings: false) }
    check("the launcher: Margin's own page with the keys, what was shown kept under it", s.launcher && did.bare < 0.03 && s.isOpen("a.example") && page.map(w.order().contains) == true,
          "\(did) \(s.said)")
    let loads = window.loadings.count, asks = r.links.asked.count
    r.run { s.pick("a.example") }
    check("the launcher: the row picked again there at once, its page not loaded again", s.shows("a.example") && window.loadings.count == loads
          && r.links.types(since: asks).allSatisfy { $0 == "hostShow" }, "\(s.said) \(r.links.types(since: asks))")
}
