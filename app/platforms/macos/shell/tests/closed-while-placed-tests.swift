// A window the person closes while Margin places it again (fix/mac-was-shown), part of tests.swift's run: an
// already-shown host whose phase is `preparing` again for one of HostEngine's re-placements into full screen (its window
// left full screen by itself; placed again out of full screen first; in no Space and not put back by a move; back in
// Margin's Space but not at its frame; in place but not on screen, after its app was brought forward; still not on
// screen after Margin's Space was made current again). Tirth's rule (2026-11-17): a window the person closes closes its
// item, it's never reopened. So a close mid-way is a shown host's close: another main window of its app's adopted if
// one comes within the grace, else its item closed (`windowClosed`), never unshown (its item kept with no page, the next
// pick bringing the app back), reopened or fallen back to window mode.
//
// The person's close lands at the re-placement's first call to the window manager (the stand-in's
// `onCall`), and the poll runs on its own clock while the operation waits, as the real Mac's timer does.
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
        e.options.privateRetire = 0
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
        var replacement: Int?
        var lines: [String] = []
        var echo: ((String) -> Void)?
    }
    // The person closes its window at the re-placement's first call to the window manager (shown when armed, preparing
    // again then: placed again); `replace`: its app opens another main window right after (a document app's next one),
    // within the grace.
    func arm(_ w: FakeHostWorld, _ e: HostEngine, _ n: Int, replace: Bool = false) -> Seen {
        let seen = Seen()
        e.onEvent = { seen.events.append($0); if case .windowClosed = $0, seen.itemClosedAt == nil { seen.itemClosedAt = w.clock } }
        seen.echo = Diagnostics.echo
        Diagnostics.echo = { [echo = seen.echo] in seen.lines.append($0); echo?($0) }
        let pid = w.wins[n]?.pid ?? 0
        let shownWhenArmed = e.hosts[textEdit.id]?.phase == .shown
        var lastPoll = -1.0
        w.onCall = { _ in
            guard seen.closedAt == nil, shownWhenArmed, e.hosts[textEdit.id]?.phase == .preparing else { return }
            seen.closedAt = w.clock
            seen.mark = w.calls.count
            seen.phase = e.hosts[textEdit.id]?.phase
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
    // The rule's outcome: preparing again when it closed (the case this is), its item closed once the grace is over (no
    // other main window of its app's came), never unshown, failed, reopened or shown as a window.
    func closedItem(_ name: String, _ seen: Seen, _ w: FakeHostWorld, _ e: HostEngine) {
        let id = textEdit.id
        let closedAt = seen.events.firstIndex(of: .windowClosed(id))
        let bad = seen.events.filter { if case .unshown(id) = $0 { return true }; if case .failed(id, _, _) = $0 { return true }; return false }
        check("closed while placed again (\(name)): the person's close came while it was placed again (preparing)", seen.closedAt != nil && seen.phase == .preparing,
              "\(String(describing: seen.closedAt)) \(String(describing: seen.phase))")
        check("closed while placed again (\(name)): its item closed (windowClosed), forgotten; never unshown, failed, reopened or shown as a window",
              closedAt != nil && e.hosts[id] == nil && bad.isEmpty && !after(seen, w).contains { $0.hasPrefix("reopen") } && !seen.lines.contains { $0.contains(id.raw) && $0.contains("window mode") },
              "closed at \(seen.closedAt ?? -1), its item at \(seen.itemClosedAt ?? -1) \(seen.events) \(after(seen, w).filter { $0.hasPrefix("reopen") }) \(seen.lines.filter { $0.contains(id.raw) }.suffix(10))")
    }
    func adopted(_ name: String, _ seen: Seen, _ w: FakeHostWorld, _ e: HostEngine) {
        let id = textEdit.id
        let bad = seen.events.filter { if case .unshown(id) = $0 { return true }; if case .windowClosed(id) = $0 { return true }; return false }
        check("closed while placed again (\(name)), another main window of its app's within the grace: that one adopted and shown, its item kept; never unshown or closed",
              seen.phase == .preparing && seen.replacement != nil && e.hosts[id]?.window == seen.replacement && bad.isEmpty,
              "\(String(describing: seen.phase)) \(String(describing: e.hosts[id]?.window)) \(String(describing: seen.replacement)) \(seen.events) \(seen.lines.filter { $0.contains(id.raw) }.suffix(10))")
    }

    // ---- reenterFullScreen: its window left full screen by itself (in Margin's Space, at its own frame): back into full screen ----
    for replace in [false, true] {
        let (w, e) = world()
        w.tilesOn = true
        e.options.earlyFullScreen = false
        _ = open(e)
        let n = window(w)
        w.clock += 5
        for _ in 0..<4 { w.clock += 0.25; e.poll(); barrier(e) }
        let seen = arm(w, e, n, replace: replace)
        if let pid = w.wins[n]?.pid {
            w.applyFullScreen(pid: pid, window: n, false)
            w.wins[n]?.spaces = [FakeHostWorld.marginSpace]
            w.wins[n]?.frame = CGRect(x: 0, y: 46, width: 667, height: 865)
        }
        settle(w, e, seen)
        if replace { adopted("left full screen by itself", seen, w, e) } else { closedItem("left full screen by itself", seen, w, e) }
    }

    // ---- placeFullScreenNow: a member placed again (the page area moved): out of full screen first, then in ----
    for replace in [false, true] {
        let (w, e) = world()
        _ = open(e)
        let n = window(w)
        let seen = arm(w, e, n, replace: replace)
        _ = hostRun { await e.pageRectChanged(placed(CGRect(x: 316, y: 41, width: 1188, height: 933))) }
        settle(w, e, seen)
        if replace { adopted("placed again for a moved page area", seen, w, e) } else { closedItem("placed again for a moved page area", seen, w, e) }
    }

    // ---- bringBack: the one shown in no Space, not put back by a move: out of full screen and placed again ----
    for replace in [false, true] {
        let (w, e) = world()
        _ = open(e)
        let n = window(w)
        let seen = arm(w, e, n, replace: replace)
        w.wins[n]?.spaces = []
        w.noMoveIn = [n]
        e.poll()
        barrier(e)
        settle(w, e, seen)
        if replace { adopted("in no Space, not put back", seen, w, e) } else { closedItem("in no Space, not put back", seen, w, e) }
    }

    // ---- bringBack: found on a Desktop out of full screen, moved back: not at its frame, placed again ----
    for replace in [false, true] {
        let (w, e) = world()
        _ = open(e)
        let n = window(w)
        let seen = arm(w, e, n, replace: replace)
        if let pid = w.wins[n]?.pid { w.applyFullScreen(pid: pid, window: n, false) }
        w.wins[n]?.spaces = [FakeHostWorld.desktop]
        e.poll(); barrier(e)
        e.poll(); barrier(e)
        settle(w, e, seen)
        if replace { adopted("back in Margin's Space, not at its frame", seen, w, e) } else { closedItem("back in Margin's Space, not at its frame", seen, w, e) }
    }

    // ---- backOnScreen: in place but not on screen (right after its show), its app brought forward: placed again ----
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

    // ---- backOnScreen: not on screen, Margin's Space made current again and its window moved in, still not: placed again ----
    for replace in [false, true] {
        let (w, e) = world()
        w.staged = true
        w.autoOnScreen = true
        _ = open(e)
        let n = window(w)
        let seen = arm(w, e, n, replace: replace)
        w.blankUntilPlaced = true
        w.blank = true
        e.poll(); barrier(e)
        e.poll(); barrier(e)
        settle(w, e, seen)
        w.blankUntilPlaced = false
        w.blank = false
        if replace { adopted("still not on screen", seen, w, e) } else { closedItem("still not on screen", seen, w, e) }
    }
}
