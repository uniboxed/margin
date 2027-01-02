// A browser's private window in Margin's page area (HostPrivate.swift), on the stand-in's world (fake-host-world.swift), part
// of tests.swift's run: asked of its browser's copy or its own menu, known among others, never a normal one in its place,
// closed by its own button, first at the quit; Firefox's own start kept for it; one nobody asked for; the keys while one is
// in front; and what it leaves out (the record of what Margin left, the apps to keep at a quit). A page of a private window of
// Margin's own (⇧⌘N): the window its copy makes for it, tucked under Margin's look as any page's, one left over, and what that
// Margin window's page may ask of the app.
import AppKit
import Foundation
import MarginCore

private let here = FakeHostWorld.marginSpace

// Its browser's menu, address field and second start, played.
private final class FakeDoor: PrivateDoor, @unchecked Sendable {
    var says = PrivateMenu.ready
    var opens: () -> Void = {} // what a pick of it does
    var pressed: [String] = [], entered: [String] = [], again: [String] = []
    var others: Set<Int> = [] // windows with no address field
    var takesAddress = true
    var known = true // it says which are
    func menu(_ pid: pid_t, key: String, press: Bool) async -> PrivateMenu {
        if says == .ready, press { pressed.append(key); await MainActor.run { opens() } }
        return says
    }
    func enters(_ address: String, _ pid: pid_t, window: Int) async -> Bool { entered.append("\(address) in \(window)"); return takesAddress }
    func startsAgain(_ pid: pid_t, at address: String) async -> Bool { again.append(address); await MainActor.run { opens() }; return true }
    func browses(_ pid: pid_t, window: Int) async -> Bool? { known ? !others.contains(window) : nil }
}

private final class Privates {
    let r: HostRig, door = FakeDoor(), browser: String, bundle: String
    var answer: (CGRect?) -> PrivateAsk? = { _ in .menu(nil) } // the core's word for one asked for
    var asked = 0
    init(_ browser: String, marker: URL? = nil) {
        r = HostRig(marker: marker)
        self.browser = browser
        bundle = HostTarget.itemBrowser(browser)?.bundle ?? FakeHostWorld.safari
        r.world.installed.insert(bundle)
        if browser == "chrome" { r.world.windowless.insert(bundle) }
        r.engine.privateDoor = door
        r.engine.requestPrivate = { [weak self] _, at in self?.asked += 1; return self?.answer(at) }
        r.engine.browserLinked = { _ in true }
        door.opens = { [weak self] in self?.makes() }
    }
    var pid: pid_t { r.world.pid(bundle) }
    @discardableResult func makes(_ at: CGRect? = nil) -> Int { r.world.newWindow(of: pid, at ?? CGRect(x: 60, y: 90, width: 900, height: 700)) }
    func target(_ n: Int) -> HostTarget { .privateWindow(browser, n) }
    func window(_ n: Int = 1) -> Int { r.engine.hosts[target(n).id]?.window ?? 0 }
    @discardableResult func open(_ n: Int = 1) -> HostResult {
        let r = r, its = target(n)
        let got = r.run { await r.engine.open(app: its, in: r.placement, marginWindow: FakeHostWorld.marginWindow, marginSpace: here, wanted: { true }) }
        r.pass(HostRig.moment)
        return got ?? .failed(.window, "never ended")
    }
    func waits(_ s: Double) { let w = r.world; r.run { await w.sleep(s) } }
    // Its copy in private windows: each page asked for has a window of its own, with a title bar and nothing else.
    @discardableResult func makesPage(_ at: CGRect?) -> Int { let n = makes(at); door.others.insert(n); r.world.toolbars.remove(n); return n }
    func pages() { answer = { [weak self] at in self?.makesPage(at); return .bare(at, unknown: false) } }
}

// What its browser's copies say of its windows (`hostWindows`: where the normal ones are, where the ones made for a page of
// Margin's are, how many private ones there are), as the session reads it.
private final class Copies {
    var windows: [CGRect] = [], pages: [CGRect] = [], privates = 0, says = true
    let links = FakeHostedLinks()
    private let session: HostedSession, root = tempFolder("private-copies")
    init(_ p: Privates) {
        let session = HostedSession(library: Library.open(dataRoot: root, background: false), engine: p.r.engine, links: links), w = p.r.world
        self.session = session
        if p.browser == "safari" { links.profiles = ["s-default"] } else { links.chromium = [p.browser: [p.browser]] }
        links.opens(in: w)
        (session.sleep, session.now) = ({ await w.sleep($0) }, { 1000 + w.clock })
        links.onOther = { [weak self] _, type, _ in
            guard let self, says, type == "hostWindows" else { return nil }
            func place(_ b: CGRect) -> JSONObject { ["left": Double(b.minX), "top": Double(b.minY), "width": Double(b.width), "height": Double(b.height)] }
            return ["windows": windows.map(place), "others": [], "private": privates, "privatePages": pages.map(place)]
        }
        p.r.engine.leftPrivate = { await session.leftPrivate($0, $1, shown: $2) }
        p.r.engine.listsWindow = { await session.listsWindow($0, $1) }
    }
    deinit { try? FileManager.default.removeItem(at: root) }
}

func privateWindowTests() {
    known()
    byItsCopy()
    byItsMenu()
    normalFirst()
    firefoxsStart()
    closing()
    unasked()
    keys()
    pages()
    pagesLeft()
    windowAsks()
    marginsOwn()
}

private func known() {
    let at = CGRect(x: 0, y: 0, width: 800, height: 600), off = CGRect(x: 40, y: 40, width: 500, height: 400)
    typealias E = HostEngine
    check("private: which window it is: where it was asked for, among a page's popup and its browser's settings",
          E.found([(3, off, true), (4, at, true), (5, off, false)], near: at) == .one(4) && E.found([(3, off, false), (4, at, nil)], near: at) == .one(4))
    check("private: ...the only one its browser browses in, where nobody can say the place", E.found([(3, off, false), (4, at, true)], near: nil) == .one(4))
    check("private: ...two that could be it: neither", E.found([(3, off, true), (4, at, true)], near: nil) == .several && E.found([(3, at, true), (4, at, nil)], near: at) == .several)
    check("private: ...none yet, or only a popup", E.found([], near: at) == .none && E.found([(3, off, false)], near: at) == .none)
    check("private: its id, and that it's never one of a copy's windows", HostTarget.privateWindow("chrome", 2).id.raw == "private:chrome#2" && HostTarget.privateWindow("safari", 1).copyWindow == nil
          && HostTarget.privateWindow("chrome", 2).itemPage == nil && "\(HostTarget.privateWindow("chrome", 2).id)" == "private:chrome#2")
    check("private: each browser's own key for it in its menu, and which one starts again for an address",
          Browsers.all.map { "\($0.id) \($0.privateKey ?? "none")\($0.privateStarts ? " again" : "")" } == ["safari N", "chrome N", "edge N", "brave N", "firefox P again"], "\(Browsers.all.map { "\($0.id) \($0.privateKey ?? "none")" })")
}

