// The behaviour classes of docs/HOSTING-CORE.md in the stand-in world: each of Chameleon's switches
// (tools/screen-tests/apps/Chameleon/Switches.swift, compiled in here by tools/app-tests/run.sh) played by an app of
// FakeHostWorld (fake-host-world.swift), so the host engine is tested off screen against the same behaviours the
// real-screen suite (tools/screen-tests) hosts Chameleon with. Part of tests.swift's run (`behaviourWorldTests`): the
// switches' parsing, and that each stand-in behaviour does what its class says.
//
// `BehaviourWorld(world)` wraps a FakeHostWorld; `add(bundle, switches)` installs an app with those switches. What
// FakeHostWorld already plays is set through its own knobs (noFullScreen → notFullScreen, fixedSize, minSize, dialogMain →
// axRoles, windowless off → quitsWithLastWindow, asks → asksAtClose and asksAtQuit); the rest is played here, as the app
// and its first window come (FakeHostWorld.onLaunch, onStartedWindow) and at each step of its clock (onClock):
//   restore        n windows at launch; the full-screen ones each in a Space of its own, which the Dock makes as the app
//                  launches (no slide to it);
//   windowless     off: the app quits once its last window is gone (a single-window app); YES: runs with none;
//                  close:<s>: closes its own window <s> after it's first on screen;
//   autoTerminate  attempt:<s>: <s> with no window a person can see (its app hidden, or they lie under Margin's base) and
//                  not in front, it attempts termination (NSWorkspace says it quit, its process runs on: FakeHostWorld.lsGone);
//                  quit:<s>: really quits; system: quits 2 s after it has none, unless launched with
//                  `-NSDisableAutomaticTermination YES`;
//   ordersOut      createOnActivation: no window until it's the front app; untilActive: its window not ordered in until
//                  then; after:<s>: ordered out <s> after first on screen (the real Mac, 2026-11-17 19:08: "#74439 …
//                  onscreen false spaces [9202]"), back at a reopen, or at an activation if its app wasn't the front app
//                  already (AppKit's didBecomeActive: an app already active gets none); every:<s>: out for 0.5 s every <s>;
//   replacesWindow every:<s>: a new window (a new number) at the old one's frame, the old one closed, every <s> after
//                  first on screen (the new one is the app's main window); twin: a second window at the main one's frame,
//                  behind it; chooser: its first window handed over to a document 4 s after launch;
//   axBusy         its main thread busy for <s> as its first window comes: no answer to Accessibility meanwhile;
//   strip          at:<s>,for:<s>: a full-width 88-tall window across the display's top for that long;
//   auxiliary      a small window (settings: 520×420; sidebar: 1000×800 at the display's top left) 0.3 s after launch, or
//                  <s>, for <s> or for good;
//   extraWindow    another normal window on `openExtra` (the menu item, the notification) or <s> after launch;
//   otherDisplay   its windows open on a second display, right of the first;
//   asks           launch: an alert, and its first window once that's answered (FakeHostWorld.answers); sheet, app: it asks
//                  before it closes its window or quits, with a sheet or an alert; now:<s>: that too, and its sheet up
//                  already <s> after its window is first on screen.
// (strip fullscreen, linger, attached and clipped, and implicitFullScreen: only a window in full screen shows them, and
// none that Margin has is in it. Read, with nothing to play.)
// The behaviour scenarios played on it are the real-screen suite's own list (tools/screen-tests/apps/Chameleon/
// BehaviourScenarios.swift; host-behaviour-tests.swift plays them).
import AppKit
import Foundation

final class BehaviourWorld {
    unowned let world: FakeHostWorld // (it holds this one, by its hooks)
    private(set) var switches: [String: ChameleonSwitches] = [:]
    private(set) var said: [String] = [] // what the stand-in apps did, as Chameleon's own log would say it
    private var saidAt: [(bundle: String, at: Double, what: String)] = []
    // The windows the switches made beside the main one that the person may keep (an auxiliary, an extra window), and when
    // each app last replaced its main window (the suite's tolerance for the moment between a replacement and its adoption).
    private(set) var kept: Set<Int> = []
    private(set) var replacedAt: [pid_t: Double] = [:]
    // How far each one is: launched (its first window made, or what comes before one), its main window, when that was first
    // on screen, how often its app came in front.
    private final class Its {
        var up: Double?, main: Int?, shown: Double?, front = false, activations = 0
        var out: (window: Int, past: Int, back: Double?)? // ordered out: until so many activations are past, or that time
        var outOnce = false, outAt: Double?, replaced: Double?, closedOwn = false, asked = false, extra = false
        var none: Double?, attempted = false
        var strip: (window: Int?, until: Double)?, auxiliary: (window: Int?, until: Double?)?
    }
    private var its: [pid_t: Its] = [:]

