// A split restored at Margin's launch (2026-12-01 00:11:59, Tirth's Mac), part of tests.swift's run: the real engine
// on the stand-in world, the stand-in Safari copies, in the launch's order. Safari isn't running: Margin starts it
// (counted as Margin's), its copies link only after a while and their first link lists the windows Safari restored
// (swept); the split shown last is laid out, its main pane in the profile's main window; then the copy's link drops
// (its background started again: "closed by the extension (1001 going away)") and comes back with a new epoch while the
// pane's window is asked for. What the real log had: Safari's menu pressed for a profile that had Margin's window, the
// new link swept as Safari's first, Margin's own main window closed, the split's main tab "Window not found", the pane's
// item shown alone in a new main window under the split's boxes. Now: no press (the copy relinks by itself), nothing of
// a later link swept, the split shown whole; and the split laid out again when its main window goes mid-way.
import AppKit
import Foundation

func launchSplitTests() {
    for relink in [Relink.sameIds, .newIds] { launchSplitRun(relink) }
    launchSplitMainGone()
}

private enum Relink {
    case sameIds // the copy's window ids kept across its new link; a window of the person's (a link from another app) listed
    case newIds // the copy's ids of its windows new at its new link (as the log's closes suggest: both "Window not found")
}

private struct LaunchRig {
    let w: FakeHostWorld
    let engine: HostEngine
    let links: FakeHostedLinks
    let session: HostedSession
    let window: FakeHostedWindow
    let library: Library
    let a: String, b: String, split: String
    let copy: () -> [Int: Int]
    let setCopy: (Int, Int) -> Void
    let run: (@escaping () async -> Void) -> Void
}

// The library of the last session (made with no session over it, as Margin left it at its quit): one space, two web
// pages of the default profile in a split, its second pane the item shown last. Then a session and an engine as at a
// launch, Safari not running, the copies not linked, a stand-in Margin window in full screen.
private func launchRig(_ name: String) -> LaunchRig {
    let dataRoot = tempFolder(name)
    let library = Library.open(dataRoot: dataRoot, background: false)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "l\(n)x" } }
    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    for url in ["https://a.example/", "https://b.example/"] { _ = library.perform("addItem", ["spaceId": home, "windowId": 1, "url": url, "title": url]) }
    func item(_ url: String) -> String { library.items(space: home).first { $0.value["url"] as? String == url }?.id ?? "" }
    let a = item("https://a.example/"), b = item("https://b.example/")
    _ = library.perform("createSplit", ["windowId": 1, "panes": [a, b]])
    _ = library.perform("activateTab", ["windowId": 1, "tabId": b])
    let w = FakeHostWorld()
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    let clock = 1000.0
    session.now = { clock }
    session.options.preparesBrowser = false // (the item shown last alone: its show starts Safari and waits for its copy)
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.requestSafariWindow = { await session.requestSafariWindow($0) }
    engine.requestRoleWindow = { await session.requestSafariWindow($0, role: $1) }
    engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
    engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
    engine.safariLinked = { await session.safariLinked($0) }
    engine.onEvent = { session.hostEvent($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.hostedWindows = { session.hostedWindows($0) }
    engine.onMinimum = { session.minimum($0) }
    final class Box { var windows: [Int: Int] = [:] }
    let box = Box()
    links.onNewWindow = { id, _ in
        guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
        w.apps[pid]?.windows.append(n)
        box.windows[id] = n
    }
    links.onSetWindowState = { id, on in
        guard let n = box.windows[id], let pid = w.wins[n]?.pid else { return }
        w.applyFullScreen(pid: pid, window: n, on)
    }
    links.onCloseWindow = { id in if let n = box.windows.removeValue(forKey: id) { w.closeWindow(n) } }
    window.splitShown = {
        guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
        return (s.id, s.panes, s.vertical, [])
    }
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }
    return LaunchRig(w: w, engine: engine, links: links, session: session, window: window, library: library, a: a, b: b,
                     split: library.split(ofItem: a)?.id ?? "", copy: { box.windows }, setCopy: { box.windows[$0] = $1 }, run: run)
}