private func byItsCopy() {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent("margin-private-\(ProcessInfo.processInfo.processIdentifier).json")
    defer { try? FileManager.default.removeItem(at: file) }
    let p = Privates("chrome", marker: file), r = p.r, w = r.world
    // (A page's popup comes in the same moment.)
    p.answer = { at in p.door.others.insert(p.makes(CGRect(x: 500, y: 300, width: 420, height: 380))); p.makes(at); return .made }
    let got = p.open(), n = p.window(), page = HostRig.page
    check("private: Chrome's, asked of its copy: shown whole over the page area, a page's popup left alone", got == .shown(p.target(1).id, placed: true) && w.order().dropFirst().first == n
          && w.bounds(window: n) == page.insetBy(dx: -HostEngine.crop, dy: -HostEngine.crop) && w.keys == n && p.door.pressed.isEmpty, "\(got) \(r.order) \(r.engine.r(w.bounds(window: n)))")
    check("private: ...nothing drawn over its top, no buttons of its painted out", r.engine.titleInView(n) == nil && r.engine.buttonsPid(n) == nil)
    r.engine.saveMarker()
    let kept = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
    check("private: ...not in the record of what Margin left, its browser is", !kept.contains("private") && !kept.contains("\"number\":\(n)") && kept.contains(p.bundle), kept)
    check("private: ...no app of the person's to keep at a quit", r.engine.quitApps().isEmpty)
    check("private: ...and the log says nothing but its browser, its number and times", !r.said.contains { $0.contains("http") } && r.said.contains { $0.contains("private:chrome#1: open: Chrome") }, "\(r.said.suffix(4))")
    // Another, and a page of the same browser between them: each its own window.
    p.answer = { p.makes($0); return .made }
    p.open(2)
    check("private: a second one: its own window, the first out of sight", p.window(2) != n && p.window(2) != 0 && r.engine.shown == p.target(2).id && w.keys == p.window(2), r.order)
    // Said no: told, nothing pressed, no window of any kind.
    let before = w.windows(of: p.pid)
    for step in [HostStep.privateOff, .privateAddress, .window] {
        p.answer = { _ in .not(step) }
        let said = p.open(3)
        guard case .failed(step, _) = said else { check("private: refused as \(step)", false, "\(said)"); continue }
        check("private: its browser says no (\(step)): said, no window made in its place, no menu tried", w.windows(of: p.pid) == before && p.door.pressed.isEmpty && r.engine.hosts[p.target(3).id] == nil, "\(said)")
    }
    // Made, and it never comes: said, and it isn't asked for twice.
    p.answer = { _ in .made }
    r.engine.options.windowWait = 1
    let times = p.asked, none = p.open(4)
    check("private: none came: said, asked for once", { if case .failed(.window, _) = none { true } else { false } }() && p.asked == times + 1, "\(none)")
}

private func byItsMenu() {
    // Safari's: no copy can make one. Its menu's own, at an address by its own field, and no page's window touched.
    do {
        let p = Privates("safari"), r = p.r, w = r.world
        p.answer = { _ in .menu("https://example.com/a") }
        let got = p.open(), n = p.window()
        check("private: Safari's, by its menu's ⇧⌘N: shown, its address entered in that window", got == .shown(p.target(1).id, placed: true) && p.door.pressed == ["N"]
              && p.door.entered == ["https://example.com/a in \(n)"] && w.keys == n, "\(got) \(p.door.pressed) \(p.door.entered)")
        check("private: ...Safari started with none of its own, and none of its last run's", ["-OpenPrivateWindowWhenNotRestoringSessionAtLaunch", "-AlwaysRestoreSessionAtLaunch"].allSatisfy { a in
            w.lastArguments.firstIndex(of: a).map { w.lastArguments[$0 + 1] == "NO" } == true })
        let rebuilt = r.said.count
        r.open("page")
        check("private: ...a page of Safari's after it: its own window, the private one kept", r.engine.shown == r.id("page") && p.window() == n && w.bounds(window: n) != nil, "\(r.said.dropFirst(rebuilt))")
    }
    // Greyed, or gone: Screen Time's in Safari, whoever manages the Mac's elsewhere. Never pressed, never a normal one.
    for (browser, step) in [("safari", HostStep.privateLimited), ("chrome", .privateOff), ("firefox", .privateOff)] {
        let p = Privates(browser), r = p.r
        if browser == "firefox" { r.run { await r.engine.start(bundleId: p.bundle) }; p.waits(2) }
        p.door.says = .off
        p.answer = { _ in .menu("https://example.com/") }
        let got = p.open(), made = r.world.windows(of: p.pid).count
        check("private: \(browser)'s menu has none to give: said, nothing opened", { if case .failed(step, _) = got { true } else { false } }() && p.door.again.isEmpty && p.door.pressed.isEmpty
              && made <= (browser == "safari" ? 1 : 0) && r.engine.hosts.isEmpty, "\(got) \(made)")
    }
    // Two at once, nothing to tell them apart: neither is taken.
    do {
        let p = Privates("chrome"), r = p.r
        p.door.opens = { p.makes(); p.makes(CGRect(x: 200, y: 160, width: 900, height: 700)) }
        let got = p.open()
        check("private: two came at once: neither taken, said in good time", { if case .failed(.window, _) = got { true } else { false } }() && r.engine.hosts.isEmpty && r.world.clock < 4, "\(got) after \(r.world.clock)")
    }
}

