// What the host engine (HostEngine.swift) runs on: the system's (RealHostSystem), or a test's stand-in. Every
// write here is to a window Margin hosts or a Space Margin made or was given. The one window Accessibility moves or
// resizes is a window-mode host's (`setFrame`), and only after the engine recorded its frame, which it gives back
// before that window leaves Margin's Space and before its app is quit (apps save their frames). Nothing posts a click;
// the one key posted is one Margin's guard took from a hosted Safari window (⌘P, ⌘S), passed on to it as pressed
// (`passKey`).

import AppKit
import ApplicationServices
import os

// Recheck the exact document on the AX queue, including after AX calls that
// can block. A main-thread check made before entering that queue can go stale.
nonisolated struct NativeFocus: Sendable {
    let launch: HostApp
    let window: Int
    let tile: UInt64
    let source: UInt64
    let shell: UInt64
    var groupBase: UInt64?

    // LaunchServices can omit a running accessory app for one lookup during
    // a Space change. Retry only a missing record or time, never a mismatch.
    // Never substitute a previous sample for a current one.
    static func currentLaunch(_ expected: HostApp, read: () -> HostApp?) -> HostApp? {
        guard expected.launchedAt != nil else { return nil }
        let first = read()
        if let first, first.pid != expected.pid || first.bundleId != expected.bundleId || first.launchedAt != nil {
            return first
        }
        return read()
    }

    func matches(pid: pid_t, window number: Int, app: HostApp?, spaces: [UInt64]?,
                 tiles: [UInt64]?, document: Int?, pair: (current: UInt64, owner: pid_t)?) -> Bool {
        guard pid == launch.pid, number == window, launch.identifies(app), spaces == [source],
              document == window, pair?.current == source else { return false }
        if let groupBase {
            return source == shell && groupBase != tile && tiles?.first == groupBase && tiles?.contains(tile) == true
        }
        return tiles == [tile] && pair?.owner == pid
    }
}

// A launch focus request can wait behind another AX operation. Check
// launch, document, display selection and recent user input on that queue.
nonisolated struct DesktopFocus: Sendable {
    let launch: HostApp
    let window: Int
    let desktop: UInt64
    let shell: UInt64
    let started: Double
    // The shell's Space the current one, the Desktop drawn beneath it (`showBeneath`). Else the Desktop is current.
    var beneath = false

    static func uninterrupted(since started: Double) -> Bool {
        let span = ProcessInfo.processInfo.systemUptime - started
        return span >= 0 && [CGEventType.leftMouseDown, .rightMouseDown, .otherMouseDown, .keyDown].allSatisfy {
            CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) > span
        }
    }
}

protocol HostSystem: AnyObject {
    // ---- time ----
    func now() -> Double // seconds, monotonic
    func sleep(_ seconds: Double) async
    // A deadline `seconds` from now on this clock, set now: awaiting what it returns ends at it. For a timer the engine
    // starts in a Task of its own (a cap, a hold's end), its time kept from when it's set, not from when that Task first
    // runs. Awaited once, always.
    func deadline(_ seconds: Double) -> () async -> Void

    // ---- apps ----
    func running(bundleId: String) -> [HostApp]
    func app(pid: pid_t) -> HostApp? // nil: not running
    // Whether the process itself still runs (kill(pid, 0)), whatever NSWorkspace says of the app. A UIKit (Catalyst) app
    // attempting termination with no window in any user Space (2026-11-17, Maps: `isAttemptingTermination` twice, still
    // running) was heard as quit while its process went on: "quit" is only ever this saying no.
    func processRuns(pid: pid_t) -> Bool
    func policy(pid: pid_t) -> HostPolicy?
    // Only the catalog's verified foreground UI inside an agent's bundle.
    func dashboardURL(_ app: HostApp) -> URL?
    func stageLaunch(bundleId: String) -> Bool
    // Started with no Dock icon (only a fresh launch). True: asked; the engine waits for its pid.
    func launchDockless(bundleId: String, arguments: [String], hidden: Bool) -> Bool
    // Opened with its Dock icon (docked.rs): a fresh launch, or a running instance started with no Dock icon made a
    // regular app in place. True: asked.
    func launchDocked(bundleId: String, arguments: [String], hidden: Bool) -> Bool
    // An installed app's version on disk ("short (build)", as `appVersion(pid:)`; nil: unread), before it runs.
    func appVersion(bundleId: String) -> String?
    func terminate(pid: pid_t) -> Bool // a polite quit (the app may ask about unsaved work), never a forced one
    // Preserve the document unless we know the app discards it on quit.
    // Unknown is treated as keeping it. The app decides what to restore.
    func keepsWindowsAtQuit(pid: pid_t) -> Bool
    // Its app's version ("short (build)"; nil: unread): the hosting core's routes remember a step down per version.
    func appVersion(pid: pid_t) -> String?
    // An app Margin just started, its first window waited for: its Accessibility reads wait at most 0.2 s, not 1, for
    // `seconds` (0: as any again). A launching app can't answer yet, and each read is asked again 20 ms on.
    func launching(pid: pid_t, for seconds: Double)
    // One poll's reads (synchronous, nothing moved in between): the Space list read once for all of them. Outside one,
    // every read is fresh (an operation reads before and after its own moves).
    func batch(_ body: () -> Void)
    // The next poll's window-server reads taken off the main thread first, for its `batch`: the window lists, the
    // managed Spaces, `windows`' Spaces. Each is a round trip to a window server that's busy drawing, and taken on the
    // main thread they held it 8-26 ms a poll, every 0.1 s after any activity: Margin's own page, whose frames that
    // thread commits, missed one or two each time (2026-12-07, issue #14). `prefetches` false: none here (the
    // stand-in's), the poll reads as it goes.
    var prefetches: Bool { get }
    func prefetch(windows: [Int]) async
    var onAppQuit: ((pid_t) -> Void)? { get set }
    // Whether it's hidden (nil: not running). An app started with no Dock icon is started hidden (LaunchServices' hide
    // option): a hidden app's windows aren't in Accessibility's list, and some apps make or expose their window only
    // once they're unhidden (Dictionary, 2026-11-15: its window read by the window server, never by Accessibility).
    func isHidden(pid: pid_t) -> Bool?
    // Unhidden (NSRunningApplication.unhide: never activated). True: asked.
    func unhide(pid: pid_t) -> Bool
    // A Dock-icon click on a running app (kAEReopenApplication, an Apple event straight to its process, never through
    // LaunchServices: an open there promotes an app Margin started with no Dock icon to a Dock app, 2026-11-15): the app
    // orders its main window in, or makes a new one (Maps running with no window, 2026-11-17 15:19). True: sent.
    func reopen(pid: pid_t) -> Bool

