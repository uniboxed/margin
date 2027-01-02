// Margin's start with what it showed last, part of tests.swift's run: an app, a page, a split of either, Safari started by
// Margin and its copy linking late, one half that can't open, the item gone meanwhile. From the window's first frame its own
// loader is there until it is, never the launcher and never the bare page (rows-tests.swift `Sidebar`, `watch`).
//
// And the start of 2026-12-01 00:11:59: a split of two pages, Safari listing a window it had restored, the copy's link
// dropping ("closed by the extension (1001 going away)") as the split's first window was made and back with a new epoch.
// Safari's menu was pressed for a profile that had Margin's window, the new link swept as if it was Safari's first, Margin's
// own window closed, and one page shown alone under the split's boxes. The copy links again by itself, and nothing of a later
// link is swept.
import AppKit
import Foundation

func launchTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    let old = Sidebar("launch")
    defer { try? FileManager.default.removeItem(at: old.root) }
    old.add("Notes", "TextEdit", "a.example", "b.example", "c.example", "d.example")
    old.split("Notes", "a.example")
    old.split("b.example", "c.example")
    launchShowsLast(old)
    for newIds in [false, true] { launchRelinks(old, newIds) }
    launchMainGone(old)
}

// The item Margin showed last, as it was left at its quit; then Margin started again.
private func start(_ old: Sidebar, last: String, linked: Bool = true, _ as: (Sidebar) -> Void = { _ in }) -> (s: Sidebar, views: [String], bare: Double) {
    old.pick(last)
    let s = Sidebar("launch", again: old, linked: linked)
    `as`(s)
    s.rig.session.resumeLast(s.rig.window)
    let did = s.watch {}
    return (s, did.views, did.bare)
}
// (Safari's copy links so long after Margin's start.)
private func links(_ s: Sidebar, after seconds: Double) {
    s.rig.w.after(seconds) { s.rig.links.profiles = ["s-default"]; s.rig.session.linkChanged(profile: "s-default") }
}

private func launchShowsLast(_ old: Sidebar) {
    let cases: [(what: String, last: String, shown: [String], late: Bool)] = [
        ("an app", "TextEdit", ["TextEdit"], false), ("a page", "d.example", ["d.example"], false), ("a page, Safari's copy linking 3 s late", "d.example", ["d.example"], true),
        ("a split of an app and a page", "Notes", ["Notes", "a.example"], false), ("a split of an app and a page, Safari's copy linking 3 s late", "a.example", ["a.example", "Notes"], true),
        ("a split of two pages", "c.example", ["c.example", "b.example"], false), ("a split of two pages, Safari's copy linking 3 s late", "b.example", ["b.example", "c.example"], true),
    ]
    for c in cases {
        let (s, views, bare) = start(old, last: c.last, linked: !c.late) { if c.late { links($0, after: 3) } }
        let r = s.rig, hosts = c.shown.compactMap { r.session.open[s[$0]]?.host }
        check("start, \(c.what): shown as it was, the one used last with the keys", s.seen == c.shown && r.session.shown[1] == s[c.last] && s.keys == (Sidebar.apps[c.last] == nil ? "Safari" : c.last)
              && hosts.count == c.shown.count && hosts.allSatisfy { r.rests($0) }, "\(views) \(s.said)")
        check("start, \(c.what): its loader from the first frame, no launcher and no bare page before it", r.window.hostings == [true] && bare < 0.02 && r.window.showing == nil
              && r.window.loading == nil && r.links.menuOpens.isEmpty, "\(views) bare \(bare) \(r.window.hostings)")
        s.ends()
    }
    // An app deleted since: the page beside it all the same, that half saying so. Its row stays.
    var (s, views, _) = start(old, last: "Notes") { $0.rig.w.installed.remove("com.apple.Notes") }
    check("start, a split whose app is gone from the Mac: the page beside it shown, with the keys", s.seen == ["a.example"] && s.keys == "Safari" && s.rig.window.hosting
          && s.rig.window.panesUnopenedSaid.last == [s["Notes"]], "\(views) \(s.said)")
    s.ends()
    // The row shown last removed since (on another device): the one used before it.
    for name in ["TextEdit", "d.example"] { old.pick(name) }
    old.close("d.example")
    (s, views, _) = start(old, last: "")
    check("start, the item shown last gone: the one used before it", s.shows("TextEdit"), "\(views) \(s.said)")
    s.ends()
}