private func launchSplitRun(_ relink: Relink) {
    let label = relink == .sameIds ? "its ids kept" : "its ids new"
    let r = launchRig("launch-split-\(relink == .sameIds ? "same" : "new")")
    let w = r.w, links = r.links, session = r.session, engine = r.engine
    var lines: [String] = []
    let echo = Diagnostics.echo
    Diagnostics.echo = { lines.append($0) }
    defer { Diagnostics.echo = echo }
    let safari = HostTarget.safariWindow("s-default").id, pane1 = HostTarget.safariWindow("s-default", .pane(1)).id
    // The copies: Safari's own copies link a while after Safari starts (the default profile's with the window Safari
    // restored, 5; another profile's too), and the poll sweeps them then. Later the default profile's link drops as its
    // main window is made, and comes back by itself a few looks later (unless a press brought it at once).
    enum Phase { case starting, linked, dropped, back }
    var phase = Phase.starting, looks = 0
    links.wakes = ["s-default"] // (a press of Safari's menu for it links it at once, a window 77 its copy lists)
    var mainCopy: Int?
    var relinkLooks = 0
    // The copy's link back with a new epoch: the windows it lists then.
    func relinkNow() {
        guard phase == .dropped else { return }
        phase = .back
        links.epochs["s-default"] = "e2"
        if !links.profiles.contains("s-default") { links.profiles.append("s-default") }
        let main = mainCopy ?? 90
        switch relink {
        case .sameIds:
            // (Margin's main window, and one of the person's: a link from another app opened it.)
            links.restored["s-default"] = [main, 300]
        case .newIds:
            // (The same windows under new ids: Margin's main window is 190 to its copy now.)
            if let n = r.copy()[main] { r.setCopy(190, n) }
            links.restored["s-default"] = [190]
        }
        links.windowsOf["s-default"] = links.restored["s-default"] ?? []
    }
    let sleep = session.sleep
    session.sleep = { s in
        looks += 1
        if phase == .starting, !w.running(bundleId: "com.apple.Safari").isEmpty, looks >= 3 {
            phase = .linked
            links.profiles = ["s-default", "s-work"]
            links.restored = ["s-default": [5], "s-work": []]
            // (5: the window Safari started with, to its copy.)
            if let pid = w.running(bundleId: "com.apple.Safari").first?.pid, let n = w.apps[pid]?.windows.first { r.setCopy(5, n) }
            session.sweepRestoredSafariWindows() // (the shell's poll at the first link)
        }
        if phase == .dropped { relinkLooks += 1; if relinkLooks >= 3 { relinkNow() } }
        await sleep(s)
    }
    links.onMenuOpen = { _ in
        // (Safari's menu pressed: the copy links again through the window it opens, its list as above plus that window.)
        relinkNow()
        links.restored["s-default", default: []].append(77)
    }
    links.onNewWindow = { [onNew = links.onNewWindow] id, payload in
        onNew?(id, payload)
        if mainCopy == nil {
            mainCopy = id
            // (The main window made, then the copy's background starts again: its link drops.)
            if phase == .linked {
                phase = .dropped
                links.profiles.removeAll { $0 == "s-default" }
            }
            return
        }
        // (The shell's poll between the copy's new link and the pane's window: 2026-12-01 00:12:06.658.)
        session.sweepRestoredSafariWindows()
    }

    // ---- Margin opened by hand: the split shown last, shown again (Safari started by Margin as its main pane opens) ----
    check("launch split (\(label)): set up: a split of two web pages, its second the item shown last", !r.split.isEmpty
          && r.library.items().contains { $0.id == r.b && $0.value["selected"] as? Bool == true }, "\(r.library.items().map { $0.value })")
    session.resumeLast(r.window)
    r.run {}
    let closes = links.asked.filter { $0.type == "closeWindow" }.map { int($0.payload["windowId"]) ?? -1 }
    check("launch split (\(label)): Safari started by Margin, its restored window swept at its copy's first link",
          engine.launchedPid(bundleId: safariIdentifier) != nil && closes.first == 5 && lines.contains { $0.contains("Safari started by Margin: 1 window(s) it restored") },
          "\(closes) \(lines.filter { $0.contains("restored") })")
    check("launch split (\(label)): its copy's link dropped and back: Safari's menu never pressed (a window Margin made of it hosted: its copy relinks by itself)",
          phase == .back && links.menuOpens.isEmpty && lines.contains { $0.contains("its own link waited for, Safari's menu not pressed") },
          "\(phase) \(links.menuOpens) \(lines.filter { $0.contains("Safari profile") })")
    check("launch split (\(label)): nothing of its new link swept: Margin's own main window and the person's window never closed",
          !closes.contains(190) && !closes.contains(mainCopy ?? 90) && !closes.contains(300) && closes == [5],
          "\(closes)")
    let l = session.layout[1]
    check("launch split (\(label)): the split shown whole, each pane's tab in its own window, the pane picked focused",
          l?.split == r.split && l?.main == r.a && l?.extras.map(\.item) == [r.b] && engine.visible.count == 2 && engine.isHosted(safari) && engine.isHosted(pane1)
          && session.shown[1] == r.b && session.open[r.a]?.host == safari && session.open[r.b]?.host == pane1,
          "\(String(describing: l)) \(engine.visible) \(String(describing: session.shown[1]))")
    // The session and the page agree: the page lays out the split for the item in front; the session's layout is it.
    check("launch split (\(label)): the session and the page agree (the page's split is the session's layout, never one item under its boxes)",
          r.window.paneLayout?.split == l?.split && r.window.paneLayout?.panes.count == 2, "\(String(describing: r.window.paneLayout?.split))")
    hostRun { await engine.quitAll() }
}