    // ---- windows, through Accessibility: read, full screen set, a window-mode host's frame set ----
    // (Accessibility lists only the current Space's windows: the engine moves a window there before it sets its frame.)
    func windows(pid: pid_t) async -> [HostWindow]? // its standard windows and the ones that can go full screen; nil: not readable
    // The window whose number is `number` (the window server's), whatever its role or subrole; nil: not listed (yet).
    func window(pid: pid_t, number: Int) async -> HostWindow?
    func setFullScreen(pid: pid_t, window: Int, _ on: Bool) async -> Bool
    func isFullScreen(pid: pid_t, window: Int) async -> Bool?
    func mainWindow(pid: pid_t) async -> Int? // the app's main window (its View menu acts on that one)
    func focusedWindow(pid: pid_t) async -> Int? // the app's focused window (its keyboard's); nil: none or unread
    func safariSidebar(pid: pid_t) async -> HostSidebar
    func pressSafariSidebar(pid: pid_t) async -> Bool
    func safariAutoShowsToolbar() -> Bool? // Safari's own AutoShowToolbarInFullScreen; nil: not readable
    // Every Safari window's toolbar made again from its saved configuration (View › Tab Layout switched away and back,
    // SafariAX; SafariBare.swift): whether it was, the person's layout back, and what was done or why not (the log's).
    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String)
    // A Safari window's own top through Accessibility: from its window's top edge down to its page's (its title bar, and
    // its toolbar when it has one), and whether it has a toolbar. Nil: unread (not on the current Space, no page yet).
    func safariTop(pid: pid_t, window: Int) async -> (top: CGFloat, toolbar: Bool)?
    // The arguments a process was started with (its own, after its executable's path); nil: unread.
    func processArguments(pid: pid_t) -> [String]?
    func frame(pid: pid_t, window: Int) async -> CGRect? // its position and size (top-left coordinates); nil: unread
    // Its position, and its size too when `size` (a resizable window). True: Accessibility took both.
    func setFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool) async -> Bool
    // During a drag each window may have one setter in progress independently.
    func setLiveFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool, from: CGRect?) async -> Bool
    // Accessibility's error for that window's last frame set that it refused (nil: none, or not known).
    func frameError(window: Int) -> Int32?
    // The window's kept Accessibility element dropped and found again by its number (an element kept once found can go
    // stale once its window has left the current Space: every set through it refused after). True: found again.
    func refreshWindow(pid: pid_t, window: Int) async -> Bool
    // Its app in front and the window raised and made its main one (AXRaise, AXMain): never a click. True: asked.
    // (NSRunningApplication.activate(from: Margin): macOS 14's cooperative activation takes it only while Margin is the
    // active app, which it never is since its UI is a panel (2026-11-17): `frontmost` is what brings the app forward.)
    func activate(pid: pid_t, window: Int, focus: NativeFocus?, stillWanted: () -> Bool) async -> Bool
    // The app made the front app by Accessibility (AXFrontmost on its application element: the app activates itself,
    // as an app does at a Dock-icon click, so Margin needn't be active). An app started hidden (LaunchServices' hide
    // option) is unhidden by it; its windows ordered in while it was hidden come on screen only so (2026-11-17, the
    // Phone: off screen in Margin's Space until its own reopen made it the front process). True: Accessibility took it.
    func frontmost(pid: pid_t, focus: NativeFocus?) async -> Bool
    func focusLaunch(_ focus: DesktopFocus) async -> Bool
    func raiseDesktopWindow(_ focus: DesktopFocus) async -> Bool
    func uninterrupted(since started: Double) -> Bool
    // The front app's pid now (NSWorkspace's), for the log; nil: unread.
    func frontApp() -> pid_t?
    // A window's web page given the keys within its window (Accessibility's AXFocused on its AXWebArea): Safari's keys
    // out of its address field, so its full-screen toolbar rests (a window Safari made keeps them in its address field,
    // and its toolbar down over the page: the real screen, 2026-11-21). Makes that window key too. True: taken.
    func focusPage(pid: pid_t, window: Int) async -> Bool
    // Safari's own chrome over a window (SafariChrome.swift): where its keys are, a sheet, a page dialog, the find
    // banner; nil: unread. One of Margin's covers acted on through Safari's own control (true: taken). The app's chrome
    // events (the focused element, a window or sheet created, a followed field's value) heard on the main thread while
    // watched (true: watched).
    func chromeRead(pid: pid_t, window: Int) async -> HostChromeRead?
    // The modifier keys held now, by name ("control", "option", "shift", "command"; margin-core host/keys.rs): an app
    // started while some are held reads them as it starts (Music's safe mode with ⌥⌘).
    func heldModifierKeys() -> [String]
    func chromeAct(pid: pid_t, window: Int, _ action: HostChromeAction) async -> Bool
    // A key Margin's guard took (a hosted Safari window's ⌘P or ⌘S: its Carbon hot key swallowed it) passed on to its app
    // exactly as pressed: key down then key up, posted to its process alone, with `flags` on those two events only (a
    // source of their own: the session's and the system's modifier state never changed, nothing left held). True: posted.
    func passKey(pid: pid_t, keyCode: UInt16, flags: CGEventFlags) -> Bool
    func watchChrome(pid: pid_t, _ heard: @escaping () -> Void) -> Bool
    func unwatchChrome(pid: pid_t)
    func pointer() -> CGPoint? // the pointer, top-left coordinates (nil: unread)
    // Closed as its close button would (AXPress on its AXCloseButton, an action, never a click). True: asked.
    func close(pid: pid_t, window: Int) async -> Bool
    // Accessibility's error for that window's last press that it didn't take (nil: none, or not known): the log's, as
    // the press's word isn't the app's (the real screen, 2026-12-01: Chameleon took a press Accessibility called not
    // taken, its app-modal alert run just after it returned).
    func pressError(window: Int) -> Int32?
    // Whether its app asks something over `window` now, by Accessibility's word: a sheet hanging from that window (an
    // AXSheet among its children) or a modal window of its app's up (AXModal: an app-modal alert, a modal dialog). The
    // observed model doesn't see either on macOS 27 (the real screen, 2026-12-01): the NSWindow Accessibility names for a
    // sheet or an alert stays off screen, and what's on screen is another window of its app's, 150 pt bigger, that
    // Accessibility doesn't know (read as "another window of its app"). Nil: unread.
    func asking(pid: pid_t, window: Int) async -> Bool?
    // Minimized into the Dock as its yellow button would (AXMinimized set, never a click). True: asked.
    func minimize(pid: pid_t, window: Int) async -> Bool
    // Brought back from the Dock (AXMinimized cleared, never a click). True: asked. And whether its window lets
    // Accessibility do that (AXMinimized settable): the minimized card's Show it here (Tirth, 2026-12-03).
    func restore(pid: pid_t, window: Int) async -> Bool
    func canRestore(pid: pid_t, window: Int) async -> Bool
    // AXEnhancedUserInterface on the app's element (what assistive apps set; some apps expose their windows to
    // Accessibility only with it): read (nil: unread), and set. True: Accessibility took it.
    func enhancedUserInterface(pid: pid_t) async -> Bool?
    func setEnhancedUserInterface(pid: pid_t, _ on: Bool) async -> Bool

    // ---- the window server ----
    // Every window of `pid` on every Space (CGWindowListCopyWindowInfo .optionAll): Accessibility lists only the
    // current Space's windows, so a window that opened on another one (Safari's, asked for while Margin's full-screen
    // Space is current) is found here. Nil: no list.
    func serverWindows(pid: pid_t) -> [ServerWindow]?
    // Every app's windows on screen now (the current Spaces'), front to back; nil: no list. One read, for the poll's
    // look for another app's window in Margin's Space (HostEngine `lookForOthers`).
    func onScreenWindows() -> [ServerWindow]?
    // One window's own word (CGWindowListCopyWindowInfo .optionIncludingWindow): whether it's on screen, and its alpha.
    // Nil: gone or unread. The poll's second read before it acts on a window missing from the on-screen list.
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)?
    // The screen locked, the display asleep, or the session not the one on the console: the on-screen list says nothing
    // of where Margin's windows should be then.
    func screenAway() -> Bool
    // Every active display's frame (the window server's coordinates, top left), nil: unread.
    func displayFrames() -> [CGRect]?
    // Each display's current Space as the window server lists it (for the log), nil: unread.
    func currentSpaces() -> [String]?
    func bounds(window: Int) -> CGRect? // model bounds, top-left coordinates; nil: gone or unknown
    // Waits until its bounds are others than `seen`, `seconds` at most: they are, nil: they never were (or it's gone).
    func changed(window: Int, from seen: CGRect?, within seconds: Double) async -> CGRect?
    func spaces(window: Int) -> [UInt64]? // its user Spaces (a private Space isn't one); nil: unknown
    // Whether a window is ordered in (drawn on some Space) or ordered out (drawn nowhere, whatever Spaces it's listed
    // in: a window its app closed but keeps listed, FaceTime's; a spare never shown). Nil: unread, or gone.
    func orderedIn(window: Int) -> Bool?
    // The window server's group, including this window. Nil when unknown.
    func associatedWindows(_ window: Int) -> [Int]?
    func spaceType(_ space: UInt64) -> Int?
    func spaceExists(_ space: UInt64) -> Bool? // listed by the managed displays (what Mission Control shows)
    func currentSpace(onDisplayOf space: UInt64) -> UInt64?
    func setCurrentSpace(_ space: UInt64) -> Bool
    func setCurrentSpace(_ space: UInt64, from origin: UInt64, launchDesktop: UInt64?) -> Bool
    // `desktop` drawn beneath `space`, a full-screen Space on the same display that is and stays its current one.
    // False: not sent (another Space current, or the two on different displays, in the same read).
    func showBeneath(_ desktop: UInt64, under space: UInt64) -> Bool
    // The Dock's own change from `space`, its display's current one, one Space towards `desktop`: what a swipe does.
    // False: not sent.
    func swipe(to desktop: UInt64, from space: UInt64) -> Bool
    func desktop(onDisplayOf space: UInt64) -> UInt64?
    func ownerlessFullScreenSpaces() -> [UInt64]?
    // Every full-screen Space with no owner (no pid), its tiles or not: an emptied one, or one whose tiles hold only
    // windows nobody owns any more. Nil: unread.
    func unownedFullScreenSpaces() -> [UInt64]?
    // The pid owning a window (the window server's own for a placeholder of a closed one); nil: not listed.
    func windowOwner(_ window: Int) -> pid_t?
    func windowOwners(_ windows: [Int]) -> [Int: pid_t]
    // Every full-screen Space the managed displays list (SLSCopyManagedDisplaySpaces: what Mission Control shows). Nil: unread.
    func listedFullScreenSpaces() -> [UInt64]?
    // ...each with its owner's pid (0: none, Margin's or an emptied one). A window asked into full screen gets its new
    // Space listed here, owned by its app, ~40 ms after the ask, well before the window server says the window is in it
    // (~600 ms, at macOS's Space switch): measured 2026-11-16 (/tmp/margin-toolbar-test/fsopen/early2.swift). Nil: unread.
    func fullScreenSpaceOwners() -> [UInt64: pid_t]?
    // One display snapshot, immediately before a native tile transfer.
    func nativeSpaces(source: UInt64, shell: UInt64) -> (current: UInt64, owner: pid_t)?

    // ---- a full-screen Space's edges, and its destroy ----
    func destroyFullScreenSpace(_ space: UInt64) -> Bool
    // 27.3: leftover full-screen Spaces taken over by a short-lived helper process that then exits (SpaceSweep.swift).
    // True: it ran and took each over; the caller reads which are gone.
    func sweepSpaces(_ spaces: [UInt64]) async -> Bool
    // 27.3: a leftover holding only placeholder tiles taken away by the Dock's exit (DockTiles.swift `DockExit`), only
    // ever under Margin's screen cover (HostEngine `exitLeftovers`). Whether it's offered on this run.
    var exitsLeftovers: Bool { get }
    // `space` made its display's current Space in `previous`'s place (shown, made current, `previous` hidden), both on
    // one display and `previous` its current one in the same read. False: not sent.
    func makeCurrent(_ space: UInt64, hiding previous: UInt64) -> Bool
    // The Dock asked to take `space` (current) out of full screen as its placeholder `window` in `tile` closes, and to go
    // to `goto` after: its answer (false: refused, "not the current space" among others; nil: not sent, or no reply).
    func exitLeftover(_ space: UInt64, tile: UInt64, window: Int, goto: UInt64) -> Bool?
    func reserve(_ edges: SlotEdges, space: UInt64) -> Bool
    func reserved(space: UInt64) -> SlotEdges?

    // ---- process placement and the single Space's tiles ----
    func transferTile(_ tile: UInt64, to space: UInt64, afterBase: Bool) -> Bool
    func tileSpacing(_ space: UInt64) -> CGSize?
    func setTileSpacing(_ value: CGSize, space: UInt64) -> Bool
    func assign(_ app: HostApp, to space: UInt64) -> Bool
    func setHidden(_ hidden: Bool, for app: HostApp) async -> Bool

    // ---- the freeze ----
    func freeze() -> Bool
    func reveal()
    // Whether the screen is frozen now (its freezer's watchdog reveals it after ~1.7 s by itself).
    var freezeLive: Bool { get }

    // ---- outside opens: LaunchServices' codes for one app ----
    func watchOpens(pid: pid_t, _ heard: @escaping (Int32) -> Void) -> Bool
    func stopWatchingOpens(pid: pid_t)

    // ---- the tiles (the single Space's group: FullScreenGroup.swift) ----
    // A full-screen window lives in a tile of its full-screen Space. Read through the window manager's bridge.
    func tiles(of space: UInt64) -> [UInt64]? // a Space's tiles in its layout's order; nil: unread
    func tileWindow(_ tile: UInt64) -> Int? // the window in it (`TileWindowID`); nil: none or unread
    // The smallest its window can be, as its app gave its full-screen tile (`SizeConstraints`' `Min`: AppKit's
    // minimum full-screen content size, what Split View's divider stops at); nil: none said, or unread.
    func tileMinSize(_ tile: UInt64) -> CGSize?
    func maxTiles(of space: UInt64) -> Int? // its layout's limit (`Max Tile Config`'s width: 2 for a new full-screen Space)

    // ---- all panes active (PanesActive.swift): a split's other apps kept active by the window server's records ----
    var keepsPanesActive: Bool { get } // its calls and records' layout passed, the setting on, no record refused
    var paneFronting: PaneFronting? { get } // the window server's front process for the pane click tap (nil: none)
    // A cut pane's focus without a raise and its presses as records (docs/PEEK-SPLIT.md §4b), whatever the all-panes-
    // active setting: the records' calls and layout passed, none refused (nil: none, presses routed as before).
    var paneDelivery: PaneFronting? { get }
    func frontProcess() -> pid_t? // the window server's front process (nil: unread)
    // A kept app made the front one by the window server (its own activation may be taken for done): true, taken.
    func makeFront(pid: pid_t, window: Int) -> Bool
    // The app made the front one, `window` its key one, its windows left where they are in the window server's order (a
    // split's cut pane, kept behind the panes it lies under: docs/PEEK-SPLIT.md §4b). True: taken.
    func focusWithoutRaise(pid: pid_t, window: Int) -> Bool
    func keepActive(_ w: PaneWindow) // sent on its own queue, never to the front app
    func moveActive(_ w: PaneWindow, from: Int) // an app kept: its other window made the key one
    func releaseActive(_ w: PaneWindow)
    func releaseActiveNow(_ list: [PaneWindow]) // sent before it returns (Margin quits)
    func appActive(pid: pid_t) async -> Bool? // AppKit's own word in that app (AXFrontmost: its isActive); nil: unread
}

