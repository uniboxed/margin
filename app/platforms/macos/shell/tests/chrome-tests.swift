// Safari's own chrome over a hosted window (margin-core host/chrome.rs, SafariChrome.swift), part of tests.swift's run:
// the library, the session, the real engine on the stand-in world (host-tests.swift `FakeHostWorld`: its toolbar out
// while its keys are in its address field, as a window Safari made), Safari's main window a direct member of the
// single-Space group (`chromeGroup`: full screen, the only kind its chrome is looked at for), and its window's `setChrome`:
// A. the keys in the address field: the page given them, its toolbar back up, nothing drawn over it meanwhile;
// B. a sheet holding the toolbar down: Margin's backdrop over the page area (no bar since 2026-11-30), told for the item
//    shown; gone with it;
// C. a page dialog (heard at once through the watch): Margin's card; a press of one of its buttons presses Safari's; gone;
// D. an address field that keeps taking the keys back: given back `FOCUS_TRIES` times, then left, never covered;
// E. the page's word for an action read as one, or refused;
// H. a hosted Safari window's ⌘P (HostEngine `sheetKey`, margin-core host/sheet.rs): one freeze, the key passed on as
//    pressed, its sheet covered by the backdrop with the sheet's hole; a page that takes the key: nothing but the key;
// I. keys going back and forth between the address field and the page: given back FOCUS_TRIES times, then left (two
//    panes of a split taking them from each other: pane-tile-tests.swift).
import AppKit
import Foundation

