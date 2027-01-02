// The window manager the hosting engine's tests run on (HostEngine.swift, HostSafari.swift), in macOS's place: the apps, all
// their windows in one order, the app in front, hiding, and what Accessibility answers and when, as measured on macOS 27.3
// (2026-12-23). Nothing real is started, moved or asked. Its time is its own: `clock` goes on only while everything waits
// (`hostRun`), so a test takes milliseconds whatever it waits for, and goes the same way every time.
//
//   FakeHostWorld    the system (HostSystem), and who tells what happens to the windows (HostObservation)
//   FakeHostAX       one app's Accessibility: what's asked of it waits its turn, and for its app
//   FakeSafariCopy   Margin's extension in a Safari profile, which opens and closes the pages' windows
//   FakeMargin       what Margin's shell does round the engine: its base under what's shown, all of it hidden and back
//
// What the person does is `person…`; what macOS or an app does by itself is said plainly (`quitNow`, `closeWindow`, `asks`).
import AppKit
import Foundation
import MarginCore

final class FakeHostWorld: HostSystem, HostObservation {
    struct App { var pid: pid_t; var bundle: String; var launchedAt: Double?; var policy: HostPolicy; var windows: [Int] = []; var arguments: [String] = [] }
    // `layer`: 0 an ordinary window, 1 Margin's panel, 8 an app's alert. `out`: taken off the screen by its app (closed and
    // kept, or never shown). `axRole`: Accessibility's role/subrole when it isn't a standard window's (not among its app's
    // windows then unless it can go full screen; found by its number).
    struct Win { var pid: pid_t; var fullScreen = false; var spaces: [UInt64]; var frame = FakeHostWorld.defaultFrame
                 var canFullScreen = true; var resizable = true; var minSize: CGSize? = nil; var maxSize: CGSize? = nil; var minimized = false
                 var axRole: String? = nil; var layer = 0; var alpha = 1.0; var out = false }
    static let own: pid_t = 1, marginWindow = 1, marginPanel = 2 // Margin, its base (the page's ground) and its panel (the UI)
    static let desktop: UInt64 = 1, marginSpace: UInt64 = 100 // the person's Desktop, and Margin's own
    static let screen = CGRect(x: 0, y: 0, width: 1710, height: 1107), bar: CGFloat = 34 // the display, its menu bar
    static let display = CGRect(x: 0, y: 33, width: 1512, height: 949) // (an area for placements that only say one)
    static let defaultFrame = CGRect(x: 100, y: 100, width: 800, height: 600)
    static let safari = "com.apple.Safari"
    static let bareSafari = ["-NSToolbar Configuration BrowserToolbarIdentifier-v6", "{\"TB Is Shown\"=0;}"] // (SafariBare's: started with no toolbars)

    // What's asked of the system and of the apps, as each gets it, before it's done: "launch <bundle>", "launch docked
    // <bundle>", "terminate <pid>", "reopen <pid>", "front <pid> <window>" (its process in front, no window moved), "all front
    // <pid>", "frontmost <pid>" (Accessibility's), "raise <window>", "main <window>", "keys <pid> <window>", "keys only <pid> <window>", "frame <window>
    // <x>,<y> <w>×<h>", "hide <pid>", "show <pid>", "in place <pids> front <pid> out <pids>", "close <window>", "restore
    // <window>", "fullScreen <on> <window>", "assign <pid> <space>", "freeze", "reveal", "rebuild <pid>", "focus page <window>",
    // "copy close <id>". Reads aren't in it.
    var calls: [String] = [] { didSet { if let onCall, let last = calls.last { onCall(last) } } }
    var onCall: ((String) -> Void)? // (something that happens just as one is made)
    var acts: [String] { calls.filter { !$0.hasPrefix("assign") } } // (an app is put on Margin's Desktop again and again for 6 s after its start: without those)
    // Refused: "launch"; "ax" (Accessibility answers nothing); "frame" (no window takes one); "close" (a press on a red button);
    // "freeze"; "rebuild" (Safari's toolbars); "assign"; "server" (the window server gives no list).
    var fail: Set<String> = []

    // `real`: its time is the real clock's, for a run with Margin's real page and a real link beside it (tools/app-tests/e2e.swift).
    init(real: Bool = false) {
        for (n, layer) in [(Self.marginPanel, 1), (Self.marginWindow, 0)] {
            var w = Win(pid: Self.own, spaces: [Self.marginSpace], frame: CGRect(x: 0, y: Self.bar, width: Self.screen.width, height: Self.screen.height - Self.bar))
            (w.layer, w.canFullScreen) = (layer, false)
            wins[n] = w
            stack.append(n)
        }
        (main[Self.own], focused[Self.own]) = (Self.marginWindow, Self.marginPanel)
        if real { realFrom = CACurrentMediaTime() } else { _ = Self.ticks }
    }

    // ---- time ----

