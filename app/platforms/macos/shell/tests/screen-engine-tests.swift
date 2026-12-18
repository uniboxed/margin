// What the real screen found on 2026-11-21 (Margin's log, split view and Peek on real Safari), part of tests.swift's run,
// against the stand-in world (host-tests.swift `FakeHostWorld`) and the session on it:
// - a visible host placed again on its own (the reconciler's `placeAgain`, a route moved down) while a split is shown:
//   the layout held, each one at its own rect (the engine's layout had become main alone at the page area while main
//   was still placed at its old pane's rect, "reserved 240/8/8/635"), on the route from macOS 27 (ordinary windows,
//   their apps placed in Margin's Space);
// - the log's line for a split's divider drag (not the sidebar's edge), with how many windows follow it.
// (A full-screen member out of full screen by itself, and Margin's own window back late after a tile came in, were
// the old route's: its tiles and plain full-screen members, gone with it.)
import AppKit
import Foundation

func screenEngineTests() {
    screenLayoutHeldTests()
    screenDragLineTests()
}

// ---- the log's line for a drag (bug D): what's dragged, and how many hosted windows follow it ----
private func screenDragLineTests() {
    check("screen: a drag's line: the sidebar's edge, one window following live (as before)",
          HostedSession.dragLine(divider: false, window: 1, following: true, (1, 1)) == "the sidebar's edge dragged in Margin's window 1: the hosted window follows it live")
    check("screen: a drag's line: a split's divider, every pane following live, counted",
          HostedSession.dragLine(divider: true, window: 2, following: true, (3, 3)) == "a split's divider dragged in Margin's window 2: 3 hosted windows follow it live")
    check("screen: a drag's line: some follow live, the plain members placed again at the release",
          HostedSession.dragLine(divider: true, window: 1, following: true, (1, 3)) == "a split's divider dragged in Margin's window 1: 1 of 3 hosted windows follow it live, the others placed again when it's let go")
    check("screen: a drag's line: none follow (held until it's let go)",
          HostedSession.dragLine(divider: false, window: 1, following: false, (0, 1)) == "the sidebar's edge dragged in Margin's window 1: the page area's changes held until it's let go (1 hosted window placed again then)")
}

// ---- a visible host placed again on its own: the layout held (bug C) ----
private func screenLayoutHeldTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-screen-engine-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let placement = HostPlacement(page: page, area: FakeHostWorld.display)
    // A stacked split: main on top, the pane under it (Margin's 8 pt gap).
    let top = CGRect(x: 276, y: 41, width: 1228, height: 306), bottom = CGRect(x: 276, y: 355, width: 1228, height: 619)
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    let w = FakeHostWorld()
    let e = HostEngine(system: w, marker: folder.appendingPathComponent(HostMarker.fileName), pid: 1)
    func open(_ t: HostTarget) { _ = hostRun { await e.open(app: t, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } }
    func window(_ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func polls(_ n: Int) { for _ in 0..<n { w.clock += 0.25; e.poll(); _ = hostRun { await w.sleep(0.001); return true } } }
    open(textEdit)
    _ = hostRun { await e.setLayout(main: textEdit, mainRect: top, extras: [HostExtra(target: notes, role: .pane, rect: bottom)], focused: nil, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    let edit = window("com.apple.TextEdit"), n = window("com.apple.Notes")
    check("screen: set up: a stacked split of two ordinary windows, each at its rect, main focused",
          w.bounds(window: edit) == top && w.bounds(window: n) == bottom && e.visible.count == 2 && e.shown == textEdit.id, "\(e.visible)")
    // Main's window re-laid out by its app (off its pane's rect, still in Margin's Space): the reconciler places it again.
    w.wins[edit]?.memberFrame = FakeHostWorld.display
    w.clock += 5 // (past the show's late watch)
    polls(8)
    check("screen: a split's main placed again on its own (the reconciler): the layout held, main back at its pane's rect, the pane at its own, the focus kept",
          e.visible.count == 2 && e.visible[textEdit.id]?.rect == top && e.visible[notes.id]?.rect == bottom && w.bounds(window: edit) == top && w.bounds(window: n) == bottom
          && e.shown == textEdit.id && w.spaces(window: n) == [FakeHostWorld.marginSpace],
          "\(e.visible) \(String(describing: e.shown)) \(String(describing: w.bounds(window: edit))) \(String(describing: w.bounds(window: n)))")
    // Then main shown alone (an item outside the split): at the page area, the pane parked (its app hidden); a change
    // of the page area after it places it there, never at the old pane's rect.
    open(textEdit)
    let notesPid = e.hosts[notes.id]?.pid ?? 0
    check("screen: …then main alone: at the page area, the pane parked", e.visible.count == 1 && e.visible[textEdit.id]?.rect == nil && e.hosts[textEdit.id]?.rect == nil
          && w.bounds(window: edit) == page && e.hosts[notes.id]?.phase == .parked && w.hidden.contains(notesPid),
          "\(e.visible) \(String(describing: w.bounds(window: edit))) \(String(describing: e.hosts[notes.id]?.phase)) hidden \(w.hidden)")
    var moved = placement
    moved.page = CGRect(x: 316, y: 41, width: 1188, height: 933)
    _ = hostRun { await e.pageRectChanged(moved) }
    check("screen: …and a page area change places it at the page area (its current rect), never its pane's", w.bounds(window: edit) == moved.page, "\(String(describing: w.bounds(window: edit)))")
}
