// A browser's private window in Margin's page area (HostPrivate.swift), on the stand-in's world (fake-host-world.swift), part
// of tests.swift's run: asked of its browser's copy or its own menu, known among others, never a normal one in its place,
// closed by its own button, first at the quit; Firefox's own start kept for it; one nobody asked for; the keys while one is
// in front; and what it leaves out (the record of what Margin left, the apps to keep at a quit).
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
}

func privateWindowTests() {
    known()
    byItsCopy()
    byItsMenu()
    firefoxsStart()
    closing()
    unasked()
    keys()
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