    // `clock` stands still while anything can run. Once nothing can (the main queue is empty: every task waits) the next of
    // those asleep is woken, at its own time. So nothing goes on "a few turns" late, and a poll costs its work alone.
    var clock: Double { get { realFrom.map { CACurrentMediaTime() - $0 } ?? stands } set { stands = newValue } }
    private var stands = 0.0, realFrom: Double?
    var onClock: (() -> Void)? // (at each step of it)
    private struct Sleeper { let at: Double; var wakes: (() -> Void)? }
    private var sleepers: [Int: Sleeper] = [:], booked = 0
    func now() -> Double { clock }
    func sleep(_ seconds: Double) async { await deadline(seconds)() }
    func deadline(_ seconds: Double) -> () async -> Void {
        let me = book(seconds, nil)
        return { [self] in
            guard sleepers[me] != nil else { return } // (its time came before it was waited for)
            await withCheckedContinuation { c in sleepers[me]?.wakes = { c.resume() } }
        }
    }
    // Something that happens `seconds` from now.
    func after(_ seconds: Double, _ does: @escaping () -> Void) { _ = book(seconds, does) }
    // Time for a test to pass, a frame at a time, as it does for a person.
    func pass(_ seconds: Double, frame: Double = 0.01) async {
        let end = clock + seconds
        while clock + 1e-9 < end { await sleep(min(frame, end - clock)) }
    }
    private func book(_ seconds: Double, _ wakes: (() -> Void)?) -> Int {
        booked += 1
        sleepers[booked] = Sleeper(at: clock + max(0, seconds), wakes: wakes)
        guard realFrom == nil else {
            let me = booked
            DispatchQueue.main.asyncAfter(deadline: .now() + max(0, seconds)) { MainActor.assumeIsolated { self.sleepers.removeValue(forKey: me)?.wakes?() } }
            return me
        }
        if Self.worlds.last?.world !== self { Self.worlds.removeAll { $0.world == nil || $0.world === self }; Self.worlds.append(Ref(world: self)) }
        return booked
    }
    private func wakesNext() -> Bool {
        guard let (id, s) = sleepers.min(by: { ($0.value.at, $0.key) < ($1.value.at, $1.key) }) else { return false }
        sleepers[id] = nil
        if s.at > clock { Self.gone += s.at - clock; clock = s.at; onClock?() }
        s.wakes?()
        return true
    }
    private struct Ref { weak var world: FakeHostWorld? }
    private static var worlds: [Ref] = [] // the one asked for time last at the end: its time goes on
    fileprivate static var gone = 0.0 // the time that went by, in all of them
    fileprivate static var ended: (() -> Bool)? // what `hostRun` waits for is done: time stands still again
    private static let ticks: Void = {
        setlinebuf(stdout) // (what was said before a trap is in the run's file)
        dlsym(dlopen(nil, 0), "swift_task_enqueueGlobal_hook")?.assumingMemoryBound(to: Hook?.self).pointee = { job, elsewhere in
            if going, pthread_main_np() == 1 { MainActor.shared.enqueue(job) } else { elsewhere(job) }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, 0) { _, _ in
            MainActor.assumeIsolated { tick() }
        }, .commonModes)
    }()
    // (Swift resumes what waited, on a continuation or another task's end, by way of a thread of its own: back on the main queue
    // ~0.3 ms later by the real clock, the world's time gone on without it. So while a world's time goes it stays on the main
    // thread, a detached task made there too: one that blocks would hold everything.)
    private typealias Enqueue = @convention(thin) (UnownedJob) -> Void
    private typealias Hook = @convention(thin) (UnownedJob, Enqueue) -> Void
    nonisolated(unsafe) fileprivate static var going = false
    // (A run loop about to wait can still have work on the main queue: it looks there every other turn only, and a turn may go
    // to a wake-up of its own. Two turns in a row with nothing done: there's none. One that goes round on `Task.yield()` alone,
    // a wait that asks no clock, never lets it rest: time goes on all the same then, a step every 1000 turns.)
    private static func tick() {
        guard let loop = CFRunLoopGetMain(), let mode = CFRunLoopCopyCurrentMode(loop) else { return }
        going = true
        defer { going = ended != nil }
        repeat {
            var idle = 0, turns = 0
            while idle < 2, turns < 1000 {
                if ended?() == true { return CFRunLoopStop(loop) }
                idle = CFRunLoopRunInMode(mode, 0, true) == .handledSource ? 0 : idle + 1
                turns += 1
            }
            guard (ended == nil ? worlds.suffix(1) : worlds.reversed()).contains(where: { $0.world?.wakesNext() == true }) else { return }
        } while ended != nil
        CFRunLoopWakeUp(loop) // (a test that turns the run loop itself: a step at each turn)
    }

    // ---- the apps ----

    var apps: [pid_t: App] = [:]
    var nextPid: pid_t = 500, nextWindow = 50
    var installed: Set<String> = ["com.apple.TextEdit", "com.apple.Notes", "com.apple.Safari", "com.apple.FaceTime", "com.apple.calculator", "com.apple.mobilephone"]
    // How an app comes up, by its bundle id. With nothing said here its process is there 0.12 s after it's asked for and its
    // window 0.25 s after that, 800×600, and it never makes itself the front app.
    var startTakes: [String: Double] = [:], windowTakes: [String: Double] = [:]
    var neverStarts: Set<String> = [] // taken by macOS, and no process of it ever
    var windowless: Set<String> = [] // it runs with no window, whatever is asked of it
    var windowOnClick: Set<String> = [] // ...until its Dock icon is clicked (`reopen`)
    var splash: [String: (size: CGSize, lasts: Double)] = [:] // its first window goes again, and its own comes `windowTakes` after
    var comesForward: Set<String> = [] // it makes itself the front app as its window comes
    var hangsAtStart: [String: Double] = [:] // it answers nothing for so long
    var listedAfter: [String: Double] = [:] // Accessibility lists a window of its so long after it's on the screen
    var launchWindows = 1 // each app's
    var openAt: [String: CGRect] = [:] // where its windows open
    var onLaunch: ((pid_t) -> Void)?, onStartedWindow: ((Int) -> Void)? // (its process there, a first window of its there)
    // Its windows: of one size (Accessibility can't set it), and the smallest and the largest it takes (the two the same: it
    // says it can be sized, and keeps its size). Its shape, width by height, kept within what's asked (FaceTime's video, 2026-12-07).
    var fixedSize: [String: CGSize] = ["com.apple.calculator": CGSize(width: 230, height: 408)]
    var minSize: [String: CGSize] = [:], maxSize: [String: CGSize] = [:], aspect: [String: CGFloat] = [:]
    var notFullScreen: Set<String> = ["com.apple.FaceTime", "com.apple.calculator", "com.apple.mobilephone"]
    var axRoles: [String: String] = [:]
    var sizeTakes: [String: Double] = [:] // how long it lays its page out for a new size (0.004 s)
    var paths: [String: URL] = [:] // where it is on the disk
    // How it goes: how long its quit takes (0.08 s); its question first (`answers`); not at all; with its last window.
    var quitTakes: [String: Double] = [:]
    var asksAtQuit: Set<String> = [], runsOn: Set<String> = [], quitsWithLastWindow: Set<String> = []
    // What its red button does: asks first; takes the window off the screen and keeps it; hides the app.
    var asksAtClose: Set<String> = [], keepsClosed: Set<String> = [], hidesOnClose: Set<String> = []
    var asksByAlert: Set<String> = [] // its question then is an alert of its own, no sheet on its window
    var asksOver: [String: Int] = [:] // at its quit: over this window of its (else its front one)
    var lastArguments: [String] = []
    private(set) var began: [pid_t: Double] = [:] // when each one's process was there
    var onAppQuit: ((pid_t) -> Void)?
    private var exited: [pid_t: HostApp] = [:] // gone, and listed by the workspace for a moment more
    var lsGone: Set<pid_t> = [] // missing from the workspace's list for a while, its process running on (Safari, 2026-11-25)

    func pid(_ bundle: String) -> pid_t { apps.values.filter { $0.bundle == bundle }.map(\.pid).max() ?? 0 }
    func processRuns(pid: pid_t) -> Bool { pid == Self.own || apps[pid] != nil }
    func running(bundleId: String) -> [HostApp] { (apps.keys.sorted().compactMap { app(pid: $0) } + exited.values).filter { $0.bundleId == bundleId } }
    func app(pid: pid_t) -> HostApp? { lsGone.contains(pid) ? nil : apps[pid].map { HostApp(pid: $0.pid, bundleId: $0.bundle, launchedAt: $0.launchedAt) } ?? exited[pid] }
    func policy(pid: pid_t) -> HostPolicy? { pid == Self.own ? .regular : apps[pid]?.policy }
    func bundleURL(pid: pid_t) -> URL? { apps[pid].flatMap { paths[$0.bundle] } }
    func processArguments(pid: pid_t) -> [String]? { apps[pid]?.arguments }

    func launchDockless(bundleId: String, arguments: [String], hidden: Bool) -> Bool {
        calls.append("launch \(bundleId)")
        return listed(bundleId) == nil && launch(bundleId, arguments, hidden, .accessory)
    }
    func launchDocked(bundleId: String, arguments: [String], hidden: Bool) -> Bool {
        calls.append("launch docked \(bundleId)")
        guard let there = listed(bundleId) else { return launch(bundleId, arguments, hidden, .regular) }
        apps[there]?.policy = .regular // (one started with no Dock icon has it from then on)
        return true
    }
    private func listed(_ bundle: String) -> pid_t? { running(bundleId: bundle).first { processRuns(pid: $0.pid) }?.pid }
    private func launch(_ bundle: String, _ arguments: [String], _ startsHidden: Bool, _ policy: HostPolicy) -> Bool {
        lastArguments = arguments
        guard !fail.contains("launch"), installed.contains(bundle) else { return false }
        guard !neverStarts.contains(bundle) else { return true }
        after(startTakes[bundle] ?? 0.12) { [self] in
            let pid = nextPid
            nextPid += 1
            apps[pid] = App(pid: pid, bundle: bundle, launchedAt: Date().timeIntervalSince1970, policy: policy, arguments: arguments)
            began[pid] = clock
            if startsHidden { hidden.insert(pid); if policy == .accessory { startedHidden.insert(pid) } }
            if arguments.contains(where: { $0.hasPrefix("-NSToolbar Configuration") }) { bare.insert(pid) }
            if let s = hangsAtStart[bundle] { hangs(pid, for: s) }
            onLaunch?(pid)
            guard !windowless.contains(bundle), !windowOnClick.contains(bundle) else { return }
            comingUp.insert(pid)
            after(windowTakes[bundle] ?? 0.25) { [self] in firstWindows(pid) }
        }
        return true
    }
    private var startedHidden: Set<pid_t> = []
    private var comingUp: Set<pid_t> = [] // (its own first windows on their way: a click on its icon waits for them, and finds them)
    private func firstWindows(_ pid: pid_t) {
        guard let bundle = apps[pid]?.bundle else { return }
        if let s = splash[bundle] {
            let n = newWindow(of: pid, CGRect(x: Self.screen.midX - s.size.width / 2, y: 300, width: s.size.width, height: s.size.height))
            onStartedWindow?(n)
            after(s.lasts) { [self] in closeWindow(n); after(windowTakes[bundle] ?? 0.25) { [self] in ownWindows(pid) } }
        } else { ownWindows(pid) }
    }
    private func ownWindows(_ pid: pid_t) {
        comingUp.remove(pid)
        guard let bundle = apps[pid]?.bundle else { return }
        for _ in 0..<launchWindows { let n = newWindow(of: pid); onStartedWindow?(n) }
        if comesForward.contains(bundle) { comesFront(pid) }
    }
    // One of the person's, there already: with its Dock icon, on their Desktop.
    @discardableResult func start(_ bundle: String, policy: HostPolicy = .regular, windows: Int = 1, in space: UInt64 = desktop, front: Bool = false, ago: Double = 3600) -> pid_t {
        let pid = nextPid
        nextPid += 1
        apps[pid] = App(pid: pid, bundle: bundle, launchedAt: Date().timeIntervalSince1970 - ago, policy: policy)
        for _ in 0..<windows { newWindow(of: pid, in: space) }
        if front { comesFront(pid) }
        return pid
    }

    func terminate(pid: pid_t) -> Bool {
        calls.append("terminate \(pid)")
        guard let bundle = apps[pid]?.bundle else { return false }
        after(max(0, silence(pid))) { [self] in
            guard apps[pid] != nil, questions[pid] == nil, !runsOn.contains(bundle) else { return }
            if asksAtQuit.contains(bundle) { asks(pid, over: asksByAlert.contains(bundle) ? nil : asksOver[bundle] ?? windows(of: pid).first) } else { after(quitTakes[bundle] ?? 0.08) { [self] in quitNow(pid) } }
        }
        return true
    }
    // Its process ends, asked or not: its windows with it, and the app active before it in front. The workspace says so a moment after.
    func quitNow(_ pid: pid_t) {
        guard let a = apps[pid] else { return }
        exited[pid] = app(pid: pid)
        apps[pid] = nil
        lsGone.remove(pid)
        for n in a.windows { wins[n] = nil }
        questions[pid] = nil
        hidden.remove(pid)
        (main[pid], focused[pid], silent[pid], assigned[pid], watched[pid]) = (nil, nil, nil, nil, nil)
        active.removeAll { $0 == pid }
        if front == pid { front = next() }
        after(0.02) { [self] in exited[pid] = nil; onAppQuit?(pid) }
    }
    // A click on its Dock icon while it runs (an Apple event), heard 0.1 s later. (`onReopen`: a test's own answer to it.)
    var onReopen: ((pid_t) -> Int?)?
    func reopen(pid: pid_t) -> Bool {
        calls.append("reopen \(pid)")
        after(max(0, silence(pid)) + 0.1) { [self] in if apps[pid] != nil, !comingUp.contains(pid) { if let onReopen { _ = onReopen(pid) } else { reopens(pid) } } }
        return apps[pid] != nil
    }
    // With no window in view, its window back, or a new one.
    @discardableResult func reopens(_ pid: pid_t) -> Int? {
        guard let bundle = apps[pid]?.bundle, !windowless.contains(bundle), windows(of: pid).allSatisfy({ wins[$0]!.out || wins[$0]!.minimized }) else { return nil }
        // (One it never showed, in no Space, stays so.)
        guard let kept = windows(of: pid).first(where: { wins[$0]!.minimized }) ?? windows(of: pid).first(where: { !wins[$0]!.spaces.isEmpty }) else { return newWindow(of: pid) }
        if wins[kept]!.minimized { restores(kept) } else { orderIn(kept) }
        return kept
    }

    // It answers nothing for so long. What's asked of it meanwhile waits in its queue, and is done once it goes on.
    private var silent: [pid_t: Double] = [:]
    // Opened by the person, a Dock icon of one that doesn't run: in front before it has a window.
    @discardableResult func personOpens(_ bundle: String, takes: Double = 0.2, front brings: Bool = true, listed: Double = 0) -> pid_t {
        let pid = nextPid
        nextPid += 1
        apps[pid] = App(pid: pid, bundle: bundle, launchedAt: Date().timeIntervalSince1970, policy: .regular)
        if listed > 0 { lsGone.insert(pid); after(listed) { [self] in lsGone.remove(pid) } }
        onWillLaunch?(pid)
        if brings { after(takes / 2) { [self] in comesFront(pid, windows: false) } }
        after(takes) { [self] in newWindow(of: pid) }
        return pid
    }
    // `sendsOutside`: other apps' windows go to the person's Desktop. Else they're where they are, over Margin too, as one the
    // person gave this Desktop.
    var onWillLaunch: ((pid_t) -> Void)?, sendsOutside = false, keepers: Set<String> = []
    func keepsDesktop(bundle: String) -> Bool { !sendsOutside || keepers.contains(bundle) }
    func hangs(_ pid: pid_t, for seconds: Double) { silent[pid] = clock + seconds }
    fileprivate func silence(_ pid: pid_t) -> Double { (silent[pid] ?? 0) - clock }

    // It asks the person something: with a sheet on one of its windows, or an alert of its own in front of everything.
    private(set) var questions: [pid_t: (window: Int, over: Int?)] = [:]
    @discardableResult func asks(_ pid: pid_t, over n: Int? = nil) -> Int {
        let f = n.flatMap { wins[$0]?.frame } ?? Self.screen, size = CGSize(width: 260, height: 160)
        let at = CGRect(x: f.midX - size.width / 2, y: n == nil ? 300 : f.minY + 28, width: size.width, height: size.height)
        let q = n.map { attach(.sheet(at), to: $0, at) } ?? newWindow(of: pid, at) { $0.layer = 8; $0.axRole = "AXWindow/AXDialog"; $0.canFullScreen = false; $0.resizable = false }
        questions[pid] = (q, n)
        return q
    }
    // A menu opened in that window (measured 2026-12-24: macOS attaches it, and the window comes over the other apps' with it).
    @discardableResult func opensMenu(in n: Int) -> Int {
        let w = wins[n]!, m = newWindow(of: w.pid, CGRect(x: w.frame.midX, y: w.frame.midY, width: 200, height: 200), in: w.spaces.first, quietly: true) { $0.layer = 101; $0.axRole = "AXMenu"; $0.canFullScreen = false; $0.resizable = false }
        lift(n)
        return m
    }
    func answers(_ pid: pid_t, quits: Bool = false) {
        guard let q = questions.removeValue(forKey: pid) else { return }
        closeWindow(q.window)
        if quits { after(0.05) { [self] in quitNow(pid) } }
    }
    func asking(pid: pid_t, window: Int) async -> Bool? { await shared.asking(pid: pid, window: window) }

    // ---- their windows, all in one order ----

    // Of every app and on every Desktop, front to back, a higher level always in front of a lower one. (What a test puts in
    // `wins` by itself is a new window of that app's; what it takes out is gone.)
    var wins: [Int: Win] = [:] { didSet { if stack.count != wins.count || !stack.allSatisfy({ wins[$0] != nil }) { restacks() } } }
    private(set) var stack: [Int] = []
    var main: [pid_t: Int] = [:], focused: [pid_t: Int] = [:] // each app's main window, and the one its keys go to
    private var born: [Int: Double] = [:]
    private(set) var names: [Int: String] = [:] // "Notes", its second window "Notes 2"; Margin's base "Margin"
    private var ever: [pid_t: Int] = [:]
    private func restacks() {
        stack.removeAll { wins[$0] == nil }
        attachments = attachments.filter { wins[$0.key] != nil && wins[$0.value.to] != nil }
        for n in wins.keys.filter({ !stack.contains($0) }).sorted() { stack.append(n); lift(n); named(n) }
    }
    private func named(_ n: Int) {
        guard let pid = wins[n]?.pid else { return }
        ever[pid, default: 0] += 1
        born[n] = clock
        names[n] = (apps[pid].map { Self.name($0.bundle) } ?? "pid \(pid)") + (ever[pid]! > 1 ? " \(ever[pid]!)" : "")
    }

    // A window its app opens: in front of everything if its app is the front one, else right under that one's; its main one.
    // (`quietly`: it takes nothing from the one that's its main one.)
    @discardableResult func newWindow(of pid: pid_t, _ frame: CGRect? = nil, in space: UInt64? = nil, quietly: Bool = false, _ set: (inout Win) -> Void = { _ in }) -> Int {
        let bundle = apps[pid]?.bundle ?? "", n = nextWindow
        nextWindow += 1
        var w = Win(pid: pid, spaces: [space ?? assigned[pid] ?? (spaceTypes[current] == 0 ? current : Self.desktop)], frame: frame ?? openAt[bundle] ?? Self.defaultFrame)
        if frame == nil, let size = fixedSize[bundle] { (w.resizable, w.frame.size) = (false, size); if openAt[bundle] == nil { w.frame.origin = CGPoint(x: 400, y: 300) } }
        (w.minSize, w.maxSize, w.axRole, w.canFullScreen) = (minSize[bundle], maxSize[bundle], axRoles[bundle], !notFullScreen.contains(bundle))
        set(&w)
        if everywhere.contains(pid) { w.spaces = desktops }
        if front != pid { if windows(of: pid).isEmpty, staged(pid) { strip.insert(pid) } else { toStrip(pid) } } // (put on every stage before it had one, it isn't: `hasWindow`)
        apps[pid]?.windows.append(n)
        wins[n] = w
        if bundle == Self.safari, w.layer == 0 { toolbars.insert(n) }
        note(.created, pid, n)
        if !quietly || main[pid] == nil { becomesMain(n) }
        return n
    }
    func windows(of pid: pid_t) -> [Int] { stack.filter { wins[$0]?.pid == pid } }
    // Its app closes it. The keys go to another window of its app's only if that has a Dock icon (measured 2026-12-23).
    var onDestroyed: ((pid_t, Int) -> Void)?
    var closedWins: Set<Int> { Set(wins.filter { $0.value.out }.keys) }
    func closeWindow(_ n: Int) {
        guard let w = wins[n] else { return }
        let bundle = apps[w.pid]?.bundle ?? ""
        for (child, its) in attachments where its.to == n { closeWindow(child) }
        if keepsClosed.contains(bundle) { wins[n]?.out = true } else { wins[n] = nil; apps[w.pid]?.windows.removeAll { $0 == n } }
        let left = windows(of: w.pid).first(where: inView), next = policy(pid: w.pid) == .regular ? left : nil
        if main[w.pid] == n { main[w.pid] = next }
        if focused[w.pid] == n { focused[w.pid] = next; if let next { note(.focused, w.pid, next) } }
        note(.destroyed, w.pid, n)
        onDestroyed?(w.pid, n)
        if quitsWithLastWindow.contains(bundle), !hasAny(w.pid) { after(0.1) { [self] in if !hasAny(w.pid) { quitNow(w.pid) } } }
    }
    private func hasAny(_ pid: pid_t) -> Bool { windows(of: pid).contains { wins[$0]?.out == false } }
    // Back on the screen, one its app had taken off it.
    func orderIn(_ n: Int) { wins[n]?.out = false; lift(n); becomesMain(n) }

    // Attached to another of its app's: with it wherever it goes and in front of it, one group to the window server.
    private(set) var attachments: [Int: (to: Int, kind: AttachedWindow)] = [:]
    @discardableResult func attach(_ kind: AttachedWindow, to n: Int, _ frame: CGRect) -> Int {
        guard let w = wins[n] else { return 0 }
        let a = newWindow(of: w.pid, frame, in: w.spaces.first, quietly: true) { $0.layer = w.layer; $0.axRole = "AXPopover"; $0.canFullScreen = false; $0.resizable = false }
        attachments[a] = (n, kind)
        names[a] = names[n]! + (kind == .popover ? "'s popover" : kind == .other ? "'s own" : "'s sheet")
        let at = stack.firstIndex(of: n)!
        stack.removeAll { $0 == a }
        stack.insert(a, at: min(at, stack.firstIndex(of: n)!))
        return a
    }
    private func group(_ n: Int) -> [Int] { let top = attachments[n]?.to ?? n; return stack.filter { $0 == top || attachments[$0]?.to == top } }
    // An app's windows have macOS's round corners, unless it was started with square ones on a macOS that takes that.
    var takesSquare = true
    func corners(window: Int) -> [CGFloat]? {
        guard let its = wins[window] else { return nil }
        let square = takesSquare && its.pid != Self.own && apps[its.pid]?.arguments.contains("-NSConvolutionOverride1") == true
        return Array(repeating: square ? 0 : 16, count: 4)
    }
    func associatedWindows(_ window: Int) -> [Int]? { wins[window] == nil ? nil : group(window) }
    func attached(pid: pid_t, at point: CGPoint) async -> AttachedWindow? {
        await shared.line.ask(pid, limit: 0.3, fails: nil) { w in w.windows(of: pid).first { w.inView($0) && w.wins[$0]!.frame.contains(point) }.map { w.attachments[$0]?.kind ?? .other } }
    }

    // On the screen: its app not hidden, its Space shown.
    func inView(_ n: Int) -> Bool { wins[n].map { !$0.out && !$0.minimized && !hidden.contains($0.pid) && !offStage.contains($0.pid) && $0.spaces.contains { $0 == current || elsewhere.contains($0) } } ?? false }
    var offStage: Set<pid_t> = [] // on this Desktop, ordered in and on no stage of it, till it's hidden and shown (27.3, 2026-12-24)
    // (One in Stage Manager's strip: drawn small there, and listed so.)
    private func listed(_ at: Int, _ n: Int) -> ServerWindow {
        let w = wins[n]!, small = strip.contains(w.pid) && w.layer == 0
        let drawn = small ? CGRect(x: 8, y: 300, width: w.frame.width / 6, height: w.frame.height / 6) : w.frame
        return ServerWindow(number: n, pid: w.pid, layer: w.layer, bounds: zoom == 1 ? drawn : drawn.applying(.init(scaleX: zoom, y: zoom)), onScreen: inView(n), alpha: w.alpha, order: at)
    }
    var zoom: CGFloat = 1 // Mission Control draws all of a Desktop small as it's picked there
    func order() -> [Int] { defer { onOrder?() }; return stack.filter(inView) }
    var onOrder: (() -> Void)? // (something that changes right after it was read)
    func serverWindows(pid: pid_t) -> [ServerWindow]? { fail.contains("server") ? nil : stack.enumerated().filter { wins[$1]!.pid == pid }.map { listed($0, $1) } }
    var lingers: Set<Int> = [] // said to be on the screen with another Desktop shown (System Settings' sheets, 27.3)
    func onScreenWindows() -> [ServerWindow]? { fail.contains("server") ? nil : stack.enumerated().filter { inView($1) || lingers.contains($1) }.map { listed($0, $1) } }
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)? { wins[number].map { (inView(number), $0.alpha) } }
    // (Said still of an app started hidden with no Dock icon, till it's out of hiding once: Safari, 2026-12-24.)
    func orderedIn(window: Int) -> Bool? { wins[window].map { !$0.out && !$0.minimized && (!hidden.contains($0.pid) || startedHidden.contains($0.pid)) } }
    func bounds(window: Int) -> CGRect? { wins[window]?.frame }
    // (Read off the main thread: a moment even for a window that's gone.)
    func changed(window: Int, from seen: CGRect?, within seconds: Double) async -> CGRect? {
        let until = clock + seconds
        await sleep(0.0005)
        while let b = bounds(window: window) {
            if b != seen { return b }
            guard clock < until else { break }
            await sleep(min(0.004, until - clock))
        }
        return nil
    }
    // (nil: one of them isn't in view.)
    func inFront(_ a: Int, of b: Int) -> Bool? {
        let list = order()
        guard let its = list.firstIndex(of: a), let other = list.firstIndex(of: b) else { return nil }
        return its < other
    }
    // What's in view, front to back, by name: "Notes, Margin, TextEdit". (Margin's panel, always first, isn't in it.)
    var seen: String { order().filter { $0 != Self.marginPanel }.map(name).joined(separator: ", ") }
    static func name(_ bundle: String) -> String { bundle.split(separator: ".").last.map { $0.prefix(1).uppercased() + $0.dropFirst() } ?? bundle }
    func name(_ n: Int) -> String { marginBases.values.contains(n) ? "Margin" : n == Self.marginPanel ? "Margin's panel" : names[n] ?? "gone" }

    // ---- in front ----

    // The front process, there at once by the window server's word, 5 ms later by the workspace's (`onFrontApp`, as the shell hears it).
    var front: pid_t? = own {
        didSet {
            guard front != oldValue else { return }
            if let front { active.removeAll { $0 == front }; active.insert(front, at: 0) }
            after(0.005) { [self, front] in told = front; if let front, front == self.front { onFrontApp?(front) } }
        }
    }
    var onFrontApp: ((pid_t) -> Void)?
    private(set) var active: [pid_t] = [own] // as they were last the front one, the latest first
    private var told: pid_t? = own
    var frontsAtOnce = true // off: public calls only, no process brought in front without its windows
    func frontProcess() -> pid_t? { frontsAtOnce ? front : nil }
    func frontApp() -> pid_t? { told }
    var keys: Int? { front.flatMap { focused[$0] } } // the window that has what's typed
    private func next() -> pid_t? { active.first { processRuns(pid: $0) && !hidden.contains($0) } }

    private func level(_ n: Int) -> Int { wins[n]?.layer ?? 0 }
    // To the very top of its level, its app the front one. Else right under the front app's front window; that one at a higher
    // level (Margin's is its panel): to the top of its own (measured 2026-12-23).
    private func lift(_ n: Int) {
        let its = group(n), l = level(n)
        stack.removeAll(where: its.contains)
        var at = stack.firstIndex { level($0) <= l } ?? stack.count
        if let front, wins[n]?.pid != front, let f = stack.first(where: { wins[$0]?.pid == front && inView($0) }), level(f) == l { at = stack.lastIndex(where: group(f).contains)! + 1 }
        stack.insert(contentsOf: its, at: at)
    }
    // Margin's own windows go where it puts them, at once. (Never between a window and one attached to it.)
    func puts(_ n: Int, under other: Int) { stack.removeAll { $0 == n }; stack.insert(n, at: (stack.lastIndex(where: group(other).contains) ?? stack.count - 1) + 1) }
    func puts(_ n: Int, over other: Int) { stack.removeAll { $0 == n }; stack.insert(n, at: stack.firstIndex(where: group(other).contains) ?? 0) }

    // It becomes the front app, out of hiding if it was in it, with all its windows in view, in their order, the main one first
    // (or none of them moved).
    func comesFront(_ pid: pid_t, windows all: Bool = true) {
        guard processRuns(pid: pid) else { return }
        comesOut(pid)
        if staged(pid), !everywhere.contains(pid) { for p in apps.keys where p != pid && !hidden.contains(p) && windows(of: p).contains(where: inView) { toStrip(p) } }
        strip.remove(pid)
        front = pid
        if all { for n in windows(of: pid).filter({ $0 != main[pid] }).reversed() + [main[pid]].compactMap({ $0 }) where wins[n] != nil { lift(n) } }
        if focused[pid] == nil, let n = main[pid] ?? windows(of: pid).first(where: inView) { becomesMain(n) }
    }
    func becomesFront(pid: pid_t, window: Int) -> Bool {
        guard frontsAtOnce else { return false }
        calls.append("front \(pid) \(window)")
        guard processRuns(pid: pid) else { return false }
        comesFront(pid, windows: false)
        if goesAlong, !inView(window), let its = wins[window]?.spaces.first { after(0.25) { [self] in if front == pid { current = its } } }
        return true
    }
    private func along(_ pid: pid_t) {
        guard goesAlong, let n = main[pid] ?? (pid == Self.own ? Self.marginWindow : nil), !inView(n), let its = wins[n]?.spaces.first else { return }
        after(0.25) { [self] in if front == pid { current = its } }
    }
    var goesAlong = false // macOS goes to the Desktop of a window whose app comes in front
    var goesToWindows: Bool { goesAlong }
    func allFront(pid: pid_t) -> Bool {
        guard frontsAtOnce else { return false }
        calls.append("all front \(pid)")
        comesFront(pid)
        return processRuns(pid: pid)
    }
    func keysOnly(pid: pid_t, window: Int, from: [Int]) -> Bool {
        guard frontsAtOnce else { return false }
        calls.append("keys only \(pid) \(window)")
        guard processRuns(pid: pid), wins[window]?.pid == pid else { return false }
        comesFront(pid, windows: false)
        if keepsKeys > 0, !from.isEmpty { keepsKeys -= 1 } else { becomesMain(window) }
        return true
    }
    var keepsKeys = 0 // so many times an app leaves its keys with the window that has them
    func takesKeys(pid: pid_t, window: Int) { calls.append("keys \(pid) \(window)"); if wins[window]?.pid == pid { becomesMain(window) } }
    fileprivate func becomesMain(_ n: Int) {
        guard let pid = wins[n]?.pid else { return }
        if main[pid] != n { main[pid] = n; note(.main, pid, n) }
        if focused[pid] != n { focused[pid] = n; note(.focused, pid, n) }
    }
    var unmovable: Set<Int> = [] // ...or where they were put by their app
    var unraisable: Set<Int> = [] // windows that stay where they are, whatever is asked
    private func drops(_ n: Int) { if lifted.contains(n), let at = wins[n]?.frame.origin { puts(n, at: at) } }
    fileprivate func raises(_ n: Int) -> Bool {
        guard wins[n]?.out == false else { return false }
        calls.append("raise \(n)")
        drops(n)
        if !unraisable.contains(n), clock >= raiseDeaf { lift(n) }
        return true
    }
    // In front of its app's others, where they lie.
    fileprivate func makesMain(_ n: Int) {
        guard let w = wins[n] else { return }
        calls.append("main \(n)")
        drops(n)
        let its = group(n)
        if let first = stack.first(where: { wins[$0]?.pid == w.pid && level($0) == w.layer }), !its.contains(first), !unraisable.contains(n), clock >= raiseDeaf {
            stack.removeAll(where: its.contains)
            stack.insert(contentsOf: its, at: stack.firstIndex(of: first)!)
        }
        becomesMain(n)
    }

    // ---- hiding ----

    // A hidden app's windows leave the screen, their bounds still known; the app active before it is in front. Shown again they
    // come right under the front app's front window.
    var hidden: Set<pid_t> = []
    func hides(_ pid: pid_t, asStarted: Bool = false) {
        guard processRuns(pid: pid), hidden.insert(pid).inserted else { return }
        if asStarted { startedHidden.insert(pid) }
        strip.remove(pid)
        note(.hidden, pid, nil)
        // (With Stage Manager on the one that had the stage takes the next one on it to the front, over an app with no Dock icon
        // too, measured 2026-12-24.)
        let others = active.filter { staged($0) && $0 != Self.own && !hidden.contains($0) && !strip.contains($0) && processRuns(pid: $0) }
        if front == pid { front = next() } else if let f = front, f != Self.own, !staged(f), staged(pid), let n = others.first, (active.firstIndex(of: pid) ?? 99) < active.firstIndex(of: n)! { comesFront(n) }
    }
    func comesOut(_ pid: pid_t) {
        guard hidden.remove(pid) != nil else { return }
        startedHidden.remove(pid)
        offStage.remove(pid)
        // (With Stage Manager on macOS has each whole on the display then, one that was past its edge: measured 2026-12-24.)
        if staged(pid) { for n in windows(of: pid) where wins[n]!.frame.width <= Self.screen.width { wins[n]!.frame.origin.x = min(wins[n]!.frame.minX, Self.screen.maxX - wins[n]!.frame.width) } }
        for n in windows(of: pid).reversed() { drops(n); lift(n) }
        if front != pid { toStrip(pid) }
        note(.shown, pid, nil)
        after(0.005) { [self] in onUnhide?() }
    }
    var onUnhide: (() -> Void)? // (as the workspace says so)
    // (NSRunningApplication's word: never of one with no Dock icon.)
    func isHidden(pid: pid_t) -> Bool? { apps[pid].map { $0.policy == .regular && hidden.contains(pid) } }
    var hideTakes = 0.0 // (longer than usual: a busy one)
    func hide(pid: pid_t) { calls.append("hide \(pid)"); after(max(0, silence(pid)) + hideTakes + 0.012 + Double(pid % 4) * 0.009) { [self] in hides(pid) } }
    func unhide(pid: pid_t) -> Bool {
        calls.append("show \(pid)")
        after(max(0, silence(pid)) + 0.04) { [self] in comesOut(pid) }
        return apps[pid] != nil
    }
    func setHidden(_ hidden: Bool, for app: HostApp) async -> Bool { await shared.setHidden(hidden, for: app) }

    // ---- where they are ----

    // macOS lets no window's top go above the menu bar's band. A size is the app's to take: its own limits, and cut at the
    // display's edges (at the Dock's strip while it keeps one: `dock`) from where the window is.
    var dock: CGFloat = 0
    // (`lifted`: its app takes it as pulled, PageLift: as high as asked, unless `flat` has its app; down at the band again as it's
    // brought forward or shown, or put anywhere without that.)
    var flat: Set<String> = [] // apps this does nothing with (for now: too busy to hear it)
    fileprivate(set) var lifted: Set<Int> = []
    fileprivate func puts(_ n: Int, at p: CGPoint, lifted up: Bool = false) {
        guard !unmovable.contains(n) else { return }
        guard let w = wins[n] else { return }
        let free = up && !flat.contains(apps[w.pid]?.bundle ?? "")
        if free { lifted.insert(n) } else { lifted.remove(n) }
        let to = CGPoint(x: p.x, y: w.layer == 0 && w.pid != Self.own && !free ? max(p.y, Self.bar) : p.y)
        guard to != w.frame.origin else { return }
        wins[n]?.frame.origin = to
        for (child, its) in attachments where its.to == n { if let was = wins[child]?.frame { wins[child]?.frame = was.offsetBy(dx: to.x - w.frame.minX, dy: to.y - w.frame.minY) } }
        note(.moved, w.pid, n)
    }
    // Apps that answer first and take their new size that much later (HostsMachine, a SwiftUI one).
    var sizesLate: [String: Double] = [:]
    fileprivate func sizes(_ n: Int, to s: CGSize, late: Bool = false) {
        if !late, let w = wins[n], let by = apps[w.pid].flatMap({ sizesLate[$0.bundle] }) { return after(by) { [self] in sizes(n, to: s, late: true) } }
        guard let w = wins[n], case let to = takes(n, s, at: w.frame.origin), to != w.frame.size else { return }
        wins[n]?.frame.size = to
        note(.resized, w.pid, n)
    }
    // The size its window has once `s` is asked of it there.
    func takes(_ n: Int, _ s: CGSize, at p: CGPoint) -> CGSize {
        guard let w = wins[n], w.resizable else { return wins[n]?.frame.size ?? .zero }
        let there = otherScreens.first { $0.all.contains(p) }?.all
        var to = CGSize(width: min(s.width, (there ?? Self.screen).maxX - p.x), height: min(s.height, there.map { $0.maxY - p.y } ?? Self.screen.maxY - dock - p.y))
        if let shape = apps[w.pid].flatMap({ aspect[$0.bundle] }) { to = to.width / to.height > shape ? CGSize(width: (to.height * shape).rounded(), height: to.height) : CGSize(width: to.width, height: (to.width / shape).rounded()) }
        if let most = w.maxSize { to = CGSize(width: min(to.width, most.width), height: min(to.height, most.height)) }
        if let least = w.minSize { to = CGSize(width: max(to.width, least.width), height: max(to.height, least.height)) }
        return to
    }
    // By itself, or the person: as said, no limit asked.
    func moves(_ n: Int, to frame: CGRect) {
        guard let w = wins[n] else { return }
        wins[n]?.frame = frame
        if frame.origin != w.frame.origin { note(.moved, w.pid, n) }
        if frame.size != w.frame.size { note(.resized, w.pid, n) }
    }
    func minimizes(_ n: Int) {
        guard let w = wins[n], !w.minimized else { return }
        wins[n]?.minimized = true
        note(.miniaturized, w.pid, n)
        if focused[w.pid] == n { focused[w.pid] = policy(pid: w.pid) == .regular ? windows(of: w.pid).first(where: inView) : nil }
    }
    fileprivate func restores(_ n: Int) {
        guard let w = wins[n], w.minimized else { return }
        wins[n]?.minimized = false
        lift(n)
        becomesMain(n)
        note(.deminiaturized, w.pid, n)
    }
    func screens() -> [HostScreen] { [HostScreen(all: Self.screen, free: CGRect(x: 0, y: Self.bar, width: Self.screen.width, height: Self.screen.height - Self.bar - dock), bar: Self.bar)] + otherScreens }
    var otherScreens: [HostScreen] = []
    var spansDisplays = false

    // ---- Spaces ----

    // The display's: the person's Desktop, Margin's own (shown at first), and each full screen as it's made. `elsewhere`: shown
    // on other displays. An app assigned to one opens its windows there.
    var current = marginSpace { didSet { if current != oldValue { after(0.01) { [self] in onSpace?() } } } }
    var onSpace: (() -> Void)? // (as the shell hears of another one shown)
    var elsewhere: Set<UInt64> = []
    var spaceTypes: [UInt64: Int] = [desktop: 0, marginSpace: 0] // 0 a Desktop, 4 a full screen
    // Margin's Desktops, by number, and the base of its window on each (its first one's there from the start; the others have no panel here).
    private(set) var marginDesks: [Int: UInt64] = [0: marginSpace], marginBases: [Int: Int] = [0: marginWindow]
    @discardableResult func marginDesk(_ n: Int, base: Int) -> UInt64 {
        let space = Self.marginSpace + UInt64(n)
        (spaceTypes[space], marginDesks[n], marginBases[n]) = (0, space, base)
        return space
    }
    func anotherMargin(_ n: Int) {
        let base = 10 + n, space = marginDesk(n, base: base)
        var w = wins[Self.marginWindow]!
        w.spaces = [space]
        wins[base] = w
    }
    // Its window closed, or its Desktop taken away in Mission Control (`window` left, on the one beside): macOS puts what lies there on the one before.
    func marginGoes(_ n: Int, window: Bool = false) {
        guard let space = marginDesks.removeValue(forKey: n) else { return }
        spaceTypes[space] = nil
        if !window, let base = marginBases.removeValue(forKey: n) { wins[base] = nil }
        let before = spaceTypes[space - 1] == nil ? Self.desktop : space - 1 // (its first one's is the person's)
        for (k, w) in wins where w.spaces == [space] { wins[k]?.spaces = [before] }
        for (p, at) in assigned where at == space { assigned[p] = nil }
        if current == space { current = before }
    }
    private(set) var assigned: [pid_t: UInt64] = [:]
    private var nextSpace: UInt64 = 1000
    func spaces(window: Int) -> [UInt64]? { wins[window]?.spaces }
    func spaceType(_ space: UInt64) -> Int? { spaceTypes[space] }
    func spaceExists(_ space: UInt64) -> Bool? { spaceTypes[space] != nil }
    func currentSpace(onDisplayOf space: UInt64) -> UInt64? { elsewhere.contains(space) ? space : spaceTypes[space] == nil ? nil : current }
    func assign(_ app: HostApp, to space: UInt64) -> Bool {
        calls.append("assign \(app.pid) \(space)")
        guard !fail.contains("assign"), app.identifies(self.app(pid: app.pid)), space == 0 || spaceTypes[space] != nil else { return false }
        assigned[app.pid] = space == 0 ? nil : space
        if space != 0 { for n in windows(of: app.pid) where wins[n]?.fullScreen == false { wins[n]?.spaces = [space] } }
        return true
    }
    // A full screen of its own made, or left for the Desktop shown: macOS takes ~0.5 s for its slide (`fullScreenTakes`), to
    // one that's in view alone (`slides`: false for one the Dock makes for a window restored as its app starts).
    var fullScreenTakes = 0.5
    @discardableResult func applyFullScreen(pid: pid_t, window: Int, _ on: Bool, slides: Bool = true) -> Bool {
        guard let w = wins[window], w.pid == pid, w.canFullScreen || !on else { return false }
        guard w.fullScreen != on, on || questions[pid]?.over != window else { return true } // (a sheet on it: macOS says yes, and it stays)
        let was = w.spaces.first ?? Self.desktop, seen = slides && inView(window)
        wins[window]?.fullScreen = on
        if on {
            nextSpace += 1
            spaceTypes[nextSpace] = 4
            before[window] = (was, w.frame)
            for n in [window] + attachments.filter({ $0.value.to == window }).keys { wins[n]?.spaces = [nextSpace] }
            wins[window]?.frame = Self.screen
            if seen { current = nextSpace; front = pid }
        } else {
            spaceTypes[was] = nil
            let back = before.removeValue(forKey: window) ?? (Self.desktop, Self.defaultFrame)
            wins[window]?.spaces = [assigned[pid] ?? back.0]
            wins[window]?.frame = back.1
            if current == was { current = assigned[pid] ?? back.0 }
        }
        return true
    }
    private var before: [Int: (UInt64, CGRect)] = [:]

    // ---- the person ----

    // ⌘-Tab. And a click on its Dock icon, or an open from Spotlight (`openFromOutside`): LaunchServices says so of a running
    // app (its code 659), and that it has a Dock icon from then on (561), if it was started with none (2026-11-15).
    var typing = false
    func personTabs(to pid: pid_t) { comesFront(pid) }
    // (By its Dock icon: its windows on top up to 50 ms after it's the front app.)
    func personPicksInDock(_ pid: pid_t) { comesFront(pid, windows: false); after(0.045) { [self] in comesFront(pid) } }
    func openFromOutside(_ pid: pid_t) {
        listeners[pid]?(659)
        apps[pid]?.policy = .regular
        listeners[pid]?(561)
        comesFront(pid)
    }
    // A press in one of its windows: that one alone comes in front, with the keys.
    func personClicks(_ n: Int, at p: CGPoint? = nil) {
        guard let w = wins[n] else { return }
        (pointerAt, clickedAt) = (p ?? CGPoint(x: w.frame.midX, y: w.frame.midY), clock)
        front = w.pid
        if n != Self.marginPanel { lift(n) }
        becomesMain(n)
        onPress?(n)
    }
    var onPress: ((Int) -> Void)? // (as Margin's own watch of presses hears of one)
    func personHides(_ pid: pid_t) { hides(pid) } // ⌘H, its own menu, its Dock icon's
    func personQuits(_ pid: pid_t) { quitNow(pid) } // ⌘Q in it, or it crashed
    func personCloses(_ n: Int) { // its red button, ⌘W
        if let w = wins[n] { (pointerAt, clickedAt) = (CGPoint(x: w.frame.minX + 16, y: w.frame.minY + 16), clock) }
        presses(n)
    }
    func personMinimizes(_ n: Int) {
        if let w = wins[n] { (pointerAt, clickedAt) = (CGPoint(x: w.frame.minX + 39, y: w.frame.minY + 16), clock) }
        minimizes(n)
    }
    // To another Desktop or full screen: the app whose window is in front there is the front one, that window with the keys
    // unless another of its app's in view has them.
    func personSwipes(to space: UInt64) {
        current = space
        guard let n = order().first(where: { wins[$0]?.pid != Self.own || level($0) == 0 }), let pid = wins[n]?.pid else { return }
        front = pid
        // (That app's main one on top of its others, measured 2026-12-24.)
        if pid != Self.own, let m = main[pid], m != n, inView(m), level(m) == level(n) { lift(m) }
        if pid != Self.own, focused[pid].map(inView) != true { becomesMain(n) }
    }
    var pointerAt: CGPoint?, clickedAt: Double?, commandLetGo: Double?, buttonsDown = false, held: [String] = [], away = false, trusted = true
    func pointer() -> CGPoint? { pointerAt }
    func clicked(within seconds: Double) -> CGPoint? { clickedAt.map { clock - $0 < seconds } == true ? pointerAt : nil }
    private var commandHeard: (@MainActor (Bool) -> Void)?
    func hearsCommand(_ then: @escaping @MainActor (Bool) -> Void) { commandHeard = then }
    func command(_ down: Bool) { held = down ? ["command"] : []; if !down { commandLetGo = clock }; commandHeard?(down) }
    func commandKey(within seconds: Double) -> Bool { held.contains("command") || commandLetGo.map { clock - $0 < seconds } == true }
    func heldModifierKeys() -> [String] { held }
    func screenAway() -> Bool { away }

    // What a red button does, by its app.
    fileprivate func presses(_ n: Int) {
        guard let pid = wins[n]?.pid, let bundle = apps[pid]?.bundle, questions[pid] == nil else { return }
        if asksAtClose.contains(bundle) { asks(pid, over: asksByAlert.contains(bundle) ? nil : n) } else { closeWindow(n); if hidesOnClose.contains(bundle) { hides(pid) } }
    }

    // ---- Safari ----

    // Every window of Safari's opens with its toolbar, one started with them hidden (`-NSToolbar Configuration…`) too: that
    // Safari's go, for good, as they're made again (`rebuildSafariToolbars`: View › Tab Layout pressed to another layout and
    // back, answered 0.12 s after, its windows' toolbars gone `rebuildTakes` after it was asked). The page is 84 pt under its
    // window's top with one and 32 without. `keepToolbars`: so many of the next presses leave them (a window's own back later:
    // `toolbars.insert`). A new window's page can be read, and take the keys, `pageAfter` its window.
    private(set) var bare: Set<pid_t> = []
    var toolbars: Set<Int> = [], keepToolbars = 0, pageAfter = 0.1, rebuildTakes = 0.35
    var pageFocused: [Int] = []
    var tabRows: Set<Int> = [] // a row of tabs under it, its window having more than one
    func pageTop(_ n: Int) -> CGFloat { (toolbars.contains(n) ? 84 : 32) + (tabRows.contains(n) ? 38 : 0) }
    fileprivate func pageThere(_ n: Int) -> Bool { wins[n] != nil && clock - (born[n] ?? 0) >= pageAfter }
    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        calls.append("rebuild \(pid)")
        guard apps[pid] != nil, !fail.contains("rebuild") else { return (false, "refused") }
        let its = windows(of: pid), busy = max(0, silence(pid))
        if keepToolbars > 0 { keepToolbars -= 1 } else if bare.contains(pid) { after(busy + rebuildTakes) { [self] in toolbars.subtract(its) } }
        await sleep(busy + min(0.12, rebuildTakes))
        return (true, "made again")
    }

    // The other layout, every window of its with its toolbar, and the person's back. (`noLent`: started with that one's
    // hidden too.)
    var noLent = false
    var panelPages: [Int: CGRect] = [:] // an extension's panel: where its page is in it
    var warned: Set<Int> = [] // Safari's own warning over the page of these
    func showSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        calls.append("toolbars in")
        guard apps[pid] != nil, !fail.contains("rebuild") else { return (false, "refused") }
        after(0.06) { [self] in if !noLent { toolbars.formUnion(windows(of: pid)) } }
        await sleep(0.01)
        return (true, "the other")
    }
    func hideSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        calls.append("toolbars out")
        guard apps[pid] != nil else { return (false, "gone") }
        after(0.05) { [self] in toolbars.subtract(windows(of: pid)) }
        await sleep(0.01)
        return (true, "the person's")
    }

    // ---- Stage Manager ----

    // On, it has one app with a Dock icon on its stage at a time: as one comes in front the others lie in its strip, drawn
    // small there, and so does one that opens a window or comes out of hiding behind. Not one that's hidden, nor one on every
    // Desktop (`everywhere`, StageStay's), which takes no other off as it comes in front. One taken off that goes to the strip;
    // the front one takes the stage from the app that has it instead, or keeps it with nobody else there. (Two on every one and
    // the stage nobody's: both go. All measured, 2026-12-24.) One with no Dock icon has no stage, and Margin's own windows are
    // on every one.
    var stageManager = false, marksStages = true
    var strip: Set<pid_t> = []
    var everywhere: Set<pid_t> = [] {
        didSet {
            for p in everywhere.subtracting(oldValue) { strip.remove(p); for n in windows(of: p) { wins[n]?.spaces = desktops } }
            let onStage = apps.keys.filter { staged($0) && !strip.contains($0) && windows(of: $0).contains(where: inView) }
            let has = onStage.first { !oldValue.contains($0) }
            if let front, let has, has != front, oldValue.contains(front), !everywhere.contains(front), !hidden.contains(front) { toStrip(has) }
            for p in oldValue.subtracting(everywhere) where apps[p] != nil {
                assigned[p] = wins[Self.marginWindow]?.spaces.first
                for n in windows(of: p) { wins[n]?.spaces = [assigned[p] ?? Self.desktop] }
                if !hidden.contains(p), p != front || has == nil && onStage.contains(where: { $0 != p }) { toStrip(p) }
            }
        }
    }
    private var desktops: [UInt64] { spaceTypes.filter { $0.value == 0 }.keys.sorted() }
    private func staged(_ pid: pid_t) -> Bool { stageManager && pid != Self.own && policy(pid: pid) == .regular }
    private func toStrip(_ pid: pid_t) { if staged(pid), !everywhere.contains(pid) { strip.insert(pid) } }

    // ---- the screen held still, outside opens ----

    var freezes = 0, reveals = 0, frozen = false
    var onFreeze: (() -> Void)?, onReveal: (() -> Void)?
    func freeze() -> Bool {
        calls.append("freeze")
        guard !fail.contains("freeze") else { return false }
        onFreeze?()
        (freezes, frozen) = (freezes + 1, true)
        after(1.7) { [self, freezes] in if freezes == self.freezes { frozen = false } } // (let go by itself then)
        return true
    }
    func reveal() { calls.append("reveal"); onReveal?(); (reveals, frozen) = (reveals + 1, false) }
    var freezeLive: Bool { frozen }
    private(set) var listeners: [pid_t: (Int32) -> Void] = [:]
    func watchOpens(pid: pid_t, _ heard: @escaping (Int32) -> Void) -> Bool { listeners[pid] = heard; return true }
    func stopWatchingOpens(pid: pid_t) { listeners[pid] = nil }

    // ---- what happens to an app's windows, told by its Accessibility a few ms after ----

    private(set) var watched: [pid_t: (HostAXNote, Int?) -> Void] = [:]
    func watch(pid: pid_t, _ heard: @escaping (HostAXNote, Int?) -> Void) -> Bool { watched[pid] = heard; return apps[pid] != nil }
    func unwatch(pid: pid_t) { watched[pid] = nil }
    func note(_ what: HostAXNote, _ pid: pid_t, _ n: Int?) { if watched[pid] != nil { after(max(0, silence(pid)) + 0.004) { [self] in watched[pid]?(what, n) } } }

    // ---- Accessibility ----

    var raiseTakes = 0.02 // (14 to 30 ms)
    var rises = true // one brought forward goes back up where it was (`forward`)
    var raiseDeaf = -1.0 // till when macOS raises nothing asked for
    var buttons: [Int: [CGRect]] = [:] // a window's three, where they aren't AppKit's own ([]: it has none)
    func accessibility() -> HostAX { FakeHostAX(Line(self)) }
    private var shared: FakeHostAX { FakeHostAX(Line(self)) } // (what's asked of the system itself, on no app's queue)

    // One HostAX's queue: what's asked through it is done one after the other, as it was asked. An app that hangs answers none
    // of it: given up after `limit` seconds, and done by the app all the same once it goes on.
    final class Line {
        let world: FakeHostWorld
        private var known: Set<Int> = [] // windows it has found: read from then on wherever they are
        private var quick: [pid_t: Double] = [:] // apps coming up, their reads waited for no longer than 0.2 s till then
        private var jobs: [() async -> Void] = [], busy = false
        init(_ world: FakeHostWorld) { self.world = world }
        func queue<T>(_ job: @escaping () async -> T) async -> T {
            await withCheckedContinuation { c in
                jobs.append { c.resume(returning: await job()) }
                go()
            }
        }
        func add(_ job: @escaping () async -> Void) { jobs.append(job); go() }
        private func go() {
            guard !busy else { return }
            busy = true
            Task { while !jobs.isEmpty { await jobs.removeFirst()() }; busy = false }
        }
        func answer<T>(_ pid: pid_t, limit: Double = Double(HostAX.answers), takes: Double = 0.001, fails: T, _ does: @escaping @MainActor (FakeHostWorld) -> T) async -> T {
            if world.fail.contains("ax") { return fails }
            let silence = world.silence(pid)
            if silence > limit { world.after(silence + takes) { [world] in _ = does(world) }; await world.sleep(limit); return fails }
            await world.sleep(max(0, silence) + takes)
            return does(world)
        }
        func ask<T>(_ pid: pid_t, limit: Double? = nil, takes: Double = 0.001, fails: T, _ does: @escaping @MainActor (FakeHostWorld) -> T) async -> T {
            await queue { [self] in await answer(pid, limit: limit ?? ((quick[pid] ?? 0) > world.clock ? 0.2 : 1), takes: takes, fails: fails, does) }
        }

        func launching(_ pid: pid_t, _ seconds: Double) { quick[pid] = seconds > 0 ? world.clock + seconds : nil }
        func forget(_ pid: pid_t) { known = known.filter { world.wins[$0]?.pid != pid } }
        // An app lists its windows on the Space shown, never while it's hidden; the ones in the Dock too.
        private func lists(_ n: Int) -> Bool {
            guard let w = world.wins[n], !w.out, world.attachments[n] == nil, world.clock - (world.born[n] ?? 0) >= (world.apps[w.pid].flatMap { world.listedAfter[$0.bundle] } ?? 0) else { return false }
            return world.inView(n) || w.minimized
        }
        // Its element: found before, among those, or its main or focused window (told wherever they are).
        func finds(_ pid: pid_t, _ n: Int) -> Bool {
            guard let w = world.wins[n], w.pid == pid, !w.out, known.contains(n) || lists(n) || world.main[pid] == n || world.focused[pid] == n else { return false }
            known.insert(n)
            return true
        }
        private func describe(_ n: Int, loose: Bool) -> HostWindow? {
            guard let w = world.wins[n], loose || w.axRole == nil || w.canFullScreen else { return nil }
            return HostWindow(number: n, fullScreen: w.fullScreen, canFullScreen: w.canFullScreen, resizable: w.resizable, zoomable: w.axRole == nil, minimized: w.minimized,
                              role: loose ? w.axRole ?? "AXWindow/AXStandardWindow" : nil, modal: loose && world.questions[w.pid]?.window == n)
        }
        func windows(_ pid: pid_t) async -> [HostWindow]? {
            await ask(pid, fails: nil) { [self] w in
                guard w.processRuns(pid: pid) else { return nil }
                known.formUnion(w.windows(of: pid).filter(lists))
                return known.filter { w.wins[$0]?.pid == pid && w.wins[$0]?.out == false }.sorted().compactMap { describe($0, loose: false) }
            }
        }
        func window(_ pid: pid_t, _ n: Int) async -> HostWindow? {
            await ask(pid, fails: nil) { [self] w in lists(n) || w.main[pid] == n || w.focused[pid] == n ? finds(pid, n) ? describe(n, loose: true) : nil : nil }
        }
        func refresh(_ pid: pid_t, _ n: Int) async -> Bool { await window(pid, n) != nil }
        func raise(_ pid: pid_t, _ n: Int, _ allowed: @escaping () -> Bool, _ then: (() -> Void)?) async -> Bool {
            let late = world.clock + 1.5
            return await queue { [self] in
                guard world.clock < late, finds(pid, n), allowed() else { return false }
                return await forward(n) {
                    let raised: Bool? = await answer(pid, takes: world.raiseTakes, fails: nil) { $0.raises(n) }
                    if raised == true { then?() }
                    guard let raised, allowed() else { return false }
                    await answer(pid, takes: 0.002, fails: ()) { $0.makesMain(n) }
                    return raised
                }
            }
        }
        func makeMain(_ pid: pid_t, _ n: Int) async { await queue { [self] in await forward(n) { await answer(pid, takes: 0.002, fails: ()) { $0.makesMain(n) } } } }
        // As HostAX `forward`: one whose title bar is past the band's edge is down as it's brought forward, and up again a frame or
        // two later, the engine told of both.
        weak var ax: HostAX?
        private func forward<T>(_ n: Int, _ does: () async -> T) async -> T {
            guard world.lifted.contains(n), let was = world.wins[n]?.frame.origin else { return await does() }
            ax?.rises?(n, true)
            let its = await does()
            await world.sleep(0.02)
            if world.rises { world.puts(n, at: was, lifted: true) }
            ax?.rises?(n, false)
            return its
        }
        func raiseNow(_ pid: pid_t, _ n: Int, _ allowed: @escaping () -> Bool) {
            add { [self] in if allowed(), finds(pid, n) { _ = await forward(n) { await answer(pid, takes: world.raiseTakes, fails: false) { $0.raises(n) } } } }
        }
        func frontmost(_ pid: pid_t, _ allowed: @escaping () -> Bool) async -> Bool {
            await queue { [self] in allowed() ? await answer(pid, takes: pid == FakeHostWorld.own ? 0.002 : 0.015, fails: false) { w in w.calls.append("frontmost \(pid)"); w.comesFront(pid); w.along(pid); return w.processRuns(pid: pid) } : false }
        }
        // As HostAX has it (`FrameTarget`): its place, then its size and its place again; one that grows to the left sized
        // first, moved, and sized again. `placed`: as soon as its place is asked for.
        func setFrame(_ pid: pid_t, _ n: Int, _ f: CGRect, size: Bool, from: CGRect?, lifted: Bool, _ placed: (() -> Void)?) async -> AXError {
            guard finds(pid, n) else { return .invalidUIElement }
            var said = false
            func step(_ takes: Double, _ does: @escaping (FakeHostWorld) -> Void) async -> AXError {
                await answer(pid, takes: takes, fails: .cannotComplete) { w in
                    if !said { said = true; w.calls.append("frame \(n) \(Int(f.minX)),\(Int(f.minY)) \(Int(f.width))×\(Int(f.height))") }
                    guard w.wins[n] != nil else { return .invalidUIElement }
                    guard !w.fail.contains("frame") else { return .failure }
                    does(w)
                    return .success
                }
            }
            let at: (FakeHostWorld) -> Void = { $0.puts(n, at: f.origin, lifted: lifted) }, sizes: (FakeHostWorld) -> Void = { $0.sizes(n, to: f.size) }
            let takes = world.apps[pid].flatMap { world.sizeTakes[$0.bundle] } ?? 0.004, grows = size && from.map { $0.width < f.width - 0.5 && $0.minX > f.minX } == true
            var first = AXError.success
            if from?.origin != f.origin, !grows { first = await step(0.003, at); if first == .cannotComplete { return first } }
            if !grows { placed?() }
            if size, from?.size != f.size {
                let e = world.wins[n]?.resizable == false ? .attributeUnsupported : await step(takes, sizes), p = await step(0.001, at)
                if first == .success { first = e == .success ? p : e }
            }
            if grows { placed?(); _ = await step(0.001, sizes) }
            return first
        }
        func setHidden(_ hidden: Bool, _ app: HostApp) async -> Bool {
            guard app.pid > 1, app.identifies(world.app(pid: app.pid)) else { return false }
            return await ask(app.pid, limit: 0.35, takes: hidden ? 0.012 : 0.04, fails: false) { w in
                w.calls.append("\(hidden ? "hide" : "show") \(app.pid)")
                if hidden { w.hides(app.pid) } else { w.comesOut(app.pid) }
                return true
            }
        }
        // On no app's queue: 40 to 150 ms, by the ones that come out of hiding.
        func inPlace(_ now: [pid_t], _ front: pid_t, _ out: [pid_t]) async -> Bool {
            func list(_ its: [pid_t]) -> String { its.sorted().map(String.init).joined(separator: ",") }
            world.calls.append("in place \(list(now)) front \(front) out \(list(out))")
            func shows(_ p: pid_t) async -> Bool { await answer(p, limit: 0.6, takes: world.hidden.contains(p) ? 0.04 : 0.002, fails: false) { $0.comesOut(p); return true } }
            for p in now where p != front { _ = await shows(p) }
            guard await shows(front) else { return false }
            let ok = await answer(front, limit: 0.6, takes: 0.015, fails: false) { $0.comesFront(front); return $0.processRuns(pid: front) }
            for p in out { _ = await answer(p, limit: 0.2, takes: 0.012, fails: false) { $0.hides(p); return true } }
            let t0 = world.clock
            var steady = 0
            while steady < 3, world.clock - t0 < 0.35 {
                steady = world.front == front ? steady + 1 : 0
                if steady == 0 { _ = await answer(front, limit: 0.6, takes: 0.015, fails: false) { $0.comesFront(front); return true } }
                await world.sleep(steady > 0 ? 0.006 : 0.02)
            }
            return ok
        }
        func close(_ pid: pid_t, _ n: Int) async -> AXError {
            await ask(pid, takes: 0.01, fails: .noValue) { [self] w in
                guard finds(pid, n), w.buttons[n]?.isEmpty != true, w.questions[pid] == nil else { return .noValue }
                w.calls.append("close \(n)")
                if w.fail.contains("close") { return .cannotComplete }
                w.after(0.03) { w.presses(n) }
                return .success
            }
        }
        // A sheet on that window; or an alert of its app's, whichever window it's asked of.
        func asking(_ pid: pid_t, _ n: Int) async -> Bool? {
            await ask(pid, limit: 0.25, fails: nil) { w in w.apps[pid] == nil ? nil : w.questions[pid].map { $0.over == nil || n != 0 } ?? false }
        }
        func questions(_ pid: pid_t) async -> [CGRect]? {
            await ask(pid, limit: 0.25, fails: nil) { w in w.apps[pid] == nil ? nil : w.questions[pid].flatMap { w.wins[$0.window].map { [$0.frame] } } ?? [] }
        }
        func titleButtons(_ pid: pid_t, _ n: Int) async -> [CGRect]? {
            await ask(pid, fails: nil) { [self] w in finds(pid, n) ? w.buttons[n] ?? [9, 32, 55].map { CGRect(x: $0, y: 9, width: 14, height: 14) } : nil }
        }
        func safariHead(_ pid: pid_t, _ n: Int) async -> (toolbar: Bool, page: CGFloat?)? {
            await ask(pid, takes: 0.004, fails: nil) { [self] w in finds(pid, n) ? (w.toolbars.contains(n), w.pageThere(n) ? w.pageTop(n) : nil) : nil }
        }
        func focusPage(_ pid: pid_t, _ n: Int) async -> Bool {
            await ask(pid, takes: 0.004, fails: false) { [self] w in
                guard finds(pid, n), w.pageThere(n) else { return false }
                w.calls.append("focus page \(n)")
                w.pageFocused.append(n)
                w.becomesMain(n)
                return true
            }
        }
        func setFullScreen(_ pid: pid_t, _ n: Int, _ on: Bool) async -> Bool {
            await ask(pid, takes: 0.01, fails: false) { [self] w in
                guard finds(pid, n), w.wins[n]?.canFullScreen == true else { return false }
                w.calls.append("fullScreen \(on) \(n)")
                w.after(w.fullScreenTakes) { w.applyFullScreen(pid: pid, window: n, on) }
                return true
            }
        }
        func restore(_ pid: pid_t, _ n: Int) async -> Bool {
            await ask(pid, takes: 0.01, fails: false) { [self] w in
                guard finds(pid, n) else { return false }
                w.calls.append("restore \(n)")
                w.restores(n)
                return true
            }
        }
    }
}