extension HostSystem {
    func setLiveFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool, from: CGRect?) async -> Bool {
        await setFrame(pid: pid, window: window, frame, size: size)
    }
    func activate(pid: pid_t, window: Int) async -> Bool {
        await activate(pid: pid, window: window, focus: nil, stillWanted: { true })
    }
    func setCurrentSpace(_ space: UInt64, from origin: UInt64) -> Bool {
        setCurrentSpace(space, from: origin, launchDesktop: nil)
    }

    func frontmost(pid: pid_t) async -> Bool {
        await frontmost(pid: pid, focus: nil)
    }

    func transferTile(_ tile: UInt64, to space: UInt64, afterBase: Bool) -> Bool { false }
    func tileSpacing(_ space: UInt64) -> CGSize? { nil }
    func setTileSpacing(_ value: CGSize, space: UInt64) -> Bool { false }
    func assign(_ app: HostApp, to space: UInt64) -> Bool { false }
    func setHidden(_ hidden: Bool, for app: HostApp) async -> Bool { false }
    // On a real clock: the deadline's time taken now, slept out when awaited (the stand-in's virtual clock registers it
    // as a sleeper now instead).
    func deadline(_ seconds: Double) -> () async -> Void {
        let at = now() + max(0, seconds)
        return { [self] in await sleep(at - now()) }
    }
    func batch(_ body: () -> Void) { body() }
    var prefetches: Bool { false }
    func prefetch(windows: [Int]) async {}
    // (A stand-in that doesn't play it: unread.)
    func appVersion(pid: pid_t) -> String? { nil }
    func dashboardURL(_ app: HostApp) -> URL? { nil }
    func stageLaunch(bundleId: String) -> Bool { false }
    func appVersion(bundleId: String) -> String? { nil }
    // (A stand-in that doesn't play it: never given.)
    func launchDocked(bundleId: String, arguments: [String], hidden: Bool) -> Bool { false }
    func launching(pid: pid_t, for seconds: Double) {}
    // (A stand-in that doesn't play it: not sent.)
    func reopen(pid: pid_t) -> Bool { false }
    // (A stand-in that doesn't play it: not taken, front app unread.)
    func frontmost(pid: pid_t, focus: NativeFocus?) async -> Bool { false }
    func focusLaunch(_ focus: DesktopFocus) async -> Bool { false }
    func raiseDesktopWindow(_ focus: DesktopFocus) async -> Bool { false }
    func uninterrupted(since started: Double) -> Bool { false }
    func frontApp() -> pid_t? { nil }
    func focusPage(pid: pid_t, window: Int) async -> Bool { false }
    // (A stand-in that doesn't play Safari's toolbars: not made again, unread.)
    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) { (false, "not played") }
    func safariTop(pid: pid_t, window: Int) async -> (top: CGFloat, toolbar: Bool)? { nil }
    func processArguments(pid: pid_t) -> [String]? { nil }
    // (A stand-in that doesn't play the keyboard: nothing held.)
    func heldModifierKeys() -> [String] { [] }
    // (A stand-in that doesn't play Safari's chrome: unread, never taken, never watched.)
    func chromeRead(pid: pid_t, window: Int) async -> HostChromeRead? { nil }
    func chromeAct(pid: pid_t, window: Int, _ action: HostChromeAction) async -> Bool { false }
    func passKey(pid: pid_t, keyCode: UInt16, flags: CGEventFlags) -> Bool { false }
    func watchChrome(pid: pid_t, _ heard: @escaping () -> Void) -> Bool { false }
    func unwatchChrome(pid: pid_t) {}
    // (A stand-in that doesn't play it: unread.)
    func unownedFullScreenSpaces() -> [UInt64]? { nil }
    func sweepSpaces(_ spaces: [UInt64]) async -> Bool { false }
    var exitsLeftovers: Bool { false }
    func makeCurrent(_ space: UInt64, hiding previous: UInt64) -> Bool { false }
    func showBeneath(_ desktop: UInt64, under space: UInt64) -> Bool { false }
    func swipe(to desktop: UInt64, from space: UInt64) -> Bool { false }
    func exitLeftover(_ space: UInt64, tile: UInt64, window: Int, goto: UInt64) -> Bool? { nil }
    func windowOwner(_ window: Int) -> pid_t? { nil }
    func windowOwners(_ windows: [Int]) -> [Int: pid_t] {
        var result: [Int: pid_t] = [:]
        for window in windows { result[window] = windowOwner(window) }
        return result
    }
    func pointer() -> CGPoint? { nil }
    // (A stand-in that doesn't play it: none.)
    func focusedWindow(pid: pid_t) async -> Int? { nil }
    func minimize(pid: pid_t, window: Int) async -> Bool { false }
    func restore(pid: pid_t, window: Int) async -> Bool { false }
    func canRestore(pid: pid_t, window: Int) async -> Bool { false }
    func frameError(window: Int) -> Int32? { nil }
    func pressError(window: Int) -> Int32? { nil }
    func refreshWindow(pid: pid_t, window: Int) async -> Bool { false }
    // (A stand-in that doesn't play it: unread, the observed model's word alone.)
    func asking(pid: pid_t, window: Int) async -> Bool? { nil }
    // (A stand-in that doesn't play it: unread, so the engine's early full screen isn't tried.)
    func fullScreenSpaceOwners() -> [UInt64: pid_t]? { nil }
    func nativeSpaces(source: UInt64, shell: UInt64) -> (current: UInt64, owner: pid_t)? { nil }
    // (A stand-in that doesn't play it: no list, so no other window is ever let in front.)
    func onScreenWindows() -> [ServerWindow]? { nil }
    func changed(window: Int, from seen: CGRect?, within seconds: Double) async -> CGRect? {
        let until = now() + seconds
        while let b = bounds(window: window) {
            if b != seen { return b }
            guard now() < until else { break }
            await sleep(1.0 / 120)
        }
        return nil
    }
    // (A stand-in that doesn't play them: the app's word is the process's; no window's own read.)
    func processRuns(pid: pid_t) -> Bool { app(pid: pid) != nil }
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)? { nil }
    func orderedIn(window: Int) -> Bool? { nil }
    func associatedWindows(_ window: Int) -> [Int]? { nil }
    func screenAway() -> Bool { false }
    func displayFrames() -> [CGRect]? { nil }
    func currentSpaces() -> [String]? { nil }
    // (A stand-in that doesn't play the tiles: none, the host as before.)
    func tiles(of space: UInt64) -> [UInt64]? { nil }
    func tileWindow(_ tile: UInt64) -> Int? { nil }
    func tileMinSize(_ tile: UInt64) -> CGSize? { nil }
    func maxTiles(of space: UInt64) -> Int? { nil }
    var keepsPanesActive: Bool { false }
    var paneFronting: PaneFronting? { nil }
    var paneDelivery: PaneFronting? { nil }
    func frontProcess() -> pid_t? { nil }
    func makeFront(pid: pid_t, window: Int) -> Bool { false }
    func focusWithoutRaise(pid: pid_t, window: Int) -> Bool { false }
    func keepActive(_ w: PaneWindow) {}
    func moveActive(_ w: PaneWindow, from: Int) {}
    func releaseActive(_ w: PaneWindow) {}
    func releaseActiveNow(_ list: [PaneWindow]) {}
    func appActive(pid: pid_t) async -> Bool? { nil }
}

// ---- the real one ----