// The split's main window gone while its tab was asked for (its copy answering "Window not found", the engine's poll
// finding the window gone): laid out again, main's window opened again, the pane's window kept and its tab shown.
private func launchSplitMainGone() {
    let r = launchRig("launch-split-gone")
    let w = r.w, links = r.links, session = r.session, engine = r.engine
    var lines: [String] = []
    let echo = Diagnostics.echo
    Diagnostics.echo = { lines.append($0) }
    defer { Diagnostics.echo = echo }
    let safari = HostTarget.safariWindow("s-default").id, pane1 = HostTarget.safariWindow("s-default", .pane(1)).id
    // (Safari restores no window of its own as it starts: only Margin's are placed.)
    w.onStartedWindow = { [unowned w] n in if w.wins[n].flatMap({ w.apps[$0.pid]?.bundle }) == "com.apple.Safari" { w.closeWindow(n) } }
    links.profiles = ["s-default"]
    var shows = 0
    links.showAnswer = { payload in
        guard payload["itemId"] as? String == r.a else { return nil }
        shows += 1
        guard shows == 1, let n = engine.hosts[safari]?.window else { return nil }
        // (Its window gone as its tab is asked for; the engine's polls find it gone and close its item, as at 00:12:09.)
        w.closeWindow(n)
        for _ in 0..<12 where engine.isHosted(safari) {
            engine.poll()
            await w.sleep(0.25)
        }
        return "Invalid call to tabs.create(). Window not found."
    }
    let mark = links.asked.count
    session.resumeLast(r.window)
    r.run {}
    let windowsAsked = links.asked.dropFirst(mark).filter { $0.type == "newWindow" }.count
    let l = session.layout[1]
    check("launch split, main gone mid-way: laid out again (said), main's window opened again, both panes shown",
          shows == 2 && windowsAsked == 3 && l?.split == r.split && l?.main == r.a && l?.extras.map(\.item) == [r.b] && engine.isHosted(safari) && engine.isHosted(pane1)
          && engine.visible.count == 2 && lines.contains { $0.contains("its window went while the split was laid out: laid out again") },
          "\(shows) \(windowsAsked) \(String(describing: l)) \(engine.visible) \(lines.filter { $0.contains("split") })")
    check("launch split, main gone mid-way: the pane's window kept (never closed with its profile's main window), said so",
          !links.asked.dropFirst(mark).contains { $0.type == "closeWindow" } && lines.contains { $0.contains("pane1: kept, its profile's main window gone") }
          && !lines.contains { $0.contains("closed with its profile's main window") },
          "\(links.types(since: mark)) \(lines.filter { $0.contains("pane1") })")
    check("launch split, main gone mid-way: never a pane alone under the split's boxes (the session's layout the page's split)",
          r.window.paneLayout?.split == l?.split && session.shown[1] == r.b, "\(String(describing: session.shown[1]))")
    hostRun { await engine.quitAll() }
}
