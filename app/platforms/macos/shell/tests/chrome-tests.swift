// Safari's own chrome over a hosted window (margin-core host/chrome.rs, SafariChrome.swift), part of tests.swift's run:
// the library, the session, the real engine on the stand-in world (host-tests.swift `FakeHostWorld`: its toolbar out
// while its keys are in its address field, as a window Safari made) and its window's `setChrome`:
// A. the keys in the address field: the page given them, its toolbar back up, nothing drawn over it meanwhile;
// B. a sheet holding the toolbar down: Margin's bar over its band (its height), told for the item shown; gone with it;
// C. a page dialog (heard at once through the watch): Margin's card; a press of one of its buttons presses Safari's; gone;
// D. an address field that keeps taking the keys back: given back `FOCUS_TRIES` times, then left, never covered;
// E. the page's word for an action read as one, or refused.
import AppKit
import Foundation

func chromeTests() {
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
    w.tilesOn = true
    w.staged = true
    w.toolbarAbove = ["com.apple.Safari"]
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    engine.options.privateRetire = 0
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
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://a.example/"]) }
    let a = library.items(space: home).first { $0.value["url"] as? String == "https://a.example/" }?.id ?? ""
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": a]) }
    let safari = HostTarget.safariWindow("s-default").id
    let main = engine.hosts[safari]?.window ?? -1
    let pid = w.running(bundleId: "com.apple.Safari").first?.pid ?? -1
    look()
    check("chrome: set up: a web page shown alone, its Safari watched for its chrome, nothing drawn over it",
          session.shown[1] == a && main > 0 && w.chromeWatched[pid] != nil && window.chromeSaid.isEmpty, "\(main) \(window.chromeSaid)")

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

    // B. A sheet holds it down: Margin's bar over its band, for the item shown; never its keys moved.
    w.toolbarOut.insert(main)
    w.chromeShows[main] = HostChromeRead(focus: "other", sheet: true, dialog: nil, find: nil)
    let calls = w.pageFocused.count
    look()
    let bar = window.chromeSaid.last
    check("chrome: a sheet holding its toolbar down: Margin's bar over its band (52 pt), told for the item shown; its keys left",
          bar?.item == a && bar?.json?.contains("\"bar\":52") == true && w.pageFocused.count == calls
            && lines.contains { $0.contains("covered by Margin's its toolbar's bar") }, "\(window.chromeSaid)")
    w.chromeShows[main] = nil
    w.toolbarOut.remove(main)
    look()
    check("chrome: the sheet gone, its toolbar up: the bar gone", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid)")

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
    // a print preview): Margin's bar and its window lifted at once, from the window server alone; its keys never moved.
    w.toolbarOut.insert(main)
    w.layers[main] = 8
    w.chromeShows[main] = HostChromeRead(focus: "address", sheet: false, dialog: nil, find: nil)
    let focusCalls = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count
    hostRun { engine.lookAtChrome(); while engine.chromeBusy { await Task.yield() } }
    let lifted = window.chromeSaid.last
    check("chrome: a window a sheet raised, Accessibility unable to say so: Margin's bar and its window lifted, its keys left",
          lifted?.item == a && lifted?.json?.contains("\"bar\":52") == true && lifted?.json?.contains("\"lift\":true") == true
            && w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count == focusCalls, "\(window.chromeSaid)")
    w.layers[main] = nil
    w.toolbarOut.remove(main)
    w.chromeShows[main] = nil
    look()
    check("chrome: the sheet gone: the bar gone, Margin's window back", window.chromeSaid.last.map { $0.item == a && $0.json == nil } == true, "\(window.chromeSaid)")

    // G. The keys in the address field, its toolbar resting (its popover up over the page), no event of Safari's heard:
    // the next poll's look gives its page the keys.
    w.chromeShows[main] = HostChromeRead(focus: "address", sheet: false, dialog: nil, find: nil)
    let beforeG = w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count
    look()
    check("chrome: the keys in its address field with no event heard: the poll's look gives its page them",
          w.calls.filter { $0 == "focusPage \(pid) \(main)" }.count == beforeG + 1, "\(w.calls.suffix(4))")
    w.chromeShows[main] = nil
    look()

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