// Accessibility, on a queue of its own (an app answers on its main thread, which may be busy): each window's
// element kept once found, since an app lists only the active Space's windows.
@_silgen_name("_AXUIElementGetWindow") nonisolated private func hostWindowNumber(_ element: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError

nonisolated final class HostAX: @unchecked Sendable {
    private let queue = DispatchQueue(label: "margin.host.ax", qos: .userInitiated)
    private var elements: [Int: (pid: pid_t, element: AXUIElement)] = [:] // on the queue only
    private var launchingUntil: [pid_t: Date] = [:] // on the queue only: apps whose reads wait 0.2 s at most (`launching`)
    func launching(pid: pid_t, for seconds: Double) {
        queue.async { self.launchingUntil[pid] = seconds > 0 ? Date().addingTimeInterval(seconds) : nil }
    }
    // How long a read of `pid` waits for its app (on the queue).
    private func timeout(_ pid: pid_t) -> Float { (launchingUntil[pid].map { $0 > Date() } ?? false) ? 0.2 : 1 }
    let refuses = PrivateCalls.inTests

    private func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    private func settable(_ e: AXUIElement, _ name: String) -> Bool {
        var settable: DarwinBoolean = false
        return AXUIElementIsAttributeSettable(e, name as CFString, &settable) == .success && settable.boolValue
    }

    // A window Margin can host: a standard one, or one whose AXFullScreen is settable. Nil: neither, or gone.
    // Its green button there and enabled (the zoom button an app with no Dock icon has, or the full-screen one).
    private func zoomable(_ w: AXUIElement) -> Bool {
        for name in [kAXZoomButtonAttribute as String, kAXFullScreenButtonAttribute as String] {
            guard let v = attr(w, name), CFGetTypeID(v) == AXUIElementGetTypeID() else { continue }
            if (attr(v as! AXUIElement, kAXEnabledAttribute) as? Bool) != false { return true }
        }
        return false
    }

    private func describe(_ w: AXUIElement, _ number: Int) -> HostWindow? {
        guard (attr(w, kAXRoleAttribute) as? String) == kAXWindowRole else { return nil }
        let fullScreen = settable(w, "AXFullScreen")
        guard fullScreen || (attr(w, kAXSubroleAttribute) as? String) == kAXStandardWindowSubrole else { return nil }
        return HostWindow(number: number, fullScreen: (attr(w, "AXFullScreen") as? Bool) == true, canFullScreen: fullScreen,
                          resizable: settable(w, kAXSizeAttribute), zoomable: zoomable(w), minimized: (attr(w, kAXMinimizedAttribute) as? Bool) == true)
    }

    // Any element of the app's whose window number is `number`: its windows, its main and focused ones, its children.
    // Kept once found (read and set through it after, as a listed one).
    private func find(_ pid: pid_t, _ number: Int) -> HostWindow? {
        func loose(_ w: AXUIElement) -> HostWindow {
            let role = [attr(w, kAXRoleAttribute) as? String, attr(w, kAXSubroleAttribute) as? String].compactMap { $0 }.joined(separator: "/")
            return HostWindow(number: number, fullScreen: (attr(w, "AXFullScreen") as? Bool) == true, canFullScreen: settable(w, "AXFullScreen"),
                              resizable: settable(w, kAXSizeAttribute), zoomable: zoomable(w), minimized: (attr(w, kAXMinimizedAttribute) as? Bool) == true, role: role.isEmpty ? nil : role,
                              modal: role == "AXWindow/AXDialog" && (attr(w, "AXModal") as? Bool) == true)
        }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, timeout(pid))
        var candidates = (attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
        for name in [kAXMainWindowAttribute, kAXFocusedWindowAttribute] {
            if let v = attr(app, name), CFGetTypeID(v) == AXUIElementGetTypeID() { candidates.append(v as! AXUIElement) }
        }
        candidates += (attr(app, kAXChildrenAttribute) as? [AXUIElement]) ?? []
        for w in candidates {
            var n: CGWindowID = 0
            guard hostWindowNumber(w, &n) == .success, Int(n) == number else { continue }
            elements[number] = (pid, w)
            return loose(w)
        }
        return nil
    }

    func window(pid: pid_t, number: Int) async -> HostWindow? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in queue.async { c.resume(returning: self.find(pid, number)) } }
    }

    private func read(_ pid: pid_t) -> [HostWindow]? {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, timeout(pid))
        guard let list = attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return nil }
        var out: [HostWindow] = []
        for w in list {
            var n: CGWindowID = 0
            guard hostWindowNumber(w, &n) == .success, n > 0, let window = describe(w, Int(n)) else { continue }
            elements[Int(n)] = (pid, w)
            out.append(window)
        }
        // Kept windows not listed now (on another Space) are still read through their element.
        for (number, kept) in elements where kept.pid == pid && !out.contains(where: { $0.number == number }) {
            if let window = describe(kept.element, number) { out.append(window) } else { elements[number] = nil }
        }
        return out.sorted { $0.number < $1.number }
    }

    private func element(_ pid: pid_t, _ number: Int) -> AXUIElement? {
        if let kept = elements[number], kept.pid == pid { return kept.element }
        _ = read(pid)
        // (On a Desktop that isn't the current Space its app lists no windows; its main one is still told.)
        if elements[number]?.pid != pid { _ = find(pid, number) }
        return elements[number].flatMap { $0.pid == pid ? $0.element : nil }
    }

    func windows(pid: pid_t) async -> [HostWindow]? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in queue.async { c.resume(returning: self.read(pid)) } }
    }

    func focusPage(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let w = self.element(pid, window) else { return c.resume(returning: false) }
                // (Its web area: window → split group → tab group → groups → scroll area → AXWebArea, a few levels; walked
                // breadth first, at most 64 elements read.)
                // (The toolbar's own items skipped: the page is under the window's split group.)
                var queue: [AXUIElement] = [w], read = 0
                while !queue.isEmpty, read < 64 {
                    let e = queue.removeFirst()
                    read += 1
                    let role = self.attr(e, kAXRoleAttribute) as? String
                    if role == "AXWebArea" {
                        return c.resume(returning: AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success)
                    }
                    if role == "AXToolbar" { continue }
                    queue.append(contentsOf: (self.attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [])
                }
                c.resume(returning: false)
            }
        }
    }

    // Its window's top edge to its page's top (the scroll area its web area is in), and whether a toolbar is among its
    // elements: walked breadth first, at most 96 elements read.
    func safariTop(pid: pid_t, window: Int) async -> (top: CGFloat, toolbar: Bool)? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                guard let w = self.element(pid, window), let origin = self.point(w, kAXPositionAttribute) else { return c.resume(returning: nil) }
                var queue: [(AXUIElement, AXUIElement?)] = [(w, nil)], read = 0, toolbar = false
                var page: CGPoint?
                while !queue.isEmpty, read < 96 {
                    let (e, scroll) = queue.removeFirst()
                    read += 1
                    let role = self.attr(e, kAXRoleAttribute) as? String
                    if role == "AXToolbar" { toolbar = true; continue }
                    if role == "AXWebArea" {
                        if page == nil { page = self.point(scroll ?? e, kAXPositionAttribute) }
                        continue
                    }
                    let kids = (self.attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []
                    queue.append(contentsOf: kids.map { ($0, role == "AXScrollArea" ? e : scroll) })
                }
                guard let page else { return c.resume(returning: nil) }
                c.resume(returning: (page.y - origin.y, toolbar))
            }
        }
    }
    private func point(_ e: AXUIElement, _ name: String) -> CGPoint? {
        guard let v = attr(e, name), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
        var p = CGPoint.zero
        return AXValueGetValue(v as! AXValue, .cgPoint, &p) ? p : nil
    }

    func setFullScreen(pid: pid_t, window: Int, _ on: Bool) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: false) }
                c.resume(returning: AXUIElementSetAttributeValue(e, "AXFullScreen" as CFString, on ? kCFBooleanTrue : kCFBooleanFalse) == .success)
            }
        }
    }

    func isFullScreen(pid: pid_t, window: Int) async -> Bool? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: nil) }
                c.resume(returning: self.attr(e, "AXFullScreen") as? Bool)
            }
        }
    }

    func mainWindow(pid: pid_t) async -> Int? { await appWindow(pid, kAXMainWindowAttribute) }
    func focusedWindow(pid: pid_t) async -> Int? { await appWindow(pid, kAXFocusedWindowAttribute) }

    // The number of the app's window an attribute of its element names (its main or focused window).
    private func appWindow(_ pid: pid_t, _ name: String) async -> Int? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, self.timeout(pid))
                guard let v = self.attr(app, name), CFGetTypeID(v) == AXUIElementGetTypeID() else { return c.resume(returning: nil) }
                var n: CGWindowID = 0
                guard hostWindowNumber(v as! AXUIElement, &n) == .success, n > 0 else { return c.resume(returning: nil) }
                c.resume(returning: Int(n))
            }
        }
    }

    // Ask only for standard title controls on a visible window. Relative coordinates follow the
    // hosted window while it moves. No edits to another process's controls or style mask.
    // Nil: the app didn't answer (busy), which says nothing of its buttons; empty: it answered and has none.
    func titleButtons(pid: pid_t, window: Int) async -> [CGRect]? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                var silent = false
                func value(_ element: AXUIElement, _ name: String) -> AnyObject? {
                    var v: AnyObject?
                    let e = silent ? .cannotComplete : AXUIElementCopyAttributeValue(element, name as CFString, &v)
                    if e != .success, e != .noValue, e != .attributeUnsupported { silent = true }
                    return e == .success ? v : nil
                }
                func position(_ element: AXUIElement) -> CGPoint? {
                    var point = CGPoint.zero
                    guard let v = value(element, kAXPositionAttribute), CFGetTypeID(v) == AXValueGetTypeID(),
                          AXValueGetValue(v as! AXValue, .cgPoint, &point) else { return nil }
                    return point
                }
                guard let element = self.element(pid, window), let origin = position(element) else { return c.resume(returning: nil) }
                let keys = [kAXCloseButtonAttribute, kAXMinimizeButtonAttribute, kAXZoomButtonAttribute, kAXFullScreenButtonAttribute]
                let listed = keys.compactMap { key -> CGRect? in
                    guard let button = value(element, key), CFGetTypeID(button) == AXUIElementGetTypeID() else { return nil }
                    let control = button as! AXUIElement
                    var size = CGSize.zero
                    guard let point = position(control), let v = value(control, kAXSizeAttribute),
                          CFGetTypeID(v) == AXValueGetTypeID(), AXValueGetValue(v as! AXValue, .cgSize, &size) else { return nil }
                    return CGRect(x: point.x - origin.x, y: point.y - origin.y, width: size.width, height: size.height)
                }
                c.resume(returning: silent ? nil : listed)
            }
        }
    }

    func frame(pid: pid_t, window: Int) async -> CGRect? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window), let p = self.attr(e, kAXPositionAttribute), let s = self.attr(e, kAXSizeAttribute),
                      CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return c.resume(returning: nil) }
                var origin = CGPoint.zero, size = CGSize.zero
                guard AXValueGetValue(p as! AXValue, .cgPoint, &origin), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return c.resume(returning: nil) }
                c.resume(returning: CGRect(origin: origin, size: size))
            }
        }
    }

    // The cache stays on its own queue. Only the resolved element goes to a worker.
    // The engine serializes writes to that window and drains them before placement or return.
    private struct FrameTarget: @unchecked Sendable {
        let element: AXUIElement
        func apply(_ frame: CGRect, size: Bool, from: CGRect?) -> AXError {
            var origin = frame.origin, extent = frame.size
            guard let p = AXValueCreate(.cgPoint, &origin), let s = AXValueCreate(.cgSize, &extent) else { return .failure }
            var first = AXError.success
            func set(_ name: String, _ v: AXValue) {
                let r = AXUIElementSetAttributeValue(element, name as CFString, v)
                if r != .success, first == .success { first = r }
            }
            // Keep the final position write after a resize. AppKit can shift the window to
            // keep it on screen. Skip redundant initial moves and size writes while dragging.
            if from?.origin != origin { set(kAXPositionAttribute, p) }
            if size, from?.size != extent {
                set(kAXSizeAttribute, s)
                set(kAXPositionAttribute, p)
            }
            return first
        }
    }

    func setFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool, live: Bool = false, from: CGRect? = nil) async -> AXError {
        guard !refuses, AXIsProcessTrusted(), frame.width.isFinite, frame.height.isFinite, frame.minX.isFinite, frame.minY.isFinite else { return .cannotComplete }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: .invalidUIElement) }
                let target = FrameTarget(element: e)
                guard live else { return c.resume(returning: target.apply(frame, size: size, from: nil)) }
                DispatchQueue.global(qos: .userInitiated).async {
                    c.resume(returning: target.apply(frame, size: size, from: from))
                }
            }
        }
    }

    // The window found again by its number (its windows, its main and focused ones, its children: as a first look), the
    // element found kept in place of the old one. Not found (not listed now): the old one kept as it was.
    func refresh(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                let old = self.elements[window]
                self.elements[window] = nil
                let found = self.find(pid, window) != nil
                if !found { self.elements[window] = old }
                c.resume(returning: found)
            }
        }
    }

    // The app made the front app: AXFrontmost on its application element (an attribute, never a click).
    func frontmost(pid: pid_t, allowed: @escaping @Sendable () -> Bool) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                let app = AXUIElementCreateApplication(pid)
                if self.launchingUntil[pid] != nil { AXUIElementSetMessagingTimeout(app, self.timeout(pid)) }
                guard allowed() else { return c.resume(returning: false) }
                c.resume(returning: AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success)
            }
        }
    }

    // Whether AppKit in that app takes itself for the active app (AXFrontmost read: NSApp.isActive); nil: unread.
    func isFrontmost(pid: pid_t) async -> Bool? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 0.5)
                c.resume(returning: self.attr(app, kAXFrontmostAttribute) as? Bool)
            }
        }
    }

    // The window raised and made its app's main one (actions and attributes, never a click).
    func raise(pid: pid_t, window: Int, allowed: @escaping @Sendable () -> Bool) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: false) }
                guard allowed() else { return c.resume(returning: false) }
                let raised = AXUIElementPerformAction(e, kAXRaiseAction as CFString) == .success
                guard allowed() else { return c.resume(returning: false) }
                _ = AXUIElementSetAttributeValue(e, kAXMainAttribute as CFString, kCFBooleanTrue)
                c.resume(returning: raised)
            }
        }
    }

    // The accessory policy can refuse NSRunningApplication.hide(). Change visibility
    // on the AX queue, with a bounded timeout and a fresh check of the launch.
    func setHidden(_ hidden: Bool, for launch: HostApp) async -> Bool {
        guard !refuses, launch.pid > 1, launch.pid != getpid(), AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let running = NSRunningApplication(processIdentifier: launch.pid),
                      launch.identifies(RealHostSystem.hostApp(running))
                else { return c.resume(returning: false) }
                let app = AXUIElementCreateApplication(launch.pid)
                AXUIElementSetMessagingTimeout(app, 0.35)
                let ok = AXUIElementSetAttributeValue(app, kAXHiddenAttribute as CFString, hidden ? kCFBooleanTrue : kCFBooleanFalse)
                c.resume(returning: ok == .success)
            }
        }
    }

    // Its close button pressed (an action, never a click): Accessibility's answer (`.success`: taken), or `.noValue`
    // when the window or its close button isn't found.
    func close(pid: pid_t, window: Int) async -> AXError {
        guard !refuses, AXIsProcessTrusted() else { return .apiDisabled }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window), let b = self.attr(e, kAXCloseButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() else { return c.resume(returning: .noValue) }
                c.resume(returning: AXUIElementPerformAction(b as! AXUIElement, kAXPressAction as CFString))
            }
        }
    }

    // Whether its app asks something over `window` (HostSystem `asking`): an AXSheet among that window's children, or a
    // window of its app's that's modal (AXModal) other than it. Its reads wait 0.25 s at most (an app busy elsewhere).
    // Nil: the app doesn't answer.
    func asking(pid: pid_t, window: Int) async -> Bool? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 0.25)
                guard let list = self.attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return c.resume(returning: nil) }
                var mine: AXUIElement? = self.elements[window].flatMap { $0.pid == pid ? $0.element : nil }
                for w in list {
                    var n: CGWindowID = 0
                    let numbered = hostWindowNumber(w, &n) == .success
                    if numbered, Int(n) == window { mine = w; continue }
                    if (self.attr(w, kAXRoleAttribute) as? String) == kAXSheetRole || (self.attr(w, "AXModal") as? Bool) == true { return c.resume(returning: true) }
                }
                guard let mine else { return c.resume(returning: false) }
                let sheet = ((self.attr(mine, kAXChildrenAttribute) as? [AXUIElement]) ?? []).contains { (self.attr($0, kAXRoleAttribute) as? String) == kAXSheetRole }
                c.resume(returning: sheet)
            }
        }
    }

    // Minimized (AXMinimized, an attribute, never a click).
    func minimize(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: false) }
                c.resume(returning: AXUIElementSetAttributeValue(e, kAXMinimizedAttribute as CFString, kCFBooleanTrue) == .success)
            }
        }
    }

    // Brought back (AXMinimized cleared), and whether AXMinimized can be set at all.
    func restore(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: false) }
                c.resume(returning: AXUIElementSetAttributeValue(e, kAXMinimizedAttribute as CFString, kCFBooleanFalse) == .success)
            }
        }
    }
    func canRestore(pid: pid_t, window: Int) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                guard let e = self.element(pid, window) else { return c.resume(returning: false) }
                var settable: DarwinBoolean = false
                c.resume(returning: AXUIElementIsAttributeSettable(e, kAXMinimizedAttribute as CFString, &settable) == .success && settable.boolValue)
            }
        }
    }

    // The app's AXEnhancedUserInterface (an attribute of its application element, not a window's).
    func enhancedUserInterface(pid: pid_t) async -> Bool? {
        guard !refuses, AXIsProcessTrusted() else { return nil }
        return await withCheckedContinuation { c in
            queue.async {
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 1)
                c.resume(returning: self.attr(app, "AXEnhancedUserInterface") as? Bool)
            }
        }
    }

    func setEnhancedUserInterface(pid: pid_t, _ on: Bool) async -> Bool {
        guard !refuses, AXIsProcessTrusted() else { return false }
        return await withCheckedContinuation { c in
            queue.async {
                let app = AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(app, 1)
                c.resume(returning: AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, on ? kCFBooleanTrue : kCFBooleanFalse) == .success)
            }
        }
    }

    func forget(pid: pid_t) { queue.async { self.elements = self.elements.filter { $0.value.pid != pid } } }
}