// One app's Accessibility (the engine asks for one with `accessibility()`), played by the world: see `FakeHostWorld.Line`.
nonisolated final class FakeHostAX: HostAX, @unchecked Sendable {
    let line: FakeHostWorld.Line
    init(_ line: FakeHostWorld.Line) { self.line = line; super.init(); MainActor.assumeIsolated { line.ax = self } }
    override func launching(pid: pid_t, for seconds: Double) { MainActor.assumeIsolated { line.launching(pid, seconds) } }
    override func forget(pid: pid_t) { MainActor.assumeIsolated { line.forget(pid) } }
    override func window(pid: pid_t, number: Int) async -> HostWindow? { await line.window(pid, number) }
    override func windows(pid: pid_t) async -> [HostWindow]? { await line.windows(pid) }
    override func focusPage(pid: pid_t, window: Int) async -> Bool { await line.focusPage(pid, window) }
    override func panelPage(pid: pid_t, window: Int) async -> CGRect? { await line.ask(pid, fails: nil) { $0.panelPages[window] } }
    override func safariWarns(pid: pid_t, window: Int) async -> Bool { await line.ask(pid, fails: false) { $0.warned.contains(window) } }
    override func safariHead(pid: pid_t, window: Int) async -> (toolbar: Bool, page: CGFloat?)? { await line.safariHead(pid, window) }
    override func setFullScreen(pid: pid_t, window: Int, _ on: Bool) async -> Bool { await line.setFullScreen(pid, window, on) }
    override func isFullScreen(pid: pid_t, window: Int) async -> Bool? { await line.ask(pid, fails: nil) { w in w.wins[window].flatMap { $0.pid == pid ? $0.fullScreen : nil } } }
    override func mainWindow(pid: pid_t) async -> Int? { await line.ask(pid, fails: nil) { $0.main[pid] } }
    override func focusedWindow(pid: pid_t) async -> Int? { await line.ask(pid, fails: nil) { $0.focused[pid] } }
    override func titleButtons(pid: pid_t, window: Int) async -> [CGRect]? { await line.titleButtons(pid, window) }
    override func setFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool, live: Bool = false, from: CGRect? = nil, lift: PageLift? = nil, placed: (@Sendable () -> Void)? = nil) async -> AXError {
        guard frame.width.isFinite, frame.height.isFinite, frame.minX.isFinite, frame.minY.isFinite else { return .cannotComplete }
        // (A drag's: on no queue, its newest never behind what else is asked.)
        if live { return await line.setFrame(pid, window, frame, size: size, from: from, lifted: lift != nil, placed) }
        return await line.queue { [line] in await line.setFrame(pid, window, frame, size: size, from: nil, lifted: lift != nil, placed) }
    }
    override func refresh(pid: pid_t, window: Int) async -> Bool { await line.refresh(pid, window) }
    override func frontmost(pid: pid_t, allowed: @escaping @Sendable () -> Bool) async -> Bool { await line.frontmost(pid, allowed) }
    override func raiseNow(pid: pid_t, window: Int, allowed: @escaping @Sendable () -> Bool) { MainActor.assumeIsolated { line.raiseNow(pid, window, allowed) } }
    override func raise(pid: pid_t, window: Int, allowed: @escaping @Sendable () -> Bool, then: (@Sendable () -> Void)? = nil) async -> Bool { await line.raise(pid, window, allowed, then) }
    override func makeMain(pid: pid_t, window: Int) async { await line.makeMain(pid, window) }
    override func setHidden(_ hidden: Bool, for launch: HostApp) async -> Bool { await line.setHidden(hidden, launch) }
    override func inPlace(_ now: [pid_t], front: pid_t, out: [pid_t]) async -> Bool { await line.inPlace(now, front, out) }
    override func close(pid: pid_t, window: Int) async -> AXError { await line.close(pid, window) }
    override func asking(pid: pid_t, window: Int) async -> Bool? { await line.asking(pid, window) }
    override func questions(pid: pid_t) async -> [CGRect]? { await line.questions(pid) }
    override func restore(pid: pid_t, window: Int) async -> Bool { await line.restore(pid, window) }
}

