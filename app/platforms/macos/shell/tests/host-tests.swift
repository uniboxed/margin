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
    var current = FakeHostWorld.marginSpace { didSet { if current != oldValue { beneath = nil } } }
    // A Desktop drawn beneath the current full-screen Space (`showBeneath`, or that Space made current over it with
    // no Space change of macOS's own): its windows on screen under that Space's. Over at any change of Space
    // (the probes, 2026-12-21: not drawn any more after a swipe away and back).
    var beneath: UInt64?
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
    func onCurrent(_ window: Int) -> Bool { if let h = toolbarHost(window) ?? stripHost(window) { return onCurrent(h) }; return wins[window].map { $0.priv == nil && $0.spaces.contains(current) } ?? false }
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
    var desktopRaises: [Int] = []
    private func selected(_ focus: DesktopFocus) -> Bool {
        focus.beneath ? current == focus.shell && beneath == focus.desktop : current == focus.desktop
    }
    func raiseDesktopWindow(_ focus: DesktopFocus) async -> Bool {
        guard selected(focus), focus.launch.identifies(app(pid: focus.launch.pid)),
              windowOwner(focus.window) == focus.launch.pid, !inputInterrupted else { return false }
        desktopRaises.append(focus.window)
        return true
    }
    func focusLaunch(_ focus: DesktopFocus) async -> Bool {
        guard selected(focus), focus.launch.identifies(app(pid: focus.launch.pid)),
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
        if apps[pid]?.policy == .regular, front != pid { front = pid; dockFollows(pid) }
        if frontShowsDesktop, front != pid, current != Self.desktop, beneath != Self.desktop, wins.values.contains(where: { $0.pid == pid && $0.priv == nil && $0.spaces == [Self.desktop] }) {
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
        if keyFollowsFocus, handBackTakes { focused[pid] = window }
        return true
    }
    // Safari's key window as the chrome's reads see it (off unless a test turns it on): a window's page given the keys
    // makes it its app's key (focused) window; the hand-back to the one key before (`focusWithoutRaise`) takes, or loses
    // its race with Safari's own move (`handBackTakes` false: the real Mac, 2026-12-19 22:56, two panes' keys back and
    // forth); `keyReads`: each window's read (`chromeRead`), the key one's and the others' ("elsewhere": the app's
    // focused element in another of its windows).
    var keyFollowsFocus = false
    var handBackTakes = true
    var keyReads: (key: String, other: String)?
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
        if keyFollowsFocus { focused[pid] = window }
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
        if let reads = keyReads { return HostChromeRead(focus: focused[pid] == window ? reads.key : reads.other, sheet: false, dialog: nil, find: nil) }
        let sheet = wins[window]?.fullScreen != true && serverExtra.contains { $0.number == 99_000 + window }
        return HostChromeRead(focus: isToolbarOut(window) ? "address" : "page", sheet: sheet, dialog: nil, find: nil)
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
    // A window-mode (ordinary) window's sheet forces no toolbar down and raises nothing: only listed, hanging from its top,
    // and Accessibility's read says it's up (`chromeRead`).
    func showSheet(_ n: Int) {
        guard let pid = wins[n]?.pid, let f = bounds(window: n) else { return }
        if wins[n]?.fullScreen != true {
            serverExtra.removeAll { $0.pid == pid && $0.number == 99_000 + n }
            serverExtra.append(ServerWindow(number: 99_000 + n, pid: pid, layer: 0, bounds: CGRect(x: f.midX - sheetSize.width / 2, y: f.minY + sheetTop, width: sheetSize.width, height: sheetSize.height), onScreen: true))
            return
        }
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
        if let h = toolbarHost(n) ?? stripHost(n) { return hiddenInFullScreen(h) }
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
        calls.append("spacing \(Int(value.width))")
        layGroup(space)
        return true
    }

    var assignSameMovesNothing = false
    var assignedTo: [pid_t: UInt64] = [:]
    func assign(_ app: HostApp, to space: UInt64) -> Bool {
        guard app.identifies(self.app(pid: app.pid)) else { return false }
        assignments.append((app.pid, space))
        guard !fail.contains("assign") else { return false }
        // (macOS 27: a process assigned again to the Space it's assigned to moves nothing, the real Mac 2026-12-19.)
        let same = assignSameMovesNothing && assignedTo[app.pid] == space
        assignedTo[app.pid] = space
        if !same, !fail.contains("assignNoOp"), !assignAfterActivation || frontedApps.contains(app.pid) {
            for n in apps[app.pid]?.windows ?? [] where wins[n]?.fullScreen == false {
                wins[n]?.spaces = [space]
            }
        }
        return true
    }
    // The Dock changes Space for a window the active app orders in on a Desktop that isn't the current Space, drawn beneath
    // it or not (the real Mac, 2026-12-22): an app with a Dock icon activated by Accessibility, Phone out of hiding.
    var dockFollowsOrder = false, activatesOnUnhide = false
    // Asks out of hiding taken and come to nothing (Calculator, once in 50 as its Desktop became the current Space).
    // `hiddenUnlisted`: a hidden app's windows not listed by the window server, as on the real Mac.
    var lostUnhides = 0, unhideAsks = 0, hiddenUnlisted = false
    func dockFollows(_ pid: pid_t) {
        guard dockFollowsOrder, current != Self.desktop, wins.values.contains(where: { $0.pid == pid && $0.priv == nil && $0.spaces == [Self.desktop] }) else { return }
        current = Self.desktop
        currentSince = clock
    }
    func setHidden(_ value: Bool, for app: HostApp) async -> Bool {
        guard app.identifies(self.app(pid: app.pid)), !fail.contains("AXHidden") else { return false }
        if !value { unhideAsks += 1 }
        if value { hidden.insert(app.pid) }
        else if lostUnhides > 0, hidden.contains(app.pid) { lostUnhides -= 1 }
        else if hidden.remove(app.pid) != nil {
            unhiddenAt[app.pid] = clock
            // (Phone: the active app as it comes out of hiding, its window ordered in then.)
            if activatesOnUnhide { front = app.pid; dockFollows(app.pid) }
        }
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
    // An app on a Desktop that isn't the current Space tells Accessibility of no window until it has been the active app
    // (the real Mac, 2026-12-22).
    var axWhenActive = false
    func axHides(_ pid: pid_t) -> Bool {
        hidden.contains(pid) || (axWhenActive && !frontedApps.contains(pid)) || (apps[pid].map { needsEnhanced.contains($0.bundle) } == true && enhanced[pid] != true)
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
    // Apps whose window in full screen has its toolbar as a window of its own (Mail's 69769, 2026-11-17: 1512×88): on macOS
    // 27 AppKit's full-screen toolbar window, across its window's top band at its tile's width, `stripFrame`'s height,
    // in its Spaces, shown with it and grouped with it by the window server (`stripHost`: the real Mac, 2026-12-18, every
    // member's toolbar window at its tile, 1402×52, 680×32, 1402×68, in Margin's Space); `stripLingers`: it stays after
    // the window's first exit, where it was then and no longer its window's, gone at the next ask out.
    var stripOnFullScreen: Set<String> = []
    var stripLingers: Set<String> = []
    var strips: [Int: Int] = [:] // the window → its strip
    var lingered: Set<Int> = []
    static let stripFrame = CGRect(x: 0, y: 33, width: 1512, height: 88)
    func makeStrip(for window: Int) {
        guard let w = wins[window], strips[window] == nil, let bundle = apps[w.pid]?.bundle, stripOnFullScreen.contains(bundle) else { return }
        let n = nextWindow
        nextWindow += 1
        let at = bounds(window: window) ?? Self.stripFrame
        var strip = Win(pid: w.pid, spaces: w.spaces, frame: CGRect(x: at.minX, y: at.minY, width: at.width, height: Self.stripFrame.height))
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
        if let owner = toolbarHost(window) ?? stripHost(window) { return [window, owner] }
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
    // The window a full-screen strip is the toolbar of while it's in full screen and the strip hasn't lingered.
    func stripHost(_ n: Int) -> Int? {
        guard let h = strips.first(where: { $0.value == n })?.key, !lingered.contains(h), wins[h]?.fullScreen == true else { return nil }
        return h
    }
    func dropStrip(of window: Int, asked: Bool) {
        guard let n = strips[window] else { return }
        if let pid = wins[window]?.pid, let bundle = apps[pid]?.bundle, stripLingers.contains(bundle), !lingered.contains(window), !asked {
            // (Left where it was, at its window's top band then, in its Space: no longer its window's.)
            let frame = bounds(window: n), spaces = spaces(window: n)
            lingered.insert(window)
            wins[n]?.frame = frame
            if let spaces { wins[n]?.spaces = spaces }
            return
        }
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
        // (Another app's activation taking the screen from a Space just made current: `takeScreen`.)
        if let t = screenTaken, clock + 1e-9 >= t.at {
            screenTaken = nil
            if current == t.space { current = t.to; currentSince = clock }
        }
        // (The Dock's exit of a leftover, as on 27.3: the tile it's given taken out, its placeholder window gone; its
        // last: its transition back to `goto`, then the leftover gone.)
        for (space, e) in exits where clock + 1e-9 >= e.at {
            exits[space] = nil
            if let held = tiles[space], held.count > 1 {
                tiles[space] = held.filter { $0 != e.tile }
                tileWindow[e.tile] = nil
                noteListing()
                continue
            }
            if otherDisplay.contains(space) { otherCurrent = e.goto } else { current = e.goto; currentSince = clock }
            tiles[space] = nil
            owner[space] = nil
            noteListing()
        }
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
    // An app with unsaved work answering its quit with a sheet on its window instead of quitting (TextEdit's "Do you want
    // to keep this new document?", the real Mac 2026-12-18): put up where that window is, on whatever Space (its Desktop,
    // out of sight), once; the app runs on until it's answered (`answerQuit`).
    var sheetOnQuit: Set<pid_t> = []
    var lastQuestion: (Int, Int)?
    var pressErrors: [Int: Int32] = [:]
    func pressError(window: Int) -> Int32? { pressErrors[window] }
    var onAsking: ((Int) -> Void)?
    var unreadablePrompt: ((Int) -> Bool)?
    func asking(pid: pid_t, window: Int) async -> Bool? {
        onAsking?(window)
        if unreadablePrompt?(window) == true { return nil }
        guard !fail.contains("ax"), apps[pid] != nil else { return nil }
        // (Accessibility lists none of an app's windows off the current Space: a sheet on a window on its Desktop isn't
        // read from Margin's Space (the real Mac, 2026-12-18: TextEdit's, 0 windows listed).)
        if axCurrentOnly, !onCurrent(window) { return false }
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
    // The question an app answered its quit with, answered (`sheetOnQuit`): its sheet gone; Delete or Save, the app's
    // quit goes on (gone, its window with it); Cancel, it runs on with its window.
    func answerQuit(pid: pid_t, over window: Int, quits: Bool) {
        guard let named = sheetOn[window], let shown = apps[pid]?.windows.first(where: { $0 == named - 1 }) else { return }
        unask(pid: pid, (shown, named))
        if quits { quitNow(pid) }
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

    // Minimized by Accessibility (`minimized`, off screen from then, still in its Spaces as the window server lists it: the
    // real Mac, 2026-12-18): a window of that app's, never one without a minimize button (a toolbar or strip window,
    // AXUnknown: its AXMinimized isn't settable).
    func minimize(pid: pid_t, window: Int) async -> Bool {
        calls.append("minimize \(window)")
        guard !fail.contains("ax"), let w = wins[window], w.pid == pid, !axHides(pid), w.axRole != "AXWindow/AXUnknown" else { return false }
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
        guard let w = wins[window], w.pid == pid, w.axRole != "AXWindow/AXUnknown" else { return false }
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
        if sheetOnQuit.remove(pid) != nil, let n = a.windows.first(where: { wins[$0] != nil }) {
            sheetOn[n] = question(pid: pid, over: n, role: "AXSheet").1
            return true
        }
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
        // (Each Margin window's Space: its base a window of Margin's, pid 1; a second Margin window has its own.)
        for (space, pair) in tiles where anchorsOn && !exitLeavesTile && pair.count == 2 {
            guard let base = pair.first, let shell = tileWindow[base], wins[shell]?.pid == 1, space == Self.marginSpace || shell != Self.marginWindow,
                  let tile = pair.last, let window = tileWindow[tile], a.windows.contains(window) else { continue }
            tiles[space] = [base]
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
                let lost = inactiveExitLost && w.tiled && (activatedAt.last?.0 ?? front) != pid
                w.tiled = false
                if lost { w.spaces = []; w.priv = nil } // (no Desktop reached: in no Space, the real Mac 2026-12-18 17:23:01)
                else if w.priv == nil || exitUnparks { w.priv = nil; w.spaces = [Self.desktop] }
                if exitTransient > 0, !lost {
                    let n = 90_000 + window
                    serverExtra.append(ServerWindow(number: n, pid: pid, layer: 0, bounds: CGRect(x: 200, y: 200, width: 900, height: 600), onScreen: true, alpha: 1))
                    transientUntil[n] = clock + exitTransient
                }
            }
        }
        wins[window] = w
        noteListing()
        return true
    }
    var fullScreenUnread: Set<Int> = [] // windows whose AXFullScreen doesn't read (set, it's taken)
    // A tile's exit from full screen while its app isn't the active one leaves its window in no Space (macOS 27.3: the
    // final pair's exit at Margin's quit, and from a Margin window whose Space isn't shown).
    var inactiveExitLost = false
    // A tile's exit from full screen leaves a window of its app the window server lists on its Desktop for this long
    // (TextEdit's window of the exit, the real Mac 2026-12-18 18:12:16, gone within a second); 0: none.
    var exitTransient: Double = 0
    var transientUntil: [Int: Double] = [:]
    var fullScreenReportDelay: Double = 0 // Space listed before AXFullScreen reflects the change
    // A window still on its way into the full-screen Space it was born in, until this clock: Accessibility reads it out
    // of full screen, and a companion's join into its Space is refused (Safari's pane, the real Mac 2026-12-19 21:07:29).
    var settlingUntil: [Int: Double] = [:]
    func isFullScreen(pid: pid_t, window: Int) async -> Bool? {
        guard axReads(window), !fullScreenUnread.contains(window), !fail.contains("ax") else { return nil }
        if let started = askedAt[window], clock - started < fullScreenReportDelay { return false }
        if let until = settlingUntil[window], clock < until { return false }
        return wins[window].flatMap { $0.pid == pid ? $0.fullScreen : nil }
    }
    var main: [pid_t: Int] = [:] // the app's main window; none set: its last window
    var focused: [pid_t: Int] = [:] // its focused window; none set: none
    var axAppUnread = false // the app's main and focused windows don't read
    func mainWindow(pid: pid_t) async -> Int? {
        guard !axAppUnread, !axHides(pid), let n = main[pid] ?? apps[pid]?.windows.last(where: { toolbarHost($0) == nil && stripHost($0) == nil }) else { return nil }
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
    // Safari's toolbars made again (SafariBare.swift): said, taken unless `rebuildRefused`; a window's own top 28 pt with
    // no toolbar unless `safariTops` says otherwise.
    var rebuildRefused = false
    var rebuildTakes = 0.0 // (how long each takes: Safari's took 0.1–1.1 s on the real Mac)
    var safariTops: [Int: (top: CGFloat, toolbar: Bool)] = [:]
    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        calls.append("rebuild toolbars \(pid)")
        guard apps[pid] != nil, !rebuildRefused else { return (false, "refused") }
        if rebuildTakes > 0 { await sleep(rebuildTakes) }
        return (true, "the stand-in's")
    }
    func safariTop(pid: pid_t, window: Int) async -> (top: CGFloat, toolbar: Bool)? {
        guard wins[window]?.pid == pid else { return nil }
        return safariTops[window] ?? (28, false)
    }

    // ---- the window server ----
    var serverExtra: [ServerWindow] = [] // windows only the window server lists (a small panel, another layer)
    func serverWindows(pid: pid_t) -> [ServerWindow]? {
        guard !fail.contains("server") else { return nil }
        let own = wins.keys.sorted().compactMap { n -> ServerWindow? in
            guard let w = wins[n], w.pid == pid, serverMade(n), let b = bounds(window: n) else { return nil }
            return ServerWindow(number: n, pid: pid, layer: layers[n] ?? 0, bounds: b, onScreen: onCurrent(n) && !orderedOut.contains(n) && !hiddenInFullScreen(n), alpha: transparentWindows.contains(n) ? 0 : 1)
        }
        return own + serverExtra.filter { $0.pid == pid && transientUntil[$0.number].map { clock < $0 } != false }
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
        if let h = stripHost(window) {
            guard let frame = bounds(window: h) else { return nil }
            return CGRect(x: frame.minX, y: frame.minY, width: frame.width, height: Self.stripFrame.height)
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
    func shows(_ n: Int) -> Bool { if let h = toolbarHost(n) ?? stripHost(n) { return shows(h) }; return !blank && !orderedOut.contains(n) && !hiddenInFullScreen(n) && (wins[n].map { $0.priv == nil && ($0.spaces.contains(current) || beneath.map($0.spaces.contains) == true) && !hidden.contains($0.pid) && !minimized.contains(n) } ?? false) }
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
    var displays: [CGRect]?
    func displayFrames() -> [CGRect]? { displays }
    func currentSpaces() -> [String]? { ["\(current)\(blank ? " (not listed)" : "")"] }
    func spaces(window: Int) -> [UInt64]? {
        if let h = toolbarHost(window) ?? stripHost(window) { return spaces(window: h) }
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
    var delayNextSelection = false
    func setCurrentSpace(_ space: UInt64, from origin: UInt64, launchDesktop: UInt64?) -> Bool {
        beforeSelection?()
        guard currentSpace(onDisplayOf: space) == origin, otherDisplay.contains(space) == otherDisplay.contains(origin),
              spaceType(origin) == (origin == launchDesktop ? 0 : 4),
              spaceType(space) == (space == launchDesktop ? 0 : 4) else { return false }
        guard setCurrentSpace(space) else { return false }
        // (A full-screen Space made current over a Desktop this way: the Desktop still drawn under it.)
        if origin == launchDesktop, current == space, !fail.contains("beneathLost") { beneath = origin }
        return true
    }
    func showBeneath(_ desktop: UInt64, under space: UInt64) -> Bool {
        calls.append("beneath \(desktop)")
        guard !fail.contains("showBeneath"), current == space, tiles[space] != nil, spaceType(desktop) == 0,
              otherDisplay.contains(space) == otherDisplay.contains(desktop) else { return false }
        beneath = desktop
        return true
    }
    // The Dock's own change (a swipe): the Desktop current, nothing drawn beneath it; the Spaces between them first.
    var swipesThrough: [UInt64] = []
    func swipe(to desktop: UInt64, from space: UInt64) -> Bool {
        calls.append("swipe \(desktop)")
        guard !fail.contains("swipe"), current == space else { return false }
        if !fail.contains("swipeIgnored") { current = swipesThrough.isEmpty ? desktop : swipesThrough.removeFirst() }
        return true
    }
    func setCurrentSpace(_ space: UInt64) -> Bool {
        calls.append("current \(space)")
        guard !fail.contains("setCurrent") else { return false }
        if delayNextSelection {
            delayNextSelection = false
            onClock = { [unowned self] in
                self.onClock = nil
                self.current = space
                self.currentSince = self.clock
            }
            return true
        }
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
        if hiddenUnlisted, let pid, hidden.contains(pid) { return nil }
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
    // The Dock's exit (DockTiles.swift `DockExit`), as the real Mac had it (27.3, 2026-12-18): refused unless the
    // leftover is its display's current Space ("not the current space") and owned by nobody, with that tile and
    // window; Margin's own live Space accepted and nothing changes (a placeholder can't be taken out of a live Space);
    // else that tile is taken out (`exitTakes`; 12:11:13, Discord's of two), and with the last the Dock goes back to
    // `goto` and the leftover is gone. `fail` "exit": refused;
    // "exitSilent": accepted, nothing changes. `exitsLeftovers` false: not offered on this run.
    var exitsLeftovers = true
    var exitTakes = 0.53
    var exits: [UInt64: (at: Double, goto: UInt64, tile: UInt64)] = [:]
    // A Space made current taken from `after` later, to `to`, its next `times` times (the real Mac 27.3, 2026-12-18
    // 11:50:31: macOS gave the front to HostsMachine as the leftover was made current, its window on the Desktop was
    // ordered in, and the Dock switched to the Desktop 0.19 s after).
    var takeScreen: [UInt64: (after: Double, to: UInt64, times: Int)] = [:]
    var screenTaken: (at: Double, space: UInt64, to: UInt64)?
    func makeCurrent(_ space: UInt64, hiding previous: UInt64) -> Bool {
        calls.append("show \(space) hiding \(previous)")
        guard !fail.contains("makeCurrent"), spaceType(space) != nil, currentSpace(onDisplayOf: space) == previous,
              otherDisplay.contains(space) == otherDisplay.contains(previous) else { return false }
        if otherDisplay.contains(space) { otherCurrent = space } else { current = space; currentSince = clock }
        if let t = takeScreen[space], t.times > 0 {
            takeScreen[space] = (t.after, t.to, t.times - 1)
            screenTaken = (clock + t.after, space, t.to)
        }
        return true
    }
    func exitLeftover(_ space: UInt64, tile: UInt64, window: Int, goto: UInt64) -> Bool? {
        calls.append("exit \(space) \(tile) \(window) \(goto)")
        guard exitsLeftovers, !fail.contains("exit"), currentSpace(onDisplayOf: space) == space,
              tiles[space]?.contains(tile) == true, tileWindow[tile] == window, owner[space] == nil, !theirSpaces.contains(space) else { return false }
        guard space != Self.marginSpace, !fail.contains("exitSilent") else { return true }
        exits[space] = (clock + exitTakes, goto, tile)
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
        layGroup(space)
        for (n, p) in pending where p.space == space && p.reservedAt == nil { pending[n]?.reservedAt = clock; if p.deliveredAt == nil { reservedEarly.insert(n) } }
        return true
    }
    func reserved(space: UInt64) -> SlotEdges? { reservation[space] ?? .zero }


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
    var moveRefused = false // the bridge's tile move is sent and nothing moves
    var groupSync: [Int?] = []
    var onCompanion: (() -> Void)?
    var relaid = 0 // layouts laid out again by a tile change
    var placeholders: Set<UInt64> = [] // tiles left with no window by an app that was killed
    // A tiled window out of full screen leaves its tile in that Space, empty, until its app quits (the real Mac,
    // 2026-11-17 23:32: Margin's Space outlived Margin's quit with such a tile in it). Off: the tile goes with it.
    var exitLeavesTile = true
    var closeLeavesPlaceholder = true // a tiled window its app closed leaves a placeholder window in its tile (off: the tile goes)
    // ...the window server's (macOS 27.3, decisions/2026-12-18-placeholder-tiles.md: pid 199 there, no app of the person's),
    // in a Space of three tiles or more; else its app's (the tiles route's, 2026-11-18 01:19)
    var serverPlaceholders = false
    static let serverPid: pid_t = 88
    // A tiled window that's its layout's second coming back into that Space (a switch) lays the first two out again (the
    // real Mac, 2026-11-17 23:31:42: Chameleon 1, the second tile of Margin's Space, at a third's width as it was shown).
    var rejoinRelays = false
    var rejoinRelaysOnce = false // ...only the first time after a tile came into or left that Space (the real Mac, 23:52)
    var relayPending = false
    var onReveal: (() -> Void)?
    var onFreeze: (() -> Void)?
    var emptyTiles: [UInt64: pid_t] = [:]
    static let tileDisplay = CGRect(x: 0, y: 0, width: 1512, height: 982), band: CGFloat = 33
    func tileOf(_ window: Int) -> UInt64? { tileWindow.first { e in e.value == window && tiles.values.contains { $0.contains(e.key) } }?.key }
    var extraTitleBand: Set<String> = []
    func tileBounds(_ t: UInt64) -> CGRect {
        let r = tileRects[t] ?? Self.tileDisplay
        let bundle = tileWindow[t].flatMap { wins[$0] }.flatMap { apps[$0.pid]?.bundle }
        let inset = Self.band + (bundle.map(extraTitleBand.contains) == true ? 30 : 0)
        return CGRect(x: r.minX, y: r.minY + inset, width: r.width, height: r.height - inset)
    }
    // The 27.3 group's own layout (decisions/2026-12-19-split-panes-as-tiles.md), once a divider was set in that Space
    // (`groupDivider`): the layout rect is the display less the reservation; the tile after the base starts the gap past
    // the divider and takes the layout's width less the gap once per tile after the base, less the base's own width, the
    // layout's whole height; every other tile keeps its rect. Laid out again at every write (the gap, the reservation, a
    // tile moved in or within). One laid below its window's minimum is recorded (`laidTooSmall`): WindowServer takes a
    // tile out then.
    var groupDivider: [UInt64: CGFloat] = [:]
    var laidTooSmall: [(tile: UInt64, rect: CGRect)] = []
    @discardableResult func layGroup(_ space: UInt64) -> Bool {
        guard tilesOn, let divider = groupDivider[space], let list = tiles[space], list.count >= 2,
              let edges = reservation[space] else { return false }
        let layout = edges.inset(Self.tileDisplay)
        let gaps = CGFloat(list.count - 1), base = divider - layout.minX
        let r = CGRect(x: divider + spacing.width, y: layout.minY,
                       width: layout.width - spacing.width * gaps - base, height: layout.height)
        tileRects[list[1]] = r
        if let n = tileWindow[list[1]], let pid = wins[n]?.pid, let bundle = apps[pid]?.bundle, let min = minSize[bundle],
           r.width < min.width || r.height < min.height + Self.band {
            laidTooSmall.append((list[1], r))
        } else if r.width < 1 || r.height < 1 {
            laidTooSmall.append((list[1], r))
        }
        return true
    }
    func relayFirstTwo(_ space: UInt64) {
        guard tilesOn, let list = tiles[space], !list.isEmpty else { return }
        relaid += 1
        relayPending = true
        if layGroup(space) { return }
        let full = Self.tileDisplay
        if list.count == 1 { tileRects[list[0]] = full; return }
        let half = ((full.width - 12) / 2).rounded(.down)
        tileRects[list[0]] = CGRect(x: 0, y: 0, width: half, height: full.height)
        tileRects[list[1]] = CGRect(x: full.width - half, y: 0, width: half, height: full.height)
    }
    func tiles(of space: UInt64) -> [UInt64]? { tilesOn ? tiles[space] : nil }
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
    // The stand-in's own tile move, which the tests' single-Space group uses to detach a tile into a spare Space
    // (`groupOperations.detach`). `anchorsOn` (named for the anchors of the route before macOS 27, which first needed it):
    // a tile moved within its own Space goes to that index, and a quitting app's tile in Margin's two-tile Space goes with it.
    var anchorsOn = false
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
    // macOS taking a member out of another app's full-screen Space on its own, into a full-screen Space of its own, its
    // tile with it (the real Mac 2026-12-20: a divider's drag with a tile left of the page area, every member so at once).
    func dissolve(_ window: Int) {
        guard let tile = tileWindow.first(where: { $0.value == window })?.key, let pid = wins[window]?.pid,
              let from = tiles.first(where: { $0.value.contains(tile) })?.key else { return }
        tiles[from] = tiles[from]?.filter { $0 != tile }
        let space = nextId
        nextId += 1
        tiles[space] = [tile]
        owner[space] = pid
        wins[window]?.spaces = [space]
        wins[window]?.tiled = false
        wins[window]?.member = false
        wins[window]?.memberFrame = nil
        wins[window]?.priv = nil
        relayFirstTwo(from)
        noteListing()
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
            if w.tiled, closeLeavesPlaceholder, owner[space] != w.pid, !serverPlaceholders || list.count >= 3, let t = list.first(where: { tileWindow[$0] == n }) {
                let ph = nextWindow
                nextWindow += 1
                tileWindow[t] = ph
                placeholders.insert(t)
                wins[ph] = Win(pid: serverPlaceholders ? Self.serverPid : w.pid, spaces: [space], frame: tileRects[t] ?? Self.tileDisplay)
                if !serverPlaceholders { apps[w.pid]?.windows.append(ph) }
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
    var ignoresExits = 0 // this many asks out of full screen answered and not done (Safari still on its way in), then done
    var opensFullScreen = false // Safari opens the window it's asked for in full screen, in a Space of its own (its main window full screen: the real Mac 2026-12-19)
    var opensSettling = 0.0 // …and it's on its way in that long after (`FakeHostWorld.settlingUntil`)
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
            if opensFullScreen {
                world.applyFullScreen(pid: pid, window: n, true)
                if opensSettling > 0 { world.settlingUntil[n] = world.clock + opensSettling }
            }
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
        if !on, ignoresExits > 0 { ignoresExits -= 1; return true }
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
    var encodings = Dictionary(uniqueKeysWithValues: HostCalls.selectors.map { ($0.label, $0.encoding) })
    var hasClass = true
    func open(_ framework: PrivateFramework) -> Bool { frameworks.contains(framework) }
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        guard frameworks.contains(framework), functions.contains(name) else { return nil }
        return UnsafeRawPointer(bitPattern: 0x1000) // never called
    }
    func objcClass(_ name: String) -> AnyClass? { hasClass && name == HostCalls.destroyClass ? NSObject.self : nil }
    func responds(_ className: String, _ selector: String) -> Bool { className == HostCalls.destroyClass && hasClass && encodings["\(className) -\(selector)"] != nil }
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
        return (w, e, url)
    }
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933) // the theme's frame: a 268 pt sidebar and 8 pt margins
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

    // (Every world places by process assignment: the engine's one route.)
    func ordinary() -> (FakeHostWorld, HostEngine, URL) { world() }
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
            // (The guest's tile starts the spacing past the divider: -1 at rest, more negative for a page past the left,
            // a split's pane's left past it; the group's own law, `layGroup`.)
            _ = edges
            w.groupDivider[s] = divider.x
            return w.layGroup(s)
        }, detach: { tile, spare in
            w.moveTile(tile, to: spare, index: 1)
        }, companion: { _, source in
            if let source, (w.tiles[source] ?? []).contains(where: { t in w.tileWindow[t].flatMap { w.settlingUntil[$0] }.map { w.clock < $0 } == true }) {
                return nil
            }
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
            w.onCompanion?()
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
            // (A sheet over the focused window, drawn as a window of its own: what the window server finds there.)
            let focused = w.focused[front] ?? 0
            if let named = w.sheetOn[focused], w.wins[named - 1]?.pid == front { return named - 1 }
            return focused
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
        var edgeSaid: [Bool] = []
        e.hostedTile = { edgeSaid.append($0) }
        let result = open(e, textEdit, belowBar)
        guard let h = e.hosts[textEdit.id] else { check("a title row test has its document", false); return }
        check("a grouped launch asks for an app-managed row without enabling the menu agent",
              w.lastArguments.suffix(2) == ["-AppleMenuBarVisibleInFullscreen", "YES"] && w.lastArguments.contains("-NSMenuEnableMenuBarAgent"))
        check("reserve only the part of the top toolbar the app did not already reserve",
              result == .shown(textEdit.id, placed: true) && w.reservation[space]?.top == 10 && w.bounds(window: h.window) == belowBar,
              "result \(String(describing: result)) frame \(String(describing: w.bounds(window: h.window)))")
        check("a member: Margin's window told its page may pass the window's edge (its Library slides the page, its width kept)",
              e.hosts[textEdit.id]?.direct != nil && edgeSaid.last == true, "\(edgeSaid)")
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
    // The Library slides a hosted page past the display's edge, its width kept (2026-12-18-library-slides-hosted.md):
    // past the right by a negative right reservation, past the left by the gap after Margin's base tile, never by a
    // left reservation (that moves Margin's own tile and its panel).
    do {
        let (w, e) = groupedWorld()
        let space = FakeHostWorld.marginSpace
        _ = open(e, textEdit, page)
        guard let h = e.hosts[textEdit.id] else { check("a sliding test has its document", false); return }
        check("at rest: the page itself, the spacing -1", w.bounds(window: h.window) == page && w.spacing.width == -1,
              "\(String(describing: w.bounds(window: h.window))) \(w.spacing)")
        let pastRight = page.offsetBy(dx: 147, dy: 0)
        hostRun { await e.pageRectChanged(placed(pastRight)) }
        check("a page past the right edge: the window there, its width kept, the right reservation negative",
              w.bounds(window: h.window) == pastRight && (w.reservation[space]?.right ?? 0) < 0 &&
              w.reservation[space]?.left == 0 && w.spacing.width == -1,
              "\(String(describing: w.bounds(window: h.window))) \(String(describing: w.reservation[space])) \(w.spacing)")
        var pastLeft = page
        pastLeft.origin.x = FakeHostWorld.display.minX - 147
        hostRun { await e.pageRectChanged(placed(pastLeft)) }
        check("a page past the left edge: the window there, its width kept, by the spacing, no left reservation",
              w.bounds(window: h.window) == pastLeft && w.reservation[space]?.left == 0 &&
              w.spacing.width == pastLeft.minX - (FakeHostWorld.display.minX + FullScreenGroup.baseWidth),
              "\(String(describing: w.bounds(window: h.window))) \(String(describing: w.reservation[space])) \(w.spacing)")
        hostRun { await e.pageRectChanged(placed(page)) }
        check("back at rest: the page itself, the spacing -1 again", w.bounds(window: h.window) == page && w.spacing.width == -1,
              "\(String(describing: w.bounds(window: h.window))) \(w.spacing)")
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
    // An app the person started that runs with no window at all (HostsMachine, the real Mac 2026-12-18 10:17:47: "already
    // open outside Margin" at its open and at each Open in Margin, until it was quit): reopened, its one new window
    // borrowed and placed, no card (no window of the person's to take: decisions/2026-12-07-outside-apps.md); its process
    // never Margin's (never assigned, hidden or quit). One with a window of its still gets the card. A window it closed
    // but keeps (ordered out, still listed in the Desktop's Space: HostsMachine's 1020×732, the real Mac 2026-12-18
    // 10:58:15, carded) is none.
    for (how, windows) in [("its open", 0), ("Open in Margin", 0), ("its closed window kept ordered out", 1),
                           ("its open, a window of its on the Desktop", 1)] {
        let (w, e) = groupedWorld(dock: true)
        let pid = w.start("com.apple.TextEdit", policy: .accessory, windows: windows)
        let kept = how == "its closed window kept ordered out"
        if kept, let n = w.apps[pid]?.windows.first { w.orderedOut.insert(n) }
        w.onReopen = { [unowned w] p in
            if kept, let n = w.apps[p]?.windows.first, w.orderedOut.remove(n) != nil { // (the kept one ordered in, where it's current)
                w.wins[n]?.spaces = [w.current]
                return n
            }
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: p, spaces: [w.current])
            w.apps[p]?.windows.append(n)
            return n
        }
        let take = how == "Open in Margin"
        let result = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow,
                                            marginSpace: FakeHostWorld.marginSpace, asksFirst: !take, takeOutside: take) }
        w.onReopen = nil
        let host = e.hosts[textEdit.id]
        if windows == 0 || kept {
            check("an app the person started, running with no window (\(how)): reopened, its new window borrowed and placed, its process never Margin's",
                  result == .shown(textEdit.id, placed: true) && w.calls.contains("reopen \(pid)") && host?.pid == pid &&
                  host?.launchedByMargin == false && host?.borrowed != nil && host?.direct != nil && e.launched.isEmpty &&
                  w.assignments.isEmpty && !w.hidden.contains(pid), "\(String(describing: result)) \(w.calls.suffix(16))")
            hostRun { await e.quitAll() }
            check("… and Margin's quit leaves it running (\(how))", w.apps[pid] != nil && !w.calls.contains("terminate \(pid)"), "\(w.calls.suffix(12))")
        } else {
            check("an app the person started with a window of its on the Desktop: carded, never reopened",
                  result == .failed(.outside, "com.apple.TextEdit is already open outside Margin. Its windows were left in place.") &&
                  !w.calls.contains("reopen \(pid)") && host == nil, "\(String(describing: result)) \(w.calls.suffix(12))")
            hostRun { await e.quitAll() }
        }
    }
    // An app restored from a tile can reopen on the Desktop with AXFullScreen
    // still true. The Desktop selected by its activation is not the destination.
    for state in ["stale", "ordinary", "user input", "other window", "native", "refused"] {
        let (w, e) = groupedWorld(dock: true)
        let pid = w.start("local.test.reopen", policy: .regular, windows: 0)
        let target = HostTarget.app("local.test.reopen")
        let n = w.nextWindow, home = FakeHostWorld.desktop, shell = FakeHostWorld.marginSpace
        w.autoOnScreen = true
        var up = false
        e.screenCover = { up = $0; return up }
        e.screenCoverAbove = { up }
        w.onReopen = { [unowned w] p in
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: p, spaces: [home])
            w.apps[p]?.windows.append(n)
            w.focused[p] = n
            w.front = pid
            w.current = home
            if state == "stale" { w.delayNextSelection = true }
            if state == "native" {
                _ = w.applyFullScreen(pid: p, window: n, true)
            } else { w.wins[n]?.fullScreen = state != "ordinary" }
            if state == "user input" { w.inputInterrupted = true }
            if state == "refused" { w.fail.insert("exitFullScreen") }
            if state == "other window" {
                w.nextWindow += 1
                w.wins[n + 1] = FakeHostWorld.Win(pid: p, spaces: [home])
                w.apps[p]?.windows.append(n + 1)
            }
            return n
        }
        let result = hostRun { await e.open(app: target, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: shell) }
        w.onReopen = nil
        let exits = w.calls.filter { $0 == "fullScreen false \(n)" }.count
        let ok = state == "stale" || state == "ordinary"
        let handled = ok ? (result == .shown(target.id, placed: true) && w.current == shell && e.hosts[target.id]?.direct != nil) :
            (e.hosts[target.id] == nil && (state != "user input" || w.current == home))
        check("Desktop reopen: \(state), only a stale flag is cleared, the cover and app ownership are released",
              handled && exits == (["stale", "refused"].contains(state) ? 1 : 0) &&
              !up && !w.frozen && w.assignments.isEmpty && !w.hidden.contains(pid) && e.launched.isEmpty,
              "\(String(describing: result)) \(w.calls.suffix(20))")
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
            check("a sheet arriving on the one before during the fit holds nothing: the next selected, the sheet left on its window",
                  w.sheetOn[prompt] != nil && interrupted == .shown(notes.id, placed: true) &&
                  e.shown == notes.id && w.front == second.pid, "\(String(describing: interrupted))")
            w.sheetOn[prompt] = nil
            let back = open(e, third, resized)
            check("… and the one with the sheet shown again", back == .shown(third.id, placed: true) && e.shown == third.id)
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
    // ...or answer it with a question (TextEdit with unsaved work, the real Mac 2026-12-18 06:31:13: its sheet up in that
    // Space, Margin's quit held 6 s for an exit waiting on the person): Margin's quit goes on at once, the window left in
    // its full-screen Space with its question, where the person is, never asked again or taken out of full screen.
    do {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        if let h = e.hosts[textEdit.id] {
            w.sheetOnQuit.insert(h.pid)
            var lines: [String] = []
            let echo = Diagnostics.echo
            Diagnostics.echo = { lines.append($0) }
            let started = w.clock
            hostRun { await e.quitAll() }
            Diagnostics.echo = echo
            check("the last guest answering Margin's quit with a question: the quit not held for it, its window left in full screen with its question, asked once",
                  w.clock - started < 1 && w.apps[h.pid] != nil && w.sheetOn[h.window] != nil && w.wins[h.window]?.fullScreen == true
                  && w.calls.filter { $0 == "terminate \(h.pid)" }.count == 1 && !w.calls.contains("fullScreen false \(h.window)")
                  && lines.contains { $0.contains("answered Margin's quit with a question") },
                  "\(w.clock - started) \(w.calls.suffix(10)) \(lines.filter { $0.contains("TextEdit") })")
            w.answerQuit(pid: h.pid, over: h.window, quits: true)
        } else { check("final guest setup (question)", false) }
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
    // Chrome's or Edge's item window (decisions/2026-12-18-mac-chromium-hosting.md): started with no window of its own
    // (`--no-startup-window`, never AppKit's `-Key value` pairs), its window asked of its copy for that item and found
    // by the copy's bounds, hosted as Safari's: a copy window (closed by its copy), never the Safari-only steps.
    for browser in ["chrome", "edge"] {
        let (w, e) = groupedWorld()
        w.launchWindows = 0
        let bundle = HostTarget.chromiumBundles[browser]!
        w.installed.insert(bundle)
        let copy = FakeSafariCopy(w) { w.running(bundleId: bundle).first?.pid }
        copy.wire(e)
        var asked: [(String?, String?)] = []
        e.requestSafariWindow = { _ in asked.append(("safari", nil)); return nil }
        e.requestBrowserWindow = { profile, item in asked.append((profile, item)); return copy.request(profile) }
        e.safariLinked = { _ in asked.append(("safariLinked", nil)); return true }
        let target = HostTarget.browserWindow(browser, "p-c1", "w1")
        let result = open(e, target)
        let host = e.hosts[target.id]
        check("\(browser): its item's window asked of its copy, found by its bounds, hosted as a copy window",
              result == .shown(target.id, placed: true) && asked.count == 1 && asked[0].0 == "p-c1" && asked[0].1 == "w1"
              && host?.safariWindow == 7914 && host?.bundleId == bundle && host?.profile == "p-c1" && host?.launchedByMargin == true,
              "\(String(describing: result)) \(asked) \(w.calls.suffix(8))")
        check("\(browser): started with no window of its own, its own command line only", w.lastArguments == ["--no-startup-window"], "\(w.lastArguments)")
        check("\(browser): its id as the core's (`<browser>:<profile>@<item>`), logged with its profile hashed",
              target.id.raw == "\(browser):p-c1@w1" && !target.id.description.contains("p-c1") && target.id.description.hasPrefix("\(browser):p") && target.id.description.hasSuffix("@w1"))
        hostRun { await e.quitAll() }
        check("\(browser): its window closed by its copy at Margin's quit, the browser Margin started quit", copy.closed.contains(7914) && w.running(bundleId: bundle).isEmpty, "\(copy.closed) \(w.calls.suffix(8))")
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
    // A restored launch still settling: an extra window of its app's for a moment as it's checked (Antigravity just
    // activated by a reopen, the real Mac 2026-12-18 12:53:26): read again, admitted once it's gone.
    do {
        let (w, e, _) = groupedTriple()
        w.restoredFullScreen.insert("com.apple.TextEdit")
        w.autoOnScreen = true
        var n = 0, source: UInt64 = 0, extraFrom: Double?
        w.onLaunch = { pid in
            guard let window = w.apps[pid]?.windows.first, let s = w.wins[window]?.spaces.first else { return }
            n = window
            source = s
            w.hidden.remove(pid)
            w.current = s
            w.front = pid
            w.serverExtra = [ServerWindow(number: 10002, pid: pid, layer: 0, bounds: page, onScreen: true, alpha: 1)]
        }
        w.onClock = {
            guard !w.serverExtra.isEmpty else { return }
            if extraFrom == nil { extraFrom = w.clock }
            if let from = extraFrom, w.clock - from >= 0.5 { w.serverExtra = [] }
        }
        let r = open(e, textEdit)
        w.onLaunch = nil
        w.onClock = nil
        check("a restored launch with a passing extra window is admitted once it settles",
              r == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct?.source == source &&
              w.spaces(window: n) == [FakeHostWorld.marginSpace] && !w.calls.contains { $0.hasPrefix("terminate ") },
              "\(String(describing: r)) \(w.clock) \(w.calls)")
        hostRun { await e.quitAll() }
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
        hostRun { await next.recover() }
        let calls = Array(w.calls.dropFirst(start))
        check("crash recovery gives a guest back from Margin's leftover Space (\(change))",
              change == "reused process" ?
                  !calls.contains("fullScreen false \(h.window)") && !calls.contains("terminate \(h.pid)") && w.apps[h.pid] != nil :
                  calls.contains("fullScreen false \(h.window)") && w.wins[h.window]?.fullScreen != true &&
                  calls.contains("destroy \(FakeHostWorld.marginSpace)") &&
                  (change != "other window" || (w.apps[h.pid] != nil && !calls.contains("terminate \(h.pid)"))), "\(calls)")
    }
    // (A grouped switch reads the incoming guest's question state only to take a question's own window in front for
    // its document's: an unread read holds nothing (Podcasts, the real Mac 2026-12-18 10:30). The selection changed
    // meanwhile, it's cancelled with nothing guessed or undone.)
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
            if external, reads == lostAt { w.current = FakeHostWorld.desktop } // (the Desktop made current as it's read)
        }
        let began = w.clock
        let result = hostRun { await e.show(textEdit.id) }
        let took = w.clock - began
        w.onClock = nil
        w.onAsking = nil
        w.fail.remove("ax")
        let calls = w.calls.dropFirst(start)
        let moves = calls.filter { $0.hasPrefix("current ") }
        if !external {
            check("an unread question state holds no switch (\(fault))",
                  result == .shown(textEdit.id, placed: true) && e.shown == textEdit.id && reads >= 1 && moves.isEmpty &&
                  calls.filter { $0.hasPrefix("frontmost ") } == ["frontmost \(p)"] && w.focused[p] == n && w.front == p &&
                  took < e.options.memberWait && e.hosts[textEdit.id]?.direct != nil,
                  "\(String(describing: result)) reads \(reads) took \(took) \(calls)")
        } else {
            check("a switch never guesses or undoes a selection changed under it (\(fault))",
                  e.shown == notes.id && w.current == FakeHostWorld.desktop && moves.isEmpty && reads == lostAt &&
                  !calls.contains { $0.hasPrefix("frontmost ") || $0.hasPrefix("activate ") },
                  "shown \(e.shown as Any) \(reads) \(calls) (before \(before))")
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
    // The person's choice at Margin's quit (the prompt's list, Settings' "When Margin quits", 2026-12-18): an app Margin
    // started kept open is handed over (its window back on its Desktop, never closed, never asked to quit, out of the
    // marker) and given its Dock icon back; an app the person opened and chose to quit is asked to, once it's given back.
    for keep in [true, false] {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        // (TextEdit's Calculator beside it, parked: kept too, hidden away while parked, back on its Desktop at the quit.)
        _ = open(e, HostTarget.app("com.apple.calculator"))
        let c = pid(w, "com.apple.calculator"), cw = window(w, "com.apple.calculator")
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit")
        let q = w.start("com.apple.Notes", policy: .regular, windows: 1)
        let m = window(w, "com.apple.Notes")
        _ = hostRun { await e.open(app: notes, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace, takeOutside: true) }
        let listed = e.quitApps()
        check("quit apps: each hosted app once, Margin's by its launch, the person's by theirs (\(keep))",
              listed.map(\.byMargin) == [false, true, true] && listed.map(\.app.pid) == [q, p, c] && listed[1].app == e.launched[p] && e.hosts[notes.id]?.personApp == true,
              "\(listed) \(w.calls.suffix(8))")
        let dockless = w.apps[p]?.policy == .accessory
        w.dockFullScreen.insert("com.apple.TextEdit")
        let theirs = listed.first { !$0.byMargin }?.app
        hostRun { await e.quitAll(keeping: keep ? [p, c] : [], alsoQuitting: keep ? theirs.map { [$0] } ?? [] : []) }
        if keep {
            check("quit apps: Margin's app kept: on its Desktop, still running, never closed or asked to quit, out of the marker, its Dock icon given back",
                  dockless && w.apps[p] != nil && !w.calls.contains("terminate \(p)") && w.apps[p]?.windows.contains(n) == true
                  && w.spaces(window: n) == [FakeHostWorld.desktop] && e.launched[p] == nil && e.hosts.isEmpty
                  && w.calls.contains("dock com.apple.TextEdit") && w.apps[p]?.policy == .regular,
                  "dockless \(dockless) running \(w.apps[p] != nil) windows \(String(describing: w.apps[p]?.windows)) n \(n) spaces \(String(describing: w.spaces(window: n))) launched \(e.launched[p] != nil) hosts \(e.hosts.keys) policy \(String(describing: w.apps[p]?.policy)) \(w.calls.suffix(14))")
            check("quit apps: a parked app kept: on its Desktop, shown, never closed or asked to quit",
                  w.apps[c] != nil && !w.calls.contains("terminate \(c)") && w.spaces(window: cw) == [FakeHostWorld.desktop] && !w.hidden.contains(c) && clean(w),
                  "spaces \(String(describing: w.spaces(window: cw))) hidden \(w.hidden) \(w.calls.suffix(14))")
            check("quit apps: the person's app chosen: given back, then asked to quit once", w.calls.filter { $0 == "terminate \(q)" }.count == 1
                  && at(w, "terminate \(q)") > (w.calls.lastIndex { $0.contains("\(m)") } ?? -1) - 1, "\(w.calls.suffix(14))")
        } else {
            check("quit apps: nothing chosen: Margin's apps asked to quit, the person's left running, no Dock icon asked",
                  w.calls.contains("terminate \(p)") && w.calls.contains("terminate \(c)") && !w.calls.contains("terminate \(q)") && w.apps[q] != nil && !w.calls.contains("dock com.apple.TextEdit"),
                  "\(w.calls.suffix(14))")
        }
    }
    // (A kept app and one Margin quits in the single Space: the one quit left there for the final pair, asked to quit; the
    // kept one out through its own spare, never by the final pair's own exit beside the others' (the real Mac
    // 2026-12-18 13:28:22: TextEdit kept, its window left in no Space).)
    do {
        let (w, e) = groupedWorld()
        _ = open(e, textEdit)
        _ = open(e, notes)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit"), c = pid(w, "com.apple.Notes")
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        hostRun { await e.quitAll(keeping: [p]) }
        Diagnostics.echo = echo
        check("quit apps: the app Margin quits is the final pair's, the kept one out through its spare to its Desktop",
              w.apps[p] != nil && w.spaces(window: n) == [FakeHostWorld.desktop] && !w.calls.contains("terminate \(p)") && w.calls.contains("terminate \(c)")
              && !lines.contains { $0.contains("app:com.apple.TextEdit") && $0.contains("final pair") }
              && lines.contains { $0.contains("app:com.apple.Notes quit from final pair") } && clean(w),
              "\(lines.filter { $0.contains("pair") || $0.contains("single Space") }) \(w.calls.suffix(12))")
    }
    // A second Margin window (⌘N) in a full-screen Space of its own: its own group. An app of the first window's group
    // shown there leaves that group (its tile out of the first window's Space, the others kept members there) and joins
    // the second's; shown in the first window again, it moves back. Every member of each group intact throughout, each
    // show placed, and Margin's quit gives every member of both back (the real Mac 2026-12-18 16:18:24: Antigravity asked
    // of a second window was never taken out of the first one's group, which then failed every show, iBooks,
    // HostsMachine, Freeform and Music each thrown onto the Desktop with the Dock up).
    for dock in [false, true] {
        let (w, e) = groupedWorld(dock: dock)
        let s2: UInt64 = 200, t2: UInt64 = 201, m2 = 2
        w.tiles[s2] = [t2]
        w.tileWindow[t2] = m2
        w.wins[m2] = .init(pid: 1, spaces: [s2])
        w.theirSpaces.insert(s2) // (the second window's Space stays: never one of Margin's to clear)
        _ = open(e, textEdit)
        _ = open(e, notes)
        let te = window(w, "com.apple.TextEdit"), no = window(w, "com.apple.Notes")
        let firstBoth = e.hosts[textEdit.id]?.direct?.space == FakeHostWorld.marginSpace && e.hosts[notes.id]?.direct?.space == FakeHostWorld.marginSpace
        let label = dock ? "the Dock's add-tile" : "a companion's pair"
        // The second window asks for TextEdit.
        w.current = s2
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let moved = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: m2, marginSpace: s2) }
        let tileThere = w.tiles[s2]?.first { w.tileWindow[$0] == te }
        check("a second Margin window (\(label)): an app of the first window's group shown there joins its own group, the other kept a member of the first's",
              moved == .shown(textEdit.id, placed: true) && firstBoth && w.spaces(window: te) == [s2] && tileThere != nil
              && w.tiles[s2]?.first == t2 && e.hosts[textEdit.id]?.direct?.space == s2
              && e.hosts[notes.id]?.direct?.space == FakeHostWorld.marginSpace && w.spaces(window: no) == [FakeHostWorld.marginSpace]
              && w.tiles[FakeHostWorld.marginSpace]?.count == 2 && !lines.contains { $0.contains("not taken out of the single Space") } && !w.frozen,
              "\(String(describing: moved)) first \(firstBoth) tiles \(w.tiles) te \(String(describing: w.spaces(window: te))) \(lines.filter { $0.contains("host:") }.suffix(12))")
        // Back in the first window: Notes (a member there) shown, then TextEdit taken back from the second.
        w.current = FakeHostWorld.marginSpace
        let notesBack = open(e, notes)
        let back = open(e, textEdit)
        Diagnostics.echo = echo
        check("a second Margin window (\(label)): back in the first, its own member shown and the moved app taken back, the second window's Space as it was",
              notesBack == .shown(notes.id, placed: true) && back == .shown(textEdit.id, placed: true)
              && w.spaces(window: te) == [FakeHostWorld.marginSpace] && e.hosts[textEdit.id]?.direct?.space == FakeHostWorld.marginSpace
              && w.tiles[s2] == [t2] && w.tiles[FakeHostWorld.marginSpace]?.count == 3 && !w.frozen,
              "\(String(describing: notesBack)) \(String(describing: back)) tiles \(w.tiles) \(lines.filter { $0.contains("host:") }.suffix(12))")
        // One member in each window's group at Margin's quit: both given back.
        w.current = s2
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: m2, marginSpace: s2) }
        let split = e.hosts[textEdit.id]?.direct?.space == s2 && e.hosts[notes.id]?.direct?.space == FakeHostWorld.marginSpace
        hostRun { await e.quitAll() }
        check("a second Margin window (\(label)): Margin's quit with a member in each window's group gives both back, each Space its window's alone",
              split && w.apps.isEmpty && w.tiles[s2] == [t2] && w.tiles[FakeHostWorld.marginSpace] == [FakeHostWorld.marginTile] && clean(w),
              "split \(split) apps \(w.apps.keys) tiles \(w.tiles) \(w.calls.suffix(12))")
    }
    // The same for an app the person opened, lent by Open in Margin: taken out of the first window's group by Margin, it's
    // lent again to the second's from its Desktop (never left in window mode there), and back; its app never asked to
    // quit, its window back on its Desktop at Margin's quit.
    for dock in [false, true] {
        let (w, e) = groupedWorld(dock: dock)
        let s2: UInt64 = 200, t2: UInt64 = 201, m2 = 2
        w.tiles[s2] = [t2]
        w.tileWindow[t2] = m2
        w.wins[m2] = .init(pid: 1, spaces: [s2])
        w.theirSpaces.insert(s2)
        _ = open(e, textEdit)
        let q = w.start("com.apple.Notes", policy: .regular, windows: 1)
        let no = window(w, "com.apple.Notes")
        _ = hostRun { await e.open(app: notes, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace, takeOutside: true) }
        let lent = e.hosts[notes.id]?.borrowed != nil && e.hosts[notes.id]?.direct?.space == FakeHostWorld.marginSpace
        let label = dock ? "the Dock's add-tile" : "a companion's pair"
        w.current = s2
        let there = hostRun { await e.open(app: notes, in: placed(page), marginWindow: m2, marginSpace: s2) }
        let moved = e.hosts[notes.id]?.direct?.space == s2 && w.spaces(window: no) == [s2] && e.hosts[notes.id]?.mode == .fullScreen
        w.current = FakeHostWorld.marginSpace
        let back = open(e, notes)
        check("a second Margin window (\(label)): an app lent by Open in Margin moves to its group and back, a tile in each",
              lent && there == .shown(notes.id, placed: true) && moved && back == .shown(notes.id, placed: true)
              && e.hosts[notes.id]?.direct?.space == FakeHostWorld.marginSpace && w.tiles[s2] == [t2] && !w.frozen,
              "lent \(lent) \(String(describing: there)) moved \(moved) \(String(describing: back)) tiles \(w.tiles) \(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
        check("a second Margin window (\(label)): the lent app given back at Margin's quit, never asked to quit",
              w.apps[q] != nil && !w.calls.contains("terminate \(q)") && w.spaces(window: no) == [FakeHostWorld.desktop] && w.tiles[s2] == [t2],
              "\(w.calls.suffix(12)) tiles \(w.tiles)")
    }
    // As many Margin windows as the person opens, each with a group of its own: an app moves from the first window to the
    // second, the third and back, a tile in one Space at a time, the other windows' members kept where they are.
    for dock in [false, true] {
        let (w, e) = groupedWorld(dock: dock)
        let third = HostTarget.app("test.Editor")
        w.installed.insert("test.Editor")
        let extra: [(space: UInt64, tile: UInt64, window: Int)] = [(200, 201, 2), (300, 301, 3)]
        for x in extra {
            w.tiles[x.space] = [x.tile]
            w.tileWindow[x.tile] = x.window
            w.wins[x.window] = .init(pid: 1, spaces: [x.space])
            w.theirSpaces.insert(x.space)
        }
        _ = open(e, textEdit)
        _ = open(e, notes)
        let te = window(w, "com.apple.TextEdit"), no = window(w, "com.apple.Notes")
        let label = dock ? "the Dock's add-tile" : "a companion's pair"
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        // The second window shows TextEdit, then the third window shows it and an app of its own.
        w.current = 200
        let second = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 2, marginSpace: 200) }
        let inSecond = w.spaces(window: te) == [200] && e.hosts[textEdit.id]?.direct?.space == 200
        w.current = 300
        let thirdShow = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 3, marginSpace: 300) }
        let own = hostRun { await e.open(app: third, in: placed(page), marginWindow: 3, marginSpace: 300) }
        let ed = window(w, "test.Editor")
        check("three Margin windows (\(label)): an app moves from the first to the second and the third, each window's Space its own members only",
              second == .shown(textEdit.id, placed: true) && inSecond && thirdShow == .shown(textEdit.id, placed: true)
              && own == .shown(third.id, placed: true) && w.spaces(window: te) == [300] && w.spaces(window: ed) == [300]
              && e.hosts[third.id]?.direct?.space == 300 && w.tiles[200] == [201] && w.tiles[300]?.count == 3
              && e.hosts[notes.id]?.direct?.space == FakeHostWorld.marginSpace && w.spaces(window: no) == [FakeHostWorld.marginSpace]
              && w.tiles[FakeHostWorld.marginSpace]?.count == 2 && !lines.contains { $0.contains("not taken out of the single Space") } && !w.frozen,
              "\(String(describing: second)) \(String(describing: thirdShow)) \(String(describing: own)) tiles \(w.tiles) \(lines.filter { $0.contains("host:") }.suffix(12))")
        // Back in the first window: TextEdit taken back from the third, whose own app stays there.
        w.current = FakeHostWorld.marginSpace
        let back = open(e, textEdit)
        Diagnostics.echo = echo
        check("three Margin windows (\(label)): back in the first, the app taken back from the third, the third's own app kept a member there",
              back == .shown(textEdit.id, placed: true) && w.spaces(window: te) == [FakeHostWorld.marginSpace]
              && e.hosts[third.id]?.direct?.space == 300 && w.tiles[300]?.count == 2 && w.tiles[FakeHostWorld.marginSpace]?.count == 3 && !w.frozen,
              "\(String(describing: back)) tiles \(w.tiles) \(lines.filter { $0.contains("host:") }.suffix(12))")
        hostRun { await e.quitAll() }
        check("three Margin windows (\(label)): Margin's quit gives every member of every window's group back",
              w.apps.isEmpty && w.tiles[200] == [201] && w.tiles[300] == [301] && w.tiles[FakeHostWorld.marginSpace] == [FakeHostWorld.marginTile] && clean(w),
              "apps \(w.apps.keys) tiles \(w.tiles) \(w.calls.suffix(12))")
    }
    // The only app of the first window's group asked of the second window, the person on the second's Space and its
    // app not the active one: its exit from full screen (the final pair's) made with its app active, under the screen's
    // cover, never its window lost in no Space; the second window's Space shown after (the real Mac 2026-12-18 17:23:01:
    // Music, "last return incomplete", its window in no Space).
    for dock in [false, true] {
        let (w, e) = groupedWorld(dock: dock)
        w.tiles[200] = [201]
        w.tileWindow[201] = 2
        w.wins[2] = .init(pid: 1, spaces: [200])
        w.theirSpaces.insert(200)
        _ = open(e, textEdit)
        let te = window(w, "com.apple.TextEdit")
        let label = dock ? "the Dock's add-tile" : "a companion's pair"
        w.inactiveExitLost = true
        w.current = 200
        w.front = 1
        w.activatedAt.append((1, w.calls.count))
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let moved = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 2, marginSpace: 200) }
        Diagnostics.echo = echo
        check("the first window's only app moved to the second (\(label)): its app made active for its exit, its window into the second's Space, the first's as it was",
              moved == .shown(textEdit.id, placed: true) && w.spaces(window: te) == [200] && e.hosts[textEdit.id]?.direct?.space == 200
              && w.tiles[FakeHostWorld.marginSpace] == [FakeHostWorld.marginTile] && w.current == 200
              && lines.contains { $0.contains("not the Space shown") && $0.contains("made the active one before its exit") }
              && !lines.contains { $0.contains("last return incomplete") } && !w.frozen,
              "\(String(describing: moved)) te \(String(describing: w.spaces(window: te))) tiles \(w.tiles) current \(w.current) \(lines.filter { $0.contains("host:") }.suffix(10))")
        hostRun { await e.quitAll() }
    }
    // A Margin window closed with apps parked in its Space (another window hosting): each given back out of its Space
    // before the window goes, parked on its Desktop (hidden), and taken into the first window's group from there when
    // it's shown again; the first window's members never touched.
    for dock in [false, true] {
        let (w, e) = groupedWorld(dock: dock)
        let third = HostTarget.app("test.Editor")
        w.installed.insert("test.Editor")
        w.tiles[200] = [201]
        w.tileWindow[201] = 2
        w.wins[2] = .init(pid: 1, spaces: [200])
        w.theirSpaces.insert(200)
        _ = open(e, notes)
        w.current = 200
        _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: 2, marginSpace: 200) }
        _ = hostRun { await e.open(app: third, in: placed(page), marginWindow: 2, marginSpace: 200) }
        let te = window(w, "com.apple.TextEdit"), ed = window(w, "test.Editor")
        let p = pid(w, "com.apple.TextEdit"), q = pid(w, "test.Editor")
        let label = dock ? "the Dock's add-tile" : "a companion's pair"
        // The first window shows Notes: the second window's apps parked in its Space.
        w.current = FakeHostWorld.marginSpace
        _ = open(e, notes)
        let before = e.groupMembers(ofMarginWindow: 2)
        // (Closed from its own Space, Margin the active app: the last one's exit made with its app active.)
        w.current = 200
        w.inactiveExitLost = true
        w.front = 1
        w.activatedAt.append((1, w.calls.count))
        w.exitTransient = 0.4 // (each exit's window up a moment: hidden once it's gone)
        var released: [String] = []
        let echoed = Diagnostics.echo
        Diagnostics.echo = { released.append($0) }
        hostRun { await e.releaseGroup(ofMarginWindow: 2) }
        Diagnostics.echo = echoed
        w.exitTransient = 0
        w.inactiveExitLost = false
        check("a Margin window closed (\(label)): an app whose exit left a window of it up a moment hidden once it's gone, never left in sight",
              released.contains { $0.contains("hidden on its Desktop once its app settled") }
              && !released.contains { $0.contains("not hidden on its Desktop") },
              "\(released.filter { $0.contains("host:") }.suffix(8))")
        w.current = FakeHostWorld.marginSpace
        check("a Margin window closed (\(label)): its apps given back out of its Space and hidden on their Desktop, the first window's member kept",
              before == 2 && e.groupMembers(ofMarginWindow: 2) == 0 && w.tiles[200] == [201]
              && w.spaces(window: te) == [FakeHostWorld.desktop] && w.spaces(window: ed) == [FakeHostWorld.desktop]
              && w.hidden.contains(p) && w.hidden.contains(q) && e.hosts[textEdit.id]?.phase == .parked && e.hosts[third.id]?.phase == .parked
              && e.hosts[notes.id]?.direct?.space == FakeHostWorld.marginSpace && w.tiles[FakeHostWorld.marginSpace]?.count == 2
              && !w.calls.contains("terminate \(p)") && !w.frozen,
              "before \(before) tiles \(w.tiles) te \(String(describing: w.spaces(window: te))) ed \(String(describing: w.spaces(window: ed))) hidden \(w.hidden) \(w.calls.suffix(12))")
        // The window gone (its Space with it); TextEdit shown in the first window: into its group from its Desktop.
        w.tiles[200] = nil
        w.theirSpaces.remove(200)
        w.wins[2] = nil
        let shown = open(e, textEdit)
        check("a Margin window closed (\(label)): an app it held shown in another window joins that window's group",
              shown == .shown(textEdit.id, placed: true) && w.spaces(window: te) == [FakeHostWorld.marginSpace]
              && e.hosts[textEdit.id]?.direct?.space == FakeHostWorld.marginSpace && e.hosts[textEdit.id]?.mode == .fullScreen && !w.frozen,
              "\(String(describing: shown)) tiles \(w.tiles) \(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
        check("a Margin window closed (\(label)): Margin's quit gives everything back", w.apps.isEmpty && clean(w), "apps \(w.apps.keys) \(w.calls.suffix(12))")
    }
    // (The same kept app placed by process assignment, no single Space: its process let go to its Desktop, never closed.)
    do {
        let (w, e, url) = ordinary()
        _ = open(e, textEdit)
        _ = open(e, notes)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit"), o = pid(w, "com.apple.Notes")
        let placedFirst = w.assignments.contains { $0.0 == p }
        hostRun { await e.quitAll(keeping: [p]) }
        let marker = HostMarker.read(url)
        check("quit apps: a kept app placed by process assignment: back on its Desktop, shown, running, not in the marker; the other quit",
              placedFirst && w.apps[p] != nil && !w.calls.contains("terminate \(p)") && w.spaces(window: n) == [FakeHostWorld.desktop] && !w.hidden.contains(p)
              && w.assignments.last { $0.0 == p }?.1 == FakeHostWorld.desktop && !w.calls.contains("close \(n)") && w.calls.contains("terminate \(o)")
              && marker?.apps.contains { $0.pid == p } != true,
              "placed \(placedFirst) spaces \(String(describing: w.spaces(window: n))) hidden \(w.hidden) assignments \(w.assignments) \(w.calls.suffix(12))")
    }
    // A member's row closed: out of the single Space to its Desktop (its membership ends as before), then brought back
    // to the current Space by process placement under the freeze and its close button pressed there, closed before its
    // app is asked to quit (never asked to quit with it open on its Desktop), its launch let go after.
    do {
        let (w, e, _) = groupedTriple()
        _ = open(e, textEdit)
        _ = open(e, notes)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        let grouped = e.hosts[textEdit.id]?.direct != nil
        var pressedIn: [UInt64]?
        w.onClose = { m in if m == n { pressedIn = w.spaces(window: n) } }
        let before = w.calls.count, freezes = w.freezes
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await e.closesOver() }
        Diagnostics.echo = echo
        w.onClose = nil
        let calls = Array(w.calls.dropFirst(before))
        check("a member's row closed: out of full screen, brought to Margin's Space under the freeze and pressed there, closed before its app was asked to quit once; its launch let go after",
              grouped && calls.contains("fullScreen false \(n)") && pressedIn == [FakeHostWorld.marginSpace] && w.wins[n] == nil && w.freezes > freezes && !w.frozen
              && (calls.firstIndex(of: "close \(n)") ?? Int.max) < (calls.firstIndex(of: "terminate \(p)") ?? -1) && calls.filter { $0 == "terminate \(p)" }.count == 1
              && lines.contains { $0.contains("its window closed before its quit") } && e.shown == notes.id && w.shows(window(w, "com.apple.Notes")),
              "\(grouped) \(String(describing: pressedIn)) \(w.assignments) \(calls) \(lines.filter { $0.contains("TextEdit") })")
        hostRun { await e.quitAll() }
        check("a member's row closed: … Margin's quit after it leaves nothing", w.apps.isEmpty && clean(w), "\(w.calls)")
    }
    // A fixed-size app that can't go full screen (Calculator) on the single Space's route, macOS keeping its window on
    // its Desktop as its process is assigned to Margin's Space (27.3, the real Mac 2026-12-20 02:06:15): never activated
    // (its activation took the display to that Desktop, seen), its open failed, the app Margin started quit, never
    // started again with its Dock icon; the next open a fresh launch, never "already open outside Margin".
    do {
        let (w, e, _) = groupedTriple()
        w.fail.insert("assignNoOp")
        let calc = HostTarget.app("com.apple.calculator")
        var calcPid: pid_t?
        w.onStartedWindow = { [unowned w] n in if calcPid == nil { calcPid = w.wins[n]?.pid } }
        let before = w.calls.count
        let r = open(e, calc)
        hostRun { await e.closesOver() }
        w.onStartedWindow = nil
        let calls = Array(w.calls.dropFirst(before))
        let refused: Bool = { if case .failed? = r { return true }; return false }()
        check("single Space: a window macOS keeps on its Desktop as its process is assigned: never activated, its open failed, its app quit, no Dock-icon retry",
              refused && calcPid != nil && w.running(bundleId: "com.apple.calculator").isEmpty && !calls.contains("frontmost \(calcPid ?? -1)")
              && !calls.contains("dock com.apple.calculator") && e.launched.isEmpty && e.hosts[calc.id] == nil && !w.frozen,
              "\(String(describing: r)) pid \(String(describing: calcPid)) \(calls)")
        w.fail.remove("assignNoOp")
        let again = open(e, calc)
        check("single Space: … its next open a fresh launch, placed", again == .shown(calc.id, placed: true), "\(String(describing: again)) \(w.calls.dropFirst(before))")
        hostRun { await e.quitAll() }
    }
    // A window macOS keeps out of every full-screen Space (Calculator, the Phone), shown all the same: Margin's Space
    // stays the current one, the window's Desktop drawn beneath it (decisions/2026-12-21-windowed-apps-beneath.md).
    do {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        w.fail.insert("assignNoOp")
        let app = HostTarget.app("com.apple.calculator")
        let home = FakeHostWorld.marginSpace, desk = FakeHostWorld.desktop
        var mounts = 0, dismissed = 0, updates = 0, again = 0, blocked = false
        e.presentDesktopPage = { _ in mounts += 1; return true }
        e.updateDesktopPage = { _ in updates += 1; return true }
        e.desktopPageReady = { p in !blocked && w.shows(p.document) && w.desktopRaises.contains(p.document) }
        e.desktopShownAgain = { _ in again += 1 }
        e.dismissDesktopPage = { _ in dismissed += 1 }
        let start = w.calls.count
        let result = open(e, app)
        func spaceCalls(_ from: Int) -> [String] { w.calls.dropFirst(from).filter { $0.hasPrefix("current ") || $0.hasPrefix("beneath ") } }
        let token = e.desktopPage?.token ?? UUID(), assignments = w.assignments.count
        let number = window(w, "com.apple.calculator")
        check("window mode: shown from its Desktop, drawn beneath Margin's Space: that Space the current one throughout, no Space ever selected",
              result == .shown(app.id, placed: true) && w.current == home && w.beneath == desk && w.shows(number) &&
              w.spaces(window: number) == [desk] && spaceCalls(start) == ["beneath \(desk)"] && mounts == 1 && !w.frozen,
              "\(String(describing: result)) \(w.calls.dropFirst(start))")
        check("window mode: a covered utility already in front is raised once by window number",
              w.desktopRaises == [number] && e.shown == app.id)
        // A swipe to another Space: nothing of Margin's asked there, the page kept.
        w.tiles[999] = [9991]
        w.theirSpaces.insert(999)
        w.current = 999
        var from = w.calls.count
        for _ in 0..<4 { w.clock += 0.25; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode: another Space current: nothing asked of the Spaces, the selected app and its page kept",
              spaceCalls(from).isEmpty && e.desktopPage?.token == token && e.shown == app.id && w.current == 999 &&
              dismissed == 0 && again == 0, "\(w.calls.dropFirst(from))")
        // ...and back: macOS doesn't draw the Desktop any more. Drawn again once two polls in a row say so.
        w.current = home
        from = w.calls.count
        let hiddenBack = !w.shows(number)
        e.poll()
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        let afterOne = spaceCalls(from)
        for _ in 0..<2 { w.clock += 0.25; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode: back on Margin's Space, its Desktop is drawn beneath again after two reads: the same page, nothing assigned, the keys given back once",
              hiddenBack && afterOne.isEmpty && spaceCalls(from) == ["beneath \(desk)"] && w.beneath == desk && w.shows(number) &&
              e.desktopPage?.token == token && e.shown == app.id && w.current == home && w.assignments.count == assignments &&
              dismissed == 0 && again == 1 && mounts == 1, "\(afterOne) \(w.calls.dropFirst(from)) again \(again)")
        // The same, said by Margin's window as its Space is shown: at once.
        w.current = 999
        w.current = home
        from = w.calls.count
        e.marginSpaceShown()
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode: Margin's window saying its Space is shown: its Desktop drawn beneath at once",
              spaceCalls(from) == ["beneath \(desk)"] && w.shows(number) && again == 2 && e.desktopPage?.token == token,
              "\(w.calls.dropFirst(from))")
        // Its document on screen with a backing out of place: the backings put right, no Space call.
        blocked = true
        from = w.calls.count
        let before = updates
        for _ in 0..<2 { w.clock += 0.25; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode: a backing out of place under a document on screen: put right, nothing asked of the Spaces",
              updates > before && spaceCalls(from).isEmpty && again == 2 && w.shows(number), "\(updates - before) \(w.calls.dropFirst(from))")
        // (Margin itself the active app then, opened again over it: the keys given back, which its backing waits for.)
        w.front = ProcessInfo.processInfo.processIdentifier
        from = w.calls.count
        for _ in 0..<4 { w.clock += 2; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode: … Margin the active app over it: the keys given back to it, no Space changed", again > 2 && spaceCalls(from).isEmpty && w.current == home, "again \(again) \(w.calls.dropFirst(from))")
        // (Its backing in place, opened again: the same, asked by Margin's window; never while the app itself has them.)
        blocked = false
        let waited = again
        e.marginSpaceShown()
        hostRun { for _ in 0..<40 { await Task.yield() }; _ = await e.pageRectChanged(placed(page)) }
        let given = again
        w.front = w.wins[number]?.pid
        e.marginSpaceShown()
        hostRun { for _ in 0..<40 { await Task.yield() }; _ = await e.pageRectChanged(placed(page)) }
        check("window mode: … its backing in place too: the keys given back as Margin is opened again, never while the app has them", given == waited + 1 && again == given, "\(waited) \(given) \(again)")
        // Another app of that Desktop brought to the front (⌘Tab): its window is on screen, so macOS changes no Space
        // and it would stay behind Margin. The Dock's own change is asked for, once.
        func brought(_ pid: pid_t) -> [String] {
            let from = w.calls.count
            w.front = pid
            e.frontChanged(pid)
            hostRun {
                for _ in 0..<40 { await Task.yield() }
                _ = await e.pageRectChanged(placed(page))
            }
            return w.calls.dropFirst(from).filter { $0.hasPrefix("swipe") }
        }
        let notes = w.start("test.notes", policy: .regular, windows: 1)
        check("behind Margin: an app of the Desktop drawn beneath, brought to the front: the Dock asked to change to it, the page kept",
              brought(notes) == ["swipe \(desk)"] && w.current == desk && e.desktopPage?.token == token && e.shown == app.id && dismissed == 0,
              "\(w.calls.suffix(8))")
        check("behind Margin: on its Desktop already: nothing asked", brought(notes).isEmpty && w.current == desk)
        w.current = home
        check("behind Margin: its Desktop not drawn: left to macOS, which changes to it itself", brought(notes).isEmpty && w.current == home)
        e.marginSpaceShown()
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("behind Margin: back on Margin's Space, the windowed app drawn again", w.shows(number) && e.desktopPage?.token == token)
        check("behind Margin: the shown app itself, or one with no Dock icon, never leaves",
              brought(w.wins[number]?.pid ?? -1).isEmpty && brought(w.start("test.agent", policy: .accessory, windows: 1)).isEmpty && w.current == home)
        w.swipesThrough = [999]
        check("behind Margin: a Space between them: one change at a time, never one too many",
              brought(notes) == ["swipe \(desk)", "swipe \(desk)"] && w.current == desk)
        w.current = home
        e.marginSpaceShown()
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        w.fail.insert("swipeIgnored")
        check("behind Margin: a change that doesn't come is asked once, never in a loop", brought(notes) == ["swipe \(desk)"] && w.current == home)
        for _ in 0..<4 { w.clock += 0.25; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("behind Margin: … nor by the polls after it", w.calls.filter { $0.hasPrefix("swipe") }.count == 4 && e.shown == app.id)
        w.fail.remove("swipeIgnored")
        w.front = w.wins[number]?.pid
        from = w.calls.count
        hostRun { await e.parkShown(why: "another item") }
        check("window mode: another item shown: the app hidden, its page dismissed once, no Space selected",
              e.desktopPage == nil && dismissed == 1 && w.current == home && !w.shows(number) && spaceCalls(from).isEmpty,
              "\(w.calls.dropFirst(from))")
        e.marginSpaceShown()
        for _ in 0..<3 { w.clock += 0.25; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode: parked, nothing draws its Desktop again", spaceCalls(from).isEmpty && e.desktopPage == nil)
        let back = hostRun { await e.show(app.id) }
        check("window mode: the same live window when it's shown again", back == .shown(app.id, placed: true) && mounts == 2 &&
              w.shows(number) && window(w, "com.apple.calculator") == number && w.current == home && w.beneath == desk,
              "\(String(describing: back)) \(w.calls.dropFirst(from))")
        hostRun { await e.quitAll() }
        check("window mode: quit removes the page", e.desktopPage == nil && dismissed == 2 && w.running(bundleId: "com.apple.calculator").isEmpty)
    }
    // Members parked in Margin's Space are drawn over a Desktop beneath it: laid out past the display's edge while a
    // windowed app is shown, their size and Margin's own tile kept, each back at the page area as its row is shown.
    do {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        _ = open(e, notes)
        _ = open(e, textEdit)
        let a = window(w, "com.apple.Notes"), b = window(w, "com.apple.TextEdit")
        let divider = w.groupDivider[FakeHostWorld.marginSpace], tiles = w.tiles[FakeHostWorld.marginSpace]?.count
        w.fail.insert("assignNoOp")
        let calc = HostTarget.app("com.apple.calculator")
        var clearAtFirst = false
        func clear() -> Bool { [a, b].allSatisfy { n in w.bounds(window: n).map { $0.minX >= page.maxX && $0.size == page.size } == true } }
        e.presentDesktopPage = { _ in clearAtFirst = clear(); return true }
        e.updateDesktopPage = { _ in true }
        e.desktopPageReady = { p in w.shows(p.document) && clear() }
        e.dismissDesktopPage = { _ in }
        let shown = open(e, calc)
        check("window mode: the members parked in Margin's Space are past the display's edge before its page opens, their size and Margin's tile kept",
              shown == .shown(calc.id, placed: true) && clearAtFirst && clear() && w.groupDivider[FakeHostWorld.marginSpace] == divider &&
              w.tiles[FakeHostWorld.marginSpace]?.count == tiles && e.hosts[notes.id]?.direct != nil && e.hosts[textEdit.id]?.direct != nil && !w.frozen,
              "\(String(describing: shown)) \(String(describing: w.bounds(window: a))) \(String(describing: w.bounds(window: b))) divider \(String(describing: divider)) → \(String(describing: w.groupDivider[FakeHostWorld.marginSpace]))")
        let moves = w.directMoves
        for _ in 0..<4 { w.clock += 0.25; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode: … left there, nothing moved again by the polls", clear() && w.directMoves == moves)
        for (target, n) in [(notes, a), (textEdit, b), (notes, a)] {
            let r = open(e, target)
            check("window mode: … \(target.id) back at the page area as its row is shown", r == .shown(target.id, placed: true) &&
                  w.bounds(window: n) == page && e.desktopPage == nil && e.hosts[target.id]?.direct != nil && !w.frozen,
                  "\(String(describing: r)) \(String(describing: w.bounds(window: n)))")
        }
        // (Out of hiding, its Desktop is the current Space for a moment: laid out then, a tile's app out of sight could hold
        // the whole screen up for 0.5 s, the real Mac 2026-12-22.)
        var asideFirst: Bool?
        let from = w.calls.count
        w.beforeSelection = { if asideFirst == nil { asideFirst = clear() } }
        let again = hostRun { await e.show(calc.id) }
        w.beforeSelection = nil
        check("window mode: … and aside again as it is", again == .shown(calc.id, placed: true) && clear() && w.current == FakeHostWorld.marginSpace)
        check("window mode: … aside before its Desktop is the current Space, not while it is",
              asideFirst == true && w.calls.dropFirst(from).contains("current \(FakeHostWorld.desktop)"), "\(String(describing: asideFirst)) \(w.calls.dropFirst(from))")
        hostRun { await e.quitAll() }
        check("window mode: … Margin's quit gives every window back", w.apps.isEmpty && clean(w), "\(w.calls.suffix(20))")
    }
    for survives in [true, false] {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        w.fail.insert("assignNoOp")
        let app = HostTarget.app("com.apple.calculator")
        let home = FakeHostWorld.marginSpace, desk = FakeHostWorld.desktop
        var mounts = 0, repairs = 0, firstAt = Double.infinity
        e.presentDesktopPage = { _ in mounts += 1; firstAt = w.clock; return true }
        e.updateDesktopPage = { p in
            guard w.current == p.space, w.shows(p.document) else { return false }
            repairs += 1
            return true
        }
        e.dismissDesktopPage = { _ in }
        e.desktopPageReady = { p in survives && repairs > 0 && w.shows(p.document) }
        let result = open(e, app)
        check("window mode: the verified utility bypasses the launcher and full-screen assignment waits",
              firstAt < 1 && !w.assignments.contains { $0.1 == home } && mounts == 1 && repairs == 1,
              "first \(firstAt), \(w.assignments), \(w.calls.suffix(18))")
        if survives, let p = e.desktopPage {
            let backing = w.nextWindow
            w.nextWindow += 1
            w.wins[backing] = FakeHostWorld.Win(pid: 42, spaces: [home])
            check("window mode: a backing left in Margin's own Space (it would cover its document) isn't in place",
                  result == .shown(app.id, placed: true) && e.desktopPageHere(p.token) && !e.desktopBackingsHere(p, backings: [backing]))
            w.wins[backing]?.spaces = [desk]
            check("window mode: one backing per document, on the page's Desktop alone: in place",
                  e.desktopBackingsHere(p, backings: [backing]) && !e.desktopBackingsHere(p, backings: []) &&
                  !e.desktopBackingsHere(p, backings: [backing, backing]) && w.shows(p.document) && !w.frozen)
            w.current = 999
            check("window mode: another Space current, or an expired page: never the page here",
                  !e.desktopPageHere(p.token) && !e.desktopBackingsHere(p, backings: [backing]) && !e.desktopPageHere(UUID()))
            w.current = home
        } else {
            check("window mode: a backing that never gets in place bypasses the five-second chooser wait, Margin's Space current all along",
                  !survives && e.desktopPage == nil && w.current == home && w.clock < 3 && !w.frozen &&
                  !w.calls.contains { $0.hasPrefix("current ") },
                  "\(String(describing: result)), clock \(w.clock), \(w.calls.suffix(12))")
        }
        hostRun { await e.quitAll() }
    }
    // Its launch can take the display to its Desktop before anything is asked (the Phone): Margin's Space made the
    // current one over it, which leaves that Desktop drawn; drawn again by the two calls if it isn't.
    for mode in ["calculator", "calculator, told once active", "phone", "phone, not drawn"] {
        let bundle = mode.hasPrefix("calculator") ? "com.apple.calculator" : "com.apple.mobilephone"
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        w.fail.insert("assignNoOp")
        if mode == "phone, not drawn" { w.fail.insert("beneathLost") }
        w.axWhenActive = mode == "calculator, told once active"
        let target = HostTarget.app(bundle)
        let home = FakeHostWorld.marginSpace, desk = FakeHostWorld.desktop
        var mounts = 0, returns = 0
        // The Dock can select the app's Desktop during launch, before Workspace
        // reports the front process that the window server already sees.
        let automatic = !mode.hasPrefix("calculator")
        if automatic {
            w.onClock = { [unowned w] in
                guard let (pid, space) = w.assignments.first, space == home else { return }
                w.onClock = nil
                w.current = desk
                w.serverFront = pid
            }
        }
        e.presentDesktopPage = { page in
            mounts += 1
            return w.current == page.space && w.beneath == page.desktop && w.shows(page.document) && w.frontProcess() == page.pid
        }
        e.desktopPageReady = { _ in true }
        e.dismissDesktopPage = { _ in returns += 1 }
        let result = open(e, target)
        let number = window(w, bundle)
        let spaceCalls = w.calls.filter { $0.hasPrefix("current ") || $0.hasPrefix("beneath ") }
        if automatic {
            check("window mode (\(mode)): a launch that took the display to its Desktop: Margin's Space made current over it once, no focus asked",
                  w.serverFront != nil && w.frontedApps.isEmpty &&
                  spaceCalls == (mode == "phone" ? ["current \(home)"] : ["current \(home)", "beneath \(desk)"]), "\(spaceCalls)")
            w.front = w.serverFront
            w.serverFront = nil
            w.onClock = nil
        }
        check("window mode (\(mode)): its window stays on its Desktop, drawn beneath Margin's Space, its page for that launch only",
              result == .shown(target.id, placed: true) && e.desktopPage?.document == number &&
              w.spaces(window: number) == [desk] && w.shows(number) && w.current == home && w.beneath == desk &&
              e.windowedAppPID(number) != nil && mounts == 1 && !w.frozen,
              "\(String(describing: result)) \(w.calls) \(w.assignments)")
        let before = w.assignments.count
        for _ in 0..<4 { w.clock += 0.25; e.poll() }
        hostRun { _ = await e.pageRectChanged(placed(page)) }
        check("window mode (\(mode)): no repeated move when the page changes", w.assignments.count == before && e.desktopPage != nil)
        hostRun { await e.parkShown(why: "another item") }
        check("window mode (\(mode)): another item: the guest parked, Margin's Space still the current one", e.desktopPage == nil && returns == 1 &&
              w.current == home && !w.shows(number))
        let again = hostRun { await e.show(target.id) }
        check("window mode (\(mode)): same live window on return", again == .shown(target.id, placed: true) &&
              mounts == 2 && w.shows(number), "\(String(describing: again)) \(w.calls)")
        hostRun { await e.quitAll() }
        check("window mode (\(mode)): its window closed where it is before its quit, never asked into another Space",
              (w.calls.firstIndex(of: "close \(number)") ?? Int.max) < (w.calls.lastIndex { $0.hasPrefix("terminate ") } ?? -1), "\(w.calls.suffix(12))")
        check("window mode (\(mode)): quit removes the page", e.desktopPage == nil && returns == 2 && w.apps.isEmpty, "returns \(returns) apps \(w.apps.keys) \(w.calls.suffix(14))")
    }
    // The Dock's own change of Space for a window the active app orders in on a Desktop drawn beneath: never brought about.
    for how in ["with a Dock icon", "active out of hiding"] {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        w.fail.insert("assignNoOp")
        w.dockFollowsOrder = true
        w.activatesOnUnhide = how == "active out of hiding"
        if how == "with a Dock icon" { w.dockFullScreen.insert("com.apple.calculator"); w.notFullScreen.insert("com.apple.calculator") }
        e.hidesFromDock = { how != "with a Dock icon" }
        e.presentDesktopPage = { p in w.current == p.space && w.shows(p.document) && w.frontProcess() == p.pid }
        e.desktopPageReady = { _ in true }
        e.dismissDesktopPage = { _ in }
        let target = HostTarget.app("com.apple.calculator"), home = FakeHostWorld.marginSpace, desk = FakeHostWorld.desktop
        let first = open(e, target)
        let number = window(w, "com.apple.calculator"), pid = w.wins[number]?.pid ?? -1
        check("window mode (\(how)): shown with Margin's Space the current one, never taken to its Desktop",
              first == .shown(target.id, placed: true) && w.current == home && w.beneath == desk && w.shows(number),
              "\(String(describing: first)) current \(w.current) \(w.calls.suffix(8)) \(w.activeCalls.suffix(3))")
        if how == "with a Dock icon" {
            check("window mode (\(how)): made the front app with no window ordered", w.apps[pid]?.policy == .regular && w.activeCalls.contains("focusWithoutRaise \(pid) \(number)"))
        }
        for round in 1...2 {
            hostRun { await e.parkShown(why: "another item") }
            let from = w.calls.count
            let back = hostRun { await e.show(target.id) }
            check("window mode (\(how)): shown again (\(round)): Margin's Space the current one, its Desktop drawn beneath",
                  back == .shown(target.id, placed: true) && w.current == home && w.beneath == desk && w.shows(number) && !w.frozen,
                  "\(String(describing: back)) current \(w.current) \(w.calls.dropFirst(from))")
        }
        hostRun { await e.quitAll() }
    }
    // An ask out of hiding taken and come to nothing: asked again, its return as any other; never back, the one before it
    // shown again.
    for (how, lost) in [("the first ask taken", 0), ("the first ask lost", 1), ("every ask lost but the last", 99), ("never back", 99)] {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        w.dockFollowsOrder = true
        w.activatesOnUnhide = true
        w.hiddenUnlisted = true
        e.presentDesktopPage = { p in w.current == p.space && w.shows(p.document) && w.frontProcess() == p.pid }
        e.desktopPageReady = { _ in true }
        e.dismissDesktopPage = { _ in }
        let calc = HostTarget.app("com.apple.calculator"), home = FakeHostWorld.marginSpace, desk = FakeHostWorld.desktop
        _ = open(e, notes)
        w.fail.insert("assignNoOp")
        _ = open(e, calc)
        let number = window(w, "com.apple.calculator")
        _ = hostRun { await e.show(notes.id) }
        w.lostUnhides = lost
        w.unhideRefused = how == "never back"
        w.unhideAsks = 0
        let from = w.calls.count, at = w.clock
        let back = hostRun { await e.show(calc.id) }
        let took = w.clock - at, asks = w.unhideAsks
        w.lostUnhides = 0
        w.unhideRefused = false
        if how == "never back" {
            check("window mode (\(how)): its show failed within the wait one ask had, the app before it shown again, nothing held",
                  { if case .failed? = back { return true }; return false }() && asks > 1 && took < 1.5 && e.shown == notes.id && w.current == home && !w.frozen,
                  "\(String(describing: back)) asks \(asks) took \(took) shown \(String(describing: e.shown)) \(w.calls.dropFirst(from))")
        } else {
            check("window mode (\(how)): shown again, Margin's Space the current one, its Desktop drawn beneath",
                  back == .shown(calc.id, placed: true) && (lost == 0 ? asks == 1 : asks > 1) && took < 1.5 && w.current == home && w.beneath == desk && w.shows(number) && !w.frozen,
                  "\(String(describing: back)) asks \(asks) took \(took) current \(w.current) \(w.calls.dropFirst(from))")
        }
        // (A late ask says nothing of how it comes back by itself: its Desktop still made the current one at the next.)
        _ = hostRun { await e.show(notes.id) }
        let next = w.calls.count
        let again = hostRun { await e.show(calc.id) }
        check("window mode (\(how)): … and at its next return, out of hiding on its Desktop again",
              again == .shown(calc.id, placed: true) && w.calls.dropFirst(next).contains("current \(desk)") && w.current == home && w.beneath == desk && !w.frozen,
              "\(String(describing: again)) \(w.calls.dropFirst(next))")
        hostRun { await e.quitAll() }
        check("window mode (\(how)): … Margin's quit gives every window back", w.apps.isEmpty && !w.frozen, "\(w.calls.suffix(14))")
    }
    for mode in ["not ready", "interrupted", "not drawn"] {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        w.fail.insert("assignNoOp")
        if mode == "not drawn" { w.fail.insert("showBeneath") }
        var cleaned = false, mounts = 0
        e.presentDesktopPage = { _ in mounts += 1; return true }
        e.desktopPageReady = { _ in
            w.inputInterrupted = mode == "interrupted"
            return mode == "interrupted"
        }
        e.dismissDesktopPage = { _ in cleaned = true }
        let result = open(e, .app("com.apple.calculator"))
        hostRun { await e.closesOver() }
        check("window mode: a page that can't be shown (\(mode)): its open failed, nothing left of it, Margin's Space the current one, no Space selected",
              { if case .failed? = result { return true }; return false }() && cleaned && e.desktopPage == nil &&
              w.current == FakeHostWorld.marginSpace && w.apps.isEmpty && !w.frozen && (mode != "not drawn" || mounts == 0) &&
              !w.calls.contains { $0.hasPrefix("current ") }, "\(String(describing: result)) \(w.calls)")
    }
    // A real split must keep the same windows alive even when the utility is
    // added to an already admitted native member. Exercise both launch orders.
    for mode in ["utilities", "tile first", "browser first", "browser second", "declined", "late failure"] {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        let calc = HostTarget.app("com.apple.calculator")
        let web = HostTarget.safariWindow(nil)
        w.onLaunch = { [unowned w] p in
            guard w.apps[p]?.bundle == "com.apple.Safari" else { return }
            for n in w.apps[p]?.windows ?? [] { w.wins[n] = nil }
            w.apps[p]?.windows = []
        }
        let copy = FakeSafariCopy(w) { [unowned w] in w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        let main = mode == "browser first" ? web : mode == "tile first" || mode == "late failure" ? textEdit : calc
        let second = main != calc ? calc : mode == "browser second" ? web : HostTarget.app("com.apple.mobilephone")
        var active: [Int: pid_t] = [:]
        var mounts = 0, returns = 0
        e.presentDesktopPage = { page in mounts += 1; active = page.windows; return true }
        e.updateDesktopPage = { page in active = page.windows; return true }
        e.desktopPageReady = { p in
            mode != "late failure" && (mode != "declined" || p.members.count == 1) &&
                active == p.windows && p.members.allSatisfy { w.shows($0.document) }
        }
        e.dismissDesktopPage = { _ in returns += 1; active = [:] }
        if main != calc { _ = open(e, main) }
        w.fail.insert("assignNoOp")
        let left = CGRect(x: 276, y: 41, width: 610, height: 933)
        let right = CGRect(x: 894, y: 41, width: 610, height: 933)
        func split(_ focus: HostTarget) -> [HostID: HostResult] {
            hostRun { await e.setLayout(main: main, mainRect: left, extras: [.init(target: second, role: .pane, rect: right)],
                     focused: focus.id, in: placed(page), marginWindow: 1, marginSpace: 100) } ?? [:]
        }
        let answer = split(second)
        let debug = "\(answer) \(w.calls.suffix(22)) \(w.assignments)"
        if mode == "declined" || mode == "late failure" {
            check("Desktop split: \(mode) keeps the original document and releases the cover",
                  e.shown == main.id && e.hosts[main.id]?.phase == .shown && !w.frozen &&
                  active.count == (main == calc ? 1 : 0) && w.shows(e.hosts[main.id]?.window ?? 0) &&
                  (main == calc || e.hosts[main.id]?.direct != nil), debug)
        } else {
            let a = e.hosts[main.id]?.window ?? 0, b = e.hosts[second.id]?.window ?? 0
            let leftFrame = w.bounds(window: a) ?? .zero, rightFrame = w.bounds(window: b) ?? .zero
            // An app that can be a tile stays one beside a windowed app; two windowed apps share the Desktop beneath.
            let tiled = [main, second].filter { $0 != calc && $0 != .app("com.apple.mobilephone") }
            let beneath = Set([main, second].filter { !tiled.contains($0) }.compactMap { e.hosts[$0.id]?.window })
            check("Desktop split: \(mode) fits both live panes, a tile kept a tile, only the windowed apps on the Desktop",
                  answer[main.id] == .shown(main.id, placed: true) && answer[second.id] == .shown(second.id, placed: true) &&
                  e.shown == second.id && w.current == FakeHostWorld.marginSpace && w.beneath == FakeHostWorld.desktop && w.shows(a) && w.shows(b) &&
                  Set(active.keys) == beneath && leftFrame.midX < right.minX && rightFrame.midX > left.maxX &&
                  tiled.allSatisfy { e.hosts[$0.id]?.direct != nil && w.spaces(window: e.hosts[$0.id]?.window ?? 0) == [FakeHostWorld.marginSpace] } &&
                  !w.frozen && mounts == 1, "\(debug) \(leftFrame) \(rightFrame) direct \(tiled.map { e.hosts[$0.id]?.direct != nil })")
            // A tile's pane is never less than its window beside a windowed app (what's past it would lie over that app).
            if let tile = tiled.first, let host = e.hosts[tile.id] {
                host.minSize = CGSize(width: 900, height: 300)
                let other = main == tile ? second : main, own = w.bounds(window: e.hosts[other.id]?.window ?? 0)?.size ?? .zero
                let before = e.floor(of: other.id)
                host.minSize = CGSize(width: 1020, height: 300)
                w.wins[e.hosts[other.id]?.window ?? 0]?.frame?.size.width = 450
                check("Desktop split: \(mode) the tile's own minimum is its pane's floor; a windowed app too wide for the rest has what's left",
                      e.floor(of: tile.id) == CGSize(width: 1020, height: 300) && before == own && e.floor(of: other.id)?.width == 200, "\(String(describing: e.floor(of: tile.id))) \(String(describing: before)) \(own) \(String(describing: e.floor(of: other.id)))")
                host.minSize = nil
                w.wins[e.hosts[other.id]?.window ?? 0]?.frame?.size.width = own.width
            }
            let assignments = w.assignments.count
            for _ in 0..<4 { w.clock += 0.25; e.poll() }
            _ = split(main)
            check("Desktop split: \(mode) focus neither remounts nor reassigns the windows",
                  e.shown == main.id && w.assignments.count == assignments && mounts == 1 && Set(active.keys) == beneath &&
                  returns == 0 && w.shows(a) && w.shows(b), "shown \(String(describing: e.shown)) \(w.assignments.count) of \(assignments) mounts \(mounts) active \(active) returns \(returns) shows \(w.shows(a)) \(w.shows(b)) current \(w.current) beneath \(w.beneath ?? 0) \(w.calls.suffix(12))")
            if mode == "browser second" || mode == "tile first" {
                // A Space change of macOS's own and back: the Desktop drawn beneath again, both documents with it.
                w.current = 999
                w.current = FakeHostWorld.marginSpace
                let hiddenBack = beneath.allSatisfy { !w.shows($0) }
                e.marginSpaceShown()
                _ = split(main)
                check("Desktop split: \(mode) drawn beneath again after a Space change, the selected pane and its partner kept",
                      hiddenBack && Set(active.keys) == beneath && w.current == FakeHostWorld.marginSpace && w.beneath == FakeHostWorld.desktop &&
                      w.shows(a) && w.shows(b) && e.shown == main.id && mounts == 1 && returns == 0 &&
                      w.assignments.count == assignments, "\(w.calls.suffix(15))")
            }
            hostRun { await e.parkShown(why: "another layout") }
            check("Desktop split: \(mode) both parked, the panel dismissed once",
                  e.desktopPage == nil && returns == 1 && active.isEmpty && beneath.allSatisfy { !w.shows($0) } &&
                  w.current == FakeHostWorld.marginSpace && !w.frozen, "\(w.calls.suffix(12))")
        }
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    // The split's first app quit while the split is up, and opened again in it, beside the pane still shown (HostsMachine beside
    // Calculator, the real Mac 2026-12-22 10:19:42: it came back in window mode): a tile again, at its pane.
    for second in [HostTarget.app("com.apple.calculator"), notes] {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        let windowed = second != notes
        e.presentDesktopPage = { _ in true }
        e.updateDesktopPage = { _ in true }
        e.desktopPageReady = { p in p.members.allSatisfy { w.shows($0.document) } }
        e.dismissDesktopPage = { _ in }
        if windowed { w.fail.insert("assignNoOp") }
        let left = CGRect(x: 276, y: 41, width: 610, height: 933)
        let right = CGRect(x: 894, y: 41, width: 610, height: 933)
        func split() -> [HostID: HostResult] {
            hostRun { await e.setLayout(main: textEdit, mainRect: left, extras: [.init(target: second, role: .pane, rect: right)],
                                        focused: textEdit.id, in: placed(page), marginWindow: 1, marginSpace: 100) } ?? [:]
        }
        _ = split()
        let tiledFirst = e.hosts[textEdit.id]?.direct != nil
        w.killApp(pid(w, "com.apple.TextEdit"))
        for _ in 0..<4 { hostRun { await w.sleep(0.3) }; e.poll() }
        let gone = e.hosts[textEdit.id]?.phase != .shown && e.hosts[second.id]?.phase == .shown
        let again = split()
        let a = e.hosts[textEdit.id]?.window ?? 0, b = e.hosts[second.id]?.window ?? 0
        check("a split's first app quit and opened again in it, beside \(windowed ? "a windowed app" : "a tile"): a tile again at its pane, the other left as it was",
              tiledFirst && gone && again[textEdit.id] == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              w.spaces(window: a) == [FakeHostWorld.marginSpace] && w.shows(a) && w.shows(b) && (e.hosts[second.id]?.direct != nil) != windowed &&
              (w.bounds(window: a) ?? .zero).midX < right.minX && w.current == FakeHostWorld.marginSpace && !w.frozen,
              "\(tiledFirst) \(gone) \(again) mode \(String(describing: e.hosts[textEdit.id]?.mode)) at \(String(describing: w.bounds(window: a))) in \(w.spaces(window: a) ?? []) \(w.calls.suffix(18))")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = groupedTriple()
        w.autoOnScreen = true
        w.fail.insert("assignNoOp")
        let calc = HostTarget.app("com.apple.calculator"), phone = HostTarget.app("com.apple.mobilephone")
        var mounts = 0, returns = 0
        var documents: [Int: pid_t] = [:]
        e.presentDesktopPage = { p in mounts += 1; documents = p.windows; return true }
        e.updateDesktopPage = { p in documents = p.windows; return true }
        e.desktopPageReady = { p in p.members.allSatisfy { w.shows($0.document) } }
        e.dismissDesktopPage = { _ in returns += 1; documents = [:] }
        func grid(_ last: HostTarget) -> [HostID: HostResult] {
            let a = CGRect(x: 276, y: 41, width: 610, height: 462)
            let extras = [HostExtra(target: phone, role: .pane, rect: a.offsetBy(dx: 618, dy: 0)),
                          HostExtra(target: textEdit, role: .pane, rect: a.offsetBy(dx: 0, dy: 470)),
                          HostExtra(target: last, role: .pane, rect: a.offsetBy(dx: 618, dy: 470))]
            return hostRun { await e.setLayout(main: calc, mainRect: a, extras: extras, focused: last.id,
                                               in: placed(page), marginWindow: 1, marginSpace: 100) } ?? [:]
        }
        _ = open(e, calc)
        let first = grid(notes)
        let numbers = documents
        let a = window(w, "com.apple.calculator"), b = window(w, "com.apple.mobilephone")
        let before = w.assignments.count
        let changed = hostRun { await e.pageRectChanged(placed(page), rects: [
            calc.id: CGRect(x: 276, y: 41, width: 564, height: 462),
            phone.id: CGRect(x: 848, y: 41, width: 656, height: 462)
        ]) }
        check("Desktop split: growing from one to four and resizing keeps the same live documents",
              first.count == 4 && numbers.count == 2 && documents == numbers && e.hosts[textEdit.id]?.direct != nil && e.hosts[notes.id]?.direct != nil && numbers.keys.allSatisfy(w.shows) &&
              changed == true && w.bounds(window: a)?.midX == 558 && w.bounds(window: b)?.minX == 848 &&
              mounts == 1 && w.assignments.count == before, "\(first) \(w.calls.suffix(15))")
        let old = window(w, "com.apple.Notes")
        let replacement = HostTarget.app("com.apple.FaceTime")
        let replaced = grid(replacement)
        check("Desktop split: replacing a fourth pane parks just its old window",
              replaced[replacement.id] == .shown(replacement.id, placed: true) && e.hosts[notes.id]?.phase != .shown &&
              documents.count == 3 && documents[old] == nil && documents.keys.allSatisfy(w.shows) && mounts == 1,
              "\(replaced) \(w.calls.suffix(15))")
        let solo = hostRun { await e.show(phone.id) }
        check("Desktop split: collapse to the secondary app keeps its document and backing",
              solo == .shown(phone.id, placed: true) && e.shown == phone.id && documents.count == 1 && documents[b] != nil &&
              w.shows(b) && !w.shows(a) && returns == 0 && mounts == 1, "\(String(describing: solo)) \(w.calls.suffix(12))")
        hostRun { await e.close(phone.id); await e.closesOver() }
        check("Desktop split: closing the last pane puts the interface back on its base once",
              returns == 1 && documents.isEmpty && e.desktopPage == nil && w.current == FakeHostWorld.marginSpace &&
              !w.frozen, "\(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
    }
    // The member shown, its row closed with Margin's Space showing: its hole closed first (Margin's window opaque there),
    // then its way out of the group (its exit from full screen, its app's activation taking the display to its Desktop)
    // under the screen's cover over the transitions, on the screen before anything moves; with no such cover, under the
    // freeze. Never seen (Contacts' row closed, the real Mac 2026-12-20 02:10:51: ~1.6 s of the Desktop and its exit).
    for coverAbove in [true, false] {
        let (w, e, _) = groupedTriple()
        _ = open(e, notes)
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let shownFirst = e.shown == textEdit.id && e.hosts[textEdit.id]?.direct != nil
        var up = false
        var covers: [Bool] = []
        e.screenCover = { on in covers.append(on); up = on; return on }
        e.screenCoverAbove = { coverAbove && up }
        e.screenCoverDrawn = { true }
        var holeClosedAt: Int?
        e.hostedClosed = { [unowned w] m in if m == n, holeClosedAt == nil { holeClosedAt = w.calls.count } }
        var exitHeld: Bool?
        var exitAt: Int?
        w.onCall = { [unowned w] c in
            if c == "fullScreen false \(n)", exitHeld == nil { exitHeld = up && coverAbove || w.frozen; exitAt = w.calls.count }
        }
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await e.closesOver() }
        w.onCall = nil
        let how = coverAbove ? "under the screen's cover" : "under the freeze, no cover over the transitions"
        check("the member shown, its row closed: its hole closed first, then out of the group \(how), let go after; closed",
              shownFirst && (holeClosedAt ?? Int.max) < (exitAt ?? -1) && exitHeld == true && !up && !w.frozen
              && (coverAbove ? covers == [true, false] : covers.allSatisfy { !$0 } || covers == [true, false])
              && w.wins[n] == nil && e.hosts[textEdit.id] == nil,
              "shown \(shownFirst) hole \(String(describing: holeClosedAt)) exit \(String(describing: exitAt)) held \(String(describing: exitHeld)) covers \(covers) frozen \(w.frozen) \(w.calls.dropFirst(before))")
        hostRun { await e.quitAll() }
    }
    // A member's row closed, its app keeping its windows across a quit (TextEdit) with unsaved work: out of the single
    // Space to its Desktop, its frame back, home, its app asked to quit, and it answers with a sheet on that Desktop, out
    // of sight (the real Mac, 2026-12-18 06:04:58: never seen, TextEdit left running, its reopen in Margin failed). Its
    // answer is watched: the question brought back into Margin's Space and revealed there, the person's to answer, its
    // quit standing (never asked again, never pressed). Delete (or Save): it quits, forgotten. Cancel: its window the
    // person's, never said "didn't quit"; closed by them later, its app asked again. Unanswered at Margin's quit: left
    // to the person on its Desktop, never asked again.
    // (Also a window-mode host's: its window in Margin's Space taken home before the ask, the same after.)
    for member in [true, false] { for answer in ["delete", "cancel", "unanswered"] {
        let (w, e, _) = member ? groupedTriple() : world()
        w.keepsWindows.insert("com.apple.TextEdit")
        _ = open(e, notes)
        _ = open(e, textEdit)
        w.axCurrentOnly = true // (Accessibility reads nothing on its Desktop: the window server's word only)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        let grouped = (e.hosts[textEdit.id]?.direct != nil) == member
        w.sheetOnQuit.insert(p)
        var sheetIn: [UInt64]?
        w.onCall = { c in if c == "terminate \(p)" { sheetIn = w.spaces(window: n) } }
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let before = w.calls.count
        hostRun { await e.closeOutOfSight(textEdit.id) }
        hostRun { await e.closesOver() }
        w.onCall = nil
        let calls = Array(w.calls.dropFirst(before))
        let terminates = { w.calls.filter { $0 == "terminate \(p)" }.count }
        let failedQuit = { events.contains { if case .failed(_, .quit, _) = $0 { return true }; return false } }
        let how = "\(member ? "a member" : "window mode"), \(answer)"
        check("a kept app answering its row's quit with a sheet on its Desktop: brought back into Margin's Space and revealed there with its keys, its quit asked once (\(how))",
              grouped && sheetIn == [FakeHostWorld.desktop] && w.sheetOn[n] != nil && e.revealedWindows[n] != nil
              && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.shows(n) && w.front == p && terminates() == 1
              && !calls.contains("close \(n)") && !e.closingInBackground && e.exitingPids.isEmpty
              && lines.contains { $0.contains("answered its quit with a question") && $0.contains("brought back into Margin's Space") }
              && lines.contains { $0.contains("its app answered its quit with a question: its window revealed") },
              "\(grouped) \(String(describing: sheetIn)) \(w.sheetOn) \(w.spaces(window: n) ?? []) front \(String(describing: w.front)) \(calls) \(lines.filter { $0.contains("TextEdit") })")
        Diagnostics.echo = echo
        switch answer {
        case "delete":
            w.answerQuit(pid: p, over: n, quits: true)
            e.poll()
            hostRun { await w.sleep(6) }
            e.poll()
            check("…Delete (\(how)): its app gone, its revealed window forgotten, never said not quit",
                  w.apps[p] == nil && e.revealedWindows.isEmpty && e.launched[p] == nil && !failedQuit() && terminates() == 1, "\(events) \(w.calls)")
        case "cancel":
            w.answerQuit(pid: p, over: n, quits: false)
            hostRun { await w.sleep(6) }
            e.poll()
            check("…Cancel (\(how)): its window the person's, in front in Margin's Space, its app running, never said not quit nor asked again",
                  w.apps[p] != nil && e.revealedWindows[n] != nil && w.shows(n) && !failedQuit() && terminates() == 1, "\(events) \(w.calls)")
            // (TextEdit keeps a 500×500 window of its own ordered out, never drawn: not the person's work.)
            let kept = w.nextWindow
            w.nextWindow += 1
            w.wins[kept] = FakeHostWorld.Win(pid: p, spaces: [FakeHostWorld.desktop], frame: CGRect(x: 0, y: 607, width: 500, height: 500))
            w.apps[p]?.windows.append(kept)
            w.orderedOut.insert(kept)
            w.closeWindow(n)
            e.poll()
            hostRun { await w.sleep(0.1) }
            check("…closed by the person later (\(how)): its close finishes, its app asked to quit again and gone",
                  w.apps[p] == nil && e.revealedWindows.isEmpty && terminates() == 2, "\(w.calls)")
        default:
            hostRun { await w.sleep(6) }
            e.poll()
            check("…unanswered (\(how)): still revealed, never said not quit", e.revealedWindows[n] != nil && w.sheetOn[n] != nil && !failedQuit(), "\(events)")
            hostRun { await e.quitAll() }
            check("…Margin's quit with it up (\(how)): its window to its Desktop, still open, its app never asked again",
                  w.apps[p] != nil && w.spaces(window: n) == [FakeHostWorld.desktop] && terminates() == 1, "\(w.spaces(window: n) ?? []) \(w.calls)")
            w.answerQuit(pid: p, over: n, quits: true)
        }
        hostRun { await e.quitAll() }
        check("…Margin's quit after it leaves nothing (\(how))", w.apps.filter { $0.key != p }.isEmpty && w.apps[p] == nil, "\(w.apps)")
    } }
    // ...its question up while Margin's Space isn't the one shown (the person on its Desktop): never brought back, its
    // exit watched as before (said not quit `quitWait` after the ask).
    for member in [true, false] {
        let (w, e, _) = member ? groupedTriple() : world()
        w.keepsWindows.insert("com.apple.TextEdit")
        _ = open(e, notes)
        _ = open(e, textEdit)
        w.axCurrentOnly = true
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        w.sheetOnQuit.insert(p)
        w.onCall = { c in if c == "terminate \(p)" { w.current = FakeHostWorld.desktop } }
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let assigned = w.assignments.count
        hostRun { await e.close(textEdit.id) }
        w.onCall = nil
        check("a kept app's question on its Desktop while that Desktop is shown: left there, never brought into Margin's Space (\(member ? "a member" : "window mode"))",
              w.sheetOn[n] != nil && w.spaces(window: n) == [FakeHostWorld.desktop] && e.revealedWindows.isEmpty
              && !w.assignments.dropFirst(assigned).contains { $0.0 == p && $0.1 == FakeHostWorld.marginSpace } && !e.closingInBackground, "\(w.assignments) \(w.calls)")
        w.current = FakeHostWorld.marginSpace // (the person back in Margin: the poll's)
        hostRun { await w.sleep(6) }
        e.poll()
        check("…its exit watched as before: said not quit (\(member ? "a member" : "window mode"))", events.contains { if case .failed(_, .quit, _) = $0 { return true }; return false }, "\(events) busy \(e.busy) exiting \(e.exitingPids) clock \(w.clock) \(w.calls.suffix(8))")
        w.current = FakeHostWorld.marginSpace
        w.answerQuit(pid: p, over: n, quits: true)
        hostRun { await e.quitAll() }
    }
    // A kept app that quits, or runs on without asking anything: its watch ends at its exit, and never holds Margin's
    // quit (asked at once, its close's watch over).
    for quits in [true, false] {
        let (w, e, _) = groupedTriple()
        w.keepsWindows.insert("com.apple.TextEdit")
        _ = open(e, notes)
        _ = open(e, textEdit)
        w.axCurrentOnly = true
        let p = pid(w, "com.apple.TextEdit")
        if quits { w.quitsAfter["com.apple.TextEdit"] = 1 } else { w.apps[p]?.refusesQuit = true }
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        hostRun { await e.closeOutOfSight(textEdit.id) }
        if quits {
            hostRun { await e.closesOver() }
            check("a kept app that quits 1 s after its ask: its close over at its exit, its answer watched that long, nothing revealed",
                  w.apps[p] == nil && !e.closingInBackground && e.revealedWindows.isEmpty
                  && lines.contains { $0.contains("app:com.apple.TextEdit closed (closed)") && $0.contains("watched 10") }, "\(lines.filter { $0.contains("TextEdit") })")
            w.quitsAfter = [:]
            hostRun { await e.quitAll() }
        } else {
            let t = w.clock
            hostRun { await e.quitAll() }
            check("a kept app running on, its answer watched as Margin quits: the watch over at once, the quit never held for it",
                  w.clock - t < 1 && !e.closingInBackground && e.revealedWindows.isEmpty
                  && !lines.contains { $0.contains("not over within") }, "\(w.clock - t) \(lines.filter { $0.contains("quit") })")
            w.apps[p]?.refusesQuit = false
        }
        Diagnostics.echo = echo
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
    // A question only Accessibility sees (macOS 27's sheet, an app-modal alert) on the member shown, or its state
    // unread: parked as it is, behind Margin's page, nothing of it moved or pressed, its question left on its window;
    // shown again with it (Podcasts' first-run sheet held every other open, the real Mac 2026-12-18 10:30:05).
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
        check("a member with a question up parks as it is, behind Margin's page, its question left on it (\(question))",
              e.shown == nil && !e.shownFillsPage && w.spaces(window: n) == [FakeHostWorld.marginSpace] &&
              w.calls.count == start && (question != "modal" || w.appModal[p] != nil) && (question != "sheet" || w.sheetOn[n] != nil),
              "\(w.calls.dropFirst(start))")
        w.fail.remove("ax")
        let result = open(e, textEdit)
        check("… and is shown again with it, without another full-screen request (\(question))",
              result == .shown(textEdit.id, placed: true) && e.shownFillsPage &&
              w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1, "\(String(describing: result)) \(w.calls.dropFirst(start))")
        w.appModal[p] = nil
        w.sheetOn[n] = nil
        hostRun { await e.quitAll() }
        check("a member that had its question quits clean (\(question))", clean(w) && w.apps.isEmpty, "\(w.calls)")
    }
    // ...and a grouped switch away from it, and back: the other shown, the question left on its window; shown again with
    // its sheet in front of its window (the window server's hit there the sheet's own window).
    do {
        let (w, e, _) = groupedTriple()
        _ = open(e, notes)
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        let other = pid(w, "com.apple.Notes")
        let start = w.calls.count
        w.sheetOn[n] = w.question(pid: pid(w, "com.apple.TextEdit"), over: n, role: "AXSheet").1
        let result = hostRun { await e.show(notes.id) }
        check("a grouped switch away from a member with its question up: the other shown, the question left on its window",
              result == .shown(notes.id, placed: true) && e.shown == notes.id && w.front == other && w.sheetOn[n] != nil &&
              !w.calls.dropFirst(start).contains { $0.hasPrefix("moveTile ") || $0.hasPrefix("press ") },
              "\(String(describing: result)) \(w.calls.dropFirst(start))")
        let again = hostRun { await e.show(textEdit.id) }
        check("… and switched back to with its sheet in front of its window",
              again == .shown(textEdit.id, placed: true) && e.shown == textEdit.id && w.front == pid(w, "com.apple.TextEdit") &&
              w.sheetOn[n] != nil && !w.calls.dropFirst(start).contains { $0.hasPrefix("moveTile ") || $0.hasPrefix("press ") },
              "\(String(describing: again)) \(w.calls.dropFirst(start))")
        w.sheetOn[n] = nil
        hostRun { await e.quitAll() }
    }
    // Another app's first open while the one shown has a question up (Podcasts' first-run sheet, the real Mac 2026-12-18
    // 10:30:05: Postman, Slack and Discord each failed "the one shown before couldn't leave Margin's Space"): opened.
    do {
        let (w, e) = groupedWorld(dock: true)
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        w.sheetOn[n] = w.question(pid: pid(w, "com.apple.TextEdit"), over: n, role: "AXSheet").1
        let result = open(e, notes)
        check("a first open while the one shown has a question up: opened, the question left on its window",
              result == .shown(notes.id, placed: true) && e.shown == notes.id && e.hosts[textEdit.id]?.direct != nil &&
              w.sheetOn[n] != nil && w.spaces(window: n) == [FakeHostWorld.marginSpace], "\(String(describing: result)) \(w.calls.suffix(14))")
        w.sheetOn[n] = nil
        hostRun { await e.quitAll() }
        check("… and both given back at the quit", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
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
    // The Dock's slide to the app's Desktop, begun as the app activated itself, ending over its tile's move: its window put in
    // a full-screen Space of its own, which it never leaves by itself (HostsMachine, the real Mac 2026-12-22 10:07:39, its open
    // failed 12 s later): asked out, then asked of the Dock again in the same open, that Space gone.
    do {
        let (w, e) = groupedWorld(dock: true)
        var own: UInt64 = 0
        w.onClock = { [unowned w] in
            guard own == 0, let tiles = w.tiles[FakeHostWorld.marginSpace], tiles.count >= 2, let t = tiles.last,
                  let n = w.tileWindow[t], let pid = w.wins[n]?.pid, pid != 1 else { return }
            own = w.nextId
            w.nextId += 1
            w.tiles[FakeHostWorld.marginSpace]?.removeLast()
            w.tiles[own] = [t]
            w.owner[own] = pid
            w.wins[n]?.tiled = false
            w.wins[n]?.spaces = [own]
            w.current = FakeHostWorld.desktop
        }
        let began = w.clock
        let first = open(e, textEdit)
        let took = w.clock - began
        w.onClock = nil
        let n = window(w, "com.apple.TextEdit")
        check("the Dock put its window in a full-screen Space of its own as it was placed: asked out of it, asked of the Dock again, placed, no Space left behind",
              own != 0 && first == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil && w.tiles[own] == nil &&
              w.calls.filter { $0 == "fullScreen false \(n)" }.count == 1 && !w.calls.contains("fullScreen true \(n)") &&
              w.calls.filter { $0.hasPrefix("dockTile ") }.count == 2 && took < 6 &&
              w.current == FakeHostWorld.marginSpace && w.tiles[FakeHostWorld.marginSpace]?.count == 2 && !w.frozen,
              "\(String(describing: first)) \(took) s \(w.calls.suffix(16))")
        hostRun { await e.quitAll() }
        check("… and given back at the quit", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // Its window's owner read off a moment as it comes back out of full screen after the stop (Cursor, the real Mac
    // 2026-12-18 10:29:42: "window not its own" 30 ms after its exit, never asked again, left on its Desktop, its next
    // open carded): waited for, asked of the Dock again, placed. A window that opened in Margin's Space (a launch with no
    // Dock icon opens there) and came back to its Desktop: asked again from that Desktop.
    for start in [FakeHostWorld.desktop, FakeHostWorld.marginSpace] {
        let (w, e) = groupedWorld(dock: true)
        if start == FakeHostWorld.marginSpace {
            w.onStartedWindow = { [unowned w] n in w.wins[n]?.spaces = [FakeHostWorld.marginSpace] }
        }
        var left = false
        var doc = 0
        var unreadUntil = 0.0
        w.ownerRead = { [unowned w] n, pid in n == doc && w.clock < unreadUntil ? nil : pid }
        w.onClock = { [unowned w] in
            guard !left, let tiles = w.tiles[FakeHostWorld.marginSpace], tiles.count >= 2, let t = tiles.last,
                  let n = w.tileWindow[t], w.wins[n]?.pid != 1 else { return }
            left = true
            doc = n
            unreadUntil = w.clock + 0.15
            w.tiles[FakeHostWorld.marginSpace]?.removeLast()
            w.tileWindow[t] = nil
            w.wins[n]?.fullScreen = false
            w.wins[n]?.tiled = false
            w.wins[n]?.spaces = [FakeHostWorld.desktop]
            w.current = FakeHostWorld.desktop
        }
        let first = open(e, textEdit)
        w.onClock = nil
        w.onStartedWindow = nil
        w.ownerRead = nil
        let n = window(w, "com.apple.TextEdit")
        check("its window's owner unread a moment after the stop (it opened in \(start == FakeHostWorld.desktop ? "its Desktop" : "Margin's Space")): asked of the Dock again, placed, never its own ask",
              left && first == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              !w.calls.contains("fullScreen true \(n)") && w.calls.filter { $0.hasPrefix("dockTile ") }.count == 2 &&
              w.current == FakeHostWorld.marginSpace && w.tiles[FakeHostWorld.marginSpace]?.count == 2 && !w.frozen,
              "\(String(describing: first)) \(w.calls.suffix(16))")
        hostRun { await e.quitAll() }
        check("… and given back at the quit (it opened in \(start))", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // The Dock itself makes the pair's own Space current for an app's window "ordered on non-visible space" as the app
    // activates (GitHub Desktop and Cursor, the real Mac 2026-12-18 10:19:22 and 10:29:40), or its Desktop current
    // (HostsMachine and Antigravity, 10:18:02 and 10:18:29), as the pair is read or once its tile is in Margin's Space:
    // Margin's Space made current again by a real change the Dock hears (the pair's Space shown in its place, never
    // destroyed while it's current: a Dock left believing its Desktop current shows itself over Margin's Space), admitted
    // on the first ask.
    for (when, to) in [("as its pair is read", "its pair's Space"), ("as its pair is read", "its Desktop"),
                       ("as it's placed", "its pair's Space"), ("as it's placed", "its Desktop")] {
        let (w, e) = groupedWorld(dock: true)
        var switched: UInt64 = 0
        w.onClock = { [unowned w] in
            guard switched == 0, w.current == FakeHostWorld.marginSpace else { return }
            let others = w.tiles.filter { $0.key != FakeHostWorld.marginSpace }
            let src: UInt64
            if when == "as its pair is read" {
                guard let pair = others.first(where: { $0.value.count == 2 })?.key else { return }
                src = pair
            } else {
                guard (w.tiles[FakeHostWorld.marginSpace]?.count ?? 0) >= 2,
                      let companion = others.first(where: { $0.value.count == 1 })?.key else { return }
                src = companion
            }
            switched = to == "its Desktop" ? FakeHostWorld.desktop : src
            w.current = switched
        }
        let result = open(e, textEdit)
        w.onClock = nil
        let n = window(w, "com.apple.TextEdit")
        let docks = w.calls.filter { $0.hasPrefix("dockTile ") }.count
        let shownInPlace = to != "its pair's Space" || w.calls.contains("show \(FakeHostWorld.marginSpace) hiding \(switched)")
        check("docked, \(to) made current \(when) by its app's activation: Margin's Space current again, admitted on the first ask",
              switched != 0 && result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              w.current == FakeHostWorld.marginSpace && w.spaces(window: n) == [FakeHostWorld.marginSpace] && docks == 1 &&
              shownInPlace && w.tiles.keys.filter { $0 != FakeHostWorld.marginSpace }.isEmpty && !w.frozen,
              "\(String(describing: result)) switched \(switched) docks \(docks) \(w.calls.suffix(16))")
        hostRun { await e.quitAll() }
        check("… and given back at the quit (\(to), \(when))", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(12))")
    }
    // A failed admission's pair Space current as its window is asked out (the Dock switched there for it): Margin's Space
    // made current first, so that Space never goes while it's the current one (Cursor, the real Mac 2026-12-18 10:29:42:
    // the Dock then believed its Desktop current and showed itself over Margin's Space until the person's next switch).
    do {
        let (w, e) = groupedWorld(dock: true)
        // (The pair's Space made current by the Dock for its window again and again, once more than Margin takes it
        // back in one admission: the admission stops, its window asked out of that Space.)
        let times = HostEngine.Options().reclaimLimit + 1
        var src: UInt64 = 0
        var switched = 0
        var whileCurrent: [String] = []
        w.onCall = { [unowned w] call in
            if call.hasPrefix("fullScreen false"), src != 0, w.current == src { whileCurrent.append(call) }
        }
        w.onClock = { [unowned w] in
            guard switched < times, w.current == FakeHostWorld.marginSpace else { return }
            if src == 0 || w.tiles[src] == nil {
                guard let pair = w.tiles.first(where: { $0.key != FakeHostWorld.marginSpace && $0.value.count == 2 })?.key else { return }
                src = pair
            }
            switched += 1
            w.current = src
        }
        let result = open(e, textEdit)
        w.onClock = nil
        w.onCall = nil
        check("a failed docked admission: its pair's Space made current \(times) times, never the current one as its window is asked out of it, then admitted",
              switched == times && whileCurrent.isEmpty && w.calls.contains("show \(FakeHostWorld.marginSpace) hiding \(src)") &&
              w.current == FakeHostWorld.marginSpace && result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.direct != nil &&
              w.tiles.keys.filter { $0 != FakeHostWorld.marginSpace }.isEmpty,
              "\(String(describing: result)) switched \(switched) asked out while current \(whileCurrent) current \(w.current) \(w.calls.suffix(20))")
        hostRun { await e.quitAll() }
    }
    // A member's row closed, its app's activation making its exit Space current (the Dock's switch for a window "ordered
    // on non-visible space"), then its Desktop as that Space goes (Slack, the real Mac 2026-12-18 11:03:12: Margin's
    // Space left behind): Margin's Space current again once it's out. Never at Margin's quit.
    for to in ["its exit Space", "its Desktop", "its Desktop, at Margin's quit"] {
        let (w, e) = groupedWorld(dock: true)
        _ = open(e, textEdit)
        _ = open(e, notes)
        let quit = to.hasSuffix("quit")
        var switched: UInt64 = 0
        w.onClock = { [unowned w] in
            guard switched == 0, w.current == FakeHostWorld.marginSpace,
                  let exit = w.tiles.first(where: { $0.key != FakeHostWorld.marginSpace && $0.value.count == 2 })?.key else { return }
            switched = to == "its exit Space" ? exit : FakeHostWorld.desktop
            w.current = switched
        }
        if quit { hostRun { await e.quitAll() } } else { hostRun { await e.close(notes.id) } }
        w.onClock = nil
        if quit {
            check("\(to) made current as a member leaves: never switched back", switched != 0 && w.current == switched &&
                  !w.calls.contains("show \(FakeHostWorld.marginSpace) hiding \(switched)") && clean(w), "\(w.current) \(w.calls.suffix(16))")
        } else {
            check("a member's row closed, \(to) made current by its app's activation as it leaves: Margin's Space current again",
                  switched != 0 && e.hosts[notes.id] == nil && w.current == FakeHostWorld.marginSpace &&
                  e.hosts[textEdit.id]?.direct != nil && w.tiles[FakeHostWorld.marginSpace]?.count == 2,
                  "switched \(switched) current \(w.current) \(w.calls.suffix(16))")
            hostRun { await e.quitAll() }
        }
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
    // Margin's quit with a group of five: every spare's companion made before the first member is moved out (made and
    // waited for one at a time, fifteen took 2,594 ms on the real Mac 2026-12-18 04:12:01, and the installer's 5 s
    // wait killed the quit partway); the detaches still one at a time; everything given back.
    do {
        let (w, e) = groupedWorld(dock: true)
        let extra = ["test.margin.third", "test.margin.fourth", "test.margin.fifth"]
        for b in extra { w.installed.insert(b) }
        _ = open(e, textEdit)
        _ = open(e, notes)
        for b in extra { _ = open(e, .app(b)) }
        let ops = e.groupOperations!
        var madeAt: [Int] = []
        e.groupOperations = .init(capacity: ops.capacity, position: ops.position, detach: ops.detach, companion: { [unowned w] shell, source in
            if source == nil { madeAt.append(w.calls.count) }
            return ops.companion(shell, source)
        }, identity: ops.identity, hit: ops.hit, dockTile: ops.dockTile)
        let before = w.calls.count
        hostRun { await e.quitAll() }
        let firstMove = w.calls.indices.filter { $0 >= before && w.calls[$0].hasPrefix("moveTile ") }.first ?? Int.max
        check("Margin's quit with a group of five: the four spares' companions all made before the first member moved out, all given back",
              madeAt.count >= 4 && madeAt.prefix(4).allSatisfy { $0 <= firstMove } && clean(w) && w.apps.isEmpty,
              "made at \(madeAt), first move \(firstMove), \(Array(w.calls[before...]).prefix(24))")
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
            var started: pid_t?
            w.onStartedWindow = { [unowned w] n in if started == nil { started = w.wins[n]?.pid } }
            let result = open(e, textEdit)
            w.onClock = nil
            w.onStartedWindow = nil
            let n = window(w, "com.apple.TextEdit")
            if grouped && !replacing {
                // (The single Space's route: never activated for a second try (its Desktop shown by it on the real Mac,
                // and macOS keeps a window that can't go full screen out of Margin's Space all the same, 2026-12-20).)
                let refused: Bool = { if case .failed? = result { return true }; return false }()
                check("single Space: a fixed chooser macOS keeps on its Desktop: never activated, its Desktop never current, its open failed, the app Margin started quit",
                      refused && started != nil && !w.calls.contains("frontmost \(started ?? -1)") && w.current == 100
                      && w.running(bundleId: "com.apple.TextEdit").isEmpty && !w.frozen && e.launched.isEmpty
                      && w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 1, "\(String(describing: result)) \(w.calls)")
                hostRun { await e.quitAll() }
                continue
            }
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
        let apart = row("two", 300, [["id64": 7, "type": 0], ["id64": 300, "type": 4]])
        check("a Desktop is drawn beneath only a current full-screen Space of its own display",
              DisplaySpaces.beneathDisplay([apart, here], desktop: 9, shell: 100) == "one" &&
              DisplaySpaces.beneathDisplay([away], desktop: 9, shell: 100) == nil &&
              DisplaySpaces.beneathDisplay([apart, here], desktop: 7, shell: 100) == nil &&
              DisplaySpaces.beneathDisplay([valid], desktop: 200, shell: 100) == nil)
        let three = row("one", 100, [desk, second, first])
        check("a swipe's steps: counted from the display's current Space, left below 0, never across displays",
              DisplaySpaces.steps([apart, three], from: 100, to: 9) == -2 && DisplaySpaces.steps([here], from: 100, to: 9) == 1 &&
              DisplaySpaces.steps([away], from: 100, to: 9) == nil && DisplaySpaces.steps([apart, here], from: 100, to: 7) == nil)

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
    // A fresh launch whose window never orders in (ChatGPT with no Dock icon, the real Mac 2026-12-18 12:54): quit, never
    // left running outside Margin; started again once with its Dock icon, docked.json's trial.
    for dockedOrdersIn in [true, false] {
        let (w, e, _) = groupedTriple()
        w.dockFullScreen = ["com.apple.TextEdit"]
        w.appVersions["com.apple.TextEdit"] = "1.19"
        var launches = 0
        // (Each start's window listed by the window server in no Space: never ordered in.)
        w.onStartedWindow = { n in
            launches += 1
            guard launches == 1 || !dockedOrdersIn else { return }
            w.wins[n]?.spaces = []
        }
        let result = open(e, textEdit)
        let quits = w.calls.filter { $0.hasPrefix("terminate ") }.count
        if dockedOrdersIn {
            check("a launch whose window never orders in is quit and started again with its Dock icon",
                  result == .shown(textEdit.id, placed: true) && e.shownFillsPage && w.apps.count == 1 &&
                  w.apps.values.first?.policy == .regular && quits == 1 &&
                  w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 1 &&
                  w.calls.suffix(from: w.calls.firstIndex(of: "terminate 500") ?? 0).contains("dock com.apple.TextEdit"),
                  "\(String(describing: result)) \(w.calls)")
            hostRun { await e.quitAll() }
        } else {
            var failedWords = ""
            if case .failed(.windowMode, let why)? = result { failedWords = why }
            check("a launch never ordered in, with or without its Dock icon, is quit: nothing left outside Margin",
                  failedWords.contains("so it was quit") && w.apps.isEmpty && e.hosts.isEmpty && quits == 2 &&
                  w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 1, "\(String(describing: result)) \(w.calls)")
            w.calls = []
            let again = open(e, textEdit)
            check("its docked trial failed: the next open isn't started again with its Dock icon, and is still quit",
                  again.map { if case .failed(.windowMode, _) = $0 { return true }; return false } == true &&
                  w.apps.isEmpty && w.calls.filter { $0.hasPrefix("terminate ") }.count == 1 &&
                  w.calls.first == "launch com.apple.TextEdit", "\(String(describing: again)) \(w.calls)")
        }
        w.onStartedWindow = nil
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
            HostDestination.hostsApps(OperatingSystemVersion(majorVersion: major, minorVersion: minor, patchVersion: 0))
        }
        check("hosting by process placement from macOS 27.0 on, none before", !uses(26, 5) && uses(27, 0) && uses(27, 2) && uses(27, 3) && uses(28, 0))
        let (w, e, url) = ordinary()
        w.hiddenBoundsDisappear = true
        w.hiddenFlagStale = true
        w.autoOnScreen = true
        let result = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        check("owned app goes into Margin without a native full-screen guest", e.shown == textEdit.id && w.shows(n) && w.bounds(window: n) == page &&
              w.assignments.map(\.1) == [100] && w.wins[n]?.fullScreen == false, "\(String(describing: result)) \(w.calls)")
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
        // (Notes closed first by its close button and quit: its launch gone with it; TextEdit's press refused by its
        // unsaved work: taken home, its launch placed back on its Desktop.)
        check("quit releases hidden apps and returns a surviving launch to its desktop", w.hidden.isEmpty && w.assignments.filter { $0.1 == 1 }.map(\.0) == [p] &&
              w.wins[m] == nil && w.wins.values.allSatisfy { $0.pid != p || $0.spaces == [1] } && !w.frozen, "\(w.assignments) \(w.calls)")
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
    for why in ["existing", "keys", "cancelled", "quit"] {
        let (w, e, _) = nativePair()
        switch why {
        case "existing": _ = w.start(safariIdentifier, policy: .regular, windows: 1)
        case "keys": w.held = ["option"]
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
        var waits = 0, shownAtCover = false
        e.coverDrawn = { waits += 1; shownAtCover = w.shows(edit); w.calls.append("coverDrawn") }
        _ = open(e, notes)
        let wait = at(w, "coverDrawn")
        check("a first open while another is shown: its cover waited for on the screen once, before the one shown before was hidden",
              e.shown == notes.id && waits == 1 && wait >= 0 && wait < at(w, "launch com.apple.Notes") && shownAtCover && !w.shows(edit)
              && w.hidden.contains(pid(w, "com.apple.TextEdit")), "\(String(describing: e.shown)) \(waits) \(wait) \(shownAtCover) \(w.calls)")
        _ = open(e, textEdit)
        check("… one opened before shown again: no wait (not a first open)", e.shown == textEdit.id && waits == 1, "\(String(describing: e.shown)) \(waits)")
        hostRun { await e.quitAll() }
    }

    // ---- the first open: launch → window → into Margin's Space (its process placed there) → fitted to the page area
    // by Accessibility → in front ----
    do {
        let (w, e, marker) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let said = watch(e)
        let r = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit"), n = window(w, "com.apple.TextEdit")
        check("host: an app opened and shown, fitted to the page area", r == .shown(textEdit.id, placed: true), "\(String(describing: r))")
        check("host: started with no Dock icon, never showing its own title strip, never ended by automatic termination", w.apps[p]?.policy == .accessory && w.lastArguments == ["-NSMenuEnableMenuBarAgent", "NO", "-NSDisableAutomaticTermination", "YES"], "\(w.lastArguments)")
        check("host: its window an ordinary one in Margin's Space (its process placed there once), at the page area, never full screen, no Space of its own",
              w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.wins[n]?.fullScreen == false && w.wins[n]?.member == false && w.bounds(window: n) == page
              && w.assignments.map(\.1) == [FakeHostWorld.marginSpace] && w.reserves.isEmpty && e.mode(of: textEdit.id) == .window && clean(w) && w.episodes.isEmpty,
              "\(String(describing: w.wins[n])) \(w.assignments) \(w.reserves)")
        check("host: Margin's window its whole width (never a tile)", w.bounds(window: FakeHostWorld.marginWindow) == FakeHostWorld.display)
        check("host: its app in front, Margin's window kept below its window", w.calls.contains("activate \(p) \(n)") && said.above == [n] && e.shownWindow == n, "\(w.calls.suffix(3)) \(said.above)")
        check("host: Margin's window told it isn't in a tile", said.tiled.last == false, "\(said.tiled)")
        check("host: the loading animation for it from the start, done at the end", said.loading == [textEdit.id, nil], "\(said.loading)")
        check("host: opened, then shown", events.count == 2 && { if case .opened = events[0], case .shown = events[1] { return true }; return false }(), "\(events)")
        let m = HostMarker.read(marker)
        check("host: the marker lists the app Margin started, its window and its placement (its Desktop, Margin's Space)", m?.apps.map(\.pid) == [p] && m?.windows.map(\.number) == [n]
              && m?.assignments?.map(\.pid) == [p] && m?.assignments?.first?.destination == FakeHostWorld.marginSpace && m?.assignments?.first?.desktop == FakeHostWorld.desktop
              && m?.marginSpace == FakeHostWorld.marginSpace, "\(String(describing: m))")
        let launches = w.calls.filter { $0.hasPrefix("launch") }.count
        check("host: the same target again: shown, nothing launched twice, never placed again", open(e, textEdit) == .shown(textEdit.id, placed: true) && w.calls.filter { $0.hasPrefix("launch") }.count == launches
              && w.assignments.count == 1)
        check("host: never asked into full screen", !w.calls.contains { $0.hasPrefix("fullScreen") })

        // ---- the page area changes: fitted to it again by Accessibility, nothing else ----
        let page2 = CGRect(x: 272, y: 61, width: 1220, height: 900)
        w.calls = []
        said.loading = []
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        check("host: a new page area: fitted to it again in Margin's Space, no full screen, no new placement, no loading animation",
              ok == true && w.bounds(window: n) == page2 && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.calls.contains { $0.hasPrefix("frame \(n) ") }
              && !w.calls.contains { $0.hasPrefix("fullScreen") } && w.assignments.count == 1 && said.loading.isEmpty && clean(w), "\(w.calls) \(said.loading)")
        let frames = w.calls.filter { $0.hasPrefix("frame") }.count
        check("host: … the same page area again: nothing done", hostRun { await e.pageRectChanged(placed(page2)) } == true && w.calls.filter { $0.hasPrefix("frame") }.count == frames)

        // ---- outside open, promotion ----
        w.openFromOutside(p)
        check("host: an open from outside heard, and the promotion to a Dock app", events.contains(.outsideOpen(textEdit.id)) && events.contains(.promoted(textEdit.id)) && e.hosts[textEdit.id] != nil)
        e.poll()
        check("host: promoted once (the policy's read doesn't say it again)", events.filter { $0 == .promoted(textEdit.id) }.count == 1)

        // ---- close: quit ----
        w.calls = []
        hostRun { await e.close(textEdit.id) }
        check("host: closing the one shown: its app quit", w.calls.contains("terminate \(p)") && w.apps[p] == nil, "\(w.calls)")
        check("host: closed: nothing left, the marker gone, Margin's window kept below nothing", clean(w) && !FileManager.default.fileExists(atPath: marker.path) && e.hosts.isEmpty && e.shown == nil && said.above.last == .some(nil))
        hostRun { await e.quitAll() }
        // (Margin quits: no app started any more, whoever asks: 2026-11-24, a wake's start after the quit.)
        w.calls = []
        let started = hostRun { await e.start(bundleId: "com.apple.TextEdit") }
        check("quit: an app asked to start once Margin quits isn't launched", (started ?? nil) == nil && !w.calls.contains { $0.hasPrefix("launch") }, "\(w.calls)")
    }

    // ---- refused before anything is touched ----
    do {
        let (w, e, _) = world()
        let r = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.desktop) }
        check("host: Margin's window not in a full-screen Space: refused, nothing started", { if case .failed(.margin, _)? = r { return true }; return false }() && w.apps.isEmpty)
    }

    do {
        // ---- the keys an app reads as it starts (margin-core host/keys.rs; Tirth, 2026-11-30: Music in safe mode as ⌘⌥↑
        // was still held): started only once they're let go, its loader told which; given up when another item is
        // picked meanwhile; never waited for an app already running; at most `keysWait` ----
        let (w, e, _) = world()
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
        hostRun { await e.close(textEdit.id) }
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
        hostRun { await e.close(textEdit.id) }
        e.options.keysWait = 2
        w.held = ["shift"]
        launchedAt = nil
        let from = w.clock
        let late = open(e, textEdit)
        check("keys: ⇧ held past keysWait: started all the same after it", late == .shown(textEdit.id, placed: true) && (launchedAt ?? 0) - from >= 2, "\(String(describing: late)) \(String(describing: launchedAt)) \(from)")
        w.held = []
    }
    // ---- a failure at each step falls back, leaving nothing of Margin's ----
    // (A placement the window server refuses: "an unverified transfer is never shown", above.)
    do {
        let (w, e, marker) = world()
        w.fail = ["launch"]
        let r = open(e, textEdit)
        check("host: launch fails: launch failed, nothing left", { if case .failed(.launch, _)? = r { return true }; return false }() && w.apps.isEmpty && clean(w)
              && e.hosts.isEmpty && e.launched.isEmpty && w.assignments.isEmpty, "\(String(describing: r)) \(w.calls)")
        check("host: launch fails: the marker gone, the screen revealed", !FileManager.default.fileExists(atPath: marker.path) && w.freezes == w.reveals && w.current == FakeHostWorld.marginSpace)
    }
    do {
        // Accessibility not answering: its window never verified, so never placed; its launch never asked to quit (a
        // document it can't account for), left where it is.
        let (w, e, marker) = world()
        w.fail = ["ax"]
        let r = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        check("host: ax fails: not placed, nothing hosted, its app left running where it is, never asked to quit",
              { if case .failed(.windowMode, _)? = r { return true }; return false }() && e.hosts.isEmpty && e.shown == nil && w.apps[p] != nil && !w.calls.contains("terminate \(p)")
              && w.assignments.isEmpty && w.spaces(window: window(w, "com.apple.TextEdit")) == [FakeHostWorld.desktop] && clean(w), "\(String(describing: r)) \(w.calls)")
        check("host: ax fails: the marker gone, the screen revealed", !FileManager.default.fileExists(atPath: marker.path) && w.freezes == w.reveals && w.current == FakeHostWorld.marginSpace)
    }
    for response in ["quick", "slow", "cancelled", "timeout", "proxy"] {
        let answered = response == "quick" || response == "slow" || response == "proxy"
        let (w, e, _) = world()
        w.launchWindows = 0
        let proxy = response == "proxy"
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
        check("host: a first-run question is never answered, reopened or quit (\(response))",
              w.apps[owner] != nil && !w.calls.contains("reopen \(owner)") && !w.calls.contains("terminate \(owner)")
              && !w.calls.contains("close \(prompt)") && w.calls.contains("frontmost \(owner)"),
              "\(String(describing: result)) \(w.calls) \(w.assignments)")
        if answered {
            let n = window(w, "com.apple.TextEdit")
            check("host: main window after a first-run question fills the page", result == .shown(textEdit.id, placed: true)
                  && w.bounds(window: n) == page && w.shows(n), "\(String(describing: result)) \(w.calls) \(w.assignments)")
            hostRun { await e.close(textEdit.id) }
        } else {
            let cancelled = response == "cancelled"
            let abandoned: Bool = { if case .failed(.superseded, _)? = result { return true }; return false }()
            check("host: waiting on a launch question stops with the selection or its bound (\(response))",
                  abandoned == cancelled && (cancelled ? w.clock < 4.5 : w.clock >= e.options.startupQuestionWait && w.clock < 63))
            // (Left where its app put it: no window of a question is moved into Margin's Space on this route.)
            check("host: an unanswered launch question remains intact (\(response))", e.launched.isEmpty && e.hosts.isEmpty && w.assignments.isEmpty
                  && w.bounds(window: prompt) == CGRect(x: 0, y: 90, width: 400, height: 240) && w.spaces(window: prompt) == [FakeHostWorld.desktop]
                  && !w.calls.contains { $0.hasPrefix("frame \(prompt) ") || $0.hasPrefix("move \(prompt) ") }, "\(String(describing: result)) \(w.calls)")
        }
    }
    for kind in ["one", "unrelated", "multiple", "cancelled"] {
        let (w, e) = kind == "one" ? groupedWorld(dock: true) : { let (w, e, _) = world(); return (w, e) }()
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
            // (Its successor isn't Margin's launch: its one window lent as Open in Margin lends one, a tile of its own in
            // the single Space; its process never assigned: decisions/2026-12-18-route27-windows.md.)
            check("host: a dashboard's new main is borrowed on the first selection: a member of the single Space, its process never assigned",
                  result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.pid == next && e.hosts[textEdit.id]?.launchedByMargin == false
                  && e.hosts[textEdit.id]?.direct != nil && e.launched.isEmpty && w.assignments.isEmpty, "\(String(describing: result)) \(w.calls)")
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
        // (Waited on `relaunchWait` to start itself again first: an update's relaunch, Discord's.)
        check("host: an app that exits before its first window leaves no stale launch or recovery marker",
              { if case .failed(.window, _)? = result { return true }; return false }()
              && w.clock < 1.5 + e.options.relaunchWait && e.launched.isEmpty && !FileManager.default.fileExists(atPath: marker.path),
              "\(String(describing: result)) \(w.clock) \(w.calls)")
    }
    do {
        let (w, e, _) = world()
        w.launchWindows = 0
        let r = open(e, textEdit)
        check("host: no window: failed, the app quit again", { if case .failed(.window, _)? = r { return true }; return false }() && w.apps.isEmpty)
    }

    // ---- switching between opened apps: instant, the one shown before hidden, never placed again ----
    do {
        let (w, e, marker) = world()
        let said = watch(e)
        _ = open(e, textEdit)
        let a = pid(w, "com.apple.TextEdit"), aw = window(w, "com.apple.TextEdit")
        w.calls = []
        said.loading = []
        let r = open(e, notes)
        let b = pid(w, "com.apple.Notes"), bw = window(w, "com.apple.Notes")
        check("host: a second app shown, in Margin's Space at the page area", r == .shown(notes.id, placed: true) && e.shown == notes.id && w.bounds(window: bw) == page && w.shows(bw)
              && w.spaces(window: bw) == [FakeHostWorld.marginSpace])
        check("host: the first parked before it opened (the loading animation seen): its app hidden, its window left in Margin's Space as it is",
              w.hidden == [a] && !w.shows(aw) && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.bounds(window: aw) == page && e.hosts[textEdit.id]?.phase == .parked
              && HostMarker.read(marker)?.assignments?.first { $0.pid == a }?.hidden == true, "\(w.hidden) \(w.calls)")
        check("host: … the loading animation for the second", said.loading == [notes.id, nil], "\(said.loading)")
        check("host: … nothing left (Mission Control Margin's Space only)", clean(w), "\(w.tiles)")
        // the fast path
        w.calls = []
        said.loading = []
        let freezes = w.freezes, assigned = w.assignments.count
        let t0 = w.clock
        let back = hostRun { await e.show(textEdit.id) }
        let took = w.clock - t0
        check("host: switched back: the first shown at the page area; the second's app hidden", back == .shown(textEdit.id, placed: true) && w.shows(aw) && !w.shows(bw)
              && w.hidden == [b] && w.bounds(window: aw) == page && e.hosts[notes.id]?.phase == .parked, "\(String(describing: back)) \(w.hidden)")
        check("host: the switch: well under 100 ms (\(Int(took * 1000)) ms on the stand-in's clock), no freeze, no placement, no frame set, no loading animation",
              took < 0.1 && w.freezes == freezes && w.assignments.count == assigned && !w.calls.contains { $0.hasPrefix("frame") || $0.hasPrefix("fullScreen") } && said.loading.isEmpty, "\(took) \(w.calls)")
        // (Its app brought in front alongside, never waited for: Tirth, 2026-12-06, decisions/2026-12-06-switch-front-alongside.md.)
        check("host: its app brought in front", w.calls.contains("activate \(a) \(aw)"), "\(w.calls)")
        var times: [Double] = []
        for i in 0..<6 {
            let t = w.clock
            _ = hostRun { await e.show(i % 2 == 0 ? notes.id : textEdit.id) }
            times.append(w.clock - t)
        }
        check("host: six switches more, each well under 100 ms, Mission Control Margin's Space only throughout", times.allSatisfy { $0 < 0.1 } && clean(w) && w.shows(aw) && !w.shows(bw), "\(times)")

        // ---- quit: every app Margin started shown again and quit ----
        w.calls = []
        hostRun { await e.quitAll() }
        check("host: quit: both apps quit, none left hidden, nothing left", w.apps.isEmpty && w.hidden.isEmpty && w.calls.contains("terminate \(a)") && w.calls.contains("terminate \(b)")
              && clean(w) && !e.hasHosts && w.freezes == w.reveals, "\(w.calls)")
    }
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let aw = window(w, "com.apple.TextEdit")
        w.fail = ["AXHidden"]
        let r = open(e, notes)
        check("host: the first can't be parked (its hide refused): the second isn't started, the first still shown", { if case .failed(.park, _)? = r { return true }; return false }()
              && e.shown == textEdit.id && w.shows(aw) && w.running(bundleId: "com.apple.Notes").isEmpty && clean(w), "\(String(describing: r))")
        w.fail = []
        _ = open(e, notes)
        let bw = window(w, "com.apple.Notes")
        w.fail = ["AXHidden"]
        let s = hostRun { await e.show(textEdit.id) }
        w.fail = []
        check("host: a switch whose shown one can't be parked: failed, that one still shown alone, the other still hidden",
              { if case .failed(.park, _)? = s { return true }; return false }() && e.shown == notes.id && w.shows(bw) && !w.shows(aw) && clean(w), "\(String(describing: s)) \(w.hidden)")
    }
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let aw = window(w, "com.apple.TextEdit")
        w.fail = ["assignNoOp"] // (the second's process placement sent, its window never in Margin's Space)
        let r = open(e, notes)
        w.fail = []
        check("host: the second's window doesn't come into Margin's Space: failed, never hosted", { if case .failed = r { return true }; return false }() && e.hosts[notes.id] == nil
              && !w.running(bundleId: "com.apple.Notes").contains { w.apps[$0.pid]?.windows.contains { w.shows($0) } == true }, "\(String(describing: r))")
        check("host: … and the first, parked meanwhile, shown again", e.shown == textEdit.id && w.shows(aw) && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && clean(w), "\(String(describing: e.shown))")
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
        check("host: an app that doesn't quit (asking about its work): said, left running", w.apps[p] != nil
              && events.contains { if case .failed(_, .quit, _) = $0 { return true }; return false } && clean(w))
    }
    // An app that didn't quit when its row's close asked, nothing asked (Margin's again), opened again: asked to quit once
    // more behind the loader and started anew, never reused while it may yet carry out that quit (Music, the real Mac
    // 2026-12-18 15:04: reused, it quit 17 s after the first ask and left Margin's page area). Still running: reused, and
    // opened again if it then quits while shown.
    for quitsOnSecondAsk in [true, false] {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let p = pid(w, "com.apple.TextEdit")
        w.apps[p]?.refusesQuit = true
        w.keepsWindows.insert("com.apple.TextEdit")
        hostRun { await e.close(textEdit.id) }
        hostRun { await w.sleep(6) }
        e.poll()
        w.apps[p]?.refusesQuit = !quitsOnSecondAsk
        w.calls = []
        let r = open(e, textEdit)
        let now = w.running(bundleId: "com.apple.TextEdit").map(\.pid)
        if quitsOnSecondAsk {
            check("an app that ignored its quit is asked again before an open and started anew",
                  r == .shown(textEdit.id, placed: true) && w.apps[p] == nil && now.count == 1 && now.first != p &&
                  w.calls.first == "terminate \(p)" && w.calls.contains("launch com.apple.TextEdit"), "\(String(describing: r)) \(w.calls)")
        } else {
            check("an app still ignoring its quit is reused after its second ask",
                  r == .shown(textEdit.id, placed: true) && w.apps[p] != nil && now == [p] &&
                  w.calls.first == "terminate \(p)" && !w.calls.contains("launch com.apple.TextEdit"), "\(String(describing: r)) \(w.calls)")
            w.front = p
            w.calls = []
            w.quitNow(p) // (the quit asked carried out late)
            hostRun { await e.relaunchesOver() }
            hostRun { await w.sleep(3) }
            let next = w.running(bundleId: "com.apple.TextEdit").map(\.pid)
            check("… and opened again when it carries out that quit while shown",
                  e.shown == textEdit.id && next.count == 1 && next.first != p && w.calls.contains("launch com.apple.TextEdit") &&
                  e.hosts[textEdit.id]?.pid == next.first, "\(String(describing: e.shown)) \(w.calls)")
        }
        hostRun { await e.quitAll() }
    }

    // ---- a row's close (fix/instant-close; Tirth, 2026-11-30: "close tabs immediately, stop showing whatever we're
    // showing ... the rest can happen in the background"): out of sight at once (Margin's window over it, its hole
    // closed), the next item shown at once, nothing of its window seen after; its frame given back and its close button
    // pressed where it is, in Margin's Space behind the next item (its launch let go only after), then its app asked to
    // quit; a reopen meanwhile waits for its exit; Margin's quit meanwhile waits too ----
    func closingWorld() -> (FakeHostWorld, HostEngine, Said, Int, Int, pid_t) {
        let (w, e, _) = world()
        w.byRaise = true
        let said = watch(e)
        _ = open(e, notes)
        _ = open(e, textEdit) // (TextEdit shown, Notes parked)
        return (w, e, said, window(w, "com.apple.TextEdit"), window(w, "com.apple.Notes"), pid(w, "com.apple.TextEdit"))
    }
    do {
        let (w, e, said, tw, nw, tp) = closingWorld()
        w.apps[tp]?.refusesQuit = true // (its quit refused: its exit watched; and its press slow: Music's window closed 0.4 s after it)
        var pressedAt: Double?
        var pressedIn: [UInt64]?
        w.onClose = { n in if n == tw, pressedAt == nil { pressedAt = w.clock; pressedIn = w.spaces(window: tw) } }
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        // What's seen of its window from the close on: through Margin's page area (its hole over it, or over a window
        // it's in front of). Read at every step of the clock and at each answer.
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
            hidden = !e.isHosted(textEdit.id)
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
        w.onClose = nil
        let calls = Array(w.calls.dropFirst(before)), doneAt = w.clock
        let saidNow = Array(said.above.dropFirst(saidBefore))
        let frameIndex = calls.firstIndex(of: "frame \(tw) 100,100 800×600") ?? -1
        let pressIndex = calls.firstIndex(of: "close \(tw)") ?? -1, quitIndex = calls.firstIndex(of: "terminate \(tp)") ?? -1
        check("row's close: out of sight at once (its hole closed before any step of its close), out of the hosts, said closed, its app finishing from then",
              hiddenAt == t0 && hidden && saidNow.first == .some(nil) && events.first == .closed(textEdit.id) && exiting == [tp], "\(hiddenAt - t0) \(saidNow) \(events) \(exiting) \(calls)")
        check("row's close: the next item shown at once (its window in the hole \(Int((shownAt - t0) * 1000)) ms after the close), before its close button's press is over (\(Int((doneAt - t0) * 1000)) ms) and before its app is asked to quit",
              e.shown == notes.id && saidNow.last == .some(nw) && shownAt - t0 < 0.15 && w.shows(nw) && doneAt - t0 >= 0.4 && quitIndex >= showEnd && pressIndex >= 0,
              "\(shownAt - t0) \(doneAt - t0) press \(pressIndex) quit \(quitIndex) show end \(showEnd) \(calls)")
        check("row's close: nothing of its window seen after the close, and no freeze of its over the next item's show", seen.isEmpty && freezesAtShow == freezes, "\(seen) \(w.freezes - freezes)")
        check("row's close: … its frame given back and its close button pressed where it was, in Margin's Space (never on its Desktop first), closed before its app was asked to quit once; never revealed, the screen never frozen by it",
              w.wins[tw] == nil && pressedIn == [FakeHostWorld.marginSpace] && frameIndex >= 0 && frameIndex < pressIndex && pressIndex < quitIndex
              && calls.filter { $0 == "close \(tw)" }.count == 1 && calls.filter { $0 == "terminate \(tp)" }.count == 1
              && e.revealedWindows.isEmpty && w.freezes == freezes && !w.frozen && !e.closingInBackground && clean(w),
              "\(String(describing: pressedIn)) \(w.freezes - freezes) \(calls)")
        check("row's close: … its launch let go once its close is over (its app, still running, placed back on its Desktop), none of its windows hidden",
              w.assignments.last.map { $0 == (tp, FakeHostWorld.desktop) } == true && !w.hidden.contains(tp) && e.exitingPids == [tp], "\(w.assignments) \(w.hidden)")
        w.apps[tp]?.refusesQuit = false
        hostRun { await e.quitAll() }
    }
    // (A parked one closed by its row while another is shown: its app shown again to be given back, its window would come
    // in front of the one shown, so its close stays under the freeze; still nothing waits for it.)
    do {
        let (w, e, _, tw, nw, _) = closingWorld()
        let np = pid(w, "com.apple.Notes")
        let freezes = w.freezes, t0 = w.clock
        var answered = 0.0
        hostRun { await e.closeOutOfSight(notes.id); answered = w.clock }
        hostRun { await e.closesOver() }
        check("row's close of a parked one: answered at once, its close under the freeze, the one shown still shown",
              answered == t0 && w.freezes > freezes && !w.frozen && w.apps[np] == nil && e.shown == textEdit.id && w.shows(tw) && w.wins[nw] == nil && clean(w), "\(answered - t0) \(w.freezes - freezes)")
        hostRun { await e.quitAll() }
    }
    // A reopen of its app while its exit goes on: that exit waited for; the dying instance never hosted, a new one started.
    do {
        let (w, e, _, tw, _, tp) = closingWorld()
        w.quitsAfter["com.apple.TextEdit"] = 1.0 // (its quit, once asked, takes a second)
        var r: HostResult?
        let t0 = w.clock
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            r = await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
        }
        let np = pid(w, "com.apple.TextEdit")
        check("row's close, reopened meanwhile: its exit waited for, a new instance started and shown, the dying one never hosted",
              r == .shown(textEdit.id, placed: true) && np != tp && np != 0 && w.apps[tp] == nil && window(w, "com.apple.TextEdit") != tw && e.shown == textEdit.id
              && w.clock - t0 >= 1 && !e.closingInBackground && e.exitingPids.isEmpty && clean(w), "\(String(describing: r)) \(tp) \(np) \(w.clock - t0)")
        hostRun { await e.quitAll() }
    }
    // (One that doesn't quit, reopened meanwhile: taken back at its cap and reused, its window hosted again.)
    do {
        let (w, e, _, tw, _, tp) = closingWorld()
        w.apps[tp]?.refusesQuit = true
        w.keepsWindows.insert("com.apple.TextEdit") // (never pressed: its quit is what it refuses; a window held open by its press is revealed instead)
        var r: HostResult?
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            r = await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
        }
        check("row's close, reopened meanwhile, its app never quitting: taken back at its cap and hosted again, not started twice",
              r == .shown(textEdit.id, placed: true) && pid(w, "com.apple.TextEdit") == tp && w.running(bundleId: "com.apple.TextEdit").count == 1 && e.shown == textEdit.id
              && w.shows(tw) && w.bounds(window: tw) == page && !e.closingInBackground && e.exitingPids.isEmpty, "\(String(describing: r))")
        w.apps[tp]?.refusesQuit = false
        hostRun { await e.quitAll() }
    }
    // Margin's quit while a row's close goes on: waited for, then every other host given back.
    do {
        let (w, e, _, tw, nw, tp) = closingWorld()
        w.apps[tp]?.refusesQuit = true // (pressed: its save prompt, its window stays)
        let np = pid(w, "com.apple.Notes")
        let before = w.calls.count
        hostRun {
            await e.closeOutOfSight(textEdit.id)
            await e.quitAll()
        }
        let calls = Array(w.calls.dropFirst(before))
        check("Margin's quit during a row's close in the background: that close over first (its window still open after its press: revealed in Margin's Space and left to the person, pressed once, its app never asked to quit), every other host given back, nothing left",
              !e.closingInBackground && e.revealedWindows[tw]?.closing == false && calls.filter { $0 == "close \(tw)" }.count == 1 && !calls.contains("terminate \(tp)")
              && w.apps[tp] != nil && w.wins[tw] != nil && w.wins[nw] == nil && w.apps[np] == nil && e.hosts.isEmpty && clean(w)
              && (calls.firstIndex(of: "activate \(tp) \(tw)") ?? Int.max) < (calls.firstIndex(of: "close \(nw)") ?? -1),
              "\(String(describing: e.revealedWindows[tw])) \(calls)")
        check("Margin's quit during a row's close: … its launch let go as Margin quits: its window, still open, on its Desktop",
              w.spaces(window: tw) == [FakeHostWorld.desktop] && w.assignments.last { $0.0 == tp }?.1 == FakeHostWorld.desktop && !w.hidden.contains(tp),
              "\(String(describing: w.spaces(window: tw))) \(w.assignments)")
        w.apps[tp]?.refusesQuit = false
    }

    // ---- a row closed while its app is asking something (Books' sheet, 2026-11-18; the rule of 2026-12-01, both OSes:
    // never a hidden app left running with a question up): its window revealed where it is in Margin's Space (its launch
    // kept there: never let go before its question is answered), in front of Margin's window with its app's keys, no
    // longer a host, never parked or moved by the next switch; pressed once its question is answered (closed: its app
    // asked to quit), or left to the person (cancelled, or still asking at `quit`): its app never asked to quit then, by
    // the close or by Margin's quit ----
    // (TextEdit shown, a sheet of its own up in Margin's Space; Margin's window told what it lets in front: `others`.)
    final class Lets { var others: [Int?] = [] }
    func askingWorld() -> (FakeHostWorld, HostEngine, FakeObservation, pid_t, Int, Int, Lets) {
        let w = FakeHostWorld()
        w.autoOnScreen = true
        w.byRaise = true
        let ax = FakeObservation(w)
        let e = HostEngine(system: w, marker: nil, pid: 1, observation: ax)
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
    // Where a revealed window is: in Margin's Space, at the page area it was shown at (never given back, moved or taken
    // to its Desktop), its launch still placed there.
    func inPlace(_ w: FakeHostWorld, _ aw: Int, _ p: pid_t) -> Bool {
        w.spaces(window: aw) == [FakeHostWorld.marginSpace] && w.bounds(window: aw) == page && !w.assignments.contains { $0.0 == p && $0.1 == FakeHostWorld.desktop }
    }
    // Cancelled: its press brings its save prompt and its window stays; left to the person, never parked by the
    // switches after it, Margin's quit leaving its app alone (its launch let go then: its window onto its Desktop).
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
        check("host: a row closed while its app shows a sheet: its window revealed at once where it is in Margin's Space (Margin's window lets it in front, its app the front one, its window raised), no longer a host, said closed; nothing pressed, quit, framed or moved",
              asking == .dialog && answeredAt - t0 < 0.05 && e.revealedWindows[aw]?.closing == true && !e.isHosted(textEdit.id) && lets.others.last == .some(aw) && w.front == p
              && calls.contains("frontmost \(p)") && calls.contains("activate \(p) \(aw)") && events == [.closed(textEdit.id)]
              && !calls.contains { $0.hasPrefix("terminate") || $0.hasPrefix("close ") || $0.hasPrefix("fullScreen") || $0.hasPrefix("frame \(aw) ") } && inPlace(w, aw, p),
              "\(String(describing: asking)) \(answeredAt - t0) \(lets.others) \(events) \(w.assignments) \(calls)")
        let r = open(e, notes)
        let nw = window(w, "com.apple.Notes")
        check("host: … the next item shown under it, never held by it; the revealed window never parked or moved by that show, raised again over it with its app's keys, Margin's window still letting it in front",
              r == .shown(notes.id, placed: true) && e.shown == notes.id && inPlace(w, aw, p) && !w.hidden.contains(p)
              && w.inFront(aw, of: nw) == true && w.front == p && lets.others.last == .some(aw) && !w.calls.dropFirst(before).contains { $0.hasPrefix("frame \(aw) ") || $0.hasPrefix("close ") },
              "\(String(describing: r)) \(String(describing: w.spaces(window: aw))) \(lets.others) \(w.raised) \(String(describing: w.front))")
        answered(w, e, ax, p, sheet: n)
        hostRun { await e.closesOver() }
        let pressed = w.calls.dropFirst(before).filter { $0 == "close \(aw)" }.count
        check("host: … its sheet cancelled: pressed once, its save prompt keeps it open: left to the person (its app not asked to quit), still in front where it was, nothing hides it",
              pressed == 1 && e.revealedWindows[aw]?.closing == false && w.apps[p] != nil && !w.calls.dropFirst(before).contains("terminate \(p)") && e.exitingPids.isEmpty
              && inPlace(w, aw, p) && !w.hidden.contains(p) && !e.closingInBackground, "\(pressed) \(w.assignments) \(w.calls.dropFirst(before))")
        _ = open(e, HostTarget.app("com.apple.calculator"))
        _ = hostRun { await e.show(notes.id) }
        e.poll()
        hostRun { await w.sleep(2) }
        e.poll()
        check("host: … switches after it: never parked, moved or taken by an open, still in front of what's shown, Margin's window still letting it in front",
              inPlace(w, aw, p) && !w.hidden.contains(p) && e.revealedWindows[aw] != nil && !w.calls.dropFirst(before).contains { $0.hasPrefix("frame \(aw) ") }
              && w.inFront(aw, of: nw) == true && lets.others.last == .some(aw) && e.shown == notes.id, "\(w.raised) \(lets.others)")
        let quitFrom = w.calls.count
        hostRun { await e.quitAll() }
        check("host: … Margin's quit: its app left alone, never asked to quit or pressed again; its launch let go, its window (still open) on its Desktop",
              w.apps[p] != nil && w.wins[aw] != nil && w.spaces(window: aw) == [FakeHostWorld.desktop]
              && !w.calls.dropFirst(quitFrom).contains { $0 == "terminate \(p)" || $0 == "close \(aw)" || $0.hasPrefix("frame \(aw) ") }, "\(w.calls.dropFirst(quitFrom))")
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
        check("host: a revealed window still asking at the quit's wait: left to the person where it is, never pressed, its app not asked to quit",
              e.revealedWindows[aw]?.closing == false && !w.calls.dropFirst(before).contains { $0 == "close \(aw)" || $0 == "terminate \(p)" } && w.clock >= 6 && inPlace(w, aw, p),
              "\(w.calls.dropFirst(before))")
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
    // Left, then closed by the person: forgotten, its row's close finished (its app asked to quit once); its app still
    // running (something else unsaved), its launch let go: none of its windows comes into Margin's Space again.
    do {
        let (w, e, ax, p, aw, n, _) = askingWorld()
        w.apps[p]?.refusesQuit = true
        hostRun { await e.closeOutOfSight(textEdit.id) }
        answered(w, e, ax, p, sheet: n)
        hostRun { await e.closesOver() }
        let left = e.revealedWindows[aw]?.closing == false && inPlace(w, aw, p)
        let quitFrom = w.calls.count
        w.closeWindow(aw) // (the person answers its prompt: Don't Save)
        e.poll()
        hostRun { await w.sleep(0.5) }
        check("host: a left window closed by the person: forgotten, its app asked to quit once; still running, its launch let go (placed back on its Desktop)",
              left && e.revealedWindows.isEmpty && w.calls.dropFirst(quitFrom).filter { $0 == "terminate \(p)" }.count == 1 && w.apps[p] != nil
              && w.assignments.last { $0.0 == p }?.1 == FakeHostWorld.desktop, "\(left) \(w.assignments) \(w.calls.dropFirst(quitFrom))")
        w.apps[p]?.refusesQuit = false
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
              && w.spaces(window: aw) == [FakeHostWorld.marginSpace] && !w.assignments.contains { $0.0 == p && $0.1 == FakeHostWorld.desktop }
              && !calls.contains("terminate \(p)") && e.exitingPids.isEmpty && w.apps[p] != nil && w.front == p && !e.closingInBackground,
              "\(hiddenFirst) \(e.exitingPids) \(String(describing: w.front)) \(presses) \(revealedAt) \(lets.others) \(String(describing: w.spaces(window: aw))) \(w.assignments) \(calls)")
        _ = open(e, notes)
        hostRun { await e.quitAll() }
        check("host: … Margin's quit while it's up: its app not asked to quit, its window (still open) on its Desktop as its launch is let go",
              w.apps[p] != nil && w.wins[aw] != nil && w.spaces(window: aw) == [FakeHostWorld.desktop] && !w.calls.dropFirst(before).contains("terminate \(p)"), "\(w.calls.dropFirst(before))")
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
    // (c) its sheet already up as its row closes: revealed at once, never pressed, framed or moved; the next item shown,
    // the revealed window raised over it again; left unanswered at `quit`, then Don't Save: its window gone, its row's
    // close finished (its app asked to quit).
    do {
        let w = FakeHostWorld()
        w.autoOnScreen = true
        w.byRaise = true
        let ax = FakeObservation(w)
        let e = HostEngine(system: w, marker: nil, pid: 1, observation: ax)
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
        check("host: (c) a row closed with its sheet up as macOS 27 draws it (the model: no dialog): revealed at once where it is, its app the front one, Margin's window letting it in front; never pressed, framed, moved or asked to quit",
              kind != .dialog && e.revealedWindows[aw]?.closing == true && !e.isHosted(textEdit.id) && lets.others.last == .some(aw) && w.front == p && inPlace(w, aw, p)
              && !calls.contains { $0.hasPrefix("close ") || $0.hasPrefix("fullScreen") || $0.hasPrefix("terminate") || $0.hasPrefix("frame \(aw) ") },
              "\(String(describing: kind)) \(String(describing: e.revealedWindows[aw])) \(lets.others) \(calls)")
        let r = open(e, notes)
        let nw = window(w, "com.apple.Notes")
        e.poll()
        hostRun { await w.sleep(0.5) }
        check("host: (c) … the next item shown; the revealed window in front of it again with its app's keys, where it was",
              r == .shown(notes.id, placed: true) && w.inFront(aw, of: nw) == true && inPlace(w, aw, p) && w.front == p && lets.others.last == .some(aw),
              "\(w.raised) \(w.calls.dropFirst(before))")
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
              && !w.assignments.contains { $0.0 == p && $0.1 == FakeHostWorld.desktop } && calls.filter { $0 == "close \(aw)" }.count == 1 && !calls.contains("terminate \(p)"),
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
        check("host: the page area moved: the shown one fitted to it at once; the parked one left as it is", w.bounds(window: bw) == page2 && w.bounds(window: aw) == page
              && !w.calls.contains { $0.hasPrefix("frame \(aw) ") } && !w.shows(aw), "\(w.calls)")
        w.calls = []
        let r = hostRun { await e.show(textEdit.id) }
        check("host: the parked one shown: fitted then, at the new page area; the other hidden", r == .shown(textEdit.id, placed: true) && w.bounds(window: aw) == page2
              && w.calls.contains { $0.hasPrefix("frame \(aw) ") } && w.shows(aw) && !w.shows(bw) && clean(w), "\(w.calls)")
        w.calls = []
        let t0 = w.clock
        _ = hostRun { await e.show(notes.id) }
        check("host: … and the switches after it instant again, nothing fitted", w.clock - t0 < 0.1 && !w.calls.contains { $0.hasPrefix("frame") } && w.bounds(window: bw) == page2 && w.shows(bw), "\(w.calls)")
        hostRun { await e.quitAll() }
        check("host: … quit: nothing left", w.apps.isEmpty && clean(w) && w.hidden.isEmpty)
    }

    // ---- quit by the person, a window closed ----
    do {
        let (w, e, marker) = world()
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, textEdit)
        w.quitNow(pid(w, "com.apple.TextEdit"))
        let quitAt = w.clock
        hostRun { await e.relaunchesOver() } // (waited on to start itself again first: it doesn't)
        check("host: the app quit by the person: said once it hasn't started again, forgotten, the marker gone",
              events.contains(.quitByUser(textEdit.id)) && e.hosts.isEmpty && e.shown == nil && !FileManager.default.fileExists(atPath: marker.path) &&
              w.clock - quitAt >= e.options.relaunchWait, "\(events) \(w.clock - quitAt)")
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

    // ---- an app that starts itself again (an update's relaunch) ----
    // At its first open: Margin's launch exits before any window, and a new process of the app starts (Discord updating
    // at its launch, the real Mac 2026-12-18 11:11:02: "exited before opening a window", its new process 4.2 s later, its
    // window on the Desktop, the Desktop made current). Its new process is Margin's launch, its window taken in, Margin's
    // Space current again; its row's close quits it.
    for desktopShown in [false, true] {
        let (w, e) = groupedWorld(dock: true)
        w.launchWindows = 0
        var next: pid_t = 0
        w.onLaunch = { p in
            w.onClock = {
                if w.clock >= 0.25, w.apps[p] != nil { w.quitNow(p) }
                guard w.clock >= 4.5 else { return }
                w.onClock = nil
                next = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
                if desktopShown { w.current = FakeHostWorld.desktop } // (the Dock's switch to its window)
            }
        }
        let result = open(e, textEdit)
        w.onLaunch = nil
        w.onClock = nil
        let host = e.hosts[textEdit.id]
        check("an app that starts itself again at its first open (\(desktopShown ? "its Desktop made current" : "out of sight")): its new process Margin's launch, its window taken in",
              next != 0 && result == .shown(textEdit.id, placed: true) && host?.pid == next && host?.launchedByMargin == true &&
              host?.direct != nil && e.launched[next] != nil && w.current == FakeHostWorld.marginSpace &&
              !w.calls.contains("terminate \(next)"), "\(String(describing: result)) next \(next) current \(w.current) \(w.calls.suffix(14))")
        hostRun { await e.close(textEdit.id) }
        check("… and its row's close quits it (\(desktopShown))", w.apps[next] == nil || w.calls.contains("terminate \(next)") || w.calls.contains("quit \(next)"),
              "\(w.calls.suffix(10))")
        hostRun { await e.quitAll() }
    }
    // A launch surface (a splash: its first window can't be resized) shown at its first open, then its
    // document made and the splash closed (Discord's updater, the real Mac 2026-12-18 11:41:40-45: its row closed as the
    // splash went): its item opened again, the document taken in. With no other window (a fixed-size app's window the
    // person closed): its item closed, nothing opened again.
    for other in [true, false] {
        let (w, e) = groupedWorld(dock: true)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let bundle = "com.apple.TextEdit"
        w.fixedSize[bundle] = CGSize(width: 300, height: 350) // (it says it can go full screen: Discord's does)
        let first = open(e, textEdit)
        let p = pid(w, bundle), splash = window(w, bundle)
        let surface = e.hosts[textEdit.id]?.launchSurface == true
        w.fixedSize[bundle] = nil
        var doc = 0
        if other {
            doc = w.nextWindow
            w.nextWindow += 1
            w.wins[doc] = FakeHostWorld.Win(pid: p, spaces: [FakeHostWorld.desktop])
            w.apps[p]?.windows.append(doc)
        }
        w.wins[splash] = nil // (closed by its app)
        w.apps[p]?.windows.removeAll { $0 == splash }
        let until = Date().addingTimeInterval(5)
        repeat {
            e.poll()
            w.clock += 0.5
            _ = hostRun { await e.activateShown(at: nil); return true }
        } while (other ? e.hosts[textEdit.id]?.window != doc : !events.contains(.windowClosed(textEdit.id))) && Date() < until
        hostRun { await e.relaunchesOver() }
        if other {
            check("a launch surface's document taken in once the surface goes: its item opened again, never closed",
                  surface && first == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.window == doc &&
                  e.hosts[textEdit.id]?.direct != nil && e.shown == textEdit.id && !events.contains(.windowClosed(textEdit.id)),
                  "surface \(surface) \(String(describing: first)) window \(e.hosts[textEdit.id]?.window ?? 0) doc \(doc) \(events) \(w.calls.suffix(14))")
        } else {
            check("a fixed-size app's only window closed: its item closed, nothing opened again",
                  surface && events.contains(.windowClosed(textEdit.id)) && e.hosts[textEdit.id] == nil &&
                  !w.calls.contains("reopen \(p)"), "\(events) \(w.calls.suffix(12))")
        }
        hostRun { await e.quitAll() }
    }
    // Hosted, it quits by itself and starts again (an update's "restart"): the one shown taken in again, its row never
    // told it quit; one parked: its row told (its next show opens it), its new process Margin's launch; its row shown or
    // closed meanwhile: the wait taken over (shown when it's there), or dropped and the new process asked to quit.
    for how in ["shown", "parked", "shown meanwhile", "closed meanwhile", "the person's"] {
        let (w, e) = groupedWorld(dock: true)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        if how == "the person's" {
            w.start("com.apple.TextEdit", policy: .regular, windows: 1)
            _ = hostRun { await e.open(app: textEdit, in: placed(page), marginWindow: FakeHostWorld.marginWindow,
                                       marginSpace: FakeHostWorld.marginSpace, takeOutside: true) }
        } else {
            _ = open(e, textEdit)
        }
        if how != "shown" && how != "the person's" { _ = open(e, notes) }
        let old = pid(w, "com.apple.TextEdit")
        let ours = how != "the person's"
        check("relaunch setup (\(how))", e.hosts[textEdit.id]?.direct != nil && e.hosts[textEdit.id]?.launchedByMargin == ours)
        var next: pid_t = 0
        let at = w.clock + 3
        w.onClock = {
            guard w.clock >= at else { return }
            w.onClock = nil
            next = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        }
        w.quitNow(old)
        var result: HostResult?
        switch how {
        case "shown meanwhile": result = hostRun { await e.show(textEdit.id) }
        case "closed meanwhile": hostRun { await e.close(textEdit.id) }
        default: break
        }
        hostRun { await e.relaunchesOver() }
        if how == "closed meanwhile" {
            // (Its successor's start heard in the background: turned until it's asked to quit.)
            let until = Date().addingTimeInterval(5)
            repeat { hostRun { await w.sleep(0.1) } } while (next == 0 || (w.apps[next] != nil && !w.calls.contains("terminate \(next)"))) && Date() < until
        }
        w.onClock = nil
        let host = e.hosts[textEdit.id]
        let told = events.contains(.quitByUser(textEdit.id))
        switch how {
        case "shown", "shown meanwhile", "the person's":
            check("a hosted app that starts itself again (\(how)): taken in again, shown, its row never told it quit",
                  next != 0 && !told && host?.pid == next && host?.launchedByMargin == ours && host?.direct != nil &&
                  e.shown == textEdit.id && (how != "shown meanwhile" || result == .shown(textEdit.id, placed: true)) &&
                  (ours ? e.launched[next] != nil : e.launched[next] == nil),
                  "next \(next) told \(told) \(String(describing: result)) \(events) \(w.calls.suffix(12))")
        case "parked":
            check("a parked hosted app that starts itself again: its row told, its new process Margin's launch",
                  next != 0 && told && host == nil && e.launched[next] != nil && e.shown == notes.id, "\(events) \(w.calls.suffix(12))")
            let again = open(e, textEdit)
            check("… taken in as Margin's at its row's next show, no card", again == .shown(textEdit.id, placed: true) &&
                  e.hosts[textEdit.id]?.pid == next && e.hosts[textEdit.id]?.launchedByMargin == true, "\(String(describing: again)) \(w.calls.suffix(12))")
        default:
            check("a hosted app's row closed while it starts itself again: nothing reopened, its new process asked to quit",
                  next != 0 && host == nil && e.shown == notes.id && (w.apps[next] == nil || w.calls.contains("terminate \(next)")),
                  "next \(next) \(events) \(w.calls.suffix(12))")
        }
        hostRun { await e.quitAll() }
    }

    // ---- the crash marker, read at the next launch: one shown and one parked (hidden) ----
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
        check("recovery: each window given back its own frame before its app is quit, the parked one's app no longer hidden",
              at(w, "frame \(aw) 100,100 800×600") >= 0 && at(w, "frame \(aw) 100,100 800×600") < at(w, "terminate \(a)") && at(w, "frame \(bw) 100,100 800×600") >= 0
              && at(w, "frame \(bw) 100,100 800×600") < at(w, "terminate \(b)") && w.frameAtQuit["com.apple.TextEdit"] == FakeHostWorld.defaultFrame
              && w.frameAtQuit["com.apple.Notes"] == FakeHostWorld.defaultFrame && !w.hidden.contains(a), "\(w.calls) \(w.hidden)")
        check("recovery: both apps quit, Margin's old Space destroyed, the marker gone", w.apps[a] == nil && w.apps[b] == nil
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

    // ---- Safari: only a Safari Margin started is hosted (the person's own stays on the Desktop), its windows asked of its
    // extension's copy ----
    // (Margin's Safari: started with no window of its own, its windows made by its copy.)
    func safariWorld() -> (FakeHostWorld, HostEngine, URL, FakeSafariCopy) {
        let (w, e, marker) = world()
        w.onLaunch = { p in
            guard w.apps[p]?.bundle == "com.apple.Safari" else { return }
            for n in w.apps[p]?.windows ?? [] { w.wins[n] = nil }
            w.apps[p]?.windows = []
        }
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        return (w, e, marker, copy)
    }
    do {
        let (w, e, _, copy) = safariWorld()
        let safari = HostTarget.safariWindow(nil)
        let r = open(e, safari)
        let started = pid(w, "com.apple.Safari"), mine = copy.windowOf[7914] ?? 0
        check("host: Safari not running: started with no Dock icon and its full-screen toolbar hidden, its copy's window in Margin's Space at the page area", r == .shown(safari.id, placed: true)
              && w.lastArguments == ["-NSMenuEnableMenuBarAgent", "NO", "-AutoShowToolbarInFullScreen", "YES", "-NSDisableAutomaticTermination", "YES"] && w.apps[started]?.policy == .accessory
              && e.hosts[safari.id]?.window == mine && w.shows(mine) && w.bounds(window: mine) == page && w.spaces(window: mine) == [FakeHostWorld.marginSpace] && clean(w), "\(String(describing: r)) \(w.lastArguments)")
        hostRun { await e.quitAll() }
        check("host: Safari Margin started: quit at quit", w.apps[started] == nil && clean(w))
        withExtendedLifetime(copy) {}
    }
    do {
        // The person's own Safari running: never taken, never asked for a window, its windows left where they are.
        let (w, e, _) = world()
        let safariPid = w.start("com.apple.Safari", policy: .regular, windows: 1)
        let copy = FakeSafariCopy(w) { safariPid }
        copy.wire(e)
        let theirs = w.apps[safariPid]!.windows
        let r = open(e, .safariWindow("Work"))
        check("host: the person's Safari already open: left outside Margin, nothing asked of its copy, its windows untouched",
              { if case .failed(.outside, _)? = r { return true }; return false }() && copy.asked.isEmpty && e.hosts.isEmpty && w.apps[safariPid] != nil
              && !w.calls.contains { $0.hasPrefix("launch") || $0.hasPrefix("terminate") } && theirs.allSatisfy { w.spaces(window: $0) == [FakeHostWorld.desktop] } && w.assignments.isEmpty,
              "\(String(describing: r)) \(w.calls)")
    }
    do {
        let (w, e, markerURL, copy) = safariWorld()
        // Safari also makes a small panel and a window on another layer as it opens one (only the window server lists them).
        copy.extraOnRequest = [ServerWindow(number: 4001, pid: 0, bounds: CGRect(x: 0, y: 0, width: 120, height: 40)),
                               ServerWindow(number: 4002, pid: 0, layer: 8, bounds: CGRect(x: 0, y: 0, width: 900, height: 700))]
        e.requestSafariWindow = { profile in
            let p = pid(w, "com.apple.Safari")
            copy.extraOnRequest = copy.extraOnRequest.map { ServerWindow(number: $0.number, pid: p, layer: $0.layer, bounds: $0.bounds) }
            return copy.request(profile)
        }
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        let target = HostTarget.safariWindow("Work")
        let r = open(e, target)
        Diagnostics.echo = echo
        let safariPid = pid(w, "com.apple.Safari")
        let mine = e.hosts[target.id]?.window ?? 0
        let ext = e.hosts[target.id]?.safariWindow ?? 0
        check("host: a window of Margin's own asked of Safari's extension, for the profile", r == .shown(target.id, placed: true) && copy.asked == ["Work"] && e.hosts[target.id]?.safariWindow == 7914,
              "\(String(describing: r)) \(copy.asked) \(w.calls)")
        check("host: the new Safari window found by the window server (the copy's window, not its panel or another layer's), in Margin's Space at the page area, never full screen",
              mine == copy.windowOf[ext] && mine != 4001 && mine != 4002 && ext == 7914 && copy.fullScreens.isEmpty && w.bounds(window: mine) == page && w.shows(mine) && clean(w), "\(copy.fullScreens) \(w.calls)")
        check("host: the profile's name is never in the log", !lines.contains { $0.contains("Work") } && target.id.description.hasPrefix("safari:p"))
        let m = HostMarker.read(markerURL)
        check("host: the marker has the copy's id for the window, its profile and Safari's launch", m?.windows.first?.safariWindow == ext && m?.windows.first?.profile == "Work" && m?.windows.first?.appLaunchedAt == w.apps[safariPid]?.launchedAt, "\(String(describing: m))")

        // ---- parked (another app shown) and shown again: as it is ----
        _ = open(e, textEdit)
        check("host: Margin's Safari window parked as it is (its app hidden), its copy never asked", copy.fullScreens.isEmpty && copy.asked == ["Work"] && e.hosts[target.id]?.phase == .parked
              && !w.shows(mine) && w.hidden.contains(safariPid) && w.bounds(window: mine) == page, "\(w.hidden) \(copy.asked) \(String(describing: e.hosts[target.id]?.phase)) \(w.shows(mine)) \(String(describing: w.bounds(window: mine))) \(w.calls)")
        let back = hostRun { await e.show(target.id) }
        check("host: shown again: an instant switch, its copy not asked again", back == .shown(target.id, placed: true) && copy.asked == ["Work"] && w.shows(mine) && clean(w), "\(String(describing: back))")
        w.calls = []
        hostRun { await e.quitAll() }
        let closeAt = at(w, "copy close 7914"), quitAt = at(w, "terminate \(safariPid)")
        check("host: quit: Margin's Safari window closed by its copy, then its Safari quit", copy.closed == [ext] && w.wins[mine] == nil && closeAt >= 0 && closeAt < quitAt && w.apps[safariPid] == nil
              && clean(w) && e.leftSafariWindows.isEmpty, "\(copy.closed) \(e.leftSafariWindows) \(w.calls)")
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
    for (what, step) in [("no window", HostStep.window), ("not placed", .windowMode)] {
        let (w, e, markerURL, copy) = safariWorld()
        switch what {
        case "no window": copy.makesWindow = false
        default: w.fail = ["assignNoOp"] // (its process placement sent, its window never in Margin's Space)
        }
        let r = open(e, .safariWindow("Work"))
        w.fail = []
        let ok: Bool = { if case .failed(step, _)? = r { return true }; return false }()
        check("host: Safari, \(what): \(step.rawValue) failed", ok, "\(String(describing: r)) \(w.calls)")
        check("host: Safari, \(what): the window Margin asked for closed by its copy, nothing of it left, the marker gone", copy.closed == [7914] && !copy.isOpen(7914) && e.hosts[HostTarget.safariWindow("Work").id] == nil
              && e.leftSafariWindows.isEmpty && clean(w) && w.freezes == w.reveals && !FileManager.default.fileExists(atPath: markerURL.path), "\(copy.closed) \(e.leftSafariWindows) \(copy.isOpen(7914)) \(clean(w)) \(w.freezes) \(w.reveals) \(String(describing: HostMarker.read(markerURL))) \(w.apps.keys) \(e.launched.keys) \(w.calls)")
    }
    do {
        // The app shown can't be parked for a Safari window: nothing is asked of Safari at all (never even started), the app
        // still shown.
        let (w, e, _, copy) = safariWorld()
        _ = open(e, textEdit)
        w.fail = ["AXHidden"]
        let r = open(e, .safariWindow("Work"))
        w.fail = []
        check("host: Safari, the one shown can't be parked: failed before any window was asked for, the app still shown", { if case .failed(.park, _)? = r { return true }; return false }()
              && copy.asked.isEmpty && w.running(bundleId: "com.apple.Safari").isEmpty && e.shown == textEdit.id && clean(w), "\(String(describing: r)) \(w.hidden) \(String(describing: e.shown)) \(w.shows(window(w, "com.apple.TextEdit"))) \(w.calls)")
    }
    do {
        let (w, e, markerURL, copy) = safariWorld()
        copy.closes = false // its copy gone quiet
        w.fail = ["assignNoOp"]
        let r = open(e, .safariWindow("Work"))
        w.fail = []
        let left = e.leftSafariWindows.first
        check("host: a failed open whose close isn't confirmed: kept to close later, in the marker", { if case .failed(.windowMode, _)? = r { return true }; return false }() && copy.isOpen(7914)
              && left?.safariWindow == 7914 && left?.profile == "Work" && left?.number == copy.windowOf[7914] && HostMarker.read(markerURL)?.leftSafariWindows == left.map { [$0] }, "\(String(describing: r)) \(String(describing: left))")
        check("host: … on the Desktop meanwhile, nothing left in Margin's Space", w.spaces(window: copy.windowOf[7914] ?? 0) == [FakeHostWorld.desktop] && clean(w))
        copy.closes = true
        e.poll()
        _ = hostRun { while e.leftTrying { await Task.yield() } } // the poll's try, outside the engine's queue
        check("host: … closed by its copy on a later poll, the marker gone", !copy.isOpen(7914) && e.leftSafariWindows.isEmpty && !FileManager.default.fileExists(atPath: markerURL.path), "\(copy.isOpen(7914)) \(e.leftSafariWindows) \(String(describing: HostMarker.read(markerURL))) \(w.apps.keys) \(e.launched.keys)")
    }
    do {
        // A left window whose copy started again (an update reloads it: every window a new id) before it was closed: its
        // id names nothing now ("Window not found" every 2 s for as long as Margin ran, the real Mac 2026-12-20). Found
        // among its copy's windows by its place, closed by its new id; one its copy lists nowhere is forgotten after a
        // few tries while linked, never while its copy isn't linked.
        for kind in ["by its place", "nowhere", "not linked"] {
            let (w, e, markerURL, copy) = safariWorld()
            copy.closes = false
            w.fail = ["assignNoOp"]
            _ = open(e, .safariWindow("Work"))
            w.fail = []
            let n = copy.windowOf[7914] ?? 0
            let other = w.nextWindow // (another window of its copy's, elsewhere)
            copy.windowOf = kind == "by its place" ? [9001: n] : [9002: other] // (its copy started again: new ids only)
            copy.closes = true
            let elsewhere = CGRect(x: 5, y: 5, width: 300, height: 200)
            e.closeSafariWindow = { [unowned copy] _, id in copy.windowOf[id] != nil && copy.close(id) }
            e.safariCopyWindows = { [unowned copy, unowned w] _ in
                kind == "not linked" ? nil : copy.windowOf.map { (id: $0.key, bounds: $0.value == n ? (w.bounds(window: n) ?? .zero) : elsewhere) }
            }
            let asked = copy.closed.count
            for _ in 0..<(HostEngine.leftUnfoundTries + 1) {
                e.poll()
                _ = hostRun { while e.leftTrying { await Task.yield() } }
                w.clock += 2.5
            }
            let since = Array(copy.closed[asked...])
            switch kind {
            case "by its place":
                check("host: a left window whose copy started again: found by its place, closed by its new id, the marker gone",
                      w.wins[n] == nil && since == [9001] && e.leftSafariWindows.isEmpty && !FileManager.default.fileExists(atPath: markerURL.path),
                      "\(since) \(e.leftSafariWindows) \(w.wins[n] != nil)")
            case "nowhere":
                check("host: … one its copy lists nowhere: forgotten after \(HostEngine.leftUnfoundTries) tries, never closed by a guess, its window left as it is",
                      since.isEmpty && e.leftSafariWindows.isEmpty && w.wins[n] != nil, "\(since) \(e.leftSafariWindows)")
            default:
                check("host: … its copy not linked: kept to close later, never forgotten for it",
                      e.leftSafariWindows.count == 1 && w.wins[n] != nil, "\(since) \(e.leftSafariWindows)")
            }
        }
    }
    do {
        // A hosted Safari window found again by its place after its copy started again (margin-core session/relearn.rs;
        // the real Mac, 2026-12-20 17:40:41): the one of its copy's windows at the window server's bounds of it, never
        // where two are, nor where another hosted window is too, nor for a host not hosted.
        let (w, e, _, copy) = safariWorld()
        let safari = HostTarget.safariWindow(nil)
        _ = open(e, safari)
        let mine = copy.windowOf[7914] ?? 0
        let place = w.bounds(window: mine) ?? .zero
        let elsewhere = CGRect(x: 5, y: 5, width: 300, height: 200)
        var listed: [(id: Int, bounds: CGRect)] = [(id: 9001, bounds: place), (id: 9002, bounds: elsewhere)]
        e.safariCopyWindows = { _ in listed }
        let found = e.copyWindowByPlace(safari.id, profile: "default")
        listed.append((id: 9003, bounds: place.offsetBy(dx: 0.5, dy: 0)))
        let two = e.copyWindowByPlace(safari.id, profile: "default")
        listed = [(id: 9002, bounds: elsewhere)]
        let none = e.copyWindowByPlace(safari.id, profile: "default")
        e.safariCopyWindows = { _ in nil }
        let unread = e.copyWindowByPlace(safari.id, profile: "default")
        let notHosted = e.copyWindowByPlace(HostTarget.safariWindow("Work").id, profile: "Work")
        check("host: a hosted Safari window found again by its place: the one of its copy's there; none where two are, none there, its list unread, or it not hosted",
              mine > 0 && found == 9001 && two == nil && none == nil && unread == nil && notHosted == nil,
              "\(String(describing: found)) \(String(describing: two)) \(String(describing: none)) \(String(describing: unread)) \(String(describing: notHosted))")
        hostRun { await e.quitAll() }
    }
    do {
        // A copy that isn't reading (stalled): the poll's try at closing its left window holds no open up (the merge
        // review, 2026-11-25: the try ran in the engine's queue, so every open and switch waited for that copy).
        let (w, e, _, copy) = safariWorld()
        copy.closes = false
        w.fail = ["assignNoOp"]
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
              && stalled.asks.count == 1 && e.leftSafariWindows.count == 1, "\(String(describing: r)) \(stalled.asks.count) \(e.leftSafariWindows)")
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
            let (_, e, _, _) = safariWorld()
            var lines: [String] = []
            Diagnostics.echo = { lines.append($0) }
            defer { Diagnostics.echo = nil }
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
        let (w, e, _, _) = safariWorld()
        var lines: [String] = []
        Diagnostics.echo = { lines.append($0) }
        defer { Diagnostics.echo = nil }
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
        check("host: the person's Safari already open and no link to ask for a window: left outside Margin, Safari untouched", { if case .failed(.outside, _)? = r { return true }; return false }() && w.apps[safariPid] != nil
              && !w.calls.contains { $0.hasPrefix("terminate") } && w.assignments.isEmpty, "\(String(describing: r))")
    }
    do {
        // Safari's window placed again (another page area): fitted to it, never asked of its copy again.
        let (w, e, _, copy) = safariWorld()
        _ = open(e, .safariWindow(nil))
        let mine = copy.windowOf[7914] ?? 0
        let page2 = CGRect(x: 316, y: 41, width: 1188, height: 933)
        w.calls = []
        let ok = hostRun { await e.pageRectChanged(placed(page2)) }
        check("host: Safari placed again: fitted to the new page area, its copy not asked", ok == true && w.bounds(window: mine) == page2 && copy.asked.count == 1 && copy.fullScreens.isEmpty
              && w.shows(mine) && clean(w), "\(w.calls) \(copy.fullScreens)")
    }

    // ---- the one shown found outside Margin's Space with Margin's window still in it: placed back, never unshown ----
    // (2026-11-17: 0.4-0.7 s after the first show of the Safari window made ready at launch, "parked, nothing shown":
    // the launcher again, a second click needed.)
    do {
        let (w, e, _) = world()
        _ = open(e, textEdit)
        let a = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        let said = watch(e)
        func settle() { _ = hostRun { await e.activateShown(at: nil); return true }; _ = hostRun { await e.pageRectChanged(placed(page)) } } // (the poll's own step, then the next operation after it)
        // Something moved it to the Desktop (its app, or macOS).
        let assigned = w.assignments.count
        w.wins[a]?.spaces = [FakeHostWorld.desktop]
        e.poll()
        check("host: one read with the shown window out of Margin's Space: not yet (a read can miss mid-transition)", e.shown == textEdit.id && w.spaces(window: a) == [FakeHostWorld.desktop])
        e.poll()
        settle()
        check("host: the shown window found on a Desktop (two reads), Margin's window still in its Space: its process placed in Margin's Space again, still shown at the page area, never unshown or parked; Margin's window told its window again",
              e.shown == textEdit.id && e.hosts[textEdit.id]?.phase == .shown && w.spaces(window: a) == [FakeHostWorld.marginSpace] && w.bounds(window: a) == page && w.shows(a)
              && w.assignments.count == assigned + 1 && w.assignments.last.map { $0 == (p, FakeHostWorld.marginSpace) } == true
              && !events.contains(.unshown(textEdit.id)) && !events.contains(.parked(textEdit.id)) && said.above.last == .some(a) && clean(w), "\(events) \(w.assignments) \(String(describing: w.spaces(window: a)))")
        // Taken out again and again: parked after the third time in a row, nothing shown (said), not a loop.
        for _ in 0..<4 where e.shown == textEdit.id {
            w.wins[a]?.spaces = [FakeHostWorld.desktop]
            e.poll()
            e.poll()
            settle()
        }
        check("host: taken out of Margin's Space again and again: brought back at most 3 times in 30 s, then parked with nothing shown (said)",
              e.shown == nil && e.hosts[textEdit.id]?.phase == .parked && events.contains(.unshown(textEdit.id)) && w.assignments.count <= assigned + 3, "\(events.suffix(4)) \(w.assignments)")
    }

    // ---- the poll looks at the window server's on-screen list too (2026-11-17: every Space read looked right from
    // inside Margin while neither the hosted window nor Margin's own was on screen) ----
    do {
        let (w, e, _) = world()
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
        check("on screen: both windows on screen: nothing done, nothing said", !lines.contains { $0.contains("not on screen") || $0.contains("host: poll:") }, "\(lines.suffix(3))")
        // Nothing of Margin's Space on screen, the Spaces reads as they should be: the second read in a row acts.
        w.blank = true
        let quiet = w.calls.count
        e.poll(); settle()
        let first = !w.calls[quiet...].contains { $0.hasPrefix("current") }
        e.poll(); settle()
        check("on screen: neither window on screen though every Space read is right: left at the first read, at the second Margin's Space made current again: on screen, still shown, never parked",
              first && w.calls[quiet...].contains("current \(FakeHostWorld.marginSpace)") && !w.blank && e.shown == textEdit.id && w.shows(a)
              && !events.contains(.unshown(textEdit.id)) && !events.contains(.parked(textEdit.id)), "\(first) \(w.calls[quiet...])")
        check("on screen: said with what the window server had: both windows, their Spaces, each display's current Space",
              lines.contains { $0.contains("shown, not on screen (Margin's window off screen, its window \(a) off screen and in [\(FakeHostWorld.marginSpace)]") && $0.contains("the displays' current Spaces \(FakeHostWorld.marginSpace) (not listed)") }
              && lines.contains { $0.contains("on screen again in") }, "\(lines.filter { $0.contains("screen") })")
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
        check("on screen: the screen locked or asleep, the person on another Space, the hosted app hidden: never acted on", !w.calls[before...].contains { $0.hasPrefix("current") || $0.hasPrefix("move") || $0.hasPrefix("frame") }, "\(w.calls[before...])")
        // Its window alone missing long after its show (minimized by its app or the person): its app brought forward
        // (its own order), never a Space made current or a window moved; still off screen after that: parked, nothing
        // shown (said), its item kept.
        w.minimized = [a]
        for _ in 0..<12 where e.shown == textEdit.id { e.poll(); settle() }
        Diagnostics.echo = echo
        check("on screen: the hosted window alone off screen long after its show (its app's doing: minimized): its app brought forward, then parked with nothing shown, its item kept; no Space made current, nothing moved",
              !w.calls[before...].contains { $0.hasPrefix("current") || $0.hasPrefix("move") || $0.hasPrefix("frame") } && w.calls[before...].contains("activate \(pid(w, "com.apple.TextEdit")) \(a)")
              && e.shown == nil && e.hosts[textEdit.id]?.phase == .parked && events.contains(.unshown(textEdit.id))
              && lines.contains { $0.contains("host: poll: \(textEdit.id): shown") && $0.contains("Margin's window on screen, its window off screen") }, "\(w.calls[before...]) \(lines.suffix(2))")
        w.minimized = []
    }

    // ---- another window in Margin's Space: let in front only when it's the shown app's, there at rest, twice ----
    do {
        let (w, e, _) = world()
        var others: [Int?] = []
        e.others = { others.append($0) }
        var reads: [HostEngine.FrontRead] = []
        e.front = { reads.append($0) }
        // (What's on screen as the app opens: a window its app made beside its own, reaching over Margin's frame.)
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
        let a = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        hostRun { await e.parkShown(why: "Margin's window left full screen") }
        check("host: Margin's window leaving full screen: the one shown parked as it is (its app hidden), nothing shown, said",
              e.shown == nil && e.hosts[textEdit.id]?.phase == .parked && w.hidden.contains(p) && !w.shows(a) && w.bounds(window: a) == page && events.last == .unshown(textEdit.id) && clean(w), "\(events)")
        let t0 = w.clock
        let back = open(e, textEdit)
        check("host: Margin in full screen again and the item shown: an instant switch back", back == .shown(textEdit.id, placed: true) && w.shows(a) && w.clock - t0 < 0.1, "\(String(describing: back))")

        // macOS took Margin's window out of full screen first (no word of it before): the poll finds it out of its Space.
        w.marginLeavesFullScreen()
        e.poll()
        check("host: one read with Margin's window out of its Space: not yet (a read can miss mid-transition)", e.shown == textEdit.id)
        e.poll()
        _ = hostRun { await e.pageRectChanged(placed(page)) } // (the next operation, after the poll's)
        check("host: found so twice: parked at once (its app hidden), nothing shown",
              e.shown == nil && e.hosts[textEdit.id]?.phase == .parked && w.hidden.contains(p) && w.destroyedWithWindows == 0
              && events.last == .unshown(textEdit.id), "\(w.tiles) \(events.suffix(3))")
        w.marginEntersFullScreen()
        let again = open(e, textEdit)
        check("host: Margin back in full screen: shown again in its Space, instantly", again == .shown(textEdit.id, placed: true) && w.shows(a) && w.spaces(window: a) == [FakeHostWorld.marginSpace] && clean(w))
        hostRun { await e.quitAll() }
        check("host: … and quit as any", w.apps.isEmpty && clean(w))
    }

    // ---- quit: Margin's Safari, its window parked (Safari hidden), closed by its copy, then that Safari quit ----
    do {
        let (w, e, _, copy) = safariWorld()
        _ = open(e, .safariWindow("Work"))
        let started = pid(w, "com.apple.Safari")
        let mine = copy.windowOf[7914] ?? 0
        _ = open(e, textEdit) // (Safari's window parked)
        check("host: (Safari's window parked: its Safari hidden)", w.hidden.contains(started) && !w.shows(mine) && e.hosts[HostTarget.safariWindow("Work").id]?.phase == .parked)
        w.quitsAfter["com.apple.Safari"] = 1.0
        w.calls = []
        let t0 = w.clock
        hostRun { await e.quitAll() }
        check("host: quit: a Safari Margin started, its window closed by its copy, then Safari asked to quit, its exit not waited for",
              w.wins[mine] == nil && copy.closed == [7914] && at(w, "copy close 7914") >= 0 && at(w, "copy close 7914") < at(w, "terminate \(started)") && w.clock - t0 < 1.0
              && w.running(bundleId: "com.apple.TextEdit").isEmpty && clean(w), "\(w.clock - t0) \(w.calls)")
    }
    do {
        // …its copy not closing it (stalled): its Safari asked to quit, taking the window with it, never left hidden.
        let (w, e, _, copy) = safariWorld()
        _ = open(e, .safariWindow("Work"))
        let started = pid(w, "com.apple.Safari")
        let mine = copy.windowOf[7914] ?? 0
        _ = open(e, textEdit)
        copy.closes = false
        hostRun { await e.quitAll() }
        check("host: quit: a Safari Margin started, its copy not closing its window: Safari quit, the window gone with it, nothing hidden or left",
              w.apps[started] == nil && w.wins[mine] == nil && w.hidden.isEmpty && clean(w), "\(w.calls)")
    }

    // ---- Mission Control over a whole session: Margin's Space (and the person's own) only, at every step ----
    do {
        let (w, e, _, copy) = safariWorld()
        w.theirSpaces = [55] // (a full-screen app of the person's own)
        w.tiles[55] = [56]
        w.owner[55] = 4321
        var checks: [Bool] = []
        func after(_ ok: Bool) { checks.append(ok && w.listsMarginOnly) }
        after(open(e, textEdit) == .shown(textEdit.id, placed: true))
        after(open(e, notes) == .shown(notes.id, placed: true))
        after(open(e, .safariWindow(nil)) == .shown(HostTarget.safariWindow(nil).id, placed: true))
        for id in [textEdit.id, notes.id, HostTarget.safariWindow(nil).id, textEdit.id] { after(hostRun { await e.show(id) } == .shown(id, placed: true)) }
        after(hostRun { await e.pageRectChanged(placed(CGRect(x: 300, y: 41, width: 1204, height: 933))) } == true)
        after(hostRun { await e.show(notes.id) } == .shown(notes.id, placed: true)) // (fitted again: lazily)
        hostRun { await e.close(notes.id) }
        after(true)
        hostRun { await e.quitAll() }
        after(true)
        check("host: Mission Control after every operation: Margin's Space (and the person's own) only, never a hosted window's own Space", checks.allSatisfy { $0 } && w.tiles[55] != nil
              && w.episodes.isEmpty, "\(checks) \(w.episodes)")
        withExtendedLifetime(copy) {}
    }

    windowModeTests(world: world, grouped: { let (w, e) = groupedWorld(dock: true); return (w, e, folder.appendingPathComponent("\(made)/\(HostMarker.fileName)")) }, asked: groupedTriple)
    refusedFullScreenTests(world: world, grouped: groupedTriple) // (the full-screen ask's route: the Dock's add-tile not there)
    paneTileTests(grouped: { let (w, e) = groupedWorld(dock: true); return (w, e, folder.appendingPathComponent("\(made)/\(HostMarker.fileName)")) })
    session1405Tests(world: world, grouped: { let (w, e) = groupedWorld(dock: true); return (w, e, folder.appendingPathComponent("\(made)/\(HostMarker.fileName)")) }, asked: groupedTriple)

    // ---- one at a time ----
    do {
        let (w, e, _) = world()
        let both = hostRun { () async -> [HostResult] in
            let at = HostPlacement(page: page, area: FakeHostWorld.display)
            async let one = e.open(app: textEdit, in: at, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
            async let two = e.open(app: notes, in: at, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace)
            return await [one, two]
        }
        let shown = [window(w, "com.apple.TextEdit"), window(w, "com.apple.Notes")].filter { w.shows($0) }
        check("host: two opens at once run one after the other: both shown in turn, one shown in Margin's Space, the other hidden", both?.allSatisfy { if case .shown = $0 { return true }; return false } == true
              && shown.count == 1 && w.hidden.count == 1 && clean(w), "\(String(describing: both)) \(shown) \(w.hidden)")
    }
}

// Window mode (apps that can't go full screen) and apps the person opened (2026-11-15): the stand-in's FaceTime,
// Calculator and Phone windows can't go full screen (as with no Dock icon on the real Mac); Calculator is a fixed
// 230×408; every Accessibility frame set is in `calls` ("frame <window> …"), and each app's saved frame (`saved`, what
// AppKit writes as a window moves and at quit) and its frame as it was asked to quit (`frameAtQuit`) are kept.
func windowModeTests(world: () -> (FakeHostWorld, HostEngine, URL), grouped: () -> (FakeHostWorld, HostEngine, URL),
                     asked: () -> (FakeHostWorld, HostEngine, URL)) {
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let original = FakeHostWorld.defaultFrame
    let faceTime = HostTarget.app("com.apple.FaceTime"), calculator = HostTarget.app("com.apple.calculator")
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
        let (w, e, marker) = grouped()
        w.dockFullScreen = ["com.apple.Notes"]
        w.appVersions["com.apple.Notes"] = "4.12 (2700)"
        // (As Reminders on the real Mac, 2026-11-28: its window opens in Margin's Space, the current one, and macOS takes
        // its full-screen ask only on a Desktop. The Dock's add-tile takes it in with no ask.)
        w.launchInCurrent = true
        w.desktopOnlyFullScreen = ["com.apple.Notes"]
        var notes1: [HostEvent] = []
        e.onEvent = { notes1.append($0) }
        let r = open(e, notes)
        let p = pid(w, "com.apple.Notes"), n = window(w, "com.apple.Notes")
        let tile = w.calls.firstIndex { $0.hasPrefix("dockTile \(n) ") } ?? Int.max
        check("dock for full screen: started with no Dock icon, given its Dock icon in place (the same process) before the Dock's add-tile, shown full screen",
              r == .shown(notes.id, placed: true) && e.mode(of: notes.id) == .fullScreen && w.apps[p]?.policy == .regular
              && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 1 && at(w, "launch com.apple.Notes") < at(w, "dock com.apple.Notes")
              && at(w, "dock com.apple.Notes") < tile && tile < Int.max && clean(w), "\(String(describing: r)) \(w.calls)")
        check("dock for full screen: taken in by the Dock's add-tile, a member of Margin's group, never asked into full screen, never moved",
              e.hosts[notes.id]?.direct != nil && w.shows(n) && !w.calls.contains { $0.hasPrefix("fullScreen true") || $0.hasPrefix("move ") }, "\(w.calls)")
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
    // refining the date. (A window read that misses: never placed on this route, its owner unverified.)
    do {
        let (w, e, marker) = asked()
        w.dockFullScreen = ["com.apple.Notes"]
        w.coldDockOnly = w.dockFullScreen
        w.appVersions["com.apple.Notes"] = "4.12 (2700)"
        w.onClock = {
            guard let p = w.apps.values.first(where: { $0.policy == .regular })?.pid else { return }
            w.onClock = nil
            w.apps[p]?.launchedAt = 1_000_000 + Double(p) + 0.03
        }
        let r = open(e, notes)
        w.onClock = nil
        let data = try? Data(contentsOf: marker.deletingLastPathComponent().appendingPathComponent("docked.json"))
        let saved = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: [String: Any]] }
        check("dock for full screen: successful launch replaces the provisional result",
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
        let (w, e, _) = asked()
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
        // (A question, another window or a minimized one: the launch not its one window's alone, never placed on this route,
        // never given its Dock icon either: only that the first process is kept checked.)
        let docked = ["reused pid", "unread launch time"].contains(obstacle)
        check("dock for full screen: keep the first process with a \(obstacle)",
              first != 0 && w.apps[first] != nil && !w.calls.contains("terminate \(first)") && w.calls.filter { $0 == "launch com.apple.Notes" }.count == 1
              && (!docked || w.calls.filter { $0 == "dock com.apple.Notes" }.count == 1), "\(w.calls)")
    }
    // A window that can't go full screen even with its Dock icon: window mode, never given it again at that version.
    do {
        let (w, e, marker) = asked()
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
        let (w, e, _) = grouped()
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
        let (w, e, _) = grouped()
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
        let (w, e, _) = grouped()
        w.dockFullScreen = ["com.apple.calculator"]
        w.appVersions["com.apple.calculator"] = "11.0 (200)"
        _ = open(e, calculator)
        check("dock for full screen: a fixed-size window never given its Dock icon", !w.calls.contains("dock com.apple.calculator") && e.mode(of: calculator.id) == .window && w.apps[pid(w, "com.apple.calculator")]?.policy == .accessory, "\(w.calls)")
        hostRun { await e.close(calculator.id) }
    }

    // ---- an app that can't go full screen, started by Margin: window mode ----
    do {
        let (w, e, marker) = world()
        w.uikit = [] // (FaceTime's own exit as an AppKit app's: an iPad app's, the close-first rule's below)
        let h = wired(e)
        let r = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        check("window mode: FaceTime (AXFullScreen not settable) shown, fitted to the page area", r == .shown(faceTime.id, placed: true) && e.mode(of: faceTime.id) == .window, "\(String(describing: r))")
        check("window mode: started with no Dock icon, never put in full screen, no Space of its own", w.apps[p]?.policy == .accessory && w.wins[n]?.fullScreen == false
              && !w.calls.contains("fullScreen true \(n)") && w.tiles.count == 1 && clean(w), "\(w.calls)")
        check("window mode: its app placed in Margin's Space (its process assigned there, no window moved), at the page area by Accessibility (position and size)",
              w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.assignments.map(\.0) == [p] && w.assignments.map(\.1) == [FakeHostWorld.marginSpace]
              && !w.calls.contains { $0.hasPrefix("move ") } && w.bounds(window: n) == page && w.calls.contains(frameCall(n, page)), "\(w.calls) \(w.assignments)")
        check("window mode: nothing reserved anywhere, Margin's window its whole width", w.reserves.isEmpty && w.bounds(window: FakeHostWorld.marginWindow) == FakeHostWorld.display)
        check("window mode: Margin's window kept below it (keepAbove its number), its app in front", h.above == [n] && e.shownWindow == n && w.calls.contains("activate \(p) \(n)") && w.front == p, "\(h.above) \(w.calls)")
        check("window mode: under one freeze, revealed", w.freezes == 1 && w.reveals == 1)
        let m = HostMarker.read(marker)
        let mw = m?.windows.first
        check("window mode: the marker has its mode, its frame and Space before Margin moved it, that its frame is changed, and its app's placement",
              mw?.mode == .window && mw?.frame == original && mw?.originalSpace == FakeHostWorld.desktop && mw?.frameChanged == true && mw?.personApp == false && mw?.bundleId == "com.apple.FaceTime"
              && m?.assignments?.map(\.pid) == [p] && m?.assignments?.first?.destination == FakeHostWorld.marginSpace && m?.assignments?.first?.desktop == FakeHostWorld.desktop, "\(String(describing: m))")

        // the page area moves (a sidebar toggle, another theme): placed again, never parked
        let page2 = CGRect(x: 320, y: 41, width: 1184, height: 933)
        w.calls = []
        check("window mode: a new page area: placed again by Accessibility, not parked", hostRun { await e.pageRectChanged(windowed(page2)) } == true && w.bounds(window: n) == page2
              && w.calls == [frameCall(n, page2)], "\(w.calls)")
        hostRun { await e.activateShown() }
        check("window mode: a press in the page area around it: its app in front, its window raised (no click)", w.calls.last == "activate \(p) \(n)")

        // switching to another app, and back
        w.axCurrentOnly = true // (Accessibility sees only the current Space's windows, as on the real Mac)
        w.calls = []
        let t = open(e, textEdit)
        let tw = window(w, "com.apple.TextEdit"), tp = pid(w, "com.apple.TextEdit")
        check("window mode → another app: TextEdit placed in Margin's Space, fitted", t == .shown(textEdit.id, placed: true) && w.shows(tw) && w.spaces(window: tw) == [FakeHostWorld.marginSpace] && w.bounds(window: tw) == page, "\(String(describing: t))")
        check("window mode → another app: FaceTime parked as it is (its app hidden), at the page area's frame in Margin's Space (its frame is given back only with it: no frame set, nothing moved)",
              w.hidden == [p] && !w.shows(n) && w.wins[n]?.frame == page2 && w.spaces(window: n) == [FakeHostWorld.marginSpace] && e.hosts[faceTime.id]?.phase == .parked
              && !w.calls.contains { $0.hasPrefix("frame \(n) ") || $0.hasPrefix("move ") }, "\(w.calls)")
        check("window mode → another app: Margin's window kept below TextEdit now", h.above.last == .some(tw) && e.shownWindow == tw, "\(h.above)")
        w.calls = []
        // (Margin's window's page: its frame with the last push on its way 17 ms after it's asked: core page/drawn.rs.)
        var askedAt = -1.0, revealedAt = -1.0, revealedCalls = -1
        e.layoutDrawn = { askedAt = w.clock; return (mark: 3, drawn: { w.clock >= askedAt + 0.017 }) }
        w.onReveal = { revealedAt = w.clock; revealedCalls = w.calls.count }
        let freezesBefore = w.freezes
        let back = hostRun { await e.show(faceTime.id) }
        check("back to window mode: FaceTime shown again in Margin's Space at the page area, TextEdit parked (its app hidden)", back == .shown(faceTime.id, placed: true) && w.shows(n)
              && w.bounds(window: n) == page && w.hidden == [tp] && !w.shows(tw) && e.hosts[textEdit.id]?.phase == .parked && clean(w), "\(String(describing: back)) \(w.calls)")
        check("back to window mode: its freeze (its hole is its window's bounds) let go once its page said it drew it, every frame set under it",
              w.freezes == freezesBefore + 1 && !w.frozen && askedAt >= 0 && revealedAt - askedAt >= 0.017 && revealedAt - askedAt < 0.017 + 0.0041 + 0.001
              && !w.calls.dropFirst(max(0, revealedCalls)).contains { $0.hasPrefix("move ") || $0.hasPrefix("frame ") }, "held after the ask \(revealedAt - askedAt), \(w.calls)")
        e.layoutDrawn = nil
        w.onReveal = nil
        check("back to window mode: Margin's window kept below FaceTime again, both apps' placement in Margin's Space kept (no second one)",
              h.above.last == .some(n) && w.assignments.filter { $0.1 == FakeHostWorld.marginSpace }.count == 2, "\(h.above) \(w.assignments)")

        // quit: its frame back before it's quit
        w.calls = []
        hostRun { await e.quitAll() }
        check("window mode: quit: FaceTime's frame given back before it's quit, so it saves the frame it had", at(w, frameCall(n, original)) >= 0 && at(w, frameCall(n, original)) < at(w, "terminate \(p)")
              && w.frameAtQuit["com.apple.FaceTime"] == original && w.saved["com.apple.FaceTime"] == original, "\(w.calls)")
        check("window mode: quit: both apps quit, nothing left, the marker gone", w.apps.isEmpty && w.hidden.isEmpty && clean(w) && !FileManager.default.fileExists(atPath: marker.path) && h.above.last == .some(nil),
              "\(w.apps.keys) \(w.hidden) \(h.above) \(w.calls)")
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
        check("window mode: cover the standard controls only", MarginWindowController.titleButtonArea(MarginWindowController.titleButtons(buttons + [want])) == CGRect(x: 4, y: 5, width: 62, height: 20)
              && MarginWindowController.titleButtonArea([want]) == nil && MarginWindowController.titleButtonArea([]) == nil)
        let moved = want.offsetBy(dx: -150, dy: 90)
        w.wins[n]?.frame = moved
        e.windowDragged(pid: p, window: n)
        for _ in 0..<3 { e.poll(); hostRun { await w.sleep(0.3) } }
        check("window mode: a window dragged out of its place goes back there as the drag ends", w.bounds(window: n) == want, "\(String(describing: w.bounds(window: n)))")
        w.wins[n]?.frame = moved
        e.windowDragged(pid: p, window: n, ended: true)
        hostRun { await w.sleep(0.1) }
        check("window mode: one whose drag the press tap ended is back at once", w.bounds(window: n) == want, "\(String(describing: w.bounds(window: n)))")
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
        // again at the poll's look, then at each of its steps (its hole with it); left where it is, as it still fits.
        let toldBefore = h.above.count
        w.calls = []
        w.wins[n]?.frame = CGRect(x: want.minX, y: want.minY, width: 236, height: 408)
        e.poll()
        check("window mode: its app sized its window after its show: Margin's window told again at the next poll (its hole read again)",
              h.above.count == toldBefore + 1 && h.above.last == .some(n), "\(h.above)")
        for step in 1...4 {
            w.wins[n]?.frame = CGRect(x: want.minX, y: want.minY, width: 236 + CGFloat(step) * 40, height: 408)
            hostRun { await w.sleep(0.02) }
        }
        check("window mode: its app still at it: told at each step, between the polls", h.above.count == toldBefore + 5 && e.sizesItself(n) && !e.sizesItself(n + 1), "\(h.above.count - toldBefore)")
        for _ in 0..<3 {
            hostRun { await w.sleep(0.4) }
            e.poll()
        }
        let grown = CGRect(x: want.minX, y: want.minY, width: 396, height: 408)
        check("window mode: its app sized its window after its show: left where it is, nothing asked of it, told once more as it comes to rest and never again",
              w.bounds(window: n) == grown && !w.calls.contains { $0.hasPrefix("frame \(n) ") } && h.above.count == toldBefore + 6 && !e.sizesItself(n), "\(String(describing: w.bounds(window: n))) \(h.above.count - toldBefore) \(w.calls)")
        check("window mode: a fixed-size window's floor in a pane: its size now", e.floor(of: calculator.id) == grown.size, "\(String(describing: e.floor(of: calculator.id)))")
        // Pressed: followed from the first step it takes, before any look or word of its app's; one that does nothing, nothing.
        let quiet = h.above.count
        e.windowPressed(n)
        hostRun { await w.sleep(1) }
        let still = h.above.count
        e.windowPressed(n)
        hostRun { await w.sleep(0.05) }
        w.wins[n]?.frame?.size.width = 356
        hostRun { await w.sleep(0.02) }
        let first = h.above.count, at = e.sizesItself(n)
        w.wins[n]?.frame?.size.width = 396
        hostRun { await w.sleep(0.02) }
        let second = h.above.count
        hostRun { await w.sleep(1) }
        check("window mode: pressed, its app sizing its window: Margin's window told at its first step and each after; nothing for a press that sizes nothing",
              still == quiet && first == quiet + 1 && at && second == quiet + 2 && h.above.count == quiet + 3 && !e.sizesItself(n), "\(still - quiet) \(first - quiet) \(at) \(second - quiet) \(h.above.count - quiet)")
        // Another page area: centred in it, at the size it is.
        let page2 = CGRect(x: 320, y: 41, width: 1184, height: 933)
        _ = hostRun { await e.pageRectChanged(windowed(page2)) }
        check("window mode: its page area changed: centred in it at its new size", w.bounds(window: n) == HostLayout.inside(page2, grown.size), "\(String(describing: w.bounds(window: n)))")
        // Grown past its page area: put back in it.
        w.wins[n]?.frame = CGRect(x: page2.maxX - 500, y: page2.minY + 200, width: 700, height: 420)
        for _ in 0..<3 {
            e.poll()
            hostRun { await w.sleep(0.4) }
        }
        check("window mode: its app sized its window past the page area: centred again", w.bounds(window: n) == HostLayout.inside(page2, CGSize(width: 700, height: 420)), "\(String(describing: w.bounds(window: n)))")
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
        // (Its width the page area's whole: kept flush with its top, as a window macOS caps in height.)
        let fitted = CGRect(origin: page.origin, size: CGSize(width: 1228, height: 767))
        check("window mode, its own aspect ratio: asked for the page area once, fitted inside it at its ratio, flush with its top",
              r == .shown(faceTime.id, placed: true) && w.bounds(window: n) == fitted && w.calls.filter { $0.hasPrefix("frame \(n) ") && !$0.hasSuffix("(moved)") }.count == 1
              && lines.contains { $0.contains("keeps a frame of its own") }, "\(String(describing: w.bounds(window: n))) \(w.calls)")
        // Its own nudge: three points smaller, two off its centre.
        w.calls = []
        let nudged = CGRect(x: fitted.minX + 3, y: fitted.minY + 2, width: fitted.width - 3, height: fitted.height - 2)
        w.wins[n]?.frame = nudged
        for _ in 0..<4 {
            e.poll()
            hostRun { await w.sleep(0.3) }
        }
        Diagnostics.echo = echo
        // (Left alone where it was centred; flush with the top, its width a few points short of the page area's: moved
        // to the centre once on this route, that move left out.)
        check("window mode, its own aspect ratio: its own nudge of a few points: never a size asked again",
              !w.calls.contains { $0.hasPrefix("frame \(n) ") && !$0.hasSuffix("(moved)") }, "\(w.calls) \(h.above)")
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

    // ---- a window Accessibility lists late, or not as a standard window (Calculator, 2026-11-15) ----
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
        let r = open(e, calculator)
        let n = window(w, "com.apple.calculator")
        let want = CGRect(x: 775, y: 304, width: 230, height: 408)
        check("window mode: Accessibility lists the window 1.5 s after it's in Margin's Space: asked by its number until then, hosted, centred",
              r == .shown(calculator.id, placed: true) && w.bounds(window: n) == want && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.lookups >= 20, "\(String(describing: r)) \(w.lookups) \(w.calls)")
        check("window mode: placed in Margin's Space, the Desktop never made current", !w.calls.contains("current \(FakeHostWorld.desktop)"), "\(w.calls)")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = world()
        _ = wired(e)
        w.axCurrentOnly = true
        w.axRoles["com.apple.calculator"] = "AXWindow/AXDialog" // (no settable full screen: the listing leaves it out)
        let before = w.nextWindow
        let r = open(e, calculator)
        let n = window(w, "com.apple.calculator")
        check("window mode: a window Accessibility lists with another subrole (AXDialog), never in the standard listing: found by its number, hosted, centred",
              n == before && r == .shown(calculator.id, placed: true) && w.spaces(window: n) == [FakeHostWorld.marginSpace] && e.mode(of: calculator.id) == .window
              && w.bounds(window: n) == CGRect(x: 775, y: 304, width: 230, height: 408), "\(String(describing: r)) \(w.calls)")
        hostRun { await e.quitAll() }
    }

    // ---- an app started hidden (Dictionary, 2026-11-15: its window read by the window server, never by Accessibility,
    // and seen on its own over Margin while the open failed and it quit) ----
    let dictionary = HostTarget.app("com.apple.Dictionary")
    func first(_ w: FakeHostWorld, _ prefix: String) -> Int { w.calls.firstIndex { $0.hasPrefix(prefix) } ?? -1 }
    do {
        let (w, e, _) = grouped()
        _ = wired(e)
        w.installed.insert("com.apple.Dictionary")
        w.launchesHidden = ["com.apple.Dictionary"]
        w.axCurrentOnly = true
        var r: HostResult?
        let lines = said { r = open(e, dictionary) }
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        let unhid = at(w, "unhide \(p)")
        check("hidden app: Dictionary started hidden, Accessibility listing none of its windows: unhidden before it's taken in, hosted full screen, a member of the single Space",
              r == .shown(dictionary.id, placed: true) && e.mode(of: dictionary.id) == .fullScreen && e.hosts[dictionary.id]?.direct != nil && e.shownFillsPage && w.shows(n)
              && unhid >= 0 && unhid < first(w, "dockTile \(n) ") && unhid < first(w, "frontmost") && !w.hidden.contains(p), "\(String(describing: r)) \(w.calls.prefix(12))")
        check("hidden app: its window taken from the window server at once (no 3 s wait for Accessibility), no Desktop made current, never activated hidden",
              !w.calls.contains("current \(FakeHostWorld.desktop)") && w.clock < 3
              && (lines.first { $0.contains("opened (pid") }.map { $0.range(of: #"window \d{1,3} \(by the window server"#, options: .regularExpression) != nil } ?? false), "\(lines.filter { $0.contains("Dictionary") })")
        hostRun { await e.quitAll() }
        check("hidden app: quit: nothing left", w.apps[p] == nil && clean(w) && w.hidden.isEmpty)
    }
    do {
        let (w, e, _) = grouped()
        _ = wired(e)
        w.installed.insert("com.apple.Dictionary")
        w.windowOnlyUnhidden = ["com.apple.Dictionary"] // (no window at all until it's unhidden)
        w.axCurrentOnly = true
        let r = open(e, dictionary)
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        check("hidden app: one that makes its window only once unhidden: unhidden after a moment, its window then hosted", r == .shown(dictionary.id, placed: true) && n > 0 && e.hosts[dictionary.id]?.window == n
              && w.shows(n) && at(w, "unhide \(p)") >= 0 && w.clock < 5, "\(String(describing: r)) \(w.clock) \(w.calls)")
        hostRun { await e.quitAll() }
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
        let (w, e, _) = grouped()
        _ = wired(e)
        w.installed.insert("com.apple.Dictionary")
        w.spares = ["com.apple.Dictionary": 2]
        setup(w)
        var r: HostResult?
        let lines = said { r = open(e, dictionary) }
        return (w, e, r, lines)
    }
    func spareTouched(_ w: FakeHostWorld) -> Bool { w.calls.contains { c in w.spareOf.keys.contains { c.hasPrefix("move \($0) ") || c.hasPrefix("dockTile \($0) ") || c.hasPrefix("frame \($0) ") || c.hasPrefix("fullScreen true \($0)") } } }
    do {
        let (w, e, r, lines) = spared { _ in }
        let p = pid(w, "com.apple.Dictionary"), n = window(w, "com.apple.Dictionary")
        check("spares: Accessibility's main window read: the real one hosted at once (never a spare), full screen, a member of the single Space",
              r == .shown(dictionary.id, placed: true) && e.mode(of: dictionary.id) == .fullScreen && e.hosts[dictionary.id]?.window == n && e.hosts[dictionary.id]?.direct != nil && w.shows(n)
              && lines.contains { $0.contains("its window \(n) chosen as Accessibility's main window") } && w.clock < 3, "\(String(describing: r)) \(lines.filter { $0.contains("Dictionary") })")
        check("spares: no spare ever moved, framed or taken in", !spareTouched(w), "\(w.calls)")
        hostRun { await e.quitAll() }
        check("spares: quit: nothing left", w.apps[p] == nil && clean(w) && w.hidden.isEmpty)
    }
    do {
        let (w, e, r, lines) = spared { $0.axCurrentOnly = true } // (Accessibility reads nothing on its Desktop: no main window, no listing)
        let n = window(w, "com.apple.Dictionary")
        check("spares: nothing from Accessibility, none on screen: the window server's one in a Space (the spares in none), hosted",
              r == .shown(dictionary.id, placed: true) && e.hosts[dictionary.id]?.window == n && w.shows(n) && lines.contains { $0.contains("its window \(n) chosen as the one in a Space") }
              && !spareTouched(w), "\(String(describing: r)) \(lines.filter { $0.contains("Dictionary") })")
        hostRun { await e.quitAll() }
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
        // A press while it's parked (a switch hides its app, then Margin quits): never activated.
        w.calls = []
        w.onSetFrame = { await e.activateShown(at: around) }
        _ = open(e, textEdit)
        check("window mode: parked by a switch (its app hidden): its app never activated, even with a press meanwhile (the app shown is)",
              w.hidden.contains(p) && !w.calls.contains { $0.hasPrefix("activate \(p) ") } && w.calls.contains { $0.hasPrefix("activate \(te()) ") }, "\(w.calls)")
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
            // (The row's close as the session asks it, then a moment for its steps in the background: a kept app's close
            // watches its answer to its quit until its exit, so all of it lasts as long as that exit.)
            await e.closeOutOfSight(notes.id)
            await w.sleep(0.5)
            Diagnostics.echo = echo
            return (w.clock - t0, w.apps[np] != nil)
        }
        let took = r?.0 ?? 99
        let how = keeps ? "kept windows: taken home" : "closed first"
        check("row closed (\(how)): returned without waiting for its exit (\(Int(took * 1000)) ms), the app still finishing, asked once, forgotten at once",
              took < 1 && r?.1 == true && w.calls.filter { $0 == "terminate \(np)" }.count == 1 && e.hosts[notes.id] == nil && e.launched[np] == nil && e.exitingPids == [np]
              && (keeps || lines.contains { $0.contains("com.apple.Notes closed (closed)") && $0.contains("asked to quit") }), "\(took) \(w.calls) \(lines)")
        // (Its app placed back on its Desktop as Margin's quit does it, before the ask: its frame its own, never closed
        // when it keeps its windows. Closed first when it doesn't (macOS's default): its frame its own, then pressed
        // where it is in Margin's Space, closed before the ask.)
        if keeps {
            check("row closed (\(how)): given back as Margin's quit does it, before the ask (on its Desktop, its frame its own, never closed)",
                  w.spaces(window: nn) == [FakeHostWorld.desktop] && w.wins[nn]?.frame == original && !w.calls.contains("close \(nn)")
                  && w.assignments.last { $0.0 == np }?.1 == FakeHostWorld.desktop && (w.calls.firstIndex(of: frameCall(nn, original)) ?? Int.max) < at(w, "terminate \(np)"), "\(w.calls) \(w.assignments)")
        } else {
            check("row closed (\(how)): its frame its own, then its close button pressed in Margin's Space (never taken to its Desktop first), closed before the ask",
                  w.wins[nn] == nil && w.saved["com.apple.Notes"] == original && at(w, frameCall(nn, original)) >= 0 && at(w, frameCall(nn, original)) < at(w, "close \(nn)")
                  && at(w, "close \(nn)") < at(w, "terminate \(np)") && (w.assignments.firstIndex { $0.0 == np && $0.1 == FakeHostWorld.desktop } ?? Int.max) >= w.assignments.count - 1,
                  "\(w.calls) \(w.assignments)")
        }
        check("row closed (\(how)): nothing of it in Margin's Space (TextEdit's only, its app hidden), the marker has the app as asked", !w.inMargin.contains(nn) && w.hidden == [pid(w, "com.apple.TextEdit")] && clean(w)
              && HostMarker.read(marker)?.apps.contains { $0.pid == np && $0.quitAsked == true } == true, "\(w.inMargin) \(w.hidden) \(String(describing: HostMarker.read(marker)))")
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
        hostRun { await e.closeOutOfSight(notes.id); await w.sleep(0.5) } // (its answer to its quit still watched)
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
    // (2026-11-15: parked, given back to its Desktop, then asked to quit: 5 s, and its 561 read as a promotion).
    // (Pressed where it is, in Margin's Space, its launch let go only after: placed back on its Desktop first,
    // Accessibility couldn't press it from Margin's Space and it was never closed first, its quit waiting out its
    // watchdog: decisions/2026-12-18-route27-closing.md.) ----
    for path in ["parked", "shown"] {
        let (w, e, _) = world()
        _ = wired(e)
        var events: [HostEvent] = []
        e.onEvent = { events.append($0) }
        _ = open(e, faceTime)
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        w.axCurrentOnly = true
        if path == "parked" { w.axCurrentOnly = false; _ = open(e, notes); w.axCurrentOnly = true }
        check("iPad app at quit (\(path)): FaceTime \(path) before Margin quits", path == "parked" ? w.hidden.contains(p) && e.hosts[faceTime.id]?.phase == .parked : e.shown == faceTime.id)
        w.calls = []
        let t0 = w.clock
        var pressedIn: [UInt64]?
        w.onClose = { m in if m == n { pressedIn = w.spaces(window: n) } }
        let lines = said { hostRun { await e.quitAll() } }
        w.onClose = nil
        let took = w.clock - t0
        check("iPad app at quit (\(path)): its frame its own, then its window closed by its close button where it was, in Margin's Space (\(path == "parked" ? "its app shown again first" : "never moved")), before it was asked to quit, never on its Desktop",
              at(w, frameCall(n, original)) >= 0 && at(w, frameCall(n, original)) < at(w, "close \(n)") && at(w, "close \(n)") < at(w, "terminate \(p)")
              && pressedIn == [FakeHostWorld.marginSpace] && !w.assignments.contains { $0.0 == p && $0.1 == FakeHostWorld.desktop }, "\(String(describing: pressedIn)) \(w.assignments) \(w.calls)")
        check("iPad app at quit (\(path)): quit at once (\(Int(took * 1000)) ms in all, not its 5 s watchdog), its saved frame its own, no app left hidden, nothing left",
              took < 1 && w.apps[p] == nil && w.saved["com.apple.FaceTime"] == original && w.hidden.isEmpty && clean(w)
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
        let took = w.clock - t0, home = w.spaces(window: n)
        var out = w.apps[p] == nil ? 0.0 : -1
        while w.apps[p] != nil, w.clock - t0 < 10 { hostRun { await w.sleep(0.01) } }
        if out < 0 { out = w.clock - t0 }
        exits[keeps ? "kept" : "closed first"] = out
        check("close-first rule (\(keeps ? "keeps its windows: never closed, taken home" : "macOS's default: closed first")): Margin's quit \(Int(took * 1000)) ms, the app out \(Int(out * 1000)) ms after it",
              took < 1 && (keeps ? !w.calls.contains("close \(n)") && home == [FakeHostWorld.desktop] && w.assignments.last?.1 == FakeHostWorld.desktop
                                    && (w.calls.firstIndex(of: frameCall(n, original)) ?? Int.max) < at(w, "terminate \(p)") && out >= 5
                                 : at(w, "close \(n)") >= 0 && at(w, "close \(n)") < at(w, "terminate \(p)") && out < 1), "\(w.calls)")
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
        check("an AppKit app at quit (\(keeps ? "keeps its windows" : "macOS's default")): \(keeps ? "never closed first, taken home, asked to quit with it open" : "its frame its own, then closed by its close button, then asked to quit")",
              w.calls.contains("terminate \(p)") && w.apps[p] == nil && w.saved["com.apple.calculator"] == CGRect(x: 400, y: 300, width: 230, height: 408)
              && (w.calls.firstIndex(of: "frame \(n) 400,300 230×408 (moved)") ?? Int.max) < at(w, "terminate \(p)")
              && (keeps ? !w.calls.contains { $0.hasPrefix("close ") } && w.assignments.last?.1 == FakeHostWorld.desktop
                        : (w.calls.firstIndex(of: "frame \(n) 400,300 230×408 (moved)") ?? Int.max) < at(w, "close \(n)") && at(w, "close \(n)") < at(w, "terminate \(p)")), "\(w.calls)")
    }

    // ---- Margin's quit: every host given back at once, no app's exit waited for ----
    do {
        // TextEdit shown, Notes, FaceTime and Calculator parked (their apps hidden), a Safari window its copy made in the
        // Safari Margin started; the window server's bounds 300 ms late (each frame given back takes that: each was placed
        // at the page area, each is given back at the quit), Notes slow to finish its quit (3 s), Calculator's 5 s: the
        // quit is the slowest host's time, not their sum. (FaceTime's own exit as an AppKit app's: the close-first rule's
        // above.)
        let (w, e, marker) = world()
        w.uikit = []
        w.launchWindows = 0 // (Safari's windows: only those its copy makes)
        let copy = FakeSafariCopy(w) { w.running(bundleId: "com.apple.Safari").first?.pid }
        copy.wire(e)
        _ = wired(e)
        _ = open(e, .safariWindow(nil))
        w.launchWindows = 1
        for t in [faceTime, calculator, notes, textEdit] { _ = open(e, t) }
        w.frameLag = 0.3
        w.quitsAfter = ["com.apple.Notes": 3, "com.apple.calculator": 5]
        let started = Dictionary(uniqueKeysWithValues: ["com.apple.FaceTime", "com.apple.calculator", "com.apple.Notes", "com.apple.TextEdit", "com.apple.Safari"].map { ($0, pid(w, $0)) })
        let windows = Dictionary(uniqueKeysWithValues: ["com.apple.calculator", "com.apple.Notes"].map { ($0, window(w, $0)) })
        check("at once: (five hosts, TextEdit shown, the others parked)", e.hosts.count == 5 && e.shown == textEdit.id && w.hidden.count == 4, "\(e.hosts.keys) \(w.hidden)")
        w.calls = []
        let t0 = w.clock
        let lines = said { hostRun { await e.quitAll() } }
        let took = w.clock - t0
        // (Interleaved: by the second app's ask to quit, at least three hosts' windows had steps of theirs done.)
        let terminates = w.calls.indices.filter { w.calls[$0].hasPrefix("terminate") }
        let second = terminates.count > 1 ? terminates[1] : 0
        let touched = Set(w.calls[..<second].compactMap { c -> String? in
            let parts = c.split(separator: " ")
            guard ["move", "close", "fullScreen", "frame"].contains(String(parts[0])), parts.count >= 2 else { return nil }
            return String(parts[0] == "fullScreen" ? parts[parts.count - 1] : parts[1])
        })
        print("  (Margin's quit with five hosts: \(Int(took * 1000)) ms)")
        check("at once: the quit in \(Int(took * 1000)) ms, about one host's give-back (its frame's 300 ms), not their sum",
              took < 0.6 && took >= 0.3, "\(took) \(w.calls)")
        check("at once: the hosts' steps interleaved (\(touched.count) windows had steps done by the second app's ask to quit)", touched.count >= 3, "\(w.calls)")
        check("at once: no app's exit waited for: Notes and Calculator still quitting as it ends, said; TextEdit, FaceTime and Safari out",
              w.apps[started["com.apple.Notes"]!] != nil && w.apps[started["com.apple.calculator"]!] != nil && w.apps[started["com.apple.TextEdit"]!] == nil && w.apps[started["com.apple.FaceTime"]!] == nil
              && w.apps[started["com.apple.Safari"]!] == nil && lines.contains { $0.contains("still quitting on their own, not waited for: com.apple.Notes, com.apple.calculator") }, "\(lines.filter { $0.contains("quit:") })")
        check("at once: every window where it belongs: Notes' and Calculator's closed first at their own frames (none open), Safari's closed by its copy, no app left hidden, nothing left",
              windows.values.allSatisfy { w.wins[$0] == nil } && w.saved["com.apple.Notes"] == original
              && w.saved["com.apple.calculator"] == CGRect(x: 400, y: 300, width: 230, height: 408) && copy.closed.count == 1
              && w.hidden.isEmpty && clean(w) && w.inMargin.isEmpty && w.freezes == w.reveals, "\(w.calls)")
        let m = HostMarker.read(marker)
        check("at once: the marker has only the apps still quitting, as asked", Set(m?.apps.map(\.bundleId) ?? []) == ["com.apple.Notes", "com.apple.calculator"] && m?.apps.allSatisfy { $0.quitAsked == true } == true && m?.windows.isEmpty == true,
              "\(String(describing: m))")
        hostRun { await w.sleep(5) }
        check("at once: the slow apps out on their own after", w.apps[started["com.apple.Notes"]!] == nil && w.apps[started["com.apple.calculator"]!] == nil)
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

    // ---- full screen that fails (the single Space's admission refused): window mode ----
    do {
        let (w, e, _) = grouped()
        _ = wired(e)
        w.fail = ["dock", "fullScreen"] // (the Dock's add-tile refused; its AXFullScreen settable, but no full-screen Space ever comes)
        let r = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit"), p = pid(w, "com.apple.TextEdit")
        check("full screen fails: shown in window mode, fitted, out of full screen, no Space of its own", r == .shown(textEdit.id, placed: true) && e.mode(of: textEdit.id) == .window && e.hosts[textEdit.id]?.direct == nil
              && w.bounds(window: n) == page && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.wins[n]?.fullScreen == false && w.tiles.count == 1 && clean(w), "\(String(describing: r)) \(w.calls)")
        w.fail = []
        hostRun { await e.close(textEdit.id) }
        check("full screen fails: closed: its frame back, then quit", w.frameAtQuit["com.apple.TextEdit"] == original && w.apps[p] == nil && clean(w))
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
        // (What's queued run: an activation's look a moment later, its turn, then the barrier's, twice over.)
        func settle() {
            hostRun { await w.sleep(e.options.lookEvery * 5) }
            for _ in 0..<2 { _ = hostRun { await e.repairCutOrder(0) } }
        }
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
        // The person's window already full screen in a Space of its own: left alone (process placement never takes a
        // person's app: said to be open outside Margin).
        let (w, e, _) = world()
        w.jumpOnFullScreen = false
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        w.applyFullScreen(pid: p, window: n, true)
        let theirs = w.spaces(window: n) ?? []
        w.calls = []
        let r = open(e, textEdit)
        check("person's app already full screen in its own Space: not hosted, said why, its window never touched", { if case .failed(.outside, let why)? = r { return why.contains("already open outside Margin") }; return false }()
              && !w.calls.contains { $0.hasPrefix("move") || $0.hasPrefix("fullScreen") || $0.hasPrefix("frame") || $0.hasPrefix("tile") } && w.assignments.isEmpty && w.spaces(window: n) == theirs && w.wins[n]?.fullScreen == true && w.apps[p] != nil && !e.isHosted(textEdit.id), "\(String(describing: r)) \(w.calls)")
    }

    // ---- Open in Margin (the outside card's): the person's window on its Desktop taken into the single Space as a tile of
    // its own, given back alive when its row closes; one in full screen in a Space of its own, alone or in someone's
    // split, never taken or dismantled (its app only brought in front) ----
    do {
        let (w, e, _) = grouped()
        let p = w.start("com.apple.TextEdit", policy: .regular, windows: 1)
        let n = w.apps[p]!.windows[0]
        let result = hostRun { await e.open(app: textEdit, in: tiled(), marginWindow: FakeHostWorld.marginWindow,
                                            marginSpace: FakeHostWorld.marginSpace, takeOutside: true, wanted: { true }) }
        let hosted = result == .shown(textEdit.id, placed: true) && e.hosts[textEdit.id]?.window == n && e.hosts[textEdit.id]?.direct != nil && e.shown == textEdit.id
        hostRun { await e.close(textEdit.id) }
        check("Open in Margin: the person's window taken into the single Space; back on its Desktop alive, out of full screen, when its row closes",
              hosted && w.apps[p] != nil && !w.calls.contains("terminate \(p)") && w.spaces(window: n) == [FakeHostWorld.desktop]
              && w.wins[n]?.fullScreen == false && w.current == FakeHostWorld.marginSpace && w.assignments.isEmpty && clean(w),
              "\(String(describing: result)) \(w.calls)")
    }
    for split in [false, true] {
        let (w, e, _) = grouped()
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
        check("Open in Margin: the person's window in full screen in a Space of its own (\(split ? "in someone's split" : "alone")): never taken or dismantled, its app only brought in front",
              { if case .failed(.outside, _)? = result { return true }; return false }() && !e.isHosted(textEdit.id) && w.spaces(window: n) == [original]
              && w.wins[n]?.fullScreen == true && w.tiles[original]?.count == (split ? 2 : 1) && w.calls == ["frontmost \(pid)"] && w.assignments.isEmpty,
              "\(String(describing: result)) \(w.calls)")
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
        check("window mode: Margin's window leaving full screen: parked as it is (its app hidden, at the page area's frame), nothing shown", w.hidden.contains(pid(w, "com.apple.FaceTime")) && !w.shows(n) && w.wins[n]?.frame == page && e.shown == nil && h.above.last == .some(nil))
        let again = open(e, faceTime)
        check("window mode: shown again: back at the page area", again == .shown(faceTime.id, placed: true) && w.bounds(window: n) == page && h.above.last == .some(n))
        hostRun { await e.quitAll() }
    }

    // ---- the restore always runs before an app Margin started is quit, whatever the path ----
    let paths = ["closed while shown", "closed while parked", "Margin quits while shown", "Margin quits while parked", "parked as Margin left full screen, then quit",
                 "a failed switch that couldn't park it, then quit", "the next launch after a crash"]
    for path in paths {
        let (w, e, marker) = world()
        w.uikit = [] // (FaceTime's own exit as an AppKit app's: an iPad app's, the close-first rule's above)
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
            w.fail = ["AXHidden"] // (its app's hide refused)
            let r = open(e, notes)
            w.fail = []
            check("restore before quit: \(path): the switch failed, FaceTime still shown at the page area", { if case .failed? = r { return true }; return false }() && e.shown == faceTime.id && w.bounds(window: n) == page, "\(String(describing: r))")
            w.axCurrentOnly = true
            hostRun { await e.quitAll() }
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
        check("restore before quit: \(path): nothing left", w.hidden.isEmpty && clean(w) && !FileManager.default.fileExists(atPath: marker.path), "\(w.hidden) \(w.tiles)")
    }

    do {
        // A pid used again by another launch of the person's app: never moved or resized for the old one.
        let (w, _, marker) = world()
        let p = w.start("com.apple.mobilephone", policy: .regular, windows: 1)
        var m = HostMarker(pid: 1, marginSpace: FakeHostWorld.marginSpace)
        m.windows = [HostMarker.Window(number: w.apps[p]!.windows[0], pid: p, ownSafariWindow: false, appLaunchedAt: 5, mode: .window,
                                       bundleId: "com.apple.mobilephone", personApp: true, frame: CGRect(x: 1, y: 2, width: 300, height: 300), originalSpace: FakeHostWorld.desktop, frameChanged: true)]
        _ = m.write(marker)
        let next = HostEngine(system: w, marker: marker, pid: 2)
        hostRun { await next.recover() }
        check("crash: a marker's window of another launch (its pid used again): never moved or resized", !w.calls.contains { $0.hasPrefix("move") || $0.hasPrefix("frame") || $0.hasPrefix("terminate") } && !FileManager.default.fileExists(atPath: marker.path), "\(w.calls)")
    }
    check("host marker: a window-mode window's fields written and read back", {
        var m = HostMarker(pid: 3, marginSpace: 9)
        m.windows = [HostMarker.Window(number: 5, pid: 4, ownSafariWindow: false, mode: .window, bundleId: "b", personApp: true, frame: CGRect(x: 1, y: 2, width: 3, height: 4), originalSpace: 1, frameChanged: true, resizable: false)]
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
    m.windows = [HostMarker.Window(number: 5, pid: 4, ownSafariWindow: false)]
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
    check("host calls: the launch line", all.line(build: "26B131") == "private calls (host) on 26B131: host ok (12/12 functions and keys, 2/2 selectors, encodings ok); outside opens ok; tiles ok; panes active ok", all.line(build: "26B131"))
    check("host calls: the tiles on (their reads)", all.tiles && all.reasons["tiles"] == nil, "\(all)")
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
    do {
        let r = HostFakeResolver()
        r.frameworks.remove(.windowManagement)
        let a = HostCalls.evaluate(r, base: base)
        check("host calls: WindowManagement didn't open (the bridged destroy's delegate): the host off", !a.host && a.missing.contains(PrivateFramework.windowManagement.rawValue)
              && (a.reasons["host"] ?? "").contains("WindowManagement"), "\(a)")
    }
    for (part, off) in [("slot", { (b: inout PrivateCalls.Availability) in b.slot = false }), ("geometry", { $0.geometry = false }), ("spaces", { $0.spaces = false })] {
        var b = base
        off(&b)
        let a = HostCalls.evaluate(HostFakeResolver(), base: b)
        check("host calls: PrivateCalls' \(part) part off: the host off", !a.host && a.reasons["host"] == "the \(part) part is off", "\(a)")
    }
    let wrappers = HostPrivate(resolver: HostFakeResolver(), availability: all)
    check("host calls: the wrappers refuse under MARGIN_APP_TESTS", wrappers.refuses && wrappers.spaceType(5) == nil
          && !wrappers.destroyFullScreenSpace(5) && !wrappers.setCurrent(5, display: "Main")
          && !wrappers.launchDockless(URL(fileURLWithPath: "/Applications/TextEdit.app"), arguments: [], done: { _ in }) && wrappers.listen(pid: 1, heard: { _ in }) == nil
          && wrappers.tiles(of: 5) == nil && wrappers.values(of: 5) == nil)
    check("host calls: the real resolver finds nothing in a test", HostCalls.evaluate(RealPrivateResolver(), base: base).host == false)
}

// A full-screen ask the single Space's admission can't get (its app's full screen refused: the Dock's or Accessibility's),
// placed as an ordinary window instead, its admission tried again at its next show, once; an app that can't go full
// screen never asked; and a window-mode window's Accessibility element gone stale. (The route before macOS 27's asks
// into a window's own Space, its refusals there and its early path went with that route.)
func refusedFullScreenTests(world: () -> (FakeHostWorld, HostEngine, URL), grouped: () -> (FakeHostWorld, HostEngine, URL)) {
    let page = CGRect(x: 276, y: 41, width: 1228, height: 933)
    let textEdit = HostTarget.app("com.apple.TextEdit"), notes = HostTarget.app("com.apple.Notes")
    let faceTime = HostTarget.app("com.apple.FaceTime"), calculator = HostTarget.app("com.apple.calculator")
    func placed() -> HostPlacement { HostPlacement(page: page, area: FakeHostWorld.display) }
    func open(_ e: HostEngine, _ t: HostTarget) -> HostResult? {
        hostRun { await e.open(app: t, in: placed(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
    }
    func clean(_ w: FakeHostWorld) -> Bool { w.listsMarginOnly && w.ownerlessFullScreenSpaces() == [] && w.dropped == 0 && w.destroyedWithWindows == 0 && !w.frozen }
    func window(_ w: FakeHostWorld, _ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    final class Lines { var all: [String] = [] }
    func listen() -> (Lines, () -> Void) {
        let l = Lines(), echo = Diagnostics.echo
        Diagnostics.echo = { l.all.append($0) }
        return (l, { Diagnostics.echo = echo })
    }
    func said(_ l: Lines, _ what: String) -> Int { l.all.filter { $0.contains(what) }.count }
    // A member of the single Space: its window in full screen in Margin's Space, shown there.
    func member(_ w: FakeHostWorld, _ e: HostEngine, _ t: HostTarget, _ n: Int) -> Bool {
        e.hosts[t.id]?.direct != nil && e.shown == t.id && e.shownFillsPage && w.shows(n) && w.wins[n]?.fullScreen == true && w.spaces(window: n) == [FakeHostWorld.marginSpace]
    }
    // An ordinary window in Margin's Space at the page area (window mode).
    func ordinary(_ w: FakeHostWorld, _ e: HostEngine, _ t: HostTarget, _ n: Int) -> Bool {
        e.hosts[t.id]?.direct == nil && e.mode(of: t.id) == .window && e.shown == t.id && w.shows(n) && w.wins[n]?.fullScreen == false
            && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.bounds(window: n) == page
    }

    // ---- refused in Margin's Space, taken on a Desktop (Reminders, the real Mac 2026-11-28): its window opens in
    // Margin's Space, the current one; its process placed on its Desktop, asked there again: a member of the group ----
    do {
        let (w, e, _) = grouped()
        w.launchInCurrent = true // (its window opens in Margin's Space, the current one)
        w.desktopOnlyFullScreen = ["com.apple.TextEdit"] // (refused while its window is in a full-screen Space)
        var loading: [HostID?] = []
        e.loading = { loading.append($0) }
        let (lines, done) = listen()
        let r = open(e, textEdit)
        done()
        let n = window(w, "com.apple.TextEdit"), p = w.running(bundleId: "com.apple.TextEdit").first?.pid ?? 0
        check("refused in Margin's Space: an app that takes its full screen only on a Desktop ends a member of the group at the page area (not window mode)",
              r == .shown(textEdit.id, placed: true) && member(w, e, textEdit, n) && w.refusedAsks == 1,
              "\(String(describing: r)) \(w.refusedAsks) \(String(describing: w.wins[n])) \(w.calls)")
        let asks = w.calls.indices.filter { w.calls[$0] == "fullScreen true \(n)" }, toDesk = w.calls.firstIndex(of: "current \(FakeHostWorld.desktop)") ?? -1
        check("refused in Margin's Space: asked again once, from its Desktop: its process placed there (its window with it), that Desktop current, its app in front, then asked",
              asks.count == 2 && w.assignments.first.map { $0 == (p, FakeHostWorld.desktop) } == true && toDesk >= 0 && toDesk < asks[1]
              && w.calls[toDesk..<asks[1]].contains("frontmost \(p)"), "\(w.assignments) \(w.calls)")
        check("refused in Margin's Space: the loader from start to end, Margin's Space current at the end, nothing left",
              loading == [textEdit.id, nil] && w.current == FakeHostWorld.marginSpace && clean(w), "\(loading) \(w.current)")
        check("refused in Margin's Space: the log says its process was placed on its Desktop, once; no window mode",
              said(lines, "its process placed on its Desktop") == 1 && said(lines, "asked again") == 1 && said(lines, "window mode") == 0,
              "\(lines.all.filter { $0.contains("refused") || $0.contains("asked again") || $0.contains("window mode") })")
        hostRun { await e.quitAll() }
        check("refused in Margin's Space: given back at Margin's quit, nothing left", clean(w) && w.apps.isEmpty, "\(w.calls.suffix(10))")
    }

    // ---- refused everywhere: an ordinary window at the page area; tried again at the next show, once ----
    do {
        let (w, e, _) = grouped()
        w.fail = ["fullScreen"] // (its AXFullScreen is settable, but no full-screen Space ever comes)
        let r = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        check("refused everywhere: placed as an ordinary window at the page area (window mode), never failed, nothing left",
              r == .shown(textEdit.id, placed: true) && ordinary(w, e, textEdit, n) && w.calls.contains("fullScreen true \(n)") && clean(w), "\(String(describing: r)) \(w.calls)")
        w.fail = []
        _ = open(e, notes)
        let asks = w.calls.filter { $0 == "fullScreen true \(n)" }.count
        let back = hostRun { await e.show(textEdit.id) }
        check("refused everywhere: shown again, its admission tried again, and taken: a member of the single Space at the page area",
              back == .shown(textEdit.id, placed: true) && member(w, e, textEdit, n) && w.calls.filter { $0 == "fullScreen true \(n)" }.count > asks && clean(w),
              "\(String(describing: back)) \(String(describing: w.wins[n])) \(w.calls.suffix(12))")
        hostRun { await e.quitAll() }
    }
    do {
        let (w, e, _) = grouped()
        w.fail = ["fullScreen"]
        _ = open(e, textEdit)
        let n = window(w, "com.apple.TextEdit")
        _ = open(e, notes)
        let back = hostRun { await e.show(textEdit.id) }
        let tried = w.calls.filter { $0 == "fullScreen true \(n)" }.count
        _ = open(e, notes)
        let calls = w.calls.count
        let third = hostRun { await e.show(textEdit.id) }
        check("refused again at its next show: an ordinary window again; not tried a third time",
              back == .shown(textEdit.id, placed: true) && third == .shown(textEdit.id, placed: true) && ordinary(w, e, textEdit, n) && tried >= 2
              && !w.calls[calls...].contains { $0.hasPrefix("fullScreen true") }, "\(w.calls[calls...])")
        hostRun { await e.quitAll() }
    }

    // ---- tried again at its next show: parked, its window stayed in Margin's Space (its app hidden), so it's asked there,
    // the current Space, and taken (one taken only in the current Space too): its Desktop never made current ----
    do {
        let (w, e, _) = grouped()
        w.fail = ["fullScreen"]
        _ = open(e, textEdit)
        _ = open(e, notes)
        w.fail = []
        w.currentOnlyFullScreen = true
        let n = window(w, "com.apple.TextEdit")
        let (lines, done) = listen()
        w.calls = []
        let t0 = w.clock
        let back = hostRun { await e.show(textEdit.id) }
        let took = w.clock - t0
        done()
        check("tried again: asked where its parked window is, Margin's Space, taken at once: a member of the single Space in \(Int(took * 1000)) ms, its Desktop never made current",
              back == .shown(textEdit.id, placed: true) && member(w, e, textEdit, n) && w.calls.filter { $0 == "fullScreen true \(n)" }.count == 1
              && !w.calls.contains("current \(FakeHostWorld.desktop)") && w.current == FakeHostWorld.marginSpace && took < 1 && said(lines, "asked again") == 0 && clean(w),
              "\(String(describing: back)) \(took) \(w.calls) \(lines.all.filter { $0.contains("TextEdit") })")
        hostRun { await e.quitAll() }
    }
    // ---- ...refused there again: an ordinary window, and Margin's Space current (never left on its Desktop) ----
    do {
        let (w, e, _) = grouped()
        w.fail = ["fullScreen"]
        _ = open(e, textEdit)
        _ = open(e, notes)
        let back = hostRun { await e.show(textEdit.id) }
        check("tried again, refused again: an ordinary window in the page area, Margin's Space current",
              back == .shown(textEdit.id, placed: true) && ordinary(w, e, textEdit, window(w, "com.apple.TextEdit")) && w.current == FakeHostWorld.marginSpace,
              "\(String(describing: back)) \(w.current)")
        hostRun { await e.quitAll() }
    }

    // ---- a true window-mode app: unchanged (never asked into full screen, nothing tried again) ----
    do {
        let (w, e, _) = grouped()
        let (lines, done) = listen()
        let r = open(e, calculator)
        _ = open(e, notes)
        let back = hostRun { await e.show(calculator.id) }
        done()
        let n = window(w, "com.apple.calculator")
        check("window mode app (Calculator) beside the single Space: window mode, never asked into full screen, nothing tried again at its next show",
              r == .shown(calculator.id, placed: true) && back == .shown(calculator.id, placed: true) && e.mode(of: calculator.id) == .window && e.hosts[calculator.id]?.direct == nil
              && w.shows(n) && !w.calls.contains { $0.hasPrefix("fullScreen true \(n)") } && said(lines, "tried again") == 0 && said(lines, "refused") == 0, "\(w.calls)")
        hostRun { await e.quitAll() }
    }

    // ---- a window-mode window's Accessibility element gone stale after a park: found again, placed ----
    do {
        let (w, e, _) = world()
        let (lines, done) = listen()
        _ = open(e, faceTime)
        _ = open(e, notes)
        let n = window(w, "com.apple.FaceTime")
        w.axStale.insert(n) // (its element gone stale while its app was hidden)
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
func session1405Tests(world: () -> (FakeHostWorld, HostEngine, URL), grouped: () -> (FakeHostWorld, HostEngine, URL),
                      asked: () -> (FakeHostWorld, HostEngine, URL)) {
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
        // with nothing shown (its app hidden), its item kept. Never a Space made current, never a window moved.)
        check("window ordered out: a window-mode window off screen in Margin's Space (the current one), Margin's window on screen: not at the first read; no Space made current ever; brought forward once a rung (activated, a reopen), then parked with nothing shown; said once each",
              first && !w.calls[mark...].contains { $0.hasPrefix("current") } && w.calls[mark...].filter { $0 == "activate \(p) \(n)" }.count == 1 && w.calls[mark...].filter { $0 == "reopen \(p)" }.count == 1
              && !w.calls[mark...].contains { $0.hasPrefix("move") } && w.hidden.contains(p) && e.hosts[faceTime.id]?.phase == .parked && e.shown == nil && e.isHosted(faceTime.id)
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
        w.uikit = [] // (FaceTime's own exit as an AppKit app's: an iPad app's, windowModeTests' close-first rule)
        w.onLaunch = { p in if let n = w.apps[p]?.windows.first { w.wins[n]?.frame = FakeHostWorld.display } } // (its window the display's whole size)
        w.fail = ["frame"]
        let (lines, done) = listen()
        let r = open(e, faceTime)
        w.onLaunch = nil
        let p = pid(w, "com.apple.FaceTime"), n = window(w, "com.apple.FaceTime")
        check("unfitted: a window-mode window whose frame can't be set, at the display's size over Margin's sidebar: not shown (kept out of sight: its app hidden, still hosted), said",
              { if case .failed(.place, _)? = r { return true }; return false }() && e.shown == nil && e.isHosted(faceTime.id) && w.hidden.contains(p) && !w.shows(n)
              && said(lines, "over Margin's sidebar): kept out of sight, tried again at its next show") >= 1, "\(String(describing: r)) \(String(describing: w.wins[n])) \(w.calls)")
        w.fail = []
        let back = hostRun { await e.show(faceTime.id) }
        done()
        check("unfitted: its next show tries again: placed at the page area", back == .shown(faceTime.id, placed: true) && w.bounds(window: n) == page && w.shows(n) && e.shown == faceTime.id, "\(String(describing: back))")
        hostRun { await e.quitAll() }
        check("unfitted: quit: its own frame given back before it's quit", w.frameAtQuit["com.apple.FaceTime"] == FakeHostWorld.display && w.apps[p] == nil, "\(w.frameAtQuit) \(w.calls.suffix(6))")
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
        let (w, e, _) = asked() // (its window a member of the single Space by the full-screen ask: its toolbar strip with it)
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
              strip != 0 && model?.quick.isEmpty == true && model?.windows[strip]?.kind == .strip && w.wins[strip]?.spaces == spaces
              && e.hosts[textEdit.id]?.direct != nil && w.wins[n]?.fullScreen == true && w.spaces(window: n) == [FakeHostWorld.marginSpace],
              "\(String(describing: model?.quick)) \(String(describing: model?.windows[strip])) \(String(describing: w.wins[strip])) \(String(describing: spaces))")
        check("quick on its way: held while its answer may come", e.quickOnItsWay)
        w.clock += HostEngine.quickPendingLimit + 1
        check("quick on its way: an answer that never came (its session gone): no longer held, adoption not stopped for good", !e.quickOnItsWay)
        e.quickPending = 0
        w.current = FakeHostWorld.marginSpace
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
        let meanwhile = e.wokenWindows(bundleId: "com.apple.Safari")
        check("woken: a link on its way to a quick window: no new window counted as the wake's meanwhile", meanwhile == 0, "\(meanwhile)")
        e.quickWindows = [quick]
        e.quickPending = 0
        let woken = newWindow()
        w.calls = []
        e.poll()
        let after = e.wokenWindows(bundleId: "com.apple.Safari")
        check("woken: the quick window known by its number: never counted; the wake's window that comes after: counted, both left where they are",
              after == 1 && w.spaces(window: quick) == [FakeHostWorld.marginSpace] && w.spaces(window: woken) == [FakeHostWorld.marginSpace]
              && !w.calls.contains { $0.hasPrefix("move \(quick) ") || $0.hasPrefix("move \(woken) ") }, "\(after) \(w.calls)")
        e.releaseWoken(bundleId: "com.apple.Safari")
    }

    // ---- A: a window opened only to wake a profile, counted as it comes (left where it is: no private Space) ----
    do {
        let (w, e, _) = world()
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
        w.calls = []
        let woken = newWindow()
        e.poll()
        let one = e.wokenWindows(bundleId: "com.apple.Safari")
        _ = newWindow() // (one more after it: the person's, never counted, its press's budget spent)
        e.poll()
        let still = e.wokenWindows(bundleId: "com.apple.Safari")
        check("woken: the window an app opens only to wake a profile: counted at the next look, once (its press's); nothing of the app's moved (its window before, the woken one, one after)",
              one == 1 && still == 1 && w.spaces(window: woken) == [FakeHostWorld.marginSpace] && w.spaces(window: theirs) == [FakeHostWorld.desktop]
              && !w.calls.contains { $0.hasPrefix("move ") }, "\(one) \(still) \(w.calls)")
        w.closeWindow(woken)
        e.releaseWoken(bundleId: "com.apple.Safari")
        check("woken: closed and released: nothing counted any more", e.wokenWindows(bundleId: "com.apple.Safari") == 0)
        hostRun { await e.quitAll() }
    }
    do {
        // A profile woken with one of its app's windows hosted in full screen (Margin's Safari, its window a member of the
        // single Space): its menu pressed on the Desktop under the freeze (in Margin's Space, which holds that app's tile,
        // the window it opened went into full screen in a Space of its own and macOS slid there: 2026-12-10 20:33:34).
        // The Desktop current at the press, the window counted as it's listed, Margin's Space current again before the
        // screen is revealed; none hosted so: pressed where it is.
        do {
            let (w, e, _) = world()
            let (lines, done) = listen()
            let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
            var at: UInt64?
            e.hideWoken(bundleId: "com.apple.Safari")
            var plainWindow = 0
            let plain = hostRun { await e.pressAway(bundleId: "com.apple.Safari") {
                at = w.current
                plainWindow = w.nextWindow
                w.nextWindow += 1
                w.wins[plainWindow] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
                w.apps[sp]?.windows.append(plainWindow)
                return true
            } }
            let counted = e.wokenWindows(bundleId: "com.apple.Safari")
            check("woken, none of its app's windows hosted in full screen: pressed where it is, never on the Desktop, no freeze, its window counted, left where it is",
                  plain == true && at == FakeHostWorld.marginSpace && w.freezes == 0 && counted == 1 && w.spaces(window: plainWindow) == [FakeHostWorld.marginSpace]
                  && said(lines, "its menu pressed on the Desktop") == 0, "\(w.calls.suffix(6))")
            done()
            hostRun { await e.quitAll() }
        }
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        let hosted = open(e, .safariWindow(nil))
        let sp = pid(w, "com.apple.Safari")
        check("woken: (Margin's Safari window hosted in full screen, a member of the single Space)",
              hosted == .shown(HostTarget.safariWindow(nil).id, placed: true) && e.mode(of: HostTarget.safariWindow(nil).id) == .fullScreen
              && e.hosts[HostTarget.safariWindow(nil).id]?.direct != nil, "\(String(describing: hosted)) \(w.calls)")
        let (lines, done) = listen()
        var at: UInt64?
        func woken() -> Int {
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
            w.apps[sp]?.windows.append(n)
            return n
        }
        let freezes = w.freezes
        e.hideWoken(bundleId: "com.apple.Safari")
        var made = 0
        let pressed = hostRun { await e.pressAway(bundleId: "com.apple.Safari") { at = w.current; made = woken(); return true } }
        check("woken, one of its app's windows hosted in full screen: pressed on the Desktop under the freeze, its window counted as it was listed, Margin's Space current again before the reveal",
              pressed == true && at == FakeHostWorld.desktop && made > 0 && e.wokenWindows(bundleId: "com.apple.Safari") == 1 && w.current == FakeHostWorld.marginSpace
              && w.freezes == freezes + 1 && !w.frozen && said(lines, "its window listed") == 1, "\(w.calls.suffix(8)) \(lines.all.suffix(3))")
        e.hideWoken(bundleId: "com.apple.Safari")
        let nothing = hostRun { await e.pressAway(bundleId: "com.apple.Safari") { at = w.current; return true } }
        check("woken, a press that opened nothing within the wait: Margin's Space current again all the same, revealed",
              nothing == true && at == FakeHostWorld.desktop && w.current == FakeHostWorld.marginSpace && !w.frozen && said(lines, "no window within") == 1, "\(lines.all.suffix(3))")
        let refused = hostRun { await e.pressAway(bundleId: "com.apple.Safari") { false } }
        check("woken, a press refused: said so, Margin's Space current again, revealed",
              refused == false && w.current == FakeHostWorld.marginSpace && !w.frozen && said(lines, "the menu not pressed") == 1, "\(lines.all.suffix(3))")
        done()
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        // Margin's quit with the Safari it started a member of the single Space and its copy not linked (an install
        // reloading the extension: "normal not asked of its copy (not linked)", its return refused, the real Mac 2026-12-18
        // 23:50:03): that Safari is asked to quit all the same, never left running after Margin.
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        let hosted = open(e, .safariWindow(nil))
        let sp = pid(w, "com.apple.Safari")
        check("quit, Margin's Safari a member: (hosted in full screen, a member)",
              hosted == .shown(HostTarget.safariWindow(nil).id, placed: true) && e.hosts[HostTarget.safariWindow(nil).id]?.direct != nil, "\(String(describing: hosted))")
        copy.answersFullScreen = false
        copy.exitWorks = false
        let (lines, done) = listen()
        hostRun { await e.quitAll() }
        check("quit, Margin's Safari a member whose return was refused (its copy not linked): asked to quit all the same, once",
              w.calls.filter { $0 == "terminate \(sp)" }.count == 1 && said(lines, "the Safari Margin started (pid \(sp)) asked to quit") == 1,
              "\(w.calls.suffix(10)) \(lines.all.suffix(4))")
        done()
        withExtendedLifetime(copy) {}
    }
    do {
        // The preview card with Safari's main window a member: Safari opens the card's window in full screen, in a Space
        // of its own (as it does any new window while its main one is full screen), and the copy's ask out comes while it's
        // still on its way in and does nothing. Asked again by Accessibility, it's out, and the card is shown in window
        // mode in Margin's Space (every card failed, the real Mac 2026-12-19 00:00:20 and 00:06:57).
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        let main = HostTarget.safariWindow(nil), peek = HostTarget.safariWindow(nil, .card)
        let hosted = open(e, main)
        check("card from a member: (main hosted in full screen, a member)", hosted == .shown(main.id, placed: true) && e.hosts[main.id]?.direct != nil, "\(String(describing: hosted))")
        copy.opensFullScreen = true
        copy.ignoresExits = 1
        // (Minimized, a window isn't listed by the window server at all on 27.3: its owner reads as none.)
        w.ownerRead = { [unowned w] n, pid in n > 0 && w.wins[n]?.minimized == true ? nil : pid }
        // (Main shows through Margin's page area: a picture of its page asked first, for the screen's cover over the card
        // window's ask to hold it; that Space and the Desktop showed ~2 s with no cover, the real Mac 2026-12-19.)
        var steps: [String] = []
        e.prepareScreenCover = { steps.append("picture") }
        e.screenCover = { on in steps.append(on ? "cover" : "uncover"); return on }
        let (lines, done) = listen()
        let card = CGRect(x: 374, y: 106, width: 1032, height: 803)
        let r = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [HostExtra(target: peek, role: .card, rect: card)], focused: peek.id,
                                            in: placed(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        let n = e.hosts[peek.id]?.window ?? 0
        let shownCard: Bool = { if case .shown? = r[peek.id] { return true }; return false }()
        check("card from a member: opened in its own full-screen Space, the copy's ask out not taken, asked again by Accessibility: shown in window mode in Margin's Space",
              shownCard && n > 0 && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.wins[n]?.fullScreen == false && e.hosts[peek.id]?.mode == .window
              && copy.fullScreens.contains { $0.hasSuffix(" off") } && w.calls.contains("fullScreen false \(n)")
              && said(lines, "at ask 2") == 1 && said(lines, "placement declined") == 0 && e.hosts[main.id]?.direct != nil,
              "\(r) \(String(describing: w.spaces(window: n))) \(copy.fullScreens) \(w.calls.suffix(12)) \(lines.all.suffix(6))")
        check("card from a member: its main page's picture asked before the screen's cover over its window's ask, the cover let go after",
              steps.first == "picture" && steps.dropFirst().first == "cover" && steps.last == "uncover" && steps.filter { $0 == "picture" }.count == 1, "\(steps)")
        // Its own title bar and toolbar (a normal window's, 52 pt) lie under the theme's card bar, its page in the card's
        // page (they showed under Margin's bar, the real Mac 2026-12-19).
        let underBar = CGRect(x: card.minX, y: card.minY - 52, width: card.width, height: card.height + 52)
        check("card from a member: its window's toolbar under the card's bar, its page in the card's page",
              w.wins[n]?.frame.map { HostLayout.near($0, underBar, within: 1) } == true, "\(String(describing: w.wins[n]?.frame)) \(underBar)")
        // Closed, the card's window is parked over main, out of sight: on 27 a window-mode window is drawn over the
        // member whatever the order (left over the page, empty, the real Mac 00:23:10). Moved aside, past its display's
        // right edge under Margin's frame: minimized, it showed in the Dock (Tirth, 2026-12-19). Shown again, at its rect.
        let display = FakeHostWorld.display
        var shown = placed()
        shown.display = display
        let asideR = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [], focused: main.id,
                                                 in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        check("card from a member: closed: its window parked, moved aside past its display's right edge (not minimized), main still shown a member",
              e.hosts[peek.id]?.phase == .parked && w.wins[n]?.minimized != true && !w.calls.contains("minimize \(n)")
              && w.wins[n]?.frame?.minX == display.maxX - 1 && e.hosts[main.id]?.direct != nil
              && said(lines, "its window \(n) moved aside, past its display's right edge") == 1, "\(asideR) \(String(describing: w.wins[n]?.frame)) \(w.calls.suffix(8)) \(lines.all.suffix(4))")
        // Put back on the display by macOS (it did, as a split's pane window went into its own full-screen Space and
        // back, the real Mac 02:42): parked aside again at the next poll.
        w.wins[n]?.frame = CGRect(x: 480, y: 67, width: 1032, height: 855)
        let (heard, heardDone) = listen()
        for _ in 0..<3 { e.poll(); hostRun { await w.sleep(0.25) } }
        check("card from a member: parked aside, put back in sight: parked aside again by the poll",
              w.wins[n]?.frame?.minX == display.maxX - 1 && w.wins[n]?.minimized != true && e.hosts[peek.id]?.phase == .parked
              && said(heard, "parked aside, back in sight at 480,67: parked again") == 1 && said(heard, "its window \(n) moved aside") == 1,
              "\(String(describing: w.wins[n]?.frame)) \(heard.all.suffix(4))")
        heardDone()
        let backR = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [HostExtra(target: peek, role: .card, rect: card)], focused: peek.id,
                                                in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        let shownBack: Bool = { if case .shown? = backR[peek.id] { return true }; return false }()
        check("card from a member: shown again from aside: the same window, at the card's rect again",
              shownBack && e.hosts[peek.id]?.window == n && w.wins[n]?.frame.map { HostLayout.near($0, underBar, within: 1) } == true
              && w.spaces(window: n) == [FakeHostWorld.marginSpace], "\(backR) \(String(describing: w.wins[n]?.frame))")
        // Another display on each side: nowhere aside it'd be out of sight. Minimized; shown again, restored first.
        w.displays = [display, display.offsetBy(dx: display.width, dy: 0), display.offsetBy(dx: -display.width, dy: 0)]
        let closedR = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [], focused: main.id,
                                                  in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        check("card from a member: closed, another display on each side: its window parked, minimized, main still shown a member",
              e.hosts[peek.id]?.phase == .parked && w.wins[n]?.minimized == true && w.calls.contains("minimize \(n)") && e.hosts[main.id]?.direct != nil
              && said(lines, "its window \(n) not moved aside") == 1
              && said(lines, "parked over another window of its app shown: its window \(n) minimized") == 1, "\(closedR) \(w.calls.suffix(8)) \(lines.all.suffix(4))")
        let again = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [HostExtra(target: peek, role: .card, rect: card)], focused: peek.id,
                                                in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        let shownAgain: Bool = { if case .shown? = again[peek.id] { return true }; return false }()
        check("card from a member: shown again: its window restored, in Margin's Space, the same window",
              steps.filter { $0 == "picture" }.count == 1 && shownAgain && e.hosts[peek.id]?.window == n && w.wins[n]?.minimized == false && w.calls.contains("restore \(n)") && w.spaces(window: n) == [FakeHostWorld.marginSpace]
              && said(lines, "minimized as it was parked restored") == 1, "\(again) \(w.calls.suffix(8)) \(lines.all.suffix(4))")
        // A split's pane next, the card parked: Safari opens its window in full screen too, out onto its Desktop; its
        // process is assigned to Margin's Space already (the card's), and assigned there again macOS moves nothing (the
        // real Mac 02:42:13, "process placement did not reach"). Assigned to that Desktop first, then back: it arrives.
        // (The pane in window mode, the fallback a declined admission takes: a pane taken in as a tile has its own checks,
        // `paneTileTests`.)
        e.options.paneTiles = false
        w.displays = nil
        w.assignSameMovesNothing = true
        w.assignedTo[pid(w, "com.apple.Safari")] = FakeHostWorld.marginSpace
        _ = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [], focused: main.id,
                                        in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
        let pane = HostTarget.safariWindow(nil, .pane(1))
        let right = CGRect(x: 760, y: 60, width: 700, height: 850)
        let before = w.assignments.count
        var bands: [CGFloat?] = []
        // (Margin's window: a room of 40 above its page area, so Safari's 52 makes a strip of 12; it answers the move.)
        var strip: CGFloat = 0
        e.onBand = { window, band in
            guard window == FakeHostWorld.marginWindow else { return 0 }
            bands.append(band)
            let was = strip
            strip = band.map { max(0, $0 - 40) } ?? 0
            return strip - was
        }
        let paneR = hostRun { await e.setLayout(main: main, mainRect: CGRect(x: 50, y: 60, width: 700, height: 850), extras: [HostExtra(target: pane, role: .pane, rect: right)],
                                                focused: pane.id, in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        let p = e.hosts[pane.id]?.window ?? 0
        let paneShown: Bool = { if case .shown? = paneR[pane.id] { return true }; return false }()
        let sp = pid(w, "com.apple.Safari")
        let assigned = w.assignments.dropFirst(before).filter { $0.0 == sp }.map(\.1)
        check("split pane after the card: its window out of its own full-screen Space, its process assigned to its Desktop first and then Margin's Space: shown in Margin's Space",
              paneShown && p > 0 && w.spaces(window: p) == [FakeHostWorld.marginSpace] && e.hosts[pane.id]?.mode == .window
              && assigned.suffix(2).last == FakeHostWorld.marginSpace && assigned.count >= 2 && assigned[assigned.count - 2] != FakeHostWorld.marginSpace
              && said(lines, "assigned to Margin's Space already: assigned to its window's Desktop") == 1,
              "\(paneR) \(assigned) \(String(describing: w.spaces(window: p))) \(lines.all.suffix(6))")
        // Its own title bar and toolbar under Margin's window above the pane (the page's strip below them), its page in
        // the pane: Margin's window told the band as the layout began.
        // (Its rect the page's from before the strip: placed below the strip from the start, never a failed place first.)
        // (Its top never above Margin's content area's: macOS keeps it there.)
        let paneUnder = HostLayout.underBar(CGRect(x: right.minX, y: right.minY + 12, width: right.width, height: right.height - 12), chrome: 52, top: shown.area.minY)
        check("split pane: Safari's toolbar room said to Margin's window, its window's toolbar above the pane below the strip, its page in it",
              !bands.isEmpty && bands.allSatisfy { $0 == 52 } && w.wins[p]?.frame.map { HostLayout.near($0, paneUnder, within: 1) } == true
              && !lines.all.contains { $0.contains("pane") && $0.contains("didn't take its place") },
              "\(bands) \(String(describing: w.wins[p]?.frame)) \(lines.all.suffix(4))")
        _ = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [], focused: main.id,
                                        in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
        check("split pane: the split gone, no band", bands.last == .some(nil), "\(bands)")
        done()
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        // Safari's main shown in window mode (its admission into the group declined: a fallback): its toolbar lies under
        // Margin's window as a pane's does, the band said once its mode is known, its window placed under it from then,
        // its top never above Margin's content area's.
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        // (Its admission declined: no direct tile for it here, so it's placed in window mode, as a declined one is.)
        e.options.directTiles = false
        var bands: [CGFloat?] = []
        e.onBand = { window, band in if window == FakeHostWorld.marginWindow { bands.append(band) }; return 0 }
        let main = HostTarget.safariWindow(nil)
        let hosted = open(e, main)
        let n = e.hosts[main.id]?.window ?? 0
        let page = placed().page
        let under = HostLayout.underBar(page, chrome: 52, top: placed().area.minY)
        check("main in window mode (a fallback): the band said once it's known, its window's toolbar above its page",
              hosted == .shown(main.id, placed: true) && e.hosts[main.id]?.direct == nil && e.hosts[main.id]?.mode == .window
              && bands.last == .some(52) && w.wins[n]?.frame.map { HostLayout.near($0, under, within: 1) } == true,
              "\(String(describing: hosted)) \(String(describing: e.hosts[main.id]?.mode)) \(bands) \(String(describing: w.wins[n]?.frame)) \(under)")
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        // A split laid out before its main is open (a split restored at launch, or one picked whose main isn't open):
        // main is admitted into the group at its own pane, a tile with no toolbar, the pane a tile beside it. Main was
        // refused the group during a layout of several, went to window mode with Safari's toolbar in sight, and its
        // process placement failed with a Safari started with a Dock icon (the real Mac 2026-12-19 02:53:08).
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        let main = HostTarget.safariWindow(nil), pane = HostTarget.safariWindow(nil, .pane(1))
        let left = CGRect(x: 50, y: 60, width: 700, height: 850), right = CGRect(x: 760, y: 60, width: 700, height: 850)
        var shown = placed()
        shown.display = FakeHostWorld.display
        let (lines, done) = listen()
        var loadings: [HostID?] = []
        e.loading = { loadings.append($0) }
        let r = hostRun { await e.setLayout(main: main, mainRect: left, extras: [HostExtra(target: pane, role: .pane, rect: right)],
                                            focused: main.id, in: shown, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        let mainShown: Bool = { if case .shown? = r[main.id] { return true }; return false }()
        let paneShown: Bool = { if case .shown? = r[pane.id] { return true }; return false }()
        let mainAt = e.hosts[main.id].flatMap { w.bounds(window: $0.window) }, paneAt = e.hosts[pane.id].flatMap { w.bounds(window: $0.window) }
        check("split laid out before its main is open: main admitted into the group at its pane (a member, no window mode), the pane a tile beside it",
              mainShown && paneShown && e.hosts[main.id]?.direct != nil && e.hosts[main.id]?.mode != .window
              && e.hosts[pane.id]?.direct != nil && e.hosts[pane.id]?.mode != .window
              && mainAt.map { HostLayout.near($0, left, within: 1) } == true && paneAt.map { HostLayout.near($0, right, within: 1) } == true
              && w.laidTooSmall.isEmpty
              && !lines.all.contains { $0.contains("\(main.id) native result ordinary") } && said(lines, "a split's main not open yet: opened alone first") == 1,
              "\(r) \(String(describing: e.hosts[main.id]?.mode)) \(String(describing: mainAt)) \(String(describing: paneAt)) \(w.laidTooSmall) \(lines.all.filter { $0.contains("native result") || $0.contains("failed") }.suffix(6))")
        // (One loader from main's open to the layout's end: never "loading done" between main's open alone and its pane's
        // (the real Mac, 2026-12-19: done, then loading again 0–36 ms after, in 25 of 30 split restores: a blink).)
        check("split laid out before its main is open: its loader up from main's open to the whole layout's end, never done between",
              loadings.first == .some(main.id) && loadings.contains(.some(pane.id)) && loadings.last == .some(nil) && loadings.filter { $0 == nil }.count == 1,
              "\(loadings)")
        done()
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
    }
    do {
        // The card's window never out of its own full-screen Space (every ask out not taken): the card fails, and the
        // person is never left on Safari's Space: Margin's shown again, its window in front (Tirth: "it opened safari
        // outside", the real Mac 2026-12-18 23:43:33).
        let (w, e, _) = grouped()
        w.launchWindows = 0
        let copy = FakeSafariCopy(w) { pid(w, "com.apple.Safari") }
        copy.wire(e)
        e.requestRoleWindow = { p, _ in copy.request(p) }
        let main = HostTarget.safariWindow(nil), peek = HostTarget.safariWindow(nil, .card)
        _ = open(e, main)
        copy.opensFullScreen = true
        copy.exitWorks = false
        w.fail.insert("exitFullScreen")
        let (lines, done) = listen()
        let card = CGRect(x: 374, y: 106, width: 1032, height: 803)
        let r = hostRun { await e.setLayout(main: main, mainRect: nil, extras: [HostExtra(target: peek, role: .card, rect: card)], focused: peek.id,
                                            in: placed(), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) } ?? [:]
        let failedCard: Bool = { if case .failed? = r[peek.id] { return true }; return false }()
        // (Its window brought in front by `makeFront`: the stand-in has no process of Margin's own to take it.)
        check("card never out of its own Space: failed, Margin's Space current again, its window asked in front, main still a member",
              failedCard && w.current == FakeHostWorld.marginSpace && w.activeCalls.contains { $0.hasPrefix("makeFront ") }
              && said(lines, "its open failed away from Margin's Space") == 1 && said(lines, "Margin's Space shown again") == 1
              && e.hosts[main.id]?.direct != nil,
              "\(r) current \(w.current) \(w.activeCalls.suffix(3)) \(lines.all.suffix(6))")
        done()
        hostRun { await e.quitAll() }
        withExtendedLifetime(copy) {}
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
        // Looked for by the session while it waits for the profile's link (an open under way holds the poll off): counted
        // at that look (the press's evidence that it took), left where it is (process placement never parks it out of
        // sight: no private Space). Nothing counted before the window is there.
        let (w, e, _) = world()
        let sp = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        e.hideWoken(bundleId: "com.apple.Safari")
        let none = e.wokenWindows(bundleId: "com.apple.Safari")
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: sp, spaces: [w.current])
        w.apps[sp]?.windows.append(n)
        w.calls = []
        let one = e.wokenWindows(bundleId: "com.apple.Safari") // (no poll: as during an open)
        check("woken: looked for between polls (an open under way): the window counted at once, left where it is; none before it came",
              none == 0 && one == 1 && w.spaces(window: n) == [FakeHostWorld.marginSpace] && w.calls.isEmpty && e.appRuns(bundleId: "com.apple.Safari") == true && e.appRuns(bundleId: "com.apple.Notes") == false,
              "\(none) \(one) \(String(describing: w.wins[n])) \(w.calls)")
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
        // Margin's Safari told apart by its own launch (process placement takes only that one): one this Margin didn't
        // start (a Margin before this one may have, with the same arguments: they aren't read) isn't; none running: nil.
        let (w, e, _) = world()
        check("restart: no Safari running: nothing read", e.safariRun() == nil)
        let p = w.start("com.apple.Safari", policy: .accessory, windows: 1)
        let earlier = e.safariRun()
        w.quitNow(p)
        let mine = hostRun { await e.start(bundleId: "com.apple.Safari") }??.pid ?? 0
        let started = e.safariRun()
        check("restart: a Safari this Margin started is Margin's; one it didn't start isn't",
              mine != 0 && started == HostSafariRun(pid: mine, hosting: true, hosted: false) && earlier == HostSafariRun(pid: p, hosting: false, hosted: false),
              "\(String(describing: started)) \(String(describing: earlier))")
        hostRun { await e.quitAll() }
    }
}