// The quick focus of the pane click tap (PaneClickTap.swift), on the tap's own thread while a press waits: a pane's
// window made key through Accessibility, never a click: its app made the front app (AXFrontmost) when it isn't, the
// window its app's main one (AXMain) and raised (AXRaise); key once its app is the front one with that window focused
// (both read from the app itself, every 1 ms by the tap). Only ever the pane's own window, found by its number: never
// a full-screen Safari window's toolbar, which is a window of its own. Each call bounded by the press's time left
// (Accessibility's messaging timeout, set on this class's own elements only: never the system-wide one, which would
// set every element's in Margin, HostAX's too), so a busy app never holds the input past the tap's cap. The panes'
// window elements looked up ahead on a queue of their own (`warm`); on the tap's thread only one missing at a press.
nonisolated final class AXPaneFocus: PaneFocusing, @unchecked Sendable {
    private let lock = NSLock()
    private var elements: [Int: (pid: pid_t, element: AXUIElement)] = [:]
    private let warmQueue = DispatchQueue(label: "margin.pane-click.warm", qos: .utility)
    let refuses = PrivateCalls.inTests
    // The window server's front process (all panes active, PanesActive.swift); nil: Accessibility's word alone.
    private let fronting: PaneFronting?
    // A cut pane's focus without a raise and its presses as records (HostSystem `paneDelivery`); nil: none.
    private let delivery: PaneFronting?

    init(fronting: PaneFronting? = nil, delivery: PaneFronting? = nil) { self.fronting = fronting; self.delivery = delivery }

    func focusWithoutRaise(pid: pid_t, window: Int) -> Bool { !refuses && delivery?.focusWithoutRaise(pid: pid, window: window) == true }
    func deliver(_ event: CGEvent, pid: pid_t, window: Int, origin: CGPoint) -> Bool { !refuses && delivery?.deliver(event, pid: pid, window: window, origin: origin) == true }
    // Its window's top left as the window server has it now (nil: unread).
    // A press on Margin's own panel: an event made afresh, put in AppKit's own queue in Margin (public calls only: no
    // records, nothing to another app, the window server never told).
    func deliverToPanel(_ event: CGEvent, pid: pid_t, window: Int, content: CGRect) -> Bool {
        !refuses && pid == getpid() && PanelEvents.queue(event, window: window, content: content)
    }
    func windowOrigin(_ window: Int) -> CGPoint? {
        guard !refuses, let n = CGWindowID(exactly: window), let info = (CGWindowListCopyWindowInfo(.optionIncludingWindow, n) as? [[String: Any]])?.first,
              let b = info[kCGWindowBounds as String] as? [String: Double], let x = b["X"], let y = b["Y"] else { return nil }
        return CGPoint(x: x, y: y)
    }

    func frontProcess() -> pid_t? { refuses ? nil : (fronting ?? delivery)?.frontProcess() }
    func makeFront(pid: pid_t, window: Int) -> Bool { !refuses && fronting?.makeFront(pid: pid, window: window) == true }

    func now() -> Double { Double(clock_gettime_nsec_np(CLOCK_UPTIME_RAW)) / 1e9 }
    func pause(_ seconds: Double) { if seconds > 0 { usleep(useconds_t(seconds * 1e6)) } }

    // A messaging timeout for what's left (5 ms at least, 150 at most); nil: no time left.
    private func timeout(_ until: Double) -> Float? {
        let left = until - now()
        return left <= 0 ? nil : Float(min(0.15, max(0.005, left)))
    }

    private func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    private func number(_ e: AnyObject?) -> Int? {
        guard let e, CFGetTypeID(e) == AXUIElementGetTypeID() else { return nil }
        var n: CGWindowID = 0
        return hostWindowNumber(e as! AXUIElement, &n) == .success && n > 0 ? Int(n) : nil
    }

    func keyState(pid: pid_t, until: Double) -> (front: Bool, window: Int?)? {
        guard !refuses, let t = timeout(until) else { return nil }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, t)
        guard let front = attr(app, kAXFrontmostAttribute) as? Bool else { return nil }
        guard let t2 = timeout(until) else { return (front, nil) }
        AXUIElementSetMessagingTimeout(app, t2)
        return (front, number(attr(app, kAXFocusedWindowAttribute)))
    }

    // Its element by its number: kept, else read from its app's windows (`until`: the time it may take).
    private func element(pid: pid_t, window: Int, until: Double) -> AXUIElement? {
        lock.lock()
        let kept = elements[window]
        lock.unlock()
        if let kept, kept.pid == pid { return kept.element }
        guard let t = timeout(until) else { return nil }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, t)
        guard let list = attr(app, kAXWindowsAttribute) as? [AXUIElement], let found = list.first(where: { number($0) == window }) else { return nil }
        lock.lock()
        elements[window] = (pid, found)
        lock.unlock()
        return found
    }

    func focus(pid: pid_t, window: Int, frontmost: Bool, until: Double) -> Bool {
        guard !refuses else { return false }
        var asked = false
        if frontmost, let t = timeout(until) {
            let app = AXUIElementCreateApplication(pid)
            AXUIElementSetMessagingTimeout(app, t)
            asked = AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success
        }
        guard let w = element(pid: pid, window: window, until: until) else { return asked }
        if let t = timeout(until) {
            AXUIElementSetMessagingTimeout(w, t)
            asked = AXUIElementSetAttributeValue(w, kAXMainAttribute as CFString, kCFBooleanTrue) == .success || asked
        }
        if let t = timeout(until) {
            AXUIElementSetMessagingTimeout(w, t)
            asked = AXUIElementPerformAction(w, kAXRaiseAction as CFString) == .success || asked
        }
        // (A stale element, its window gone from Accessibility's list since: looked up again at the next press.)
        if !asked {
            lock.lock()
            if elements[window]?.element === w { elements[window] = nil }
            lock.unlock()
        }
        return asked
    }

    // The window server's on-screen windows above the pane's, front to back (its own list: no permission), the first
    // that holds the point and shows (alpha above 0), none of Margin's own.
    func cover(at point: CGPoint, above window: Int, except: [Int]) -> PaneClickCover? {
        guard let n = CGWindowID(exactly: window), let list = CGWindowListCopyWindowInfo(.optionOnScreenAboveWindow, n) as? [[String: Any]] else { return nil }
        for w in list {
            guard let number = (w[kCGWindowNumber as String] as? NSNumber)?.intValue, !except.contains(number) else { continue }
            if let alpha = (w[kCGWindowAlpha as String] as? NSNumber)?.doubleValue, alpha <= 0 { continue }
            if PaneClick.overlay(layer: (w[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0) { continue }
            guard let b = w[kCGWindowBounds as String], CFGetTypeID(b as CFTypeRef) == CFDictionaryGetTypeID(),
                  let r = CGRect(dictionaryRepresentation: b as! CFDictionary), r.contains(point) else { continue }
            return PaneClickCover(window: number, pid: (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value ?? 0,
                                  layer: (w[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0, bounds: r)
        }
        return nil
    }

    // The tap runs off the main thread. A busy app must never block the
    // pointer indefinitely. A late reply only signals this one lookup and
    // cannot deliver an event or approve a subsequent click.
    func panelHit(at point: CGPoint, panel: PaneClickScene.Panel) -> Bool {
        guard !refuses, panel.pid == getpid(), panel.window > 0, !Thread.isMainThread else { return false }
        let done = DispatchSemaphore(value: 0)
        let hit = OSAllocatedUnfairLock(initialState: false)
        let until = DispatchTime.now() + .milliseconds(4)
        let main = CFRunLoopGetMain()
        CFRunLoopPerformBlock(main, CFRunLoopMode.commonModes.rawValue) {
            defer { done.signal() }
            MainActor.assumeIsolated {
                guard DispatchTime.now() < until,
                      let target = NSApp.window(withWindowNumber: panel.window) as? MarginPanel,
                      target.isVisible, target.isOnActiveSpace, !target.ignoresMouseEvents,
                      MarginWindowGeometry.content(of: target.frame) == panel.content,
                      NSWindow.windowNumber(at: ScreenGeometry.topLeftPoint(point), belowWindowWithWindowNumber: 0) == panel.window else { return }
                hit.withLock { $0 = true }
            }
        }
        CFRunLoopWakeUp(main)
        return done.wait(timeout: until) == .success && hit.withLock { $0 }
    }

    // (AppKit's hit test, on the main thread, waited for as `panelHit` is.)
    func paneHit(at point: CGPoint, window: Int, own: [Int]) -> Bool? {
        guard !refuses, window > 0, !Thread.isMainThread else { return nil }
        let done = DispatchSemaphore(value: 0)
        let hit = OSAllocatedUnfairLock<Int?>(initialState: nil)
        let until = DispatchTime.now() + .milliseconds(12)
        CFRunLoopPerformBlock(CFRunLoopGetMain(), CFRunLoopMode.commonModes.rawValue) {
            defer { done.signal() }
            MainActor.assumeIsolated {
                guard DispatchTime.now() < until else { return }
                let number = NSWindow.windowNumber(at: ScreenGeometry.topLeftPoint(point), belowWindowWithWindowNumber: 0)
                hit.withLock { $0 = number }
            }
        }
        CFRunLoopWakeUp(CFRunLoopGetMain())
        guard done.wait(timeout: until) == .success, let number = hit.withLock({ $0 }) else { return nil }
        return number == window || own.contains(number)
    }

    func warm(_ panes: [PaneClickScene.Pane]) {
        let keep = Dictionary(panes.map { ($0.window, $0.pid) }, uniquingKeysWith: { a, _ in a })
        lock.lock()
        elements = elements.filter { keep[$0.key] == $0.value.pid }
        let missing = panes.filter { elements[$0.window] == nil }
        lock.unlock()
        guard !refuses, !missing.isEmpty, AXIsProcessTrusted() else { return }
        warmQueue.async {
            for p in missing { _ = self.element(pid: p.pid, window: p.window, until: self.now() + 0.5) }
        }
    }
}

final class RealHostSystem: HostSystem {
    private let calls: HostPrivate
    private let sky: SkyLight
    private let spacesRW: SkyLightSpaces
    private let slots: SlotSpaces
    private let freezer: Freezer?
    private let sidebarMenu: () -> SidebarMenu?
    private let ax = HostAX()
    private var listeners: [pid_t: UnsafeRawPointer] = [:]
    private var quitObserver: NSObjectProtocol?
    var onAppQuit: ((pid_t) -> Void)?
    // All panes active (PanesActive.swift): made when its part passed; `keepsActive` the setting
    // (`MarginPanesActive` NO: never kept; a crash's leftovers still let go).
    private let activator: PaneActivator?
    private let keepsActive: Bool

    // The screen held still by a freeze (true) and shown again (false), as the freezer reports each (a reveal of Margin's
    // or its watchdog's): Margin's own windows' theme covers hold their reveal meanwhile (ShellHost).
    var screenHeld: ((Bool) -> Void)?

    init(calls: HostPrivate, sky: SkyLight, spaces: SkyLightSpaces, slots: SlotSpaces, freezer: Freezer?,
         sidebarMenu: @escaping () -> SidebarMenu?, keepsActive: Bool = true) {
        activator = calls.hasPanesActive && !PrivateCalls.inTests
            ? PaneActivator(calls: calls, said: { line in DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.warn(line) } } }) : nil
        self.keepsActive = keepsActive
        self.calls = calls
        self.sky = sky
        self.spacesRW = spaces
        self.slots = slots
        self.freezer = freezer
        self.sidebarMenu = sidebarMenu
        quitObserver = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: .main) { [weak self] note in
            guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else { return }
            let pid = app.processIdentifier
            MainActor.assumeIsolated { self?.onAppQuit?(pid) }
        }
        freezer?.delegate = self
    }

    deinit {
        if let quitObserver { NSWorkspace.shared.notificationCenter.removeObserver(quitObserver) }
    }

    func now() -> Double { ProcessInfo.processInfo.systemUptime }
    func sleep(_ seconds: Double) async { try? await Task.sleep(nanoseconds: UInt64(max(0, seconds) * 1_000_000_000)) }

    nonisolated fileprivate static func hostApp(_ a: NSRunningApplication) -> HostApp? {
        guard !a.isTerminated, let bundle = a.bundleIdentifier else { return nil }
        // LaunchServices doesn't always publish launchDate for accessory
        // apps. A PID and bundle alone aren't enough for a whole-app write.
        let started = a.launchDate ?? StartTrace.started(a.processIdentifier)
        return HostApp(pid: a.processIdentifier, bundleId: bundle, launchedAt: started?.timeIntervalSince1970)
    }

    func running(bundleId: String) -> [HostApp] {
        NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).compactMap(Self.hostApp)
    }

    func app(pid: pid_t) -> HostApp? { runningApp(pid).flatMap(Self.hostApp) }
    // (EPERM: it runs, as another user's; ESRCH: gone.)
    func processRuns(pid: pid_t) -> Bool { pid > 0 && (kill(pid, 0) == 0 || errno == EPERM) }

    func policy(pid: pid_t) -> HostPolicy? {
        guard let a = runningApp(pid) else { return nil }
        switch a.activationPolicy {
        case .regular: return .regular
        case .accessory: return .accessory
        case .prohibited: return .prohibited
        @unknown default: return nil
        }
    }

    // A foreground app shipped inside an agent may not have registered with LaunchServices yet.
    var embeddedApp: ((String) -> URL?)?
    func dashboardURL(_ app: HostApp) -> URL? {
        guard let expected = embeddedApp?(app.bundleId), let running = runningApp(app.pid),
              app.matches(Self.hostApp(running)), let url = running.bundleURL,
              url.resolvingSymlinksInPath() == expected.resolvingSymlinksInPath() else { return nil }
        return expected
    }
    private func applicationURL(_ bundleId: String) -> URL? {
        NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId) ?? embeddedApp?(bundleId)
    }

    // Defaults on argv are an AppKit convention. Other runtimes can reject them or open them as
    // document names. Use them only for apps on the system volume. The browser has its own contract.
    nonisolated static func acceptsDefaults(_ url: URL) -> Bool {
        url.resolvingSymlinksInPath().path.hasPrefix("/System/Applications/")
    }

    // Third-party runtimes may activate themselves as soon as their
    // first window appears, even with LaunchServices activation off.
    func stageLaunch(bundleId: String) -> Bool {
        guard bundleId != safariIdentifier, let url = applicationURL(bundleId), embeddedApp?(bundleId) == nil else { return false }
        return !Self.acceptsDefaults(url)
    }

    // (Chrome's and Edge's own: their command line, `--no-startup-window`, HostEngine `chromiumArguments`.)
    private func launchArguments(_ arguments: [String], for bundleId: String, at url: URL) -> [String] {
        bundleId == safariIdentifier || HostTarget.isChromium(bundle: bundleId) || Self.acceptsDefaults(url) ? arguments : []
    }

    // Since 27.3 we cannot move an individually hidden launch out of its Space.
    // Keep activation off. An early Safari launch stays hidden until its
    // normal open, which asks the extension for a new window of our own.
    func launchDockless(bundleId: String, arguments: [String], hidden: Bool) -> Bool {
        guard !Self.blocksLaunch(running(bundleId: bundleId), runs: { self.processRuns(pid: $0) }),
              let url = applicationURL(bundleId) else { return false }
        return calls.launchDockless(url, arguments: launchArguments(arguments, for: bundleId, at: url), hidden: hidden) { ok in
            if !ok { Task { @MainActor in Diagnostics.warn("host: LaunchServices didn't start \(bundleId) with no Dock icon") } }
        }
    }

    func launchDocked(bundleId: String, arguments: [String], hidden: Bool) -> Bool {
        guard let url = applicationURL(bundleId) else { return false }
        return calls.launchDocked(url, arguments: launchArguments(arguments, for: bundleId, at: url), hidden: hidden) { ok in
            if !ok { Task { @MainActor in Diagnostics.note("host: LaunchServices' open of \(bundleId) with its Dock icon answered no (a running instance it made a regular app may answer so)") } }
        }
    }

    // Whether an instance already running stops a launch: only one whose process still runs. NSWorkspace can still list
    // an app for a moment after its process ended (2026-11-20 12:16:42: Weather's exit heard, its new launch refused
    // 2 ms on, "couldn't be started with no Dock icon"); the engine waits for that exit, then launches.
    nonisolated static func blocksLaunch(_ listed: [HostApp], runs: (pid_t) -> Bool) -> Bool {
        listed.contains { runs($0.pid) }
    }

    func terminate(pid: pid_t) -> Bool {
        guard !PrivateCalls.inTests, let a = NSRunningApplication(processIdentifier: pid), !a.isTerminated else { return false }
        ax.forget(pid: pid)
        return a.terminate()
    }

    private var batching = false
    private var displaysMemo: [DisplaySpaces]??
    // (One poll's: a running app read once (each a LaunchServices request), the session's state once.)
    private var appMemo: [pid_t: NSRunningApplication?] = [:]
    private var awayMemo: Bool?
    // (One poll's window-server reads, taken off the main thread just before it: `prefetch`. Only a poll's own batch
    // uses them, and only one taken just now; any read they don't hold is made as it comes.)
    private var prefetched: PollReads?
    private var pollReads: PollReads?
    private var allWindowsMemo: [ServerWindow]?
    func batch(_ body: () -> Void) {
        if batching { return body() }
        batching = true
        displaysMemo = nil
        if let p = prefetched, ProcessInfo.processInfo.systemUptime - p.at < PollReads.fresh { pollReads = p }
        prefetched = nil
        defer { batching = false; displaysMemo = nil; appMemo = [:]; awayMemo = nil; pollReads = nil; allWindowsMemo = nil }
        body()
    }
    var prefetches: Bool { !PrivateCalls.inTests }
    func prefetch(windows: [Int]) async {
        let sky = self.sky, refuses = spacesRW.refuses
        prefetched = await Task.detached(priority: .userInitiated) { PollReads.read(sky: sky, refuses: refuses, windows: windows) }.value
    }
    private func runningApp(_ pid: pid_t) -> NSRunningApplication? {
        guard batching else { return NSRunningApplication(processIdentifier: pid).flatMap { $0.isTerminated ? nil : $0 } }
        if let memo = appMemo[pid] { return memo }
        let a = NSRunningApplication(processIdentifier: pid).flatMap { $0.isTerminated ? nil : $0 }
        appMemo[pid] = .some(a)
        return a
    }
    // The managed Spaces, parsed (SLSCopyManagedDisplaySpaces): once per poll inside `batch`, else each time.
    private func readDisplays() -> [DisplaySpaces]? {
        guard batching else { return spacesRW.displays() }
        if let memo = displaysMemo { return memo }
        let read = pollReads?.displays.flatMap(DisplaySpaces.parse) ?? spacesRW.displays()
        displaysMemo = .some(read)
        return read
    }

    func launching(pid: pid_t, for seconds: Double) { ax.launching(pid: pid, for: seconds) }
    func appVersion(pid: pid_t) -> String? {
        guard let url = NSRunningApplication(processIdentifier: pid)?.bundleURL, let info = Bundle(url: url)?.infoDictionary else { return nil }
        return "\(info["CFBundleShortVersionString"] as? String ?? "?") (\(info["CFBundleVersion"] as? String ?? "?"))"
    }
    func appVersion(bundleId: String) -> String? {
        guard let url = applicationURL(bundleId), let info = Bundle(url: url)?.infoDictionary else { return nil }
        return "\(info["CFBundleShortVersionString"] as? String ?? "?") (\(info["CFBundleVersion"] as? String ?? "?"))"
    }
    // Reading another app's defaults can wait indefinitely for a privacy
    // decision on the main thread. A normal quit lets the app handle its own
    // restoration and unsaved documents. The screen suite alone supplies a
    // known restoration policy for the disposable windows it controls.
    var fixtureKeepsWindows: ((String) -> Bool?)?
    func keepsWindowsAtQuit(pid: pid_t) -> Bool {
        guard let fixtureKeepsWindows, let bundle = app(pid: pid)?.bundleId else { return true }
        return fixtureKeepsWindows(bundle) ?? true
    }

    private var pressErrors: [Int: Int32] = [:]
    func close(pid: pid_t, window: Int) async -> Bool {
        let r = await ax.close(pid: pid, window: window)
        if r == .success { pressErrors[window] = nil } else { pressErrors[window] = r.rawValue }
        return r == .success
    }
    func pressError(window: Int) -> Int32? { pressErrors[window] }
    func asking(pid: pid_t, window: Int) async -> Bool? { await ax.asking(pid: pid, window: window) }
    func minimize(pid: pid_t, window: Int) async -> Bool { await ax.minimize(pid: pid, window: window) }
    func restore(pid: pid_t, window: Int) async -> Bool { await ax.restore(pid: pid, window: window) }
    func canRestore(pid: pid_t, window: Int) async -> Bool { await ax.canRestore(pid: pid, window: window) }

    func isHidden(pid: pid_t) -> Bool? {
        guard let a = runningApp(pid) else { return nil }
        return a.isHidden
    }

    func setHidden(_ hidden: Bool, for app: HostApp) async -> Bool {
        await ax.setHidden(hidden, for: app)
    }

    func unhide(pid: pid_t) -> Bool {
        guard !PrivateCalls.inTests, let a = NSRunningApplication(processIdentifier: pid), !a.isTerminated else { return false }
        return a.unhide()
    }

    // Sent off the main thread, its answer waited for (at most `reopenAnswerWait`), never interacting, and what came of
    // it said in the log: answered (the app took it: its handler ran), sent and not answered in time, refused by the
    // system (errAEEventNotPermitted -1743: Automation would need its entitlement and the person's consent), or not
    // delivered (its process gone). Seen 2026-11-17 on the real screen without the apple-events entitlement: Chameleon
    // logged each reopen at once, the Phone's UIKit logged `aevt/rapp` and came forward (a reopen is one of the events
    // a hardened app sends without Automation's consent). True: sent to a running app (the answer is the log's).
    nonisolated static let reopenAnswerWait = 1.0
    private let reopenQueue = DispatchQueue(label: "margin.host.reopen", qos: .userInitiated)
    func reopen(pid: pid_t) -> Bool {
        guard !PrivateCalls.inTests, let a = NSRunningApplication(processIdentifier: pid), !a.isTerminated else { return false }
        let bundle = a.bundleIdentifier ?? "pid \(pid)"
        reopenQueue.async { Self.sendReopen(pid: pid, bundle: bundle) }
        return true
    }
    nonisolated private static func sendReopen(pid: pid_t, bundle: String) {
        let event = NSAppleEventDescriptor(eventClass: AEEventClass(kCoreEventClass), eventID: AEEventID(kAEReopenApplication),
                                           targetDescriptor: NSAppleEventDescriptor(processIdentifier: pid), returnID: AEReturnID(kAutoGenerateReturnID),
                                           transactionID: AETransactionID(kAnyTransactionID))
        guard let desc = event.aeDesc else { return }
        var reply = AEDesc()
        let t0 = ProcessInfo.processInfo.systemUptime
        let err = AESendMessage(desc, &reply, AESendMode(kAEWaitReply | kAENeverInteract), Int(reopenAnswerWait * 60))
        AEDisposeDesc(&reply)
        let ms = Int(((ProcessInfo.processInfo.systemUptime - t0) * 1000).rounded())
        let said: String
        switch Int(err) {
        case Int(noErr): said = "delivered: answered in \(ms) ms"
        case Int(errAETimeout): said = "sent, not answered within \(ms) ms (the app's handler hadn't run)"
        case -1743: said = "REFUSED by the system (error -1743: Automation's entitlement and the person's consent would be needed)"
        case Int(procNotFound), Int(connectionInvalid): said = "not delivered (error \(err): its process is gone)"
        default: said = "error \(err) after \(ms) ms"
        }
        DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.note("host: a reopen (kAEReopenApplication) to \(bundle) (pid \(pid)): \(said)") } }
    }

    func enhancedUserInterface(pid: pid_t) async -> Bool? { await ax.enhancedUserInterface(pid: pid) }
    func setEnhancedUserInterface(pid: pid_t, _ on: Bool) async -> Bool { await ax.setEnhancedUserInterface(pid: pid, on) }

    func windows(pid: pid_t) async -> [HostWindow]? { await ax.windows(pid: pid) }
    func window(pid: pid_t, number: Int) async -> HostWindow? { await ax.window(pid: pid, number: number) }
    func setFullScreen(pid: pid_t, window: Int, _ on: Bool) async -> Bool { await ax.setFullScreen(pid: pid, window: window, on) }
    func isFullScreen(pid: pid_t, window: Int) async -> Bool? { await ax.isFullScreen(pid: pid, window: window) }
    func mainWindow(pid: pid_t) async -> Int? { await ax.mainWindow(pid: pid) }
    func focusedWindow(pid: pid_t) async -> Int? { await ax.focusedWindow(pid: pid) }
    func frame(pid: pid_t, window: Int) async -> CGRect? { await ax.frame(pid: pid, window: window) }
    private var frameErrors: [Int: Int32] = [:]
    func setFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool) async -> Bool {
        let r = await ax.setFrame(pid: pid, window: window, frame, size: size)
        if r == .success { frameErrors[window] = nil } else { frameErrors[window] = r.rawValue }
        return r == .success
    }
    func setLiveFrame(pid: pid_t, window: Int, _ frame: CGRect, size: Bool, from: CGRect?) async -> Bool {
        let result = await ax.setFrame(pid: pid, window: window, frame, size: size, live: true, from: from)
        frameErrors[window] = result == .success ? nil : result.rawValue
        return result == .success
    }
    func frameError(window: Int) -> Int32? { frameErrors[window] }
    func refreshWindow(pid: pid_t, window: Int) async -> Bool { await ax.refresh(pid: pid, window: window) }

    func activate(pid: pid_t, window: Int, focus: NativeFocus?, stillWanted: () -> Bool) async -> Bool {
        guard !PrivateCalls.inTests, let a = NSRunningApplication(processIdentifier: pid), !a.isTerminated,
              stillWanted() else { return false }
        let raised = await ax.raise(pid: pid, window: window, allowed: focusCheck(focus, pid, window))
        // AX can yield long enough for a user to select another Space.
        guard stillWanted(), !a.isTerminated else { return false }
        return a.activate(from: NSRunningApplication.current, options: []) || raised
    }
    func frontmost(pid: pid_t, focus: NativeFocus?) async -> Bool {
        guard !PrivateCalls.inTests, NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return false }
        let allowed = focusCheck(focus, pid, focus?.window ?? 0)
        // A process-front request can report success and give the window
        // keys while a different tile still receives clicks. Let the app
        // activate itself. The AX queue checks the launch and Space just
        // before the request, then the engine verifies focus and page hits.
        return await ax.frontmost(pid: pid, allowed: allowed)
    }

    func uninterrupted(since started: Double) -> Bool { DesktopFocus.uninterrupted(since: started) }

    func focusLaunch(_ focus: DesktopFocus) async -> Bool {
        guard let allowed = desktopCheck(focus) else { return false }
        return await ax.frontmost(pid: focus.launch.pid, allowed: allowed)
    }

    func raiseDesktopWindow(_ focus: DesktopFocus) async -> Bool {
        guard let allowed = desktopCheck(focus) else { return false }
        return await ax.raise(pid: focus.launch.pid, window: focus.window, allowed: allowed)
    }

    private func desktopCheck(_ focus: DesktopFocus) -> (@Sendable () -> Bool)? {
        let pid = focus.launch.pid
        guard !PrivateCalls.inTests, let id = CGWindowID(exactly: focus.window), id > 0 else { return nil }
        return { [sky] in
            guard focus.launch.identifies(NSRunningApplication(processIdentifier: pid).flatMap(Self.hostApp)),
                  let info = CGWindowListCopyWindowInfo(.optionIncludingWindow, id) as? [[String: Any]],
                  info.count == 1, info[0][kCGWindowNumber as String] as? Int == focus.window,
                  (info[0][kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid,
                  sky.spaces(forWindows: [id]) == [focus.desktop],
                  let rows = sky.managedDisplaySpaces(),
                  (focus.beneath ? DisplaySpaces.beneathDisplay(rows, desktop: focus.desktop, shell: focus.shell)
                                 : DisplaySpaces.selectionDisplay(rows, from: focus.desktop, to: focus.shell,
                                                                  launchDesktop: focus.desktop)) != nil else { return false }
            return DesktopFocus.uninterrupted(since: focus.started)
        }
    }

    private func focusCheck(_ focus: NativeFocus?, _ pid: pid_t, _ window: Int) -> @Sendable () -> Bool {
        guard let focus else { return { true } }
        return { [calls, sky] in
            guard let id = UInt32(exactly: window), id > 0 else { return false }
            let app = NativeFocus.currentLaunch(focus.launch) {
                NSRunningApplication(processIdentifier: pid).flatMap(Self.hostApp)
            }
            guard let rows = sky.managedDisplaySpaces() else { return false }
            let pair: (current: UInt64, owner: pid_t)?
            if focus.groupBase != nil {
                guard let displays = DisplaySpaces.parse(rows),
                      displays.filter({ $0.current == focus.shell && $0.fullScreen.contains(focus.shell) }).count == 1 else { return false }
                pair = (focus.shell, 0)
            } else {
                pair = DisplaySpaces.nativePair(rows, source: focus.source, shell: focus.shell)
            }
            return focus.matches(pid: pid, window: window, app: app,
                                 spaces: sky.spaces(forWindows: [id]), tiles: calls.tiles(of: focus.source),
                                 document: (calls.values(of: focus.tile)?["TileWindowID"] as? NSNumber)?.intValue,
                                 pair: pair)
        }
    }
    func frontApp() -> pid_t? { NSWorkspace.shared.frontmostApplication?.processIdentifier }

    // ---- all panes active ----
    var keepsPanesActive: Bool { keepsActive && PaneRecords.keepsPanes && activator.map { !$0.refused } == true }
    var paneFronting: PaneFronting? { keepsPanesActive ? activator : nil }
    var paneDelivery: PaneFronting? { activator.flatMap { $0.refused ? nil : $0 } }
    func frontProcess() -> pid_t? { activator?.frontProcess() }
    func makeFront(pid: pid_t, window: Int) -> Bool { activator?.makeFront(pid: pid, window: window) ?? false }
    func focusWithoutRaise(pid: pid_t, window: Int) -> Bool { activator?.focusWithoutRaise(pid: pid, window: window) ?? false }
    func keepActive(_ w: PaneWindow) { activator?.keep(w) }
    func moveActive(_ w: PaneWindow, from: Int) { activator?.move(w, from: from) }
    func releaseActive(_ w: PaneWindow) { activator?.release(w) }
    func releaseActiveNow(_ list: [PaneWindow]) { if !list.isEmpty { activator?.releaseAll(list) } }
    func appActive(pid: pid_t) async -> Bool? {
        guard !PrivateCalls.inTests, NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return nil }
        return await ax.isFrontmost(pid: pid)
    }

    func focusPage(pid: pid_t, window: Int) async -> Bool {
        guard !PrivateCalls.inTests, NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return false }
        return await ax.focusPage(pid: pid, window: window)
    }
    func heldModifierKeys() -> [String] {
        // (The session's state: what apps read as they start, the window server's own keys included.)
        let f = CGEventSource.flagsState(.combinedSessionState)
        return [(CGEventFlags.maskControl, "control"), (.maskAlternate, "option"), (.maskShift, "shift"), (.maskCommand, "command")]
            .filter { f.contains($0.0) }.map(\.1)
    }
    private let chrome = SafariChromeAX()
    func chromeRead(pid: pid_t, window: Int) async -> HostChromeRead? {
        guard NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return nil }
        return await chrome.read(pid: pid, window: window)
    }
    func chromeAct(pid: pid_t, window: Int, _ action: HostChromeAction) async -> Bool {
        guard NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return false }
        return await chrome.act(pid: pid, window: window, action)
    }
    func passKey(pid: pid_t, keyCode: UInt16, flags: CGEventFlags) -> Bool {
        guard !PrivateCalls.inTests, NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return false }
        // (Posted to its process, never at the HID tap: the system's modifier state isn't touched (simulated keys with
        // modifier flags posted there left Control and Fn held for the whole Mac, 2026-11-14). A private source: the
        // session's combined state isn't either.)
        let modifiers: CGEventFlags = [.maskCommand, .maskShift, .maskAlternate, .maskControl, .maskSecondaryFn]
        let before = CGEventSource.flagsState(.hidSystemState).intersection(modifiers)
        let source = CGEventSource(stateID: .privateState)
        guard let down = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: true),
              let up = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: false) else { return false }
        down.flags = flags
        up.flags = flags
        down.postToPid(pid)
        up.postToPid(pid)
        // (Nothing left held that wasn't before: the person's own ⌘, still down, was.)
        let left = CGEventSource.flagsState(.hidSystemState).intersection(modifiers).subtracting(before)
        if !left.isEmpty { Diagnostics.warn("host: a key passed on to pid \(pid) left modifiers held (\(left.rawValue)): not ours to post at the HID tap, check") }
        return true
    }
    func watchChrome(pid: pid_t, _ heard: @escaping () -> Void) -> Bool { chrome.watch(pid: pid, heard) }
    func unwatchChrome(pid: pid_t) { chrome.unwatch(pid: pid) }
    func pointer() -> CGPoint? { PointerWatch.location }

    // The View › Show Sidebar item's title (SafariAX, ShellSafariSidebar.swift): "Hide Sidebar" while it's open,
    // "Show Sidebar" while it's closed; in another language, unknown.
    func safariSidebar(pid: pid_t) async -> HostSidebar {
        guard let menu = sidebarMenu() else { return .unknown }
        let title: String? = await withCheckedContinuation { c in menu.title(pid: pid) { c.resume(returning: $0) } }
        guard let title, !title.isEmpty else { return .unknown }
        if title == "Hide Sidebar" { return .open }
        if title == "Show Sidebar" { return .closed }
        return .unknown
    }

    func pressSafariSidebar(pid: pid_t) async -> Bool {
        guard let menu = sidebarMenu() else { return false }
        return await withCheckedContinuation { c in menu.press(pid: pid) { c.resume(returning: $0) } }
    }

    func rebuildSafariToolbars(pid: pid_t) async -> (done: Bool, said: String) {
        guard let menu = sidebarMenu() else { return (false, "Safari's menus aren't pressed here") }
        guard NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return (false, "Safari isn't running") }
        return await withCheckedContinuation { c in menu.rebuildToolbars(pid: pid) { c.resume(returning: ($0, $1)) } }
    }
    func safariTop(pid: pid_t, window: Int) async -> (top: CGFloat, toolbar: Bool)? {
        guard NSRunningApplication(processIdentifier: pid).map({ !$0.isTerminated }) == true else { return nil }
        return await ax.safariTop(pid: pid, window: window)
    }
    // KERN_PROCARGS2: its argument count, its executable's path, then each argument, NUL-ended (a process of the same
    // user's: no permission).
    func processArguments(pid: pid_t) -> [String]? {
        var mib: [Int32] = [CTL_KERN, KERN_PROCARGS2, pid]
        var size = 0
        guard sysctl(&mib, 3, nil, &size, nil, 0) == 0, size > 4, size < 1 << 22 else { return nil }
        var buf = [UInt8](repeating: 0, count: size)
        guard sysctl(&mib, 3, &buf, &size, nil, 0) == 0, size > 4 else { return nil }
        let argc = Int(buf.withUnsafeBytes { $0.load(as: Int32.self) })
        var i = 4
        while i < size, buf[i] != 0 { i += 1 } // its executable's path
        while i < size, buf[i] == 0 { i += 1 }
        var out: [String] = []
        while i < size, out.count < argc {
            let start = i
            while i < size, buf[i] != 0 { i += 1 }
            out.append(String(decoding: buf[start..<i], as: UTF8.self))
            i += 1
        }
        return out.count == argc ? Array(out.dropFirst()) : nil
    }

    // Safari's own preference (in its container, or the old place); never written.
    func safariAutoShowsToolbar() -> Bool? {
        guard !PrivateCalls.inTests else { return nil }
        let home = FileManager.default.homeDirectoryForCurrentUser
        for path in ["Library/Containers/com.apple.Safari/Data/Library/Preferences/com.apple.Safari.plist", "Library/Preferences/com.apple.Safari.plist"] {
            if let d = NSDictionary(contentsOf: home.appendingPathComponent(path)), let v = d["AutoShowToolbarInFullScreen"] as? NSNumber { return v.boolValue }
        }
        return nil
    }

    func serverWindows(pid: pid_t) -> [ServerWindow]? {
        if batching, let all = pollReads?.all {
            if allWindowsMemo == nil { allWindowsMemo = CGWindowSource().parse(all, of: nil) }
            return allWindowsMemo?.filter { $0.pid == pid }
        }
        return CGWindowSource().read(of: [pid])?.filter { $0.pid == pid }
    }
    func onScreenWindows() -> [ServerWindow]? {
        if batching, let list = pollReads?.onScreen { return CGWindowSource().parse(list, of: []) }
        return CGWindowSource().onScreen()
    }
    func windowOnScreen(_ number: Int) -> (onScreen: Bool, alpha: Double)? {
        guard number > 0, let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, CGWindowID(number)) as? [[String: Any]],
              let w = list.first(where: { ($0[kCGWindowNumber as String] as? NSNumber)?.intValue == number }) else { return nil }
        return ((w[kCGWindowIsOnscreen as String] as? NSNumber)?.boolValue ?? false, (w[kCGWindowAlpha as String] as? NSNumber)?.doubleValue ?? 1)
    }
    func displayFrames() -> [CGRect]? {
        var count: UInt32 = 0
        guard CGGetActiveDisplayList(0, nil, &count) == .success, count > 0 else { return nil }
        var ids = [CGDirectDisplayID](repeating: 0, count: Int(count))
        guard CGGetActiveDisplayList(count, &ids, &count) == .success else { return nil }
        return ids.prefix(Int(count)).map { CGDisplayBounds($0) }
    }
    func screenAway() -> Bool {
        if batching, let memo = awayMemo { return memo }
        let away = readScreenAway()
        if batching { awayMemo = away }
        return away
    }
    private func readScreenAway() -> Bool {
        if CGDisplayIsAsleep(CGMainDisplayID()) != 0 { return true }
        guard let session = CGSessionCopyCurrentDictionary() as? [String: Any] else { return false }
        if session["CGSSessionScreenIsLocked"] as? Bool == true { return true }
        return session[kCGSessionOnConsoleKey as String] as? Bool == false
    }
    func currentSpaces() -> [String]? {
        readDisplays()?.map { d in "\(d.current.map { "\($0)" } ?? "none")\(d.current.map { c in d.spaces.contains { $0.id == c } } == false ? " (not listed)" : "")" }
    }
    func bounds(window: Int) -> CGRect? { sky.modelBounds(of: window) }
    // Read each millisecond, off the main thread: what follows it is on the screen in the same frame as the window. (Read
    // each 8 ms on the main thread it was a frame behind at every step, the real Mac 2026-12-22. A read is some 10 µs.)
    nonisolated private static let watching = DispatchQueue(label: "margin.window-sizes", qos: .userInteractive)
    func changed(window: Int, from seen: CGRect?, within seconds: Double) async -> CGRect? {
        let sky = self.sky, until = DispatchTime.now().uptimeNanoseconds + UInt64(max(0, seconds) * 1e9)
        return await withCheckedContinuation { done in
            Self.watching.async {
                while let now = sky.modelBounds(of: window) {
                    if now != seen { return done.resume(returning: now) }
                    guard DispatchTime.now().uptimeNanoseconds < until else { break }
                    usleep(1000)
                }
                done.resume(returning: nil)
            }
        }
    }
    func spaces(window: Int) -> [UInt64]? {
        if batching, let read = pollReads?.spaces[window] ?? nil { return read }
        return spacesRW.spaces(of: window)
    }
    func orderedIn(window: Int) -> Bool? { sky.orderedIn(window) }
    func associatedWindows(_ window: Int) -> [Int]? { sky.associatedWindows(window) }
    func spaceType(_ space: UInt64) -> Int? { calls.spaceType(space) }

    private func display(of space: UInt64) -> DisplaySpaces? {
        readDisplays()?.first { $0.spaces.contains { $0.id == space } }
    }

    func spaceExists(_ space: UInt64) -> Bool? {
        guard let displays = readDisplays() else { return nil }
        return displays.contains { $0.spaces.contains { $0.id == space } }
    }

    func currentSpace(onDisplayOf space: UInt64) -> UInt64? { display(of: space)?.current }

    func setCurrentSpace(_ space: UInt64) -> Bool {
        guard let d = display(of: space) else { return false }
        return calls.setCurrent(space, display: d.display)
    }

    // Check the origin in the very same fresh read that names the display.
    // A gesture or a display change can supersede the engine's earlier read.
    func setCurrentSpace(_ space: UInt64, from origin: UInt64, launchDesktop: UInt64?) -> Bool {
        guard let rows = sky.managedDisplaySpaces(),
              let display = DisplaySpaces.selectionDisplay(rows, from: origin, to: space, launchDesktop: launchDesktop) else { return false }
        return calls.setCurrent(space, display: display)
    }

    // The Desktop made current and `space` again at once, back to back: the window server goes on drawing the Space
    // it left under the one made current, until macOS changes Space itself (27.3, the real Mac 2026-12-21: `space`
    // current throughout, no Dock, no menu bar; decisions/2026-12-21-windowed-apps-beneath.md). The pair checked in
    // the very read that names the display, as a selection is.
    func showBeneath(_ desktop: UInt64, under space: UInt64) -> Bool {
        guard let rows = sky.managedDisplaySpaces(),
              let display = DisplaySpaces.beneathDisplay(rows, desktop: desktop, shell: space) else { return false }
        return calls.setCurrent(desktop, then: space, display: display)
    }

    func swipe(to desktop: UInt64, from space: UInt64) -> Bool {
        guard let rows = sky.managedDisplaySpaces(), let steps = DisplaySpaces.steps(rows, from: space, to: desktop),
              let id = display(of: space)?.display else { return false }
        // (The display's middle, by its UUID; "Main", or one not found, is the main display.)
        let frame = displayFrame(id) ?? CGDisplayBounds(CGMainDisplayID())
        return DockSwipe.post(right: steps > 0, at: CGPoint(x: frame.midX, y: frame.midY))
    }
    private func displayFrame(_ uuid: String) -> CGRect? {
        var count: UInt32 = 0, ids = [CGDirectDisplayID](repeating: 0, count: 16)
        guard CGGetActiveDisplayList(16, &ids, &count) == .success else { return nil }
        return ids.prefix(Int(count)).first {
            CGDisplayCreateUUIDFromDisplayID($0).map { CFUUIDCreateString(nil, $0.takeRetainedValue()) as String } == uuid
        }.map(CGDisplayBounds)
    }

    func desktop(onDisplayOf space: UInt64) -> UInt64? { display(of: space)?.desktops.first }

    // Full-screen Spaces with no owner (an emptied one keeps neither a pid nor a tile).
    func ownerlessFullScreenSpaces() -> [UInt64]? {
        guard let raw = sky.managedDisplaySpaces() else { return nil }
        var out: [UInt64] = []
        for d in raw {
            for s in (d["Spaces"] as? [[String: Any]]) ?? [] {
                guard (s["type"] as? NSNumber)?.intValue == ManagedSpace.fullScreenType, let id = (s["id64"] as? NSNumber)?.uint64Value else { continue }
                let tiles = ((s["TileLayoutManager"] as? [String: Any])?["TileSpaces"] as? [Any])?.count ?? 0
                if s["pid"] == nil, tiles == 0 { out.append(id) }
            }
        }
        return out
    }

    func unownedFullScreenSpaces() -> [UInt64]? {
        guard let raw = sky.managedDisplaySpaces() else { return nil }
        var out: [UInt64] = []
        for d in raw {
            for s in (d["Spaces"] as? [[String: Any]]) ?? [] {
                guard (s["type"] as? NSNumber)?.intValue == ManagedSpace.fullScreenType, let id = (s["id64"] as? NSNumber)?.uint64Value, s["pid"] == nil else { continue }
                out.append(id)
            }
        }
        return out
    }

    func windowOwner(_ window: Int) -> pid_t? {
        guard window > 0, let info = CGWindowListCopyWindowInfo([.optionIncludingWindow], CGWindowID(window)) as? [[String: Any]],
              let d = info.first(where: { ($0[kCGWindowNumber as String] as? Int) == window }) else { return nil }
        return (d[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value
    }

    // A group check needs every owner from this instant. Each separate CGWindowList read can
    // wait for our Core Animation transaction. Ask once, by number (including offscreen members).
    func windowOwners(_ windows: [Int]) -> [Int: pid_t] {
        guard !windows.isEmpty, windows.allSatisfy({ $0 > 0 && CGWindowID(exactly: $0) != nil }) else { return [:] }
        // CGWindowList takes unboxed window numbers, as in QuickBar.
        var ids = windows.map { UnsafeRawPointer(bitPattern: $0) }
        guard let list = CFArrayCreate(nil, &ids, windows.count, nil),
              let rows = CGWindowListCreateDescriptionFromArray(list) as? [[String: Any]] else { return [:] }
        var result: [Int: pid_t] = [:]
        for row in rows {
            guard let n = row[kCGWindowNumber as String] as? Int,
                  let pid = row[kCGWindowOwnerPID as String] as? NSNumber, result[n] == nil else { return [:] }
            result[n] = pid.int32Value
        }
        return result
    }

    func listedFullScreenSpaces() -> [UInt64]? { readDisplays()?.flatMap(\.fullScreen) }

    func nativeSpaces(source: UInt64, shell: UInt64) -> (current: UInt64, owner: pid_t)? {
        guard let rows = sky.managedDisplaySpaces() else { return nil }
        return DisplaySpaces.nativePair(rows, source: source, shell: shell)
    }

    func fullScreenSpaceOwners() -> [UInt64: pid_t]? {
        guard let raw = sky.managedDisplaySpaces() else { return nil }
        var out: [UInt64: pid_t] = [:]
        for d in raw {
            for s in (d["Spaces"] as? [[String: Any]]) ?? [] {
                guard (s["type"] as? NSNumber)?.intValue == ManagedSpace.fullScreenType, let id = (s["id64"] as? NSNumber)?.uint64Value else { continue }
                out[id] = (s["pid"] as? NSNumber)?.int32Value ?? 0
            }
        }
        return out
    }

    func destroyFullScreenSpace(_ space: UInt64) -> Bool { calls.destroyFullScreenSpace(space) }
    func sweepSpaces(_ spaces: [UInt64]) async -> Bool {
        guard !PrivateCalls.inTests, !spaces.isEmpty, let executable = Bundle.main.executableURL else { return false }
        let process = Process()
        process.executableURL = executable
        process.arguments = SpaceSweep.arguments(spaces)
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        return await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
            process.terminationHandler = { c.resume(returning: $0.terminationReason == .exit && $0.terminationStatus == 0) }
            do { try process.run() } catch {
                process.terminationHandler = nil
                return c.resume(returning: false)
            }
            DispatchQueue.global().asyncAfter(deadline: .now() + SpaceSweep.runWait) { if process.isRunning { process.terminate() } }
        }
    }
    // The Dock's exit of a leftover (DockTiles.swift `DockExit`): set by the shell when its calls are there.
    var leftoverExit: DockExit?
    var exitsLeftovers: Bool { leftoverExit != nil && !PrivateCalls.inTests }
    func makeCurrent(_ space: UInt64, hiding previous: UInt64) -> Bool {
        guard let leftoverExit, !PrivateCalls.inTests, let d = display(of: space), d.current == previous,
              d.spaces.contains(where: { $0.id == previous }) else { return false }
        return leftoverExit.makeCurrent(space, hiding: previous, display: d.display)
    }
    func exitLeftover(_ space: UInt64, tile: UInt64, window: Int, goto: UInt64) -> Bool? {
        guard let leftoverExit, !PrivateCalls.inTests else { return nil }
        return leftoverExit.exit(space, tile: tile, window: window, goto: goto)
    }
    func reserve(_ edges: SlotEdges, space: UInt64) -> Bool { slots.reserve(edges, space: space) }
    func reserved(space: UInt64) -> SlotEdges? { slots.reserved(space: space) }

    var directTilesAvailable: Bool { calls.hasDirectTiles }
    func transferTile(_ tile: UInt64, to space: UInt64, afterBase: Bool) -> Bool {
        directTilesAvailable && calls.transferTile(tile, to: space, afterBase: afterBase)
    }
    func tileSpacing(_ space: UInt64) -> CGSize? { directTilesAvailable ? calls.spacing(space) : nil }
    func setTileSpacing(_ value: CGSize, space: UInt64) -> Bool {
        directTilesAvailable && calls.setSpacing(value, space: space)
    }
    func assign(_ launch: HostApp, to space: UInt64) -> Bool {
        guard !PrivateCalls.inTests, launch.launchedAt != nil,
              let kind = spaceType(space), kind == ManagedSpace.desktopType || kind == ManagedSpace.fullScreenType,
              launch.identifies(app(pid: launch.pid)) else { return false }
        return sky.assignProcess(launch.pid, to: space)
    }

    func freeze() -> Bool {
        guard let freezer else { return false }
        if case .frozen = freezer.freeze() { return true }
        return false
    }
    // (Margin's own window's last changes committed first, its ground's holes among them: the screen shows the windows
    // as they are when it's revealed, and a change still waiting for this turn's end would be a frame late.)
    func reveal() {
        if freezer?.isLive == true { CATransaction.flush() }
        freezer?.reveal(.ready)
    }
    var freezeLive: Bool { freezer?.isLive == true }

    func watchOpens(pid: pid_t, _ heard: @escaping (Int32) -> Void) -> Bool {
        guard listeners[pid] == nil else { return true }
        let token = calls.listen(pid: pid) { code in
            DispatchQueue.main.async { MainActor.assumeIsolated { heard(code) } }
        }
        guard let token else { return false }
        listeners[pid] = token
        return true
    }

    func stopWatchingOpens(pid: pid_t) {
        guard let token = listeners.removeValue(forKey: pid) else { return }
        calls.stopListening(token, pid: pid)
    }

    // ---- the tiles ----
    func tiles(of space: UInt64) -> [UInt64]? { calls.tiles(of: space) }
    func tileWindow(_ tile: UInt64) -> Int? { (calls.values(of: tile)?["TileWindowID"] as? NSNumber)?.intValue }
    func tileMinSize(_ tile: UInt64) -> CGSize? {
        guard let m = (calls.values(of: tile)?["SizeConstraints"] as? [String: Any])?["Min"] as? [String: Any],
              let w = (m["Width"] as? NSNumber)?.doubleValue, let h = (m["Height"] as? NSNumber)?.doubleValue, w.isFinite, h.isFinite, w >= 1, h >= 1 else { return nil }
        return CGSize(width: w, height: h)
    }
    func maxTiles(of space: UInt64) -> Int? {
        let manager = calls.values(of: space)?["TileLayoutManager"] as? [String: Any]
        return ((manager?["Max Tile Config"] as? [String: Any])?["Width"] as? NSNumber)?.intValue
    }
}

