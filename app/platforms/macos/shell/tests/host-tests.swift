// What hosting needs besides its engine (that one's tests: windowed-engine-tests.swift and the files beside it), part of
// tests.swift's run: the host's private calls (HostCalls.swift) against a fake resolver, and its wrappers refusing under
// MARGIN_APP_TESTS; the ids, the crash marker, the page's edges; which of an app's windows is taken; the displays' Spaces as
// they're read; and Safari's runs as the shell reads them. The system is the stand-in's (fake-host-world.swift): nothing
// real is launched or moved.
import AppKit
import Foundation
import MarginCore

func hostTests() {
    hostCallsTests()
    hostLayoutTests()
    hostChoiceTests()
    hostSafariRunTests()
}

// Which of an app's windows is hosted (HostWindowChoice), and which of its controls Margin's page keeps clear of.
private func hostChoiceTests() {
    // An app's spares (Dictionary, the probe of 2026-11-15: three 1292×888 server windows and a 500×500 one, only one on
    // screen; Accessibility lists all three as dialogs before its activation, only the real one after, as a standard window,
    // its main and focused window).
    do {
        func sw(_ n: Int, _ w: CGFloat, _ h: CGFloat, on: Bool, order: Int) -> ServerWindow {
            ServerWindow(number: n, pid: 9, bounds: CGRect(x: 110, y: 60, width: w, height: h), onScreen: on, order: order)
        }
        // The probe's own list, front first: 52070 500×500 off, 52069 1292×888 on, 52068 and 52067 1292×888 off.
        let server = [sw(52070, 500, 500, on: false, order: 0), sw(52069, 1292, 888, on: true, order: 1), sw(52068, 1292, 888, on: false, order: 2), sw(52067, 1292, 888, on: false, order: 3)]
        let cands = HostWindowChoice.candidates(server, pid: 9)
        let none: (Int) -> Bool = { _ in false }
        let pick = { (main: Int?, focused: Int?, standard: [Int], allowed: Bool) in
            HostWindowChoice.choose(candidates: cands, inSpace: { $0 == 52069 }, main: main, focused: focused, standard: standard, serverAllowed: allowed)
        }
        check("window choice: Accessibility's main window first (the probe: 52069), before Accessibility lists it as a standard window", pick(52069, 52069, [], false).map { $0 == (52069, .main) } == true)
        check("window choice: its focused window when the main one doesn't read", pick(nil, 52069, [], false).map { $0 == (52069, .focused) } == true)
        check("window choice: neither read: the window server's one on screen, never the front spare (52070) nor another of its size",
              pick(nil, nil, [], true).map { $0 == (52069, .onScreen) } == true, "\(String(describing: pick(nil, nil, [], true)))")
        check("window choice: an off-screen duplicate named main while the on-screen one is there: not taken", pick(52068, nil, [], true).map { $0 == (52069, .onScreen) } == true)
        check("window choice: the window server's alone not yet allowed (its window may still be coming): nothing chosen", pick(nil, nil, [], false) == nil)
        // Nothing on screen (another Space current): Accessibility's standard window among the same-size ones, else the one in a Space.
        let off = server.map { sw($0.number, $0.bounds.width, $0.bounds.height, on: false, order: $0.order) }
        let offCands = HostWindowChoice.candidates(off, pid: 9)
        check("window choice: none on screen: the one Accessibility lists as a standard window (after its activation), not the front spare",
              HostWindowChoice.choose(candidates: offCands, inSpace: none, main: nil, focused: nil, standard: [52069], serverAllowed: true).map { $0 == (52069, .standard) } == true)
        check("window choice: none on screen, none listed: the one in a Space (the spares, never ordered in, in none)",
              HostWindowChoice.choose(candidates: offCands, inSpace: { $0 == 52069 }, main: nil, focused: nil, standard: [], serverAllowed: true).map { $0 == (52069, .inSpace) } == true)
        check("window choice: nothing tells them apart: the front one, said so; one window alone: its only one",
              HostWindowChoice.choose(candidates: offCands, inSpace: none, main: nil, focused: nil, standard: [], serverAllowed: true).map { $0 == (52070, .front) } == true
              && HostWindowChoice.choose(candidates: [off[1]], inSpace: none, main: nil, focused: nil, standard: [], serverAllowed: true).map { $0 == (52069, .only) } == true)
        check("window choice: the window server's list unread: Accessibility's main window only if it lists it",
              HostWindowChoice.choose(candidates: [], inSpace: none, main: 7, focused: nil, standard: [7], serverAllowed: true).map { $0 == (7, .main) } == true
              && HostWindowChoice.choose(candidates: [], inSpace: none, main: 7, focused: nil, standard: [], serverAllowed: true) == nil)
        check("window choice: candidates are layer 0, drawn, 100×100 at least, not excluded, front first",
              HostWindowChoice.candidates(server + [ServerWindow(number: 1, pid: 9, layer: 3, bounds: CGRect(x: 0, y: 0, width: 400, height: 400)), ServerWindow(number: 2, pid: 9, bounds: CGRect(x: 0, y: 0, width: 50, height: 400)), ServerWindow(number: 3, pid: 9, bounds: CGRect(x: 0, y: 0, width: 400, height: 400), alpha: 0), ServerWindow(number: 4, pid: 8, bounds: CGRect(x: 0, y: 0, width: 400, height: 400))], pid: 9, excluded: { $0 == 52068 }).map(\.number) == [52070, 52069, 52067])
    }
    do {
        let bad = ServerWindow(number: 10, pid: 117, bounds: .null, alpha: .nan)
        let good = ServerWindow(number: 11, pid: 117, bounds: CGRect(x: 276, y: 41, width: 1228, height: 933))
        check("a non-finite transient does not obscure a normal document or poison a front snapshot",
              JSONSerialization.isValidJSONObject([bad.coreJSON, good.coreJSON]) &&
              HostWindowChoice.candidates([bad, good], pid: 117) == [good])
    }
    do {
        let its = CGRect(x: 775, y: 304, width: 230, height: 408), buttons = [8, 28, 48].map { CGRect(x: $0, y: 8, width: 14, height: 14) }
        check("title controls: the standard three alone, and a little round them", MarginWindowController.titleButtonArea(MarginWindowController.titleButtons(buttons + [its])) == CGRect(x: 4, y: 5, width: 62, height: 20)
              && MarginWindowController.titleButtonArea([its]) == nil && MarginWindowController.titleButtonArea([]) == nil)
    }
    do {
        // The real system's own launch (2026-11-20, Weather: its exit heard, its launch refused 2 ms on because NSWorkspace still
        // listed it): only an instance whose process runs stops a launch.
        check("launch: command-line parsers outside the system apps get no AppKit defaults",
              !RealHostSystem.acceptsDefaults(URL(fileURLWithPath: "/Applications/Editor.app"))
              && !RealHostSystem.acceptsDefaults(URL(fileURLWithPath: "/System/Applications/../../Applications/Editor.app"))
              && RealHostSystem.acceptsDefaults(URL(fileURLWithPath: "/System/Applications/TextEdit.app")))
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("margin-runtime-\(getpid())")
        defer { try? FileManager.default.removeItem(at: root) }
        func app(_ name: String, _ its: [String]) -> String {
            for f in its { try? FileManager.default.createDirectory(at: root.appendingPathComponent("\(name).app/Contents/\(f)"), withIntermediateDirectories: true) }
            return root.appendingPathComponent("\(name).app").path
        }
        check("launch: an app with a runtime of its own (Electron, a Chromium, Qt, Java) gets none either, one with plain frameworks isn't taken for it",
              RealHostSystem.carriesRuntime(app("Electron", ["Frameworks/Electron Framework.framework"])) && RealHostSystem.carriesRuntime(app("Browser", ["Frameworks/Some Browser Framework.framework"]))
              && RealHostSystem.carriesRuntime(app("Qt", ["Frameworks/QtCore.framework"])) && RealHostSystem.carriesRuntime(app("Java", ["runtime"]))
              && !RealHostSystem.carriesRuntime(app("Plain", ["Frameworks/Sparkle.framework"])) && !RealHostSystem.carriesRuntime(app("None", ["MacOS"])))
        let ended = HostApp(pid: 41, bundleId: "com.apple.weather", launchedAt: 1), live = HostApp(pid: 42, bundleId: "com.apple.weather", launchedAt: 2)
        check("launch: an instance still listed whose process ended doesn't stop a new launch; a live one does; none listed: nothing stops it",
              !RealHostSystem.blocksLaunch([ended], runs: { $0 == 42 }) && RealHostSystem.blocksLaunch([ended, live], runs: { $0 == 42 }) && !RealHostSystem.blocksLaunch([], runs: { _ in true }))
    }
    do {
        func uses(_ major: Int, _ minor: Int) -> Bool {
            HostDestination.hostsApps(OperatingSystemVersion(majorVersion: major, minorVersion: minor, patchVersion: 0))
        }
        check("hosting by process placement from macOS 27.0 on, none before", !uses(26, 5) && uses(27, 0) && uses(27, 2) && uses(27, 3) && uses(28, 0))
    }
}