    init(_ world: FakeHostWorld) {
        self.world = world
        world.onLaunch = { pid in self.launched(pid) }
        world.onStartedWindow = { n in if let pid = self.world.wins[n]?.pid { self.isUp(pid, n) } }
        world.onClock = { self.tick() }
        world.onReopen = { pid in self.its[pid] == nil ? self.world.reopens(pid) : self.reopen(pid: pid) }
    }

    func add(_ bundle: String, _ s: ChameleonSwitches) {
        switches[bundle] = s
        world.installed.insert(bundle)
        world.keepsClosed.insert(bundle) // (its windows aren't released when closed: listed a while after, as on the real Mac)
        if s.quitsAfterLastWindow { world.quitsWithLastWindow.insert(bundle) }
        if s.noFullScreen { world.notFullScreen.insert(bundle) }
        if let size = s.fixedSize { world.fixedSize[bundle] = size }
        if let size = s.minSize { world.minSize[bundle] = size }
        if s.dialogMain { world.axRoles[bundle] = "AXWindow/AXDialog" }
        if s.ordersOut == .createOnActivation || s.asks == .launch { world.windowless.insert(bundle) } // (its first one made here)
        if let asks = s.asks, asks != .launch { world.asksAtClose.insert(bundle); world.asksAtQuit.insert(bundle); if asks == .app { world.asksByAlert.insert(bundle) } }
        if s.otherDisplay {
            let all = CGRect(x: FakeHostWorld.screen.maxX, y: 0, width: 1920, height: 1080)
            world.otherScreens = [HostScreen(all: all, free: CGRect(x: all.minX, y: 24, width: all.width, height: all.height - 24), bar: 24)]
            world.openAt[bundle] = CGRect(x: all.minX + 200, y: 160, width: 900, height: 620)
        }
    }
    func add(_ bundle: String, _ raw: [String: String]) { add(bundle, ChameleonSwitches.parse(raw)) }

    private func switchesOf(_ pid: pid_t) -> ChameleonSwitches? { world.apps[pid].flatMap { switches[$0.bundle] } }
    private func note(_ pid: pid_t, _ what: String) {
        let bundle = world.apps[pid]?.bundle ?? "?"
        said.append("\(bundle) \(String(format: "%.2f", world.clock)): \(what)")
        saidAt.append((bundle, world.clock, what))
    }
    // When an app last said something containing `what` (a scenario's `settles` line: its own change).
    func lastSaid(_ bundle: String, _ what: String) -> Double? { saidAt.last { $0.bundle == bundle && $0.what.contains(what) }?.at }

    // Its windows, one it closed left out (listed off the screen a while more), and its questions. Its main one. Those a person
    // can see: macOS tells an app which of its windows are covered, and Margin's base covers all that's under it.
    func windows(_ pid: pid_t) -> [Int] {
        world.windows(of: pid).filter { n in world.wins[n].map { $0.layer == 0 && (!$0.out || its[pid]?.out?.window == n) } == true && world.attachments[n] == nil }
    }
    func mainWindow(_ pid: pid_t) -> Int? { its[pid]?.main.flatMap { windows(pid).contains($0) ? $0 : nil } }
    func visible(_ pid: pid_t) -> [Int] { let over = world.order().prefix { $0 != FakeHostWorld.marginWindow }; return windows(pid).filter(over.contains) }

    // One more of its own: its main one, or one beside that (`keys`: with the keys if its app is the front one).
    private func addWindow(_ pid: pid_t, _ frame: CGRect? = nil, main: Bool = true, keys: Bool = false, _ set: (inout FakeHostWorld.Win) -> Void = { _ in }) -> Int {
        let size = world.apps[pid].flatMap { world.fixedSize[$0.bundle] }
        let n = world.newWindow(of: pid, frame, quietly: !main && !(keys && world.front == pid)) { w in if let size { (w.resizable, w.frame.size) = (false, size) }; set(&w) }
        if main { its[pid]?.main = n }
        return n
    }

    // ---- as it starts ----