// Asked of its browser's menu, and a normal window comes first (another app's link in the same moment): what's private is never
// put into that one.
private func normalFirst() {
    let at = CGRect(x: 200, y: 160, width: 900, height: 700)
    // Its copy lists the normal one: waited on for the private one, which has its address.
    for browser in ["safari", "chrome"] {
        let p = Privates(browser), r = p.r, w = r.world, copies = Copies(p)
        var normal = 0
        p.answer = { _ in .menu("https://example.com/secret") }
        p.door.opens = { (normal, copies.windows) = (p.makes(at), [at]); w.after(1.5) { p.makes() } }
        let got = p.open(), n = p.window()
        check("private (\(browser)): a normal window came first, as its copy lists: left, and the private one that came next has the address", got == .shown(p.target(1).id, placed: true)
              && normal != 0 && n != normal && p.door.entered == ["https://example.com/secret in \(n)"] && w.bounds(window: normal) == at, "\(got) normal \(normal) \(p.door.entered)")
    }
    // Both at once: told apart the same way.
    do {
        let p = Privates("safari"), copies = Copies(p)
        var normal = 0
        p.answer = { _ in .menu("https://example.com/secret") }
        p.door.opens = { (normal, copies.windows) = (p.makes(at), [at]); p.makes() }
        let got = p.open(), n = p.window()
        check("private: a normal window came with it, as its copy lists: the other one has the address", got == .shown(p.target(1).id, placed: true) && n != normal && p.door.entered == ["https://example.com/secret in \(n)"], "\(got) normal \(normal) \(p.door.entered)")
    }
    // Safari only just started, no copy linked: the window it opens by itself, a moment after it runs, isn't it.
    do {
        let p = Privates("safari"), r = p.r
        var there: [Int] = []
        p.answer = { _ in .menu("https://example.com/secret") }
        p.door.opens = { there = r.world.windows(of: p.pid); r.world.after(0.2) { p.makes() } }
        let got = p.open(), n = p.window()
        check("private: Safari started for it: the window it opens by itself is there first, and never has the address", got == .shown(p.target(1).id, placed: true) && there.count == 1 && !there.contains(n)
              && p.door.entered == ["https://example.com/secret in \(n)"], "\(got) \(there) \(p.door.entered)")
    }
    // None comes after it: said, nothing typed anywhere, and that window stays.
    do {
        let p = Privates("safari"), r = p.r, copies = Copies(p)
        var normal = 0
        r.engine.options.windowWait = 2
        p.answer = { _ in .menu("https://example.com/secret") }
        p.door.opens = { (normal, copies.windows) = (p.makes(at), [at]) }
        let got = p.open()
        check("private: only a normal window came: said, nothing entered in it", { if case .failed(.window, _) = got { true } else { false } }() && p.door.entered.isEmpty && r.world.bounds(window: normal) == at && r.engine.hosts.isEmpty, "\(got) \(p.door.entered)")
    }
    // Its copy says none is there: taken as it's come.
    do {
        let p = Privates("safari"), copies = Copies(p)
        p.answer = { _ in .menu("https://example.com/a") }
        let got = p.open()
        check("private: the only new one, and its copy lists none there: it", got == .shown(p.target(1).id, placed: true) && p.door.entered.count == 1 && copies.links.types().contains("hostWindows"), "\(got)")
    }
    // No copy's word, an answer that never comes too: a moment for another to come. Two then: neither, and nothing typed.
    for silent in [false, true] {
        let p = Privates("safari"), r = p.r, w = r.world, copies = Copies(p)
        copies.says = false
        if silent { copies.links.silent = ["hostWindows"] }
        p.answer = { _ in .menu("https://example.com/secret") }
        p.door.opens = { p.makes(at); w.after(0.4) { p.makes() } }
        let got = p.open()
        check("private: a normal window came first, and no copy says which it is\(silent ? ", its answer lost" : ""): neither, nothing entered", { if case .failed(.window, _) = got { true } else { false } }() && p.door.entered.isEmpty && w.clock < 6, "\(got) \(p.door.entered) after \(w.clock)")
    }
}

private func firefoxsStart() {
    do {
        let p = Privates("firefox")
        p.door.says = .off
        p.answer = { _ in .menu("https://example.com/") }
        let got = p.open()
        check("private: Firefox starts with private browsing disabled: no address given, no window taken",
              { if case .failed(.privateOff, _) = got { true } else { false } }() && !p.r.world.lastArguments.contains("https://example.com/")
              && p.door.entered.isEmpty && p.r.engine.hosts.isEmpty && p.r.world.windows(of: p.pid).isEmpty, "\(got)")
    }
    do {
        let p = Privates("safari")
        p.door.takesAddress = false
        p.answer = { _ in .menu("https://example.com/") }
        let got = p.open()
        check("private: an address the browser didn't take is said, no blank window in its place", { if case .failed(.privateAddress, _) = got { true } else { false } }()
              && p.r.engine.hosts.isEmpty && p.door.entered.count == 1, "\(got)")
    }
    // Not running: keep the one it starts with, and only then give it the address.
    do {
        let p = Privates("firefox"), r = p.r, w = r.world
        p.answer = { _ in .menu("https://example.com/a") }
        let got = p.open()
        check("private: Firefox started for one: the window it starts with is that one", got == .shown(p.target(1).id, placed: true) && w.windows(of: p.pid) == [p.window()] && w.keys == p.window(), "\(got) \(r.order)")
        check("private: ...its address only after its menu allows private browsing", w.lastArguments.first == "-private-window" && !w.lastArguments.contains("https://example.com/a")
              && p.door.entered == ["https://example.com/a in \(p.window())"] && p.door.pressed.isEmpty && p.door.again.isEmpty, "\(w.lastArguments)")
        p.waits(3)
        check("private: ...and never closed as its start's", w.bounds(window: p.window()) != nil && r.engine.shown == p.target(1).id)
        // Running: at an address by a second start, else its menu's ⇧⌘P (its ⇧⌘N opens the last window closed).
        p.open(2)
        check("private: Firefox running, at an address: started once more for it, its menu only read", p.door.again == ["https://example.com/a"] && p.door.pressed.isEmpty && p.window(2) != p.window(1) && p.window(2) != 0)
        p.answer = { _ in .menu(nil) }
        p.open(3)
        check("private: ...with none: its menu's ⇧⌘P", p.door.pressed == ["P"] && p.window(3) != 0)
    }
}