// Safari's runs as the shell reads them (LateHostEngine): the person's own, started again as Margin's once they say so
// (margin-core session/restart.rs); the ones Margin starts; and the windows its menu opens only to wake a profile.
private func hostSafariRunTests() {
    let safari = FakeHostWorld.safari
    func world() -> (FakeHostWorld, HostEngine) { let w = FakeHostWorld(); return (w, HostEngine(system: w, marker: nil, pid: FakeHostWorld.own, observation: w)) }
    do {
        let (w, e) = world(), late = LateHostEngine { e }
        let theirs = w.start(safari), before = late.safariRun()
        check("restart: a Safari the person opened read as theirs: not one Margin started, nothing of it hosted", before == HostSafariRun(pid: theirs, hosting: false, hosted: false), "\(String(describing: before))")
        let r = hostRun { await late.restartSafari(pid: theirs) }
        let now = w.pid(safari)
        check("restart: asked to quit, its exit waited for, then started again with no Dock icon and a new window empty",
              r == .restarted(now) && now != theirs && !w.processRuns(pid: theirs) && w.policy(pid: now) == .accessory && w.calls.filter { !$0.hasPrefix("assign") } == ["terminate \(theirs)", "launch \(safari)"]
              && w.lastArguments.suffix(2) == ["-NewWindowBehavior", "1"], "\(String(describing: r)) \(w.calls) \(w.lastArguments)")
        check("restart: from then on the Safari Margin started", late.launchedPid(bundleId: safari) == now && late.safariRun() == HostSafariRun(pid: now, hosting: true, hosted: false))
        let again = hostRun { await late.restartSafari(pid: now) }
        check("restart: never one Margin started", again == .notRestarted("Margin hosts it already"), "\(String(describing: again))")
    }
    do {
        // One that doesn't quit (it asks about a download, and the person keeps it): still theirs.
        let (w, e) = world(), theirs = w.start(safari)
        w.runsOn = [safari]
        let r = hostRun { await e.restartSafari(pid: theirs) }
        check("restart: one that doesn't quit: why said, never started again, still the person's",
              r == .notRestarted("it didn't quit within 6 s") && w.processRuns(pid: theirs) && w.calls == ["terminate \(theirs)"] && e.safariRun()?.hosting == false, "\(String(describing: r)) \(w.calls)")
    }
    do {
        // Margin's told apart by its own launch: one this Margin didn't start (a Margin before it may have, with the same
        // arguments: they aren't read) isn't.
        let (w, e) = world()
        check("restart: no Safari running: nothing read", e.safariRun() == nil && e.appRuns(bundleId: safari) == false)
        let p = w.start(safari, policy: .accessory), earlier = e.safariRun()
        w.quitNow(p)
        let mine = hostRun { await e.start(bundleId: safari) }??.pid ?? 0
        check("restart: a Safari this Margin started is Margin's; one it didn't start isn't",
              mine != 0 && e.safariRun() == HostSafariRun(pid: mine, hosting: true, hosted: false) && earlier == HostSafariRun(pid: p, hosting: false, hosted: false) && e.appRuns(bundleId: safari) == true,
              "\(String(describing: e.safariRun())) \(String(describing: earlier))")
        let made = hostRun { await e.start(bundleId: safari) }??.pid
        check("restart: ...asked for again: the same one, started once", made == mine && w.calls.filter { $0 == "launch \(safari)" }.count == 1, "\(w.calls)")
    }
    do {
        // Looked for by the session as it waits for the profile's link: its window counted at that look (the press's evidence
        // that it took), left where it is; none before it came, and none of another profile's.
        let (w, e) = world(), its = w.start(safari, policy: .accessory, in: FakeHostWorld.marginSpace)
        e.hideWoken(bundleId: safari, profile: "Work")
        let none = e.wokenWindows(bundleId: safari, profile: "Work"), n = w.newWindow(of: its)
        w.calls = []
        let one = e.wokenWindows(bundleId: safari, profile: "Work")
        check("woken: the window its press opened counted as soon as it's there, and left where it is", none == 0 && one == 1 && e.wokenWindows(bundleId: safari, profile: "Home") == 0 && w.bounds(window: n) == FakeHostWorld.defaultFrame && w.calls.isEmpty, "\(none) \(one) \(w.calls)")
        let closed = hostRun { await e.closeWoken(bundleId: safari, profile: "Work") }
        check("woken: ...closed by its own button, no other of Safari's", closed?.closed == 1 && closed?.left == 0 && w.wins[n] == nil && w.windows(of: its).count == 1, "\(String(describing: closed)) \(w.calls)")
    }
}