    private func launched(_ pid: pid_t) {
        guard let bundle = world.apps[pid]?.bundle, switches[bundle] != nil else { return }
        its[pid] = Its()
        if world.windowless.contains(bundle) { world.after(world.windowTakes[bundle] ?? 0.25) { self.isUp(pid, nil) } }
    }
    private func isUp(_ pid: pid_t, _ first: Int?) {
        guard let s = switchesOf(pid), let i = its[pid], i.up == nil else { return }
        (i.up, i.main) = (world.clock, first)
        if s.asks == .launch { world.asks(pid); note(pid, "asks: an alert before its first window") }
        guard let first else { return }
        if let busy = s.axBusy { world.hangs(pid, for: busy) }
        if let r = s.restore {
            var list = [first]
            while list.count < r.count { list.append(addWindow(pid, FakeHostWorld.defaultFrame.offsetBy(dx: CGFloat(30 * list.count), dy: CGFloat(30 * list.count)), main: false)) }
            for (n, full) in zip(list, r.fullScreen) where full { world.applyFullScreen(pid: pid, window: n, true, slides: false) }
            note(pid, "restored \(r.count) window(s), \(r.fullScreen.filter { $0 }.count) in full screen")
        }
        if s.replacesWindow?.twin == true, let at = world.bounds(window: first) {
            let n = addWindow(pid, at, main: false)
            world.puts(n, under: first)
            note(pid, "twin \(n) of \(first)")
        }
        if s.ordersOut == .untilActive {
            i.out = (first, 0, nil)
            world.wins[first]?.out = true
            note(pid, "main window \(first) not ordered in until activated")
        }
        tick()
    }

    // ---- as it's used ----

    // A Dock-icon click (kAEReopenApplication): its main window ordered in, or a new one made if it has none.
    @discardableResult func reopen(pid: pid_t) -> Int? {
        guard let i = its[pid], i.up != nil, switchesOf(pid)?.ordersOut != .createOnActivation, world.questions[pid] == nil else { return nil }
        guard let main = mainWindow(pid) else {
            let n = addWindow(pid)
            note(pid, "reopen: new window \(n)")
            return n
        }
        if i.out?.window == main { orderIn(i) }
        note(pid, "reopen: \(main) ordered in")
        return main
    }
    private func orderIn(_ i: Its) {
        if let n = i.out?.window { world.orderIn(n) }
        i.out = nil
    }
    // Another main-kind window (the menu item or the suite's notification).
    @discardableResult func openExtra(bundle: String) -> Int? {
        guard let pid = world.running(bundleId: bundle).first?.pid else { return nil }
        // (Where Chameleon's opened on the real Mac, 2026-11-17: 900×560, 60 pt over Margin's sidebar.)
        let n = addWindow(pid, CGRect(x: 216, y: 250, width: 900, height: 560), main: false, keys: true)
        kept.insert(n)
        note(pid, "extra window \(n)")
        return n
    }