private func closing() {
    // Closed by its own button; its row goes as its window does.
    do {
        let p = Privates("chrome"), r = p.r, w = r.world
        p.open()
        let n = p.window(), id = p.target(1).id
        r.run { await r.engine.close(id) }
        p.waits(1)
        check("private: closed: by its window's own button, its row's word after it's gone", w.calls.contains("close \(n)") && w.bounds(window: n) == nil && r.engine.hosts.isEmpty
              && r.margin.events.contains(.windowClosed(id)), "\(r.told)")
        check("private: ...its browser runs on", w.processRuns(pid: p.pid))
    }
    // It asks something: still there, and shown for the person to answer.
    do {
        let p = Privates("chrome"), r = p.r
        r.picksForward = false
        p.open()
        let id = p.target(1).id
        r.open("Notes")
        r.world.fail = ["close"]
        r.run { await r.engine.close(id) }
        p.waits(1.5)
        check("private: one that asks before it closes: kept, and shown", r.engine.hosts[id] != nil && r.margin.events.contains(.broughtForward(id)), "\(r.told)")
        r.world.fail = []
    }
    // The person's own ⌘W on its last tab: heard, its row's word said.
    do {
        let p = Privates("safari"), r = p.r
        p.open()
        r.world.closeWindow(p.window())
        p.waits(1)
        check("private: closed in its browser: heard", r.engine.hosts.isEmpty && r.margin.events.contains(.windowClosed(p.target(1).id)), "\(r.told)")
    }
    // Margin quits: these first, then their browsers.
    do {
        let p = Privates("chrome"), r = p.r, w = r.world
        p.open()
        let n = p.window(), pid = p.pid
        r.run { await r.engine.quitAll() }
        let shut = w.calls.firstIndex(of: "close \(n)"), ended = w.calls.firstIndex(of: "terminate \(pid)")
        check("private: Margin quits: it's closed first, then its browser", shut != nil && ended != nil && shut! < ended! && !w.processRuns(pid: pid), "\(w.calls.suffix(8))")
    }
}

private func unasked() {
    let p = Privates("chrome"), r = p.r, w = r.world
    var asks: [String] = [], next = 7, takes = true
    r.engine.strayWindow = { b, at in asks.append(b); next += 1; return takes ? .privateWindow(b, next) : nil }
    p.open()
    r.open("Notes")
    // (Its settings, a page's popup, a small one: never asked about.)
    p.door.others = [p.makes()]
    p.makes(CGRect(x: 100, y: 100, width: 380, height: 260))
    p.waits(2)
    check("private: its browser's other windows aren't pages to take in", asks.isEmpty, "\(asks)")
    let n = p.makes()
    p.waits(0.2)
    check("private: a window nobody asked for: left for half a second", asks.isEmpty)
    p.waits(2)
    let h = r.engine.hosts[HostTarget.privateWindow("chrome", 8).id]
    check("private: ...then asked about once, and a row's from then on, never called private", asks == ["chrome"] && h?.window == n && h?.privateName == "Chrome Window" && r.engine.hosts[p.target(1).id]?.privateName == "Private Window", "\(asks)")
    // One its copies list: a page's or the person's own. Left as it is.
    takes = false
    let other = p.makes()
    p.waits(12)
    check("private: one its copies list: left as it is, not asked about for ever", !r.engine.hosts.values.contains { $0.window == other } && asks.count <= 4 && w.bounds(window: other) != nil, "\(asks.count)")
    // None of its copies linked yet: nobody to ask, so nothing is taken in; one that never links is waited for only so long.
    var linked = false
    r.engine.browserLinked = { _ in linked }
    (takes, asks) = (true, [])
    let early = p.makes()
    p.waits(6)
    check("private: a window there before its browser's copy is linked: waited for", asks.isEmpty && !r.engine.hosts.values.contains { $0.window == early }, "\(asks.count)")
    (takes, linked) = (false, true)
    p.waits(2)
    check("private: ...then asked about, and left where the copy lists it", asks.count == 1 && !r.engine.hosts.values.contains { $0.window == early }, "\(asks.count)")
    (takes, linked) = (true, false)
    let never = p.makes()
    func has() -> Bool { r.engine.hosts.values.contains { $0.window == never } }
    p.waits(12)
    let soon = has()
    p.waits(6)
    check("private: ...with no copy after a quarter of a minute: a row for it all the same", !soon && has(), "\(soon) \(has())")
}

private func keys() {
    check("private: the browser keeps the keys for its tabs", !ShortcutSet.hostIsBrowser(target: .privateWindow("chrome", 1), safariWindow: nil, bundles: Browsers.bundles))
    let all = ShortcutSet.bindings
    func held(_ own: Bool) -> [Combo: AppCommand] { ShortcutSet.held(all, marginInFront: false, browser: true, private: own, spaces: 9, items: 9) }
    let its = ["Meta+KeyT", "Meta+KeyL", "Meta+KeyD", "Shift+Meta+KeyC", "Shift+Meta+KeyT", "Meta+Digit1", "Meta+Digit9"].compactMap(Combo.parse)
    let margins = ["Shift+Meta+KeyN", "Meta+KeyN", "Alt+Meta+KeyN", "Alt+Meta+ArrowDown", "Alt+Meta+ArrowRight", "Ctrl+Digit1"].compactMap(Combo.parse)
    check("private: in one its tabs' and its address's keys are its browser's", its.count == 7 && its.allSatisfy { held(true)[$0] == nil && held(false)[$0] != nil }, "\(held(true).keys)")
    check("private: ...and Margin's own stay Margin's", margins.count == 6 && margins.allSatisfy { held(true)[$0] != nil }, "\(margins.filter { held(true)[$0] == nil })")
    let fake = FakeRegistrar(), shortcuts = AppShortcuts(registrar: fake)
    let close = AppKey.closeTab.combo, minimize = AppKey.minimize.combo
    shortcuts.setAppKeyGuard(active: true)
    let page = Set(fake.held.values)
    shortcuts.setAppKeyGuard(active: true, private: true)
    let own = Set(fake.held.values)
    shortcuts.setAppKeyGuard(active: true, private: false)
    check("private: ⌘W is Margin's in a page, let go in a private window of that same browser, and Margin's again after", page.contains(close) && !own.contains(close) && own.contains(minimize) && Set(fake.held.values) == page, "\(own)")
}

// ---- a page of a private window of Margin's own (⇧⌘N) ----