// `newIds`: the copy gives its windows new ids at its new link (else they're kept, and a window of the person's is listed too).
private func launchRelinks(_ old: Sidebar, _ newIds: Bool) {
    let what = "start, the copy's link lost on the way (\(newIds ? "its windows' ids new" : "their ids kept"))"
    var lines: [String] = []
    Diagnostics.echo = { lines.append($0) }
    defer { Diagnostics.echo = { _ in } }
    var main: Int?
    let (s, views, _) = start(old, last: "c.example", linked: false) { s in
        let r = s.rig, w = r.w, links = r.links, session = r.session
        w.windowless.remove(FakeHostWorld.safari) // (Safari starts with a window it restored: 5, to its copy)
        links.wakes = ["s-default"]
        func link(_ epoch: String, _ restored: [Int]) {
            (links.profiles, links.epochs["s-default"]) = (["s-default"], epoch)
            (links.restored["s-default"], links.windowsOf["s-default"]) = (restored, restored)
            session.linkChanged(profile: "s-default")
            session.sweepRestoredSafariWindows() // (the shell's regular look)
        }
        let closes = links.onCloseWindow, makes = links.onNewWindow
        links.onCloseWindow = { id in if id == 5 { links.windowsOf["s-default"] = []; w.closeWindow(r.windowOf(FakeHostWorld.safari)) } else { closes?(id) } }
        links.onNewWindow = { id, payload in
            makes?(id, payload)
            guard main == nil else { return session.sweepRestoredSafariWindows() }
            main = id
            links.profiles = []
            session.linkChanged(profile: "s-default")
            w.after(0.6) { link("e2", newIds ? [190] : [id, 300]) }
        }
        w.after(1) { link("e1", [5]) }
    }
    let r = s.rig, closed = r.links.asked.filter { $0.type == "closeWindow" }.map { int($0.payload["windowId"]) ?? -1 }
    check("\(what): both pages in view, each in its half", s.seen == ["c.example", "b.example"] && s.keys == "Safari"
          && ["c.example", "b.example"].allSatisfy { r.session.open[s[$0]].map { r.rests($0.host) } == true }, "\(views) \(s.said)")
    check("\(what): Safari's own restored window closed, never Margin's or the person's", main != nil && closed == [5], "\(closed)")
    check("\(what): waited for, no window opened through Safari's menu", r.links.menuOpens.isEmpty && lines.contains { $0.contains("its own link waited for, Safari's menu not pressed") || $0.contains("asked again once its copy's link is back") },
          "\(r.links.menuOpens) \(lines.filter { $0.contains("rofile") })")
    check("\(what): what the session shows is the split the page draws", r.session.layout[1]?.split == s.library.split(ofItem: s["b.example"])?.id
          && r.window.paneLayout?.split == r.session.layout[1]?.split, "\(String(describing: r.session.layout[1]))")
    s.ends()
}

// Its first window gone as its page is asked for ("Window not found", 2026-12-01 00:12:09): laid out again in a new one, the
// other half's window kept, never one page alone under the split's boxes.
private func launchMainGone(_ old: Sidebar) {
    var shows = 0
    let (s, views, _) = start(old, last: "c.example") { s in
        let r = s.rig, first = s["b.example"]
        r.links.showAnswer = { payload in
            guard payload["itemId"] as? String == first else { return nil }
            shows += 1
            guard shows == 1, let n = r.engine.hosts[HostTarget.safariWindow("s-default").id]?.window else { return nil }
            r.w.closeWindow(n)
            await r.w.sleep(2)
            return "Invalid call to tabs.create(). Window not found."
        }
    }
    let r = s.rig
    check("start, a window of the split gone on the way: both pages in view after all, each in its half", shows == 2 && s.seen == ["c.example", "b.example"]
          && ["c.example", "b.example"].allSatisfy { r.session.open[s[$0]].map { r.rests($0.host) } == true },
          "\(shows) \(views) \(s.said)")
    check("start, a window of the split gone on the way: the other half's never closed", !r.links.types().contains("closeWindow"), "\(r.links.types())")
    s.ends()
}