    // Each step of the clock: every behaviour that's due.
    private func tick() {
        let now = world.clock
        func due(_ since: Double?, _ after: Double) -> Bool { since.map { now - $0 + 1e-9 >= after } ?? false }
        for pid in world.apps.keys.sorted() {
            guard let s = switchesOf(pid), let i = its[pid], i.up != nil, let bundle = world.apps[pid]?.bundle else { continue }
            if world.front == pid, !i.front { i.activations += 1 }
            i.front = world.front == pid
            if i.shown == nil, let main = i.main, world.inView(main) { i.shown = now }
            // Its first window, waited for till now.
            if i.main == nil, i.shown == nil, s.ordersOut == .createOnActivation ? i.activations > 0 : s.asks == .launch && world.questions[pid] == nil {
                note(pid, "created main \(addWindow(pid)) \(s.asks == .launch ? "once answered" : "on activation")")
            }
            // windowless close:<s>: its own window closed.
            if case .closesAfter(let after)? = s.windowless, due(i.shown, after), !i.closedOwn, let main = mainWindow(pid) {
                i.closedOwn = true
                world.closeWindow(main)
                note(pid, "closed its own window \(main): running with \(windows(pid).count)")
            }
            // ordersOut
            if case .after(let after)? = s.ordersOut, due(i.shown, after), !i.outOnce, let main = mainWindow(pid) {
                (i.outOnce, i.out) = (true, (main, i.front ? .max : i.activations, nil))
                world.wins[main]?.out = true
                note(pid, "ordered out \(main)\(i.front ? " (its app the front app: no activation brings it back)" : "")")
            }
            if case .every(let every)? = s.ordersOut, i.out == nil, due(i.outAt ?? i.shown, every), let main = mainWindow(pid) {
                (i.outAt, i.out) = (now, (main, .max, now + 0.5))
                world.wins[main]?.out = true
                note(pid, "ordered out \(main) (every \(every) s)")
            }
            if let o = i.out, i.activations > o.past || o.back.map({ now + 1e-9 >= $0 }) == true {
                orderIn(i)
                note(pid, o.back == nil ? "activated: \(o.window) ordered in" : "ordered in \(o.window)")
            }
            // replacesWindow
            if s.replacesWindow?.chooser == true, replacedAt[pid] == nil, due(i.up, 4), let old = mainWindow(pid) {
                world.closeWindow(old)
                world.notFullScreen.remove(bundle)
                world.fixedSize[bundle] = nil
                replacedAt[pid] = now
                note(pid, "chose document \(addWindow(pid, CGRect(x: 160, y: 120, width: 900, height: 620)))")
            }
            if let every = s.replacesWindow?.every, due(i.replaced ?? i.shown, every), let old = mainWindow(pid), let at = world.bounds(window: old) {
                i.replaced = now
                let new = addWindow(pid, at)
                world.closeWindow(old)
                replacedAt[pid] = now
                note(pid, "replaced \(old) by \(new)")
            }
            // strip at:<s>,for:<s>
            if case .timed(let at, let lasts)? = s.strip {
                if i.strip == nil, due(i.up, at) {
                    let n = addWindow(pid, ChameleonSwitches.stripFrame(screen: FakeHostWorld.screen, menuBar: FakeHostWorld.bar), main: false) { ($0.canFullScreen, $0.axRole) = (false, "AXWindow/AXUnknown") }
                    i.strip = (n, now + lasts)
                    note(pid, "strip \(n)")
                } else if let st = i.strip, let n = st.window, now + 1e-9 >= st.until {
                    world.closeWindow(n)
                    i.strip?.window = nil
                    note(pid, "strip \(n) closed")
                }
            }
            // auxiliary
            if let a = s.auxiliary {
                if i.auxiliary == nil, due(i.up, a.at ?? 0.3) {
                    let f = ChameleonSwitches.auxiliaryFrame(a.place, screen: FakeHostWorld.screen, menuBar: FakeHostWorld.bar)
                    let n = addWindow(pid, f, main: false) { ($0.canFullScreen, $0.resizable, $0.frame) = (false, false, f) }
                    kept.insert(n)
                    i.auxiliary = (n, a.lasts.map { now + $0 })
                    note(pid, "auxiliary \(n) at \(Int(f.minX)),\(Int(f.minY)) \(Int(f.width))×\(Int(f.height))")
                } else if let ax = i.auxiliary, let n = ax.window, let until = ax.until, now + 1e-9 >= until {
                    world.closeWindow(n)
                    i.auxiliary?.window = nil
                    note(pid, "auxiliary \(n) closed")
                }
            }
            // extraWindow at:<s>
            if case .at(let at)? = s.extraWindow, !i.extra, due(i.up, at) {
                i.extra = true
                openExtra(bundle: bundle)
            }
            // asks now:<s>
            if case .now(let after)? = s.asks, !i.asked, due(i.shown, after), world.questions[pid] == nil, let main = mainWindow(pid) {
                i.asked = true
                world.asks(pid, over: main)
                note(pid, "asks: its question up on \(main)")
            }
            // autoTerminate
            guard let auto = s.autoTerminate else { continue }
            guard !i.front, visible(pid).isEmpty else { i.none = nil; continue }
            if i.none == nil { i.none = now }
            switch auto {
            case .attempt(let after) where due(i.none, after) && !i.attempted:
                i.attempted = true
                note(pid, "terminate attempt: no window to be seen for \(after) s")
                world.lsGone.insert(pid)
                world.onAppQuit?(pid)
            case .quit(let after) where due(i.none, after):
                note(pid, "terminate attempt: quitting")
                world.quitNow(pid)
            case .system where due(i.none, 2):
                let args = world.apps[pid]?.arguments ?? []
                if !zip(args, args.dropFirst()).contains(where: { $0 == "-NSDisableAutomaticTermination" && ["YES", "1", "true"].contains($1) }) { note(pid, "ended by automatic termination"); world.quitNow(pid) }
            default: break
            }
        }
    }
}