private func pages() {
    typealias E = HostEngine
    let at = CGRect(x: 0, y: 0, width: 800, height: 600), off = CGRect(x: 40, y: 40, width: 500, height: 400)
    check("private page: its window: the one where its copy says it made it, whether it has an address field or not",
          E.foundBare([(3, off, true), (4, at, false)], at: at) == .one(4) && E.foundBare([(4, at, nil)], at: at) == .one(4) && E.foundBare([(3, at, true), (4, at, false)], at: at) == .one(4))
    check("private page: ...none there, or no place said: none, never the only other one; two there: neither",
          E.foundBare([(3, off, false)], at: at) == .none && E.foundBare([(3, at, false)], at: nil) == .none && E.foundBare([(3, at, false), (4, at, false)], at: at) == .several)

    let file = FileManager.default.temporaryDirectory.appendingPathComponent("margin-private-page-\(ProcessInfo.processInfo.processIdentifier).json")
    defer { try? FileManager.default.removeItem(at: file) }
    for browser in ["chrome", "safari"] {
        let p = Privates(browser, marker: file), r = p.r, w = r.world, page = HostRig.page
        var popup = 0
        // (A sign-in window a page of its opened comes in the same moment.)
        p.answer = { at in popup = p.makesPage(CGRect(x: 500, y: 300, width: 420, height: 380)); p.makesPage(at); return .bare(at, unknown: false) }
        let got = p.open()
        p.waits(2) // (Safari's page is read once it's there)
        let n = p.window(), h = r.engine.hosts[p.target(1).id], its = w.bounds(window: n) ?? .zero
        // (Its title bar and the line under it, 33 pt, above the page area: under Margin's toolbar, as a normal page's.)
        check("private page (\(browser)): shown over the page area, its title bar tucked above it", got == .shown(p.target(1).id, placed: true) && n != popup && h?.paged == true && h?.top == 32
              && its.minY == page.minY - 33 && its.minX < page.minX && its.maxX > page.maxX && its.maxY > page.maxY && its == r.engine.aim(h!), "\(got) \(r.engine.r(its)) top \(h?.top ?? -1)")
        check("private page (\(browser)): ...with the keys, nothing pressed in its browser's menus, never in its address field", w.keys == n && p.door.pressed.isEmpty && p.door.entered.isEmpty && p.asked == 1, r.order)
        check("private page (\(browser)): ...its title bar said to the window controller, its sign-in window no part of it", r.engine.titleInView(n) == 33 && w.bounds(window: popup) != nil && r.engine.hosts.count == 1)
        r.engine.saveMarker()
        let kept = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
        check("private page (\(browser)): nothing of it in the record of what Margin left", !kept.contains("private") && !kept.contains("\"number\":\(n)") && kept.contains(p.bundle), kept)
        check("private page (\(browser)): the log says its browser, its number and times", !r.said.contains { $0.contains("http") } && r.said.contains { $0.contains("its page's alone") }, "\(r.said.suffix(4))")
        // The page area at another size: it follows, its title bar above it still.
        let wide = CGRect(x: 60, y: 74, width: 1642, height: 1025)
        r.pageGoes(wide)
        let now = w.bounds(window: n) ?? .zero
        check("private page (\(browser)): the sidebar put away: resized with the page area", now.minY == wide.minY - 33 && abs(now.minX - wide.minX) <= 3 && now.maxX > wide.maxX && now.maxX < wide.maxX + 4, r.engine.r(now))
        // Another over it, and back: no window asked for twice.
        p.pages()
        p.open(2)
        let second = p.window(2)
        check("private page (\(browser)): a second: its own window, the first out of sight under Margin's base", second != n && second != 0 && w.keys == second && r.engine.visible.count == 1 && w.order().firstIndex(of: n)! > w.order().firstIndex(of: FakeHostWorld.marginWindow)!, r.order)
        let asked = p.asked
        p.open(1)
        check("private page (\(browser)): back to the first: raised, none asked for", w.keys == n && r.engine.shown == p.target(1).id && p.asked == asked && w.bounds(window: second) != nil, r.order)
        check("private page (\(browser)): Margin's keys over it, as over any page of that browser's", h?.isCopys == true && r.engine.privateOpen)
        // Closed by its own close button; told as any window's end.
        r.run { await r.engine.close(p.target(1).id) }
        p.waits(1)
        check("private page (\(browser)): closed by its own button, its browser and the other one left", w.calls.contains("close \(n)") && w.bounds(window: n) == nil && r.margin.events.contains(.windowClosed(p.target(1).id)) && w.bounds(window: second) != nil && w.processRuns(pid: p.pid), "\(r.told)")
        // Margin quits: these first, then the browser.
        let pid = p.pid
        r.run { await r.engine.quitAll() }
        let shut = w.calls.firstIndex(of: "close \(second)"), ended = w.calls.firstIndex(of: "terminate \(pid)")
        check("private page (\(browser)): Margin quits: closed first, then its browser", shut != nil && ended != nil && shut! < ended! && !w.processRuns(pid: pid) && !r.engine.privateOpen, "\(w.calls.suffix(8))")
    }
    // One that asks "Leave page?" stays, and comes in front for its answer.
    do {
        let p = Privates("chrome"), r = p.r
        r.picksForward = false
        p.pages()
        p.open(1)
        p.open(2)
        r.world.fail = ["close"]
        r.run { await r.engine.close(p.target(1).id) }
        p.waits(1.5)
        check("private page: one that asks before it closes: kept, and brought forward", r.engine.hosts[p.target(1).id] != nil && r.margin.events.contains(.broughtForward(p.target(1).id)), "\(r.told)")
        r.world.fail = []
    }
    // Gone by itself: its row with it.
    do {
        let p = Privates("safari"), r = p.r
        p.pages()
        p.open()
        r.world.closeWindow(p.window())
        p.waits(1)
        check("private page: closed by the page itself: heard", r.engine.hosts.isEmpty && r.margin.events.contains(.windowClosed(p.target(1).id)), "\(r.told)")
        check("private page: ...private still for a moment (what it left is heard of later), then no more", !r.engine.privateOpen && r.engine.privateLately)
        p.waits(4)
        check("private page: ...then no more", !r.engine.privateLately)
    }
    // Its copy can't say it made it: the one that comes at that place is closed, and it's said.
    do {
        let p = Privates("chrome"), r = p.r, w = r.world
        var late = 0, else_ = 0
        p.answer = { at in
            else_ = p.makesPage(CGRect(x: 500, y: 300, width: 420, height: 380))
            w.after(0.4) { late = p.makesPage(at) }
            return .bare(at, unknown: true)
        }
        let got = p.open()
        p.waits(1)
        check("private page: perhaps made, never said: the one new window there is closed, no other", { if case .failed(.window, _) = got { true } else { false } }() && late != 0 && w.calls.contains("close \(late)") && w.bounds(window: late) == nil
              && w.bounds(window: else_) != nil && r.engine.hosts.isEmpty, "\(got) \(w.calls.suffix(4))")
    }
    // Firefox started for one, its copy linked by then: the empty window it started with goes, the page's own is shown.
    do {
        let p = Privates("firefox"), r = p.r, w = r.world
        let place = CGRect(x: 300, y: 80, width: 1200, height: 900)
        var given: CGRect?
        p.answer = { at in given = at; p.makesPage(place); return .bare(place, unknown: false) }
        let got = p.open()
        p.waits(1)
        check("private page: Firefox started for it: its copy asked with the place it's to be at", given == HostRig.page, "\(String(describing: given))")
        check("private page: Firefox started for it, its copy there by then: the page's own window, not the empty one", got == .shown(p.target(1).id, placed: true) && w.windows(of: p.pid) == [p.window()] && r.engine.hosts[p.target(1).id]?.paged == true, "\(got) \(r.order) \(w.windows(of: p.pid)) \(w.calls.suffix(8))")
    }
}

