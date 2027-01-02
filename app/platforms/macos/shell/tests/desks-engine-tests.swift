// The windowed engine with several of Margin's windows, each on a Desktop of its own (HostEngine.swift "what's in view on
// Margin's other Desktops"), on the stand-in's world, part of tests.swift's run: what each shows stays in view there as the
// person goes from one to the other; one browser with pages in two; an item asked for in another; one closed, its Desktop
// taken away; an app that quits there; all of Margin hidden, and quit.
import AppKit
import Foundation
import MarginCore

private extension HostRig {
    static let settles = 0.6
    // ⌘N: another window of Margin's, on a Desktop of its own, which is shown; empty.
    func newMargin(_ n: Int) { world.anotherMargin(n); goes(to: n) }
    // The person goes to that one, by a swipe: macOS first, then the shell (`deskInUse`) and the session.
    func goes(to n: Int) {
        world.personSwipes(to: world.marginDesks[n]!)
        turns(to: n)
    }
    // By ⌘` or the Dock: the shell first, macOS a moment later.
    func goesByKey(to n: Int) {
        let world = world
        world.after(0.12) { world.personSwipes(to: world.marginDesks[n]!) }
        turns(to: n)
    }
    func turns(to n: Int) {
        margin.base = world.marginBases[n]!
        hostRun { [self] in
            await engine.turn(to: n, marginWindow: margin.base)
            margin.settle()
            await world.sleep(HostRig.settles)
        }
    }
    func desk(of name: String) -> [UInt64] { world.spaces(window: window(name)) ?? [] }
    // On which of Margin's Desktops each lies, and whether any of them was hidden, parked or moved in between.
    func lies(_ name: String, on n: Int) -> Bool { desk(of: name) == [world.marginDesks[n]!] && world.orderedIn(window: window(name)) == true && !world.hidden.contains(pid(name)) }
}