func behaviourWorldTests() {
    switchesParsingTests()
    let id = "test.margin.chameleon.3"
    // One Chameleon stand-in started with no Dock icon, its first window there (or what comes before one).
    func start(_ raw: [String: String], _ args: [String] = []) -> (w: FakeHostWorld, b: BehaviourWorld, pid: pid_t) {
        let w = FakeHostWorld(), b = BehaviourWorld(w)
        b.add(id, raw)
        _ = w.launchDockless(bundleId: id, arguments: args, hidden: false)
        run(w, 0.4)
        return (w, b, w.pid(id))
    }
    func run(_ w: FakeHostWorld, _ seconds: Double) { hostRun { await w.pass(seconds, frame: 0.05) } }

    // restore
    do {
        let (w, b, pid) = start(["restore": "2:normal"])
        let list = b.windows(pid)
        check("behaviour restore 2:normal: two windows, neither in full screen, both in the Space shown", list.count == 2 && list.allSatisfy { w.wins[$0]?.fullScreen == false && w.wins[$0]?.spaces == [w.current] && w.inView($0) }, "\(list)")
    }
    do {
        let (w, b, pid) = start(["restore": "1:fullscreen"])
        let n = b.mainWindow(pid) ?? 0, space = w.wins[n]?.spaces.first ?? 0
        check("behaviour restore 1:fullscreen: its window in full screen in a Space of its own, no slide to it, its app neither in front nor hidden",
              w.wins[n]?.fullScreen == true && space != FakeHostWorld.marginSpace && w.spaceTypes[space] == 4 && w.current == FakeHostWorld.marginSpace && w.front == FakeHostWorld.own && w.hidden.isEmpty, "\(String(describing: w.wins[n]))")
    }
    do {
        let (w, b, pid) = start(["restore": "3:both"])
        let list = b.windows(pid).sorted()
        check("behaviour restore 3:both: three windows, the first only in full screen", list.map { w.wins[$0]?.fullScreen == true } == [true, false, false], "\(list)")
    }
    // windowless
    do {
        let (w, b, pid) = start([:])
        w.closeWindow(b.mainWindow(pid) ?? 0)
        run(w, 0.2)
        check("behaviour windowless off: a single-window app quits once its last window is closed", w.apps[pid] == nil)
    }
    do {
        let (w, b, pid) = start(["windowless": "YES"])
        w.closeWindow(b.mainWindow(pid) ?? 0)
        run(w, 1)
        check("behaviour windowless YES: still running with no window", w.apps[pid] != nil && b.windows(pid).isEmpty)
        _ = w.reopen(pid: pid)
        run(w, 0.2)
        let n = b.mainWindow(pid)
        check("behaviour reopen (a Dock-icon click): a new main window in the Space shown", n.map { w.wins[$0]?.spaces == [w.current] && w.inView($0) } == true && w.main[pid] == n, "\(b.said)")
    }
    do {
        let (w, b, pid) = start(["windowless": "close:8"])
        run(w, 7.9)
        let before = b.windows(pid).count
        run(w, 0.2)
        check("behaviour windowless close:8: its own window closed 8 s after it's first on screen, the app still running", before == 1 && b.windows(pid).isEmpty && w.apps[pid] != nil, "\(before) \(b.said)")
    }
    // autoTerminate
    do {
        let (w, b, pid) = start(["autoTerminate": "attempt:5"])
        run(w, 6)
        check("behaviour autoTerminate attempt: nothing while its window is there to be seen", w.app(pid: pid) != nil)
        w.puts(FakeHostWorld.marginWindow, over: b.mainWindow(pid) ?? 0)
        run(w, 4.9)
        let early = w.app(pid: pid) != nil
        run(w, 0.2)
        check("behaviour autoTerminate attempt:5: 5 s under Margin's base, it attempts termination: NSWorkspace says it quit, its process runs on", early && w.app(pid: pid) == nil && w.processRuns(pid: pid), "\(b.said)")
    }
    do {
        let (w, _, pid) = start(["autoTerminate": "quit:3"])
        w.hides(pid)
        run(w, 3.1)
        check("behaviour autoTerminate quit:3: 3 s hidden, it really quits", !w.processRuns(pid: pid))
    }
    do {
        let (w, _, pid) = start(["autoTerminate": "system"], ["-NSMenuEnableMenuBarAgent", "NO", "-NSDisableAutomaticTermination", "YES"])
        w.hides(pid)
        run(w, 10)
        check("behaviour autoTerminate system: launched with -NSDisableAutomaticTermination YES, hidden 10 s: still running", w.processRuns(pid: pid) && w.app(pid: pid) != nil)
        let (w2, _, pid2) = start(["autoTerminate": "system"])
        w2.hides(pid2)
        run(w2, 2.1)
        check("behaviour autoTerminate system: without it, ended 2 s after it has no window to be seen", !w2.processRuns(pid: pid2))
    }
    // dialogMain, noFullScreen, fixedSize, minSize
    do {
        let (w, b, pid) = start(["dialogMain": "YES", "noFullScreen": "YES", "fixedSize": "320x480"])
        let n = b.mainWindow(pid) ?? 0
        let role = hostRun { await w.accessibility().window(pid: pid, number: n) }??.role
        let full = hostRun { await w.accessibility().setFullScreen(pid: pid, window: n, true) }
        check("behaviour dialogMain: its main window is an AXWindow/AXDialog", role == "AXWindow/AXDialog", "\(String(describing: role))")
        check("behaviour noFullScreen: its window can't go full screen", w.wins[n]?.canFullScreen == false && full == false && w.wins[n]?.fullScreen == false)
        check("behaviour fixedSize 320x480: not resizable, that size", w.wins[n]?.resizable == false && w.wins[n]?.frame.size == CGSize(width: 320, height: 480))
        let (w2, b2, pid2) = start(["minSize": "900x500"])
        let n2 = b2.mainWindow(pid2) ?? 0
        _ = hostRun { await w2.accessibility().setFrame(pid: pid2, window: n2, CGRect(x: 200, y: 200, width: 300, height: 300), size: true) }
        check("behaviour minSize 900x500: never smaller", w2.bounds(window: n2)?.size == CGSize(width: 900, height: 500), "\(String(describing: w2.bounds(window: n2)))")
    }
    // ordersOut
    do {
        let (w, b, pid) = start(["ordersOut": "createOnActivation"])
        run(w, 2)
        let none = b.windows(pid).isEmpty
        w.comesFront(pid)
        run(w, 0.1)
        check("behaviour ordersOut createOnActivation: no window until its app is the front one, then its first", none && b.mainWindow(pid).map(w.inView) == true, "\(b.said)")
    }
    do {
        let (w, b, pid) = start(["ordersOut": "untilActive"])
        let n = b.mainWindow(pid) ?? 0
        run(w, 2)
        let out = !w.inView(n)
        w.comesFront(pid)
        run(w, 0.1)
        check("behaviour ordersOut untilActive: its window made, not on the screen until its app is the front one", n != 0 && out && w.inView(n) && b.mainWindow(pid) == n, "\(b.said)")
    }
    do {
        let (w, b, pid) = start(["ordersOut": "after:3"])
        let n = b.mainWindow(pid) ?? 0
        run(w, 2.9)
        let shown = w.inView(n)
        run(w, 0.2)
        let out = !w.inView(n) && w.wins[n]?.spaces == [w.current]
        w.comesFront(pid)
        run(w, 0.1)
        check("behaviour ordersOut after:3: on screen, ordered out 3 s after (off screen, still in its Space), back at its next activation (its app not the front app)", shown && out && w.inView(n), "\(b.said)")
        // (Its app the front app as it ordered it out: an activation brings nothing; a reopen (a Dock-icon click) does.)
        let (w2, b2, pid2) = start(["ordersOut": "after:3"])
        let n2 = b2.mainWindow(pid2) ?? 0
        w2.comesFront(pid2)
        run(w2, 3.1)
        w2.comesFront(pid2)
        run(w2, 0.1)
        let stillOut = !w2.inView(n2)
        _ = w2.reopen(pid: pid2)
        run(w2, 0.2)
        check("behaviour ordersOut after:3, its app the front app: an activation doesn't bring it back, a reopen does", stillOut && w2.inView(n2), "\(b2.said)")
    }
    do {
        let (w, b, pid) = start(["ordersOut": "every:2"])
        let n = b.mainWindow(pid) ?? 0
        var outs = 0, wasOut = false
        for _ in 0..<130 { run(w, 0.05); let isOut = !w.inView(n); if isOut && !wasOut { outs += 1 }; wasOut = isOut }
        check("behaviour ordersOut every:2: off the screen briefly every 2 s (3 times in 6.5 s), the same window", outs == 3 && w.inView(n) && b.mainWindow(pid) == n, "\(outs)")
    }
    // replacesWindow
    do {
        let (w, b, pid) = start(["replacesWindow": "every:4"])
        let first = b.mainWindow(pid) ?? 0
        run(w, 4.05)
        let second = b.mainWindow(pid) ?? 0
        run(w, 4.05)
        let third = b.mainWindow(pid) ?? 0
        check("behaviour replacesWindow every:4: a new main window every 4 s at the old one's frame, the old one closed (still listed by the window server, off screen, not by Accessibility)",
              second != first && third != second && w.closedWins == [first, second] && b.windows(pid) == [third] && w.wins[third]?.frame == FakeHostWorld.defaultFrame && w.main[pid] == third
              && hostRun { await w.accessibility().windows(pid: pid) }??.map(\.number) == [third], "\(first) \(second) \(third) \(b.said)")
    }
    do {
        let (w, b, pid) = start(["replacesWindow": "twin"])
        let list = b.windows(pid)
        check("behaviour replacesWindow twin: two windows at the same frame, the main one in front", list.count == 2 && list.first == b.mainWindow(pid) && w.wins[list[0]]?.frame == w.wins[list[1]]?.frame, "\(list)")
    }
    do {
        let (w, b, pid) = start(["replacesWindow": "chooser", "fixedSize": "480x632", "windowless": "YES"])
        let first = b.mainWindow(pid) ?? 0
        run(w, 4.1)
        let n = b.mainWindow(pid) ?? 0
        check("behaviour replacesWindow chooser: 4 s after launch its first window gives way to a document that can be sized", n != first && w.closedWins == [first] && w.wins[n]?.resizable == true && b.replacedAt[pid] != nil, "\(b.said)")
    }
    // axBusy
    do {
        let (w, b, pid) = start(["axBusy": "2.5"])
        let n = b.mainWindow(pid) ?? 0, to = CGRect(x: 300, y: 80, width: 700, height: 500)
        let ax = w.accessibility(), busy = hostRun { await ax.setFrame(pid: pid, window: n, to, size: true) }
        run(w, 2.6)
        let taken = hostRun { await ax.setFrame(pid: pid, window: n, to, size: true) }
        check("behaviour axBusy 2.5: no answer to Accessibility for 2.5 s from its first window on, then as asked", busy == .cannotComplete && taken == .success && w.bounds(window: n) == to, "\(busy?.rawValue ?? 0) \(taken?.rawValue ?? 0)")
    }
    do {
        let (w, b, pid) = start(["strip": "at:6,for:5"])
        let strips = { b.windows(pid).filter { w.bounds(window: $0) == CGRect(x: 0, y: 34, width: 1710, height: 88) }.count }
        run(w, 6.05)
        let made = strips()
        run(w, 5.0)
        check("behaviour strip at:6,for:5: the strip 6 s after launch, gone 5 s later", made == 1 && strips() == 0, "\(b.said)")
    }
    // auxiliary
    do {
        let (w, b, pid) = start(["auxiliary": "sidebar,at:1,for:2"])
        run(w, 1.05)
        let frame = b.kept.first.flatMap { w.bounds(window: $0) }
        run(w, 2.0)
        check("behaviour auxiliary sidebar,at:1,for:2: a 1000×800 window at the display's top left (over Margin's sidebar) 1 s after launch, closed 2 s later",
              frame == CGRect(x: 0, y: 34, width: 1000, height: 800) && b.windows(pid) == [b.mainWindow(pid)].compactMap { $0 }, "\(String(describing: frame)) \(b.said)")
    }
    // extraWindow
    do {
        let (w, b, pid) = start(["extraWindow": "at:7"])
        run(w, 7.05)
        let byItself = b.windows(pid).count == 2
        b.openExtra(bundle: id)
        check("behaviour extraWindow at:7: another window by itself 7 s after launch, and one more on demand", byItself && b.windows(pid).count == 3 && b.kept.count == 2)
    }
    // otherDisplay
    do {
        let (w, b, pid) = start(["otherDisplay": "YES"])
        check("behaviour otherDisplay: its window opens on the second display", w.screens().count == 2 && w.bounds(window: b.mainWindow(pid) ?? 0).map { w.screens()[1].all.contains($0) } == true)
    }
    // asks
    do {
        let (w, b, pid) = start(["asks": "launch"])
        run(w, 5)
        let none = b.windows(pid).isEmpty, up = hostRun { await w.asking(pid: pid, window: 0) }
        w.answers(pid)
        run(w, 0.1)
        check("behaviour asks launch: an alert and no window, its first one once that's answered", none && up == true && b.mainWindow(pid).map(w.inView) == true, "\(b.said)")
    }
    do {
        for (how, alert) in [("sheet", false), ("app", true)] {
            let (w, b, pid) = start(["asks": how])
            let n = b.mainWindow(pid) ?? 0
            w.personCloses(n)
            run(w, 0.1)
            let asked = w.questions[pid] != nil && w.inView(n) && (w.questions[pid]?.over == nil) == alert
            w.answers(pid)
            _ = w.terminate(pid: pid)
            run(w, 1)
            check("behaviour asks \(how): its window's close asks first, and its quit, with \(alert ? "an alert" : "a sheet on it")", asked && w.questions[pid] != nil && w.apps[pid] != nil, "\(w.seen)")
        }
        let (w, b, pid) = start(["asks": "now:3"])
        run(w, 2.9)
        let before = w.questions[pid] == nil
        run(w, 0.2)
        check("behaviour asks now:3: its sheet up 3 s after its window is first on screen", before && w.questions[pid]?.over == b.mainWindow(pid), "\(b.said)")
    }
    // A test's own sleeps play the behaviours too.
    do {
        let (w, b, pid) = start(["replacesWindow": "every:1"])
        let first = b.mainWindow(pid) ?? 0
        hostRun { await w.sleep(1.5) }
        check("behaviour world: FakeHostWorld's sleeps move its behaviours on (a window replaced during an engine's wait)", b.mainWindow(pid) != first && w.closedWins == [first])
    }
}