// A private page's window with nobody to show it: it never lies unseen under Margin's.
private func pagesLeft() {
    // Its answer came late: closed as it comes.
    do {
        let p = Privates("chrome"), r = p.r, w = r.world
        var copies = 0, place: CGRect?
        r.engine.strayWindow = { _, _ in nil }
        r.engine.leftPrivate = { _, _, shown in copies > shown ? .more : .no }
        r.engine.options.windowWait = 1
        p.answer = { at in place = at; return .bare(at, unknown: false) }
        let got = p.open()
        r.open("Notes")
        copies = 1
        let late = p.makesPage(place)
        p.waits(3)
        check("private page left over: one that came after its pick was given up: closed", { if case .failed(.window, _) = got { true } else { false } }() && w.calls.contains("close \(late)") && w.bounds(window: late) == nil && r.engine.hosts[p.target(1).id] == nil, "\(got) \(w.calls.suffix(4))")
        // One at that place that no copy calls private (its settings, a sign-in window): left as it is.
        copies = 0
        r.engine.lateAt[p.pid] = place
        let other = p.makesPage(place)
        p.waits(12)
        check("private page left over: a window no copy calls private: left alone", w.bounds(window: other) != nil && !w.calls.contains("close \(other)"))
    }
    // A sign-in window from a private window of the person's own, while a private page of Margin's is open: theirs.
    do {
        let p = Privates("chrome"), r = p.r, w = r.world, copies = Copies(p)
        var asks = 0
        r.engine.strayWindow = { b, _ in asks += 1; return .privateWindow(b, 9) }
        p.pages()
        p.open()
        (copies.pages, copies.privates) = ([HostRig.page], 3) // (Margin's own, theirs, and the sign-in one)
        let theirs = p.makesPage(CGRect(x: 420, y: 200, width: 480, height: 600))
        p.waits(15)
        check("private page left over: a sign-in window of the person's own private window: left alone, no row", asks == 0 && w.bounds(window: theirs) != nil && !w.calls.contains("close \(theirs)") && r.engine.hosts.count == 1, "\(asks) \(w.calls.suffix(4))")
    }
    // One a private page opened that no row took: a row of its own after a while, with its Close.
    do {
        let p = Privates("chrome"), r = p.r, w = r.world, copies = Copies(p), at = CGRect(x: 420, y: 200, width: 700, height: 600)
        var asks = 0
        r.engine.strayWindow = { b, _ in asks += 1; return .privateWindow(b, 9) }
        p.pages()
        p.open()
        let popup = p.makesPage(at)
        (copies.pages, copies.privates) = ([at], 2)
        p.waits(4)
        check("private page left over: one a private page opened: the session has the time to take it in", asks == 0 && w.bounds(window: popup) != nil)
        p.waits(5)
        let h = r.engine.hosts[HostTarget.privateWindow("chrome", 9).id]
        check("private page left over: ...then a row of its own, its title bar in view", asks == 1 && h?.window == popup && h?.paged == false && r.engine.titleInView(popup) == nil && h?.privateName == "Chrome Window", "\(asks)")
        r.run { await r.engine.close(HostTarget.privateWindow("chrome", 9).id) }
        p.waits(1)
        check("private page left over: ...closed from there", w.bounds(window: popup) == nil)
    }
    // Margin ended without its quit, its browser running on: the next one closes what's private and nobody's.
    do {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("margin-private-left-\(ProcessInfo.processInfo.processIdentifier).json")
        defer { try? FileManager.default.removeItem(at: file) }
        for refuses in [false, true] {
            let p = Privates("chrome", marker: file), r = p.r, w = r.world, pid = w.start(p.bundle, policy: .accessory, windows: 0, in: here)
            let left = p.makesPage(HostRig.page), other = p.makesPage(CGRect(x: 420, y: 200, width: 700, height: 600)), copies = Copies(p)
            // (The other: a sign-in window of a private window of the person's own. Its copy names the one it made.)
            (copies.pages, copies.privates) = ([HostRig.page], 3)
            r.engine.strayWindow = { b, _ in .privateWindow(b, 4) }
            _ = HostMarker(pid: 77, apps: [HostMarker.App(pid: pid, bundleId: p.bundle, launchedAt: w.apps[pid]?.launchedAt)]).write(file)
            if refuses { w.fail = ["close"] }
            r.run { await r.engine.recover(); r.engine.stayHere() }
            r.open("Notes")
            p.waits(12)
            w.fail = []
            if refuses {
                check("private page left over: ...one that asks something first: a row of its own, for the person", w.bounds(window: left) != nil && r.engine.hosts[HostTarget.privateWindow("chrome", 4).id]?.window == left, "\(w.calls.suffix(5))")
            } else {
                check("private page left over: Margin ended without its quit: the next one closes it, its browser runs on", w.calls.contains("close \(left)") && w.bounds(window: left) == nil && w.processRuns(pid: pid) && r.engine.hosts.count == 1, "\(w.calls.suffix(5)) \(r.engine.leftWindows)")
            }
            check("private page left over: ...a sign-in window of the person's own private one: neither closed nor taken in", w.bounds(window: other) != nil && !w.calls.contains("close \(other)") && !r.engine.hosts.values.contains { $0.window == other }, "\(w.calls.suffix(5))")
        }
    }
}

// ---- what a private window's page may ask of the app ----

// Every name the app answers by itself, before the core is asked (`MarginWindowController` `ask` and `pageSend`,
// `LibraryWindowSource.perform`), as the sources have them; and whether a private window's page may ask it. A new one there
// fails here until it's decided: `false` unless the core's list has it (margin-core session/private_window.rs).
private let answeredHere: [String: Bool] = [
    "keys.recording": false, "updates": false, "scriptError": false,
    "theme.shareCSS": false, "theme.package": false, "workspace": false, "downloads": false, "folderPrivacy": false, "media": false,
    "easel.picture": false, "easel.export": false, "pageTool": false, "pageWarns": false, "extensionIcons": false, "toggleFullscreen": true,
    "backgroundChoose": false, "backgroundAdd": false, "allowSafariProfiles": false,
    "settings.login": false, "settings.about": false, "browser.fix": true, "failed.fix": true, "historyClear": false,
    "app.open": false, "goBack": true, "goForward": true, "reload": true, "stop": true, "private.allow": true,
]