// Margin's extension in Safari's profiles as the engine asks it (HostedSession's newWindow, closeWindow): it opens a page's
// window and closes it, by ids of its own.
final class FakeSafariCopy {
    let world: FakeHostWorld
    let pid: () -> pid_t? // its browser's process, nil while there's none (Safari's, unless it's given another's)
    var asked: [String?] = [] // the profile of each window asked for
    var roles: [SafariRole] = [] // ...and what for
    var closed: [Int] = []
    var windowOf: [Int: Int] = [:] // its id → the window server's number
    var nextId = 7914
    var linked = true, linksAfter = 0.3 // no word from it ever; or so long after its Safari's process is there (its first window is by then)
    var takes = 0.25 // from the ask to its window
    var makesWindow = true, closes = true // Safari makes the one it's asked for, and closes one when asked
    var bounds: CGRect? = CGRect(x: 120, y: 120, width: 800, height: 600) // as its `windows` list has a new one
    var windowFrame: CGRect? // where Safari opens it (none: at `bounds`)
    var opensIn: UInt64? // the Space it opens on (none: where Safari's open)
    init(_ world: FakeHostWorld, pid: (() -> pid_t?)? = nil) {
        self.world = world
        self.pid = pid ?? { [weak world] in world.flatMap { $0.pid(FakeHostWorld.safari) }.flatMap { $0 == 0 ? nil : $0 } }
    }
    func wire(_ e: HostEngine) {
        e.requestSafariWindow = { [weak self] p in await self?.request(p) }
        e.requestRoleWindow = { [weak self] p, role in await self?.request(p, role) }
        e.closeSafariWindow = { [weak self] _, id in await self?.close(id) == true }
        e.safariCopyWindows = { [weak self] _ in self.flatMap { s in s.linked ? s.windowOf.sorted { $0.key < $1.key }.compactMap { id, n in s.world.bounds(window: n).map { (id, $0) } } : nil } }
        e.safariLinked = { [weak self] _, wanted in await self?.links(wanted) == true }
    }
    private func links(_ wanted: () -> Bool) async -> Bool {
        let t0 = world.clock
        func there() -> Bool { linked && pid().map { world.clock - (world.began[$0] ?? 0) >= linksAfter } == true }
        while wanted(), !there(), world.clock - t0 < 20 { await world.sleep(0.02) }
        return there() && wanted()
    }
    func request(_ profile: String?, _ role: SafariRole = .main) async -> HostSafariWindow? {
        asked.append(profile)
        roles.append(role)
        await world.sleep(takes)
        guard let pid = pid() else { return nil }
        let id = nextId
        nextId += 1
        if makesWindow { windowOf[id] = world.newWindow(of: pid, windowFrame ?? bounds, in: opensIn) }
        return HostSafariWindow(id: id, bounds: bounds)
    }
    func close(_ id: Int) async -> Bool {
        closed.append(id)
        world.calls.append("copy close \(id)")
        await world.sleep(0.03)
        guard closes else { return false }
        if let n = windowOf.removeValue(forKey: id) { world.closeWindow(n) }
        return true
    }
    // Whether the window it made for `id` is still open.
    func isOpen(_ id: Int) -> Bool { windowOf[id].map { world.wins[$0] != nil } ?? false }
}