// One poll's window-server reads, taken off the main thread (RealHostSystem `prefetch`): every window (`.optionAll`, as
// `serverWindows` reads them), the ones on screen (as `onScreenWindows`), the managed Spaces (raw, as `readDisplays`
// parses them) and some windows' Spaces (as `spaces(window:)`, mask 7). Nil: that read gave nothing (read again as it
// comes). Used by the poll only within `fresh` of being taken.
nonisolated struct PollReads: @unchecked Sendable {
    static let fresh = 0.25
    let at: Double
    let all: [[String: Any]]?
    let onScreen: [[String: Any]]?
    let displays: [[String: Any]]?
    let spaces: [Int: [UInt64]?]

    static func read(sky: SkyLight, refuses: Bool, windows: [Int]) -> PollReads {
        let all = CGWindowListCopyWindowInfo([.optionAll, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]
        let onScreen = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]
        var spaces: [Int: [UInt64]?] = [:]
        if !refuses {
            for w in Set(windows) { if let n = UInt32(exactly: w), n > 0 { spaces[w] = .some(sky.spaces(forWindows: [n], mask: 7)) } }
        }
        return PollReads(at: ProcessInfo.processInfo.systemUptime, all: all, onScreen: onScreen,
                         displays: refuses ? nil : sky.managedDisplaySpaces(), spaces: spaces)
    }
}

// (The freezer's reports, on the main actor: a freeze held, or revealed by Margin or by its own watchdog.)
extension RealHostSystem: FreezerDelegate {
    func freezer(_ freezer: Freezer, reported: FreezeReport) {
        switch reported {
        case .froze: screenHeld?(true)
        case let .revealed(_, why, heldMs), let .revealFailed(_, why, _, _, heldMs):
            // (Its watchdog's reveal said, with how long it held: what was under way after it was seen.)
            if why == .watchdog { Diagnostics.warn("host: the freeze let go by its watchdog after \(heldMs) ms: what came after it was seen") }
            // (A watchdog's report comes a moment late, on its way from the freezer's queue: a freeze taken again
            // meanwhile (HostEngine `renewFreeze`, `freezeAgain`) is still holding the screen.)
            if !freezer.isLive { screenHeld?(false) }
        case .freezeFailed: break
        }
    }
}