private func windowAsks() {
    func source(_ file: String, from start: String, to end: String) -> String {
        guard let text = try? String(contentsOfFile: "../../app/platforms/macos/shell/\(file)", encoding: .utf8), let a = text.range(of: start),
              let b = text.range(of: end, range: a.upperBound..<text.endIndex) else { return "" }
        return String(text[a.upperBound..<b.lowerBound])
    }
    func matches(_ pattern: String, _ text: String) -> [String] {
        let all = NSRange(text.startIndex..., in: text)
        return (try? NSRegularExpression(pattern: pattern))?.matches(in: text, range: all).compactMap { Range($0.range(at: 1), in: text).map { String(text[$0]) } } ?? []
    }
    // (`type == "x"`, `["x", "y"].contains(type)`.)
    func names(_ text: String) -> [String] {
        matches(#"type == "([^"]+)""#, text) + matches(#"\[((?:"[^"]+"(?:, )?)+)\]\.contains\(type\)"#, text).flatMap { matches(#""([^"]+)""#, $0) }
    }
    let send = source("MarginWindowController.swift", from: "func pageSend(type: String, payload: JSONObject)", to: "\n    }\n")
    let ask = source("MarginWindowController.swift", from: "func ask(_ type: String, _ payload: JSONObject) -> JSONObject? {", to: "\n    }\n")
    let perform = source("HostedSession.swift", from: "@discardableResult func perform(_ type: String, _ payload: JSONObject) -> JSONObject? {", to: "\n    }\n")
    check("private window: the sources read", !send.isEmpty && !ask.isEmpty && !perform.isEmpty)
    let found = Set([send, ask, perform].flatMap(names)), undecided = found.subtracting(answeredHere.keys), gone = Set(answeredHere.keys).subtracting(found)
    check("private window: every name the app answers itself has its word here: whether a private window's page may ask it", undecided.isEmpty, "to decide: \(undecided.sorted())")
    check("private window: ...and no word is for one that's gone", gone.isEmpty, "\(gone.sorted())")
    // (One more way to answer, a `switch type`, and the names in it would go unread.)
    check("private window: ...no other way to answer one there", [send, ask, perform].allSatisfy { !$0.contains("switch type") && !$0.contains("type.hasPrefix") })
    // Asked before the first of them, in both ways in.
    for (name, text) in [("a page's request", send), ("the window's own ask", ask), ("the source's", perform)] {
        let gate = text.range(of: name == "the source's" ? "mayPrivately(" : "privately(type")?.lowerBound, first = text.range(of: "type ==")?.lowerBound
        check("private window: \(name): asked whether it may before anything answers", gate != nil && first != nil && gate! < first!)
    }
}

// ---- a private window of Margin's over the core itself ----

// The Margin window 2, private, opened from 1 which shows Notes; Safari's copy let into its private windows.
private func marginsOwn() {
    let s = Sidebar("private-own"), r = s.rig, session = r.session, w = r.w, door = FakeDoor()
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    let its = FakeHostedWindow(id: 2, number: 77)
    (its.isPrivate, its.openedFrom) = (true, 1)
    w.wins[its.number] = FakeHostWorld.Win(pid: FakeHostWorld.own, spaces: [FakeHostWorld.marginSpace])
    var there = [r.window]
    session.window = { id in id == nil ? there.last : there.first { $0.id == id } }
    session.windowIds = { there.map(\.id) }
    r.engine.privateDoor = door
    r.engine.requestPrivate = { await session.requestPrivate($0, $1) }
    r.engine.leftPrivate = { await session.leftPrivate($0, $1, shown: $2) }
    r.engine.listsWindow = { await session.listsWindow($0, $1) }
    var allowed: [String] = []
    session.onPrivateAccess = { allowed.append("\($0) \($1)") }
    var popups: [String: Int] = [:], acts: [String] = [], listed: [JSONObject] = [], made: [JSONObject]?, count = 0
    r.links.onOther = { _, type, ask in
        let id = ask["id"] as? String ?? ""
        func n(_ k: String) -> Double { num(ask[k]) ?? 0 }
        switch type {
        case "privateAccess": return ["allowed": true]
        case "privatePages": return ["ids": ask["keep"] ?? []]
        case "privateAct": acts.append("\(ask["do"] ?? "") \(id)"); return ["done": true]
        case "hostWindows": return ["windows": listed, "others": [], "private": count].merging(made.map { ["privatePages": $0] } ?? [:]) { $1 }
        case "privatePage":
            let popup = w.newWindow(of: w.pid(FakeHostWorld.safari), CGRect(x: n("left"), y: n("top"), width: n("width"), height: n("height")))
            popups[id] = popup
            door.others.insert(popup)
            w.toolbars.remove(popup)
            return ["windowId": 400 + popups.count, "tabId": 800 + popups.count, "left": n("left"), "top": n("top"), "width": n("width"), "height": n("height")]
        default: return nil
        }
    }
    s.add("Notes")
    r.run { s.pick("Notes") }
    there.append(its)
    r.run { session.resumeLast(its) }
    func state(_ window: Int) -> JSONObject { (try? JSONSerialization.jsonObject(with: Data(session.stateText(window: window).utf8))) as? JSONObject ?? [:] }
    func ask(_ type: String, _ payload: JSONObject = [:]) -> JSONObject { session.uiRequest(type, payload.merging(["windowId": 2]) { $1 }) }
    let named = (state(2)["spaces"] as? [JSONObject])?.compactMap { $0["name"] as? String }
    check("private window: known by the core as it opens, its state a space of its own with nothing of the library", session.isPrivate(2) && !session.isPrivate(1) && named == ["Private"] && !session.stateText(window: 2).contains("Notes"), "\(session.isPrivate(2)) \(named ?? [])")
    let wrong = answeredHere.filter { session.mayPrivately(2, $0.key) != $0.value }.map(\.key).sorted()
    check("private window: what the app answers itself and what the core lets a private window's page ask are one list", wrong.isEmpty, "\(wrong)")

    // What only the shell can do for it: its browser's switch, another window.
    let source = LibraryWindowSource(library: s.library, session: session, profileSource: DataSetWindowSource(data: DataSets(root: s.root.appendingPathComponent("profile")), library: s.library, pick: { nil }))
    var switches: [String] = [], windows: [String] = []
    source.onPrivateAllow = { switches.append($0) }
    source.onNewWindow = { from, isPrivate, opens in windows.append("\(isPrivate ? "private" : "normal") from \(from ?? 0)\(opens ? ", a page on its way" : "")") }
    r.run {
        _ = source.perform("private.allow", ["windowId": 2])
        _ = source.perform("private.allow", ["windowId": 1, "browser": "chrome"])
        _ = source.perform("newWindow", ["windowId": 2])
        _ = source.perform("private.open", ["windowId": 2])
    }
    check("private window: its line's button is its own browser's switch, Settings' the one it names", switches == ["safari", "chrome"], "\(switches)")
    check("private window: New Window in it: a normal one, from the normal one; New Private Window: another private one, from it", windows == ["normal from 1", "private from 2"], "\(windows)")
    let refused = source.perform("addItem", ["windowId": 2, "spaceId": s.space, "target": ItemTarget.app(bundleId: "com.apple.TextEdit", name: "TextEdit").json])
    check("private window: asked for it by anyone, what it has none of is refused", refused?["code"] as? String == "refused" && s.library.items().count == 1, "\(refused ?? [:])")

    r.run { _ = ask("newTab", ["url": "https://a.example/"]) }
    r.pass(1)
    r.run { _ = ask("newTab", ["url": "https://b.example/"]) }
    r.pass(1)
    let pages = session.privatePages(2)
    let hosts = pages.compactMap { p in r.engine.hosts.values.first { $0.window == popups[p] } }
    check("private window: two pages opened in it: a window of its copy's for each, over its page area, the one in front last", pages.count == 2 && popups.count == 2 && hosts.count == 2 && hosts.allSatisfy { $0.paged }
          && w.keys == popups[pages.last ?? ""] && r.engine.marginWindow == 77 && session.shown[2] == pages.last, "\(pages) \(popups) \(hosts.map(\.id)) keys \(String(describing: w.keys)) \(session.done.suffix(4))")
    check("private window: ...none of them in the normal window's state, nor in the library", (state(1)["private"] as? [JSONObject] ?? []).isEmpty && !session.stateText(window: 1).contains("example") && s.library.items().count == 1)

    // A window of its browser's with no address field that nobody asked for: private, by its copies' word, when none lists it and
    // they have more than Margin shows.
    let at = CGRect(x: 420, y: 200, width: 700, height: 600), there1: JSONObject = ["left": 420, "top": 200, "width": 700, "height": 600]
    func left(_ shown: Int) -> LeftPrivate? { var got: LeftPrivate?; r.run { got = await r.engine.leftPrivate?("safari", at, shown) }; return got }
    func lists() -> Bool? { var got: Bool?; r.run { got = await r.engine.listsWindow?("safari", at) ?? nil }; return got }
    count = 3
    check("private page left over: one more private window than Margin shows, none its copy made there: maybe one, whoever's", left(2) == .more && lists() == false)
    check("private page left over: ...as many as Margin shows: not said to be", left(3) == .no)
    made = [there1]
    check("private page left over: ...one its copy made for a page there: Margin's own", left(2) == .own && left(3) == .own)
    listed = [there1.merging(["windowId": 5]) { $1 }]
    check("private page left over: ...one a copy lists there: not private", left(2) == .no && lists() == true)
    listed = [["windowId": 5]] // (an older copy: its tabs, not where they are)
    check("private page left over: ...a copy that doesn't say where its windows are: nothing said of this one", left(2) == .no && lists() == nil)
    (listed, r.links.silent) = ([], ["hostWindows"])
    let t0 = w.clock
    check("private page left over: ...a copy whose answer is lost: given up in 2 s, nothing said", left(2) == .no && lists() == nil && w.clock - t0 < 6, "\(w.clock - t0)")
    (r.links.silent, made, count) = ([], nil, 2)

    // The window closes: its pages first.
    var went: Bool?
    w.fail = ["close"]
    r.run { check("private window closes: with pages open: held", session.closesPages(its) { went = $0 }) }
    r.pass(session.options.privateCloseWait * 2 + 1)
    check("private window closes: a page that asks something first: the window stays, that page in front for its answer", went == false && !session.privatePages(2).isEmpty && session.shown[2] == session.privatePages(2).last, "\(String(describing: went)) \(session.privatePages(2)) \(session.shown)")
    w.fail = []
    went = nil
    r.run { _ = session.closesPages(its) { went = $0 } }
    r.pass(3)
    check("private window closes: its pages gone: it goes too", went == true && session.privatePages(2).isEmpty && popups.values.allSatisfy { w.bounds(window: $0) == nil }, "\(String(describing: went)) \(session.privatePages(2)) \(w.calls.suffix(6))")
    check("private window closes: with none open: at once", !session.closesPages(its) { _ in })
    r.run { session.windowClosed(2) }
    there.removeLast()
    windows = []
    r.run { _ = source.perform("private.open", ["windowId": 1, "url": "https://c.example/"]) }
    check("Open in Private Window with none open: a new one, its page on its way", windows == ["private from 1, a page on its way"], "\(windows)")
    check("private window closed: its page may ask nothing more of what a normal one may", session.isPrivate(2) && !session.mayPrivately(2, "workspace"))
    check("private window closed: nothing of it in the library's files", !filesSay(s.root, "example"))
    check("private window: whether its browser lets Margin in there: said to the app, for Settings, as its copy says it", allowed == ["safari true"], "\(allowed)")

    // No normal window left, only a private one: its card's Show in Settings has one opened for it.
    let last = FakeHostedWindow(id: 3, number: 78)
    (last.isPrivate, last.openedFrom) = (true, 1)
    w.wins[last.number] = FakeHostWorld.Win(pid: FakeHostWorld.own, spaces: [FakeHostWorld.marginSpace])
    there.append(last)
    r.run { session.resumeLast(last) }
    var settings = 0
    source.onSettingsWindow = { settings += 1 }
    r.run { _ = source.perform("openLauncher", ["windowId": 3, "settings": true]) }
    let before = settings
    there.removeFirst()
    r.run { session.windowClosed(1) }
    windows = []
    r.run { _ = source.perform("openLauncher", ["windowId": 3, "settings": true]) }
    check("private window alone: its card's Show in Settings: a normal window opened with it, none while one is there", before == 0 && settings == 1 && windows.isEmpty, "\(before) \(settings) \(windows)")
}

// Whether any file under a folder says `text`.
private func filesSay(_ folder: URL, _ text: String) -> Bool {
    let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL } ?? []
    return files.contains { (try? Data(contentsOf: $0))?.range(of: Data(text.utf8)) != nil }
}