// What Margin's shell does round the engine, as far as the screen and the engine's own steps hang on it (ShellHost's wiring;
// MarginWindowController `stand`, `settle`; MarginWindows `hide`): Margin's base right under what's shown, looked at again until
// it's there; the page's new holes drawn a frame after they're said; all of Margin hidden and back; the front app told on.
final class FakeMargin {
    let world: FakeHostWorld, engine: HostEngine
    private(set) var hidden = false, away = false // `away`: an app that's neither Margin nor held is in front
    var draws = 0.016 // the page's new layout is on the screen so long after it's asked for
    var radius: CGFloat = 0 // the page area's lower corners
    var wentHome = 0 // Mission Control asked for the person's Desktop
    var wantsKeys = false // the keyboard is in a field of Margin's
    var links = true // a browser's copy is linked (the regular look goes on with nothing held then)
    // What the engine said: every event; the window shown and the split's, each time; how often the page's least size changed;
    // the window let in front of Margin; what's seen through it.
    private(set) var events: [HostEvent] = []
    var lifts = false // a page's title bar is to be past the band's edge (PageLift), not covered
    var filled: Set<Int> = [] // the panes drawn over with their app out of view
    var base = FakeHostWorld.marginWindow // its window in use, on the Desktop of its own that the engine is on
    var hosted: [Int?] = [], several: [[HostShownWindow]] = [], minimums = 0, letIn: Int?, through: [CGRect] = []
    private var coming = HostEngine.Coming.no, expected: [Int] = [], settling = 0, backUntil = -1.0, looks = 0
    // `desktop`: on a Desktop of its own (Settings), the person's beside it.
    init(_ world: FakeHostWorld, _ engine: HostEngine, desktop: Bool = true) {
        (self.world, self.engine) = (world, engine)
        if !desktop {
            world.current = FakeHostWorld.desktop
            for n in [FakeHostWorld.marginWindow, FakeHostWorld.marginPanel] { world.wins[n]?.spaces = [FakeHostWorld.desktop] }
        }
        engine.hostedWindow = { [weak self] n in
            guard let self else { return }
            let new = hosted.last ?? nil != n
            hosted.append(n)
            if new { settle() }
        }
        engine.hostedWindows = { [weak self] in self?.several.append($0); self?.stand() }
        engine.coming = { [weak self] in self?.coming = $0; self?.stand() }
        engine.expects = { [weak self] in self?.expected = $0 }
        engine.restack = { [weak self] in self?.settle() }
        engine.others = { [weak self] in self?.letIn = $0; self?.settle() }
        engine.letsThrough = { [weak self] in self?.through = $0 }
        engine.onAppMinimums = { [weak self] in self?.minimums += 1 }
        engine.layoutDrawn = { [weak self, world] in let at = world.clock + (self?.draws ?? 0); return (0, { world.clock >= at }) }
        engine.coverDrawn = { [weak self, world] in await world.sleep(self?.draws ?? 0) }
        engine.pageRadius = { [weak self] in self?.radius ?? 0 }
        engine.clear = { [world] in world.dock == 0 }
        engine.goesToo = { [weak self] in self?.hide() }
        engine.unhides = { [weak self] in if self?.hidden == true { self?.back(active: false) } }
        engine.stays = { [weak self] in if let self, self.world.stageManager, self.world.marksStages, self.world.everywhere != self.engine.marked { self.world.everywhere = self.engine.marked } }
        engine.hasWindow = { [world] in if world.everywhere.contains($0) { world.strip.remove($0) } }
        engine.fills = { [weak self] in self?.filled = $0 }
        engine.ownDesktop = { [world, weak engine] in desktop ? world.marginDesks[engine?.desk ?? 0] ?? 0 : 0 }
        engine.ownDesktops = { [world] in desktop ? world.marginDesks : [:] }
        engine.homeDesktop = { FakeHostWorld.desktop }
        engine.goesHomeWith = { [weak self] in self?.wentHome += 1; self?.world.personSwipes(to: FakeHostWorld.desktop) }
        world.onWillLaunch = { [weak engine] in engine?.outsideStarts($0) }
        world.onFrontApp = { [weak self] in self?.front($0) }
        world.onSpace = { [weak self] in
            guard let self else { return }
            self.engine.onSpace(here: self.world.inView(self.engine.marginWindow == 0 ? self.base : self.engine.marginWindow))
            settle()
        }
        world.onUnhide = { [weak self] in for wait in [0, 0.08, 0.25] { self?.world.after(wait) { if self?.away == false { self?.settle() } } } }
        world.onPress = { [weak self] in self?.engine.windowPressed($0) }
        let before = engine.onEvent
        engine.onEvent = { [weak self] in before?($0); self?.events.append($0); self?.soon() }
        engine.onWake = { [weak self] in self?.soon() }
        engine.stayHere()
    }
    private func front(_ pid: pid_t) {
        let next = pid != FakeHostWorld.own && !engine.pids.contains(pid)
        if next != away { away = next; settle() } else { stand() }
        // (By its Dock icon or ⌘-Tab: what's shown in front again, with its keys unless a field of Margin's wants them.)
        if pid == FakeHostWorld.own, !hidden { settle(); wantsKeys ? engine.raiseShown() : engine.comeBack() }
        engine.frontChanged(pid)
    }
    // The fingers on the trackpad, a swipe to another Desktop begun: SwipeTap's part first, the engine's a moment later.
    func swipeBegins() {
        guard engine.hearsSwipes else { return }
        world.everywhere = []
        world.after(0.003) { [weak self] in self?.engine.swipeBegan() }
    }
    // The shell's regular look (Shell `track`): at once after what an app or the engine did, then as often as the engine says.
    func soon() {
        looks += 1
        let mine = looks
        Task { [weak self, world] in while let next = self?.look(mine) { await world.sleep(next) } }
    }
    private func look(_ mine: Int) -> Double? {
        guard mine == looks else { return nil }
        engine.poll()
        return engine.nextPoll(links: links)
    }
    // Its base put in its place until it has stayed there, and nothing of another app's is over what's shown; 0.6 s at most.
    func settle() {
        settling += 1
        let mine = settling, t0 = world.clock
        var firm = settled() ? 1 : 0
        Task { [weak self, world] in
            while firm < 3, world.clock - t0 < 0.6 {
                await world.sleep(0.008)
                guard let self, mine == settling else { return }
                firm = settled() ? firm + 1 : 0
            }
        }
    }
    private func settled() -> Bool {
        guard stand() else { return false }
        if away || letIn != nil { return true }
        var left = Set(shown)
        for n in world.order() where world.wins[n]?.layer == 0 && !left.isEmpty && left.remove(n) == nil && !engine.seconds.contains(n) { return false }
        return true
    }
    private var shown: [Int] { engine.visible.keys.compactMap { engine.hosts[$0]?.window }.filter(world.inView) }
    // Says whether it was so already.
    @discardableResult private func stand() -> Bool {
        let base = base, list = world.order()
        guard !hidden, let b = list.firstIndex(of: base) else { return true }
        func at(_ n: Int) -> Int? { list.firstIndex(of: n) }
        func under(_ n: Int) -> Bool { if at(n) == b - 1 { return true }; world.puts(base, under: n); return false }
        func over(_ n: Int?) -> Bool { guard let n, let a = at(n), a < b else { return true }; world.puts(base, over: n); return false }
        let held = engine.heldWindows.filter { at($0) != nil }.sorted { at($0)! < at($1)! }
        if case .over(let new) = coming { return over(held.first { !new.contains($0) }) }
        if case .keep(let old) = coming, let last = old.compactMap(at).max() { return under(list[last]) }
        guard var last = shown.compactMap(at).max() else {
            guard !away, let first = held.first(where: { !expected.contains($0) }) else { return true }
            return over(first)
        }
        // (On its way back from hiding: over another app's window that lies over what's shown, till that's raised.)
        if !away, world.clock < backUntil, let other = list[..<last].first(where: { n in world.wins[n].map { $0.layer == 0 && $0.pid != FakeHostWorld.own && !engine.pids.contains($0.pid) } == true }) { return over(other) }
        while last + 1 < list.count, engine.seconds.contains(list[last + 1]) { last += 1 } // (an app's other windows beside a small page)
        return under(list[last])
    }
    // Where a held window rests over a part of the page: an app's 4 pt past it on each side; one that can't be that large in the
    // middle of it, one that can't be that small from its corner. A page's a point past its sides and below it (its corners round:
    // 2 pt, and 8 below, less in a round page area; a card's right over its place), its title bar and the line under that above
    // it. Never above the menu bar.
    func rest(_ h: HostEngine.Host, in pane: CGRect) -> CGRect {
        var f = pane.insetBy(dx: -4, dy: -4)
        let page = h.target.copyWindow != nil
        if page {
            let square = world.corners(window: h.window) == [0, 0, 0, 0], side: CGFloat = h.card ? 0 : square ? 1 : 2, low = h.card ? 0 : square ? 1 : HostEngine.low(radius: radius), top = world.pageTop(h.window) + 1
            f = CGRect(x: pane.minX - side, y: pane.minY - top, width: pane.width + 2 * side, height: pane.height + top + low)
        }
        if f.minY < FakeHostWorld.bar + 1, !(page && lifts && !h.card) { f = CGRect(x: f.minX, y: FakeHostWorld.bar + 1, width: f.width, height: f.maxY - FakeHostWorld.bar - 1) }
        let its = world.takes(h.window, f.size, at: f.origin)
        guard its != f.size else { return f }
        func at(_ low: CGFloat, _ all: CGFloat, _ its: CGFloat) -> CGFloat { page || its > all ? low : (low + (all - its) / 2).rounded() }
        return CGRect(x: at(f.minX, f.width, its.width), y: at(f.minY, f.height, its.height), width: its.width, height: its.height)
    }
    // ⌘H, its menu: what it holds first. Back by its Dock icon, or by itself (`active` false).
    func hide() {
        guard !hidden else { return }
        hidden = true
        Task { [self] in
            await engine.hideAll()
            world.hides(FakeHostWorld.own)
        }
    }
    func back(active: Bool = true) {
        (hidden, backUntil) = (false, world.clock + 0.5)
        if active { world.comesFront(FakeHostWorld.own) } else { world.comesOut(FakeHostWorld.own) }
        settle()
        Task { await engine.showAll() }
    }
}