func chromeTests() {
    check("toolbar: actions are allowlisted and tied to the active host",
          SafariTool("permissions", id: nil)?.matches(menu: "Safari", title: "Settings for example.org…", host: "www.example.org") == true &&
          !SafariTool.permissions.matches(menu: "Safari", title: "Settings for other.org…", host: "example.org") &&
          !SafariTool.inspector.matches(menu: "History", title: "Show Web Inspector", host: "example.org") &&
          SafariTool.console.matches(menu: "Develop", title: "Show JavaScript Console", host: "example.org") &&
          SafariTool("press", id: nil) == nil && SafariTool("extension", id: "Reload") == nil &&
          SafariTool("extension", id: "com.example.extension.action") == .button("com.example.extension.action"))
    check("toolbar: malformed pictures never reach the clipboard",
          MarginWindowController.toolbarImage("data:image/jpeg;base64,QUJD") == nil &&
          MarginWindowController.toolbarImage("https://example.org/") == nil)

    let echo = Diagnostics.echo
    var lines: [String] = []
    Diagnostics.echo = { lines.append($0) }
    defer { Diagnostics.echo = echo }
    let dataRoot = tempFolder("chrome")
    defer { try? FileManager.default.removeItem(at: dataRoot) }
    let library = Library.open(dataRoot: dataRoot, background: false)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "ch\(n)x" } }
    let w = FakeHostWorld()
    w.toolbarAbove = ["com.apple.Safari"]
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    chromeGroup(w, engine)
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    session.now = { 1000 }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.requestSafariWindow = { await session.requestSafariWindow($0) }
    engine.requestRoleWindow = { await session.requestSafariWindow($0, role: $1) }
    engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
    engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
    engine.safariFocus = { await session.safariFocus($0, $1) }
    engine.safariLinked = { await session.safariLinked($0) }
    engine.onEvent = { session.hostEvent($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.hostedWindows = { session.hostedWindows($0) }
    engine.loading = { session.loading($0) }
    engine.onChrome = { session.chromeChanged($0, $1) }
    var copyWindows: [Int: Int] = [:]
    links.onNewWindow = { id, payload in
        guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
        w.apps[pid]?.windows.append(n)
        if payload["fullscreen"] as? Bool == true { w.bornFullScreen(n, switchAfter: 0.3); w.serverFrom[n] = w.clock + 0.4 }
        w.raised.insert(n, at: 0)
        copyWindows[id] = n
    }
    links.onSetWindowState = { id, on in
        guard let n = copyWindows[id], let pid = w.wins[n]?.pid else { return }
        w.applyFullScreen(pid: pid, window: n, on)
    }
    links.onCloseWindow = { id in if let n = copyWindows.removeValue(forKey: id) { w.closeWindow(n) } }
    links.onFocusWindow = { _ in }
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }
    // (One look: the poll's, or the watch's word; then until it's done. A poll is held off while an operation of the
    // engine's is under way (the show before still settling): it waits for that first, or no look happens.)
    func look(heard: Bool = false) {
        hostRun {
            while engine.busy { await Task.yield() }
            if heard, let pid = w.running(bundleId: "com.apple.Safari").first?.pid { w.chromeWatched[pid]?() } else { engine.poll() }
            while engine.chromeBusy { await Task.yield() }
        }
    }
    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    links.profiles = ["s-default"]
    w.launchWindows = 0 // (Safari started with no window of its own: its copy's are its only ones, each accounted for)
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://a.example/"]) }
    let a = library.items(space: home).first { $0.value["url"] as? String == "https://a.example/" }?.id ?? ""
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": a]) }
    let safari = HostTarget.safariWindow("s-default").id
    let main = engine.hosts[safari]?.window ?? -1
    let pid = w.running(bundleId: "com.apple.Safari").first?.pid ?? -1
    look()
    check("chrome: set up: a web page shown alone (its window the group's direct member, in full screen), its Safari watched for its chrome, nothing drawn over it",
          session.shown[1] == a && main > 0 && engine.hosts[safari]?.direct != nil && engine.hosts[safari]?.mode == .fullScreen && w.wins[main]?.fullScreen == true
            && w.chromeWatched[pid] != nil && window.chromeSaid.isEmpty, "\(main) \(window.chromeSaid)")

    // A. The keys in the address field (its toolbar out): its page given them, the toolbar back up; nothing drawn.
    w.toolbarOut.insert(main)
    let focusedBefore = w.pageFocused.count
    look()
    // (Its toolbar covered meanwhile: it slides back up a moment after its page has the keys.)
    check("chrome: the keys in Safari's address field (its toolbar out): its page given them, its toolbar covered meanwhile",
          w.pageFocused.count == focusedBefore + 1 && w.pageFocused.last == main && window.chromeSaid.last.map { $0.item == a && $0.json?.contains("\"bar\":52") == true } == true
            && lines.contains { $0.contains("its keys in Safari's address field") && $0.contains("its page given them") }, "\(w.pageFocused) \(window.chromeSaid)")
    w.clock += 0.1
    look()
    check("chrome: its toolbar back up: nothing more done, nothing drawn", !w.isToolbarOut(main) && w.pageFocused.count == focusedBefore + 1 && window.chromeSaid.last.map { $0.json == nil } != false, "\(w.pageFocused)")
    w.toolbarOut.remove(main)
    w.toolbarRestsAt[main] = nil

    // B. A sheet holds it down, its box not listed yet: Margin's bar over the toolbar, never a backdrop that can't place
    // the sheet (it would hide it: the real screen, 2026-11-30 22:04); never its keys moved.
    w.toolbarOut.insert(main)
    w.chromeShows[main] = HostChromeRead(focus: "other", sheet: true, dialog: nil, find: nil)
    let calls = w.pageFocused.count
    look()
    let bar = window.chromeSaid.last
    check("chrome: a sheet holding its toolbar down, its box not listed: Margin's bar, never a blind backdrop; its keys left",
          bar?.item == a && bar?.json?.contains("\"bar\":52") == true && bar?.json?.contains("backdrop") == false && w.pageFocused.count == calls,
          "\(window.chromeSaid)")
    w.chromeShows[main] = nil
    w.toolbarOut.remove(main)
    look()
    check("chrome: the sheet gone, its toolbar up: the bar gone", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid)")

    // B2. The real screen's sheet (2026-11-30 22:04): Print at its window's own layer, never raised, hanging from its
    // window's top below the toolbar it forced down: Margin's backdrop with its hole at the sheet, lifted, no bar.
    w.sheetRaises = false
    w.sheetTop = 156
    w.sheetSize = CGSize(width: 780, height: 623)
    w.showSheet(main)
    w.chromeShows[main] = HostChromeRead(focus: "other", sheet: true, dialog: nil, find: nil)
    look()
    let unraised = window.chromeSaid.last
    check("chrome: a sheet at its window's own layer (never raised): Margin's backdrop with its hole at the sheet, lifted, no bar",
          unraised?.item == a && unraised?.json?.contains("\"backdrop\":{\"hole\":[") == true && unraised?.json?.contains("\"lift\":true") == true
            && unraised?.json?.contains("\"bar\"") == false && lines.contains { $0.contains("covered by Margin's backdrop with its sheet's hole") }, "\(window.chromeSaid)")
    w.hideSheet(main)
    w.chromeShows[main] = nil
    w.sheetRaises = true
    w.sheetTop = Double(FakeHostWorld.toolbarHeight)
    w.sheetSize = CGSize(width: 520, height: 610)
    look()
    check("chrome: that sheet gone: the backdrop gone", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid)")

    // C. A page's `confirm`, heard at once (the watch): Margin's card; its OK pressed from Margin's page: Safari's.
    let confirm = HostChromeDialog(kind: "confirm", from: "From “a.example”:", message: "Delete?", value: nil, buttons: ["Cancel", "OK"], window: nil)
    w.chromeShows[main] = HostChromeRead(focus: "dialog", sheet: false, dialog: confirm, find: nil)
    look(heard: true)
    let card = window.chromeSaid.last
    check("chrome: a page's confirm, heard at once: Margin's card with Safari's words and buttons",
          card?.item == a && card?.json?.contains("\"kind\":\"confirm\"") == true && card?.json?.contains("\"buttons\":[\"Cancel\",\"OK\"]") == true
            && card?.json?.contains("From “a.example”:") == true, "\(window.chromeSaid)")
    hostRun {
        session.chromeAction(item: a, .press("OK"))
        for _ in 0..<50 where w.chromeActs.isEmpty { await Task.yield() }
        while engine.chromeBusy { await Task.yield() }
    }
    check("chrome: its OK pressed in Margin's card: Safari's own OK pressed", w.chromeActs == ["\(main) press(\"OK\")"], "\(w.chromeActs)")
    w.chromeShows[main] = nil
    w.clock += 0.5 // (answered as a person does: past `dialogSettle`)
    look(heard: true)
    check("chrome: answered: the card gone", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid)")

    // C2. Safari's reads as it presents a dialog disagree (one sees it, the next not, ms apart): its card kept through a
    // miss within `dialogSettle` of first seeing it; a read after that without it: gone.
    w.chromeShows[main] = HostChromeRead(focus: "dialog", sheet: false, dialog: confirm, find: nil)
    look(heard: true)
    w.chromeShows[main] = HostChromeRead(focus: "page", sheet: false, dialog: nil, find: nil)
    w.clock += 0.01
    look(heard: true)
    check("chrome: a read missing a dialog just seen (Safari presenting it): its card kept",
          window.chromeSaid.last?.json?.contains("\"kind\":\"confirm\"") == true, "\(window.chromeSaid)")
    w.clock += 0.5
    look(heard: true)
    check("chrome: a read without it later: the card gone", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid)")
    w.chromeShows[main] = nil

    // D. An address field that takes the keys back each time (its page never takes them): given back FOCUS_TRIES times,
    // then left; never covered (what's typed would go to a field no one sees).
    w.clock += 2.5 // (a while after the last time its keys were there: its count starts over)
    w.toolbarOut.insert(main)
    w.pageListedAt[main] = w.clock + 100
    let tried = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count
    for _ in 0..<6 { look(heard: true) }
    let tries = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count - tried
    check("chrome: an address field that keeps the keys: given back 3 times, then left, never covered",
          tries == 3 && window.chromeSaid.last.map { $0.json == nil } != false, "\(tries) \(window.chromeSaid)")
    w.pageListedAt[main] = nil
    w.toolbarOut.remove(main)

    // F. A sheet raising Safari's window to the modal panels' level, Accessibility unable to say so (Safari busy drawing
    // a print preview), the sheet not listed yet: Margin's bar and its window lifted at once, from the window server
    // alone; its keys never moved.
    w.toolbarOut.insert(main)
    w.layers[main] = 8
    w.chromeShows[main] = HostChromeRead(focus: "address", sheet: false, dialog: nil, find: nil)
    let focusCalls = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count
    hostRun { engine.lookAtChrome(); while engine.chromeBusy { await Task.yield() } }
    let lifted = window.chromeSaid.last
    check("chrome: a window a sheet raised, Accessibility unable to say so, its box not listed: Margin's bar and its window lifted, its keys left",
          lifted?.item == a && lifted?.json?.contains("\"bar\":52") == true && lifted?.json?.contains("\"lift\":true") == true
            && w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count == focusCalls, "\(window.chromeSaid)")
    w.layers[main] = nil
    w.toolbarOut.remove(main)
    w.chromeShows[main] = nil
    look()
    check("chrome: the sheet gone: the bar gone, Margin's window back", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid)")

    // G. The keys in the address field, its toolbar resting (its popover up over the page), no event of Safari's heard:
    // the next poll's look gives its page the keys.
    w.clock += 2.5 // (a while after D's given-up field: its count starts over)
    w.chromeShows[main] = HostChromeRead(focus: "address", sheet: false, dialog: nil, find: nil)
    let beforeG = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count
    look()
    check("chrome: the keys in its address field with no event heard: the poll's look gives its page them",
          w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count == beforeG + 1, "\(w.calls.suffix(4))")
    w.chromeShows[main] = nil
    look()

    // H. ⌘P in the page shown alone: one freeze, the key passed on as pressed (⌘ and P, to Safari's process), its sheet
    // seen on the window server's word, Margin's backdrop with the sheet's own hole, lifted, never a bar; the screen
    // released (its backdrop not said drawn here: at the cap).
    func covers(_ json: String?) -> [String: Any]? { json.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } }
    let page = engine.hosts[safari].flatMap { w.bounds(window: $0.window) } ?? .zero
    let saidBefore = window.chromeSaid.count, freezes0 = w.freezes, reveals0 = w.reveals
    w.sheetWindow = main
    var done = ""
    hostRun { done = await engine.sheetKey(safari, pid: pid, .print); while engine.chromeBusy { await Task.yield() } }
    let shown = window.chromeSaid.last
    let hole = (covers(shown?.json)?["backdrop"] as? [String: Any])?["hole"] as? [Double]
    check("sheet key: ⌘P passed on as pressed under one freeze, its sheet under Margin's backdrop with the sheet's own hole, lifted, no bar",
          w.keysPassed.last.map { $0.pid == pid && $0.key == 35 && $0.flags == .maskCommand } == true && w.freezes == freezes0 + 1 && w.reveals == reveals0 + 1
            && shown?.item == a && hole.map { abs($0[0] + $0[2] / 2 - page.width / 2) <= 1 && $0[2] == 520 && $0[3] == 610 } == true
            && covers(shown?.json)?["lift"] as? Bool == true && !window.chromeSaid.dropFirst(saidBefore).contains { covers($0.json)?["bar"] != nil }
            && done.contains("the key passed on") && done.contains("its sheet seen"), "\(done) \(window.chromeSaid.dropFirst(saidBefore)) \(page)")
    // (⌘P again while it's up: Safari's own, passed on, nothing frozen.)
    hostRun { done = await engine.sheetKey(safari, pid: pid, .print) }
    check("sheet key: again while its sheet is up: passed on, nothing frozen", w.freezes == freezes0 + 1 && done.contains("up already") && w.keysPassed.count >= 2, done)
    w.sheetWindow = nil
    w.hideSheet(main)
    look()
    check("sheet key: its sheet gone (cancelled): the backdrop gone, Margin's window back at its level", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid.suffix(2))")

    // H1b. The same ⌘P where the sheet stays at its window's own layer (the real screen, 2026-11-30 22:04, never raised):
    // its sheet seen by the toolbar it forced down, its box found hanging from the window's top, the backdrop with that
    // hole drawn under the freeze: never a whole backdrop over the sheet.
    w.sheetRaises = false
    w.sheetTop = 156
    w.sheetSize = CGSize(width: 780, height: 623)
    let saidB = window.chromeSaid.count, freezesB = w.freezes
    w.sheetWindow = main
    hostRun { done = await engine.sheetKey(safari, pid: pid, .print); while engine.chromeBusy { await Task.yield() } }
    let shownB = window.chromeSaid.last
    let holeB = (covers(shownB?.json)?["backdrop"] as? [String: Any])?["hole"] as? [Double]
    check("sheet key: ⌘P with a sheet never raised: its backdrop with the sheet's own hole, never whole, no bar, one freeze",
          w.freezes == freezesB + 1 && shownB?.item == a && holeB.map { $0[1] == 156 && $0[2] == 780 && $0[3] == 623 } == true
            && !window.chromeSaid.dropFirst(saidB).contains { c in (covers(c.json)?["backdrop"] as? [String: Any]).map { $0["hole"] is NSNull } == true }
            && !window.chromeSaid.dropFirst(saidB).contains { covers($0.json)?["bar"] != nil } && done.contains("its sheet seen"),
          "\(done) \(window.chromeSaid.dropFirst(saidB))")
    w.sheetWindow = nil
    w.hideSheet(main)
    w.sheetRaises = true
    w.sheetTop = Double(FakeHostWorld.toolbarHeight)
    w.sheetSize = CGSize(width: 520, height: 610)
    look()
    check("sheet key: that sheet gone: the backdrop gone", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid.suffix(2))")

    // H1c. ⌘S right after Print's Cancel (the real screen, 2026-11-30 22:58): the closing print panel (780×623, larger)
    // still listed as the key is passed; the save panel (880×448) comes after. Its hole is the save panel's, never the
    // closing one's, and never the bar meanwhile.
    w.sheetRaises = false
    w.sheetTop = 156
    let stale = ServerWindow(number: 98_001, pid: pid, layer: 0, bounds: CGRect(x: page.midX - 390, y: page.minY + 156, width: 780, height: 623), onScreen: true)
    w.serverExtra.append(stale)
    w.sheetSize = CGSize(width: 880, height: 448)
    let saidC = window.chromeSaid.count
    w.sheetWindow = main
    hostRun { done = await engine.sheetKey(safari, pid: pid, .save); while engine.chromeBusy { await Task.yield() } }
    let holeC = (covers(window.chromeSaid.last?.json)?["backdrop"] as? [String: Any])?["hole"] as? [Double]
    check("sheet key: ⌘S with the closing print panel still listed: the save panel's hole, never the old one's, no bar",
          holeC.map { $0[2] == 880 && $0[3] == 448 } == true && !window.chromeSaid.dropFirst(saidC).contains { covers($0.json)?["bar"] != nil }
            && !window.chromeSaid.dropFirst(saidC).contains { c in ((covers(c.json)?["backdrop"] as? [String: Any])?["hole"] as? [Double]).map { $0[2] == 780 } == true },
          "\(done) \(window.chromeSaid.dropFirst(saidC))")
    w.serverExtra.removeAll { $0.number == stale.number }
    w.sheetWindow = nil
    w.hideSheet(main)
    w.sheetRaises = true
    w.sheetTop = Double(FakeHostWorld.toolbarHeight)
    w.sheetSize = CGSize(width: 520, height: 610)
    look()

    // H2. A page that takes ⌘P itself (Google Docs): the key passed on, no sheet by the cap: the screen released after it,
    // nothing drawn, nothing moved.
    let said2 = window.chromeSaid.count, freezes1 = w.freezes, moves = w.calls.filter { $0.hasPrefix("tileRect") || $0.hasPrefix("frame \(main) ") }.count
    let t2 = w.clock
    hostRun { done = await engine.sheetKey(safari, pid: pid, .print) }
    check("sheet key: a page that takes the key: passed on, released at the cap, nothing drawn or moved",
          w.freezes == freezes1 + 1 && w.reveals == w.freezes && w.clock - t2 >= 0.99 && window.chromeSaid.count == said2
            && w.calls.filter { $0.hasPrefix("tileRect") || $0.hasPrefix("frame \(main) ") }.count == moves && w.bounds(window: main) == page && done.contains("no sheet"), "\(done) \(w.clock - t2)")

    // I. The keys read in the address field and in the page in turn, a look ~33 ms apart (something putting them back
    // each time): its page given them FOCUS_TRIES times, then left. A read of its page between two of the field's never
    // starts the count again (before, each did: 1 961 tries in 77 s on the real Mac, 2026-12-19).
    w.chromeShows[main] = HostChromeRead(focus: "page", sheet: false, dialog: nil, find: nil)
    look(heard: true)
    w.clock += 2.5 // (out of the field for longer than the hold on end: whatever count there was starts again)
    look(heard: true)
    let triedI = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count
    for i in 0..<60 {
        w.chromeShows[main] = HostChromeRead(focus: i % 2 == 0 ? "address" : "page", sheet: false, dialog: nil, find: nil)
        look(heard: true)
        w.clock += 0.033
    }
    let triesI = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count - triedI
    check("chrome: keys going back and forth between its address field and its page: given back 3 times, then left",
          triesI == 3, "\(triesI)")
    // (Out of the field for the hold on end, then back in it, as a person's next accidental click: given back again.)
    w.chromeShows[main] = HostChromeRead(focus: "page", sheet: false, dialog: nil, find: nil)
    look(heard: true)
    w.clock += 2.5
    w.chromeShows[main] = HostChromeRead(focus: "address", sheet: false, dialog: nil, find: nil)
    look(heard: true)
    check("chrome: …the keys out of the field for a while, then back in it: given back again",
          w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count - triedI == 4, "\(w.calls.filter { $0.hasPrefix("focusPage") }.count)")
    w.chromeShows[main] = HostChromeRead(focus: "page", sheet: false, dialog: nil, find: nil)
    look(heard: true)
    w.clock += 2.5
    look(heard: true)
    w.chromeShows[main] = nil

    // E. The page's word for an action.
    check("chrome: the page's word read as an action, or refused",
          HostChromeAction(page: ["action": "press", "title": "OK"]) == .press("OK") && HostChromeAction(page: ["action": "findNext"]) == .findNext
            && HostChromeAction(page: ["action": "press"]) == nil && HostChromeAction(page: ["action": "press", "title": ""]) == nil
            && HostChromeAction(page: ["action": "click"]) == nil && HostChromeAction(page: [:]) == nil)

    // F. (Not Safari's chrome: the same window's other word from the engine.) The keys an app reads as it starts held as
    // the engine is to start it (HostEngine `onKeysHeld`, margin-core host/keys.rs): told to the window hosting, with
    // the app's name (the catalog's; none found: nil); cleared once let go.
    session.appName = { $0 == "com.apple.TextEdit" ? "TextEdit" : nil }
    session.keysHeld(nil, bundle: "com.apple.TextEdit", ["⌥", "⌘"])
    session.keysHeld(nil, bundle: "com.example.not-installed", ["⌘"])
    session.keysHeld(nil, bundle: "com.example.not-installed", nil)
    check("keys: the window hosting told the keys held and the app's name, then nothing",
          window.keysSaid.map { $0.keys } == [["⌥", "⌘"], ["⌘"], nil] && window.keysSaid.first?.app == "TextEdit" && window.keysSaid[1].app == nil,
          "\(window.keysSaid)")
}