func desksEngineTests() {
    let quiet = { (calls: [String]) in !calls.contains { $0.hasPrefix("hide") || $0.hasPrefix("terminate") || $0.hasPrefix("launch") || $0.hasPrefix("copy") } }

    // An app in each: every one stays in view on its own, whichever is shown, and nothing is done to it as the person goes.
    do {
        let r = HostRig()
        r.open("Notes")
        r.newMargin(1)
        r.shows("desks: a new window of Margin's: empty, on its own Desktop")
        check("desks: ...what the other shows is in view there still", r.lies("Notes", on: 0) && r.engine.pidsApart == [r.pid("Notes")], "\(r.desk(of: "Notes"))")
        r.open("TextEdit")
        r.shows("desks: an app opened in it is over its page", "TextEdit")
        check("desks: ...on that one's Desktop, the other's app where it was", r.lies("TextEdit", on: 1) && r.lies("Notes", on: 0), "\(r.desk(of: "TextEdit")) \(r.desk(of: "Notes"))")
        let first = r.frame("Notes"), second = r.frame("TextEdit")
        let back = r.during { r.goes(to: 0) }
        r.shows("desks: back to the first by a swipe: its app there, in front with the keys", "Notes")
        check("desks: ...nothing hidden, opened again or put away, no loader", quiet(back.calls) && !back.told.contains { $0.hasPrefix("parked") || $0.hasPrefix("opened") } && r.loading.last == "", "\(back)")
        check("desks: ...neither window moved", r.frame("Notes") == first && r.frame("TextEdit") == second && r.lies("TextEdit", on: 1), "\(r.at("Notes")) \(r.at("TextEdit"))")
        let there = r.during { r.goesByKey(to: 1) }
        r.shows("desks: to the second by a key: its app there, in front with the keys", "TextEdit")
        check("desks: ...the first one's as it was", quiet(there.calls) && r.lies("Notes", on: 0) && r.frame("Notes") == first, "\(there)")
        // On the way by a key, the app of the one left is told as in front once more: no way back for that. With both in view, on two
        // displays, a press there is its window's.
        do {
            var used: [Int] = []
            r.engine.inUseThere = { used.append($0) }
            hostRun { await r.engine.turn(to: 0, marginWindow: r.world.marginBases[0]!) }
            r.engine.frontChanged(r.pid("TextEdit"))
            check("desks: on the way to another one, the app left in front still: it's gone to all the same", used.isEmpty, "\(used)")
            hostRun { await r.engine.turn(to: 1, marginWindow: r.world.marginBases[1]!) }
            r.world.elsewhere = [r.world.marginDesks[0]!]
            r.engine.frontChanged(r.pid("Notes"))
            check("desks: both shown, on two displays: an app in front in the other's is that window in use", used == [r.world.marginBases[0]!], "\(used)")
            r.world.elsewhere = []
            r.pass(1)
        }
        // The person's on the first one by now, the session's turn to it still to come: the page left isn't brought back in front.
        do {
            r.engine.deskInUse = { 0 }
            r.world.front = FakeHostWorld.own
            let left = r.during { r.engine.comeBack(); r.engine.raiseShown(); r.pass(0.6) }
            check("desks: gone from, its app isn't brought in front again before the turn", left.calls.isEmpty && r.world.front == FakeHostWorld.own, "\(left) \(r.world.front)")
            var turned = 0
            r.engine.turnedThere = { turned += 1 }
            hostRun { await r.engine.turn(to: 0, marginWindow: r.world.marginBases[0]!) }
            check("desks: ...turned to, what's there can have the keys", turned == 1, "\(turned)")
            r.engine.deskInUse = nil
            r.engine.turnedThere = nil
            r.goes(to: 1)
        }
        // Another app opened there puts away that window's own one, never the other's.
        let third = r.during { r.open("Calendar") }
        r.shows("desks: another app opened in the second", "Calendar")
        check("desks: ...the first window's app untouched", r.lies("Notes", on: 0) && !third.told.contains("parked Notes"), "\(third)")
        r.goes(to: 0)
        r.shows("desks: the first shows its own still", "Notes")
        r.pass(8)
        r.shows("desks: ...and so it stays", "Notes")
        check("desks: ...the second's there still", r.lies("Calendar", on: 1), "\(r.desk(of: "Calendar"))")
    }

    // Pages of one Safari in both windows, side by side in one of them. macOS moves all of a process's windows, or none: it's
    // kept to none of the Desktops while it has some in view on both.
    do {
        let r = HostRig()
        r.open("page")
        r.newMargin(1)
        r.open("page Work")
        r.shows("desks: a page in the second window too, its browser the same", "page Work")
        check("desks: ...each on its own Desktop", r.lies("page", on: 0) && r.lies("page Work", on: 1), "\(r.desk(of: "page")) \(r.desk(of: "page Work"))")
        check("desks: ...their browser kept to neither", r.world.assigned[r.pid("page")] == nil, "\(r.world.assigned)")
        r.goes(to: 0)
        r.shows("desks: back to the first: its page", "page")
        check("desks: ...the second's there still", r.lies("page Work", on: 1), "\(r.desk(of: "page Work"))")
        r.split(["page", "page#pane1"])
        r.shows("desks: side by side in the first, of the same browser", "page", "page#pane1")
        check("desks: ...the second's untouched", r.lies("page Work", on: 1), "\(r.desk(of: "page Work"))")
        r.goesByKey(to: 1)
        r.shows("desks: to the second again", "page Work")
        r.goes(to: 0)
        r.shows("desks: ...and to the split, as it was left", "page", "page#pane1")
        check("desks: nothing was asked of its copy twice", r.copy.asked.count == 3, "\(r.copy.asked)")
        // The second's gone: the browser is the first's alone, on its Desktop.
        hostRun { await r.engine.leave(desk: 1); await r.world.sleep(0.2) }
        check("desks: ...the second closed: its page put away, said so", r.told.last == "parked page Work" && r.engine.pidsApart.isEmpty, "\(r.told.suffix(3))")
        r.shows("desks: ...the first as it was", "page", "page#pane1")
    }

    // A page's window made ahead came up over what the first shows just as the person left it: macOS makes its browser the front app
    // as they're back.
    do {
        let r = HostRig()
        r.open("page")
        r.open("Notes")
        r.newMargin(1)
        r.world.puts(r.window("page"), over: r.window("Notes"))
        let back = r.during { r.goes(to: 0) }
        r.shows("desks: another window Margin holds over what's shown there: that's in front again", "Notes")
        check("desks: ...and nobody's pick of it", !back.told.contains("brought forward page"), "\(back.told)")
    }

    // What one shows, asked for in the other.
    do {
        let r = HostRig()
        r.open("TextEdit")
        r.open("Notes")
        r.newMargin(1)
        check("desks: an app put away on one can go to another, one in view there can't by itself", r.engine.comesAlong(r.id("TextEdit"), to: 1) && !r.engine.comesAlong(r.id("Notes"), to: 1))
        r.open("Notes")
        r.shows("desks: ...and does as it's opened there", "Notes")
        check("desks: ...with its window", r.lies("Notes", on: 1), "\(r.desk(of: "Notes"))")
        r.goes(to: 0)
        r.shows("desks: ...the first has nothing then")
        r.open("page")
        r.goes(to: 1)
        r.open("page Work")
        r.goes(to: 0)
        check("desks: a page whose browser has another in view there stays", !r.engine.comesAlong(r.id("page"), to: 1) && r.engine.comesAlong(r.id("page"), to: 0))
        // Its page goes to a window of its browser's there: this one is let go of, not closed.
        let was = r.window("page")
        r.goes(to: 1)
        hostRun { await r.engine.forget(r.id("page")) }
        check("desks: ...its window let go of, there till its copy closes it", r.engine.hosts[r.id("page")] == nil && r.world.wins[was] != nil && r.engine.pidsApart.isEmpty, "\(r.engine.hosts.keys)")
        r.shows("desks: ...what's shown here untouched", "page Work")
    }

    // An app quits, or closes its window, while it's in view on the other.
    do {
        let r = HostRig()
        r.open("Notes")
        r.newMargin(1)
        r.open("TextEdit")
        let quit = r.during { r.world.personQuits(r.pid("Notes")); r.pass(1) }
        check("desks: an app that quits on the other Desktop: told, the one here as it was", quit.told.contains("quit Notes"), "\(quit.told)")
        r.shows("desks: ...", "TextEdit")
        r.goes(to: 0)
        r.shows("desks: ...its window of Margin's empty as the person is there")
        r.goes(to: 1)
        r.shows("desks: ...and back", "TextEdit")
    }

    // A window closed: what it showed goes first, its Desktop after; taken away by the person: the same, its app wherever macOS put it.
    do {
        let r = HostRig()
        r.open("Notes")
        r.newMargin(1)
        r.open("TextEdit")
        r.goes(to: 0)
        hostRun { await r.engine.leave(desk: 1) }
        r.engine.clears(1, to: 0)
        r.world.marginGoes(1)
        r.pass(1)
        r.shows("desks: the other window closed: this one as it was", "Notes")
        check("desks: ...its app on this Desktop, behind Margin's page", r.lies("TextEdit", on: 0) && r.order == "Notes, Margin, TextEdit", "\(r.desk(of: "TextEdit")) \(r.order)")
        r.open("TextEdit")
        r.shows("desks: ...and shown here as it's picked", "TextEdit")
    }
    do {
        let r = HostRig()
        r.open("Notes")
        r.newMargin(1)
        r.open("page")
        r.newMargin(2)
        r.open("page Work")
        r.goes(to: 0)
        r.world.marginGoes(2, window: true)
        hostRun { await r.engine.leave(desk: 2) }
        r.pass(1)
        r.shows("desks: a Desktop taken away with a page on it: the one in use as it was", "Notes")
        check("desks: ...the same browser's page on another where it was", r.lies("page", on: 1), "\(r.desk(of: "page"))")
        r.goes(to: 1)
        r.shows("desks: ...and shown there", "page")
    }
    // The one in use, with an app behind the one in view: macOS puts both on the person's Desktop.
    do {
        let r = HostRig()
        r.open("Notes")
        r.open("TextEdit")
        r.newMargin(1)
        r.open("Calendar")
        r.goes(to: 0)
        r.world.marginGoes(0, window: true)
        let theirs = r.world.spaces(window: r.window("Notes")) == [FakeHostWorld.desktop]
        r.goes(to: 1)
        hostRun { await r.engine.leave(desk: 0) }
        r.pass(1)
        r.shows("desks: the one in use taken away: the other as it was", "Calendar")
        check("desks: ...nothing left on the person's: the app in view there and the one behind it are on Margin's", theirs && r.lies("TextEdit", on: 1) && r.lies("Notes", on: 1), "\(theirs) \(r.desk(of: "TextEdit")) \(r.desk(of: "Notes"))")
    }

    // A browser started hidden on one, its first window there as the person is on another: out of hiding on the one in use. It came in
    // over the app in view on the first, and had the keys as the person was back (2027-01-01).
    do {
        let r = HostRig(), safari = FakeHostWorld.safari
        r.open("Notes")
        r.world.windowTakes[safari] = 2
        let pid = r.run { await r.engine.start(bundleId: safari) }??.pid ?? 0
        r.newMargin(1)
        let before = r.world.hidden.contains(pid) && r.world.windows(of: pid).isEmpty
        r.pass(3)
        let its = r.world.windows(of: pid)
        check("desks: Safari, started hidden on the first, its window there once the person is on the second: out of hiding there", before && !its.isEmpty && !r.world.hidden.contains(pid) && its.allSatisfy { r.world.spaces(window: $0) == [r.world.marginDesks[1]!] }, "\(before) \(its.map { r.world.spaces(window: $0) ?? [] }) hidden \(r.world.hidden)")
        r.shows("desks: ...behind Margin's empty page")
        r.goes(to: 0)
        r.shows("desks: ...and the app on the first is in front there still, with the keys", "Notes")
    }

    // All of Margin hidden, and back; and quit.
    do {
        let r = HostRig()
        r.open("Notes")
        r.newMargin(1)
        r.open("TextEdit")
        r.margin.hide()
        r.pass(1)
        check("desks: all of Margin hidden: what each window shows too", ["Notes", "TextEdit"].allSatisfy { r.world.orderedIn(window: r.window($0)) == false }, r.order)
        r.margin.back()
        r.pass(1)
        r.shows("desks: ...and back", "TextEdit")
        r.goes(to: 0)
        r.shows("desks: ...the other's too", "Notes")
        let ours = [r.pid("Notes"), r.pid("TextEdit")]
        r.quit()
        r.pass(1)
        check("desks: Margin quits: what it started ends with it, on every Desktop", ours.allSatisfy { !r.world.processRuns(pid: $0) }, "\(r.world.apps.keys)")
    }
}