// The host's private calls, by name (a fake resolver: only lookups, nothing is called).
final class HostFakeResolver: PrivateResolver, @unchecked Sendable {
    var version = "27.2.1"
    var build: String? = "26B131"
    var frameworks = Set(PrivateFramework.allCases)
    var functions = Set(HostCalls.skyFunctions + HostCalls.typeFunctions + HostCalls.launchFunctions + HostCalls.launchKeys + HostCalls.noteFunctions
                        + HostCalls.activeFunctions + HostCalls.processFunctions)
    func open(_ framework: PrivateFramework) -> Bool { frameworks.contains(framework) }
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        guard frameworks.contains(framework), functions.contains(name) else { return nil }
        return UnsafeRawPointer(bitPattern: 0x1000) // never called
    }
}

final class HostBox<T> { var value: T?; var done = false }

// An async call run to its end on the main run loop: the world's clock goes on while it waits and stands still as it ends.
// One that never ends is given up after an hour of the world's time (or a minute of the real one, for a wait that isn't the
// world's), and said: a check then reads the world mid-way.
@discardableResult func hostRun<T>(_ body: @escaping () async -> T) -> T? {
    let box = HostBox<T>(), before = FakeHostWorld.ended, gone = FakeHostWorld.gone, until = Date() + 60
    func over() -> Bool { box.done || FakeHostWorld.gone - gone > 3600 || Date() > until }
    (FakeHostWorld.ended, FakeHostWorld.going) = (over, true)
    defer { (FakeHostWorld.ended, FakeHostWorld.going) = (before, before != nil) }
    Task { box.value = await body(); box.done = true }
    while !over() { CFRunLoopRunInMode(.defaultMode, 0.005, true) }
    if !box.done { print("  (hostRun: a call not done after \(Int(FakeHostWorld.gone - gone)) s of the world's time; what follows reads the world mid-way)") }
    return box.value
}
