// Several visible hosts per Margin window (docs/PEEK-SPLIT.md §1), part of tests.swift's run: the host engine against
// the stand-in world (host-tests.swift `FakeHostWorld`) on the route from macOS 27 (ordinary windows, their apps placed
// in Margin's Space, a parked one's app hidden) with a layout of two and three hosts at rects of their own: main and a
// split's pane, a card over them (a Safari window in the card's role, made by the stand-in for its profile's copy).
// With one visible host nothing changes: every older check is that. A cut pane (§4b), its window wider than its pane
// and kept behind the panes it lies under, is a window-mode pane's on this route too (decisions/2026-12-18-route27-panes.md).
import AppKit
import Foundation

func multiHostTests() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-multi-host-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    var made = 0
    // Each engine's events (a block's own `onEvent` appends to them too).
    final class Events { var all: [HostEvent] = [] }
    var heard: [ObjectIdentifier: Events] = [:]
    func world() -> (FakeHostWorld, HostEngine) {
        made += 1
        let w = FakeHostWorld()
        let e = HostEngine(system: w, marker: folder.appendingPathComponent("\(made)/\(HostMarker.fileName)"), pid: 1)
        let seen = Events()
        heard[ObjectIdentifier(e)] = seen
        e.onEvent = { seen.all.append($0) }
        return (w, e)
    }
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let placement = HostPlacement(page: page, area: FakeHostWorld.display)
    // A split's two panes in the page area (an 8 pt gap), and a card in the middle of it.
    let left = CGRect(x: 276, y: 41, width: 610, height: 933), right = CGRect(x: 894, y: 41, width: 610, height: 933)
    let card = CGRect(x: 374, y: 106, width: 1032, height: 803)
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes"), faceTime = HostTarget.app("com.apple.FaceTime")
    func open(_ e: HostEngine, _ t: HostTarget) -> HostResult? {
        hostRun { await e.open(app: t, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func layout(_ e: HostEngine, _ main: HostTarget, _ mainRect: CGRect? = nil, _ extras: [HostExtra], focused: HostID? = nil) -> [HostID: HostResult] {
        hostRun { await e.setLayout(main: main, mainRect: mainRect, extras: extras, focused: focused, in: placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
    }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func inMargin(_ w: FakeHostWorld, _ n: Int) -> Bool { w.spaces(window: n) == [FakeHostWorld.marginSpace] }
    func shown(_ r: HostResult?) -> Bool { if case .shown? = r { return true }; return false }
    // Polls with the clock moving (a quarter second each), each one's queued work waited for.
    func polls(_ w: FakeHostWorld, _ e: HostEngine, _ n: Int = 12) {
        for _ in 0..<n { w.clock += 0.25; e.poll(); _ = hostRun { await e.activateShown(at: nil); return true }; _ = hostRun { await w.sleep(0.001); return true } }
    }
    // A park of a host since `mark` (its engine's events then: `events(e)`); this route parks by hiding its app, no call
    // of the window's own.
    func events(_ e: HostEngine) -> Int { heard[ObjectIdentifier(e)]?.all.count ?? 0 }
    func parked(_ e: HostEngine, _ id: HostID, since mark: Int) -> Bool { heard[ObjectIdentifier(e)]?.all.dropFirst(mark).contains(.parked(id)) ?? false }
    // Parked now: its phase, its app hidden.
    func away(_ w: FakeHostWorld, _ e: HostEngine, _ id: HostID) -> Bool { e.hosts[id].map { $0.phase == .parked && w.hidden.contains($0.pid) } ?? false }

    // ---- the strip moved after a layout (a pane's window come in with its toolbar under Margin's window): the screen
    // held from the band's word until its page's new rects have placed the windows (the next `pageRectChanged`), so
    // the strip and the windows move in one frame; never past `bandHoldMax`; nothing held when the strip didn't move
    // (fix/split-drop-smooth, 2026-12-20: a 12 pt jump after a split's pick, the real Mac) ----
    do {
        let (w, e) = world()
        _ = open(e, textEdit)
        _ = open(e, notes)
        // (Margin's window answers how far its strip moved: 12 pt for the band's word after the layout only.)
        var said = 0, moveOn = 2
        e.onBand = { window, _ in
            guard window == FakeHostWorld.marginWindow else { return 0 }
            said += 1
            return said == moveOn ? 12 : 0
        }
        said = 0
        let r = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        check("multi-host: the strip moved by the band said after a layout: the screen held after it, its page's rects not placed yet",
              shown(r[textEdit.id]) && shown(r[notes.id]) && said == 2 && w.frozen, "said \(said), frozen \(w.frozen)")
        let moved = CGRect(x: right.minX, y: right.minY + 12, width: right.width, height: right.height - 12)
        _ = hostRun { await e.pageRectChanged(placement, rects: [notes.id: moved]) }
        check("multi-host: …let go once its page's new rects placed the windows (one frame: strip and windows)",
              !w.frozen && w.bounds(window: window(w, "com.apple.Notes")) == moved, "frozen \(w.frozen) \(String(describing: w.bounds(window: window(w, "com.apple.Notes"))))")
        // Its page's rects never placed: let go at the cap, by the poll.
        said = 0
        _ = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        let held = w.frozen
        polls(w, e, 3)
        check("multi-host: …its page's rects never placed: held, then let go by the poll at its cap", held && !w.frozen, "held \(held), frozen \(w.frozen)")
        // The strip not moved: nothing held.
        said = 0
        moveOn = 0
        let freezes = w.freezes
        _ = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        check("multi-host: the strip not moved after a layout: nothing held for it", !w.frozen && w.freezes == freezes, "frozen \(w.frozen), freezes \(w.freezes - freezes)")
        hostRun { await e.quitAll() }
    }

    // ---- a switch to another split whose windows all exist: under one freeze until Margin's window has the new ones
    // (Tirth's recording, 2026-11-29: a window of one split in the other's holes, the ground before across it) ----
    do {
        let (w, e) = world()
        _ = open(e, textEdit)
        _ = open(e, notes)
        _ = open(e, faceTime)
        _ = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        var saidFrozen: [Bool] = []
        e.hostedWindows = { list in if !list.isEmpty { saidFrozen.append(w.frozen) } }
        let mark = w.freezes
        let r = layout(e, faceTime, left, [HostExtra(target: textEdit, role: .pane, rect: right)])
        check("multi-host: a switch to another split whose windows exist: its windows said to Margin's window while the screen is still frozen, revealed after",
              shown(r[faceTime.id]) && shown(r[textEdit.id]) && w.freezes > mark && saidFrozen.last == true && !w.frozen,
              "freezes \(w.freezes - mark), said frozen \(saidFrozen), frozen now \(w.frozen)")
        // (The same layout laid out again (nothing switched): no freeze of its own.)
        let again = w.freezes
        _ = layout(e, faceTime, left, [HostExtra(target: textEdit, role: .pane, rect: right)])
        check("multi-host: the same split laid out again: no freeze for it", w.freezes == again, "\(w.freezes - again)")
    }

    // ---- the switch's freeze held until Margin's window's page says it drew the new holes, not only told them
    // (Tirth, 2026-11-30: "it shows me the space of the last split tab for a brief time"; core page/drawn.rs) ----
    do {
        let (w, e) = world()
        _ = open(e, textEdit)
        _ = open(e, notes)
        _ = open(e, faceTime)
        _ = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        // Margin's window's page: its frame with the last push on its way 17 ms after it's asked (two frames at 120 Hz).
        var order: [String] = []
        var asked = 0
        var askedAt = -1.0, revealedAt = -1.0
        e.hostedWindows = { _ in order.append("told") }
        e.layoutDrawn = {
            asked += 1
            order.append("asked")
            askedAt = w.clock
            return (mark: 7, drawn: { w.clock >= askedAt + 0.017 })
        }
        var freezeAt = -1, revealAt = -1
        w.onFreeze = { freezeAt = w.calls.count }
        w.onReveal = { revealAt = w.calls.count; revealedAt = w.clock; order.append("revealed") }
        let held = { revealedAt - askedAt }
        let moves = { (from: Int, to: Int) in w.calls[max(from, 0)..<max(to, max(from, 0))].filter { $0.hasPrefix("move ") || $0.hasPrefix("tileRect ") || $0.hasPrefix("frame ") } }
        let f0 = w.freezes, m0 = w.calls.count
        var r = layout(e, faceTime, left, [HostExtra(target: textEdit, role: .pane, rect: right)])
        check("multi-host: a split→split switch: its freeze let go only once its page said it drew the new holes (asked after they were told), one reveal",
              shown(r[faceTime.id]) && shown(r[textEdit.id]) && w.freezes == f0 + 1 && !w.frozen && order.suffix(3) == ["told", "asked", "revealed"] && order.filter { $0 == "revealed" }.count == 1
              && held() >= 0.017 && freezeAt == m0 && moves(revealAt, w.calls.count).isEmpty,
              "freezes \(w.freezes - f0), order \(order), held after the ask \(held())")
        check("multi-host: …and no longer than its page took and one look after (no fixed delay)", held() < 0.017 + 0.0041 + 0.001, "\(held())")

        // Split → one item alone (split → single): the parked one brought in, the panes parked, the hole said, under one
        // freeze from before the first move to its page's word.
        order = []
        let f1 = w.freezes, m1 = w.calls.count
        let alone = hostRun { await e.show(notes.id) }
        check("multi-host: split → single: one freeze from before the first window's move until its page drew the hole, every move under it",
              shown(alone ?? nil) && w.freezes == f1 + 1 && freezeAt == m1 && revealAt > freezeAt && !moves(m1, revealAt).isEmpty
              && moves(revealAt, w.calls.count).isEmpty && held() >= 0.017 && order.suffix(2) == ["asked", "revealed"] && e.visible.count == 1 && e.shown == notes.id,
              "freeze at \(freezeAt) (from \(m1)), revealed at \(revealAt), after it: \(moves(revealAt, w.calls.count)), order \(order), visible \(e.visible)")
        // Single → split again: the same.
        let f2 = w.freezes, m2 = w.calls.count
        r = layout(e, textEdit, left, [HostExtra(target: faceTime, role: .pane, rect: right)])
        check("multi-host: single → split: under one freeze until its page drew the holes",
              shown(r[textEdit.id]) && shown(r[faceTime.id]) && w.freezes == f2 + 1 && freezeAt == m2 && moves(revealAt, w.calls.count).isEmpty && held() >= 0.017,
              "freezes \(w.freezes - f2), freeze at \(freezeAt) (from \(m2)), held after the ask \(held())")

        // Its page never answers (its frames not run, a page loading again): let go at the cap, never held on.
        e.layoutDrawn = { askedAt = w.clock; return (mark: 9, drawn: { false }) }
        let cap = HostCore.shared.constant("layoutDrawnWait") ?? 0
        r = layout(e, notes, left, [HostExtra(target: faceTime, role: .pane, rect: right)])
        check("multi-host: its page never says it drew: the freeze let go at the cap (\(Int(cap * 1000)) ms), the switch done",
              cap == 0.25 && shown(r[notes.id]) && shown(r[faceTime.id]) && !w.frozen && held() >= cap && held() < cap + 0.006, "held after the ask \(held())")
        // Nothing to wait for (no page up, every push drawn): let go at once.
        askedAt = -1
        e.layoutDrawn = { askedAt = w.clock; return nil }
        r = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        check("multi-host: nothing to wait for: the freeze let go as soon as the holes are told", shown(r[textEdit.id]) && !w.frozen && askedAt >= 0 && held() == 0, "held after the ask \(held())")
        // The same layout laid out again (no switch, no freeze of its own): its page never asked.
        asked = 0
        e.layoutDrawn = { asked += 1; return (mark: 1, drawn: { false }) }
        let f3 = w.freezes
        _ = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        check("multi-host: no switch, no freeze: its page's word never waited for", w.freezes == f3 && asked == 0 && !w.frozen, "\(w.freezes - f3) \(asked)")
        w.onFreeze = nil
        w.onReveal = nil
    }

    // ---- a person's pick holds the screen from before its row is drawn until its show is over and its page drew it
    // (margin-core session/screen.rs; Tirth's recording, 2026-12-01: the sidebar on split C, the page area split B) ----
    do {
        let (w, e) = world()
        _ = open(e, textEdit)
        _ = open(e, notes)
        _ = open(e, faceTime)
        _ = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        var askedAt = -1.0, revealedAt = -1.0, reveals = 0
        e.layoutDrawn = { askedAt = w.clock; return (mark: 4, drawn: { w.clock >= askedAt + 0.017 }) }
        w.onReveal = { revealedAt = w.clock; reveals += 1 }
        let f0 = w.freezes
        let token = e.holdPick()
        check("multi-host: a pick's hold: the screen frozen at once, a token for it", token != nil && w.frozen && w.freezes == f0 + 1, "\(String(describing: token))")
        askedAt = -1
        let r = layout(e, faceTime, left, [HostExtra(target: textEdit, role: .pane, rect: right)])
        check("multi-host: …its switch runs inside it: no freeze of its own shown, never revealed at its end, its page not waited for there",
              shown(r[faceTime.id]) && w.frozen && reveals == 0 && w.freezes == f0 + 1, "frozen \(w.frozen), reveals \(reveals), freezes \(w.freezes - f0)")
        _ = hostRun { await e.releasePick(token ?? -1); return true }
        check("multi-host: …let go once its show is over and its page drew it (no fixed delay), once",
              !w.frozen && reveals == 1 && askedAt >= 0 && revealedAt - askedAt >= 0.017 && revealedAt - askedAt < 0.017 + 0.0041 + 0.001, "held after the ask \(revealedAt - askedAt), reveals \(reveals)")
        _ = hostRun { await e.releasePick(token ?? -1); return true }
        check("multi-host: …a token let go twice does nothing", !w.frozen && reveals == 1 && w.freezes == f0 + 1)

        // A window to open under a pick's hold: let go before it's made (its own loader is what's seen).
        let calculator = HostTarget.app("com.apple.calculator")
        let t2 = e.holdPick()
        let reveals2 = reveals
        var revealCall = -1
        w.onReveal = { if revealCall < 0 { revealCall = w.calls.count }; reveals += 1 }
        _ = open(e, calculator)
        let launchCall = w.calls.firstIndex { $0 == "launch com.apple.calculator" } ?? -1
        check("multi-host: a pick's hold let go as a window has to be opened, before its launch",
              t2 != nil && reveals > reveals2 && revealCall >= 0 && launchCall >= revealCall && !w.frozen, "revealed at \(revealCall), launched at \(launchCall), frozen \(w.frozen)")

        // Never held past its cap, its show never over: let go at the next poll.
        _ = e.holdPick()
        let max = HostCore.shared.constant("pickHoldMax") ?? 0
        w.clock += max + 0.01
        e.poll()
        check("multi-host: a pick's hold never ended: let go at the poll after \(max) s", max == 1.5 && !w.frozen, "frozen \(w.frozen)")
        e.layoutDrawn = nil
        w.onReveal = nil
    }

    // ---- identity: a card's and a pane's ids, logged with their role; main's as before ----
    do {
        let main = HostTarget.safariWindow("Work").id, cardId = HostTarget.safariWindow("Work", .card).id, pane = HostTarget.safariWindow(nil, .pane(2)).id
        check("multi-host: main's id unchanged (safari:<profile>), a card's and a pane's with their role after it",
              main.raw == "safari:Work" && cardId.raw == "safari:Work#card" && pane.raw == "safari:#pane2" && HostTarget.safariWindow("Work", .main) == .safariWindow("Work"),
              "\(main.raw) \(cardId.raw) \(pane.raw)")
        check("multi-host: logged as safari:p<number>#card, never the profile's name; the default profile's as safari:default#pane2",
              cardId.description == main.description + "#card" && cardId.description.hasPrefix("safari:p") && !cardId.description.contains("Work") && pane.description == "safari:default#pane2",
              "\(cardId.description) \(pane.description)")
        check("multi-host: a card's role read back from its id, and its profile's main window (routes are its Safari's)",
              cardId.safariRole == .card && pane.safariRole == .pane(2) && main.safariRole == .main && cardId.main == main && pane.main == HostTarget.safariWindow(nil).id
              && HostID(raw: "app:com.apple.Notes").main.raw == "app:com.apple.Notes" && HostID(raw: "safari:odd#name").safariRole == .main, "\(cardId.main)")
    }

    // ---- Margin's window's side: the pointer's slot with several holes, the ground's cut-outs never overlapping ----
    do {
        let slot = Slot(rect: page, radius: 10, hits: [CGRect(x: 300, y: 50, width: 20, height: 20)], holes: [left, right])
        check("multi-host: the pointer through each pane's hole, not the gap between them, nor a hit over one",
              PassThrough.pageGets(CGPoint(x: 500, y: 500), slot) && PassThrough.pageGets(CGPoint(x: 1000, y: 500), slot) && !PassThrough.pageGets(CGPoint(x: 890, y: 500), slot)
              && !PassThrough.pageGets(CGPoint(x: 305, y: 55), slot) && PassThrough.pageGets(CGPoint(x: 500, y: 500), Slot(rect: page, radius: 10)))
        let cardOnly = Slot(rect: page, radius: 10, holes: [card])
        let region = CatchRegion.of(frame: FakeHostWorld.display, slot: cardOnly)
        check("multi-host: a card open: the pointer through its content only, the page around it caught (the catch fill there)",
              PassThrough.pageGets(CGPoint(x: card.midX, y: card.midY), cardOnly) && !PassThrough.pageGets(CGPoint(x: 300, y: 500), cardOnly)
              && region.contains(CGPoint(x: 300, y: 500 - 33), in: FakeHostWorld.display.size) && !region.contains(CGPoint(x: card.midX, y: card.midY - 33), in: FakeHostWorld.display.size),
              "\(region)")
        let r: [CGFloat] = [10, 0, 0, 10]
        let whole = MarginWindowController.groundHoles([(page, [10, 10, 10, 10]), (card, [])])
        let split = MarginWindowController.groundHoles([(left, r), (right, [0, 10, 10, 0]), (card, [])])
        let gapPiece = CGRect(x: left.maxX, y: card.minY, width: right.minX - left.maxX, height: card.height)
        check("multi-host: the ground's cut-outs: a card inside main's hole adds none; over two panes, only the gap between them, square (never an overlap filled again)",
              whole == [WindowGroundView.Hole(rect: page, radii: [10, 10, 10, 10])]
              && split == [WindowGroundView.Hole(rect: left, radii: r), WindowGroundView.Hole(rect: right, radii: [0, 10, 10, 0]), WindowGroundView.Hole(rect: gapPiece, radii: [])], "\(split)")
    }

    // ---- two visible hosts: main and a pane, each at its rect, held through polls ----
    do {
        let (w, e) = world()
        var told: [[HostShownWindow]] = []
        e.hostedWindows = { told.append($0) }
        _ = open(e, textEdit)
        let edit = window(w, "com.apple.TextEdit")
        check("multi-host: one host opened: nothing said of several (the holes are today's one)", told.isEmpty && e.visible == [textEdit.id: HostVisible(rect: nil, role: .main, z: 0)], "\(told) \(e.visible)")
        let mark = w.calls.count, seen = events(e)
        let r = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        let n = window(w, "com.apple.Notes")
        check("multi-host: a split of two: both shown, main at its pane's rect, the other at its own, both in Margin's Space",
              shown(r[textEdit.id]) && shown(r[notes.id]) && w.bounds(window: edit) == left && w.bounds(window: n) == right && inMargin(w, edit) && inMargin(w, n),
              "\(r) \(String(describing: w.bounds(window: edit))) \(String(describing: w.bounds(window: n)))")
        check("multi-host: …main never parked for the pane's first open (it comes in beside main, never in its place)", !parked(e, textEdit.id, since: seen), "\(w.calls.dropFirst(mark))")
        check("multi-host: …the layout held as it was asked: main focused, both visible, back to front",
              e.shown == textEdit.id && e.visible[textEdit.id]?.role == .main && e.visible[notes.id] == HostVisible(rect: right, role: .pane, z: 1) && e.shownWindow == edit,
              "\(e.visible) \(String(describing: e.shown))")
        check("multi-host: …Margin's window told both windows, each at its rect (its holes)",
              told.last == [HostShownWindow(window: edit, rect: left, role: .main, z: 0, focused: true, frame: left), HostShownWindow(window: n, rect: right, role: .pane, z: 1, focused: false, frame: right)], "\(told)")
        polls(w, e)
        check("multi-host: two visible hosts held at their rects through polls (desired keeps both: neither parked nor placed again)",
              w.bounds(window: edit) == left && w.bounds(window: n) == right && inMargin(w, edit) && inMargin(w, n) && e.hosts[notes.id]?.phase == .shown
              && e.hosts[textEdit.id]?.phase == .shown && e.visible.count == 2 && !parked(e, notes.id, since: seen) && w.listsMarginOnly,
              "\(String(describing: w.bounds(window: edit))) \(String(describing: w.bounds(window: n))) \(e.visible)")
        // The pane's window moved off its rect by something else (its app): put back at its own rect, never the page area.
        w.wins[n]?.frame = CGRect(x: 0, y: 0, width: 750, height: 982)
        polls(w, e)
        check("multi-host: a pane's window moved by something else: placed back at its own rect (not the page area's), main left as it is",
              w.bounds(window: n) == right && w.bounds(window: edit) == left && inMargin(w, n), "\(String(describing: w.bounds(window: n)))")
        // A press in the pane: it's focused (the keys), main stays where it is.
        let focused = hostRun { await e.focus(notes.id) } ?? false
        check("multi-host: a pane focused: it's the one shown (the keys), fronted last; main still visible at its rect",
              focused && e.shown == notes.id && e.shownWindow == n && w.calls.last?.hasPrefix("activate") == true && w.calls.last?.hasSuffix(" \(n)") == true
              && w.bounds(window: edit) == left && inMargin(w, edit), "\(w.calls.suffix(3))")
        check("multi-host: the press's host found by its rect", e.visibleHost(at: CGPoint(x: 1000, y: 500)) == notes.id && e.visibleHost(at: CGPoint(x: 300, y: 500)) == textEdit.id
              && e.visibleHost(at: CGPoint(x: 100, y: 500)) == nil)

        // ---- live resize: every visible window follows its rect in each frame of the drag ----
        let left2 = CGRect(x: 316, y: 41, width: 590, height: 933), right2 = CGRect(x: 914, y: 41, width: 590, height: 933)
        let on = e.dragging(true)
        var p2 = placement
        p2.page = CGRect(x: 316, y: 41, width: 1188, height: 933)
        e.follow(p2, rects: [textEdit.id: left2, notes.id: right2])
        _ = hostRun { await w.sleep(0.05); return true }
        let followedBoth = w.bounds(window: edit) == left2 && w.bounds(window: n) == right2
        _ = e.dragging(false)
        check("multi-host: a drag: both windows follow their rects live (each one change in flight)",
              on && followedBoth,
              "\(on) \(String(describing: w.bounds(window: edit))) \(String(describing: w.bounds(window: n)))")
        _ = hostRun { await e.pageRectChanged(p2, rects: [textEdit.id: left2, notes.id: right2]) }
        check("multi-host: the drag's end: each at its rect as Margin's from now", w.bounds(window: edit) == left2 && w.bounds(window: n) == right2 && e.visible[notes.id]?.rect == right2,
              "\(String(describing: w.bounds(window: edit))) \(String(describing: w.bounds(window: n)))")

        // ---- three visible: a window-mode app as a card over the split ----
        let mark3 = w.calls.count, seen3 = events(e)
        let r3 = layout(e, textEdit, left2, [HostExtra(target: notes, role: .pane, rect: right2), HostExtra(target: faceTime, role: .card, rect: card)], focused: faceTime.id)
        let ft = window(w, "com.apple.FaceTime")
        check("multi-host: three visible: a card (window mode) over two panes, each at its rect, the card focused",
              shown(r3[faceTime.id]) && w.bounds(window: ft) == card && inMargin(w, ft) && w.bounds(window: edit) == left2 && w.bounds(window: n) == right2 && inMargin(w, edit) && inMargin(w, n)
              && e.shown == faceTime.id && e.visible.count == 3, "\(r3) \(String(describing: w.bounds(window: ft)))")
        check("multi-host: …a card never parks main or a pane", !parked(e, textEdit.id, since: seen3) && !parked(e, notes.id, since: seen3), "\(w.calls.dropFirst(mark3))")
        polls(w, e)
        check("multi-host: three visible hosts held at their rects through polls", w.bounds(window: ft) == card && w.bounds(window: edit) == left2 && w.bounds(window: n) == right2
              && inMargin(w, ft) && inMargin(w, edit) && inMargin(w, n) && e.visible.count == 3 && e.shown == faceTime.id, "\(e.visible) \(String(describing: e.shown))")
        let refused = hostRun { await e.focus(notes.id) } ?? true
        check("multi-host: a card open keeps the focus: a pane isn't focused over it (never main raised over the card)", !refused && e.shown == faceTime.id)

        // ---- the card closed: it alone parked, the others left as they are ----
        let mark4 = w.calls.count, seen4 = events(e)
        let r4 = layout(e, textEdit, left2, [HostExtra(target: notes, role: .pane, rect: right2)])
        check("multi-host: a park of one (the card) leaves the others where they are, main focused again",
              shown(r4[textEdit.id]) && away(w, e, faceTime.id) && inMargin(w, edit) && inMargin(w, n)
              && w.bounds(window: edit) == left2 && w.bounds(window: n) == right2 && !parked(e, textEdit.id, since: seen4) && !parked(e, notes.id, since: seen4) && e.shown == textEdit.id && e.visible.count == 2,
              "\(r4) \(e.visible) \(w.calls.dropFirst(mark4))")

        // ---- the split left: main alone at the page area, the pane parked, one host again ----
        told = []
        let back = open(e, textEdit)
        check("multi-host: back to one: main at the page area, the pane parked, Margin's window told [] once (one hole again)",
              back == .shown(textEdit.id, placed: true) && w.bounds(window: edit) == page && away(w, e, notes.id) && e.visible == [textEdit.id: HostVisible(rect: nil, role: .main, z: 0)]
              && told == [[]] && e.hosts[textEdit.id]?.rect == nil, "\(String(describing: back)) \(String(describing: w.bounds(window: edit))) \(told) \(e.visible)")
        let mark5 = w.calls.count
        told = []
        check("multi-host: …and then today's switch, nothing said of several", open(e, notes) == .shown(notes.id, placed: true) && w.bounds(window: n) == page && away(w, e, textEdit.id) && told.isEmpty,
              "\(w.calls.dropFirst(mark5)) \(told)")
        check("multi-host: nothing left behind (Mission Control lists Margin's Space only)", w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && w.dropped == 0 && !w.frozen)
    }

    // ---- a card (Safari's window in the card's role) over an app: main never parked, the stray rule leaves it alone ----
    do {
        let (w, e) = world()
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        var roles: [String] = []
        e.requestRoleWindow = { p, role in roles.append("\(p ?? "default") \(role)"); return copy.request(p) }
        _ = open(e, textEdit)
        let edit = window(w, "com.apple.TextEdit")
        // (Safari started by Margin for the card, with no window of its own: one the person had open already is theirs,
        // left alone on this route.)
        w.launchWindows = 0
        let peek = HostTarget.safariWindow(nil, .card)
        let mark = w.calls.count, seen = events(e)
        let r = layout(e, textEdit, nil, [HostExtra(target: peek, role: .card, rect: card)], focused: peek.id)
        let cw = e.hosts[peek.id]?.window ?? 0
        check("multi-host: a card's first open: its window asked of the copy in the card's role, never the main one's ask",
              roles == ["default card"] && copy.asked == [nil] && shown(r[peek.id]) && e.hosts[peek.id]?.safariWindow != nil, "\(roles) \(copy.asked) \(r)")
        check("multi-host: …at its rect in Margin's Space, focused; main at the page area, never parked for it",
              w.bounds(window: cw) == card && inMargin(w, cw) && e.shown == peek.id && w.bounds(window: edit) == page && inMargin(w, edit) && !parked(e, textEdit.id, since: seen),
              "\(String(describing: w.bounds(window: cw))) \(w.calls.dropFirst(mark))")
        polls(w, e, 16)
        let all = heard[ObjectIdentifier(e)]?.all ?? []
        let parkedCard = all.contains { if case .parked(peek.id) = $0 { return true }; if case .unshown(peek.id) = $0 { return true }; return false }
        check("multi-host: the stray rule leaves a visible card's window alone through polls (in Margin's Space, shown: no stray, no park)",
              inMargin(w, cw) && w.bounds(window: cw) == card && e.hosts[peek.id]?.phase == .shown && !parkedCard && inMargin(w, edit) && e.shown == peek.id,
              "\(all) \(String(describing: w.spaces(window: cw)))")
        // Margin's window leaving full screen: every visible host parked, nothing left in a user Space.
        _ = hostRun { await e.parkShown(why: "test") }
        check("multi-host: parked with nothing shown: the card and main both parked, their apps hidden", away(w, e, peek.id) && away(w, e, textEdit.id) && e.shown == nil && e.visible.isEmpty,
              "\(String(describing: w.spaces(window: cw))) \(String(describing: w.spaces(window: edit))) \(e.visible)")
    }

    // ---- Margin crashed with a card and a Safari main window shown: the next launch gives both back, quits its Safari ----
    do {
        let (w, e) = world()
        let markerURL = folder.appendingPathComponent("\(made)/\(HostMarker.fileName)")
        w.launchWindows = 0 // (Safari started by Margin)
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        _ = open(e, .safariWindow("Work"))
        let peek = HostTarget.safariWindow("Work", .card)
        let r = layout(e, .safariWindow("Work"), nil, [HostExtra(target: peek, role: .card, rect: card)], focused: peek.id)
        let mainWindow = e.hosts[HostTarget.safariWindow("Work").id]?.window ?? 0, cardWindow = e.hosts[peek.id]?.window ?? 0
        let m = HostMarker.read(markerURL)
        let safariPid = w.running(bundleId: "com.apple.Safari").first?.pid ?? 0
        check("multi-host: the marker has both of the profile's windows (main's and the card's), each with its copy's id and its profile",
              shown(r[peek.id]) && Set(m?.windows.map(\.number) ?? []) == [mainWindow, cardWindow] && Set(m?.windows.compactMap(\.safariWindow) ?? []) == [7914, 7915]
              && m?.windows.allSatisfy { $0.profile == "Work" } == true, "\(String(describing: m))")
        w.onAppQuit = nil
        let next = HostEngine(system: w, marker: markerURL, pid: 2)
        let later = FakeSafariCopy(w) { safariPid }
        later.windowOf = copy.windowOf
        later.wire(next)
        let callsR = w.calls.count
        hostRun { await next.recover() }
        let given = Array(w.calls.dropFirst(callsR))
        // (Its launch Margin's, in the marker: quit, as every app Margin started is at the next launch; on this route a
        // Safari the person had open already is never asked for Margin's windows.)
        let back = given.firstIndex { $0.hasPrefix("frame \(mainWindow) ") }, back2 = given.firstIndex { $0.hasPrefix("frame \(cardWindow) ") }
        let quit = given.firstIndex(of: "terminate \(safariPid)")
        check("multi-host: recovery: both windows given back (their frames), then the Safari Margin started quit, the marker gone",
              back != nil && back2 != nil && quit.map { q in back! < q && back2! < q } == true && w.apps[safariPid] == nil && w.wins[mainWindow] == nil && w.wins[cardWindow] == nil
              && !FileManager.default.fileExists(atPath: markerURL.path), "\(given) \(later.closed) \(next.leftSafariWindows)")
    }

    // ---- a pane below its window's minimum: shown cut (docs/PEEK-SPLIT.md §4b), its window at its own minimum (window
    // mode: learnt from its placing, no tile to read it from), the rest away from the other panes and held within the
    // display (a window-mode window never past its edge), so under the pane beside it, kept behind it; the middle of three
    // too (decisions/2026-12-18-route27-panes.md) ----
    do {
        let (w, e) = world()
        w.byRaise = true // (the window server's order: the raise order)
        w.minSize["com.apple.Notes"] = CGSize(width: 700, height: 400)
        let maps = HostTarget.app("com.apple.Maps") // (a third app; no minimum: never cut)
        w.installed.insert("com.apple.Maps")
        var told: [[HostShownWindow]] = []
        e.hostedWindows = { told.append($0) }
        _ = open(e, notes)
        _ = open(e, maps)
        _ = open(e, textEdit)
        let n = window(w, "com.apple.Notes"), edit = window(w, "com.apple.TextEdit")
        let r = layout(e, textEdit, left, [HostExtra(target: notes, role: .pane, rect: right)])
        let h = e.hosts[notes.id]
        let held = CGRect(x: 812, y: 41, width: 700, height: 933)
        check("cut pane (window mode): its minimum learnt from its placing (more than its pane asked), kept as its app's and told as its pane's",
              shown(r[notes.id]) && h?.minSize == CGSize(width: 700, height: 0) && e.minimum(of: notes.id) == CGSize(width: 700, height: 0)
              && e.knownAppMinimums["com.apple.Notes"] == CGSize(width: 700, height: 0), "\(r) \(String(describing: h?.minSize)) \(e.knownAppMinimums)")
        check("cut pane (window mode): at the page's end: cut, its window at its minimum held within the display, its rest under the left pane, behind it",
              h.map { e.isCut($0) } == true && w.bounds(window: n) == held && w.inFront(n, of: edit) == false && e.visible[notes.id]?.rect == right,
              "\(String(describing: w.bounds(window: n))) \(w.raised)")
        let first = told.last?.first { $0.window == n }
        check("cut pane (window mode): …told with its pane the hole, its window's frame apart, tucked",
              first?.rect == right && first?.frame == held && first?.tucked == true, "\(String(describing: first))")
        w.autoOnScreen = true // (the on-screen list read as the raise order)
        let calls1 = w.activeCalls.count
        _ = hostRun { await e.focus(notes.id, fronted: false) }
        check("cut pane (window mode): focused: its app given the keys without a raise, never made front by a raising call",
              w.activeCalls.dropFirst(calls1).contains { $0.hasPrefix("focusWithoutRaise ") && $0.hasSuffix(" \(n)") } && !w.activeCalls.dropFirst(calls1).contains { $0.hasPrefix("makeFront ") && $0.hasSuffix(" \(n)") }
              && w.inFront(n, of: edit) == false, "\(w.activeCalls.dropFirst(calls1)) \(w.raised)")
        // Its app brought in front some other way (⌘-Tab): macOS raised its window over the left pane; put back under it.
        w.raised.removeAll { $0 == n }
        w.raised.insert(n, at: 0)
        let calls2 = w.activeCalls.count
        let notesPid = h?.pid ?? 0
        let repaired = hostRun { await e.repairCutOrder(notesPid) } ?? false
        let ei = w.raised.firstIndex(of: edit) ?? 99, ni = w.raised.firstIndex(of: n) ?? -1
        check("cut pane (window mode): its app brought in front by ⌘-Tab (its window raised over the left pane): the left pane over it again, its keys without a raise",
              repaired && ei < ni && w.activeCalls.dropFirst(calls2).contains { $0.hasPrefix("focusWithoutRaise ") && $0.hasSuffix(" \(n)") }, "\(repaired) \(w.raised) \(w.activeCalls.dropFirst(calls2))")
        let calls3 = w.activeCalls.count
        let again = hostRun { await e.repairCutOrder(notesPid) } ?? true
        check("cut pane (window mode): …its app in front again with its window already behind: nothing done", !again && w.activeCalls.count == calls3, "\(w.activeCalls.dropFirst(calls3))")
        // Its window raised with no app activated (the app ordering it front itself): the poll finds it and puts it back.
        func pollOnly(_ k: Int) { for _ in 0..<k { w.clock += 0.25; e.poll(); _ = hostRun { await w.sleep(0.001); return true }; _ = hostRun { await w.sleep(0.001); return true } } }
        w.raised.removeAll { $0 == n }
        w.raised.insert(n, at: 0)
        let calls4 = w.activeCalls.count
        pollOnly(1)
        let ei4 = w.raised.firstIndex(of: edit) ?? 99, ni4 = w.raised.firstIndex(of: n) ?? -1
        check("cut pane (window mode): its window raised over the left pane with no activation: the next poll puts it back under, its keys without a raise",
              ei4 < ni4 && w.activeCalls.dropFirst(calls4).contains { $0.hasPrefix("focusWithoutRaise ") && $0.hasSuffix(" \(n)") }, "\(w.raised) \(w.activeCalls.dropFirst(calls4))")
        let calls5 = w.activeCalls.count
        pollOnly(2)
        check("cut pane (window mode): …later polls with it behind: nothing done", w.activeCalls.count == calls5, "\(w.activeCalls.dropFirst(calls5))")
        // The middle of three: its rest under the first pane (392…1092), behind it.
        _ = hostRun { await e.focus(textEdit.id, fronted: true) }
        let a = CGRect(x: 276, y: 41, width: 404, height: 933), b = CGRect(x: 688, y: 41, width: 404, height: 933), c = CGRect(x: 1100, y: 41, width: 404, height: 933)
        _ = layout(e, textEdit, a, [HostExtra(target: notes, role: .pane, rect: b), HostExtra(target: maps, role: .pane, rect: c)])
        let second = told.last?.first { $0.window == n }
        check("cut pane (window mode): the middle of three: its window's rest under the first pane (392…1092), told tucked, behind it",
              w.bounds(window: n) == CGRect(x: 392, y: 41, width: 700, height: 933) && second?.tucked == true && w.inFront(n, of: edit) == false,
              "\(String(describing: w.bounds(window: n))) \(String(describing: second)) \(w.raised)")
        // A new layout of two (a divider moved): its pane's new rect, held within the display again.
        _ = layout(e, textEdit, CGRect(x: 276, y: 41, width: 630, height: 933), [HostExtra(target: notes, role: .pane, rect: CGRect(x: 914, y: 41, width: 590, height: 933))])
        check("cut pane (window mode): its pane's rect changed (a divider moved): held within the display again, behind the left pane",
              w.bounds(window: n) == held && w.inFront(n, of: edit) == false, "\(String(describing: w.bounds(window: n))) \(w.raised)")
    }

    // ---- a fixed-size window (FaceTime here, 900×600 and not resizable): its size its minimum, never its app's ----
    do {
        let (w, e) = world()
        w.byRaise = true
        w.fixedSize["com.apple.FaceTime"] = CGSize(width: 900, height: 600)
        _ = open(e, faceTime)
        _ = open(e, textEdit)
        let f = window(w, "com.apple.FaceTime"), edit = window(w, "com.apple.TextEdit")
        _ = layout(e, textEdit, left, [HostExtra(target: faceTime, role: .pane, rect: right)])
        let h = e.hosts[faceTime.id]
        let b = w.bounds(window: f) ?? .zero
        check("cut pane (window mode): a fixed-size window wider than its pane: cut at its size, held within the display, behind the left pane; never kept as its app's",
              h.map { e.isCut($0) } == true && b.maxX == 1512 && b.width == 900 && w.inFront(f, of: edit) == false
              && e.knownAppMinimums["com.apple.FaceTime"] == nil, "\(b) \(String(describing: h?.minSize)) \(w.raised) \(e.knownAppMinimums)")
    }

    // ---- a Safari pane (window mode) cut wider than its pane: its ⌘P sheet centred on its pane, its window moved by
    // Accessibility (no tile to move), kept there while its sheet is up, put back by its placing after (docs/PEEK-SPLIT.md
    // §4b; decisions/2026-12-18-route27-panes.md) ----
    do {
        let (w, e) = world()
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        var covers: [(HostID, String?)] = []
        e.onChrome = { covers.append(($0, $1)) }
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        defer { Diagnostics.echo = echo }
        _ = open(e, textEdit)
        w.launchWindows = 0 // (Safari started by Margin, with no window of its own)
        let pane = HostTarget.safariWindow(nil, .pane(1))
        _ = layout(e, textEdit, left, [HostExtra(target: pane, role: .pane, rect: right)], focused: pane.id)
        let pw = e.hosts[pane.id]?.window ?? 0, pid = e.hosts[pane.id]?.pid ?? 0
        w.wins[pw]?.minSize = CGSize(width: 700, height: 400)
        let narrower = CGRect(x: 914, y: 41, width: 590, height: 933), held = CGRect(x: 812, y: 41, width: 700, height: 933)
        _ = layout(e, textEdit, CGRect(x: 276, y: 41, width: 630, height: 933), [HostExtra(target: pane, role: .pane, rect: narrower)], focused: pane.id)
        check("sheet in a cut pane: set up: a Safari pane in window mode, cut (its minimum learnt), held within the display",
              e.hosts[pane.id].map { $0.mode == .window && e.isCut($0) } == true && w.bounds(window: pw) == held, "\(String(describing: w.bounds(window: pw)))")
        w.sheetWindow = pw
        var done = ""
        hostRun { done = await e.sheetKey(pane.id, pid: pid, .print); while e.chromeBusy { await Task.yield() } }
        let centred = w.bounds(window: pw)
        let backdrop = covers.last.flatMap { c in c.1.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } }?["backdrop"]
        check("sheet in a cut pane: ⌘P: its window centred on its pane by Accessibility (its size kept), the key passed on, its sheet seen and under the backdrop",
              centred.map { abs($0.midX - narrower.midX) <= 1 && $0.size == held.size } == true && w.keysPassed.last?.pid == pid
              && done.contains("centred") && done.contains("its sheet seen") && covers.last?.0 == pane.id && backdrop != nil,
              "\(done) \(String(describing: centred)) \(covers.suffix(2))")
        polls(w, e, 8)
        check("sheet in a cut pane: left centred while its sheet is up (the reconciler never puts it back meanwhile)", w.bounds(window: pw) == centred, "\(String(describing: w.bounds(window: pw)))")
        w.sheetWindow = nil
        w.hideSheet(pw)
        e.lookAtChrome()
        hostRun { while e.chromeBusy || e.busy { await Task.yield() } }
        e.lookAtChrome()
        hostRun { while e.chromeBusy || e.busy { await Task.yield() } }
        check("sheet in a cut pane: its sheet gone: put back where its layout says, its backdrop gone",
              w.bounds(window: pw) == held && covers.last.map { $0.0 == pane.id && $0.1 == nil } == true
              && lines.contains { $0.contains("its sheet gone: its window put back where its layout says") },
              "\(String(describing: w.bounds(window: pw))) \(covers.suffix(3))")
    }

    // ---- a card over main, both ordinary windows: put back at their rects ----
    do {
        let (w, e) = world()
        _ = open(e, textEdit)
        let edit = window(w, "com.apple.TextEdit")
        let seen = events(e)
        let r = layout(e, textEdit, nil, [HostExtra(target: notes, role: .card, rect: card)], focused: notes.id)
        let n = window(w, "com.apple.Notes")
        check("multi-host: a card's first open at its rect, main at the page area, never parked",
              shown(r[notes.id]) && w.bounds(window: n) == card && inMargin(w, n) && w.bounds(window: edit) == page && inMargin(w, edit) && !parked(e, textEdit.id, since: seen) && e.shown == notes.id,
              "\(r) \(String(describing: w.bounds(window: n)))")
        polls(w, e)
        check("multi-host: a card over main: both held through polls", w.bounds(window: n) == card && inMargin(w, n) && w.bounds(window: edit) == page && inMargin(w, edit) && e.visible.count == 2,
              "\(String(describing: w.bounds(window: n))) \(e.visible)")
        // The window under the card (visible, not focused) moved off its place by something else: put back at its rect by
        // the reconciler, as the focused one would be. (Fails if `desired` keeps only the focused host shown: the one
        // under a card is then "parked" to it, and nothing puts it back.)
        w.wins[edit]?.frame = CGRect(x: 300, y: 60, width: 900, height: 700)
        polls(w, e, 16)
        check("multi-host: desired keeps every visible host shown: the window under a card, moved off its place, is put back at the page area, the card left at its rect and focused",
              w.bounds(window: edit) == page && inMargin(w, edit) && w.bounds(window: n) == card && inMargin(w, n) && e.shown == notes.id && e.visible.count == 2,
              "\(String(describing: w.bounds(window: edit))) \(String(describing: w.bounds(window: n))) \(e.visible)")
    }
}