func switchesParsingTests() {
    let all = ChameleonSwitches.parse(["restore": "3:both:code", "windowless": "close:8", "autoTerminate": "attempt:5", "dialogMain": "YES", "ordersOut": "after:3",
                                      "replacesWindow": "every:4,twin", "axBusy": "2.5", "strip": "linger", "auxiliary": "300x200+40+60,at:2,for:9,borderless",
                                      "noFullScreen": "1", "fixedSize": "320x480", "minSize": "1100x500", "extraWindow": "menu", "asks": "now:6"])
    check("chameleon switches: every switch parsed", all.errors.isEmpty && all.on.count == 14 && all.minSize == CGSize(width: 1100, height: 500) && all.asks == .now(after: 6), "\(all.errors) \(all.on)")
    check("chameleon switches: their canonical text read back is the same switches", ChameleonSwitches.parse(Dictionary(uniqueKeysWithValues: all.on.map { t -> (String, String) in let p = t.split(separator: "=", maxSplits: 1); return (String(p[0]), String(p[1])) })) == all)
    check("chameleon switches: restore's windows in full screen", all.restore?.fullScreen == [true, false, false] && ChameleonSwitches.parse(["restore": "2:fullscreen"]).restore == .init(count: 2, mode: .fullscreen, via: .system)
          && ChameleonSwitches.parse(["restore": "normal"]).restore?.count == 1)
    check("chameleon switches: off by default, NO and 0 off, a single-window app quits after its last window", ChameleonSwitches.parse([:]) == ChameleonSwitches() && ChameleonSwitches.parse(["dialogMain": "NO", "axBusy": "0"]) == ChameleonSwitches()
          && ChameleonSwitches().quitsAfterLastWindow && !ChameleonSwitches.parse(["windowless": "YES"]).quitsAfterLastWindow)
    check("chameleon switches: asks (a sheet, an app-modal alert, a question already asked, by default 3 s after its first show)",
          ChameleonSwitches.parse(["asks": "launch"]).asks == .launch && ChameleonSwitches.parse(["asks": "sheet"]).asks == .sheet && ChameleonSwitches.parse(["asks": "app"]).asks == .app && ChameleonSwitches.parse(["asks": "now"]).asks == .now(after: 3)
          && ChameleonSwitches.parse(["asks": "later"]).errors == ["asks=later"] && ChameleonSwitches.parse(["asks": "sheet,app"]).asks == nil)
    let bad = ChameleonSwitches.parse(["restore": "9", "axBusy": "soon", "ordersOut": "sometimes", "strip": "at:6", "fixedSize": "10x10", "autoTerminate": "never"])
    check("chameleon switches: values that don't parse are off and named", bad.restore == nil && bad.axBusy == nil && bad.ordersOut == nil && bad.strip == nil && bad.fixedSize == nil && bad.autoTerminate == nil && bad.errors.count == 6, "\(bad.errors)")
    check("chameleon switches: read from defaults' types (a bool, a number, a string)", ChameleonSwitches.read { k in ["ChameleonDialogMain": NSNumber(value: true), "ChameleonAxBusy": NSNumber(value: 2.5), "ChameleonOrdersOut": "untilActive"][k] }
          == ChameleonSwitches.parse(["dialogMain": "YES", "axBusy": "2.5", "ordersOut": "untilActive"]))
    check("chameleon switches: keys", ChameleonSwitches.key("axBusy") == "ChameleonAxBusy" && ChameleonSwitches.names.count == 16 && ChameleonSwitches.key("otherDisplay") == "ChameleonOtherDisplay" && ChameleonSwitches.key("implicitFullScreen") == "ChameleonImplicitFullScreen")
    let screen = CGRect(x: 0, y: 0, width: 1512, height: 982)
    check("chameleon geometry: the strip across the screen's top under the menu bar, 88 tall", ChameleonSwitches.stripFrame(screen: screen, menuBar: 33) == CGRect(x: 0, y: 33, width: 1512, height: 88))
    check("chameleon geometry: the sidebar auxiliary over the screen's left part, the settings one centred", ChameleonSwitches.auxiliaryFrame(.sidebar, screen: screen, menuBar: 33) == CGRect(x: 0, y: 33, width: 1000, height: 800)
          && ChameleonSwitches.auxiliaryFrame(.settings, screen: screen, menuBar: 33).midX == screen.midX)
    check("chameleon geometry: a fixed size's main frame, top-left coordinates flipped to AppKit's and back", ChameleonSwitches.parse(["fixedSize": "320x480"]).mainFrame(index: 1, screen: screen) == CGRect(x: 290, y: 250, width: 320, height: 480)
          && chameleonFlip(chameleonFlip(CGRect(x: 10, y: 20, width: 30, height: 40), mainScreenHeight: 982), mainScreenHeight: 982) == CGRect(x: 10, y: 20, width: 30, height: 40))
}
