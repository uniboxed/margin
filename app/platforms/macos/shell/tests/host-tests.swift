// The host engine (HostEngine.swift), part of tests.swift's run, against a stand-in for the system that plays the
// window manager as the test kit measured it on the real Mac (2026-11-15, /tmp/margin-toolbar-test/mc/mc8, mc10): a
// window put in full screen gets a Space of its own (macOS jumps there), laid out by that Space's edge reservation;
// moved into Margin's full-screen Space by the bridge it becomes a plain member there, still full screen at the frame
// it had (its own Space keeps a tile with no window until it's destroyed); moved into a private Space it's out of
// sight, still full screen; out of full screen on the current Space it's a normal window where it is. Mission Control's
// list (every full-screen Space) is kept over the stand-in's clock (`episodes`). Nothing real is launched, put in full
// screen or moved. Also the host's private calls' check (HostCalls.swift) against a fake resolver, and its wrappers
// refusing under MARGIN_APP_TESTS.
import AppKit
import Foundation
import MarginCore

final class FakeHostWorld: HostSystem {
    struct App { var pid: pid_t; var bundle: String; var launchedAt: Double?; var policy: HostPolicy; var windows: [Int]; var refusesQuit = false; var sidebarOpen = false; var hidesOnClose = false }
    // frame: a normal window's (none: 100,100 800×600). canFullScreen: AXFullScreen settable; resizable: AXSize settable;
    // minSize/maxSize: the app's own limits, kept when Accessibility sizes it. member: a full-screen window moved into
    // another full-screen Space (Margin's) by the bridge, at `memberFrame` (its frame then) wherever it is.
    struct Win { var pid: pid_t; var fullScreen = false; var spaces: [UInt64]; var priv: UInt64?; var frame: CGRect? = nil
                 var canFullScreen = true; var resizable = true; var minSize: CGSize? = nil; var maxSize: CGSize? = nil; var minimized = false
                 // axRole: Accessibility's role/subrole when it isn't a standard window's (the listing, which keeps standard
                 // windows and ones that can go full screen, leaves it out; found by its number).
                 var axRole: String? = nil
                 var member = false; var memberFrame: CGRect? = nil
                 // tiled: its own tile moved into another full-screen Space (Margin's), its bounds its tile's rect less the
                 // display's top band, wherever the window is (shown, or parked in a private Space).
                 var tiled = false }
    static let defaultFrame = CGRect(x: 100, y: 100, width: 800, height: 600)

    static let marginSpace: UInt64 = 100, marginTile: UInt64 = 101, desktop: UInt64 = 1, marginWindow = 1
    static let display = CGRect(x: 0, y: 33, width: 1512, height: 949) // a full-screen Space's layout area

    var clock = 0.0
    // (A test's: told of each call as it's made, before the stand-in acts on it: something the person does mid-way
    // through an operation, as the window closed while it's placed again.)
    var onCall: ((String) -> Void)?
    var calls: [String] = [] { didSet { if let f = onCall, let last = calls.last { f(last) } } }
    var fail: Set<String> = [] // launch, ax, fullScreen, exitFullScreen, moveIn, destroy, park, setCurrent, frame, close, server, freeze
    var installed: Set<String> = ["com.apple.TextEdit", "com.apple.Notes", "com.apple.Safari", "com.apple.FaceTime", "com.apple.calculator", "com.apple.mobilephone"]
    // Apps whose windows can't go full screen (started with no Dock icon, as on the real Mac), a fixed size's, limits.
    var notFullScreen: Set<String> = ["com.apple.FaceTime", "com.apple.calculator", "com.apple.mobilephone"]
    // Apps whose windows go full screen only with their Dock icon (AppKit's implicit rule, docked.rs): refused while the
    // app is an accessory one, allowed once it's a regular one (started so, or made so by an open: `launchDocked`).
    var dockFullScreen: Set<String> = []
    var coldDockOnly: Set<String> = []
    var fixedSize: [String: CGSize] = ["com.apple.calculator": CGSize(width: 230, height: 408)]
    // Apps whose window keeps an aspect ratio (width / height): a size asked of it is fitted inside what was asked at
    // that ratio (FaceTime, its video's: asked 1254×933, it took 1253×783, the real Mac 2026-12-07).
    var aspect: [String: CGFloat] = [:]
    var maxSize: [String: CGSize] = [:]
    var minSize: [String: CGSize] = [:]
    var axRoles: [String: String] = [:] // an app's windows' Accessibility role/subrole when it isn't a standard window's
    // What each app last saved as its window's frame (AppKit writes it as the window moves or resizes, and at quit).
    var saved: [String: CGRect] = [:]
    var apps: [pid_t: App] = [:]
    // (A full-screen window's own toolbar window goes where its window goes: `toolbarAbove`.)
    var wins: [Int: Win] = [:] {
        didSet {
            for (h, t) in toolbarOf { if let w = wins[h], wins[t] != nil { wins[t]?.spaces = w.spaces; wins[t]?.priv = w.priv } }
        }
    }
    var tiles: [UInt64: [UInt64]] = [FakeHostWorld.marginSpace: [FakeHostWorld.marginTile]] // full-screen Spaces (what Mission Control lists) and their tiles
    var owner: [UInt64: pid_t] = [:] // a full-screen Space's app (none: Margin's, or emptied)
    var tileWindow: [UInt64: Int] = [FakeHostWorld.marginTile: FakeHostWorld.marginWindow]
    var current = FakeHostWorld.marginSpace
    var privates: Set<UInt64> = []
    var reservation: [UInt64: SlotEdges] = [:]
    var reserves: [(space: UInt64, edges: SlotEdges)] = []
    var nextId: UInt64 = 1000, nextPid: pid_t = 500, nextWindow = 50
    var jumpOnFullScreen = true
    var exitUnparks = false // out of full screen, macOS puts a parked window on a Desktop
    var launchWindows = 1
    var sidebarOpenAtLaunch = false // Safari's windows come up with its sidebar open
    var sidebarKnown = true
    var autoShow: Bool? = true
    var dropped = 0 // the display dropped to the Desktop (a showing Space destroyed)
    var destroyedWithWindows = 0 // a Space destroyed with a window still in it
    var freezes = 0, reveals = 0
    var frozen = false
    var lastArguments: [String] = []
    var argumentsOf: [pid_t: [String]] = [:] // each launch's arguments (an app started by hand: none)
    var listeners: [pid_t: (Int32) -> Void] = [:]
    var onAppQuit: ((pid_t) -> Void)?
    // The behaviour classes' stand-ins (behaviour-world.swift): told of each dockless launch, and of each step of the clock.
    var onLaunch: ((pid_t) -> Void)?
    var held: [String] = [] // the keyboard's modifier keys held now (control, option, shift, command, fn…)
    func heldModifierKeys() -> [String] { held }
    var onClock: (() -> Void)?
    // The bridge's move lands this long after it's asked (the window's Spaces read the old ones until then).
    var moveLag = 0.01
    var noMoveIn: Set<Int> = [] // windows the bridge doesn't move into Margin's Space
    var unparkable: Set<Int> = [] // windows the bridge doesn't move into a private Space
    var landing: [Int: (spaces: [UInt64], until: Double)] = [:]
    // Mission Control: full-screen Spaces the person has of their own (never Margin's business), and every stretch of
    // time (on the clock) a full-screen Space other than Margin's and theirs was listed.
    var theirSpaces: Set<UInt64> = []
    var episodes: [Double] = []
    var extraSince: Double?
    func noteListing() {
        let extra = tiles.keys.contains { $0 != Self.marginSpace && !theirSpaces.contains($0) }
        if extra, extraSince == nil { extraSince = clock }
        if !extra, let since = extraSince { episodes.append(clock - since); extraSince = nil }
    }
    // Mission Control lists Margin's Space (and the person's own) only.
    var listsMarginOnly: Bool { Set(tiles.keys).subtracting(theirSpaces).subtracting([Self.marginSpace]).isEmpty }
    // Accessibility as on the real Mac: an app's windows listed (and its full screen read or set, its main window
    // read) only while they're on the current Space (verified 2026-11-15: 0 of Safari's 7 windows listed while
    // another Space was current).
    // A window Accessibility listed once is still read and its full screen set through its element on another Space
    // (HostAX keeps them); its position and size only on the current Space (the kit's finding, 2026-11-15).
    var axCurrentOnly = false
    var axSeen: Set<Int> = []
    func onCurrent(_ window: Int) -> Bool { if let h = toolbarHost(window) { return onCurrent(h) }; return wins[window].map { $0.priv == nil && $0.spaces.contains(current) } ?? false }
    // Windows ordered out (never ordered in, or ordered out by their app): in whatever Space the bridge put them, off
    // screen, and not in Accessibility's lists (they have only windows ordered in). The behaviours' stand-ins set them.
    var orderedOut: Set<Int> = []
    // The real Mac's window mode, 2026-11-17 (the real-screen suite's noFullScreen and fixedSize, the Phone, Calculator):
    // a window that can't go full screen, not in full screen, in a full-screen Space that isn't its own (Margin's) stays
    // off screen there, its app activated and its window raised all the same. On: played so (`hiddenInFullScreen`);
    // `reopenShows`: until its app gets a Dock-icon click (one hypothesis of why: not ordered in), then shown.
    // `frontShows` (what the real Mac's logs showed, 2026-11-17 17:58: an app started hidden, its window ordered in while
    // it was hidden; the Phone's came on screen the moment its own reopen made it the front process, SetFrontProcess):
    // until its app is made the front app by Accessibility's AXFrontmost (`frontmost`); NSRunningApplication's activation
    // (`activate`) doesn't, Margin never being the active app (its UI a panel), so macOS's cooperative activation refuses it.
    var windowedHiddenInFullScreen = false
    var reopenShows = false
    var frontShows = false
    var reopenedApps: Set<pid_t> = []
    var frontedApps: Set<pid_t> = []
    var front: pid_t?
    private func mayFocus(_ focus: NativeFocus?, _ pid: pid_t, _ window: Int) -> Bool {
        guard let focus else { return true }
        let launch = NativeFocus.currentLaunch(focus.launch) { app(pid: pid) }
        return focus.matches(pid: pid, window: window, app: launch, spaces: spaces(window: window),
                             tiles: tiles(of: focus.source), document: tileWindow[focus.tile],
                             pair: focus.groupBase == nil ? nativeSpaces(source: focus.source, shell: focus.shell) : (current, 0))
    }
    var inputInterrupted = false
    func uninterrupted(since started: Double) -> Bool { !inputInterrupted }
    func focusLaunch(_ focus: DesktopFocus) async -> Bool {
        guard current == focus.desktop, focus.launch.identifies(app(pid: focus.launch.pid)),
              windowOwner(focus.window) == focus.launch.pid, !inputInterrupted else { return false }
        return await frontmost(pid: focus.launch.pid, focus: nil)
    }
    func frontmost(pid: pid_t, focus: NativeFocus?) async -> Bool {
        calls.append("frontmost \(pid)")
        guard apps[pid] != nil, mayFocus(focus, pid, focus?.window ?? 0) else { return false }
        if let focus, focus.groupBase != nil {
            focused[pid] = focus.window
            if !unraisable.contains(focus.window) {
                raised.removeAll { $0 == focus.window }
                raised.insert(focus.window, at: 0)
            }
        }
        frontedApps.insert(pid)
        if frontShowsDesktop, front != pid, current != Self.desktop, wins.values.contains(where: { $0.pid == pid && $0.priv == nil && $0.spaces == [Self.desktop] }) {
            current = Self.desktop
            currentSince = clock
        }
        front = pid
        if !unhideRefused { hidden.remove(pid) } // (activated, an app is unhidden: one that refuses stays hidden)
        return true
    }
    func frontApp() -> pid_t? { front }
    // All panes active (PanesActive.swift): off unless a test turns it on; every record sent (`activeCalls`, in order:
    // "keep pid window", "move pid from→to", "release pid window", "releaseNow pid window", "makeFront pid window"), the
    // window server's front process (`serverFront`, else `front`), AppKit's word in each app (`appActiveOf`).
    var panesActive = false
    var activeCalls: [String] = []
    var serverFront: pid_t?
    var serverFrontUnread = false
    var appActiveOf: [pid_t: Bool] = [:]
    var keepsPanesActive: Bool { panesActive }
    func frontProcess() -> pid_t? { serverFrontUnread ? nil : serverFront ?? front }
    // (Its windows left in their order: only the front app and its key window change.)
    func focusWithoutRaise(pid: pid_t, window: Int) -> Bool {
        activeCalls.append("focusWithoutRaise \(pid) \(window)")
        guard apps[pid] != nil else { return false }
        serverFront = nil
        front = pid
        return true
    }
    func makeFront(pid: pid_t, window: Int) -> Bool {
        activeCalls.append("makeFront \(pid) \(window)")
        guard apps[pid] != nil else { return false }
        serverFront = nil
        front = pid
        return true
    }
    func keepActive(_ w: PaneWindow) { activeCalls.append("keep \(w.pid) \(w.window)") }
    func moveActive(_ w: PaneWindow, from: Int) { activeCalls.append("move \(w.pid) \(from)→\(w.window)") }
    func releaseActive(_ w: PaneWindow) { activeCalls.append("release \(w.pid) \(w.window)") }
    func releaseActiveNow(_ list: [PaneWindow]) { for w in list { activeCalls.append("releaseNow \(w.pid) \(w.window)") } }
    func appActive(pid: pid_t) async -> Bool? { appActiveOf[pid] }
    // A window's page given the keys (AXFocused on its web area): out of its address field, so its toolbar slides back up
    // (`pageFocusRests` later, as Safari's ~70 ms slide); the window made key (raised, unless its raise doesn't take).
    var pageFocused: [Int] = []
    var pageFocusRests = 0.07
    var pageListedAt: [Int: Double] = [:] // a new window's page listed to Accessibility only from then (its page not there yet)
    func focusPage(pid: pid_t, window: Int) async -> Bool {
        calls.append("focusPage \(pid) \(window)")
        guard wins[window]?.pid == pid, pageListedAt[window].map({ clock >= $0 }) ?? true else { return false }
        pageFocused.append(window)
        if toolbarOut.contains(window) { toolbarRestsAt[window] = min(toolbarRestsAt[window] ?? .infinity, clock + pageFocusRests) }
        if !unraisable.contains(window) { raised.removeAll { $0 == window }; raised.insert(window, at: 0) }
        return true
    }
    // Safari's own chrome (SafariChrome.swift) as the stand-in plays it: what a window shows when told (`chromeShows`),
    // else its keys in its address field while its toolbar is out (a window Safari made), in its page once it rests; the
    // acts on it and the apps watched, recorded.
    var chromeShows: [Int: HostChromeRead] = [:]
    var layers: [Int: Int] = [:] // a window's layer when not 0 (a sheet raises Safari's to the modal panels' 8)
    var chromeActs: [String] = []
    var chromeWatched: [pid_t: () -> Void] = [:]
    func chromeRead(pid: pid_t, window: Int) async -> HostChromeRead? {
        guard wins[window]?.pid == pid else { return nil }
        if let shown = chromeShows[window] { return shown }
        return HostChromeRead(focus: isToolbarOut(window) ? "address" : "page", sheet: false, dialog: nil, find: nil)
    }
    func chromeAct(pid: pid_t, window: Int, _ action: HostChromeAction) async -> Bool {
        chromeActs.append("\(window) \(action)")
        return wins[window]?.pid == pid
    }
    // A key passed on to an app (a hosted Safari window's ⌘P or ⌘S), recorded with its flags; `keyBrings` plays what it
    // brings (`sheetWindow`): that window's sheet (its toolbar out, its window raised to 8, the sheet listed at its top's
    // middle), or nothing (a page that takes the key).
    var keysPassed: [(pid: pid_t, key: UInt16, flags: CGEventFlags)] = []
    var sheetWindow: Int? // the window a passed key brings a sheet on (nil: none, a page that takes the key)
    var sheetSize = CGSize(width: 520, height: 610)
    // Whether a sheet raises its window, toolbar and itself to the modal panels' level 8 (as Safari did for some), or
    // leaves all three at the window's own layer (the real screen, 2026-11-30 22:04: Print, 780×623, never raised).
    var sheetRaises = true
    // How far below its window's top the sheet's top is (the real screen, 2026-11-30 22:38: 156 pt for Print).
    var sheetTop = Double(FakeHostWorld.toolbarHeight)
    func passKey(pid: pid_t, keyCode: UInt16, flags: CGEventFlags) -> Bool {
        keysPassed.append((pid, keyCode, flags))
        calls.append("passKey \(pid) \(keyCode)")
        if let n = sheetWindow, wins[n]?.pid == pid { showSheet(n) }
        return true
    }
    // A sheet up on window `n` as AppKit draws one in full screen: its toolbar forced down, the window, its toolbar and
    // the sheet raised to the modal panels' level 8, the sheet hanging from its top edge's middle.
    func showSheet(_ n: Int) {
        guard let pid = wins[n]?.pid, let f = bounds(window: n) else { return }
        toolbarOut.insert(n)
        toolbarRestsAt[n] = nil
        let layer = sheetRaises ? 8 : 0
        layers[n] = sheetRaises ? 8 : nil
        if let t = toolbarOf[n] { layers[t] = sheetRaises ? 8 : nil }
        serverExtra.removeAll { $0.pid == pid && $0.number == 99_000 + n }
        serverExtra.append(ServerWindow(number: 99_000 + n, pid: pid, layer: layer, bounds: CGRect(x: f.midX - sheetSize.width / 2, y: f.minY + sheetTop, width: sheetSize.width, height: sheetSize.height), onScreen: true))
    }
    func hideSheet(_ n: Int) {
        guard let pid = wins[n]?.pid else { return }
        toolbarOut.remove(n)
        layers[n] = nil
        if let t = toolbarOf[n] { layers[t] = nil }
        serverExtra.removeAll { $0.pid == pid && $0.number == 99_000 + n }
    }
    func watchChrome(pid: pid_t, _ heard: @escaping () -> Void) -> Bool { chromeWatched[pid] = heard; return true }
    func unwatchChrome(pid: pid_t) { chromeWatched[pid] = nil }
    // How long an app takes to answer the raise (Accessibility's, at each activation: Messages 79 ms, 2026-11-17).
    var activateLag = 0.0
    // Each activation's end (its app's pid, `calls.count` then): when it took, against what was asked after.
    var activatedAt: [(pid: pid_t, at: Int)] = []
    func hiddenInFullScreen(_ n: Int) -> Bool {
        if let h = toolbarHost(n) { return hiddenInFullScreen(h) }
        guard windowedHiddenInFullScreen, let w = wins[n], !w.canFullScreen, !w.fullScreen, w.priv == nil, !(reopenShows && reopenedApps.contains(w.pid)),
              !(frontShows && frontedApps.contains(w.pid)) else { return false }
        return w.spaces.contains { tiles[$0] != nil && owner[$0] != w.pid }
    }
    // A Dock-icon click (kAEReopenApplication): played by the behaviours' stand-ins (BehaviourWorld.reopen); none: not sent.
    var onReopen: ((pid_t) -> Int?)?
    func reopen(pid: pid_t) -> Bool {
        calls.append("reopen \(pid)")
        guard apps[pid] != nil, let onReopen else { return false }
        reopenedApps.insert(pid)
        _ = onReopen(pid)
        return true
    }
    func axReads(_ window: Int) -> Bool { !closedWins.contains(window) && (!axCurrentOnly || onCurrent(window) || axSeen.contains(window)) }
    // Accessibility lists a window only this long after it's on the current Space (moved there, or its Space made
    // current): the window server moves it first (seen 2026-11-15: Calculator brought into Margin's Space, not listed
    // within a second). And windows it lists only while the Desktop is current (where a stand-alone test saw Calculator's).
    var axDelay = 0.0
    var arrivedAt: [Int: Double] = [:]
    var currentSince = 0.0
    var axDesktopOnly: Set<Int> = []
    var lookups = 0 // Accessibility asked for a window by its number
    func axLists(_ n: Int) -> Bool {
        guard !orderedOut.contains(n), !axCurrentOnly || onCurrent(n) else { return false }
        if axDesktopOnly.contains(n), current != Self.desktop { return false }
        return axDelay == 0 || clock - max(arrivedAt[n] ?? 0, currentSince) >= axDelay
    }
    // Apps started hidden (LaunchServices' hide option) that stay so until unhidden: Accessibility lists none of their
    // windows while they're hidden (Dictionary, 2026-11-15); some make their window only once unhidden. Apps whose
    // windows Accessibility lists only with AXEnhancedUserInterface on.
    var launchesHidden: Set<String> = []
    var stagedBundles = Set<String>()
    func stageLaunch(bundleId: String) -> Bool { stagedBundles.contains(bundleId) }
    var windowOnlyUnhidden: Set<String> = []
    var needsEnhanced: Set<String> = []
    var hidden: Set<pid_t> = []
    var assignments: [(pid_t, UInt64)] = []
    var assignAfterActivation = false
    var hiddenBoundsDisappear = false
    var hiddenFlagStale = false
    var spacing = CGSize(width: 12, height: 12)
    var groupPositions = 0
    var directMoves = 0
    func transferTile(_ tile: UInt64, to space: UInt64, afterBase: Bool) -> Bool {
        directMoves += 1
        return moveTile(tile, to: space, index: afterBase ? 1 : 0)
    }
    func tileSpacing(_ space: UInt64) -> CGSize? { tilesOn ? spacing : nil }
    func setTileSpacing(_ value: CGSize, space: UInt64) -> Bool {
        spacing = value
        return true
    }

    func assign(_ app: HostApp, to space: UInt64) -> Bool {
        guard app.identifies(self.app(pid: app.pid)) else { return false }
        assignments.append((app.pid, space))
        guard !fail.contains("assign") else { return false }
        if !fail.contains("assignNoOp"), !assignAfterActivation || frontedApps.contains(app.pid) {
            for n in apps[app.pid]?.windows ?? [] where wins[n]?.fullScreen == false {
                wins[n]?.spaces = [space]
            }
        }
        return true
    }
    func setHidden(_ value: Bool, for app: HostApp) async -> Bool {
        guard app.identifies(self.app(pid: app.pid)), !fail.contains("AXHidden") else { return false }
        if value { hidden.insert(app.pid) }
        else if hidden.remove(app.pid) != nil { unhiddenAt[app.pid] = clock }
        return true
    }
    // Windows with no window-server window while their app is hidden (a hidden Safari's unfocused new window, the
    // real Mac 2026-11-16; or a restored one): ordered in `orderInAfterUnhide` after their app is unhidden.
    var madeOnUnhide: Set<Int> = []
    var restoredOnUnhide: Set<String> = [] // apps whose windows at launch (restored ones) are made only once they're unhidden
    var orderInAfterUnhide = 0.05
    var unhiddenAt: [pid_t: Double] = [:]
    var serverFrom: [Int: Double] = [:] // windows the window server lists only from then on (a new window Safari is still making)
    func serverMade(_ n: Int) -> Bool {
        if let at = serverFrom[n], clock + 1e-9 < at { return false }
        guard madeOnUnhide.contains(n) else { return true }
        guard let pid = wins[n]?.pid, !hidden.contains(pid), let at = unhiddenAt[pid] else { return false }
        return clock - at + 1e-9 >= orderInAfterUnhide
    }
    // Apps that make spare windows (Dictionary started with no Dock icon, the probe of 2026-11-15): `count` more
    // windows of the real one's size and a 500×500 one, never ordered in (in no Space, never on screen), made before the
    // real one (lower numbers: the window server's front one is a spare). Accessibility lists those of its size
    // (AXWindow/AXDialog, the real one too) while the real one is listed and the app hasn't been activated; once it has, the real one only
    // (AXWindow/AXStandardWindow). The real one is the app's main and focused window. `orderedInOnUnhide`: started
    // hidden, its real window is ordered out too until it's unhidden (then on the Desktop).
    var spares: [String: Int] = [:]
    var orderedInOnUnhide = false
    var spareOf: [Int: Int] = [:] // a spare → the real window
    var activated: Set<pid_t> = []
    func spareListed(_ n: Int) -> Bool {
        guard let real = spareOf[n], let w = wins[n], !activated.contains(w.pid), w.frame?.size == wins[real]?.frame?.size else { return false } // (the small one never)
        return onCurrent(real) && axLists(real) && !axHides(w.pid) // (as the probe saw them: the real one on the current Space)
    }
    var enhanced: [pid_t: Bool] = [:]
    var unhideRefused = false
    func axHides(_ pid: pid_t) -> Bool {
        hidden.contains(pid) || (apps[pid].map { needsEnhanced.contains($0.bundle) } == true && enhanced[pid] != true)
    }
    func isHidden(pid: pid_t) -> Bool? { apps[pid] == nil ? nil : !hiddenFlagStale && hidden.contains(pid) }
    func unhide(pid: pid_t) -> Bool {
        calls.append("unhide \(pid)")
        guard let a = apps[pid], !unhideRefused else { return false }
        if hidden.remove(pid) != nil { unhiddenAt[pid] = clock }
        if orderedInOnUnhide { for n in a.windows where spareOf[n] == nil && wins[n]?.spaces.isEmpty == true && wins[n]?.priv == nil { wins[n]?.spaces = [Self.desktop] } }
        if windowOnlyUnhidden.contains(a.bundle), a.windows.isEmpty {
            let n = nextWindow
            nextWindow += 1
            var win = Win(pid: pid, spaces: [Self.desktop])
            win.canFullScreen = !notFullScreen.contains(a.bundle) && !(dockFullScreen.contains(a.bundle) && a.policy == .accessory)
            wins[n] = win
            apps[pid]?.windows = [n]
        }
        return true
    }
    func enhancedUserInterface(pid: pid_t) async -> Bool? { apps[pid] == nil ? nil : enhanced[pid] ?? false }
    func setEnhancedUserInterface(pid: pid_t, _ on: Bool) async -> Bool {
        calls.append("enhanced \(pid) \(on)")
        guard apps[pid] != nil, !fail.contains("ax") else { return false }
        enhanced[pid] = on
        return true
    }
    // The window server's bounds of a window Accessibility just set: its old frame this long after (none: at once).
    var frameLag = 0.0
    var lagging: [Int: (frame: CGRect, until: Double)] = [:]
    // Margin's own window read as a split's half this long after a tile comes into its Space (the real Mac under load,
    // 2026-11-21: longer than `tileWait`).
    var marginBackAfter = 0.0
    // Apps whose window comes up already in full screen, in a Space of its own (owned by the app), the app hidden: they
    // restored it so (Maps, 2026-11-17: `windowIsFullScreen=1 appIsHidden=1`, the Dock adding its Space as it launched).
    var restoredFullScreen: Set<String> = []
    var restoredSpaces: Set<UInt64> = []
    // ...or in full screen as a member of the current Space (Margin's): full screen by Accessibility, no Space of its own.
    var restoredAsMember: Set<String> = []
    // A dockless launch's windows open in the current Space (an accessory app's do on the real Mac: Margin's).
    var launchInCurrent = false
    // Apps whose full screen macOS refuses while their window is in a full-screen Space (Margin's) and takes on a
    // Desktop: the ask is taken by Accessibility, and nothing comes of it.
    var desktopOnlyFullScreen: Set<String> = []
    var refusedAsks = 0
    // macOS refuses every full-screen ask for a window that isn't on the current Space (the Dock's "not the current
    // space", 2026-11-17), and an app activated whose window is on a Desktop that isn't current makes that Desktop current.
    var currentOnlyFullScreen = false
    // An ask taken but never begun while its app isn't the front one, and the front taken at an ask by the app given
    // here (`frontTakenAsks` times): macOS made the launch's Desktop current for the ask and its last app came to the
    // front (the real Mac, 2026-12-17 11:31:39: System Settings over Warp, no Space of its own).
    var frontOnlyFullScreen = false
    var frontTakenAtAsk: pid_t?
    var frontTakenAsks = 1
    var activateShowsDesktop = false
    // ...or made so only by Accessibility's AXFrontmost (the app activates itself), and only as it becomes the front app:
    // NSRunningApplication's activation is refused while Margin isn't the active app (macOS's cooperative activation),
    // and an app in front already switches nothing (the real Mac, 2026-12-07 22:33: Notes, the person's, asked from its
    // Desktop with Calculator in front, then with itself in front, refused each time, Margin's Space current throughout).
    var frontShowsDesktop = false
    // Apps whose full-screen window isn't laid out by its Space's reservation (it keeps the display's whole area).
    var noLayout: Set<String> = []
    // Accessibility elements kept by the engine's side gone stale: every frame set through one refused
    // (kAXErrorInvalidUIElement) until the window is found again by its number while it's listed. `staleOnLeave`: an
    // app's window's element goes stale as the window leaves for a private Space (the Phone's, 2026-11-17).
    var axStale: Set<Int> = []
    var staleOnLeave: Set<String> = []
    var frameErrors: [Int: Int32] = [:]
    func frameError(window: Int) -> Int32? { frameErrors[window] }
    func refreshWindow(pid: pid_t, window: Int) async -> Bool {
        calls.append("refresh \(window)")
        guard !fail.contains("ax"), apps[pid]?.windows.contains(window) == true, axLists(window), !axHides(pid) else { return false }
        axStale.remove(window)
        axSeen.insert(window)
        return true
    }
    var onSetFrame: (() async -> Void)? // (a test's: something that happens while a frame is being set)
    // Apps that refuse every Accessibility set (full screen, frames: kAXErrorCannotComplete) for this long after their
    // launch (an app still launching: Mail, 2026-11-17), and those of them that take the first refused full-screen ask
    // anyway, `lateTake` later (Mail went full screen after Margin had given up on it).
    var axBusyFor: [String: Double] = [:]
    var axBusyUntil: [pid_t: Double] = [:]
    var takesLate: Set<String> = []
    var lateTake = 0.3
    var lateAsks: [Int: Double] = [:]
    var tookLate = 0
    func axBusy(_ pid: pid_t) -> Bool { axBusyUntil[pid].map { clock + 1e-9 < $0 } ?? false }
    // Apps whose window in full screen has its toolbar as a window of its own (a strip across the display's top, in the
    // Space that was current as it went in); `stripLingers`: it stays after the window's first exit, gone at the next ask
    // out (Mail's 69769, 2026-11-17).
    var stripOnFullScreen: Set<String> = []
    var stripLingers: Set<String> = []
    var strips: [Int: Int] = [:] // the window → its strip
    var lingered: Set<Int> = []
    static let stripFrame = CGRect(x: 0, y: 33, width: 1512, height: 88)
    func makeStrip(for window: Int) {
        guard let w = wins[window], strips[window] == nil, let bundle = apps[w.pid]?.bundle, stripOnFullScreen.contains(bundle) else { return }
        let n = nextWindow
        nextWindow += 1
        var strip = Win(pid: w.pid, spaces: [current], frame: Self.stripFrame)
        strip.canFullScreen = false
        strip.axRole = "AXWindow/AXUnknown"
        wins[n] = strip
        apps[w.pid]?.windows.append(n)
        strips[window] = n
    }
    // Apps whose full-screen window has its toolbar as a window of its own resting just above its frame (Safari with its
    // toolbar hidden in full screen, the real Mac 2026-11-17 19:17: 74772 over 74770, docs/MARGIN-APP.md "Safari's toolbar
    // band"): the frame's width, `toolbarHeight` tall, its bottom at the frame's top, in the window's Space; the window
    // server moves the two together (a move of either takes both: Margin's park of 74772 took 74770 out of Margin's Space).
    var toolbarAbove: Set<String> = []
    // A row inside the frame below the title bar, with the same window-server attachment.
    var attachedToolbar: Set<String> = []
    var toolbarOffset: CGFloat = 0
    var clippedToolbar: Set<String> = []
    var laidOutToolbar: Set<Int> = []
    var transparentWindows: Set<Int> = []
    var associationReads: [Int] = []
    var readGroup: ((Int) -> [Int]?)?
    func associatedWindows(_ window: Int) -> [Int]? {
        associationReads.append(window)
        if let readGroup { return readGroup(window) }
        if let owner = toolbarHost(window) { return [window, owner] }
        return [window]
    }
    var toolbarOf: [Int: Int] = [:] // the window → its toolbar
    func toolbarHost(_ n: Int) -> Int? { toolbarOf.first { $0.value == n }?.key }
    static let toolbarHeight: CGFloat = 52
    // Windows whose toolbar is out over their top (Safari keeps it down while the keys are in its address field: a new
    // window's first blank page, until a page's tab is in): `toolbarHeight` over the window's top edge, not above it.
    var toolbarOut: Set<Int> = []
    var toolbarRestsAt: [Int: Double] = [:] // ...back up (resting) from then on (Safari's slide once the keys left its field)
    func isToolbarOut(_ window: Int) -> Bool { toolbarOut.contains(window) && !(toolbarRestsAt[window].map { clock >= $0 } ?? false) }
    func makeToolbar(for window: Int) {
        guard let w = wins[window], toolbarOf[window] == nil, let bundle = apps[w.pid]?.bundle,
              toolbarAbove.contains(bundle) || attachedToolbar.contains(bundle) || clippedToolbar.contains(bundle) else { return }
        let n = nextWindow
        nextWindow += 1
        var t = Win(pid: w.pid, spaces: w.spaces, priv: w.priv)
        t.canFullScreen = false
        t.axRole = "AXWindow/AXUnknown"
        toolbarOf[window] = n
        wins[n] = t
        apps[w.pid]?.windows.append(n)
    }
    func dropToolbar(of window: Int) {
        guard let n = toolbarOf.removeValue(forKey: window) else { return }
        wins[n] = nil
        for pid in apps.keys { apps[pid]?.windows.removeAll { $0 == n } }
    }
    func dropStrip(of window: Int, asked: Bool) {
        guard let n = strips[window] else { return }
        if let pid = wins[window]?.pid, let bundle = apps[pid]?.bundle, stripLingers.contains(bundle), !lingered.contains(window), !asked { lingered.insert(window); return }
        strips[window] = nil
        wins[n] = nil
        for pid in apps.keys { apps[pid]?.windows.removeAll { $0 == n } }
    }

    // Full screen as the real Mac paces it (`staged`; measured 2026-11-16, /tmp/margin-toolbar-test/fsopen/early2.swift,
    // and Margin's own logs of 2026-11-17, check10e/f); off, the window is in its new Space at once (macOS's jump with
    // it). On, macOS's own change runs to its end whatever the bridge does meanwhile:
    // - its new Space listed (owned by its app) `stageList` after the ask, the window still where it was;
    // - that Space's reservation lays the window out `stageFrame` after it's set (the real Mac: ~25 ms in some runs,
    //   only once the window is in its Space in others: `stageFrameLate` after that; not a Safari window with its sidebar
    //   open; never with `stageNoFrame`);
    // - `stageMember` after the ask (the real Mac: ~525 ms; nil: at `stageEnter`) macOS brings the window into its new
    //   Space, wherever the bridge moved it before (`rehomedLate`). That Space destroyed by then: the window is in no
    //   Space at all, and the display shows a Space that's gone: nothing of Margin's Space on screen though it still
    //   reads as the current one (`lateDrops`, `blank`: the real Mac, 4 of 4 placings that moved the window early);
    // - `stageEnter` after the ask macOS switches to the new Space, if it's still there: its change is over.
    // A window the bridge moves into Margin's Space after macOS brought it into its own stays there. Moved before the
    // reserved frame, it has the display's whole size; its Space destroyed before the frame came: the same (the order
    // mistake the research run showed). `stageJump`: macOS makes the new Space current this long after the ask while the
    // window isn't in it yet (to check Margin's Space is kept current).
    var staged = false
    var stageList = 0.04, stageFrame = 0.065, stageEnter = 0.6
    var stageMember: Double? = 0.525
    var stageFrameLate: Double?
    var stageNoFrame = false
    var stageJump: Double?
    var stageJumpTo: UInt64? // (the Space made current then: none, the new one)
    struct Pending { var space: UInt64; var tile: UInt64; var asked: Double; var listed = false; var reservedAt: Double?; var framed = false; var jumped = false
                     var deliveredAt: Double?; var movedOut = false }
    var pending: [Int: Pending] = [:]
    var framedSpaces: Set<UInt64> = []
    var stagedSpaces: Set<UInt64> = []
    var destroyedBeforeFrame = 0
    var movedBeforeFrame = 0
    var movedBeforeDelivery = 0 // moves into Margin's Space before macOS had brought the window into its own
    var rehomedLate = 0 // windows macOS took back into their own Space after the bridge had moved them
    var lateDrops = 0 // windows macOS's change left in no Space (their Space destroyed before it brought them there)
    var reservedEarly: Set<Int> = [] // windows whose new Space was reserved before macOS brought them into it (the early path)
    // The display showing a Space that's gone: nothing of Margin's Space in the on-screen list, though it reads as the
    // current one. Until Margin's Space is made current again (`blankUntilPlaced`: only a new full-screen ask ends it).
    var blank = false
    var blankUntilPlaced = false
    var offMargin = 0.0 // seconds on the clock the current Space wasn't Margin's
    var framedAt: [Int: Double] = [:]
    var askedAt: [Int: Double] = [:]
    var destroyedAt: [UInt64: Double] = [:]
    var entered: Set<Int> = [] // windows still in their own Space when macOS's change was over (not moved out by then)
    var membersEarly: Set<Int> = [] // windows macOS brought into their own Space before its switch (`stageMember`)
    var moveLosesFrame = 0 // the next N moves of a pending window into Margin's Space leave it at the display's whole size
    // Each app's version (its bundle's), as the engine reads it for the routes and the minimums kept per version.
    var appVersions: [String: String] = [:]
    var dashboardPaths: [pid_t: URL] = [:]
    func dashboardURL(_ app: HostApp) -> URL? { dashboardPaths[app.pid] }
    func appVersion(pid: pid_t) -> String? { apps[pid].flatMap { appVersions[$0.bundle] } }
    // macOS's switches to another Space while the screen wasn't frozen (seen by the person), and how long each freeze held.
    var switchesSeen = 0
    var frozenSince: Double?
    var frozenFor: [Double] = []
    // A window that comes up already in full screen, in a new Space of its own its app owns, listed at once (the real
    // Mac, 2026-11-21 13:26:01: Safari's new window while its key window was full screen, the Dock's `SpaceChange.added`,
    // `fullscreened`, `tileWindowJoined`): its Space's reservation lays it out `stageFrame` later; macOS switches the display
    // to that Space `switchAfter` from now, if it's still there. Until it's laid out it has its Space's whole area.
    var bornWindows: Set<Int> = []
    func bornFullScreen(_ n: Int, switchAfter: Double = 0.3) {
        guard var win = wins[n] else { return }
        let space = nextId, tile = nextId + 1
        nextId += 2
        tiles[space] = [tile]
        owner[space] = win.pid
        tileWindow[tile] = n
        win.fullScreen = true
        win.spaces = [space]
        win.priv = nil
        wins[n] = win
        makeToolbar(for: n)
        bornWindows.insert(n)
        pending[n] = Pending(space: space, tile: tile, asked: clock + switchAfter - stageEnter, listed: true, deliveredAt: clock)
        stagedSpaces.insert(space)
        noteListing()
    }
    func advance() {
        advanceHelpers()
        for n in pending.keys.sorted() {
            guard var p = pending[n], var w = wins[n] else { pending[n] = nil; continue }
            let since = clock - p.asked + 1e-9
            if !p.listed, since >= stageList || since >= stageEnter {
                p.listed = true
                tiles[p.space] = [p.tile]
                owner[p.space] = w.pid
                tileWindow[p.tile] = n
                noteListing()
            }
            let frameDue = stageFrameLate.map { late in p.deliveredAt.map { clock - $0 + 1e-9 >= late } ?? false } ?? true
            if let at = p.reservedAt, !p.framed, !stageNoFrame, frameDue, apps[w.pid]?.sidebarOpen != true, clock - at + 1e-9 >= stageFrame {
                p.framed = true
                framedSpaces.insert(p.space)
                framedAt[n] = clock
            }
            if let j = stageJump, p.listed, !p.jumped, since >= j { p.jumped = true; current = stageJumpTo ?? p.space; currentSince = clock; if !frozen { switchesSeen += 1 } }
            if p.deliveredAt == nil, p.listed, since >= (stageMember ?? stageEnter) {
                p.deliveredAt = clock
                if tiles[p.space] != nil {
                    if w.member { rehomedLate += 1 }
                    w.spaces = [p.space]
                    w.priv = nil
                    w.member = false
                    w.memberFrame = nil
                    if since < stageEnter { membersEarly.insert(n) }
                } else {
                    w.spaces = []
                    w.priv = nil
                    drops += 1
                    lateDrops += 1
                    blank = true
                }
                wins[n] = w
            }
            if since >= stageEnter {
                if tiles[p.space] != nil {
                    if !p.movedOut { entered.insert(n) }
                    if jumpOnFullScreen { current = p.space; currentSince = clock; if !frozen { switchesSeen += 1 } }
                }
                pending[n] = nil
                continue
            }
            pending[n] = p
        }
    }
    func fullScreenSpaceOwners() -> [UInt64: pid_t]? { Dictionary(uniqueKeysWithValues: tiles.keys.map { ($0, owner[$0] ?? 0) }) }
    var otherDisplay = Set<UInt64>()
    func restoreOnOtherDisplay(_ n: Int, overFullScreen: Bool) {
        otherDisplay = [700, 701]
        otherCurrent = overFullScreen ? 701 : 700
        if overFullScreen {
            theirSpaces.insert(701)
            tiles[701] = [702]
            tileWindow[702] = 703
            owner[701] = 704
            wins[703] = .init(pid: 704, fullScreen: true, spaces: [701])
        }
        followsPosition = true
        wins[n]?.spaces = [overFullScreen ? 701 : 700]
        wins[n]?.frame = Self.remoteFrame
    }
    static let remoteFrame = CGRect(x: 312, y: -852, width: 960, height: 660)
    var otherCurrent: UInt64?
    var onStartedWindow: ((Int) -> Void)?
    var followsPosition = false
    func nativeSpaces(source: UInt64, shell: UInt64) -> (current: UInt64, owner: pid_t)? {
        guard source != shell, tiles[source] != nil, tiles[shell] != nil,
              otherDisplay.contains(source) == otherDisplay.contains(shell) else { return nil }
        // (A Space with two apps' tiles lists its owners as a list, which isn't read: unknown, as macOS 27.3 gives a
        // companion's Space the Dock added a document to.)
        let pids = Set((tiles[source] ?? []).compactMap { tileWindow[$0] }.compactMap { wins[$0]?.pid })
        if pids.count > 1 { return nil }
        return (current, owner[source] ?? 0)
    }

    init() { wins[Self.marginWindow] = Win(pid: 1, spaces: [Self.marginSpace]) }

    func now() -> Double { clock }
    // Virtual time: each sleeper wakes at its own time, the clock moving to the earliest one's, so sleeps that overlap
    // (Margin's quit gives every host back at once) take the longest one's time, not their sum. A sleeper goes on once
    // its wake is the earliest for a few turns in a row (every other task has reached its own sleep, or finished). A
    // `deadline` is a sleeper from when it's set, so a timer whose Task hasn't run yet still holds the clock at its wake
    // (counting turns alone, a sleep of seconds after it went past it: the clock 5 s on, the cap's 1 s never seen).
    private var sleepers: [Int: Double] = [:]
    private var nextSleeper = 0
    func sleep(_ seconds: Double) async { await deadline(seconds)() }
    func deadline(_ seconds: Double) -> () async -> Void {
        let me = nextSleeper
        nextSleeper += 1
        let wake = clock + max(0, seconds)
        sleepers[me] = wake
        return { [self] in await wakes(me, at: wake) }
    }
    // Time passing for a test as it does on a real clock, a frame at a time: work a timer starts when it fires (a hold's
    // end, a cap) runs within that frame, where one sleep of `seconds` beside it could move the clock past that work
    // before its Tasks' turns came (the last sleeper left counting its calm turns while they still went on).
    func pass(_ seconds: Double, frame: Double = 0.01) async {
        let end = clock + seconds
        while clock + 1e-9 < end { await sleep(min(frame, end - clock)) }
    }
    private func wakes(_ me: Int, at wake: Double) async {
        var calm = 0
        while calm < 3 {
            await Task.yield()
            calm = (sleepers.values.min() ?? wake) + 1e-12 >= wake ? calm + 1 : 0
        }
        sleepers[me] = nil
        if wake > clock {
            if current != Self.marginSpace { offMargin += wake - clock }
            clock = wake
            advance()
            for (pid, at) in uikitQuits where clock >= at { uikitQuits[pid] = nil; quitNow(pid) }
            for (n, at) in lateAsks where clock + 1e-9 >= at { lateAsks[n] = nil; if let pid = wins[n]?.pid { applyFullScreen(pid: pid, window: n, true) } }
            onClock?()
        }
        await Task.yield()
    }

    // iPad apps (FaceTime, Phone: UIKit's), as their logs show (2026-11-15): asked to quit with a window of theirs
    // ordered in (any Space, a private one too), they make themselves a background app (LaunchServices' 561, their
    // policy prohibited) and quit only after their own 5 s watchdog; with none, at once.
    var uikit: Set<String> = ["com.apple.FaceTime", "com.apple.mobilephone"]
    var uikitQuits: [pid_t: Double] = [:] // apps quitting, gone at that time on the clock
    var quitsAfter: [String: Double] = [:] // apps whose quit takes this long, whatever their windows
    // Apps that keep their windows across a quit (their own NSQuitAlwaysKeepsWindows, or the person's setting): never
    // closed first. None: macOS's default, a quit discards an app's windows.
    var keepsWindows: Set<String> = []
    func keepsWindowsAtQuit(pid: pid_t) -> Bool { apps[pid].map { keepsWindows.contains($0.bundle) } ?? false }
    // Its close button pressed by Accessibility: only for a window Accessibility reads on the current Space (when
    // axCurrentOnly) and lists; the app saves its frame as it closes.
    var onClose: ((Int) -> Void)? // (a test's: told of each press taken)
    // A question as macOS 27 draws it (the real screen, 2026-12-01): Accessibility's sheet or alert an NSWindow kept off
    // screen (ordered out, in no Space), what's on screen another window of its app's 150 pt bigger with no role of its
    // own (the observed model: "another window of its app"). `sheetOn`: a window's sheet (its close button disabled
    // under it: a press refused); `appModal`: an app-modal alert of the app's up (a press on another of its windows
    // refused while it runs). `alertOnPress`: the app answers its window's next press with an app-modal alert run just
    // after the press returns, Accessibility calling that press not taken (Chameleon's `asks app`).
    var sheetOn: [Int: Int] = [:]
    var appModal: [pid_t: Int] = [:]
    var alertOnPress: Set<pid_t> = []
    var sheetOnPress: Set<pid_t> = [] // ...or with a sheet on that window, the press taken
    var lastQuestion: (Int, Int)?
    var pressErrors: [Int: Int32] = [:]
    func pressError(window: Int) -> Int32? { pressErrors[window] }
    var onAsking: ((Int) -> Void)?
    var unreadablePrompt: ((Int) -> Bool)?
    func asking(pid: pid_t, window: Int) async -> Bool? {
        onAsking?(window)
        if unreadablePrompt?(window) == true { return nil }
        guard !fail.contains("ax"), apps[pid] != nil else { return nil }
        return sheetOn[window] != nil || appModal[pid] != nil
            || wins.contains { $0.value.pid == pid && $0.value.axRole == "AXSheet" && !orderedOut.contains($0.key) && !$0.value.spaces.isEmpty }
    }
    // A question's two windows as macOS 27 draws them: its picture on screen (no role) over `over`, its NSWindow off
    // screen (`role`: AXSheet, or AXWindow/AXDialog). Their numbers (picture, Accessibility's).
    func question(pid: pid_t, over: Int, role: String) -> (Int, Int) {
        let f = bounds(window: over) ?? Self.defaultFrame
        let shown = nextWindow, named = nextWindow + 1
        nextWindow += 2
        var picture = Win(pid: pid, spaces: wins[over]?.spaces ?? [Self.marginSpace], frame: CGRect(x: f.midX - 205, y: f.minY + 60, width: 410, height: 356))
        picture.canFullScreen = false
        picture.resizable = false
        var ns = Win(pid: pid, spaces: [], frame: CGRect(x: f.midX - 130, y: f.minY + 135, width: 260, height: 206))
        ns.axRole = role
        ns.canFullScreen = false
        wins[shown] = picture
        wins[named] = ns
        orderedOut.insert(named)
        apps[pid]?.windows.append(contentsOf: [shown, named])
        lastQuestion = (shown, named)
        return (shown, named)
    }
    // The question answered: its two windows gone.
    func unask(pid: pid_t, _ q: (Int, Int)) {
        for n in [q.0, q.1] { wins[n] = nil; orderedOut.remove(n) }
        apps[pid]?.windows.removeAll { $0 == q.0 || $0 == q.1 }
        sheetOn = sheetOn.filter { $0.value != q.1 }
        if appModal[pid] == q.1 { appModal[pid] = nil }
    }
    func close(pid: pid_t, window: Int) async -> Bool {
        calls.append("close \(window)")
        guard !fail.contains("ax"), !fail.contains("close"), let w = wins[window], w.pid == pid, !axHides(pid), !axCurrentOnly || onCurrent(window), axLists(window) || axSeen.contains(window) && onCurrent(window) else { return false }
        // (Its close button disabled under its sheet; every other window's press refused while an app-modal alert runs.)
        if sheetOn[window] != nil || appModal[pid] != nil { pressErrors[window] = -25204; return false }
        if alertOnPress.remove(pid) != nil {
            onClose?(window)
            appModal[pid] = question(pid: pid, over: window, role: "AXWindow").1
            pressErrors[window] = -25204 // (kAXErrorCannotComplete: the app took it all the same)
            return false
        }
        if sheetOnPress.remove(pid) != nil {
            onClose?(window)
            sheetOn[window] = question(pid: pid, over: window, role: "AXSheet").1
            return true
        }
        pressErrors[window] = nil
        onClose?(window)
        if apps[pid]?.refusesQuit == true { return true } // (pressed: it asks about its unsaved work, its window stays)
        if apps[pid]?.hidesOnClose == true { orderedOut.insert(window); return true } // (pressed: hidden, kept for its next show: Music)
        if let bundle = apps[pid]?.bundle { saved[bundle] = w.frame ?? Self.defaultFrame; frameAtQuit[bundle] = w.frame ?? Self.defaultFrame; fullScreenAtQuit[bundle] = w.fullScreen }
        closeWindow(window)
        return true
    }

    // Minimized by Accessibility (`minimized`, off screen from then): a window of that app's.
    func minimize(pid: pid_t, window: Int) async -> Bool {
        calls.append("minimize \(window)")
        guard !fail.contains("ax"), let w = wins[window], w.pid == pid, !axHides(pid) else { return false }
        minimized.insert(window)
        wins[window]?.minimized = true
        return true
    }

    // Brought back by Accessibility (no longer `minimized`); `unrestorable`: windows whose AXMinimized can't be set.
    var unrestorable: Set<Int> = []
    func restore(pid: pid_t, window: Int) async -> Bool {
        calls.append("restore \(window)")
        guard !fail.contains("ax"), let w = wins[window], w.pid == pid, !unrestorable.contains(window) else { return false }
        minimized.remove(window)
        wins[window]?.minimized = false
        return true
    }
    func canRestore(pid: pid_t, window: Int) async -> Bool {
        guard let w = wins[window], w.pid == pid else { return false }
        return !fail.contains("ax") && !unrestorable.contains(window)
    }

    // ---- apps ----
    // Apps NSWorkspace says have quit while their process goes on (a UIKit app attempting termination with no window in
    // any user Space: Maps, 2026-11-17, `isAttemptingTermination` and still running): not in `running` or `app(pid:)`,
    // their process still there (`processRuns`). `attemptTermination` posts the termination notice too.
    var lsGone: Set<pid_t> = []
    func attemptTermination(_ pid: pid_t) { lsGone.insert(pid); onAppQuit?(pid) }
    // A UIKit app with its Dock icon whose last window closes (FaceTime, the real Mac 2026-12-06 22:29:05): it starts its
    // termination at once and its process ends this long after (0.6-0.9 s: the stand-alone runs of 2026-12-07).
    // Meanwhile it's `terminating`: no app by its pid (`app(pid:)`: NSRunningApplication's for a pid, terminated), still
    // in its bundle's list (`running(bundleId:)`, which an open 18 ms later found it in, its process running).
    var quitsAfterLastClose: [String: Double] = [:]
    var terminating: Set<pid_t> = []
    // ...and the other way: apps whose process has ended that NSWorkspace still lists a moment (its notice not handled
    // yet: 2026-11-19, Journal quit 5 s after its row's close, reopened meanwhile, taken for the person's as it ended).
    // Their quit leaves them in `stale` (in `running` and `app(pid:)`, their process gone) until `clearStale`.
    var listedAfterExit: Set<String> = []
    var stale: [pid_t: HostApp] = [:]
    func clearStale() { stale = [:] }
    // (`staleFor`: listed that long after its exit, then not (NSWorkspace handles the notice); nil: until `clearStale`.
    // `refusesWhileListed`: LaunchServices' launch of an app it still lists an ended instance of is refused, its answer
    // given later (asked, nothing started): the real Mac, 2026-12-07 20:13:21, Calculator's launch 21 ms after its exit.)
    var staleFor: Double?
    var staleUntil: [pid_t: Double] = [:]
    var refusesWhileListed = false
    private func stillListed(_ pid: pid_t) -> Bool { staleUntil[pid].map { clock < $0 } ?? true }
    func processRuns(pid: pid_t) -> Bool { apps[pid] != nil }
    func launchArguments(pid: pid_t) -> [String]? { apps[pid] == nil ? nil : argumentsOf[pid] ?? [] }
    func running(bundleId: String) -> [HostApp] {
        (apps.values.filter { $0.bundle == bundleId && !lsGone.contains($0.pid) }.map { HostApp(pid: $0.pid, bundleId: $0.bundle, launchedAt: $0.launchedAt) }
            + stale.values.filter { $0.bundleId == bundleId && stillListed($0.pid) }).sorted { $0.pid < $1.pid }
    }
    func app(pid: pid_t) -> HostApp? { lsGone.contains(pid) || terminating.contains(pid) ? nil : apps[pid].map { HostApp(pid: $0.pid, bundleId: $0.bundle, launchedAt: $0.launchedAt) } ?? (stillListed(pid) ? stale[pid] : nil) }
    func policy(pid: pid_t) -> HostPolicy? { apps[pid]?.policy }
    @discardableResult func start(_ bundle: String, policy: HostPolicy, windows: Int) -> pid_t {
        let pid = nextPid
        nextPid += 1
        var list: [Int] = []
        for _ in 0..<windows {
            let n = nextWindow
            nextWindow += 1
            var win = Win(pid: pid, spaces: [Self.desktop])
            win.canFullScreen = !notFullScreen.contains(bundle) && !(dockFullScreen.contains(bundle) && policy == .accessory)
            if let size = fixedSize[bundle] { win.resizable = false; win.frame = CGRect(origin: CGPoint(x: 400, y: 300), size: size) }
            win.maxSize = maxSize[bundle]
            win.minSize = minSize[bundle]
            win.axRole = axRoles[bundle]
            wins[n] = win
            list.append(n)
        }
        apps[pid] = App(pid: pid, bundle: bundle, launchedAt: 1_000_000 + Double(pid), policy: policy, windows: list)
        for n in list { onStartedWindow?(n) }
        return pid
    }
    // (Only an app of `dockFullScreen` plays it: any other answers no, as the protocol's default.)
    func launchDocked(bundleId: String, arguments: [String], hidden startHidden: Bool = false) -> Bool {
        guard !fail.contains("launch"), installed.contains(bundleId), dockFullScreen.contains(bundleId) else { return false }
        calls.append("dock \(bundleId)")
        lastArguments = arguments
        if let running = apps.values.first(where: { $0.bundle == bundleId && !lsGone.contains($0.pid) }) {
            apps[running.pid]?.policy = .regular
            for n in running.windows { wins[n]?.canFullScreen = !notFullScreen.contains(bundleId) && !coldDockOnly.contains(bundleId) }
            return true
        }
        let pid = start(bundleId, policy: .regular, windows: launchWindows)
        if startHidden { hidden.insert(pid) }
        argumentsOf[pid] = arguments
        return true
    }
    func appVersion(bundleId: String) -> String? { appVersions[bundleId] }
    func launchDockless(bundleId: String, arguments: [String], hidden startHidden: Bool = false) -> Bool {
        calls.append("launch \(bundleId)")
        lastArguments = arguments
        // (A `stale` listing stops a launch only when it's played: `refusesWhileListed`.)
        if refusesWhileListed, !running(bundleId: bundleId).filter({ apps[$0.pid] == nil }).isEmpty { return true }
        guard !fail.contains("launch"), installed.contains(bundleId), !apps.values.contains(where: { $0.bundle == bundleId && !lsGone.contains($0.pid) }) else { return false }
        let spareCount = spares[bundleId] ?? 0
        let firstSpare = nextWindow
        if spareCount > 0 { nextWindow += spareCount }
        let pid = start(bundleId, policy: .accessory, windows: windowOnlyUnhidden.contains(bundleId) ? 0 : launchWindows)
        argumentsOf[pid] = arguments
        apps[pid]?.sidebarOpen = sidebarOpenAtLaunch
        if spareCount > 0, let real = apps[pid]?.windows.first {
            let size = CGSize(width: 1292, height: 888)
            wins[real]?.frame = CGRect(origin: CGPoint(x: 110, y: 60), size: size)
            if orderedInOnUnhide { wins[real]?.spaces = [] }
            var made: [Int] = []
            for i in 0..<spareCount { made.append(firstSpare + i) }
            made.append(nextWindow) // (the small one)
            nextWindow += 1
            for n in made {
                var spare = Win(pid: pid, spaces: [])
                spare.frame = CGRect(origin: CGPoint(x: 110, y: 60), size: n == made.last ? CGSize(width: 500, height: 500) : size)
                spare.canFullScreen = false
                spare.axRole = "AXWindow/AXDialog"
                wins[n] = spare
                spareOf[n] = real
            }
            apps[pid]?.windows = [real] + made
            main[pid] = real
            focused[pid] = real
        }
        if startHidden || launchesHidden.contains(bundleId) || windowOnlyUnhidden.contains(bundleId) { hidden.insert(pid) }
        if let busy = axBusyFor[bundleId] { axBusyUntil[pid] = clock + busy }
        if restoredFullScreen.contains(bundleId) {
            for n in apps[pid]?.windows ?? [] {
                let space = nextId, tile = nextId + 1
                nextId += 2
                tiles[space] = [tile]
                owner[space] = pid
                tileWindow[tile] = n
                restoredSpaces.insert(space)
                wins[n]?.fullScreen = true
                wins[n]?.spaces = [space]
            }
            hidden.insert(pid)
            noteListing()
        } else if restoredAsMember.contains(bundleId) {
            for n in apps[pid]?.windows ?? [] { wins[n]?.fullScreen = true; wins[n]?.member = true; wins[n]?.memberFrame = Self.display; wins[n]?.spaces = [current] }
        } else if launchInCurrent {
            for n in apps[pid]?.windows ?? [] where wins[n]?.spaces == [Self.desktop] { wins[n]?.spaces = [current] }
        }
        if restoredOnUnhide.contains(bundleId) { madeOnUnhide.formUnion(apps[pid]?.windows ?? []) }
        onLaunch?(pid)
        return true
    }
    var frameAtQuit: [String: CGRect] = [:] // each app's window's frame as it was asked to quit
    var fullScreenAtQuit: [String: Bool] = [:] // whether its window was still in full screen as it was asked to quit
    func terminate(pid: pid_t) -> Bool {
        calls.append("terminate \(pid)")
        guard let a = apps[pid] else { return false }
        if let n = a.windows.first, let win = wins[n] { frameAtQuit[a.bundle] = win.frame ?? Self.defaultFrame; fullScreenAtQuit[a.bundle] = win.fullScreen }
        if a.refusesQuit { return true }
        if terminating.contains(pid), uikitQuits[pid] != nil { return true } // (quitting already: ends when it does)
        if uikit.contains(a.bundle), a.windows.contains(where: { wins[$0] != nil }) {
            apps[pid]?.policy = .prohibited
            listeners[pid]?(HostCalls.promotedCode)
            uikitQuits[pid] = clock + 5.0
            return true
        }
        if let after = quitsAfter[a.bundle] { uikitQuits[pid] = clock + after; return true } // (an app slow to finish its quit)
        quitNow(pid)
        return true
    }
    func quitNow(_ pid: pid_t) {
        terminating.remove(pid)
        guard let a = apps.removeValue(forKey: pid) else { return }
        if listedAfterExit.contains(a.bundle) {
            stale[pid] = HostApp(pid: pid, bundleId: a.bundle, launchedAt: a.launchedAt)
            if let staleFor { staleUntil[pid] = clock + staleFor }
        }
        if let n = a.windows.first, let w = wins[n] { saved[a.bundle] = w.frame ?? Self.defaultFrame } // (its frame at quit)
        if anchorsOn, !exitLeavesTile, let pair = tiles[Self.marginSpace], pair.count == 2,
           let tile = pair.last, let window = tileWindow[tile], a.windows.contains(window) {
            tiles[Self.marginSpace] = [Self.marginTile]
            tileWindow[tile] = nil
        }
        for n in a.windows { wins[n] = nil }
        for (space, p) in owner where p == pid { tiles[space] = nil; owner[space] = nil }
        // (Its empty tiles left in another app's Space go with it.)
        for (t, p) in emptyTiles where p == pid {
            emptyTiles[t] = nil
            for (space, list) in tiles where list.contains(t) { tiles[space] = list.filter { $0 != t }; relayFirstTwo(space) }
            tileWindow[t] = nil
        }
        noteListing()
        onAppQuit?(pid)
    }

    // ---- windows ----
    var blockedGroupHit = false
    var pendingRestoration: [pid_t: Int] = [:]
    func windows(pid: pid_t) async -> [HostWindow]? {
        if let reads = pendingRestoration[pid], reads > 0 {
            pendingRestoration[pid] = reads - 1
            return reads.isMultiple(of: 2) ? nil : []
        }
        guard !fail.contains("ax"), let a = apps[pid] else { return nil }
        if axHides(pid) { return [] }
        let listed = a.windows.filter { n in
            if spareOf[n] != nil { return false } // (a dialog's subrole, can't go full screen: never in the listing)
            if spares[a.bundle] != nil, !activated.contains(pid) { return false } // (the real one a dialog too until its app's activated)
            return axLists(n) && wins[n].map { $0.axRole == nil || $0.canFullScreen } == true
        }
        axSeen.formUnion(listed)
        return listed.compactMap { n in
            wins[n].map { HostWindow(number: n, fullScreen: $0.fullScreen, canFullScreen: $0.canFullScreen, resizable: $0.resizable, minimized: $0.minimized) }
        }
    }
    func window(pid: pid_t, number: Int) async -> HostWindow? {
        lookups += 1
        guard !fail.contains("ax"), let a = apps[pid], a.windows.contains(number), spareOf[number] == nil ? axLists(number) : spareListed(number), !axHides(pid), let w = wins[number] else { return nil }
        axSeen.insert(number)
        let dialog = spares[a.bundle] != nil && !activated.contains(pid)
        return HostWindow(number: number, fullScreen: w.fullScreen, canFullScreen: w.canFullScreen, resizable: w.resizable, minimized: w.minimized, role: dialog ? "AXWindow/AXDialog" : w.axRole ?? "AXWindow/AXStandardWindow", modal: appModal[pid] == number)
    }
    func frame(pid: pid_t, window: Int) async -> CGRect? {
        guard !fail.contains("ax"), let w = wins[window], w.pid == pid, !axCurrentOnly || onCurrent(window), !w.fullScreen else { return nil }
        return w.frame ?? Self.defaultFrame
    }
    // Accessibility's position and size: only a window on the current Space (when axCurrentOnly), never a full-screen
    // one, the app's own limits kept, a fixed-size window only moved; the app saves the frame it took.
    func setFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool) async -> Bool {
        calls.append("frame \(window) \(Int(frame.minX)),\(Int(frame.minY)) \(Int(frame.width))×\(Int(frame.height))\(size ? "" : " (moved)")")
        if axBusy(pid) { frameErrors[window] = -25200; return false } // (kAXErrorCannotComplete: its app still launching)
        guard !fail.contains("ax"), !fail.contains("frame"), var w = wins[window], w.pid == pid, !axCurrentOnly || onCurrent(window), !w.fullScreen else { return false }
        guard axSeen.contains(window) || (w.axRole == nil && axLists(window)) else { return false } // (Accessibility has no element for it)
        if axStale.contains(window) { frameErrors[window] = -25202; return false } // (kAXErrorInvalidUIElement)
        frameErrors[window] = nil
        var extent = (w.frame ?? Self.defaultFrame).size
        if size, w.resizable {
            extent = frame.size
            if let m = w.minSize { extent = CGSize(width: max(extent.width, m.width), height: max(extent.height, m.height)) }
            if let m = w.maxSize { extent = CGSize(width: min(extent.width, m.width), height: min(extent.height, m.height)) }
            if let r = apps[pid].flatMap({ aspect[$0.bundle] }), r > 0 {
                let width = min(extent.width, (extent.height * r).rounded(.down))
                extent = CGSize(width: width, height: (width / r).rounded(.down))
            }
        }
        if frameLag > 0 { lagging[window] = (w.frame ?? Self.defaultFrame, clock + frameLag) }
        if followsPosition, let source = w.spaces.first, let otherCurrent,
           Self.display.contains(CGPoint(x: frame.midX, y: frame.midY)) == otherDisplay.contains(source) {
            w.spaces = [otherDisplay.contains(source) ? current : otherCurrent]
        }
        w.frame = CGRect(origin: frame.origin, size: extent)
        wins[window] = w
        if let bundle = apps[pid]?.bundle { saved[bundle] = w.frame }
        await onSetFrame?()
        return true
    }
    // The window server's order of the windows raised (front to back): a window raised (its app activated with it) goes
    // in front of every other one; a window never raised isn't listed. Read by the order checks (screen-card-tests.swift).
    var raised: [Int] = []
    // `byRaise`: the on-screen list (`autoOnScreen`) in that order, front to back (the windows never raised behind, by
    // number). `unraisable`: windows whose raise doesn't take (their app's Accessibility doesn't list them yet: a window
    // made a moment ago and moved between Spaces by the bridge): its app activated, nothing reordered.
    var byRaise = false
    var unraisable: Set<Int> = []
    // `moveFronts`: a window moved into Margin's Space from a private Space comes in front of the others there and can
    // be raised from then on (the real screen's: a parked window switched in), as `raised` has it.
    var moveFronts = false
    // ...and `moveRaisable` false: still unraisable after it (the real screen, 2026-11-21 14:30:00: a pane's new window,
    // in front after its out and back, then neither its raise nor its copy brought it in front again).
    var moveRaisable = true
    // Whether window `a` is in front of window `b` by that order (nil: either never raised).
    func inFront(_ a: Int, of b: Int) -> Bool? {
        guard let ia = raised.firstIndex(of: a), let ib = raised.firstIndex(of: b) else { return nil }
        return ia < ib
    }
    func activate(pid: pid_t, window: Int, focus: NativeFocus?, stillWanted: () -> Bool) async -> Bool {
        guard stillWanted() else { return false }
        calls.append("activate \(pid) \(window)")
        if activateLag > 0 { await sleep(activateLag) }
        guard mayFocus(focus, pid, window) else { return false }
        if !unraisable.contains(window) {
            raised.removeAll { $0 == window }
            raised.insert(window, at: 0)
        }
        guard stillWanted() else { return false }
        activatedAt.append((pid, calls.count))
        activated.insert(pid)
        if activateShowsDesktop, let w = wins[window], w.pid == pid, w.priv == nil, w.spaces == [Self.desktop], current != Self.desktop {
            current = Self.desktop
            currentSince = clock
        }
        return apps[pid] != nil
    }
    func setFullScreen(pid: pid_t, window: Int, _ on: Bool) async -> Bool {
        calls.append("fullScreen \(on) \(window)")
        if axBusy(pid) {
            if on, let bundle = apps[pid]?.bundle, takesLate.contains(bundle), lateAsks[window] == nil, tookLate == 0 { lateAsks[window] = clock + lateTake; tookLate += 1 }
            return false
        }
        guard axReads(window), !fail.contains("ax") else { return false }
        return applyFullScreen(pid: pid, window: window, on)
    }
    // Full screen as macOS does it, whoever asked (Accessibility, or a Safari copy's setWindowState).
    @discardableResult func applyFullScreen(pid: pid_t, window: Int, _ on: Bool) -> Bool {
        guard wins[window]?.pid == pid else { return false }
        if on, wins[window]?.canFullScreen == true, wins[window]?.fullScreen == false, !fail.contains("fullScreen") { makeStrip(for: window) }
        if !on { dropStrip(of: window, asked: wins[window]?.fullScreen == false) }
        if on, wins[window]?.canFullScreen == true, !fail.contains("fullScreen") { makeToolbar(for: window) }
        if !on, wins[window]?.fullScreen == true { dropToolbar(of: window) }
        guard var w = wins[window], w.pid == pid else { return false }
        if on, !w.canFullScreen { return false } // (AXFullScreen isn't settable)
        if on {
            guard !w.fullScreen, !fail.contains("fullScreen") else { return true }
            if let a = apps[pid], desktopOnlyFullScreen.contains(a.bundle), w.priv == nil, w.spaces.contains(where: { tiles[$0] != nil }) { refusedAsks += 1; return true }
            if currentOnlyFullScreen, w.priv != nil || !w.spaces.contains(current) { refusedAsks += 1; return true }
            if let other = frontTakenAtAsk, frontTakenAsks > 0 { frontTakenAsks -= 1; front = other }
            if frontOnlyFullScreen, front != pid { refusedAsks += 1; return true }
            let space = nextId, tile = nextId + 1
            nextId += 2
            if staged {
                blank = false
                pending[window] = Pending(space: space, tile: tile, asked: clock)
                askedAt[window] = clock
                stagedSpaces.insert(space)
                w.fullScreen = true
                w.member = false
                w.memberFrame = nil
                wins[window] = w
                return true
            }
            tiles[space] = [tile]
            owner[space] = pid
            tileWindow[tile] = window
            w.fullScreen = true
            w.spaces = [space]
            w.priv = nil
            w.member = false
            w.memberFrame = nil
            if jumpOnFullScreen { current = space; currentSince = clock }
        } else {
            guard w.fullScreen, !fail.contains("exitFullScreen") else { return true }
            w.fullScreen = false
            if let p = pending.removeValue(forKey: window) { tiles[p.space] = nil; owner[p.space] = nil }
            if w.member {
                // (A member leaves full screen where it is: a normal window in that Space, or still parked.)
                w.member = false
                w.memberFrame = nil
                if w.priv != nil, exitUnparks { w.priv = nil; w.spaces = [Self.desktop] }
            } else {
                for (space, list) in tiles where list.contains(where: { tileWindow[$0] == window }) {
                    if w.tiled, exitLeavesTile, owner[space] != pid {
                        for t in list where tileWindow[t] == window { emptyTiles[t] = pid } // (left behind, empty)
                        continue
                    }
                    tiles[space] = list.filter { tileWindow[$0] != window }
                    if owner[space] == pid, tiles[space]?.isEmpty == true { tiles[space] = nil; owner[space] = nil } // macOS closes its own Space
                    else { relayFirstTwo(space) } // (a tile taken out: the first two laid out again)
                }
                for (t, n) in tileWindow where n == window { tileWindow[t] = nil; tileRects[t] = nil }
                w.tiled = false
                if w.priv == nil || exitUnparks { w.priv = nil; w.spaces = [Self.desktop] }
            }
        }
        wins[window] = w
        noteListing()
        return true
    }
    var fullScreenUnread: Set<Int> = [] // windows whose AXFullScreen doesn't read (set, it's taken)
    var fullScreenReportDelay: Double = 0 // Space listed before AXFullScreen reflects the change
    func isFullScreen(pid: pid_t, window: Int) async -> Bool? {
        guard axReads(window), !fullScreenUnread.contains(window), !fail.contains("ax") else { return nil }
        if let started = askedAt[window], clock - started < fullScreenReportDelay { return false }
        return wins[window].flatMap { $0.pid == pid ? $0.fullScreen : nil }
    }
    var main: [pid_t: Int] = [:] // the app's main window; none set: its last window
    var focused: [pid_t: Int] = [:] // its focused window; none set: none
    var axAppUnread = false // the app's main and focused windows don't read
    func mainWindow(pid: pid_t) async -> Int? {
        guard !axAppUnread, !axHides(pid), let n = main[pid] ?? apps[pid]?.windows.last(where: { toolbarHost($0) == nil }) else { return nil }
        return !axCurrentOnly || onCurrent(n) ? n : nil
    }
    var onFocusedRead: ((pid_t) -> Void)?
    func focusedWindow(pid: pid_t) async -> Int? {
        onFocusedRead?(pid)
        guard !axAppUnread, !axHides(pid), let n = focused[pid] else { return nil }
        return !axCurrentOnly || onCurrent(n) ? n : nil
    }
    func safariSidebar(pid: pid_t) async -> HostSidebar {
        guard sidebarKnown, let a = apps[pid] else { return .unknown }
        return a.sidebarOpen ? .open : .closed
    }
    func pressSafariSidebar(pid: pid_t) async -> Bool {
        calls.append("sidebar \(pid)")
        guard apps[pid] != nil else { return false }
        apps[pid]?.sidebarOpen.toggle()
        return true
    }
    func safariAutoShowsToolbar() -> Bool? { autoShow }

    // ---- the window server ----
    var serverExtra: [ServerWindow] = [] // windows only the window server lists (a small panel, another layer)
    func serverWindows(pid: pid_t) -> [ServerWindow]? {
        guard !fail.contains("server") else { return nil }
        let own = wins.keys.sorted().compactMap { n -> ServerWindow? in
            guard let w = wins[n], w.pid == pid, serverMade(n), let b = bounds(window: n) else { return nil }
            return ServerWindow(number: n, pid: pid, layer: layers[n] ?? 0, bounds: b, onScreen: onCurrent(n) && !orderedOut.contains(n) && !hiddenInFullScreen(n), alpha: transparentWindows.contains(n) ? 0 : 1)
        }
        return own + serverExtra.filter { $0.pid == pid }
    }
    // A full-screen window in a Space of its own: that Space's area less its reservation (Safari's with its sidebar open
    // doesn't take it); a member: the frame it had as it came in; Margin's window: the whole area.
    func bounds(window: Int) -> CGRect? {
        guard let w = wins[window] else { return nil }
        if hiddenBoundsDisappear && hidden.contains(w.pid) { return nil }
        if let h = toolbarHost(window) {
            guard let frame = bounds(window: h) else { return nil }
            if let app = apps[w.pid], clippedToolbar.contains(app.bundle) {
                return ChameleonSwitches.titleFrame(frame, flipped: true, clipped: !laidOutToolbar.contains(h))
            }
            if let app = apps[w.pid], attachedToolbar.contains(app.bundle) {
                return ChameleonSwitches.attachedFrame(frame, flipped: true).offsetBy(dx: 0, dy: toolbarOffset)
            }
            return CGRect(x: frame.minX, y: frame.minY - (isToolbarOut(h) ? 0 : Self.toolbarHeight), width: frame.width, height: Self.toolbarHeight)
        }
        if let lag = lagging[window], clock < lag.until { return lag.frame }
        if window == Self.marginWindow { return tilesOn ? tileBounds(Self.marginTile) : Self.display }
        if w.tiled, w.fullScreen, let t = tileOf(window) { return tileBounds(t) }
        if w.member, let f = w.memberFrame { return f }
        if let p = pending[window] { return p.framed ? (reservation[p.space] ?? .zero).inset(Self.display) : bornWindows.contains(window) ? Self.display : (w.frame ?? Self.defaultFrame) }
        guard w.fullScreen, w.priv == nil, let space = w.spaces.first, tiles[space] != nil else { return w.frame ?? Self.defaultFrame }
        let sidebar = apps[w.pid]?.sidebarOpen == true || apps[w.pid].map { noLayout.contains($0.bundle) } == true
        return (sidebar ? .zero : (reservation[space] ?? .zero)).inset(Self.display)
    }
    // As the real Mac (2026-11-17, check10): a Space destroyed in the same breath as a window's move out of it takes the
    // window with it. The window server still says it's where it was moved to, and a moment later it's in no Space at
    // all: at its frame, on no screen. `dropWithin`: a destroy this soon after the move does it (nil: never);
    // `dropNext`: this many next destroys do it whatever the gap; `dropAfter`: how long after the destroy it shows.
    var dropWithin: Double?
    var dropNext = 0
    var dropAfter = 0.1
    var movedOut: [Int: (space: UInt64, at: Double)] = [:] // each window's last move out of a Space: which, and when
    var dropAt: [Int: Double] = [:]
    var drops = 0
    // macOS finishing its own full-screen change after the window was moved out early: the window back in its own
    // Space, if that's still there, `rehomeAfter` after that move (nil: never), once.
    var rehomeAfter: Double?
    var rehomeAt: [Int: (space: UInt64, at: Double)] = [:]
    var rehomes = 0
    func noteDestroy(_ space: UInt64) {
        for (n, m) in movedOut where m.space == space {
            if dropNext > 0 { dropNext -= 1; dropAt[n] = clock + dropAfter } else if let within = dropWithin, clock - m.at < within { dropAt[n] = clock + dropAfter }
        }
    }
    // Every app's windows on screen now, front to back (nil: no list): what a test says is there.
    // `autoOnScreen`: none said: the windows of the current Space (Margin's first), none of them while the display shows
    // a Space that's gone (`blank`), nor a hidden app's, nor a minimized one (`minimized`).
    var onScreen: [ServerWindow]?
    var autoOnScreen = false
    var minimized: Set<Int> = []
    var away = false
    var onScreenRead: (() -> Void)? // (run as the list is read: a Space change under way meanwhile)
    var serverSpaces: [Int: [UInt64]] = [:] // the Spaces read for windows only the on-screen list has
    // `listDrops`: the on-screen list leaves a window out this many next reads though it's on screen (its own read says
    // so: `windowOnScreen`). `ownReads`: how many times a window's own read was asked.
    var listDrops: [Int: Int] = [:]
    var ownReads = 0
    func shows(_ n: Int) -> Bool { if let h = toolbarHost(n) { return shows(h) }; return !blank && !orderedOut.contains(n) && !hiddenInFullScreen(n) && (wins[n].map { $0.priv == nil && $0.spaces.contains(current) && !hidden.contains($0.pid) && !minimized.contains(n) } ?? false) }
    func onScreenWindows() -> [ServerWindow]? {
        onScreenRead?()
        if let onScreen { return onScreen }
        guard autoOnScreen else { return nil }
        if blank { return [] }
        let dropped = Set(listDrops.filter { $0.value > 0 }.keys)
        for n in dropped { listDrops[n]? -= 1 }
        let rank = { (n: Int) in self.byRaise ? self.raised.firstIndex(of: n) ?? Int.max : 0 }
        return wins.keys.sorted { (rank($0), $0) < (rank($1), $1) }.filter { n in shows(n) && !dropped.contains(n) }
            .compactMap { n in bounds(window: n).map { ServerWindow(number: n, pid: wins[n]?.pid ?? 0, layer: n == Self.marginWindow ? 1 : 0, bounds: $0, alpha: transparentWindows.contains(n) ? 0 : 1) } }
    }
    // Ordered in, as the window server says it: never one ordered out (closed and kept, a question's own NSWindow), one
    // minimized, or a launch's spare (never ordered in: Dictionary's, 2026-11-15).
    func orderedIn(window: Int) -> Bool? {
        guard wins[window] != nil else { return nil }
        return !orderedOut.contains(window) && !minimized.contains(window) && spareOf[window] == nil
    }
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)? {
        ownReads += 1
        guard autoOnScreen, wins[number] != nil else { return nil }
        return (shows(number), 1)
    }
    func screenAway() -> Bool { away }
    func currentSpaces() -> [String]? { ["\(current)\(blank ? " (not listed)" : "")"] }
    func spaces(window: Int) -> [UInt64]? {
        if let h = toolbarHost(window) { return spaces(window: h) }
        if wins[window] == nil, let s = serverSpaces[window] { return s }
        if let at = dropAt[window], clock >= at {
            dropAt[window] = nil
            landing[window] = nil
            wins[window]?.spaces = []
            wins[window]?.priv = nil
            drops += 1
        }
        if let r = rehomeAt[window], clock >= r.at {
            rehomeAt[window] = nil
            if tiles[r.space] != nil { wins[window]?.spaces = [r.space]; wins[window]?.priv = nil; rehomes += 1 }
        }
        if let l = landing[window], clock < l.until { return l.spaces }
        return wins[window].map { $0.priv != nil ? [] : $0.spaces }
    }
    func spaceType(_ space: UInt64) -> Int? { tiles[space] != nil ? 4 : (space == Self.desktop || (otherCurrent != nil && space == 700) ? 0 : nil) }
    func spaceExists(_ space: UInt64) -> Bool? { spaceType(space) != nil }
    func currentSpace(onDisplayOf space: UInt64) -> UInt64? {
        otherDisplay.contains(space) ? otherCurrent ?? current : current
    }
    var beforeSelection: (() -> Void)?
    func setCurrentSpace(_ space: UInt64, from origin: UInt64, launchDesktop: UInt64?) -> Bool {
        beforeSelection?()
        guard currentSpace(onDisplayOf: space) == origin, otherDisplay.contains(space) == otherDisplay.contains(origin),
              spaceType(origin) == (origin == launchDesktop ? 0 : 4),
              spaceType(space) == (space == launchDesktop ? 0 : 4) else { return false }
        return setCurrentSpace(space)
    }
    func setCurrentSpace(_ space: UInt64) -> Bool {
        calls.append("current \(space)")
        guard !fail.contains("setCurrent") else { return false }
        current = space
        currentSince = clock
        if space == Self.marginSpace, !blankUntilPlaced { blank = false }
        return true
    }
    func desktop(onDisplayOf space: UInt64) -> UInt64? {
        otherCurrent != nil && otherDisplay.contains(space) ? 700 : Self.desktop
    }
    // (No owner and no window in it: an emptied Space, or Margin's after its window went.)
    func ownerlessFullScreenSpaces() -> [UInt64]? {
        // (A placeholder tile in it, an app's or a killed Margin's, keeps it from reading as ownerless: the real read counts tiles.)
        tiles.keys.filter { space in owner[space] == nil && !theirSpaces.contains(space) && !wins.values.contains { $0.priv == nil && $0.spaces.contains(space) }
            && !(tiles[space] ?? []).contains(where: { placeholders.contains($0) }) }.sorted()
    }
    func listedFullScreenSpaces() -> [UInt64]? { tiles.keys.sorted() }
    // (No owner, its tiles or not; never the person's own.)
    func unownedFullScreenSpaces() -> [UInt64]? { tiles.keys.filter { owner[$0] == nil && !theirSpaces.contains($0) }.sorted() }
    // (A placeholder's window is no app's: not listed here, as the window server's own isn't a running app's.)
    var ownerRead: ((Int, pid_t?) -> pid_t?)?
    func windowOwner(_ window: Int) -> pid_t? {
        guard !fail.contains("windowOwner") else { return nil }
        let pid = wins[window]?.pid
        if let ownerRead { return ownerRead(window, pid) }
        return pid
    }
    func destroyFullScreenSpace(_ space: UInt64) -> Bool {
        calls.append("destroy \(space)")
        guard !fail.contains("destroy") else { return true }
        destroyedAt[space] = clock
        noteDestroy(space)
        for (n, p) in pending where p.space == space {
            // (Destroyed before its window had the page frame: full screen where it is, at the display's whole size.)
            if !p.framed { destroyedBeforeFrame += 1; wins[n]?.member = true; wins[n]?.memberFrame = Self.display }
            // (Once macOS has brought the window into it, its change has nothing more to do with a Space that's gone.
            // Before: it goes on, and brings the window into no Space: `advance`.)
            if p.deliveredAt != nil { pending[n] = nil }
        }
        if current == space { dropped += 1; current = Self.desktop }
        if wins.values.contains(where: { $0.priv == nil && $0.spaces.contains(space) }) { destroyedWithWindows += 1 }
        tiles[space] = nil
        owner[space] = nil
        noteListing()
        return true
    }
    // (The helper's run: each Space it's given leaves the list, as the window manager removes it when the helper exits.)
    var gatheredSpaces: [UInt64] = [] // the Spaces the sweep's gathering made
    func sweepSpaces(_ spaces: [UInt64]) async -> Bool {
        calls.append("sweep \(spaces.map(String.init).joined(separator: ","))")
        guard !fail.contains("sweep") else { return false }
        // (The helper's gathering, SpaceSweep.swift: two or more holding placeholder tiles, every one moved into a new
        // Space of the helper's own, left listed with only them; the emptied ones then swept as the empty ones.)
        let held = spaces.filter { !(tiles[$0] ?? []).isEmpty }
        if held.count >= 2 {
            let gathered = (tiles.keys.max() ?? 9000) + 1
            tiles[gathered] = held.flatMap { tiles[$0] ?? [] }
            for space in held { tiles[space] = [] }
            gatheredSpaces.append(gathered)
        }
        for space in spaces where (tiles[space] ?? []).isEmpty { tiles[space] = nil; owner[space] = nil }
        noteListing()
        return true
    }
    func reserve(_ edges: SlotEdges, space: UInt64) -> Bool {
        calls.append("reserve \(edges.text)")
        if let old = reservation[space], old.left + old.right != edges.left + edges.right,
           let tile = tiles[space]?.first, let n = tileWindow[tile], toolbarOf[n] != nil {
            laidOutToolbar.insert(n)
        }
        reservation[space] = edges
        reserves.append((space, edges))
        for (n, p) in pending where p.space == space && p.reservedAt == nil { pending[n]?.reservedAt = clock; if p.deliveredAt == nil { reservedEarly.insert(n) } }
        return true
    }
    func reserved(space: UInt64) -> SlotEdges? { reservation[space] ?? .zero }

    // ---- parking, members ----
    func createPrivateSpace() -> UInt64? { let s = nextId; nextId += 1; privates.insert(s); return s }
    func move(window: Int, to space: UInt64) -> Bool {
        calls.append("move \(window) \(space)")
        if let h = toolbarHost(window) { return move(window: h, to: space) }
        if moveFronts, space == Self.marginSpace, let w = wins[window], w.priv != nil || w.spaces.contains(where: { privates.contains($0) }) {
            if moveRaisable { unraisable.remove(window) }; raised.removeAll { $0 == window }; raised.insert(window, at: 0)
        }
        guard var w = wins[window], !(fail.contains("moveIn") && space == Self.marginSpace), !(noMoveIn.contains(window) && space == Self.marginSpace) else { return false }
        let before = spaces(window: window) ?? []
        if let from = pending[window]?.space ?? w.priv ?? w.spaces.first(where: { $0 != space && tiles[$0] != nil }) { movedOut[window] = (from, clock) }
        if let after = rehomeAfter, rehomes == 0, space == Self.marginSpace, let from = pending[window]?.space ?? w.spaces.first(where: { $0 != space && tiles[$0] != nil && owner[$0] == w.pid }) {
            rehomeAt[window] = (from, clock + after)
        }
        if let p = pending[window], !privates.contains(space), tiles[space] != nil {
            // (A member here at the bounds it has now. macOS's own change goes on: moved in before macOS brought it into
            // its own Space, it's taken there when that comes; after, it stays.)
            if p.deliveredAt == nil { movedBeforeDelivery += 1 } else { pending[window]?.movedOut = true }
            if !p.framed { movedBeforeFrame += 1 }
            let loses = moveLosesFrame > 0
            if loses { moveLosesFrame -= 1 }
            w.memberFrame = p.framed && !loses ? (reservation[p.space] ?? .zero).inset(Self.display) : Self.display
            w.member = true
            w.priv = nil
            w.spaces = [space]
            arrivedAt[window] = clock
            wins[window] = w
            if moveLag > 0 { landing[window] = (before, clock + moveLag) }
            return true
        }
        if w.tiled, rejoinRelays || (rejoinRelaysOnce && relayPending), w.priv != nil, !privates.contains(space), let t = tileOf(window), tiles[space]?.firstIndex(of: t) == 1 {
            w.priv = nil
            w.spaces = [space]
            wins[window] = w
            relayFirstTwo(space)
            relayPending = false // (its own laying out again doesn't arm the next)
            return true
        }
        if privates.contains(space) {
            guard !fail.contains("park"), !unparkable.contains(window) else { return false }
            w.priv = space
            if apps[w.pid].map({ staleOnLeave.contains($0.bundle) }) == true { axStale.insert(window) }
        } else {
            // A full-screen window brought into another full-screen Space: a member there, at the frame it had (a tiled one
            // is back with its tile, which never left).
            if w.fullScreen, !w.member, !w.tiled, tiles[space] != nil {
                w.memberFrame = moveLosesFrame > 0 ? Self.display : bounds(window: window)
                if moveLosesFrame > 0 { moveLosesFrame -= 1 }
                w.member = true
            }
            w.priv = nil
            w.spaces = [space]
            arrivedAt[window] = clock
        }
        wins[window] = w
        if moveLag > 0 { landing[window] = (before, clock + moveLag) }
        return true
    }
    func destroyPrivateSpace(_ space: UInt64) -> Bool { noteDestroy(space); return privates.remove(space) != nil }

    // ---- the freeze, outside opens ----
    func freeze() -> Bool { if fail.contains("freeze") { return false }; onFreeze?(); freezes += 1; frozen = true; frozenSince = clock; return true }
    func reveal() { onReveal?(); reveals += 1; frozen = false; if let s = frozenSince { frozenFor.append(clock - s) }; frozenSince = nil }
    var freezeLive: Bool { frozen }
    func watchOpens(pid: pid_t, _ heard: @escaping (Int32) -> Void) -> Bool { listeners[pid] = heard; return true }
    func stopWatchingOpens(pid: pid_t) { listeners[pid] = nil }
    func openFromOutside(_ pid: pid_t) {
        listeners[pid]?(HostCalls.openRequestCode)
        apps[pid]?.policy = .regular
        listeners[pid]?(HostCalls.promotedCode)
    }

    // ---- the tiles (live resize), as the kit measured them (2026-11-17, /tmp/margin-toolbar-test/live-resize/opt4) ----
    // A full-screen Space's tiles in its layout's order (`tiles`, above), each with its window (`tileWindow`) and its rect
    // (`tileRects`: the display's points from its top left, the menu bar's band in; none set: the display's whole). A
    // full-screen window is that band below its tile's top. A Space takes `Max Tile Config` tiles (2 for a new one: a
    // tile moved in past it isn't taken); a tile moved in or taken out lays the first two of its layout out again (a
    // split's halves: their rects wiped); rects may overlap. Off (`tilesOn` false): every older check runs as before.
    var tilesOn = false
    var tileRects: [UInt64: CGRect] = [:]
    var maxTileConfig: [UInt64: Int] = [:]
    var limitIgnored = false // the Space's tile limit never takes (the launch check fails)
    var rectsIgnored = false // a tile's rect never takes (its window stays where its layout put it)
    var moveRefused = false // the bridge's tile move is sent and nothing moves
    var groupSync: [Int?] = []
    var liveResizing: [UInt64: Bool] = [:]
    var relaid = 0 // layouts laid out again by a tile change
    var placeholders: Set<UInt64> = [] // tiles left with no window by an app that was killed
    // A tiled window out of full screen leaves its tile in that Space, empty, until its app quits (the real Mac,
    // 2026-11-17 23:32: Margin's Space outlived Margin's quit with such a tile in it). Off: the tile goes with it.
    var exitLeavesTile = true
    var closeLeavesPlaceholder = true // a tiled window its app closed leaves a placeholder window in its tile (off: the tile goes)
    // A tiled window that's its layout's second coming back into that Space (a switch) lays the first two out again (the
    // real Mac, 2026-11-17 23:31:42: Chameleon 1, the second tile of Margin's Space, at a third's width as it was shown).
    var rejoinRelays = false
    var rejoinRelaysOnce = false // ...only the first time after a tile came into or left that Space (the real Mac, 23:52)
    var relayPending = false
    var onReveal: (() -> Void)?
    var onFreeze: (() -> Void)?
    var emptyTiles: [UInt64: pid_t] = [:]
    // An app that answers each sizing of its tile with a window of its own at the tile's rect, `helperAfter` later, closed
    // `helperLife` after that; the close lays the first two of the Space out again, Margin's window told it narrowed
    // (`onRelaid`: MarginWindowController's windowDidResize). Weather on the real Mac, 2026-11-18 13:30: 54 rounds in 18 s.
    var answersResize: Set<String> = []
    var helperAfter = 0.15, helperLife = 0.2
    var helpers: [(open: Double, close: Double, pid: pid_t, space: UInt64, rect: CGRect, number: Int?)] = []
    var helpersMade = 0
    var onRelaid: (() -> Void)?
    func advanceHelpers() {
        for i in helpers.indices {
            if helpers[i].number == nil, clock + 1e-9 >= helpers[i].open {
                let n = nextWindow
                nextWindow += 1
                wins[n] = Win(pid: helpers[i].pid, spaces: [helpers[i].space], frame: helpers[i].rect)
                apps[helpers[i].pid]?.windows.append(n)
                helpers[i].number = n
                helpersMade += 1
            }
            if let n = helpers[i].number, clock + 1e-9 >= helpers[i].close {
                wins[n] = nil
                apps[helpers[i].pid]?.windows.removeAll { $0 == n }
                onDestroyed?(helpers[i].pid, n)
                relayFirstTwo(helpers[i].space)
                onRelaid?()
                helpers[i].open = .infinity
            }
        }
        helpers.removeAll { $0.open == .infinity }
    }
    static let tileDisplay = CGRect(x: 0, y: 0, width: 1512, height: 982), band: CGFloat = 33
    func tileOf(_ window: Int) -> UInt64? { tileWindow.first { e in e.value == window && tiles.values.contains { $0.contains(e.key) } }?.key }
    var extraTitleBand: Set<String> = []
    func tileBounds(_ t: UInt64) -> CGRect {
        let r = tileRects[t] ?? Self.tileDisplay
        let bundle = tileWindow[t].flatMap { wins[$0] }.flatMap { apps[$0.pid]?.bundle }
        let inset = Self.band + (bundle.map(extraTitleBand.contains) == true ? 30 : 0)
        return CGRect(x: r.minX, y: r.minY + inset, width: r.width, height: r.height - inset)
    }
    func relayFirstTwo(_ space: UInt64) {
        guard tilesOn, let list = tiles[space], !list.isEmpty else { return }
        relaid += 1
        relayPending = true
        let full = Self.tileDisplay
        if list.count == 1 { tileRects[list[0]] = full; return }
        let half = ((full.width - 12) / 2).rounded(.down)
        tileRects[list[0]] = CGRect(x: 0, y: 0, width: half, height: full.height)
        tileRects[list[1]] = CGRect(x: full.width - half, y: 0, width: half, height: full.height)
    }
    var tilesAvailable: Bool { tilesOn }
    func tiles(of space: UInt64) -> [UInt64]? { tilesOn ? tiles[space] : nil }
    func tileRect(_ tile: UInt64) -> CGRect? { tilesOn && tiles.values.contains { $0.contains(tile) } ? tileRects[tile] ?? Self.tileDisplay : nil }
    func tileWindow(_ tile: UInt64) -> Int? { tilesOn ? tileWindow[tile] : nil }
    // A tile's `SizeConstraints`' minimum: its window's app's own (`minSize`), as AppKit gives it (the real Mac, 2026-11-18:
    // Chameleon's contentMinSize 1100×500 read back exactly, Weather's 1048×640). `minUnread`: none said.
    var minUnread = false
    var minUnreadParked = false // ...none while its window is parked (a private Space)
    func tileMinSize(_ tile: UInt64) -> CGSize? {
        guard tilesOn, !minUnread, let n = tileWindow[tile], let pid = wins[n]?.pid, let bundle = apps[pid]?.bundle else { return nil }
        if minUnreadParked, wins[n]?.priv != nil { return nil }
        return minSize[bundle]
    }
    func maxTiles(of space: UInt64) -> Int? { tilesOn && tiles[space] != nil ? maxTileConfig[space] ?? 2 : nil }
    func setMaxTiles(_ space: UInt64, _ count: Int) -> Bool {
        calls.append("maxTiles \(space) \(count)")
        guard tilesOn else { return false }
        if !limitIgnored { maxTileConfig[space] = count }
        return true
    }
    // A tiled window that takes this long to reach its tile's new rect (its app laying itself out again: a Safari page),
    // its old bounds until then; and when each tile's rect was set (on the clock).
    var tileLag: [Int: Double] = [:]
    var tileRectTimes: [(tile: UInt64, at: Double)] = []
    func setTileRect(_ tile: UInt64, _ rect: CGRect) -> Bool {
        calls.append("tileRect \(tile) \(Int(rect.minX)),\(Int(rect.minY)) \(Int(rect.width))×\(Int(rect.height))")
        guard tilesOn else { return false }
        tileRectTimes.append((tile, clock))
        if let n = tileWindow[tile], let lag = tileLag[n], let old = bounds(window: n) { lagging[n] = (old, clock + lag) }
        if !rectsIgnored, let n = tileWindow[tile], toolbarOf[n] != nil, let old = tileRects[tile],
           old.width != rect.width, old.width > Self.tileDisplay.width / 2 { laidOutToolbar.insert(n) }
        if !rectsIgnored { tileRects[tile] = rect }
        if let n = tileWindow[tile], let pid = wins[n]?.pid, let bundle = apps[pid]?.bundle, answersResize.contains(bundle),
           let space = tiles.first(where: { $0.value.contains(tile) })?.key {
            helpers.append((clock + helperAfter, clock + helperAfter + helperLife, pid, space, rect, nil))
        }
        if !rectsIgnored, ejectsBelowMinimum, let n = tileWindow[tile], let pid = wins[n]?.pid, let bundle = apps[pid]?.bundle, let m = minSize[bundle],
           rect.width < m.width - 0.5, let space = tiles.first(where: { $0.value.contains(tile) })?.key, owner[space] != pid {
            belowMinimum += 1
            eject(n, from: tile)
        }
        return true
    }
    // A tiled window sent a rect narrower than its own minimum leaves its tile for a full-screen Space of its own, still
    // full screen, at the whole area, as Weather did on the real Mac (2026-11-18 09:43: 24 ms after its tile was sent
    // 1046 wide, its minimum 1048 by its tile; 09:08, three times in one session): its tile leaves Margin's Space (the
    // first two there laid out again), a new Space its app owns holds a new tile with it. Margin's Space stays current.
    var ejectsBelowMinimum = true
    var belowMinimum = 0 // rects sent narrower than their window's minimum
    var ejections = 0
    func eject(_ n: Int, from tile: UInt64) {
        guard var w = wins[n] else { return }
        for (space, list) in tiles where list.contains(tile) { tiles[space] = list.filter { $0 != tile }; relayFirstTwo(space) }
        tileWindow[tile] = nil
        tileRects[tile] = nil
        let space = nextId, own = nextId + 1
        nextId += 2
        tiles[space] = [own]
        owner[space] = w.pid
        tileWindow[own] = n
        w.tiled = false
        w.member = false
        w.memberFrame = nil
        w.priv = nil
        w.fullScreen = true
        w.spaces = [space]
        wins[n] = w
        ejections += 1
        noteListing()
    }
    func moveTile(_ tile: UInt64, to space: UInt64, index: Int) -> Bool {
        calls.append("moveTile \(tile) \(space) \(index)")
        guard tilesOn else { return false }
        if anchorsOn, !moveRefused, var same = tiles[space], let at = same.firstIndex(of: tile) {
            same.remove(at: at)
            same.insert(tile, at: min(index, same.count))
            tiles[space] = same
            relayFirstTwo(space)
            return true
        }
        guard !moveRefused, let from = tiles.first(where: { $0.value.contains(tile) })?.key, from != space, var list = tiles[space], list.count + 1 <= maxTileConfig[space] ?? 2 else { return true }
        tiles[from] = tiles[from]?.filter { $0 != tile }
        list.insert(tile, at: min(index, list.count))
        tiles[space] = list
        if let n = tileWindow[tile], var w = wins[n] {
            let before = spaces(window: n) ?? []
            if pending[n] != nil { pending[n]?.movedOut = true }
            movedOut[n] = (from, clock)
            w.tiled = true
            w.member = false
            w.memberFrame = nil
            w.priv = nil
            w.spaces = [space]
            arrivedAt[n] = clock
            wins[n] = w
            if moveLag > 0 { landing[n] = (before, clock + moveLag) }
        }
        relayFirstTwo(space)
        if marginBackAfter > 0, space == Self.marginSpace {
            lagging[Self.marginWindow] = (CGRect(x: 0, y: 0, width: ((Self.display.width - 12) / 2).rounded(.down), height: Self.display.height), clock + marginBackAfter)
        }
        noteListing()
        return true
    }
    func destroyTile(_ tile: UInt64) -> Bool {
        calls.append("destroyTile \(tile)")
        guard tilesOn else { return false }
        for (space, list) in tiles where list.contains(tile) { tiles[space] = list.filter { $0 != tile }; relayFirstTwo(space) }
        if let n = tileWindow[tile], placeholders.contains(tile), let w = wins[n] { wins[n] = nil; apps[w.pid]?.windows.removeAll { $0 == n } }
        if let n = tileWindow[tile], wins[n] != nil, emptyTiles[tile] == nil { destroyedWithWindows += 1 }
        emptyTiles[tile] = nil
        tileWindow[tile] = nil
        tileRects[tile] = nil
        placeholders.remove(tile)
        return true
    }
    // The anchors (the real Mac, 2026-11-18, /tmp/margin-toolbar-test/live-resize/opt5 a2): an empty tile made through the
    // bridge comes at its Space's layout's end with no window (the first two laid out again), drawing nothing; a tile
    // moved within its own Space goes to that index (the first two laid out again). `anchorsOn` false: not available.
    var anchorsOn = false
    var anchorsAvailable: Bool { tilesOn && anchorsOn }
    var createRefused = false // sent, nothing made
    func createTile(in space: UInt64) -> UInt64? {
        calls.append("createTile \(space)")
        guard tilesOn, anchorsOn, var list = tiles[space] else { return nil }
        if createRefused { return 0 }
        guard list.count + 1 <= maxTileConfig[space] ?? 2 else { return 0 }
        let t = nextId
        nextId += 1
        list.append(t)
        tiles[space] = list
        relayFirstTwo(space)
        return t
    }
    func setLiveResizing(_ space: UInt64, _ on: Bool) -> Bool {
        calls.append("liveResizing \(space) \(on)")
        guard tilesOn else { return false }
        liveResizing[space] = on
        return true
    }
    // An app killed (SIGKILL): its windows go, its tiles in another app's Space stay as placeholders (a window number of
    // their own, none of the app's), its own Spaces go.
    func killApp(_ pid: pid_t) {
        guard let a = apps.removeValue(forKey: pid) else { return }
        let itsSpaces = Set(owner.filter { $0.value == pid }.map(\.key))
        for n in a.windows {
            for (t, w) in tileWindow where w == n {
                if tiles.contains(where: { !itsSpaces.contains($0.key) && $0.value.contains(t) }) { tileWindow[t] = nextWindow; nextWindow += 1; placeholders.insert(t) } else { tileWindow[t] = nil }
            }
            wins[n] = nil
        }
        for (space, p) in owner where p == pid { tiles[space] = nil; owner[space] = nil }
        noteListing()
        onAppQuit?(pid)
    }
    // Margin killed: its Space stays with no owner, the hosted tiles and its own tile, empty (the real Mac, 2026-11-18
    // 01:15: a placeholder kept that Space from going until it was destroyed); the hosted ones laid out as a split, seen.
    func marginKilled() {
        for (space, list) in tiles where list.contains(Self.marginTile) { relayFirstTwo(space); _ = space }
        tileWindow[Self.marginTile] = nextWindow
        nextWindow += 1
        placeholders.insert(Self.marginTile)
        wins[Self.marginWindow] = nil
        owner[Self.marginSpace] = nil
    }

    // The hosted windows in Margin's Space now (its members and window-mode windows).
    var inMargin: [Int] { wins.keys.filter { $0 != Self.marginWindow && wins[$0]?.priv == nil && wins[$0]?.spaces == [Self.marginSpace] }.sorted() }

    // Margin's window taken out of full screen by macOS (the green button): it goes to the Desktop, its Space stays with
    // the members in it (Margin's pid its owner).
    func marginLeavesFullScreen() {
        wins[Self.marginWindow]?.spaces = [Self.desktop]
        tiles[Self.marginSpace] = []
        current = Self.desktop
    }
    // ...and back in (the stand-in keeps its Space's number). Its Space destroyed meanwhile (its display gone): a new
    // one, as macOS makes it, nothing reserved, room for two tiles, the default spacing.
    func marginEntersFullScreen() {
        if tiles[Self.marginSpace] == nil {
            reservation[Self.marginSpace] = nil
            maxTileConfig[Self.marginSpace] = nil
            spacing = CGSize(width: 12, height: 12)
        }
        tiles[Self.marginSpace] = [Self.marginTile]
        wins[Self.marginWindow]?.spaces = [Self.marginSpace]
        current = Self.marginSpace
        noteListing()
    }

    // A window closed by its app (a Safari copy's closeWindow): its own full-screen Space goes with it.
    // Apps that keep a window after its close (an NSWindow not released when closed: every Chameleon's, many real apps'):
    // the window server lists it a while yet, off screen, a full-screen one at its normal frame in no Space, a window-mode
    // one where it was; Accessibility no longer has it, its element destroyed (told: `onDestroyed`). The real Mac,
    // 2026-11-17 19:04 (Chameleon's windowless close: "74324 in [9158] → in no Space", its bounds 260,220 900×560).
    var keepsClosed: Set<String> = []
    var closedWins: Set<Int> = []
    var onDestroyed: ((pid_t, Int) -> Void)?
    func closeWindow(_ n: Int) {
        guard var w = wins[n] else { return }
        for (space, list) in tiles where list.contains(where: { tileWindow[$0] == n }) {
            // (A tiled window its app closed, in another app's Space: its tile stays with a placeholder window of its own,
            // its app's, at the tile's rect: the real Mac, 2026-11-18 01:19.)
            if w.tiled, closeLeavesPlaceholder, owner[space] != w.pid, let t = list.first(where: { tileWindow[$0] == n }) {
                let ph = nextWindow
                nextWindow += 1
                tileWindow[t] = ph
                placeholders.insert(t)
                wins[ph] = Win(pid: w.pid, spaces: [space], frame: tileRects[t] ?? Self.tileDisplay)
                apps[w.pid]?.windows.append(ph)
                continue
            }
            tiles[space] = list.filter { tileWindow[$0] != n }
            if owner[space] == w.pid, tiles[space]?.isEmpty == true { tiles[space] = nil; owner[space] = nil } else { relayFirstTwo(space) }
        }
        w.tiled = false
        apps[w.pid]?.windows.removeAll { $0 == n }
        if let a = apps[w.pid], let after = quitsAfterLastClose[a.bundle], a.policy == .regular, !a.windows.contains(where: { wins[$0] != nil && !closedWins.contains($0) && $0 != n }) {
            uikitQuits[w.pid] = clock + after
            terminating.insert(w.pid)
        }
        if let bundle = apps[w.pid]?.bundle, keepsClosed.contains(bundle) {
            if w.fullScreen || w.member { w.spaces = [] }
            w.priv = nil
            w.fullScreen = false
            w.member = false
            w.memberFrame = nil
            wins[n] = w
            closedWins.insert(n)
            orderedOut.insert(n)
        } else {
            wins[n] = nil
        }
        noteListing()
        onDestroyed?(w.pid, n)
    }
}

// A Safari profile's copy as the engine asks it (HostedSession's newWindow, setWindowState, closeWindow): the windows
// it makes open on the Desktop (a normal window can't open in Margin's full-screen Space), with the copy's own ids.
final class FakeSafariCopy {
    let world: FakeHostWorld
    let pid: () -> pid_t?
    var asked: [String?] = []
    var closed: [Int] = []
    var fullScreens: [String] = [] // "<id> on|off"
    var closesOnlyNormal = false // Safari closes only a normal window (not full screen), as seen at quit 2026-11-15; one parked in a private Space too (2026-12-10: the woken windows, closed there by their copy)
    var closedAs: [String] = [] // each window as it was asked to close: "normal", "normal, parked" or "full screen"
    var windowOf: [Int: Int] = [:] // the copy's id → the window server's number
    var nextId = 7914
    var makesWindow = true // Safari makes the window it's asked for
    var answersFullScreen = true // the copy asks Safari (false: not linked, busy)
    var fullScreenWorks = true // Safari's window goes full screen when asked
    var exitWorks = true // …and out of it when asked (false: the copy answers, Safari's window stays as it is)
    var ignoresEntries = 0 // this many asks into full screen answered and not done (Safari mid-change), then done
    var busyAsks = 0 // this many asks not taken by the copy (busy with another call for the window), then taken
    var answersAfter = 0.0 // its asks into full screen read this late (Safari's extension slow under load), then done
    var closes = true // the copy closes a window when asked
    var bounds: CGRect? = CGRect(x: 100, y: 100, width: 800, height: 600) // as its `windows` list has a new window
    var windowFrame: CGRect? // where Safari opens it (none: at `bounds`)
    var opensIn: UInt64? // the Space Safari opens it in (none: the Desktop; a full-screen one current a moment, 2026-11-20)
    var extraOnRequest: [ServerWindow] = [] // other windows Safari makes at that moment (the window server lists them)
    init(_ world: FakeHostWorld, pid: @escaping () -> pid_t?) { self.world = world; self.pid = pid }
    func wire(_ e: HostEngine) {
        e.requestSafariWindow = { [unowned self] p in self.request(p) }
        e.closeSafariWindow = { [unowned self] _, id in self.close(id) }
        e.safariFullScreen = { [weak self] _, id, on in
            guard let self else { return false }
            // The reply races the host's timeout. Advance in frames so a
            // late reply cannot jump the fake clock straight past the cap
            // between two iterations of the host's wait.
            if on, self.answersAfter > 0 { await self.world.pass(self.answersAfter, frame: 0.25) }
            return self.fullScreen(id, on)
        }
    }
    func request(_ profile: String?) -> HostSafariWindow? {
        asked.append(profile)
        guard let pid = pid() else { return nil }
        let id = nextId
        nextId += 1
        world.serverExtra += extraOnRequest
        if makesWindow {
            let n = world.nextWindow
            world.nextWindow += 1
            world.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [opensIn ?? FakeHostWorld.desktop], frame: windowFrame ?? bounds)
            world.apps[pid]?.windows.append(n)
            windowOf[id] = n
        }
        return HostSafariWindow(id: id, bounds: bounds)
    }
    func close(_ id: Int) -> Bool {
        closed.append(id)
        world.calls.append("copy close \(id)")
        guard closes else { return false }
        if let n = windowOf[id], let w = world.wins[n] {
            let state = w.fullScreen ? "full screen" : w.priv != nil ? "normal, parked" : "normal"
            closedAs.append(state)
            if closesOnlyNormal, w.fullScreen { return true } // (asked; Safari doesn't)
        }
        if let n = windowOf.removeValue(forKey: id) { world.closeWindow(n) }
        return true
    }
    func fullScreen(_ id: Int, _ on: Bool) -> Bool {
        fullScreens.append("\(id) \(on ? "on" : "off")")
        world.calls.append("copy fullScreen \(id) \(on)")
        guard answersFullScreen, let n = windowOf[id], let p = world.wins[n]?.pid else { return false }
        if busyAsks > 0 { busyAsks -= 1; return false }
        if on, ignoresEntries > 0 { ignoresEntries -= 1; return true }
        if on ? fullScreenWorks : exitWorks { world.applyFullScreen(pid: p, window: n, on) }
        return true
    }
    // Whether the window it made for `id` is still open.
    func isOpen(_ id: Int) -> Bool { windowOf[id].map { world.wins[$0] != nil } ?? false }
}

// The host's private calls, by name (a fake resolver: only lookups, nothing is called).
final class HostFakeResolver: PrivateResolver, @unchecked Sendable {
    var version = "27.2.1"
    var build: String? = "26B131"
    var frameworks = Set(PrivateFramework.allCases)
    var functions = Set(HostCalls.skyFunctions + HostCalls.launchFunctions + HostCalls.launchKeys + HostCalls.noteFunctions + HostCalls.tileFunctions
                        + HostCalls.activeFunctions + HostCalls.processFunctions + HostCalls.directFunctions)
    var encodings = Dictionary(uniqueKeysWithValues: (HostCalls.selectors + HostCalls.tileSelectors + HostCalls.anchorSelectors).map { ($0.label, $0.encoding) })
    var hasClass = true
    var tileClasses = Set(HostCalls.tileClasses + [HostCalls.createTileClass])
    func open(_ framework: PrivateFramework) -> Bool { frameworks.contains(framework) }
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        guard frameworks.contains(framework), functions.contains(name) else { return nil }
        return UnsafeRawPointer(bitPattern: 0x1000) // never called
    }
    func objcClass(_ name: String) -> AnyClass? { (hasClass && name == HostCalls.destroyClass) || tileClasses.contains(name) ? NSObject.self : nil }
    func responds(_ className: String, _ selector: String) -> Bool { (className == HostCalls.destroyClass ? hasClass : tileClasses.contains(className)) && encodings["\(className) -\(selector)"] != nil }
    func typeEncoding(_ className: String, _ selector: String) -> String? { encodings["\(className) -\(selector)"] }
    func implementation(_ className: String, _ selector: String) -> UnsafeRawPointer? { nil }
}

final class HostBox<T> { var value: T?; var done = false }

// An async call run to its end on the main run loop (the stand-in's clock makes its waits instant). The real-time cap
// is only a safety net for a call that never ends: 60 s, since a slow machine (CI's virtual Macs, a Mac under load)
// can take over 10 s of real time for a call that does end, and a check then read the world mid-way. Said when hit.
@discardableResult func hostRun<T>(_ body: @escaping () async -> T) -> T? {
    let box = HostBox<T>()
    Task { box.value = await body(); box.done = true }
    let until = Date().addingTimeInterval(60)
    while !box.done, Date() < until { RunLoop.main.run(until: Date().addingTimeInterval(0.001)) }
    if !box.done { print("  (hostRun: a call not done after 60 s of real time; what follows reads the world mid-way)") }
    return box.value
}

func hostTests() {
    hostCallsTests()
    hostLayoutTests()
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-host-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    var made = 0
    func world() -> (FakeHostWorld, HostEngine, URL) {
        made += 1
        let w = FakeHostWorld()
        let url = folder.appendingPathComponent("\(made)/\(HostMarker.fileName)")
        let e = HostEngine(system: w, marker: url, pid: 1)
        e.options.privateRetire = 0 // (a private Space destroyed as its window leaves it, as these checks count them; the deferred way has its own checks)
        return (w, e, url)
    }
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933) // the theme's frame: a 268 pt sidebar and 8 pt margins
    let edges = SlotEdges(left: 276, right: 8, top: 8, bottom: 8) // ...as its own Space's reservation
    func placed(_ rect: CGRect) -> HostPlacement { HostPlacement(page: rect, area: FakeHostWorld.display) }
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    func open(_ e: HostEngine, _ t: HostTarget, _ rect: CGRect = page) -> HostResult? {
        hostRun { await e.open(app: t, in: placed(rect), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    // Nothing left: Mission Control lists Margin's Space only, nothing ownerless, the display never dropped to the
    // Desktop, no Space destroyed with a window in it, the screen revealed.
    func clean(_ w: FakeHostWorld) -> Bool { w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && w.dropped == 0 && w.destroyedWithWindows == 0 && !w.frozen }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func pid(_ w: FakeHostWorld, _ bundle: String) -> pid_t { w.running(bundleId: bundle).first?.pid ?? 0 }
    func at(_ w: FakeHostWorld, _ call: String) -> Int { w.calls.firstIndex(of: call) ?? -1 }
    final class Said { var loading: [HostID?] = []; var above: [Int?] = []; var tiled: [Bool] = [] }
    func watch(_ e: HostEngine) -> Said {
        let s = Said()
        e.loading = { s.loading.append($0) }
        e.hostedWindow = { s.above.append($0) }
        e.hostedTile = { s.tiled.append($0) }
        return s
    }

    func ordinary() -> (FakeHostWorld, HostEngine, URL) {
        let (w, e, url) = world()
        e.options.processPlacement = true
        e.options.tiles = false
        return (w, e, url)
    }
    func nativePair() -> (FakeHostWorld, HostEngine, URL) {
        let (w, e, url) = ordinary()
        w.tilesOn = true
        e.options.directTiles = true
        return (w, e, url)
    }
    // Exercise actual admission, parking and close through HostEngine. The
    // window server side models a companion and the full-screen divider.
    for left in [0.0, 8.0, 450.0] {
        let area = CGRect(x: -1400, y: 0, width: 1400, height: 900)
        let rect = CGRect(x: area.minX + left, y: 42, width: 1400 - left - 300, height: 850)
        let plan = FullScreenGroup.Plan(HostPlacement(page: rect, area: area), guests: 3)
        check("group divider on a secondary display at inset \(left) leaves the shell fixed",
              plan?.edges == SlotEdges(left: 0, right: 302, top: 42, bottom: 8) &&
              plan?.divider == CGPoint(x: rect.minX + 1, y: area.minY) && plan?.spacing.width == -1)
    }
    // `dock`: the Dock's add-tile played (DockTiles.swift): a window not in full screen asked to join a one-tile Space
    // joins it as its second tile at once (`w.fail` "dock": refused; "dock late": its window's Space read a moment late).
    func groupedWorld(staleSplit: Bool = false, ignoreGrowth: Bool = false, dock: Bool = false) -> (FakeHostWorld, HostEngine) {
        let (w, e, _) = nativePair()
        w.anchorsOn = true
        w.jumpOnFullScreen = true
        w.exitLeavesTile = false
        let space = FakeHostWorld.marginSpace
        e.groupOperations = .init(capacity: { count, s in
            if !ignoreGrowth || count == 2 { w.maxTileConfig[s] = count }
            return true
        }, position: { divider, s, shell in
            w.groupSync.append(shell)
            guard let tiles = w.tiles[s], tiles.count >= 2, let edges = w.reservation[s] else { return false }
            w.groupPositions += 1
            if w.fail.remove("ignore divider") != nil { return true }
            if staleSplit && w.groupPositions == 1, let doc = w.tileWindow[tiles[1]] {
                // A late split layout overwrites the first successful fit.
                let split = w.tileRects[tiles[1]]
                w.onClock = { [weak world = w] in
                    guard let world else { return }
                    world.onClock = nil
                    world.tileRects[tiles[1]] = split
                    world.lagging[doc] = nil
                }
            }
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
                func retire(_ w: FakeHostWorld) {
                    w.tiles[s]?.removeAll { $0 == t || w.emptyTiles[$0] != nil }
                    if w.tiles[s]?.isEmpty == true { w.tiles[s] = nil; w.owner[s] = nil }
                    else if let tile = w.tiles[s]?.first, let doc = w.tileWindow[tile] {
                        w.owner[s] = w.wins[doc]?.pid
                        w.wins[doc]?.tiled = false
                        if source == nil, w.fail.contains("exit with companion"), let pid = w.wins[doc]?.pid {
                            w.quitNow(pid)
                        }
                    }
                    w.wins[n] = nil
                    w.tileWindow[t] = nil
                }
                if source != nil, w.tiles[s]?.count == 2, w.fail.contains("late companion") {
                    w.onClock = { [weak world = w] in
                        guard let world else { return }
                        world.onClock = nil
                        retire(world)
                    }
                } else { retire(w) }
            })
        }, identity: { tile, window in
            if let window, w.tileWindow(tile) != window { return nil }
            return w.fail.contains("replaced \(tile)") ? nil : "tile-\(tile)"
        }, hit: { _, _ in
            guard !w.blockedGroupHit, let front = w.front else { return 0 }
            return w.focused[front] ?? 0
        }, dockTile: dock ? { [unowned w] parent, window in
            w.calls.append("dockTile \(window) \(parent)")
            guard !w.fail.contains("dock"), w.tiles[parent]?.count == 1, let win = w.wins[window], !win.fullScreen else { return nil }
            let t = w.nextId
            w.nextId += 1
            w.tiles[parent]?.append(t)
            w.tileWindow[t] = window
            w.wins[window]?.fullScreen = true
            w.wins[window]?.tiled = true
            w.relayFirstTwo(parent) // (the Dock lays the split out, the companion on the left)
            if w.fail.contains("dock late") {
                w.onClock = { [weak world = w] in
                    guard let world else { return }
                    world.onClock = nil
                    world.wins[window]?.spaces = [parent]
                }
            } else {
                w.wins[window]?.spaces = [parent]
            }
            return t
        } : nil)
        check("group starts with one owner", w.tiles[space] == [FakeHostWorld.marginTile])
        return (w, e)
    }
    func groupedTriple() -> (FakeHostWorld, HostEngine, URL) {
        let (w, e) = groupedWorld()
        return (w, e, folder.appendingPathComponent("\(made)/\(HostMarker.fileName)"))
    }
    do {
        let (w, e) = groupedWorld()
        let space = FakeHostWorld.marginSpace
        var belowBar = page
        belowBar.origin.y += 32
        belowBar.size.height -= 32
        e.pageToolbarEnabled = { true }
        w.extraTitleBand.insert("com.apple.TextEdit")
        let result = open(e, textEdit, belowBar)
        guard let h = e.hosts[textEdit.id] else { check("a title row test has its document", false); return }
        check("a grouped launch asks for an app-managed row without enabling the menu agent",
              w.lastArguments.suffix(2) == ["-AppleMenuBarVisibleInFullscreen", "YES"] && w.lastArguments.contains("-NSMenuEnableMenuBarAgent"))
        check("reserve only the part of the top toolbar the app did not already reserve",
              result == .shown(textEdit.id, placed: true) && w.reservation[space]?.top == 10 && w.bounds(window: h.window) == belowBar,
              "result \(String(describing: result)) frame \(String(describing: w.bounds(window: h.window)))")
        check("a neighbor without the inset uses the full reservation",
              open(e, notes, belowBar) == .shown(notes.id, placed: true) && w.reservation[space]?.top == 40)
        check("reselecting the first app restores its own inset",
              open(e, textEdit, belowBar) == .shown(textEdit.id, placed: true) && w.bounds(window: h.window) == belowBar && w.reservation[space]?.top == 10)
        e.pageToolbarEnabled = { false }
        hostRun { await e.pageRectChanged(placed(page)) }
        check("turning off the toolbar respects the app's minimum top inset and preserves the bottom",
              w.reservation[space]?.top == 0 && w.bounds(window: h.window)?.minY == FakeHostWorld.display.minY + 30 &&
              w.bounds(window: h.window)?.maxY == page.maxY)
        e.pageToolbarEnabled = { true }
        hostRun { await e.pageRectChanged(placed(belowBar)) }
        check("restoring the toolbar does not count the app inset twice", w.bounds(window: h.window) == belowBar)
        hostRun { await e.quitAll() }
    }
    for neighbor in [false, true] {
        let (w, e) = groupedWorld()
        let bundle = "com.apple.TextEdit"
        let pid = w.start(bundle, policy: .regular, windows: 1)
        let n = window(w, bundle)
        let original = w.bounds(window: n)
        var belowBar = page
        belowBar.origin.y += 32
        belowBar.size.height -= 32
        e.pageToolbarEnabled = { true }
        if neighbor { _ = open(e, notes, belowBar) }
        else { w.extraTitleBand.insert(bundle) }
        _ = open(e, textEdit, belowBar)
        check("no automatic admission of a running app", e.hosts[textEdit.id] == nil && w.spaces(window: n) == [1])
        let result = hostRun { await e.open(app: textEdit, in: placed(belowBar), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        check("explicitly loan one desktop document below the toolbar (neighbor \(neighbor))",
              result == .shown(textEdit.id, placed: true) && w.bounds(window: n) == belowBar &&
              e.hosts[textEdit.id]?.direct != nil && e.launched[pid] == nil && w.assignments.isEmpty,
              "\(String(describing: result)) \(w.calls)")
        if neighbor {
            _ = open(e, notes, belowBar)
            _ = open(e, textEdit, belowBar)
            check("the loan stays below the toolbar on reselection", e.shown == textEdit.id && w.bounds(window: n) == belowBar)
        }
        hostRun { await e.close(textEdit.id) }
        check("return a loan from a group without hiding, closing or quitting it",
              w.apps[pid]?.windows == [n] && w.spaces(window: n) == [1] && w.bounds(window: n) == original &&
              w.assignments.isEmpty && !w.hidden.contains(pid) && !w.calls.contains("terminate \(pid)") &&
              !w.calls.contains("close \(n)") && e.hosts[textEdit.id] == nil, "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    // A fresh launch's ask taken but never begun, another app having taken the front as the ask came: asked once more
    // with its Desktop current and its app in front, then admitted; taken from it again, declined as before.
    for again in [true, false] {
        let (w, e) = groupedWorld()
        let other = w.start("com.apple.systempreferences", policy: .regular, windows: 0)
        w.frontOnlyFullScreen = true
        w.frontTakenAtAsk = other
        if !again { w.frontTakenAsks = 2 }
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let asks = w.calls.filter { $0 == "fullScreen true \(n)" }.count
        if again {
            check("a launch whose ask another app's front took is asked again in front, then admitted",
                  result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil && asks == 2 &&
                  w.refusedAsks == 1 && w.current == FakeHostWorld.marginSpace,
                  "\(String(describing: result)) asks \(asks) refused \(w.refusedAsks) current \(w.current) \(w.calls)")
        } else {
            check("taken from it again, its ask isn't made a third time and the launch isn't admitted",
                  e.hosts[textEdit.id]?.direct == nil && asks == 2 && w.refusedAsks == 2,
                  "\(String(describing: result)) asks \(asks) \(w.calls)")
        }
        hostRun { await e.quitAll() }
    }
    // (Warp, the real Mac 2026-12-17 17:05:22: in front at its launch, asked with Margin's Space current, no transition.)
    for again in [true, false] {
        let (w, e) = groupedWorld()
        w.onLaunch = { [unowned w] pid in w.front = pid }
        if again { w.currentOnlyFullScreen = true } else { w.fail.insert("fullScreen") }
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let asks = w.calls.filter { $0 == "fullScreen true \(n)" }.count
        if again {
            check("a launch in front asked off its Desktop is asked again from its Desktop, then admitted",
                  result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil && asks == 2 &&
                  w.refusedAsks == 1 && w.current == FakeHostWorld.marginSpace && !w.frozen,
                  "\(String(describing: result)) asks \(asks) refused \(w.refusedAsks) current \(w.current) \(w.calls)")
        } else {
            check("refused from its Desktop too, it's asked no third time and isn't admitted",
                  e.hosts[textEdit.id]?.direct == nil && asks == 2 && !w.frozen,
                  "\(String(describing: result)) asks \(asks) \(w.calls)")
        }
        hostRun { await e.quitAll() }
    }
    // (Warp taken in with Open in Margin, 1990 ms, the real Mac 2026-12-17 16:51:32: the screen seen to shift as the
    // freeze's ~1.7 s ran out.)
    for borrowed in [false, true] {
        let (w, e) = groupedWorld()
        var covers: [(on: Bool, frozen: Bool)] = []
        e.screenCover = { [unowned w] on in covers.append((on, w.frozen)); return on }
        let result: HostResult?
        if borrowed {
            _ = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
            result = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        } else {
            result = open(e, textEdit)
        }
        check("a full-screen entry is covered from its ask to its end, let go under the freeze (\(borrowed ? "Open in Margin" : "a launch"))",
              result == .shown(textEdit.id, placed: true) && covers.map(\.on) == [true, false] &&
              covers.last?.frozen == true && !w.frozen && w.current == FakeHostWorld.marginSpace,
              "\(String(describing: result)) \(covers) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    // The cover (Margin's live page on it) and the freeze together while the window changes Space: macOS draws a window
    // going into full screen, and the slide, over the cover; without the freeze apps were seen zooming and sliding over
    // Margin (the real screen, 2026-12-17 20:21). Frozen while the window goes in, never at the end.
    for how in ["a launch", "Open in Margin", "a staged launch"] {
        let (w, e) = groupedWorld()
        if how == "a staged launch" { w.stagedBundles.insert("com.apple.TextEdit") }
        var up = false, frozenUnder = 0, ticksUnder = 0
        var covers: [(on: Bool, frozen: Bool)] = []
        e.screenCover = { [unowned w] on in covers.append((on, w.frozen)); up = on; return on }
        w.onClock = { [unowned w] in
            guard up else { return }
            ticksUnder += 1
            if w.frozen { frozenUnder += 1 }
        }
        let result: HostResult?
        if how == "Open in Margin" {
            _ = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
            result = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        } else {
            result = open(e, textEdit)
        }
        w.onClock = nil
        check("the cover and the freeze together while the window goes in (\(how))",
              result == .shown(textEdit.id, placed: true) && covers.map(\.on) == [true, false] && ticksUnder > 0 && frozenUnder > 0 &&
              !w.frozen && w.current == FakeHostWorld.marginSpace && e.hosts[textEdit.id]?.direct != nil,
              "\(String(describing: result)) \(covers) under \(ticksUnder) frozen \(frozenUnder) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    // (Warp, the real Mac 2026-12-17: its failed launch left on the Desktop, forgotten by Margin's quit, met by the next
    // session as "open outside Margin", its row's close giving it back.)
    do {
        let (w, e) = groupedWorld()
        w.fail.insert("fullScreen")
        w.fail.insert("assignNoOp")
        let failed = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit")
        check("a failed single-Space launch with one document stays Margin's",
              e.shown == nil && e.launched[p] != nil && w.wins[n]?.spaces == [FakeHostWorld.desktop],
              "\(String(describing: failed)) \(w.calls)")
        w.fail.remove("fullScreen")
        w.fail.remove("assignNoOp")
        w.clock += e.options.returnsWithin + 1
        let again = open(e, textEdit)
        check("its next open past the retry's time takes it as Margin's, no outside card",
              again == .shown(textEdit.id, placed: true) && e.launched[p] != nil && w.shows(n) && w.apps.count == 1,
              "\(String(describing: again)) \(w.calls)")
        hostRun { await e.quitAll() }
        check("and Margin's quit asks it to quit", w.calls.contains("terminate \(p)"), "\(w.calls)")
    }
    do {
        let (w, e) = groupedWorld()
        w.fail.insert("fullScreen")
        w.fail.insert("assignNoOp")
        w.onStartedWindow = { [unowned w] n in
            guard let p = w.wins[n]?.pid else { return }
            w.wins[800] = .init(pid: p, spaces: [FakeHostWorld.desktop])
            w.apps[p]?.windows.append(800)
        }
        _ = open(e, textEdit)
        w.onStartedWindow = nil
        hostRun { await e.quitAll() }
        check("a failed launch with another document isn't kept as Margin's (its quit never asked)",
              e.launched.isEmpty && !w.calls.contains { $0.hasPrefix("terminate ") }, "\(w.calls)")
    }
    for state in ["matching", "mismatch", "another", "dialog", "unreadable"] {
        let (w, e) = groupedWorld()
        let pid = w.start("com.apple.TextEdit", policy: .regular, windows: state == "another" ? 2 : 1)
        let n = window(w, "com.apple.TextEdit")
        w.main[pid] = n
        w.focused[pid] = state == "mismatch" ? n + 1 : n
        if state == "dialog" { w.wins[n]?.axRole = "AXWindow/AXDialog" }
        w.pendingRestoration[pid] = state == "unreadable" ? 2 : 1
        let result = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        check("an empty AX list on the other desktop needs one verified main and focused document (\(state))",
              state == "matching" ? result == .shown(textEdit.id, placed: true)
                                  : e.shown == nil && !w.calls.contains("fullScreen true \(n)"),
              "\(String(describing: result)) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    for row in ["pinned", "delayed", "aligned", "transient", "unrelated", "transparent"] {
        let (w, e) = groupedWorld()
        let bundle = "com.apple.TextEdit"
        let pid = w.start(bundle, policy: .regular, windows: 1)
        let n = window(w, bundle)
        let original = w.bounds(window: n)
        var belowBar = page
        belowBar.origin.y += 32
        belowBar.size.height -= 32
        e.pageToolbarEnabled = { true }
        w.clippedToolbar.insert(bundle)
        if row == "delayed" { w.fail.insert("late companion") }
        if row == "aligned" { w.laidOutToolbar.insert(n) }
        w.readGroup = { [unowned w] strip in
            guard w.toolbarHost(strip) == n, row != "unrelated" else { return [strip] }
            if row == "transient" { w.laidOutToolbar.insert(n) }
            return [strip, n]
        }
        if row == "transparent" {
            w.onClock = { [unowned w] in
                if let strip = w.toolbarOf[n] { w.transparentWindows.insert(strip) }
            }
        }
        let result = hostRun { await e.open(app: textEdit, in: placed(belowBar), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        if row == "pinned" || row == "delayed" {
            let explained: Bool
            if case .failed(.windowMode, let reason)? = result { explained = reason.contains("controls") }
            else { explained = false }
            check("a persistent attached title under the toolbar reverses a loan without quitting the app (\(row))",
                  explained && e.hosts[textEdit.id] == nil && w.spaces(window: n) == [1] && w.bounds(window: n) == original &&
                  w.tiles[100] == [FakeHostWorld.marginTile] && w.assignments.isEmpty && !w.calls.contains("terminate \(pid)"),
                  "\(String(describing: result)) \(w.calls)")
        } else {
            check("a \(row) title does not block borrowing", result == .shown(textEdit.id, placed: true),
                  "\(String(describing: result)) \(w.calls)")
        }
        hostRun { await e.quitAll() }
    }
    for blocked in ["multiple", "hidden", "sheet", "other display", "late document"] {
        let (w, e) = groupedWorld()
        let pid = w.start("com.apple.TextEdit", policy: .regular, windows: blocked == "multiple" ? 2 : 1)
        let n = window(w, "com.apple.TextEdit")
        if blocked == "sheet" { w.sheetOn[n] = 808 }
        if blocked == "hidden" { w.hidden.insert(pid) }
        if blocked == "other display" { w.restoreOnOtherDisplay(n, overFullScreen: false) }
        if blocked == "late document" {
            w.onCall = { [unowned w] call in
                guard call == "fullScreen true \(n)" else { return }
                w.onCall = nil
                w.wins[991] = .init(pid: pid, spaces: [1])
                w.apps[pid]?.windows.append(991)
            }
        }
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        check("an ambiguous loan cannot enter the group (\(blocked))", e.shown == nil && w.apps[pid] != nil &&
              w.assignments.isEmpty && e.launched[pid] == nil && !w.calls.contains("terminate \(pid)") &&
              (blocked == "late document" ? w.wins[n]?.fullScreen == false : !w.calls.contains("fullScreen true \(n)")), "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e) = groupedWorld(staleSplit: true)
        let result = open(e, textEdit)
        check("a split frame arriving after the first fit is repaired before admission",
              result == .shown(textEdit.id, placed: true) && w.groupPositions == 2 &&
              e.hosts[textEdit.id].flatMap { w.bounds(window: $0.window) } == page,
              "positions \(w.groupPositions), result \(String(describing: result))")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        _ = open(e, notes)
        if let active = e.hosts[notes.id], let parked = e.hosts[textEdit.id], active.direct != nil {
            let start = w.groupPositions
            let reservations = w.reserves.count
            var landed: [Int] = []
            e.liveFrameLanded = { landed.append($0) }
            let follows = e.dragging(true)
            let step = CGRect(x: 292, y: 41, width: 1212, height: 933)
            e.follow(placed(step))
            _ = hostRun { await w.sleep(0.02); return true }
            check("first live group frame sets the divider", follows && w.groupPositions == start + 1 &&
                  w.bounds(window: active.window) == step && landed.last == active.window)
            check("the shell origin and right reservation stay fixed on the first move",
                  w.reservation[FakeHostWorld.marginSpace]?.left == 0 && w.reserves.count == reservations)
            w.fail.insert("ignore divider")
            hostRun {
                e.follow(placed(page))
                await w.pass(e.options.liveWait + 0.05)
            }
            check("expansion retries a missed divider once without changing the far edge",
                  w.groupPositions == start + 3 && w.bounds(window: active.window) == page &&
                  w.reserves.count == reservations && w.reservation[FakeHostWorld.marginSpace]?.right == 9)
            let final = CGRect(x: 326, y: 41, width: 1178, height: 933)
            e.follow(placed(final))
            _ = hostRun { await w.sleep(0.03); return true }
            // The tile includes the menu bar band. Verify the document
            // itself before release can repair a missed live frame.
            check("the next live frame still moves just the divider",
                  w.groupPositions == start + 4 && w.reserves.count == reservations &&
                  w.bounds(window: active.window) == final)
            _ = e.dragging(false)
            let ok = hostRun { await e.pageRectChanged(placed(final)) }
            check("release preserves the corrected frame without disturbing parked windows",
                  ok == true && e.lastLive?.late == 1 && w.groupPositions == start + 4 &&
                  w.reservation[FakeHostWorld.marginSpace]?.right == 9 &&
                  w.bounds(window: active.window) == final && w.bounds(window: parked.window) == page &&
                  e.shown == notes.id, "positions \(w.groupPositions - start), late \(e.lastLive?.late ?? -1)")
            // One large coalesced move, then no further pointer events.
            _ = e.dragging(true)
            let prior = w.groupPositions
            hostRun {
                e.follow(placed(page))
                await w.pass(0.1)
            }
            check("a large drag moves once to the latest position, without a catch-up queue",
                  w.groupPositions == prior + 1 && w.bounds(window: active.window)?.minX == page.minX &&
                  w.bounds(window: parked.window) == page)
            _ = e.dragging(false)
            check("live writes use the shell context while the repair uses ordinary placement",
                  Array(w.groupSync.dropFirst(start)) == [e.marginWindow, e.marginWindow, nil, e.marginWindow, e.marginWindow])
            let restored = hostRun { await e.pageRectChanged(placed(page)) }
            check("release restores the exact content width", restored == true && w.bounds(window: active.window) == page)
        } else { check("group live resize setup", false) }
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        _ = open(e, notes)
        if let active = e.hosts[notes.id], let d = active.direct {
            let start = w.groupPositions
            _ = e.dragging(true)
            let step = CGRect(x: 292, y: 41, width: 1212, height: 933)
            hostRun {
                e.follow(placed(step))
                await w.pass(0.02)
                w.fail.insert("ignore divider")
                e.follow(placed(page))
                await w.pass(0.02)
                w.fail.insert("replaced \(d.tile)")
                await w.pass(e.options.liveWait + 0.03)
            }
            check("a delayed repair cannot move the divider of a replacement tile",
                  w.groupPositions == start + 2 && w.bounds(window: active.window) == step &&
                  w.reservation[FakeHostWorld.marginSpace]?.left == 0)
            w.fail.remove("replaced \(d.tile)")
            _ = e.dragging(false)
            _ = hostRun { await e.pageRectChanged(placed(page)) }
        } else { check("group replaced during live resize setup", false) }
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e) = groupedWorld()
        let third = HostTarget.app("test.Editor")
        w.installed.insert("test.Editor")
        for target in [textEdit, notes, third] { _ = open(e, target) }
        let s = FakeHostWorld.marginSpace
        let resized = CGRect(x: 316, y: 41, width: 1188, height: 933)
        if let first = e.hosts[textEdit.id], let second = e.hosts[notes.id], let active = e.hosts[third.id] {
            let moves = w.directMoves
            let ok = hostRun { await e.pageRectChanged(placed(resized)) }
            check("a one-point group resizes only the visible document on release",
                  ok == true && w.spacing.width == -1 && w.reservation[s]?.right == 10 &&
                  w.directMoves == moves && w.bounds(window: active.window) == resized &&
                  w.bounds(window: first.window) == page && w.bounds(window: second.window) == page, "\(w.tileRects)")
            let reservations = w.reserves.count
            w.moveRefused = true
            let refused = open(e, textEdit, resized)
            w.moveRefused = false
            check("a refused reorder leaves the previous selection in front",
                  refused != .shown(textEdit.id, placed: true) && e.shown == third.id && w.front == active.pid)
            let start = w.clock, before = w.directMoves
            w.lagging[first.window] = (page, start + 0.03)
            let picked = open(e, textEdit, resized)
            check("selection waits only for the incoming frame and leaves the other document parked",
                  picked == .shown(textEdit.id, placed: true) && e.shown == textEdit.id && w.front == first.pid &&
                  w.clock >= start + 0.03 && w.clock - start < e.options.tileWait && w.directMoves == before + 1 &&
                  w.bounds(window: first.window) == resized && w.bounds(window: second.window) == page &&
                  w.bounds(window: active.window) == resized && w.reserves.count == reservations, "\(w.calls)")
            let warm = open(e, third, resized)
            check("a return to the already fitted document needs no writes",
                  warm == .shown(third.id, placed: true) && w.directMoves == before + 1 && w.reserves.count == reservations)
            let prompt = active.window
            w.onClock = { [weak w] in w?.sheetOn[prompt] = prompt + 100 }
            w.lagging[second.window] = (page, w.clock + 0.03)
            let interrupted = open(e, notes, resized)
            w.onClock = nil
            check("a sheet arriving during the fit keeps the old document selected",
                  w.sheetOn[prompt] != nil && interrupted != .shown(notes.id, placed: true) &&
                  e.shown == third.id && w.front == active.pid)
            w.sheetOn[prompt] = nil
            w.lagging[second.window] = (page, w.clock + 2)
            let timedOut = open(e, notes, resized)
            check("a stale frame that never arrives cannot take focus",
                  timedOut != .shown(notes.id, placed: true) && e.shown == third.id && w.front == active.pid)
            w.lagging[second.window] = nil
            let late = open(e, notes, resized)
            check("a delayed frame can be selected on the next attempt", late == .shown(notes.id, placed: true))
            let taller = CGRect(x: 316, y: 81, width: 1188, height: 893)
            let changed = open(e, textEdit, taller)
            check("a selection changing the toolbar also updates the reservation",
                  changed == .shown(textEdit.id, placed: true) && w.bounds(window: first.window) == taller &&
                  w.reservation[s]?.top == 48, "\(String(describing: changed)) \(w.tileRects)")
        } else { check("deferred group resize setup", false) }
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e) = groupedWorld()
        w.installed.insert("test.Editor")
        let targets = [textEdit, notes, HostTarget.app("test.Editor")]
        let s = FakeHostWorld.marginSpace
        for (index, target) in targets.enumerated() {
            let result = open(e, target)
            check("one Space after native admission \(index)",
                  result == .shown(target.id, placed: true) && e.hosts[target.id]?.direct != nil &&
                  w.current == s && w.tiles.count == 1 && w.tiles[s]?.count == index + 2, "\(result as Any) \(w.calls)")
        }
        let moves = w.directMoves
        if let pid = e.hosts[notes.id]?.pid {
            w.front = pid
            check("a system selection keeps focus only in the same active group",
                  e.groupAlreadyFront(notes.id, shell: FakeHostWorld.marginWindow) &&
                  !e.groupAlreadyFront(notes.id, shell: FakeHostWorld.marginWindow + 1))
            w.front = e.hosts[targets.last!.id]?.pid
            check("a changed front app still needs normal activation",
                  !e.groupAlreadyFront(notes.id, shell: FakeHostWorld.marginWindow))
        }
        w.calls.removeAll()
        for target in targets {
            let result = open(e, target)
            check("group selection \(target.id) needs no Space change or tile write",
                  result == .shown(target.id, placed: true) && e.shown == target.id && w.current == s &&
                  !w.calls.contains { $0.hasPrefix("current ") } && moves == w.directMoves, "\(w.calls)")
        }
        if let pid = e.hosts[notes.id]?.pid {
            w.onFocusedRead = { [weak w] read in
                if read == pid { w?.blockedGroupHit = true }
            }
            let replaced = open(e, notes)
            w.onFocusedRead = nil
            check("a document losing pointer input during the focus read cannot be committed",
                  w.blockedGroupHit && replaced != .shown(notes.id, placed: true) && e.shown == targets.last?.id)
            w.blockedGroupHit = false
        } else { check("grouped focus setup", false) }
        w.blockedGroupHit = true
        let obscured = open(e, notes)
        check("a keyboard activation alone cannot select an obscured group member",
              obscured != .shown(notes.id, placed: true) && e.shown == targets.last?.id, "\(w.calls)")
        w.blockedGroupHit = false
        if let d = e.hosts[notes.id]?.direct {
            let old = w.directMoves
            w.fail.insert("replaced \(d.tile)")
            hostRun { await e.close(notes.id) }
            check("a reused tile never leaves the group on another launch's behalf",
                  e.hosts[notes.id]?.direct != nil && w.directMoves == old && e.shown == targets.last?.id, "\(w.calls)")
            w.fail.remove("replaced \(d.tile)")
        }
        hostRun { await e.quitAll() }
        check("group quit restores original spacing, edges and capacity", w.tiles[s] == [FakeHostWorld.marginTile] &&
              w.tiles.count == 1 && w.maxTiles(of: s) == 2 && w.reserved(space: s) == .zero &&
              w.spacing == CGSize(width: 12, height: 12), "\(w.tiles) \(w.calls)")
    }
    do {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        if let h = e.hosts[textEdit.id], let d = h.direct {
            w.sheetOn[d.document] = d.document + 100
            let moves = w.directMoves
            hostRun { await e.quitAll() }
            check("quit cannot bypass a refused detach with a sheet",
                  !w.calls.contains("terminate \(h.pid)") && w.directMoves == moves && w.apps[h.pid] != nil, "\(w.calls)")
        } else { check("grouped sheet setup", false) }
    }
    do {
        let (w, e) = groupedWorld()
        w.moveRefused = true
        _ = open(e, textEdit)
        check("a refused group transfer restores the shell without another native route",
              w.tiles[FakeHostWorld.marginSpace] == [FakeHostWorld.marginTile] &&
              w.maxTiles(of: FakeHostWorld.marginSpace) == 2 && w.directMoves == 1 && e.shown == nil, "\(w.calls)")
    }
    do {
        let (w, e) = groupedWorld()
        let bundleIDs = (1...32).map { "test.GroupMember\($0)" }
        w.installed.formUnion(bundleIDs)
        let space = FakeHostWorld.marginSpace
        for name in bundleIDs {
            _ = open(e, .app(name))
        }
        check("a group grows past five and thirty guests without another Space",
              w.tiles[space]?.count == 33 && w.tiles.count == 1 && w.maxTiles(of: space) == 33,
              "\(w.tiles[space]?.count ?? 0) \(w.calls.suffix(8))")
        let count = w.directMoves
        let first = HostTarget.app(bundleIDs[0])
        check("the first guest is still selectable without moving any tile",
              open(e, first) == .shown(first.id, placed: true) && w.directMoves == count)
        hostRun { await e.quitAll() }
        check("a large group gives back its original capacity", w.maxTiles(of: space) == 2 && w.tiles.count == 1)
    }
    do {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        _ = open(e, notes)
        w.fail.insert("exit with companion")
        let started = w.clock
        hostRun { await e.quitAll() }
        check("a guest quitting with its companion does not wait for a desktop window",
              w.clock - started < e.options.fullScreenWait && e.hosts.isEmpty && w.tiles.count == 1,
              "\(w.clock - started) \(w.calls.suffix(12))")
    }
    do {
        let (w, e) = groupedWorld(ignoreGrowth: true)
        let space = FakeHostWorld.marginSpace
        _ = open(e, textEdit)
        let original = w.tiles[space]
        let count = w.directMoves
        _ = open(e, notes)
        check("a capacity write acknowledged but ignored never transfers the next tile",
              w.directMoves == count && w.tiles[space] == original && e.hosts[textEdit.id]?.direct != nil)
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        if let h = e.hosts[textEdit.id] {
            w.apps[h.pid]?.refusesQuit = true
            hostRun { await e.quitAll() }
            check("the last guest may decline a quit without a second quit or forced exit",
                  w.apps[h.pid] != nil && w.calls.filter { $0 == "terminate \(h.pid)" }.count == 1 &&
                  !w.calls.contains("fullScreen false \(h.window)"), "\(w.calls)")
        } else { check("final guest setup", false) }
    }
    for needsReveal in [false, true] {
        let (w, e) = groupedWorld()
        let bundle = "com.apple.TextEdit"
        w.stagedBundles.insert(bundle)
        if needsReveal { w.windowOnlyUnhidden.insert(bundle) }
        var startedHidden = false, covered = false
        var covers: [Bool] = []
        e.screenCover = { on in covers.append(on); return on }
        w.onLaunch = { [unowned w] pid in startedHidden = w.hidden.contains(pid) }
        w.onCall = { [unowned w] call in
            if call.hasPrefix("unhide ") { covered = w.frozen }
        }
        let result = open(e, textEdit)
        check("stage a fresh app until placement or its no-window gate (needs reveal \(needsReveal))",
              startedHidden && (needsReveal || covered) && e.shown == textEdit.id && w.hidden.isEmpty &&
              covers == [true, false] && // (the launch's, its full-screen entry's held with it)
              !w.frozen && w.calls.filter { $0 == "launch \(bundle)" }.count == 1,
              "\(String(describing: result)) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    for state in ["restored", "prompt", "second", "other display"] {
        let (w, e) = groupedWorld()
        let bundle = "com.apple.TextEdit"
        w.stagedBundles.insert(bundle)
        var covers: [Bool] = []
        e.screenCover = { on in covers.append(on); return on }
        var real = 0
        w.onLaunch = { [unowned w] pid in
            guard let first = w.apps[pid]?.windows.first else { return }
            w.onFreeze = { [unowned w] in
                w.onFreeze = nil
                real = w.nextWindow
                w.nextWindow += 1
                w.wins[real] = w.wins[first]
                w.wins[real]?.fullScreen = true
                w.wins[real]?.spaces = [602]
                w.tiles[602] = [603]
                w.tileWindow[603] = real
                w.owner[602] = pid
                w.restoredSpaces.insert(602)
                if state == "other display" { w.otherDisplay.insert(602) }
                if state == "prompt" { w.sheetOn[real] = real + 100 }
                if state == "second" { w.apps[pid]?.windows.append(real) }
                else { w.wins[first] = nil; w.apps[pid]?.windows = [real] }
            }
        }
        let result = open(e, textEdit)
        check("launch surface gives way only to a verified restored document (\(state))",
              covers == [true, false] && real > 0 && (state == "restored" ? e.hosts[textEdit.id]?.direct?.document == real && e.shown == textEdit.id :
                  e.shown == nil && w.directMoves == 0 && w.spaces(window: real) == [602]),
              "\(String(describing: result)) \(w.calls)")
        if state == "restored" { hostRun { await e.quitAll() } }
    }
    // GitHub Desktop (the real screen, 2026-12-17 18:43): a staged launch restored its window into a full-screen Space
    // of its own 0.9 s in, and macOS slid there before the window was listed. Covered from the launch. VS Code's came
    // 4.1 s in, past the 2 s its cover had then: held for the first window now, through the reopen and its activation.
    for (restores, after) in [(true, 0.8), (false, 0.8), (true, 4.0)] {
        let (w, e) = groupedWorld()
        let bundle = "com.apple.TextEdit"
        w.stagedBundles.insert(bundle)
        w.launchWindows = 0
        var covers: [Bool] = []
        e.screenCover = { on in covers.append(on); return on }
        var launchedPid: pid_t = 0, launchedAt = 0.0, coveredAtWindow = false, made = 0
        w.onLaunch = { [unowned w] pid in launchedPid = pid; launchedAt = w.clock }
        w.onClock = { [unowned w] in
            guard launchedPid != 0, made == 0, w.clock - launchedAt >= after else { return }
            coveredAtWindow = covers == [true]
            made = w.nextWindow
            w.nextWindow += 1
            w.wins[made] = FakeHostWorld.Win(pid: launchedPid, spaces: [FakeHostWorld.desktop])
            if restores {
                w.wins[made]?.fullScreen = true
                w.wins[made]?.spaces = [602]
                w.tiles[602] = [603]
                w.tileWindow[603] = made
                w.owner[602] = launchedPid
                w.restoredSpaces.insert(602)
            }
            w.apps[launchedPid]?.windows = [made]
        }
        let result = open(e, textEdit)
        w.onClock = nil
        check("a staged launch is covered from its launch, before its first window (restores into its own Space: \(restores), its window \(after) s in)",
              coveredAtWindow && made > 0 && e.shown == textEdit.id && covers == [true, false] && !w.frozen &&
              w.calls.filter { $0 == "launch \(bundle)" }.count == 1,
              "\(String(describing: result)) \(covers) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    // A question the launching app puts up under the launch's cover: the cover let go within half a second.
    do {
        let (w, e) = groupedWorld()
        w.stagedBundles.insert("com.apple.TextEdit")
        w.launchWindows = 0
        var covers: [Bool] = [], downAt: Double?, askedAt: Double?
        e.screenCover = { [unowned w] on in covers.append(on); if !on { downAt = w.clock }; return on }
        var launchedPid: pid_t = 0, launchedAt = 0.0, asked = false
        w.onLaunch = { [unowned w] pid in launchedPid = pid; launchedAt = w.clock }
        w.onClock = { [unowned w] in
            guard launchedPid != 0 else { return }
            if !asked, w.clock - launchedAt >= 0.3 {
                asked = true
                askedAt = w.clock
                let q = w.question(pid: launchedPid, over: 0, role: "AXDialog")
                w.layers[q.0] = Int(CGWindowLevelForKey(.modalPanelWindow))
                w.appModal[launchedPid] = q.1
            }
            if w.clock - launchedAt >= 1.5, let q = w.lastQuestion { w.unask(pid: launchedPid, q); w.onClock = nil }
        }
        _ = open(e, textEdit)
        w.onClock = nil
        check("a question put up under a launch's cover: the cover let go within half a second",
              asked && covers == [true, false] && (downAt ?? 99) - (askedAt ?? 0) <= 0.6,
              "\(covers) asked \(String(describing: askedAt)) down \(String(describing: downAt)) \(w.calls.suffix(10))")
        hostRun { await e.quitAll() }
    }
    // Music (the real screen, 2026-12-17 18:18): launched with no window, activated, it restored its window into a
    // full-screen Space of its own and macOS slid there before Margin took it in. Covered from the activation.
    for restores in [true, false] {
        let (w, e) = groupedWorld()
        let bundle = "com.apple.TextEdit"
        w.launchWindows = 0
        var covers: [Bool] = []
        e.screenCover = { on in covers.append(on); return on }
        var launchedPid: pid_t = 0, coveredAtAsk = false, made = 0
        w.onLaunch = { pid in launchedPid = pid }
        w.onCall = { [unowned w] call in
            guard call == "frontmost \(launchedPid)", made == 0 else { return }
            coveredAtAsk = covers == [true]
            made = w.nextWindow
            w.nextWindow += 1
            w.wins[made] = FakeHostWorld.Win(pid: launchedPid, spaces: [FakeHostWorld.desktop])
            if restores {
                w.wins[made]?.fullScreen = true
                w.wins[made]?.spaces = [602]
                w.tiles[602] = [603]
                w.tileWindow[603] = made
                w.owner[602] = launchedPid
                w.restoredSpaces.insert(602)
            }
            w.apps[launchedPid]?.windows = [made]
        }
        let result = open(e, textEdit)
        check("a fresh launch with no window is covered from its activation until it's placed (restores into its own Space: \(restores))",
              coveredAtAsk && made > 0 && e.shown == textEdit.id && covers == [true, false] && !w.frozen &&
              w.calls.filter { $0 == "launch \(bundle)" }.count == 1,
              "\(String(describing: result)) \(covers) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    // An app can restore a regular document on another display, including over
    // that display's active full-screen app. Only the document may be moved.
    let remoteFrame = FakeHostWorld.remoteFrame
    func restoreOnOtherDisplay(_ w: FakeHostWorld, overFullScreen: Bool) {
        w.onStartedWindow = { [unowned w] n in w.restoreOnOtherDisplay(n, overFullScreen: overFullScreen) }
    }
    func remoteSafari(_ w: FakeHostWorld, _ e: HostEngine, overFullScreen: Bool, obstacle: String = "") {
        w.launchWindows = obstacle == "shared" ? 1 : 0
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.bounds = remoteFrame
        copy.wire(e)
        e.requestSafariWindow = { profile in
            let result = copy.request(profile)
            if let n = copy.windowOf[7914] {
                w.restoreOnOtherDisplay(n, overFullScreen: overFullScreen)
                if obstacle == "group" { w.readGroup = { [$0, 909] } }
                if obstacle == "sheet" { w.sheetOn[n] = 808 }
            }
            return result
        }
    }
    for overFullScreen in [false, true] {
        let (w, e) = groupedWorld()
        remoteSafari(w, e, overFullScreen: overFullScreen)
        let target = HostTarget.safariWindow(nil)
        let result = open(e, target)
        let n = window(w, "com.apple.Safari")
        let move = w.calls.firstIndex { $0.hasPrefix("frame \(n) ") && $0.hasSuffix("(moved)") }
        let entry = w.calls.firstIndex(of: "copy fullScreen 7914 true")
        check("a fresh browser reaches the shell display before joining a group (over full screen \(overFullScreen))",
              result == .shown(target.id, placed: true) && e.hosts[target.id]?.direct != nil &&
              (move ?? Int.max) < (entry ?? 0) && w.otherCurrent == (overFullScreen ? 701 : 700) &&
              e.hosts[target.id]?.original == remoteFrame && e.hosts[target.id]?.originalSpace == 700,
              "\(String(describing: result)), \(w.calls)")
        hostRun { await e.quitAll() }
    }
    for reason in ["group", "shared", "sheet"] {
        let (w, e) = groupedWorld()
        remoteSafari(w, e, overFullScreen: false, obstacle: reason)
        _ = open(e, .safariWindow(nil))
        check("an ambiguous browser launch stays on the other display (\(reason))",
              !w.calls.contains { $0.hasPrefix("frame ") || $0.hasPrefix("fullScreen true") || $0.hasPrefix("copy fullScreen 7914 true") } && w.otherCurrent == 700,
              "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = nativePair()
        w.notFullScreen.insert("com.apple.TextEdit")
        restoreOnOtherDisplay(w, overFullScreen: true)
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("a cross-display window without native full screen still reaches the page",
              w.shows(n) && w.bounds(window: n) == page && e.shown == textEdit.id && w.otherCurrent == 701, "\(w.calls)")
        hostRun { await e.quitAll() }
        check("the windowed fallback remembers the first frame", w.frameAtQuit["com.apple.TextEdit"] == remoteFrame, "\(w.calls)")
    }
    // ---- Checks first written for the routes single-Space replaced (decisions/2026-12-17-remove-tile-and-document-routes.md),
    // kept for the code single-Space still runs: a launch's move from another display, its prompt and focus reads, a restored
    // document, a refused admission and its retry, a guest's switch, a crash's recovery, Margin's quit. Each plays in the
    // group world (a fixed-size chooser in the ordinary one too), its expectations single-Space's.
    for overFullScreen in [false, true] {
        let (w, e, url) = groupedTriple()
        restoreOnOtherDisplay(w, overFullScreen: overFullScreen)
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let moved = w.calls.firstIndex { $0.hasPrefix("frame \(n) ") && $0.hasSuffix("(moved)") }
        let asked = w.calls.firstIndex(of: "fullScreen true \(n)")
        check("restore on another display before the first native request (full screen \(overFullScreen))",
              result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              (moved ?? Int.max) < (asked ?? 0) && w.assignments.isEmpty &&
              HostMarker.read(url)?.windows.contains { $0.number == n && $0.frame == remoteFrame && $0.originalSpace == 700 } == true,
              "\(String(describing: result)) \(w.calls)")
        hostRun { await e.quitAll() }
        check("the original display and frame survive a native visit (full screen \(overFullScreen))",
              w.frameAtQuit["com.apple.TextEdit"] == remoteFrame &&
              (!overFullScreen || (w.tiles[701] == [702] && w.tileWindow[702] == 703 && w.otherCurrent == 701)), "\(w.calls)")
    }
    for state in ["settled", "missing", "grouped", "prompt", "selection", "moved", "cancelled", "reused pid"] {
        let (w, e, _) = groupedTriple()
        var wanted = true
        var reads = 0
        w.onStartedWindow = { [unowned w] n in
            w.restoreOnOtherDisplay(n, overFullScreen: false)
            w.readGroup = { [unowned w] number in
                guard number == n else { return [number] }
                reads += 1
                if state == "grouped" { return [n, 808] }
                if reads > 1 { return state == "missing" ? nil : [n] }
                w.onClock = { [unowned w] in
                    w.onClock = nil
                    if state == "prompt" { w.sheetOn[n] = 808 }
                    if state == "selection" { w.current = 999 }
                    if state == "moved" { w.wins[n]?.frame = remoteFrame.offsetBy(dx: 30, dy: 0) }
                    if state == "cancelled" { wanted = false }
                    if state == "reused pid", let p = w.wins[n]?.pid { w.apps[p]?.launchedAt = 2_000_001 }
                }
                return nil
            }
        }
        let result = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, wanted: { wanted }) }
        w.readGroup = nil
        if state == "settled" {
            check("a delayed group read permits one position change before full screen",
                  reads >= 2 && result == .shown(textEdit.id, placed: true) &&
                  w.calls.filter { $0.hasPrefix("frame ") && $0.hasSuffix("(moved)") }.count == 1, "\(w.calls)")
            hostRun { await e.quitAll() }
        } else {
            check("a cross-display recheck stops without a write (\(state))",
                  reads >= 1 && reads <= 4 && (state != "grouped" || reads == 1) && (state != "missing" || reads > 1) &&
                  e.shown == nil && !w.calls.contains { $0.hasPrefix("frame ") || $0.hasPrefix("fullScreen ") || $0.hasPrefix("current ") },
                  "\(reads) reads, \(w.calls)")
        }
    }
    for blocked in ["shared", "tile", "unknown owner", "display changed", "outside", "sheet"] {
        let (w, e, _) = groupedTriple()
        if blocked == "shared" { w.launchWindows = 2 }
        w.onStartedWindow = { [unowned w] n in
            w.restoreOnOtherDisplay(n, overFullScreen: true)
            if blocked == "tile" { w.tileWindow[702] = n }
            if blocked == "unknown owner" { w.owner[701] = nil }
            if blocked == "display changed" { w.otherCurrent = 700 }
            if blocked == "sheet" { w.sheetOn[n] = 808 }
        }
        if blocked == "outside" { w.start("com.apple.TextEdit", policy: .regular, windows: 1) }
        _ = open(e, textEdit)
        check("no write to an unverified cross-display launch (\(blocked))",
              e.shown == nil && e.launched.isEmpty && w.assignments.isEmpty && w.apps.count == 1 &&
              !w.calls.contains { $0.hasPrefix("frame ") || $0.hasPrefix("fullScreen ") || $0.hasPrefix("current ") },
              "\(w.calls)")
    }
    for failure in ["position only", "cancelled", "reused pid"] {
        let (w, e, _) = groupedTriple()
        var wanted = true
        w.onStartedWindow = { [unowned w] n in
            w.restoreOnOtherDisplay(n, overFullScreen: true)
            if failure == "position only" { w.followsPosition = false }
            w.onSetFrame = { [unowned w] in
                w.onSetFrame = nil
                if failure == "cancelled" { wanted = false }
                if failure == "reused pid", let p = w.wins[n]?.pid { w.apps[p]?.launchedAt = 2_000_001 }
            }
        }
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, wanted: { wanted }) }
        let n = window(w, "com.apple.TextEdit")
        let frames = w.calls.filter { $0.hasPrefix("frame \(n) ") }
        check("a failed display move rolls back only the same launch (\(failure))",
              e.shown == nil && w.assignments.isEmpty && e.launched.isEmpty && w.apps.count == 1 &&
              !w.calls.contains { $0.hasPrefix("fullScreen ") } &&
              (failure == "reused pid" ? frames.count == 1 : w.wins[n]?.frame == remoteFrame && w.wins[n]?.spaces == [701]),
              "\(w.calls)")
    }
    for settles in [true, false] {
        let (w, e, _) = groupedTriple()
        w.onStartedWindow = { [unowned w] n in
            w.landing[n] = ([1, 100], w.clock + (settles ? 0.12 : 10))
        }
        _ = open(e, textEdit)
        check("a new launch waits for unambiguous membership and never guesses (settles \(settles))",
              w.assignments.isEmpty && (settles ? e.hosts[textEdit.id]?.direct != nil :
                  e.shown == nil && !w.calls.contains { $0.hasPrefix("fullScreen true") || $0.hasPrefix("frame ") }),
              "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    for situation in ["clear", "answered", "hidden", "timeout", "cancelled", "other Space", "reserved", "shared"] {
        let (w, e, _) = groupedTriple()
        w.restoredFullScreen.insert("com.apple.TextEdit")
        w.autoOnScreen = true
        e.options.startupQuestionWait = 1
        var n = 0, p: pid_t = 0, source: UInt64 = 0
        var waitStarted: Double?
        let sheet = ["answered", "hidden", "timeout", "cancelled", "other Space"].contains(situation)
        w.onLaunch = { pid in
            guard let window = w.apps[pid]?.windows.first, let s = w.wins[window]?.spaces.first else { return }
            p = pid
            n = window
            source = s
            w.hidden.remove(pid)
            w.current = s
            w.front = situation == "hidden" ? nil : pid
            if sheet { w.sheetOn[n] = 10001 }
            if situation == "reserved" { w.reservation[s] = HostLayout.plan(placed(page)) }
            if situation == "shared" {
                w.serverExtra = [ServerWindow(number: 10002, pid: pid, layer: 0, bounds: page, onScreen: true, alpha: 1)]
            }
        }
        w.onAsking = { window in
            if n != 0, window == n, waitStarted == nil { waitStarted = w.clock }
        }
        w.onClock = {
            guard let start = waitStarted, w.clock - start >= 0.3 else { return }
            if situation == "answered" { w.sheetOn[n] = nil }
            if situation == "other Space" { w.current = FakeHostWorld.desktop }
        }
        let r = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow,
                                      marginSpace: FakeHostWorld.marginSpace, wanted: {
            situation != "cancelled" || waitStarted.map { w.clock - $0 < 0.3 } != false
        }) }
        w.onLaunch = nil
        w.onAsking = nil
        w.onClock = nil
        let detail = "\(String(describing: r)) \(w.clock) \(w.calls)"
        if situation == "clear" || situation == "answered" {
            check("an exclusive restored document uses its existing full-screen Space (\(situation))",
                  r == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct?.source == source &&
                  w.bounds(window: n) == page && w.spaces(window: n) == [FakeHostWorld.marginSpace] &&
                  !w.calls.contains("fullScreen true \(n)") && w.assignments.isEmpty, detail)
            hostRun { await e.quitAll() }
            check("a restored document is given back at quit (\(situation))", w.apps[p] == nil && clean(w), "\(w.calls)")
        } else {
            let refused: Bool
            switch r {
            case .failed(.superseded, _)? where situation == "cancelled": refused = true
            case .failed(.window, let why)? where sheet: refused = why.contains("answer")
            case .failed(.windowMode, _)? where !sheet: refused = true
            default: refused = false
            }
            hostRun { await e.quitAll() }
            check("an unverified restored launch stays intact (\(situation))",
                  refused && e.hosts.isEmpty && w.apps[p] != nil &&
                  w.spaces(window: n) == [source] && w.directMoves == 0 && w.assignments.isEmpty &&
                  !w.calls.contains("terminate \(p)") && !w.calls.contains("fullScreen false \(n)") &&
                  (!sheet || w.sheetOn[n] == 10001) && (situation != "other Space" || w.current == FakeHostWorld.desktop),
                  detail)
        }
    }
    // A crash: the next launch gives a guest back from Margin's leftover Space (out of full screen, that Space destroyed),
    // an app with another document still running; a recycled pid is never touched.
    for change in ["other window", "sheet", "reused process", "split"] {
        let (w, e, url) = groupedTriple()
        _ = open(e, textEdit)
        guard let h = e.hosts[textEdit.id], h.direct != nil else { check("group recovery fixture", false); continue }
        switch change {
        case "sheet": w.sheetOn[h.window] = h.window + 100
        case "reused process": w.apps[h.pid]?.launchedAt = 80000
        case "split": w.tiles[FakeHostWorld.marginSpace]?.append(333)
        default:
            w.wins[9912] = .init(pid: h.pid, spaces: [1])
            w.apps[h.pid]?.windows.append(9912)
        }
        w.wins[FakeHostWorld.marginWindow] = nil
        let start = w.calls.count
        let next = HostEngine(system: w, marker: url, pid: 2)
        next.options.processPlacement = true
        hostRun { await next.recover() }
        let calls = Array(w.calls.dropFirst(start))
        check("crash recovery gives a guest back from Margin's leftover Space (\(change))",
              change == "reused process" ?
                  !calls.contains("fullScreen false \(h.window)") && !calls.contains("terminate \(h.pid)") && w.apps[h.pid] != nil :
                  calls.contains("fullScreen false \(h.window)") && w.wins[h.window]?.fullScreen != true &&
                  calls.contains("destroy \(FakeHostWorld.marginSpace)") &&
                  (change != "other window" || (w.apps[h.pid] != nil && !calls.contains("terminate \(h.pid)"))), "\(calls)")
    }
    // (A grouped switch reads each guest's question state: one unread read is read again, twice more at most within
    // `memberWait`, never taken for an answer; still unread, or the selection changed meanwhile, it's cancelled with
    // nothing guessed or undone.)
    for fault in ["brief AX loss", "persistent AX loss", "new selection"] {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        _ = open(e, notes)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit")
        let before = w.current
        let start = w.calls.count
        let lostAt = 1
        let external = fault.hasSuffix("new selection")
        var reads = 0
        w.onAsking = { _ in
            reads += 1
            if reads == lostAt { w.fail.insert("ax") }
            else if !fault.hasSuffix("persistent AX loss") { w.fail.remove("ax") }
        }
        w.onClock = {
            if external, reads == lostAt { w.current = FakeHostWorld.desktop }
        }
        let began = w.clock
        let result = hostRun { await e.show(textEdit.id) }
        let took = w.clock - began
        w.onClock = nil
        w.onAsking = nil
        w.fail.remove("ax")
        let calls = w.calls.dropFirst(start)
        let moves = calls.filter { $0.hasPrefix("current ") }
        if fault == "brief AX loss" {
            check("one incomplete prompt read recovers (\(fault))",
                  result == .shown(textEdit.id, placed: true) && e.shown == textEdit.id && reads == 3 && moves.isEmpty &&
                  calls.filter { $0.hasPrefix("frontmost ") } == ["frontmost \(p)"] && w.focused[p] == n && w.front == p,
                  "\(String(describing: result)) reads \(reads) \(calls)")
        } else {
            check("a prompt retry never guesses or undoes a selection (\(fault))",
                  e.shown == notes.id && w.current == (external ? FakeHostWorld.desktop : before) && moves.isEmpty &&
                  reads == (external ? lostAt : 3) && !calls.contains { $0.hasPrefix("frontmost ") || $0.hasPrefix("activate ") },
                  "shown \(e.shown as Any) \(reads) \(calls)")
        }
        if fault == "persistent AX loss" {
            check("a persistent prompt loss still cancels a grouped switch within its bound",
                  result == .failed(.superseded, "The active document changed.") && took < e.options.memberWait && e.shownFillsPage &&
                  e.hosts[textEdit.id]?.direct != nil, "\(String(describing: result)) took \(took)")
        }
        hostRun { await e.quitAll() }
        check("a switch with a lost prompt read quits clean (\(fault))", clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    for focus in ["selected", "other", "unknown", "left", "replaced", "cancelled sheet", "left after cancel"] {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        _ = open(e, notes)
        guard let h = e.hosts[textEdit.id], let d = h.direct else {
            check("group foreground fixture", false)
            hostRun { await e.quitAll() }
            continue
        }
        let alreadyFront = focus == "cancelled sheet" || focus == "left after cancel"
        w.front = alreadyFront ? h.pid : nil
        w.focused[h.pid] = focus == "unknown" || alreadyFront ? nil : (focus == "other" ? 9921 : d.document)
        let start = w.calls.count
        w.onFocusedRead = { pid in
            guard pid == h.pid, w.front == pid else { return }
            if focus == "left" || focus == "left after cancel" { w.front = 9999 }
            if focus == "replaced" { w.tileWindow[d.tile] = 9922 }
        }
        hostRun { await e.show(textEdit.id) }
        w.onFocusedRead = nil
        let calls = w.calls.dropFirst(start)
        // (A grouped switch asks for the app with its exact document as the focus, already in front or not, never a
        // separate activation; it's shown only once that document has the focus and is the one under the pointer.)
        let switched = !focus.hasPrefix("left") && focus != "replaced"
        check("native activation rechecks the focused window and selection (\(focus))",
              calls.contains("frontmost \(h.pid)") && !calls.contains { $0.hasPrefix("activate ") } &&
              (e.shown == textEdit.id) == switched && (!switched || w.focused[h.pid] == d.document) &&
              (!focus.hasPrefix("left") || w.front == 9999) &&
              (focus != "replaced" || w.tileWindow[d.tile] == 9922), "shown \(e.shown as Any) front \(w.front as Any) focused \(w.focused[h.pid] as Any) \(calls)")
        w.tileWindow[d.tile] = d.document
        hostRun { await e.quitAll() }
    }
    for interruptAt in ["frontmost"] {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        _ = open(e, notes)
        if let h = e.hosts[textEdit.id], let d = h.direct {
            let start = w.calls.count
            w.front = nil
            let previous = w.activatedAt.count
            w.raised.removeAll { $0 == d.document }
            w.onCall = { call in
                if call.hasPrefix("\(interruptAt) \(h.pid)") { w.tileWindow[d.tile] = 9912 }
            }
            hostRun { await e.show(textEdit.id) }
            w.onCall = nil
            let recent = w.calls.dropFirst(start)
            check("a replaced tile cannot be activated after a delayed \(interruptAt) request",
                  recent.contains("frontmost \(h.pid)") && w.activatedAt.count == previous &&
                  !w.raised.contains(d.document) && (interruptAt != "frontmost" || w.front != h.pid) &&
                  !recent.contains { $0.hasPrefix("activate ") } && e.shown == notes.id, "shown \(e.shown as Any) front \(w.front as Any) \(recent)")
            w.tileWindow[d.tile] = d.document
        } else { check("group focus fixture", false) }
        hostRun { await e.quitAll() }
    }
    // (A grouped guest parks where it is: only a change in its own tile or the shell's stops that.)
    for change in ["window", "shell"] {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        guard let d = e.hosts[textEdit.id]?.direct else { check("expected group guest", false); continue }
        let moves = w.directMoves
        if change == "window" { w.tileWindow[d.tile] = 902 } else { w.tileWindow[d.base] = 903 }
        hostRun { await e.parkShown(why: "test") }
        check("a changed \(change) blocks native return without hiding or replacing the document",
              w.directMoves == moves && e.shownFillsPage && w.hidden.isEmpty && !w.frozen, "\(w.calls)")
        w.tileWindow[d.tile] = d.document
        w.tileWindow[d.base] = d.shell
        hostRun { await e.quitAll() }
        check("a later valid return still works after a changed \(change)", clean(w), "\(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = window(w, "com.apple.TextEdit")
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        let host = e.hosts[textEdit.id]
        host?.frameChanged = true
        host?.original = page.insetBy(dx: 100, dy: 50)
        w.fail.insert("exitFullScreen")
        hostRun { await e.close(textEdit.id) }
        check("a borrowed app that acknowledged but ignored exit gets no desktop frame writes",
              w.wins[n]?.fullScreen == true && w.apps[p] != nil &&
              w.calls.contains("fullScreen false \(n)") && !w.calls.contains { $0.hasPrefix("frame \(n) ") } &&
              !w.calls.contains("terminate \(p)") && !w.frozen, "home \(host?.directHome as Any) direct \(host?.direct != nil) \(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("an owned full-screen guest occupies the page without a process assignment",
              e.mode(of: textEdit.id) == .fullScreen && e.shownFillsPage && w.assignments.isEmpty &&
              w.shows(n) && w.bounds(window: n) == page, "\(String(describing: result)) \(w.calls)")
        let moves = w.directMoves
        for _ in 0..<6 { e.poll(); hostRun { await w.sleep(0.25) } }
        hostRun { await e.pageRectChanged(placed(page)) }
        check("unchanged native layout does no work", w.directMoves == moves, "\(w.calls)")
        let right = CGRect(x: 8, y: 74, width: 1234, height: 900)
        let drag = e.dragging(true)
        e.follow(placed(right))
        hostRun { await w.sleep(0.1) }
        _ = e.dragging(false)
        check("live resize positions a native guest with the sidebar on the right and a toolbar",
              drag && w.bounds(window: n) == right && w.directMoves == moves, "\(w.calls)")
        hostRun { await e.pageRectChanged(placed(right)) }
        _ = open(e, notes)
        let m = window(w, "com.apple.Notes")
        check("a second guest joins the group and takes the page", e.shown == notes.id && w.shows(m) &&
              w.bounds(window: m) == page && w.spaces(window: n) == [FakeHostWorld.marginSpace] &&
              w.tiles[FakeHostWorld.marginSpace]?.count == 3, "\(w.calls)")
        hostRun { await e.show(textEdit.id) }
        check("switching back reuses the original tile without another full-screen request",
              e.shown == textEdit.id && w.shows(n) && w.bounds(window: n) == page && w.focused[pid(w, "com.apple.TextEdit")] == n &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1 && w.tiles[FakeHostWorld.marginSpace]?.count == 3, "\(w.calls)")
        hostRun { await e.parkShown(why: "test") }
        check("parking leaves no empty Space", w.tiles.values.allSatisfy { !$0.isEmpty }, "\(w.calls)")
        hostRun { await e.quitAll() }
        check("quitting from parked gives all native Spaces back", clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        w.fail.insert("AXHidden")
        _ = open(e, notes)
        let m = window(w, "com.apple.Notes")
        check("a native switch never depends on a process hide", e.shown == notes.id && w.shows(m) && e.shownFillsPage &&
              w.bounds(window: m) == page && w.hidden.isEmpty && w.spaces(window: n) == [FakeHostWorld.marginSpace] &&
              pid(w, "com.apple.TextEdit") == p, "\(w.calls)")
        hostRun { await e.quitAll() }
        check("a switch with no hide leaves no tile behind", clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    // A member out of full screen by its own app's doing (the green button, ⌃⌘F), parked or shown: macOS returns its
    // window to a Desktop and takes its tile out of Margin's Space. Its membership ends there (the others' layout fitted
    // again, nothing written to the tile it left), and its next show takes the same window into full screen and back
    // into the group: no relaunch, no other window.
    for shownWhenLeft in [false, true] {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        _ = open(e, notes)
        let m = window(w, "com.apple.Notes"), q = pid(w, "com.apple.Notes")
        let (leaving, lp, other, id) = shownWhenLeft ? (m, q, n, notes.id) : (n, p, m, textEdit.id)
        guard let left = e.hosts[id]?.direct?.tile else { check("a returned guest's fixture", false); continue }
        w.applyFullScreen(pid: lp, window: leaving, false)
        let start = w.calls.count
        var result: HostResult?
        if shownWhenLeft {
            // (Shown: the poll finds it on the Desktop and takes it back in, as any shown window found outside.)
            for _ in 0..<4 { e.poll(); hostRun { await w.sleep(0.25) } }
            result = hostRun { await e.show(id) }
        } else {
            result = hostRun { await e.show(id) }
        }
        let calls = Array(w.calls.dropFirst(start))
        let label = shownWhenLeft ? "a shown guest that left full screen on its own is taken back into the single Space" :
            "a guest returned to the desktop can re-enter full screen without relaunching"
        check(label,
              result == .shown(id, placed: true) && e.shown == id && w.shows(leaving) && e.shownFillsPage &&
              w.bounds(window: leaving) == page && w.wins[leaving]?.fullScreen == true &&
              w.spaces(window: leaving) == [FakeHostWorld.marginSpace] && w.front == lp &&
              pid(w, shownWhenLeft ? "com.apple.Notes" : "com.apple.TextEdit") == lp &&
              w.calls.filter { $0 == "fullScreen true \(leaving)" }.count == 2 &&
              w.calls.filter { $0.hasPrefix("launch ") }.count == 2 && w.apps.count == 2 &&
              e.hosts[id]?.direct != nil && e.hosts[id]?.direct?.tile != left &&
              e.hosts[shownWhenLeft ? textEdit.id : notes.id]?.direct != nil && w.tiles[FakeHostWorld.marginSpace]?.count == 3 &&
              w.spaces(window: other) == [FakeHostWorld.marginSpace] &&
              !calls.contains { $0.hasPrefix("moveTile \(left) ") || $0.hasPrefix("destroy ") || $0 == "fullScreen false \(leaving)" },
              "\(String(describing: result)) shown \(e.shown as Any) \(calls)")
        hostRun { await e.quitAll() }
        check("a re-entered guest leaves no native tile behind (\(shownWhenLeft ? "shown" : "parked") when it left)",
              clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    // A member parked by Margin's window leaving full screen (its display gone): AppKit returned its document to the
    // Desktop and the shell's Space is gone with its tile. No longer reported shown or filling the page, its membership
    // dropped with no write to the Space that's gone; shown again in a windowed shell, or in a new full-screen one.
    for fullScreenAgain in [false, true] {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        w.applyFullScreen(pid: p, window: n, false)
        w.marginLeavesFullScreen()
        w.tiles[FakeHostWorld.marginSpace] = nil
        let start = w.calls.count
        hostRun { await e.parkShown(why: "display disconnected") }
        let parkCalls = Array(w.calls.dropFirst(start))
        check("a member whose shell Space is gone is no longer reported shown (\(fullScreenAgain ? "full screen" : "windowed") next)",
              e.shown == nil && !e.shownFillsPage && e.hosts[textEdit.id]?.direct == nil && e.hosts[textEdit.id] != nil &&
              w.spaces(window: n) == [FakeHostWorld.desktop] && w.apps[p] != nil &&
              !parkCalls.contains { $0.hasPrefix("moveTile ") || $0.hasPrefix("reserve ") || $0.hasPrefix("destroy ") || $0.hasPrefix("fullScreen ") || $0.hasPrefix("maxTiles ") },
              "shown \(e.shown as Any) \(parkCalls)")
        if fullScreenAgain {
            w.marginEntersFullScreen()
            let result = open(e, textEdit)
            check("a member returned to the desktop with its shell Space is admitted again in the new one",
                  result == .shown(textEdit.id, placed: true) && w.shows(n) && e.shownFillsPage && w.bounds(window: n) == page &&
                  w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.wins[n]?.fullScreen == true &&
                  pid(w, "com.apple.TextEdit") == p && w.calls.filter { $0 == "fullScreen true \(n)" }.count == 2 &&
                  w.calls.filter { $0.hasPrefix("launch ") }.count == 1, "\(String(describing: result)) \(w.calls)")
        } else {
            let inset = page.insetBy(dx: 80, dy: 60)
            let result = hostRun { await e.open(app: textEdit, in: placed(inset), marginWindow: 1, marginSpace: 1) }
            check("a verified desktop return outlives the deleted shell Space",
                  result == .shown(textEdit.id, placed: true) && w.shows(n) && !e.shownFillsPage && w.bounds(window: n) == inset &&
                  w.wins[n]?.fullScreen == false && w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1 &&
                  pid(w, "com.apple.TextEdit") == p, "\(String(describing: result)) \(w.calls)")
        }
        hostRun { await e.quitAll() }
        check("a member returned with its shell Space quits clean (\(fullScreenAgain ? "full screen" : "windowed"))",
              clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    // A question only Accessibility sees (macOS 27's sheet, an app-modal alert) on the member shown: parking it would
    // leave the question under Margin's page. Left shown with it, as is an unread question state; parked once it's gone.
    for question in ["modal", "sheet", "unread"] {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        switch question {
        case "modal": w.appModal[p] = 129
        case "sheet": w.sheetOn[n] = 9990
        default: w.fail.insert("ax")
        }
        let start = w.calls.count
        hostRun { await e.parkShown(why: "question") }
        check("native guests retain a modal question (\(question))",
              e.shown == textEdit.id && w.shows(n) && e.shownFillsPage && w.bounds(window: n) == page &&
              w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.calls.count == start, "\(w.calls.dropFirst(start))")
        w.appModal[p] = nil
        w.sheetOn[n] = nil
        w.fail.remove("ax")
        hostRun { await e.parkShown(why: "test") }
        check("a member with no question up parks behind Margin's page (\(question))",
              e.shown == nil && !e.shownFillsPage && w.calls.count == start, "\(w.calls.dropFirst(start))")
        let result = open(e, textEdit)
        check("the member is shown again without another full-screen request (\(question))",
              result == .shown(textEdit.id, placed: true) && e.shownFillsPage &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1, "\(w.calls)")
        hostRun { await e.quitAll() }
        check("a member that kept its question quits clean (\(question))", clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    // ...and a grouped switch away from it: the question stays where it is, in front.
    do {
        let (w, e, _) = groupedTriple()
        _ = open(e, notes)
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        w.sheetOn[n] = 9990
        let start = w.calls.count
        let result = hostRun { await e.show(notes.id) }
        check("a grouped switch leaves a member's question in front",
              e.shown == textEdit.id && w.front == p && w.sheetOn[n] != nil && e.shownFillsPage &&
              !w.calls.dropFirst(start).contains { $0.hasPrefix("frontmost ") || $0.hasPrefix("moveTile ") },
              "\(String(describing: result)) \(w.calls.dropFirst(start))")
        w.sheetOn[n] = nil
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        let left = CGRect(x: 276, y: 41, width: 610, height: 933)
        let right = CGRect(x: 894, y: 41, width: 610, height: 933)
        let extra = HostExtra(target: notes, role: .pane, rect: right)
        hostRun { await e.setLayout(main: textEdit, mainRect: left, extras: [extra], in: placed(page), marginWindow: 1, marginSpace: 100) }
        let a = window(w, "com.apple.TextEdit"), b = window(w, "com.apple.Notes")
        check("opening a split brings both panes and the controls back into the same Space",
              w.spaces(window: a) == [100] && w.spaces(window: b) == [100] && w.current == 100 &&
              w.bounds(window: a) == left && w.bounds(window: b) == right, "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    for scenario in ["late launch", "late entry", "late twice", "sheet on retry", "lost cover", "unknown", "moved"] {
        let (w, e, _) = groupedTriple()
        let n = w.nextWindow
        var reads = 0
        w.unreadablePrompt = { number in
            guard number == n, w.frozen, let window = w.wins[n],
                  window.fullScreen == (scenario == "late entry") else { return false }
            reads += 1
            if reads == 1 {
                if scenario == "lost cover" { w.frozen = false }
                if scenario == "moved" { w.current = 999 }
                return true
            }
            if scenario == "sheet on retry" { w.sheetOn[n] = 939 }
            return scenario == "unknown" || (scenario == "late twice" && reads == 2)
        }
        _ = open(e, textEdit)
        let shouldOpen = scenario.hasPrefix("late")
        let asks = w.calls.filter { $0 == "fullScreen true \(n)" }.count
        check("check a missing fresh launch prompt without repeating the full-screen action (\(scenario))",
              reads > 0 && (shouldOpen ? (e.shownFillsPage && e.hosts[textEdit.id]?.direct != nil && asks == 1) : asks == 0),
              "reads \(reads), \(w.calls)")
        w.unreadablePrompt = nil
        w.sheetOn[n] = nil
        hostRun { await e.quitAll() }
    }
    // (The old order, its Desktop's activation before the first ask: `frontBeforeAsk`.)
    for scenario in ["automatic", "manual", "no jump", "refused", "different Space", "before move", "prompt",
                     "late focus", "lost focus", "moved after focus", "late prompt", "new input"] {
        let (w, e, _) = groupedTriple()
        e.options.frontBeforeAsk = true
        e.hidesFromDock = { false }
        w.dockFullScreen = ["com.apple.TextEdit"]
        w.frontShowsDesktop = scenario == "automatic"
        w.currentOnlyFullScreen = true
        w.jumpOnFullScreen = scenario != "no jump"
        if scenario == "before move" { w.beforeSelection = { w.current = 999 } }
        if scenario == "new input" { w.beforeSelection = { w.inputInterrupted = true } }
        if scenario == "refused" { w.fail.insert("fullScreen") }
        let n = w.nextWindow
        w.onCall = { call in
            if call == "fullScreen true \(n)", scenario == "different Space" { w.current = 999 }
        }
        if scenario == "prompt" {
            w.onAsking = { number in
                if number == n, w.current == FakeHostWorld.desktop { w.sheetOn[n] = 9123 }
            }
        }
        var interrupted: Double?
        if ["late focus", "lost focus", "moved after focus", "late prompt"].contains(scenario) {
            w.onAsking = { number in
                guard number == n, w.current == FakeHostWorld.desktop, interrupted == nil,
                      w.front == w.wins[n]?.pid else { return }
                interrupted = w.clock
                w.front = 90210
            }
            w.onClock = {
                guard let start = interrupted, w.clock - start >= 0.04, w.front == 90210 else { return }
                if scenario == "moved after focus" { w.current = 999 }
                if scenario == "late prompt" { w.sheetOn[n] = 9123 }
                if scenario != "lost focus" { w.front = w.wins[n]?.pid }
            }
        }
        _ = open(e, textEdit)
        w.onCall = nil
        w.onClock = nil
        let count = w.calls.filter { $0 == "fullScreen true \(n)" }.count
        let ready = e.shownFillsPage && w.shows(n) && e.hosts[textEdit.id]?.direct != nil
        let ok: Bool
        switch scenario {
        case "refused": ok = w.current == FakeHostWorld.marginSpace && count == 1
        case "different Space": ok = w.current == 999 && count == 1
        case "before move": ok = w.current == 999 && count == 0
        case "new input": ok = w.inputInterrupted && w.frontedApps.isEmpty && count == 0
        case "prompt": ok = count == 0
        case "moved after focus": ok = interrupted != nil && w.current == 999 && count == 0
        case "lost focus", "late prompt": ok = interrupted != nil && count == 0
        case "late focus": ok = interrupted != nil && ready && count == 1
        default: ok = ready && count == 1
        }
        check("regular launch: foreground the new app under cover (\(scenario))", ok && !w.frozen, "\(w.calls)")
        w.onAsking = nil
        w.beforeSelection = nil
        w.sheetOn[n] = nil
        hostRun { await e.quitAll() }
    }
    // Asked from Margin's Space first (Freeform, App Store: the Desktop's detour cost ~0.5 s and two Space changes, past
    // the freeze, the real screen 2026-12-17 20:27): no Desktop, no activation when the app goes in from there; an app
    // that only goes in from its Desktop asked again from there with its app in front, within `askFirstRefusal`.
    for needsFront in [false, true] {
        let (w, e, _) = groupedTriple()
        e.options.frontBeforeAsk = false
        e.hidesFromDock = { false }
        w.dockFullScreen = ["com.apple.TextEdit"]
        w.currentOnlyFullScreen = needsFront
        w.jumpOnFullScreen = true
        w.front = 1 // (Margin in front, as at a pick in its sidebar)
        let n = w.nextWindow
        var desktopAt: Double?
        w.onCall = { [unowned w] _ in if desktopAt == nil, w.current == FakeHostWorld.desktop { desktopAt = w.clock } }
        let t0 = w.clock
        let result = open(e, textEdit)
        w.onCall = nil
        let asks = w.calls.filter { $0 == "fullScreen true \(n)" }.count
        let firstAsk = w.calls.firstIndex(of: "fullScreen true \(n)") ?? -1
        let frontedBefore = w.calls.prefix(max(0, firstAsk)).contains { $0.hasPrefix("frontmost ") }
        let placed = e.shownFillsPage && w.shows(n) && e.hosts[textEdit.id]?.direct != nil
        check(needsFront ? "an app that goes into full screen only from its Desktop: asked again from there, in front, placed"
                         : "a fresh launch asked from Margin's Space first: its Desktop never current, not fronted before the ask, placed",
              placed && !w.frozen && w.current == FakeHostWorld.marginSpace && !frontedBefore &&
              (needsFront ? asks == 2 && desktopAt != nil : asks == 1 && desktopAt == nil),
              "\(String(describing: result)) asks \(asks) desktop at \(String(describing: desktopAt.map { $0 - t0 })) in \(w.clock - t0) s \(w.calls)")
        hostRun { await e.quitAll() }
    }
    // The window server's owner of the new full-screen Space read late, a moment after the entry landed (Safari 3×, Warp
    // once: "could not verify both owners", the real screen 2026-12-17 20:56): read again for `tileMoveWait`, then
    // placed; still wrong after it, failed with what was wrong said.
    for lateBy in [0.3, 5.0] {
        let (w, e, _) = groupedTriple()
        var hidden: (UInt64, pid_t)?, since: Double?
        let n = w.nextWindow
        w.onAsking = { [unowned w] _ in
            if since == nil, let win = w.wins[n], let space = win.spaces.first, space != FakeHostWorld.marginSpace,
               w.tiles[space] != nil, let pid = w.owner[space], pid == win.pid {
                hidden = (space, pid); since = w.clock; w.owner[space] = 0
            }
        }
        w.onClock = { [unowned w] in
            if let (space, pid) = hidden, let at = since, w.clock - at >= lateBy { w.owner[space] = pid; hidden = nil }
        }
        let result = open(e, textEdit)
        w.onClock = nil
        w.onAsking = nil
        let placed = e.shownFillsPage && e.hosts[textEdit.id]?.direct != nil
        check("its Space's owner read \(lateBy) s late: \(lateBy < 1 ? "read again, placed" : "failed")",
              since != nil && (lateBy < 1 ? placed : !placed) && !w.frozen, "\(String(describing: result)) \(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
    }
    // The Dock's add-tile admission (DockTiles.swift, decisions/2026-12-17-dock-tile-admission.md): a fresh document on
    // its Desktop joins a companion's one-tile Space by the Dock, then is taken into Margin's Space. Never its own ask,
    // never a Space of its own, Margin's Space current throughout; the companion and its Space gone after.
    for (label, apps, bundle) in [("one document", [textEdit], "com.apple.TextEdit"), ("a second document", [textEdit, notes], "com.apple.Notes")] {
        let (w, e) = groupedWorld(dock: true)
        var left: [UInt64] = []
        w.onCall = { [unowned w] _ in if w.current != FakeHostWorld.marginSpace { left.append(w.current) } }
        var results: [HostResult?] = []
        for app in apps { results.append(open(e, app)) }
        w.onCall = nil
        let last = apps.last!
        let n = window(w, bundle)
        let asks = w.calls.filter { $0.hasPrefix("fullScreen true") }.count
        let docks = w.calls.filter { $0.hasPrefix("dockTile ") }.count
        let spaces = w.tiles.keys.filter { $0 != FakeHostWorld.marginSpace }
        check("the Dock's add-tile admits \(label): no ask of its own, no Space change, the companion's Space gone",
              zip(results, apps).allSatisfy { $0.0 == .shown($0.1.id, placed: true) } &&
              e.shown == last.id && e.hosts[last.id]?.direct != nil && w.spaces(window: n) == [FakeHostWorld.marginSpace] &&
              asks == 0 && docks == apps.count && left.isEmpty && spaces.isEmpty && !w.frozen &&
              w.tiles[FakeHostWorld.marginSpace]?.count == apps.count + 1,
              "\(results) asks \(asks) docks \(docks) left \(left) spaces \(spaces) \(w.calls.suffix(14))")
        hostRun { await e.quitAll() }
    }
    // Refused by the Dock (nothing changed yet): asked again for a moment (its `switching`), then window mode, never its
    // own ask or a Space of its own (decisions/2026-12-18-dock-tiles-only.md); the Dock again at its next selection.
    do {
        let (w, e) = groupedWorld(dock: true)
        w.fail.insert("dock")
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let docks = w.calls.filter { $0.hasPrefix("dockTile ") }.count
        check("refused by the Dock: asked again a moment, then window mode, never its own ask",
              result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct == nil &&
              !w.calls.contains("fullScreen true \(n)") && docks > 1 &&
              w.tiles.keys.filter { $0 != FakeHostWorld.marginSpace }.isEmpty && !w.frozen,
              "\(String(describing: result)) docks \(docks) \(w.calls.suffix(14))")
        w.fail.remove("dock")
        _ = open(e, notes)
        _ = open(e, textEdit)
        check("… the Dock taking it again: admitted at its next selection", e.hosts[textEdit.id]?.direct != nil &&
              !w.calls.contains("fullScreen true \(n)"), "\(w.calls.suffix(14))")
        hostRun { await e.quitAll() }
    }
    // Its window's Space read a moment late: read again, then admitted.
    do {
        let (w, e) = groupedWorld(dock: true)
        w.fail.insert("dock late")
        let result = open(e, textEdit)
        check("the Dock's tile read a moment late: admitted", result == .shown(textEdit.id, placed: true) &&
              e.hosts[textEdit.id]?.direct != nil && !w.calls.contains { $0.hasPrefix("fullScreen true") } && !w.frozen,
              "\(String(describing: result)) \(w.calls.suffix(14))")
        hostRun { await e.quitAll() }
    }
    // An app that activates itself as its window is placed, its Desktop made current (VS Code, the real Mac 2026-12-17
    // 22:49:58): Margin's Space made current again once, the document placed.
    do {
        let (w, e) = groupedWorld(dock: true)
        var switched = false
        w.onClock = { [unowned w] in
            guard !switched, (w.tiles[FakeHostWorld.marginSpace]?.count ?? 0) >= 2, w.current == FakeHostWorld.marginSpace else { return }
            switched = true
            w.current = FakeHostWorld.desktop
        }
        let result = open(e, textEdit)
        w.onClock = nil
        check("docked, its Desktop made current by its own activation as it's placed: Margin's Space current again, placed",
              switched && result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              w.current == FakeHostWorld.marginSpace && !w.frozen, "\(String(describing: result)) \(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
    }
    // An app that leaves the Dock's tile itself as it's placed, back on its Desktop with that Desktop current: Margin's
    // Space current again, its window let settle, asked of the Dock once more in the same open: placed, never its own
    // ask (decisions/2026-12-18-dock-tiles-only.md).
    do {
        let (w, e) = groupedWorld(dock: true)
        var left = false
        w.onClock = { [unowned w] in
            guard !left, let tiles = w.tiles[FakeHostWorld.marginSpace], tiles.count >= 2, let t = tiles.last,
                  let n = w.tileWindow[t], w.wins[n]?.pid != 1 else { return }
            left = true
            w.tiles[FakeHostWorld.marginSpace]?.removeLast()
            w.tileWindow[t] = nil
            w.wins[n]?.fullScreen = false
            w.wins[n]?.tiled = false
            w.wins[n]?.spaces = [FakeHostWorld.desktop]
            w.current = FakeHostWorld.desktop
        }
        let first = open(e, textEdit)
        w.onClock = nil
        let n = window(w, "com.apple.TextEdit")
        check("an app that leaves the Dock's tile: asked of the Dock again in the same open, placed, never its own ask",
              left && first == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              !w.calls.contains("fullScreen true \(n)") && w.calls.filter { $0.hasPrefix("dockTile ") }.count == 2 &&
              w.current == FakeHostWorld.marginSpace && w.tiles[FakeHostWorld.marginSpace]?.count == 2 && !w.frozen,
              "\(String(describing: first)) \(w.calls.suffix(16))")
        hostRun { await e.quitAll() }
        check("… and given back at the quit", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // Its activation makes its Desktop current again and again (VS Code, docked, every open on the real Mac 2026-12-17:
    // mid-fit, and just after it): Margin's Space made current again each time (three at most), the document placed,
    // a member, and no tile in Margin's Space the group doesn't count.
    for times in [2, 3] {
        let (w, e) = groupedWorld(dock: true)
        var switched = 0
        w.onClock = { [unowned w] in
            guard switched < times, (w.tiles[FakeHostWorld.marginSpace]?.count ?? 0) >= 2, w.current == FakeHostWorld.marginSpace else { return }
            switched += 1
            w.current = FakeHostWorld.desktop
        }
        let result = open(e, textEdit)
        w.onClock = nil
        let n = window(w, "com.apple.TextEdit")
        check("docked, its Desktop made current \(times) times by its own activation: Margin's Space current again, placed, counted",
              switched == times && result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              w.current == FakeHostWorld.marginSpace && w.spaces(window: n) == [FakeHostWorld.marginSpace] &&
              w.tiles[FakeHostWorld.marginSpace]?.count == 2 && !w.calls.contains { $0.hasPrefix("fullScreen true") } && !w.frozen,
              "\(String(describing: result)) switched \(switched) \(w.calls.suffix(12))")
        _ = open(e, notes)
        check("… and the next app admitted beside it", e.hosts[notes.id]?.direct != nil && w.tiles[FakeHostWorld.marginSpace]?.count == 3,
              "\(w.calls.suffix(10))")
        hostRun { await e.quitAll() }
        check("… and both given back at the quit", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // A freshly launched app's own activation makes its Desktop current before the Dock's ask, or while the companion is
    // made (the real Mac 2026-12-18 00:40:44: Music, the App Store, Freeform and Games, each then in window mode): Margin's
    // Space made current again under the cover, the document admitted all the same.
    for when in ["before the Dock's ask", "as its companion is made"] {
        let (w, e) = groupedWorld(dock: true)
        _ = open(e, textEdit)
        var switched = 0
        if when == "before the Dock's ask" {
            // (As it launches: its window's Desktop made current by its activation.)
            w.onCall = { [unowned w] call in
                guard switched == 0, call == "launch com.apple.Notes" else { return }
                switched += 1
                w.current = FakeHostWorld.desktop
            }
        } else if let ops = e.groupOperations {
            // (Just as the companion's Space comes.)
            var o = ops
            o = .init(capacity: ops.capacity, position: ops.position, detach: ops.detach, companion: { [unowned w] shell, source in
                let made = ops.companion(shell, source)
                if source == nil, switched == 0 { switched += 1; w.current = FakeHostWorld.desktop }
                return made
            }, identity: ops.identity, hit: ops.hit, dockTile: ops.dockTile)
            e.groupOperations = o
        }
        let result = open(e, notes)
        w.onCall = nil
        check("docked, its Desktop made current \(when): Margin's Space current again, admitted beside the first",
              switched == 1 && result == .shown(notes.id, placed: true) && e.hosts[notes.id]?.direct != nil &&
              w.current == FakeHostWorld.marginSpace && w.tiles[FakeHostWorld.marginSpace]?.count == 3 &&
              !w.calls.contains { $0.hasPrefix("fullScreen true") } && !w.frozen,
              "\(String(describing: result)) switched \(switched) \(w.calls.suffix(14))")
        hostRun { await e.quitAll() }
        check("… and both given back at the quit (\(when))", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // Its Desktop current without end, and its tile's move back refused: kept a member in Margin's Space, never a tile
    // the group doesn't count (VS Code, 2026-12-17 23:07:48: that stray tile failed every later open and the quit).
    do {
        let (w, e) = groupedWorld(dock: true)
        var placedOnce = false
        w.onClock = { [unowned w] in
            guard (w.tiles[FakeHostWorld.marginSpace]?.count ?? 0) >= 2 else { return }
            placedOnce = true
            w.moveRefused = true
            if w.current == FakeHostWorld.marginSpace { w.current = FakeHostWorld.desktop }
        }
        let result = open(e, textEdit)
        w.onClock = nil
        w.moveRefused = false
        w.current = FakeHostWorld.marginSpace
        let host = e.hosts[textEdit.id]
        check("docked, never fitted and its move back refused: kept a member, no stray tile",
              placedOnce && result == .shown(textEdit.id, placed: true) && host?.direct != nil &&
              w.tiles[FakeHostWorld.marginSpace]?.count == 2 && !w.calls.contains { $0.hasPrefix("fullScreen true") },
              "\(String(describing: result)) tiles \(w.tiles[FakeHostWorld.marginSpace] ?? []) \(w.calls.suffix(14))")
        _ = open(e, notes)
        check("… the next app still admitted into the group", e.hosts[notes.id]?.direct != nil, "\(w.calls.suffix(10))")
        hostRun { await e.quitAll() }
        check("… and both given back at the quit", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // A member's app quit by the person, or its window closed by its app: out of the group at once. With three tiles or
    // more its tile stays in Margin's Space as a placeholder (the real Mac 2026-12-17 23:50:44, Notes; on 27.3 nothing
    // removes it, and one moved out leaves a Space no sweep removes, 2026-12-18): kept there, counted, never moved. The
    // next app admitted beside it, and every other member given back at the quit (the real Mac 2026-12-17 22:13: Music
    // and Games quit from the Dock, then every open in window mode and five refusals at Margin's quit).
    for how in ["its app quit", "its window closed"] {
        let (w, e) = groupedWorld(dock: true)
        w.installed.insert("test.margin.third")
        _ = open(e, textEdit)
        _ = open(e, notes)
        let p = pid(w, "com.apple.Notes"), n = window(w, "com.apple.Notes")
        guard let tile = w.tiles[FakeHostWorld.marginSpace]?.first(where: { w.tileWindow[$0] == n }) else {
            check("a member gone: fixture (\(how))", false, "\(w.tiles)")
            continue
        }
        let before = w.calls.count
        if how == "its app quit" {
            var events: [HostEvent] = []
            e.onEvent = { events.append($0) }
            w.quitNow(p)
            // (A window of no running app's in its place; a destroy of it is rejected on 27.3.)
            w.tileWindow[tile] = w.nextWindow
            w.nextWindow += 1
            w.placeholders.insert(tile)
            w.fail.insert("destroy")
            // (macOS makes the parked TextEdit the front app as Notes goes, heard before Notes' quit: the real Mac
            // 2026-12-18 00:14:35, Reminders.)
            let other = pid(w, "com.apple.TextEdit")
            w.front = other
            e.frontChanged(other)
            e.poll()
            for _ in 0..<3 { _ = hostRun { await e.repairCutOrder(0) } }
            e.onEvent = nil
            check("a member gone (its app quit): the parked app macOS makes the front one not taken for the person's open",
                  !events.contains(.broughtForward(textEdit.id)) && e.hosts[textEdit.id]?.direct != nil &&
                      !w.calls.contains("fullScreen false \(window(w, "com.apple.TextEdit"))"),
                  "\(events) \(w.calls.dropFirst(before).suffix(10))")
        } else {
            // (Its item closed after the grace.)
            var events: [HostEvent] = []
            e.onEvent = { events.append($0) }
            w.closeWindow(n)
            w.tileWindow[tile] = w.nextWindow
            w.nextWindow += 1
            w.placeholders.insert(tile)
            e.poll()
            e.poll()
            w.clock += HostReconciler.goneGrace + 0.1
            e.poll()
            let until = Date().addingTimeInterval(5)
            repeat { _ = hostRun { await e.activateShown(at: nil); return true } } while !events.contains(.windowClosed(notes.id)) && Date() < until
            e.onEvent = nil
        }
        w.clock += 1
        e.poll()
        _ = hostRun { await e.activateShown(at: nil); return true }
        check("a member gone (\(how)): its placeholder tile kept in Margin's Space, never moved out, no Space made",
              w.tiles[FakeHostWorld.marginSpace]?.contains(tile) == true && w.ownerlessFullScreenSpaces() == [] &&
                  !w.calls.dropFirst(before).contains { $0.hasPrefix("moveTile \(tile) ") || $0.hasPrefix("companion") },
              "tiles \(w.tiles) \(w.calls.dropFirst(before).suffix(10))")
        let third = HostTarget.app("test.margin.third")
        let result = open(e, third)
        check("a member gone (\(how)): out of the group, the next app admitted beside its placeholder",
              e.hosts[notes.id] == nil && result == .shown(third.id, placed: true) && e.hosts[third.id]?.direct != nil &&
              e.hosts[textEdit.id]?.direct != nil && w.tiles[FakeHostWorld.marginSpace]?.count == 4 &&
              w.tiles[FakeHostWorld.marginSpace]?.contains(tile) == true,
              "\(String(describing: result)) tiles \(w.tiles[FakeHostWorld.marginSpace] ?? []) \(w.calls.suffix(14))")
        _ = open(e, textEdit)
        check("a member gone (\(how)): the others still switched between", e.shown == textEdit.id && e.hosts[textEdit.id]?.phase == .shown,
              "\(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
        check("a member gone (\(how)): every other given back at the quit, only the placeholder left with Margin's base",
              w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && !w.frozen &&
              w.running(bundleId: "com.apple.TextEdit").isEmpty && w.running(bundleId: "test.margin.third").isEmpty,
              "\(w.tiles) \(w.calls.suffix(16))")
    }
    // A parked member's window closed by its app, still listed by the window server (off screen, in no Space), its tile
    // holding a placeholder (the real Mac 2026-12-18 00:55, TextEdit): its item closed at the next poll, its tile kept as
    // a placeholder, the group whole for the next open, everything else given back at the quit.
    do {
        let (w, e) = groupedWorld(dock: true)
        w.installed.insert("test.margin.third")
        w.keepsClosed.insert("com.apple.TextEdit")
        w.onDestroyed = { pid, n in e.observer.heard(pid: pid, .destroyed, n) } // (Accessibility's destroyed, as on the real Mac)
        _ = open(e, textEdit)
        _ = open(e, notes) // (TextEdit parked)
        let n = window(w, "com.apple.TextEdit")
        let tile = w.tiles[FakeHostWorld.marginSpace]?.first { w.tileWindow[$0] == n }
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        w.closeWindow(n)
        for _ in 0..<3 { e.poll(); w.clock += 0.2 }
        e.onEvent = nil
        check("a parked member's window closed, still listed: its item closed, its tile kept as a placeholder",
              events.contains(.windowClosed(textEdit.id)) && e.hosts[textEdit.id] == nil && tile != nil &&
                  w.tiles[FakeHostWorld.marginSpace]?.contains(tile ?? 0) == true,
              "\(events) tiles \(w.tiles[FakeHostWorld.marginSpace] ?? []) \(w.calls.suffix(8))")
        let result = open(e, .app("test.margin.third"))
        check("… the next app admitted beside it", result == .shown(HostTarget.app("test.margin.third").id, placed: true) &&
                  e.hosts[HostTarget.app("test.margin.third").id]?.direct != nil && w.tiles[FakeHostWorld.marginSpace]?.count == 4,
              "\(String(describing: result)) \(w.calls.suffix(10))")
        hostRun { await e.quitAll() }
        check("… and the others given back at the quit", w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && !w.frozen &&
                  w.running(bundleId: "com.apple.Notes").isEmpty && w.running(bundleId: "test.margin.third").isEmpty,
              "\(w.calls.suffix(14))")
    }
    // The only member's app quit: a pair's tile, which macOS removes at once (the lab, 2026-12-18): the placeholder
    // forgotten as it goes, the group restored, the next app admitted as the first again.
    do {
        let (w, e) = groupedWorld(dock: true)
        _ = open(e, notes)
        let p = pid(w, "com.apple.Notes"), n = window(w, "com.apple.Notes")
        if let tile = w.tiles[FakeHostWorld.marginSpace]?.first(where: { w.tileWindow[$0] == n }) {
            w.quitNow(p)
            w.tileWindow[tile] = w.nextWindow
            w.nextWindow += 1
            w.placeholders.insert(tile)
            e.poll()
            // (Gone a moment later.)
            w.tiles[FakeHostWorld.marginSpace]?.removeAll { $0 == tile }
            w.placeholders.remove(tile)
            w.clock += 0.5
            e.poll()
            _ = hostRun { await e.activateShown(at: nil); return true }
            e.poll()
        }
        let result = open(e, textEdit)
        check("a pair's member gone: its tile gone with it, the group restored, the next app admitted as the first",
              e.hosts[notes.id] == nil && result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              w.tiles[FakeHostWorld.marginSpace]?.count == 2,
              "\(String(describing: result)) tiles \(w.tiles[FakeHostWorld.marginSpace] ?? []) \(w.calls.suffix(14))")
        hostRun { await e.quitAll() }
        check("… and given back at the quit", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // Margin's quit with a group of three: the first two moved out into spares one after another, then their exits from
    // full screen asked at once, beside the last one's own return; everything given back, nothing left over (one after
    // another, each waiting on its own exit, ten took 11 s on the real Mac 2026-12-17 23:56:30).
    do {
        let (w, e) = groupedWorld(dock: true)
        w.installed.insert("test.margin.third")
        _ = open(e, textEdit)
        _ = open(e, notes)
        _ = open(e, .app("test.margin.third"))
        let before = w.calls.count
        let t0 = w.clock
        hostRun { await e.quitAll() }
        let quitCalls = Array(w.calls[before...])
        let moves = quitCalls.indices.filter { quitCalls[$0].hasPrefix("moveTile ") }
        let exits = quitCalls.indices.filter { quitCalls[$0].hasPrefix("fullScreen false") }
        check("Margin's quit with a group of three: two moved out first, their exits asked at once, all given back",
              moves.count >= 2 && exits.count >= 2 && moves[1] < exits[0] && clean(w) && w.apps.isEmpty,
              "took \(w.clock - t0) \(quitCalls)")
    }
    // At the quit, a member's question state unread once just after its companion closed (Accessibility busy as its Space
    // changed): read again, then out of full screen and given back (the real Mac 2026-12-17 20:36:22: the App Store,
    // Music, Freeform and Warp each left full screen, "question unread").
    do {
        let (w, e) = groupedWorld(dock: true)
        _ = open(e, textEdit)
        _ = open(e, notes)
        let n = window(w, "com.apple.Notes") // (the one returned by a spare: the other is the final pair's)
        var missed = 0
        w.unreadablePrompt = { number in
            // (Unread once, in the spare Space its return took it to: just after its companion closed.)
            guard number == n, missed < 1, w.wins[n]?.fullScreen == true, let at = w.wins[n]?.spaces, at != [FakeHostWorld.marginSpace],
                  w.tiles[at.first ?? 0]?.count == 1 else { return false }
            missed += 1
            return true
        }
        hostRun { await e.quitAll() }
        w.unreadablePrompt = nil
        check("at the quit, a question state unread once after its companion closed: read again, given back",
              missed == 1 && clean(w) && w.apps.isEmpty, "missed \(missed) \(w.calls.suffix(16))")
    }
    // Under the cover in its own Space over the transitions (CoverSpace.swift), no freeze is taken: the cover holds the
    // screen, Margin's live page moving on it. A cover that's only a panel: the freeze as before.
    for above in [true, false] {
        let (w, e) = groupedWorld(dock: true)
        var up = false, frozenUnder = 0, ticks = 0
        e.screenCover = { on in up = on; return on }
        e.screenCoverAbove = { above && up }
        w.onClock = { [unowned w] in if up { ticks += 1; if w.frozen { frozenUnder += 1 } } }
        let result = open(e, textEdit)
        w.onClock = nil
        check("the Dock's admission under a cover \(above ? "over the transitions: never frozen" : "that's a panel: frozen under it")",
              result == .shown(textEdit.id, placed: true) && ticks > 0 && (above ? frozenUnder == 0 : frozenUnder > 0) && !w.frozen,
              "\(String(describing: result)) ticks \(ticks) frozen \(frozenUnder)")
        hostRun { await e.quitAll() }
    }
    // A refused move into the group: the open fails with the shell and the document as they were (no other route), the
    // next selection of the same launch admits it, and the quit gives it back.
    do {
        let (w, e, _) = groupedTriple()
        w.moveRefused = true
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        check("a refused native move rolls back before anything is placed",
              result.map { if case .failed(.windowMode, _) = $0 { return true } else { return false } } == true &&
              e.hosts.isEmpty && w.apps[p] != nil && w.spaces(window: n) == [1] && w.wins[n]?.fullScreen == false &&
              w.tiles[FakeHostWorld.marginSpace] == [FakeHostWorld.marginTile] && w.reserved(space: FakeHostWorld.marginSpace) == .zero &&
              w.assignments.isEmpty && !w.frozen, "\(String(describing: result)) \(w.calls)")
        w.moveRefused = false
        hostRun { await e.pageRectChanged(placed(page)) }
        e.poll()
        check("geometry and reconciliation never retry a refused move", e.shown == nil &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1, "\(w.calls)")
        _ = open(e, textEdit)
        check("selecting the same window can recover a failed move", e.shownFillsPage && e.hosts[textEdit.id]?.direct != nil &&
              w.bounds(window: n) == page && w.calls.filter { $0 == "fullScreen true \(n)" }.count == 2 &&
              w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 1 && w.apps.count == 1 && !w.frozen, "\(w.calls)")
        hostRun { await e.quitAll() }
        check("recovered move gives the document back on quit", clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    for replacing in [false, true] {
        for grouped in [false, true] {
            let (w, e, _) = grouped ? groupedTriple() : nativePair()
            w.fixedSize["com.apple.TextEdit"] = CGSize(width: 480, height: 632)
            w.notFullScreen.insert("com.apple.TextEdit")
            w.frontShowsDesktop = true
            if replacing {
                w.fail.insert("assignNoOp")
                w.onClock = {
                    guard w.now() >= 1.4, let p = w.apps.values.first?.pid, let n = w.apps[p]?.windows.first else { return }
                    w.onClock = nil
                    w.fail.remove("assignNoOp")
                    w.closeWindow(n)
                    let document = w.nextWindow
                    w.nextWindow += 1
                    w.wins[document] = FakeHostWorld.Win(pid: p, spaces: [1])
                    w.apps[p]?.windows.append(document)
                }
            } else {
                w.assignAfterActivation = true
            }
            let result = open(e, textEdit)
            w.onClock = nil
            let n = window(w, "com.apple.TextEdit")
            // (Its document, unlike the chooser, can go full screen: into the group when there is one, else placed at the page.)
            check("a fixed chooser can finish its first placement after activation or hand off to its document (replacement \(replacing), group \(grouped))",
                  result == .shown(textEdit.id, placed: true) && w.shows(n) && w.current == 100 &&
                  e.shownFillsPage == (replacing && grouped) && (e.hosts[textEdit.id]?.direct != nil) == (replacing && grouped) &&
                  (!replacing || w.bounds(window: n) == page) && (replacing || w.assignments.count == 2) && !w.frozen &&
                  w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 1, "\(String(describing: result)) fills \(e.shownFillsPage) assignments \(w.assignments.count) \(w.calls)")
            hostRun { await e.quitAll() }
        }
    }
    // Quit while the middle guest's full-screen exit briefly hides who owns its window: given back and its app asked
    // to quit once that's clear, never with its owner unread or its pid recycled (the group's 3 s confirmation then).
    // Its question state read after its return too (decisions/2026-12-16-signed-single-space.md: only a verified exclusive
    // launch asked to quit): a sheet up, coming up late or never read, or one read of another owner, and it's left running,
    // its document where it was given back. "delayed inventory": an unaccounted window of its app's on the Desktop as the
    // close decides, its document ordered out: not verified alone, left running too.
    for state in ["returns", "missing", "reused", "second document", "delayed desktop", "prompt", "late sheet",
                  "persistent unknown", "late prompt read", "conflict", "delayed inventory"] {
        let (w, e, _) = groupedTriple()
        w.installed.insert("test.margin.third")
        _ = open(e, textEdit)
        _ = open(e, notes)
        _ = open(e, .app("test.margin.third"))
        guard let middle = e.hosts[notes.id], let tile = middle.direct, e.hosts.count == 3 else {
            check("three-app quit fixture", false)
            continue
        }
        let pid = middle.pid, doc = tile.document, extra = 9913
        var exitStarted: Double?
        var missed = false
        if ["late prompt read", "persistent unknown", "late sheet"].contains(state) {
            w.unreadablePrompt = { n in
                guard n == doc, exitStarted != nil else { return false }
                if missed && state == "late sheet" { w.sheetOn[doc] = extra + 1 }
                defer { missed = true }
                return !missed || state == "persistent unknown"
            }
        }
        w.onCall = { call in
            guard call == "fullScreen false \(doc)", exitStarted == nil else { return }
            exitStarted = w.clock
            if state == "delayed desktop" { w.landing[doc] = ([tile.source], w.clock + 0.45) }
            if state == "delayed inventory" { w.orderedOut.insert(doc) }
            w.ownerRead = { number, real in
                guard number == doc else { return real }
                if state == "conflict" {
                    w.ownerRead = nil // (even one conflicting read stops this quit)
                    return 900
                }
                return nil
            }
            if state == "conflict" { return }
            w.serverExtra = [ServerWindow(number: extra, pid: pid, bounds: FakeHostWorld.display)]
            w.serverSpaces[extra] = [FakeHostWorld.desktop]
        }
        w.onClock = {
            guard let start = exitStarted, w.clock - start >= 0.08, !w.serverExtra.isEmpty else { return }
            if state != "missing" { w.ownerRead = nil }
            if state == "delayed inventory" {
                if w.clock - start < 0.4 { return }
                w.orderedOut.remove(doc)
            }
            if state == "prompt" { w.sheetOn[doc] = extra + 1 }
            if state == "reused" { w.apps[pid]?.launchedAt = 2_000_001 }
            if state == "second document" {
                w.wins[extra + 1] = .init(pid: pid, spaces: [FakeHostWorld.desktop])
                w.apps[pid]?.windows.append(extra + 1)
            }
            w.serverExtra.removeAll()
            w.serverSpaces[extra] = nil
        }
        hostRun { await e.quitAll() }
        w.onCall = nil
        w.onClock = nil
        w.ownerRead = nil
        w.unreadablePrompt = nil
        let shouldQuit = ["returns", "delayed desktop", "late prompt read"].contains(state)
        let limit = ["missing", "reused"].contains(state) ? 3.5 : 1.5
        check("quit with three guests and a gap in the middle document's owner (\(state))",
              (!["late prompt read", "persistent unknown", "late sheet"].contains(state) || missed) &&
              exitStarted != nil && w.calls.contains("terminate \(pid)") == shouldQuit &&
              w.calls.filter { $0.hasPrefix("terminate ") }.count == (shouldQuit ? 3 : 2) &&
              (shouldQuit || !w.calls.contains("close \(doc)")) && w.clock - (exitStarted ?? 0) < limit,
              "took \(w.clock - (exitStarted ?? 0)) terminate \(w.calls.filter { $0.hasPrefix("terminate ") }) closeDoc \(w.calls.contains("close \(doc)"))")
        if ["prompt", "late sheet", "persistent unknown", "conflict", "delayed inventory"].contains(state) {
            check("a returned document Margin can't verify alone is left running where it was given back (\(state))",
                  w.apps[pid] != nil && w.spaces(window: doc) == [FakeHostWorld.desktop] && w.wins[doc]?.fullScreen == false &&
                  (!state.hasSuffix("sheet") && state != "prompt" || w.sheetOn[doc] != nil) &&
                  w.ownerlessFullScreenSpaces() == [] && w.destroyedWithWindows == 0 && !w.frozen,
                  "spaces \(w.spaces(window: doc) as Any) full \(w.wins[doc]?.fullScreen as Any) \(w.calls.suffix(12))")
        }
    }
    for refusal in [false, true] {
        let (w, e) = groupedWorld()
        w.restoredFullScreen.insert("com.apple.TextEdit")
        w.autoOnScreen = true
        w.onLaunch = { pid in
            guard let window = w.apps[pid]?.windows.first, let source = w.wins[window]?.spaces.first else { return }
            w.hidden.remove(pid)
            w.current = source
            w.front = pid
            w.pendingRestoration[pid] = 6
            if refusal { w.serverExtra = [ServerWindow(number: 10002, pid: pid, layer: 0, bounds: page, onScreen: true, alpha: 1)] }
        }
        let result = open(e, textEdit)
        check("delayed AX restoration requires an exclusive document (second window \(refusal))",
              refusal ? e.shown == nil && w.directMoves == 0 :
                  e.hosts[textEdit.id]?.direct != nil && e.shown == textEdit.id,
              "\(String(describing: result)) \(w.calls)")
        if !refusal { hostRun { await e.quitAll() } }
    }
    do {
        let first: [String: Any] = ["id64": 100, "type": 4]
        let second: [String: Any] = ["id64": 200, "type": 4, "pid": 42]
        func row(_ name: String, _ current: UInt64, _ spaces: [[String: Any]]) -> [String: Any] {
            ["Display Identifier": name, "Current Space": ["id64": current], "Spaces": spaces]
        }
        let valid = row("one", 100, [first, second])
        let desk: [String: Any] = ["id64": 9, "type": 0]
        let here = row("one", 100, [first, desk])
        let away = row("one", 9, [first, desk])
        check("covered launch can visit only its exact desktop and shell on one unchanged display",
              DisplaySpaces.selectionDisplay([here], from: 100, to: 9, launchDesktop: 9) == "one" &&
              DisplaySpaces.selectionDisplay([away], from: 9, to: 100, launchDesktop: 9) == "one" &&
              DisplaySpaces.selectionDisplay([here], from: 100, to: 9, launchDesktop: 100) == nil &&
              DisplaySpaces.selectionDisplay([here], from: 100, to: 9, launchDesktop: 7) == nil &&
              DisplaySpaces.selectionDisplay([away], from: 100, to: 9, launchDesktop: 9) == nil &&
              DisplaySpaces.selectionDisplay([here, away], from: 100, to: 9, launchDesktop: 9) == nil)

        let expected = HostApp(pid: 42, bundleId: "test.margin.guest", launchedAt: 42)
        func launchCheck(_ first: HostApp?, _ second: HostApp?, reads: Int, matches: Bool) -> Bool {
            var count = 0
            let value = NativeFocus.currentLaunch(expected) {
                count += 1
                return count == 1 ? first : second
            }
            return count == reads && expected.identifies(value) == matches
        }
        let noTime = HostApp(pid: 42, bundleId: expected.bundleId, launchedAt: nil)
        let replaced = HostApp(pid: 42, bundleId: expected.bundleId, launchedAt: 92)
        let other = HostApp(pid: 42, bundleId: "test.margin.other", launchedAt: nil)
        check("a native selection retries a missing launch only once and never retries a different owner",
              launchCheck(expected, nil, reads: 1, matches: true) && launchCheck(nil, expected, reads: 2, matches: true) &&
              launchCheck(noTime, expected, reads: 2, matches: true) && launchCheck(nil, nil, reads: 2, matches: false) &&
              launchCheck(nil, replaced, reads: 2, matches: false) && launchCheck(replaced, expected, reads: 1, matches: false) &&
              launchCheck(other, expected, reads: 1, matches: false))
        check("a native selection requires the original active full-screen Space on its own display",
              DisplaySpaces.selectionDisplay([valid], from: 100, to: 200) == "one" &&
              DisplaySpaces.selectionDisplay([valid], from: 200, to: 100) == nil &&
              DisplaySpaces.selectionDisplay([valid, valid], from: 100, to: 200) == nil &&
              DisplaySpaces.selectionDisplay([row("one", 100, [first]), row("two", 200, [second])], from: 100, to: 200) == nil &&
              DisplaySpaces.selectionDisplay([row("one", 100, [first, ["id64": 200, "type": 0]])], from: 100, to: 200) == nil)
        let read = DisplaySpaces.nativePair([valid], source: 200, shell: 100)
        check("native transfer reads one display and the guest's owner", read?.current == 100 && read?.owner == 42)
        for invalid in [[row("one", 100, [first]), row("two", 200, [second])], [valid, valid],
                        [row("one", 0, [first, second])], [row("one", 100, [first, ["id64": 200, "type": 0]])],
                        [row("one", 100, [first, ["id64": 200, "type": 4, "pid": "unknown"]])]] {
            check("a missing, ambiguous or cross-display pair is never writable",
                  DisplaySpaces.nativePair(invalid, source: 200, shell: 100) == nil)
        }
    }
    do {
        let a = MarginGuest(launch: 111, pid: 123, window: 98)
        let b = MarginGuest(launch: 112, pid: 124, window: 99)
        let left = HostPresentations.Window(HostPresentations())
        let right = HostPresentations.Window(HostPresentations())
        if let first = left.claim(a, pane: 0), let second = left.claim(b, pane: 0),
           let foreign = right.claim(a, pane: 0), let other = right.claim(b, pane: 0),
           var ticket = left.reserve(a, pane: 0), ticket.confirm(a) {
            let original = ticket.ticket
            check("matching numbers from another coordinator cannot change a group",
                  !ticket.resizeShown(foreign) && !ticket.canDetach(other) &&
                  !ticket.resizeShown(second) && !ticket.canDetach(first) &&
                  ticket.ticket.layout == original.layout && ticket.canDetach(second))
            let pending = left.reserve(b, pane: 0)
            check("a pending selection blocks both old fits, cancelling it restores the active layout",
                  !ticket.canDetach(second) && !ticket.resizeShown(first) && pending?.retire() == true &&
                  ticket.resizeShown(first) && ticket.canDetach(second) && ticket.retire() && !ticket.canDetach(second))
        } else { check("claimed the two matching documents in isolated observers", false) }
    }
    do {
        let shared = HostPresentations()
        let other = HostPresentations.Window(shared)
        let a = MarginGuest(launch: 12, pid: 15, window: 70)
        var old: HostPresentations.Window? = HostPresentations.Window(shared)
        var ticket = old?.reserve(a, pane: 1)
        let stale = ticket
        check("layout and request generations survive the Swift boundary",
              ticket?.resize() == true && ticket?.ticket.request == stale?.ticket.request &&
              stale?.confirm(a) == false && ticket?.confirm(a) == true && other.reserve(a, pane: 0) == nil)
        old = nil
        let new = other.reserve(a, pane: 0)
        check("closing a shell invalidates its pending callbacks without holding its guest",
              new?.confirm(a) == true && ticket?.retire() == false && new?.retire() == true)
    }
    do {
        let (w, e, _) = groupedTriple()
        w.moveLag = 0.05
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100,
                                   wanted: { w.directMoves == 0 }) }
        check("a selection superseded during transfer returns only its own tile before any layout write",
              w.directMoves == 2 && e.shown == nil && !w.frozen &&
              w.tiles[100] == [101] && w.apps.count == 1, "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = groupedTriple()
        w.moveLag = 0.05
        w.onClock = {
            guard w.directMoves == 1, let tile = w.tiles[100]?.last else { return }
            w.onClock = nil
            w.tileWindow[tile] = 808
        }
        _ = open(e, textEdit)
        w.onClock = nil
        check("a tile changing documents during a move cannot be fitted, moved back or used to quit the app",
              w.directMoves == 1 && e.shown == nil && !w.frozen &&
              !w.calls.contains { $0.hasPrefix("terminate ") } && w.apps.count == 1, "\(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = window(w, "com.apple.TextEdit")
        let before = w.bounds(window: n)
        _ = open(e, textEdit)
        check("outside windows require the card action", w.directMoves == 0 && e.hosts.isEmpty && w.assignments.isEmpty)
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        check("the card can host one desktop window without taking the launch",
              w.shows(n) && e.shownFillsPage && e.launched.isEmpty && w.assignments.isEmpty, "\(w.calls)")
        hostRun { await e.close(textEdit.id) }
        check("closing an outside window's tab releases it without pressing close or quitting",
              w.apps[p] != nil && w.spaces(window: n) == [1] && w.bounds(window: n) == before && clean(w) &&
              w.assignments.isEmpty && w.hidden.isEmpty && !w.calls.contains("terminate \(p)"), "\(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 2)
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        check("the card cannot borrow an ambiguous launch", e.hosts.isEmpty && w.assignments.isEmpty &&
              w.directMoves == 0 && w.apps[p]?.windows.count == 2 && e.launched.isEmpty, "\(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        w.fail.insert("assignNoOp")
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        w.fail.remove("assignNoOp")
        w.appModal[p] = 129
        _ = open(e, textEdit)
        check("a prompt prevents a placement retry", e.shown == nil && e.launched.isEmpty, "\(w.calls)")
        w.appModal[p] = nil
        w.wins[n]?.spaces = [100]
        _ = open(e, textEdit)
        check("a blocked retry did not lose the exact launch that subsequently reached Margin",
              e.shown == textEdit.id && e.launched[p] != nil && w.apps.count == 1 && w.shows(n), "\(w.calls)")
    }
    for blocked in ["expired", "different window", "extra document"] {
        let (w, e, _) = ordinary()
        w.fail.insert("assignNoOp")
        _ = open(e, textEdit)
        w.fail.remove("assignNoOp")
        let p = pid(w, "com.apple.TextEdit")
        if blocked == "expired" { w.clock += e.options.returnsWithin + 1 }
        else {
            w.wins[800] = .init(pid: p, spaces: [1])
            if blocked == "different window" {
                w.wins[window(w, "com.apple.TextEdit")] = nil
                w.apps[p]?.windows = [800]
            } else { w.apps[p]?.windows.append(800) }
        }
        let moves = w.assignments.count
        _ = open(e, textEdit)
        check("a placement record cannot reclaim an unrelated window (\(blocked))",
              e.shown == nil && e.launched.isEmpty && w.assignments.count == moves && w.apps.count == 1, "\(w.calls)")
    }
    for replaced in [false, true] {
        let (w, e, _) = ordinary()
        w.fail.insert("assignNoOp")
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        w.fail.remove("assignNoOp")
        if replaced { w.apps[p]?.launchedAt = 2_000_001 }
        _ = open(e, textEdit)
        if replaced {
            check("a new launch reusing a failed pid stays outside", e.shown == nil && e.launched.isEmpty && !w.shows(n), "\(w.calls)")
        } else {
            check("a click after a failed placement retries only the same launch and window",
                  w.shows(n) && e.shown == textEdit.id && e.launched[p] != nil && w.apps.count == 1, "\(w.calls)")
        }
    }
    do {
        let (w, e, _) = groupedTriple()
        w.launchesHidden.insert("com.apple.TextEdit")
        w.hiddenFlagStale = true
        w.hiddenBoundsDisappear = true
        w.unhideRefused = true
        _ = open(e, textEdit)
        check("a stale hidden flag cannot drop a new native launch", e.shownFillsPage && w.hidden.isEmpty &&
              w.shows(window(w, "com.apple.TextEdit")), "\(w.calls)")
    }
    for late in [true, false] {
        let (w, e, _) = groupedTriple()
        w.axBusyFor["com.apple.TextEdit"] = 0.40
        if late { w.takesLate.insert("com.apple.TextEdit") }
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("a busy app gets a bounded full-screen ask and no duplicate transition (late \(late))",
              e.shownFillsPage && w.shows(n) && w.directMoves == 1 &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == (late ? 1 : 2), "\(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        w.staged = true
        w.stageMember = 0.32
        w.stageEnter = 0.32
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("membership and tile identity must both arrive before transfer", w.shows(n) && e.shownFillsPage &&
              w.bounds(window: n) == page && w.directMoves == 1 && w.clock >= 0.32, "\(w.calls)")
    }
    for signal in ["AX", "Space", "unknown"] {
        let (w, e, _) = groupedTriple()
        w.staged = true
        w.stageList = signal == "Space" ? 0.2 : 1.9
        w.stageMember = 2
        w.stageEnter = 2
        let n = w.nextWindow
        if signal == "unknown" { w.fullScreenUnread.insert(n) }
        if signal == "Space" { w.fullScreenReportDelay = 2 }
        _ = open(e, textEdit)
        check("slow full screen keeps its budget with \(signal) evidence", e.shownFillsPage &&
              w.shows(n) && w.clock >= 2 && w.directMoves == 1 && w.assignments.isEmpty &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1, "\(w.calls)")
    }
    for permanent in [false, true] {
        let (w, e, _) = groupedTriple()
        // Accept the request without actually entering full screen. A window
        // that requires the active Space can succeed once placed in Margin.
        if permanent { w.fail.insert("fullScreen") } else { w.currentOnlyFullScreen = true }
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("an idle full-screen refusal avoids the full transition timeout", !e.shownFillsPage &&
              w.shows(n) && w.clock < 3, "\(w.clock) \(w.calls)")
        for _ in 0..<3 {
            hostRun { await e.parkShown(why: "another selection") }
            hostRun { await e.show(textEdit.id) }
        }
        check("a parked app gets just one new request (permanent refusal \(permanent))",
              e.shownFillsPage == !permanent && w.shows(n) && w.bounds(window: n) == page &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == 2 && !w.frozen, "\(w.calls)")
        hostRun { await e.quitAll() }
        check("a retried request cleans up (permanent refusal \(permanent))", clean(w), "\(w.calls)")
    }
    for blocked in ["document", "question", "freeze", "another Space", "user frame", "outside open"] {
        let (w, e, _) = groupedTriple()
        w.moveRefused = true
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        w.moveRefused = false
        hostRun { await e.parkShown(why: "switch away") }
        if blocked == "document" {
            let other = w.nextWindow
            w.nextWindow += 1
            w.wins[other] = FakeHostWorld.Win(pid: p, spaces: [1])
            w.apps[p]?.windows.append(other)
        } else if blocked == "another Space" { w.current = 1 }
        else if blocked == "user frame" { e.hosts[textEdit.id]?.draggedIn = page.insetBy(dx: 80, dy: 60) }
        else if blocked == "outside open" { e.hosts[textEdit.id]?.outsideOpens = 1 }
        else if blocked == "question" { w.appModal[p] = 129 }
        else { w.fail.insert("freeze") }
        let moves = w.assignments.count
        hostRun { await e.show(textEdit.id) }
        check("skip native retry with an unsafe \(blocked)", !e.shownFillsPage && !w.frozen &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1 &&
              w.assignments.count == moves && !w.calls.contains("terminate \(p)"), "\(w.calls)")
    }
    for hasOtherDocument in [false, true] {
        let (w, e, _) = groupedTriple()
        w.dockFullScreen = ["com.apple.Notes"]
        w.coldDockOnly = w.dockFullScreen
        w.appVersions["com.apple.Notes"] = "4.12 (2700)"
        w.launchWindows = hasOtherDocument ? 2 : 1
        w.fail.insert("assign")
        let result = open(e, notes)
        if hasOtherDocument {
            check("a second document blocks the native launch retry",
                  w.apps.count == 1 && w.apps.values.first?.windows.count == 2 &&
                  !w.calls.contains { $0.hasPrefix("terminate ") }, "\(w.calls)")
        } else {
            check("a full-screen policy fixed at launch gets one fresh regular start before ordinary placement",
                  result == .shown(notes.id, placed: true) && e.shownFillsPage &&
                  w.calls.filter { $0 == "launch com.apple.Notes" }.count == 1 &&
                  w.calls.filter { $0 == "dock com.apple.Notes" }.count == 2 &&
                  w.assignments.isEmpty, "\(String(describing: result)) \(w.calls)")
            hostRun { await e.close(notes.id) }
            w.calls = []
            _ = open(e, notes)
            check("the next native open uses the verified launch policy without a restart",
                  e.shownFillsPage && !w.calls.contains("launch com.apple.Notes") &&
                  w.calls.filter { $0 == "dock com.apple.Notes" }.count == 1, "\(w.calls)")
        }
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = groupedTriple()
        w.restoredFullScreen.insert("com.apple.TextEdit")
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("a restored owned tile is reused", w.shows(n) && e.shownFillsPage && !w.calls.contains("fullScreen true \(n)"), "\(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        w.tiles[100] = [101, 202]
        _ = open(e, textEdit)
        check("a split somebody else owns is never changed", w.directMoves == 0 && w.tiles[100] == [101, 202] && w.reserves.isEmpty, "\(w.calls)")
    }
    do {
        let (w, e, _) = groupedTriple()
        w.notFullScreen.insert("com.apple.TextEdit")
        w.fixedSize["com.apple.TextEdit"] = CGSize(width: 320, height: 240)
        _ = open(e, textEdit)
        check("fixed-size apps retain ordinary placement", w.directMoves == 0 && e.mode(of: textEdit.id) == .window &&
              w.shows(window(w, "com.apple.TextEdit")), "\(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        w.launchesHidden.insert("com.apple.TextEdit")
        w.unhideRefused = true
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("a hidden owned launch can be shown through Accessibility when unhide is refused",
              w.hidden.isEmpty && w.shows(n) && w.bounds(window: n) == page && w.assignments.count == 1, "\(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        let size = CGSize(width: page.width, height: page.height - 70)
        w.maxSize["com.apple.TextEdit"] = size
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let asked = w.calls.filter { $0.hasPrefix("frame ") }
        for _ in 0..<4 { e.poll(); hostRun { await w.sleep(0.25) } }
        hostRun { await e.pageRectChanged(placed(page)) }
        check("a window capped at desktop height stays flush with the toolbar without repeated resize attempts",
              w.bounds(window: n) == CGRect(origin: page.origin, size: size) && w.calls.filter { $0.hasPrefix("frame ") } == asked, "\(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        w.restoredFullScreen.insert("com.apple.TextEdit")
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        check("an owned launch restored into native full screen is normalized once", e.shown == textEdit.id &&
              w.shows(n) && w.wins[n]?.fullScreen == false && w.bounds(window: n) == page, "\(w.calls)")
        let placed = w.assignments.count
        w.jumpOnFullScreen = false
        _ = w.applyFullScreen(pid: p, window: n, true)
        let before = w.calls.filter { $0.hasPrefix("frame ") }
        for _ in 0..<8 { e.poll(); hostRun { await w.sleep(0.25) } }
        check("a guest entering its own full screen stays there without placement retries", w.wins[n]?.fullScreen == true &&
              e.shown == textEdit.id && w.assignments.count == placed && w.calls.filter { $0.hasPrefix("frame ") } == before, "\(w.calls)")
        _ = w.applyFullScreen(pid: p, window: n, false)
        for _ in 0..<5 { e.poll(); hostRun { await w.sleep(0.25) } }
        check("when native full screen ends the guest returns to its pane", w.shows(n) && w.bounds(window: n) == page &&
              e.shown == textEdit.id && w.assignments.count == placed + 1, "\(w.calls)")
    }
    do {
        func uses(_ major: Int, _ minor: Int) -> Bool {
            HostDestination.requiresProcessPlacement(OperatingSystemVersion(majorVersion: major, minorVersion: minor, patchVersion: 0))
        }
        check("hosting by process placement from macOS 27.0 on, none before", !uses(26, 5) && uses(27, 0) && uses(27, 2) && uses(27, 3) && uses(28, 0))
        let (w, e, url) = ordinary()
        w.hiddenBoundsDisappear = true
        w.hiddenFlagStale = true
        w.autoOnScreen = true
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        check("owned app goes into Margin without a native full-screen guest", e.shown == textEdit.id && w.shows(n) && w.bounds(window: n) == page &&
              w.assignments.map(\.1) == [100] && w.wins[n]?.fullScreen == false && !e.preparesOutOfSight, "\(String(describing: result)) \(w.calls)")
        let other = open(e, notes)
        let m = window(w, "com.apple.Notes")
        for _ in 0..<5 { e.poll() }
        check("hidden app missing from server metadata stays parked", w.hidden.contains(p) && w.shows(m) && !w.shows(n) && e.hosts[textEdit.id] != nil &&
              HostMarker.read(url)?.assignments?.first(where: { $0.pid == p })?.hidden == true, "\(String(describing: other)) \(w.calls)")
        _ = open(e, textEdit)
        let narrower = page.insetBy(dx: 50, dy: 30)
        hostRun { await e.pageRectChanged(placed(narrower)) }
        check("return and resize use the live window with no second assignment", w.shows(n) && !w.shows(m) && w.bounds(window: n) == narrower && w.assignments.count == 2, "\(w.calls)")
        w.apps[p]?.refusesQuit = true
        hostRun { await e.quitAll() }
        check("quit releases hidden apps and returns a surviving launch to its desktop", w.hidden.isEmpty && w.assignments.filter { $0.1 == 1 }.count == 2 &&
              !w.assignments.isEmpty && w.wins.values.allSatisfy { $0.pid != p || $0.spaces == [1] } && !w.frozen, "\(w.assignments) \(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        w.marginLeavesFullScreen()
        let r = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 1, marginSpace: 1) }
        let n = window(w, "com.apple.TextEdit")
        check("desktop destination fits an ordinary window without taking over the desktop", w.shows(n) && w.bounds(window: n) == page && w.assignments.isEmpty,
              "\(String(describing: r)) \(w.calls)")
        hostRun { await e.quitAll() }
        check("the desktop is never destroyed or reserved", w.spaceType(1) == ManagedSpace.desktopType && w.assignments.isEmpty && !w.frozen)
    }
    do {
        let (w, e, _) = ordinary()
        w.marginLeavesFullScreen()
        let inset = page.insetBy(dx: 68, dy: 40)
        check("a desktop is offered only to a windowed session", e.hostingSpace(ofWindow: 1, allowDesktop: true) == 1 &&
              e.hostingSpace(ofWindow: 1, allowDesktop: false) == nil)
        _ = hostRun { await e.open(app: textEdit, in: placed(inset), marginWindow: 1, marginSpace: 1) }
        let n = window(w, "com.apple.TextEdit")
        w.marginEntersFullScreen()
        _ = open(e, textEdit)
        check("the same window follows entry into full screen", w.shows(n) && w.bounds(window: n) == page &&
              w.spaces(window: n) == [100] && w.assignments.map(\.1) == [100], "\(w.calls) \(w.assignments) \(String(describing: w.bounds(window: n)))")
        w.marginLeavesFullScreen()
        _ = hostRun { await e.open(app: textEdit, in: placed(inset), marginWindow: 1, marginSpace: 1) }
        check("the same window follows the shell back to its desktop", w.shows(n) && w.bounds(window: n) == inset &&
              w.spaces(window: n) == [1] && w.assignments.map(\.1) == [100, 1], "\(w.calls)")
        hostRun { await e.quitAll() }
        check("already home, no further assignment at quit", w.assignments.count == 2 && !w.frozen)
    }
    for failure in ["assignNoOp", "assign", "windowOwner"] {
        let (w, e, _) = ordinary()
        w.fail.insert(failure)
        let r = open(e, notes)
        check("an unverified transfer is never shown or retried in a loop (\(failure))", e.shown == nil && e.hosts.isEmpty && w.assignments.count <= 2 &&
              w.hidden.isEmpty && !w.frozen && !w.apps.isEmpty, "\(String(describing: r)) \(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        let p = w.start("com.apple.Notes", policy: .regular, windows: 2)
        let result = open(e, notes)
        check("outside documents stay in place", w.assignments.isEmpty && e.shown == nil && w.apps[p]?.windows.count == 2 && w.hidden.isEmpty, "\(String(describing: result))")
        hostRun { await e.open(app: notes, in: placed(page), marginWindow: 1, marginSpace: 100, takeOutside: true) }
        check("the outside card can bring the app forward without moving or quitting it", w.front == p && w.assignments.isEmpty && e.launched.isEmpty)
    }
    do {
        let (w, e, _) = ordinary()
        let original = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let observer = w.onAppQuit
        var replacement: pid_t = 0
        w.onAppQuit = { [weak w] p in
            observer?(p)
            if p == original { replacement = w?.start("com.apple.Safari", policy: .regular, windows: 1) ?? 0 }
        }
        let result = hostRun { await e.restartSafari(pid: original) }
        hostRun { await e.quitAll() }
        check("an independent Safari launch during restart stays outside Margin and survives quit",
              { if case .notRestarted? = result { return true }; return false }() &&
              replacement > 0 && w.apps[replacement] != nil && !w.calls.contains("terminate \(replacement)") && w.assignments.isEmpty, "\(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        w.held = ["command"]
        w.onClock = { [weak w] in
            guard let w, !w.held.isEmpty else { return }
            w.held = []
            w.start("com.apple.Notes", policy: .regular, windows: 1)
        }
        _ = open(e, notes)
        check("an outside app started during the key wait is never claimed", w.apps.count == 1 &&
              e.launched.isEmpty && w.assignments.isEmpty && !w.calls.contains("launch com.apple.Notes"), "\(w.calls)")
    }
    do {
        let (w, e, _) = ordinary()
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        w.appModal[p] = 398
        _ = open(e, notes)
        check("an app's question is never hidden by a switch", w.hidden.isEmpty && w.assignments.count == 1 && e.shown == textEdit.id)
        hostRun { await e.parkShown(why: "page area left") }
        check("a refused hide cannot be reported as a parked window", e.shown == textEdit.id && w.hidden.isEmpty && w.shows(window(w, "com.apple.TextEdit")))
        w.appModal[p] = nil
        w.fail.insert("AXHidden")
        _ = open(e, notes)
        check("a refused hide leaves the current window usable", e.shown == textEdit.id && w.hidden.isEmpty && !w.frozen)
    }
    do {
        let (w, e, _) = ordinary()
        w.launchesHidden.insert("com.apple.TextEdit")
        let left = CGRect(x: 276, y: 41, width: 610, height: 933)
        let right = CGRect(x: 894, y: 41, width: 610, height: 933)
        let extra = HostExtra(target: notes, role: .pane, rect: right)
        hostRun { await e.setLayout(main: textEdit, mainRect: left, extras: [extra], in: placed(page), marginWindow: 1, marginSpace: 100) }
        let n = window(w, "com.apple.TextEdit"), m = window(w, "com.apple.Notes")
        check("a split fits both launches and leaves both visible", w.bounds(window: n) == left && w.bounds(window: m) == right && w.shows(n) && w.shows(m), "\(w.calls)")
        _ = open(e, textEdit)
        check("leaving the split hides only the departing launch", w.shows(n) && !w.shows(m) && w.bounds(window: n) == page, "\(w.calls)")
    }
    do {
        let (w, e, url) = ordinary()
        _ = open(e, notes)
        let p = pid(w, "com.apple.Notes")
        w.onAppQuit = nil
        w.wins[FakeHostWorld.marginWindow] = nil
        w.wins[9912] = .init(pid: p, spaces: [1])
        w.apps[p]?.windows.append(9912)
        let next = HostEngine(system: w, marker: url, pid: 2)
        next.options.processPlacement = true
        hostRun { await next.recover() }
        check("recovery leaves a launch with an extra document running", w.apps[p] != nil &&
              w.spaces(window: 9912) == [1] && !w.calls.contains("terminate \(p)"), "\(w.calls)")
    }
    for reused in [false, true] {
        let (w, e, url) = ordinary()
        _ = open(e, notes)
        let p = pid(w, "com.apple.Notes"), n = window(w, "com.apple.Notes")
        hostRun { await e.parkShown(why: "recovery") }
        w.onAppQuit = nil
        w.wins[FakeHostWorld.marginWindow] = nil
        w.apps[p]?.refusesQuit = true
        if reused { w.apps[p]?.launchedAt = 2_000_001 }
        w.assignments.removeAll()
        w.calls.removeAll()
        let next = HostEngine(system: w, marker: url, pid: 2)
        next.options.processPlacement = true
        hostRun { await next.recover() }
        if reused {
            check("a recycled PID cannot be unhidden, reassigned, resized or quit", w.assignments.isEmpty && w.hidden.contains(p) &&
                  !w.calls.contains("terminate \(p)") && w.bounds(window: n) == page, "\(w.calls)")
        } else {
            check("a crash returns even a hidden window to its original desktop and frame", !w.hidden.contains(p) && w.assignments.map(\.1) == [1] &&
                  w.spaces(window: n) == [1] && w.bounds(window: n) == FakeHostWorld.defaultFrame, "\(w.calls) \(w.assignments)")
        }
    }
    do {
        let (w, e, _) = ordinary()
        w.launchWindows = 2
        _ = open(e, textEdit)
        hostRun { await e.quitAll() }
        check("ambiguous launches never transfer, hide or quit another document", w.assignments.isEmpty && w.hidden.isEmpty && !w.apps.isEmpty && e.hosts.isEmpty, "\(w.calls)")
    }
    do {
        let (w, e, _) = nativePair()
        let late: HostedEngine = LateHostEngine { e }
        let p = w.start(safariIdentifier, policy: .regular, windows: 1)
        let old: UInt64 = 941
        w.owner[old] = p
        w.tiles[old] = []
        check("the shell sees Safari's restored Space through its deferred engine",
              late.ownFullScreenSpaces(bundleId: safariIdentifier) == [old])
        w.owner[old] = nil
        check("an empty restored Space still counts until the system retires it",
              late.ownFullScreenSpaces(bundleId: safariIdentifier) == [] && late.fullScreenSpacesListed([old]) == [old])
        w.tiles[old] = nil
        check("the shell sees the restored Space disappear", late.fullScreenSpacesListed([old]) == [])
        hostRun { await e.quitAll() }
    }
    for how in ["answer", "invisible", "other app", "during request", "link failed"] {
        let (w, e, _) = nativePair()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, safariIdentifier) }
        copy.wire(e)
        var p: pid_t = 0
        var askedAt = 0.0
        func ask() {
            p = pid(w, safariIdentifier)
            w.front = how == "other app" ? 555 : 1
            askedAt = w.clock
            w.appModal[p] = 817
            w.hidden.insert(p)
            if how == "answer" {
                let q = w.question(pid: p, over: 0, role: "AXDialog")
                w.layers[q.0] = Int(CGWindowLevelForKey(.modalPanelWindow))
                w.appModal[p] = q.1
                w.onClock = {
                    guard w.clock - askedAt >= 1 else { return }
                    w.onClock = nil
                    w.unask(pid: p, q)
                }
            }
        }
        e.safariLinked = { _ in
            if how != "during request" { ask() }
            return how != "link failed"
        }
        e.requestSafariWindow = { profile in
            let request = copy.request(profile)
            if how == "during request" { ask() }
            return request
        }
        let target = HostTarget.safariWindow(nil)
        let result = open(e, target)
        w.onClock = nil
        if how == "answer" {
            check("a visible Safari startup question answered by its user resumes the same open once",
                  e.shown == target.id && copy.asked.count == 1 && w.frontedApps.contains(p) && w.clock - askedAt >= 1,
                  "\(String(describing: result)) \(w.calls.suffix(12))")
        } else {
            check("Safari startup question (\(how)) does not wait for an invisible window or take another app's focus",
                  e.hosts.isEmpty && e.launched.isEmpty && copy.asked.count == (how == "during request" ? 1 : 0) &&
                  copy.closed.isEmpty && w.clock - askedAt < 2 && (how != "other app" || w.front == 555),
                  "\(String(describing: result)) \(w.calls.suffix(12))")
        }
        hostRun { await e.quitAll() }
        if how != "answer" {
            check("Safari startup question (\(how)) survives Margin quitting", p != 0 && w.apps[p] != nil && w.appModal[p] == 817)
        }
        withExtendedLifetime(copy) {}
    }
    // Margin's Space, the ask covered: a question Safari puts up while it makes the window is never under the cover.
    do {
        let (w, e, _) = groupedTriple()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, safariIdentifier) }
        copy.wire(e)
        var up = false, covers: [Bool] = [], askedAt: Double?, upAsked = 0
        e.screenCover = { on in covers.append(on); up = on; return on }
        e.requestSafariWindow = { [unowned w] profile in
            let request = copy.request(profile)
            let p = pid(w, safariIdentifier)
            let q = w.question(pid: p, over: 0, role: "AXDialog")
            w.layers[q.0] = Int(CGWindowLevelForKey(.modalPanelWindow))
            w.appModal[p] = q.1
            askedAt = w.clock
            w.onClock = { [unowned w] in
                guard let at = askedAt else { return }
                if up, w.clock - at > 0.6 { upAsked += 1 }
                if w.clock - at >= 1.5 { w.onClock = nil; w.unask(pid: p, q) }
            }
            return request
        }
        let target = HostTarget.safariWindow(nil)
        let result = open(e, target)
        w.onClock = nil
        check("a question Safari puts up as its window is asked: the open left for the person to answer it, the cover let go at once",
              askedAt != nil && covers == [true, false] && upAsked == 0 && result == .failed(.safariQuestion, "Safari needs an answer. Open Safari to respond, then try again."),
              "\(String(describing: result)) \(covers) up \(upAsked) \(w.calls.suffix(10))")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    for why in ["existing", "keys", "cancelled", "window manager", "quit"] {
        let (w, e, _) = nativePair()
        switch why {
        case "existing": _ = w.start(safariIdentifier, policy: .regular, windows: 1)
        case "keys": w.held = ["option"]
        case "window manager": e.options.processPlacement = false
        case "quit": hostRun { await e.quitAll() }
        default: break
        }
        let early = hostRun { await e.startSafariDuringEntry { why != "cancelled" } }
        check("no early Safari launch for \(why)", (early ?? nil) == nil && e.launched.isEmpty &&
              !w.calls.contains("launch com.apple.Safari") && w.hidden.isEmpty)
        hostRun { await e.quitAll() }
        if why == "existing" {
            check("an outside browser is never taken by early launch", w.running(bundleId: safariIdentifier).count == 1)
        }
    }
    for why in ["question", "active", "slow quit"] {
        let (w, e, _) = nativePair()
        var early: HostApp?
        hostRun { early = await e.startSafariDuringEntry { true } }
        guard let app = early else { check("early Safari start for \(why)", false); continue }
        switch why {
        case "question": w.appModal[app.pid] = 123
        case "active": w.front = app.pid; w.hidden.remove(app.pid)
        default: w.quitsAfter[safariIdentifier] = 2
        }
        let t = w.clock
        hostRun { await e.releaseUnusedStart(app) }
        check("early Safari release for \(why) does not block another selection",
              e.launched.isEmpty && w.clock - t < 1 && w.apps[app.pid] != nil)
        if why != "slow quit" {
            hostRun { await e.quitAll() }
            check("early Safari release preserves a takeover or question at quit",
                  w.apps[app.pid] != nil && !w.hidden.contains(app.pid))
        }
    }
    // A new Safari window for Margin's Space is covered from its ask (the real screen, 2026-12-17: seen whole on Margin's
    // Space for 0.2 s before the entry's cover went up), one cover for the ask and its entry.
    do {
        let (w, e, _) = groupedTriple()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, safariIdentifier) }
        copy.wire(e)
        var up = false, covers: [Bool] = [], coveredAtAsk = false
        e.screenCover = { on in covers.append(on); up = on; return on }
        e.requestSafariWindow = { profile in
            coveredAtAsk = up
            return copy.request(profile)
        }
        let a = HostTarget.safariWindow(nil)
        let result = open(e, a)
        check("a new Safari window is covered from its ask to its placing",
              e.shown == a.id && coveredAtAsk && covers == [true, false], "\(String(describing: result)) \(covers) \(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        let (w, e, _) = groupedTriple()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, safariIdentifier) }
        copy.wire(e)
        let old: UInt64 = 9287
        copy.opensIn = old
        e.requestSafariWindow = { profile in
            let made = copy.request(profile)
            w.owner[old] = pid(w, safariIdentifier)
            w.tiles[old] = [9288]
            w.tileWindow[9288] = 0
            w.onClock = {
                guard let n = copy.windowOf[7914], w.wins[n]?.spaces == [old] else { return }
                w.onClock = nil
                w.tiles[old] = nil
                w.owner[old] = nil
                w.tileWindow[9288] = nil
                w.wins[n]?.spaces = [FakeHostWorld.desktop]
            }
            return made
        }
        let a = HostTarget.safariWindow(nil)
        let before = w.clock
        let result = open(e, a)
        check("a new Safari window loses its restored Space: full screen requested once on landing without the long tile wait",
              e.shown == a.id && e.hosts[a.id]?.direct != nil && copy.asked.count == 1 &&
              copy.fullScreens == ["7914 on"] && w.clock - before < e.options.fullScreenWait,
              "\(String(describing: result)) \(copy.fullScreens) \(w.clock - before) \(w.calls.suffix(12))")
        w.onClock = nil
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        let (w, e, _) = ordinary()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        var focus: [Int] = []
        e.safariFocus = { _, id in focus.append(id); return true }
        let a = HostTarget.safariWindow(nil), b = HostTarget.safariWindow("Work")
        let one = open(e, a)
        copy.opensIn = 100
        let two = open(e, b)
        _ = open(e, a)
        check("a single Safari launch switches profiles using the copy, with no extra full screen", e.shown == a.id && e.hosts.count == 2 &&
              focus.last == 7914 && copy.fullScreens.isEmpty && copy.asked.count == 2 && w.hidden.isEmpty && w.assignments.count == 1,
              "\(String(describing: one)) \(String(describing: two)) \(w.assignments) \(focus) \(w.calls)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    do {
        let w = FakeHostWorld()
        let ax = FakeObservation(w)
        let e = HostEngine(system: w, marker: nil, pid: 1, observation: ax)
        e.options.processPlacement = true
        e.options.tiles = false
        e.observer.schedule = { _, run in run() }
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        let a = HostTarget.safariWindow(nil)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, a)
        e.poll()
        let p = pid(w, "com.apple.Safari"), n = copy.windowOf[7914] ?? 0
        _ = copy.close(7914)
        ax.post(p, .destroyed, n)
        e.poll()
        check("a confirmed Safari close drops the extension ID before the document replacement grace",
              events.contains(.windowClosed(a.id)) && e.hosts[a.id] == nil && w.apps[p] != nil, "\(events)")
        _ = open(e, a)
        check("a new request immediately after the close gets a fresh Safari window", e.shown == a.id &&
              copy.isOpen(7915) && copy.asked.count == 2 && pid(w, "com.apple.Safari") == p, "\(w.calls)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }

    // ---- a first open while another is shown: the page area's cover on the screen before that one leaves (2026-12-09:
    // the window server took it away a frame before Margin's cover reached the screen, the backdrop's grey between) ----
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let edit = window(w, "com.apple.TextEdit")
        var waits = 0
        e.coverDrawn = { waits += 1; w.calls.append("coverDrawn") }
        _ = open(e, notes)
        let wait = at(w, "coverDrawn")
        let leaves = w.calls.firstIndex { $0.hasPrefix("move \(edit) ") && $0 != "move \(edit) \(FakeHostWorld.marginSpace)" } ?? -1
        check("a first open while another is shown: its cover waited for on the screen once, before the one shown before left Margin's Space",
              e.shown == notes.id && waits == 1 && wait >= 0 && leaves > wait, "\(String(describing: e.shown)) \(waits) \(wait) \(leaves) \(w.calls)")
        _ = open(e, textEdit)
        check("… one opened before shown again: no wait (not a first open)", e.shown == textEdit.id && waits == 1, "\(String(describing: e.shown)) \(waits)")
        hostRun { await e.quitAll() }
    }

    // ---- the first open: launch → window → full screen in its own Space → reserved to the page area → a member of
    // Margin's Space → its own Space destroyed → in front ----
    do {
        let (w, e, marker) = world()
        e.options.earlyFullScreen = false // (the slow path; the early one with the real Mac's pacing below, `staged`)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let said = watch(e)
        let r = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit")
        let own = w.reserves.first?.space ?? 0
        check("host: an app opened and shown, fitted to the page area", r == .shown(textEdit.id, placed: true), "\(String(describing: r))")
        check("host: started with no Dock icon, never showing its own title strip, never ended by automatic termination", w.apps[p]?.policy == .accessory && w.lastArguments == ["-NSMenuEnableMenuBarAgent", "NO", "-NSDisableAutomaticTermination", "YES"], "\(w.lastArguments)")
        check("host: its own full-screen Space reserved at the page area's four edges (Margin's never)", w.reserves.map(\.edges) == [edges] && own != FakeHostWorld.marginSpace
              && w.reservation[FakeHostWorld.marginSpace] == nil, "\(w.reserves)")
        check("host: its window a member of Margin's Space, still full screen, at the page area", w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.wins[n]?.fullScreen == true
              && w.wins[n]?.member == true && w.bounds(window: n) == page, "\(String(describing: w.wins[n]))")
        check("host: its own Space destroyed once its window left it: Mission Control lists Margin's Space only", w.tiles[own] == nil && clean(w), "\(w.tiles)")
        check("host: Margin's window its whole width (never a tile)", w.bounds(window: FakeHostWorld.marginWindow) == FakeHostWorld.display)
        let jump = at(w, "current \(FakeHostWorld.marginSpace)"), member = at(w, "move \(n) \(FakeHostWorld.marginSpace)"), destroy = at(w, "destroy \(own)")
        check("host: macOS's jump to its new Space undone, then reserved, then the move, then the destroy (Margin's Space current)",
              jump >= 0 && jump < at(w, "reserve \(edges.text)") && at(w, "reserve \(edges.text)") < member && member < destroy && w.current == FakeHostWorld.marginSpace, "\(w.calls)")
        check("host: its app in front after it's shown, Margin's window kept below its window", w.calls.last == "activate \(p) \(n)" && said.above == [n] && e.shownWindow == n, "\(w.calls.suffix(3)) \(said.above)")
        check("host: the tiles off, a member placed by its own Space's reservation: Margin's window told it isn't in a tile (its page area can't pass the window's edge)",
              said.tiled.last == false, "\(said.tiled)")
        check("host: one freeze, only around the full-screen entry (revealed before the reservation)", w.freezes == 1 && w.reveals == 1, "\(w.freezes)")
        check("host: the loading animation for it from the start, done at the end", said.loading == [textEdit.id, nil], "\(said.loading)")
        check("host: Mission Control listed its own Space only during the open, a moment (on the stand-in's clock)", w.episodes.count == 1 && (w.episodes.first ?? 9) < 2, "\(w.episodes)")
        check("host: opened, revealed as soon as it's in place, then shown", events.count == 3 && { if case .opened = events[0], case .revealed = events[1], case .shown = events[2] { return true }; return false }(), "\(events)")
        let m = HostMarker.read(marker)
        check("host: the marker lists the app Margin started and its window, a member", m?.apps.map(\.pid) == [p] && m?.windows.map(\.number) == [n] && m?.windows.first?.member == true
              && m?.marginSpace == FakeHostWorld.marginSpace, "\(String(describing: m))")
        let launches = w.calls.filter { $0.hasPrefix("launch") }.count
        check("host: the same target again: shown, nothing launched twice", open(e, textEdit) == .shown(textEdit.id, placed: true) && w.calls.filter { $0.hasPrefix("launch") }.count == launches)
        check("host: no Accessibility move or resize of a full-screen window", !w.calls.contains { $0.hasPrefix("frame \(n)") })

        // ---- the page area changes: placed again (out of full screen, in again in a new Space of its own) ----
        let page2 = CGRect(x: 272, y: 61, width: 1220, height: 900)
        w.calls = []
        said.loading = []
        let t0 = w.clock
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        let own2 = w.reserves.last?.space ?? 0
        check("host: a new page area: placed again, at it", ok == true && w.bounds(window: n) == page2 && w.wins[n]?.member == true && w.spaces(window: n) == [FakeHostWorld.marginSpace], "\(String(describing: w.bounds(window: n)))")
        check("host: … out of full screen on the current Space first, then full screen in a new Space of its own, reserved anew, destroyed",
              at(w, "fullScreen false \(n)") >= 0 && at(w, "fullScreen false \(n)") < at(w, "fullScreen true \(n)") && own2 != own && w.reserves.last?.edges == SlotEdges(left: 272, right: 20, top: 28, bottom: 21)
              && w.tiles[own2] == nil && clean(w), "\(w.calls) \(w.reserves)")
        check("host: … with the loading animation, its exit and entry under one freeze", said.loading == [textEdit.id, nil] && w.freezes == 2 && w.reveals == 2, "\(said.loading) \(w.freezes)")
        check("host: … the same page area again: nothing done", hostRun { await e.pageRectChanged(placed(page2)) } == true && w.calls.filter { $0.hasPrefix("fullScreen") }.count == 2)
        _ = t0

        // ---- outside open, promotion ----
        w.openFromOutside(p)
        check("host: an open from outside heard, and the promotion to a Dock app", events.contains(.outsideOpen(textEdit.id)) && events.contains(.promoted(textEdit.id)) && e.hosts[textEdit.id] != nil)
        e.poll()
        check("host: promoted once (the policy's read doesn't say it again)", events.filter { $0 == .promoted(textEdit.id) }.count == 1)

        // ---- close: out of full screen on the current Space, then quit ----
        w.calls = []
        hostRun { await e.close(textEdit.id) }
        check("host: closing the one shown: out of full screen (on the current Space) first, then quit", at(w, "fullScreen false \(n)") >= 0 && at(w, "fullScreen false \(n)") < at(w, "terminate \(p)")
              && w.fullScreenAtQuit["com.apple.TextEdit"] == false && w.apps[p] == nil, "\(w.calls)")
        check("host: closed: nothing left, the marker gone, Margin's window kept below nothing", clean(w) && !FileManager.default.fileExists(atPath: marker.path) && e.hosts.isEmpty && e.shown == nil && said.above.last == .some(nil))
    }

    // ---- refused before anything is touched ----
    do {
        let (w, e, _) = world()
        let r = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.desktop) }
        check("host: Margin's window not in a full-screen Space: refused, nothing started", { if case .failed(.margin, _)? = r { return true }; return false }() && w.apps.isEmpty)
    }

    // ---- the early full screen (the real Mac's pacing, `staged`): its new Space reserved as soon as it's listed, the
    // window moved in and that Space destroyed only once macOS has brought the window into it and switched to it
    // (undone), all under one freeze ----
    do {
        let (w, e, marker) = world()
        w.staged = true
        let said = watch(e)
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, textEdit)
        Diagnostics.echo = echo
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        let own = w.reserves.first?.space ?? 0
        let asked = w.askedAt[n] ?? -1, framed = w.framedAt[n] ?? -1, destroyed = w.destroyedAt[own] ?? -1
        check("early: shown, a member of Margin's Space at the page area, still full screen", r == .shown(textEdit.id, placed: true) && w.spaces(window: n) == [FakeHostWorld.marginSpace]
              && w.wins[n]?.member == true && w.wins[n]?.fullScreen == true && w.bounds(window: n) == page, "\(String(describing: r)) \(String(describing: w.wins[n])) \(w.calls)")
        check("early: its Space reserved as soon as it was listed, before macOS brought its window into it (the page frame comes from macOS's own layout)",
              w.reserves.map(\.edges) == [edges] && w.stagedSpaces.contains(own) && w.reservedEarly.contains(n) && w.membersEarly.contains(n), "\(w.reserves) \(w.membersEarly) \(w.reservedEarly)")
        let moved = w.movedOut[n]?.at ?? -1
        check("early: its window moved into Margin's Space only after macOS had brought it into its own Space and switched to it (\(Int(((moved - asked) * 1000).rounded())) ms after the ask; the page frame had come at \(Int(((framed - asked) * 1000).rounded())) ms): never moved on the page frame alone",
              w.movedBeforeDelivery == 0 && w.rehomedLate == 0 && w.lateDrops == 0 && moved - asked >= 0.6 && framed - asked < 0.2 && w.calls.filter { $0 == "current \(FakeHostWorld.marginSpace)" }.count == 1,
              "moved \(moved - asked) framed \(framed - asked) before delivery \(w.movedBeforeDelivery)")
        let reserve = at(w, "reserve \(edges.text)"), move = at(w, "move \(n) \(FakeHostWorld.marginSpace)"), destroy = at(w, "destroy \(own)")
        check("early: reserved, then (the page frame) moved in, then its Space destroyed: never destroyed or moved before the frame",
              reserve >= 0 && reserve < move && move < destroy && w.destroyedBeforeFrame == 0 && w.movedBeforeFrame == 0 && framed >= 0 && framed <= destroyed, "\(w.calls)")
        check("early: under one freeze from the ask until it's in place (macOS's switch to the new Space, undone within one read, is never seen)",
              w.freezes == 1 && w.reveals == 1 && w.offMargin <= 0.0051 && w.current == FakeHostWorld.marginSpace, "\(w.freezes) \(w.offMargin)")
        check("early: its Space destroyed \(Int((destroyed - asked) * 1000)) ms after the ask on the stand-in's clock (macOS's change over at 600, the move held 50)",
              asked >= 0 && destroyed - asked >= 0.65 && destroyed - asked < 0.75, "\(asked) \(framed) \(destroyed)")
        check("early: Mission Control listed its Space only until then; nothing left", w.episodes.count == 1 && (w.episodes.first ?? 9) < 0.75 && clean(w), "\(w.episodes)")
        check("early: its app in front, Margin's window kept below it, the loading bar for it", w.calls.last == "activate \(p) \(n)" && said.above == [n] && said.loading == [textEdit.id, nil])
        check("early: the log says the early path and each step's ms", lines.contains { $0.contains("full screen by the early path") && $0.contains("listed") && $0.contains("in its Space") && $0.contains("page-sized") && $0.contains("in place, its Space gone") }
              && lines.contains { $0.contains("early (listed") }, "\(lines.filter { $0.contains("early") })")
        check("early: the marker lists it as a member, no Space of its own", HostMarker.read(marker)?.windows.first?.member == true && HostMarker.read(marker)?.windows.first?.fullScreenSpace == nil)
        check("early: a switch back and forth after it still instant", { _ = open(e, notes); let t = w.clock; _ = hostRun { await e.show(textEdit.id) }; return w.clock - t < 0.1 && w.inMargin == [n] && clean(w) }())
        check("early: the second app early too, one freeze each", w.freezes == 2 && w.reveals == 2 && w.movedBeforeDelivery == 0 && w.reservedEarly.count == 2, "\(w.freezes) \(w.reservedEarly)")

        // ---- placed again (the page area moved): its exit seen (under the freeze), its entry early under the same freeze ----
        let page2 = CGRect(x: 272, y: 61, width: 1220, height: 900)
        w.calls = []
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        check("early: placed again at a new page area, through the early path, one freeze for its exit and its entry", ok == true && w.bounds(window: n) == page2 && w.wins[n]?.member == true
              && w.freezes == 3 && w.reveals == 3 && w.movedBeforeDelivery == 0 && w.lateDrops == 0 && w.destroyedBeforeFrame == 0 && clean(w), "\(w.calls) \(w.freezes)")
        hostRun { await e.quitAll() }
        check("early: quit: nothing left", w.apps.isEmpty && clean(w) && w.privates.isEmpty)
        // (Margin quits: no app started any more, whoever asks: 2026-11-24, a wake's start after the quit.)
        w.calls = []
        let started = hostRun { await e.start(bundleId: "com.apple.TextEdit") }
        check("quit: an app asked to start once Margin quits isn't launched", (started ?? nil) == nil && !w.calls.contains { $0.hasPrefix("launch") }, "\(w.calls)")
    }
    do {
        // ---- the keys an app reads as it starts (margin-core host/keys.rs; Tirth, 2026-11-30: Music in safe mode as ⌘⌥↑
        // was still held): started only once they're let go, its loader told which; given up when another item is
        // picked meanwhile; never waited for an app already running; at most `keysWait` ----
        let (w, e, _) = world()
        e.options.earlyFullScreen = false
        var told: [(HostID?, [String]?)] = []
        e.onKeysHeld = { id, _, keys in told.append((id, keys)) }
        var launchedAt: Double?
        w.onLaunch = { _ in launchedAt = w.clock }
        w.held = ["command", "option"]
        w.onClock = { if w.clock >= 0.5, w.held == ["command", "option"] { w.held = ["command"] }; if w.clock >= 1 { w.held = [] } }
        let r = open(e, textEdit)
        check("keys: ⌥⌘ held: shown once they're let go, never launched before", r == .shown(textEdit.id, placed: true) && (launchedAt ?? 0) >= 1, "\(String(describing: r)) \(String(describing: launchedAt))")
        check("keys: its loader told ⌥ ⌘, then ⌘ alone, then none", told.map { $0.1 } == [["⌥", "⌘"], ["⌘"], nil] && told.allSatisfy { $0.0 == textEdit.id }, "\(told)")
        // Already running: a switch never waits for the keys.
        told = []
        w.onClock = nil
        w.held = []
        _ = open(e, notes)
        w.held = ["command", "option"]
        let again = open(e, textEdit)
        check("keys: an app already running shown at once, the keys held or not", again == .shown(textEdit.id, placed: true) && told.isEmpty, "\(told)")
        // Another item picked meanwhile: given up, never started.
        hostRun { await e.quitAll() }
        told = []
        launchedAt = nil
        w.calls = []
        w.held = ["option"]
        var picked = true
        w.onClock = { if w.clock >= 0.3 { picked = false } }
        let gone = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace, wanted: { picked }) }
        check("keys: another item picked while ⌥ was held: given up, never launched", { if case .failed(.superseded, _)? = gone { return true }; return false }() && launchedAt == nil && !w.calls.contains("launch com.apple.TextEdit"),
              "\(String(describing: gone)) \(w.calls.filter { $0.hasPrefix("launch") })")
        check("keys: its loader told, then cleared", told.map { $0.1 } == [["⌥"], nil], "\(told)")
        // Only other keys held (Fn, Caps Lock): started at once.
        told = []
        w.onClock = nil
        w.held = ["fn", "capslock"]
        let start = w.clock
        _ = open(e, textEdit)
        check("keys: Fn or Caps Lock held: started at once, nothing told", told.isEmpty && (launchedAt ?? -1) >= start && (launchedAt ?? 99) - start < 0.05, "\(told) \(String(describing: launchedAt)) \(start)")
        // Held past `keysWait`: started all the same.
        hostRun { await e.quitAll() }
        e.options.keysWait = 2
        w.held = ["shift"]
        launchedAt = nil
        let from = w.clock
        let late = open(e, textEdit)
        check("keys: ⇧ held past keysWait: started all the same after it", late == .shown(textEdit.id, placed: true) && (launchedAt ?? 0) - from >= 2, "\(String(describing: late)) \(String(describing: launchedAt)) \(from)")
        w.held = []
    }
    do {
        // macOS makes the new Space current early (the window not in it yet): Margin's Space made current again at once.
        let (w, e, _) = world()
        w.staged = true
        w.stageJump = 0.05
        let r = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let own = w.reserves.first?.space ?? 0
        check("early: the new Space made current by macOS before its window is in it: Margin's current again at once (\(Int(w.offMargin * 1000)) ms off it, each time), still early",
              r == .shown(textEdit.id, placed: true) && w.offMargin <= 0.0102 && w.calls.contains("current \(FakeHostWorld.marginSpace)") && w.freezes == 1 && w.reveals == 1 && w.movedBeforeDelivery == 0 && w.bounds(window: n) == page
              && w.tiles[own] == nil && w.dropped == 0 && clean(w), "\(w.offMargin) \(w.calls)")
    }
    do {
        // A Space the person went to themselves meanwhile (listed before the ask) is left alone.
        let (w, e, _) = world()
        w.staged = true
        let theirs: UInt64 = 900
        w.tiles[theirs] = [901]
        w.theirSpaces = [theirs]
        w.stageJump = 0.05
        w.stageJumpTo = theirs
        let r = open(e, textEdit)
        check("early: a Space the person went to meanwhile left current, never undone; still early", r == .shown(textEdit.id, placed: true) && w.current == theirs
              && !w.calls.contains("current \(FakeHostWorld.marginSpace)") && w.freezes == 1 && w.reveals == 1 && w.dropped == 0, "\(w.calls)")
    }
    do {
        // A Desktop the person went to meanwhile: left alone; when macOS's switch to the new Space takes them from it, the
        // Desktop is what's made current again, not Margin's Space.
        let (w, e, _) = world()
        w.staged = true
        w.stageJump = 0.05
        w.stageJumpTo = FakeHostWorld.desktop
        let r = open(e, textEdit)
        check("early: a Desktop the person went to meanwhile: never taken from it to Margin's Space, back on it after macOS's own switch; still early",
              r == .shown(textEdit.id, placed: true) && w.current == FakeHostWorld.desktop && !w.calls.contains("current \(FakeHostWorld.marginSpace)") && w.calls.contains("current \(FakeHostWorld.desktop)")
              && w.movedBeforeDelivery == 0 && w.dropped == 0, "\(w.calls)")
    }
    do {
        // Fallback: no new Space listed within the cap: the slow path, under the freeze, from the same ask.
        let (w, e, _) = world()
        w.staged = true
        w.stageList = 2.0
        w.stageEnter = 2.1
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, textEdit)
        Diagnostics.echo = echo
        let n = window(w, "com.apple.TextEdit")
        check("early fallback: no new Space within 1.5 s: the slow path, under one freeze, shown at the page area, asked once",
              r == .shown(textEdit.id, placed: true) && w.freezes == 1 && w.reveals == 1 && (w.entered.contains(n) || w.membersEarly.contains(n)) && w.bounds(window: n) == page && w.wins[n]?.member == true
              && w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1 && clean(w), "\(String(describing: r)) \(w.calls)")
        check("early fallback: said, with the time", lines.contains { $0.contains("the early full screen fell back after 15") && $0.contains("no new full-screen Space listed") }, "\(lines.filter { $0.contains("early") })")
    }
    do {
        // The real Mac's other pacing (its logs of 2026-11-17, 10 of 10 placings that held): the page frame only once
        // the window is in its own Space (~525 ms), macOS's switch to that Space at 0.6 s: the same order, still early.
        let (w, e, _) = world()
        w.staged = true
        w.stageFrameLate = 0.05
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, textEdit)
        Diagnostics.echo = echo
        let n = window(w, "com.apple.TextEdit")
        let own = w.reserves.first?.space ?? 0
        check("early: the page frame only after its window is in its own Space, then macOS's switch: undone at once (\(Int(w.offMargin * 1000)) ms off Margin's Space), moved in after it, still early, one freeze",
              r == .shown(textEdit.id, placed: true) && w.membersEarly.contains(n) && w.reservedEarly.contains(n) && w.freezes == 1 && w.reveals == 1 && w.offMargin <= 0.0051 && w.bounds(window: n) == page
              && w.wins[n]?.member == true && (w.framedAt[n] ?? 0) - (w.askedAt[n] ?? 0) >= 0.57 && w.movedBeforeDelivery == 0 && w.lateDrops == 0
              && w.destroyedBeforeFrame == 0 && w.movedBeforeFrame == 0 && w.tiles[own] == nil && w.current == FakeHostWorld.marginSpace && clean(w), "\(w.offMargin) \(w.calls)")
        check("early: never said as a fallback", !lines.contains { $0.contains("fell back") } && lines.contains { $0.contains("full screen by the early path") }, "\(lines.filter { $0.contains("early") })")
    }
    do {
        // Fallback: listed and reserved, in its own Space, but the window doesn't take the page frame within 1 s of the
        // reservation (macOS puts it in its Space only later): the slow path under the freeze takes it from its own Space.
        let (w, e, _) = world()
        w.staged = true
        w.stageNoFrame = true
        w.stageEnter = 1.3
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, textEdit)
        Diagnostics.echo = echo
        let n = window(w, "com.apple.TextEdit")
        let own = w.reserves.first?.space ?? 0
        check("early fallback: no page frame within 1 s: its Space never destroyed early, the slow path under the freeze takes it from its own Space",
              r == .shown(textEdit.id, placed: true) && w.destroyedBeforeFrame == 0 && w.movedBeforeFrame == 0 && w.entered.contains(n) && w.freezes == 1 && w.reveals == 1
              && w.bounds(window: n) == page && w.tiles[own] == nil && clean(w), "\(w.calls)")
        check("early fallback: said as no page frame, after about 1 s, with where the window was", lines.contains { $0.contains("the early full screen fell back after 10") && $0.contains("didn't take the page area") && $0.contains("in its Space") },
              "\(lines.filter { $0.contains("early") })")
    }
    do {
        // Fallback: moved in and destroyed, but not at the page area (the check fails): backed out under the freeze and
        // asked again, the slow path.
        let (w, e, _) = world()
        w.staged = true
        w.moveLosesFrame = 1
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, textEdit)
        Diagnostics.echo = echo
        let n = window(w, "com.apple.TextEdit")
        let off = at(w, "fullScreen false \(n)"), again = w.calls.lastIndex(of: "fullScreen true \(n)") ?? -1
        check("early fallback: not in place after the move: out of full screen, asked again, then shown at the page area under one freeze",
              r == .shown(textEdit.id, placed: true) && off >= 0 && off < again && w.bounds(window: n) == page && w.wins[n]?.member == true && w.freezes == 1 && w.reveals == 1 && clean(w),
              "\(String(describing: r)) \(w.calls)")
        check("early fallback: said as not in place", lines.contains { $0.contains("not in place after its move and destroy") }, "\(lines.filter { $0.contains("early") })")
    }
    do {
        // Fallback: the bridge refuses the move in: no destroy before it, the slow path (whose move is refused too) gives up cleanly.
        let (w, e, _) = world()
        w.staged = true
        w.fail = ["moveIn"]
        let r = open(e, textEdit)
        check("early fallback: the move in refused: its Space never destroyed while the window wasn't in Margin's, nothing left, the app quit",
              { if case .failed(.member, _)? = r { return true }; return false }() && w.destroyedBeforeFrame == 0 && w.apps.isEmpty && clean(w) && w.privates.isEmpty,
              "\(String(describing: r)) \(w.tiles) \(w.calls)")
    }
    do {
        // Safari's window Margin's copy made: full screen asked through its copy, the early path the same (no freeze);
        // with its sidebar open it can't take the page frame: the slow path hides it.
        for open_ in [false, true] {
            let (w, e, _) = world()
            w.staged = true
            let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
            w.apps[safariPid]?.sidebarOpen = open_
            w.axCurrentOnly = true
            let copy = FakeSafariCopy(w) { safariPid }
            copy.wire(e)
            let target = HostTarget.safariWindow(nil)
            var lines: [String] = []
            let echo = Diagnostics.echo
            Diagnostics.echo = { lines.append($0) }
            let r = open(e, target)
            Diagnostics.echo = echo
            let mine = e.hosts[target.id]?.window ?? 0
            let early = lines.contains { $0.contains("full screen by the early path") }, fellBack = lines.contains { $0.contains("fell back") }
            check("early: Safari's window \(open_ ? "with its sidebar open: the slow path, its sidebar hidden" : "early through its copy"), under the freeze",
                  r == .shown(target.id, placed: true) && copy.fullScreens == ["7914 on"] && w.bounds(window: mine) == page && w.wins[mine]?.member == true
                  && w.apps[safariPid]?.sidebarOpen == false && w.freezes >= 1 && w.freezes == w.reveals && w.movedBeforeDelivery == 0 && w.lateDrops == 0 && (open_ ? fellBack && !early : early && !fellBack)
                  && w.destroyedBeforeFrame == 0 && clean(w), "\(String(describing: r)) \(w.freezes) \(w.calls)")
        }
    }

    // ---- a failure at each step falls back, leaving nothing ----
    for (what, step) in [("launch", HostStep.launch), ("ax", .window), ("moveIn", .member)] {
        let (w, e, marker) = world()
        w.fail = [what]
        let r = open(e, textEdit)
        let ok: Bool = { if case .failed(step, _)? = r { return true }; return false }()
        check("host: \(what) fails: \(step.rawValue) failed", ok, "\(String(describing: r))")
        check("host: \(what) fails: the app Margin started quit again, out of full screen first, nothing left", w.apps.isEmpty && clean(w) && w.privates.isEmpty && e.hosts.isEmpty && e.launched.isEmpty,
              "\(w.tiles) \(w.apps.keys) \(w.calls)")
        check("host: \(what) fails: the marker gone, the screen revealed", !FileManager.default.fileExists(atPath: marker.path) && w.freezes == w.reveals && w.current == FakeHostWorld.marginSpace)
    }
    for response in ["quick", "slow", "cancelled", "timeout", "proxy"] {
        let answered = response == "quick" || response == "slow" || response == "proxy"
        let (w, e, _) = world()
        w.launchWindows = 0
        let proxy = response == "proxy"
        if response == "timeout" { w.moveLag = 0.1 }
        var prompt = 0, owner: pid_t = 0
        w.onLaunch = { pid in
            owner = pid
            if proxy {
                let pair = w.question(pid: pid, over: 0, role: "AXWindow/AXDialog")
                prompt = pair.1
                w.layers[pair.0] = Int(CGWindowLevelForKey(.modalPanelWindow))
                w.layers[pair.1] = Int(CGWindowLevelForKey(.modalPanelWindow))
            } else {
                prompt = w.nextWindow
                w.nextWindow += 1
                var win = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop], frame: CGRect(x: 0, y: 90, width: 400, height: 240))
                win.axRole = "AXWindow/AXDialog"
                win.canFullScreen = false
                win.resizable = false
                w.layers[prompt] = Int(CGWindowLevelForKey(.modalPanelWindow))
                w.wins[prompt] = win
                w.apps[pid]?.windows = [prompt]
            }
            w.focused[pid] = prompt
            w.appModal[pid] = prompt
            if answered {
                w.onClock = {
                    guard w.clock >= (response == "slow" ? 18 : 3) else { return }
                    w.onClock = nil
                    if proxy, let pair = w.lastQuestion { w.unask(pid: pid, pair) }
                    w.appModal[pid] = nil
                    w.wins[prompt] = nil
                    let n = w.nextWindow
                    w.nextWindow += 1
                    w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.marginSpace], frame: FakeHostWorld.defaultFrame)
                    w.apps[pid]?.windows = [n]
                    w.main[pid] = n
                    w.focused[pid] = n
                }
            }
        }
        let result = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow,
                                              marginSpace: FakeHostWorld.marginSpace, wanted: { response != "cancelled" || w.clock < 4 }) }
        w.onLaunch = nil
        w.onClock = nil
        let moved = w.calls.contains("move \(prompt) \(FakeHostWorld.marginSpace)")
        check("host: a first-run question is never answered, reopened or quit (\(response))",
              w.apps[owner] != nil && !w.calls.contains("reopen \(owner)") && !w.calls.contains("terminate \(owner)")
              && !w.calls.contains("close \(prompt)") && moved != proxy && w.calls.contains("frontmost \(owner)"),
              "\(String(describing: result)) \(w.calls)")
        if answered {
            check("host: main window after a first-run question fills the page", result == .shown(textEdit.id, placed: true)
                  && e.mode(of: textEdit.id) == .fullScreen, "\(String(describing: result)) \(w.calls)")
            hostRun { await e.close(textEdit.id) }
        } else {
            let cancelled = response == "cancelled"
            let abandoned: Bool = { if case .failed(.superseded, _)? = result { return true }; return false }()
            check("host: waiting on a launch question stops with the selection or its bound (\(response))",
                  abandoned == cancelled && (cancelled ? w.clock < 4.5 : w.clock >= e.options.startupQuestionWait && w.clock < 63))
            check("host: an unanswered launch question remains intact (\(response))", e.launched.isEmpty && e.hosts.isEmpty
                  && w.bounds(window: prompt).map(page.contains) == true, "\(String(describing: result)) \(w.calls)")
        }
    }
    for kind in ["one", "unrelated", "multiple", "cancelled"] {
        let (w, e, _) = world()
        let url = URL(fileURLWithPath: "/tmp/stub.app/Contents/MacOS/UI.app")
        var next: pid_t = 0
        w.launchWindows = 0
        w.onLaunch = { p in
            w.dashboardPaths[p] = url
            w.onClock = {
                if w.clock >= 0.25 { w.apps[p] = nil }
                guard w.clock >= 1.8 else { return }
                w.onClock = nil
                next = w.start("com.apple.TextEdit", policy: .regular, windows: kind == "multiple" ? 2 : 1)
                w.dashboardPaths[next] = kind == "unrelated" ? url.deletingLastPathComponent() : url
            }
        }
        let result = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow,
                                            marginSpace: FakeHostWorld.marginSpace, asksFirst: true,
                                            wanted: { kind != "cancelled" || w.clock < 0.6 }) }
        w.onLaunch = nil
        w.onClock = nil
        if kind == "one" {
            check("host: a dashboard's new main is borrowed on the first selection",
                  result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.pid == next
                  && e.hosts[textEdit.id]?.launchedByMargin == false && e.launched.isEmpty, "\(String(describing: result)) \(w.calls)")
            hostRun { await e.close(textEdit.id) }
            check("host: closing the handed-off dashboard leaves the service's process alone",
                  w.apps[next] != nil && !w.calls.contains("terminate \(next)") && w.apps[next]?.windows.count == 1, "\(w.calls)")
        } else {
            check("host: \(kind) dashboard never taken or restarted", e.hosts.isEmpty && e.launched.isEmpty
                  && !w.calls.contains { $0.hasPrefix("terminate ") || $0.hasPrefix("fullScreen ") }
                  && w.calls.filter { $0.hasPrefix("launch ") }.count == 1 && (kind != "cancelled" || w.clock < 1), "\(w.calls)")
        }
    }
    do {
        let (w, e, marker) = world()
        w.launchWindows = 0
        w.onLaunch = { p in
            w.onClock = {
                guard w.clock >= 0.25 else { return }
                w.apps[p] = nil
                w.onClock = nil
            }
        }
        let result = open(e, textEdit)
        w.onLaunch = nil
        w.onClock = nil
        check("host: an app that exits before its first window leaves no stale launch or recovery marker",
              { if case .failed(.window, _)? = result { return true }; return false }()
              && w.clock < 1.5 && e.launched.isEmpty && !FileManager.default.fileExists(atPath: marker.path),
              "\(String(describing: result)) \(w.clock) \(w.calls)")
    }
    do {
        let (w, e, _) = world()
        w.launchWindows = 0
        let r = open(e, textEdit)
        check("host: no window: failed, the app quit again", { if case .failed(.window, _)? = r { return true }; return false }() && w.apps.isEmpty)
    }
    do {
        let (w, e, marker) = world()
        w.fail = ["destroy"]
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let r = open(e, textEdit)
        let own = w.reserves.first?.space ?? 0
        check("host: the destroy doesn't take: still shown, its own Space kept to try again, in the marker", r == .shown(textEdit.id, placed: true) && e.leftSpaces == [own]
              && events.contains { if case .failed(_, .destroy, _) = $0 { return true }; return false } && HostMarker.read(marker)?.leftSpaces == [own])
        check("host: … and Mission Control still listing it is said", events.contains(.listed([own])) && !w.listsMarginOnly, "\(events)")
        w.fail = []
        e.poll()
        _ = hostRun { await e.pageRectChanged(placed(page)) } // the next operation, after the poll's retry
        check("host: its own Space destroyed on a later poll", clean(w) && e.leftSpaces.isEmpty, "\(w.tiles)")
    }
    do {
        // A page area its own Space can't reach (it passes the display's area): never a full-screen window over
        // Margin's sidebar: backed out, shown in window mode (placed by Accessibility) instead.
        let (w, e, _) = world()
        let r = open(e, textEdit, CGRect(x: 276, y: 20, width: 1228, height: 940))
        let n = window(w, "com.apple.TextEdit")
        check("host: a page area its own Space can't reach: backed out of full screen, shown in window mode", r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .window
              && w.wins[n]?.fullScreen == false && w.reserves.isEmpty && clean(w), "\(String(describing: r)) \(w.calls)")
    }

    // ---- switching between opened apps: instant, no full-screen exit or entry ----
    do {
        let (w, e, _) = world()
        let said = watch(e)
        _ = open(e, textEdit)
        let aw = window(w, "com.apple.TextEdit")
        w.calls = []
        said.loading = []
        let r = open(e, notes)
        let b = pid(w, "com.apple.Notes"), bw = window(w, "com.apple.Notes")
        check("host: a second app shown, a member at the page area", r == .shown(notes.id, placed: true) && e.shown == notes.id && w.bounds(window: bw) == page && w.wins[bw]?.member == true)
        check("host: the first parked before it opened (the loading animation seen): in a private Space, still full screen, never out of it",
              w.wins[aw]?.priv != nil && w.wins[aw]?.fullScreen == true && e.hosts[textEdit.id]?.phase == .parked && !w.calls.contains("fullScreen false \(aw)")
              && at(w, "move \(aw) \(w.wins[aw]?.priv ?? 0)") < at(w, "launch com.apple.Notes"), "\(w.calls)")
        check("host: … the loading animation for the second", said.loading == [notes.id, nil], "\(said.loading)")
        check("host: Margin's Space has the second app's window only; Mission Control Margin's Space only", w.inMargin == [bw] && clean(w), "\(w.inMargin)")
        // the fast path
        w.calls = []
        said.loading = []
        let freezes = w.freezes
        let t0 = w.clock
        let back = hostRun { await e.show(textEdit.id) }
        let took = w.clock - t0
        check("host: switched back: the first shown, at the page area; the second parked, still full screen", back == .shown(textEdit.id, placed: true) && w.inMargin == [aw]
              && w.bounds(window: aw) == page && w.wins[bw]?.priv != nil && w.wins[bw]?.fullScreen == true && e.hosts[notes.id]?.phase == .parked, "\(String(describing: back))")
        check("host: the switch: well under 100 ms (\(Int(took * 1000)) ms on the stand-in's clock, a move each way), no freeze, no full-screen exit or entry, no loading animation",
              took < 0.1 && w.freezes == freezes && !w.calls.contains { $0.hasPrefix("fullScreen") || $0.hasPrefix("reserve") } && said.loading.isEmpty, "\(took) \(w.calls)")
        // (Its app brought in front alongside, never waited for: Tirth, 2026-12-06, decisions/2026-12-06-switch-front-alongside.md.)
        let activated = w.calls.firstIndex(of: "activate \(pid(w, "com.apple.TextEdit")) \(aw)") ?? -1
        let inAt = at(w, "move \(aw) \(FakeHostWorld.marginSpace)")
        check("host: the new one in, then the old one out (Margin's page area never seen between); its app brought in front after its window came in",
              inAt >= 0 && inAt < (w.calls.firstIndex { $0.hasPrefix("move \(bw) ") } ?? -1) && activated > inAt, "\(w.calls)")
        check("host: its private Space given back once shown; one left (the second's)", w.privates.count == 1 && w.privates.first == w.wins[bw]?.priv && clean(w))
        var times: [Double] = []
        for i in 0..<6 {
            let t = w.clock
            _ = hostRun { await e.show(i % 2 == 0 ? notes.id : textEdit.id) }
            times.append(w.clock - t)
        }
        check("host: six switches more, each well under 100 ms, Mission Control Margin's Space only throughout", times.allSatisfy { $0 < 0.1 } && clean(w) && w.episodes.count == 2, "\(times) \(w.episodes)")

        // ---- quit: every member out of full screen on the current Space, then quit ----
        w.calls = []
        hostRun { await e.quitAll() }
        check("host: quit: the parked one brought to the current Space, out of full screen there, then quit; the shown one too",
              at(w, "move \(bw) \(FakeHostWorld.marginSpace)") >= 0 && at(w, "move \(bw) \(FakeHostWorld.marginSpace)") < at(w, "fullScreen false \(bw)") && at(w, "fullScreen false \(bw)") < at(w, "terminate \(b)")
              && w.fullScreenAtQuit["com.apple.Notes"] == false && w.fullScreenAtQuit["com.apple.TextEdit"] == false, "\(w.calls)")
        check("host: quit: both apps quit, no private Space, nothing left", w.apps.isEmpty && w.privates.isEmpty && clean(w) && !e.hasHosts && w.freezes == w.reveals)
    }
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let aw = window(w, "com.apple.TextEdit")
        w.fail = ["park"]
        let r = open(e, notes)
        check("host: the first can't be parked: the second isn't started, the first still shown", { if case .failed(.park, _)? = r { return true }; return false }()
              && e.shown == textEdit.id && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.running(bundleId: "com.apple.Notes").isEmpty && clean(w), "\(String(describing: r))")
        w.fail = []
        _ = open(e, notes)
        w.unparkable = [window(w, "com.apple.Notes")]
        let s = hostRun { await e.show(textEdit.id) }
        check("host: a switch whose shown one can't be parked: failed, that one still shown alone, the other back out of sight",
              { if case .failed(.park, _)? = s { return true }; return false }() && e.shown == notes.id && w.inMargin == [window(w, "com.apple.Notes")] && w.wins[aw]?.priv != nil && clean(w), "\(String(describing: s)) \(w.inMargin)")
        w.unparkable = []
    }
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let aw = window(w, "com.apple.TextEdit")
        w.noMoveIn = [w.nextWindow] // (the second's window)
        let r = open(e, notes)
        check("host: the second's window doesn't come into Margin's Space: failed, nothing of it left", { if case .failed(.member, _)? = r { return true }; return false }() && w.running(bundleId: "com.apple.Notes").isEmpty)
        w.noMoveIn = []
        check("host: … and the first, parked meanwhile, shown again", e.shown == textEdit.id && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && clean(w), "\(String(describing: e.shown))")
    }
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        w.apps[p]?.refusesQuit = true
        w.keepsWindows.insert("com.apple.TextEdit") // (never pressed: its quit is what it refuses; a window held open by its press is revealed instead)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        hostRun { await e.close(textEdit.id) } // (its exit not waited for: still running 6 s after the ask, the poll says so)
        check("host: an app that doesn't quit: its row's close didn't wait, nothing said yet", w.apps[p] != nil && e.exitingPids == [p] && events.allSatisfy { if case .failed = $0 { return false }; return true })
        hostRun { await w.sleep(6) }
        e.poll()
        check("host: an app that doesn't quit (asking about its work): said, left running, out of full screen", w.apps[p] != nil && w.wins[w.apps[p]!.windows[0]]?.fullScreen == false
              && events.contains { if case .failed(_, .quit, _) = $0 { return true }; return false } && clean(w))
    }

    // ---- a row's close (fix/instant-close; Tirth, 2026-11-30: "close tabs immediately, stop showing whatever we're
    // showing ... the rest can happen in the background"): out of sight at once (Margin's window over it, its hole
    // closed), the queue let go, the next item shown before its close button's press and its app's quit are over,
    // nothing of its window seen after the press; a reopen meanwhile waits for it; Margin's quit meanwhile waits too ----
    func closingWorld() -> (FakeHostWorld, HostEngine, Said, Int, Int, pid_t) {
        let (w, e, _) = world()
        w.byRaise = true
        w.moveFronts = true // (the real screen's: a window moved in from a private Space comes in front of the others)
        let said = watch(e)
        _ = open(e, notes)
        _ = open(e, textEdit) // (TextEdit shown, Notes parked)
        return (w, e, said, window(w, "com.apple.TextEdit"), window(w, "com.apple.Notes"), pid(w, "com.apple.TextEdit"))
    }
    do {
        let (w, e, said, tw, nw, tp) = closingWorld()
        w.apps[tp]?.refusesQuit = true // (its quit refused, and its press slow: Music's window closed 0.4 s after it)
        var pressedAt: Double?
        w.onClose = { n in if n == tw, pressedAt == nil { pressedAt = w.clock } }
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        // What's seen of its window from the press on: through Margin's page area (its hole over it, or over a window
        // it's in front of), or frozen on screen while it's seen. Read at every step of the clock and at each answer.
        var seen: [String] = []
        let look = {
            guard w.shows(tw) else { return }
            let hole = said.above.last ?? nil
            if hole == tw { seen.append("in the hole at \(w.clock)") }
            if let h = hole, h != tw, w.inFront(tw, of: h) == true { seen.append("over \(h) at \(w.clock)") }
        }
        let t0 = w.clock, before = w.calls.count, freezes = w.freezes, saidBefore = said.above.count
        var hiddenAt = 0.0, shownAt = 0.0, showEnd = 0, freezesAtShow = 0, hidden = false, exiting: [pid_t] = []
        w.onClock = {
            look()
            if let at = pressedAt, w.clock - at >= 0.4, w.wins[tw] != nil { w.closeWindow(tw) }
        }
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            hiddenAt = w.clock
            hidden = !e.isHosted(textEdit.id) && e.closingInBackground
            exiting = e.exitingPids
            look()
            _ = await e.show(notes.id)
            shownAt = w.clock
            showEnd = w.calls.count - before
            freezesAtShow = w.freezes
            look()
        }
        hostRun { await e.closesOver() }
        look()
        w.onClock = nil
        let calls = Array(w.calls.dropFirst(before)), doneAt = w.clock
        let saidNow = Array(said.above.dropFirst(saidBefore))
        let pressIndex = calls.firstIndex(of: "close \(tw)") ?? -1, quitIndex = calls.firstIndex(of: "terminate \(tp)") ?? -1
        check("row's close: out of sight at once (its hole closed before any step of its close), out of the hosts, said closed, its app finishing from then",
              hiddenAt == t0 && hidden && saidNow.first == .some(nil) && events.first == .closed(textEdit.id) && exiting == [tp]
              && (calls.firstIndex { $0.hasPrefix("fullScreen false \(tw)") } ?? -1) >= 0, "\(hiddenAt - t0) \(saidNow) \(events) \(exiting) \(calls)")
        check("row's close: the next item shown at once (its window in the hole \(Int((shownAt - t0) * 1000)) ms after the press), before its close button's press is over (\(Int((doneAt - t0) * 1000)) ms) and before its app is asked to quit",
              e.shown == notes.id && saidNow.last == .some(nw) && shownAt - t0 < 0.15 && doneAt - t0 >= 0.4 && quitIndex >= showEnd && pressIndex >= 0,
              "\(shownAt - t0) \(doneAt - t0) press \(pressIndex) quit \(quitIndex) show end \(showEnd) \(calls)")
        check("row's close: nothing of its window seen after the press, and no freeze of its over the next item's show", seen.isEmpty && freezesAtShow == freezes, "\(seen) \(w.freezes - freezes)")
        check("row's close: … its close done in the background as before (out of full screen, pressed, closed before its quit), the screen never frozen by it",
              w.wins[tw] == nil && calls.contains("fullScreen false \(tw)") && e.revealedWindows.isEmpty && w.freezes == freezes && !w.frozen && calls.filter { $0 == "terminate \(tp)" }.count == 1
              && !e.closingInBackground && clean(w), "\(String(describing: w.spaces(window: tw))) \(w.freezes - freezes) \(calls)")
        w.apps[tp]?.refusesQuit = false
        hostRun { await e.quitAll() }
    }
    // (A parked one closed by its row while another is shown: brought from its private Space to be closed, it would
    // come in front of the one shown, so its close stays under the freeze; still nothing waits for it.)
    do {
        let (w, e, _, _, nw, _) = closingWorld()
        let np = pid(w, "com.apple.Notes")
        let freezes = w.freezes, t0 = w.clock
        var answered = 0.0
        hostRun { await e.closeOutOfSight(notes.id); answered = w.clock }
        hostRun { await e.closesOver() }
        check("row's close of a parked one: answered at once, its close under the freeze (its window brought in over the one shown)",
              answered == t0 && w.freezes > freezes && !w.frozen && w.apps[np] == nil && e.shown == textEdit.id && w.wins[nw] == nil && clean(w), "\(answered - t0) \(w.freezes - freezes)")
        hostRun { await e.quitAll() }
    }
    // A reopen of its app while its close goes on: that close waited for, then its exit; the dying instance never
    // hosted, a new one started.
    do {
        let (w, e, _, tw, _, tp) = closingWorld()
        w.apps[tp]?.refusesQuit = true
        var r: HostResult?
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            w.apps[tp]?.refusesQuit = false
            w.quitsAfter["com.apple.TextEdit"] = 1.0 // (its quit, once asked, takes a second)
            r = await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
        }
        let np = pid(w, "com.apple.TextEdit")
        check("row's close, reopened meanwhile: its close and then its exit waited for, a new instance started and shown, the dying one never hosted",
              r == .shown(textEdit.id, placed: true) && np != tp && np != 0 && w.apps[tp] == nil && window(w, "com.apple.TextEdit") != tw && e.shown == textEdit.id
              && !e.closingInBackground && e.exitingPids.isEmpty && clean(w), "\(String(describing: r)) \(tp) \(np)")
        hostRun { await e.quitAll() }
    }
    // (One that doesn't quit, reopened meanwhile: taken back at its cap and reused, its window hosted again.)
    do {
        let (w, e, _, _, _, tp) = closingWorld()
        w.apps[tp]?.refusesQuit = true
        var r: HostResult?
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            r = await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
        }
        check("row's close, reopened meanwhile, its app never quitting: taken back at its cap and hosted again, not started twice",
              r == .shown(textEdit.id, placed: true) && pid(w, "com.apple.TextEdit") == tp && w.running(bundleId: "com.apple.TextEdit").count == 1 && e.shown == textEdit.id
              && !e.closingInBackground && e.exitingPids.isEmpty, "\(String(describing: r))")
        w.apps[tp]?.refusesQuit = false
        hostRun { await e.quitAll() }
    }
    // Margin's quit while a row's close goes on: waited for, then every other host given back; its app asked once.
    do {
        let (w, e, _, tw, nw, tp) = closingWorld()
        w.apps[tp]?.refusesQuit = true // (pressed: its save prompt, its window stays)
        let before = w.calls.count
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            await e.quitAll()
        }
        let calls = Array(w.calls.dropFirst(before))
        check("Margin's quit during a row's close in the background: that close over first (its window still open after its press: revealed and left to the person, pressed once, its app never asked to quit), every other host given back, nothing left",
              !e.closingInBackground && w.spaces(window: tw) == [FakeHostWorld.marginSpace] && e.revealedWindows[tw]?.closing == false && calls.filter { $0 == "close \(tw)" }.count == 1
              && !calls.contains("terminate \(tp)") && w.wins[nw] == nil && e.hosts.isEmpty && clean(w)
              && (calls.firstIndex(of: "activate \(tp) \(tw)") ?? Int.max) < (calls.firstIndex { $0.hasPrefix("fullScreen false \(nw)") || $0 == "close \(nw)" } ?? -1),
              "\(String(describing: w.spaces(window: tw))) \(calls)")
        w.apps[tp]?.refusesQuit = false
    }

    // ---- a row closed while its app is asking something (Books' sheet, 2026-11-18; the rule of 2026-12-01, both OSes:
    // never a hidden app left running with a question up): its window revealed, in front of Margin's window with its
    // app's keys, no longer a host, never parked or moved by the next switch; pressed once its question is answered
    // (closed: its app asked to quit), or left to the person (cancelled, or still asking at `quit`): its app never asked
    // to quit then, by the close or by Margin's quit ----
    // (TextEdit shown, a sheet of its own up in Margin's Space; Margin's window told what it lets in front: `others`.)
    final class Lets { var others: [Int?] = [] }
    func askingWorld(tiles: Bool = false) -> (FakeHostWorld, HostEngine, FakeObservation, pid_t, Int, Int, Lets) {
        let w = FakeHostWorld()
        w.autoOnScreen = true
        w.byRaise = true
        w.tilesOn = tiles
        let ax = FakeObservation(w)
        let e = HostEngine(system: w, marker: nil, pid: 1, observation: ax)
        e.options.privateRetire = 0
        e.observer.schedule = { _, run in run() }
        let lets = Lets()
        e.others = { lets.others.append($0) }
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        let aw = window(w, "com.apple.TextEdit")
        let n = w.nextWindow
        w.nextWindow += 1
        var sheet = FakeHostWorld.Win(pid: p, spaces: [FakeHostWorld.marginSpace])
        sheet.frame = CGRect(x: 600, y: 120, width: 500, height: 300)
        sheet.axRole = "AXSheet"
        sheet.canFullScreen = false
        w.wins[n] = sheet
        w.apps[p]?.windows.append(n)
        ax.post(p, .created, n)
        e.poll()
        hostRun { await w.sleep(0.3) }
        e.poll()
        return (w, e, ax, p, aw, n, lets)
    }
    // Its sheet answered (saved or cancelled): gone, the model told, the poll's look.
    func answered(_ w: FakeHostWorld, _ e: HostEngine, _ ax: FakeObservation, _ p: pid_t, sheet n: Int) {
        w.wins[n] = nil
        w.apps[p]?.windows.removeAll { $0 == n }
        ax.post(p, .destroyed, n)
        e.poll()
    }
    // Cancelled: its press brings its save prompt and its window stays; left to the person, never parked by the
    // switches after it, Margin's quit leaving it and its app alone.
    do {
        let (w, e, ax, p, aw, n, lets) = askingWorld()
        let asking = e.modelKind(pid: p, window: n)
        w.apps[p]?.refusesQuit = true // (pressed: it asks about its unsaved work, its window stays)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let before = w.calls.count, t0 = w.clock
        var answeredAt = -1.0
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            answeredAt = w.clock
        }
        let calls = Array(w.calls.dropFirst(before))
        check("host: a row closed while its app shows a sheet: its window revealed at once (Margin's window lets it in front, its app the front one, its window raised), no longer a host, said closed; nothing pressed, quit, moved or taken out of full screen",
              asking == .dialog && answeredAt - t0 < 0.05 && e.revealedWindows[aw]?.closing == true && !e.isHosted(textEdit.id) && lets.others.last == .some(aw) && w.front == p
              && calls.contains("frontmost \(p)") && calls.contains("activate \(p) \(aw)") && events == [.closed(textEdit.id)]
              && !calls.contains { $0.hasPrefix("terminate") || $0.hasPrefix("close ") || $0.hasPrefix("fullScreen") || $0.hasPrefix("move \(aw)") }
              && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.wins[aw]?.fullScreen == true, "\(String(describing: asking)) \(answeredAt - t0) \(lets.others) \(events) \(calls)")
        let r = open(e, notes)
        let nw = window(w, "com.apple.Notes")
        check("host: … the next item shown under it, never held by it; the revealed window never parked or moved by that show, raised again over it with its app's keys, Margin's window still letting it in front",
              r == .shown(notes.id, placed: true) && e.shown == notes.id && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.wins[aw]?.priv == nil
              && w.inFront(aw, of: nw) == true && w.front == p && lets.others.last == .some(aw) && !w.calls.dropFirst(before).contains { $0.hasPrefix("move \(aw)") || $0.hasPrefix("close ") },
              "\(String(describing: r)) \(String(describing: w.spaces(window: aw))) \(lets.others) \(w.raised) \(String(describing: w.front))")
        answered(w, e, ax, p, sheet: n)
        hostRun { await e.closesOver() }
        let pressed = w.calls.dropFirst(before).filter { $0 == "close \(aw)" }.count
        check("host: … its sheet cancelled: pressed once, its save prompt keeps it open: left to the person (its app not asked to quit), still in front, nothing hides it",
              pressed == 1 && e.revealedWindows[aw]?.closing == false && w.apps[p] != nil && !w.calls.dropFirst(before).contains("terminate \(p)") && e.exitingPids.isEmpty
              && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.wins[aw]?.priv == nil && !e.closingInBackground, "\(pressed) \(w.calls.dropFirst(before))")
        _ = open(e, HostTarget.app("com.apple.calculator"))
        _ = hostRun { await e.show(notes.id) }
        e.poll()
        hostRun { await w.sleep(2) }
        e.poll()
        check("host: … switches after it: never parked, moved or taken by an open, still in front of what's shown, Margin's window still letting it in front",
              w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.wins[aw]?.priv == nil && e.revealedWindows[aw] != nil && !w.calls.dropFirst(before).contains { $0.hasPrefix("move \(aw)") }
              && w.inFront(aw, of: nw) == true && lets.others.last == .some(aw) && e.shown == notes.id, "\(w.raised) \(lets.others)")
        let quitFrom = w.calls.count
        hostRun { await e.quitAll() }
        check("host: … Margin's quit: it and its app left alone, never asked to quit again or moved", w.apps[p] != nil && w.wins[aw] != nil && w.spaces(window: aw) == [FakeHostWorld.marginSpace]
              && !w.calls.dropFirst(quitFrom).contains { $0 == "terminate \(p)" || $0.hasPrefix("move \(aw)") || $0 == "close \(aw)" || $0.hasPrefix("fullScreen false \(aw)") }, "\(w.calls.dropFirst(quitFrom))")
        w.apps[p]?.refusesQuit = false
    }
    // Saved: pressed once its sheet is gone, its window closes, its app asked to quit (watched), the window forgotten.
    do {
        let (w, e, ax, p, aw, n, lets) = askingWorld()
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await w.sleep(1) }
        let held = !w.calls.dropFirst(before).contains("close \(aw)") && e.revealedWindows[aw]?.closing == true
        answered(w, e, ax, p, sheet: n)
        hostRun { await e.closesOver() }
        e.poll()
        let calls = Array(w.calls.dropFirst(before))
        check("host: a revealed window's sheet saved: never pressed while it was asking, pressed once after, closed, its app asked to quit once and gone; forgotten, Margin's window in front again",
              held && calls.filter { $0 == "close \(aw)" }.count == 1 && calls.filter { $0 == "terminate \(p)" }.count == 1 && w.apps[p] == nil && e.revealedWindows.isEmpty
              && lets.others.last == .some(nil) && !e.closingInBackground && clean(w), "\(held) \(lets.others) \(calls)")
    }
    // Never answered: still asking at `quit`, left to the person, never pressed; Margin's quit meanwhile ends it as left.
    do {
        let (w, e, _, p, aw, _, _) = askingWorld()
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await e.closesOver() }
        check("host: a revealed window still asking at the quit's wait: left to the person, never pressed, its app not asked to quit",
              e.revealedWindows[aw]?.closing == false && !w.calls.dropFirst(before).contains { $0 == "close \(aw)" || $0 == "terminate \(p)" } && w.clock >= 6, "\(w.calls.dropFirst(before))")
        hostRun { await e.quitAll() }
        check("host: … Margin's quit: its app not asked", w.apps[p] != nil && !w.calls.dropFirst(before).contains("terminate \(p)"))
    }
    do {
        let (w, e, _, p, aw, _, _) = askingWorld()
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await e.quitAll() }
        hostRun { await e.closesOver() }
        check("host: Margin's quit while a revealed window still asks: its close ends there as left, never pressed, its app never asked to quit",
              e.revealedWindows[aw]?.closing == false && w.apps[p] != nil && !w.calls.dropFirst(before).contains { $0 == "close \(aw)" || $0 == "terminate \(p)" } && w.clock < 6,
              "\(w.clock) \(w.calls.dropFirst(before))")
    }
    // A tile in Margin's Space (live resize): revealed where it is; the next item's tile coming in lays the first two of
    // the layout out again: the revealed one's rect sent back, never a split's half.
    do {
        let (w, e, _, p, aw, _, _) = askingWorld(tiles: true)
        let tile = w.tileOf(aw)
        let rect = tile.flatMap { w.tileRect($0) }, frame = w.bounds(window: aw)
        hostRun { await e.closeOutOfSight(textEdit.id) }
        let r = open(e, notes)
        check("host: a revealed tile: its tile kept in Margin's Space at its rect through the next item's tile coming in, its window where it was, in front",
              tile != nil && e.revealedWindows[aw]?.tile == tile && r == .shown(notes.id, placed: true) && (tile.map { w.tiles[FakeHostWorld.marginSpace]?.contains($0) == true } ?? false)
              && tile.flatMap { w.tileRect($0) } == rect && w.bounds(window: aw) == frame && w.inFront(aw, of: window(w, "com.apple.Notes")) == true && w.front == p,
              "\(String(describing: tile)) \(String(describing: rect)) \(String(describing: tile.flatMap { w.tileRect($0) })) \(String(describing: frame)) \(String(describing: w.bounds(window: aw)))")
        w.closeWindow(aw)
        hostRun { await e.closesOver() }
        e.poll()
        hostRun { await w.sleep(0.5) }
        check("host: … closed by the person once it's left: forgotten, its tile destroyed", e.revealedWindows.isEmpty && (tile.map { w.tiles[FakeHostWorld.marginSpace]?.contains($0) != true } ?? false),
              "\(String(describing: w.tiles[FakeHostWorld.marginSpace]))")
        hostRun { await e.quitAll() }
    }

    // ---- a hidden row's close whose app only hides its window at its press (Music's main window, 2026-12-06: still listed,
    // off screen): closed, its app asked to quit; never revealed as if a prompt held it ----
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        w.byRaise = true
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        w.apps[p]?.hidesOnClose = true
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await e.closesOver() }
        let calls = Array(w.calls.dropFirst(before))
        check("host: a hidden close whose app hides its window at its press: closed, pressed once, never revealed (its app never made the front one), its app asked to quit",
              calls.filter { $0 == "close \(aw)" }.count == 1 && !calls.contains("frontmost \(p)") && e.revealedWindows.isEmpty && calls.contains("terminate \(p)"),
              "\(e.revealedWindows) \(calls)")
        hostRun { await e.quitAll() }
    }

    // ---- a hidden row's close whose window stays open after its press (a prompt the person can't see holds it): revealed
    // and pressed once more (never while its first press's prompt is up); closed within `close`, its app asked to quit;
    // else left to the person, its app never asked to quit, Margin's quit leaving it alone until it's gone ----
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        w.byRaise = true
        let lets = Lets()
        e.others = { lets.others.append($0) }
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        w.apps[p]?.refusesQuit = true // (pressed: its save prompt, its window stays)
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        let hiddenFirst = !e.isHosted(textEdit.id)
        hostRun { await e.closesOver() }
        let calls = Array(w.calls.dropFirst(before))
        let presses = calls.indices.filter { calls[$0] == "close \(aw)" }
        let revealedAt = calls.firstIndex(of: "frontmost \(p)") ?? -1
        check("host: a hidden close still open after its press: revealed in Margin's Space (its app the front one, Margin's window letting it in front), pressed once more, still open: left to the person; never taken home, its app never asked to quit",
              hiddenFirst && presses.count == 2 && revealedAt > presses[0] && revealedAt < presses[1] && e.revealedWindows[aw]?.closing == false && lets.others.last == .some(aw)
              && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && !calls.contains("terminate \(p)") && e.exitingPids.isEmpty && w.apps[p] != nil && w.front == p && !e.closingInBackground,
              "\(hiddenFirst) \(e.exitingPids) \(String(describing: w.front)) \(presses) \(revealedAt) \(lets.others) \(String(describing: w.spaces(window: aw))) \(calls)")
        _ = open(e, notes)
        hostRun { await e.quitAll() }
        check("host: … Margin's quit while it's up: its app not asked to quit, its window left where it is", w.apps[p] != nil && w.spaces(window: aw) == [FakeHostWorld.marginSpace]
              && !w.calls.dropFirst(before).contains("terminate \(p)"), "\(w.calls.dropFirst(before))")
    }
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        w.apps[p]?.refusesQuit = true
        hostRun { await e.close(textEdit.id) }
        let left = e.revealedWindows[aw]?.closing == false
        w.closeWindow(aw) // (the person answers its prompt: Don't Save)
        let quitFrom = w.calls.count
        e.poll()
        let asked = w.calls.dropFirst(quitFrom).filter { $0 == "terminate \(p)" }.count
        hostRun { await e.quitAll() }
        check("host: … closed by the person once it's left: forgotten, its row's close finished: its app asked to quit as its window went, once (never again at Margin's quit)",
              left && e.revealedWindows.isEmpty && asked == 1 && w.calls.dropFirst(quitFrom).filter { $0 == "terminate \(p)" }.count == 1, "\(left) \(w.calls.dropFirst(quitFrom))")
        w.apps[p]?.refusesQuit = false
    }
    // Its first press's prompt up (a sheet of its app's over its window): that press stands, never pressed twice; saved
    // within `close`: closed, its app asked to quit.
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        w.apps[p]?.refusesQuit = true
        var prompt: Int?
        var saved = false
        w.onClock = {
            // (Its press brings its save sheet over its window; revealed, the person saves a moment later.)
            if prompt == nil, w.calls.contains("close \(aw)"), let f = w.bounds(window: aw), let s = w.wins[aw]?.spaces {
                let n = w.nextWindow
                w.nextWindow += 1
                var sheet = FakeHostWorld.Win(pid: p, spaces: s, frame: CGRect(x: f.midX - 200, y: f.minY + 30, width: 400, height: 200))
                sheet.axRole = "AXSheet"
                sheet.canFullScreen = false
                w.wins[n] = sheet
                w.apps[p]?.windows.append(n)
                prompt = n
            }
            if !saved, let n = prompt, let at = e.revealedWindows[aw]?.at, w.clock - at >= 0.2 {
                saved = true
                w.wins[n] = nil
                w.apps[p]?.windows.removeAll { $0 == n }
                w.apps[p]?.refusesQuit = false
                w.closeWindow(aw)
            }
        }
        let before = w.calls.count
        hostRun { await e.close(textEdit.id) }
        w.onClock = nil
        let calls = Array(w.calls.dropFirst(before))
        check("host: revealed with its first press's prompt up: that press stands (pressed once), saved within the close's wait: closed, its app asked to quit once and gone",
              prompt != nil && saved && calls.filter { $0 == "close \(aw)" }.count == 1 && calls.filter { $0 == "terminate \(p)" }.count == 1 && w.apps[p] == nil, "\(calls)")
        e.poll()
        check("host: … forgotten", e.revealedWindows.isEmpty && clean(w))
    }

    // ---- a close's question as macOS 27 draws it (the real screen, 2026-12-01, Chameleon `asks`): the NSWindow
    // Accessibility names off screen, its picture another window of its app's with no role: the observed model sees no
    // dialog; Accessibility's own word (`asking`) does ----
    // (c) its sheet already up as its row closes: revealed at once, never pressed or taken out of full screen; the next
    // item shown over it with its raise not taking (a member's tile): out to a private Space and back, in front again;
    // left unanswered at `quit`, then Don't Save: its window gone, its row's close finished (its app asked to quit).
    do {
        let w = FakeHostWorld()
        w.autoOnScreen = true
        w.byRaise = true
        w.moveFronts = true
        let ax = FakeObservation(w)
        let e = HostEngine(system: w, marker: nil, pid: 1, observation: ax)
        e.options.privateRetire = 0
        e.observer.schedule = { _, run in run() }
        let lets = Lets()
        e.others = { lets.others.append($0) }
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        let q = w.question(pid: p, over: aw, role: "AXSheet")
        w.sheetOn[aw] = q.1
        ax.post(p, .created, q.0)
        e.poll()
        hostRun { await w.sleep(0.3) }
        e.poll()
        let kind = e.modelKind(pid: p, window: q.0)
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        let calls = Array(w.calls.dropFirst(before))
        check("host: (c) a row closed with its sheet up as macOS 27 draws it (the model: no dialog): revealed at once, its app the front one, Margin's window letting it in front; never pressed, taken out of full screen, moved or asked to quit",
              kind != .dialog && e.revealedWindows[aw]?.closing == true && !e.isHosted(textEdit.id) && lets.others.last == .some(aw) && w.front == p
              && !calls.contains { $0.hasPrefix("close ") || $0.hasPrefix("fullScreen") || $0.hasPrefix("terminate") || $0.hasPrefix("move \(aw)") },
              "\(String(describing: kind)) \(String(describing: e.revealedWindows[aw])) \(lets.others) \(calls)")
        w.unraisable.insert(aw) // (a member's tile: its raise doesn't take over another tile's window)
        let r = open(e, notes)
        let nw = window(w, "com.apple.Notes")
        e.poll()
        hostRun { await w.sleep(0.5) }
        let moves = w.calls.dropFirst(before).filter { $0.hasPrefix("move \(aw) ") }
        check("host: (c) … the next item shown; the revealed window behind it, its raise not taking: out to a private Space and straight back, in front of it again with its app's keys, in Margin's Space",
              r == .shown(notes.id, placed: true) && w.inFront(aw, of: nw) == true && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.front == p && moves.count == 2
              && moves.last == "move \(aw) \(FakeHostWorld.marginSpace)", "\(w.raised) \(moves) \(w.calls.dropFirst(before))")
        hostRun { await e.closesOver() }
        let left = e.revealedWindows[aw]?.closing == false && !w.calls.dropFirst(before).contains { $0 == "close \(aw)" || $0 == "terminate \(p)" }
        w.unask(pid: p, q)
        w.closeWindow(aw) // (Don't Save, after it was left)
        e.poll()
        let asked = w.calls.dropFirst(before).filter { $0 == "terminate \(p)" }.count
        check("host: (c) … left unanswered at `quit`, never pressed; Don't Save later: its window gone, its row's close finished: its app (Margin's, no Dock icon) asked to quit once, forgotten",
              left && asked == 1 && e.revealedWindows.isEmpty && w.apps[p] == nil, "\(left) \(asked) \(w.calls.dropFirst(before))")
        hostRun { await e.quitAll() }
    }
    // (e) an app-modal alert run just after its press returned, Accessibility calling that press not taken: revealed
    // after it (never taken home, never asked to quit with it open), never pressed again; Don't Save: closed, its app
    // asked to quit once.
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        w.byRaise = true
        let lets = Lets()
        e.others = { lets.others.append($0) }
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        w.alertOnPress.insert(p)
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await w.sleep(2) }
        let calls = Array(w.calls.dropFirst(before))
        check("host: (e) an app-modal alert just after its press (Accessibility: not taken): revealed after that press, its app the front one, Margin's window letting it in front, in Margin's Space; pressed once, never taken home or asked to quit; still the person's to answer 2 s on",
              w.appModal[p] != nil && e.revealedWindows[aw]?.closing == true && lets.others.last == .some(aw) && w.front == p && w.spaces(window: aw) == [FakeHostWorld.marginSpace]
              && calls.filter { $0 == "close \(aw)" }.count == 1 && !calls.contains("terminate \(p)"),
              "\(String(describing: w.appModal[p])) \(String(describing: e.revealedWindows[aw])) \(lets.others) \(String(describing: w.spaces(window: aw))) \(calls)")
        if let q = w.lastQuestion { w.unask(pid: p, q) }
        w.closeWindow(aw) // (Don't Save)
        hostRun { await e.closesOver() }
        e.poll()
        let after = Array(w.calls.dropFirst(before))
        check("host: (e) … Don't Save: its window closed, the close goes on: its app asked to quit once and gone, forgotten, never pressed again",
              after.filter { $0 == "terminate \(p)" }.count == 1 && w.apps[p] == nil && e.revealedWindows.isEmpty && after.filter { $0 == "close \(aw)" }.count == 1, "\(after)")
    }
    // (a, b) a sheet brought by its press (taken): revealed as it's seen, never left before the person answers (`close`
    // long passed); Cancel: left, never pressed again; Don't Save after: its row's close finished.
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        w.byRaise = true
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        w.sheetOnPress.insert(p)
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        var revealedAt: Double?
        let t0 = w.clock
        hostRun {
            while w.clock - t0 < 2 {
                if revealedAt == nil, e.revealedWindows[aw] != nil { revealedAt = w.clock }
                await w.sleep(0.05)
            }
        }
        let pressedAt = w.calls.dropFirst(before).firstIndex(of: "close \(aw)") != nil
        check("host: (a) a sheet brought by its one press: revealed within 0.3 s of it, not left 2 s on (the person still answering), its app never asked to quit",
              pressedAt && (revealedAt.map { $0 - t0 < 0.3 } ?? false) && e.revealedWindows[aw]?.closing == true && !w.calls.dropFirst(before).contains("terminate \(p)"),
              "\(String(describing: revealedAt.map { $0 - t0 })) \(String(describing: e.revealedWindows[aw])) \(w.calls.dropFirst(before))")
        if let q = w.lastQuestion { w.unask(pid: p, q) } // (Cancel: its window kept)
        hostRun { await e.closesOver() }
        let left = e.revealedWindows[aw]?.closing == false
        check("host: (b) … Cancel: left to the person, pressed once in all, its app never asked to quit",
              left && w.calls.dropFirst(before).filter { $0 == "close \(aw)" }.count == 1 && !w.calls.dropFirst(before).contains("terminate \(p)") && w.apps[p] != nil,
              "\(w.calls.dropFirst(before))")
        w.closeWindow(aw) // (closed by the person later)
        e.poll()
        check("host: (b) … closed later: its row's close finished, its app asked to quit once, forgotten",
              w.calls.dropFirst(before).filter { $0 == "terminate \(p)" }.count == 1 && w.apps[p] == nil && e.revealedWindows.isEmpty, "\(w.calls.dropFirst(before))")
    }

    // ---- the page area changing while one is parked: placed again lazily, when it's next shown ----
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        _ = open(e, notes)
        let aw = window(w, "com.apple.TextEdit"), bw = window(w, "com.apple.Notes")
        let page2 = CGRect(x: 316, y: 41, width: 1188, height: 933)
        w.calls = []
        _ = hostRun { await e.pageRectChanged(placed(page2)) }
        check("host: the page area moved: the shown one placed again at once; the parked one left as it is", w.bounds(window: bw) == page2 && w.bounds(window: aw) == page
              && !w.calls.contains { $0.hasPrefix("fullScreen") && $0.hasSuffix(" \(aw)") }, "\(w.calls)")
        w.calls = []
        let r = hostRun { await e.show(textEdit.id) }
        check("host: the parked one shown: placed again then (out of full screen, in, reserved), at the new page area", r == .shown(textEdit.id, placed: true) && w.bounds(window: aw) == page2
              && at(w, "fullScreen false \(aw)") >= 0 && at(w, "fullScreen true \(aw)") > at(w, "fullScreen false \(aw)") && w.wins[bw]?.priv != nil && clean(w), "\(w.calls)")
        w.calls = []
        let t0 = w.clock
        _ = hostRun { await e.show(notes.id) }
        check("host: … and the switches after it instant again", w.clock - t0 < 0.1 && !w.calls.contains { $0.hasPrefix("fullScreen") } && w.bounds(window: bw) == page2)
        hostRun { await e.quitAll() }
        check("host: … quit: nothing left", w.apps.isEmpty && clean(w) && w.privates.isEmpty)
    }

    // ---- quit by the person, a window closed ----
    do {
        let (w, e, marker) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, textEdit)
        w.quitNow(pid(w, "com.apple.TextEdit"))
        check("host: the app quit by the person: said, forgotten, the marker gone", events.contains(.quitByUser(textEdit.id)) && e.hosts.isEmpty && e.shown == nil && !FileManager.default.fileExists(atPath: marker.path))
        _ = open(e, notes)
        let n = window(w, "com.apple.Notes")
        w.wins[n] = nil
        e.poll()
        check("host: its window's bounds unread once: kept (a read can miss mid-transition)", e.hosts[notes.id] != nil && !events.contains(.windowClosed(notes.id)))
        e.poll()
        let kept = e.hosts[notes.id] != nil && !events.contains(.windowClosed(notes.id))
        w.clock += HostReconciler.goneGrace + 0.1
        e.poll()
        // (What the poll queued, run to its end: the engine turned until its item is closed, 5 s of real time at most. The
        // poll's Task may reach the engine's serial queue after one turn's own work, as on GitHub's virtual Mac, 2026-12-03.)
        let until = Date().addingTimeInterval(5)
        repeat { _ = hostRun { await e.activateShown(at: nil); return true } } while !events.contains(.windowClosed(notes.id)) && Date() < until
        check("host: its window closed: kept for the grace (another main window of its app's would be adopted), then its item closed: said, forgotten; nothing reopened",
              kept && events.contains(.windowClosed(notes.id)) && e.hosts.isEmpty && !w.calls.contains { $0.hasPrefix("reopen") }, "\(kept) \(events)")
    }

    // ---- the crash marker, read at the next launch: a member shown and one parked ----
    do {
        let (w, e, marker) = world()
        _ = open(e, textEdit)
        _ = open(e, notes)
        let a = pid(w, "com.apple.TextEdit"), b = pid(w, "com.apple.Notes")
        let aw = window(w, "com.apple.TextEdit"), bw = window(w, "com.apple.Notes")
        let other = w.start("com.apple.Safari", policy: .regular, windows: 1) // not Margin's: never touched
        // Margin crashes (no quit): its window gone, its Space left with Notes in it; the next one reads the marker.
        w.onAppQuit = nil
        w.wins[FakeHostWorld.marginWindow] = nil
        w.calls = []
        let next = HostEngine(system: w, marker: marker, pid: 2)
        hostRun { await next.recover() }
        check("recovery: the parked member brought to the current Space and out of full screen there before it's quit, the shown one too",
              at(w, "move \(aw) \(FakeHostWorld.marginSpace)") >= 0 && at(w, "move \(aw) \(FakeHostWorld.marginSpace)") < at(w, "fullScreen false \(aw)") && at(w, "fullScreen false \(aw)") < at(w, "terminate \(a)")
              && at(w, "fullScreen false \(bw)") >= 0 && at(w, "fullScreen false \(bw)") < at(w, "terminate \(b)") && w.fullScreenAtQuit["com.apple.TextEdit"] == false && w.fullScreenAtQuit["com.apple.Notes"] == false, "\(w.calls)")
        check("recovery: both apps quit, their private Spaces given back, Margin's old Space destroyed, the marker gone", w.apps[a] == nil && w.apps[b] == nil && w.privates.isEmpty
              && w.tiles[FakeHostWorld.marginSpace] == nil && w.dropped == 0 && w.destroyedWithWindows == 0 && !FileManager.default.fileExists(atPath: marker.path), "\(w.tiles) \(w.calls)")
        check("recovery: an app Margin didn't start is left alone", w.apps[other] != nil && !w.calls.contains("terminate \(other)"))
    }
    do {
        let (w, _, marker) = world()
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        var m = HostMarker(pid: 1, marginSpace: nil)
        m.apps = [HostMarker.App(pid: p, bundleId: "com.apple.TextEdit", launchedAt: 5)] // launched at another time: its pid used again
        _ = m.write(marker)
        let next = HostEngine(system: w, marker: marker, pid: 2)
        hostRun { await next.recover() }
        check("recovery: a pid used again by another launch isn't quit", w.apps[p] != nil && !w.calls.contains("terminate \(p)"))
    }
    do {
        let (w, _, marker) = world()
        let space: UInt64 = 777
        w.tiles[space] = []
        var m = HostMarker(pid: 1, marginSpace: nil)
        m.leftSpaces = [space]
        _ = m.write(marker)
        let next = HostEngine(system: w, marker: marker, pid: 2)
        hostRun { await next.recover() }
        check("recovery: a hosted window's own Space it left destroyed", w.tiles[space] == nil && w.dropped == 0)
    }

    // ---- Safari ----
    do {
        let (w, e, _) = world()
        let safari = HostTarget.safariWindow(nil)
        let r = open(e, safari)
        let started = pid(w, "com.apple.Safari")
        check("host: Safari not running: started with no Dock icon and its full-screen toolbar hidden, a member at the page area", r == .shown(safari.id, placed: true)
              && w.lastArguments == ["-NSMenuEnableMenuBarAgent", "NO", "-AutoShowToolbarInFullScreen", "YES", "-NSDisableAutomaticTermination", "YES"] && w.apps[started]?.policy == .accessory && clean(w), "\(String(describing: r))")
        hostRun { await e.quitAll() }
        check("host: Safari Margin started: quit at quit", w.apps[started] == nil && clean(w))
    }
    do {
        let (w, e, _) = world()
        w.sidebarOpenAtLaunch = true
        let r = open(e, .safariWindow(nil))
        let p = pid(w, "com.apple.Safari")
        check("host: Safari's sidebar open: hidden by its View menu, the window fits", r == .shown(HostTarget.safariWindow(nil).id, placed: true) && w.apps[p]?.sidebarOpen == false
              && w.calls.filter { $0.hasPrefix("sidebar") }.count == 1, "\(String(describing: r)) \(w.calls)")
    }
    do {
        let (w, e, _) = world()
        w.sidebarOpenAtLaunch = true
        w.sidebarKnown = false
        let r = open(e, .safariWindow(nil))
        check("host: Safari's sidebar state unread and the window doesn't fit: pressed once, then it fits", r == .shown(HostTarget.safariWindow(nil).id, placed: true)
              && w.calls.filter { $0.hasPrefix("sidebar") }.count == 1, "\(String(describing: r)) \(w.calls)")
    }
    do {
        let (w, e, _) = world()
        w.sidebarKnown = false
        _ = open(e, textEdit)
        check("host: a window that fits: no sidebar pressed for an app that isn't Safari", !w.calls.contains { $0.hasPrefix("sidebar") })
    }
    do {
        let (w, e, markerURL) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 2) // opened the normal way, with the person's windows
        w.apps[safariPid]?.sidebarOpen = true
        w.autoShow = false
        w.axCurrentOnly = true // Accessibility lists only the current Space's windows (Margin's is current)
        let theirs = w.apps[safariPid]!.windows
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        // Safari also makes a small panel and a window on another layer as it opens one (only the window server lists them).
        copy.extraOnRequest = [ServerWindow(number: 4001, pid: safariPid, bounds: CGRect(x: 0, y: 0, width: 120, height: 40)),
                               ServerWindow(number: 4002, pid: safariPid, layer: 8, bounds: CGRect(x: 0, y: 0, width: 900, height: 700))]
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let target = HostTarget.safariWindow("Work")
        let axBefore = hostRun { await w.windows(pid: safariPid) }
        let r = open(e, target)
        Diagnostics.echo = echo
        let mine = e.hosts[target.id]?.window ?? 0
        let ext = e.hosts[target.id]?.safariWindow ?? 0
        check("host: Safari's windows on a Desktop while Margin's Space is current: Accessibility lists none (as on the real Mac)", axBefore == [], "\(String(describing: axBefore))")
        check("host: Safari already open: a window of Margin's own asked of its extension, for the profile", r == .shown(target.id, placed: true) && copy.asked == ["Work"] && !theirs.contains(mine) && e.hosts[target.id]?.madeByMargin == true,
              "\(String(describing: r)) \(w.calls)")
        check("host: the new Safari window found by the window server, not Accessibility (the copy's window, not its panel or another layer's)", mine == copy.windowOf[ext] && mine != 4001 && mine != 4002 && ext == 7914)
        check("host: put in full screen by its copy (setWindowState), never through Accessibility; a member at the page area", copy.fullScreens == ["7914 on"] && !w.calls.contains("fullScreen true \(mine)")
              && w.wins[mine]?.member == true && w.bounds(window: mine) == page && clean(w), "\(copy.fullScreens) \(w.calls)")
        check("host: Safari already open: never restarted, its windows untouched", !w.calls.contains { $0.hasPrefix("launch") || $0.hasPrefix("terminate") } && theirs.allSatisfy { w.wins[$0]?.fullScreen == false && w.spaces(window: $0) == [FakeHostWorld.desktop] })
        let own = w.reserves.first?.space ?? 0
        check("host: Safari's main window unread from Margin's Space: read with its own Space current a moment (under the freeze), its sidebar hidden, Margin's Space current again",
              w.apps[safariPid]?.sidebarOpen == false && w.calls.filter { $0.hasPrefix("sidebar") }.count == 1 && lines.contains { $0.contains("read with its own Space current a moment") }
              && at(w, "current \(own)") >= 0 && at(w, "current \(own)") < at(w, "sidebar \(safariPid)") && w.current == FakeHostWorld.marginSpace && w.freezes == 2 && w.reveals == 2, "\(w.calls)")
        check("host: Safari's AutoShowToolbarInFullScreen off: said as a known gap, its setting not changed", lines.contains { $0.contains("AutoShowToolbarInFullScreen is off") } && w.autoShow == false)
        check("host: the profile's name is never in the log", !lines.contains { $0.contains("Work") } && target.id.description.hasPrefix("safari:p"))
        let m = HostMarker.read(markerURL)
        check("host: the marker has the copy's id for the window, its profile and Safari's launch", m?.windows.first?.safariWindow == ext && m?.windows.first?.profile == "Work" && m?.windows.first?.appLaunchedAt == w.apps[safariPid]?.launchedAt, "\(String(describing: m))")

        // ---- parked (another app shown) and shown again: as it is, never out of full screen ----
        w.axCurrentOnly = false // (an app Margin starts: its window is found and put in full screen by Accessibility, as on the real Mac)
        _ = open(e, textEdit)
        check("host: Margin's Safari window parked as it is (still full screen, in a private Space), its copy never asked", copy.fullScreens == ["7914 on"] && e.hosts[target.id]?.phase == .parked
              && w.wins[mine]?.priv != nil && w.wins[mine]?.fullScreen == true, "\(copy.fullScreens)")
        let back = hostRun { await e.show(target.id) }
        check("host: shown again: an instant switch, its copy not asked again", back == .shown(target.id, placed: true) && copy.fullScreens == ["7914 on"] && w.spaces(window: mine) == [FakeHostWorld.marginSpace] && clean(w), "\(String(describing: back))")
        copy.closesOnlyNormal = true
        w.calls = []
        hostRun { await e.quitAll() }
        check("host: quit: Margin's Safari window out of full screen and closed by its copy, Safari left running", copy.closed == [ext] && w.wins[mine] == nil && w.apps[safariPid] != nil && clean(w) && e.leftSafariWindows.isEmpty,
              "\(copy.closed) \(copy.closedAs) \(e.leftSafariWindows)")
        let parkAt = w.calls.firstIndex { $0.hasPrefix("move \(mine) ") && !$0.hasSuffix(" \(FakeHostWorld.desktop)") } ?? 99
        let normalAt = at(w, "copy fullScreen 7914 false"), closeAt = at(w, "copy close 7914")
        check("host: quit: the shown Safari window parked first (its exit unseen), put normal by its copy there and closed there, never on the Desktop (out of sight throughout)",
              parkAt < normalAt && normalAt < closeAt && at(w, "move \(mine) \(FakeHostWorld.desktop)") == -1 && copy.closedAs == ["normal, parked"] && w.destroyedWithWindows == 0, "\(w.calls) \(copy.closedAs)")
    }
    do {
        // Safari's asked-for window opened, a normal window, in a full-screen Space of Safari's own (a woken window's, current
        // a moment: 2026-11-20 19:11:29): never taken for full screen there; onto the Desktop, asked, placed.
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        let stray: UInt64 = 7766
        w.tiles[stray] = [stray + 1]
        w.owner[stray] = safariPid
        copy.opensIn = stray
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, .safariWindow(nil))
        Diagnostics.echo = echo
        let mine = e.hosts[HostTarget.safariWindow(nil).id]?.window ?? 0
        check("host: Safari's window opened in a full-screen Space it doesn't fill: not full screen there: onto the Desktop, asked by its copy, placed at the page area",
              r == .shown(HostTarget.safariWindow(nil).id, placed: true) && copy.fullScreens == ["7914 on"] && lines.contains { $0.contains("stood in a full-screen Space it doesn't fill") }
              && w.wins[mine]?.member == true && w.bounds(window: mine) == page, "\(String(describing: r)) \(copy.fullScreens) \(w.calls.suffix(12))")
    }
    do {
        // Its open failed with the window a normal one standing in a full-screen Space (Margin's): never asked out of a full
        // screen it isn't in, never waited on (2026-11-20 19:11:33-47: 7 s, twice).
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.opensIn = FakeHostWorld.marginSpace
        copy.fullScreenWorks = false
        let t0 = w.now()
        let r = open(e, .safariWindow(nil))
        check("host: a normal Safari window in Margin's Space, its open failed: closed by its copy, never asked out of full screen, no exit waited for",
              { if case .failed? = r { return true }; return false }() && copy.closed == [7914] && !copy.fullScreens.contains("7914 off"), "\(String(describing: r)) \(copy.fullScreens) \(w.now() - t0)")
    }
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        w.apps[safariPid]?.sidebarOpen = true
        w.main[safariPid] = w.apps[safariPid]!.windows[0] // the person's own window stays Safari's main one
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        let r = open(e, .safariWindow(nil))
        check("host: Margin's Safari window not Safari's main one: its View menu never pressed (it would act on the person's window); it doesn't fit: not shown, closed by its copy",
              !w.calls.contains { $0.hasPrefix("sidebar") } && { if case .failed(.place, _)? = r { return true }; return false }() && copy.closed == [7914] && clean(w), "\(String(describing: r))")
    }
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        w.apps[safariPid]?.sidebarOpen = true
        w.axCurrentOnly = true
        w.main[safariPid] = 9999 // Safari's main window on another Space: never readable
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        _ = open(e, .safariWindow(nil))
        Diagnostics.echo = echo
        check("host: Safari's main window never reads: its sidebar left as it is, said, never pressed blindly",
              !w.calls.contains { $0.hasPrefix("sidebar") } && lines.contains { $0.contains("still doesn't read") }, "\(lines.filter { $0.contains("sidebar") })")
    }
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.bounds = CGRect(x: 300, y: 200, width: 900, height: 700)
        // Two new windows at once (another of the person's opened meanwhile): the one at the copy's bounds is Margin's.
        copy.extraOnRequest = [ServerWindow(number: 4100, pid: safariPid, bounds: CGRect(x: 100, y: 100, width: 800, height: 600))]
        let r = open(e, .safariWindow(nil))
        let picked = e.hosts[HostTarget.safariWindow(nil).id]?.window
        check("host: two new Safari windows: the one at the copy's bounds taken", r == .shown(HostTarget.safariWindow(nil).id, placed: true) && picked == copy.windowOf[7914] && picked != 4100, "\(String(describing: r))")
    }
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.windowFrame = CGRect(x: 500, y: 500, width: 800, height: 600) // (not where the copy said)
        copy.bounds = CGRect(x: 300, y: 200, width: 900, height: 700)
        copy.extraOnRequest = [ServerWindow(number: 4100, pid: safariPid, bounds: CGRect(x: 100, y: 100, width: 800, height: 600))]
        let r = open(e, .safariWindow(nil))
        check("host: two new Safari windows, neither at the copy's bounds: neither taken, the one asked for closed by its copy",
              { if case .failed(.window, _)? = r { return true }; return false }() && copy.closed == [7914] && !copy.isOpen(7914) && w.serverWindows(pid: safariPid)?.contains { $0.number == 4100 } == true, "\(String(describing: r))")
    }

    do {
        let bad = ServerWindow(number: 10, pid: 117, bounds: .null, alpha: .nan)
        let good = ServerWindow(number: 11, pid: 117, bounds: page)
        check("a non-finite transient does not obscure a normal document or poison a front snapshot",
              JSONSerialization.isValidJSONObject([bad.coreJSON, good.coreJSON]) &&
              HostWindowChoice.candidates([bad, good], pid: 117) == [good])
    }
    for scenario in ["exact", "different frame", "another document"] {
        let (w, e, _) = ordinary()
        w.launchWindows = scenario == "another document" ? 1 : 0
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        e.requestSafariWindow = { profile in
            let result = copy.request(profile)
            if let n = copy.windowOf[7914], let pid = w.wins[n]?.pid {
                w.layers[n] = 1
                w.focused[pid] = n
                if scenario == "different frame" { w.wins[n]?.frame = page }
            }
            return result
        }
        let r = open(e, .safariWindow("Work"))
        let picked = e.hosts[HostTarget.safariWindow("Work").id]?.window
        check("a fresh Safari document missing from layer zero needs an exact independent match (\(scenario))",
              scenario == "exact" ? (picked != nil && picked == copy.windowOf[7914]) : (picked == nil && copy.closed == [7914]),
              "\(String(describing: r)) \(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
    }
    // ---- every failure after a Safari window was asked for closes it ----
    for (what, step) in [("no window", HostStep.window), ("copy refuses full screen", .fullScreen), ("full screen never comes", .fullScreen),
                         ("moveIn", .member), ("Margin started Safari, moveIn", .member)] {
        let (w, e, markerURL) = world()
        let startsSafari = what.hasPrefix("Margin started")
        var safariPid: pid_t = 0
        if !startsSafari { safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1) }
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        w.axCurrentOnly = true
        switch what {
        case "no window": copy.makesWindow = false
        case "copy refuses full screen": copy.answersFullScreen = false
        case "full screen never comes": copy.fullScreenWorks = false
        default: w.fail = ["moveIn"]
        }
        w.calls = []
        let r = open(e, .safariWindow("Work"))
        w.fail = []
        let ok: Bool = { if case .failed(step, _)? = r { return true }; return false }()
        check("host: Safari, \(what): \(step.rawValue) failed", ok, "\(String(describing: r)) \(w.calls)")
        check("host: Safari, \(what): the window Margin asked for closed by its copy, nothing of it left", copy.closed == [7914] && !copy.isOpen(7914) && e.hosts[HostTarget.safariWindow("Work").id] == nil
              && e.leftSafariWindows.isEmpty && clean(w) && w.privates.isEmpty && w.freezes == w.reveals, "\(copy.closed) \(w.tiles) \(e.leftSafariWindows)")
        if startsSafari {
            let close = at(w, "copy close 7914"), quit = w.calls.firstIndex { $0.hasPrefix("terminate") } ?? -1
            check("host: Safari, \(what): closed by its copy before the Safari Margin started is quit", close >= 0 && close < quit && w.running(bundleId: "com.apple.Safari").isEmpty, "\(w.calls)")
            check("host: Safari, \(what): the marker gone", !FileManager.default.fileExists(atPath: markerURL.path))
        } else {
            check("host: Safari, \(what): Safari left running, the person's window untouched, the marker gone", w.apps[safariPid]?.windows.count == 1 && !FileManager.default.fileExists(atPath: markerURL.path))
        }
    }
    do {
        // The app shown can't be parked for a Safari window: nothing is asked of Safari at all, the app still shown.
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, textEdit)
        w.fail = ["park"]
        let r = open(e, .safariWindow("Work"))
        w.fail = []
        check("host: Safari, the one shown can't be parked: failed before any window was asked for, the app still shown", { if case .failed(.park, _)? = r { return true }; return false }()
              && copy.asked.isEmpty && e.shown == textEdit.id && clean(w), "\(String(describing: r))")
    }
    do {
        let (w, e, markerURL) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.closes = false // its copy gone quiet
        w.fail = ["moveIn"]
        let r = open(e, .safariWindow("Work"))
        w.fail = []
        let left = e.leftSafariWindows.first
        check("host: a failed open whose close isn't confirmed: kept to close later, in the marker", { if case .failed(.member, _)? = r { return true }; return false }() && copy.isOpen(7914)
              && left?.safariWindow == 7914 && left?.profile == "Work" && left?.number == copy.windowOf[7914] && HostMarker.read(markerURL)?.leftSafariWindows == [left!], "\(String(describing: left))")
        check("host: … out of full screen and on the Desktop meanwhile, in no full-screen Space", w.wins[copy.windowOf[7914] ?? 0]?.fullScreen == false && clean(w))
        copy.closes = true
        e.poll()
        _ = hostRun { while e.leftTrying { await Task.yield() } } // the poll's try, outside the engine's queue
        check("host: … closed by its copy on a later poll (normal first), the marker gone", !copy.isOpen(7914) && e.leftSafariWindows.isEmpty && !FileManager.default.fileExists(atPath: markerURL.path)
              && copy.fullScreens.last == "7914 off")
    }
    do {
        // A copy that isn't reading (stalled): the poll's try at closing its left window holds no open up (the merge
        // review, 2026-11-25: the try ran in the engine's queue, so every open and switch waited for that copy).
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.closes = false
        w.fail = ["moveIn"]
        _ = open(e, .safariWindow("Work"))
        w.fail = []
        final class Stalled { var asks: [CheckedContinuation<Void, Never>] = [] }
        let stalled = Stalled()
        e.closeSafariWindow = { [unowned copy] _, id in
            await withCheckedContinuation { stalled.asks.append($0) }
            return copy.close(id)
        }
        copy.closes = true
        e.poll()
        let r = open(e, textEdit)
        check("host: a stalled copy's left window being closed: an open meanwhile not held up", r == .shown(textEdit.id, placed: true) && e.leftTrying
              && stalled.asks.count == 1 && e.leftSafariWindows.count == 1, "\(String(describing: r)) \(stalled.asks.count)")
        e.poll()
        check("host: … one try at a time: a poll meanwhile asks nothing more", stalled.asks.count == 1)
        for k in stalled.asks { k.resume() }
        stalled.asks = []
        _ = hostRun { while e.leftTrying { await Task.yield() } }
        check("host: … closed once its copy answers, its entry gone", e.leftSafariWindows.isEmpty && !copy.isOpen(7914))
    }
    do {
        // A Safari window's ask given up because another item was picked (the session's "given up (no longer wanted)"):
        // superseded, the one shown before not shown again (its app's activation landed in the next switch and macOS
        // slid off Margin's Space, 2026-12-11); a copy with no link while it's still wanted fails as before, the one
        // before shown again.
        for picked in [true, false] {
            let (w, e, _) = world()
            var lines: [String] = []
            Diagnostics.echo = { lines.append($0) }
            defer { Diagnostics.echo = nil }
            _ = w.start("com.apple.Safari", policy: .regular, windows: 1)
            _ = open(e, textEdit)
            var wanted = true
            e.requestSafariWindow = { _ in
                if picked { wanted = false }
                return nil
            }
            let r = hostRun { await e.open(app: .safariWindow("Work"), in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace, wanted: { wanted }) }
            let again = lines.contains { $0.contains("shown again after") }
            if picked {
                check("host: a Safari window's ask given up (another item picked): superseded, the one before not shown again", { if case .failed(.superseded, _)? = r { return true }; return false }() && !again && e.shown == nil,
                      "\(String(describing: r)) \(String(describing: e.shown)) \(lines.filter { $0.contains("again") })")
            } else {
                check("host: … still wanted with no link: fails at its window, the one before shown again", { if case .failed(.window, _)? = r { return true }; return false }() && again && e.shown == textEdit.id,
                      "\(String(describing: r)) \(String(describing: e.shown))")
            }
        }
    }
    do {
        // An operation that never ends (a copy that never answers its window's ask) holds Margin's quit
        // `quitHeldWait` at most: then everything is given back without it (2026-11-26: the quit never started, Margin
        // was force quit after 17 s).
        let (w, e, _) = world()
        var lines: [String] = []
        Diagnostics.echo = { lines.append($0) }
        defer { Diagnostics.echo = nil }
        _ = w.start("com.apple.Safari", policy: .regular, windows: 1)
        _ = open(e, textEdit)
        final class Stalled { var asks: [CheckedContinuation<Void, Never>] = [] }
        let stalled = Stalled()
        e.requestSafariWindow = { _ in
            await withCheckedContinuation { stalled.asks.append($0) }
            return nil
        }
        let held = Task { await e.open(app: .safariWindow("Work"), in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
        _ = hostRun { while stalled.asks.isEmpty { await Task.yield() } }
        check("host: an open whose copy never answers: under way, named", e.busy && stalled.asks.count == 1 && (e.underWayLine ?? "").hasPrefix("open("), "\(String(describing: e.underWayLine))")
        let t0 = w.clock
        let quit = hostRun { await e.quitAll(); return true }
        check("host: … Margin's quit isn't held by it longer than quitHeldWait: everything given back", quit == true && w.clock - t0 >= e.options.quitHeldWait
              && w.clock - t0 < e.options.quitHeldWait + 1 && w.running(bundleId: "com.apple.TextEdit").isEmpty && clean(w), "\(w.clock - t0)")
        check("host: … the log says what it waited for, and that it went on without it", lines.contains { $0.contains("host: quit: 1 host to give back (open(") && $0.contains("waited for, 8 s at most") }
              && lines.contains { $0.contains("quitAll(): the operation before it (open(") && $0.contains("not over within 8 s: gone on without it") }
              && lines.contains { $0.contains("host: quit: everything given back") }, "\(lines.filter { $0.contains("quit") })")
        for k in stalled.asks { k.resume() }
        _ = hostRun { await held.value }
        check("host: … the held open, answered after the quit, shows nothing", e.shown == nil && !e.busy, "\(String(describing: e.shown))")
    }
    do {
        // Margin crashed while Margin's Safari window was shown: the next launch has it made normal and closed by its copy.
        let (w, e, markerURL) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, .safariWindow("Work"))
        let mine = copy.windowOf[7914] ?? 0
        w.onAppQuit = nil
        let next = HostEngine(system: w, marker: markerURL, pid: 2)
        let later = FakeSafariCopy(w) { safariPid }
        later.windowOf = copy.windowOf
        later.closes = false // its copy not linked yet at launch
        later.closesOnlyNormal = true
        later.wire(next)
        hostRun { await next.recover() }
        check("recovery: Margin's Safari window kept to close (its copy not linked yet), in the marker", next.leftSafariWindows.map(\.safariWindow) == [7914] && w.apps[safariPid] != nil
              && HostMarker.read(markerURL)?.leftSafariWindows?.first?.number == mine, "\(next.leftSafariWindows)")
        later.closes = true
        next.poll()
        _ = hostRun { await next.recover() } // (the next operation, after the poll's try)
        check("recovery: made normal and closed by its copy once it links, the marker gone, Safari left running", w.wins[mine] == nil && next.leftSafariWindows.isEmpty && !FileManager.default.fileExists(atPath: markerURL.path)
              && w.apps[safariPid] != nil && later.closedAs.last == "normal", "\(next.leftSafariWindows) \(later.closedAs)")
    }
    do {
        // Safari restarted since (its pid used again): a window of that number is never closed for Margin's.
        let (w, _, markerURL) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        var m = HostMarker(pid: 1, marginSpace: nil)
        m.leftSafariWindows = [HostMarker.SafariWindow(safariWindow: 3, profile: nil, pid: safariPid, appLaunchedAt: 5, number: w.apps[safariPid]!.windows[0])]
        _ = m.write(markerURL)
        let next = HostEngine(system: w, marker: markerURL, pid: 2)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(next)
        hostRun { await next.recover() }
        check("recovery: a Safari window of another Safari launch: forgotten, never closed", copy.closed.isEmpty && next.leftSafariWindows.isEmpty && !FileManager.default.fileExists(atPath: markerURL.path))
    }
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let r = open(e, .safariWindow(nil))
        check("host: Safari already open and no link to ask for a window: failed, Safari untouched", { if case .failed(.window, _)? = r { return true }; return false }() && w.apps[safariPid] != nil && !w.calls.contains { $0.hasPrefix("fullScreen") })
    }
    do {
        // Safari's member placed again (another page area): parked first and out of full screen through its copy there
        // (its exit unseen, no freeze for it), onto the Desktop, then full screen again by its copy.
        let (w, e, _) = world()
        e.options.earlyFullScreen = false // (the slow path's freeze for its entry)
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        let page2 = CGRect(x: 316, y: 41, width: 1188, height: 933)
        w.calls = []
        let freezes = w.freezes
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        check("host: Safari placed again: parked, out of full screen by its copy, to the Desktop, full screen by its copy, at the new page area",
              ok == true && w.bounds(window: mine) == page2 && copy.fullScreens == ["7914 on", "7914 off", "7914 on"] && (w.calls.firstIndex { $0.hasPrefix("move \(mine) ") } ?? 99) < at(w, "copy fullScreen 7914 false")
              && w.freezes == freezes + 1 && clean(w), "\(w.calls) \(copy.fullScreens)")
    }

    // ---- a placing again never loses the window (2026-11-17: the second one in a row did) ----
    do {
        // Safari's copy answers the ask out of full screen ("normal", 64 ms after it on the real Mac) while its window
        // is still the full-screen member it was: never taken as out on the copy's word. The window server shows it at
        // the frame it had, so the placing doesn't start: kept shown as it is, in Margin's Space, never closed or parked.
        let (w, e, _) = world()
        w.axCurrentOnly = true // (as the real Mac: Accessibility reads only the current Space's windows; parked, it doesn't read)
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        let safari = HostTarget.safariWindow(nil).id
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let said = watch(e)
        copy.exitWorks = false
        let page2 = CGRect(x: 316, y: 41, width: 1188, height: 933)
        w.calls = []
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        check("host: a placing whose exit Safari's copy answers but the window server doesn't show: never taken as out, the window kept shown as it was (a member of Margin's Space at the frame it had), said, not placed",
              ok == false && e.shown == safari && e.hosts[safari]?.phase == .shown && w.inMargin == [mine] && w.wins[mine]?.fullScreen == true && w.bounds(window: mine) == page
              && e.hosts[safari]?.placedPage == page && !w.calls.contains { $0.hasPrefix("copy close") } && copy.isOpen(7914) && said.above.last == .some(mine)
              && events.contains { if case .failed(safari, .exitFullScreen, _) = $0 { return true }; return false } && !events.contains(.unshown(safari)) && clean(w),
              "\(String(describing: ok)) shown \(String(describing: e.shown)) \(w.calls) \(events)")
        check("host: … never asked into full screen again while it hadn't left (the ask that was lost mid-exit)", copy.fullScreens.filter { $0 == "7914 on" }.count == 1, "\(copy.fullScreens)")
        // Its exit working again: the next change of the page area places it.
        copy.exitWorks = true
        let page3 = CGRect(x: 300, y: 41, width: 1204, height: 933)
        let again = hostRun { await e.pageRectChanged(placed(page3)) }
        check("host: … and placed at the next change of the page area, once its exit shows", again == true && e.shown == safari && w.bounds(window: mine) == page3 && w.inMargin == [mine] && clean(w), "\(String(describing: w.bounds(window: mine)))")
    }
    do {
        // A slow copy (Safari's extension late under load, 2026-12-10): its full-screen ask read 9 s late, past the 6 s
        // wait: the wait goes on while it's unanswered and the window is placed; Margin's screen held by its picture from
        // before the ask to after it, let go with Margin's Space current.
        let (w, e, _) = world()
        e.options.earlyFullScreen = false
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.answersAfter = 9
        e.screenCover = { on in w.calls.append("screenCover \(on)"); return true }
        let r = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        check("host: a Safari copy that reads its full-screen ask 9 s late: waited for past the 6 s, placed, never closed and opened again",
              r == .shown(HostTarget.safariWindow(nil).id, placed: true) && w.inMargin == [mine] && w.wins[mine]?.fullScreen == true && copy.fullScreens == ["7914 on"]
              && !w.calls.contains { $0.hasPrefix("copy close") }, "\(String(describing: r)) \(copy.fullScreens) \(w.calls.filter { $0.hasPrefix("copy") })")
        check("host: … Margin's screen held by its picture from before the ask until it's over, with Margin's Space current then",
              at(w, "screenCover true") >= 0 && at(w, "screenCover true") < at(w, "copy fullScreen 7914 true") && at(w, "copy fullScreen 7914 true") < at(w, "screenCover false")
              && w.calls.filter { $0.hasPrefix("screenCover") } == ["screenCover true", "screenCover false"] && w.current == FakeHostWorld.marginSpace, "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        // A copy that never answers its full-screen ask (not read within 30 s): given up then, said why.
        let (w, e, _) = world()
        e.options.earlyFullScreen = false
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.answersAfter = 45
        let r = open(e, .safariWindow(nil))
        check("host: a Safari copy that doesn't answer its full-screen ask within 30 s: the open given up then, said why",
              r == .failed(.fullScreen, "its copy didn't answer its full-screen ask within 30 s")
              && w.clock >= 30 && w.clock < 45 && !copy.fullScreens.contains("7914 on"), "\(String(describing: r)) at \(w.clock)")
        hostRun { await e.quitAll() }
    }
    do {
        // The copy busy with another call for the window as the exit is asked (its last ask still pending): asked again.
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        copy.busyAsks = 2
        let page2 = CGRect(x: 316, y: 41, width: 1188, height: 933)
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        check("host: a placing while Safari's copy is busy with another call for the window: its exit asked again until it's taken, then placed",
              ok == true && w.bounds(window: mine) == page2 && copy.fullScreens.filter { $0 == "7914 off" }.count == 3 && w.inMargin == [mine] && clean(w), "\(copy.fullScreens)")
    }
    do {
        // Out of full screen, and the ask back in not done (Safari still changing): its app brought in front before
        // it's asked once more (macOS ignores a full-screen ask for an app that isn't active), then placed.
        let (w, e, _) = world()
        e.options.earlyFullScreen = false
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        copy.ignoresEntries = 1
        w.calls = []
        let page2 = CGRect(x: 316, y: 41, width: 1188, height: 933)
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        let asks = w.calls.indices.filter { w.calls[$0] == "copy fullScreen 7914 true" }
        let front = w.calls.firstIndex(of: "activate \(safariPid) \(mine)") ?? -1
        check("host: a placing whose first ask into full screen isn't done: Safari brought in front, then asked once more, placed at the new page area",
              ok == true && asks.count == 2 && front > asks[0] && front < asks[1] && w.bounds(window: mine) == page2 && w.inMargin == [mine] && clean(w), "\(w.calls)")
    }

    // ---- the one shown found outside Margin's Space with Margin's window still in it: brought back, never unshown ----
    // (2026-11-17: 0.4-0.7 s after the first show of the Safari window made ready at launch, "parked, nothing shown":
    // the launcher again, a second click needed.)
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        let safari = HostTarget.safariWindow(nil).id
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let said = watch(e)
        func settle() { _ = hostRun { await e.activateShown(at: nil); return true }; _ = hostRun { await e.pageRectChanged(placed(page)) } } // (the poll's own step, then the next operation after it)
        // Something moved it to the Desktop, still full screen at its frame (its app finishing its own change late).
        w.wins[mine]?.spaces = [FakeHostWorld.desktop]
        e.poll()
        check("host: one read with the shown window out of Margin's Space: not yet (a read can miss mid-transition)", e.shown == safari && w.spaces(window: mine) == [FakeHostWorld.desktop])
        e.poll()
        settle()
        check("host: the shown window found on a Desktop (two reads), Margin's window still in its Space: moved back into Margin's Space as it is, still shown at the page area, never unshown or parked; Margin's window told its window again",
              e.shown == safari && e.hosts[safari]?.phase == .shown && w.inMargin == [mine] && w.spaces(window: mine) == [FakeHostWorld.marginSpace] && w.bounds(window: mine) == page && w.wins[mine]?.fullScreen == true
              && !events.contains(.unshown(safari)) && !events.contains(.parked(safari)) && said.above.last == .some(mine) && clean(w), "\(events) \(String(describing: w.spaces(window: mine)))")
        // In a full-screen Space of its own again (its app made one for it): back, and that Space gone from Mission Control.
        let space = w.nextId, tile = w.nextId + 1
        w.nextId += 2
        w.tiles[space] = [tile]
        w.owner[space] = safariPid
        w.wins[mine]?.spaces = [space]
        w.noteListing()
        e.poll()
        e.poll()
        settle()
        check("host: found in a full-screen Space of its own: moved back, that Space destroyed (Mission Control lists Margin's only), still shown",
              e.shown == safari && w.inMargin == [mine] && w.tiles[space] == nil && w.listsMarginOnly && !events.contains(.unshown(safari)), "\(w.tiles.keys.sorted()) \(events)")
        // Out of full screen on its own (a normal window on the Desktop): back, and placed again as a first open places it.
        w.wins[mine]?.fullScreen = false
        w.wins[mine]?.member = false
        w.wins[mine]?.memberFrame = nil
        w.wins[mine]?.spaces = [FakeHostWorld.desktop]
        let loadings = said.loading.count
        e.poll()
        e.poll()
        settle()
        check("host: found on a Desktop and no longer at the frame it was placed at (it left full screen by itself): brought back and placed again (full screen, the page area), behind the loader, still shown",
              e.shown == safari && w.inMargin == [mine] && w.wins[mine]?.fullScreen == true && w.bounds(window: mine) == page && said.loading.count >= loadings + 2 && said.loading.last == .some(nil)
              && !events.contains(.unshown(safari)) && clean(w), "\(String(describing: w.bounds(window: mine))) \(said.loading.dropFirst(loadings)) \(events)")
        // Taken out again and again: parked after the third time in a row, nothing shown (said), not a loop.
        for _ in 0..<4 where e.shown == safari {
            w.wins[mine]?.spaces = [FakeHostWorld.desktop]
            e.poll()
            e.poll()
            settle()
        }
        check("host: taken out of Margin's Space again and again: brought back at most 3 times in 30 s, then parked with nothing shown (said)",
              e.shown == nil && e.hosts[safari]?.phase == .parked && events.contains(.unshown(safari)) && w.wins[mine]?.priv != nil, "\(events.suffix(4))")
    }

    // ---- a hosted window is never left in no Space (2026-11-17, check10 on the real Mac: about a second after a
    // placing the window was at its frame, in no Space, on no screen: the page area an empty hole) ----
    do {
        // The early path: its own Space destroyed only once the move into Margin's Space has shown and held, never in
        // the same breath. (The stand-in drops a window whose Space is destroyed within 30 ms of its move out.)
        let (w, e, _) = world()
        w.staged = true
        w.dropWithin = 0.03
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let r = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit")
        let own = w.reserves.first?.space ?? 0
        let gap = (w.destroyedAt[own] ?? -1) - (w.movedOut[a]?.at ?? 0)
        hostRun { await w.sleep(1.0) }
        check("member: the early path: its own Space destroyed only once its move into Margin's Space had held (\(Int((gap * 1000).rounded())) ms after it, at least 50), never in the same breath",
              r == .shown(textEdit.id, placed: true) && gap >= 0.05 && w.movedOut[a]?.space == own, "\(gap) \(String(describing: r))")
        check("member: … a second later the window is still in Margin's Space, never dropped from it", w.drops == 0 && w.spaces(window: a) == [FakeHostWorld.marginSpace] && e.shown == textEdit.id && clean(w), "drops \(w.drops) \(String(describing: w.spaces(window: a)))")
        // A placing again, the same.
        let page2 = CGRect(x: 316, y: 41, width: 1188, height: 933)
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        hostRun { await w.sleep(1.0) }
        check("member: … and after a placing again", ok == true && w.drops == 0 && w.spaces(window: a) == [FakeHostWorld.marginSpace] && w.bounds(window: a) == page2 && !events.contains(.unshown(textEdit.id)), "drops \(w.drops)")
    }
    for early in [true, false] {
        // The destroy takes the window with it anyway, and it shows only after the first read said "in Margin's Space"
        // (as the real Mac's log: "in place" at +20 ms, in no Space later): found in none, put back. Revealed early (the
        // default since 2026-11-18 night): Margin's window told as soon as it's in Margin's Space at the page area, the
        // drop put back after, unseen; else told only once it has stayed there.
        let (w, e, _) = world()
        e.options.revealEarly = early
        w.staged = true
        w.dropNext = 1
        w.dropAfter = 0.05
        var atShown: (drops: Int, spaces: [UInt64]?)?
        e.hostedWindow = { n in if n != nil, atShown == nil { atShown = (w.drops, w.spaces(window: n ?? 0)) } }
        let r = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit")
        hostRun { await w.sleep(1.0) }
        check(early ? "member, revealed early: Margin's window told as soon as it's in Margin's Space at the page area; dropped by its own Space's destroy after that: put back, still shown"
                    : "member: dropped from every Space by its own Space's destroy just after the first read: not in place yet; put back into Margin's Space, and shown (Margin's window told) only once it has stayed there",
              r == .shown(textEdit.id, placed: true) && w.drops == 1 && atShown?.drops == (early ? 0 : 1) && atShown?.spaces == [FakeHostWorld.marginSpace] && w.spaces(window: a) == [FakeHostWorld.marginSpace]
              && w.wins[a]?.fullScreen == true && w.bounds(window: a) == page && w.freezes == 1 && w.reveals == 1 && clean(w), "\(String(describing: r)) drops \(w.drops) at shown \(String(describing: atShown))")
    }
    do {
        // Moved in, and back in its own Space before that's destroyed (whatever put it there): moved in again, its Space
        // destroyed only then; still the early path.
        let (w, e, _) = world()
        w.staged = true
        w.rehomeAfter = 0.02
        let r = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit")
        let own = w.reserves.first?.space ?? 0
        let moves = w.calls.filter { $0 == "move \(a) \(FakeHostWorld.marginSpace)" }.count
        check("member: the early path: back in its own Space before the destroy: moved in again, its Space destroyed only then, still early (one freeze), in Margin's Space alone",
              r == .shown(textEdit.id, placed: true) && w.rehomes == 1 && moves == 2 && at(w, "destroy \(own)") > w.calls.lastIndex(of: "move \(a) \(FakeHostWorld.marginSpace)") ?? 99
              && w.freezes == 1 && w.reveals == 1 && w.destroyedWithWindows == 0 && w.spaces(window: a) == [FakeHostWorld.marginSpace] && w.bounds(window: a) == page && clean(w),
              "\(String(describing: r)) rehomes \(w.rehomes) moves \(moves) freezes \(w.freezes) \(w.calls.suffix(8))")
    }
    for early in [true, false] {
        // The slow path (its window in a Space of its own first): the same after its destroy.
        let (w, e, _) = world()
        e.options.revealEarly = early
        w.dropNext = 1
        w.dropAfter = 0.05
        var atShown: (drops: Int, spaces: [UInt64]?)?
        e.hostedWindow = { n in if n != nil, atShown == nil { atShown = (w.drops, w.spaces(window: n ?? 0)) } }
        let r = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit")
        check(early ? "member, the slow path, revealed early: told once in Margin's Space at the page area; dropped by its own Space's destroy after: put back, still shown"
                    : "member: the slow path: dropped by its own Space's destroy: put back, shown only once it has stayed in Margin's Space",
              r == .shown(textEdit.id, placed: true) && w.drops == 1 && atShown?.drops == (early ? 0 : 1) && atShown?.spaces == [FakeHostWorld.marginSpace] && w.spaces(window: a) == [FakeHostWorld.marginSpace] && clean(w),
              "\(String(describing: r)) drops \(w.drops) at shown \(String(describing: atShown))")
    }
    do {
        // Dropped later still (after it was shown): the poll's first read of the shown window in no Space brings it back.
        let (w, e, _) = world()
        w.staged = true
        w.dropNext = 1
        w.dropAfter = 0.6
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let said = watch(e)
        _ = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit")
        hostRun { await w.sleep(0.7) }
        let dropped = w.spaces(window: a) == [] && w.drops == 1
        e.poll()
        _ = hostRun { await e.activateShown(at: nil); return true }
        _ = hostRun { await e.pageRectChanged(placed(page)) } // (the next operation, after the poll's own)
        check("member: the shown window in no Space at all: brought back at the poll's first read (never a read that missed), still shown, never unshown or parked, Margin's window told its window again",
              dropped && e.shown == textEdit.id && w.spaces(window: a) == [FakeHostWorld.marginSpace] && w.bounds(window: a) == page && !events.contains(.unshown(textEdit.id))
              && !events.contains(.parked(textEdit.id)) && said.above.last == .some(a) && clean(w), "dropped \(dropped) \(String(describing: w.spaces(window: a))) \(events)")
        // Read in none, and back in Margin's Space by the time the engine gets to it (an operation in between, or a move
        // that was landing): nothing done, never parked.
        let before = w.calls.count
        w.wins[a]?.spaces = []
        e.poll()
        w.wins[a]?.spaces = [FakeHostWorld.marginSpace]
        _ = hostRun { await e.activateShown(at: nil); return true }
        _ = hostRun { await e.pageRectChanged(placed(page)) }
        check("member: read in no Space, in Margin's Space again by the time the engine gets to it: left alone (no move, never parked or unshown)",
              e.shown == textEdit.id && !w.calls[before...].contains { $0.hasPrefix("move") } && !events.contains(.unshown(textEdit.id)) && !events.contains(.parked(textEdit.id)), "\(w.calls[before...])")
        // In another Space (not none): still two reads.
        w.wins[a]?.spaces = [FakeHostWorld.desktop]
        e.poll()
        _ = hostRun { await e.activateShown(at: nil); return true }
        check("member: in another Space (not none): still not at the first read", w.spaces(window: a) == [FakeHostWorld.desktop] && e.shown == textEdit.id)
        w.wins[a]?.spaces = [FakeHostWorld.marginSpace]
    }
    do {
        // A switch: the private Space the window comes out of isn't destroyed as it leaves it (the first show of the
        // browser made ready at launch, 2026-11-17: shown, then "parked, nothing shown" 0.7 s later), but later, by
        // the poll; at Margin's quit, only once the last move out of one has settled.
        let (w, e, _) = world()
        e.options.privateRetire = 1.0
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, textEdit)
        _ = open(e, notes)
        let a = window(w, "com.apple.TextEdit"), b = window(w, "com.apple.Notes")
        hostRun { await w.sleep(1.0) }
        w.dropWithin = 0.5 // (from here: a Space destroyed within half a second of a move out of it takes the window)
        let t0 = w.clock
        let back = open(e, textEdit)
        let took = w.clock - t0
        let privatesAfter = w.privates.count
        hostRun { await w.sleep(0.6) }
        e.poll()
        _ = hostRun { await e.activateShown(at: nil); return true }
        check("member: a switch: the private Space its window came out of kept for now (not destroyed as it left), the switch as fast as ever (\(Int((took * 1000).rounded())) ms on the stand-in's clock); the window still in Margin's Space after",
              back == .shown(textEdit.id, placed: true) && took < 0.1 && privatesAfter == 2 && w.drops == 0 && w.spaces(window: a) == [FakeHostWorld.marginSpace] && e.shown == textEdit.id
              && !events.contains(.unshown(textEdit.id)), "took \(took) privates \(privatesAfter) drops \(w.drops)")
        hostRun { await w.sleep(0.6) }
        e.poll()
        _ = hostRun { await e.activateShown(at: nil); return true }
        _ = hostRun { await e.pageRectChanged(placed(page)) }
        check("member: … destroyed a second later by the poll (only Notes' own left), nothing dropped", w.privates.count == 1 && w.privates.first == w.wins[b]?.priv && w.drops == 0, "\(w.privates)")
        // Quit right after a switch: every window given back, the private Spaces destroyed only once the moves have settled.
        _ = open(e, notes)
        hostRun { await e.quitAll() }
        check("member: Margin's quit right after a switch: nothing dropped from every Space on its way back, no private Space left", w.drops == 0 && w.privates.isEmpty && w.apps.isEmpty && clean(w), "drops \(w.drops) \(w.privates)")
    }

    // ---- macOS's own full-screen change runs to its end (the real Mac, 2026-11-17, check10e/f) ----
    do {
        // The stand-in itself, as the real Mac did 4 times of 4: a window moved into Margin's Space as soon as it has
        // the page frame (before macOS brought it into its own Space), that Space destroyed: in place for now, and when
        // macOS's change comes to its end the window is in no Space and nothing of Margin's Space is on screen.
        let w = FakeHostWorld()
        w.staged = true
        w.autoOnScreen = true
        let p = w.start("com.apple.TextEdit", policy: .accessory, windows: 1)
        let n = w.apps[p]?.windows.first ?? 0
        let space = w.nextId
        hostRun {
            _ = await w.setFullScreen(pid: p, window: n, true)
            await w.sleep(0.05)
            _ = w.reserve(SlotEdges(left: 276, right: 8, top: 8, bottom: 8), space: space)
            await w.sleep(0.1)
            _ = w.move(window: n, to: FakeHostWorld.marginSpace)
            await w.sleep(0.05)
            _ = w.destroyFullScreenSpace(space)
            await w.sleep(0.1)
        }
        let inPlace = w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.bounds(window: n) == page && w.onScreenWindows()?.contains { $0.number == n } == true
        hostRun { await w.sleep(0.5) }
        check("stand-in: a window moved in on its page frame alone, before macOS brought it into its own Space: in place at first, then in no Space, nothing of Margin's Space on screen though it reads as the current one",
              inPlace && w.movedBeforeDelivery == 1 && w.lateDrops == 1 && w.spaces(window: n) == [] && w.current == FakeHostWorld.marginSpace && w.onScreenWindows() == [], "\(inPlace) \(w.lateDrops) \(String(describing: w.spaces(window: n)))")
    }
    do {
        // macOS never switches to the new Space (its switch is what ends its change): moved in a quarter of a second
        // after it brought the window into its Space.
        let (w, e, _) = world()
        w.staged = true
        w.jumpOnFullScreen = false
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, textEdit)
        Diagnostics.echo = echo
        let a = window(w, "com.apple.TextEdit")
        let moved = (w.movedOut[a]?.at ?? 0) - (w.askedAt[a] ?? 0)
        check("early: no switch by macOS after its window is in its own Space: moved in 250 ms after that (\(Int((moved * 1000).rounded())) ms after the ask), said, still early",
              r == .shown(textEdit.id, placed: true) && moved >= 0.775 && moved < 0.8 && w.movedBeforeDelivery == 0 && w.lateDrops == 0 && lines.contains { $0.contains("full screen by the early path") && $0.contains("no switch by macOS") }
              && w.bounds(window: a) == page && clean(w), "\(moved) \(lines.filter { $0.contains("early") })")
    }
    do {
        // macOS never brings the window into its own Space within the early path's wait: nothing moved, the slow path
        // takes it from there.
        let (w, e, _) = world()
        w.staged = true
        w.stageMember = 1.8
        w.stageEnter = 1.9
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, textEdit)
        Diagnostics.echo = echo
        let a = window(w, "com.apple.TextEdit")
        check("early fallback: its window page-sized but not brought into its own Space by macOS within 1.5 s: never moved before it was, the slow path takes it from its own Space",
              r == .shown(textEdit.id, placed: true) && w.movedBeforeDelivery == 0 && w.lateDrops == 0 && w.bounds(window: a) == page && w.freezes == w.reveals
              && lines.contains { $0.contains("fell back") && $0.contains("didn't bring its window into its own Space") } && clean(w), "\(lines.filter { $0.contains("early") })")
    }
    do {
        // After the engine is done: macOS makes a Space current that wasn't listed before the ask (a late step of its own
        // change): undone at the poll's read for 3 s after the ask; a Space the person had, or a Desktop, never.
        let (w, e, _) = world()
        w.staged = true
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        _ = open(e, textEdit)
        hostRun { await w.sleep(0.5) }
        w.calls = []
        w.current = 4242
        e.poll()
        let undone = w.current == FakeHostWorld.marginSpace && w.calls == ["current \(FakeHostWorld.marginSpace)"]
        w.current = FakeHostWorld.desktop
        e.poll()
        let desktopLeft = w.current == FakeHostWorld.desktop
        w.current = FakeHostWorld.marginSpace
        hostRun { await w.sleep(3) }
        w.calls = []
        w.current = 4243
        e.poll()
        Diagnostics.echo = echo
        check("late: a Space made current by macOS within 3 s of the full-screen ask, once the engine was done: Margin's Space current again at the poll's read, said; a Desktop the person went to left alone; later than 3 s: not the engine's to undo",
              undone && desktopLeft && w.current == 4243 && w.calls.isEmpty && lines.filter { $0.contains("after a full-screen ask, once the engine was done") }.count == 1, "\(undone) \(desktopLeft) \(w.calls) \(lines.suffix(3))")
        w.current = FakeHostWorld.marginSpace
    }

    // ---- the poll looks at the window server's on-screen list too (2026-11-17: every Space read looked right from
    // inside Margin while neither the hosted window nor Margin's own was on screen) ----
    do {
        let (w, e, _) = world()
        w.staged = true
        w.autoOnScreen = true
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        _ = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit")
        func settle() { _ = hostRun { await e.activateShown(at: nil); return true }; _ = hostRun { await e.pageRectChanged(placed(page)) } }
        e.poll(); settle()
        let quiet = w.calls.count
        check("on screen: both windows on screen: nothing done, nothing said", !lines.contains { $0.contains("not on screen") || $0.contains("host: poll:") }, "\(lines.suffix(3))")
        // Nothing of Margin's Space on screen, the Spaces reads as they should be: the second read in a row acts.
        w.blank = true
        e.poll(); settle()
        let first = !w.calls[quiet...].contains { $0.hasPrefix("current") || $0.hasPrefix("move") }
        e.poll(); settle()
        check("on screen: neither window on screen though every Space read is right: left at the first read, at the second Margin's Space made current again and the window moved into it again: on screen, still shown, never parked",
              first && w.calls[quiet...].contains("current \(FakeHostWorld.marginSpace)") && w.calls[quiet...].contains("move \(a) \(FakeHostWorld.marginSpace)") && !w.calls[quiet...].contains { $0.hasPrefix("fullScreen") }
              && !w.blank && e.shown == textEdit.id && !events.contains(.unshown(textEdit.id)) && !events.contains(.parked(textEdit.id)), "\(first) \(w.calls[quiet...])")
        check("on screen: said with what the window server had: both windows, their Spaces, each display's current Space",
              lines.contains { $0.contains("shown, not on screen (Margin's window off screen, its window \(a) off screen and in [\(FakeHostWorld.marginSpace)]") && $0.contains("the displays' current Spaces \(FakeHostWorld.marginSpace) (not listed)") }
              && lines.contains { $0.contains("on screen again in") } && lines.contains { $0.contains("host: poll: \(textEdit.id): shown") && $0.contains("Margin's window off screen") }, "\(lines.filter { $0.contains("screen") })")
        // That doesn't bring it back: out of full screen and placed again (what did on the real Mac).
        w.blankUntilPlaced = true
        w.blank = true
        let mark = w.calls.count
        e.poll(); settle()
        e.poll(); settle()
        check("on screen: not back by that: out of full screen and placed again behind the loader, on screen then, still shown",
              w.calls[mark...].contains("fullScreen false \(a)") && w.calls[mark...].contains("fullScreen true \(a)") && !w.blank && w.onScreenWindows()?.contains { $0.number == a } == true
              && e.shown == textEdit.id && w.bounds(window: a) == page && !events.contains(.unshown(textEdit.id)) && clean(w), "\(w.calls[mark...])")
        w.blankUntilPlaced = false
        // Not the engine's business: the screen locked or asleep, the person on another Space, its app hidden.
        hostRun { await w.sleep(4) }
        let before = w.calls.count
        w.blank = true
        w.away = true
        e.poll(); settle(); e.poll(); settle()
        w.away = false
        w.current = FakeHostWorld.desktop
        e.poll(); settle(); e.poll(); settle()
        w.current = FakeHostWorld.marginSpace
        w.blank = false
        w.hidden.insert(pid(w, "com.apple.TextEdit"))
        e.poll(); settle(); e.poll(); settle()
        w.hidden = []
        check("on screen: the screen locked or asleep, the person on another Space, the hosted app hidden: never acted on", !w.calls[before...].contains { $0.hasPrefix("current") || $0.hasPrefix("move") || $0.hasPrefix("fullScreen") }, "\(w.calls[before...])")
        // Its window alone missing long after its show (minimized by its app or the person): said, left alone.
        w.minimized = [a]
        e.poll(); settle(); e.poll(); settle(); e.poll(); settle()
        check("on screen: the hosted window alone off screen long after its show (its app's doing: minimized): said by the poll, left alone",
              !w.calls[before...].contains { $0.hasPrefix("current") || $0.hasPrefix("move") || $0.hasPrefix("fullScreen") } && e.shown == textEdit.id
              && lines.contains { $0.contains("host: poll: \(textEdit.id): shown") && $0.contains("Margin's window on screen, its window off screen") }, "\(w.calls[before...]) \(lines.suffix(2))")
        w.minimized = []
        e.poll(); settle()
        check("on screen: back: said once", lines.filter { $0.contains("as it should be again") }.count >= 1)
        // Right after a show, the hosted window alone missing (in Margin's Space, the current one, Margin's window on
        // screen): at the second read, never the first; no Space made current, nothing moved by the look; placed again,
        // 3 times at most in 30 s, then left as it is (said once).
        let moved = placed(CGRect(x: 316, y: 41, width: 1188, height: 933))
        func barrier() { _ = hostRun { await e.pageRectChanged(moved) } } // (the page area as it is: nothing placed, the poll's work waited for)
        barrier()
        w.minimized = [a]
        let again = w.calls.count, saidBefore = lines.count
        e.poll(); barrier()
        let notFirst = !w.calls[again...].contains { $0.hasPrefix("fullScreen") || $0.hasPrefix("current") || $0.hasPrefix("move") }
        for _ in 0..<14 { e.poll(); barrier() }
        let placings = w.calls[again...].filter { $0 == "fullScreen true \(a)" }.count
        let after = lines[saidBefore...]
        Diagnostics.echo = echo
        check("on screen: right after a show, the hosted window alone missing in Margin's Space (the current one): not at the first read; no Space made current, nothing moved by the look; placed again 1 to 3 times in 30 s, then left as it is (said once), still hosted",
              notFirst && placings >= 1 && placings <= 3 && !after.contains { $0.contains("Margin's Space made current again") || $0.contains("moved into it again") }
              && after.filter { $0.contains("no Space made current, nothing moved") }.count == placings && after.filter { $0.contains("left as it is") }.count == 1
              && e.hosts[textEdit.id] != nil, "\(notFirst) \(placings) \(after.filter { $0.contains("not on screen") })")
        w.minimized = []
    }

    // ---- another window in Margin's Space: let in front only when it's the shown app's, there at rest, twice ----
    do {
        let (w, e, _) = world()
        var others: [Int?] = []
        e.others = { others.append($0) }
        var reads: [HostEngine.FrontRead] = []
        e.front = { reads.append($0) }
        // (What's on screen as the app opens: a window its app made beside its full-screen one, reaching over Margin's frame.)
        w.onScreen = []
        _ = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit"), editPid = pid(w, "com.apple.TextEdit")
        w.clock += e.options.lateWatch // (past the opening's late watch: a Space change below is the stand-in's alone, never undone by it)
        let margin = ServerWindow(number: FakeHostWorld.marginWindow, pid: 1, layer: 1, bounds: FakeHostWorld.display)
        let hostedNow = ServerWindow(number: a, pid: editPid, bounds: page)
        func polls(_ n: Int) { for _ in 0..<n { w.clock += 0.25; e.poll() } }
        func list(_ extra: [ServerWindow]) { w.onScreen = [margin] + extra + [hostedNow]; for x in extra { w.serverSpaces[x.number] = w.serverSpaces[x.number] ?? [FakeHostWorld.marginSpace] } }
        let toolbar = ServerWindow(number: 900, pid: editPid, bounds: CGRect(x: 276, y: -11, width: 1228, height: 90))
        list([toolbar])
        polls(3)
        check("host: a window of a hosted app that came during its opening (first seen right after it): never let in front of Margin's window", others.isEmpty, "\(others)")
        let settings = ServerWindow(number: 901, pid: editPid, bounds: CGRect(x: 300, y: 20, width: 600, height: 400)) // (reaching above the page area, never over the sidebar: one over it is never let in front)
        list([settings, toolbar])
        polls(1)
        check("host: the shown app's window the person opened (its Settings), seen at one poll: not let in front yet (a Space change's picture lasts one read)", others.isEmpty, "\(others)")
        polls(1)
        check("host: ...seen again at the next poll, 250 ms later, in Margin's Space alone by its own Space read: let in front", others == [901], "\(others)")
        polls(1)
        check("host: … said once while it's there", others == [901])
        // A Space change under way while it's there (the display's current Space another one by the read after the
        // list): nothing said, kept; at rest again: still kept, never let go and taken again.
        w.onScreenRead = { w.current = 777 }
        polls(1)
        w.onScreenRead = nil
        w.current = FakeHostWorld.marginSpace
        polls(1)
        check("host: a Space change under way while it's let in front: nothing said, and at rest again still let in front (no flap)", others == [901], "\(others)")
        let inside = ServerWindow(number: 902, pid: editPid, bounds: CGRect(x: 500, y: 300, width: 500, height: 300))
        list([inside, toolbar])
        polls(1)
        check("host: gone: Margin's window in front again; a window wholly inside the page area needs nothing (it shows through the hole, its clicks its own)", others == [901, nil], "\(others)")
        let panel = ServerWindow(number: 903, pid: editPid, layer: 3, bounds: CGRect(x: 300, y: 20, width: 600, height: 400))
        let tiny = ServerWindow(number: 904, pid: editPid, bounds: CGRect(x: 300, y: 20, width: 60, height: 40))
        let unseen = ServerWindow(number: 905, pid: editPid, bounds: CGRect(x: 300, y: 20, width: 600, height: 400), alpha: 0)
        let own = ServerWindow(number: 906, pid: 1, bounds: CGRect(x: 300, y: 20, width: 600, height: 400))
        list([panel, tiny, unseen, own])
        polls(3)
        check("host: never for a panel above normal windows (it's above Margin's already), a tiny or see-through window, or one of Margin's own", others == [901, nil], "\(others)")
        // (2026-11-17, his log: his own Claude app's and Arc's full-screen windows, each in its own Space, in the
        // on-screen list as he swiped, the display still saying Margin's Space.)
        let swipedTo = ServerWindow(number: 12315, pid: 4321, bounds: FakeHostWorld.display)
        w.serverSpaces[12315] = [555]
        list([swipedTo])
        polls(4)
        check("host: a Space swipe: another app's full-screen window (not hosted, in its own Space by its Space read) in the on-screen list while the current Space reads Margin's: never let in front", others == [901, nil], "\(others)")
        let stranger = ServerWindow(number: 907, pid: 4321, bounds: CGRect(x: 60, y: 100, width: 700, height: 500))
        list([stranger])
        polls(4)
        check("host: an app Margin doesn't host, its window in Margin's Space by every read, poll after poll: never let in front (such an app can't put a normal window in another app's full-screen Space)", others == [901, nil], "\(others)")
        let elsewhere = ServerWindow(number: 909, pid: editPid, bounds: CGRect(x: 300, y: 20, width: 600, height: 400))
        w.serverSpaces[909] = [FakeHostWorld.marginSpace, 555]
        list([elsewhere])
        polls(4)
        check("host: the shown app's window in another Space too by its own Space read: never let in front", others == [901, nil], "\(others)")
        let late = ServerWindow(number: 910, pid: editPid, bounds: CGRect(x: 300, y: 20, width: 600, height: 400))
        list([late])
        w.onScreenRead = { w.current = 777 }
        for _ in 0..<4 { polls(1); w.current = FakeHostWorld.marginSpace }
        w.onScreenRead = nil
        check("host: the shown app's window in Margin's Space, but the display's current Space another one right after each list read (a Space change): never let in front", others == [901, nil], "\(others)")
        polls(2)
        check("host: ...and at rest, at two polls: let in front", others == [901, nil, 910], "\(others)")
        list([])
        polls(1)
        check("host: ...gone: in front again", others == [901, nil, 910, nil], "\(others)")
        // The poll's front read: at rest only, what the list has of Margin's window and the one shown.
        let atRest = reads.last
        w.onScreen = [hostedNow, margin]
        polls(1)
        let wrong = reads.last, count = reads.count
        w.onScreen = [margin, hostedNow]
        w.onScreenRead = { w.current = 777 }
        polls(1)
        w.onScreenRead = nil
        w.current = FakeHostWorld.marginSpace
        w.onScreen = [hostedNow]
        polls(1)
        check("host: the poll's front read at rest: Margin's window's layer and whether it's above the one shown, by the on-screen order; none during a Space change or without Margin's window in the list",
              atRest == HostEngine.FrontRead(hosted: a, marginLayer: 1, marginAbove: true) && wrong == HostEngine.FrontRead(hosted: a, marginLayer: 1, marginAbove: false) && reads.count == count,
              "\(String(describing: atRest)) \(String(describing: wrong)) \(reads.count - count)")
        // A second app shown, the first parked: a window the parked one makes now isn't the person's doing.
        _ = open(e, notes)
        let b = window(w, "com.apple.Notes"), notesPid = pid(w, "com.apple.Notes")
        let notesNow = ServerWindow(number: b, pid: notesPid, bounds: page)
        w.onScreen = [margin, notesNow]
        polls(1)
        let parkedOne = ServerWindow(number: 908, pid: editPid, bounds: CGRect(x: 300, y: 20, width: 600, height: 400))
        w.serverSpaces[908] = [FakeHostWorld.marginSpace]
        w.onScreen = [margin, parkedOne, notesNow]
        polls(4)
        check("host: a window of a hosted app that isn't the one shown (parked: out of sight, the person can't have opened it): never let in front", others == [901, nil, 910, nil], "\(others)")
        w.onScreen = [margin, notesNow]
        w.current = FakeHostWorld.desktop
        polls(2)
        check("host: Margin's Space not the current one: nothing to let in front, nothing said", others == [901, nil, 910, nil], "\(others)")
    }

    // ---- Margin's window leaving full screen: the one shown parked at once, back when Margin's back ----
    do {
        let (w, e, _) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit")
        hostRun { await e.parkShown(why: "Margin's window left full screen") }
        check("host: Margin's window leaving full screen: the one shown parked as it is (still full screen), nothing shown, said",
              e.shown == nil && e.hosts[textEdit.id]?.phase == .parked && w.wins[a]?.priv != nil && w.wins[a]?.fullScreen == true && events.last == .unshown(textEdit.id) && clean(w), "\(events)")
        let t0 = w.clock
        let back = open(e, textEdit)
        check("host: Margin in full screen again and the item shown: an instant switch back", back == .shown(textEdit.id, placed: true) && w.inMargin == [a] && w.clock - t0 < 0.1, "\(String(describing: back))")

        // macOS took Margin's window out of full screen first (no word of it before): the poll finds it out of its Space.
        w.marginLeavesFullScreen()
        e.poll()
        check("host: one read with Margin's window out of its Space: not yet (a read can miss mid-transition)", e.shown == textEdit.id)
        e.poll()
        _ = hostRun { await e.pageRectChanged(placed(page)) } // (the next operation, after the poll's)
        check("host: found so twice: parked at once (still full screen), Margin's old Space with no window of Margin's destroyed, nothing shown",
              e.shown == nil && e.hosts[textEdit.id]?.phase == .parked && w.wins[a]?.priv != nil && w.tiles[FakeHostWorld.marginSpace] == nil && w.destroyedWithWindows == 0 && events.last == .unshown(textEdit.id), "\(w.tiles) \(events.suffix(3))")
        w.marginEntersFullScreen()
        let again = open(e, textEdit)
        check("host: Margin back in full screen: shown again in its Space, instantly", again == .shown(textEdit.id, placed: true) && w.inMargin == [a] && clean(w))

        // A parked window macOS (or its app) put on a Desktop: parked again.
        _ = open(e, notes)
        w.wins[a]?.priv = nil
        w.wins[a]?.spaces = [FakeHostWorld.desktop]
        e.poll(); e.poll()
        _ = hostRun { await e.pageRectChanged(placed(page)) }
        check("host: a parked window found on a Desktop: parked again, out of sight", w.wins[a]?.priv != nil && w.spaces(window: a) == [] && e.hosts[textEdit.id]?.phase == .parked)
        hostRun { await e.quitAll() }
        check("host: … and quit as any", w.apps.isEmpty && clean(w))
    }

    // ---- quit: a parked Safari window made a normal one before its copy closes it ----
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        copy.closesOnlyNormal = true
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        _ = open(e, textEdit) // Safari's window parked
        check("host: (Safari's window parked, still full screen)", w.wins[mine]?.priv != nil && w.wins[mine]?.fullScreen == true && e.hosts[HostTarget.safariWindow(nil).id]?.phase == .parked)
        hostRun { await e.quitAll() }
        check("host: quit: a parked Safari window out of full screen by its copy in its private Space, closed there as a normal window, never on the Desktop", copy.closedAs == ["normal, parked"] && w.wins[mine] == nil
              && e.leftSafariWindows.isEmpty && w.privates.isEmpty && clean(w) && at(w, "move \(mine) \(FakeHostWorld.desktop)") == -1, "\(copy.closedAs) \(e.leftSafariWindows) \(w.calls)")
        check("host: quit: Safari (not Margin's) left running, the app Margin started quit", w.apps[safariPid] != nil && w.running(bundleId: "com.apple.TextEdit").isEmpty)
    }
    do {
        // Margin's quit, Safari the person's, its copy not closing the window (stalled): on the Desktop, theirs, closed
        // later by its copy (as before: their Safari isn't quit, so nothing takes it away).
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        _ = open(e, textEdit)
        copy.closes = false
        hostRun { await e.quitAll() }
        check("host: quit: the person's Safari, its window not closed by its copy: on the Desktop, kept to close later", w.spaces(window: mine) == [FakeHostWorld.desktop] && e.leftSafariWindows.count == 1
              && w.apps[safariPid] != nil && w.privates.isEmpty && clean(w), "\(mine) \(String(describing: w.wins[mine])) \(w.privates) \(w.destroyedWithWindows) \(e.leftSafariWindows) lists:\(w.listsMarginOnly)")
    }
    // ---- quit: a Safari Margin started whose copy doesn't close its window: left out of sight for its quit ----
    do {
        let (w, e, _) = world()
        var lines: [String] = []
        Diagnostics.echo = { lines.append($0) }
        defer { Diagnostics.echo = nil }
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        w.launchWindows = 0 // (Safari starts with no window of its own: only Margin's is parked)
        _ = open(e, .safariWindow("Work"))
        let started = pid(w, "com.apple.Safari")
        let mine = copy.windowOf[7914] ?? 0
        _ = open(e, textEdit) // (Safari's window parked, full screen)
        copy.closes = false // (its copy stalled)
        w.quitsAfter["com.apple.Safari"] = 1.0 // (Safari's exit takes a second once asked)
        w.calls = []
        let t0 = w.clock
        hostRun { await e.quitAll() }
        check("host: quit: a Safari Margin started, its copy not closing its window: left parked, never on the Desktop, its exit waited for, taking the window with it",
              w.apps[started] == nil && w.wins[mine] == nil && at(w, "move \(mine) \(FakeHostWorld.desktop)") == -1 && w.privates.isEmpty && clean(w)
              && w.clock - t0 >= 1.0 && w.clock - t0 < 2.0 && lines.contains { $0.contains("left out of sight for its Safari's quit") }, "\(w.clock - t0) \(w.calls)")
        check("host: … out of full screen by its copy where it's parked (closed later only if its Safari ran on)", copy.fullScreens.last == "7914 off" && copy.closed.first == 7914, "\(copy.fullScreens) \(copy.closed)")
    }
    do {
        // …that Safari not quitting (asking something): its window on the Desktop `quitWait` after its ask, the person's.
        let (w, e, _) = world()
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        w.launchWindows = 0 // (Safari starts with no window of its own: only Margin's is parked)
        _ = open(e, .safariWindow("Work"))
        let started = pid(w, "com.apple.Safari")
        let mine = copy.windowOf[7914] ?? 0
        _ = open(e, textEdit)
        copy.closes = false
        w.apps[started]?.refusesQuit = true
        let t0 = w.clock
        hostRun { await e.quitAll() }
        check("host: quit: … a Safari that doesn't quit: its window on the Desktop after quitWait, never dropped with its private Space",
              w.apps[started] != nil && w.spaces(window: mine) == [FakeHostWorld.desktop] && w.privates.isEmpty && clean(w)
              && w.clock - t0 >= e.options.quitWait && w.clock - t0 < e.options.quitWait + 1, "\(w.clock - t0) \(String(describing: w.wins[mine]))")
    }
    do {
        // …its copy closing it: no wait at all (the quit as quick as before).
        let (w, e, _) = world()
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        w.launchWindows = 0 // (Safari starts with no window of its own: only Margin's is parked)
        _ = open(e, .safariWindow("Work"))
        let mine = copy.windowOf[7914] ?? 0
        _ = open(e, textEdit)
        w.quitsAfter["com.apple.Safari"] = 1.0
        let t0 = w.clock
        hostRun { await e.quitAll() }
        check("host: quit: a Safari Margin started, its window closed by its copy where it's parked: its exit not waited for",
              w.wins[mine] == nil && copy.closedAs == ["normal, parked"] && w.clock - t0 < 1.0 && w.privates.isEmpty && clean(w), "\(w.clock - t0) \(copy.closedAs)")
    }

    // ---- Mission Control over a whole session: Margin's Space only, but for a moment at each first open or placing ----
    do {
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        w.theirSpaces = [55] // (a full-screen app of the person's own)
        w.tiles[55] = [56]
        w.owner[55] = safariPid
        var slow = 0
        var checks: [Bool] = []
        func after(_ ok: Bool) { checks.append(ok && w.listsMarginOnly) }
        after(open(e, textEdit) == .shown(textEdit.id, placed: true)); slow += 1
        after(open(e, notes) == .shown(notes.id, placed: true)); slow += 1
        after(open(e, .safariWindow(nil)) == .shown(HostTarget.safariWindow(nil).id, placed: true)); slow += 1
        for id in [textEdit.id, notes.id, HostTarget.safariWindow(nil).id, textEdit.id] { after(hostRun { await e.show(id) } == .shown(id, placed: true)) }
        after(hostRun { await e.pageRectChanged(placed(CGRect(x: 300, y: 41, width: 1204, height: 933))) } == true); slow += 1
        after(hostRun { await e.show(notes.id) } == .shown(notes.id, placed: true)); slow += 1 // (placed again: lazily)
        hostRun { await e.close(notes.id) }
        after(true)
        hostRun { await e.quitAll() }
        after(true)
        check("host: Mission Control after every operation: Margin's Space (and the person's own) only", checks.allSatisfy { $0 } && w.tiles[55] != nil, "\(checks)")
        check("host: … a hosted window's own Space listed only during a first open or a placing again, each under 2 s (stand-in's clock)", w.episodes.count == slow && w.episodes.allSatisfy { $0 < 2 }, "\(w.episodes) \(slow)")
    }

    windowModeTests(world: world)
    refusedFullScreenTests(world: world)
    session1405Tests(world: world)

    // ---- one at a time ----
    do {
        let (w, e, _) = world()
        let both = hostRun { () async -> [HostResult] in
            let at = HostPlacement(page: page, area: FakeHostWorld.display)
            async let one = e.open(app: textEdit, in: at, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
            async let two = e.open(app: notes, in: at, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
            return await [one, two]
        }
        check("host: two opens at once run one after the other: both shown in turn, one in Margin's Space", both?.allSatisfy { if case .shown = $0 { return true }; return false } == true && w.inMargin.count == 1 && clean(w), "\(String(describing: both))")
    }
}

// Window mode (apps that can't go full screen) and apps the person opened (2026-11-15): the stand-in's FaceTime,
// Calculator and Phone windows can't go full screen (as with no Dock icon on the real Mac); Calculator is a fixed
// 230×408; every Accessibility frame set is in `calls` ("frame <window> …"), and each app's saved frame (`saved`, what
// AppKit writes as a window moves and at quit) and its frame as it was asked to quit (`frameAtQuit`) are kept.
func windowModeTests(world: () -> (FakeHostWorld, HostEngine, URL)) {
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let original = FakeHostWorld.defaultFrame
    let faceTime = HostTarget.app("com.apple.FaceTime"), calculator = HostTarget.app("com.apple.calculator"), phone = HostTarget.app("com.apple.mobilephone")
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    func tiled(_ rect: CGRect = page) -> HostPlacement { HostPlacement(page: rect, area: FakeHostWorld.display) }
    func windowed(_ rect: CGRect = page) -> HostPlacement { HostPlacement(page: rect, area: FakeHostWorld.display) }
    func open(_ e: HostEngine, _ t: HostTarget) -> HostResult? {
        hostRun { await e.open(app: t, in: tiled(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func clean(_ w: FakeHostWorld) -> Bool { w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && w.dropped == 0 && w.destroyedWithWindows == 0 && !w.frozen }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func pid(_ w: FakeHostWorld, _ bundle: String) -> pid_t { w.running(bundleId: bundle).first?.pid ?? 0 }
    func at(_ w: FakeHostWorld, _ call: String) -> Int { w.calls.firstIndex(of: call) ?? -1 }
    func last(_ w: FakeHostWorld, _ prefix: String) -> Int { w.calls.lastIndex { $0.hasPrefix(prefix) } ?? -1 }
    func frameCall(_ n: Int, _ r: CGRect, moved: Bool = false) -> String { "frame \(n) \(Int(r.minX)),\(Int(r.minY)) \(Int(r.width))×\(Int(r.height))\(moved ? " (moved)" : "")" }
    // The engine as the shell wires it: Margin's window kept below the window shown.
    final class Hooks { var above: [Int?] = [] }
    func wired(_ e: HostEngine) -> Hooks {
        let h = Hooks()
        e.hostedWindow = { h.above.append($0) }
        return h
    }

    // ---- an app whose window goes full screen only with its Dock icon (AppKit's implicit rule; docked.rs) ----
    do {
        let (w, e, marker) = world()
        w.dockFullScreen = ["com.apple.Notes"]
        w.appVersions["com.apple.Notes"] = "4.12 (2700)"
        // (As Reminders on the real Mac, 2026-11-28: its window opens in Margin's Space, the current one, and macOS takes
        // its full-screen ask only on a Desktop.)
        w.launchInCurrent = true
        w.desktopOnlyFullScreen = ["com.apple.Notes"]
        var notes1: [HostEvent] = []
        e.onEvent = { notes1.append($0) }
        let r = open(e, notes)
        let p = pid(w, "com.apple.Notes"), n = window(w, "com.apple.Notes")
        check("dock for full screen: started with no Dock icon, its window refused full screen, given its Dock icon in place (the same process), shown full screen",
              r == .shown(notes.id, placed: true) && e.mode(of: notes.id) == .fullScreen && w.apps[p]?.policy == .regular
              && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 1 && at(w, "launch com.apple.Notes") < at(w, "dock com.apple.Notes")
              && at(w, "dock com.apple.Notes") < (w.calls.firstIndex { $0.hasPrefix("fullScreen true") } ?? -1) && clean(w), "\(String(describing: r)) \(w.calls)")
        let toDesk = w.calls.firstIndex(of: "move \(n) \(FakeHostWorld.desktop)") ?? -1
        check("dock for full screen: asked once, from its Desktop (never the refused ask's slow path)", w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1, "\(w.calls)")
        check("dock for full screen: its window moved onto its Desktop after its Dock icon, before the full-screen ask (an ask from Margin's Space isn't taken)",
              at(w, "dock com.apple.Notes") < toDesk && toDesk < (w.calls.firstIndex { $0.hasPrefix("fullScreen true") } ?? -1), "\(w.calls)")
        check("dock for full screen: its app's arguments kept (its title strip, automatic termination)", w.lastArguments == ["-NSMenuEnableMenuBarAgent", "NO", "-NSDisableAutomaticTermination", "YES"], "\(w.lastArguments)")
        let docked = marker.deletingLastPathComponent().appendingPathComponent("docked.json")
        let saved = (try? Data(contentsOf: docked)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: [String: Any]] }
        check("dock for full screen: remembered for its version (docked.json)", saved?["com.apple.Notes"]?["version"] as? String == "4.12 (2700)" && saved?["com.apple.Notes"]?["needs"] as? Bool == true, "\(String(describing: saved))")
        hostRun { await e.close(notes.id) }
        // Its next start: with its Dock icon from the start, full screen with no switch in place.
        w.calls.removeAll()
        let again = open(e, notes)
        let p2 = pid(w, "com.apple.Notes")
        check("dock for full screen: its next start is with its Dock icon, full screen at once",
              again == .shown(notes.id, placed: true) && e.mode(of: notes.id) == .fullScreen && w.apps[p2]?.policy == .regular && p2 != p
              && !w.calls.contains("launch com.apple.Notes") && w.calls.filter { $0 == "dock com.apple.Notes" }.count == 1, "\(String(describing: again)) \(w.calls)")
        hostRun { await e.close(notes.id) }
        // Another version: learnt again (started with no Dock icon).
        w.appVersions["com.apple.Notes"] = "4.13 (2750)"
        w.calls.removeAll()
        _ = open(e, notes)
        check("dock for full screen: another version learnt again (started with no Dock icon, given it in place)", w.calls.contains("launch com.apple.Notes") && w.calls.contains("dock com.apple.Notes") && e.mode(of: notes.id) == .fullScreen, "\(w.calls)")
        hostRun { await e.close(notes.id) }
    }
    // Some apps choose full-screen capability only at launch. Simulate LaunchServices
    // refining the date and the single-window query missing a hidden window.
    do {
        let (w, e, marker) = world()
        w.dockFullScreen = ["com.apple.Notes"]
        w.coldDockOnly = w.dockFullScreen
        w.appVersions["com.apple.Notes"] = "4.12 (2700)"
        w.fail.insert("windowOwner")
        w.onClock = {
            guard let p = w.apps.values.first(where: { $0.policy == .regular })?.pid else { return }
            w.onClock = nil
            w.apps[p]?.launchedAt = 1_000_000 + Double(p) + 0.03
        }
        let r = open(e, notes)
        w.onClock = nil
        w.fail.remove("windowOwner")
        let data = try? Data(contentsOf: marker.deletingLastPathComponent().appendingPathComponent("docked.json"))
        let saved = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: [String: Any]] }
        check("dock for full screen: successful launch replaces the provisional result even if the individual window read misses",
              saved?["com.apple.Notes"]?["needs"] as? Bool == true)
        check("dock for full screen: promotion is inconclusive, a single fresh regular start fills the page",
              r == .shown(notes.id, placed: true) && e.mode(of: notes.id) == .fullScreen
              && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 1
              && w.calls.filter { $0 == "dock com.apple.Notes" }.count == 2, "\(String(describing: r)) \(w.calls)")
        hostRun { await e.close(notes.id) }
        w.calls = []
        _ = open(e, notes)
        check("dock for full screen: launch-only result reused with no promotion or restart",
              e.mode(of: notes.id) == .fullScreen && !w.calls.contains("launch com.apple.Notes")
              && w.calls.filter { $0 == "dock com.apple.Notes" }.count == 1, "\(w.calls)")
        hostRun { await e.close(notes.id) }
    }
    for obstacle in ["question", "another window", "minimized document", "reused pid", "unread launch time"] {
        let (w, e, _) = world()
        w.dockFullScreen = ["com.apple.Notes"]
        w.coldDockOnly = w.dockFullScreen
        w.appVersions["com.apple.Notes"] = "4.12 (2700)"
        w.launchWindows = obstacle == "another window" || obstacle == "minimized document" ? 2 : 1
        var first: pid_t = 0
        w.onLaunch = { p in
            first = p
            guard let n = w.apps[p]?.windows.last else { return }
            if obstacle == "question" { w.sheetOn[n] = n + 100 }
            if obstacle == "minimized document" { w.wins[n]?.minimized = true }
            if obstacle == "reused pid" || obstacle == "unread launch time" {
                w.onClock = {
                    guard w.apps[p]?.policy == .regular else { return }
                    w.onClock = nil
                    w.apps[p]?.launchedAt = obstacle == "reused pid" ? 1_000_000 + Double(p) + 10 : nil
                }
            }
        }
        _ = open(e, notes)
        w.onLaunch = nil
        w.onClock = nil
        check("dock for full screen: keep the first process with a \(obstacle)",
              first != 0 && w.apps[first] != nil && !w.calls.contains("terminate \(first)")
              && w.calls.filter { $0 == "dock com.apple.Notes" }.count == 1, "\(w.calls)")
    }
    // A window that can't go full screen even with its Dock icon: window mode, never given it again at that version.
    do {
        let (w, e, marker) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        w.dockFullScreen = ["com.apple.Notes"]
        w.notFullScreen.insert("com.apple.Notes")
        w.appVersions["com.apple.Notes"] = "4.12 (2700)"
        let r = open(e, notes)
        let p = pid(w, "com.apple.Notes")
        check("dock for full screen, still unable: quit and opened again with no Dock icon, shown in window mode (never said as a failure)",
              r == .shown(notes.id, placed: true) && e.mode(of: notes.id) == .window && w.apps[p]?.policy == .accessory
              && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 2 && w.calls.filter { $0 == "dock com.apple.Notes" }.count == 2
              && at(w, "dock com.apple.Notes") < (w.calls.lastIndex(of: "launch com.apple.Notes") ?? -1), "\(String(describing: r)) \(w.calls)")
        check("dock for full screen, still unable: its quit never said to the session as a close or a failure", !events.contains(.closed(notes.id)) && !events.contains { if case .failed = $0 { return true }; return false }, "\(events)")
        let saved = (try? Data(contentsOf: marker.deletingLastPathComponent().appendingPathComponent("docked.json"))).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: [String: Any]] }
        check("dock for full screen, still unable: remembered as no use", saved?["com.apple.Notes"]?["needs"] as? Bool == false && saved?["com.apple.Notes"]?["testedAtLaunch"] as? Bool == true, "\(String(describing: saved))")
        hostRun { await e.close(notes.id) }
        w.calls.removeAll()
        _ = open(e, notes)
        check("dock for full screen, still unable: its next start with no Dock icon, never given it again", w.calls.contains("launch com.apple.Notes") && !w.calls.contains("dock com.apple.Notes") && e.mode(of: notes.id) == .window, "\(w.calls)")
        hostRun { await e.close(notes.id) }
    }
    // ...a UIKit app (FaceTime, the real Mac 2026-12-06 22:29:05): its trial with its Dock icon closes its window, and with
    // its last window closed it starts its termination at once (no app by its pid, still in its bundle's list, its
    // process ending 0.6 s later). Its quit was taken as done ("quit 4" ms), its open went on 18 ms later and found the
    // dying process: taken for "an app the person opened", its closed window chosen, never listed by Accessibility.
    do {
        let (w, e, _) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        w.dockFullScreen = ["com.apple.FaceTime"]
        w.appVersions["com.apple.FaceTime"] = "36 (3020.200.31.1)"
        w.quitsAfterLastClose["com.apple.FaceTime"] = 0.6
        let r = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime")
        check("dock for full screen, a UIKit app still unable: its exit waited for, then started again with no Dock icon (a new process), shown in window mode",
              r == .shown(faceTime.id, placed: true) && e.mode(of: faceTime.id) == .window && w.apps[p]?.policy == .accessory
              && w.calls.filter { $0 == "launch com.apple.FaceTime" }.count == 2 && w.calls.filter { $0 == "dock com.apple.FaceTime" }.count == 2
              && w.apps.values.filter { $0.bundle == "com.apple.FaceTime" }.count == 1, "\(String(describing: r)) \(w.calls)")
        check("dock for full screen, a UIKit app still unable: never a failure said", !events.contains { if case .failed = $0 { return true }; return false }, "\(events)")
        hostRun { await e.close(faceTime.id) }
    }
    // Settings › Apps, "Hide apps from the Dock when Margin opens them" off: every app Margin starts has its Dock icon.
    do {
        let (w, e, _) = world()
        e.hidesFromDock = { false }
        w.dockFullScreen = ["com.apple.TextEdit"] // (the stand-in plays the docked open for the apps listed)
        let r = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        check("apps not hidden from the Dock: started with its Dock icon (never the no-Dock launch), shown full screen",
              r == .shown(textEdit.id, placed: true) && w.apps[p]?.policy == .regular && w.calls.contains("dock com.apple.TextEdit") && !w.calls.contains("launch com.apple.TextEdit")
              && e.mode(of: textEdit.id) == .fullScreen, "\(String(describing: r)) \(w.calls)")
        hostRun { await e.close(textEdit.id) }
        // Turned on again: back to no Dock icon at the next start (an app that goes full screen with none, now).
        e.hidesFromDock = { true }
        w.dockFullScreen = []
        w.calls.removeAll()
        _ = open(e, textEdit)
        check("apps hidden from the Dock again: its next start has no Dock icon", w.calls.contains("launch com.apple.TextEdit") && !w.calls.contains("dock com.apple.TextEdit")
              && w.apps[pid(w, "com.apple.TextEdit")]?.policy == .accessory, "\(w.calls)")
        hostRun { await e.close(textEdit.id) }
    }

    // A fixed-size window (Calculator's): never given a Dock icon (AppKit keeps it out of full screen with one too).
    do {
        let (w, e, _) = world()
        w.dockFullScreen = ["com.apple.calculator"]
        w.appVersions["com.apple.calculator"] = "11.0 (200)"
        _ = open(e, calculator)
        check("dock for full screen: a fixed-size window never given its Dock icon", !w.calls.contains("dock com.apple.calculator") && e.mode(of: calculator.id) == .window && w.apps[pid(w, "com.apple.calculator")]?.policy == .accessory, "\(w.calls)")
        hostRun { await e.close(calculator.id) }
    }

    // ---- an app that can't go full screen, started by Margin: window mode ----
    do {
        let (w, e, marker) = world()
        let h = wired(e)
        let r = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        check("window mode: FaceTime (AXFullScreen not settable) shown, fitted to the page area", r == .shown(faceTime.id, placed: true) && e.mode(of: faceTime.id) == .window, "\(String(describing: r))")
        check("window mode: started with no Dock icon, never put in full screen, no Space of its own", w.apps[p]?.policy == .accessory && w.wins[n]?.fullScreen == false
              && !w.calls.contains("fullScreen true \(n)") && w.tiles.count == 1 && clean(w), "\(w.calls)")
        check("window mode: its window in Margin's Space as a window (the bridge), at the page area by Accessibility (position and size)",
              w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.bounds(window: n) == page && w.calls.contains(frameCall(n, page)) && at(w, "move \(n) \(FakeHostWorld.marginSpace)") < at(w, frameCall(n, page)), "\(w.calls)")
        check("window mode: nothing reserved anywhere, Margin's window its whole width", w.reserves.isEmpty && w.bounds(window: FakeHostWorld.marginWindow) == FakeHostWorld.display)
        check("window mode: Margin's window kept below it (keepAbove its number), its app in front", h.above == [n] && e.shownWindow == n && w.calls.last == "activate \(p) \(n)", "\(h.above)")
        check("window mode: under one freeze, revealed", w.freezes == 1 && w.reveals == 1)
        let m = HostMarker.read(marker)?.windows.first
        check("window mode: the marker has its mode, its frame and Space before Margin moved it, and that its frame is changed",
              m?.mode == .window && m?.frame == original && m?.originalSpace == FakeHostWorld.desktop && m?.frameChanged == true && m?.personApp == false && m?.bundleId == "com.apple.FaceTime", "\(String(describing: m))")

        // the page area moves (a sidebar toggle, another theme): placed again, never parked
        let page2 = CGRect(x: 320, y: 41, width: 1184, height: 933)
        w.calls = []
        check("window mode: a new page area: placed again by Accessibility, not parked", hostRun { await e.pageRectChanged(windowed(page2)) } == true && w.bounds(window: n) == page2
              && w.calls == [frameCall(n, page2)], "\(w.calls)")
        hostRun { await e.activateShown() }
        check("window mode: a press in the page area around it: its app in front, its window raised (no click)", w.calls.last == "activate \(p) \(n)")

        // switching to an app shown full screen, and back
        w.axCurrentOnly = true // (Accessibility sees only the current Space's windows, as on the real Mac)
        w.calls = []
        let t = open(e, textEdit)
        let tw = window(w, "com.apple.TextEdit")
        check("window mode → full screen: TextEdit a member of Margin's Space, fitted", t == .shown(textEdit.id, placed: true) && w.inMargin == [tw] && w.wins[tw]?.member == true && w.bounds(window: tw) == page, "\(String(describing: t))")
        check("window mode → full screen: FaceTime parked in a private Space as it is, at the page area's frame (its frame is given back only with it: no frame set, no full-screen exit)",
              w.wins[n]?.frame == page2 && w.wins[n]?.priv != nil && !w.calls.contains { $0.hasPrefix("frame \(n) ") } && !w.calls.contains("fullScreen false \(n)"), "\(w.calls)")
        check("window mode → full screen: Margin's window kept below TextEdit now", h.above.last == .some(tw) && e.shownWindow == tw, "\(h.above)")
        w.calls = []
        // (Margin's window's page: its frame with the last push on its way 17 ms after it's asked: core page/drawn.rs.)
        var askedAt = -1.0, revealedAt = -1.0, revealedCalls = -1
        e.layoutDrawn = { askedAt = w.clock; return (mark: 3, drawn: { w.clock >= askedAt + 0.017 }) }
        w.onReveal = { revealedAt = w.clock; revealedCalls = w.calls.count }
        let freezesBefore = w.freezes
        let back = hostRun { await e.show(faceTime.id) }
        check("full screen → window mode: FaceTime back in Margin's Space at the page area, TextEdit parked still full screen", back == .shown(faceTime.id, placed: true) && w.spaces(window: n) == [FakeHostWorld.marginSpace]
              && w.bounds(window: n) == page && w.wins[tw]?.priv != nil && w.wins[tw]?.fullScreen == true && e.hosts[textEdit.id]?.phase == .parked && clean(w), "\(String(describing: back)) \(w.calls)")
        check("full screen → window mode: its freeze (its hole is its window's bounds) let go once its page said it drew it, every move under it",
              w.freezes == freezesBefore + 1 && !w.frozen && askedAt >= 0 && revealedAt - askedAt >= 0.017 && revealedAt - askedAt < 0.017 + 0.0041 + 0.001
              && !w.calls.dropFirst(max(0, revealedCalls)).contains { $0.hasPrefix("move ") || $0.hasPrefix("frame ") }, "held after the ask \(revealedAt - askedAt), \(w.calls)")
        e.layoutDrawn = nil
        w.onReveal = nil
        check("full screen → window mode: Margin's window kept below FaceTime again, one private Space (TextEdit's)", w.inMargin == [n] && h.above.last == .some(n) && w.privates.count == 1)

        // quit: its frame back before it's quit
        w.calls = []
        hostRun { await e.quitAll() }
        check("window mode: quit: FaceTime's frame given back before it's quit, so it saves the frame it had", at(w, frameCall(n, original)) >= 0 && at(w, frameCall(n, original)) < at(w, "terminate \(p)")
              && w.frameAtQuit["com.apple.FaceTime"] == original && w.saved["com.apple.FaceTime"] == original, "\(w.calls)")
        check("window mode: quit: both apps quit, nothing left, the marker gone", w.apps.isEmpty && w.privates.isEmpty && clean(w) && !FileManager.default.fileExists(atPath: marker.path) && h.above.last == .some(nil))
    }

    // ---- a fixed-size window (Calculator): centred; one with a maximum size: that size, centred ----
    do {
        let (w, e, _) = world()
        _ = wired(e)
        let r = open(e, calculator)
        let n = window(w, "com.apple.calculator"), p = pid(w, "com.apple.calculator")
        let want = CGRect(x: 775, y: 304, width: 230, height: 408)
        check("window mode: a fixed-size window (Calculator 230×408) centred in the page area, only moved", r == .shown(calculator.id, placed: true) && w.bounds(window: n) == want
              && w.calls.contains(frameCall(n, want, moved: true)), "\(String(describing: w.bounds(window: n))) \(w.calls)")
        check("window mode: only a visible hosted app owns title controls", e.windowedAppPID(n) == p && e.windowedAppPID(n + 1) == nil)
        let buttons = [8, 28, 48].map { CGRect(x: $0, y: 8, width: 14, height: 14) }
        check("window mode: cover the standard controls only", MarginWindowController.titleButtonArea(buttons + [want]) == CGRect(x: 4, y: 5, width: 62, height: 20)
              && MarginWindowController.titleButtonArea([want]) == nil && MarginWindowController.titleButtonArea([]) == nil)
        let moved = want.offsetBy(dx: -150, dy: 90)
        w.wins[n]?.frame = moved
        e.windowDragged(pid: p, window: n)
        for _ in 0..<3 { e.poll(); hostRun { await w.sleep(0.3) } }
        check("window mode: leave Calculator where the user dragged it within the page", w.bounds(window: n) == moved)
        w.axCurrentOnly = true
        hostRun { await e.close(calculator.id) }
        check("window mode: Calculator closed: back at its own place, then quit; its saved frame as it was", w.frameAtQuit["com.apple.calculator"] == CGRect(x: 400, y: 300, width: 230, height: 408)
              && w.saved["com.apple.calculator"] == CGRect(x: 400, y: 300, width: 230, height: 408) && w.apps[p] == nil && clean(w), "\(w.calls)")
    }
    // A Finder open can carry a document. Never restart the app to remove a Dock icon.
    for parked in [false, true] {
        let (w, e, _) = world()
        _ = wired(e)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, calculator)
        if parked { _ = open(e, notes) }
        let p = pid(w, "com.apple.calculator"), n = window(w, "com.apple.calculator")
        w.calls = []
        if !parked { w.current = FakeHostWorld.desktop }
        w.front = p
        w.openFromOutside(p)
        for _ in 0..<2 { _ = hostRun { await e.repairCutOrder(0) } }
        if parked { _ = hostRun { await e.show(calculator.id) } }
        check("outside open of a \(parked ? "parked" : "shown") app: keep the process, its window and any document being opened",
              events.contains(.promoted(calculator.id)) && events.contains(.outsideOpen(calculator.id))
              && e.hosts[calculator.id]?.pid == p && e.hosts[calculator.id]?.window == n && e.hosts[calculator.id]?.phase == .shown
              && w.apps[p]?.policy == .regular && !w.calls.contains("terminate \(p)") && !w.calls.contains("close \(n)")
              && !w.calls.contains(where: { $0.hasPrefix("launch com.apple.calculator") })
              && w.current == FakeHostWorld.marginSpace && clean(w), "\(events) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.maxSize["com.apple.FaceTime"] = CGSize(width: 1000, height: 700)
        let r = open(e, faceTime)
        let n = window(w, "com.apple.FaceTime")
        check("window mode: a window with its own maximum size: that size, centred in what's left", r == .shown(faceTime.id, placed: true) && w.bounds(window: n) == CGRect(x: 390, y: 158, width: 1000, height: 700),
              "\(String(describing: w.bounds(window: n)))")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        let h = wired(e)
        _ = open(e, calculator)
        let n = window(w, "com.apple.calculator")
        let want = CGRect(x: 775, y: 304, width: 230, height: 408)
        // Its app makes it bigger after it's shown, its top left kept (VoiceOver Utility, the real Mac 2026-12-06: 819×540
        // → 857×553 a moment after its show, cut by Margin's window until the next switch to it): Margin's window told
        // again at the poll's look (its hole read again), centred again by the reconciler and told again then.
        let grown = CGRect(x: want.minX, y: want.minY, width: 260, height: 420)
        w.wins[n]?.frame = grown
        let toldBefore = h.above.count
        e.poll()
        check("window mode: its app sized its window after its show: Margin's window told again at the next poll (its hole read again)",
              h.above.count == toldBefore + 1 && h.above.last == .some(n), "\(h.above)")
        hostRun { await w.sleep(0.3) }
        e.poll()
        hostRun { await w.sleep(0.3) }
        let centred = HostLayout.inside(page, grown.size)
        check("window mode: its app sized its window after its show: centred again at its new size, Margin's window told again after (its hole where it is now)",
              w.bounds(window: n) == centred && w.calls.contains(frameCall(n, centred, moved: true)) && h.above.count >= toldBefore + 2 && h.above.last == .some(n),
              "\(String(describing: w.bounds(window: n))) \(h.above) \(w.calls)")
        let told = h.above.count
        e.poll()
        hostRun { await w.sleep(0.3) }
        e.poll()
        check("window mode: where it is now and told so: nothing told again, nothing placed again", h.above.count == told && w.bounds(window: n) == centred, "\(h.above)")
        // Its floor in a split's pane (docs/PEEK-SPLIT.md §4c): a fixed size's own, as it is now (it grew: the new size).
        check("window mode: a fixed-size window's floor in a pane: its size now", e.floor(of: calculator.id) == CGSize(width: 260, height: 420), "\(String(describing: e.floor(of: calculator.id)))")
        hostRun { await e.quitAll() }
    }
    // The person's FaceTime with only windows it closed (the real Mac 2026-12-07 01:14:20): a UIKit app keeps them
    // listed by the window server, still in their Desktop but ordered out. One was chosen as "the window server's front
    // one", Accessibility never listed it, and the open failed. Drawn nowhere: never chosen; its reopen makes it a new
    // window, which is hosted.
    do {
        let (w, e, _) = world()
        w.keepsClosed = ["com.apple.FaceTime"]
        let p = w.start("com.apple.FaceTime", policy: .regular, windows: 2)
        let closed = w.apps[p]?.windows ?? []
        for n in closed { w.closeWindow(n) }
        var made: Int?
        w.onReopen = { pid in
            let n = w.nextWindow
            w.nextWindow += 1
            var win = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
            win.canFullScreen = false
            w.wins[n] = win
            w.apps[pid]?.windows.append(n)
            made = n
            return n
        }
        let r = open(e, faceTime)
        check("the person's UIKit app with only windows it closed (ordered out in their Desktop): none chosen, its reopen's new window hosted",
              r == .shown(faceTime.id, placed: true) && made != nil && e.hosts[faceTime.id]?.window == made && w.calls.contains("reopen \(p)")
              && !w.calls.contains { c in closed.contains { c.hasPrefix("move \($0) ") } }, "\(String(describing: r)) \(String(describing: made)) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    // The person's FaceTime with only its 500×500 spare (in no Space, ordered out: never listed by Accessibility), chosen
    // as "its only window" (the real Mac 2026-12-06 22:29:23). Brought forward, its reopen made it a new main window,
    // but only the spare was looked for, and the open failed. After each rung: its app's window by Accessibility's word
    // hosted instead, the spare put back.
    do {
        let (w, e, _) = world()
        let p = w.start("com.apple.FaceTime", policy: .regular, windows: 1)
        let spare = w.apps[p]?.windows.first ?? 0
        w.wins[spare]?.spaces = []
        w.wins[spare]?.frame = CGRect(x: 110, y: 60, width: 500, height: 500)
        w.orderedOut.insert(spare)
        w.main[p] = 0 // (Accessibility names no main window of it yet)
        var made: Int?
        w.onReopen = { pid in
            let n = w.nextWindow
            w.nextWindow += 1
            var win = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
            win.canFullScreen = false
            w.wins[n] = win
            w.apps[pid]?.windows.append(n)
            w.main[pid] = n
            made = n
            return n
        }
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, faceTime)
        Diagnostics.echo = echo
        check("the person's UIKit app, its never-listed spare chosen: brought forward, the main window its reopen made hosted instead",
              r == .shown(faceTime.id, placed: true) && made != nil && e.hosts[faceTime.id]?.window == made && w.calls.contains("reopen \(p)")
              && lines.contains { $0.contains("hosted instead") }, "\(String(describing: r)) \(String(describing: made)) \(w.calls) \(lines.filter { $0.contains("FaceTime") })")
        check("the person's UIKit app, its never-listed spare chosen: the spare out of Margin's Space again", w.wins[spare]?.spaces.contains(FakeHostWorld.marginSpace) == false && clean(w),
              "\(String(describing: w.wins[spare]))")
        hostRun { await e.quitAll() }
    }
    // A window that keeps its own aspect ratio (FaceTime, the real Mac 2026-12-07 01:14:43): asked for its page area it
    // fitted itself inside it, then nudged itself a few points off its centre; at 1 pt Margin asked the page area again,
    // it fitted itself again (animated), and the two fought for seconds ("told again" 147 times). Learnt: a frame of
    // its own, never sized again in that page area, its few points' nudges left alone.
    do {
        let (w, e, _) = world()
        let h = wired(e)
        w.aspect["com.apple.FaceTime"] = 1.6
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let r = open(e, faceTime)
        let n = window(w, "com.apple.FaceTime")
        let fitted = HostLayout.inside(page, CGSize(width: 1228, height: 767))
        check("window mode, its own aspect ratio: asked for the page area once, fitted inside it at its ratio, centred (moved only)",
              r == .shown(faceTime.id, placed: true) && w.bounds(window: n) == fitted && w.calls.filter { $0.hasPrefix("frame \(n) ") && !$0.hasSuffix("(moved)") }.count == 1
              && lines.contains { $0.contains("keeps a frame of its own") }, "\(String(describing: w.bounds(window: n))) \(w.calls)")
        // Its own nudge: three points smaller, two off its centre.
        w.calls = []
        let nudged = CGRect(x: fitted.minX + 3, y: fitted.minY + 2, width: fitted.width - 3, height: fitted.height - 2)
        w.wins[n]?.frame = nudged
        let toldBefore = h.above.count
        for _ in 0..<4 {
            e.poll()
            hostRun { await w.sleep(0.3) }
        }
        Diagnostics.echo = echo
        check("window mode, its own aspect ratio: its own nudge of a few points left alone (Margin's window told, never a size asked again)",
              w.bounds(window: n) == nudged && !w.calls.contains { $0.hasPrefix("frame \(n) ") } && h.above.count == toldBefore + 1, "\(w.calls) \(h.above)")
        // Dragged well off its centre: centred again at its own size, only moved.
        w.calls = []
        let dragged = CGRect(x: nudged.minX - 60, y: nudged.minY + 40, width: nudged.width, height: nudged.height)
        w.wins[n]?.frame = dragged
        for _ in 0..<3 {
            e.poll()
            hostRun { await w.sleep(0.3) }
        }
        let again = HostLayout.inside(page, dragged.size)
        check("window mode, its own aspect ratio: moved off its centre: centred again at its own size, never sized",
              w.bounds(window: n) == again && w.calls.filter { $0.hasPrefix("frame \(n) ") } == [frameCall(n, again, moved: true)], "\(w.calls)")
        // Another page area: asked there once more.
        let page2 = CGRect(x: 320, y: 41, width: 1184, height: 933)
        w.calls = []
        _ = hostRun { await e.pageRectChanged(windowed(page2)) }
        check("window mode, its own aspect ratio: a new page area: its size asked there once more, fitted inside it",
              w.calls.filter { $0.hasPrefix("frame \(n) ") && !$0.hasSuffix("(moved)") }.count == 1 && w.bounds(window: n).map { page2.contains($0) } == true, "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        // A resizable one: its own minimum as learnt when asked for less (FaceTime at 900×600 at least, a page area of 700×500).
        let (w, e, _) = world()
        _ = wired(e)
        w.minSize["com.apple.FaceTime"] = CGSize(width: 900, height: 600)
        _ = open(e, faceTime)
        check("window mode: a resizable window's floor: none until it's asked for less than its own minimum", e.floor(of: faceTime.id) == nil, "\(String(describing: e.floor(of: faceTime.id)))")
        let small = CGRect(x: 276, y: 41, width: 700, height: 500)
        _ = hostRun { await e.pageRectChanged(windowed(small)) }
        check("window mode: a resizable window asked for less than its own minimum: that minimum is its floor", e.floor(of: faceTime.id) == CGSize(width: 900, height: 600), "\(String(describing: e.floor(of: faceTime.id)))")
        _ = hostRun { await e.pageRectChanged(windowed(page)) }
        check("window mode: a resizable window's floor kept as it takes a bigger page area", e.floor(of: faceTime.id) == CGSize(width: 900, height: 600))
        let t = open(e, textEdit)
        check("window mode: a full-screen window has no floor (its pane cuts it, §4b)", t == .shown(textEdit.id, placed: true) && e.floor(of: textEdit.id) == nil)
        hostRun { await e.quitAll() }
    }

    // ---- a window Accessibility lists late, or not as a standard window, or only with its Desktop current (Calculator,
    // 2026-11-15: started while Margin's Space was current, its window opened on the Desktop) ----
    func said(_ body: () -> Void) -> [String] {
        let echo = Diagnostics.echo
        var lines: [String] = []
        Diagnostics.echo = { lines.append($0) }
        body()
        Diagnostics.echo = echo
        return lines
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.axCurrentOnly = true
        w.axDelay = 1.5 // (listed 1.5 s after it's in Margin's Space: the old 1 s look gave up)
        var r: HostResult?
        let lines = said { r = open(e, calculator) }
        let n = window(w, "com.apple.calculator")
        let want = CGRect(x: 775, y: 304, width: 230, height: 408)
        check("window mode: Accessibility lists the window 1.5 s after it's in Margin's Space: asked by its number until then, hosted, centred",
              r == .shown(calculator.id, placed: true) && w.bounds(window: n) == want && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.lookups >= 20, "\(String(describing: r)) \(w.lookups) \(w.calls)")
        check("window mode: found in Margin's Space, the Desktop never made current; the log says which path found it",
              !w.calls.contains("current \(FakeHostWorld.desktop)") && lines.contains { $0.contains("Accessibility found its window in Margin's Space after") && $0.contains("AXWindow/AXStandardWindow") }, "\(lines.filter { $0.contains("Accessibility") })")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.axCurrentOnly = true
        w.axRoles["com.apple.calculator"] = "AXWindow/AXDialog" // (no settable full screen: the listing leaves it out)
        var r: HostResult?
        let lines = said { r = open(e, calculator) }
        let before = w.apps.values.first?.windows.first ?? -1
        let n = window(w, "com.apple.calculator")
        check("window mode: a window Accessibility lists with another subrole (AXDialog), never in the standard listing: found by its number, hosted",
              n == before && r == .shown(calculator.id, placed: true) && w.spaces(window: n) == [FakeHostWorld.marginSpace] && e.mode(of: calculator.id) == .window
              && lines.contains { $0.contains("by its number, AXWindow/AXDialog") }, "\(String(describing: r)) \(lines.filter { $0.contains("Accessibility") })")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.axCurrentOnly = true
        let next = w.nextWindow
        w.axDesktopOnly = [next] // (listed only while the Desktop is current, as the stand-alone test saw it)
        var r: HostResult?
        let lines = said { r = open(e, calculator) }
        let n = window(w, "com.apple.calculator")
        let desk = at(w, "current \(FakeHostWorld.desktop)"), back = last(w, "current \(FakeHostWorld.marginSpace)")
        check("window mode: not listed in Margin's Space: read once with its Desktop current, then back in Margin's Space, hosted, centred",
              n == next && r == .shown(calculator.id, placed: true) && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.current == FakeHostWorld.marginSpace
              && desk >= 0 && back > desk && w.bounds(window: n) == CGRect(x: 775, y: 304, width: 230, height: 408), "\(String(describing: r)) \(w.calls)")
        check("window mode: the Desktop made current only under a freeze (revealed after), the log says so",
              w.freezes == 2 && w.reveals == 2 && lines.contains { $0.contains("with its Desktop current it found it") }, "\(lines.filter { $0.contains("Accessibility") })")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.axCurrentOnly = true
        w.axDesktopOnly = [w.nextWindow]
        w.fail = ["setCurrent"] // (and its Desktop can't be made current either)
        let r = open(e, calculator)
        check("window mode: not listed anywhere: not hosted, said so; Calculator quit, Margin's Space current, nothing left",
              r == .failed(.window, "Accessibility doesn't list its window, even on the current Space or with its Desktop current, nor once its app was brought forward") && w.running(bundleId: "com.apple.calculator").isEmpty
              && w.current == FakeHostWorld.marginSpace && w.privates.isEmpty && clean(w) && e.hosts.isEmpty, "\(String(describing: r))")
    }

    // ---- an app started hidden (Dictionary, 2026-11-15: its window read by the window server, never by Accessibility,
    // and seen on its own over Margin while the open failed and it quit) ----
    let dictionary = HostTarget.app("com.apple.Dictionary")
    func covered(_ e: HostEngine, _ w: FakeHostWorld) { e.cover = { w.calls.append("cover \($0.map(String.init) ?? "none")") } }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        covered(e, w)
        w.installed.insert("com.apple.Dictionary")
        w.launchesHidden = ["com.apple.Dictionary"]
        w.axCurrentOnly = true
        var r: HostResult?
        let lines = said { r = open(e, dictionary) }
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        let unhid = at(w, "unhide \(p)"), cover = at(w, "cover \(n)"), moveIn = at(w, "move \(n) \(FakeHostWorld.marginSpace)")
        check("hidden app: Dictionary started hidden, Accessibility listing none of its windows: unhidden before its window comes into Margin's Space, hosted full screen at the page area",
              r == .shown(dictionary.id, placed: true) && e.mode(of: dictionary.id) == .fullScreen && w.wins[n]?.member == true && w.bounds(window: n) == page
              && unhid >= 0 && cover > unhid && moveIn > cover && !w.hidden.contains(p), "\(String(describing: r)) \(w.calls.prefix(12))")
        check("hidden app: its window taken from the window server at once (no 3 s wait for Accessibility), found in Margin's Space, no Desktop made current, never activated hidden",
              !w.calls.contains("current \(FakeHostWorld.desktop)") && lines.contains { $0.contains("its app was hidden: unhidden") } && lines.contains { $0.contains("Accessibility found its window in Margin's Space") }
              && (lines.first { $0.contains("opened (pid") }.map { $0.range(of: #"window \d{1,3} \(by the window server"#, options: .regularExpression) != nil } ?? false), "\(lines.filter { $0.contains("Dictionary") })")
        check("hidden app: Margin's window over it only while it's read (covered, then kept below it once shown)", w.calls.contains("cover none") && at(w, "cover none") > moveIn, "\(w.calls.filter { $0.hasPrefix("cover") })")
        hostRun { await e.quitAll() }
        check("hidden app: quit: nothing left", w.apps[p] == nil && clean(w) && w.privates.isEmpty)
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.installed.insert("com.apple.Dictionary")
        w.windowOnlyUnhidden = ["com.apple.Dictionary"] // (no window at all until it's unhidden)
        w.axCurrentOnly = true
        let r = open(e, dictionary)
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        check("hidden app: one that makes its window only once unhidden: unhidden after a moment, its window then hosted", r == .shown(dictionary.id, placed: true) && n > 0 && w.wins[n]?.member == true && at(w, "unhide \(p)") >= 0 && w.clock < 5,
              "\(String(describing: r)) \(w.clock)")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.installed.insert("com.apple.Dictionary")
        w.needsEnhanced = ["com.apple.Dictionary"] // (its windows listed only with AXEnhancedUserInterface on)
        w.axCurrentOnly = true
        var r: HostResult?
        let lines = said { r = open(e, dictionary) }
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        check("enhanced interface: windows listed only with AXEnhancedUserInterface on: asked once with it on, found, hosted",
              r == .shown(dictionary.id, placed: true) && w.wins[n]?.member == true && at(w, "enhanced \(p) true") >= 0 && lines.contains { $0.contains("AXEnhancedUserInterface was on") }, "\(String(describing: r)) \(lines.filter { $0.contains("Accessibility") })")
        check("enhanced interface: set back off once it was read, never left on, no Desktop made current", w.enhanced[p] == false && at(w, "enhanced \(p) false") > at(w, "enhanced \(p) true") && !w.calls.contains("current \(FakeHostWorld.desktop)"))
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        covered(e, w)
        w.installed.insert("com.apple.Dictionary")
        w.launchesHidden = ["com.apple.Dictionary"]
        w.unhideRefused = true // (it stays hidden: Accessibility never lists it)
        w.axCurrentOnly = true
        let r = open(e, dictionary)
        let quit = w.calls.firstIndex { $0.hasPrefix("terminate") } ?? -1
        let n = w.calls.compactMap { c -> Int? in c.hasPrefix("move ") ? Int(c.split(separator: " ")[1]) : nil }.first ?? -1
        let lastIn = w.calls.lastIndex(of: "move \(n) \(FakeHostWorld.marginSpace)") ?? -1
        let parked = w.calls.indices.first { i in i > lastIn && i < quit && w.calls[i].hasPrefix("move \(n) ") && w.calls[i] != "move \(n) \(FakeHostWorld.desktop)" } ?? -1
        check("hidden app: never listed: not hosted; its window covered while read, out of sight in a private Space before its quit, never left over Margin",
              { if case .failed(.window, _)? = r { return true }; return false }() && quit > 0 && parked > lastIn && parked < quit && at(w, "cover none") > quit
              && w.running(bundleId: "com.apple.Dictionary").isEmpty && w.privates.isEmpty && clean(w) && e.hosts.isEmpty && w.inMargin.isEmpty, "\(String(describing: r)) \(w.calls)")
    }

    // ---- which window: an app's spares (Dictionary, the probe of 2026-11-15: three 1292×888 server windows and a 500×500
    // one, only one on screen; Accessibility lists all three as dialogs before its activation, only the real one after, as a
    // standard window, its main and focused window) ----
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
        // The stand-in plays the probe: with its Desktop current, the real one on screen, all three listed as dialogs before its activation, the real one only after.
        let w = FakeHostWorld()
        w.installed.insert("com.apple.Dictionary")
        w.spares = ["com.apple.Dictionary": 2]
        w.current = FakeHostWorld.desktop
        _ = w.launchDockless(bundleId: "com.apple.Dictionary", arguments: [])
        let p = w.running(bundleId: "com.apple.Dictionary").first?.pid ?? 0, real = w.apps[p]?.windows.first ?? 0
        let all = w.apps[p]?.windows ?? []
        let server = w.serverWindows(pid: p) ?? []
        let roles = { () -> [String] in all.compactMap { n in hostRun { await w.window(pid: p, number: n) }??.role.map { "\(n) \($0)" } } }
        let before = roles().sorted()
        _ = hostRun { await w.activate(pid: p, window: real) }
        let after = roles()
        let main = hostRun { await w.mainWindow(pid: p) } ?? nil
        check("window choice: the stand-in's spares as the probe saw them: four server windows, three of one size, only the real one on screen",
              server.count == 4 && Set(server.filter { $0.bounds.size == CGSize(width: 1292, height: 888) }.map(\.number)).count == 3 && server.filter(\.onScreen).map(\.number) == [real]
              && server.min { $0.number < $1.number }?.number != real, "\(server)")
        check("window choice: Accessibility lists the three as dialogs before its activation, the real one only after, as a standard window; the real one its main window",
              before == all.filter { w.wins[$0]?.frame?.width == 1292 }.sorted().map { "\($0) AXWindow/AXDialog" } && after == ["\(real) AXWindow/AXStandardWindow"] && main == real, "\(before) → \(after)")
        let chosen = HostWindowChoice.choose(candidates: HostWindowChoice.candidates(server, pid: p), inSpace: { !(w.spaces(window: $0) ?? []).isEmpty }, main: nil, focused: nil, standard: [], serverAllowed: true)
        check("window choice: on the stand-in, main unread: the one on screen", chosen.map { $0 == (real, .onScreen) } == true, "\(String(describing: chosen))")
    }
    // The engine: Margin's Space current, Dictionary's window on its Desktop with its spares (the real log: "window 3024 (by
    // the window server: on another Space)", then never listed).
    func spared(_ setup: (FakeHostWorld) -> Void) -> (FakeHostWorld, HostEngine, HostResult?, [String]) {
        let (w, e, _) = world()
        _ = wired(e)
        w.installed.insert("com.apple.Dictionary")
        w.spares = ["com.apple.Dictionary": 2]
        setup(w)
        var r: HostResult?
        let lines = said { r = open(e, dictionary) }
        return (w, e, r, lines)
    }
    do {
        let (w, e, r, lines) = spared { _ in }
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        check("spares: Accessibility's main window read: the real one hosted at once (never a spare), full screen at the page area",
              r == .shown(dictionary.id, placed: true) && e.mode(of: dictionary.id) == .fullScreen && w.wins[n]?.member == true && w.bounds(window: n) == page
              && lines.contains { $0.contains("its window \(n) chosen as Accessibility's main window") } && w.clock < 3, "\(String(describing: r)) \(lines.filter { $0.contains("Dictionary") })")
        check("spares: no spare ever moved", !w.calls.contains { c in w.spareOf.keys.contains { c.hasPrefix("move \($0) ") } }, "\(w.calls.filter { $0.hasPrefix("move") })")
        hostRun { await e.quitAll() }
        check("spares: quit: nothing left", w.apps[p] == nil && clean(w) && w.privates.isEmpty)
    }
    do {
        let (w, e, r, lines) = spared { $0.axCurrentOnly = true } // (Accessibility reads nothing on its Desktop: no main window, no listing)
        let n = window(w, "com.apple.Dictionary")
        check("spares: nothing from Accessibility, none on screen: the window server's one in a Space (the spares in none), found in Margin's Space, hosted",
              r == .shown(dictionary.id, placed: true) && w.wins[n]?.member == true && lines.contains { $0.contains("its window \(n) chosen as the one in a Space") }
              && lines.contains { $0.contains("Accessibility found its window in Margin's Space") } && !w.calls.contains { c in w.spareOf.keys.contains { c.hasPrefix("move \($0) ") } },
              "\(String(describing: r)) \(lines.filter { $0.contains("Dictionary") })")
        hostRun { await e.quitAll() }
    }
    do {
        // Started hidden, every window ordered out until it's unhidden: nothing tells them apart at first (the front one, a
        // spare); chosen again once it's unhidden, before it's moved: the real one.
        let (w, e, r, lines) = spared { w in w.axCurrentOnly = true; w.launchesHidden = ["com.apple.Dictionary"]; w.orderedInOnUnhide = true }
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        let spare = w.spareOf.keys.min() ?? -1
        check("spares: started hidden, all ordered out: the front one taken first (a spare), said",
              lines.contains { $0.contains("its window \(spare) chosen as the window server's front one") }, "\(lines.filter { $0.contains("Dictionary") })")
        check("spares: unhidden, then chosen again before it's moved: the real one (in a Space now), hosted; no spare ever moved",
              r == .shown(dictionary.id, placed: true) && w.wins[n]?.member == true && at(w, "unhide \(p)") >= 0 && at(w, "unhide \(p)") < at(w, "move \(n) \(FakeHostWorld.marginSpace)")
              && lines.contains { $0.contains("its window chosen again before it's moved: \(n)") } && !w.calls.contains { c in w.spareOf.keys.contains { c.hasPrefix("move \($0) ") } },
              "\(String(describing: r)) \(w.calls.prefix(14)) \(lines.filter { $0.contains("Dictionary") })")
        hostRun { await e.quitAll() }
        check("spares: quit: nothing left", w.apps[p] == nil && clean(w) && w.privates.isEmpty)
    }

    // ---- the keyboard to the app only on a press around its window; giving a window back never activates its app ----
    do {
        let (w, e, _) = world()
        _ = wired(e)
        _ = open(e, calculator)
        let p = pid(w, "com.apple.calculator"), n = window(w, "com.apple.calculator")
        let on = CGPoint(x: 800, y: 400), around = CGPoint(x: 300, y: 100) // (Calculator at 775,304 230×408 in the page area)
        w.calls = []
        hostRun { await e.activateShown(at: on) }
        check("window mode: a press on the hosted window itself: the app's already, not activated again", !w.calls.contains { $0.hasPrefix("activate") }, "\(w.calls)")
        let te = { pid(w, "com.apple.TextEdit") }
        hostRun { await e.activateShown(at: around) }
        check("window mode: a press in the page area around it: its app given the keyboard (made the front app, its window raised)", w.calls == ["frontmost \(p)", "activate \(p) \(n)"], "\(w.calls)")
        // A press while its window is given back (a switch parks it, then Margin quits): never activated.
        w.calls = []
        w.onSetFrame = { await e.activateShown(at: around) }
        _ = open(e, textEdit)
        check("window mode: parked by a switch (its frame given back): its app never activated, even with a press meanwhile (the app shown is)",
              w.wins[n]?.priv != nil && !w.calls.contains { $0.hasPrefix("activate \(p) ") } && w.calls.contains { $0.hasPrefix("activate \(te()) ") }, "\(w.calls)")
        _ = hostRun { await e.show(calculator.id) }
        w.calls = []
        hostRun { await e.quitAll() }
        hostRun { await e.activateShown(at: around) }
        check("window mode: Margin quits: its frame given back and the app quit (a polite quit, once), never activated, nor after",
              w.calls.contains(frameCall(n, CGRect(x: 400, y: 300, width: 230, height: 408), moved: true)) && w.calls.filter { $0 == "terminate \(p)" }.count == 1
              && !w.calls.contains { $0.hasPrefix("activate") } && w.apps[p] == nil, "\(w.calls)")
    }
    do {
        // An app that doesn't quit within 5 s, its row closed: left running, and the log says what can be read of why.
        let (w, e, _) = world()
        _ = wired(e)
        _ = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime")
        w.apps[p]?.refusesQuit = true
        w.keepsWindows.insert("com.apple.FaceTime") // (never pressed: its quit is what it refuses)
        w.serverExtra = [ServerWindow(number: 9001, pid: p, layer: 8, bounds: CGRect(x: 600, y: 400, width: 300, height: 160))] // (an alert of its own)
        let lines = said { hostRun { await e.close(faceTime.id); await w.sleep(6) }; e.poll(); hostRun { await w.sleep(0.1) } } // (not waited for: the poll says it 6 s later)
        check("window mode: an app that doesn't quit within 6 s (its row closed): asked politely once, left running, the log says why it may be",
              w.calls.filter { $0 == "terminate \(p)" }.count == 1 && w.apps[p] != nil && e.launched[p] != nil && e.exitingPids.isEmpty
              && lines.contains { $0.contains("didn't quit within 6 s (still no Dock icon; 1 other window of its own on screen (it may be asking something); Accessibility still answers for it)") },
              "\(lines.filter { $0.contains("quit") })")
    }
    // ---- a row closed while Margin keeps running: given back as Margin's quit does it, its app asked once and
    // forgotten at once, the queue released; its exit heard in the background (Maps, 2026-11-16: its own 5 s watchdog
    // held the queue, and every open or switch meanwhile) ----
    for keeps in [false, true] {
        let (w, e, marker) = world()
        _ = wired(e)
        if keeps { w.keepsWindows = ["com.apple.Notes"] } // (never closed first: taken home instead)
        _ = open(e, textEdit)
        _ = open(e, notes) // (shown; TextEdit parked)
        let np = pid(w, "com.apple.Notes"), nn = window(w, "com.apple.Notes")
        w.quitsAfter["com.apple.Notes"] = 5 // (Maps: out only after its own 5 s watchdog)
        w.calls = []
        var lines: [String] = []
        let r = hostRun { () -> (Double, Bool) in
            let t0 = w.clock
            let echo = Diagnostics.echo
            Diagnostics.echo = { lines.append($0) }
            await e.close(notes.id)
            Diagnostics.echo = echo
            return (w.clock - t0, w.apps[np] != nil)
        }
        let took = r?.0 ?? 99
        let how = keeps ? "kept windows: taken home" : "closed first"
        check("row closed (\(how)): returned without waiting for its exit (\(Int(took * 1000)) ms), the app still finishing, asked once, forgotten at once",
              took < 1 && r?.1 == true && w.calls.filter { $0 == "terminate \(np)" }.count == 1 && e.hosts[notes.id] == nil && e.launched[np] == nil && e.exitingPids == [np]
              && lines.contains { $0.contains("com.apple.Notes closed (closed)") && $0.contains("asked to quit") }, "\(took) \(w.calls) \(lines)")
        check("row closed (\(how)): given back as Margin's quit does it, before the ask (\(keeps ? "on its Desktop, out of full screen" : "its close button"))",
              keeps ? (w.spaces(window: nn) == [FakeHostWorld.desktop] && w.wins[nn]?.fullScreen == false && !w.calls.contains("close \(nn)") && last(w, "move \(nn) \(FakeHostWorld.desktop)") < at(w, "terminate \(np)"))
                    : (at(w, "close \(nn)") >= 0 && at(w, "close \(nn)") < at(w, "terminate \(np)") && w.wins[nn] == nil),
              "\(w.calls)")
        check("row closed (\(how)): nothing of it in Margin's Spaces or a private one (TextEdit's only), the marker has the app as asked", !w.inMargin.contains(nn) && w.wins[nn]?.priv == nil && w.privates.count == 1 && clean(w)
              && HostMarker.read(marker)?.apps.contains { $0.pid == np && $0.quitAsked == true } == true, "\(w.inMargin) \(w.privates) \(String(describing: HostMarker.read(marker)))")
        // A switch right after: never behind that exit.
        let t1 = w.clock
        let s = hostRun { await e.show(textEdit.id) }
        check("row closed (\(how)): a switch right after isn't delayed (\(Int((w.clock - t1) * 1000)) ms), Notes still finishing", s == .shown(textEdit.id, placed: true) && w.clock - t1 < 1 && w.apps[np] != nil, "\(String(describing: s)) \(w.clock - t1)")
        // Its exit heard in the background: out of the marker, said.
        let heard = said { hostRun { await w.sleep(5) } }
        check("row closed (\(how)): its exit heard later, out of the marker, said", w.apps[np] == nil && e.exitingPids.isEmpty && HostMarker.read(marker)?.apps.contains { $0.pid == np } != true
              && heard.contains { $0.contains("com.apple.Notes (pid \(np)) quit") }, "\(heard) \(String(describing: HostMarker.read(marker)))")
        hostRun { await e.quitAll() }
        check("row closed (\(how)): Margin's quit after it asks only TextEdit", w.calls.filter { $0 == "terminate \(np)" }.count == 1 && w.apps.values.allSatisfy { $0.bundle != "com.apple.TextEdit" })
    }
    do {
        // The same app opened again while its old instance is still finishing: that exit waited for, a new one started
        // (the dying one never hosted, nor taken for the person's).
        let (w, e, _) = world()
        _ = wired(e)
        _ = open(e, notes)
        let old = pid(w, "com.apple.Notes")
        w.quitsAfter["com.apple.Notes"] = 5
        hostRun { await e.close(notes.id) }
        w.quitsAfter = [:]
        check("reopen during its exit: (the old instance still finishing)", w.apps[old] != nil && e.exitingPids == [old])
        let lines = said { _ = open(e, notes) }
        let now = pid(w, "com.apple.Notes")
        check("reopen during its exit: waited for the old instance's exit, then a new one started and hosted as Margin's",
              e.isHosted(notes.id) && e.shown == notes.id && w.apps[old] == nil && now != old && now != 0 && e.launched[now] != nil && e.exitingPids.isEmpty
              && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 2 && lines.contains { $0.contains("its last instance's exit waited for") }, "\(w.calls.suffix(12)) \(lines.filter { $0.contains("Notes") })")
        hostRun { await e.quitAll() }
        check("reopen during its exit: nothing left", w.apps.isEmpty && clean(w))
    }
    do {
        // ...its process gone while NSWorkspace still lists it (2026-11-19, Journal: the open took the ended instance for
        // the person's, waited 2 s for a window, failed): an ended process is never the one an open uses.
        let (w, e, _) = world()
        _ = wired(e)
        _ = open(e, notes)
        let old = pid(w, "com.apple.Notes")
        w.quitsAfter["com.apple.Notes"] = 5
        w.listedAfterExit = ["com.apple.Notes"]
        hostRun { await e.close(notes.id) }
        w.quitsAfter = [:]
        let lines = said { _ = open(e, notes) }
        let now = w.apps.values.first { $0.bundle == "com.apple.Notes" }?.pid ?? 0
        check("reopen during its exit, still listed as it ends: a new instance started and hosted as Margin's, the ended one never used",
              e.isHosted(notes.id) && e.shown == notes.id && w.stale[old] != nil && now != old && now != 0 && e.launched[now] != nil
              && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 2 && !lines.contains { $0.contains("open with no window") }, "\(w.calls.suffix(12)) \(lines.filter { $0.contains("Notes") })")
        w.clearStale()
        hostRun { await e.quitAll() }
        check("reopen during its exit, still listed: nothing left", w.apps.isEmpty && clean(w))
    }
    do {
        // ...and the real system's own launch (2026-11-20, Weather: its exit heard, its launch refused 2 ms on because
        // NSWorkspace still listed it): only an instance whose process runs stops a launch.
        check("launch: command-line parsers outside the system apps get no AppKit defaults",
              !RealHostSystem.acceptsDefaults(URL(fileURLWithPath: "/Applications/Editor.app"))
              && !RealHostSystem.acceptsDefaults(URL(fileURLWithPath: "/System/Applications/../../Applications/Editor.app"))
              && RealHostSystem.acceptsDefaults(URL(fileURLWithPath: "/System/Applications/TextEdit.app")))
        let ended = HostApp(pid: 41, bundleId: "com.apple.weather", launchedAt: 1), live = HostApp(pid: 42, bundleId: "com.apple.weather", launchedAt: 2)
        check("launch: an instance still listed whose process ended doesn't stop a new launch; a live one does; none listed: nothing stops it",
              !RealHostSystem.blocksLaunch([ended], runs: { $0 == 42 }) && RealHostSystem.blocksLaunch([ended, live], runs: { $0 == 42 }) && !RealHostSystem.blocksLaunch([], runs: { _ in true }))
    }
    do {
        // ...and an old instance that doesn't quit (unsaved work): after `quitWait` it's Margin's again, reused (no
        // second launch), said once.
        let (w, e, _) = world()
        _ = wired(e)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, notes)
        let old = pid(w, "com.apple.Notes")
        w.apps[old]?.refusesQuit = true
        w.keepsWindows.insert("com.apple.Notes") // (never pressed: its quit is what it refuses)
        hostRun { await e.close(notes.id) }
        let r = open(e, notes)
        check("reopen of one that doesn't quit: Margin's again after 6 s, reused (never launched twice), said",
              r == .shown(notes.id, placed: true) && pid(w, "com.apple.Notes") == old && e.launched[old] != nil && e.exitingPids.isEmpty
              && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 1 && events.contains { if case .failed(_, .quit, _) = $0 { return true }; return false }, "\(String(describing: r)) \(events)")
        w.apps[old]?.refusesQuit = false
        hostRun { await e.quitAll() }
        check("reopen of one that doesn't quit: Margin's quit asks it again", w.apps[old] == nil && clean(w))
    }
    do {
        // Margin quits while a row's app is still finishing: not asked again, kept in the marker as asked; the next
        // launch asks again only if that same launch still runs.
        let (w, e, marker) = world()
        _ = wired(e)
        _ = open(e, notes)
        let old = pid(w, "com.apple.Notes")
        w.apps[old]?.refusesQuit = true
        w.keepsWindows.insert("com.apple.Notes") // (never pressed: its quit is what it refuses)
        hostRun { await e.close(notes.id) }
        hostRun { await e.quitAll() }
        let m = HostMarker.read(marker)
        check("Margin quits while a row's app finishes: asked once only, in the marker as asked", w.calls.filter { $0 == "terminate \(old)" }.count == 1 && m?.apps.map(\.pid) == [old] && m?.apps.first?.quitAsked == true,
              "\(w.calls) \(String(describing: m))")
        w.apps[old]?.refusesQuit = false
        let next = HostEngine(system: w, marker: marker, pid: 2)
        hostRun { await next.recover() }
        check("Margin quits while a row's app finishes: the next launch asks it again, the marker gone", w.calls.filter { $0 == "terminate \(old)" }.count == 2 && w.apps[old] == nil && !FileManager.default.fileExists(atPath: marker.path))
    }
    do {
        // ...the same at Margin's quit: asked once, never waited for; its window on its Desktop (not a private Space that
        // goes with Margin), at its own frame; the app in the marker as asked, so the next launch asks again.
        let (w, e, marker) = world()
        _ = wired(e)
        _ = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        w.apps[p]?.refusesQuit = true
        let t0 = w.clock
        let lines = said { hostRun { await e.quitAll() } }
        let took = w.clock - t0
        let m = HostMarker.read(marker)
        check("Margin quits, an app that doesn't quit: asked once, not waited for (\(Int(took * 1000)) ms), its window on its Desktop at its own frame",
              took < 1 && w.calls.filter { $0 == "terminate \(p)" }.count == 1 && w.apps[p] != nil && w.spaces(window: n) == [FakeHostWorld.desktop] && w.wins[n]?.frame == original
              && !lines.contains { $0.contains("didn't quit") } && lines.contains { $0.contains("still quitting on their own, not waited for: com.apple.FaceTime") },
              "\(took) \(w.calls) \(lines.filter { $0.contains("quit") })")
        check("Margin quits, an app that doesn't quit: the marker has it as asked, nothing else", m?.apps.map(\.pid) == [p] && m?.apps.first?.quitAsked == true && m?.windows.isEmpty == true && m?.marginSpace == nil,
              "\(String(describing: m))")
        // The next launch: that same launch still running is asked again (and still says no), the marker gone.
        let next = HostEngine(system: w, marker: marker, pid: 2)
        w.calls = []
        let again = said { hostRun { await next.recover() } }
        check("Margin quits, an app that doesn't quit: the next launch asks it again, says so, the marker gone",
              w.calls.contains("terminate \(p)") && !FileManager.default.fileExists(atPath: marker.path) && again.contains { $0.contains("1 app asked to quit at Margin's last quit: 1 still running") }, "\(w.calls) \(again)")
    }

    // ---- an app Margin quits: its window closed first whenever that's harmless for its next launch (it doesn't keep
    // its windows across a quit: macOS's default), so an iPad app's own quit doesn't wait out its 5 s watchdog
    // (2026-11-15: parked, given back to its Desktop, then asked to quit: 5 s, and its 561 read as a promotion) ----
    for path in ["parked", "shown"] {
        let (w, e, _) = world()
        _ = wired(e)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        w.axCurrentOnly = true
        if path == "parked" { w.axCurrentOnly = false; _ = open(e, notes); w.axCurrentOnly = true }
        check("iPad app at quit (\(path)): FaceTime \(path) before Margin quits", path == "parked" ? w.wins[n]?.priv != nil : e.shown == faceTime.id)
        w.calls = []
        let freezes = w.freezes
        let t0 = w.clock
        let lines = said { hostRun { await e.quitAll() } }
        let took = w.clock - t0
        check("iPad app at quit (\(path)): its window closed by its close button before it was asked to quit, \(path == "parked" ? "brought to the current Space first (under the freeze), never onto its Desktop" : "where it was")",
              at(w, "close \(n)") >= 0 && at(w, "close \(n)") < at(w, "terminate \(p)") && !w.calls.contains("move \(n) \(FakeHostWorld.desktop)")
              && (path == "shown" || (at(w, "move \(n) \(FakeHostWorld.marginSpace)") >= 0 && at(w, "move \(n) \(FakeHostWorld.marginSpace)") < at(w, "close \(n)") && w.freezes > freezes)), "\(w.calls)")
        check("iPad app at quit (\(path)): quit at once (\(Int(took * 1000)) ms in all, not its 5 s watchdog), its saved frame its own, nothing left",
              took < 1 && w.apps[p] == nil && w.saved["com.apple.FaceTime"] == original && w.privates.isEmpty && clean(w)
              && lines.contains { $0.contains("its window closed before its quit") } && !lines.contains { $0.contains("didn't quit") }, "\(took) \(w.calls) \(lines.filter { $0.contains("FaceTime") })")
        check("iPad app at quit (\(path)): never taken for a Dock app", !events.contains(.promoted(faceTime.id)), "\(events)")
    }
    do {
        // Its close button not taking (a sheet, Accessibility refusing): asked to quit with its window open (on its
        // Desktop), not waited for; its 561 (a background app now, as it quits) not taken for a promotion; out after its
        // own watchdog, on its own.
        let (w, e, _) = world()
        _ = wired(e)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        w.fail = ["close"]
        let t0 = w.clock
        let lines = said { hostRun { await e.quitAll() } }
        let took = w.clock - t0
        check("iPad app at quit, its close refused: asked to quit with its window open on its Desktop, not waited for (\(Int(took * 1000)) ms), its type change not a promotion",
              took < 1 && w.calls.contains("terminate \(p)") && w.apps[p] != nil && w.spaces(window: n) == [FakeHostWorld.desktop] && !events.contains(.promoted(faceTime.id))
              && lines.contains { $0.contains("its type changed (LaunchServices 561), now a background app, as it quits: not a Dock app") } && !lines.contains { $0.contains("didn't quit") },
              "\(took) \(events) \(lines.filter { $0.contains("FaceTime") })")
        hostRun { await w.sleep(5.1) }
        check("iPad app at quit, its close refused: out by its own watchdog after Margin's quit; its frame still its own", w.apps[p] == nil && w.saved["com.apple.FaceTime"] == original && w.frameAtQuit["com.apple.FaceTime"] == original)
    }
    // How the order affects the app's own exit, measured on the stand-in (an iPad app's quit as its logs show it): its
    // window closed first, out at once; kept (it keeps its windows across a quit: never closed first, taken home), out
    // after its own 5 s watchdog. Margin's quit takes well under a second either way: it never waits for the exit.
    var exits: [String: Double] = [:]
    for keeps in [false, true] {
        let (w, e, _) = world()
        _ = wired(e)
        _ = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        if keeps { w.keepsWindows = ["com.apple.FaceTime"] }
        let t0 = w.clock
        hostRun { await e.quitAll() }
        let took = w.clock - t0
        var out = w.apps[p] == nil ? 0.0 : -1
        while w.apps[p] != nil, w.clock - t0 < 10 { hostRun { await w.sleep(0.01) } }
        if out < 0 { out = w.clock - t0 }
        exits[keeps ? "kept" : "closed first"] = out
        check("close-first rule (\(keeps ? "keeps its windows: never closed, taken home" : "macOS's default: closed first")): Margin's quit \(Int(took * 1000)) ms, the app out \(Int(out * 1000)) ms after it",
              took < 1 && (keeps ? !w.calls.contains("close \(n)") && at(w, "move \(n) \(FakeHostWorld.desktop)") < at(w, "terminate \(p)") && at(w, "move \(n) \(FakeHostWorld.desktop)") >= 0 && out >= 5
                         : at(w, "close \(n)") >= 0 && at(w, "close \(n)") < at(w, "terminate \(p)") && out < 0.1), "\(w.calls)")
    }
    print("  (close-first rule, an iPad app's own exit after it's asked: closed first \(Int((exits["closed first"] ?? -1) * 1000)) ms, kept \(Int((exits["kept"] ?? -1) * 1000)) ms)")
    for keeps in [false, true] {
        // An AppKit app (Calculator) by the same rule: closed first unless it keeps its windows across a quit (then the
        // window it would reopen is never closed: taken home, asked to quit with it open).
        let (w, e, _) = world()
        _ = wired(e)
        _ = open(e, calculator)
        let p = pid(w, "com.apple.calculator"), n = window(w, "com.apple.calculator")
        if keeps { w.keepsWindows = ["com.apple.calculator"] }
        hostRun { await e.quitAll() }
        check("an AppKit app at quit (\(keeps ? "keeps its windows" : "macOS's default")): \(keeps ? "never closed first, taken home, asked to quit with it open" : "its window closed first, its frame its own, then asked to quit")",
              w.calls.contains("terminate \(p)") && w.apps[p] == nil && w.saved["com.apple.calculator"] == CGRect(x: 400, y: 300, width: 230, height: 408)
              && (keeps ? !w.calls.contains { $0.hasPrefix("close ") } && at(w, "move \(n) \(FakeHostWorld.desktop)") >= 0 : at(w, "close \(n)") >= 0 && at(w, "close \(n)") < at(w, "terminate \(p)")), "\(w.calls)")
    }

    // ---- Margin's quit: every host given back at once, no app's exit waited for ----
    do {
        // TextEdit and Notes full screen (one shown, one parked), FaceTime and Calculator in window mode, the person's
        // Phone, a Safari window a copy made; the window server's bounds 300 ms late (each window-mode frame given back
        // takes that: parked at the page area's frame, each is given back at the quit), Notes slow to finish its quit (3 s), Calculator's 5 s: the quit is the slowest host's time.
        let (w, e, marker) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 0)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        _ = wired(e)
        let phonePid = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        let phoneWindow = w.apps[phonePid]!.windows[0]
        let phoneFrame = w.wins[phoneWindow]?.frame ?? FakeHostWorld.defaultFrame
        for t in [faceTime, calculator, notes, textEdit, phone] { _ = open(e, t) }
        _ = open(e, .safariWindow(nil))
        _ = open(e, textEdit)
        w.frameLag = 0.3
        w.moveLag = 0.1 // (each move the bridge makes lands 100 ms late: every host's give-back takes a while)
        w.quitsAfter = ["com.apple.Notes": 3, "com.apple.calculator": 5]
        let started = Dictionary(uniqueKeysWithValues: ["com.apple.FaceTime", "com.apple.calculator", "com.apple.Notes", "com.apple.TextEdit"].map { ($0, pid(w, $0)) })
        check("at once: (six hosts, TextEdit shown)", e.hosts.count == 6 && e.shown == textEdit.id, "\(e.hosts.keys)")
        w.calls = []
        let t0 = w.clock
        let lines = said { hostRun { await e.quitAll() } }
        let took = w.clock - t0
        let each = lines.compactMap { line -> Int? in
            guard line.contains("closed (Margin quits) in "), let r = line.range(of: "closed (Margin quits) in ") else { return nil }
            return Int(line[r.upperBound...].prefix { $0.isNumber })
        }
        // (Interleaved: by the second app's ask to quit, at least three hosts' windows had steps of theirs done.)
        let terminates = w.calls.indices.filter { w.calls[$0].hasPrefix("terminate") }
        let second = terminates.count > 1 ? terminates[1] : 0
        let touched = Set(w.calls[..<second].compactMap { c -> String? in
            let parts = c.split(separator: " ")
            guard ["move", "close", "fullScreen", "frame"].contains(String(parts[0])), parts.count >= 3 else { return nil }
            return String(parts[0] == "move" ? parts[1] : parts[2])
        })
        print("  (Margin's quit with six hosts: \(Int(took * 1000)) ms; each host's give-back \(each) ms, \(each.reduce(0, +)) ms one after another)")
        check("at once: the quit in \(Int(took * 1000)) ms, about the slowest host's (\(each.max() ?? -1) ms), not their sum (\(each.reduce(0, +)) ms)",
              took < 0.6 && each.count == 6 && Double(each.reduce(0, +)) > took * 1000 * 1.5 && Double(each.max() ?? 0) >= took * 1000 - 30, "\(each) \(took)")
        check("at once: the hosts' steps interleaved (\(touched.count) windows had steps done by the second app's ask to quit)", touched.count >= 3, "\(w.calls)")
        check("at once: no app's exit waited for: Notes and Calculator still quitting as it ends, said; TextEdit and FaceTime out",
              w.apps[started["com.apple.Notes"]!] != nil && w.apps[started["com.apple.calculator"]!] != nil && w.apps[started["com.apple.TextEdit"]!] == nil && w.apps[started["com.apple.FaceTime"]!] == nil
              && lines.contains { $0.contains("still quitting on their own, not waited for: com.apple.Notes, com.apple.calculator") }, "\(lines.filter { $0.contains("quit:") })")
        check("at once: every window where it belongs: Notes' and Calculator's on their Desktop (closed first: none open), Phone back at its frame running, Safari's closed by its copy, no private Space, nothing left",
              w.apps[phonePid] != nil && w.spaces(window: phoneWindow) == [FakeHostWorld.desktop] && w.wins[phoneWindow]?.frame == phoneFrame && copy.closed.count == 1
              && w.privates.isEmpty && clean(w) && w.inMargin.isEmpty && w.freezes == w.reveals, "\(w.calls)")
        let m = HostMarker.read(marker)
        check("at once: the marker has only the apps still quitting, as asked", Set(m?.apps.map(\.bundleId) ?? []) == ["com.apple.Notes", "com.apple.calculator"] && m?.apps.allSatisfy { $0.quitAsked == true } == true && m?.windows.isEmpty == true,
              "\(String(describing: m))")
        hostRun { await w.sleep(5) }
        check("at once: the slow apps out on their own after", w.apps[started["com.apple.Notes"]!] == nil && w.apps[started["com.apple.calculator"]!] == nil)
    }

    // ---- the person's Phone given back at Margin's quit: each step condition-based and timed in the log ----
    for what in ["window mode, parked", "window mode, its frame refused", "full screen, parked", "full screen, its state unread", "full screen, refused"] {
        let (w, e, marker) = world()
        _ = wired(e)
        let full = what.hasPrefix("full screen")
        if full { w.notFullScreen.remove("com.apple.mobilephone") } // (a Dock app's window can go full screen)
        let p = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        let original = w.wins[n]?.frame ?? FakeHostWorld.defaultFrame
        _ = open(e, textEdit)
        _ = open(e, phone)
        let parked = what.hasSuffix("parked") || what.hasSuffix("unread")
        if parked { _ = open(e, textEdit) } // (Phone parked behind it; else shown, its frame refused as it's given back)
        check("person's Phone at quit (\(what)): \(parked ? "parked" : "shown"), \(full ? "full screen" : "in window mode")", (parked ? w.wins[n]?.priv != nil : e.shown == phone.id) && e.mode(of: phone.id) == (full ? .fullScreen : .window), "\(String(describing: e.mode(of: phone.id)))")
        w.axCurrentOnly = true
        if what.hasSuffix("its frame refused") { w.fail = ["frame"] }
        if what.hasSuffix("its state unread") { w.fullScreenUnread = [n] }
        if what.hasSuffix("refused") && full { w.fail = ["ax"] }
        w.calls = []
        let t0 = w.clock
        let lines = said { hostRun { await e.quitAll() } }
        let took = w.clock - t0
        let line = lines.first { $0.contains("app:com.apple.mobilephone closed (Margin quits)") } ?? ""
        let refused = what.hasSuffix("refused")
        check("person's Phone at quit (\(what)): given back in \(Int(took * 1000)) ms, never quit, on its Desktop\(refused ? "" : " at its frame, out of full screen")",
              took < (refused ? 0.7 : 0.3) && w.apps[p] != nil && !w.calls.contains("terminate \(p)") && w.spaces(window: n) == [FakeHostWorld.desktop] && w.privates.isEmpty
              && (refused || (w.bounds(window: n) == original && w.wins[n]?.fullScreen == false)), "\(took) \(w.calls) \(lines.filter { $0.contains("mobilephone") })")
        print("  (person's Phone at quit, \(what): given back in \(Int(took * 1000)) ms: \(line.components(separatedBy: " ms (").last.map { "(" + $0 } ?? line))")
        check("person's Phone at quit (\(what)): its steps timed in the log", line.contains(full ? "out of full screen " : "frame ") && line.contains("home "), line)
        let m = HostMarker.read(marker)
        let left = m?.windows.first { $0.number == n }
        let kept = what.hasSuffix("refused")
        check("person's Phone at quit (\(what)): \(kept ? "what isn't done (\(full ? "its exit from full screen" : "its frame")) in the marker for the next launch (the person's, its frame)" : "nothing of it in the marker")",
              kept ? left?.personApp == true && left?.frame == original && (full ? left?.member == true : left?.frameChanged == true) : left == nil, "\(String(describing: m))")
        if kept {
            // The next launch, Accessibility answering again: finished, the marker gone.
            w.fail = []
            w.current = FakeHostWorld.desktop // (Margin's window and Space went with it)
            let next = HostEngine(system: w, marker: marker, pid: 2)
            hostRun { await next.recover() }
            check("person's Phone at quit (\(what)): the next launch finishes it: out of full screen, at its frame, on its Desktop, still running, the marker gone",
                  w.wins[n]?.fullScreen == false && w.bounds(window: n) == original && w.spaces(window: n) == [FakeHostWorld.desktop] && w.apps[p] != nil && !FileManager.default.fileExists(atPath: marker.path), "\(w.calls.suffix(8))")
        }
    }

    // ---- placing a window: as soon as it's there, or as soon as it holds the size it took ----
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.maxSize["com.apple.FaceTime"] = CGSize(width: 1000, height: 700)
        _ = open(e, faceTime)
        let n = window(w, "com.apple.FaceTime")
        let page2 = CGRect(x: 320, y: 41, width: 1184, height: 933)
        w.calls = []
        let t0 = w.clock
        let ok = hostRun { await e.pageRectChanged(windowed(page2)) }
        let took = w.clock - t0
        check("window mode: placed at its own maximum: done once its size held for 100 ms (not a fixed 1.5 s), centred",
              ok == true && took < 0.3 && w.bounds(window: n) == CGRect(x: 412, y: 158, width: 1000, height: 700) && w.calls.count == 2, "\(took) s \(w.calls)")
        w.frameLag = 0.3 // (the window server's bounds 300 ms behind Accessibility)
        w.calls = []
        let t1 = w.clock
        let ok2 = hostRun { await e.pageRectChanged(windowed(page)) }
        check("window mode: the window server's bounds late: waited for (no second set), done as soon as they're there",
              ok2 == true && w.clock - t1 < 1.0 && w.bounds(window: n) == CGRect(x: 390, y: 158, width: 1000, height: 700) && w.calls.count == 2, "\(w.clock - t1) s \(w.calls)")
        hostRun { await e.quitAll() }
    }

    // ---- full screen that fails: backed out, then window mode ----
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.fail = ["fullScreen"] // (its AXFullScreen is settable, but no full-screen Space ever comes)
        let r = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        check("full screen fails: backed out, shown in window mode, fitted", r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .window && w.bounds(window: n) == page
              && w.wins[n]?.fullScreen == false && w.tiles.count == 1 && clean(w), "\(String(describing: r))")
        w.fail = []
        hostRun { await e.close(textEdit.id) }
        check("full screen fails: closed: its frame back, then quit", w.frameAtQuit["com.apple.TextEdit"] == original && w.apps[p] == nil && clean(w))
    }

    // ---- an app whose only window is minimized (Tirth, 2026-12-03): not shown, said so; brought back when asked ----
    do {
        let (w, e, _) = world()
        _ = wired(e)
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        _ = hostRun { await w.minimize(pid: p, window: n) }
        // (Notes shown first, the common case: it's parked for TextEdit's open and stays so, its card taking the page
        // area: host/show.rs `show_previous_after_open`.)
        _ = open(e, notes)
        let r = open(e, textEdit)
        guard case .failed(.minimized, let why) = r else { return check("minimized only: its open says minimized, its window can be brought back", false, "\(String(describing: r)) \(w.calls)") }
        check("minimized only: its open says minimized, its window can be brought back", why.contains("only minimized windows") && !e.isHosted(textEdit.id))
        check("minimized only: the one shown before stays parked, never shown again over the card", e.shown == nil && e.isHosted(notes.id), "\(String(describing: e.shown))")
        check("minimized only: the person's app left running, its window left minimized", w.apps[p] != nil && !w.calls.contains("terminate \(p)") && w.wins[n]?.minimized == true)
        let (restored, _) = hostRun { await e.restoreMinimized(textEdit) } ?? (false, "")
        check("minimized only: Show it here: its window brought back by Accessibility", restored && w.wins[n]?.minimized == false && w.calls.contains("restore \(n)"), "\(w.calls)")
        let again = open(e, textEdit)
        check("minimized only: then its item shown: hosted", again == .shown(textEdit.id, placed: true), "\(String(describing: again))")
        hostRun { await e.quitAll() }
    }
    do {
        // Its window's AXMinimized can't be set: said so, no way back offered; asking anyway changes nothing.
        let (w, e, _) = world()
        _ = wired(e)
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        _ = hostRun { await w.minimize(pid: p, window: n) }
        w.unrestorable.insert(n)
        let r = open(e, textEdit)
        guard case .failed(.minimizedFixed, _) = r else { return check("minimized only, can't be brought back: said so", false, "\(String(describing: r))") }
        let (restored, why) = hostRun { await e.restoreMinimized(textEdit) } ?? (true, "")
        check("minimized only, can't be brought back: said so, still minimized, running", !restored && !why.isEmpty && w.wins[n]?.minimized == true && w.apps[p] != nil, why)
        hostRun { await e.quitAll() }
    }

    // ---- an app the person opened (Phone, its Dock icon), its window on their Desktop ----
    do {
        let (w, e, marker) = world()
        let h = wired(e)
        let p = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        w.axCurrentOnly = true // (its window on the Desktop: Accessibility doesn't list it while Margin's Space is current)
        let r = open(e, phone)
        check("person's app: Phone, already running, hosted (not refused), fitted, in window mode", r == .shown(phone.id, placed: true) && e.mode(of: phone.id) == .window && w.bounds(window: n) == page, "\(String(describing: r)) \(w.calls)")
        check("person's app: never started again, its Dock icon left, not Margin's to quit", !w.calls.contains { $0.hasPrefix("launch") } && w.apps[p]?.policy == .regular && e.launched.isEmpty)
        check("person's app: found by the window server, brought into Margin's Space before Accessibility sets anything", at(w, "move \(n) \(FakeHostWorld.marginSpace)") >= 0 && at(w, "move \(n) \(FakeHostWorld.marginSpace)") < last(w, "frame \(n)") && h.above.last == .some(n))
        let m = HostMarker.read(marker)?.windows.first
        check("person's app: the marker says it's the person's, its launch, its frame and its Desktop", m?.personApp == true && m?.appLaunchedAt == w.apps[p]?.launchedAt && m?.frame == original && m?.originalSpace == FakeHostWorld.desktop && HostMarker.read(marker)?.apps.isEmpty == true)
        w.calls = []
        hostRun { await e.close(phone.id) }
        check("person's app: closed: its frame given back (on the current Space), then back on its Desktop, still running, never quit",
              w.wins[n]?.frame == original && w.spaces(window: n) == [FakeHostWorld.desktop] && w.apps[p] != nil && !w.calls.contains("terminate \(p)")
              && at(w, frameCall(n, original)) >= 0 && at(w, frameCall(n, original)) < at(w, "move \(n) \(FakeHostWorld.desktop)") && w.saved["com.apple.mobilephone"] == original, "\(w.calls)")
        check("person's app: nothing left: no private Space, the marker gone, Margin's window kept below nothing", w.privates.isEmpty && clean(w) && !FileManager.default.fileExists(atPath: marker.path) && h.above.last == .some(nil))
    }
    // ---- the person's app open with a window of theirs, its open asking first (Tirth, 2026-12-07; host/acquire.rs
    // `asks_first`): nothing of it moved or changed, `.outside`; the card's Open in Margin (no asking): taken as before ----
    do {
        let (w, e, _) = world()
        _ = wired(e)
        let p = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        w.axCurrentOnly = true
        let r = hostRun { await e.open(app: phone, in: tiled(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace, asksFirst: true) }
        guard case .failed(.outside, _)? = r else { return check("asked first: its open fails outside", false, "\(String(describing: r))") }
        check("asked first: nothing of it touched (not moved, framed, hosted or quit), Margin's Space as it was",
              w.calls.isEmpty && w.wins[n]?.frame == nil && w.spaces(window: n) == [FakeHostWorld.desktop] && !e.isHosted(phone.id) && e.shown == nil
              && w.inMargin.isEmpty && clean(w) && w.apps[p] != nil, "\(w.calls)")
        let again = open(e, phone)
        check("Open in Margin (not asking): taken in as before", again == .shown(phone.id, placed: true) && w.bounds(window: n) == page, "\(String(describing: again)) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        // Its only window one its reopen made (the person's app running with none): Margin's own, taken though it asks.
        let (w, e, _) = world()
        w.keepsClosed = ["com.apple.FaceTime"]
        let p = w.start("com.apple.FaceTime", policy: .regular, windows: 1)
        for n in w.apps[p]?.windows ?? [] { w.closeWindow(n) }
        var made: Int?
        w.onReopen = { pid in
            let n = w.nextWindow
            w.nextWindow += 1
            var win = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
            win.canFullScreen = false
            w.wins[n] = win
            w.apps[pid]?.windows.append(n)
            made = n
            return n
        }
        let r = hostRun { await e.open(app: faceTime, in: tiled(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace, asksFirst: true) }
        check("asked first, its only window made by Margin's reopen: hosted, never asked", r == .shown(faceTime.id, placed: true) && made != nil && e.hosts[faceTime.id]?.window == made,
              "\(String(describing: r)) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    // ---- the person's own open of an app it hosts, its window parked (Tirth, 2026-12-07; host/gone.rs `to_margin`):
    // Margin brought in front with it, unless it's shown, another app's in front by then, or a window of it is outside ----
    do {
        let (w, e, _) = world()
        _ = wired(e)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        e.frontChanged(p) // (Margin's own show of it: it's shown, nothing)
        _ = open(e, notes) // (parked behind another)
        let other = pid(w, "com.apple.Notes")
        // (What's queued run: the look's turn, then the barrier's, twice over.)
        func settle() { for _ in 0..<2 { _ = hostRun { await e.repairCutOrder(0) } } }
        settle()
        let forward = { events.filter { $0 == .broughtForward(textEdit.id) }.count }
        check("Margin's own show of an app: never taken for the person's open", forward() == 0, "\(events)")
        w.front = p
        e.frontChanged(p)
        settle()
        check("its parked app made the front one by the person: Margin brought in front with it, once", forward() == 1, "\(events)")
        e.frontChanged(p)
        w.front = other
        settle()
        check("another app in front by the time it's looked at: nothing", forward() == 1, "\(events)")
        // (Another window of its app, then the person's open of it: Margin's Dock-click path.)
        func another(in spaces: [UInt64]) {
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: p, spaces: spaces)
            w.apps[p]?.windows.append(n)
            w.front = other
            e.frontChanged(other)
            settle()
            w.front = p
            e.frontChanged(p)
            settle()
        }
        another(in: []) // (an off-screen or helper window: real Mac 2026-12-07, Notes' and Music's)
        check("another window of it in no Space (the window server lists none): still brought in front with it", forward() == 2, "\(events)")
        another(in: [FakeHostWorld.marginSpace])
        check("another window of it in Margin's own Space: still brought in front with it", forward() == 3, "\(events)")
        another(in: [FakeHostWorld.desktop])
        check("a window of it outside Margin: left to macOS", forward() == 3, "\(events)")
        // (Brought in front from another Space, a Desktop: Margin's Space made the current one, its item shown there. The
        // real screen, 2026-12-07: Margin made the front app alone left the display on the Desktop.)
        w.current = FakeHostWorld.desktop
        w.calls = []
        check("Margin brought in front from the Desktop: its Space made the current one", e.showSpace(of: FakeHostWorld.marginWindow) && w.current == FakeHostWorld.marginSpace, "\(w.calls)")
        w.calls = []
        check("already on Margin's Space: nothing changed", e.showSpace(of: FakeHostWorld.marginWindow) && w.calls.isEmpty, "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        // Phone parked behind a full-screen app, then Margin quits: back on its Desktop as it was, running.
        let (w, e, _) = world()
        _ = wired(e)
        let p = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        w.axCurrentOnly = true
        _ = open(e, phone)
        w.axCurrentOnly = false
        _ = open(e, notes)
        w.axCurrentOnly = true
        check("person's app parked: in a private Space as it is, at the page area's frame (given back only with it)", w.wins[n]?.priv != nil && w.wins[n]?.frame == page)
        hostRun { await e.quitAll() }
        check("person's app parked, Margin quits: back on its Desktop at its frame, still running; the app Margin started quit",
              w.spaces(window: n) == [FakeHostWorld.desktop] && w.wins[n]?.frame == original && w.apps[p] != nil && !w.calls.contains("terminate \(p)") && w.running(bundleId: "com.apple.Notes").isEmpty && w.privates.isEmpty && clean(w))
    }
    do {
        // The person's app whose window can go full screen: hosted full screen, given back out of it, on its Desktop.
        let (w, e, _) = world()
        let h = wired(e)
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        w.axCurrentOnly = true
        let r = open(e, textEdit)
        check("person's app that can go full screen: read in Margin's Space, then a member there, fitted", r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .fullScreen && w.inMargin == [n] && w.wins[n]?.member == true && w.bounds(window: n) == page && h.above.last == .some(n),
              "\(String(describing: r)) \(w.calls)")
        _ = open(e, notes) // (parked behind another)
        hostRun { await e.close(textEdit.id) }
        check("person's app that can go full screen: closed while parked: out of full screen, on its Desktop, its frame as it was, running",
              w.wins[n]?.fullScreen == false && w.spaces(window: n) == [FakeHostWorld.desktop] && w.wins[n]?.priv == nil && (w.wins[n]?.frame ?? original) == original && w.apps[p] != nil && !w.calls.contains("terminate \(p)") && clean(w), "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        // The real Mac, 2026-11-26 10:43:12.700: the person's own window of their app, made before the one Margin hosts,
        // ordered into Margin's Space by its app (Safari's activation ordering its restored window under the hosted one):
        // put back on its Desktop by the reconciler, never closed or parked, its frame untouched; the hosted one stays.
        let (w, _, marker) = world()
        // (Accessibility read as on the real Mac, the current Space's windows: a window in Margin's Space Accessibility
        // hasn't read is never taken for the person's own, as it may be its app's sheet or alert.)
        let e = HostEngine(system: w, marker: marker, pid: 1, observation: FakeObservation(w))
        e.options.privateRetire = 0
        e.observer.schedule = { _, run in run() }
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 2)
        let older = w.apps[p]!.windows[0], newer = w.apps[p]!.windows[1]
        w.main[p] = newer // (the one the person was using: Margin hosts it)
        let r = open(e, textEdit)
        w.axCurrentOnly = true
        let hosted = e.hosts[textEdit.id]?.window
        w.clock += e.options.lateWatch
        func polls(_ n: Int) { for _ in 0..<n { w.clock += 0.25; e.poll(); _ = hostRun { await w.sleep(0.001); return true } } }
        polls(2)
        let frame = w.wins[older]?.frame
        w.wins[older]?.spaces = [FakeHostWorld.marginSpace] // (its app orders it in under the hosted one)
        w.calls = []
        polls(8)
        check("person's app: their own older window its app ordered into Margin's Space: back on its Desktop (never closed, never parked, its frame as it was), the hosted one still shown",
              r == .shown(textEdit.id, placed: true) && hosted == newer && older < newer && w.spaces(window: older) == [FakeHostWorld.desktop] && w.wins[older]?.priv == nil
              && w.wins[older]?.frame == frame && w.apps[p]?.windows.contains(older) == true && w.calls.contains("move \(older) \(FakeHostWorld.desktop)")
              && !w.calls.contains { $0.hasPrefix("close \(older)") } && e.shown == textEdit.id && w.spaces(window: newer) == [FakeHostWorld.marginSpace],
              "\(String(describing: r)) hosted \(String(describing: hosted)) older \(older) \(String(describing: w.wins[older])) \(w.calls) model: \(e.observer.model.apps[p].map { $0.windows.values.sorted { $0.number < $1.number }.map { "\($0.number) \($0.kind) (\($0.why)) \($0.place)" } } ?? [])")
        hostRun { await e.quitAll() }
    }
    do {
        // The person's window already full screen in a Space of its own: left alone.
        let (w, e, _) = world()
        w.jumpOnFullScreen = false
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        w.applyFullScreen(pid: p, window: n, true)
        let theirs = w.spaces(window: n) ?? []
        w.calls = []
        let r = open(e, textEdit)
        check("person's app already full screen in its own Space: not hosted, said why, its window never touched", { if case .failed(.fullScreen, let why)? = r { return why.contains("already in full screen") }; return false }()
              && !w.calls.contains { $0.hasPrefix("move") || $0.hasPrefix("fullScreen") || $0.hasPrefix("frame") || $0.hasPrefix("tile") } && w.spaces(window: n) == theirs && w.wins[n]?.fullScreen == true && w.apps[p] != nil, "\(String(describing: r)) \(w.calls)")
    }

    for split in [false, true] {
        let (w, e, _) = world()
        w.tilesOn = true
        w.jumpOnFullScreen = false
        w.axCurrentOnly = true
        let pid = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = w.apps[pid]!.windows[0]
        w.applyFullScreen(pid: pid, window: n, true)
        let original = w.spaces(window: n)!.first!
        if split { w.tiles[original]?.append(999999) }
        w.calls = []
        let result = hostRun { await e.open(app: textEdit, in: tiled(), marginWindow: FakeHostWorld.marginWindow,
                                            marginSpace: FakeHostWorld.marginSpace, takeOutside: true, wanted: { true }) }
        if split {
            check("Open in Margin: an outside split is never dismantled", !e.isHosted(textEdit.id)
                  && w.spaces(window: n) == [original] && w.wins[n]?.fullScreen == true && w.calls.isEmpty, "\(w.calls)")
        } else {
            let hosted = e.isHosted(textEdit.id) && e.hosts[textEdit.id]?.window == n && e.shown == textEdit.id
            hostRun { await e.close(textEdit.id) }
            check("Open in Margin: a solo full-screen document returns to the Desktop alive when its row closes",
                  hosted && w.apps[pid] != nil && w.spaces(window: n) == [FakeHostWorld.desktop]
                  && w.wins[n]?.fullScreen == false && w.current == FakeHostWorld.marginSpace && clean(w),
                  "\(String(describing: result)) \(w.calls)")
        }
    }

    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let pid = e.hosts[textEdit.id]?.pid ?? 0
        let original = e.hosts[textEdit.id]?.window ?? 0
        let other = w.nextWindow
        w.nextWindow += 1
        w.wins[other] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop], frame: FakeHostWorld.defaultFrame)
        w.apps[pid]?.windows.append(other)
        w.calls = []
        hostRun { await e.close(textEdit.id); await e.quitAll() }
        check("closing an app with a second desktop document releases it even across Margin's quit",
              !e.isHosted(textEdit.id) && w.apps[pid] != nil && w.spaces(window: original) == [FakeHostWorld.desktop]
              && w.spaces(window: other) == [FakeHostWorld.desktop] && w.wins[other]?.frame == FakeHostWorld.defaultFrame
              && !w.calls.contains("quit \(pid)") && clean(w), "\(w.calls)")
    }

    // ---- Margin's window leaving full screen while a window is shown ----
    do {
        let (w, e, _) = world()
        let h = wired(e)
        _ = open(e, faceTime)
        let n = window(w, "com.apple.FaceTime")
        w.axCurrentOnly = true
        hostRun { await e.parkShown(why: "Margin's window left full screen") }
        check("window mode: Margin's window leaving full screen: parked as it is (at the page area's frame), nothing shown", w.wins[n]?.priv != nil && w.wins[n]?.frame == page && e.shown == nil && h.above.last == .some(nil))
        let again = open(e, faceTime)
        check("window mode: shown again: back at the page area", again == .shown(faceTime.id, placed: true) && w.bounds(window: n) == page && h.above.last == .some(n))
        hostRun { await e.quitAll() }
    }

    // ---- the restore always runs before an app Margin started is quit, whatever the path ----
    let paths = ["closed while shown", "closed while parked", "Margin quits while shown", "Margin quits while parked", "parked as Margin left full screen, then quit",
                 "a failed switch that couldn't park it, then quit", "its own show failing", "the next launch after a crash"]
    for path in paths {
        let (w, e, marker) = world()
        _ = wired(e)
        _ = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        w.axCurrentOnly = true
        switch path {
        case "closed while shown": hostRun { await e.close(faceTime.id) }
        case "closed while parked": w.axCurrentOnly = false; _ = open(e, notes); w.axCurrentOnly = true; hostRun { await e.close(faceTime.id) }
        case "Margin quits while shown": hostRun { await e.quitAll() }
        case "Margin quits while parked": w.axCurrentOnly = false; _ = open(e, notes); w.axCurrentOnly = true; hostRun { await e.quitAll() }
        case "parked as Margin left full screen, then quit": hostRun { await e.parkShown(why: "test") }; hostRun { await e.quitAll() }
        case "a failed switch that couldn't park it, then quit":
            w.axCurrentOnly = false
            w.fail = ["park"]
            let r = open(e, notes)
            w.fail = []
            check("restore before quit: \(path): the switch failed, FaceTime still shown at the page area", { if case .failed? = r { return true }; return false }() && e.shown == faceTime.id && w.bounds(window: n) == page, "\(String(describing: r))")
            w.axCurrentOnly = true
            hostRun { await e.quitAll() }
        case "its own show failing":
            hostRun { await e.close(faceTime.id) }
            w.fail = ["moveIn"]
            let r = open(e, faceTime)
            w.fail = []
            check("restore before quit: \(path): failed, given back", { if case .failed(.windowMode, _)? = r { return true }; return false }() && w.apps.isEmpty, "\(String(describing: r))")
        default: // a crash: Margin's Space goes with it, its window in no Space; the next launch reads the marker
            w.onAppQuit = nil
            w.tiles[FakeHostWorld.marginSpace] = nil
            w.wins[n]?.spaces = []
            w.current = FakeHostWorld.desktop
            let next = HostEngine(system: w, marker: marker, pid: 2)
            hostRun { await next.recover() }
        }
        hostRun { await e.quitAll() } // (whatever else is hosted: the next check's "nothing left")
        let started = w.running(bundleId: "com.apple.FaceTime")
        check("restore before quit: \(path): FaceTime's frame was the one it had when it was asked to quit, and that's what it saved",
              w.frameAtQuit["com.apple.FaceTime"] == original && w.saved["com.apple.FaceTime"] == original && started.isEmpty && w.apps[p] == nil, "\(String(describing: w.frameAtQuit)) \(w.calls.suffix(8))")
        check("restore before quit: \(path): nothing left", w.privates.isEmpty && clean(w) && !FileManager.default.fileExists(atPath: marker.path), "\(w.privates) \(w.tiles)")
    }

    // ---- a crash with the person's app shown in window mode: given back at the next launch, never quit ----
    do {
        let (w, e, marker) = world()
        _ = wired(e)
        let p = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        _ = open(e, faceTime) // (Margin's: parked once Phone is shown)
        let f = window(w, "com.apple.FaceTime"), fp = pid(w, "com.apple.FaceTime")
        w.axCurrentOnly = true
        _ = open(e, phone)
        check("crash: (Phone shown at the page area, FaceTime parked at the page area's frame, its own in the marker)", w.bounds(window: n) == page && w.wins[f]?.priv != nil && w.wins[f]?.frame == page)
        w.onAppQuit = nil
        w.tiles[FakeHostWorld.marginSpace] = nil
        w.wins[n]?.spaces = []
        w.current = FakeHostWorld.desktop
        w.calls = []
        let next = HostEngine(system: w, marker: marker, pid: 2)
        hostRun { await next.recover() }
        check("crash: the person's Phone back on its Desktop at its frame, still running, never quit", w.spaces(window: n) == [FakeHostWorld.desktop] && w.wins[n]?.frame == original && w.apps[p] != nil
              && !w.calls.contains("terminate \(p)") && w.saved["com.apple.mobilephone"] == original, "\(w.calls)")
        check("crash: FaceTime (Margin's) out of its private Space and quit at its own frame", w.apps[fp] == nil && w.frameAtQuit["com.apple.FaceTime"] == original && w.privates.isEmpty && !FileManager.default.fileExists(atPath: marker.path), "\(w.calls)")
    }
    do {
        // A pid used again by another launch of the person's app: never moved or resized for the old one.
        let (w, _, marker) = world()
        let p = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        var m = HostMarker(pid: 1, marginSpace: FakeHostWorld.marginSpace)
        m.windows = [HostMarker.Window(number: w.apps[p]!.windows[0], pid: p, ownSafariWindow: false, privateSpace: nil, fullScreenSpace: nil, appLaunchedAt: 5, mode: .window,
                                       bundleId: "com.apple.mobilephone", personApp: true, frame: CGRect(x: 1, y: 2, width: 300, height: 300), originalSpace: FakeHostWorld.desktop, frameChanged: true)]
        _ = m.write(marker)
        let next = HostEngine(system: w, marker: marker, pid: 2)
        hostRun { await next.recover() }
        check("crash: a marker's window of another launch (its pid used again): never moved or resized", !w.calls.contains { $0.hasPrefix("move") || $0.hasPrefix("frame") || $0.hasPrefix("terminate") } && !FileManager.default.fileExists(atPath: marker.path), "\(w.calls)")
    }
    check("host marker: a window-mode window's fields written and read back", {
        var m = HostMarker(pid: 3, marginSpace: 9)
        m.windows = [HostMarker.Window(number: 5, pid: 4, ownSafariWindow: false, privateSpace: nil, fullScreenSpace: nil, mode: .window, bundleId: "b", personApp: true, frame: CGRect(x: 1, y: 2, width: 3, height: 4), originalSpace: 1, frameChanged: true, resizable: false)]
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("margin-host-marker-\(UUID().uuidString)/\(HostMarker.fileName)")
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        return m.write(url) && HostMarker.read(url) == m
    }())
}

func hostLayoutTests() {
    let area = CGRect(x: 0, y: 33, width: 1512, height: 949)
    let p = HostPlacement(page: CGRect(x: 280, y: 41, width: 1224, height: 933), area: area)
    let plan = HostLayout.plan(p)
    check("host layout: a hosted window's own Space reserves the page area's four edges", plan == SlotEdges(left: 280, right: 8, top: 8, bottom: 8), "\(String(describing: plan))")
    check("host layout: the same placement, the same plan, every time (nothing read from the windows)", (0..<5).allSatisfy { _ in HostLayout.plan(p) == plan })
    check("host layout: the page area the whole display: nothing reserved", HostLayout.plan(HostPlacement(page: area, area: area)) == .zero)
    check("host layout: fractions taken to whole points (a fractional reservation takes a window out of full screen)", HostLayout.plan(HostPlacement(page: CGRect(x: 280.4, y: 41.6, width: 1224, height: 933), area: area)) == SlotEdges(left: 280, right: 8, top: 9, bottom: 7))
    check("host layout: a page area past the display can't be reached", HostLayout.plan(HostPlacement(page: CGRect(x: 280, y: 20, width: 1224, height: 900), area: area)) == nil)
    check("host layout: on a display left of the main one: in its coordinates", HostLayout.plan(HostPlacement(page: CGRect(x: -1652, y: 8, width: 1644, height: 1064), area: CGRect(x: -1920, y: 0, width: 1920, height: 1080))) == SlotEdges(left: 268, right: 8, top: 8, bottom: 8))
    check("host ids: an app by its bundle id, Safari's default profile by name, another profile never", HostTarget.app("com.apple.Notes").id.description == "app:com.apple.Notes" && HostTarget.safariWindow(nil).id.description == "safari:default"
          && !HostTarget.safariWindow("Personal").id.description.contains("Personal") && HostTarget.safariWindow("A").id != HostTarget.safariWindow("B").id)
    var m = HostMarker(pid: 3, marginSpace: 9)
    m.apps = [HostMarker.App(pid: 4, bundleId: "x", launchedAt: 1.5)]
    m.windows = [HostMarker.Window(number: 5, pid: 4, ownSafariWindow: false, privateSpace: 6, fullScreenSpace: nil)]
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("margin-host-marker-\(UUID().uuidString)/\(HostMarker.fileName)")
    check("host marker: written and read back", m.write(url) && HostMarker.read(url) == m)
    try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
    // The toolbar trace (HostEngine.traceToolbars): Safari's full-screen toolbar window, 52 pt, resting with its bottom
    // at its window's top (y -11 for a window at y 41), out over the page when shown below the menu bar or at its place.
    let win = CGRect(x: 260, y: 41, width: 1244, height: 933)
    let resting = CGRect(x: 260, y: -11, width: 1244, height: 52)
    check("toolbar trace: Safari's toolbar resting above its window is its own", WindowKinds.toolbarOf(resting, window: win)
          && HostEngine.toolbarState(resting, alpha: 1, layer: 0, onScreen: true, window: win).hasPrefix("resting above its window"))
    check("toolbar trace: shown in the menu bar's place (y 0) or below it (y 33): out over the page",
          WindowKinds.toolbarOf(CGRect(x: 260, y: 0, width: 1244, height: 52), window: win) && HostEngine.toolbarState(CGRect(x: 260, y: 0, width: 1244, height: 52), alpha: 1, layer: 0, onScreen: true, window: win).hasPrefix("OUT over its window by 11 pt")
          && HostEngine.toolbarState(CGRect(x: 260, y: 33, width: 1244, height: 52), alpha: 1, layer: 0, onScreen: true, window: win).hasPrefix("OUT over its window by 44 pt"))
    check("toolbar trace: alpha, layer and on screen in what's said (a fade or a reorder is a change too)",
          HostEngine.toolbarState(resting, alpha: 0.5, layer: 3, onScreen: false, window: win) != HostEngine.toolbarState(resting, alpha: 1, layer: 0, onScreen: true, window: win))
    check("toolbar trace: another window's strip (not at its left edge, nor its width, or far down) isn't its toolbar",
          !WindowKinds.toolbarOf(CGRect(x: 0, y: 0, width: 1512, height: 88), window: win) && !WindowKinds.toolbarOf(CGRect(x: 260, y: 400, width: 1244, height: 52), window: win))
}

func hostCallsTests() {
    // A step down held for an app names the build of Margin that made it: another build tries the app's best route
    // again (the core's routes.rs), the same build keeps it; with no routes.json yet, the first hold names this build.
    do {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("margin-routes-\(UUID().uuidString)")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let url = dir.appendingPathComponent("routes.json")
        let all: [HostRoute] = [.tiles, .members, .window]
        let first = HostCore()
        first.loadRoutes(from: url, margin: "build a")
        _ = first.stepDown(now: 1, bundle: "b", version: "1", from: .tiles, available: all, why: "loop")
        first.saveRoutes(to: url)
        let same = HostCore()
        same.loadRoutes(from: url, margin: "build a")
        let other = HostCore()
        other.loadRoutes(from: url, margin: "build b")
        check("routes: a hold kept by the build of Margin that made it, tried again by another build",
              same.route(bundle: "b", version: "1", available: all).route == .members && other.route(bundle: "b", version: "1", available: all).route == .tiles,
              "\(same.route(bundle: "b", version: "1", available: all)) \(other.route(bundle: "b", version: "1", available: all))")
        check("routes: this build named (a version, a build and when it was made)", HostCore.marginBuild.split(separator: " ").count >= 3, HostCore.marginBuild)
    }
    // The engine's OS-neutral waits: the core's (host/waits.rs), every one the Options' default.
    do {
        let o = HostEngine.Options()
        let waits = HostCore.shared.constants["waits"] as? [String: NSNumber] ?? [:]
        let mine: [String: Double] = ["launchWait": o.launchWait, "keysEvery": o.keysEvery, "keysWait": o.keysWait, "windowWait": o.windowWait,
            "personWindowWait": o.personWindowWait, "serverAfter": o.serverAfter, "unhideWait": o.unhideWait, "reopenAfter": o.reopenAfter,
            "reopenWait": o.reopenWait, "forwardWait": o.forwardWait, "quitWait": o.quitWait, "quitHeldWait": o.quitHeldWait, "closeWait": o.closeWait,
            "closePressWait": o.closePressWait, "lateWatch": o.lateWatch, "orderWait": o.orderWait, "windowPlaceWait": o.windowPlaceWait,
            "placeSettle": o.placeSettle, "sidebarCover": Double(o.sidebarCover), "every": o.every, "tolerance": Double(o.tolerance)]
        check("host waits: the Options' OS-neutral defaults are the core's, all 21", waits.count == 21 && mine.allSatisfy { waits[$0.key]?.doubleValue == $0.value },
              "\(waits) \(mine)")
    }
    let base = PrivateCalls.evaluate(FakePrivateResolver())
    let all = HostCalls.evaluate(HostFakeResolver(), base: base)
    check("host calls: all there: the host and outside opens on", all.host && all.opens && all.missing.isEmpty && all.mismatched.isEmpty, "\(all)")
    check("host calls: the counts", all.functionsFound == 12 && all.functionsTotal == 12 && all.selectorsFound == 2 && all.selectorsTotal == 2, "\(all)")
    check("host calls: the launch line", all.line(build: "26B131") == "private calls (host) on 26B131: host ok (12/12 functions and keys, 2/2 selectors, encodings ok); outside opens ok; tiles ok; anchors ok; panes active ok", all.line(build: "26B131"))
    // The anchors are a part of their own: the create-tile class missing or its encoding changed turns them off, never the tiles.
    do {
        let r = HostFakeResolver()
        r.tileClasses.remove(HostCalls.createTileClass)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no create-tile class: the tiles on, the anchors off", a.tiles && !a.anchors && (a.reasons["anchors"] ?? "").contains("missing"), "\(a)")
        let r2 = HostFakeResolver()
        r2.encodings[HostCalls.anchorSelectors[1].label] = "v16@0:8"
        let a2 = HostCalls.evaluate(r2, base: base)
        check("host calls: the create-tile perform's encoding changed (no answer): the tiles on, the anchors off", a2.tiles && !a2.anchors && (a2.reasons["anchors"] ?? "").contains("encoding changed"), "\(a2)")
    }
    check("host calls: the tiles on (live resize)", all.tiles && all.reasons["tiles"] == nil, "\(all)")
    // The tiles are a part of their own: anything of theirs missing or changed turns them off, never the host.
    check("host calls: the native pair is available", all.directTiles)
    for name in HostCalls.directFunctions {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(name) disables only the native pair", a.host && a.tiles && !a.directTiles)
    }
    for name in HostCalls.tileFunctions {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(name): the host on, the tiles off", a.host && !a.tiles && !a.directTiles && a.reasons["tiles"] == "\(name) missing", "\(a)")
    }
    for cls in HostCalls.tileClasses {
        let r = HostFakeResolver()
        r.tileClasses.remove(cls)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(cls): the host on, the tiles off", a.host && !a.tiles && (a.reasons["tiles"] ?? "").contains("\(cls) missing"), "\(a)")
    }
    for sel in HostCalls.tileSelectors {
        let r = HostFakeResolver()
        r.encodings[sel.label] = "@24@0:8Q16"
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: \(sel.label)'s encoding changed: the host on, the tiles off", a.host && !a.tiles && (a.reasons["tiles"] ?? "").contains("encoding changed"), "\(a)")
    }
    do {
        let r = HostFakeResolver()
        r.functions.remove(HostCalls.skyFunctions[1])
        check("host calls: the host off: the tiles off with it", !HostCalls.evaluate(r, base: base).tiles && HostCalls.evaluate(r, base: base).reasons["tiles"] == "the host is off")
    }
    for name in HostCalls.skyFunctions + HostCalls.launchFunctions + HostCalls.launchKeys {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(name): the host off", !a.host && !a.opens && a.missing == [name] && a.reasons["host"] == "\(name) missing", "\(a)")
    }
    for name in HostCalls.noteFunctions {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no \(name): the host on, outside opens off", a.host && !a.opens && a.reasons["outside opens"] == "\(name) missing", "\(a)")
    }
    do {
        let r = HostFakeResolver()
        r.hasClass = false
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: no destroy class: the host off", !a.host && a.missing == [HostCalls.destroyClass], "\(a)")
    }
    for s in HostCalls.selectors {
        let r = HostFakeResolver()
        r.encodings[s.label] = "@32@0:8Q16Q24"
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: \(s.label)'s encoding changed: the host off", !a.host && a.mismatched == [s.label] && (a.reasons["host"] ?? "").contains("encoding changed"), "\(a)")
    }
    do {
        let r = HostFakeResolver()
        r.frameworks.remove(.launchServices)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: LaunchServices didn't open: the host off", !a.host && (a.reasons["host"] ?? "").contains("LaunchServices"), "\(a)")
    }
    for (part, off) in [("park", { (b: inout PrivateCalls.Availability) in b.park = false }), ("slot", { $0.slot = false }), ("geometry", { $0.geometry = false }), ("spaces", { $0.spaces = false })] {
        var b = base
        off(&b)
        let a = HostCalls.evaluate(HostFakeResolver(), base: b)
        check("host calls: PrivateCalls' \(part) part off: the host off", !a.host && a.reasons["host"] == "the \(part) part is off", "\(a)")
    }
    let wrappers = HostPrivate(resolver: HostFakeResolver(), availability: all)
    check("host calls: the wrappers refuse under MARGIN_APP_TESTS", wrappers.refuses && wrappers.spaceType(5) == nil
          && !wrappers.destroyFullScreenSpace(5) && !wrappers.setCurrent(5, display: "Main")
          && !wrappers.launchDockless(URL(fileURLWithPath: "/Applications/TextEdit.app"), arguments: [], done: { _ in }) && wrappers.listen(pid: 1, heard: { _ in }) == nil
          && wrappers.tiles(of: 5) == nil && wrappers.values(of: 5) == nil && !wrappers.setValues(5, ["TileRect": [:]]) && !wrappers.moveTile(6, to: 5, index: 1))
    check("host calls: the real resolver finds nothing in a test", HostCalls.evaluate(RealPrivateResolver(), base: base).host == false)
}

// A full-screen ask that can't work where the window is (2026-11-17, Maps on the real Mac: its window restored in full
// screen in a Space of its own, brought into Margin's Space to be read, read full screen with no Space of its own:
// nothing asked, 6 s, then window mode for the session), a refusal seen at once and asked again the proper way, a
// fallback tried again at the next show, and a window-mode window's Accessibility element gone stale.
func refusedFullScreenTests(world: () -> (FakeHostWorld, HostEngine, URL)) {
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let maps = HostTarget.app("com.apple.Maps"), textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    let faceTime = HostTarget.app("com.apple.FaceTime"), calculator = HostTarget.app("com.apple.calculator")
    func placed() -> HostPlacement { HostPlacement(page: page, area: FakeHostWorld.display) }
    func open(_ e: HostEngine, _ t: HostTarget) -> HostResult? {
        hostRun { await e.open(app: t, in: placed(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func clean(_ w: FakeHostWorld) -> Bool { w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && w.dropped == 0 && w.destroyedWithWindows == 0 && !w.frozen }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func at(_ w: FakeHostWorld, _ call: String) -> Int { w.calls.firstIndex(of: call) ?? -1 }
    final class Lines { var all: [String] = [] }
    func listen() -> (Lines, () -> Void) {
        let l = Lines(), echo = Diagnostics.echo
        Diagnostics.echo = { l.all.append($0) }
        return (l, { Diagnostics.echo = echo })
    }
    func said(_ l: Lines, _ what: String) -> Int { l.all.filter { $0.contains(what) }.count }
    func member(_ w: FakeHostWorld, _ n: Int) -> Bool {
        w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.wins[n]?.member == true && w.wins[n]?.fullScreen == true && w.bounds(window: n) == page
    }

    // ---- its window restored in full screen in a Space of its own (its app hidden): placed from there ----
    do {
        let (w, e, _) = world()
        let bundle = "test.restoreLate", target = HostTarget.app(bundle)
        w.installed.insert(bundle)
        w.restoredAsMember = [bundle]
        w.onLaunch = { pid in
            guard let n = w.apps[pid]?.windows.first else { return }
            let at = w.clock + 0.2
            w.onClock = {
                guard w.clock >= at else { return }
                w.onClock = nil
                let space = w.nextId, tile = space + 1
                w.nextId += 2
                w.tiles[space] = [tile]
                w.owner[space] = pid
                w.tileWindow[tile] = n
                w.wins[n]?.member = false
                w.wins[n]?.memberFrame = nil
                w.wins[n]?.spaces = [space]
            }
        }
        let result = open(e, target)
        w.onClock = nil
        w.onLaunch = nil
        let n = window(w, bundle)
        check("restoration: a late full-screen Space is placed once, without sending an exit during launch",
              result == .shown(target.id, placed: true) && member(w, n) && clean(w) && at(w, "fullScreen false \(n)") < 0
                && at(w, "fullScreen true \(n)") < 0, "\(String(describing: result)) \(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        w.installed.insert("com.apple.Maps")
        w.restoredFullScreen = ["com.apple.Maps"]
        w.axCurrentOnly = true // (its Space isn't current: Accessibility lists nothing of it, as on the real Mac)
        w.staged = true
        var loading: [HostID?] = []
        e.loading = { loading.append($0) }
        let (lines, done) = listen()
        let t0 = w.clock
        let r = open(e, maps)
        let took = w.clock - t0
        done()
        let n = window(w, "com.apple.Maps"), own = w.restoredSpaces.first ?? 0
        check("restored full screen: Maps' window, restored by its app in full screen in a Space of its own, ends full screen at the page area, a member of Margin's Space (not window mode)",
              r == .shown(maps.id, placed: true) && e.mode(of: maps.id) == .fullScreen && member(w, n), "\(String(describing: r)) \(String(describing: e.mode(of: maps.id))) \(String(describing: w.wins[n]))")
        check("restored full screen: shown in \(Int(took * 1000)) ms on the stand-in's clock (it was 6 s of waiting, then window mode)", took < 2, "\(took)")
        check("restored full screen: its own Space reserved before the window was moved into Margin's Space; never moved in to be read first; that Space destroyed",
              at(w, "reserve 276/8/8/8") >= 0 && at(w, "reserve 276/8/8/8") < at(w, "move \(n) \(FakeHostWorld.marginSpace)")
              && w.calls.filter { $0 == "move \(n) \(FakeHostWorld.marginSpace)" }.count == 1 && w.reserves.first?.space == own && w.tiles[own] == nil && clean(w), "\(w.calls)")
        check("restored full screen: nothing asked of it (it was in full screen already), never a frame set by Accessibility",
              !w.calls.contains { $0.hasPrefix("fullScreen true \(n)") || $0.hasPrefix("frame \(n)") }, "\(w.calls)")
        check("restored full screen: the loading card for it from the start to the end", loading == [maps.id, nil], "\(loading)")
        check("restored full screen: the log says once that it came up so and was placed from there; no window mode",
              said(lines, "came up in full screen in a Space of its own") == 1 && said(lines, "shown in window mode") == 0 && said(lines, "backed out") == 0, "\(lines.all.filter { $0.contains("Maps") })")
        hostRun { await e.quitAll() }
        check("restored full screen: quit: out of full screen first, nothing left", w.fullScreenAtQuit["com.apple.Maps"] == false && clean(w))
    }

    // ---- ...whose Space doesn't lay it out: window mode, its frame the window's own (not its full-screen bounds) ----
    do {
        let (w, e, _) = world()
        w.installed.insert("com.apple.Maps")
        w.restoredFullScreen = ["com.apple.Maps"]
        w.noLayout = ["com.apple.Maps"]
        w.axCurrentOnly = true
        let (lines, done) = listen()
        let r = open(e, maps)
        let n = window(w, "com.apple.Maps")
        check("restored full screen, not laid out by its Space: backed out (out of full screen on the current Space) and shown in window mode, its Space gone",
              r == .shown(maps.id, placed: true) && e.mode(of: maps.id) == .window && w.wins[n]?.fullScreen == false && w.bounds(window: n) == page && w.restoredSpaces.allSatisfy { w.tiles[$0] == nil } && clean(w),
              "\(String(describing: r)) \(String(describing: w.wins[n])) \(w.tiles)")
        _ = open(e, notes)
        hostRun { await e.quitAll() }
        done()
        check("restored full screen, then window mode: parked, then given back at Margin's quit: its frame given back is the window's own (\(w.frameAtQuit["com.apple.Maps"].map { "\($0)" } ?? "none")), never its full-screen bounds; no \"wasn't given back\"",
              w.frameAtQuit["com.apple.Maps"] == FakeHostWorld.defaultFrame && said(lines, "wasn't given back") == 0 && !w.calls.contains("frame \(n) 0,33 1512×949"), "\(w.calls.filter { $0.hasPrefix("frame \(n)") })")
    }

    // ---- full screen by Accessibility with no Space of its own (in Margin's Space): out of it first, then asked ----
    do {
        let (w, e, _) = world()
        w.installed.insert("com.apple.Maps")
        w.restoredAsMember = ["com.apple.Maps"]
        w.staged = true
        let (lines, done) = listen()
        let t0 = w.clock
        let r = open(e, maps)
        let took = w.clock - t0
        done()
        let n = window(w, "com.apple.Maps")
        let out = at(w, "fullScreen false \(n)"), ask = at(w, "fullScreen true \(n)")
        check("full screen with no Space of its own: taken out of full screen where it is, then asked: full screen at the page area by the early path in \(Int(took * 1000)) ms (it was 6 s, then window mode)",
              r == .shown(maps.id, placed: true) && e.mode(of: maps.id) == .fullScreen && member(w, n) && out >= 0 && out < ask && took < 2
              && said(lines, "reads full screen with no full-screen Space of its own") == 1 && said(lines, "full screen by the early path") == 1 && said(lines, "window mode") == 0 && clean(w),
              "\(String(describing: r)) \(took) \(w.calls)")
        hostRun { await e.quitAll() }
    }

    // ---- refused in Margin's Space, taken on the Desktop: asked again the proper way at 1.5 s, full screen ----
    do {
        let (w, e, _) = world()
        w.launchInCurrent = true // (its window opens in Margin's Space, the current one)
        w.desktopOnlyFullScreen = ["com.apple.TextEdit"]
        w.staged = true
        var loading: [HostID?] = []
        e.loading = { loading.append($0) }
        let (lines, done) = listen()
        let t0 = w.clock
        let r = open(e, textEdit)
        let took = w.clock - t0
        done()
        let n = window(w, "com.apple.TextEdit"), p = w.running(bundleId: "com.apple.TextEdit").first?.pid ?? 0
        check("refused: an app whose full screen macOS refuses in Margin's Space ends full screen at the page area all the same (not window mode)",
              r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .fullScreen && member(w, n) && w.refusedAsks == 1, "\(String(describing: r)) \(w.refusedAsks) \(String(describing: w.wins[n]))")
        let again = w.calls.firstIndex(of: "move \(n) \(FakeHostWorld.desktop)") ?? -1, asks = w.calls.indices.filter { w.calls[$0] == "fullScreen true \(n)" }
        check("refused: asked again once, the proper way: moved onto its Desktop, its app in front, then asked",
              asks.count == 2 && again >= 0 && again < asks[1] && (w.calls[again..<asks[1]].contains("activate \(p) \(n)")), "\(w.calls)")
        check("refused: shown in \(Int(took * 1000)) ms on the stand-in's clock (the refusal seen at 1.5 s; it was 6 s, then window mode)", took < 3.5, "\(took)")
        check("refused: the loading card for it from start to end, a freeze taken anew for the ask again, Margin's Space current at the end, nothing left",
              loading == [textEdit.id, nil] && w.freezes == 2 && w.reveals == 2 && w.current == FakeHostWorld.marginSpace && clean(w), "\(loading) \(w.freezes) \(w.reveals) \(w.current)")
        check("refused: the log says it was moved out of Margin's Space first, once; no window mode",
              said(lines, "its full screen refused") == 1 && said(lines, "moved out of Margin's Space onto its Desktop first") == 1 && said(lines, "window mode") == 0, "\(lines.all.filter { $0.contains("refused") })")
        hostRun { await e.quitAll() }
    }

    // ---- its window opened in another app's full-screen Space (the current one then): onto its Desktop before the ask ----
    do {
        let (w, e, _) = world()
        let theirs: UInt64 = 900
        w.tiles[theirs] = [901]
        w.owner[theirs] = 77 // (the person's own full-screen app)
        w.theirSpaces = [theirs]
        w.current = theirs
        w.launchInCurrent = true
        w.desktopOnlyFullScreen = ["com.apple.TextEdit"] // (refused while it's in any full-screen Space)
        w.staged = true
        let (lines, done) = listen()
        let t0 = w.clock
        let r = open(e, textEdit)
        let took = w.clock - t0
        done()
        let n = window(w, "com.apple.TextEdit")
        check("another app's Space: its window, opened in the person's full-screen Space, moved onto its Desktop before the ask: full screen at the page area at the first ask, in \(Int(took * 1000)) ms",
              r == .shown(textEdit.id, placed: true) && member(w, n) && w.refusedAsks == 0 && w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1 && took < 2
              && at(w, "move \(n) \(FakeHostWorld.desktop)") < at(w, "fullScreen true \(n)") && said(lines, "of another app's (900): moved onto its Desktop first") == 1
              && w.tiles[theirs] != nil, "\(String(describing: r)) \(took) \(w.calls)")
        hostRun { await e.quitAll() }
    }

    // ---- refused everywhere: window mode after 3 s, not 6; tried again at the next show, once ----
    do {
        let (w, e, _) = world()
        w.fail = ["fullScreen"] // (its AXFullScreen is settable, but no full-screen Space ever comes)
        let (lines, done) = listen()
        let t0 = w.clock
        let r = open(e, textEdit)
        let took = w.clock - t0
        let n = window(w, "com.apple.TextEdit")
        check("refused everywhere: window mode after \(Int(took * 1000)) ms on the stand-in's clock (each ask refused within 1.5 s; it was 6 s)",
              r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .window && took < 3.6 && w.calls.filter { $0 == "fullScreen true \(n)" }.count == 2, "\(took) \(w.calls)")
        check("refused everywhere: the fallback said as one of an app that can go full screen, to be tried again",
              said(lines, "backed out, shown in window mode (it can go full screen: tried again the next time it's shown)") == 1 && said(lines, "nor of the ask again from its Desktop") == 1, "\(lines.all.filter { $0.contains("window mode") })")
        w.fail = []
        _ = open(e, notes)
        var loading: [HostID?] = []
        e.loading = { loading.append($0) }
        let back = hostRun { await e.show(textEdit.id) }
        check("refused everywhere: shown again, full screen tried again behind the loader, and taken: a member at the page area",
              back == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .fullScreen && member(w, n) && loading == [textEdit.id, nil]
              && said(lines, "full screen tried again as it's shown") == 1 && clean(w), "\(String(describing: back)) \(loading) \(String(describing: w.wins[n]))")
        hostRun { await e.quitAll() }
        done()
    }
    do {
        let (w, e, _) = world()
        w.fail = ["fullScreen"]
        let (lines, done) = listen()
        _ = open(e, textEdit)
        _ = open(e, notes)
        let back = hostRun { await e.show(textEdit.id) }
        _ = open(e, notes)
        let calls = w.calls.count
        let third = hostRun { await e.show(textEdit.id) }
        done()
        check("refused again at its next show: window mode, said so; not tried a third time",
              back == .shown(textEdit.id, placed: true) && third == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .window
              && lines.all.filter({ $0.contains("TextEdit") && $0.contains("failed again, window mode from now on") }).count == 1 && !w.calls[calls...].contains { $0.hasPrefix("fullScreen true") }, "\(lines.all.filter { $0.contains("window mode") })")
        hostRun { await e.quitAll() }
    }

    // ---- tried again at its next show: unparked onto its Desktop, refused there (not the current Space), its app in front
    // (macOS shows that Desktop): taken; Margin's Space current again ----
    do {
        let (w, e, _) = world()
        w.fail = ["fullScreen"]
        _ = open(e, textEdit)
        _ = open(e, notes)
        w.fail = []
        w.currentOnlyFullScreen = true
        w.activateShowsDesktop = true
        w.staged = true
        let refusedBefore = w.refusedAsks
        let (lines, done) = listen()
        let t0 = w.clock
        let back = hostRun { await e.show(textEdit.id) }
        let took = w.clock - t0
        done()
        let n = window(w, "com.apple.TextEdit")
        check("tried again from its Desktop: refused there at first, asked again with its app in front (its Desktop made current), taken: full screen at the page area in \(Int(took * 1000)) ms, Margin's Space current at the end",
              back == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .fullScreen && member(w, n) && w.refusedAsks == refusedBefore + 1
              && w.current == FakeHostWorld.marginSpace && took < 3.5 && said(lines, "its app in front, asked again") == 1 && clean(w),
              "\(String(describing: back)) \(took) \(w.current) \(w.refusedAsks) \(lines.all.filter { $0.contains("TextEdit") })")
        hostRun { await e.quitAll() }
    }
    // ---- ...its app's activation by NSRunningApplication refused (Margin not the active app: another app in front), so
    // only AXFrontmost brings it in front and shows its Desktop; or its app in front already, which switches nothing: its
    // Desktop made current by Margin. Either way asked there, taken; Margin's Space current at the end (the real Mac,
    // 2026-12-07 22:33: Notes, the person's, refused from a Desktop that never became current, window mode for good) ----
    for alreadyFront in [false, true] {
        let (w, e, _) = world()
        w.fail = ["fullScreen"]
        _ = open(e, textEdit)
        _ = open(e, notes)
        w.fail = []
        w.currentOnlyFullScreen = true
        w.frontShowsDesktop = true
        w.staged = true
        let p = w.running(bundleId: "com.apple.TextEdit").first?.pid ?? 0
        w.front = alreadyFront ? p : w.running(bundleId: "com.apple.Notes").first?.pid
        let refusedBefore = w.refusedAsks
        let (lines, done) = listen()
        let back = hostRun { await e.show(textEdit.id) }
        done()
        let n = window(w, "com.apple.TextEdit")
        check("tried again from its Desktop, \(alreadyFront ? "its app in front already (no switch of macOS's): its Desktop made current by Margin" : "another app in front (its activation refused): AXFrontmost brings it in front, its Desktop current"), asked there: taken, full screen at the page area, Margin's Space current at the end",
              back == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .fullScreen && member(w, n) && w.refusedAsks == refusedBefore + 1
              && w.front == p && w.current == FakeHostWorld.marginSpace && said(lines, "its app in front, asked again") == 1 && clean(w),
              "\(String(describing: back)) \(w.current) front \(String(describing: w.front)) \(w.refusedAsks - refusedBefore) \(lines.all.filter { $0.contains("TextEdit") })")
        hostRun { await e.quitAll() }
    }
    // ---- ...refused there again: window mode, and Margin's Space current again (never left on its Desktop) ----
    do {
        let (w, e, _) = world()
        w.fail = ["fullScreen"]
        _ = open(e, textEdit)
        _ = open(e, notes)
        w.activateShowsDesktop = true
        let back = hostRun { await e.show(textEdit.id) }
        check("tried again from its Desktop, refused again: window mode in the page area, Margin's Space current (its app's activation had made its Desktop current)",
              back == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .window && w.current == FakeHostWorld.marginSpace
              && w.spaces(window: window(w, "com.apple.TextEdit")) == [FakeHostWorld.marginSpace], "\(String(describing: back)) \(w.current)")
        hostRun { await e.quitAll() }
    }

    // ---- a true window-mode app: unchanged (never asked into full screen, nothing tried again) ----
    do {
        let (w, e, _) = world()
        let (lines, done) = listen()
        let r = open(e, calculator)
        _ = open(e, notes)
        let back = hostRun { await e.show(calculator.id) }
        done()
        let n = window(w, "com.apple.calculator")
        check("window mode app (Calculator): window mode, never asked into full screen, nothing tried again at its next show",
              r == .shown(calculator.id, placed: true) && back == .shown(calculator.id, placed: true) && e.mode(of: calculator.id) == .window
              && !w.calls.contains { $0.hasPrefix("fullScreen true \(n)") } && said(lines, "tried again") == 0 && said(lines, "refused") == 0, "\(w.calls)")
        hostRun { await e.quitAll() }
    }

    // ---- a window-mode window's Accessibility element gone stale after a park: found again, placed ----
    do {
        let (w, e, _) = world()
        w.staleOnLeave = ["com.apple.FaceTime"]
        let (lines, done) = listen()
        _ = open(e, faceTime)
        _ = open(e, notes)
        let n = window(w, "com.apple.FaceTime")
        check("stale element: FaceTime's element gone stale once its window left for a private Space", w.axStale.contains(n))
        let mark = w.calls.count
        let back = hostRun { await e.show(faceTime.id) }
        check("stale element: shown again (a switch): at the page area's frame already, no frame set", back == .shown(faceTime.id, placed: true) && w.bounds(window: n) == page
              && !w.calls[mark...].contains { $0.hasPrefix("frame \(n) ") }, "\(w.calls[mark...])")
        // (The next frame it's given: the page area moved.)
        let page2 = CGRect(x: 320, y: 41, width: 1184, height: 933)
        let moved = hostRun { await e.pageRectChanged(HostPlacement(page: page2, area: FakeHostWorld.display)) }
        done()
        check("stale element: placed at a new page area: its element found again by its number after the refused set, the error code said",
              moved == true && w.bounds(window: n) == page2 && w.calls.contains("refresh \(n)")
              && said(lines, "Accessibility refused its frame (error -25202): its element found again by its number, the frame taken") == 1, "\(String(describing: back)) \(w.calls.suffix(8))")
        hostRun { await e.quitAll() }
        check("stale element: quit: its frame given back as it was", w.frameAtQuit["com.apple.FaceTime"] == FakeHostWorld.defaultFrame)
    }
}

// His session of 2026-11-17 14:04-14:08 (session-2026-11-17-1405.log), each case as the stand-in plays it: an app that
// attempts termination and goes on running (Maps), a window-mode window the on-screen list misses or its app has ordered
// out (Phone), an app refusing Accessibility while it launches and taking its full-screen ask late with a toolbar strip
// of its own (Mail), a window that couldn't be fitted over the sidebar, a window opened only to wake a profile (Safari).
func session1405Tests(world: () -> (FakeHostWorld, HostEngine, URL)) {
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    let calculator = HostTarget.app("com.apple.calculator"), faceTime = HostTarget.app("com.apple.FaceTime")
    func placed() -> HostPlacement { HostPlacement(page: page, area: FakeHostWorld.display) }
    func open(_ e: HostEngine, _ t: HostTarget) -> HostResult? {
        hostRun { await e.open(app: t, in: placed(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func clean(_ w: FakeHostWorld) -> Bool { w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && w.dropped == 0 && w.destroyedWithWindows == 0 && !w.frozen }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func pid(_ w: FakeHostWorld, _ bundle: String) -> pid_t { w.running(bundleId: bundle).first?.pid ?? 0 }
    final class Lines { var all: [String] = [] }
    func listen() -> (Lines, () -> Void) {
        let l = Lines(), echo = Diagnostics.echo
        Diagnostics.echo = { l.all.append($0) }
        return (l, { Diagnostics.echo = echo })
    }
    func said(_ l: Lines, _ what: String) -> Int { l.all.filter { $0.contains(what) }.count }
    func member(_ w: FakeHostWorld, _ n: Int) -> Bool {
        w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.wins[n]?.member == true && w.wins[n]?.fullScreen == true && w.bounds(window: n) == page
    }
    func barrier(_ e: HostEngine) { _ = hostRun { await e.pageRectChanged(placed()) } } // (the page area as it is: the poll's work waited for)

    // ---- B: an app that attempts termination while parked and goes on running: never quit, still Margin's ----
    do {
        let (w, e, _) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let (lines, done) = listen()
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        _ = open(e, notes) // (TextEdit parked: no window of its in any user Space)
        w.attemptTermination(p)
        e.poll(); e.poll()
        check("terminating: an app Margin started, parked, said to have quit while its process runs: not quit, still hosted and parked, still Margin's, said once",
              !events.contains(.quitByUser(textEdit.id)) && e.hosts[textEdit.id]?.phase == .parked && e.launchedPid(bundleId: "com.apple.TextEdit") == p && e.hosts[textEdit.id]?.launchedByMargin == true
              && said(lines, "its app was said to have quit, its process \(p) still runs: kept, still Margin's") == 1, "\(events) \(lines.all.filter { $0.contains("quit") })")
        w.lsGone = []
        let back = hostRun { await e.show(textEdit.id) }
        check("terminating: shown again: a switch to Margin's own app, never \"an app the person opened\"",
              back == .shown(textEdit.id, placed: true) && e.launchedPid(bundleId: "com.apple.TextEdit") == p && said(lines, "an app the person opened") == 0 && w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 1,
              "\(String(describing: back)) \(lines.all.suffix(3))")
        hostRun { await e.quitAll() }
        done()
        check("terminating: Margin's quit asks it to quit, as Margin's", w.running(bundleId: "com.apple.TextEdit").isEmpty && clean(w))
    }
    do {
        // Really quit (its process gone): forgotten, and its next open starts it again as Margin's.
        let (w, e, _) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let (lines, done) = listen()
        _ = open(e, textEdit)
        _ = open(e, notes)
        w.quitNow(pid(w, "com.apple.TextEdit"))
        let r = open(e, textEdit)
        done()
        check("terminating: really quit: forgotten at once, its next open starts it again with no Dock icon, as Margin's",
              events.contains(.quitByUser(textEdit.id)) && r == .shown(textEdit.id, placed: true) && w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 2
              && e.launchedPid(bundleId: "com.apple.TextEdit") != nil && said(lines, "an app the person opened") == 0, "\(String(describing: r))")
        hostRun { await e.quitAll() }
    }

    // ---- C: a window-mode window the on-screen list leaves out (its own read: on screen): nothing done ----
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        let (lines, done) = listen()
        _ = open(e, calculator)
        let n = window(w, "com.apple.calculator")
        let mark = w.calls.count
        w.listDrops[n] = 3 // (the poll's read, the read again, and once more)
        for _ in 0..<5 { e.poll(); barrier(e) }
        done()
        check("window off the list: a window-mode window the on-screen list leaves out though it's on screen by its own read: no Space made current, nothing moved, nothing said",
              !w.calls[mark...].contains { $0.hasPrefix("current") || $0.hasPrefix("move") } && said(lines, "not on screen") == 0 && w.ownReads > 0, "\(w.calls[mark...]) \(lines.all.filter { $0.contains("screen") })")
        hostRun { await e.quitAll() }
    }
    // ---- C: a window-mode window really off screen in Margin's Space, the current one (its app ordered it out) ----
    do {
        let (w, e, _) = world()
        w.autoOnScreen = true
        let (lines, done) = listen()
        _ = open(e, faceTime)
        let n = window(w, "com.apple.FaceTime"), p = pid(w, "com.apple.FaceTime")
        w.minimized = [n] // (ordered out by its app: in Margin's Space, on no screen)
        let mark = w.calls.count
        e.poll(); barrier(e)
        let first = w.calls[mark...].filter { $0.hasPrefix("activate") || $0.hasPrefix("current") || $0.hasPrefix("move") }.isEmpty
        for _ in 0..<8 { e.poll(); barrier(e) }
        // (The reconciler's bringForward, a rung at a time: activated once, a Dock-icon click once, then the fallback: parked
        // with nothing shown, its item kept. Never a Space made current, never moved but into its private Space.)
        let moves = w.calls[mark...].filter { $0.hasPrefix("move") }
        check("window ordered out: a window-mode window off screen in Margin's Space (the current one), Margin's window on screen: not at the first read; no Space made current ever; brought forward once a rung (activated, a reopen), then parked with nothing shown; said once each",
              first && !w.calls[mark...].contains { $0.hasPrefix("current") } && w.calls[mark...].filter { $0 == "activate \(p) \(n)" }.count == 1 && w.calls[mark...].filter { $0 == "reopen \(p)" }.count == 1
              && moves.count == 1 && w.wins[n]?.priv != nil && e.shown == nil && e.isHosted(faceTime.id)
              && said(lines, "→ bring forward (activate)") == 1 && said(lines, "→ bring forward (reopen)") == 1 && said(lines, "→ fallback (its window stays off screen in Margin's Space)") == 1
              && said(lines, "Margin's Space made current again") == 0,
              "\(first) \(w.calls[mark...]) \(lines.all.filter { $0.contains("screen") || $0.contains("→") })")
        // Shown again (away and back), still ordered out: the same rungs again for that show, its budget anew.
        w.minimized = []
        _ = open(e, notes)
        _ = hostRun { await e.show(faceTime.id) }
        w.minimized = [n]
        let again = w.calls.count
        for _ in 0..<8 { e.poll(); barrier(e) }
        done()
        check("window ordered out: shown again, still ordered out: activated once more for that show, never a Space made current",
              w.calls[again...].filter { $0 == "activate \(p) \(n)" }.count == 1 && !w.calls[again...].contains { $0.hasPrefix("current") }, "\(w.calls[again...])")
        w.minimized = []
        hostRun { await e.quitAll() }
    }

    // ---- D: an app refusing Accessibility while it launches (kAXErrorCannotComplete for its first second) ----
    do {
        let (w, e, _) = world()
        w.staged = true
        w.launchInCurrent = true
        w.axBusyFor = ["com.apple.TextEdit": 1.0]
        let (lines, done) = listen()
        let r = open(e, textEdit)
        done()
        let n = window(w, "com.apple.TextEdit")
        check("launching: an app refusing Accessibility for its first second: its full screen asked again until it's taken, full screen at the page area, not window mode, said once",
              r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .fullScreen && member(w, n) && said(lines, "Accessibility didn't take its full screen at first") == 1
              && said(lines, "taken at try") == 1 && said(lines, "window mode") == 0 && clean(w), "\(String(describing: r)) \(lines.all.filter { $0.contains("TextEdit") && ($0.contains("full screen") || $0.contains("window mode")) })")
        hostRun { await e.quitAll() }
    }
    do {
        // ...and taking its first, refused ask late, with a toolbar strip of its own (Mail, 14:06:04): seen, followed.
        let (w, e, _) = world()
        w.staged = true
        w.launchInCurrent = true
        w.axBusyFor = ["com.apple.TextEdit": 1.0]
        w.takesLate = ["com.apple.TextEdit"]
        w.stripOnFullScreen = ["com.apple.TextEdit"]
        let (lines, done) = listen()
        let r = open(e, textEdit)
        done()
        let n = window(w, "com.apple.TextEdit")
        check("launching: its first ask refused and taken late: seen (its new Space listed), followed: full screen at the page area, never backed out to window mode",
              r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .fullScreen && member(w, n) && w.tookLate == 1
              && said(lines, "it went into full screen all the same") == 1 && said(lines, "window mode") == 0 && said(lines, "backed out") == 0 && clean(w),
              "\(String(describing: r)) \(lines.all.filter { $0.contains("TextEdit") && ($0.contains("full screen") || $0.contains("window mode")) })")
        hostRun { await e.quitAll() }
    }
    do {
        // A window-mode window's frame refused while its app launches: asked again, placed.
        let (w, e, _) = world()
        w.axBusyFor = ["com.apple.FaceTime": 1.0]
        let (lines, done) = listen()
        let r = open(e, faceTime)
        done()
        let n = window(w, "com.apple.FaceTime")
        check("launching: a window-mode window's frame refused (error -25200) while its app launches: asked again until taken, placed at the page area",
              r == .shown(faceTime.id, placed: true) && w.bounds(window: n) == page && said(lines, "error -25200: its app busy): asked again") == 1, "\(String(describing: r)) \(lines.all.filter { $0.contains("frame") })")
        hostRun { await e.quitAll() }
    }

    // ---- D: a full-screen attempt backed out leaves its toolbar strip: asked out again, never left ----
    do {
        let (w, e, _) = world()
        w.noLayout = ["com.apple.TextEdit"] // (its Space doesn't lay it out: the placing fails, backed out to window mode)
        w.stripOnFullScreen = ["com.apple.TextEdit"]
        w.stripLingers = ["com.apple.TextEdit"]
        let (lines, done) = listen()
        let r = open(e, textEdit)
        done()
        let n = window(w, "com.apple.TextEdit")
        check("strip: a full-screen attempt backed out whose toolbar strip stayed: asked out of full screen once more, the strip gone, then window mode at the page area",
              r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .window && w.bounds(window: n) == page && w.strips[n] == nil && !w.wins.values.contains { $0.frame == FakeHostWorld.stripFrame }
              && said(lines, "toolbar strip") == 1 && said(lines, "asked out of full screen once more, gone") == 1 && clean(w), "\(String(describing: r)) \(w.strips) \(lines.all.filter { $0.contains("strip") })")
        hostRun { await e.quitAll() }
    }

    // ---- D: the yield never lets a toolbar strip, nor a window over Margin's sidebar, in front ----
    do {
        let (w, e, _) = world()
        var others: [Int?] = []
        e.others = { others.append($0) }
        w.onScreen = []
        _ = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit"), editPid = pid(w, "com.apple.TextEdit")
        w.clock += e.options.lateWatch
        let margin = ServerWindow(number: FakeHostWorld.marginWindow, pid: 1, layer: 1, bounds: FakeHostWorld.display)
        let hostedNow = ServerWindow(number: a, pid: editPid, bounds: page)
        func polls(_ n: Int) { for _ in 0..<n { w.clock += 0.25; e.poll() } }
        func list(_ extra: [ServerWindow]) { w.onScreen = [margin] + extra + [hostedNow]; for x in extra { w.serverSpaces[x.number] = [FakeHostWorld.marginSpace] } }
        list([])
        polls(2) // (a look at rest first: what comes after is the person's doing)
        let strip = ServerWindow(number: 901, pid: editPid, bounds: FakeHostWorld.stripFrame)
        let popup = ServerWindow(number: 907, pid: editPid, bounds: CGRect(x: 485, y: 335, width: 836, height: 600))
        func raisedPage() -> Bool {
            let before = w.calls.count
            hostRun { await e.activateShown(at: nil) }
            return w.calls.dropFirst(before).contains("activate \(editPid) \(a)")
        }
        list([popup, strip])
        check("keyboard return: leave the app's new panel above its page even before the next poll", !raisedPage())
        w.serverSpaces[popup.number] = [FakeHostWorld.desktop]
        check("keyboard return: ignore a window on another Space", raisedPage())
        w.serverSpaces[popup.number] = [FakeHostWorld.marginSpace]
        w.onScreen = [margin, hostedNow, popup]
        check("keyboard return: ignore an older window below the page", raisedPage())
        list([strip])
        check("keyboard return: a toolbar strip never prevents normal page focus", raisedPage())
        polls(4)
        let stripLet = others.contains(901)
        let over = ServerWindow(number: 902, pid: editPid, bounds: CGRect(x: 0, y: 33, width: 1000, height: 900))
        list([over])
        polls(4)
        let overLet = others.contains(902)
        let little = ServerWindow(number: 903, pid: editPid, bounds: CGRect(x: 200, y: 200, width: 600, height: 400)) // (reaching a little over the sidebar)
        list([little])
        polls(4)
        let littleLet = others.contains(903)
        let settings = ServerWindow(number: 904, pid: editPid, bounds: CGRect(x: 300, y: 20, width: 600, height: 400)) // (above the page area, beside the sidebar)
        list([settings])
        polls(4)
        check("yield: never a full-screen window's toolbar strip, nor a window over Margin's sidebar, even a little (docs/HOSTING-CORE.md: an auxiliary window in front only if it doesn't cover it); a Settings window beside it still let in front",
              !stripLet && !overLet && !littleLet && others.contains(904), "\(others)")
        w.onScreen = nil
        hostRun { await e.quitAll() }
    }

    // ---- D: a window-mode window that can't be fitted, over Margin's sidebar: never shown so ----
    do {
        let (w, e, _) = world()
        let p = w.start("com.apple.FaceTime", policy: .regular, windows: 1) // (the person's, its window the display's whole size)
        let n = w.apps[p]?.windows.first ?? 0
        w.wins[n]?.frame = FakeHostWorld.display
        w.fail = ["frame"]
        let (lines, done) = listen()
        let r = open(e, faceTime)
        check("unfitted: a window-mode window whose frame can't be set, at the display's size over Margin's sidebar: not shown (kept out of sight, still hosted), said",
              { if case .failed(.place, _)? = r { return true }; return false }() && e.shown == nil && e.isHosted(faceTime.id) && w.wins[n]?.priv != nil && w.spaces(window: n) == []
              && said(lines, "over Margin's sidebar): kept out of sight, tried again at its next show") >= 1, "\(String(describing: r)) \(String(describing: w.wins[n]))")
        w.fail = []
        let back = hostRun { await e.show(faceTime.id) }
        done()
        check("unfitted: its next show tries again: placed at the page area", back == .shown(faceTime.id, placed: true) && w.bounds(window: n) == page && e.shown == faceTime.id, "\(String(describing: back))")
        hostRun { await e.quitAll() }
        check("unfitted: quit: the person's window given back at its own frame, on its Desktop", w.wins[n]?.frame == FakeHostWorld.display && w.spaces(window: n) == [FakeHostWorld.desktop], "\(String(describing: w.wins[n]))")
    }

    // ---- a hosted app's own ⌘W and ⌘M (Shell.runAppKey): which window has its keys ----
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit")
        check("app keys: its keyboard's window unread: unread (nothing closed for it)", hostRun { await e.keyWindow(pid: p) } == .unread)
        w.focused[p] = n
        check("app keys: the window Margin hosts has the keys: that host's", hostRun { await e.keyWindow(pid: p) } == .hosted(textEdit.id))
        let other = w.nextWindow
        w.nextWindow += 1
        w.wins[other] = FakeHostWorld.Win(pid: p, spaces: [w.current])
        w.apps[p]?.windows.append(other)
        w.focused[p] = other
        check("app keys: another window of its app has them (a meeting, a draft): that window", hostRun { await e.keyWindow(pid: p) } == .other(other))
        check("app keys: an app Margin doesn't host: unread", hostRun { await e.keyWindow(pid: 4242) } == .unread)
        check("app keys: the window Margin hosts is never closed or minimized as another one", hostRun { await e.closeOther(pid: p, window: n) } == false
              && hostRun { await e.minimizeOther(pid: p, window: n) } == false && w.wins[n] != nil && !w.minimized.contains(n))
        check("app keys: ⌘M in the other window: minimized", hostRun { await e.minimizeOther(pid: p, window: other) } == true && w.minimized.contains(other))
        check("app keys: ⌘W in the other window: closed by its close button, the hosted one still there", hostRun { await e.closeOther(pid: p, window: other) } == true
              && w.wins[other] == nil && w.wins[n] != nil && e.shown == textEdit.id, "\(w.calls.suffix(3))")
    }

    // ---- A link on its way to a quick window: no window of any app taken for it (Tirth's Mac, 2026-12-05 17:20: the
    // hosted window's full-screen toolbar read as the person's, put away to the Desktop, the hosted window dragged along
    // and out of full screen) ----
    do {
        let (w, e, _) = world()
        w.stripOnFullScreen = ["com.apple.TextEdit"]
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let strip = w.strips[n] ?? 0
        let spaces = w.wins[strip]?.spaces
        e.quickPending = 1
        e.poll()
        w.current = FakeHostWorld.desktop // (the quick window brought in front on the person's Desktop)
        e.poll()
        let model = e.observer.model.apps[pid(w, "com.apple.TextEdit")]
        check("quick on its way: no window taken for one, the hosted window's toolbar strip left where it is, never put away",
              strip != 0 && model?.quick.isEmpty == true && model?.windows[strip]?.kind == .strip && w.wins[strip]?.spaces == spaces && member(w, n),
              "\(String(describing: model?.quick)) \(String(describing: model?.windows[strip])) \(String(describing: w.wins[strip])) \(String(describing: spaces))")
        check("quick on its way: held while its answer may come", e.quickOnItsWay)
        w.clock += HostEngine.quickPendingLimit + 1
        check("quick on its way: an answer that never came (its session gone): no longer held, adoption not stopped for good", !e.quickOnItsWay)
        e.quickPending = 0
        w.current = FakeHostWorld.marginSpace
        hostRun { await e.quitAll() }
    }

    // ---- The windows a Safari Margin started orders in at its start (restored ones), with no window woken: parked out of
    // sight as they come, until Margin asks it for one; Margin's own never parked (the real Mac, 2026-12-10: Safari's
    // restored window over Contacts until its copy linked, the parking never run with nothing woken) ----
    do {
        let (w, e, _) = world()
        let (lines, done) = listen()
        _ = open(e, calculator) // (something shown: the page area a hole over it)
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 0)
        let spaces = w.privates.count
        e.hideStartup(bundleId: "com.apple.Safari", pid: sp)
        func newWindow() -> Int {
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
            w.apps[sp]?.windows.append(n)
            return n
        }
        let restored = newWindow()
        e.poll()
        check("startup: a window Safari restored as Margin started it, in Margin's Space: parked out of sight at the next look (nothing woken), said once",
              w.wins[restored]?.priv != nil && said(lines, "it ordered in at its start (restored, or its own) parked out of sight") == 1,
              "\(String(describing: w.wins[restored])) \(lines.all.filter { $0.contains("start") })")
        e.stopHidingStartup(bundleId: "com.apple.Safari")
        let asked = newWindow() // (the one Margin asks of it: its own)
        e.poll()
        check("startup: once Margin asks Safari for a window, a new one is never parked", w.wins[asked]?.priv == nil, "\(String(describing: w.wins[asked]))")
        w.closeWindow(restored) // (closed by its copy: the sweep)
        e.poll()
        check("startup: the parked one closed: its private Space retired", w.privates.count == spaces, "\(w.privates)")
        done()
        hostRun { await e.quitAll() }
    }

    // ---- A quick window made while a wake's window is due: never taken for it (the real Mac, 2026-12-05 15:55) ----
    do {
        let (w, e, _) = world()
        _ = open(e, calculator)
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        e.hideWoken(bundleId: "com.apple.Safari")
        func newWindow() -> Int {
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
            w.apps[sp]?.windows.append(n)
            return n
        }
        e.quickPending = 1
        let quick = newWindow()
        e.poll()
        check("woken: a link on its way to a quick window: no new window parked as the wake's meanwhile", w.wins[quick]?.priv == nil, "\(String(describing: w.wins[quick]))")
        e.quickWindows = [quick]
        e.quickPending = 0
        let woken = newWindow()
        e.poll()
        check("woken: the quick window known by its number: never parked; the wake's window that comes after: parked",
              w.wins[quick]?.priv == nil && w.wins[woken]?.priv != nil, "\(String(describing: w.wins[quick])) \(String(describing: w.wins[woken]))")
        e.releaseWoken(bundleId: "com.apple.Safari")
    }

    // ---- A: a window opened only to wake a profile, parked out of sight as it comes ----
    do {
        let (w, e, _) = world()
        let (lines, done) = listen()
        _ = open(e, calculator) // (something shown: the page area a hole over it)
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        let theirs = w.apps[sp]?.windows.first ?? 0
        e.hideWoken(bundleId: "com.apple.Safari")
        func newWindow() -> Int {
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
            w.apps[sp]?.windows.append(n)
            return n
        }
        let woken = newWindow()
        e.poll()
        let parked = w.wins[woken]?.priv != nil
        let later = newWindow() // (one more after it: the person's, never touched)
        e.poll()
        check("woken: the window an app opens only to wake a profile, in Margin's Space: parked out of sight at the next look, said; nothing else of the app's touched (its window before, one after)",
              parked && w.wins[later]?.priv == nil && w.wins[theirs]?.priv == nil && said(lines, "it opened only to wake a profile parked out of sight") == 1, "\(parked) \(String(describing: w.wins[woken])) \(String(describing: w.wins[later])) \(String(describing: w.wins[theirs])) \(lines.all.filter { $0.contains("wake") })")
        w.closeWindow(woken)
        let spaces = w.privates.count
        e.releaseWoken(bundleId: "com.apple.Safari")
        done()
        check("woken: closed and released: its private Space destroyed", w.privates.count == spaces - 1, "\(w.privates)")
        hostRun { await e.quitAll() }
    }
    do {
        // Opened from a full-screen window of Safari's: macOS gave it a full-screen Space of its own and would switch to it
        // (2026-11-20 19:11:29: the screen jumped, Safari's next window opened there): that Space destroyed as the window
        // leaves it; one already showing: Margin's Space shown again, destroyed at the next poll; one with another window of
        // Safari's in it: left alone.
        let (w, e, _) = world()
        let (lines, done) = listen()
        _ = open(e, calculator)
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        func wokenIn(_ space: UInt64) -> Int {
            w.tiles[space] = [space + 1]
            w.owner[space] = sp
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [space])
            w.apps[sp]?.windows.append(n)
            return n
        }
        e.hideWoken(bundleId: "com.apple.Safari")
        let a: UInt64 = 7764
        let first = wokenIn(a)
        e.poll()
        check("woken: in a full-screen Space of its own (not showing yet): parked, that Space destroyed as it left, the display never moved",
              w.wins[first]?.priv != nil && w.calls.contains("destroy \(a)") && w.tiles[a] == nil && w.dropped == 0 && w.current == FakeHostWorld.marginSpace
              && said(lines, "destroyed as it left") == 1, "\(w.calls.suffix(6))")
        e.hideWoken(bundleId: "com.apple.Safari")
        let b: UInt64 = 7774
        let second = wokenIn(b)
        w.current = b // (macOS already switched to it)
        e.poll()
        let backFirst = w.current == FakeHostWorld.marginSpace && w.tiles[b] != nil
        e.poll()
        _ = hostRun { await e.activateShown(at: nil); return true } // (what the poll queued, run to its end)
        check("woken: its Space already showing: Margin's Space shown again at once, the Space destroyed at the next poll, never while it showed",
              w.wins[second]?.priv != nil && backFirst && w.tiles[b] == nil && w.dropped == 0 && said(lines, "was showing: Margin's Space shown again") == 1, "\(w.calls.suffix(8))")
        let c: UInt64 = 7784
        let person = wokenIn(c) // (the person's own full-screen Safari window, in that Space, there before the press)
        e.hideWoken(bundleId: "com.apple.Safari")
        let third = w.nextWindow
        w.nextWindow += 1
        w.wins[third] = FakeHostWorld.Win(pid: sp, spaces: [c])
        w.apps[sp]?.windows.append(third)
        e.poll()
        check("woken: a Space with another window of Safari's in it (the person's): left alone, that window untouched", w.wins[third]?.priv != nil && w.wins[person]?.priv == nil && w.tiles[c] != nil && !w.calls.contains("destroy \(c)"), "\(w.calls.suffix(6))")
        done()
        hostRun { await e.quitAll() }
    }
    do {
        // Parked as it was listed, then taken into full screen by its app afterwards, out of the private Space into a Space
        // of its own (2026-12-10 19:44:33: macOS slid there and back, the window shown then placed again): parked again at
        // the next look, that Space destroyed before macOS switches to it; one showing already: Margin's Space shown again.
        let (w, e, _) = world()
        let (lines, done) = listen()
        _ = open(e, calculator)
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        // (The look the session makes while it waits for the profile's link (`wokenWindows`), as the poll's own is: a poll
        // here is held off by the corrections the one before queued.)
        func look() { _ = e.wokenWindows(bundleId: "com.apple.Safari") }
        func woken() -> Int {
            e.hideWoken(bundleId: "com.apple.Safari")
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
            w.apps[sp]?.windows.append(n)
            e.poll()
            _ = hostRun { await e.activateShown(at: nil); return true }
            return n
        }
        func intoFullScreen(_ n: Int, _ space: UInt64) {
            w.tiles[space] = [space + 1]
            w.owner[space] = sp
            w.wins[n]?.priv = nil
            w.wins[n]?.spaces = [space]
            w.landing[n] = nil // (its park's move landed long ago)
        }
        let first = woken()
        let parkedFirst = w.wins[first]?.priv != nil
        let a: UInt64 = 7794
        intoFullScreen(first, a)
        look()
        check("woken: taken into full screen after it was parked: parked again, its Space destroyed as it left, the display never moved, said",
              parkedFirst && w.wins[first]?.priv != nil && w.calls.contains("destroy \(a)") && w.tiles[a] == nil && w.current == FakeHostWorld.marginSpace
              && said(lines, "went into full screen in a Space of its own after it was parked: parked again") == 1, "\(w.calls.suffix(6))")
        let second = woken()
        let b: UInt64 = 7804
        intoFullScreen(second, b)
        w.current = b // (macOS already switched to it)
        look()
        let backFirst = w.current == FakeHostWorld.marginSpace && w.tiles[b] != nil
        e.poll()
        _ = hostRun { await e.activateShown(at: nil); return true }
        check("woken: taken into full screen after it was parked, its Space showing already: parked again, Margin's Space shown again at once, the Space destroyed after",
              w.wins[second]?.priv != nil && backFirst && w.tiles[b] == nil && said(lines, "was showing: Margin's Space shown again") == 1, "\(w.calls.suffix(8))")
        let calls = w.calls.count
        look()
        check("woken: one parked again stays parked: nothing more done at the next look", w.wins[first]?.priv != nil && w.wins[second]?.priv != nil
              && !w.calls[calls...].contains { $0.hasPrefix("move \(first) ") || $0.hasPrefix("move \(second) ") || $0.hasPrefix("destroy") }, "\(w.calls[calls...])")
        done()
        hostRun { await e.quitAll() }
    }
    do {
        // A profile woken with one of its app's windows hosted in full screen: its menu pressed on the Desktop under the
        // freeze (in Margin's Space, which holds that app's tiles, the window it opened went into full screen in a Space of
        // its own and macOS slid there: 2026-12-10 20:33:34). The Desktop current at the press, the window parked as it's
        // listed, Margin's Space current again before the screen is revealed; none hosted so: pressed where it is.
        let (w, e, _) = world()
        let (lines, done) = listen()
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        var at: UInt64?
        func woken() -> Int {
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
            w.apps[sp]?.windows.append(n)
            return n
        }
        e.hideWoken(bundleId: "com.apple.Safari")
        var plainWindow = 0
        let plain = hostRun { await e.pressAway(bundleId: "com.apple.Safari") { at = w.current; plainWindow = woken(); return true } }
        _ = e.wokenWindows(bundleId: "com.apple.Safari")
        check("woken, none of its app's windows hosted in full screen: pressed where it is, never on the Desktop, no freeze, its window parked as before",
              plain == true && at == FakeHostWorld.marginSpace && w.freezes == 0 && w.wins[plainWindow]?.priv != nil && said(lines, "its menu pressed on the Desktop") == 0, "\(w.calls.suffix(6))")
        _ = open(e, HostTarget.app("com.apple.Safari"))
        let freezes = w.freezes
        e.hideWoken(bundleId: "com.apple.Safari")
        var made = 0
        let pressed = hostRun { await e.pressAway(bundleId: "com.apple.Safari") { at = w.current; made = woken(); return true } }
        check("woken, one of its app's windows hosted in full screen: pressed on the Desktop under the freeze, its window parked as it was listed, Margin's Space current again before the reveal",
              pressed == true && at == FakeHostWorld.desktop && w.wins[made]?.priv != nil && w.current == FakeHostWorld.marginSpace
              && w.freezes == freezes + 1 && !w.frozen && said(lines, "its window listed and parked") == 1, "\(w.calls.suffix(8)) \(lines.all.suffix(3))")
        e.hideWoken(bundleId: "com.apple.Safari")
        let nothing = hostRun { await e.pressAway(bundleId: "com.apple.Safari") { at = w.current; return true } }
        check("woken, a press that opened nothing within the wait: Margin's Space current again all the same, revealed",
              nothing == true && at == FakeHostWorld.desktop && w.current == FakeHostWorld.marginSpace && !w.frozen && said(lines, "no window within") == 1, "\(lines.all.suffix(3))")
        let refused = hostRun { await e.pressAway(bundleId: "com.apple.Safari") { false } }
        check("woken, a press refused: said so, Margin's Space current again, revealed",
              refused == false && w.current == FakeHostWorld.marginSpace && !w.frozen && said(lines, "the menu not pressed") == 1, "\(lines.all.suffix(3))")
        done()
        hostRun { await e.quitAll() }
    }
    do {
        // A Safari Margin started missing from LaunchServices' list when it's made ready again (the launch's preparation,
        // 2026-12-10 18:51:30: another asked for, refused, the preparation given up): the one Margin started used, never a
        // second launch.
        let (w, e, _) = world()
        let started = hostRun { await e.start(bundleId: "com.apple.Safari") }
        let pid = started??.pid ?? 0
        let launches = w.calls.filter { $0 == "launch com.apple.Safari" }.count
        w.lsGone.insert(pid)
        let again = hostRun { await e.start(bundleId: "com.apple.Safari") }
        check("a Safari Margin started, missing from LaunchServices' list while its process runs: made ready again, it's used, never launched again",
              pid != 0 && launches == 1 && again??.pid == pid && w.calls.filter { $0 == "launch com.apple.Safari" }.count == 1,
              "pid \(pid) again \(String(describing: again??.pid)) \(w.calls.filter { $0.hasPrefix("launch") })")
        w.lsGone.remove(pid)
        hostRun { await e.quitAll() }
    }
    do {
        // A Safari Margin started, left out of LaunchServices' list at one look while its process runs on (2026-11-25
        // 12:49:44): it still runs (the session's wait for its profile's link mustn't take it for quit); once its process
        // is gone, it doesn't.
        let (w, e, _) = world()
        let started = hostRun { await e.start(bundleId: "com.apple.Safari") }
        let pid = started??.pid ?? 0
        w.lsGone.insert(pid)
        let listed = w.running(bundleId: "com.apple.Safari").isEmpty
        let runs = e.appRuns(bundleId: "com.apple.Safari")
        w.apps[pid] = nil
        let gone = e.appRuns(bundleId: "com.apple.Safari")
        check("a Safari Margin started, missing from LaunchServices' list while its process runs: it runs; its process gone: it doesn't",
              pid != 0 && listed && runs == true && gone == false, "pid \(pid) listed-empty \(listed) runs \(String(describing: runs)) gone \(String(describing: gone))")
        w.lsGone.remove(pid)
        hostRun { await e.quitAll() }
    }
    do {
        // Looked for by the session while it waits for the profile's link (an open under way holds the poll off: the woken
        // window sat in Margin's Space over the page area for the 15 s the link took, 2026-11-17 20:47): parked at that
        // look, and counted (the press's evidence that it took). Nothing counted before the window is there.
        let (w, e, _) = world()
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        e.hideWoken(bundleId: "com.apple.Safari")
        let none = e.wokenWindows(bundleId: "com.apple.Safari")
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
        w.apps[sp]?.windows.append(n)
        let one = e.wokenWindows(bundleId: "com.apple.Safari") // (no poll: as during an open)
        check("woken: looked for between polls (an open under way): the window parked out of sight at once and counted; none before it came",
              none == 0 && one == 1 && w.wins[n]?.priv != nil && e.appRuns(bundleId: "com.apple.Safari") == true && e.appRuns(bundleId: "com.apple.Notes") == false,
              "\(none) \(one) \(String(describing: w.wins[n]))")
        w.closeWindow(n)
        e.releaseWoken(bundleId: "com.apple.Safari")
        hostRun { await e.quitAll() }
    }
    do {
        // A Safari the person opened (margin-core session/restart.rs): read as theirs, then restarted on the person's
        // answer: asked to quit, its exit waited for, started again with no Dock icon and the hosting arguments, Margin's
        // from then on. The shell's engine (LateHostEngine) answers both as the engine does.
        let (w, e, _) = world()
        let late = LateHostEngine { e }
        let theirs = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let before = late.safariRun()
        check("restart: a Safari the person opened read as theirs: none of Margin's hosting arguments, nothing of it hosted",
              before == HostSafariRun(pid: theirs, hosting: false, hosted: false), "\(String(describing: before))")
        w.calls = []
        let r = hostRun { await late.restartSafari(pid: theirs) }
        var now: pid_t = 0
        if case .restarted(let p) = r { now = p }
        let quitAt = w.calls.firstIndex(of: "terminate \(theirs)") ?? -1, launchAt = w.calls.firstIndex(of: "launch com.apple.Safari") ?? -1
        check("restart: asked to quit, its exit waited for, then started again with no Dock icon and Margin's hosting arguments",
              now != 0 && now != theirs && w.apps[theirs] == nil && w.apps[now]?.policy == .accessory && quitAt >= 0 && quitAt < launchAt
              && w.lastArguments == e.options.safariArguments, "\(r) \(w.calls)")
        check("restart: from then on the Safari Margin started (its restored windows swept, quit with Margin)",
              e.launchedPid(bundleId: "com.apple.Safari") == now && late.safariRun() == HostSafariRun(pid: now, hosting: true, hosted: false))
        let again = hostRun { await e.restartSafari(pid: now) }
        check("restart: never one Margin started", again == .notRestarted("Margin hosts it already"), "\(again)")
        hostRun { await e.quitAll() }
    }
    do {
        // One that doesn't quit (it asks about a download, and the person keeps it): not restarted, why said, still theirs.
        let (w, e, _) = world()
        let theirs = w.start("com.apple.Safari", policy: .regular, windows: 1)
        w.apps[theirs]?.refusesQuit = true
        let r = hostRun { await e.restartSafari(pid: theirs) }
        var why = ""
        if case .notRestarted(let s) = r { why = s }
        check("restart: one that doesn't quit: not restarted, why said, never started again, still the person's",
              why.hasPrefix("it didn't quit within") && w.apps[theirs] != nil && !w.calls.contains { $0.hasPrefix("launch") } && e.safariRun()?.hosting == false,
              "\(r) \(w.calls)")
        w.apps[theirs]?.refusesQuit = false
        hostRun { await e.quitAll() }
    }
    do {
        // Margin's Safari told apart by its process's arguments too (a Margin before this one started it); none running: nil.
        let (w, e, _) = world()
        check("restart: no Safari running: nothing read", e.safariRun() == nil)
        let p = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        w.argumentsOf[p] = ["-NSMenuEnableMenuBarAgent", "NO", "-AutoShowToolbarInFullScreen", "YES"]
        let started = e.safariRun()
        w.argumentsOf[p] = ["-NSMenuEnableMenuBarAgent", "YES"]
        let other = e.safariRun()
        check("restart: a Safari started with Margin's menu bar argument is Margin's; another value isn't",
              started?.hosting == true && other?.hosting == false, "\(String(describing: started)) \(String(describing: other))")
        let hosting = ["-NSMenuEnableMenuBarAgent", "NO", "-AutoShowToolbarInFullScreen", "YES"]
        check("restart: the argument and its value next to each other, in that order",
              HostEngine.hasHostingArguments(["-x", "-NSMenuEnableMenuBarAgent", "NO"], hosting) && !HostEngine.hasHostingArguments(["NO", "-NSMenuEnableMenuBarAgent"], hosting)
              && !HostEngine.hasHostingArguments(nil, hosting) && !HostEngine.hasHostingArguments([], hosting) && !HostEngine.hasHostingArguments(["-NSMenuEnableMenuBarAgent", "NO"], []))
        // KERN_PROCARGS2's layout: the count, the executable's path and its padding, the arguments, the environment.
        var raw: [UInt8] = [3, 0, 0, 0]
        raw += Array("/A/Safari".utf8) + [0, 0, 0] + Array("Safari".utf8) + [0] + Array("-NSMenuEnableMenuBarAgent".utf8) + [0] + Array("NO".utf8) + [0] + Array("HOME=/x".utf8) + [0]
        check("restart: a process's arguments read from the kernel's layout, its own name and the environment left out",
              RealHostSystem.arguments(procargs: raw) == ["-NSMenuEnableMenuBarAgent", "NO"] && RealHostSystem.arguments(procargs: [9, 0, 0, 0, 65, 0, 66, 0]) == nil
              && RealHostSystem.arguments(procargs: [1, 0]) == nil, "\(String(describing: RealHostSystem.arguments(procargs: raw)))")
        let real = RealHostSystem.arguments(procargs: [1, 0, 0, 0] + Array("/bin/x".utf8) + [0, 0] + Array("x".utf8) + [0])
        check("restart: a process with no arguments of its own: none", real == [], "\(String(describing: real))")
        hostRun { await e.quitAll() }
    }
}