// The single-Space group on the stand-in (host-tests.swift's `groupedWorld`, its plain case): Safari's main window a
// direct member of Margin's Space, in full screen, the only kind Safari's chrome is looked at for.
private func chromeGroup(_ w: FakeHostWorld, _ e: HostEngine) {
    w.tilesOn = true
    w.anchorsOn = true
    w.jumpOnFullScreen = true
    w.exitLeavesTile = false
    e.options.directTiles = true
    e.groupOperations = .init(capacity: { count, s in
        w.maxTileConfig[s] = count
        return true
    }, position: { divider, s, shell in
        w.groupSync.append(shell)
        guard let tiles = w.tiles[s], tiles.count >= 2, let edges = w.reservation[s] else { return false }
        w.groupPositions += 1
        var wanted = edges
        wanted.left += divider.x - FakeHostWorld.tileDisplay.minX - FullScreenGroup.baseWidth
        wanted.right -= Double(tiles.count - 2)
        w.tileRects[tiles[1]] = wanted.inset(FakeHostWorld.tileDisplay)
        return true
    }, detach: { tile, spare in
        w.moveTile(tile, to: spare, index: 1)
    }, companion: { _, source in
        let s = source ?? w.nextId
        let t = w.nextId + 1, n = w.nextWindow
        w.nextId += 2
        w.nextWindow += 1
        if source == nil { w.owner[s] = 1 }
        w.tiles[s] = [t] + (w.tiles[s] ?? [])
        w.wins[n] = .init(pid: 1, fullScreen: true, spaces: [s], tiled: true)
        w.tileWindow[t] = n
        if let last = w.tiles[s]?.last, let doc = w.tileWindow[last] { w.wins[doc]?.tiled = true }
        w.relayFirstTwo(s)
        return .init(number: n, close: {
            w.tiles[s]?.removeAll { $0 == t || w.emptyTiles[$0] != nil }
            if w.tiles[s]?.isEmpty == true { w.tiles[s] = nil; w.owner[s] = nil }
            else if let tile = w.tiles[s]?.first, let doc = w.tileWindow[tile] {
                w.owner[s] = w.wins[doc]?.pid
                w.wins[doc]?.tiled = false
            }
            w.wins[n] = nil
            w.tileWindow[t] = nil
        })
    }, identity: { tile, window in
        if let window, w.tileWindow(tile) != window { return nil }
        return "tile-\(tile)"
    }, hit: { _, _ in
        guard let front = w.front else { return 0 }
        return w.focused[front] ?? 0
    })
}