func hostLayoutTests() {
    check("host ids: an app by its bundle id, Safari's default profile by name, another profile never", HostTarget.app("com.apple.Notes").id.description == "app:com.apple.Notes" && HostTarget.safariWindow(nil).id.description == "safari:default"
          && !HostTarget.safariWindow("Personal").id.description.contains("Personal") && HostTarget.safariWindow("A").id != HostTarget.safariWindow("B").id)
    for browser in ["chrome", "edge", "firefox"] {
        let id = HostTarget.browserWindow(browser, "p-c1", "w1").id
        check("host ids: \(browser)'s as the core's (`<browser>:<profile>@<item>`), logged with its profile hashed", id.raw == "\(browser):p-c1@w1" && !id.description.contains("p-c1") && id.description.hasPrefix("\(browser):p") && id.description.hasSuffix("@w1"), id.description)
    }
    let card = HostTarget.browserWindow("brave", "p-c1", nil, .card)
    check("host ids: a browser's card, as the core's (`<browser>:<profile>#card`), its own window beside its items'",
          card.id.raw == "brave:p-c1#card" && card.id.description.hasSuffix("#card") && !card.id.description.contains("p-c1") && card.copyWindow?.role == .card && card.itemPage?.item == nil, card.id.description)
    let theirs = HostMarker.Window(number: 6, pid: 4, appLaunchedAt: 2.5, bundleId: "b", personApp: true, frame: CGRect(x: 1, y: 2, width: 3, height: 4), originalSpace: 1, resizable: false)
    let m = HostMarker(pid: 3, apps: [HostMarker.App(pid: 5, bundleId: "x", launchedAt: 1.5)], windows: [theirs])
    check("host marker: whose windows are no sign that Margin's Desktop is the person's by now: its apps' and theirs it had taken in", m.pids == [4, 5])
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("margin-host-marker-\(UUID().uuidString)/\(HostMarker.fileName)")
    check("host marker: written and read back", m.write(url) && HostMarker.read(url) == m)
    // (As a Margin with apps in full screen left it, 2026-12-21.)
    let before = #"{"apps":[{"bundleId":"x","launchedAt":1.5,"pid":5}],"assignments":[{"bundleId":"x","desktop":1,"hidden":false,"launchedAt":1.5,"moved":false,"pid":4}],"keptActive":[{"pid":4,"window":5}],"leftSafariWindows":[{"pid":8,"safariWindow":2}],"marginSpace":9,"pid":3,"windows":[{"appLaunchedAt":2.5,"bundleId":"b","frame":[[1,2],[3,4]],"frameChanged":true,"mode":"full screen","number":6,"originalSpace":1,"ownSafariWindow":false,"personApp":true,"pid":4,"resizable":false}]}"#
    try? before.write(to: url, atomically: true, encoding: .utf8)
    check("host marker: one from before reads, its apps and the person's own with it", HostMarker.read(url) == m, "\(String(describing: HostMarker.read(url)))")
    try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
}

