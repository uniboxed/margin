// A split made from the web page that's shown: the library, the session and the real engine on the stand-in's world
// (hosted-tests.swift `HostedRig`), part of tests.swift's run. The second page's window is there already (made ahead), or
// isn't yet. As the real screen had it, 2026-11-21: a new window opens on a blank page with the keys in its address field,
// until its copy has moved the item's tab in; Safari then puts the first page's window in front of it by itself; and
// Margin's page says where its panes are once more after its layout, which brought the pane in front a second time.
import AppKit
import Foundation

func paneFrontingTests() {
    splitFromAPage("side by side", stacked: false, ahead: true)
    splitFromAPage("side by side, its window not there yet", stacked: false, ahead: false)
    splitFromAPage("stacked, its window not there yet", stacked: true, ahead: false)
}

private func splitFromAPage(_ way: String, stacked: Bool, ahead: Bool) {
    let root = tempFolder("pane-fronting")
    defer { try? FileManager.default.removeItem(at: root) }
    let library = Library.open(dataRoot: root, background: false)
    let r = HostedRig(library), w = r.w, engine = r.engine, links = r.links, session = r.session, window = r.window
    links.profiles = ["s-default"]
    if !ahead { engine.pagesAhead = nil }
    window.stackedGap = HostEngine.titleBand // (the lower page's title bar lies between the two)
    window.splitShown = {
        guard let front = session.requested[1] ?? session.shown[1], let s = library.split(ofItem: front) else { return nil }
        return (s.id, s.panes, s.vertical, [])
    }
    _ = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    for url in ["https://b.example/", "https://a.example/"] { r.run { _ = library.perform("newTab", ["windowId": 1, "url": url]) } }
    func item(_ url: String) -> String { library.items().first { $0.value["url"] as? String == url }?.id ?? "" }
    let a = item("https://a.example/"), b = item("https://b.example/")
    let first = HostTarget.safariWindow("s-default").id, second = HostTarget.safariWindow("s-default", .pane(1)).id
    let mine = engine.window(of: first) ?? 0
    guard session.shown[1] == a, r.seen == [mine], r.rests(first) else { return check("a page put beside another (\(way)): set up", false, "\(session.done.suffix(4)) \(w.seen)") }

    // What was so as the new pane's loader went: its tab in its window, that page given the keys, its toolbar gone.
    var tabs: Set<Int> = [], lifted: (tab: Bool, keys: Bool, bare: Bool)?
    links.onHostShow = {
        guard let n = int(links.asked.last?.payload["windowId"]).flatMap({ links.windows[$0] }) else { return }
        tabs.insert(n)
        if n != mine { w.orderIn(mine) }
    }
    window.onPaneLoading = {
        let said = window.paneLoadingsSaid
        guard lifted == nil, said.last?.item == nil, said.dropLast().last?.item == b, let n = engine.window(of: second) else { return }
        lifted = (tabs.contains(n), w.pageFocused.contains(n), !w.toolbars.contains(n))
    }
    let asks = links.asked.count
    r.run { _ = library.perform("createSplit", ["windowId": 1, "panes": [a, b], "axis": stacked ? "vertical" : "horizontal"]) }
    let its = engine.window(of: second) ?? 0
    check("a page put beside another (\(way)): both in their panes, the new one in front with the keys", engine.shown == second && engine.visible.count == 2 && r.rests(first)
          && r.rests(second) && r.seen == [its, mine] && w.keys == its, "\(engine.visible) \(w.seen), keys \(w.keys ?? 0)")
    let panes = window.paneLayout?.panes.map(\.rect) ?? []
    check("a page put beside another (\(way)): ...where Margin's page has its panes",
          panes.count == 2 && engine.visible[first]?.rect == panes.first && engine.visible[second]?.rect == panes.last, "\(panes)")
    let made = links.asked.dropFirst(asks).filter { $0.type == "newWindow" }
    if ahead {
        check("a page put beside another (\(way)): ...at once: no window made for it, no loader", made.isEmpty && !window.paneLoadingsSaid.contains { $0.item != nil } && tabs.contains(its),
              "\(made.count) \(window.paneLoadingsSaid.map { $0.item ?? "none" })")
    } else {
        check("a page put beside another (\(way)): ...its loader up until its own page is in it, with the keys and no toolbar", lifted.map { $0.tab && $0.keys && $0.bare } == true
              && window.paneLoadingsSaid.last?.item == nil, "\(String(describing: lifted)) \(window.paneLoadingsSaid.map { $0.item ?? "none" })")
        // (About 400 ms of each first open went into a full screen and out of it, decisions/2026-12-18-route27-panes.md.)
        check("a page put beside another (\(way)): ...one window made for it, an ordinary one",
              made.count == 1 && made[0].payload["fullscreen"] as? Bool != true && !links.types(since: asks).contains("setWindowState"), "\(made.map(\.payload))")
    }
    // Margin's page says its panes again: nothing of it moves, and none is raised.
    r.pass(1)
    let mark = w.acts.count
    r.run { session.pageRectChanged(window) }
    check("a page put beside another (\(way)): ...the panes said again: neither window touched", w.acts.count == mark && r.seen == [its, mine] && w.keys == its, "\(w.acts.dropFirst(mark)) \(w.seen)")
}
