// A window the person closes while Margin brings it back (fix/mac-was-shown), part of tests.swift's run: an
// already-shown host, an ordinary window on the route from macOS 27, in place in Margin's Space but not on screen, its
// app brought forward by the reconciler (its first rung). Tirth's rule (2026-11-17): a window the person closes closes
// its item, it's never reopened. So a close mid-way is a shown host's close: another main window of its app's adopted
// if one comes within the grace, else its item closed (`windowClosed`), never unshown (its item kept with no page, the
// next pick bringing the app back), reopened or failed. (The old route's re-placements into full screen, a host
// `preparing` again: its window out of full screen by itself, a member placed again for a moved page area, brought back
// from no Space or a Desktop by a move, placed again after it stayed off screen, were its own: gone with it.)
//
// The person's close lands at the correction's first call to the window manager (the stand-in's `onCall`: its app
// unhidden), and the poll runs on its own clock while the operation waits, as the real Mac's timer does.
import AppKit
import Foundation
import MarginCore

func closedWhilePlacedTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-closed-while-placed-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    func placed(_ rect: CGRect) -> HostPlacement { HostPlacement(page: rect, area: FakeHostWorld.display) }
    let textEdit = HostTarget.app("com.apple.TextEdit")
    var made = 0
    func world() -> (FakeHostWorld, HostEngine) {
        made += 1
        let w = FakeHostWorld()
        let url = folder.appendingPathComponent("\(made)/\(HostMarker.fileName)")
        let e = HostEngine(system: w, marker: url, pid: 1)
        return (w, e)
    }
    func open(_ e: HostEngine) -> HostResult? {
        hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func window(_ w: FakeHostWorld) -> Int { w.running(bundleId: "com.apple.TextEdit").first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    // What the poll queued, run to its end (the page area as it is: nothing placed).
    func barrier(_ e: HostEngine) { _ = hostRun { await e.activateShown(at: nil); return true } }

    final class Seen {
        var events: [HostEvent] = []
        var closedAt: Double?
        var itemClosedAt: Double? // (when its item was closed, on the stand-in's clock)
        var mark = 0 // (calls before the close)
        var phase: HostEngine.Phase?
        var call: String?
        var replacement: Int?
        var lines: [String] = []
        var echo: ((String) -> Void)?
    }
    // The person closes its window at the correction's first call to the window manager (shown when armed, its app
    // brought forward then: unhidden); `replace`: its app opens another main window right after (a document app's next
    // one), within the grace.
    func arm(_ w: FakeHostWorld, _ e: HostEngine, _ n: Int, replace: Bool = false) -> Seen {
        let seen = Seen()
        e.onEvent = { seen.events.append($0); if case .windowClosed = $0, seen.itemClosedAt == nil { seen.itemClosedAt = w.clock } }
        seen.echo = Diagnostics.echo
        Diagnostics.echo = { [echo = seen.echo] in seen.lines.append($0); echo?($0) }
        let pid = w.wins[n]?.pid ?? 0
        let shownWhenArmed = e.hosts[textEdit.id]?.phase == .shown
        var lastPoll = -1.0
        w.onCall = { call in
            guard seen.closedAt == nil, shownWhenArmed, call == "unhide \(pid)" else { return }
            seen.closedAt = w.clock
            seen.mark = w.calls.count
            seen.phase = e.hosts[textEdit.id]?.phase
            seen.call = call
            w.closeWindow(n)
            if replace {
                // (On screen as the window server lists it: a window never ordered in is a spare, never a main one; the
                // stand-in's blank display, kept until its window is placed, shows it too.)
                w.autoOnScreen = true
                w.blank = false
                w.blankUntilPlaced = false
                let r = w.nextWindow
                w.nextWindow += 1
                w.wins[r] = FakeHostWorld.Win(pid: pid, spaces: [w.current], frame: FakeHostWorld.defaultFrame) // (where its app opens it: the current Space, as replacesWindow's)
                w.apps[pid]?.windows.append(r)
                w.main[pid] = r
                seen.replacement = r
            }
            // (The poll's timer, from now on, as the operation waits.)
            w.onClock = {
                guard w.clock - lastPoll >= 0.1 else { return }
                lastPoll = w.clock
                e.poll()
            }
        }
        return seen
    }
    // After the trigger: the poll's looks and what they queue, the clock on past the grace (10 s of it at most: the
    // failing step's own waits, 3 s, then the grace). The poll's Task may reach the engine's serial queue after a turn's
    // own work on a loaded Mac (the full run, CI): turned until it's done or 10 s of real time are over.
    func settle(_ w: FakeHostWorld, _ e: HostEngine, _ seen: Seen) {
        let until = Date().addingTimeInterval(10)
        var turns = 0
        while turns < 100 || Date() < until {
            if seen.events.contains(.windowClosed(textEdit.id)) || seen.replacement.map({ r in e.hosts[textEdit.id]?.window == r && e.hosts[textEdit.id]?.phase == .shown }) == true { break }
            if turns < 100 { w.clock += 0.1 }
            turns += 1
            e.poll()
            barrier(e)
        }
        w.onClock = nil
        w.onCall = nil
        Diagnostics.echo = seen.echo
    }
    func after(_ seen: Seen, _ w: FakeHostWorld) -> ArraySlice<String> { w.calls[min(seen.mark, w.calls.count)...] }
    // The rule's outcome: still shown when it closed, as its app was brought forward (the case this is), its item closed
    // once the grace is over (no other main window of its app's came), never unshown, failed or reopened.
    func closedItem(_ name: String, _ seen: Seen, _ w: FakeHostWorld, _ e: HostEngine) {
        let id = textEdit.id
        let closedAt = seen.events.firstIndex(of: .windowClosed(id))
        let bad = seen.events.filter { if case .unshown(id) = $0 { return true }; if case .failed(id, _, _) = $0 { return true }; return false }
        check("closed while brought back (\(name)): the person's close came while its app was brought forward, still shown", seen.closedAt != nil && seen.phase == .shown,
              "\(String(describing: seen.closedAt)) \(String(describing: seen.phase)) \(seen.call ?? "no call")")
        check("closed while brought back (\(name)): its item closed (windowClosed), forgotten; never unshown, failed or reopened",
              closedAt != nil && e.hosts[id] == nil && bad.isEmpty && !after(seen, w).contains { $0.hasPrefix("reopen") },
              "closed at \(seen.closedAt ?? -1), its item at \(seen.itemClosedAt ?? -1) \(seen.events) \(after(seen, w).filter { $0.hasPrefix("reopen") }) \(seen.lines.filter { $0.contains(id.raw) }.suffix(10))")
    }
    func adopted(_ name: String, _ seen: Seen, _ w: FakeHostWorld, _ e: HostEngine) {
        let id = textEdit.id
        let bad = seen.events.filter { if case .unshown(id) = $0 { return true }; if case .windowClosed(id) = $0 { return true }; return false }
        check("closed while brought back (\(name)), another main window of its app's within the grace: that one adopted and shown, its item kept; never unshown or closed",
              seen.phase == .shown && seen.replacement != nil && e.hosts[id]?.window == seen.replacement && bad.isEmpty,
              "\(String(describing: seen.phase)) \(String(describing: e.hosts[id]?.window)) \(String(describing: seen.replacement)) \(seen.events) \(seen.lines.filter { $0.contains(id.raw) }.suffix(10))")
    }

    // ---- in place but not on screen (right after its show): its app brought forward (the reconciler's first rung) ----
    for replace in [false, true] {
        let (w, e) = world()
        w.staged = true
        w.autoOnScreen = true
        _ = open(e)
        let n = window(w)
        let seen = arm(w, e, n, replace: replace)
        w.minimized = [n] // (off screen in Margin's Space, the current one; Margin's window on screen)
        e.poll(); barrier(e)
        e.poll(); barrier(e)
        settle(w, e, seen)
        if replace { adopted("in place, not on screen", seen, w, e) } else { closedItem("in place, not on screen", seen, w, e) }
    }
}