func hostCallsTests() {
    // The engine's OS-neutral waits: the core's (host/waits.rs), those it has the Options' defaults.
    do {
        let o = HostEngine.Options()
        let waits = HostCore.shared.constants["waits"] as? [String: NSNumber] ?? [:]
        let mine: [String: Double] = ["launchWait": o.launchWait, "windowWait": o.windowWait, "personWindowWait": o.personWindowWait, "serverAfter": o.serverAfter,
            "unhideWait": o.unhideWait, "reopenAfter": o.reopenAfter, "reopenWait": o.reopenWait, "quitWait": o.quitWait,
            "windowPlaceWait": o.windowPlaceWait, "placeSettle": o.placeSettle, "every": o.every, "tolerance": Double(o.tolerance)]
        check("host waits: the Options' OS-neutral defaults are the core's", mine.allSatisfy { waits[$0.key]?.doubleValue == $0.value },
              "\(waits) \(mine)")
    }
    let base = PrivateCalls.evaluate(FakePrivateResolver())
    let all = HostCalls.evaluate(HostFakeResolver(), base: base)
    check("host calls: all there: the host and outside opens on", all.host && all.opens && all.missing.isEmpty, "\(all)")
    check("host calls: the counts", all.functionsFound == 11 && all.functionsTotal == 11, "\(all)")
    check("host calls: the launch line", all.line(build: "26B131") == "private calls (host) on 26B131: host ok (11/11 functions and keys); outside opens ok; panes active ok", all.line(build: "26B131"))
    for name in HostCalls.skyFunctions + HostCalls.launchFunctions + HostCalls.launchKeys {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(name): the host off", !a.host && !a.opens && a.missing == [name] && a.reasons["host"] == "\(name) missing", "\(a)")
    }
    for name in HostCalls.typeFunctions {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(name): the host on (the type's in the list of Spaces), the call named", a.host && a.opens && a.panesActive && a.missing == [name] && a.functionsFound == 10, "\(a)")
    }
    for name in HostCalls.noteFunctions {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(name): the host on, outside opens off", a.host && !a.opens && a.reasons["outside opens"] == "\(name) missing", "\(a)")
    }
    do {
        let r = HostFakeResolver()
        r.frameworks.remove(.launchServices)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: LaunchServices didn't open: the host off", !a.host && (a.reasons["host"] ?? "").contains("LaunchServices"), "\(a)")
    }
    for (part, off) in [("geometry", { (b: inout PrivateCalls.Availability) in b.geometry = false }), ("spaces", { $0.spaces = false })] {
        var b = base
        off(&b)
        let a = HostCalls.evaluate(HostFakeResolver(), base: b)
        check("host calls: PrivateCalls' \(part) part off: the host off", !a.host && a.reasons["host"] == "the \(part) part is off", "\(a)")
    }
    let wrappers = HostPrivate(resolver: HostFakeResolver(), availability: all)
    check("host calls: the wrappers refuse under MARGIN_APP_TESTS", wrappers.refuses && wrappers.spaceType(5) == nil
          && !wrappers.launchDockless(URL(fileURLWithPath: "/Applications/TextEdit.app"), arguments: [], done: { _ in }) && wrappers.listen(pid: 1, heard: { _ in }) == nil)
    check("host calls: the real resolver finds nothing in a test", HostCalls.evaluate(RealPrivateResolver(), base: base).host == false)
}
