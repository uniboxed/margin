// The host engine (docs/MARGIN-APP.md phase 3, docs/HOSTING-CORE.md): another app's window shown in Margin's page area,
// on macOS 27 and later only (HostDestination.hostsApps; decisions/2026-12-18-hosting-needs-macos-27.md,
// decisions/2026-12-18-remove-route-before-27.md). A state machine over HostSystem, so every step and every fallback
// runs in the unit tests against a stand-in (shell/tests/host-tests.swift).
//
// Margin's window keeps its whole width (its own full-screen Space, nothing reserved at its edges): the theme draws its
// frame around the page area, and the hosted window sits under Margin's window, in the page area, seen through it there
// (Margin's window in front of what it hosts, 2026-11-17: MarginWindowController `keepFront`).
//
// One route, process placement (`placeProcess`), each step timed in the log:
//   1. launch   an app is normally started with no Dock icon. Only system apps and the browser receive AppKit
//               defaults on the command line (HostSystem). An app already running (the person opened it, its Dock
//               icon) is hosted as it is: never started again, never quit, its Dock icon left; its window given back
//               exactly as it was when Margin stops hosting it. (Safari the person opened: the person is asked first
//               whether Margin restarts it with those arguments, margin-core session/restart.rs; on Restart it's quit
//               and started again here, `restartSafari`, Margin's from then on.) Safari: Margin asks its own extension
//               for a new window (`requestSafariWindow`) and hosts only that window.
//   2. window   its main window (Safari: the new one Margin asked for, found by the window server), its frame and Space
//               recorded before anything moves it.
//   3. assign   its launch assigned to Margin's Space (the window server's process assignment, `assign`): the window and
//               every later one of that launch open there. Recorded in the marker, released (back to its Desktop) when
//               the last host of that launch goes.
//   4. place    a full-screen-capable document joins the single full-screen Space's group (FullScreenGroup.swift,
//               `tryDirect`: the Dock's add-tile, DockTiles.swift, else its own full-screen ask and the tile's transfer
//               into Margin's Space) and is laid out at the page area as a member (`direct`). Anything else is an
//               ordinary window (window mode): framed in the page area by Accessibility (resizable: the page area,
//               within its own minimum and maximum, what's left centred; fixed: centred), checked by the window server.
//   5. front    its app activated (the front app, the keys); Margin's window stays in front of its window.
// Switching to a host already opened (`show`): no launch, no full-screen change: the one shown before parked (its app
// hidden, `parkProcess`; a member stays where it is, under Margin's page), the target shown and its app activated. Web
// items of one Safari profile stay a tab switch (the session's, the engine isn't asked).
// Live resize: during a drag of the sidebar's edge the one shown follows each page area live (`dragging`, `follow`: at
// most one change a display frame, one in flight): a member by the group's divider, a window-mode window by
// Accessibility.
//
// Margin's window leaving full screen (`parkShown`), or the shown window found outside Margin's Space by the poll:
// the one shown is parked at once. A failure falls back without leaving anything behind: window mode if the window can
// be framed, else given back; an app Margin started for that open quit again, the one shown before shown again. A
// Safari window Margin asked for is closed by its copy at every failure after the ask; one whose close isn't confirmed
// is kept in the marker (`leftSafariWindows`) and closed later (the poll, quit, the next launch).
//
// Safety: the only windows Accessibility moves or resizes are a window-mode host's, its frame recorded first (in the
// marker too) and given back before its app is quit; only the apps Margin hosts (and the Safari windows it made) are
// touched; never a click. A marker (hosted.json) lists them for the next launch after a crash (`recover`), which
// releases each launch's assignment, takes a window out of full screen, gives a window-mode window its frame back, and
// quits only the apps Margin started (never leaving an app saved as in full screen or at Margin's page area). Every
// operation runs one at a time, in order; Margin's quit gives its hosts back at once inside its own, and neither it nor
// a row's close waits for an app's exit (heard in the background; an open of that app meanwhile waits for it).

// The hosting core's reconciler (HostReconciler.swift, docs/HOSTING-CORE.md stage 3) drives it: a first open and a show
// take their placement from it (`launch` → a window, `reopen` when its app runs with none, `bringForward` when its
// window isn't listed until its app is, then the placing above), and the poll reconciles every host with what it should
// be (the observed model, HostModel.swift), applying one correction at a time in this engine's queue, each logged as
// `host: <app>: <observed> → <correction> (<budget left>)`: leftovers closed, a replaced or reopened window adopted, a
// window-mode window off screen brought forward, the predictable fallback when a budget's spent.

import AppKit
import MarginCore

final class HostEngine {
    // (The OS-neutral waits' defaults: the core's, host/waits.rs; a test sets its own.)
    struct Options {
        var directTiles = false
        var launchWait = HostCore.wait("launchWait", 10.0) // the app's process after it's asked to start
        // While a hosted Safari window is visible and Safari's in front: its own toolbar window's place read this often
        // (Safari's chrome: a sheet brings it down, `chromeTicked`); nil: never (the stand-in's tests: the poll's alone).
        var chromeTick: Double? = PrivateCalls.inTests ? nil : 0.1
        // An app started only once the keys it would read as it starts are let go (margin-core host/keys.rs), looked at
        // this often while they're held, at most this long (a key the system holds down by mistake never blocks an app).
        var keysEvery = HostCore.wait("keysEvery", 0.05)
        var keysWait = HostCore.wait("keysWait", 30.0)
        // An app given its Dock icon in place so its window can go full screen (docked.rs): a regular app by then, its
        // window's AXFullScreen settable by `dockReadWait` after that (each checked every `every`).
        var dockWait = 1.0
        var dockReadWait = 1.0
        var windowWait = HostCore.wait("windowWait", 12.0) // its first window (Safari restoring windows can take a while)
        var fullScreenWait = 6.0
        // An app's full-screen ask with nothing to show for it this long after (no new full-screen Space of its app, its
        // AXFullScreen not on): refused. Asked again once the proper way (on its Desktop, its app in front), then failed.
        var fullScreenRefusal = 1.5
        // A fresh launch's document asked from Margin's Space first, its Desktop and its app's front taken only if that
        // ask hasn't begun this long after (`frontBeforeAsk` off). Tried to save the detour's ~0.5 s (Freeform, App
        // Store 2.2 s, 2026-12-17 20:27), it made Freeform slower: asked from Margin's Space it took 2.8 s to begin, 4.5 s
        // in all (20:56:33). Kept off: its Desktop and its app's front taken before the first ask, as before.
        var askFirstRefusal = 0.5
        var frontBeforeAsk = true
        // A fresh document admitted by the Dock's add-tile (`admitDocked`, DockTiles.swift) when the group's operations
        // have it: no ask of its own, no Space of its own, no Space change. Off: the ask and its own Space, as before.
        var dockTiles = true
        // A split's panes taken into Margin's group as tiles too, each laid out at its pane by its own gap and reservation
        // (decisions/2026-12-19-split-panes-as-tiles.md): full screen, no toolbar, from the strip's top to the page's
        // bottom, as a lone show is. Off: a pane in window mode, as before.
        var paneTiles = true
        // ...its app's activation for that ask again (AXFrontmost: it activates itself) seen at most this long after, its
        // Desktop then made current if macOS hasn't (the real Mac, 2026-12-07 22:33:36: Notes front 58 ms after its ask).
        var askAgainFrontWait = 0.5
        var wakeAwayWait = 1.2 // a press made on the Desktop (`pressAway`): its window waited for this at most (the freeze's own watchdog is ~1.7 s)
        // A show revealed as soon as its window is in Margin's Space at the page area, Margin's Space current (2026-11-18
        // night, Tirth: "trust then correct"): its staying there is checked after, unseen, the reconciler putting back
        // what macOS moves. Off: revealed once the whole placing is done.
        var revealEarly = true
        // After a full-screen ask, macOS's own change can still finish once the engine is done: for `lateWatch` after
        // the ask, and after a show, the poll undoes a switch to a Space that wasn't listed before the ask, and acts
        // on a shown window that isn't on screen at its first read.
        var lateWatch = HostCore.wait("lateWatch", 3.0)
        var spaceStillWait = 1.5 // Margin's Space sliding in: over by then
        var memberWait = 0.6 // a window's change macOS makes (laid out, moved, gone): there by then
        var memberEvery = 0.005 // ...read this often (a switch is a move each way: well under 100 ms in all)
        // The visible hosts' order looked at after they're fronted, until the focused one is in front, for this long
        // (then the ones out of place raised once more: `frontVisible`).
        var orderWait = HostCore.wait("orderWait", 0.15)
        // A full-screen window's room above it for its own toolbar window (Safari's, resting just above its window:
        // 52 pt, measured on the real screen), counted in two visible hosts' overlap (`overlapping`). A stacked split's
        // band above a Safari pane is as tall (`SAFARI_TOOLBAR`): its toolbar meets the pane above, never overlaps it.
        // The core's (`TOOLBAR_ROOM`, host/layout.rs).
        var toolbarRoom: CGFloat = HostLayout.toolbarRoom
        // A new pane's toolbar out over its page at its reveal: waited for this long at most, read this often.
        var toolbarRestWait = 0.5
        var pageFocusWait = 0.8 // a new window's page given its keys: tried this long at most (its page listed late)
        var pageFocusEvery = 0.03
        var toolbarEvery = 0.01
        var destroyWait = 1.5
        // A leftover holding only placeholder tiles taken away by the Dock's exit under the screen's cover
        // (`exitLeftovers`): Margin's window shown in full screen waited for this long at most, the leftover current this
        // long before the exit (the real Mac 27.3: accepted 0.15–0.3 s after), the leftover gone and Margin's Space
        // current again this long at most (0.64 s measured), and this many a time.
        var leftoverExit = true
        var leftoverShownWait = 3.0
        var leftoverSettle = 0.2
        var leftoverGoneWait = 2.0
        var leftoverExitLimit = 4
        // ...made current this many times each at most, when the screen is taken to another Space before the exit (an
        // app given the front as Margin's windows leave the screen, its window on the Desktop ordered in: the Dock
        // switched to the Desktop 0.19 s after the leftover was made current, the real Mac 27.3, 2026-12-18 11:50:31).
        var leftoverTries = 3
        // ...and refused with the leftover still read as current: the Dock's own switch away from it, already begun
        // (its slide still running, the read not changed until it lands: 0.28 s, 12:17:37.073–.352), waited for this
        // long at most before it's made current again.
        var leftoverSwitchWait = 0.4
        // ...and after the last one gone, the Dock given this long to settle before anything else (the next admission's
        // pair read once refused just after an exit: "could not verify the source pair (docked)", the real Mac 27.3).
        var leftoverAfter = 0.35
        // A docked admission's current Space taken back from its app's own activation (`admitGroup` `reclaim`): this
        // many times in one admission at most (VS Code's activation took it three times in one open, 2026-12-17).
        var reclaimLimit = 6
        // An app the person started that runs with no window, asked to reopen (`reopenedWindow`): its one new window
        // waited for this long at most.
        var reopenWindowWait = 5.0
        // How long an app that quit (or a launch that exited) is waited on to start itself again: an update's relaunch,
        // Discord's at its launch (its new process within about 4 s, the real Mac 2026-12-18 11:11). (`relaunchedSuccessor`)
        var relaunchWait = 15.0
        var windowPlaceWait = HostCore.wait("windowPlaceWait", 0.6) // a window-mode host's frame set by Accessibility: at most this long for the window server's bounds
        var placeSettle = HostCore.wait("placeSettle", 0.1) // ...or as soon as its bounds changed and then held this long (the size it took: its own limits)
        var parkWait = 0.6 // two tries of 300 ms, as the parker
        // A member given back as its Margin window closes, not hidden at once (its app settling from its exit): hidden
        // once it has settled, this long at most (TextEdit's window of the exit: gone within a second).
        var releaseSettleWait = 2.0
        var exitWait = 7.0 // out of full screen (an app animates it)
        // A failed open's close waits this long for the app's exit (an iPad app with a window open quits after its own
        // 5 s watchdog: seen out 6 ms after a 5 s wait). A row's close and Margin's quit never wait for an app's exit
        // (`close`, `quitAll`): a row's app still running this long after it was asked didn't quit (said, Margin's again).
        var quitWait = HostCore.wait("quitWait", 6.0)
        // Margin's quit waits this long at most for the operation under way (the longest seen: a placing by the slow path,
        // 5.3 s), then gives everything back without it (2026-11-26: the quit never started, Margin was force quit).
        var quitHeldWait = HostCore.wait("quitHeldWait", 8.0)
        var closeWait = HostCore.wait("closeWait", 0.6) // a window closed by its close button before its app's quit: gone by then (seen: 70-290 ms)
        var closePressWait = HostCore.wait("closePressWait", 0.3) // ...its press retried this long when the window was just brought to the current Space (listed late)
        var frameAskWait = 0.3 // a frame given back: asked again this long while Accessibility doesn't take it (listed late)
        var exitUnansweredWait = 0.5 // out of full screen: asked again this long while Accessibility neither takes nor reads it
        // A shown window found outside Margin's Space with Margin's window still in it is brought back at most this many
        // times within `returnsWithin`; past that it's parked with nothing shown (something keeps taking it out).
        var returnsMax = 3
        var returnsWithin = 30.0
        // The reconciler (HostReconciler.swift; its corrections' budgets are the core's, host/driver.rs): a reopen (a
        // Dock-icon click) waits `reopenWait` for a window; a rung of `bringForward` waits `forwardWait` for the window
        // on screen; an app Margin started with no window at all `reopenAfter` into its open is reopened once.
        var reopenWait = HostCore.wait("reopenWait", 2.0)
        var forwardWait = HostCore.wait("forwardWait", 0.5)
        var reopenAfter = HostCore.wait("reopenAfter", 1.5)
        var startupQuestionWait = 60.0 // a confirmed app-modal question, while its row is still selected
        var every = HostCore.wait("every", 0.02)
        var tolerance: CGFloat = CGFloat(HostCore.wait("tolerance", 1))
        var safariBundle = safariIdentifier
        // (`-NSDisableAutomaticTermination YES`: an app with no window in any user Space is one AppKit and UIKit may end
        // on their own; Maps, 2026-11-17, `isAttemptingTermination` twice while parked. The argument domain only: nothing
        // of the app's own settings is written.)
        var appArguments = ["-NSMenuEnableMenuBarAgent", "NO", "-NSDisableAutomaticTermination", "YES"]
        var safariArguments = ["-NSMenuEnableMenuBarAgent", "NO", "-AutoShowToolbarInFullScreen", "YES", "-NSDisableAutomaticTermination", "YES"]
        // Safari with no toolbar at all in the windows Margin hosts (SafariBare.swift, decisions/2026-12-20-safari-bare-built.md):
        // the arguments that pin each of its toolbar configurations hidden, read at each start of Safari (nil: none, and
        // why: the app's need Full Disk Access to read Safari's own, and are off with `MarginSafariBare` NO; a test's are
        // its own). A Safari started with them has every window's toolbar made again, hidden, through Accessibility
        // (`bareSweep`): at most once every `bareEvery`, its toolbar windows waited for to go `bareWait` at most.
        var safariBareArguments: () -> (arguments: [String]?, why: String) = { (nil, "not asked for") }
        var bareWait = 1.5
        var bareEvery = 2.0
        // The pinned configurations Safari saved hidden into the person's own settings, put back as the person had them
        // (SafariBare `repair`, while the pin's marker is there; its identifiers, and whether the pinned Safari is gone:
        // the marker cleared once it's settled; the ones put back), every `bareRepairEvery` while a pinned Safari runs
        // (its own timer, `bareTimer`: whether anything's hosted or not) and once as soon as it's gone (its exit heard,
        // `appQuit`, or the poll's read). Off the engine's queue. A test's records what it's asked.
        var safariBareRepair: @Sendable ([String], Bool) -> [String] = { _, _ in [] }
        var bareRepairEvery = 5.0
        // (Nil: no timer, a test's: `bareTick` called by the test.)
        var bareTimer: Double? = PrivateCalls.inTests ? nil : 5.0
        // (Chrome and Edge: started with no window of their own, their copies asked for each window Margin hosts. Never
        // AppKit's `-Key value` pairs: Chromium reads a bare argument as an address to open.)
        var chromiumArguments = ["--no-startup-window"]
        var personWindowWait = HostCore.wait("personWindowWait", 2.0) // an app the person opened: its window (it has one already, or none)
        var lookWait = 2.0 // a window brought into Margin's Space to be read: Accessibility lists it (by its number)
        var lookEvery = 0.05
        // (A window its app is sizing: followed until its bounds have held still so long, at most so long.)
        var sizeStill = 0.3
        var sizePressed = 0.8 // (a click and the moment its app takes)
        var sizeFollow = 5.0
        var serverAfter = HostCore.wait("serverAfter", 3.0) // an app Margin started whose window Accessibility doesn't list by then: the window server's
        var unhideWait = HostCore.wait("unhideWait", 0.5) // a hidden app unhidden: no longer hidden by then
        // Accessibility refusing a full-screen ask or a frame while its app is still launching (kAXErrorCannotComplete:
        // Mail, 2026-11-17, 0.6 s after its window came; it went full screen anyway a moment later): asked again every
        // `axSettleEvery` for up to `axSettleWait` (done at once if the app shows it took an earlier ask).
        var axSettleWait = 3.0
        var axSettleEvery = 0.1
        // (A full-screen window's toolbar strip, its own window, is never let in front and never left behind by a
        // full-screen attempt backed out: the core's rule, `WindowKinds.isStrip`, at most `WindowKinds.stripMaxHeight` tall.)
        // A window-mode window that couldn't be fitted covering at least this share of Margin's sidebar is never shown
        // over it. (What's let in front of Margin's window is the core's, host/front.rs: none reaching over the sidebar
        // more than 8 pt each way.)
        var sidebarCover: CGFloat = CGFloat(HostCore.wait("sidebarCover", 0.25))
        // The hosting core's loop guard (guard.rs): on. Off only for a test that shows a loop it stops.
        var loopGuard = true
        // The single Space's group (FullScreenGroup.swift): a tile transferred, or the shown Space changed, within
        // `tileMoveWait`; a member's tile laid out at its rect within `tileWait`, read every `memberEvery`. During a drag
        // of the sidebar's edge the one shown follows at most once a display frame (`liveFrame`), one change in flight,
        // each waited for at most `liveWait`; `tileEvery` between the drag's looks.
        var tileMoveWait = 1.0
        // A launch's window restored in a full-screen Space of its own, still settling (just activated by a reopen: an
        // extra window for a moment, Accessibility not yet answering): its checks read again this long at most.
        var restoredSettleWait = 1.5
        // A launch's screen cover (Margin's live page on it) held for its first window this long at most: VS Code's came
        // 4.1 s into its launch, after the 2 s the cover had, and was seen on Margin's Space (the real screen, 2026-12-17).
        var launchCoverWait = 6.0
        var tileWait = 0.3
        var tileEvery = 0.002
        var liveFrame = 1.0 / 120
        var liveWait = 0.05
        // A split's tiles sent in one drag frame, under one freeze: revealed once each is at its rect, this long at most.
        var liveLandWait = 0.15
        var liveLandEvery = 0.002
        // …and read again this long after they're there (a window-server frame at 120 Hz) before the reveal.
        var liveLandSettle = 0.009
        // A pane born in its own full-screen Space whose admission stopped: tried once more this long after.
        var paneAdmitAgain = 0.3
        // All panes active (PanesActive.swift): each change applied once per main-queue turn (off: at once, the tests').
        var activesCoalesced = true
    }

    enum Phase: Equatable {
        case preparing, shown, parked
        // As the core's model numbers it (host/model.rs `Phase`).
        init(model v: Int64) { self = v == 1 ? .shown : v == 2 ? .parked : .preparing }
        var model: Int64 {
            switch self {
            case .preparing: return 0
            case .shown: return 1
            case .parked: return 2
            }
        }
    }

    // A host. What the hosting decisions read of it is the core's (host/model.rs, by `handle`: docs/CORE-REFACTOR.md
    // step 2 part 1a): each such field below reads and writes the engine's core, nothing kept here. The OS's own (its
    // Spaces, tile, toolbars, Accessibility's bookkeeping) is kept here. A class: every reference reads the same host.
    final class Host {
        private let model: HostCore
        let handle: UInt32
        let id: HostID
        let target: HostTarget
        let pid: pid_t // (also the core's, given at its making: it never changes)
        // (An app's: chosen again just before it's first moved, HostWindowChoice.)
        var window: Int { get { Int(model.int(handle, .window)) } set { model.setInt(handle, .window, Int64(newValue)) } }
        var launchedByMargin: Bool // ownership can pass to the desktop when another document is open
        let madeByMargin: Bool // a Safari window Margin's extension made in a Safari Margin didn't start
        let safariWindow: Int? // a Safari window a copy made for Margin: the copy's id for it (full screen and close go through it)
        var phase: Phase {
            get { Phase(model: model.int(handle, .phase)) }
            set { model.setInt(handle, .phase, newValue.model); if newValue == .shown { everShown = true } }
        }
        // Shown in Margin at least once (never only made ready out of sight, or kept out): its app opened by the person
        // while it's parked brings Margin in front with it (`lookBroughtForward`).
        private(set) var everShown = false
        // The page area a member's frame was reserved for.
        var placedPage: CGRect? { get { model.rect(handle, .placedPage) } set { model.setRect(handle, .placedPage, newValue) } }
        var promoted = false
        // Given its Dock icon by Margin (docked.rs): started with it, or made a regular app in place so its window goes
        // full screen. Its own open and type change are Margin's, never said as an open from outside or a promotion.
        var docked = false
        var dockTrial = false
        // Its process started by Margin for this open (not one already running): what a failed first show may quit.
        var freshLaunch = false
        var startedDocked = false // (its process started with its Dock icon: `docked` is also set when given it in place)
        // Why its fresh launch's window never reached a place Margin can take it from (its window never ordered in, or
        // restored in a full-screen Space of its own and not left): the failures a failed first show quits it for.
        var launchAdrift: String?
        var assignRefused = false // (its window kept on its Desktop by macOS as its process was assigned: no Dock-icon retry)
        var desktopAttempt: (started: Double, source: UInt64)?
        var dockSaid = false // (why it wasn't given its Dock icon, said once)
        var outsideOpens = 0
        // Polls in a row its window's bounds didn't read.
        var unread: Int { get { Int(model.int(handle, .unread)) } set { model.setInt(handle, .unread, Int64(newValue)) } }
        // Polls in a row it was found where it mustn't be (shown: outside Margin's Space; parked: in a user Space).
        var strays: Int { get { Int(model.int(handle, .strays)) } set { model.setInt(handle, .strays, Int64(newValue)) } }
        var askedFullScreenAt: Double? // when it was last asked into full screen (for the log of a stray)
        var windowsBeforeAsk: Set<Int> = [] // its app's windows right before that ask (a toolbar strip it makes is new)
        var mode: HostMode { get { HostMode(model: model.int(handle, .mode)) } set { model.setInt(handle, .mode, newValue.model) } }
        var resizable: Bool { get { model.flag(handle, .resizable) } set { model.setFlag(handle, .resizable, newValue) } }
        var unseen = false // Accessibility didn't list its window (on another Space): read once it's in Margin's Space
        var taken = false // its frame and Space recorded (before anything moved it)
        var original: CGRect? // its frame before Margin moved it (top-left coordinates)
        var originalSpace: UInt64? // the Space it was in (a Desktop)
        var away = false // Margin took it out of its Space: put back when it's given back
        var frameChanged = false // Margin set its frame (window mode) and hasn't put it back yet
        var windowMin: CGSize? // window mode, resizable: its own minimum as learnt from a placing (margin-core's `learn_window_min`)
        var draggedIn: CGRect? // the page or pane its window is being dragged in (put back as the drag ends)
        var restsAt: (origin: CGPoint, area: CGRect)? // where its window was last seen in its place, and the page area then (`inPlace`)
        var direct: DirectTile? {
            didSet {
                if (direct != nil) != (oldValue != nil) { model.setFlag(handle, .tiled, direct != nil) }
            }
        }
        var directHome: UInt64?
        // A failed native request or rolled-back transfer gets at most one
        // more try when this same app window is selected from its parked state.
        enum DirectAttempt { case ready, retryOnSelection, declined }
        var directAttempt = DirectAttempt.ready
        // Out of the single Space by macOS's doing, not Margin's (`forgetDeparted`): the Desktop its window was
        // returned to. From there, and only there, it may enter full screen again at its next show.
        var departedTo: UInt64?
        // Taken apart from the single Space by macOS into a full-screen Space of its own (`forgetDeparted`): that Space.
        // From there it's taken back into the group at its next placing, as a pane born in its own Space is (`tryDirect`),
        // main first and alone (`applyLayout`).
        var dissolvedTo: UInt64?
        // Its window read as another process's while it returned from the single Space: Margin's quit never asks
        // its app to quit (decisions/2026-12-16-signed-single-space.md: a failed identity check is never overridden).
        var foreignOwnerRead = false
        // Its launch's restored full screen (its own Space, restored as it started) left once to be admitted from its Desktop
        // as any new launch is (`tryDirect`): never twice.
        var restoredLeft = false
        // A single desktop window entrusted through Open in Margin. Never
        // authorize process assignment, hiding, closing, or quitting with it.
        var borrowed: HostApp?
        // ...the window Margin's reopen of a windowless app made (`reopenedWindow`): it may be in Margin's Space.
        var reopenedLoan = false
        // Its window at its first open a launch surface of Margin's launch (a splash: it can't be resized, whether or not
        // it says it can go full screen; Discord's updater's, the real Mac 2026-12-18 11:41:40 and 11:50:32): its app's
        // document may come after it (`windowGone`: only with another window of its app's there).
        var launchSurface = false
        var exitSpace: UInt64? // the Space its tile last went to on its way out of the group (`stayCurrent`)
        var guestFullScreen: UInt64? // A user-initiated native Space. Never manage its tiles or destroy it.
        var ownFrameFor: CGRect? // window mode, resizable: the page area it keeps a frame of its own in (`learn_own_frame`: FaceTime's aspect ratio)
        var exitUnconfirmed = false // its last exit from full screen wasn't confirmed (Accessibility neither took nor read it)
        var axRefused = false // Accessibility didn't take its frame as it was given back: its close button isn't pressed either
        // In window mode only because its full screen failed (it can go full screen): tried again the next time it's
        // shown from parked, once (the core's ladder counts the failures: host/model/budget.rs).
        var retryFullScreen: Bool { model.flag(handle, .retryFullScreen) }
        var bundleId: String?
        var appLaunchedAt: Double?
        // The reconciler's (HostReconciler.swift): its app's windows when its first show ended (an app Margin started:
        // restored, or made as it launched, the window it hosts aside), the polls in a row its window-mode window was
        // in Margin's Space and off screen, and whether its window went while its app ran (reopened, or another one
        // adopted, before it's given up). The corrections tried and when are the core's (host/driver.rs: a budget per
        // 30 s, a window's framing per show).
        var launchWindows: Set<Int> = []
        var fixedLauncher: Bool {
            if case .app = target { return mode == .window && !resizable }
            return false
        }
        var fittedReplacement = false
        // Set only while a visible fixed-size window is ordered out during handoff.
        var launcherOffScreenAt: Double?
        var lastLauncherScan: Double?
        var replacementGrace: Double { fixedLauncher ? HostReconciler.launcherGrace : HostReconciler.goneGrace }
        var offScreenReads: Int { get { Int(model.int(handle, .offScreenReads)) } set { model.setInt(handle, .offScreenReads, Int64(newValue)) } }
        // Polls in a row a shown member wasn't at the page area.
        var offPageReads: Int { get { Int(model.int(handle, .offPageReads)) } set { model.setInt(handle, .offPageReads, Int64(newValue)) } }
        var gone: Bool { get { model.flag(handle, .gone) } set { model.setFlag(handle, .gone, newValue) } }
        var goneAt: Double? { get { model.real(handle, .goneAt) } set { model.setReal(handle, .goneAt, newValue) } }
        // Shown this show (the core's, from its phase: set when shown, kept while it's placed again, cleared when parked).
        var wasShown: Bool { model.flag(handle, .wasShown) }
        // Its full-screen window's own toolbar windows (`ownToolbar`): left as they are while they're where it is.
        var toolbars: Set<Int> = []
        var toolbarFitAttempted = false
        var loanTitleBlocked = false
        // Its route held below tiles (the hosting core's routes: its app kept fighting its tile, now or in an earlier
        // run of this version of it): a plain member from its next placing, never a tile again this run.
        var noTiles: Bool { get { model.flag(handle, .noTiles) } set { model.setFlag(handle, .noTiles, newValue) } }
        // Its window's own minimum (its tile's `SizeConstraints`' `Min`, read as its tile comes into Margin's Space or its
        // own full-screen Space is listed, again at each drag's start and each sizing): its tile never sized below it
        // (`frame`: the page area, or that minimum with its right edge the page area's). Nil: none known.
        var minSize: CGSize? { get { model.rect(handle, .minSize)?.size } set { model.setRect(handle, .minSize, newValue.map { CGRect(origin: .zero, size: $0) }) } }
        // The narrowest its window was seen holding in its tile (a rect it followed): with no minimum said by its tile, the
        // one it's taken to have once it leaves a narrower one (the first rect it didn't take).
        var narrowestHeld: CGFloat? { get { model.real(handle, .narrowestHeld).map { CGFloat($0) } } set { model.setReal(handle, .narrowestHeld, newValue.map { Double($0) }) } }
        // Its role and rect in Margin's page area as it was last laid out (docs/PEEK-SPLIT.md §1): main at the page area
        // (nil) unless a layout gave it a card's or a pane's rect (`setLayout`).
        var role: HostRole { get { HostRole(model: model.int(handle, .role)) } set { model.setInt(handle, .role, newValue.model) } }
        var rect: CGRect? { get { model.rect(handle, .rect) } set { model.setRect(handle, .rect, newValue) } }
        // Its own look at being off screen while it's visible (`backOnScreen`, docs/PEEK-SPLIT.md §4: every visible host
        // its own budget, never one shared by a split's panes): when it was last shown (made visible, or the one shown),
        // whether giving up was said (reset when it's newly visible). Its tries, a stray's returns and the re-entries into
        // full screen are the core's budgets (host/model/budget.rs).
        var visibleAt: Double { get { model.real(handle, .visibleAt) ?? 0 } set { model.setReal(handle, .visibleAt, newValue) } }
        var offSaid: Bool { get { model.flag(handle, .offSaid) } set { model.setFlag(handle, .offSaid, newValue) } }
        // Its window came into Margin's Space with its tile a moment ago (its first open): a raise doesn't take for it
        // (made a moment ago, moved between Spaces); `frontVisible` doesn't read it again (the move out and back that
        // brought it in front went with the route before macOS 27). Cleared once it has been fronted.
        var freshFront: Bool { get { model.flag(handle, .freshFront) } set { model.setFlag(handle, .freshFront, newValue) } }
        // Made in the engine's core (`model`) as a new host: preparing, main at the page area, full screen, resizable,
        // nothing counted (host/model.rs `HostState::new`, as these fields started here); gone from it with this object.
        init(model: HostCore, app: String, id: HostID, target: HostTarget, pid: pid_t, window: Int, launchedByMargin: Bool, madeByMargin: Bool, safariWindow: Int? = nil) {
            self.model = model
            handle = model.modelAdd(id: id.raw, app: app, window: window, pid: pid)
            self.id = id
            self.target = target
            self.pid = pid
            self.launchedByMargin = launchedByMargin
            self.madeByMargin = madeByMargin
            self.safariWindow = safariWindow
        }
        deinit { model.modelRemove(handle) }
        // An app the person opened (running before Margin hosted it, its Dock icon): never quit, given back as it was.
        var personApp: Bool {
            if case .app = target { return !launchedByMargin }
            return false
        }
        var profile: String? { target.copyWindow?.profile ?? nil }
        var safariRole: SafariRole {
            if case .safariWindow(_, let role) = target { return role }
            return .main
        }
    }

    // The engine's options. What the core's decisions read of them (host/model/visible.rs `ModelOptions`) is sent to it
    // whenever they change (a test's change after init too): one call each.
    var options: Options { didSet { core.configure(tolerance: options.tolerance, toolbarRoom: options.toolbarRoom, returnsMax: options.returnsMax, returnsWithin: options.returnsWithin) } }
    private let sys: HostSystem
    private var assignments: [pid_t: HostMarker.Assignment] = [:]
    private let markerURL: URL?
    private let ownPid: Int32
    // All panes active (PanesActive.swift, the section below): the kept set, the scene Margin's window last told, the
    // one step queued, the let-go waiting for its grace.
    let actives = PanesActiveKeeper()
    private var activeScene: PaneClickScene?
    private var activeQueued = false
    private var activeDue: DispatchWorkItem?
    private var activeTerminate: NSObjectProtocol?
    var onKeptActive: ((Set<pid_t>) -> Void)? // the apps kept active changed (the pane click tap's word)
    // The hosts, by id; also by handle (the core's decisions answer hosts by handle). The core knows which host the
    // engine holds as each id (`setHost`, the only writer).
    private(set) var hosts: [HostID: Host] = [:]
    private var byHandle: [UInt32: Host] = [:]
    private func setHost(_ id: HostID, _ host: Host?) {
        removeDesktopMember(id)
        if let old = hosts[id] {
            resetDirect(old)
            byHandle[old.handle] = nil
        }
        hosts[id] = host
        if let host { byHandle[host.handle] = host }
        core.list(id, host?.handle)
    }
    private func host(_ h: UInt32?) -> Host? { h.flatMap { byHandle[$0] } }
    // Whether this host (not another of its id: a reopen's, while this one's close goes on in the background) is shown.
    private func isShown(_ host: Host) -> Bool { shown == host.id && hosts[host.id] === host }
    // Hosts whose row's close goes on in the background (core host/closing.rs `Hide`, `Detach`), by handle: out of
    // `hosts` from the moment they're out of sight, so nothing else acts on them; in the marker until they're done; an
    // open of their app waits for them (launch.rs `closing`), as Margin's quit does (`QuitAllRun`).
    private var closingHosts: [UInt32: Host] = [:]
    private var closingTasks: [UInt32: Task<Void, Never>] = [:]
    // Whether a close goes on in the background now; every one over (the tests' word).
    var closingInBackground: Bool { !closingHosts.isEmpty }
    func closesOver() async { while let t = closingTasks.values.first { await t.value } }
    // The focused host (docs/PEEK-SPLIT.md §1): the visible host with the keys. With one visible host, the one shown.
    // The core's (host/model/visible.rs `shown`): set through it (a new one's time it was shown; the layout follows it
    // outside a whole layout's change: `set_shown`), then Margin's window told. Its id read here without a call, kept as
    // last set: nothing else sets it.
    private var shownID: HostID?
    private(set) var shown: HostID? {
        get { shownID }
        set {
            // (A tile beside a windowed app focused: the split's windowed panes are still shown.)
            if let page = desktopPage, let id = newValue, !page.members.contains(where: { $0.id == id }), !applyingLayout,
               !(isVisible(id) && page.members.contains { isVisible($0.id) }) {
                endDesktopPage()
            }
            shownID = newValue
            core.setShown(newValue, now: sys.now())
            announceHosted()
        }
    }
    // Every host visible in Margin's page area now (`shown` among them), each at its rect (nil: the page area), its role
    // and its place back to front. With one visible host: `[shown: main at the page area]`, kept so by `shown` itself.
    // The core's (its layout): read by the decisions there; here as a whole only for the tests.
    var visible: [HostID: HostVisible] { core.layoutEntries() }
    // A whole layout being applied (`setLayout`): the layout is the layout's, not `shown`'s,
    // until it's done. The core's.
    private var applyingLayout: Bool { core.applying }
    private(set) var launched: [pid_t: HostApp] = [:] // apps Margin started, while they run
    // A placement failure doesn't authorize quit. On the next explicit
    // attempt, only the same launch with the same sole window can be retried.
    private var failedPlacements: [pid_t: (app: HostApp, window: Int, at: Double)] = [:]
    private(set) var leftSafariWindows: [HostMarker.SafariWindow] = [] // Safari windows Margin asked for, their close not confirmed
    // A left window's tries while its copy was linked and listed neither its id nor a window where it is (by entry).
    private var leftUnfound: [HostMarker.SafariWindow: Int] = [:]
    static let leftUnfoundTries = 3
    // A Safari Margin started, left running unverified at a quit for another build: still Margin's in the marker, so the
    // build that starts next asks it to quit in its recovery, as this quit would have (decisions/2026-12-20-stale-safari-
    // ids-after-an-update.md). Never asked to quit by this Margin.
    private var nextBuildsSafari: [pid_t: HostApp] = [:]
    // The page area and the display's area (top-left coordinates): the core's (every host's own page area is read there).
    private(set) var placement: HostPlacement { get { core.placement } set { core.placement = newValue } }
    var pageRect: CGRect { placement.page }
    private(set) var marginWindow = 0 {
        didSet {
            if marginWindow != oldValue, let observer = presentations {
                presentations = HostPresentations.Window(observer.owner)
            }
        }
    }
    // Optional shadow of the native app slot. A new shell invalidates
    // every outstanding reply to its predecessor, even in the same Space.
    var presentations: HostPresentations.Window?
    private(set) var marginSpace: UInt64 = 0
    // An operation under way (`serial`'s; two only once Margin's quit stopped waiting for one held: `quitHeldWait`).
    var busy: Bool { !underWay.isEmpty }
    private(set) var quitting = false // Margin quits: nothing is shown or activated any more
    // Hosted apps that quit by themselves, waited on to start again (`watchRelaunch`): by item.
    struct RelaunchWatch { let old: HostApp; let target: HostTarget; let ours: Bool; let wasShown: Bool }
    private var relaunchWatch: [HostID: RelaunchWatch] = [:]
    // Apps Margin asked to quit that hadn't within `quitWait`, nothing asked (`takeBack`): Margin's again, though the quit
    // asked can still be carried out late (Music, 17 s after its ask, the real Mac 2026-12-18 15:04:28: reused for an
    // open meanwhile, it vanished from Margin's page area). An open asks one again before reusing it (`openNew`); one
    // that quits while hosted is opened again if it was the one shown (`appQuit`).
    private var lateQuits: [pid_t: HostApp] = [:]
    private var relaunchesFollowed: [HostID: Int] = [:] // a first open's, in turn (at most 2)
    private(set) var relaunchedPids: Set<pid_t> = [] // processes an app started itself again as: Margin's, never relaunched by it
    private var quitAsked: Set<pid_t> = [] // apps asked to quit during Margin's quit
    // Apps Margin started, asked to quit by their row's close (Margin keeps running) and not gone yet: no longer
    // Margin's (`launched` doesn't have them), their exit heard in the background (`appQuit`); in the marker as asked.
    // (The apps a row's close asked to quit, their exits watched: the core's, host/exits.rs, `core.exits*`.)
    private typealias Exiting = HostCore.Exiting
    private var leftWindows: [HostMarker.Window] = [] // windows Margin's quit couldn't finish giving back: the marker's, for the next launch
    var onEvent: ((HostEvent) -> Void)?
    // Wired by the shell to the extension's request for a new window (a profile's; nil the default one): the copy's
    // answer (its id for the window, its bounds), nil if it wasn't made.
    var requestSafariWindow: ((String?) async -> HostSafariWindow?)?
    // ...and for a window in another role (a card, a pane: docs/PEEK-SPLIT.md §1): its profile and role. Nil: only main
    // windows are asked for (a card's or a pane's first open fails at its window).
    var requestRoleWindow: ((String?, SafariRole) async -> HostSafariWindow?)?
    // A Chrome or Edge window for a web item (its copy's profile, the item: the session's `requestWindow`).
    var requestBrowserWindow: ((String?, String?) async -> HostSafariWindow?)?
    // Told every visible host's window as they change (docs/PEEK-SPLIT.md §1: Margin's window's holes): each one's
    // window, rect, role, place and focus, back to front; only while more than one is visible, and once ([]) after.
    var hostedWindows: (([HostShownWindow]) -> Void)?
    private var hostedWindowsSaid: [HostShownWindow] = []
    // Wired by the shell to the copy's close of a window it made for Margin (the profile, the copy's id). True: asked.
    var closeSafariWindow: ((String?, Int) async -> Bool)?
    // Wired by the shell to what a profile's copy lists of its windows now (the copy's id and bounds, top-left
    // coordinates), nil while that copy isn't linked: a left window whose id its copy no longer has is found there by its
    // place (`closeLeftSafariWindows`).
    var safariCopyWindows: ((String) -> [(id: Int, bounds: CGRect)]?)?
    // Margin quitting because another build takes its place (an install): told by the app as its quit begins. A Safari
    // Margin started and couldn't verify at that quit stays Margin's in the marker (`nextBuildsSafari`).
    var quitForAnotherBuild = false
    // Wired by the shell to the copy's `setWindowState` (the profile, the copy's id, full screen or normal): a Safari
    // window's full screen, which Accessibility can't set while it's on another Space. True: the copy asked Safari.
    var safariFullScreen: ((String?, Int, Bool) async -> Bool)?
    // Wired by the shell to the copy's `hostFocusWindow` (the profile, the copy's id): a Safari window brought in front of
    // its app's others by Safari itself, when Accessibility's raise didn't take (frontVisible). True: done.
    var safariFocus: ((String?, Int) async -> Bool)?
    // Wired by the shell: waits until that profile's extension copy is linked (true), before Safari's windows are read
    // and a window asked for, so windows a Safari just started restores meanwhile are never taken for Margin's own.
    var safariLinked: ((String?) async -> Bool)?
    // Told the window of the host now shown in Margin's Space (nil: none is): Margin's window is in front of it, its
    // page area a hole over it (MarginWindowController `setHosted`).
    var hostedWindow: ((Int?) -> Void)?
    var refreshWindowControls: (() -> Void)?
    var liveFrameLanded: ((Int) -> Void)?
    var presentLiveFrame: (() async -> Void)?
    // Told the window of a host its row's close takes out of sight (core host/closing.rs `Hide`), before `hostedWindow`
    // says it's no longer the one shown: its hole closed at once, never kept (MarginWindowController `closeHole`).
    var hostedClosed: ((Int) -> Void)?
    // Whether the window shown may be placed past the display's edge (`shownPassesEdge`), said before each window
    // `hostedWindow` says and when its tile goes: Margin's window decides with it whether its page area may pass the
    // window's edge (the core's `page_slides`: a theme's Library slides the page then, else makes room).
    var hostedTile: ((Bool) -> Void)?
    // Asked as a switch's freeze is about to be let go, Margin's window told the new holes (`untilDrawn`): the Margin
    // window hosting's last push that changes its page area (a number, core page/drawn.rs) and a check that's true once
    // its page said it drew it; nil: nothing to wait for (none hosting, its page not up or not on screen, every push
    // drawn already).
    var layoutDrawn: (() -> (mark: Int, drawn: () -> Bool)?)?
    // Told when a slow step starts for a host (its first open, its placing again: Margin's page area shows a loading
    // animation for it) and when it's over (nil).
    var loading: ((HostID?) -> Void)?
    // The page area's cover, just said (`loading`), on the screen: returns once it is (none: at once).
    var coverDrawn: (() async -> Void)?
    // Told the window of a new app brought into Margin's Space only to be read, or made ready out of sight (not shown
    // yet: Margin's window is in front of it and opaque meanwhile, so it's never seen), nil once that's over.
    var cover: ((Int?) -> Void)?
    // Told before a hosted window's full-screen ask (true) and once it's over (false), under the freeze: Margin's screen
    // held as it is by a picture of it over every Space (MarginWindowController `screenCover`), as macOS shows the
    // window's Desktop for the ask and slides to its new Space. The freeze covers that only ~1.7 s; a slow Safari showed
    // the Desktop with a small window on it, then the slide (Tirth, 2026-12-10). Returns whether it's up.
    var screenCover: ((Bool) -> Bool)?
    // Asked before that cover over a new Safari window's ask, when Margin's page area may show a hosted window through
    // it: a picture of that page taken (its browser's copy), for the cover to draw under Margin's (MarginWindows
    // `coverPage`); returns once it's there or given up (`coverPageWait` at most). Nil: none taken.
    var prepareScreenCover: (() async -> Void)?
    // Whether the screen's cover is up in its own Space over macOS's transitions (MarginWindows `screenCoverAbove`,
    // CoverSpace.swift): then it holds the screen in the freeze's place, and no freeze is taken under it (a freeze holds
    // every frame still, Margin's live page on the cover with it; the cover over the transitions hides them alone).
    var screenCoverAbove: (() -> Bool)?
    // Whether that cover is on the screen as it's meant to be seen (MarginWindows `screenCoverDrawn`: two frames since it
    // went up, the page lent to it drawn there). A freeze under it is let go only then (`holdCover`): let go at once, the
    // screen showed one frame with Margin's page gone from its window and not yet on the cover, the whole screen white
    // (the real screen, 2026-12-20, an app's first open). Nil: let go at once (the harness, the tests).
    var screenCoverDrawn: (() -> Bool)?
    // Told a normal window of the hosted app shown that's on screen in Margin's Space, reaches outside the page area and
    // came while nothing was being opened (its Settings or second document, dragged over the sidebar): Margin's window
    // lets it in front until it's gone (nil). See `lookForOthers`.
    var others: ((Int?) -> Void)?
    // Told, at each poll in steady state, what the on-screen list has of Margin's window and the one shown (`FrontRead`):
    // Margin's window checks it's in front of it (MarginWindowController `frontRead`). See `lookFront`.
    var front: ((FrontRead) -> Void)?
    private var hostedSaid: Int?
    private var revealed: HostID? // the host whose show was revealed mid-way (`revealNow`), until its next placing
    private var otherSaid: Int?
    // Whether an operation ran since the last look (what's first seen then came with it). What each look saw is the
    // core's (host/front.rs).
    private var ranSinceLook = true
    // The last full-screen ask: when, and the full-screen Spaces listed before it (the poll's late watch, `lateWatch`).
    private var shownAt: Double { core.shownAt } // when the one shown was last shown or placed (the core's: `set_shown`)
    // The poll's look at the window server's on-screen list: reads in a row something of Margin's Space wasn't on
    // screen, when it was last acted on, and whether giving up was said.
    private var offReads = 0
    // (The tries, and what was said, are each host's own: Host.offTries, `backOnScreen`.)
    // What the poll last read of each host, said when it changes (the log of a stray names what was read before it).
    private struct PollRead: Equatable { var phase: Phase; var spaces: [UInt64]?; var marginHere: Bool; var onScreen: String }
    private var pollSaid: [HostID: PollRead] = [:]
    private var pollHeldSince: Double?
    private var coverSaid: Int?
    private var loadingSaid: HostID?
    private var freezeHolds = 0 // steps holding the freeze now (Margin's quit gives every host back at once)
    private var openWanted: (@MainActor () -> Bool)? // the open under way still wanted (`open`'s `wanted`; nil: always)
    private var takingOutside: HostID? // the one explicit Open in Margin, never a normal pick or preparation
    private var openAsksFirst: HostID? // the open under way asks before taking a window of the person's (`open`'s `asksFirst`)
    // A switch's activation of its app (switchIn), started alongside and not waited for there: the next operation waits for
    // it first (`serial`), so two activations never overtake each other.
    private var fronting: Task<Void, Never>?

    private var tail: Task<Void, Never>?
    // The operations under way, by their turn: the caller's name (`serial`'s `what`) and since when.
    private var underWay: [Int: (what: String, since: Double)] = [:]
    private var turns = 0
    // The oldest of them, as the log says it (`quitAll()`, under way 1200 ms); nil: none.
    var underWayLine: String? { underWay.values.min { $0.since < $1.since }.map { "\($0.what), under way \(ms(since: $0.since)) ms" } }
    private var jumps = 0
    private var leftTried = -Double.infinity // the last try at closing leftSafariWindows
    private(set) var leftTrying = false // the poll's try at them under way (outside the queue)

    // The hosting core's observed model (HostObserver.swift, docs/HOSTING-CORE.md stage 2): fed at each poll and at the
    // end of each operation, logged; nothing here reads it to decide anything. `observation`: Accessibility's
    // notifications and reads for it (nil: the window server's alone).
    let observer: HostObserver
    // The lists of an app's windows on every Space this engine read since the last poll (its own reads, kept for the
    // observer: it reads no list of its own).
    private var serverSeen: [pid_t: [ServerWindow]] = [:]
    // Margin's quick windows (QuickBar.swift), by their window number: the person's, never hosted (margin-core
    // kinds.rs). Set by the shell before one is brought in front.
    var quickWindows: Set<Int> = []
    // A link from another app on its way to a quick window (asked of the copy, not yet known by its number): no new
    // window of its app is taken for one Margin opened to wake a profile meanwhile (the real Mac, 2026-12-05 15:55: the
    // quick window, made as a wake's window was due, was parked out of sight as that one), none adopted. No window is
    // classified by it (HostObserver.update). Counted by the shell; held at most `quickPendingLimit` from the last one
    // handed over, so an answer that never comes (its session gone) never stops adoption for good.
    var quickPending = 0 { didSet { if quickPending > oldValue { quickPendingAt = sys.now() } } }
    private var quickPendingAt = 0.0
    static let quickPendingLimit = 15.0 // (the copy's own relink wait, 6 s, the bar's look for its window, 1.5 s, and room)
    var quickOnItsWay: Bool { quickPending > 0 && sys.now() - quickPendingAt < Self.quickPendingLimit }
    // The first window Margin hosted in each Safari it started (the lowest number): what Safari had below it it restored
    // as it started (Margin's to close, never the person's): `safariOthersOpen`.
    private var safariFirstHosted: [pid_t: Int] = [:]
    private var reconcileQueued = false
    // A person's operation (open, show, close, a page area's change, a park, the quit) runs: the tile changes it makes
    // are Margin's plan, not reactions the loop guard counts (the hosting core's guard.rs).
    private var planned = false
    // The routes held per app (the hosting core's routes.rs), saved beside the marker: routes.json.
    private var routesURL: URL? { markerURL?.deletingLastPathComponent().appendingPathComponent("routes.json") }
    // The person's "Hide apps from the Dock when Margin opens them" (Settings › Apps; the shell's: on unless turned off),
    // asked at each start of an app. Off: every app Margin starts has its Dock icon (docked.rs).
    var hidesFromDock: () -> Bool = { true }
    static let hideFromDockKey = "hideAppsFromDock"
    // The apps that go full screen only with their Dock icon (the hosting core's docked.rs), per version: docked.json.
    private var dockedURL: URL? { markerURL?.deletingLastPathComponent().appendingPathComponent("docked.json") }
    // A host moved to a safer route (the loop guard stopped it, its full screen failed): for the sidebar's note.
    var onRoute: ((HostID, String) -> Void)?
    // Its own hosting core: its loop guard, its causes, its routes (never shared with another engine). Read by the
    // tests to drive the loop guard (its hold), never written from outside.
    let core: HostCore

    // Live resize. The sidebar's edge dragged (`dragging`): the one shown follows (`follow`), one change in flight (`livePump`).
    // Who follows, the newest frame, each one's flight and when it's free, and the drag held (the one shown left its
    // tile in it) are the core's (host/model/live.rs): the pump asks it each tick and sends what it says.
    var liveOn: Bool { core.liveOn }
    private var livePump: Task<Void, Never>?
    private var liveGesture: UInt64 = 0
    private var liveWrites: [UInt32: Task<Void, Never>] = [:]
    private var splitFollows = false
    private var splitRelease: (windows: Set<Int>, at: Double)?
    private var liveStats = LiveStats()
    private(set) var lastLive: LiveStats? // (the last drag's numbers, as said: the tests read them)
    var liveForget = 10.0 // (a drag never said over, no page area of it for this long: over)
    // A drag's numbers, said as it ends: the page's frames (and the time between them), the frames sent to every follower
    // (`frames`), the ticks that sent any and how many sent more than one host at once, and per host its sends, how long
    // each took to land (its window at its rect) and the ones given up after `liveWait`.
    struct LiveStats {
        struct PerHost { var sent = 0, followed: [Double] = [], late = 0 }
        var asked = 0, frames = 0, ticks = 0, together = 0, late = 0, held = 0, since = 0.0
        var followed: [Double] = []
        var gaps: [Double] = []
        var lastAsk: Double?
        var grouped = false
        var perHost: [HostID: PerHost] = [:]
        // A split's frozen ticks (`pumpLive`'s reveal): how many, how many a tile strayed from its rect after it first read
        // there (waited for again), how many revealed with one still off its rect (`liveLandWait` over).
        var reveals = 0, strayed = 0, revealedOff = 0
        var writes: [Double] = [], waits: [Double] = [], covers: [Double] = []
        mutating func landed(_ id: HostID, _ t: Double) { followed.append(t); perHost[id, default: PerHost()].followed.append(t) }
        mutating func missed(_ id: HostID) { late += 1; perHost[id, default: PerHost()].late += 1 }
        mutating func sent(_ id: HostID) { perHost[id, default: PerHost()].sent += 1 }
        nonisolated static func quantile(_ list: [Double], _ q: Double) -> String {
            let sorted = list.sorted()
            return sorted.isEmpty ? "-" : String(format: "%.1f", sorted[min(sorted.count - 1, Int(Double(sorted.count) * q))] * 1000)
        }
        var line: String {
            let q = LiveStats.quantile
            var out = "\(asked) page area changes (every \(q(gaps, 0.5)) ms, p95 \(q(gaps, 0.95)))"
            out += ", \(frames) sent to every window that follows (\(asked - frames) coalesced), followed \(followed.count) (median \(q(followed, 0.5)) ms, p95 \(q(followed, 0.95)) ms), \(late) not followed within the wait, \(held) frames held by an operation"
            if reveals > 0 { out += "; \(reveals) frozen ticks, \(strayed) a tile strayed after it landed, \(revealedOff) revealed off its rect" }
            if !writes.isEmpty {
                out += "; median tile writes \(q(writes, 0.5)) ms, landing wait \(q(waits, 0.5)) ms, freeze and reveal \(q(covers, 0.5)) ms"
            }
            if perHost.count > 1 {
                out += "; \(together) of \(ticks) sends with more than one window at once; each: "
                out += perHost.keys.sorted { $0.raw < $1.raw }.map { id in
                    let h = perHost[id]!
                    return "\(id) \(h.sent) sent, landed median \(q(h.followed, 0.5)) ms, p95 \(q(h.followed, 0.95)) ms\(h.late > 0 ? ", \(h.late) late" : "")"
                }.joined(separator: "; ")
            }
            return out
        }
    }

    init(system: HostSystem, marker: URL?, options: Options = Options(), pid: Int32 = ProcessInfo.processInfo.processIdentifier, observation: HostObservation? = nil) {
        sys = system
        markerURL = marker
        self.options = options
        ownPid = pid
        let core = HostCore()
        self.core = core
        core.configure(tolerance: options.tolerance, toolbarRoom: options.toolbarRoom, returnsMax: options.returnsMax, returnsWithin: options.returnsWithin)
        observer = HostObserver(system: system, source: observation, core: core)
        observer.onWindowDrag = { [weak self] pid, number in self?.windowDragged(pid: pid, window: number) }
        observer.onHeard = { [weak self] in self?.heardSomething() }
        sys.onAppQuit = { [weak self] pid in self?.appQuit(pid) }
        if let routesURL { core.loadRoutes(from: routesURL, margin: HostCore.marginBuild) }
        loadMinimums()
        if let dockedURL { core.loadDocked(from: dockedURL) }
        // (Margin ending without its quit's steps: every app kept active let go before it does.)
        activeTerminate = NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.releaseActivesNow(why: "Margin ends") }
        }
    }

    deinit { if let activeTerminate { NotificationCenter.default.removeObserver(activeTerminate) } }

    var hasHosts: Bool { !hosts.isEmpty || !launched.isEmpty }
    // Whether Margin's quit has anything to give back (an app can quit before Margin, its assignment still held).
    var needsQuitCleanup: Bool {
        hasHosts || !assignments.isEmpty || hasLeftSafariWindows || closingInBackground || !woken.isEmpty
    }
    // The pid of a running app of this bundle that Margin started itself (no Dock icon), if any.
    func launchedPid(bundleId: String) -> pid_t? { launched.first { $0.value.bundleId == bundleId }?.key }
    var hasLeftSafariWindows: Bool { !leftSafariWindows.isEmpty }
    // Apps asked to quit by their row's close and still finishing (not Margin's any more).
    var exitingPids: [pid_t] { core.exitsAll().map(\.app.pid) }

    // ---- the API ----

    // Opens `target` (shows it again if it's hosted already) under Margin's window, at `placement`. `wanted`: whether it's
    // still the item asked for (Tirth, 2026-11-20: picking another while an app's first open waits for its window starts
    // that one at once): asked while a new app's window is awaited; false there, the open is given up (`superseded`), an
    // app it started asked to quit, not waited for. `asksFirst`: an app the person opened whose window would be taken
    // (not one a reopen of Margin's made) isn't: the open fails `.outside`, nothing touched (Tirth, 2026-12-07: Margin's
    // window says so, with Open in Margin; host/acquire.rs `asks_first`).
    func open(app target: HostTarget, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, asksFirst: Bool = false, takeOutside: Bool = false, wanted: (@MainActor () -> Bool)? = nil) async -> HostResult {
        await serial(planned: true) {
            self.placement = placement
            self.marginWindow = marginWindow
            self.marginSpace = marginSpace
            self.openWanted = wanted
            self.openAsksFirst = asksFirst ? target.id : nil
            self.takingOutside = takeOutside && !asksFirst ? target.id : nil
            defer { self.openWanted = nil; self.openAsksFirst = nil; self.takingOutside = nil }
            // (Several visible, or it was in another role: a layout of it alone, the others parked.)
            let lone = self.alone(target.id)
            if lone { self.sayBand(extras: [], main: target.id) }
            let r = lone ? await self.openNow(target) : await self.applyLayout(main: target, mainRect: nil, extras: [], focused: nil)[target.id] ?? .failed(.window, "not laid out")
            if lone { self.sayBandHeld(extras: [], main: target.id) }
            return r
        }
    }

    // A whole layout of Margin's page area at once (docs/PEEK-SPLIT.md §1: the preview card, Quick Tab, a split's panes):
    // `main` at the page area (`mainRect`: a split's pane of its own), each of `extras` at its rect in its role, back to
    // front, `focused` with the keys (nil: main). Hosts newly visible are brought in (opened, or unparked) at their rect,
    // the ones visible already placed at theirs, the ones no longer visible parked, then each fronted back to front, the
    // focused one last. A card or a pane never parks main (only the role it replaces leaves). An extra whose rect is
    // below its window's minimum isn't laid out (never under the sidebar: the UI clamps first). Each host's result.
    func setLayout(main: HostTarget, mainRect: CGRect? = nil, extras: [HostExtra], focused: HostID? = nil, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, wanted: (@MainActor () -> Bool)? = nil) async -> [HostID: HostResult] {
        await serial(planned: true) {
            self.placement = placement
            self.marginWindow = marginWindow
            self.marginSpace = marginSpace
            // (Its apps' opens given up once another item is picked, as one item's open is: an app waiting for the keys.)
            self.openWanted = wanted
            defer { self.openWanted = nil }
            let r = await self.applyLayout(main: main, mainRect: mainRect, extras: extras, focused: focused)
            return r
        }
    }

    // The covered route on the Mac (decisions/2026-12-19-pane-toolbar-covered.md): told to Margin's window `marginWindow`
    // as a layout begins, Safari's toolbar room (`options.toolbarRoom`) while it shows a split with a Safari pane (on 27
    // a pane's window is a window-mode window, its title bar and toolbar drawn: tucked under Margin's window, `tucksToolbar`,
    // the strip its page draws below them), else nil. Its page lays its panes out again then; the session's next layout
    // places them there. It answers how far the strip moved (0: not at all).
    // Said by every layout (`applyLayout`), and by a show or open of one host alone (no split then), before and after
    // its placing. Main too: a Safari main window shown in window mode (its admission into the group declined: a
    // fallback) has the same toolbar to lie under it.
    var onBand: ((Int, CGFloat?) -> CGFloat)?
    var measuredSplit: ((Int) -> (split: String, panes: [PagePane])?)?
    // A Safari pane taken in as a tile (`paneTile`) has no toolbar to lie under: only one in window mode does (its
    // admission declined, a fallback): one shown so now, before its layout, and after it, as it was placed.
    @discardableResult private func sayBand(extras: [HostExtra], main: HostID?) -> CGFloat {
        let tiles = options.paneTiles && groupOperations != nil
        // (Each such window's own top: its toolbar's room, or its title bar alone once it's bare, `tuckHeight`.)
        var tops: [CGFloat] = []
        for e in extras {
            guard case .safariWindow = e.target, e.role == .pane else { continue }
            guard tiles else { tops.append(hosts[e.target.id].map(tuckHeight) ?? options.toolbarRoom); continue }
            guard let h = hosts[e.target.id], h.direct == nil, h.phase == .shown else { continue }
            tops.append(tuckHeight(h))
        }
        if let m = main.flatMap({ hosts[$0] }), m.role == .main, m.phase == .shown, tucksToolbar(m) { tops.append(tuckHeight(m)) }
        let band: CGFloat? = groupOperations != nil ? tops.max() : nil
        return onBand?(marginWindow, band) ?? 0
    }

    // The keys to a visible host (a press in its pane: docs/PEEK-SPLIT.md §1): it's the one shown from now, the visible
    // ones fronted back to front, it last (never main raised over a card: a card open has the focus). False: not visible.
    // `fronted`: its window has the keys already (the pane click tap made it key for the press it held, PaneClickTap.swift):
    // only Margin's word follows (the one shown, the holes' focus), nothing fronted: fronting the visible ones again
    // while that press goes on would make another app the front one mid-click.
    @discardableResult func focus(_ id: HostID) async -> Bool { await focus(id, fronted: false) }
    @discardableResult func focus(_ id: HostID, fronted: Bool) async -> Bool {
        await serial(planned: true) {
            guard self.isVisible(id), let host = self.hosts[id] else { return false }
            if let card = self.visibleHosts.last(where: { $0.role == .card }), card !== host { return false }
            self.core.setFocus(id)
            if self.shown != id { self.shown = id }
            if !fronted { await self.frontVisible() }
            return true
        }
    }

    // One host at most is visible, main at the page area, and `id` would be too: today's one-host way (the core's).
    private func alone(_ id: HostID) -> Bool { core.alone(id) }

    // (The session's word: a show of `id` is today's one-host way, else a layout of it alone. HostedEngine.)
    func showsAlone(_ id: HostID) -> Bool { alone(id) }
    // How many of the hosts a drag would move follow it live (a tile, a window-mode window), of how many (the session's
    // word, before a drag: every visible one with several, else the one shown, each counted as it is, its phase not
    // asked). The core's, with the drag's own list (the shown ones only, the one shown first).
    func liveFollowers() -> (follow: Int, visible: Int) { core.liveFollowers() }

    // `setLayout`'s steps, in the engine's queue.
    // A host coming in beside the ones shown (a split's new pane: opened, or unparked): the ones shown stay shown and
    // are laid out again all at once before it opens, a tile's rects sent in one go, under one freeze with Margin's
    // window told their new places; it comes in beside them under its own pane's loader (no longer an empty box, the
    // real screen's 2026-11-21 13:26:01, why they once waited for it; waiting showed them cropped at their old rects,
    // then jumping, 2026-12-20). One that doesn't come leaves the split (a pane whose window didn't open, 2026-11-29: its
    // box Margin's word), which lays the rest out again. Main left alone keeps its pane's rect; anything else left alone
    // goes to the page area.
    private func applyLayout(main: HostTarget, mainRect: CGRect?, extras: [HostExtra], focused: HostID?) async -> [HostID: HostResult] {
        // A card has overlapping content. Only disjoint panes may share the
        // Desktop backing, and only with hosts named by this layout.
        let prior = desktopTargets
        let rects = [mainRect].compactMap { $0 } + extras.map(\.rect)
        let ids = Set([main.id] + extras.map { $0.target.id })
        let split = mainRect != nil && !extras.isEmpty && extras.allSatisfy { $0.role == .pane } &&
            ids.count == rects.count && rects.allSatisfy { !$0.isEmpty } &&
            rects.indices.allSatisfy { i in !rects.prefix(i).contains { !$0.intersection(rects[i]).isEmpty } }
        let keep = (split && ids.count <= 4) || (extras.isEmpty && mainRect == nil)
        desktopTargets = keep ? ids : []
        defer { desktopTargets = prior }
        if let page = desktopPage {
            if !keep || page.shell != marginWindow || !page.members.contains(where: { ids.contains($0.id) }) {
                await parkShownNow(why: "leaving a windowed layout")
                guard desktopPage == nil else { return [main.id: .failed(.park, "Could not hide the windowed layout.")] }
            }
        }
        // (A split whose main isn't open yet (restored at launch, or picked with its main closed): main opened alone
        // first, so it's admitted into the group as any first show is (a tile, no toolbar), then the split laid out
        // around it, as a split added to a main shown already is. Opened within the split, it was never admitted (the
        // group's admission is a lone show's) and went to window mode, Safari's toolbar in sight (the real Mac
        // 2026-12-19 02:53). Only with the group, and only as a lone show would be (at most one host visible: today's
        // one-host way, `openNow`, outside any layout); its result is the split's.)
        // (Its loader kept up from main's open to the layout's end (`loadingKept`): main's open alone ended with "loading
        // done" and the pane's began "loading" again 0–36 ms after, in 25 of 30 split restores on the real Mac
        // (2026-12-19), the page's loader fading out over its 120 ms and back at once: a blink.)
        let opening = groupOperations != nil && hosts[main.id] == nil && extras.contains(where: { $0.role == .pane }) && alone(main.id)
        let before = opening ? measuredSplit?(marginWindow) : nil
        var kept = false
        defer { if kept { loadingKept = false; say(loading: nil) } }
        if opening {
            Diagnostics.note("host: \(main.id): a split's main not open yet: opened alone first (into the group), the split laid out around it after")
            kept = true
            loadingKept = true
            let first = await openNow(main)
            if case .safariWindow = main, case .failed(let step, _) = first {
                // The layout used to try again inside layoutBegin, which excludes main
                // from single-window admission. Keep the same one retry outside it, with
                // the same ownership checks. A question or a different pick ends the ask.
                guard step == .window || step == .windowMode || step == .launch,
                      !quitting, openWanted?() != false, hosts[main.id] == nil, alone(main.id) else { return [main.id: first] }
                let retry = await openNow(main)
                if case .failed = retry { return [main.id: retry] }
            }
        }
        // (A split's main macOS took apart from the group into a full-screen Space of its own (`dissolvedTo`): taken back
        // in alone first, at its pane's rect, as a split's main not open yet is, the panes then taken back in from their
        // own Spaces within the layout (`tryDirect`'s `rejoining`). Within the layout, main would go to window mode.)
        if groupOperations != nil, extras.contains(where: { $0.role == .pane }) {
            forgetDeparted()
            if let m = hosts[main.id], m.dissolvedTo != nil, m.direct == nil, m.phase == .shown, m.role == .main {
                Diagnostics.note("host: \(main.id): a split's main taken apart from the group: taken back in alone first, the split laid out around it after")
                kept = true
                loadingKept = true
                _ = await place(m)
            }
        }
        // (The strip just changed: this layout's rects were its page's before it, its page's new ones said after this
        // layout. Its top row moved as its page moves it, so it's placed where it'll be from the start.)
        // Opening main can hide Safari's toolbar. Use the page's new row heights BEFORE the
        // first pane's picture is taken. A picture at the old height leaves a hole in the cover.
        var rows = (mainRect: mainRect, extras: extras)
        if let before, let after = measuredSplit?(marginWindow), before.split == after.split,
           let fresh = HostLayout.measuredRows(mainRect, extras, before: before.panes, after: after.panes, page: placement.page) {
            rows = fresh
            Diagnostics.note("host: split measured again after opening main, before its other panes")
        }
        let moved = HostLayout.belowStrip(sayBand(extras: rows.extras, main: main.id), mainRect: rows.mainRect, extras: rows.extras)
        let results = await layOut(main: main, mainRect: moved.mainRect, extras: moved.extras, focused: focused)
        // (Main in window mode only now (its admission into the group declined), a pane's window come in so: its toolbar
        // under a strip from now, its page's new rects placing it again after this layout, under a hold: `sayBandHeld`.)
        sayBandHeld(extras: extras, main: main.id)
        return results
    }

    // The band said after a placing (`sayBand`), and when it moved the strip, the screen held from then until its page's
    // new rects have placed the windows again (the next `pageRectChanged`, its page's drawing waited for), so the strip
    // and the windows move in one frame: never the page laid out again around windows still where they were, nor the
    // windows moved after the hold was let go (a 12 pt jump after a split's pick, the real Mac 2026-12-20;
    // fix/split-drop-smooth). Let go at `bandHoldMax` at the latest (the poll), or before a window is opened.
    private var bandHeldAt: Double?
    private func sayBandHeld(extras: [HostExtra], main: HostID?) {
        guard sayBand(extras: extras, main: main) != 0, bandHeldAt == nil, holdFreeze() else { return }
        bandHeldAt = sys.now()
        Diagnostics.note("host: the strip moved after a placing: the screen held until its page's rects place the windows again")
    }
    private func releaseBandHold(_ why: String) async {
        guard let at = bandHeldAt else { return }
        bandHeldAt = nil
        let drawn = await untilDrawn(true)
        releaseFreeze(true)
        Diagnostics.note("host: the strip's hold let go \(ms(since: at)) ms after it was taken: \(why)\(drawn.map { " (\($0))" } ?? "")")
    }
    private func dropStaleBandHold() {
        guard let at = bandHeldAt, sys.now() - at >= (HostCore.shared.constant("bandHoldMax") ?? 0.5) else { return }
        bandHeldAt = nil
        releaseFreeze(true)
        Diagnostics.warn("host: the strip's hold held \(ms(since: at)) ms, its page's rects not placed: let go")
    }
    private func layOut(main: HostTarget, mainRect: CGRect?, extras: [HostExtra], focused: HostID?) async -> [HostID: HostResult] {
        var results: [HostID: HostResult] = [:]
        // (One in the layout twice, and a card below its app's known minimum: refused before anything is made for it, a
        // window it would only refuse. A pane never is: its window is cut, docs/PEEK-SPLIT.md §4b. The core's.)
        let refused = Dictionary(core.layoutRefuse(main: main.id, extras: extras.map { ($0, $0.role == .card ? knownMinimum(of: $0.target) : nil) }), uniquingKeysWith: { a, _ in a })
        var accepted: [HostExtra] = []
        for (i, x) in extras.enumerated() {
            let id = x.target.id
            switch refused[i] {
            case .twice?: results[id] = .failed(.place, "in the layout twice"); continue
            case .below(let m)?:
                results[id] = fail(id, .place, "its \(x.role.rawValue) rect \(r(x.rect)) is below its window's minimum \(Int(m.width))×\(Int(m.height))\(hosts[id] == nil ? " (its app's, known before its window is made: none made)" : "")")
                continue
            case nil: accepted.append(x)
            }
        }
        // (Main shown already and staying: the others come in beside it, the ones shown laid out again just before
        // them; only when those can be laid out again in place, a tile's rect or a window's frame: a plain member's
        // placing is out of full screen and in, its app activated after, under its own loader: placed first, as
        // before, so the newcomer still comes in last, in front. The ones shown take their new role and rect now unless they're held so; the
        // layout is the layout's from now: the core's `layout_begin`.)
        let order = [main] + accepted.map(\.target)
        let roles = Dictionary([(main.id, HostRole.main)] + accepted.map { ($0.target.id, $0.role) }, uniquingKeysWith: { a, _ in a })
        let begun = core.layoutBegin(main: main.id, mainRect: mainRect, extras: accepted)
        let before = begun.before.compactMap { byHandle[$0] }
        let was = Set(before.map(\.id))
        // (A switch to another layout whose windows all exist already (shown or parked: another split's row, a split to
        // one of its own items alone): under one freeze from the first window's move until Margin's window has the new
        // ones' holes (`announceHosted`), so no frame shows a window of one layout in the other's holes, or Margin's
        // ground of the one before across a window come in (Tirth's recording, 2026-11-29). A window opened for it
        // (its own loader, seconds) never holds the screen.)
        let switching = core.switching(was: Set(was.map(\.raw)), order: order.map(\.id.raw), existing: order.filter { hosts[$0.id] != nil }.map(\.id.raw))
        let switchFrozen = switching ? holdFreeze() : false
        defer { releaseFreeze(switchFrozen) }
        let arriving = begun.arriving
        let held = Set(begun.held)
        let t0 = sys.now()
        loadingHeld = begun.deferring
        // The order of its steps: the core's run (host/layout_run.rs); each step done here.
        let byId = Dictionary(order.map { ($0.id.raw, $0) }, uniquingKeysWith: { a, _ in a })
        let staying = order.filter { t in hosts[t.id].map { $0.phase == .shown } == true && was.contains(t.id) }.map(\.id.raw)
        // (The keys with the app of a host whose row's close goes on (a pane's app closed in front, hidden by that close
        // before this layout came), none of the layout's: fronted, the keys back to the one shown (the core's
        // `keys_away`). The person's own app in front is never taken from them.)
        let layoutPids = Set(order.compactMap { hosts[$0.id]?.pid })
        let closingPids = Set(closingHosts.values.map(\.pid))
        let keysAway = sys.frontApp().map { closingPids.contains($0) && !layoutPids.contains($0) } ?? false
        let run = core.layoutRunBegin(order: order.map(\.id.raw), staying: staying, held: held.map(\.raw), wasCount: was.count, keysAway: keysAway)
        var fresh: Set<HostID> = []
        var drawnSaid: String?
        var shownAnswer: Bool?
        var countAnswer: Int?
        laying: while true {
            let next = core.layoutRunNext(run, shown: shownAnswer, count: countAnswer)
            shownAnswer = nil
            countAnswer = nil
            let target = (next["id"] as? String).flatMap { byId[$0] }
            switch next["step"] as? String {
            case "place", "open":
                guard let target else { break laying }
                let id = target.id
                let r: HostResult
                if next["step"] as? String == "place" {
                    // (Gone meanwhile, its app quit mid-layout: failed, as the old loop's would have.)
                    if let h = hosts[id] { r = .shown(id, placed: await place(h)) } else { r = .failed(.window, "its window went") }
                } else {
                    r = await openNow(target)
                }
                results[id] = r
                if case .failed = r {
                    core.setLayout(id, nil)
                    shownAnswer = false
                } else {
                    shownAnswer = true
                    if !was.contains(id), let h = hosts[id] {
                        h.visibleAt = sys.now()
                        h.offSaid = false
                        if h.freshFront { fresh.insert(id) }
                    }
                }
            case "held":
                // (Laid out again below, with the rest.)
                if let target { results[target.id] = .shown(target.id, placed: true) }
            case "mainFailed":
                if let target { results[target.id] = .failed(.window, "main wasn't shown"); core.setLayout(target.id, nil) }
            case "relayHeld":
                // The ones shown, laid out again: every tile's rect sent in one go, then waited for together. Before the
                // first newcomer opens (`early`, the core's run): the panes shown take their new rects at once, the
                // newcomer comes in beside them under its own loader, nothing of theirs moving after it (Tirth,
                // 2026-12-20: a split grown showed them cropped at their old rects for ~2.5 s, then each jumped to its
                // new one as the screen's cover let go). Under one freeze, until Margin's window has their new places
                // (`sayHostedWindows`, said mid-layout) and its page drew them: no frame with a window moved and its
                // hole not. (A newcomer that then doesn't come leaves the split, which lays the rest out again.)
                let early = next["early"] as? Bool == true
                let cameIn = arriving.allSatisfy { if case .shown? = results[$0] { return true }; return false }
                let list = core.layoutRelayHeld().compactMap { byHandle[$0] }
                let t1 = sys.now()
                let frozen = early ? holdFreeze() : false
                await placeTogether(list)
                for h in list { results[h.id] = .shown(h.id, placed: isVisible(h.id)) }
                var drawn: String?
                if early {
                    if visibleHosts.count > 1 { await frontVisible(raisesOnly: true) }
                    sayHostedWindows(midLayout: true)
                    drawn = await untilDrawn(frozen)
                    releaseFreeze(frozen)
                }
                let how = early ? "before \(arriving.count == 1 ? "it" : "they") came in\(drawn.map { " (\($0))" } ?? "")"
                    : cameIn ? "once \(arriving.count == 1 ? "it was" : "they were") in place" : arriving.count == 1 ? "though it didn't come" : "though not all of them came"
                Diagnostics.note("host: layout: \(list.map(\.id.description).joined(separator: ", ")) laid out again with \(arriving.map(\.description).joined(separator: ", ")) in \(ms(since: t1)) ms, \(how)")
            case "parkDropped":
                // What's no longer in the layout: parked (a member as it is, a window-mode window at its frame).
                for h in before where roles[h.id] == nil && h.phase == .shown && hosts[h.id] === h {
                    if await !retire(h) {
                        let frozen = holdFreeze()
                        await backOut(h)
                        releaseFreeze(frozen)
                        await park(h)
                    }
                    if shown == h.id { shown = nil }
                }
            case "endAndFocus":
                // (The layout no longer applied, what's visible of it; one left of a layout of several asked: it alone, at
                // the page area. The focus: the one asked when it's visible, else main, else the frontmost. The core's.)
                if let h = host(core.layoutEndAlone()) {
                    cutOrderRight(h)
                    let placed = await place(h)
                    Diagnostics.note("host: layout: \(h.id) left alone of the layout asked: at the page area \(r(placement.page))\(placed ? "" : " (not placed there yet)")")
                }
                if case .set(let h) = core.layoutFocus(focused: focused, main: main.id) { shown = host(h)?.id }
                countAnswer = core.layoutCount
            case "front":
                await frontVisible(fresh: fresh)
            default: // ("announce")
                for h in hosts.values where h.freshFront { h.freshFront = false }
                hostedSaid = nil
                announceHosted()
                // (The arriving one's loader off last: its hole and the others' new ones are said just before.)
                if loadingHeld || loadingKept { loadingHeld = false; loadingKept = false; say(loading: nil) }
                // (A switch: its freeze held until Margin's window has drawn its new holes, not only been told them.)
                drawnSaid = await untilDrawn(switchFrozen)
                break laying
            }
        }
        Diagnostics.note("host: layout: \(order.map { "\($0.id) \(roles[$0.id]?.rawValue ?? "?") \(results[$0.id].map { if case .shown = $0 { return "shown" }; return "failed" } ?? "?")" }.joined(separator: ", "))"
                         + "\(before.filter { roles[$0.id] == nil }.isEmpty ? "" : "; parked: " + before.filter { roles[$0.id] == nil }.map(\.id.description).joined(separator: ", "))"
                         + ", focused \(shown.map(\.description) ?? "none") in \(ms(since: t0)) ms"
                         + (switchFrozen ? " under one freeze\(drawnSaid.map { " (\($0))" } ?? "")" : ""))
        return results
    }

    // Hosts already shown, laid out again at their new rects as one change (a layout's): each placed in turn.
    // (A tile is laid out moved next to Margin's own, where for a moment it takes the rect of the one laid out before it:
    // the larger ones first, so that moment's rect is never smaller than its own, nor below its window's minimum, which
    // would make macOS take a tile out (decisions/2026-12-19-split-panes-as-tiles.md). Windows keep their order.)
    // (A split's tiles under one freeze: each tile laid out in turn passes through the rect of the one before it and
    // through each of its own writes (the real Mac, 2026-12-19: a grid's three tiles re-arranged, a pane for ~10 ms at
    // another's place), which no frame shows then; revealed once every one is at its rect.)
    private func placeTogether(_ list: [Host]) async {
        let frozen = list.contains(where: { $0.direct?.split != nil }) ? holdFreeze() : false
        defer { releaseFreeze(frozen) }
        for h in Self.tilesLargestFirst(list.map { ($0, $0.direct != nil, frame($0)) }) { _ = await place(h) }
    }
    nonisolated static func tilesLargestFirst<T>(_ list: [(T, Bool, CGRect)]) -> [T] {
        let tiles = list.enumerated().filter { $0.element.1 }.sorted { a, b in
            let x = a.element.2, y = b.element.2
            if x.width != y.width { return x.width > y.width }
            if x.height != y.height { return x.height > y.height }
            return a.offset < b.offset
        }
        var next = tiles.makeIterator()
        return list.map { $0.1 ? next.next()!.element.0 : $0.0 }
    }

    // Every visible host's app in front back to front, the focused one last (its app active, its window key): their
    // order in the window server right, Margin's window kept in front of them by its own rule. The layout's order wins
    // (back to front by z, the focused one last), never the order from before, and nothing is raised over the focused
    // one once it's in front: the window server's order read first; the focused one in front of the others already (a
    // host newly brought in: a window its app just made is its front one), only its app made active (its keys); else
    // the hosts from the first one out of place raised, back to front. The real screen, 2026-11-21: main raised over
    // The preview's new card window, whose own raise then didn't take (its app's Accessibility doesn't list a window made a
    // moment ago and moved between Spaces by the bridge), so main's page showed in the card. Then read again until the
    // focused one is in front, else it alone raised once more (raising another would bury it again).
    // `fresh`: hosts whose window came into Margin's Space with its tile a moment ago (a layout's first open). Their raise
    // never took on the real screen (2026-11-21 13:26:02: `raised again`, +~230 ms, then the copy's focus, +~320 ms, then
    // out to a private Space and back, 19 ms, in front, on the route before macOS 27): the focused one, if fresh, isn't
    // read again after its raise, no wait, no copy asked (it's under its own loader: never seen).
    // Only the order that shows is kept (the real screen, 2026-11-21 14:30:00: a pane's first open beside main, side by
    // side, fronted twice: once in its layout, then again by the page's next report of its panes' rects, after Safari had
    // put main's window back in front as the copy moved the pane's tab in from it; raise, its copy, then a move out and
    // back, ~590 ms, for an order nobody could see). Two visible hosts need
    // an order only when they overlap (`overlapping`: their windows, a full-screen window's toolbar above it): a card over
    // the panes, a stacked pane's toolbar against the pane above. Panes side by side never do; the focused one only needs
    // the keys (its app made active, its window made its app's main one: that takes even when the raise doesn't).
    // Nothing more is done for an order among non-overlapping hosts, whatever Safari does to its own windows' order.
    // The order wanted, the pairs whose order shows and what's raised in what order are the core's (host/model/order.rs:
    // a cut pane lying under another behind the ones it lies under, the focused one too, given the keys without a
    // raise; a pane raised over a cut one lying under it by `raiseOver`): read here, each window's bounds and the window
    // server's order, then raised as it says. The plan is made before the first raise, as this did.
    // (`raisesOnly`: the order alone, no keys given: a layout's panes shown laid out again before its newcomer opens, a
    // cut pane's window moved over the pane beside it, in front of it from before (the real Mac 2026-12-20: the cut pane
    // covered half its neighbour until the layout's end fronted them, then jumped under it).)
    private func frontVisible(fresh: Set<HostID> = [], raisesOnly: Bool = false, keepingFocus: Bool = false) async {
        let wanted = versioned { core.frontWanted() }.compactMap { byHandle[$0] } // (back to front)
        guard let top = wanted.last else { return }
        let bounds = wanted.map { sys.bounds(window: $0.window) }, order = serverOrder(of: wanted), fresh = fresh.compactMap { hosts[$0]?.handle }
        let plan = versioned { core.frontPlan(bounds: bounds, order: order, fresh: fresh) }
        let focused = host(plan.focused)
        // (A pane raised over a cut one lying under it: an app kept active (PanesActive.swift) takes the window server's
        // activation for done and its window stays where it is (the real screen, 2026-11-22: raised again and again, never
        // over); let go first (its deactivated record), its activation is real and AppKit raises its window: `raiseOver`.
        // It's kept again once the cut pane has the keys back. Over none, as before.)
        for r in plan.raises {
            guard let h = host(r.host) else { continue }
            if let below = host(r.over) { _ = await raiseOver(h, below) } else { _ = await front(h) }
        }
        if raisesOnly { return }
        // (The keys: the focused one's, by a raise when it's in front of the others, without one when it's cut.)
        if plan.keys {
            if keepingFocus, plan.raises.isEmpty, let focused, sys.frontApp() == focused.pid,
               await sys.focusedWindow(pid: focused.pid) == focused.window { return }
            if plan.cutFocused, let f = focused { _ = sys.focusWithoutRaise(pid: f.pid, window: f.window) } else { _ = await front(top) }
            return
        }
        guard plan.confirm != .none else { return }
        // (Read again: the focused one behind a host it overlaps. Unread: taken as in front, as before.)
        let windows = wanted.map(\.window)
        func topBehind() -> Bool { core.topBehind(windows: windows, below: plan.belowTop, screen: sys.onScreenWindows()?.map(\.number)) }
        if plan.confirm == .fresh { return }
        if await wait(options.orderWait, every: options.memberEvery, { !topBehind() }) { return }
        Diagnostics.note("host: \(top.id), focused, not in front of the other visible hosts once fronted (back to front \(serverOrder(of: wanted).map { $0.map(String.init).joined(separator: ", ") } ?? "unread"), wanted \(wanted.map { String($0.window) }.joined(separator: ", "))): raised again")
        _ = await front(top)
        // (A Safari window made a moment ago that Accessibility can't raise, seen on the real screen 2026-11-21: Safari
        // itself asked to put it in front, through its copy, then read again.)
        func inFront() async -> Bool { await wait(options.orderWait, every: options.memberEvery, { !topBehind() }) }
        if await inFront() { return }
        if let copyId = top.safariWindow, let safariFocus {
            let asked = await safariFocus(top.profile, copyId)
            let now = await inFront()
            Diagnostics.note("host: \(top.id): still not in front after its raise: its copy asked to bring it in front (\(asked ? "asked" : "not asked")), \(now ? "in front now" : "still not in front")")
            if now { return }
        }
    }

    // These hosts' windows in the window server's order now, back to front (its on-screen list is front to back; the
    // core's rule); nil: unread, or one of them not in it.
    private func serverOrder(of list: [Host]) -> [Int]? { core.serverOrder(windows: list.map(\.window), screen: sys.onScreenWindows()?.map(\.number)) }

    // In process placement there is no spare Space for a prepared window.
    // Only overlap a cold, hidden launch with the first display transition.
    // Serialize this with openNew so even a slow launch is taken just once.
    private var enteringSafari: HostApp?
    func startSafariDuringEntry(_ wanted: @escaping @MainActor () -> Bool) async -> HostApp? {
        await serial(planned: true) {
            guard self.options.safariBundle == safariIdentifier,
                  !self.quitting, self.hosts.isEmpty, self.launched.isEmpty, self.enteringSafari == nil,
                  self.sys.heldModifierKeys().isEmpty, self.sys.running(bundleId: safariIdentifier).isEmpty,
                  wanted() else { return nil }
            let ready = await self.makeReady(nil, bundle: safariIdentifier, wanted: wanted, hidden: true)
            guard case .launched(let app) = ready.outcome else { return nil }
            self.enteringSafari = app
            Diagnostics.note("host: Safari started during first full-screen entry (pid \(app.pid))")
            return app
        }
    }

    // Safari started hidden with no Dock icon behind Margin's window at its start, an app (or nothing) shown again
    // (margin-core session/start.rs `start_browser_behind`): its first web item then asks a window of a running Safari
    // whose copies have linked. Taken by that item's open as the entry's start is (`enteringSafari`: unhidden, Margin's
    // launch); its restored windows closed by the poll's sweep. Never when any Safari runs (the person's included), keys
    // are held (an app reads them as it starts), Margin quits, the screen is away, or a launch is pending already.
    func startBehind(bundleId: String) async -> (app: HostApp?, why: String) {
        await serial(planned: true) { () -> (app: HostApp?, why: String) in
            guard bundleId == self.options.safariBundle, bundleId == safariIdentifier else { return (nil, "not Safari") }
            guard !self.quitting else { return (nil, "Margin quits") }
            guard self.sys.running(bundleId: bundleId).isEmpty else { return (nil, "Safari runs already") }
            guard self.enteringSafari == nil else { return (nil, "a start of Safari's is pending already") }
            guard self.sys.heldModifierKeys().isEmpty else { return (nil, "keys are held") }
            guard !self.sys.screenAway() else { return (nil, "the screen is away") }
            let ready = await self.makeReady(nil, bundle: bundleId, wanted: { !self.quitting }, hidden: true)
            guard case .launched(let app) = ready.outcome else { return (nil, "Safari didn't start") }
            self.enteringSafari = app
            Diagnostics.note("host: Safari started behind Margin's window, hidden with no Dock icon (pid \(app.pid))")
            return (app, "")
        }
    }

    // A cancelled resume must not leave a second, idle browser. Only the
    // exact, unclaimed launch is ours to release. Never quit a replacement.
    func releaseUnusedStart(_ app: HostApp) async {
        guard enteringSafari == app else { return }
        await serial(planned: true) {
            guard self.enteringSafari == app else { return }
            self.enteringSafari = nil
            guard !self.quitting, app.identifies(self.launched[app.pid]), app.identifies(self.sys.app(pid: app.pid)),
                  !self.hosts.values.contains(where: { $0.pid == app.pid }) else { return }
            let asking = await self.sys.asking(pid: app.pid, window: 0)
            guard !self.quitting, app.identifies(self.launched[app.pid]), app.identifies(self.sys.app(pid: app.pid)),
                  !self.hosts.values.contains(where: { $0.pid == app.pid }) else { return }
            if self.sys.frontApp() == app.pid || asking == true {
                // A person took over the launch or Safari needs an answer.
                // Relinquish it, including at Margin's next quit.
                self.launched[app.pid] = nil
                self.saveMarker()
                if asking == true, self.sys.isHidden(pid: app.pid) == true { _ = self.sys.unhide(pid: app.pid) }
                return
            }
            self.askQuitWatched(app.pid, bundle: app.bundleId, id: HostTarget.safariWindow(nil).id)
        }
    }

    // An app (the person's default browser, at Margin's launch) started with no Dock icon if it isn't running, as a
    // first open starts it (it counts as Margin's: quit at Margin's quit, its restored windows swept); running already
    // (the person's): used as it is, never started again. Nil: it couldn't be started.
    func start(bundleId: String) async -> HostApp? {
        await serial(planned: true) {
            // (Margin quits: no app started any more, one asked before the quit included.)
            guard !self.quitting else { return nil }
            let ready = await self.makeReady(nil, bundle: bundleId, wanted: nil)
            let found: HostApp
            switch ready.outcome {
            case .reused(let running): return running
            case .launched(let app): found = app
            case .failed: return nil
            }
            Diagnostics.note("host: \(bundleId) started with no Dock icon, to be prepared (pid \(found.pid))")
            return found
        }
    }

    // ---- a Safari the person opened, started again with the hosting arguments (margin-core session/restart.rs) ----

    // The Safari running: its process, whether it has Margin's hosting arguments (this Margin started it: that launch,
    // its pid and launch time both), and whether Margin hosts any window of it now. Nil: none runs. (Whether to ask, and
    // what an answer does, are the core's.)
    func safariRun() -> HostSafariRun? {
        guard let app = liveInstances(of: options.safariBundle).first else { return nil }
        let hosting = launched[app.pid]?.identifies(app) == true
        return HostSafariRun(pid: app.pid, hosting: hosting, hosted: hosts.values.contains { $0.pid == app.pid })
    }

    // That Safari asked to quit (politely, once: it may ask about a download, and the person may keep it), its exit
    // waited for on its process (`quitWait` at most), then started again as a first open starts one: no Dock icon, the hosting
    // arguments, its new instance as any launch's (`launchWait`). From then on a Safari Margin started (its restored
    // windows closed by SafariWaker.sweep, quit with Margin: Tirth's answer, 2026-11-26). Its copies' links drop and come
    // back by themselves: the session's waits for a profile's link are on evidence.
    func restartSafari(pid: pid_t) async -> HostSafariRestart {
        await serial(planned: true) {
            guard !self.quitting else { return .notRestarted("Margin quits") }
            let bundle = self.options.safariBundle
            guard self.sys.app(pid: pid)?.bundleId == bundle, self.sys.processRuns(pid: pid) else { return .notRestarted("that Safari isn't running any more") }
            guard self.launched[pid] == nil, !self.hosts.values.contains(where: { $0.pid == pid }) else { return .notRestarted("Margin hosts it already") }
            let t0 = self.sys.now()
            guard self.sys.terminate(pid: pid) else { return .notRestarted("it didn't take the quit ask") }
            guard await self.wait(self.options.quitWait, { !self.sys.processRuns(pid: pid) }) else {
                return .notRestarted("it didn't quit within \(Int(self.options.quitWait)) s (\(await self.whyNotQuit(pid, hosted: nil)))")
            }
            self.leftSafariWindows.removeAll { $0.pid == pid } // (its windows went with it)
            let quit = self.ms(since: t0)
            // (Started again as any launch: the core's run, host/launch.rs.)
            let found: HostApp
            switch await self.makeReady(nil, bundle: bundle, wanted: nil).outcome {
            case .launched(let app): found = app
            case .reused:
                // A different launch can win the race after the quit. Its
                // windows and future documents must stay on its desktop.
                return .notRestarted("Safari was opened independently during the restart")
            case .failed(.notStarted): return .notRestarted("it quit, and couldn't be started again")
            case .failed: return .notRestarted("it quit, and didn't start again within \(Int(self.options.launchWait)) s")
            }
            Diagnostics.note("host: Safari (pid \(pid)) restarted with no Dock icon and the hosting arguments in \(self.ms(since: t0)) ms (quit \(quit)), pid \(found.pid)")
            return .restarted(found.pid)
        }
    }

    func show(_ id: HostID) async -> HostResult {
        await serial(planned: true) {
            guard let host = self.hosts[id] else {
                // (Its app quit by itself and is waited on to start again: the wait taken over by its row's show.)
                if let watch = self.relaunchWatch.removeValue(forKey: id) { return await self.showRelaunching(id, watch) }
                return .failed(.window, "not hosted")
            }
            // (Several visible, or it was in another role: a layout of it alone, the others parked.)
            guard self.alone(id) else { return await self.applyLayout(main: host.target, mainRect: nil, extras: [], focused: nil)[id] ?? .failed(.window, "not laid out") }
            self.sayBand(extras: [], main: id)
            var r: HostResult = self.shown == id ? .shown(id, placed: await self.place(host)) : await self.bringIn(host, isNew: false)
            // (Quit to have no Dock icon again: opened again as a first open, behind the loader, the one shown before parked.)
            if case .failed(.redock, _) = r { r = await self.openNow(host.target) }
            self.sayBand(extras: [], main: id)
            return r
        }
    }

    // A row closed (Margin keeps running): given back as Margin's quit does it (its frame first, closed first when
    // that's harmless, else home), its app (Margin's) asked to quit once and forgotten at once; the queue is released
    // without waiting for that exit (Maps holds its quit 5 s, its own watchdog), which is heard in the background.
    // An app's (core host/closing.rs `Hide`, `Detach`): out of sight at once, Margin's window over it, then the queue
    // let go; the rest of its close goes on in the background (`closingHosts`), never before the next item's show.
    // `closeOutOfSight` answers then (the session's); `close` once all of it is over (the tests', and a stand-in's).
    func close(_ id: HostID) async { await closeHiding(id)?.value }
    func closeOutOfSight(_ id: HostID) async { _ = await closeHiding(id) }
    // The close begun in its own task, waited for in the queue until it's out of sight and lets the queue go (or is
    // over: a Safari window's host, closed by its copy as before). Its task, for whoever waits for all of it.
    private func closeHiding(_ id: HostID) async -> Task<Void, Never>? {
        await serial(planned: true) { () -> Task<Void, Never>? in
            guard let handle = self.hosts[id]?.handle else {
                if let watch = self.relaunchWatch.removeValue(forKey: id) { self.closedRelaunching(id, watch) }
                return nil
            }
            let detached = HostGate()
            let task = Task {
                await self.closeNow(id, why: "closed", exit: .watched, detached: detached)
                detached.pass()
                self.closingTasks[handle] = nil
            }
            self.closingTasks[handle] = task
            await detached.wait()
            return task
        }
    }

    // The placement moved (another theme, the display): the one shown placed again (a window by Accessibility; a
    // member of the single Space fitted to it); parked ones when they're shown.
    // Several visible (docs/PEEK-SPLIT.md §1): `rects` gives the ones whose rect moved with it (a card's, a pane's, a
    // split's main pane's), each placed at its own after the one shown.
    func pageRectChanged(_ placement: HostPlacement) async -> Bool { await pageRectChanged(placement, rects: [:]) }
    func pageRectChanged(_ placement: HostPlacement, rects: [HostID: CGRect]) async -> Bool {
        return await serial(planned: true) {
            self.placement = placement
            for (id, r) in rects { self.core.layoutMove(id, r) } // (each laid out one's rect, its host's and its place's)
            guard let id = self.shown, let host = self.hosts[id] else {
                await self.releaseBandHold("nothing shown to place")
                return true
            }
            // (Several visible: the layout held as it is while each is placed again (docs/PEEK-SPLIT.md §4). The core's
            // hold, the page's own way: every one still laid out kept, the one placed shown when nothing is.)
            let several = self.core.hold(id, page: true)
            // (A split's tiles placed again as a layout's are (`placeTogether`): under one freeze, the larger ones first.
            // Each laid out moved next to Margin's own takes the rect of the one before it for a moment: unfrozen, a pane
            // blank for ~50 ms as a divider's drag ended, one drag in three (the real Mac, 2026-12-19 21:18:24, 21:20:49).)
            let others = self.visibleHosts.filter { $0 !== host }
            var placed = false
            let split = others.contains(where: { $0.direct?.split != nil }) || host.direct?.split != nil
            let desktopSplit = !others.isEmpty && self.desktopOfPage(host) != nil
            // Keep the last placement covered through the change of stacking order and holes too.
            let release = self.splitRelease
            self.splitRelease = nil
            var frozen = false, together = false
            defer { self.releaseFreeze(frozen) }
            if split {
                let panes = Self.tilesLargestFirst(([host] + others).map { ($0, $0.direct != nil, self.frame($0)) })
                let recent = release.map { self.sys.now() - $0.at < 0.35 && $0.windows == Set(panes.map(\.window)) } == true
                if recent, self.splitInPlace(panes) {
                    // A landed row can still be laid out again by WindowServer.
                    // Verify it twice with the display running.
                    await self.sys.sleep(self.options.liveLandSettle)
                    if self.splitInPlace(panes) {
                        for h in panes { h.placedPage = self.pageOf(h) }
                        together = true
                    }
                }
                if !together {
                    frozen = self.holdFreeze()
                    if frozen && recent { together = await self.placeLiveSplit(panes) }
                }
                if together { placed = true }
                else {
                    for h in panes {
                        let done = await self.place(h)
                        if h === host { placed = done }
                    }
                }
            } else {
                if desktopSplit { frozen = self.holdFreeze() }
                placed = await self.place(host)
                for h in others { _ = await self.place(h) }
            }
            if several {
                if case .set(let h) = self.core.release() { self.shown = self.host(h)?.id }
                self.settleVisible()
                await self.frontVisible(keepingFocus: together)
                self.hostedSaid = nil
                self.hostedWindowsSaid = []
                self.announceHosted()
            }
            // (The strip moved after a placing: the windows at its page's new rects now, their holes told: the hold let
            // go once its page has drawn them.)
            await self.releaseBandHold("the windows placed at its page's new rects")
            return placed
        }
    }

    // Skip a final display hold only with positive evidence for the group,
    // the actual frames, and the order of every overlapping window.
    private func splitInPlace(_ panes: [Host]) -> Bool {
        guard !quitting, !liveOn, destination == .fullScreen(marginSpace), let group = groups[marginSpace],
              group.shell == marginWindow, group.ready(), panes.allSatisfy({ h in
                  guard h.phase == .shown, !h.gone, h.role != .card, !asking(h), hosts[h.id] === h else { return false }
                  guard let d = h.direct else {
                      // Leave constrained or centred windows to placeWindow,
                      // which verifies their limits and restores their position.
                      return h.mode == .window && h.resizable && h.guestFullScreen == nil &&
                          assignments[h.pid]?.destination == marginSpace && ownsWindow(h) &&
                          sys.spaces(window: h.window) == [marginSpace] && sys.bounds(window: h.window) == windowArea(h)
                  }
                  guard d.space == group.space, d.shell == group.shell, d.base == group.base,
                        d.document == h.window, group.members[d.tile]?.window == h.window, d.split != nil,
                        d.split == splitPage(h), let fit = d.layout, fit == fitted(h) else { return false }
                  return sys.bounds(window: h.window) == fit.page
              }) else { return false }
        let wanted = versioned { core.frontWanted() }.compactMap { byHandle[$0] }
        guard Set(wanted.map(\.window)) == Set(panes.map(\.window)), let order = serverOrder(of: wanted) else { return false }
        let bounds = wanted.map { sys.bounds(window: $0.window) }
        return versioned { core.frontPlan(bounds: bounds, order: order, fresh: []) }.raises.isEmpty
    }

    // One final native tick at the exact released size. As in a live tick, issue the divider
    // writes without waiting a frame per window, then check the whole row twice. Keep
    // the ordinary placing and repair path for a missed write or a changed group.
    private func placeLiveSplit(_ panes: [Host]) async -> Bool {
        guard !quitting, !liveOn, panes.count > 1, destination == .fullScreen(marginSpace),
              panes.allSatisfy({ h in
                  guard let d = h.direct, d.split != nil, h.role != .card, h.phase == .shown, !h.gone, !asking(h),
                        splitPage(h) != nil, d.space == marginSpace else { return false }
                  return verifiedPair(d, h)
              }) else { return false }
        let targets = panes.map { ($0, fitted($0)) }
        for (h, fit) in targets {
            guard layoutDirect(h, fit, split: splitPage(h)) else { return false }
        }
        func landed() -> Bool {
            targets.allSatisfy { h, fit in
                sys.bounds(window: h.window).map { HostLayout.near($0, fit.page, within: options.tolerance) } == true
            }
        }
        guard await wait(options.liveLandWait, every: options.liveLandEvery, landed) else { return false }
        await sys.sleep(options.liveLandSettle)
        guard !quitting, !liveOn, landed(), targets.allSatisfy({ h, fit in
            guard hosts[h.id] === h, let d = h.direct, d.layout == fit, fitted(h) == fit else { return false }
            return verifiedPair(d, h)
        }) else { return false }
        for h in panes { h.placedPage = pageOf(h) }
        return true
    }

    // The one shown parked at once, nothing in its place (Margin's window leaving full screen: the hosted window must
    // never be left on a Desktop or in a full-screen Space of its own). Shown again by the next open or show.
    // The minimized card's Show it here: its app's first minimized window brought back by Accessibility, then read until
    // it's no longer minimized (`windowWait` at most); the session shows its item again after. False, with why: not.
    func restoreMinimized(_ target: HostTarget) async -> (Bool, String) {
        guard case .app(let bundle) = target else { return (false, "not an app") }
        guard let app = sys.running(bundleId: bundle).first else { return (false, "\(bundle) isn't running") }
        guard let w = (await sys.windows(pid: app.pid) ?? []).first(where: { $0.minimized }) else { return (true, "no minimized window left") }
        guard await sys.restore(pid: app.pid, window: w.number) else { return (false, "Accessibility didn't bring window \(w.number) back") }
        let back = await wait(options.windowWait) { await self.sys.window(pid: app.pid, number: w.number)?.minimized == false }
        Diagnostics.note("host: app:\(bundle): its minimized window \(w.number) brought back\(back ? "" : " (still minimized after \(Int(options.windowWait)) s)")")
        return back ? (true, "") : (false, "still minimized")
    }

    func parkShown(why: String) async {
        await serial(planned: true) { await self.parkShownNow(why: why) }
    }

    // A Margin window's group (its full-screen Space's members), by the window server's number for that window: how many
    // there are, for its close's hold (MarginWindowController `windowShouldClose`).
    func groupMembers(ofMarginWindow number: Int) -> Int {
        hosts.values.filter { $0.direct?.shell == number }.count
    }
    // A Margin window closing (its close button, Close Window) while its Space holds members: each given back out of
    // that Space first, while it's still there (never left for macOS to take down with it, a tile in a Space that's
    // gone), then parked on its Desktop (its app hidden, as any parked host), so another Margin window's show takes it
    // in from there (`departedTo`) and the window's items stay open. One that couldn't be given back stays a member,
    // left to `forgetDeparted` once its Space is gone.
    func releaseGroup(ofMarginWindow number: Int) async {
        await serial(planned: true) { await self.releaseGroupNow(number) }
    }
    private var releasing = false // (`releaseGroupNow` under way: `leaveGroup`'s final pair)
    private func releaseGroupNow(_ number: Int) async {
        forgetDeparted()
        releasing = true
        defer { releasing = false }
        // (The one shown last: the others' returns through their spares first, its own the final pair's.)
        let mine = hosts.values.filter { $0.direct?.shell == number }
            .sorted { ($0.id == shown ? 1 : 0, $0.id.raw) < ($1.id == shown ? 1 : 0, $1.id.raw) }
        guard !mine.isEmpty else { return }
        let t0 = sys.now()
        var given = 0
        var unsettled: [(Host, Bool)] = [] // (and whether it was the one shown)
        do {
            let frozen = holdFreeze()
            defer { releaseFreeze(frozen) }
            for host in mine where host.direct?.shell == number {
                let wasShown = shown == host.id
                guard await returnDirect(host), host.direct == nil else {
                    Diagnostics.warn("host: \(host.id) not given back as its Margin window closed: left to its Space's end")
                    continue
                }
                given += 1
                if let places = sys.spaces(window: host.window), places.count == 1, let desktop = places.first,
                   sys.spaceType(desktop) == ManagedSpace.desktopType {
                    host.departedTo = desktop
                }
                core.setLayout(host.id, nil)
                let parked = await parkProcess(host, emitting: false, again: true)
                if wasShown, parked { emit(.unshown(host.id)) }
                if !parked { unsettled.append((host, wasShown)) }
            }
        }
        // One not hidden yet: its app still settling from its exit, a window of it Margin doesn't know up a moment (the
        // final pair's exit, made with its app active: TextEdit's window of the exit on its Desktop, gone within a
        // second, the real Mac 2026-12-18 18:12:16), so its launch isn't Margin's to hide yet. Hidden as soon as it's
        // settled (nothing pressed or shown meanwhile, the screen not frozen for it), `releaseSettleWait` at most.
        for (host, wasShown) in unsettled {
            let started = sys.now()
            let settled = await wait(options.releaseSettleWait, every: options.lookEvery) {
                self.hosts[host.id] !== host || host.direct != nil || self.launched[host.pid] == nil
                    || self.sys.windowOwner(host.window) != host.pid || self.settledForHide(host)
            }
            guard hosts[host.id] === host, host.direct == nil else { continue }
            let parked = settled ? await parkProcess(host, emitting: false, again: true) : false
            if parked {
                if wasShown { emit(.unshown(host.id)) }
                Diagnostics.note("host: \(host.id) given back as its Margin window closed: hidden on its Desktop once its app settled (\(ms(since: started)) ms)")
            } else {
                Diagnostics.note("host: \(host.id) given back as its Margin window closed, not hidden on its Desktop (its app not settled in \(ms(since: started)) ms)")
            }
        }
        saveMarker()
        Diagnostics.note("host: Margin's window \(number) closing: \(given) of \(mine.count) member(s) given back out of its Space and parked in \(ms(since: t0)) ms")
    }

    // Margin quits: every host given back at once (each one's own steps in order: its frame and Space back, out of
    // full screen, its window closed first or taken home, Safari's closed by its copy), every app Margin started asked
    // to quit, the Safari windows it made closed, its Spaces given back. Margin never waits for an app's exit (Maps
    // took 5 s, its own watchdog, 2026-11-16): once every window is where it belongs and each app is asked, the quit
    // is done; the apps finish on their own. The one wait: an app Margin started that still has a window out of sight
    // (a copy's window its copy didn't close, a woken one): its exit waited for `quitWait` at most, its windows put on the Desktop if it still runs then
    // (2026-12-10: the quit kept parked windows off the screen). What isn't done stays in the marker for the next
    // launch's recovery: a window not given back (`leftWindows`), an app asked to quit and still running then (asked
    // again if it still runs).
    // The order, the hold and who's asked are the core's run (host/closing.rs `QuitAllRun`); each step done here.
    // What the person chose for the apps (the quit prompt's list, else Settings' "When Margin quits", core/session/quit.rs):
    // `keeping`, apps Margin started kept open, handed over to the person first (`handOverAtQuit`) so the run gives them
    // back as it gives back theirs, never asked to quit; `alsoQuitting`, apps the person had open themselves, asked to
    // quit once theirs are given back (`quitChosen`), the same polite ask, never forced.
    func quitAll(keeping: Set<pid_t> = [], alsoQuitting: [HostApp] = []) async {
        releaseActivesNow(why: "Margin quits")
        quitting = true
        if liveOn { dragging(false) }
        Diagnostics.note("host: quit: \(hosts.count) host\(hosts.count == 1 ? "" : "s") to give back" + (underWayLine.map { " (\($0): waited for, \(Int(options.quitHeldWait)) s at most)" } ?? ""))
        let run = core.quitAllBegin(quitHeld: options.quitHeldWait, every: options.every, quit: options.quitWait)
        // (The operation under way waited for `quitHeldWait` at most: the run's hold, read as often as `every`.)
        let held: (@escaping () -> Bool) async -> Double? = { over in
            while true {
                let next = self.core.quitAllNext(run, now: self.sys.now(), aheadOver: over(), shown: nil, hosts: [], launched: [], asked: [], closing: self.closingInBackground)
                switch next["step"] as? String {
                case "wait": await self.sys.sleep((next["every"] as? NSNumber)?.doubleValue ?? self.options.every)
                case "held": return next["over"] as? Bool == true ? nil : (next["after"] as? NSNumber)?.doubleValue ?? self.options.quitHeldWait
                default: return nil
                }
            }
        }
        await serial(held: held, what: "quitAll()") {
            let started = self.sys.now()
            self.quitAsked = []
            self.leftWindows = []
            let handed = self.handOverAtQuit(keeping)
            var order: [HostID] = []
            quitting: while true {
                let next = self.core.quitAllNext(run, now: self.sys.now(), aheadOver: true, shown: self.shown, hosts: Array(self.hosts.keys),
                                                 launched: Array(self.launched.keys), asked: Array(self.quitAsked), closing: self.closingInBackground)
                switch next["step"] as? String {
                // (No operation before it to hold it: a row's close still going on in the background held for alone.)
                case "wait": await self.sys.sleep((next["every"] as? NSNumber)?.doubleValue ?? self.options.every); continue quitting
                case "held":
                    if next["over"] as? Bool == false { Diagnostics.warn("host: quit: a close in the background (\(self.underWayLine ?? "?")) not over within \(Int(self.options.quitHeldWait)) s: gone on without it") }
                    continue quitting
                case "close":
                    // (The one shown first, then the others by id, each in a run of its own, all at once.)
                    order = (next["ids"] as? [String] ?? []).map { HostID(raw: $0) }
                    await self.closeAtOnce(order)
                    for pid in Array(self.assignments.keys) {
                        await self.releaseProcess(pid, window: nil)
                    }
                case "tidy":
                    await self.closeLeftSafariWindows()
                case "takeBackOverdue":
                    // (An app a row's close asked to quit and still running `quitWait` later didn't quit: Margin's again, asked
                    // again next; one still finishing isn't asked twice, kept in the marker as asked.)
                    for pid in self.overdue() { if let back = self.takeBack(pid) { await self.sayNotQuit(back) } }
                case "askQuit":
                    // (An app asked already by its window's close isn't asked again: one polite quit each, never waited for.)
                    for n in next["pids"] as? [NSNumber] ?? [] {
                        let pid = pid_t(truncating: n)
                        // A refused detach may be a sheet, changed owner or
                        // missing membership. The final sweep must honor it.
                        // (Not the Safari Margin started, its windows all its copies' and nothing asked or of the person's
                        // open in it: its window can be left in Margin's Space when its copy can't be asked to make it
                        // normal (the link down as an install reloads the extension). Skipped, that Safari ran on after
                        // Margin, its window in a full-screen Space of its own, the real Mac 2026-12-18 22:22, 23:30 and
                        // 23:50: decisions/2026-12-18-install-reopens-margin.md.)
                        if self.groupOperations != nil && self.hosts.values.contains(where: {
                            $0.pid == pid && ($0.direct != nil || $0.directHome != nil)
                        }) {
                            guard self.safariOnlyCopies(pid) else { continue }
                            Diagnostics.note("host: quit: the Safari Margin started (pid \(pid)) asked to quit, its window still in Margin's Space (its return refused)")
                        }
                        if let app = self.launched[pid] { self.askQuit(pid, bundle: app.bundleId) }
                    }
                default: break quitting // ("finish")
                }
            }
            for bundle in self.woken.keys.sorted() { self.releaseWoken(bundleId: bundle) }
            self.dockHandedOver(handed)
            self.quitChosen(alsoQuitting)
            // An earlier close may have recorded a window while its
            // application was still quitting. A dead process needs no recovery.
            self.leftWindows.removeAll { !self.sys.processRuns(pid: $0.pid) }
            self.saveMarker()
            let finishing = (self.launched.values.filter { self.quitAsked.contains($0.pid) } + self.core.exitsAll().map(\.app)).map(\.bundleId).sorted()
            let left = self.leftWindows.count
            Diagnostics.note("host: quit: everything given back in \(self.ms(since: started)) ms (\(order.count) host\(order.count == 1 ? "" : "s") at once"
                             + (finishing.isEmpty ? "" : "; still quitting on their own, not waited for: \(finishing.joined(separator: ", "))")
                             + (left == 0 ? "" : "; \(left) window\(left == 1 ? "" : "s") not given back: in the marker for the next launch") + ")")
        }
    }

    // The apps hosted now, for Margin's quit prompt and its plan (ShellQuit.swift): each running app once (an app with two
    // items hosted is one app), its launch, and whether Margin started it (one it'd ask to quit: `launched`) or the
    // person did (given back as it was, unless they choose to quit it).
    struct QuitApp: Equatable { let app: HostApp; let byMargin: Bool }
    func quitApps() -> [QuitApp] {
        var seen = Set<pid_t>()
        var out: [QuitApp] = []
        for host in hosts.values.sorted(by: { $0.id.raw < $1.id.raw }) {
            guard case .app = host.target, !seen.contains(host.pid) else { continue }
            if let mine = launched[host.pid] {
                seen.insert(host.pid)
                out.append(QuitApp(app: mine, byMargin: true))
            } else if let theirs = sys.app(pid: host.pid) {
                seen.insert(host.pid)
                out.append(QuitApp(app: theirs, byMargin: false))
            }
        }
        return out
    }

    // Margin quits with apps it started kept open (the person's choice): each one the person's from now, as one they
    // opened themselves is (the separate-document hand-over's way: no longer `launchedByMargin`, out of `launched`), its
    // windows held as Open in Margin holds a lent one (`borrowed`, its launch: a single-Space member is returned to its
    // Desktop as a loan is, its identity still checked), so the quit's run gives its windows back to the Desktop, never
    // closes them first and never asks it to quit, and the next launch's recovery (the marker) leaves it running. One started with no Dock icon is noted: its icon given back once
    // its windows are home (`dockHandedOver`). Only a launch still Margin's and still running is handed over.
    private func handOverAtQuit(_ pids: Set<pid_t>) -> [HostApp] {
        var dockless: [HostApp] = []
        var names: [String] = []
        for pid in pids.sorted() {
            guard let app = launched[pid], sys.processRuns(pid: pid) else { continue }
            for host in hosts.values where host.pid == pid {
                host.launchedByMargin = false
                if host.borrowed == nil { host.borrowed = app }
            }
            launched[pid] = nil
            names.append(app.bundleId)
            if sys.policy(pid: pid) != .regular { dockless.append(app) }
        }
        guard !names.isEmpty else { return [] }
        saveMarker()
        Diagnostics.note("host: quit: kept open as the person chose, handed over to the Desktop, not asked to quit: \(names.joined(separator: ", "))")
        return dockless
    }

    // Apps Margin started with no Dock icon and kept open at its quit: their Dock icon given back now that their windows
    // are on the Desktop (`launchDocked`, LaunchServices' open of the running instance: a regular app in place, never
    // activated, its windows as they are; docked.rs). Not waited for: Margin is quitting. One gone meanwhile, or regular
    // already, is left as it is.
    private func dockHandedOver(_ apps: [HostApp]) {
        for app in apps {
            guard app.identifies(sys.app(pid: app.pid)), sys.policy(pid: app.pid) != .regular else { continue }
            let asked = sys.launchDocked(bundleId: app.bundleId, arguments: [], hidden: false)
            Diagnostics.note("host: quit: \(app.bundleId) (pid \(app.pid)) kept open: " + (asked ? "its Dock icon asked back" : "its Dock icon couldn't be asked back (LaunchServices refused): it runs on with none"))
        }
    }

    // Apps the person opened themselves and chose to quit with Margin: asked to quit (politely, once, never forced, never
    // waited for) once their windows are given back, each only if it's still that same launch.
    private func quitChosen(_ apps: [HostApp]) {
        for app in apps {
            guard launched[app.pid] == nil, app.matches(sys.app(pid: app.pid)) else { continue }
            let asked = sys.terminate(pid: app.pid)
            Diagnostics.note("host: quit: \(app.bundleId) (pid \(app.pid)), opened by the person, asked to quit as they chose" + (asked ? "" : " (the ask not taken)"))
        }
    }

    // Each host given back in a task of its own, all at once (their waits overlap: the quit takes the slowest one's
    // time, not their sum), every one finished before this returns.
    private func closeAtOnce(_ ids: [HostID]) async {
        forgetDeparted()
        // Group members share one ordered list and one divider. Each detach
        // has to observe the previous one's final membership.
        // (At Margin's quit all but one are moved out first, one detach at a time, then every exit from full screen
        // asked at once (`returnGroupAtOnce`): one after another, each waiting on its own exit, ten took 11 s and the
        // last two were cut off by the installer's wait, the real Mac 2026-12-17 23:56:30.)
        // (Each Margin window's group on its own: its members moved out at once, its last left for its own final pair.)
        let direct = ids.filter { hosts[$0]?.direct != nil }
        var shared: [HostID] = []
        var exits: [Task<Bool, Never>] = []
        for space in Set(direct.compactMap { hosts[$0]?.direct?.space }).sorted() {
            var own = direct.filter { hosts[$0]?.direct?.space == space }
            // (The one left in Margin's Space for the final pair: one Margin started and asks to quit when there is one, so
            // an app kept open (or the person's) leaves through its own spare as the others do. The final pair's own exit
            // from full screen, run beside the others' exits, lost its window to no Space: TextEdit kept open, Notes quit,
            // the real Mac 2026-12-18 13:28:22 and 13:33:50, its tile leaving Margin's Space the moment Notes's left its spare.)
            if let mine = own.lastIndex(where: { hosts[$0]?.launchedByMargin == true }) { own.append(own.remove(at: mine)) }
            if own.count > 1 { exits += await returnGroupAtOnce(own) }
            shared += own
        }
        shared = shared.filter { hosts[$0]?.direct != nil }
        // (The rest of the group's returns, one at a time, beside the exits; each moved-out one's close after its exit.
        // One that leaves by its own exit from full screen, not asked to quit (kept open, the person's), after them.)
        let pairExit = shared.contains { hosts[$0]?.launchedByMargin == false }
        let members = Task {
            if pairExit { for exit in exits { _ = await exit.value } }
            for id in shared { await self.closeNow(id, why: "Margin quits", exit: .atQuit) }
        }
        for exit in exits { _ = await exit.value }
        let tasks = ids.filter { !shared.contains($0) }.map { id in
            Task { await self.closeNow(id, why: "Margin quits", exit: .atQuit) }
        }
        await members.value
        for task in tasks { await task.value }
    }

    // Margin's quit, a group of several: every member but the last (left to its own return: the final pair's) moved out
    // of Margin's Space into a spare of its own (a companion's one-tile Space, as a member's return makes one), one
    // detach at a time; the companions closed; then each one's exit from full screen asked at once (`finishGroupReturn`),
    // run beside the rest of the quit. Only a member intact by its own reads with no question up; any other is left to
    // its own return as before. The exits' tasks: waited for by the caller.
    private var returnedAtQuit: Set<HostID> = []
    // (`ids`: one group's members, its last kept for the final pair.)
    private func returnGroupAtOnce(_ ids: [HostID]) async -> [Task<Bool, Never>] {
        guard quitting, let space = ids.first.flatMap({ hosts[$0]?.direct?.space }), let group = groups[space],
              let ops = groupOperations else { return [] }
        let t0 = sys.now()
        var legs: [(host: Host, d: DirectTile, member: FullScreenGroup.Member)] = []
        for id in ids.dropLast() {
            guard let host = hosts[id], let d = host.direct, d.space == space, let member = group.members[d.tile], memberIntact(d, host),
                  !asking(host), !sys.screenAway() else { continue }
            guard await promptRead(pid: host.pid, window: d.document, while: { self.memberIntact(d, host) && !self.asking(host) }) == false,
                  memberIntact(d, host) else { continue }
            legs.append((host, d, member))
        }
        guard !legs.isEmpty else { return [] }
        let frozen = holdFreeze()
        defer { releaseFreeze(frozen) }
        var moved: [(host: Host, d: DirectTile, member: FullScreenGroup.Member, spare: UInt64, helper: FullScreenGroup.Companion)] = []
        // Every leg's companion made at once and their spares waited for together; only the detaches go one at a time.
        // (Each companion made and its spare waited for in turn, a member took about 175 ms: 15 in 2,594 ms, the real
        // Mac 2026-12-18 04:12:01. The wait is as long in all as one at a time could take, and ends once all are there.)
        var made: [(leg: (host: Host, d: DirectTile, member: FullScreenGroup.Member), helper: FullScreenGroup.Companion)] = []
        for leg in legs {
            guard memberIntact(leg.d, leg.host), let helper = ops.companion(leg.d.shell, nil) else { continue }
            made.append((leg, helper))
        }
        var spares: [Int: (spare: UInt64, anchor: UInt64)] = [:]
        _ = await wait(options.tileMoveWait * Double(max(1, made.count)), every: options.memberEvery) {
            for (i, m) in made.enumerated() where spares[i] == nil {
                guard let places = self.sys.spaces(window: m.helper.number), places.count == 1, let c = places.first,
                      c != m.leg.d.space, let a = self.companionTile(m.helper, in: c), self.sys.tiles(of: c) == [a] else { continue }
                spares[i] = (c, a)
            }
            return spares.count == made.count
        }
        let sparesMs = ms(since: t0)
        for (i, m) in made.enumerated() {
            let leg = m.leg, helper = m.helper
            let spare = spares[i]?.spare ?? 0, anchor = spares[i]?.anchor ?? 0
            guard spare != 0, memberIntact(leg.d, leg.host), !asking(leg.host), group.ops.detach(leg.d.tile, spare),
                  await wait(options.tileMoveWait, every: options.memberEvery, {
                      self.sys.tiles(of: spare) == [anchor, leg.d.tile] && group.owns(leg.d.tile, leg.member, in: spare) &&
                          self.sys.tiles(of: leg.d.space)?.contains(leg.d.tile) == false
                  }) else {
                helper.close()
                Diagnostics.warn("host: \(leg.host.id) not moved out with the others at the quit (spare \(spare), its tiles \(sys.tiles(of: spare) ?? [])): its own return")
                continue
            }
            leg.host.directHome = spare
            returnedAtQuit.insert(leg.host.id)
            group.remove(leg.d.tile)
            leg.host.direct = nil
            leg.host.placedPage = nil
            moved.append((leg.host, leg.d, leg.member, spare, helper))
        }
        saveMarker()
        for m in moved { m.helper.close() }
        Diagnostics.note("host: quit: \(moved.count) of \(ids.count) group members moved out of Margin's Space in \(ms(since: t0)) ms (their spares in \(sparesMs) ms), their exits asked at once")
        return moved.map { m in
            Task { await self.finishGroupReturn(m.host, m.d, group, member: m.member, spare: m.spare) }
        }
    }

    // ---- windows opened only to wake something ----

    // A window an app opens only so something links (a Safari profile with no window: one opened from Safari's own
    // menu so its copy starts, HostedSession.safariLinked), counted as the window server lists it. From now until
    // `releaseWoken` (its close): the first new layer-0 window of that app's (one per press, `wakeHideFor` at most after
    // it), in a user Space, not hosted and not there at the press, is the press's (the poll, and the end of every
    // operation). Never more windows than presses: a window the person opens in that app after it is theirs.
    // `stopHidingWoken`: one last look, then no more new ones (a window Margin asks of it next is its own). (Parked out
    // of sight in a private Space of its own before macOS 27: no private Space is made there, its app's own Desktop
    // keeps it, decisions/2026-12-18-remove-route-before-27.md.)
    private struct Woken { var pid: pid_t; var known: Set<Int>; var until: Double; var budget = 0; var seen = 0 }
    private var woken: [String: Woken] = [:]
    var wakeHideFor = 10.0
    func hideWoken(bundleId: String) {
        guard let app = sys.running(bundleId: bundleId).first else { return }
        let known = Set((serverList(pid: app.pid) ?? []).map(\.number))
        var w = woken[bundleId].flatMap { $0.pid == app.pid ? $0 : nil } ?? Woken(pid: app.pid, known: [], until: 0)
        w.known.formUnion(known)
        w.until = sys.now() + wakeHideFor
        w.budget += 1
        woken[bundleId] = w
    }
    func stopHidingWoken(bundleId: String) {
        countWoken()
        woken[bundleId]?.budget = 0
    }
    // Its windows closed (or given up): no more counted.
    func releaseWoken(bundleId: String) { woken[bundleId] = nil }
    // The windows the presses opened so far, looked for now (HostedSession.safariLinked asks while an open waits for the
    // link, when the poll is held off by that open).
    func wokenWindows(bundleId: String) -> Int {
        countWoken()
        return woken[bundleId]?.seen ?? 0
    }
    // The menu's press that opens a window only to wake a profile (`press`, after `hideWoken`), made on the Desktop of
    // Margin's display when one of its app's windows is hosted in full screen: there, in Margin's Space, the window came
    // as a window, and its app took it into full screen ~250 ms later, in a Space of its own (Margin's Space holds that
    // app's tiles): macOS slid there (2026-12-10 20:33:34, the real screen: Safari's Start Page, then the Desktop, over a
    // pick in Contacts' space; 19:44:33 the same over a swipe). On the Desktop it's a window and stays one, as for a
    // copy's ask (`frontBeforeAsk`). Under the freeze: that Desktop current, the press, its window waited for
    // (`wakeAwayWait` at most), Margin's Space current again. Not in the engine's queue: an open there may be
    // waiting for this very link (`safariLinked`); the poll held off meanwhile, as by an operation. Returns the press's.
    private var pressingAway = 0
    func pressAway(bundleId: String, _ press: () -> Bool) async -> Bool {
        guard !quitting, marginSpace > 0, let pid = woken[bundleId]?.pid,
              hosts.values.contains(where: { $0.pid == pid && $0.mode == .fullScreen && $0.phase != .preparing }),
              sys.currentSpace(onDisplayOf: marginSpace) == marginSpace, let desk = sys.desktop(onDisplayOf: marginSpace), desk != marginSpace
        else { return press() }
        guard holdFreeze() else { return press() }
        pressingAway += 1
        let t0 = sys.now()
        let seen = woken[bundleId]?.seen ?? 0
        var away = false
        if sys.setCurrentSpace(desk) { away = await wait(options.askAgainFrontWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == desk } }
        let awayIn = ms(since: t0)
        let t1 = sys.now()
        let pressed = press()
        var came = false
        if pressed, away {
            came = await wait(options.wakeAwayWait, every: options.memberEvery) {
                self.countWoken()
                return (self.woken[bundleId]?.seen ?? 0) > seen
            }
        }
        let cameIn = ms(since: t1)
        // (Let go once the Dock the Desktop brought is gone from the screen too, as it is in a full-screen Space: let go on
        // the current Space's read alone, its slide out was seen for ~70 ms (2026-12-10 20:45:25, the real screen).)
        let dock = sys.running(bundleId: "com.apple.dock").first?.pid
        func dockShown() -> Bool { dock.map { pid in self.sys.onScreenWindows()?.contains { $0.pid == pid } == true } ?? false }
        if sys.currentSpace(onDisplayOf: marginSpace) != marginSpace { _ = sys.setCurrentSpace(marginSpace) }
        let back = await wait(options.askAgainFrontWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == self.marginSpace && !dockShown() }
        pressingAway -= 1
        releaseFreeze(true)
        let how = !away ? "its Desktop not current within \(Int(options.askAgainFrontWait * 1000)) ms: pressed where it was"
            : !pressed ? "its Desktop current in \(awayIn) ms, the menu not pressed"
            : came ? "its Desktop current in \(awayIn) ms, its window listed \(cameIn) ms after the press"
            : "its Desktop current in \(awayIn) ms, no window within \(Int(options.wakeAwayWait * 1000)) ms of the press"
        Diagnostics.note("host: \(bundleId): a profile woken with one of its windows hosted in full screen: its menu pressed on the Desktop under the freeze (\(how)), Margin's Space current again\(back ? "" : " NOT seen"), \(ms(since: t0)) ms in all")
        return pressed
    }
    // Whether an app of this bundle runs. LaunchServices' list can leave out an app that runs on (2026-11-25 12:49:44: the
    // Safari Margin had started 5 s before missing from it at one look while its process ran on for 39 s; the session took
    // it for quit and gave up its preparation, so the next pick of a Safari tab waited 14 s for a link and Safari was
    // started over): an app Margin started counts while its process is there (`processRuns`, the second read `appQuit`
    // makes before it takes an app for quit).
    func appRuns(bundleId: String) -> Bool? {
        if !sys.running(bundleId: bundleId).isEmpty { return true }
        return launchedPid(bundleId: bundleId).map { sys.processRuns(pid: $0) } ?? false
    }
    // The full-screen Spaces a running app of this bundle owns, by the window server's list: Margin's own left out, and any
    // with a window Margin hosts in it (one being made ready, in a Space of its own for a moment).
    func ownFullScreenSpaces(bundleId: String) -> Set<UInt64>? {
        guard let owners = sys.fullScreenSpaceOwners() else { return nil }
        var pids = Set(sys.running(bundleId: bundleId).map(\.pid))
        if let pid = launchedPid(bundleId: bundleId) { pids.insert(pid) }
        let hostedIn = Set(hosts.values.flatMap { sys.spaces(window: $0.window) ?? [] })
        return Set(owners.filter { pids.contains($0.value) && $0.key != marginSpace && !hostedIn.contains($0.key) }.keys)
    }
    // Which of these Spaces the window server still lists (an emptied one stays listed, owned by none, until macOS is done
    // taking it down).
    func fullScreenSpacesListed(_ spaces: Set<UInt64>) -> Set<UInt64>? {
        guard let listed = sys.listedFullScreenSpaces() else { return nil }
        return spaces.intersection(listed)
    }
    func canCloseRestoredSafari(pid: pid_t) async -> Bool {
        guard !quitting, let app = launched[pid], app.bundleId == options.safariBundle,
              app.identifies(sys.app(pid: pid)), await sys.asking(pid: pid, window: 0) == false else { return false }
        return !quitting && app.identifies(launched[pid]) && app.identifies(sys.app(pid: pid))
    }
    private func countWoken() {
        guard !woken.isEmpty, !quitting, !quickOnItsWay else { return }
        for bundle in woken.keys.sorted() {
            guard var w = woken[bundle] else { continue }
            if sys.now() > w.until { w.budget = 0 }
            guard sys.processRuns(pid: w.pid), w.budget > 0 else { woken[bundle] = w; continue }
            for win in serverList(pid: w.pid) ?? [] where w.budget > 0 && !w.known.contains(win.number) && win.layer == 0 && win.bounds.width >= 100 && win.bounds.height >= 100 && !isHosted(window: win.number)
                && !quickWindows.contains(win.number) {
                guard sys.spaces(window: win.number)?.isEmpty == false else { continue } // (not ordered in yet: looked at again)
                w.known.insert(win.number)
                w.seen += 1
                w.budget -= 1
            }
            woken[bundle] = w
        }
    }

    // The shell's poll: a hosted app quit or promoted, its window gone, a left Space destroyed. Skipped while an
    // operation runs (it reads the same things); held off that way for over a second, it's said once.
    // (One poll's reads in one batch: the Space list read once for all of them.)
    func poll() { sys.batch { pollNow() } }
    // The poll's window-server reads taken off the main thread first, where the system can (HostSystem `prefetch`): every
    // host's window's Spaces and Margin's own window's, the window lists, the managed Spaces. The shell's, just before
    // each `poll`.
    var prefetches: Bool { sys.prefetches }
    func prefetchPoll() async {
        let windows = hosts.values.compactMap { $0.phase == .parked ? nil : $0.window }
        await sys.prefetch(windows: windows + (marginWindow > 0 ? [marginWindow] : []))
    }

    private func pollNow() {
        if !picks.isEmpty { dropStalePicks() }
        if bandHeldAt != nil { dropStaleBandHold() }
        // (An operation under way, or a press made away from Margin's Space: a window read mid-way would be taken for a
        // stray and placed alone (2026-11-22: a split's pane, the split gone). Held off.)
        if busy || pressingAway > 0 {
            if let since = pollHeldSince {
                if since >= 0, sys.now() - since > 1 { Diagnostics.note("host: poll held off by an operation for over \(ms(since: since)) ms"); pollHeldSince = -1 }
            } else { pollHeldSince = sys.now() }
            return
        }
        pollHeldSince = nil
        // (Members macOS took apart into Spaces of their own, one shown: its item shown again at once, its windows taken
        // back in there (`dissolvedTo`), never left until the next switch back.)
        if let id = forgetDeparted().first { emit(.dissolved(id)) }
        // (A drag of the sidebar's edge never said over, no page area of it for `liveForget`: over.)
        if core.liveForgotten(now: sys.now(), forget: liveForget) { Diagnostics.note("host: live resize: no page area of the drag for \(Int(liveForget)) s and never said over: over"); dragging(false) }
        countWoken()
        pollScreen = nil
        pollCurrentBefore = nil
        pollSteady = nil
        polls += 1
        polledAt = sys.now()
        // (An app a row's close asked to quit, still running `quitWait` later: it didn't quit, Margin's again.)
        for pid in overdue() { if let back = takeBack(pid) { Task { await self.sayNotQuit(back) } } }
        // (A window a close revealed, gone since or its app quit: forgotten.)
        if !revealedWindows.isEmpty { lookAtRevealed() }
        // (Margin's window out of its Space, macOS took it out of full screen: the one shown is a stray too.)
        let marginHere = marginWindow == 0 || sys.spaces(window: marginWindow).map { $0.contains(marginSpace) } ?? true
        for host in hosts.values {
            // (The process gone: its app quit. kill(pid, 0) alone: a running-app lookup is a LaunchServices request a poll.)
            if !sys.processRuns(pid: host.pid) { appQuit(host.pid); continue }
            // A parked member of the single Space whose window its app closed: still listed by the window server, in no
            // Space, its tile holding the window server's placeholder now. Its item closed, as a shown one's is (the real
            // Mac 2026-12-18 00:55: TextEdit's parked window closed, never seen, the group counting it for good and
            // failing every check on it).
            if host.phase == .parked, let d = host.direct, !leaving.contains(host.id),
               closedByItsApp(host),
               (sys.tiles(of: d.space).map { !$0.contains(d.tile) } ?? false) || (sys.tileWindow(d.tile).map { $0 != host.window } ?? false) {
                windowGone(host)
                continue
            }
            // (A window parked aside (`parkAside`) that macOS or its app put back on the display, all of it: macOS kept
            // Safari's parked card window on screen again as a split's pane window went into its own full-screen Space
            // and back, drawn over the page (the real Mac 2026-12-19 02:42). Parked aside again, else minimized.)
            if host.phase == .parked, parkedAside.contains(host.window), !reparking.contains(host.id),
               let b = sys.bounds(window: host.window), b.intersection(placement.display).width > 2 {
                let id = host.id
                reparking.insert(id)
                Diagnostics.note("host: \(id): its window \(host.window), parked aside, back in sight at \(Int(b.minX)),\(Int(b.minY)): parked again")
                Task {
                    await self.serial { await self.parkAsideAgain(id) }
                    self.reparking.remove(id)
                }
            }
            // AXHidden can remove a window from both lists until the app is shown again.
            if host.phase == .parked { continue }
            if host.launchedByMargin, !host.promoted, !host.docked, sys.policy(pid: host.pid) == .regular { promote(host, why: "its policy reads regular"); revealPromoted(host) }
            // (Closed and still listed by the window server, in no Space or off screen: gone at once, as two reads that
            // missed. Its unread reads counted by the core: twice in a row gone, one read can miss mid-transition.)
            let read: HostCore.PollRead = closedByItsApp(host) ? .closed : sys.bounds(window: host.window) == nil ? .unread : .read
            // The extension targets a specific Safari window. Waiting for a
            // replacement document after a confirmed close leaves the next
            // tab targeting a dead ID. An unread frame alone is insufficient.
            if host.safariWindow != nil, host.phase == .shown,
               read == .closed, sys.bounds(window: host.window) == nil || sys.spaces(window: host.window)?.isEmpty == true {
                windowGone(host)
                continue
            }
            switch core.pollRead(host.handle, read) {
            case .gone:
                // (Shown, its app still running: the reconciler adopts another main window of its app's that comes within
                // the grace, else closes its item (Tirth, 2026-11-17: a window the person closes closes its item, never
                // reopened). Parked, an app Margin started: reopened at its next show, behind the loader; a window its
                // app opened now would come up in the current Space, over what's shown. Else, the window's gone as
                // before. Its process read again only when the core's tree reaches it.)
                let parkedOwn: Bool = { if case .app = host.target { return host.launchedByMargin && host.phase == .parked }; return false }()
                var gone = core.pollGone(host.handle, now: sys.now(), runs: nil, parkedOwn: parkedOwn)
                if gone == .askRuns { gone = core.pollGone(host.handle, now: sys.now(), runs: sys.processRuns(pid: host.pid), parkedOwn: parkedOwn) }
                switch gone {
                case .reopen:
                    Diagnostics.note("host: \(host.id): its window \(host.window) gone while parked, its app running → reopen at its next show")
                case .shown:
                    let other = situation(host).replacement
                    Diagnostics.note("host: \(host.id): shown, window \(host.window) gone, its app running → \(other.map { "another of its app's its main window now (\($0)): adopt" } ?? "its item closed unless another main window of its app's comes within \(Int(host.replacementGrace * 1000)) ms")")
                case .windowGone: windowGone(host)
                case .nothing, .askRuns: break
                }
                continue
            // (Its bounds unread this poll: gone or mid-transition, never taken for a stray: a window the person just closed
            // would be "in no Space", brought back, fail and be parked before the reconciler's grace could close its item.)
            case .skip: continue
            case .read: break
            }
            // Where it mustn't be, twice in a row (one read can miss mid-transition): the one shown outside Margin's
            // Space (Margin's window left full screen), a parked one in a user Space (the reconciler's `parkAgain`). The
            // one shown in no Space at all is never a read that missed mid-transition: nothing puts a window there but a
            // Space destroyed under it. Brought back at the first read. (The core's count.)
            let spaces = sys.spaces(window: host.window)
            sayRead(host, spaces: spaces, marginHere: marginHere)
            if host.phase == .shown, marginHere {
                // A video or the green button can put an ordinary guest into
                // its own Space. Leave it alone until macOS returns the window.
                if let native = host.guestFullScreen, spaces == [native] { continue }
                if let native = guestSpace(host, spaces) {
                    host.guestFullScreen = native
                    continue
                }
                if host.guestFullScreen != nil {
                    guard let spaces, !spaces.isEmpty else { continue }
                    host.guestFullScreen = nil
                    host.ownFrameFor = nil
                    host.offScreenReads = 0
                }
            }
            if let p = desktopPage, desktopOfPage(host) == p.desktop, spaces == [p.desktop], marginHere {
                keepDesktopBeneath(p, host)
                continue
            }
            if core.pollPlace(host.handle, place(spaces), marginHere: marginHere) {
                let id = host.id
                Task { await serial { await self.strayed(id, marginHere: marginHere) } }
            }
        }
        // (A cut pane's window raised over a pane it lies under with no app activated (the app itself ordering it
        // front, an Accessibility raise): no event says so, so the poll looks, from the on-screen list it shares, and
        // only while a cut pane lying under another is shown (none for one whose rest is past the display's edge or under
        // Margin's window). Activation's case is `frontChanged`'s, at once.)
        let tuckedNow = visibleHosts.filter { tucked($0) }
        if !tuckedNow.isEmpty, let list = screenList()?.map(\.number) {
            for cut in tuckedNow {
                if overPaneItLiesUnder(cut, list: list) { Task { _ = await self.repairCutOrder(cut.pid) }; break } else { cutOrderRight(cut) }
            }
        }
        lookOnScreen()
        lookForOthers()
        lookFront()
        lookAtShownBounds()
        refreshWindowControls?()
        // Safari windows asked for whose close wasn't confirmed: tried again every 2 s (their copy may link later), one
        // try at a time and outside the engine's queue: each only asks its copy and keeps its entry until the copy says
        // it's closed, so a copy that isn't reading holds no open or switch up (the merge review, 2026-11-25).
        if !leftSafariWindows.isEmpty, closeSafariWindow != nil, !leftTrying, sys.now() - leftTried >= 2 {
            leftTried = sys.now()
            leftTrying = true
            Task {
                await self.closeLeftSafariWindows()
                self.leftTrying = false
            }
        }
        observe()
        checkToolbars()
        bareSweep()
        keepChromeWatch()
        keepChromeTick()
        // (While a Safari window is shown, not only when a toolbar's out or a cover's up: an event of Safari's missed (the
        // real screen, 2026-11-29 20:42: its address field's popover up over a pane, its toolbar resting, no look since)
        // is made good by a poll. Within 2 s of Margin's page moving, at rest's pace unless a toolbar's out or a cover's up:
        // read every 0.1 s after a motion it cost Margin's page frames, issue #14. The core's: schedule.rs `chrome_look_due`.)
        let chromeUp = chromeWanted()
        if chromeUp || !chromeHosts.isEmpty, margin_schedule_chrome_look_due(sys.now(), chromeLookAt, chromeUp, liveMovedAt) { lookAtChrome(early: true) }
        reconcile()
    }

    // Use the poll's existing window list. AppKit can leave an otherwise visible toolbar at
    // the display's top after the tile has landed lower down. Never move a grouped strip.
    private var toolbarSaid: [Int: String] = [:]
    private func checkToolbars() {
        guard let id = shown, let host = hosts[id], host.phase == .shown, host.mode == .fullScreen, !isBare(host), let app = observer.model.apps[host.pid],
              let mine = app.windows[host.window], let spaces = mine.spaces, !spaces.isEmpty else { return }
        let f = mine.bounds
        var seen: [Int: String] = [:]
        for w in app.windows.values where w.kind == .strip && w.spaces == spaces && WindowKinds.toolbarOf(w.bounds, window: f) {
            seen[w.number] = Self.toolbarState(w.bounds, alpha: w.alpha, layer: w.layer, onScreen: w.onScreen, window: f)
        }
        for (n, state) in seen.sorted(by: { $0.key < $1.key }) where toolbarSaid[n] != state {
            let front = sys.frontApp().map { $0 == host.pid ? "its app" : $0 == ownPid ? "Margin" : "pid \($0)" } ?? "unread"
            let at = sys.pointer().map { "\(Int($0.x)),\(Int($0.y))" } ?? "unread"
            Diagnostics.note("host: \(host.id): its full-screen toolbar \(n)\(toolbarSaid[n] == nil ? " (first seen)" : ""): \(state); its window \(Int(f.minX)),\(Int(f.minY)) \(Int(f.width))×\(Int(f.height)); front: \(front); pointer \(at)")
            toolbarSaid[n] = state
        }
        // (Each host's toolbars remembered while it's parked: shown again as it was, nothing said. A few dozen at most:
        // forgotten all at once past 64.)
        if toolbarSaid.count > 64 { toolbarSaid = seen }
    }

    // ---- Safari with no toolbar (SafariBare.swift, decisions/2026-12-20-safari-bare-built.md) ----
    // A Safari started with its toolbar configurations pinned hidden (`safariBareArguments`) has every window's toolbar
    // made again through Accessibility (View › Tab Layout away and back, SafariAX) once a window Margin hosts is made:
    // before a new window is taken into Margin's group (`bareBefore`: still an ordinary window, its toolbar inside it,
    // so its full-screen toolbar window never exists), else at the poll (`bareSweep`). Each window's toolbar is then
    // checked: a full-screen one's toolbar window gone (the window server's), a window-mode one's by Accessibility, its
    // own top measured (its title bar: what's tucked under Margin's bar, `tuckHeight`). A window whose toolbar stays is
    // never tried again (a profile made since Safari started, whose identifier isn't pinned). Margin's own reads of
    // Safari's toolbar (the chrome watcher's, a reveal's wait) skip a bare window; its page draws no band above a
    // stacked Safari pane once Safari's windows are bare (`onBare`).
    private var bareSafari: Set<pid_t> = []
    private var bareTried: Set<Int> = []
    private(set) var bareWindows: Set<Int> = []
    private var bareKept: Set<Int> = [] // (read with their toolbar after a rebuild)
    private var bareTops: [Int: CGFloat] = [:]
    private var bareMeasured: [Int: Double] = [:]
    private var bareRunning = false
    private var bareAt = -Double.infinity
    // Safaris whose arguments were read for the pin (one a Margin before this one started), and those whose toolbars
    // couldn't be made again (Accessibility refused, the menu not found): their windows keep a toolbar.
    private var bareChecked: Set<pid_t> = []
    private var bareRefused: Set<pid_t> = []
    var onBare: ((Bool) -> Void)?
    private var bareSaid = false
    // The identifiers the pinned Safaris have pinned (their arguments), the last check of their saved settings
    // (`bareRepair`), one under way, one more asked while it was (true: the one after it's gone), whether a pinned Safari
    // ran at the last look (one more check after it's gone), and the timer that looks while one runs.
    private var bareIds: Set<String> = []
    private var bareRepairAt = -Double.infinity
    private var bareRepairing = false
    private var bareRepairAgain: Bool?
    private var bareRan = false
    private var bareTicker: Timer?

    private func isBare(_ host: Host) -> Bool { bareWindows.contains(host.window) }
    private func bareDue(_ host: Host) -> Bool {
        bareSafari.contains(host.pid) && isSafari(host) && !host.gone && !bareTried.contains(host.window)
    }

    // Its own full-screen toolbar window (the 52-pt one; a bare window's title strip, 32 pt and clear, isn't one), at
    // rest or out, in any Space: its number, nil: none.
    private func fullScreenToolbar(pid: pid_t, window: Int) -> Int? {
        guard let f = sys.bounds(window: window), let list = sys.serverWindows(pid: pid) else { return nil }
        let others = Set(hosts.values.map(\.window))
        return list.first { w in
            w.number != window && !others.contains(w.number) && w.layer == 0 && w.bounds.height > 40 && w.bounds.height <= WindowKinds.stripMaxHeight
                && WindowKinds.toolbarOf(w.bounds, window: f)
        }?.number
    }

    // Before a Safari window is taken into Margin's group: every window's toolbar made again, so this one has none when
    // it goes full screen.
    // Whether they were made again.
    @discardableResult private func bareBefore(_ host: Host) async -> Bool {
        guard bareDue(host) else { return false }
        return await bareRebuild(host.pid, why: "\(host.id) before it's taken in")
    }

    // At the poll: a window of a pinned Safari's shown since the last rebuild made again (at most once every
    // `bareEvery`, never while an operation is under way); a bare window-mode one's top measured once it can be read.
    private func bareSweep() {
        // (A Safari a Margin before this one started pinned, still running: known by its arguments, read once.)
        for h in hosts.values where isSafari(h) && !bareSafari.contains(h.pid) && !bareChecked.contains(h.pid) {
            bareChecked.insert(h.pid)
            if let list = sys.processArguments(pid: h.pid), list.contains(where: { $0.hasPrefix("-" + SafariBare.configurationPrefix) }) {
                bareSafari.insert(h.pid)
                bareRan = true
                bareIds.formUnion(SafariBare.pinnedIdentifiers(arguments: list))
                Diagnostics.note("host: Safari (pid \(h.pid)) started with its toolbars pinned hidden by a Margin before this one")
            }
        }
        let runs = bareTick()
        guard runs, !quitting else { return sayBare() }
        let windows = Set(hosts.values.map(\.window))
        bareTried.formIntersection(windows)
        bareWindows.formIntersection(windows)
        bareKept.formIntersection(windows)
        bareTops = bareTops.filter { windows.contains($0.key) }
        sayBare()
        guard !bareRunning, !busy else { return }
        if sys.now() - bareAt >= options.bareEvery, let due = hosts.values.first(where: { bareDue($0) && $0.phase == .shown }) {
            let pid = due.pid, id = due.id
            Task { await self.bareRebuild(pid, why: "\(id) shown with its toolbar") }
            return
        }
        // (A window-mode window made again while it couldn't be read (parked, on another Space): read once it's shown.)
        for h in visibleHosts where bareSafari.contains(h.pid) && isSafari(h) && h.direct == nil && bareTried.contains(h.window)
            && !bareWindows.contains(h.window) && sys.now() - (bareMeasured[h.window] ?? -.infinity) >= options.bareEvery {
            bareMeasured[h.window] = sys.now()
            let window = h.window
            Task {
                guard let top = await self.sys.safariTop(pid: h.pid, window: window), !top.toolbar, let host = self.hosts[h.id], host.window == window else { return }
                self.bareMeasuredTop(host, top.top)
            }
        }
    }

    // Every window's toolbar of that Safari made again, then each hosted window's checked.
    @discardableResult private func bareRebuild(_ pid: pid_t, why: String) async -> Bool {
        guard bareSafari.contains(pid), !bareRunning, !quitting else { return false }
        bareRunning = true
        defer { bareRunning = false; bareAt = sys.now() }
        let t0 = sys.now()
        let list = hosts.values.filter { $0.pid == pid && isSafari($0) && !$0.gone }
        // (Its windows known to keep their toolbar (made again before, still there: a profile not pinned) never waited
        // for: each rebuild waited out the whole `bareWait` for them, under a show's freeze.)
        let keeps = Set(list.map(\.window)).intersection(bareKept)
        let r = await sys.rebuildSafariToolbars(pid: pid)
        for h in list { bareTried.insert(h.window) }
        guard r.done else {
            Diagnostics.warn("host: Safari's toolbars (\(why)) not made again: \(r.said): its windows keep their toolbar")
            bareRefused.insert(pid)
            sayBare()
            return true
        }
        let tiles = list.filter { ($0.direct != nil || $0.mode == .fullScreen) && !keeps.contains($0.window) }
        _ = await wait(options.bareWait, every: options.lookEvery) {
            tiles.allSatisfy { self.fullScreenToolbar(pid: pid, window: $0.window) == nil }
        }
        var bare: [String] = [], kept: [String] = []
        for h in list where hosts[h.id] === h {
            if h.direct != nil || h.mode == .fullScreen {
                if fullScreenToolbar(pid: pid, window: h.window) == nil {
                    bareWindows.insert(h.window); bareKept.remove(h.window); bare.append(h.id.description)
                } else {
                    bareWindows.remove(h.window); bareKept.insert(h.window); kept.append(h.id.description)
                }
                continue
            }
            // (A window-mode window: by Accessibility, when it reads; else once it's shown, `bareSweep`.)
            guard let top = await sys.safariTop(pid: pid, window: h.window), hosts[h.id] === h else { continue }
            if top.toolbar {
                bareWindows.remove(h.window); bareKept.insert(h.window); kept.append(h.id.description)
            } else {
                bareKept.remove(h.window); bare.append(h.id.description); bareMeasuredTop(h, top.top)
            }
        }
        Diagnostics.note("host: Safari's toolbars made again (\(why)) in \(ms(since: t0)) ms: \(r.said); no toolbar: \(bare.isEmpty ? "none read" : bare.joined(separator: ", "))")
        if !kept.isEmpty { Diagnostics.warn("host: Safari's toolbar still there after it was made again: \(kept.joined(separator: ", ")) (its configuration not pinned: a profile made since Safari started?): kept as it is") }
        sayBare()
        return true
    }

    // The pinned Safaris' saved settings looked at (the poll's, and `bareTimer`'s while one runs, whether anything's
    // hosted or not): checked every `bareRepairEvery` while one runs, and at once, whenever the last check was, once the
    // last is gone. Whether one still runs.
    @discardableResult func bareTick() -> Bool {
        let was = !bareSafari.isEmpty
        bareSafari = bareSafari.filter { sys.processRuns(pid: $0) }
        let runs = !bareSafari.isEmpty
        if !quitting {
            if !runs, was || bareRan { bareRepair(after: true) }
            else if runs, sys.now() - bareRepairAt >= options.bareRepairEvery { bareRepair(after: false) }
        }
        bareRan = runs
        keepBareTimer()
        return runs
    }
    // A pinned Safari's exit heard (`appQuit`): its saved settings checked at once, the last one gone.
    private func bareGone(_ pid: pid_t) {
        guard bareSafari.remove(pid) != nil, bareSafari.isEmpty else { return }
        bareRan = false
        if !quitting { bareRepair(after: true) }
        keepBareTimer()
    }
    private func keepBareTimer() {
        let want = !bareSafari.isEmpty && !quitting
        if want, bareTicker == nil, let every = options.bareTimer {
            let t = Timer(timeInterval: every, repeats: true) { [weak self] _ in MainActor.assumeIsolated { _ = self?.bareTick() } }
            t.tolerance = every / 4
            RunLoop.main.add(t, forMode: .common)
            bareTicker = t
        } else if !want, let t = bareTicker {
            t.invalidate()
            bareTicker = nil
        }
    }

    // The pinned configurations Safari saved hidden into the person's own settings put back (SafariBare `repair`), off
    // the engine's queue: said when any was. `after`: the check once its Safari's gone. One asked while one's under way
    // runs as soon as that one ends (the one after it's gone never dropped).
    private func bareRepair(after: Bool) {
        guard !bareIds.isEmpty else { return }
        guard !bareRepairing else { bareRepairAgain = (bareRepairAgain ?? false) || after; return }
        bareRepairing = true
        bareRepairAt = sys.now()
        let ids = bareIds.sorted(), repair = options.safariBareRepair
        Task.detached {
            let put = repair(ids, after)
            await self.bareRepaired(put, after: after)
        }
    }
    private func bareRepaired(_ put: [String], after: Bool) {
        bareRepairing = false
        if !put.isEmpty {
            Diagnostics.note("host: Safari saved its toolbar hidden into its own settings\(after ? " (as it quit)" : ""): put back as the person had it: \(put.joined(separator: ", "))")
        }
        if let again = bareRepairAgain {
            bareRepairAgain = nil
            bareRepair(after: again)
        }
    }

    // A window-mode window found bare, its own top measured: what's tucked under Margin's bar from now; placed again if
    // shown (its toolbar's height no longer above its page).
    private func bareMeasuredTop(_ host: Host, _ top: CGFloat) {
        let was = tuckHeight(host)
        bareWindows.insert(host.window)
        if top > 0, top < options.toolbarRoom { bareTops[host.window] = top }
        sayBare()
        guard tucksToolbar(host), abs(tuckHeight(host) - was) > 0.5, host.phase == .shown, host.mode == .window else { return }
        let id = host.id
        Diagnostics.note("host: \(id): no toolbar any more, its own top \(Int(top)) pt: placed again under Margin's bar")
        Task { await self.serial { if let h = self.hosts[id], h.phase == .shown { await self.placeWindow(h) } } }
    }

    // What a window-mode Safari window lies with under Margin's bar: its title bar and toolbar (`toolbarRoom`), or its
    // title bar alone once it's bare.
    private func tuckHeight(_ host: Host) -> CGFloat {
        guard isBare(host) else { return options.toolbarRoom }
        return bareTops[host.window] ?? bareTops.values.max() ?? options.toolbarRoom
    }

    // Told to the page once it changes: Safari's windows are bare. Said as soon as a pinned Safari runs, before any of
    // its windows is laid out (its page's split drawn with no band from the first: a band dropped once a split was laid
    // out moved its panes after their windows were placed, the real Mac 2026-12-20 00:29); taken back if its toolbars
    // couldn't be made again.
    private func sayBare() {
        let on = bareSafari.contains { sys.processRuns(pid: $0) && !bareRefused.contains($0) }
        guard on != bareSaid else { return }
        bareSaid = on
        Diagnostics.note("host: Safari's windows \(on ? "have no toolbar: no band drawn above a stacked Safari pane" : "have their toolbar: a band above a stacked Safari pane")")
        onBare?(on)
    }

    // ---- Safari's own chrome (margin-core host/chrome.rs: the rules; SafariChrome.swift: the reads) ----
    // Each visible Safari window's keys kept out of its address field, and Margin's covers over what Safari draws over
    // it (the toolbar a sheet brings down, a page dialog, the find banner), told to its page (`onChrome`: the host and
    // its covers' JSON, nil: none). Looked at when its app says something of its chrome (the watch: at once), and at the
    // poll while a toolbar of one is out or a cover is up (a sheet's own notification can come seconds late). One look at a time; one asked meanwhile runs once it's done.
    var onChrome: ((HostID, String?) -> Void)?
    private var chromeSent: [HostID: String] = [:]
    private var chromeTries: [HostID: Int] = [:]
    // Since when each one's keys have been read out of its address field on end (chrome.rs `Facts::out_for`): its tries
    // start again only once that's `FOCUS_TRY_HOLD`, so keys going back and forth run them out.
    private var chromeOutAt: [HostID: Double] = [:]
    private var chromeWatched: Set<pid_t> = []
    private var chromeWatchSaid: [pid_t: Bool] = [:]
    private var chromeLooking = false
    private var chromeAgain = false
    var chromeBusy: Bool { chromeLooking } // (a look under way: the tests wait for it)
    private var chromeLookAt = -Double.infinity
    // (When Margin's page last moved under a live follow (a frame asked, its start or end): the poll's chrome look slows
    // just after, `pollNow`.)
    private var liveMovedAt = -Double.infinity
    private var chromeSlowSaid = false

    // (A window-mode one too while its print or save key's run or sheet is its (decisions/2026-12-18-route27-panes.md):
    // its sheet's backdrop and its window put back after it are the look's, as a full-screen one's.)
    private var chromeHosts: [Host] {
        visibleHosts.filter { $0.safariWindow != nil && $0.phase == .shown && ($0.mode == .fullScreen || sheetKeys[$0.id] != nil || movedForSheet.contains($0.id)) }
    }

    // The watch kept on every Safari a window of which is visible, let go of the others (each poll: a set's compare).
    private func keepChromeWatch() {
        let pids = Set(chromeHosts.map(\.pid))
        for pid in pids where !chromeWatched.contains(pid) {
            let watched = sys.watchChrome(pid: pid, { [weak self] in self?.heardChrome() })
            if watched { chromeWatched.insert(pid) }
            if chromeWatchSaid[pid] != watched {
                chromeWatchSaid[pid] = watched
                Diagnostics.note("host: Safari (pid \(pid)): its own chrome \(watched ? "watched (its focus, windows and sheets)" : "not watched (Accessibility refused): the poll alone looks")")
            }
        }
        for pid in chromeWatched where !pids.contains(pid) {
            sys.unwatchChrome(pid: pid)
            chromeWatched.remove(pid)
            chromeWatchSaid[pid] = nil
            Diagnostics.note("host: Safari (pid \(pid)): its own chrome no longer watched (none of its windows shown)")
        }
    }

    // A cover up, or a toolbar of a visible Safari window out (the window server's read, as `toolbarsRest`'s: the observed
    // model is the log's, never read to decide; one list per visible Safari window, at the poll).
    private func chromeWanted() -> Bool {
        !chromeSent.isEmpty || chromeHosts.contains { toolbarOut($0) != nil }
    }

    // Safari said something of its chrome: a look now, and again at each tick of the toolbar watch for `chromeFollow` after
    // (its reads right as it presents a dialog miss it, the leave-page question's every time on the real screen,
    // 2026-11-29, and it says nothing more until the dialog's gone: the one after that sees it).
    private var chromeFollowUntil = -Double.infinity
    static let chromeFollow = 1.0
    private func heardChrome() {
        chromeFollowUntil = sys.now() + Self.chromeFollow
        lookAtChrome()
    }

    // `early`: the window server's word first (the toolbar watch's, the poll's); Safari's own events' looks read it at once.
    func lookAtChrome(early: Bool = false) {
        guard !quitting else { return }
        if early { chromeEarly() }
        if chromeLooking {
            chromeAgain = true
            // (Said once a look's been under way this long: what holds it up shows in the log.)
            if sys.now() - chromeLookAt > 5, !chromeSlowSaid {
                chromeSlowSaid = true
                Diagnostics.warn("host: a look at Safari's own chrome under way for \(Int(sys.now() - chromeLookAt)) s: the next waits for it")
            }
            return
        }
        chromeLooking = true
        chromeLookAt = sys.now()
        chromeSlowSaid = false
        Task {
            repeat {
                chromeAgain = false
                await chromeLookNow()
            } while chromeAgain && !quitting
            chromeLooking = false
        }
    }

    private func chromeLookNow() async {
        let list = chromeHosts
        var reads: [HostChromeRead?] = []
        for h in list {
            var read = await sys.chromeRead(pid: h.pid, window: h.window)
            // (A dialog just seen is kept through a read that misses it within `dialogSettle` of first seeing it: Safari's
            // reads right as it presents one disagree (the real screen, 2026-11-29: the leave-page question in one of three
            // reads 7 ms apart, then in every one). One that's gone is missed by a read after that: its own destroyed
            // event looks again.)
            if let d = read?.dialog {
                dialogSeen[h.id] = (d, dialogSeen[h.id]?.at ?? sys.now())
            } else if let held = dialogSeen[h.id] {
                if read != nil, sys.now() - held.at < Self.dialogSettle { read?.dialog = held.dialog } else { dialogSeen[h.id] = nil }
            }
            if let read { chromeLast[h.id] = read }
            reads.append(read)
        }
        // (The window server read after them: Accessibility's reads can take seconds while Safari's busy.)
        let facts = list.indices.map { chromeFacts(list[$0], read: reads[$0]) }
        for h in chromeApply(list, facts, act: true) {
            // (The page given the keys makes its window its app's key one: the one that was key before given them back
            // without a raise, so a pane behind keeps its place and the person's keys stay where they were. Its app's own
            // focus event looks again: nothing asked here, or the tries would run out before Safari moved them.)
            let before = await sys.focusedWindow(pid: h.pid)
            let taken = await sys.focusPage(pid: h.pid, window: h.window)
            if let before, before != h.window { _ = sys.focusWithoutRaise(pid: h.pid, window: before) }
            Diagnostics.note("host: \(h.id): its keys in Safari's address field (its toolbar down over the page): its page \(taken ? "given them" : "not given them (Accessibility refused)") (try \(chromeTries[h.id] ?? 0))")
        }
        for id in chromeSent.keys where !list.contains(where: { $0.id == id }) {
            chromeSent[id] = nil
            onChrome?(id, nil)
        }
        for id in chromeTries.keys where !list.contains(where: { $0.id == id }) { chromeTries[id] = nil }
        for id in chromeOutAt.keys where !list.contains(where: { $0.id == id }) { chromeOutAt[id] = nil }
        for id in chromeLast.keys where !list.contains(where: { $0.id == id }) { chromeLast[id] = nil }
        for id in dialogSeen.keys where !list.contains(where: { $0.id == id }) { dialogSeen[id] = nil }
        // (A host no longer shown in full screen: its print or save key's hold let go (its layout placed it since); never
        // while its run is under way.)
        for id in sheetKeys.keys where sheetKeys[id] == "up" && !list.contains(where: { $0.id == id }) { sheetKeys[id] = nil; sheetBefore[id] = nil }
        for id in movedForSheet where !list.contains(where: { $0.id == id }) && !puttingBack.contains(id) && sheetKeys[id] == nil { movedForSheet.remove(id) }
    }

    // What the window server says alone, at once, never waiting on a look under way: a toolbar coming down is covered by
    // Margin's bar now (a sheet's: Accessibility can't answer then, Safari busy drawing a print preview, a look reading
    // it waits seconds; the real screen, 2026-11-29 19:51: Safari's toolbar shown 0.5 s before the look's bar), and its
    // window raised above Margin's (a sheet's) lifts Margin's; its dialog and find bar as last read. Never over a window
    // whose keys were last read in its address field and isn't raised (its page is the look's to give them: a cover there
    // would hide what's typed); nothing else decided here.
    private var chromeLast: [HostID: HostChromeRead] = [:]
    private var dialogSeen: [HostID: (dialog: HostChromeDialog, at: Double)] = [:]
    static let dialogSettle = 0.3
    private func chromeEarly() {
        var held: [Host] = [], facts: [[String: Any]] = []
        for h in chromeHosts where toolbarOut(h) != nil {
            let raised = windowLayer(h) > 0, last = chromeLast[h.id]
            if !raised, last?.focus == "address" { continue }
            held.append(h)
            facts.append(chromeFacts(h, read: HostChromeRead(focus: raised ? "other" : "unread", sheet: raised, dialog: last?.dialog, find: last?.find)))
        }
        if !held.isEmpty { chromeApply(held, facts, act: false) }
    }

    private func windowLayer(_ h: Host) -> Int { sys.serverWindows(pid: h.pid)?.first { $0.number == h.window }?.layer ?? 0 }

    // One visible Safari window's facts for the core (chrome.rs `Facts`): Accessibility's read and the window server's now.
    private func chromeFacts(_ h: Host, read: HostChromeRead?) -> [String: Any] {
        let out = toolbarOut(h)
        var dialog: Any = NSNull()
        if let d = read?.dialog {
            // (The leave-page question is a window of its own, at the modal panels' level (8): covered with Margin's
            // window lifted above it; one higher never.)
            // (Its own window's number by Accessibility isn't always the one the window server lists on screen (the real
            // screen, 2026-11-29: 62002 by Accessibility, 62003 listed): unread, it's taken at that level, as it always is.)
            let modal = Int(CGWindowLevelForKey(.modalPanelWindow))
            let layer = d.window.map { n in sys.serverWindows(pid: h.pid)?.first { $0.number == n }?.layer ?? modal }
            let rect: Any = d.rect.map { [Double($0.minX), Double($0.minY), Double($0.width), Double($0.height)] } ?? NSNull()
            dialog = ["kind": d.kind, "from": d.from, "message": d.message, "value": d.value ?? NSNull(), "buttons": d.buttons,
                      "rect": rect, "coverable": (layer ?? 0) <= modal, "raised": (layer ?? 0) > 0] as [String: Any]
        }
        let find: Any = read?.find.map { ["value": $0.value, "matches": $0.matches, "height": $0.height] as [String: Any] } ?? NSNull()
        let around = windowsAround(h)
        return ["safari": true, "visible": true, "toolbarOut": out != nil, "toolbarHeight": out?.height ?? 0, "windowRaised": windowLayer(h) > 0,
                "sheet": read?.sheet ?? false, "focus": read?.focus ?? "unread", "dialog": dialog, "find": find,
                "focusTries": chromeTries[h.id] ?? 0, "outFor": chromeOutAt[h.id].map { sys.now() - $0 as Any } ?? NSNull(), "window": around.window ?? NSNull(), "others": around.others, "sheetKey": sheetKeys[h.id] ?? "none",
                "movedForSheet": movedForSheet.contains(h.id)]
    }

    // Its own window's box and its app's other windows on screen, at any layer (the window server's read: a sheet stays at
    // its window's own layer when Safari doesn't raise it, the real screen 2026-11-30 22:04; the toolbar it forces down),
    // each from its box's top left (its pane, else the page area: where Margin's page draws its covers), Margin's hosted
    // windows left out: the core finds the sheet's box among them (chrome.rs `sheet_rect`: the one hanging from its
    // window's top). Accessibility can't say while Safari draws a print preview.
    private func windowsAround(_ h: Host) -> (window: [Double]?, others: [[Double]]) {
        guard let list = sys.serverWindows(pid: h.pid) else { return (nil, []) }
        let hosted = Set(hosts.values.map(\.window)).union(sheetKeys[h.id] != nil ? sheetBefore[h.id] ?? [] : []), box = pageOf(h)
        func rel(_ b: CGRect) -> [Double] { [Double(b.minX - box.minX), Double(b.minY - box.minY), Double(b.width), Double(b.height)] }
        let window = list.first { $0.number == h.window }.map { rel($0.bounds) }
        return (window, list.filter { $0.number != h.window && !hosted.contains($0.number) && $0.onScreen }.map { rel($0.bounds) })
    }

    // Its sheet's box now, on the screen (top left), nil: not read (the core's: its answer's `sheet`, chrome.rs
    // `sheet_rect`, from its box's top left; said with or without a backdrop).
    private func sheetHole(_ h: Host) -> CGRect? {
        let last = chromeLast[h.id]
        let facts = chromeFacts(h, read: HostChromeRead(focus: "other", sheet: true, dialog: last?.dialog, find: last?.find))
        let answer = (core.call(["type": "chrome", "facts": [facts]])["chrome"] as? [[String: Any]])?.first
        guard let r = answer?["sheet"] as? [NSNumber], r.count == 4 else { return nil }
        let box = pageOf(h)
        return CGRect(x: box.minX + CGFloat(truncating: r[0]), y: box.minY + CGFloat(truncating: r[1]), width: CGFloat(truncating: r[2]), height: CGFloat(truncating: r[3]))
    }

    // The core's answers carried out: each window's covers told when they change; the windows whose page is to be given
    // the keys returned (`act`: a look's fresh read only; the look gives them).
    @discardableResult private func chromeApply(_ list: [Host], _ facts: [[String: Any]], act: Bool) -> [Host] {
        let answers = core.call(["type": "chrome", "facts": facts])["chrome"] as? [[String: Any]] ?? []
        var focus: [Host] = []
        for (i, h) in list.enumerated() {
            let answer = i < answers.count ? answers[i] : [:]
            let keys = facts[i]["focus"] as? String
            // (The count the core's (chrome.rs `tries_reset`): started again only once its keys have been read out of its
            // address field for a while on end, never by a read of its page between two of the field's: two panes of a
            // split once took the keys from each other at ~30 Hz for 48 s, each read of a page starting the count again.)
            if act {
                if (answer["triesReset"] as? Bool) == true { chromeTries[h.id] = nil }
                if (answer["focusPage"] as? Bool) == true {
                    chromeTries[h.id, default: 0] += 1
                    focus.append(h)
                }
                if keys == "address" || keys == "elsewhere" { chromeOutAt[h.id] = nil } else if chromeOutAt[h.id] == nil { chromeOutAt[h.id] = sys.now() }
            }
            // (Its print or save key's sheet gone: the run's hold let go; its window, moved for it, put back by the
            // engine's own placing, under the backdrop: the core's, chrome.rs `sheet_over`, `put_back`.)
            if (answer["sheetOver"] as? Bool) == true, sheetKeys[h.id] == "up" {
                sheetKeys[h.id] = nil
                sheetBefore[h.id] = nil
                Diagnostics.note("host: \(h.id): its print or save sheet gone")
            }
            // (Never while its key's run is under way: its sheet not come yet is no sheet gone.)
            if (answer["putBack"] as? Bool) == true, sheetKeys[h.id] != "awaited" { putBackAfterSheet(h) }
            var covers: [String: Any] = [:]
            if let bar = answer["bar"] as? NSNumber { covers["bar"] = bar }
            if let d = answer["dialog"] as? [String: Any] { covers["dialog"] = d }
            if let f = answer["find"] as? [String: Any] { covers["find"] = f }
            if let b = answer["backdrop"] as? [String: Any] { covers["backdrop"] = b }
            if let r = answer["sheet"] as? [NSNumber], r.count == 4 { covers["sheet"] = r }
            if (answer["lift"] as? Bool) == true, !covers.isEmpty { covers["lift"] = true }
            let json = covers.isEmpty ? nil : (try? JSONSerialization.data(withJSONObject: covers, options: [.sortedKeys])).flatMap { String(data: $0, encoding: .utf8) }
            if chromeSent[h.id] != json {
                let hole = (covers["backdrop"] as? [String: Any]).map { _ in "backdrop with its sheet's hole" }
                let clear = covers["sheet"] != nil && covers["backdrop"] == nil ? "its sheet's box kept clear of its lines" : nil
                let kinds = [hole, clear, covers["bar"] != nil ? "its toolbar's bar" : nil, (covers["dialog"] as? [String: Any]).map { "a \($0["kind"] ?? "?") card" }, covers["find"] != nil ? "a find bar" : nil].compactMap { $0 }
                Diagnostics.note("host: \(h.id): Safari's own chrome \(kinds.isEmpty ? "gone: no covers" : "covered by Margin's \(kinds.joined(separator: ", "))")\(covers["lift"] != nil ? ", Margin's window lifted over it" : "")")
                chromeSent[h.id] = json
                onChrome?(h.id, json)
            }
        }
        return focus
    }

    // One of Margin's covers acted on (the page's word): Safari's own control under it. True: taken.
    func chromeAct(_ id: HostID, _ action: HostChromeAction) async -> Bool {
        guard let h = hosts[id], h.safariWindow != nil else { return false }
        let taken = await sys.chromeAct(pid: h.pid, window: h.window, action)
        Diagnostics.note("host: \(id): Margin's cover acted on Safari's own \(action): \(taken ? "taken" : "not taken")")
        lookAtChrome()
        return taken
    }

    // ---- a hosted Safari window's print or save key (margin-core host/sheet.rs: the run; Shortcuts.swift: the guard) ----
    // ⌘P or ⌘S, swallowed by Margin's guard while a hosted Safari window is in front (Tirth, 2026-11-30: Safari's
    // toolbar never shown for its panel, nor a bar of Margin's; in a split, the panel centred on its pane). The screen
    // frozen, the key passed on to Safari exactly as pressed (a page that takes it still gets it), its sheet waited for
    // on the window server's word, then Margin's backdrop and its window lifted, the screen released once its page says
    // the backdrop's drawn. No sheet by the cap: the screen released. A window-mode window off its pane's middle (a
    // split's cut pane) is centred on it first, by Accessibility (no tile needed: decisions/2026-12-18-route27-panes.md),
    // kept there while its sheet is up and put back by the engine's own placing after (`putBackAfterSheet`); a tile is
    // left where its group put it (never wider than its pane on this route). Safari prints and saves: Margin replaces
    // nothing of its panel.
    private var sheetKeys: [HostID: String] = [:] // chrome.rs `SheetKey`: "awaited" while its run waits, "up" once seen
    private var movedForSheet: Set<HostID> = []
    private var puttingBack: Set<HostID> = []
    private var backdropDrawn: Set<HostID> = [] // its page said its backdrop's drawn since its key was passed

    // A key the guard took passed on to its app as pressed (its own combination: the hot key matches it exactly). True:
    // posted.
    func passKey(pid: pid_t, _ key: AppKey) -> Bool {
        sys.passKey(pid: pid, keyCode: UInt16(truncatingIfNeeded: key.combo.keyCode), flags: key.combo.eventFlags)
    }

    // Its page drew Margin's backdrop (behaviors/chrome.ts, through the session): the run's freeze may end.
    func chromeDrawn(_ id: HostID) { backdropDrawn.insert(id) }

    // What was done, for the log.
    func sheetKey(_ id: HostID, pid: pid_t, _ key: AppKey) async -> String {
        guard let h = hosts[id], h.pid == pid,
              chromeHosts.contains(where: { $0 === h }) || h.safariWindow != nil && h.phase == .shown && h.mode == .window && isVisible(id) else {
            return passKey(pid: pid, key) ? "passed on (not a Safari window shown in full screen: nothing covered)" : "not passed on (refused)"
        }
        // (Its run under way: a press heard again meanwhile is left, never passed twice. Its sheet up already: Safari's
        // own (a sheet takes no second one), passed on as it is.)
        if sheetKeys[id] == "awaited" { return "its run under way: left" }
        if sheetKeys[id] == "up" { return passKey(pid: pid, key) ? "its sheet up already: passed on" : "not passed on (refused)" }
        sheetKeys[id] = "awaited"
        return await serial(what: "sheetKey") { await self.runSheetKey(id, pid: pid, key) }
    }

    private func runSheetKey(_ id: HostID, pid: pid_t, _ key: AppKey) async -> String {
        let t0 = sys.now()
        guard let h = hosts[id], isVisible(id), h.phase == .shown else {
            sheetKeys[id] = nil
            return passKey(pid: pid, key) ? "passed on (no longer shown: nothing covered)" : "not passed on (refused)"
        }
        // (A window-mode window moved sideways for its sheet, by Accessibility: its frame given; a tile's never.)
        let windowMode = h.mode == .window && h.direct == nil
        let begun = core.sheetKeyBegin(pane: pageOf(h), window: windowMode ? sys.bounds(window: h.window) : nil, tolerance: Double(options.tolerance), every: options.every)
        // (Its toolbar out before the key (its address field's) is no sheet's sign. A window-mode window's sheet forces no
        // toolbar down, nor does one of a Safari with no toolbar (SafariBare), whose tile Safari doesn't raise: its box
        // listed, hanging from its top, is its sign (the real Mac, 2026-12-20 16:58:05: Print's panel up 0.4 s after the
        // key in a split's pane, "no sheet within 1000 ms"). Only windows new since the key are looked at.)
        let outBefore = toolbarOut(h) != nil
        func seen() -> Bool { windowLayer(h) > 0 || !outBefore && toolbarOut(h) != nil || sheetHole(h) != nil }
        var a: [String: Any] = [:], frozen = false, said: [String] = []
        while true {
            a["now"] = sys.now()
            if a["passed"] as? Bool == true { a["sheet"] = seen() }
            if a["sheet"] as? Bool == true {
                let hole = sheetHole(h)
                a["hole"] = hole != nil
                // (Past the page area (Margin's sidebar, its edge): how far its window slides, the core's `sheet_shift`; a
                // window-mode window only. Asked once, before it's slid.)
                if let hole, a["shifted"] == nil, windowMode {
                    let area = placement.page
                    a["shift"] = core.call(["type": "sheetShift", "hole": [hole.minX, hole.minY, hole.width, hole.height].map(Double.init),
                                            "area": [area.minX, area.minY, area.width, area.height].map(Double.init), "tolerance": Double(options.tolerance)])["dx"] ?? NSNull()
                }
            }
            if a["covered"] as? Bool == true { a["drawn"] = backdropDrawn.contains(id) }
            let step = core.sheetKeyNext(begun.run, a)
            switch step["step"] as? String {
            case "freeze":
                frozen = holdFreeze()
                a["frozen"] = frozen
            case "move":
                let x = (step["x"] as? NSNumber)?.doubleValue ?? 0
                let moved = await moveForSheet(h, x: CGFloat(x))
                if moved { movedForSheet.insert(id) }
                a["moved"] = moved
                said.append(moved ? "its window centred on its pane (x \(Int(x)))" : "its window not moved (Accessibility's frame didn't take)")
            case "shift":
                let dx = (step["dx"] as? NSNumber)?.doubleValue ?? 0
                let x = (sys.bounds(window: h.window)?.minX ?? 0) + CGFloat(dx)
                let slid = await moveForSheet(h, x: x)
                if slid { movedForSheet.insert(id) }
                a["shifted"] = slid
                a["shift"] = NSNull()
                said.append(slid ? "its window slid \(Int(dx)) pt so its sheet stays inside the page area" : "its window not slid (Accessibility's frame didn't take)")
            case "passKey":
                backdropDrawn.remove(id)
                sheetBefore[id] = Set((sys.serverWindows(pid: pid) ?? []).filter(\.onScreen).map(\.number))
                let passed = passKey(pid: pid, key)
                a["passed"] = passed
                said.append(passed ? "the key passed on" : "the key not passed on (refused)")
            case "wait":
                let until = (step["until"] as? NSNumber)?.doubleValue ?? sys.now()
                let every = (step["every"] as? NSNumber)?.doubleValue ?? options.every
                await sys.sleep(max(0, min(every, until - sys.now())))
            case "cover":
                sheetKeys[id] = "up"
                said.append("its sheet seen after \(ms(since: t0)) ms")
                // (Told now from the window server's word alone, as the toolbar watch's early look tells it.)
                let last = chromeLast[h.id]
                chromeApply([h], [chromeFacts(h, read: HostChromeRead(focus: "other", sheet: true, dialog: last?.dialog, find: last?.find))], act: false)
                a["covered"] = true
            case "putBack":
                _ = await place(h)
                movedForSheet.remove(id)
                a["putBack"] = true
            case "unfreeze":
                releaseFreeze(frozen)
                a["unfrozen"] = true
            case "done":
                let sheet = step["sheet"] as? Bool ?? false
                if !sheet {
                    sheetKeys[id] = nil
                    sheetBefore[id] = nil
                    movedForSheet.remove(id)
                    said.append("no sheet within \(Int((HostCore.shared.constant("sheetWait") ?? 1) * 1000)) ms (the page took the key, or none came): nothing covered")
                } else if a["drawn"] as? Bool != true {
                    said.append("its backdrop not said drawn: the screen released at the cap")
                }
                lookAtChrome()
                return said.joined(separator: ", ") + ", \(ms(since: t0)) ms"
            default:
                // (Not an answer of the run's: nothing held.)
                releaseFreeze(frozen && a["unfrozen"] == nil)
                sheetKeys[id] = nil
                sheetBefore[id] = nil
                if movedForSheet.contains(id) { _ = await place(h); movedForSheet.remove(id) }
                return "the run's answer unread (\(step["error"] as? String ?? "?")): released"
            }
        }
    }

    // A window-mode window moved sideways for its sheet, its left edge to `x`, its size kept (Accessibility: it's on
    // Margin's Space, the current one). True: there (the window server's bounds, `settled`).
    private func moveForSheet(_ h: Host, x: CGFloat) async -> Bool {
        guard h.mode == .window, h.direct == nil, let f = sys.bounds(window: h.window) else { return false }
        let want = f.offsetBy(dx: x - f.minX, dy: 0)
        var refresh = true
        guard await setFrame(h, want, size: false, refresh: &refresh) else { return false }
        let got = await settled(h, at: want, from: f)
        return abs(got.minX - want.minX) <= options.tolerance
    }

    // Its print or save sheet gone with its window moved for it: put back where the layout says (the engine's own
    // placing, in its queue, under the freeze), the backdrop kept over it until then (chrome.rs `put_back`).
    private func putBackAfterSheet(_ h: Host) {
        guard movedForSheet.contains(h.id), !puttingBack.contains(h.id) else { return }
        puttingBack.insert(h.id)
        let id = h.id
        Task { await serial(what: "sheetPutBack") {
            let frozen = self.holdFreeze()
            let placed = self.hosts[id].flatMap { self.isVisible(id) ? $0 : nil }
            var back = false
            if let placed { back = await self.place(placed) }
            self.movedForSheet.remove(id)
            self.puttingBack.remove(id)
            // (Its backdrop taken down under the same freeze, the screen released once its page says it's drawn so (at
            // most `sheetDrawnWait`): the window put back never seen through the old hole.)
            if let placed {
                self.backdropDrawn.remove(id)
                let last = self.chromeLast[id]
                self.chromeApply([placed], [self.chromeFacts(placed, read: HostChromeRead(focus: last?.focus ?? "unread", sheet: false, dialog: last?.dialog, find: last?.find))], act: false)
                if self.chromeSent[id] == nil {
                    _ = await self.wait(HostCore.shared.constant("sheetDrawnWait") ?? 0.25) { self.backdropDrawn.contains(id) }
                }
            }
            self.releaseFreeze(frozen)
            Diagnostics.note("host: \(id): its sheet gone: its window \(placed == nil ? "not shown any more: left to its layout" : back ? "put back where its layout says" : "not put back (its placing didn't take: the reconciler's next)")")
            self.lookAtChrome()
        } }
    }

    // While a Safari window is visible and Safari is the front app (a sheet comes from what's done in it: ⌘P, ⌘S, a
    // page's print()), its own toolbar window's place read every `chromeTick` (that one window's bounds, the window
    // server's: microseconds): one that comes out or goes back looked at at once, as it slides (the poll at rest is
    // 1.5 s apart; a sheet's own Accessibility notification can come seconds late, Safari busy drawing its preview).
    // Started and stopped at the poll; its toolbar window found by a list of its app's windows at most every 2 s.
    private var chromeTimer: Timer?
    private var toolbarWindows: [HostID: (number: Int?, at: Double)] = [:]
    private var toolbarWasOut: [HostID: Bool] = [:]
    private var toolbarWasRaised: [HostID: Bool] = [:]
    private var toolbarOthers: [HostID: Set<Int>] = [:]
    // Safari's windows on screen just before a print or save key was passed on: never its sheet while that sheet's run
    // and sheet last (the real screen, 2026-11-30 22:58: ⌘S right after Print's Cancel took the closing print panel for
    // Save's, covered with its box, then the bar for 1.3 s).
    private var sheetBefore: [HostID: Set<Int>] = [:]
    private func keepChromeTick() {
        let front = sys.frontApp()
        let want = options.chromeTick != nil && chromeHosts.contains { $0.pid == front }
        if want, chromeTimer == nil, let every = options.chromeTick {
            let t = Timer(timeInterval: every, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.chromeTicked() } }
            t.tolerance = every / 2
            RunLoop.main.add(t, forMode: .common)
            chromeTimer = t
        } else if !want, let t = chromeTimer {
            t.invalidate()
            chromeTimer = nil
            toolbarWindows = [:]
            toolbarWasOut = [:]
            toolbarWasRaised = [:]
            toolbarOthers = [:]
        }
    }
    private func chromeTicked() {
        guard !quitting else { return }
        for h in chromeHosts {
            guard let f = sys.bounds(window: h.window) else { continue }
            var known = toolbarWindows[h.id]
            if known?.number == nil, sys.now() - (known?.at ?? -.infinity) >= 2 {
                known = (toolbarWindow(h), sys.now())
                toolbarWindows[h.id] = known
            }
            guard let n = known?.number else { continue }
            guard let b = sys.bounds(window: n) else { toolbarWindows[h.id] = nil; continue }
            let out = b.maxY - f.minY > 2
            var changed = out != (toolbarWasOut[h.id] ?? false)
            toolbarWasOut[h.id] = out
            // (While it's out, its window's layer too: a sheet raises it a moment after the toolbar starts down.)
            let raised = out && windowLayer(h) > 0
            if raised != (toolbarWasRaised[h.id] ?? false) {
                toolbarWasRaised[h.id] = raised
                changed = true
            }
            // (While it's out, its app's other windows on screen too: its sheet is listed a moment after its toolbar came
            // down (the real screen, 2026-11-30 22:38: 0.5 s after), and nothing else says so then.)
            let others = out ? Set((sys.serverWindows(pid: h.pid) ?? []).filter { $0.onScreen && $0.number != h.window && $0.number != n }.map(\.number)) : []
            if others != (toolbarOthers[h.id] ?? []) {
                toolbarOthers[h.id] = others
                changed = true
            }
            if changed { lookAtChrome(early: true) }
        }
        if sys.now() < chromeFollowUntil { lookAtChrome() }
    }
    // Its own full-screen toolbar window (resting or out), nil: none found.
    private func toolbarWindow(_ host: Host) -> Int? {
        guard !isBare(host), let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return nil }
        let others = Set(hosts.values.map(\.window))
        return list.first { w in w.number != host.window && !others.contains(w.number) && w.bounds.height <= WindowKinds.stripMaxHeight && WindowKinds.toolbarOf(w.bounds, window: f) }?.number
    }

    // Its own full-screen toolbar out over its window now (the window server's read): how far and its height. A clear
    // strip (alpha 0) never is: nothing of it shows, and one read as out over a split's pane that wasn't key had its page
    // given the keys from the one that was, back and forth (the real Mac, 2026-12-19 22:56:21: "OUT over its window by
    // 32 pt … alpha 0.00").
    private func toolbarOut(_ host: Host) -> (over: Int, height: Double)? {
        guard !isBare(host), let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return nil }
        let others = Set(hosts.values.map(\.window))
        let spaces = sys.spaces(window: host.window)
        for w in list where w.number != host.window && !others.contains(w.number) && w.onScreen && w.alpha > 0 && w.bounds.height <= WindowKinds.stripMaxHeight && WindowKinds.toolbarOf(w.bounds, window: f) {
            let over = Int((w.bounds.maxY - f.minY).rounded())
            guard over > 2 else { continue }
            if let spaces, let its = sys.spaces(window: w.number), its != spaces { continue }
            return (over, Double(w.bounds.height))
        }
        return nil
    }

    // A new pane's reveal waits for its own full-screen toolbar to rest (the real screen, 2026-11-21 14:30:00.298:
    // a pane's toolbar out over its page, 628×52 at its top, for ~70–150 ms after its loader was lifted; Safari keeps it
    // down while the keys are in a new window's address field, its first blank page, until its tab is moved in). Read
    // from the window server as the toolbar trace reads it (its own strip at its window's top edge, in its window's
    // Spaces: out when its bottom is below its window's top), at most `toolbarRestWait`, only while one is out (a read
    // per host otherwise: never polled at rest). Never moved, parked or reordered (2026-11-07). Nil: none was out;
    // else what was waited for, said.
    func focusPages(_ ids: [HostID]) async -> String? {
        let list = ids.compactMap { hosts[$0] }.filter { $0.phase == .shown && $0.safariWindow != nil && isVisible($0.id) }
        guard !list.isEmpty else { return nil }
        let t0 = sys.now()
        var taken: [String] = []
        // (A window Safari made a moment ago lists its page to Accessibility only once its page is there: tried again every
        // `pageFocusEvery` for `pageFocusWait` at most, under its loader.)
        for h in list {
            var ok = await sys.focusPage(pid: h.pid, window: h.window)
            let t1 = sys.now()
            while !ok, sys.now() - t1 < options.pageFocusWait {
                await sys.sleep(options.pageFocusEvery)
                ok = await sys.focusPage(pid: h.pid, window: h.window)
            }
            taken.append("\(h.id) \(ok ? "taken" : "not taken") after \(ms(since: t1)) ms")
        }
        // (Each focus made its window key: the layout's order and keys as they should be again, the focused one last.)
        if core.layoutCount > 1 { await frontVisible() } else if let s = shown.flatMap({ hosts[$0] }) { _ = await front(s) }
        let line = "host: new windows' pages given their keys (\(taken.joined(separator: ", "))), the keys back to \(shown.map(\.description) ?? "none") in \(ms(since: t0)) ms"
        Diagnostics.note(line)
        return line
    }

    func toolbarsRest(_ ids: [HostID]) async -> String? {
        let list = ids.compactMap { hosts[$0] }.filter { $0.phase == .shown && $0.mode == .fullScreen && isVisible($0.id) }
        guard !list.isEmpty else { return nil }
        let t0 = sys.now()
        func out() -> [(host: Host, over: Int)] { list.compactMap { h in toolbarOver(h).map { (h, $0) } } }
        let first = out()
        guard !first.isEmpty else { return nil }
        let rested = await wait(options.toolbarRestWait, every: options.toolbarEvery) { out().isEmpty }
        let line = "host: \(first.map { "\($0.host.id): its full-screen toolbar out over its page by \($0.over) pt" }.joined(separator: "; ")) at its reveal: \(rested ? "resting" : "still out (revealed anyway)") after \(ms(since: t0)) ms"
        Diagnostics.note(line)
        return line
    }

    // How far its own full-screen toolbar window is out over its window's top now (pt), nil: resting (or none; a clear
    // strip, alpha 0, as `toolbarOut`).
    private func toolbarOver(_ host: Host) -> Int? {
        guard !isBare(host), let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return nil }
        let others = Set(hosts.values.map(\.window))
        let spaces = sys.spaces(window: host.window)
        for w in list where w.number != host.window && !others.contains(w.number) && w.onScreen && w.alpha > 0 && w.bounds.height <= WindowKinds.stripMaxHeight && WindowKinds.toolbarOf(w.bounds, window: f) {
            let over = Int((w.bounds.maxY - f.minY).rounded())
            guard over > 2 else { continue }
            if let spaces, let its = sys.spaces(window: w.number), its != spaces { continue }
            return over
        }
        return nil
    }

    // Fully hidden toolbars (resting just above the window) and correctly aligned ones are both normal.
    static func clippedToolbar(_ b: CGRect, window f: CGRect) -> Bool {
        b.minY < f.minY - 2 && b.maxY > f.minY + 2 && abs(b.minX - f.minX) <= 2 && abs(b.width - f.width) <= 2
    }

    static func toolbarState(_ b: CGRect, alpha: Double, layer: Int, onScreen: Bool?, window f: CGRect) -> String {
        let over = Int((b.maxY - f.minY).rounded())
        let place = over <= 2 ? "resting above its window" : "OUT over its window by \(over) pt"
        return "\(place) (at \(Int(b.minX)),\(Int(b.minY)) \(Int(b.width))×\(Int(b.height)), alpha \(String(format: "%.2f", alpha)), layer \(layer), \(onScreen == true ? "on screen" : onScreen == false ? "off screen" : "on screen unread"))"
    }

    // ---- the reconciler (HostReconciler.swift, docs/HOSTING-CORE.md stage 3) ----

    // What each host should be now: the one shown, at the page area; the others parked.
    private func desired(_ host: Host) -> HostDesired { isVisible(host.id) ? .shown(placementFor(host)) : .parked }

    // What Margin sees of a host now, from its own record and the observed model (fed by this poll).
    func situation(of id: HostID) -> HostSituation? { hosts[id].map(situation) }
    private func situation(_ host: Host) -> HostSituation {
        var s = HostSituation()
        s.running = sys.processRuns(pid: host.pid)
        s.hidden = sys.isHidden(pid: host.pid)
        s.launchedByMargin = host.launchedByMargin
        s.phase = host.phase == .shown ? .shown : host.phase == .parked ? .parked : .preparing
        s.mode = host.mode
        s.window = host.window
        s.windowGone = host.gone
        s.goneFor = host.gone ? host.goneAt.map { sys.now() - $0 } : nil
        s.fixedLauncher = host.gone && host.fixedLauncher
        s.wasShown = host.wasShown
        s.offPageReads = host.offPageReads
        s.marginCurrent = marginWindow == 0 || (sys.spaces(window: marginWindow)?.contains(marginSpace) != false && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace)
        s.offScreenReads = host.offScreenReads
        s.strayReads = host.strays
        if host.mode == .window, host.phase == .shown { s.atPage = inPlace(host) }
        s.dragging = liveOn
        guard let app = observer.model.apps[host.pid] else { return s }
        let mine = app.windows[host.window]
        s.place = mine?.place ?? .unread
        if let desktop = desktopOfPage(host), sys.spaces(window: host.window) == [desktop] {
            // (Its Desktop not drawn beneath Margin's Space just now, after a Space change of macOS's own: as with
            // Margin's Space not the current one, nothing to put right from here. `keepDesktopBeneath` shows it again.)
            s.marginCurrent = sys.currentSpace(onDisplayOf: desktop) == marginSpace && sys.windowOnScreen(host.window)?.onScreen == true
            s.place = .margin
        }
        s.onScreen = mine?.onScreen
        // (Never a window another host has, nor one a close revealed: the person's.)
        let others = Set(hosts.values.filter { $0 !== host }.map(\.window)).union(revealedWindows.keys)
        // (Only one host of an app speaks for its leftovers and strips: the core's, host/leftovers.rs `speaker`.)
        let speaks = core.speaks(host.id)
        let rest = speaks ? app.windows.values.sorted(by: { $0.number < $1.number }).filter { !others.contains($0.number) && $0.number != host.window } : []
        // (Replaced: another main window of its app's adopted when the hosted one is replaced or gone; its leftovers, each
        // closed only when that's harmless: the core's, host/leftovers.rs. A window's number below the hosted one's: made
        // before it, the Mac's window numbers rising as windows are made.)
        let mains = app.mains.filter { $0 != host.window && !others.contains($0) }.compactMap { app.windows[$0] }
        let lefts = rest.filter { $0.kind == .leftover }
        if !mains.isEmpty || !lefts.isEmpty {
            func on(_ w: HostModelWindow) -> Any { w.onScreen.map { $0 as Any } ?? NSNull() }
            let a = core.leftovers(hostedMain: mine?.kind == .main, gone: host.gone,
                                   mains: mains.map { ["number": $0.number, "place": $0.place.coreName, "onScreen": on($0)] },
                                   leftovers: lefts.map { ["number": $0.number, "place": $0.place.coreName, "onScreen": on($0), "madeBefore": $0.number < host.window,
                                                           "accessible": $0.ax != nil, "woken": app.woken.contains($0.number)] },
                                   marginCurrent: s.marginCurrent, keeps: { self.sys.keepsWindowsAtQuit(pid: host.pid) })
            s.replacement = a.replacement
            let away = othersAway(host, app)
            // (A launch surface hosted: its app's other windows are the document it's opening, never leftovers to park.)
            s.leftovers = host.launchSurface ? [] : a.leftovers.filter { !away.contains($0.number) }.compactMap { l in app.windows[l.number].map { HostOther(number: l.number, place: $0.place, onScreen: $0.onScreen, closable: l.closable) } }
        }
        if host.gone || host.launcherOffScreenAt != nil, host.phase == .shown, host.fixedLauncher {
            // The chooser can be ordered out before the destroy notification. A reopen
            // at this point competes with the original document open. Let an eligible
            // replacement win immediately, even during the short transition.
            if let since = host.launcherOffScreenAt, sys.now() - since < HostReconciler.launcherGrace {
                s.busy = true
            }
            if s.replacement == nil, host.launchedByMargin, s.marginCurrent,
               host.gone || app.closed.contains(host.window), mains.count == 1, let next = mains.first,
               next.place == .nowhere, next.number > host.window, next.privateSpace == nil, next.axMain,
               next.misses == 0, next.layer == 0, next.alpha > 0, !next.everPlaced,
               next.bounds.width >= 100, next.bounds.height >= 100, next.ax?.minimized != true,
               !app.closed.contains(next.number), !app.launchWindows.contains(next.number),
               !app.woken.contains(next.number),
               next.ax?.subrole == nil || next.ax?.subrole == "AXStandardWindow" {
                // The server may publish the new main before assigning it a Space.
                // Verify its identity again in the queue before moving it.
                s.replacement = next.number
            }
        }
        guard speaks else { return s }
        let sameApp = hosts.values.filter { $0.pid == host.pid }
        for w in rest {
            switch w.kind {
            case .strip:
                // (Its full-screen window's own toolbar is the app's: never parked, moved or reordered.)
                // (Any of its app's hosts' own: a card's or a pane's toolbar is its own, as main's is.)
                guard !sameApp.contains(where: { $0 === host ? ownToolbar(w, of: host, mine: mine) : ownToolbar(w, of: $0, mine: app.windows[$0.window]) }) else { continue }
                // A transparent strip has nothing to hide. A missed read may be
                // the last record of a row already gone during a resize.
                guard w.alpha > 0, w.misses == 0, !othersAway(host, app).contains(w.number) else { continue }
                // (The toolbar of another window of its app's, one Margin doesn't host: its own, the core never parks it.)
                s.strips.append(HostOther(number: w.number, place: w.place, onScreen: w.onScreen, toolbarOf: toolbarWindow(of: w, in: app)))
            case .own:
                // (The person's own window: the core puts one in Margin's Space back on its Desktop, `putAway`.)
                s.ownWindows.append(HostOther(number: w.number, place: w.place, onScreen: w.onScreen, home: w.home))
            default: break
            }
        }
        return s
    }

    // A strip of a hosted full-screen window's app that is that window's own toolbar: in exactly the same user Spaces as
    // it, across its top band (including a second row below its title bar), or resting just above its top edge,
    // or once seen so, wherever it is as long as it's where its window is (the window server moves the two together).
    // Never parked, moved or reordered (the real-apps run of 2026-11-17 19:17: Safari's 74772, parked as a strip, took
    // its window 74770 out of Margin's Space each time, until its show was given up; the person's Safari on 2026-11-07:
    // its full-screen toolbar window moved broke the full-screen window, a blank Space). A strip of another window of
    // its app's (left by a backed-out full screen, in another Space, not at its frame: Mail's 1512×88) is parked.
    // In window mode too (its app's window adopted so while still full screen: Safari's, 2026-12-05 17:22:17, its toolbar
    // 149558 parked as a strip took the window out of Margin's Space each time, 3 times within 5 s, again and again): one
    // seen as its toolbar stays so, and a new one is when Accessibility reads its window full screen. Margin taking its
    // window out of full screen forgets them (one left by a backed-out full screen is a strip).
    // The window of its app a strip is the full-screen toolbar of, when it's one Margin doesn't host (a hosted one's is
    // `ownToolbar`'s): in a full-screen Space, exactly that window's Spaces, and at its top edge (the core's
    // `toolbar_of`), that window neither a strip nor transient. Nil: none (a toolbar left behind by a backed-out full screen: parked). Safari's
    // window of a profile Margin doesn't host, made in a full-screen Space of its own (the real Mac, 2026-12-11 08:22):
    // its toolbar parked as a strip, the window lost its Space and the display was left on a Space that was gone.
    private func toolbarWindow(of w: HostModelWindow, in app: HostModelApp) -> Int? {
        guard w.place == .fullScreen, let spaces = w.spaces, !spaces.isEmpty else { return nil }
        return app.windows.values.sorted { $0.number < $1.number }.first { o in
            o.number != w.number && o.kind != .strip && o.kind != .transient && o.spaces == spaces
                && WindowKinds.toolbarOf(w.bounds, window: o.bounds)
        }?.number
    }

    private func ownToolbar(_ w: HostModelWindow, of host: Host, mine: HostModelWindow?) -> Bool {
        guard let mine, let spaces = mine.spaces, !spaces.isEmpty, w.spaces == spaces else { return false }
        if host.toolbars.contains(w.number) { return true }
        guard host.mode == .fullScreen || mine.ax?.fullScreen == true else { return false }
        // Use the same band as the window classifier and non-hosted check.
        guard WindowKinds.toolbarOf(w.bounds, window: mine.bounds) else { return false }
        host.toolbars.insert(w.number)
        return true
    }

    // Music's 32 pt strip can miss the frame check when a tile first
    // lands. Moving any one of its group can displace the entire tile.
    // Check only a pending move. Keep the association in the existing
    // toolbar set while the two windows share the same Spaces.
    private func groupedWithHost(_ strip: Int, pid: pid_t) -> Bool {
        guard let group = sys.associatedWindows(strip),
              let owner = hosts.values.first(where: { $0.pid == pid && group.contains($0.window) }) else { return false }
        if let app = observer.model.apps[pid], let spaces = app.windows[owner.window]?.spaces, !spaces.isEmpty,
           app.windows[strip]?.spaces == spaces, owner.toolbars.insert(strip).inserted {
            Diagnostics.note("host: \(owner.id): strip \(strip) grouped with window \(owner.window), left attached")
        }
        return true
    }

    // The poll's: each host's situation reconciled with what it should be, one correction applied at a time (in the
    // engine's queue), the most urgent first. Only the steady-state corrections here: a first open and a show are the
    // API's own (they run the same reconciler's placement through `bringIn`).
    private func reconcile() {
        guard !quitting, !reconcileQueued, marginSpace > 0 else { return }
        // (The one shown first: its corrections are the ones seen.)
        for id in hosts.keys.sorted(by: { (rank($0), $0.raw) < (rank($1), $1.raw) }) {
            guard let host = hosts[id], host.phase != .preparing else { continue }
            if host.phase == .parked { continue }
            if host.guestFullScreen != nil && !host.gone { continue }
            // (Its window moved for its print or save sheet: left where it is until the sheet's gone, then put back.)
            if movedForSheet.contains(id) { host.offPageReads = 0; continue }
            // (A member too once the show's late watch is over: right after a show, a member off screen is placed again,
            // `backOnScreen`; later, its app ordered it out (ordersOut after, 2026-11-17 19:08: in Margin's Space, off
            // screen, for good): brought forward like a window-mode one, its app's own reopen the rung that brings it.)
            if isVisible(id), host.mode == .window || sys.now() - shownAt >= options.lateWatch { noteOffScreen(host) } else { host.offScreenReads = 0 }
            if host.offScreenReads > 0, host.fixedLauncher {
                if host.launcherOffScreenAt == nil { host.launcherOffScreenAt = sys.now() }
            } else {
                host.launcherOffScreenAt = nil
            }
            host.offPageReads = 0
            guard let c = decide(host) else { continue }
            reconcileQueued = true
            Task { await serial {
                self.reconcileQueued = false
                guard let host = self.hosts[id] else { return }
                // (Read again in its turn: an operation in between may have settled it.)
                let now = self.situation(host)
                guard self.decide(host, now) == c, let tried = self.admitted(host, c) else { return }
                await self.apply(c, host, now, tried: tried)
            } }
            return
        }
    }

    // The host's next correction of those the poll applies, by the core's loop (host/driver.rs `decide`: its tries the
    // core's). Not the first open's placement (`bringIn`'s), a window out of Margin's Space (`strayed`'s) or a member
    // off screen right after a show (`backOnScreen`'s).
    private func decide(_ host: Host, _ s: HostSituation? = nil) -> HostCorrection? {
        core.decide(now: sys.now(), host: host.id.raw, s ?? situation(host), desired(host))
    }

    // `c` about to be applied in its turn: through the loop guard (a reaction; Margin's own plan and a person's operation
    // aren't), its try counted (its tries now, this one in). Held: nothing this time; stopped: the host moved down a
    // route (`stepDown`). Nil: not applied.
    private func admitted(_ host: Host, _ c: HostCorrection) -> Int? {
        // A protected row must never use up the host's correction budget.
        if case .parkStrip(let n) = c, groupedWithHost(n, pid: host.pid) { return nil }
        let (bundle, version) = identity(host)
        let from = routeOf(host)
        switch core.admit(now: sys.now(), host: host.id.raw, c, guarded: !planned && options.loopGuard, bundle: bundle, version: version, from: from, available: availableRoutes(host)) {
        case .go(let tried): return tried
        case .held(let until):
            Diagnostics.note("host: \(host.id): \(c.key) held: too many reactions this second across every host (\(Int(max(0, until - sys.now()) * 1000)) ms more)")
            return nil
        case .stopped(let why, let from, let next):
            movedDown(host, from: from, to: next, why: why, version: version)
            return nil
        }
    }

    // A window shown in Margin's Space (window mode, or a member after the show's late watch), the current one at rest,
    // missing from the on-screen list and off screen by its own read: counted (the reconciler brings it forward at the
    // second read in a row).
    // (What a read means: the core's, host/evidence.rs `off_screen_count`; read in the order the Swift always read it,
    // each later read only when the earlier ones leave it counted.)
    private func noteOffScreen(_ host: Host) {
        let list = steadyScreen()
        let atRest = list != nil && sys.spaces(window: host.window) == [marginSpace] && !sys.screenAway() && sys.isHidden(pid: ownPid) != true
        let listed = atRest && list!.contains(where: { $0.number == host.window })
        let ownOn = atRest && !listed && (sys.windowOnScreen(host.window).map { $0.onScreen && $0.alpha > 0 } ?? false)
        // (Minimized, by Accessibility: the person's doing, left as it is.)
        let minimized = atRest && !listed && !ownOn && observer.model.apps[host.pid]?.windows[host.window]?.ax?.minimized == true
        host.offScreenReads = core.offScreenCount(host.offScreenReads, atRest: atRest, listed: listed, ownOnScreen: ownOn, minimized: minimized)
    }

    // One correction, through the engine's own steps, its line in the log (what was observed, what's done, the budget
    // left of it).
    private func apply(_ c: HostCorrection, _ host: Host, _ s: HostSituation, tried: Int) async {
        let left = HostReconciler.budget(of: c) - tried
        Diagnostics.note("host: \(host.id): \(s.text) → \(c.text) (\(left) left)")
        switch c {
        case .parkLeftover(let n):
            await minimizeOther(n, of: host, what: "leftover")
        case .parkStrip(let n):
            await minimizeOther(n, of: host, what: "strip")
        case .parkAgain:
            // (Parked in a private Space before macOS 27; nothing is moved between Spaces now.)
            break
        case .closeLeftover(let n):
            if await !closeOther(n, of: host), sys.bounds(window: n) != nil, await sys.asking(pid: host.pid, window: n) != true {
                // (Its close button not pressed, nothing asked: out of sight as a leftover Margin may not close is.)
                await minimizeOther(n, of: host, what: "leftover")
            }
        case .putAway(let n, let home):
            putAway(n, home: home, of: host)
        case .unhide:
            _ = sys.unhide(pid: host.pid)
        case .reopen:
            await reopen(host)
        case .adopt(let n):
            // (Never a quick window, nor any window while one is on its way and not yet known by its number: made its
            // app's main to bring it in front, it was taken as the hosted window's replacement on the real Mac.)
            if quickWindows.contains(n) || quickOnItsWay {
                Diagnostics.note("host: \(host.id): window \(n) not adopted (\(quickWindows.contains(n) ? "a quick window" : "a quick window on its way"))")
            } else { await adopt(host, n) }
        case .bringForward(let rung):
            await bringForward(host, rung)
        case .frameWindow:
            // (Its hole read again with its new place: never the place it had before, the window cut by Margin's.)
            if host.mode == .window, host.phase == .shown {
                if host.guestFullScreen != nil || sys.spaces(window: host.window) != [desktopOfPage(host) ?? marginSpace] ||
                    sys.windowOnScreen(host.window)?.onScreen == false { return }
                _ = await placeWindow(host)
                if isVisible(host.id) { hostedSaid = nil; announceHosted() }
            }
        case .fallback(let why):
            await fallBackNow(host, why)
        case .closeItem:
            // (Shown, or shown this show and placed again when its window went.)
            if host.gone, host.phase == .shown || host.wasShown { windowGone(host) }
        case .placeAgain:
            host.offPageReads = 0
        default:
            break
        }
    }

    // The person's own window (the core's `putAway`) found in Margin's Space: its Desktop (`home`, the Desktop it was last
    // read in, while that's still a Desktop; else the Desktop of Margin's display) said, the window left as it is (no
    // window is moved out of a Space on macOS 27). Never closed, never parked: it's theirs, as they left it.
    private func putAway(_ n: Int, home: UInt64?, of host: Host) {
        let dest = home.flatMap { sys.spaceExists($0) == true && sys.spaceType($0) == ManagedSpace.desktopType ? $0 : nil } ?? sys.desktop(onDisplayOf: marginSpace)
        guard let dest else { return Diagnostics.note("host: \(host.id): the person's own window \(n) not put away: no Desktop found") }
        Diagnostics.note("host: \(host.id): the person's own window \(n) didn't go back on its Desktop \(dest)")
    }

    // A leftover Margin may close (`HostOther.closable`): its own close button (Accessibility, on the current Space). True:
    // gone. Not gone (its app asked about unsaved work, or the press wasn't taken): left as it is, said.
    private func closeOther(_ n: Int, of host: Host) async -> Bool {
        let pressed = await sys.close(pid: host.pid, window: n)
        let gone = pressed ? await wait(options.closeWait, every: options.lookEvery) { self.sys.bounds(window: n) == nil } : false
        if !gone { Diagnostics.note("host: \(host.id): its leftover \(n) \(pressed ? "didn't close (its app may be asking about unsaved work)" : "wasn't closed (its close button wasn't pressed)"): left as it is") }
        return gone
    }

    // ---- a hosted app's leftovers, twins and stray strips out of sight on macOS 27 (decisions/2026-12-18-route27-windows.md) ----
    // Minimized (Accessibility's AXMinimized, as its yellow button): the one way on 27 to take another app's window out of
    // sight without its whole process (a window-mode app's assignment moves every window of it; a member's app isn't
    // assigned at all) or a private Space (gone with the route before 27). The window server keeps it listed in its
    // Space, off screen (the real Mac, 27.3, 2026-12-18: an accessory app's window in a full-screen Space, minimized from
    // another process: off screen, still in that Space; restored: back on screen there). Each one kept per app, brought
    // back as its row closes (`releaseOthers`). One that can't be minimized (a strip or toolbar window, borderless: its
    // AXMinimized not settable) is left as it is, said once, and never asked again: a correction that does nothing,
    // asked at each poll, tripped the loop guard (three "park strip" within 5 s) and moved its app to window mode. One
    // the person brings back from the Dock is theirs from then on, left as it is.
    private var minimizedOthers: [pid_t: [Int: Double]] = [:] // (window → when Margin minimized it)
    private var othersLeft: [pid_t: Set<Int>] = [:]
    private func minimizeOther(_ n: Int, of host: Host, what: String) async {
        let pid = host.pid
        guard sys.windowOwner(n) == pid, !isHosted(window: n), revealedWindows[n] == nil, !quickWindows.contains(n) else { return }
        let t0 = sys.now()
        var taken = await sys.minimize(pid: pid, window: n)
        // (Accessibility's word that it took: the set can answer success and leave the window where it is (the real Mac,
        // 27.3, 2026-12-18: an inactive app's window on a Desktop with Stage Manager on stayed in its strip).)
        while taken, await sys.window(pid: pid, number: n)?.minimized != true {
            guard sys.now() - t0 < options.closeWait, !quitting else { taken = false; break }
            await sys.sleep(options.lookEvery)
        }
        if taken {
            minimizedOthers[pid, default: [:]][n] = sys.now()
            Diagnostics.note("host: \(host.id): its \(what) \(n) minimized (out of sight, brought back as its row closes)")
        } else {
            othersLeft[pid, default: []].insert(n)
            Diagnostics.note("host: \(host.id): its \(what) \(n) not minimized (Accessibility refused it or it didn't take): left as it is")
        }
    }
    // The windows of a host's app that Margin has put out of sight or leaves as they are: never a correction again. One
    // Margin minimized and seen on screen again a moment later (`othersBack`) was brought back by the person: left too.
    private func othersAway(_ host: Host, _ app: HostModelApp) -> Set<Int> {
        let pid = host.pid
        for (n, at) in minimizedOthers[pid] ?? [:] {
            guard let w = app.windows[n] else {
                if sys.bounds(window: n) == nil { minimizedOthers[pid]?[n] = nil }
                continue
            }
            if w.onScreen == true, sys.now() - at >= Self.othersBack {
                minimizedOthers[pid]?[n] = nil
                othersLeft[pid, default: []].insert(n)
                Diagnostics.note("host: \(host.id): its window \(n) Margin minimized is back on screen (brought back from the Dock): left as it is")
            }
        }
        return Set((minimizedOthers[pid] ?? [:]).keys).union(othersLeft[pid] ?? [])
    }
    static let othersBack = 1.0
    // Its row closes (the close run's `releaseOthers`) with no other host of its app: the windows Margin minimized brought
    // back, each where it was. Not one in Margin's Space (it would come back over Margin's page): left in the Dock, said.
    private func releaseOthers(_ host: Host) async {
        let pid = host.pid
        let mine = minimizedOthers.removeValue(forKey: pid) ?? [:]
        othersLeft[pid] = nil
        for n in mine.keys.sorted() where sys.windowOwner(n) == pid {
            if sys.spaces(window: n)?.contains(marginSpace) == true {
                Diagnostics.note("host: \(host.id): its window \(n) Margin minimized left in the Dock (it was in Margin's Space)")
                continue
            }
            let back = await sys.restore(pid: pid, window: n)
            Diagnostics.note("host: \(host.id): its window \(n) Margin minimized \(back ? "brought back" : "not brought back (left in the Dock)")")
        }
    }

    // Its window gone (or none yet) while its app runs: a Dock-icon click, then the window it orders in or makes, adopted.
    private func reopen(_ host: Host) async {
        let before = Set((serverList(pid: host.pid) ?? []).map(\.number))
        guard sys.reopen(pid: host.pid) else {
            if host.gone { return windowGone(host) }
            return Diagnostics.note("host: \(host.id): its reopen wasn't sent")
        }
        var found: Int?
        _ = await wait(options.reopenWait, every: options.lookEvery) {
            let fresh = self.hostable(pid: host.pid) { self.isHosted(window: $0) && $0 != host.window }
            // (A window it ordered in again, or a new one; the one it hosts if it's back.)
            found = fresh.first { !before.contains($0.number) && !(self.sys.spaces(window: $0.number) ?? []).isEmpty }?.number
                ?? (self.sys.bounds(window: host.window) != nil && !(self.sys.spaces(window: host.window) ?? []).isEmpty ? host.window : nil)
            return found != nil
        }
        guard let n = found else { return Diagnostics.note("host: \(host.id): no window came within \(Int(options.reopenWait * 1000)) ms of its reopen") }
        if n == host.window { host.gone = false; host.unread = 0; return }
        await adopt(host, n)
    }

    // A new window of its app's hosted in place of the one it replaced (or that went): as a window in the page area,
    // never asked into full screen (the core's, host/model/budget.rs `adopted`). Shown: its process placed in Margin's
    // Space, framed, its app in front; parked: out of sight with its parked process.
    private func adopt(_ host: Host, _ n: Int) async {
        let old = host.window
        guard host.borrowed == nil else { return }
        if let d = host.direct {
            if sys.tiles(of: d.space)?.contains(d.tile) == true, sys.tileWindow(d.tile) == old,
               sys.spaces(window: old)?.contains(d.space) == true, ownsWindow(host) {
                guard await returnDirect(host) else { return }
            } else {
                // (A member whose app closed its window and made another: its tile no longer its window's (gone, or the
                // window server's placeholder), so nothing returns to a Desktop; its membership ends as a closed
                // window's does, and the new window is admitted in its place below (`placeProcess`).)
                forgetMember(host, why: "its window \(old) replaced by \(n)")
            }
        }
        let replacingLauncher = host.fixedLauncher
        if replacingLauncher, host.phase == .shown, sys.spaces(window: n) == [] {
            let main = await sys.mainWindow(pid: host.pid)
            guard !quitting, hosts[host.id] === host, isVisible(host.id), !quickOnItsWay,
                  !quickWindows.contains(n), !isHosted(window: n), revealedWindows[n] == nil,
                  sys.windowOwner(n) == host.pid, let places = sys.spaces(window: n),
                  places == [marginSpace] || (places.isEmpty && main == n) else { return }
        }
        host.launcherOffScreenAt = nil
        host.lastLauncherScan = nil
        let t0 = sys.now()
        let info = await sys.window(pid: host.pid, number: n)
        // (In full screen: Accessibility's word (read on the current Space only), else the window server's: in a
        // full-screen Space of its own app's, or no one's, that isn't Margin's.)
        let spaces = sys.spaces(window: n) ?? []
        let owners = sys.fullScreenSpaceOwners()
        let ownFull = spaces.first { s in s != marginSpace && sys.spaceType(s) == ManagedSpace.fullScreenType && (owners.map { [host.pid, 0].contains($0[s] ?? host.pid) } ?? true) }
        let isFull = info?.fullScreen == true || ownFull != nil
        // (A shown member's failures forgotten: not a failure, its app's own doing. Full screen tried again at its next
        // show when its window can and it never failed. Its mode: the core's, per host and per run.)
        resetDirect(host)
        host.directHome = nil
        host.directAttempt = .ready
        host.departedTo = nil
        host.dissolvedTo = nil
        // (Hosted in window mode, its process placed: never asked into full screen; its failures forgotten.)
        _ = core.adopted(host.handle, canFullScreen: false, fullScreen: false)
        host.window = n
        host.windowMin = nil
        host.ownFrameFor = nil
        host.guestFullScreen = nil
        host.draggedIn = nil
        host.toolbars.removeAll()
        host.toolbarFitAttempted = false
        host.unread = 0
        host.gone = false
        host.offScreenReads = 0
        host.placedPage = nil
        host.unseen = false
        host.taken = !options.directTiles
        host.away = true
        host.frameChanged = false
        host.original = isFull ? nil : sys.bounds(window: n)
        host.originalSpace = spaces.first { sys.spaceType($0) == ManagedSpace.desktopType } ?? sys.desktop(onDisplayOf: marginSpace)
        host.resizable = info?.resizable ?? true
        host.mode = .window
        saveMarker()
        switch host.phase {
        case .shown:
            guard await placeProcess(host) else { return }
            let member = host.direct != nil
            let placed = member ? true : await placeWindow(host)
            hostedSaid = nil
            announceHosted()
            _ = await front(host)
            Diagnostics.note("host: \(host.id): its app's window \(n) adopted in place of \(old) in \(ms(since: t0)) ms (\(member ? "a member of the single Space" : "window mode")\(placed ? "" : ", NOT fitted")\(!member && host.retryFullScreen ? "; full screen tried again at its next show" : ""))")
        case .parked:
            // (Its process is parked: the new window is out of sight with it.)
            saveMarker()
            Diagnostics.note("host: \(host.id): its app's window \(n) adopted in place of \(old) (parked)")
        case .preparing:
            break
        }
        saveMarker()
    }

    // A rung of `bringForward`: its app forward (unhidden, activated, its window raised), or a Dock-icon click; then the
    // window looked at on screen for `forwardWait`. Nothing moved, no Space made current.
    private func bringForward(_ host: Host, _ rung: HostForward) async {
        let t0 = sys.now()
        switch rung {
        case .activate:
            _ = sys.unhide(pid: host.pid)
            _ = await front(host)
        case .reopen:
            _ = sys.reopen(pid: host.pid)
        }
        let on = await wait(options.forwardWait, every: options.lookEvery) { self.sys.windowOnScreen(host.window).map { $0.onScreen && $0.alpha > 0 } ?? false }
        if on { host.offScreenReads = 0 }
        let fronted = sys.frontApp().map { $0 == host.pid ? "the front app" : "not the front app (pid \($0) is)" } ?? "the front app unread"
        Diagnostics.note("host: \(host.id): its window \(on ? "on screen" : "still off screen") \(ms(since: t0)) ms after \(rung.rawValue); its app \(fronted)")
    }

    // A correction's budget used up: shown in window mode if it can be framed (it is already, or its app has no window
    // left), else parked with nothing shown, the item kept and the show failed (the page card says so); its window gone
    // and nothing came: given up as a closed window.
    private func fallBackNow(_ host: Host, _ why: String) async {
        if host.gone { return windowGone(host) }
        guard host.phase == .shown, shown == host.id else { return }
        emit(.failed(host.id, .windowMode, why))
        _ = await retire(host)
        if shown == host.id { shown = nil }
        host.offScreenReads = 0
        Diagnostics.note("host: \(host.id): \(why): parked, nothing shown (its item kept; its next show tries again)")
        emit(.unshown(host.id))
    }

    // ---- the observed model ----

    // The window server's list of one app's windows on every Space, as the engine reads it, kept for the observer.
    private func serverList(pid: pid_t) -> [ServerWindow]? {
        let list = sys.serverWindows(pid: pid)
        if let list { serverSeen[pid] = list }
        return list
    }

    // What the observer follows: every app Margin hosts a window of or started, its hosted windows, the ones it opened
    // only to wake it.
    func observed() -> [HostObserver.Tracked] {
        var out: [pid_t: HostObserver.Tracked] = [:]
        func bundle(of host: Host) -> String {
            if let b = host.bundleId { return b }
            if case .app(let b) = host.target { return b }
            return options.safariBundle
        }
        for host in hosts.values.sorted(by: { $0.id.raw < $1.id.raw }) {
            var t = out[host.pid] ?? HostObserver.Tracked(pid: host.pid, bundleId: launched[host.pid]?.bundleId ?? bundle(of: host), launchedByMargin: launched[host.pid] != nil || host.launchedByMargin)
            t.hosted[host.window] = host.id.description
            t.launchWindows.formUnion(host.launchWindows)
            // (A card's or a pane's own rect: its full-screen toolbar is a strip of that width, never a small window.)
            if let r = host.rect, !t.hostRects.contains(r) { t.hostRects.append(r) }
            out[host.pid] = t
        }
        // (Margin's quick windows: the person's, never hosted nor a hosted window's replacement: margin-core kinds.rs. Exactly
        // the bars' windows: one on its way, not yet known by its number, is no window's; meanwhile the engine adopts
        // none (`.adopt`, the real Mac, 2026-12-05 16:14: brought in front as its app's main window, it was read as the
        // hosted window's replacement and the hosted item opened again).)
        for pid in out.keys {
            guard var t = out[pid] else { continue }
            t.quick = quickWindows
            out[pid] = t
        }
        for (pid, app) in launched where out[pid] == nil {
            out[pid] = HostObserver.Tracked(pid: pid, bundleId: app.bundleId, launchedByMargin: true)
        }
        // (A revealed window whose close goes on: its app followed, so whether it's still asking is read.)
        for r in revealedWindows.values.sorted(by: { $0.window < $1.window }) where r.closing && out[r.pid] == nil {
            out[r.pid] = HostObserver.Tracked(pid: r.pid, bundleId: r.bundle, launchedByMargin: r.app != nil)
        }
        return out.keys.sorted().compactMap { out[$0] }
    }

    // The poll's reads given to the observer: its on-screen list if it read one, the engine's lists since the last.
    private func observe() {
        var screen: [ServerWindow]?
        if case .some(.some(let list)) = pollScreen { screen = list }
        // A project born off screen may have no Space yet and send no creation
        // notification. Only during a confirmed chooser close, supplement the
        // on-screen list with this process's windows on the existing poll.
        for host in hosts.values where host.gone && host.phase == .shown && host.fixedLauncher && host.launchedByMargin {
            guard let gone = host.goneAt, serverSeen[host.pid] == nil else { continue }
            let now = sys.now()
            if now - gone < HostReconciler.launcherGrace, host.lastLauncherScan.map({ now - $0 >= 0.4 }) ?? true {
                host.lastLauncherScan = now
                _ = serverList(pid: host.pid)
            }
        }
        observer.update(observed(), onScreen: screen, seen: serverSeen, placement: placement, marginSpace: marginSpace)
        serverSeen = [:]
    }

    // What the engine reads of the one shown, right now, in one line of numbers (the dev hook's `front` line carries it:
    // a check's own process reads the same things of the window server at the same moment, and on 2026-11-17 the two
    // differed), with how many polls have read and how long ago the last did.
    private(set) var polls = 0
    private var polledAt = 0.0
    func readShown() -> String {
        func on(_ n: Int, _ list: [ServerWindow]?) -> String { list.map { l in l.contains { $0.number == n } ? "on screen" : "off screen" } ?? "the on-screen list unread" }
        let polled = "polls \(polls)" + (polls > 0 ? " (the last \(ms(since: polledAt)) ms ago\(busy ? ", an operation running" : ""))" : "")
        // (The observed model: how many apps and windows, its cost a poll, and the shown app's main and other kinds.)
        let model = "; model: \(observer.summary)"
        guard let id = shown, let host = hosts[id] else { return "\(polled), nothing shown\(model)" }
        let list = sys.onScreenWindows()
        return "\(polled), \(id) window \(host.window) in \(sys.spaces(window: host.window).map { "\($0)" } ?? "unread") and \(on(host.window, list))"
            + ", Margin's window \(marginWindow) in \(sys.spaces(window: marginWindow).map { "\($0)" } ?? "unread") and \(on(marginWindow, list))"
            + ", Margin's Space \(marginSpace), its display on \(sys.currentSpace(onDisplayOf: marginSpace).map { "\($0)" } ?? "unread")"
            + model + (observer.summary(of: host.pid).map { "; \($0)" } ?? "")
    }

    // The window server's on-screen list, read once per poll (the look for others and the on-screen look share it),
    // with the display's current Space read right before it (`steadyScreen`).
    private var pollScreen: [ServerWindow]??
    private var pollCurrentBefore: UInt64?
    private var pollSteady: Bool?
    private func screenList() -> [ServerWindow]? {
        if let read = pollScreen { return read }
        pollCurrentBefore = marginSpace > 0 ? sys.currentSpace(onDisplayOf: marginSpace) : nil
        let list = sys.onScreenWindows()
        pollScreen = .some(list)
        return list
    }

    // The poll's on-screen list, only when it's a picture of Margin's Space at rest: that Space the current one of its
    // display both right before the list was read and after it (once per poll). During a Space change (a swipe, Mission
    // Control, ⌘-Tab to an app in another full-screen Space) the list already has windows of the Space being shown
    // while the display still says Margin's (2026-11-17, his log: his own Claude app's and Arc's full-screen windows
    // taken for windows in Margin's Space). Nil: not at rest, or no list.
    private func steadyScreen() -> [ServerWindow]? {
        guard marginWindow != 0, marginSpace > 0, let list = screenList() else { return nil }
        if pollSteady == nil {
            pollSteady = pollCurrentBefore == marginSpace && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
        }
        return pollSteady == true ? list : nil
    }

    // What the poll read of a host, said when it isn't what it should be (shown: in Margin's Space alone, Margin's window
    // in it, both on screen; parked: in no user Space) and when that changes: the log of a stray then has what was read
    // before it, and a read that differs from another process's shows (2026-11-17: the window server gave a check's
    // process no Space for the shown window while nothing here was logged). Nothing is said while all is as it should be.
    private func sayRead(_ host: Host, spaces: [UInt64]?, marginHere: Bool) {
        var screen = ""
        if isVisible(host.id), let look = screenLook(screenList(), of: host) {
            screen = "Margin's window \(look.margin ? "on" : "off") screen, its window \(look.host ? "on" : "off") screen"
            if look.margin, look.host { screen = "" }
        }
        let fine = host.phase == .preparing || (host.phase == .shown ? spaces == [desktopOfPage(host) ?? marginSpace] && marginHere && screen.isEmpty : spaces == [])
        let read = PollRead(phase: host.phase, spaces: spaces, marginHere: marginHere, onScreen: screen)
        guard pollSaid[host.id] != read else { return }
        let was = pollSaid[host.id]
        pollSaid[host.id] = fine ? nil : read
        if pollSaid.count > hosts.count { pollSaid = pollSaid.filter { hosts[$0.key] != nil } }
        guard !fine else {
            if was != nil { Diagnostics.note("host: poll: \(host.id): as it should be again (\(host.phase), its window \(host.window) in \(spaces.map { "\($0)" } ?? "Spaces that don't read"))") }
            return
        }
        Diagnostics.note("host: poll: \(host.id): \(host.phase), its window \(host.window) in \(spaces.map { "\($0)" } ?? "Spaces that don't read"), Margin's Space \(marginSpace)\(marginHere ? "" : ", Margin's window out of it")"
                         + (screen.isEmpty ? "" : ", \(screen)") + (host.askedFullScreenAt.map { ", \(ms(since: $0)) ms after it was last asked into full screen" } ?? ""))
    }

    // What the window server's on-screen list has of Margin's own window and of the one shown, when it should have
    // both: something shown, Margin's window in its Space, that Space the current one of its display by the window
    // server's list of displays (or the current one a Space that isn't listed at all: never the person's doing), the
    // screen not locked or asleep, neither app hidden. Nil: it doesn't apply (the person is on another Space), or no list.
    // (`of`: a visible host's, the one shown when none is given.)
    private func screenLook(_ list: [ServerWindow]?, of given: Host? = nil) -> (margin: Bool, host: Bool)? {
        guard let host = given ?? shown.flatMap({ hosts[$0] }), host.guestFullScreen == nil,
              host.phase == .shown, marginWindow != 0, marginSpace > 0, !quitting,
              sys.spaces(window: marginWindow)?.contains(marginSpace) != false,
              let current = sys.currentSpace(onDisplayOf: marginSpace), current == marginSpace || sys.spaceExists(current) == false,
              !sys.screenAway(), sys.isHidden(pid: ownPid) != true, sys.isHidden(pid: host.pid) != true, let list else { return nil }
        // (A windowed app's document missing with Margin's window there: its Desktop isn't drawn, `keepDesktopBeneath`'s.)
        if current == marginSpace, desktopOfPage(host) != nil, list.contains(where: { $0.number == marginWindow }) { return nil }
        return (list.contains { $0.number == marginWindow }, list.contains { $0.number == host.window })
    }

    // The Spaces reads can all look right while nothing of Margin's Space is on screen (2026-11-17, the real Mac, after
    // macOS finished a full-screen change into a Space that was gone: the shown window in Margin's Space by Margin's
    // read, in none by another process's, and neither it nor Margin's own window in the on-screen list). So the poll
    // looks there too. Acted on only at the second read in a row that finds something missing, whatever it is (a
    // transition, or the list itself, can miss one: 2026-11-17 14:05, the Phone's window-mode window, acted on 11 ms after
    // its show). The hosted window alone missing is asked of the window server once more by its own read (its on-screen
    // flag and alpha, `windowOnScreen`): on screen by that, nothing. Later than `lateWatch` after its show, with Margin's
    // window on screen, a missing hosted window is its app's own doing (minimized): said by the poll's read, left alone.
    // Every visible host is looked at so (docs/PEEK-SPLIT.md §1), each counting its own reads; the one shown as before.
    // (What a look means: the core's, host/evidence.rs `back_on_screen`; read here as the Swift always read it.)
    private func screenLookFacts(_ host: Host, fresh: Bool, look: (margin: Bool, host: Bool)?) -> (windowModeAtRest: Bool, readable: Bool, marginOn: Bool, hostOn: Bool, ownOn: Bool, fresh: Bool) {
        // (A window-mode window off screen in Margin's Space, at rest: the reconciler's `bringForward`, `noteOffScreen`.)
        let atRest = host.mode == .window && look?.margin == true && sys.spaces(window: host.window) == [marginSpace] && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
        // (Not a window gone or unread: its item's grace is the reconciler's; placed again, it would fail and be parked.)
        let readable = !host.gone && host.unread == 0 && look != nil
        let ownOn = !atRest && readable && look?.margin == true && look?.host != true && (sys.windowOnScreen(host.window).map { $0.onScreen && $0.alpha > 0 } ?? false)
        return (atRest, readable, look?.margin ?? false, look?.host ?? false, ownOn, fresh)
    }
    private func lookOnScreen() {
        defer { lookOnScreenOthers() }
        guard let id = shown, let host = hosts[id] else { offReads = 0; return }
        let look = screenLook(screenList())
        let f = screenLookFacts(host, fresh: sys.now() - shownAt < options.lateWatch, look: look)
        let (count, act) = core.backOnScreen(offReads, f)
        offReads = count
        if !f.windowModeAtRest, !(f.readable && !(f.marginOn && f.hostOn)), look != nil { host.offSaid = false }
        if act { Task { await serial { await self.backOnScreen(id) } } }
    }
    // The other visible hosts (a card, panes): the same look, each its own count. Nothing while only one is visible.
    private var offReadsOf: [HostID: Int] = [:]
    private func lookOnScreenOthers() {
        let others = visibleHosts.filter { $0.id != shown }
        offReadsOf = offReadsOf.filter { id, _ in others.contains { $0.id == id } }
        for host in others {
            let look = screenLook(screenList(), of: host)
            let f = screenLookFacts(host, fresh: sys.now() - host.visibleAt < options.lateWatch, look: look)
            let (count, act) = core.backOnScreen(offReadsOf[host.id] ?? 0, f)
            offReadsOf[host.id] = count
            if !f.windowModeAtRest, !(f.readable && !(f.marginOn && f.hostOn)) { host.offSaid = false }
            if act {
                let id = host.id
                Task { await serial { await self.backOnScreen(id) } }
            }
        }
    }

    // A window of the hosted app shown that the person opened in Margin's Space (the poll; one window-server read): let in
    // front of Margin's window until it's gone. The rules are the core's (host/front.rs: the shown app's only, seen at two
    // looks in a row, not one that came with an operation, not a strip or one over the sidebar, in Margin's Space alone);
    // this reads what they need. Margin's Space not current, or changing: nothing is said either way (Margin's window is
    // left as it is until the next look at rest).
    private func lookForOthers() {
        guard others != nil else { return }
        let fresh = ranSinceLook
        ranSinceLook = false
        guard marginWindow != 0, marginSpace > 0, hasHosts || !revealedWindows.isEmpty else {
            core.frontReset()
            return say(other: nil)
        }
        guard let list = steadyScreen() else { return core.frontUnsteady() }
        let hosted = Set(hosts.values.map(\.window))
        let shownPid = shown.flatMap { hosts[$0] }.flatMap { $0.phase == .shown ? $0.pid : nil }
        // (Several visible, docs/PEEK-SPLIT.md §1: every visible host's app counts as the shown one's, and each one's own
        // rect is where its toolbar strip is measured.)
        let visible = visibleHosts.filter { $0.phase == .shown }
        let visiblePids = Set(visible.map(\.pid)).union(shownPid.map { [$0] } ?? [])
        let rects = visible.compactMap(\.rect)
        // Only a panel already above the visible hosts can be exposed by lowering
        // Margin. Ordering below one behind a pane would expose that pane too.
        let firstHost = list.firstIndex { hosted.contains($0.number) }
        let windows: [[String: Any]] = list.enumerated().map { index, w in
            var d = w.coreJSON
            let local = visiblePids.contains(w.pid) && w.layer == 0 && !hosted.contains(w.number) && sys.spaces(window: w.number) == [marginSpace]
            let model = observer.model.apps[w.pid]?.windows[w.number]
            let popover = model?.ax?.role == "AXPopover"
            let panel = local && index < (firstHost ?? 0) && (popover ||
                (model?.axFocused == true && (model?.kind == .auxiliary || model?.kind == .dialog)))
            d["keptBehind"] = model?.kind.keptBehind == true && !(panel && popover)
            d["marginOnly"] = local
            if panel { d["frontPanel"] = true }
            return d
        }
        say(other: core.front(now: sys.now(), windows: windows, ownPid: ownPid, marginWindow: marginWindow, hosted: Array(hosted),
                              shownPid: shownPid, visiblePids: visible.count > 1 ? Array(visiblePids).sorted() : [], rects: rects, placement: placement, fresh: fresh,
                              revealed: revealedWindows.keys.sorted()))
    }

    // What Margin's window checks at each poll at rest (`front`): the poll's on-screen list (front to back) has both
    // Margin's window and the one shown, Margin's Space current before and after it, nothing running, the screen not
    // away. Margin's window's layer by the window server, and whether it's above the hosted window in that order.
    struct FrontRead: Equatable {
        var hosted: Int
        var marginLayer: Int
        var marginAbove: Bool
    }
    // (Several visible: Margin's window above the frontmost of them, every one of them in the list.)
    private func lookFront() {
        guard let front, !busy, !quitting, let id = shown, let host = hosts[id], host.phase == .shown, !sys.screenAway(),
              sys.isHidden(pid: ownPid) != true, sys.isHidden(pid: host.pid) != true, let list = steadyScreen(),
              let m = list.firstIndex(where: { $0.number == marginWindow }), let h = list.firstIndex(where: { $0.number == host.window }) else { return }
        let others = visibleHosts.filter { $0 !== host }
        guard !others.isEmpty else { return front(FrontRead(hosted: host.window, marginLayer: list[m].layer, marginAbove: m < h)) }
        var top = (index: h, window: host.window)
        for o in others {
            guard sys.isHidden(pid: o.pid) != true, let i = list.firstIndex(where: { $0.number == o.window }) else { return }
            if i < top.index { top = (i, o.window) }
        }
        front(FrontRead(hosted: top.window, marginLayer: list[m].layer, marginAbove: m < top.index))
    }

    private func say(other number: Int?) {
        guard number != otherSaid else { return }
        otherSaid = number
        others?(number)
    }

    // At launch after a clean quit (no marker): the leftover full-screen Spaces swept (destroyDeadSpaces).
    func sweepAtLaunch() async {
        await serial { await self.destroyDeadSpaces("at launch") }
    }

    // The launch's recovery while it runs (the shell's, ShellHost `startHost`), and what waits for it: the browser made
    // ready at launch, which would take a Safari the recovery is quitting for the person's (an update's start, the real
    // Mac 2026-12-20 16:15:07.649: "Safari was opened outside Margin" 0.2 s before the recovery quit the last build's).
    var recovery: Task<Void, Never>?
    func recovered() async { await recovery?.value }

    // At launch, before anything is hosted: a crashed Margin's windows given back, its apps quit, its Spaces given back.
    func recover() async {
        await serial {
            await self.recoverNow()
            await self.destroyDeadSpaces("at launch")
        }
    }

    // Returning the keyboard after a menu or Space change must not raise the
    // page over its app's own window. Use current order, including a panel
    // that just opened before the observer's next look. Never move that panel.
    private func panelAbove(_ host: Host) -> Bool {
        guard marginSpace > 0, let list = sys.onScreenWindows(),
              let parent = list.firstIndex(where: { $0.number == host.window }) else { return false }
        let rects = visibleHosts.compactMap(\.rect)
        return list[..<parent].contains { w in
            guard w.pid == host.pid, w.layer == 0, w.alpha > 0, w.onScreen, !isHosted(window: w.number),
                  w.bounds.intersects(placement.area), !WindowKinds.isStrip(w.bounds, in: placement, rects: rects),
                  sys.spaces(window: w.number) == [marginSpace] else { return false }
            let model = observer.model.apps[w.pid]?.windows[w.number]
            if model?.ax?.role == "AXPopover" { return true }
            return model?.kind.keptBehind != true && w.bounds.width >= WindowKinds.tinySide && w.bounds.height >= WindowKinds.tinySide
        }
    }

    // The host shown, its app in front and its window raised (a press in Margin's page area around it: the app keeps
    // the keyboard). Nothing for a press on the hosted window itself (the app has that press already); nothing while an
    // operation runs (a switch, a close, Margin's quit: a window being given back is never activated) or once Margin is
    // quitting.
    func activateShown(at point: CGPoint? = nil) async {
        guard !busy, !quitting, let id = shown, let host = hosts[id], host.phase == .shown else { return }
        if point == nil && panelAbove(host) { return }
        if let point, let b = sys.bounds(window: host.window), b.contains(point) { return }
        // (Several visible, docs/PEEK-SPLIT.md §1: each fronted back to front so their order is right, the one shown
        // last, never main over a card; a press on another one's window is its app's already.)
        let others = visibleHosts.filter { $0 !== host }
        guard !others.isEmpty else { _ = await front(host); return }
        if let point, others.contains(where: { sys.bounds(window: $0.window)?.contains(point) == true }) { return }
        await frontVisible()
    }

    // A host's window's own minimum as learnt (its tile's), nil: none known (a split's page never lays its pane below it).
    func minimum(of id: HostID) -> CGSize? { hosts[id]?.minSize }
    func window(of id: HostID) -> Int? { hosts[id].flatMap { !$0.gone && $0.window > 0 ? $0.window : nil } }
    // A window-mode host's window's floor in a split's pane (docs/PEEK-SPLIT.md §4c, margin-core's `window_floor`): its
    // window can't be made smaller, and a window-mode window doesn't lie under the next pane as a tile does (it's drawn
    // over it, or past the display's edge), so its pane is never laid out below it. A fixed size: its size now; a
    // resizable one: its own minimum as learnt. Nil: none (another mode's window is cut at its pane, §4b).
    func floor(of id: HostID) -> CGSize? {
        guard let h = hosts[id] else { return nil }
        // (A tile beside a windowed app: what its window has past its pane would lie over that app, on the Desktop beneath,
        // never under it: HostsMachine's 1020 pt beside Calculator, 2026-12-22. So its pane is never less than it.)
        if h.direct != nil { return desktopPage != nil && isVisible(id) && visibleHosts.count > 1 ? minimum(h) : nil }
        guard h.mode == .window, let b = sys.bounds(window: h.window) else { return nil }
        guard var size = HostLayout.windowFloor(resizable: h.resizable, size: b.size, learnt: h.windowMin) else { return nil }
        // (The two don't both fit side by side (Calculator's history opened beside HostsMachine): the tile keeps its own, as
        // it would lie over the other; the windowed app has what's left, cut past the display's edge.)
        if desktopOfPage(h) != nil, visibleHosts.count == 2, let tile = visibleHosts.first(where: { $0 !== h && $0.direct != nil }),
           let mine = h.rect, let its = tile.rect, abs(mine.minY - its.minY) < 1, let least = minimum(tile) {
            let room = mine.width + its.width - least.width
            if size.width > room, room >= 160 { size.width = room.rounded(.down) }
        }
        return size
    }

    // The visible host whose window (else whose rect) is under a point (top left), the frontmost first: a press's.
    func visibleHost(at point: CGPoint) -> HostID? {
        for h in visibleHosts.reversed() {
            if (sys.bounds(window: h.window).map { $0.intersection(frame(h)) } ?? frame(h)).contains(point) { return h.id }
        }
        return nil
    }

    // ---- what the hosting reads ----

    // Whether `id` is hosted now (opened, shown or parked).
    func isHosted(_ id: HostID) -> Bool { hosts[id] != nil }

    // How `id` is shown (nil: not hosted).
    func mode(of id: HostID) -> HostMode? { hosts[id]?.mode }

    // The window of the host shown in Margin's Space, nil if none (Margin's window is in front of it).
    var shownWindow: Int? { shown.flatMap { hosts[$0] }.flatMap { $0.phase == .shown ? $0.window : nil } }

    // The window being shown seen in Margin's Space at the page area, Margin's Space current, mid-way through its placing:
    // Margin's window opens onto it now. The placing's freeze is let go when it's the only one held (what's left isn't
    // seen: its own Space, not current, destroyed; its staying in Margin's Space checked). A failure after this says
    // loading again (giveUp, fallBack).
    private func revealNow(_ host: Host) {
        countWoken() // (a window ordered in meanwhile, the poll held off by this operation)
        // (Not Safari's: revealed at the end of its placing, as before.)
        // (Whether: the core's, host/evidence.rs `reveal_now`; its place read only when the rest allows it.)
        let early = options.revealEarly, later = isSafari(host), already = revealed == host.id
        let inPlace = early && !later && !already && sys.spaces(window: host.window) == [marginSpace]
            && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
            && sys.bounds(window: host.window).map({ HostLayout.near($0, frame(host), within: options.tolerance) }) == true
        guard core.revealNow(early: early, preparing: false, later: later, revealed: already, inPlace: inPlace) else { return }
        if freezeHolds == 1 {
            freezeHolds = 0
            revealHeld()
        }
        revealed = host.id
        // (A host coming into a layout beside the ones shown, a split's pane: revealed with the whole layout at its end, the
        // ones shown laid out again with it, under its own pane's loader until then. Only the freeze let go here.)
        if applyingLayout, loadingHeld { return }
        // (The window told first, then the loader off: the other way, the page card is a wordless loader for a frame.)
        hostedSaid = host.window
        tellHosted(host.window)
        emit(.revealed(host.id))
        say(loading: nil)
    }

    private func announceHosted() {
        sayMinimum()
        hostedTile?(shownPassesEdge)
        sayHostedWindows()
        let now = shownWindow
        guard now != hostedSaid else { return }
        hostedSaid = now
        tellHosted(now)
    }

    // Margin's window told the hosted window (it reads its bounds then, its holes with them), the bounds each visible
    // window-mode host's window had noted (`lookAtShownBounds`).
    private func tellHosted(_ number: Int?) {
        var seen: [Int: CGRect] = [:]
        for h in watchedForBounds {
            if let b = sys.bounds(window: h.window) { seen[h.window] = b }
            noteRest(h)
        }
        boundsSaid = seen
        hostedWindow?(number)
    }

    // A visible window-mode host's window sized or moved since Margin's window last read it, by its app (VoiceOver
    // Utility, the real Mac 2026-12-06: placed at 819×540, it made itself 857×553 a moment after, its top left kept; the
    // reconciler centred it again, but its hole stayed the old one, the window cut by Margin's window until the next
    // switch to it) or by anything else: Margin's window told again, its holes read again; in a split its pane's floor
    // asked again with it (`announceHosted`'s `sayMinimum`: its page lays its pane out at the window's new size). One
    // alone that still fits the page area is left where it sized itself (`inPlace`), else the reconciler centres it
    // (`frameWindow`). Not in a drag's frames, nor mid-way through a layout.
    private var boundsSaid: [Int: CGRect] = [:]
    private var watchedForBounds: [Host] {
        let visible = visibleHosts
        return (visible.isEmpty ? shown.flatMap { hosts[$0] }.map { [$0] } ?? [] : visible).filter { $0.mode == .window && $0.phase == .shown }
    }
    func windowedAppPID(_ number: Int) -> pid_t? {
        guard let host = watchedForBounds.first(where: { $0.window == number }), case .app = host.target else { return nil }
        return host.pid
    }

    // The window shown is being sized by its own app (`followSize`).
    func sizesItself(_ number: Int) -> Bool { sizingItself.flatMap { hosts[$0]?.window } == number }

    func windowDragged(pid: pid_t, window: Int, ended: Bool = false) {
        guard !liveOn, !applyingLayout, let host = watchedForBounds.first(where: { $0.window == window && $0.pid == pid }),
              case .app = host.target, host.draggedIn == nil else { return }
        host.draggedIn = windowArea(host)
        // (A window shown in Margin stays where Margin put it (Tirth, 2026-12-22): back there as soon as the drag is over,
        // at once when the press tap ended it at its first step.)
        let id = host.id
        Task {
            let until = sys.now() + 30
            while !ended, PointerWatch.buttonsDown, sys.now() < until { await sys.sleep(options.lookEvery) }
            await serial {
                guard let host = self.hosts[id], host.window == window else { return }
                host.draggedIn = nil
                guard host.phase == .shown, host.mode == .window, !self.quitting, !self.atPageArea(host) else { return }
                host.placedPage = nil
                _ = await self.placeWindow(host)
                self.lookAtShownBounds()
            }
        }
    }

    private func keepPlacement(_ host: Host, frame: CGRect, page: CGRect) -> Bool {
        guard let area = host.draggedIn, HostLayout.near(area, page, within: options.tolerance) else { return false }
        return PointerWatch.buttonsDown // (under way: never pulled at while it's held)
    }

    private func lookAtShownBounds() {
        guard !liveOn, !applyingLayout, hostedSaid != nil, hostedSaid == shownWindow else { return }
        func r(_ c: CGRect) -> String { "\(Int(c.minX)),\(Int(c.minY)) \(Int(c.width))×\(Int(c.height))" }
        var changed: [String] = []
        for h in watchedForBounds {
            guard let now = sys.bounds(window: h.window) else { continue }
            let said = boundsSaid[h.window]
            if let said, HostLayout.near(now, said, within: options.tolerance) { continue }
            changed.append("\(h.id): its window \(said.map(r) ?? "unread") → \(r(now))")
            if let said, said.size != now.size { followSize(h) }
        }
        guard !changed.isEmpty else { return }
        Diagnostics.note("host: \(changed.joined(separator: "; ")) since Margin's window read it: told again")
        hostedSaid = nil
        announceHosted()
    }

    // An app sizing its own window does it at the screen's rate (Calculator's history: 230 pt wide to 450 in 0.25 s): its
    // hole with it, in the same frame, until it's been still for a moment. By the looks alone, 0.1 s and more apart, its
    // keys were cut off as it grew (Tirth, 2026-12-22). One shown alone only: in a split its pane is laid out again for
    // its new size.
    private var sizingItself: HostID?
    private var sizedAt = 0.0
    private func followSize(_ host: Host) {
        guard visibleHosts.count < 2 else { return }
        let id = host.id, window = host.window, began = sys.now()
        sizedAt = began
        guard sizingItself == nil else { return }
        sizingItself = id
        Task {
            var steps = 0, seen = boundsSaid[window]
            while true {
                let left = min(options.sizeStill - (sys.now() - sizedAt), options.sizeFollow - (sys.now() - began))
                guard left > 0, let now = await sys.changed(window: window, from: seen, within: left) else { break }
                guard !quitting, let h = hosts[id], h.window == window, h.phase == .shown, shownWindow == window, visibleHosts.count < 2 else { break }
                seen = now
                guard !liveOn, !applyingLayout, hostedSaid == window else { continue }
                sizedAt = sys.now()
                steps += 1
                tellHosted(window)
            }
            sizingItself = nil
            if !quitting, hostedSaid == window { tellHosted(window) } // (at rest: `sizesItself` no more)
            if steps > 0, let b = sys.bounds(window: window) {
                Diagnostics.note("host: \(id): its window sized itself, its hole with it in \(steps) more steps over \(Int((sizedAt - began) * 1000)) ms: \(Int(b.width))×\(Int(b.height))")
            }
        }
    }

    // A windowed app pressed (the press tap): what it presses can size its window, and its app's own word of that comes up
    // to 0.1 s after its first step. Watched for a moment, so its hole is with it from the first.
    private var pressedWatch = false
    func windowPressed(_ window: Int) {
        guard !pressedWatch, sizingItself == nil, visibleHosts.count < 2, !liveOn, !applyingLayout, hostedSaid == window,
              watchedForBounds.contains(where: { $0.window == window }), let said = boundsSaid[window] else { return }
        pressedWatch = true
        Task {
            defer { pressedWatch = false }
            guard let now = await sys.changed(window: window, from: said, within: options.sizePressed), now.size != said.size, !quitting, sizingItself == nil,
                  !liveOn, !applyingLayout, hostedSaid == window, let host = watchedForBounds.first(where: { $0.window == window }) else { return }
            followSize(host)
            if sizingItself == host.id { tellHosted(window) }
        }
    }

    // Every visible host's window, back to front, while more than one is visible (Margin's window's holes), and once
    // ([]) when it's one again: nothing said while only one ever is. Not mid-way through a layout's change (said at
    // its end, as it is then).
    // `live`: a drag's frame (`follow`): each one's rect as the page measured it in that frame, not its window's frame yet.
    // (`midLayout`: a layout's held panes laid out again before its newcomer opens: said then, the newcomer not among
    // them yet (not shown), its pane under its own loader.)
    private func sayHostedWindows(live: HostPlacement? = nil, rects: [HostID: CGRect]? = nil, midLayout: Bool = false) {
        let liveRects = rects ?? self.liveRects
        guard !applyingLayout || midLayout, let tell = hostedWindows else { return }
        let list = visibleHosts
        let now: [HostShownWindow] = list.count > 1 ? list.map { h in
            // (Its pane, the hole; its window's frame apart: a cut pane's window is wider or taller, docs/PEEK-SPLIT.md §4b.)
            let rect = live.map { liveRects[h.id] ?? h.rect ?? $0.page } ?? (h.rect ?? frame(h))
            let window = live.map { p -> CGRect in
                var q = p
                q.page = liveRects[h.id] ?? h.rect ?? p.page
                return frame(h, q)
            } ?? frame(h)
            let under = tucked(h, at: window)
            let placed = core.layout(h.id)
            return HostShownWindow(window: h.window, rect: rect, role: placed?.role ?? h.role, z: placed?.z ?? 0, focused: h.id == shown,
                                   frame: window, tucked: under)
        } : []
        guard now != hostedWindowsSaid else { return }
        hostedWindowsSaid = now
        tell(now)
    }

    private func say(cover number: Int?) {
        guard number != coverSaid else { return }
        coverSaid = number
        cover?(number)
    }

    // (While a layout brings a host in beside the ones shown (`applyLayout`'s `deferring`), its loader stays up until the
    // whole layout is done: the ones shown are laid out again only then.)
    private var loadingHeld = false
    // (A split whose main isn't open yet: its loader kept up from main's open alone, before the layout, to the layout's
    // end, so "loading done" isn't said between main's open and its panes'. Only the loader's word: unlike
    // `loadingHeld`, main's reveal is its own as a lone show's.)
    private var loadingKept = false

    // One screen cover (`screenCover`) for every step holding it, as the freeze's holds: a full-screen entry inside a
    // launch's own cover shares it, and it's let go as the last lets go.
    private var coverHolds = 0
    private func holdCover() -> Bool {
        if coverHolds > 0 { coverHolds += 1; return true }
        guard screenCover?(true) == true else { return false }
        coverHolds = 1
        // (A freeze held already, from before the cover: let go once the cover is over the transitions, holding the
        // screen in its place.)
        if freezeHolds > 0, !freezeVirtual, coverAbove, sys.freezeLive {
            freezeVirtual = true
            revealUnderCover(since: sys.now())
        }
        return true
    }
    // The freeze under the cover let go once the cover is on the screen (`screenCoverDrawn`), looked at each half frame,
    // `coverRevealMax` at most; nothing if the cover or the holds went meanwhile (`revealHeld`, `releaseCover`).
    static let coverRevealMax: Double = 0.3
    private var coverReveal: DispatchWorkItem?
    private func revealUnderCover(since t0: Double) {
        coverReveal = nil
        guard freezeVirtual, coverHolds > 0, sys.freezeLive else { return }
        let waited = sys.now() - t0
        if screenCoverDrawn?() ?? true || waited >= Self.coverRevealMax {
            sys.reveal()
            Diagnostics.note("host: the freeze let go for the screen's cover over the transitions" + (waited > 0.001 ? " (\(Int(waited * 1000)) ms on, the cover \(screenCoverDrawn?() ?? true ? "drawn" : "NOT drawn"))" : ""))
            return
        }
        let item = DispatchWorkItem { [weak self] in self?.revealUnderCover(since: t0) }
        coverReveal = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0 / 120, execute: item)
    }
    // A reveal under the cover still to come, called off: whether there was one (the freeze is still on then).
    private func cancelCoverReveal() -> Bool {
        guard let item = coverReveal else { return false }
        item.cancel()
        coverReveal = nil
        return true
    }
    // (A cover that is only a panel, in the ordinary Spaces' tier, doesn't hide macOS's own drawing of a window going
    // into full screen or of a Space sliding: without the freeze under it, apps were seen zooming and sliding over Margin
    // (the real screen, 2026-12-17 20:21). Only a cover in its own Space over the transitions takes the freeze's place.)
    private func releaseCover() {
        guard coverHolds > 0 else { return }
        coverHolds -= 1
        guard coverHolds == 0 else { return }
        // (Holds still on the screen: frozen again for them as the cover goes, its page back under the freeze; still
        // frozen when its reveal hadn't come yet.)
        if freezeVirtual, freezeHolds > 0, cancelCoverReveal() || freezeNow() { freezeVirtual = false }
        else if cancelCoverReveal() { sys.reveal() }
        _ = screenCover?(false)
    }
    // The cover up in its own Space over the transitions.
    private var coverAbove: Bool { coverHolds > 0 && screenCoverAbove?() == true }
    // The freeze's holds held by that cover instead of a freeze (`holdFreeze`).
    private var freezeVirtual = false
    // The screen held: frozen, or under the cover over the transitions in the freeze's place.
    private var screenHeld: Bool { sys.freezeLive || (freezeVirtual && coverAbove) }
    // The freeze's holds all let go: the screen revealed (nothing to reveal under the cover).
    private func revealHeld() {
        // (Under the cover with its reveal still to come: the freeze is still on, let go now.)
        if freezeVirtual { freezeVirtual = false; if cancelCoverReveal() { sys.reveal() } } else { sys.reveal() }
    }
    private func say(loading id: HostID?) {
        if id == nil, loadingHeld || loadingKept { return }
        guard id != loadingSaid else { return }
        loadingSaid = id
        loading?(id)
    }

    // One freeze for every step holding it: a step that freezes inside another's (a give-up's close), or beside it (the
    // hosts given back at once at Margin's quit), doesn't freeze again; the screen is revealed once the last lets go.
    private func holdFreeze() -> Bool {
        if freezeHolds > 0 { freezeHolds += 1; return true }
        // (Under the cover over the transitions: held by it, not frozen, Margin's live page moving on it.)
        if coverAbove {
            freezeHolds = 1
            freezeVirtual = true
            return true
        }
        guard freezeNow() else { return false }
        freezeHolds = 1
        return true
    }
    // The screen frozen now, and when (`frozenAt`: how long the freeze has been held, `renewFreeze`).
    private var frozenAt: Double?
    private func freezeNow() -> Bool {
        guard sys.freeze() else { return false }
        frozenAt = sys.now()
        return true
    }
    // The screen frozen again under the holds there are, when the freezer's watchdog revealed it meanwhile (a step that
    // outlasted its ~1.7 s): the next moment frozen for them all, revealed as the last lets go, as before.
    private func freezeAgain() {
        guard freezeHolds > 0, !screenHeld else { return }
        if freezeNow() { freezeVirtual = false }
    }
    // A show's freeze (no cover over it: a window that isn't a Safari page's showing through Margin's page area) held
    // `freezeRenewAfter` or more, or let go by its watchdog meanwhile, at a moment of the show's when nothing on the
    // screen is on its way (Margin's Space current, the window coming in behind Margin's page, no hole for it yet): let
    // go and taken again at once, the steps after it with a whole 1.7 s of their own. Held through, a show past the
    // watchdog's 1.7 s (a pane's, Safari's toolbars made again inside it: 1.7–2.9 s, the real Mac 2026-12-20) had the
    // rest of its window's way into Margin's Space seen, then everything jump into place. What the screen shows then is
    // what it held, Margin's loader a moment on.
    static let freezeRenewAfter = 0.8
    private func renewFreeze(_ why: String) {
        guard freezeHolds == 1, !freezeVirtual, !quitting, marginSpace != 0, !sys.screenAway(),
              sys.currentSpace(onDisplayOf: marginSpace) == marginSpace else { return }
        guard sys.freezeLive else {
            if freezeNow() { Diagnostics.note("host: the screen frozen again (\(why)): its freeze's watchdog had let it go") }
            return
        }
        guard let at = frozenAt, sys.now() - at >= Self.freezeRenewAfter else { return }
        let held = ms(since: at)
        sys.reveal()
        if freezeNow() {
            Diagnostics.note("host: the freeze renewed after \(held) ms (\(why))")
        } else {
            Diagnostics.warn("host: the freeze let go after \(held) ms (\(why)) and not taken again: the rest of the show unheld")
        }
    }
    private func releaseFreeze(_ mine: Bool) {
        guard mine, freezeHolds > 0 else { return }
        freezeHolds -= 1
        if freezeHolds == 0 { revealHeld() }
    }

    // ---- a pick's hold (margin-core session/screen.rs) ----

    // The screen held from a person's pick that changes the page area's layout, every window it needs here already,
    // until its show is over and Margin's page has drawn it: taken before its row is drawn in front (the session's,
    // outside the engine's queue: it's a moment, nothing waits), its switch's own freeze inside it, let go by
    // `releasePick`. Never held while a window is opened or launched (`openNew` lets go of every one), nor past
    // `pickHoldMax` (an older one is let go at the next hold or poll: the freezer's own watchdog is 1.7 s).
    private var picks: [Int: Double] = [:] // token: when it was taken
    private var nextPick = 0
    func holdPick() -> Int? {
        dropStalePicks()
        guard holdFreeze() else { return nil }
        nextPick += 1
        picks[nextPick] = sys.now()
        return nextPick
    }
    // A pick's show is over: its hold let go once Margin's page has drawn what it picked (`untilDrawn`, when letting
    // go shows the screen).
    func releasePick(_ token: Int) async {
        guard picks.removeValue(forKey: token) != nil else { return }
        let t0 = sys.now()
        let drawn = await untilDrawn(true)
        releaseFreeze(true)
        Diagnostics.note("host: a pick's hold of the screen let go \(ms(since: t0)) ms after its show\(drawn.map { " (\($0))" } ?? "")\(freezeHolds > 0 ? ", the screen still held" : "")")
    }
    private func dropStalePicks() {
        let max = HostCore.shared.constant("pickHoldMax") ?? 1.5
        for (t, at) in picks where sys.now() - at >= max {
            picks[t] = nil
            releaseFreeze(true)
            Diagnostics.warn("host: a pick's hold of the screen held \(ms(since: at)) ms: let go")
        }
    }
    // A window to open or launch: never under a pick's hold (its own loader is what's seen).
    private func dropPicks(_ why: String) {
        if bandHeldAt != nil {
            bandHeldAt = nil
            releaseFreeze(true)
            Diagnostics.note("host: the strip's hold let go: \(why)")
        }
        guard !picks.isEmpty else { return }
        let n = picks.count
        picks = [:]
        for _ in 0..<n { releaseFreeze(true) }
        Diagnostics.note("host: \(n == 1 ? "a pick's hold" : "\(n) picks' holds") of the screen let go: \(why)")
    }

    // A switch's freeze (`frozen`: its own, taken) about to be let go, Margin's window told the new holes: held until
    // that window's page says it has drawn them (its frame with them on its way), at most `layoutDrawnWait` (the core's
    // host/layout_run.rs `hold_for_drawn`, step 8). Told is not drawn: let go at once, the frame after showed the layout
    // before around the new windows (Tirth, 2026-11-30). Only when letting it go shows the screen (inside another's
    // freeze, that one's end decides). For the switch's line: how long it waited, or that it was let go at the cap; nil:
    // no wait.
    private func untilDrawn(_ frozen: Bool) async -> String? {
        // (Its page asked only for a freeze of its own: nothing to hold otherwise.)
        guard frozen, let page = layoutDrawn?(), core.holdForDrawn(mine: frozen, holds: freezeHolds, mark: page.mark, drawn: page.drawn()) else { return nil }
        let drawn = page.drawn
        let t0 = sys.now()
        let cap = HostCore.shared.constant("layoutDrawnWait") ?? 0.25
        if await wait(cap, every: HostCore.shared.constant("layoutDrawnEvery") ?? 0.004, drawn) { return "its page drew the new holes \(ms(since: t0)) ms after" }
        return "its page didn't say it drew the new holes within \(Int(cap * 1000)) ms: let go at the cap"
    }

    // The host whose window is `number` (a Safari window the extension made: closed by its copy).
    func target(ofWindow number: Int) -> HostTarget? { hosts.values.first { $0.window == number }?.target }
    // The windows shown in Margin's page area now, back to front (a split's panes; the one shown alone): what a cover's
    // pictures are taken of (Shell `takeCoverPage`). The engine's own: Margin's window is told a layout's panes only at
    // its end, so while a split is restored it knew main alone, its first pane's hole open beside it.
    func seenWindows() -> [Int] {
        let list = visibleHosts.filter { $0.phase == .shown && $0.window > 0 }
            .sorted { (core.layout($0.id)?.z ?? 0) < (core.layout($1.id)?.z ?? 0) }
        return list.isEmpty ? (shownWindow.map { [$0] } ?? []) : list.map(\.window)
    }
    // The host of a window, with its Safari profile and its copy's id for it (a cover's picture of each pane, Shell
    // `takeCoverPage`), nil: none.
    func host(ofWindow number: Int) -> (id: HostID, profile: String?, copy: Int?)? {
        guard number > 0, let h = hosts.values.first(where: { $0.window == number && !$0.gone }) else { return nil }
        return (h.id, h.profile, h.safariWindow)
    }

    // The full-screen Space `number` (Margin's window) is in, nil if it's in none.
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? {
        guard let spaces = sys.spaces(window: number) else { return nil }
        if allowDesktop {
            guard spaces.count == 1, let id = spaces.first else { return nil }
            return HostDestination(system: sys, window: number, space: id, allowDesktop: true)?.space
        }
        return spaces.first { sys.spaceType($0) == ManagedSpace.fullScreenType }
    }

    // ---- one at a time ----

    // `held` (Margin's quit only): the operation before it waited for as it says (given whether that one is over: nil,
    // it was; else the seconds after which this one went on without it, said with what held it); nil: waited for,
    // however long.
    private func serial<T: Sendable>(planned: Bool = false, held: ((@escaping () -> Bool) async -> Double?)? = nil, what: String = #function, _ body: @escaping () async -> T) async -> T {
        let previous = tail
        let task = Task { () -> T in
            if let previous {
                if let held {
                    let ahead = TurnOver()
                    Task { await previous.value; ahead.over = true }
                    if let after = await held({ ahead.over }) {
                        Diagnostics.warn("host: \(what): the operation before it (\(self.underWayLine ?? "none under way, its turn never came")) not over within \(Int(after)) s: gone on without it")
                    }
                } else {
                    _ = await previous.value
                }
            }
            // (A switch's activation still under way: over before anything else is done, so a later one is never
            // overtaken by it.)
            if let fronting = self.fronting { await fronting.value }
            self.turns += 1
            let turn = self.turns
            self.underWay[turn] = (what, self.sys.now())
            // Gate new writes first. A drag's last AX request must finish before
            // a release, switch or return can give the same window another frame.
            for write in self.liveWrites.values { await write.value }
            self.ranSinceLook = true
            // (A person's operation: what it changes is Margin's plan; the guard's counts start again.)
            if planned { self.core.person(now: self.sys.now()) }
            self.planned = planned
            let value = await body()
            // (A window a close revealed never left under what this showed.)
            if !self.revealedWindows.isEmpty { await self.keepRevealedInFront() }
            self.settleVisible()
            self.planned = false
            self.activity()
            self.countWoken() // (a window opened to wake a profile during it)
            self.observer.sync(self.observed()) // (an app hosted or given back: followed, or not, from now)
            self.underWay[turn] = nil
            return value
        }
        tail = Task { _ = await task.value }
        return await task.value
    }

    // ---- open ----

    private func openNow(_ target: HostTarget) async -> HostResult {
        let id = target.id
        guard destination != nil else {
            return fail(id, .margin, "Margin's window isn't in the requested Space (\(marginSpace))")
        }
        if let host = hosts[id] {
            if shown == id { return .shown(id, placed: await place(host)) }
            let result = await bringIn(host, isNew: false)
            // (Quit to have no Dock icon again: opened again as a first open, below.)
            guard case .failed(.redock, _) = result, hosts[id] == nil else { return result }
        }
        // A first open: the loading animation in the page area from now, the one shown before parked first so it's
        // seen (shown again if this open fails).
        say(loading: id)
        defer { say(loading: nil) }
        var previous: Host?
        if let was = before(id) {
            // (Its cover on the screen first, not only committed: the window server takes the window away at once, while
            // Margin's commit reaches the screen a frame later; between them, a frame of the page area see-through, the
            // backdrop's grey, as a switch began, 2026-12-09.)
            await coverDrawn?()
            let t0 = sys.now()
            let parked = await retire(was) // (a window-mode one as it is: its frame is given back only with it)
            guard parked else { return fail(id, .park, "the one shown before (\(was.id)) couldn't leave Margin's Space") }
            Diagnostics.note("host: \(was.id) parked in \(ms(since: t0)) ms for \(id)'s first open")
            previous = was
        }
        var result = await openNew(target)
        // At most one fresh regular launch, then (only if that also failed) the original window route.
        for _ in 0..<2 {
            guard case .failed(.redock, _) = result, hosts[id] == nil else { break }
            if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
            result = await openNew(target)
        }
        // (Given up for another item: that one's open is next, so the one before isn't shown again in between.)
        if case .failed(let step, _) = result, let previous,
           core.showRules(superseded: step == .superseded, previousReady: previousReady(previous), isApp: true, preparing: false,
                          minimized: step == .minimized || step == .minimizedFixed || step == .outside).showPrevious {
            Diagnostics.note("host: \(previous.id) shown again after \(id)'s open failed")
            _ = await bringIn(previous, isNew: false, retrying: true)
        }
        return result
    }

    private func openNew(_ target: HostTarget) async -> HostResult {
        let id = target.id
        dropPicks("\(id)'s window is opened")
        let started = sys.now()
        var times: [String] = []
        // 1-2. the app, and its window.
        let bundle: String
        switch target {
        case .app(let b): bundle = b
        case .safariWindow: bundle = options.safariBundle
        case .browserWindow: bundle = target.chromium?.bundle ?? ""
        }
        // (The app reused as it runs, or started: the core's run, host/launch.rs. A browser whose window its copy makes,
        // Safari's or Chrome's, is never staged: its window comes when asked.)
        let stage = groupOperations != nil && options.directTiles &&
            !applyingLayout && destination == .fullScreen(marginSpace) &&
            bundle != options.safariBundle && target.chromium == nil && sys.stageLaunch(bundleId: bundle)
        let ready = await makeReady(id, bundle: bundle, wanted: openWanted, hidden: stage)
        if let waited = ready.exitsWaited { times.append("its last instance's exit waited for \(waited) ms") }
        var app: HostApp
        var startedNow = false
        let startedDocked = ready.docked
        switch ready.outcome {
        case .reused(let first):
            // An instance Margin asked to quit that hadn't (`lateQuits`), nothing of it hosted: asked again and waited for
            // behind the loader, then started anew, so the open never lands on a process about to carry out that quit.
            // Asking something: reused as it is, its question shown (the person's answer decides its quit, not Margin's).
            // Still running after `quitWait`: reused, followed (`appQuit` opens it again if it quits while shown).
            if let late = lateQuits[first.pid], late.identifies(first), launched[first.pid]?.identifies(first) == true,
               !hosts.values.contains(where: { $0.pid == first.pid }), !quitting, openWanted?() != false {
                if await sys.asking(pid: first.pid, window: 0) == false {
                    let t0 = sys.now()
                    _ = sys.terminate(pid: first.pid)
                    _ = await wait(options.quitWait, every: options.lookEvery) {
                        !self.sys.processRuns(pid: first.pid) || self.quitting || self.openWanted?() == false
                    }
                    if !sys.processRuns(pid: first.pid) {
                        lateQuits[first.pid] = nil
                        launched[first.pid] = nil
                        saveMarker()
                        Diagnostics.note("host: \(id): its instance Margin asked to quit before (pid \(first.pid)) asked again: quit \(ms(since: t0)) ms on, started anew")
                        if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
                        return await openNew(target)
                    }
                    Diagnostics.note("host: \(id): its instance Margin asked to quit before (pid \(first.pid)) asked again, still running \(ms(since: t0)) ms on: reused")
                    if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
                } else {
                    lateQuits[first.pid] = nil
                }
            }
            // (An app the person opened is hosted as it is: never started again or quit, its Dock icon left.)
            app = first
            if case .safariWindow = target, let pending = enteringSafari, pending.identifies(first) {
                enteringSafari = nil
                startedNow = true
                times.append("launched before its window was asked (at Margin's start)")
                if sys.isHidden(pid: first.pid) == true { _ = sys.unhide(pid: first.pid) }
            }
        case .failed(.superseded):
            return .failed(.superseded, "another item was picked")
        case .failed(.notStarted):
            return fail(id, .launch, "\(bundle) couldn't be started \(ready.docked ? "with its Dock icon" : "with no Dock icon")")
        case .failed(.noProcess):
            return fail(id, .launch, "\(bundle) didn't start within \(Int(options.launchWait)) s")
        case .launched(let found):
            app = found
            startedNow = true
            let policy = sys.policy(pid: app.pid)
            let docked = ready.docked
            times.append("launch \(ms(since: started)) (\(policy == .accessory ? "no Dock icon" : docked ? (hidesFromDock() ? "with its Dock icon: it goes full screen only so" : "with its Dock icon: apps aren't hidden from the Dock") : "policy \(policy.map { "\($0)" } ?? "unknown")"))")
        }

        let windowStarted = sys.now()
        if let previous = failedPlacements[app.pid] {
            // A first click while the window is still settling (or asking a
            // question) must not turn every later retry into an outside open.
            if startedNow || !previous.app.identifies(app) || sys.now() - previous.at > options.returnsWithin {
                failedPlacements[app.pid] = nil
            } else if case .app = target, !quitting, openWanted?() != false,
                      let window = await soleDocument(app), window.number == previous.window,
                      let dest = destination, launchSource(window.number, pid: app.pid, in: dest) != nil,
                      sys.isHidden(pid: app.pid) == false, !sys.screenAway(), !isHosted(window: window.number),
                      !quickWindows.contains(window.number), revealedWindows[window.number] == nil,
                      !quitting, openWanted?() != false, sys.now() - previous.at <= options.returnsWithin,
                      failedPlacements[app.pid]?.window == previous.window {
                // Use the checked window directly. A second search could
                // reopen the app or adopt a different document.
                failedPlacements[app.pid] = nil
                launched[app.pid] = app
                let host = Host(model: core, app: appKey(target), id: id, target: target, pid: app.pid,
                                window: window.number, launchedByMargin: true, madeByMargin: false)
                host.bundleId = bundle
                host.appLaunchedAt = app.launchedAt
                host.docked = startedDocked
                host.mode = window.canFullScreen ? .fullScreen : .window
                host.resizable = window.resizable
                Diagnostics.note("host: \(id): retrying the same launch after a failed placement")
                return await opened(host, started: started, times: times)
            }
        }
        let launchedByMargin = launched[app.pid] != nil
        // Never assign a person's whole process. The explicit card can lend
        // one eligible window through its own, newly created native tile.
        guard launchedByMargin, launched[app.pid]?.identifies(app) == true else {
            // An app the person started that runs with no window at all (a menu bar app, or one whose windows were all
            // closed: HostsMachine, the real Mac 2026-12-18 10:17:47, "already open outside Margin" at its open and at each
            // press of Open in Margin, until it was quit): no window of the person's to take (decisions/2026-12-07-
            // outside-apps.md: "an app running with no window: Margin's reopen makes one"). Asked to reopen, as a click on
            // its Dock icon asks, under the cover, and the one window that brings borrowed as Open in Margin borrows one:
            // never its process (no assignment, no hide, no quit), given back to its Desktop as the row closes.
            if case .app = target, options.directTiles, case .fullScreen = destination, !quitting, openWanted?() != false,
               app.identifies(sys.app(pid: app.pid)), await windowless(app) {
                let covered = holdCover()
                defer { if covered { releaseCover() } }
                if let window = await reopenedWindow(app, id: id) {
                    takingOutside = nil
                    let host = Host(model: core, app: appKey(target), id: id, target: target, pid: app.pid,
                                    window: window.number, launchedByMargin: false, madeByMargin: false)
                    host.borrowed = app
                    host.reopenedLoan = true
                    host.bundleId = bundle
                    host.appLaunchedAt = app.launchedAt
                    host.resizable = window.resizable
                    times.append("its app ran with no window: reopened")
                    return await opened(host, started: started, times: times)
                }
            }
            if takingOutside == id, case .app = target, app.identifies(sys.app(pid: app.pid)) {
                if options.directTiles, case .fullScreen = destination, !quitting,
                   let window = await soleDesktopWindow(app), window.canFullScreen,
                   openWanted?() != false, sys.isHidden(pid: app.pid) == false {
                    takingOutside = nil
                    let host = Host(model: core, app: appKey(target), id: id, target: target, pid: app.pid,
                                    window: window.number, launchedByMargin: false, madeByMargin: false)
                    host.borrowed = app
                    host.bundleId = bundle
                    host.appLaunchedAt = app.launchedAt
                    host.resizable = window.resizable
                    return await opened(host, started: started, times: times)
                }
                if !quitting, openWanted?() != false, app.identifies(sys.app(pid: app.pid)) {
                    _ = await sys.frontmost(pid: app.pid)
                }
            }
            return fail(id, .outside, "\(bundle) is already open outside Margin. Its windows were left in place.")
        }
        if assignments[app.pid]?.hidden == true, await !showProcess(app.pid) {
            return fail(id, .windowMode, "\(bundle) couldn't be shown again")
        }
        var number: Int?
        if case let (profile, role)? = target.copyWindow {
            // A window of Margin's own in Safari: asked of its extension, known as the window that wasn't there before.
            // Chrome's and Edge's the same way (its item's own window, `requestBrowserWindow`), its copy linked by the
            // session before the open; Safari's own steps (its toolbar setting, its startup question) are Safari's only.
            let chromium = target.chromium
            let name = chromium == nil ? "Safari" : HostEngine.browserName(chromium!.browser)
            if !launchedByMargin, chromium == nil {
                switch sys.safariAutoShowsToolbar() {
                case false?: Diagnostics.note("host: Safari's own AutoShowToolbarInFullScreen is off: its toolbar shows over the page in full screen (known gap; its setting is left as it is)")
                case nil: Diagnostics.note("host: Safari's AutoShowToolbarInFullScreen didn't read: its own setting decides whether its toolbar shows")
                default: break
                }
            }
            let linked = chromium != nil ? true : await safariLinked?(profile) ?? true
            // A restored tab can ask about access while the link or its first
            // snapshot is arriving. Don't create another window under the dialog.
            let firstSafari = chromium == nil && role == .main && launchedByMargin &&
                !hosts.values.contains(where: { $0.pid == app.pid })
            if firstSafari, let failure = await safariStartupQuestion(app, id: id) { return failure }
            if !linked {
                if startedNow { await quitApp(app.pid, bundle: bundle) }
                return fail(id, .window, "Safari's extension didn't link")
            }
            // Every window Safari has now, on every Space (the window server's), and the ones Accessibility lists: read
            // before the ask, so the window it makes is the one that wasn't there.
            let before = Set((serverList(pid: app.pid) ?? []).map(\.number)).union((await sys.windows(pid: app.pid) ?? []).map(\.number))
            // Its new window comes on Margin's Space as a normal window, or in a full-screen Space of its own, before
            // Margin takes it in: covered from the ask, Margin's live page on the cover (the real screen, 2026-12-17:
            // Safari's window seen whole on Margin's Space for 0.2 s before the entry's cover went up).
            // A question Safari puts up meanwhile is never under it (read every half second, and before its own wait).
            // (A hosted window showing through Margin's page area, as main does under a preview card's first window: a
            // picture of its page taken first, for the cover to hold it as it is, `prepareScreenCover`; else no cover, and
            // Safari's new full-screen Space and its Desktop were seen, ~2 s, decisions/2026-12-19-first-card-under-cover.md.)
            func mayCoverSafari() -> Bool {
                options.directTiles && groupOperations != nil &&
                    !quitting && destination == .fullScreen(marginSpace) && !sys.screenAway() &&
                    sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
            }
            if mayCoverSafari(), coverHolds == 0, let prepare = prepareScreenCover { await prepare() }
            var safariCovered = mayCoverSafari() && holdCover()
            if !safariCovered, role != .main || hosts.values.contains(where: { $0.pid == app.pid && $0.phase == .shown }) {
                let why = !mayCoverSafari() ? "not in Margin's full-screen Space now (\(sys.screenAway() ? "away" : "current \(sys.currentSpace(onDisplayOf: marginSpace) ?? 0)"))" : "the cover refused"
                Diagnostics.note("host: \(id): its window asked for with no screen cover: \(why)")
            }
            var safariAskRead = sys.now()
            func uncoverSafari() { if safariCovered { safariCovered = false; releaseCover() } }
            func uncoverSafariIfAsking() async {
                guard safariCovered else { return }
                safariAskRead = sys.now()
                if await sys.asking(pid: app.pid, window: 0) == true { uncoverSafari() }
            }
            defer { uncoverSafari() }
            // (A card's or a pane's window: asked for in its role, kept apart from the profile's main one.)
            let ask: ((String?) async -> HostSafariWindow?)? = if let chromium {
                requestBrowserWindow.map { r in { await r($0, chromium.item) } }
            } else {
                role == .main ? requestSafariWindow : requestRoleWindow.map { r in { await r($0, role) } }
            }
            guard let request = ask, let asked = await request(profile) else {
                uncoverSafari()
                if firstSafari, let failure = await safariStartupQuestion(app, id: id) { return failure }
                if startedNow { await quitApp(app.pid, bundle: bundle) }
                // (Given up because another item was picked meanwhile (the session's "given up (no longer wanted)"): the
                // next open follows, so the one shown before isn't shown again and its app brought in front in between.
                // Said as a failure, it was: Safari's activation then landed in the next switch and macOS slid the
                // display off Margin's Space for ~0.4 s (the real screen, 2026-12-11, a profile not linked yet passed
                // over while switching spaces fast).)
                if openWanted?() == false {
                    Diagnostics.note("host: \(id): its window's ask given up: another item was picked")
                    return .failed(.superseded, "another item was picked")
                }
                return fail(id, .window, "\(name)'s extension wasn't asked for a window (no link)")
            }
            var seen = 0
            let requestedAt = sys.now()
            var checkedAX = false
            _ = await wait(options.windowWait, every: options.every) {
                if safariCovered, self.sys.now() - safariAskRead >= 0.5 { await uncoverSafariIfAsking() }
                (number, seen) = self.newSafariWindow(pid: app.pid, before: before, near: asked.bounds)
                if number == nil, seen == 0, firstSafari, !checkedAX,
                   self.sys.now() - requestedAt >= self.options.memberWait, let bounds = asked.bounds {
                    checkedAX = true
                    number = await self.confirmNewSafariDocument(app, before: before, matching: bounds)
                }
                return number != nil || self.quitting || self.openWanted?() == false
            }
            // Also cover a question raised by making the window itself. An
            // unanswered dialog keeps its parent, even if no document was found.
            await uncoverSafariIfAsking()
            if firstSafari, let failure = await safariStartupQuestion(app, id: id) {
                emit(.releasedSafariWindow(profile, role, asked.id))
                return failure
            }
            guard let window = number else {
                await closeAskedSafariWindow(asked.id, profile: profile, pid: app.pid, number: nil, why: "its window wasn't found")
                if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
                if startedNow { await quitApp(app.pid, bundle: bundle) }
                return fail(id, .window, seen > 1 ? "\(seen) new \(name) windows within \(Int(options.windowWait)) s, none told apart by the copy's bounds"
                                                  : "no new \(name) window in the window server's list within \(Int(options.windowWait)) s")
            }
            times.append("window \(ms(since: windowStarted)) (by the window server)")
            let host = Host(model: core, app: appKey(target), id: id, target: target, pid: app.pid, window: window, launchedByMargin: launchedByMargin, madeByMargin: !launchedByMargin, safariWindow: asked.id)
            host.appLaunchedAt = app.launchedAt
            host.bundleId = bundle
            return await opened(host, started: started, times: times)
        }
        // Its main window as Accessibility lists it (the current Space's), else its front window by the window server
        // (on another Space, where Accessibility can't see it): at once for an app the person opened, after a moment for
        // one Margin started (its window may still be coming). Never a minimized one.
        let personal = !launchedByMargin
        var isApp = false
        if case .app = target { isApp = true }
        let dashboard = isApp && startedNow ? sys.dashboardURL(app) : nil
        var info: HostWindow?
        var minimizedOnly = false
        var minimizedWindow: Int? // (its first minimized window, when it has only those: the card's to bring back)
        var rule: HostWindowChoice.Rule?
        // (When the window server first listed a window of it, and Accessibility first did: said with its window's time.)
        var serverSeenAt: Double?, axSeenAt: Double?
        // (Given up for another item picked meanwhile: an app's own open only, never while made ready out of sight.)
        var givenUp = false
        var reopensSent: UInt32 = 0 // (a window found after one may be the reopen's, not the person's: `asks_first`)
        let wanted = isApp ? openWanted : nil
        // (Its reads wait 0.2 s at most while its first window is waited for: Mail's window, listed by the window server
        // at 1.0 s, was chosen at 2.0 s, Accessibility's reads of the still-launching app each waiting their 1 s.)
        if startedNow { sys.launching(pid: app.pid, for: options.windowWait) }
        defer { if startedNow { sys.launching(pid: app.pid, for: 0) } }
        // The order of the evidence, its time gates and the reopen ladder after the wait: the core's (host/acquire.rs);
        // what's read and done: here.
        func beginSearch() -> UInt64 {
            var waits = options
            // Give a staged launch until the existing first reopen gate
            // to publish a window. A window ends the wait immediately.
            if stage && startedNow {
                waits.unhideWait = max(waits.unhideWait, waits.reopenAfter)
                waits.reopenAfter = waits.unhideWait + options.unhideWait
            }
            return core.acquireBegin(isApp: isApp, personal: personal, checksWanted: wanted != nil, waits: waits, now: sys.now())
        }
        // Some apps activate themselves during restoration. Cover our own
        // loading page, on its display, from the launch: an app restoring a
        // full-screen window makes its own Space at once, and macOS slides
        // there before the window is even listed (GitHub Desktop, the real
        // screen, 2026-12-17 18:43: covered at 0.9 s, its slide seen first).
        // Held for the first window (`launchCoverWait` at most), then
        // `tileMoveWait` past it; Margin's live page on it, the theme's
        // loader moving. Dropped before a question or any failure.
        var covered = false, triedCover = false, coverSawWindow = false
        var coverUntil = 0.0, coverAskRead = 0.0
        func uncoverLaunch() {
            if covered { releaseCover(); covered = false }
        }
        defer { uncoverLaunch() }
        var run = beginSearch()
        var waitedForAnswer = false, leftQuestion = false
        let looked = sys.now()
        reading: while true {
            let pid = app.pid
            let candidates = hostable(pid: pid) { self.isHosted(window: $0) }
            if !candidates.isEmpty, !personal, serverSeenAt == nil { serverSeenAt = sys.now() }
            if stage, startedNow, !triedCover, !quitting, wanted?() != false,
               !sys.screenAway(), sys.currentSpace(onDisplayOf: marginSpace) == marginSpace,
               app.identifies(launched[pid]), app.identifies(sys.app(pid: pid)) {
                triedCover = true
                coverUntil = sys.now() + options.launchCoverWait
                covered = holdCover()
            }
            if covered, !coverSawWindow, !candidates.isEmpty {
                coverSawWindow = true
                coverUntil = max(coverUntil, sys.now() + options.tileMoveWait)
            }
            // (A question the launching app puts up is never under the cover: read every half second while it's up.)
            if covered, sys.now() - coverAskRead >= 0.5 {
                coverAskRead = sys.now()
                if await sys.asking(pid: pid, window: 0) == true { uncoverLaunch() }
            }
            if covered, sys.now() > coverUntil || sys.screenAway() {
                uncoverLaunch()
            }
            let owners = isApp && !personal ? sys.fullScreenSpaceOwners() : nil
            var facts: [String: Any] = [
                "now": sys.now(), "wanted": wanted?() ?? true, "runs": sys.processRuns(pid: pid), "hidden": coreOptional(sys.isHidden(pid: pid)),
                "ownersKnown": owners != nil,
                "candidates": candidates.map { w -> [String: Any] in
                    let spaces = sys.spaces(window: w.number) ?? []
                    var j = w.coreJSON
                    j["inSpace"] = !spaces.isEmpty
                    j["ownFullScreen"] = owners.map { o in spaces.contains { $0 != self.marginSpace && o[$0] == pid } } ?? false
                    return j
                },
            ]
            var listed: [HostWindow] = []
            var one: HostWindow?
            while true {
                let step = core.acquireNext(run, facts: facts)
                switch step["step"] as? String {
                case "readListed":
                    listed = (await sys.windows(pid: pid) ?? []).filter { !self.isHosted(window: $0.number) }
                    if !listed.isEmpty, axSeenAt == nil { axSeenAt = sys.now() }
                    let main = await sys.mainWindow(pid: pid)
                    facts["listed"] = listed.map { [$0.number, $0.minimized] as [Any] }
                    facts["main"] = coreOptional(main)
                    facts["focused"] = coreOptional(main == nil ? await sys.focusedWindow(pid: pid) : nil)
                case "readOne":
                    let n = (step["window"] as? NSNumber)?.intValue ?? 0
                    one = await sys.window(pid: pid, number: n)
                    facts["one"] = coreOptional(one?.minimized)
                case "unhide":
                    let taken = sys.unhide(pid: pid)
                    facts["unhid"] = taken
                    if step["ladder"] as? Bool == true {
                        Diagnostics.note("host: \(id): no window it can host → unhide\(taken ? "" : " (not sent)") (\(HostReconciler.budget(of: .unhide) - 1 - ((step["reopened"] as? NSNumber)?.intValue ?? 0)) left)")
                    } else if taken {
                        Diagnostics.note("host: \(id): its app hidden with no window yet: unhidden")
                    }
                case "reopen":
                    // A disappearing first surface is often the transition
                    // to a restored full-screen tile. Never duplicate it.
                    if stage, startedNow, serverSeenAt != nil, step["ladder"] as? Bool != true {
                        facts["reopened"] = false
                        continue
                    }
                    // (The cover kept through a reopen: it's dropped before a question, below, not before the ask.)
                    // Some hidden launches create nothing before their first activation. Reuse
                    // the existing no-window gate. Only the active selection may take focus.
                    if startedNow, isApp, candidates.isEmpty, serverSeenAt == nil {
                        let current = !quitting && wanted?() != false && !sys.screenAway()
                            && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
                        if current, !waitedForAnswer, step["ladder"] as? Bool != true, app.matches(sys.app(pid: pid)) {
                            // An accessory launch can report visible while neither
                            // Accessibility nor the server lists a window. Ask
                            // once before a reopen could create a second document.
                            if launched[pid]?.identifies(app) == true {
                                _ = await sys.setHidden(false, for: app)
                                guard !quitting, wanted?() != false, app.identifies(sys.app(pid: pid)) else {
                                    facts["reopened"] = false
                                    continue
                                }
                            }
                            // (Activated with no window, an app can restore it into a full-screen Space of its own,
                            // and macOS slides the display there before Margin takes it in: Music, seen outside, then
                            // sliding into Margin (the real screen, 2026-12-17 18:18). Covered from the ask, Margin's
                            // picture held over every Space until it's placed, as a staged launch's window is; let go
                            // as that one is, or in twice its time if no window comes.)
                            if groupOperations != nil, options.directTiles,
                               destination == .fullScreen(marginSpace), app.identifies(launched[pid]) {
                                if !covered {
                                    triedCover = true
                                    coverSawWindow = false
                                    coverUntil = sys.now() + options.launchCoverWait
                                    covered = holdCover()
                                } else {
                                    coverUntil = max(coverUntil, sys.now() + options.tileMoveWait * 2)
                                }
                            }
                            let coveredAsk = covered
                            _ = await sys.frontmost(pid: pid)
                            Diagnostics.note("host: \(id): no window at first reopen, requested activation\(coveredAsk ? " (the screen covered)" : "")")
                        }
                        if app.matches(sys.app(pid: pid)), await sys.asking(pid: pid, window: 0) == true {
                            // Don't spend the first-window budget while the person reads an alert.
                            // One bounded wait, with no repeated window-server scans or reopens.
                            if current, !waitedForAnswer {
                                waitedForAnswer = true
                                uncoverLaunch()
                                core.acquireEnd(run)
                                if await answeredStartupQuestion(app) {
                                    run = beginSearch()
                                    continue reading
                                }
                                leftQuestion = true
                                givenUp = quitting || wanted?() == false
                                break reading
                            }
                            facts["reopened"] = false
                            continue
                        }
                        if waitedForAnswer || quitting || wanted?() == false || !app.matches(sys.app(pid: pid)) ||
                            !hostable(pid: pid, excluded: { self.isHosted(window: $0) }).isEmpty {
                            facts["reopened"] = false
                            continue
                        }
                    }
                    let sent = sys.reopen(pid: pid)
                    facts["reopened"] = sent
                    if sent { reopensSent += 1 }
                    let left = HostReconciler.budget(of: .reopen) - 1 - ((step["reopened"] as? NSNumber)?.intValue ?? 0)
                    if step["ladder"] as? Bool == true {
                        Diagnostics.note("host: \(id): no window it can host → reopen\(sent ? "" : " (not sent)") (\(left) left)")
                    } else {
                        Diagnostics.note("host: \(id): running with no window \(ms(since: looked)) ms into its open → reopen\(sent ? "" : " (not sent)") (\(left) left)")
                    }
                case "wait":
                    await sys.sleep((step["every"] as? NSNumber)?.doubleValue ?? options.every)
                    continue reading
                case "found":
                    number = (step["window"] as? NSNumber)?.intValue
                    let r = step["rule"] as? String ?? ""
                    rule = r == "fullScreen" ? .fullScreen : HostWindowChoice.Rule(core: r)
                    info = listed.first { $0.number == number && !$0.minimized } ?? (one?.number == number ? one : nil)
                    break reading
                case "givenUp":
                    givenUp = true
                    break reading
                default: // ("noWindow")
                    minimizedOnly = step["minimizedOnly"] as? Bool == true
                    if minimizedOnly { minimizedWindow = listed.first { $0.minimized }?.number }
                    break reading
                }
            }
        }
        // (Its search over with a question up, the question may be what it found: never under the cover.)
        if covered, await sys.asking(pid: app.pid, window: 0) == true { uncoverLaunch() }
        // Another item picked while its window was awaited (or just as it was found): given up, nothing hosted. An app
        // Margin started for it, with nothing of it hosted, is asked to quit and not waited for (Tirth, 2026-11-20: an
        // app only passed over holds no memory), as a row's close asks it: the next open goes on at once, and an open of
        // this app meanwhile waits for that exit (`makeReady`). The person's own app is left as it is.
        if isApp, startedNow, number == nil, sys.processRuns(pid: app.pid) {
            // A question can outlive the open. Never quit its process at timeout or on cancellation.
            let same = app.matches(sys.app(pid: app.pid))
            if same, !waitedForAnswer { leftQuestion = await sys.asking(pid: app.pid, window: 0) == true }
            if !same || leftQuestion || waitedForAnswer {
                if app.matches(launched[app.pid]) {
                    launched[app.pid] = nil
                    saveMarker()
                }
                if givenUp || quitting || wanted?() == false { return .failed(.superseded, "another item was picked") }
                return fail(id, .window, leftQuestion && same ? "\(bundle) needs an answer in the app. Answer it, then try again."
                                                             : "\(bundle) did not provide a main window")
            }
        }
        if givenUp {
            let quits = launchedByMargin && !hosts.values.contains(where: { $0.pid == app.pid })
            if quits { askQuitWatched(app.pid, bundle: bundle, id: id) }
            Diagnostics.note("host: \(id): its open given up \(ms(since: started)) ms in: another item was picked\(quits ? " (pid \(app.pid) asked to quit, not waited for)" : "")")
            return .failed(.superseded, "another item was picked")
        }
        guard let window = number else {
            if isApp, !sys.processRuns(pid: app.pid) {
                // A short-lived app can exit before its termination observer is
                // registered. Don't retain that process id for cleanup at quit.
                appQuit(app.pid)
                if let dashboard, serverSeenAt == nil, sys.now() - windowStarted < 3 {
                    if let next = await dashboardReplacement(app, at: dashboard) {
                        // The agent started the successor. Borrow its one new window, never own the service: lent as
                        // Open in Margin lends a window (`borrowed`), a tile of its own in the single Space, its process
                        // never assigned nor quit.
                        let host = Host(model: core, app: appKey(target), id: id, target: target, pid: next.app.pid,
                                        window: next.window.number, launchedByMargin: false, madeByMargin: false)
                        host.borrowed = next.app
                        host.bundleId = bundle
                        host.appLaunchedAt = next.app.launchedAt
                        host.mode = next.window.canFullScreen ? .fullScreen : .window
                        host.resizable = next.window.resizable
                        times.append("dashboard handed off from pid \(app.pid) to \(next.app.pid)")
                        return await opened(host, started: started, times: times)
                    }
                    if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
                }
                // (An app that starts itself again as it starts, an update's relaunch: its new process Margin's launch, its
                // window waited for as this open's. Discord at its launch, the real Mac 2026-12-18 11:11:02: given up here,
                // its new process's window then on the Desktop, the screen taken there. Twice in turn at most.)
                // (Never a launcher's: its successor is its dashboard's or nothing, `dashboardReplacement` above.)
                if case .app = target, dashboard == nil, startedNow || launchedByMargin, relaunchesFollowed[id, default: 0] < 2,
                   let next = await relaunchedSuccessor(of: app, while: { self.openWanted?() != false }) {
                    let depth = relaunchesFollowed[id, default: 0]
                    relaunchesFollowed[id] = depth + 1
                    defer { relaunchesFollowed[id] = depth == 0 ? nil : depth }
                    takeRelaunch(next, id: id)
                    await marginSpaceBack(id, "as its app started again")
                    return await openNew(target)
                }
                if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
                return fail(id, .window, "\(bundle) exited before opening a window")
            }
            // (Only minimized windows: not a failure the person is left with: Margin's window says so, with Show it here when
            // Accessibility can bring the window back (margin-core session/minimized.rs). The app left running, whoever
            // started it: its window is what's wanted back.)
            if minimizedOnly, let m = minimizedWindow {
                let restorable = await sys.canRestore(pid: app.pid, window: m)
                return fail(id, restorable ? .minimized : .minimizedFixed, "\(bundle) has only minimized windows\(restorable ? "" : " (Accessibility can't bring them back)")")
            }
            // (An app Margin started that has no host: quit, as a first open's own launch is; one left running by an open
            // given up included.)
            if startedNow || (launchedByMargin && isApp && !hosts.values.contains(where: { $0.pid == app.pid })) { await quitApp(app.pid, bundle: bundle) }
            if personal { return fail(id, .window, minimizedOnly ? "\(bundle) has only minimized windows: left as they are" : "\(bundle) is open with no window Margin can host") }
            return fail(id, .window, "no window within \(Int(options.windowWait)) s")
        }
        // (An app the person opened, the window found theirs, this open asking first: nothing taken; Margin's window says
        // it's open outside Margin, with Open in Margin, whose open takes it as before (host/acquire.rs `asks_first`).)
        if openAsksFirst == id, margin_acquire_asks_first(true, personal, reopensSent) {
            return fail(id, .outside, "\(bundle) is open outside Margin (its window \(window)): asked first, nothing taken")
        }
        // Some apps restore directly into full screen with a sheet attached
        // to the document. A zero-window prompt check cannot see that sheet.
        // Leave the previous selection intact until the guest is ready.
        if isApp, startedNow, launchedByMargin, options.directTiles,
           groupOperations != nil, case .fullScreen(let shell) = destination,
           let refusal = await restoredQuestion(app, id: id, document: window, shell: shell, waited: waitedForAnswer,
                                                beforeQuestion: uncoverLaunch) {
            return refusal
        }
        let seen = [serverSeenAt.map { "the window server listed one at \(Int((($0 - windowStarted) * 1000).rounded()))" }, axSeenAt.map { "Accessibility at \(Int((($0 - windowStarted) * 1000).rounded()))" }].compactMap { $0 }
        times.append("window \(ms(since: windowStarted))\(info == nil ? " (by the window server: on another Space)" : "")\(personal ? ", an app the person opened" : "")\(seen.isEmpty ? "" : " (\(seen.joined(separator: ", ")))")")
        if let rule { Diagnostics.note("host: \(id): its window \(window) chosen as \(rule.rawValue)") }
        let host = Host(model: core, app: appKey(target), id: id, target: target, pid: app.pid, window: window, launchedByMargin: launchedByMargin, madeByMargin: false)
        host.bundleId = bundle
        host.appLaunchedAt = app.launchedAt
        host.docked = startedDocked
        host.dockTrial = startedNow && ready.trial
        host.freshLaunch = startedNow && launchedByMargin
        host.startedDocked = startedDocked
        if case .app = target {
            if let info { host.mode = info.canFullScreen ? .fullScreen : .window; host.resizable = info.resizable } else { host.unseen = true }
            host.launchSurface = launchedByMargin && info.map { !$0.resizable } == true
        }
        if covered, info?.modal == true || info?.minimized == true || host.fixedLauncher { uncoverLaunch() }
        return await opened(host, started: started, times: times, freshApp: startedNow)
    }

    private func restoredQuestion(_ app: HostApp, id: HostID, document: Int, shell: UInt64, waited: Bool, beforeQuestion: () -> Void) async -> HostResult? {
        let pid = app.pid
        guard let places = sys.spaces(window: document), places.count == 1, let source = places.first,
              source != shell, sys.spaceType(source) == ManagedSpace.fullScreenType,
              app.identifies(launched[pid]), !hosts.values.contains(where: { $0.pid == pid }),
              sys.windowOwner(document) == pid, await sys.asking(pid: pid, window: document) == true else { return nil }
        beforeQuestion()
        let tile = sys.tiles(of: source)?.first
        func visible() -> Bool {
            guard let tile, !sys.screenAway(), app.identifies(launched[pid]), app.identifies(sys.app(pid: pid)),
                  sys.frontApp() == pid, sys.nativeSpaces(source: source, shell: shell)?.current == source,
                  ownsNativeDocument(pid: pid, number: document, source: source, tile: tile),
                  let state = sys.windowOnScreen(document) else { return false }
            return state.onScreen && state.alpha > 0
        }
        Diagnostics.note("host: \(id): restored document has a startup question")
        if !waited, visible(), await answeredStartupQuestion(app, window: document, stillHere: visible), visible() {
            return nil
        }
        if app.identifies(launched[pid]), !hosts.values.contains(where: { $0.pid == pid }) {
            launched[pid] = nil
            saveMarker()
        }
        if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
        return fail(id, .window, "The app needs an answer. Respond in the app, then try again.")
    }

    // Only the first main window of a launch we still own. Safari may ask for
    // site access before it has a host. Never move the dialog, press a button,
    // or activate Safari over somebody else's work. Let Safari present it.
    private func safariStartupQuestion(_ app: HostApp, id: HostID) async -> HostResult? {
        let pid = app.pid
        func sameLaunch() -> Bool {
            app.identifies(launched[pid]) && app.identifies(sys.app(pid: pid)) &&
                !hosts.values.contains(where: { $0.pid == pid })
        }
        guard sameLaunch(), await sys.asking(pid: pid, window: 0) == true, sameLaunch() else { return nil }
        Diagnostics.note("host: \(id): Safari is asking a question during startup")
        let front = sys.frontApp()
        if !quitting, openWanted?() != false, !sys.screenAway(), front == ownPid || front == pid {
            if sys.isHidden(pid: pid) == true { _ = sys.unhide(pid: pid) }
            if front == ownPid { _ = await sys.frontmost(pid: pid) }
            if sameLaunch(), await answeredStartupQuestion(app, requirePanel: true), sameLaunch() { return nil }
        }
        // The dialog may still be pending when Margin quits or another tab wins.
        if app.identifies(launched[pid]), !hosts.values.contains(where: { $0.pid == pid }) {
            launched[pid] = nil
            saveMarker()
        }
        if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
        return fail(id, .safariQuestion, "Safari needs an answer. Open Safari to respond, then try again.")
    }

    // While the dialog owns the keys, watch only its app. Stop on cancellation, exit or
    // timeout. A transiently unreadable alert is never taken as permission to quit.
    private func answeredStartupQuestion(_ app: HostApp, requirePanel: Bool = false, window: Int = 0,
                                         stillHere: () -> Bool = { true }) async -> Bool {
        let panelBy = sys.now() + options.forwardWait
        let until = sys.now() + options.startupQuestionWait
        while !quitting, openWanted?() != false, sys.now() < until {
            await sys.sleep(0.2)
            guard !quitting, openWanted?() != false, app.matches(sys.app(pid: app.pid)), stillHere() else { break }
            if await sys.asking(pid: app.pid, window: window) == false {
                return !quitting && openWanted?() != false && app.matches(sys.app(pid: app.pid))
            }
            // An app-modal AX window can have no Space and no visible panel.
            // Don't hold the launch for the whole answer timeout in that case.
            if requirePanel, sys.now() >= panelBy,
               sys.serverWindows(pid: app.pid)?.contains(where: {
                   $0.onScreen && $0.alpha > 0 && $0.layer == Int(CGWindowLevelForKey(.modalPanelWindow))
               }) != true { return false }
        }
        return false
    }

    // A dashboard may ask its agent for a fresh process and exit before creating a window.
    // No relaunch or reopen here. Only the verified, freshly started copy can continue this open.
    private func dashboardReplacement(_ first: HostApp, at url: URL) async -> (app: HostApp, window: HostWindow)? {
        guard let launch = first.launchedAt else { return nil }
        let until = sys.now() + 3
        var successor: HostApp?
        while !quitting, openWanted?() != false, sys.now() < until {
            let live = liveInstances(of: first.bundleId)
            if let next = live.first {
                guard live.count == 1, next.pid != first.pid, let date = next.launchedAt,
                      date > launch, date - launch <= 5, !core.exitsHas(next.pid), launched[next.pid] == nil,
                      !hosts.values.contains(where: { $0.pid == next.pid }) else { return nil }
                if let successor {
                    guard successor.matches(next) else { return nil }
                } else {
                    guard sys.dashboardURL(next) == url else { return nil }
                    successor = next
                }
                let candidates = hostable(pid: next.pid) { _ in false }
                if candidates.count > 1 { return nil }
                if let n = candidates.first?.number, let window = await sys.window(pid: next.pid, number: n) {
                    guard !window.modal, !window.minimized, !window.fullScreen, window.resizable, window.zoomable,
                          window.role == "AXWindow/AXStandardWindow",
                          await sys.asking(pid: next.pid, window: n) == false else { return nil }
                    let current = liveInstances(of: first.bundleId)
                    guard !quitting, openWanted?() != false, current.count == 1, next.matches(current.first),
                          hostable(pid: next.pid, excluded: { _ in false }).map(\.number) == [n],
                          sys.windowOwner(n) == next.pid, let spaces = sys.spaces(window: n), spaces.count == 1,
                          spaces[0] == marginSpace || sys.spaceType(spaces[0]) == ManagedSpace.desktopType,
                          !quickWindows.contains(n), revealedWindows[n] == nil, !isHosted(window: n) else { return nil }
                    return (next, window)
                }
            } else if successor != nil { return nil }
            await sys.sleep(0.1)
        }
        return nil
    }

    // The one process of `first`'s app started after it, once it's gone: an app that starts itself again (an update's
    // relaunch: Discord at its launch, the real Mac 2026-12-18 11:11:02, "exited before opening a window", its new
    // process's window then on the Desktop, taking the screen there), within `relaunchWait`. Nil: none, more than one,
    // or one Margin already knows (started, hosted or closing).
    private func relaunchedSuccessor(of first: HostApp, while wanted: () -> Bool) async -> HostApp? {
        guard let launch = first.launchedAt else { return nil }
        let until = sys.now() + options.relaunchWait
        while !quitting, wanted(), sys.now() < until {
            let live = liveInstances(of: first.bundleId).filter { $0.pid != first.pid }
            if live.count > 1 { return nil }
            if let next = live.first {
                guard let date = next.launchedAt, date > launch, !core.exitsHas(next.pid), launched[next.pid] == nil,
                      !hosts.values.contains(where: { $0.pid == next.pid }) else { return nil }
                return next
            }
            await sys.sleep(options.lookEvery)
        }
        return nil
    }

    // Margin's Space current again where an app's own activation made its Desktop current while Margin waited on it (a
    // relaunched app's new window ordered front there: the Dock switches to it). Only from a Desktop, never at a quit.
    // `pid`: also from a full-screen Space of that app's own (its document restored full screen there).
    private func marginSpaceBack(_ id: HostID, _ when: String, pid: pid_t? = nil) async {
        let s = marginSpace
        guard !quitting, sys.spaceExists(s) == true, let now = sys.currentSpace(onDisplayOf: s), now != s else { return }
        let desktop = sys.spaceType(now) == ManagedSpace.desktopType
        guard desktop || (pid != nil && sys.fullScreenSpaceOwners()?[now] == pid) else { return }
        let sent = desktop ? sys.setCurrentSpace(s, from: now, launchDesktop: now)
                           : sys.makeCurrent(s, hiding: now) || sys.setCurrentSpace(s, from: now, launchDesktop: nil)
        guard sent else { return }
        let back = await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: s) == s }
        Diagnostics.note("host: \(id): \(desktop ? "its Desktop" : "its own full-screen Space") \(now) made current \(when) (its app's own activation): Margin's Space current again\(back ? "" : " (not seen)")")
    }

    // A hosted app quit by itself (not by Margin, not at Margin's quit): waited on to start again before its row is told
    // (an update's "restart": the new process is the same app's, Tirth 2026-12-18: "it should be able to self update and
    // show up again in Margin"). Started again within `relaunchWait`: Margin's launch still if it was (closed with its
    // row, quit with Margin), and taken in again if it was the one shown (its row's next show otherwise). Not started
    // again, or its row closed meanwhile: told as before (`quitByUser`).
    private func watchRelaunch(_ id: HostID, _ watch: RelaunchWatch) {
        relaunchWatch[id] = watch
        Diagnostics.note("host: \(id): its app quit by itself: waited on \(Int(options.relaunchWait)) s at most to start again (an update's relaunch)")
        Task { @MainActor [weak self] in
            guard let self else { return }
            let next = await self.relaunchedSuccessor(of: watch.old) { self.relaunchWatch[id] != nil }
            guard self.relaunchWatch[id] != nil else { return } // (taken over by its row's show, or its row closed)
            guard let next, !self.quitting else {
                self.relaunchWatch[id] = nil
                self.emit(.quitByUser(id))
                return
            }
            if watch.ours { self.takeRelaunch(next, id: id) }
            guard watch.wasShown else {
                // (Its row's next show opens it: Margin's launch, as before.)
                self.relaunchWatch[id] = nil
                Diagnostics.note("host: \(id): its app started again as pid \(next.pid): taken in at its row's next show")
                self.emit(.quitByUser(id))
                return
            }
            let result = await self.serial(planned: true) { () -> HostResult in
                guard self.relaunchWatch.removeValue(forKey: id) != nil else { return .failed(.superseded, "taken over") }
                return await self.openRelaunched(id, watch, next)
            }
            if case .failed(let step, _) = result, step != .superseded { self.emit(.quitByUser(id)) }
        }
    }

    // Its row shown while its app is waited on to start again: waited for here, behind the loader, and taken in.
    private func showRelaunching(_ id: HostID, _ watch: RelaunchWatch) async -> HostResult {
        say(loading: id)
        defer { say(loading: nil) }
        guard let next = await relaunchedSuccessor(of: watch.old, while: { self.openWanted?() != false }), !quitting else {
            emit(.quitByUser(id))
            return .failed(.window, "\(watch.old.bundleId) quit")
        }
        if watch.ours { takeRelaunch(next, id: id) }
        return await openRelaunched(id, RelaunchWatch(old: watch.old, target: watch.target, ours: watch.ours, wasShown: true), next)
    }

    // Its row closed while its app is waited on to start again: Margin's launch once it's started (an update finishing),
    // then asked to quit, as a row's close asks it; the person's app left as it is.
    private func closedRelaunching(_ id: HostID, _ watch: RelaunchWatch) {
        Diagnostics.note("host: \(id): its row closed while its app was waited on to start again")
        guard watch.ours else { return }
        Task { @MainActor [weak self] in
            guard let self, let next = await self.relaunchedSuccessor(of: watch.old, while: { true }), !self.quitting else { return }
            self.takeRelaunch(next, id: id)
            self.askQuitWatched(next.pid, bundle: next.bundleId, id: id)
        }
    }

    // (The tests': until no hosted app is waited on to start again.)
    func relaunchesOver() async { while !relaunchWatch.isEmpty || busy { await sys.sleep(options.lookEvery) } }

    // A relaunched app's process taken as Margin's launch (its quit Margin's again, never relaunched for a Dock icon).
    private func takeRelaunch(_ next: HostApp, id: HostID) {
        launched[next.pid] = next
        relaunchedPids.insert(next.pid)
        saveMarker()
        Diagnostics.note("host: \(id): its app started itself again as pid \(next.pid): taken as Margin's launch")
    }

    // The relaunched app's item opened again, where it was (in the queue): its window waited for, Margin's Space current.
    private func openRelaunched(_ id: HostID, _ watch: RelaunchWatch, _ next: HostApp) async -> HostResult {
        guard !quitting, next.identifies(sys.app(pid: next.pid)) else { return .failed(.window, "its relaunch is gone") }
        defer { takingOutside = nil }
        if !watch.ours {
            // (The person's app: its one window borrowed again, as Open in Margin borrows it, once it's there.)
            _ = await wait(options.windowWait, every: options.lookEvery) {
                self.quitting || !self.hostable(pid: next.pid, excluded: { self.isHosted(window: $0) }).isEmpty
            }
            takingOutside = id
        }
        await marginSpaceBack(id, "as its app started again")
        Diagnostics.note("host: \(id): its app started again as pid \(next.pid): taken in again")
        return await openNow(watch.target)
    }

    private func opened(_ host: Host, started: Double, times: [String], freshApp: Bool = false) async -> HostResult {
        let id = host.id, pid = host.pid
        setHost(id, host)
        if isSafari(host), host.launchedByMargin { safariFirstHosted[pid] = min(safariFirstHosted[pid] ?? host.window, host.window) }
        // (Made for a layout: its role and rect in it from the start, its first placing at its rect: the core's, as it's held.)
        applyHeldRoute(host)
        saveMarker()
        if !sys.watchOpens(pid: pid, { [weak self] code in self?.heard(code, pid: pid) }) {
            Diagnostics.note("host: \(id): LaunchServices' notifications aren't heard: an open from outside isn't noticed")
        }
        emit(.opened(id, ms: ms(since: started)))
        Diagnostics.note("host: \(id) opened (pid \(pid), window \(host.window)\(host.safariWindow.map { ", the copy's \($0)" } ?? "")): \(times.joined(separator: ", "))")
        let trial = host.dockTrial
        // Some applications determine full-screen eligibility once at launch.
        // Negotiate before the move, while the first window is still untouched
        // and openNow can run the existing bounded launch-policy retry.
        if freshApp, options.directTiles, case .fullScreen(let space) = destination,
           case .app = host.target, host.role == .main, host.mode == .window, host.resizable,
           let tiles = sys.tiles(of: space), tiles.count == 1, let base = tiles.first,
           sys.tileWindow(base) == marginWindow, await controlledLaunch(host) != nil,
           !quitting, openWanted?() != false,
           await dockForFullScreen(host, isNew: true) == .useless {
            await redockClose(host, why: "full screen still unavailable, trying the next launch policy")
            return .failed(.redock, "its Dock icon didn't let it go full screen")
        }
        let result = await bringIn(host, isNew: true)
        // Individual window reads can miss a fresh window on a different Desktop.
        // A successful, page-sized placement confirms this version's launch policy.
        if trial, case .shown(_, true) = result, hosts[id] === host, host.mode == .fullScreen,
           host.launchedByMargin, let bundle = host.bundleId, let version = version(of: pid) {
            rememberDock(bundle, version: version, needs: true, testedAtLaunch: true)
            Diagnostics.note("host: \(id): full screen confirmed from a normal launch")
        }
        // (Its app's windows as its first show ends, an app Margin started: what it restored or made as it launched, the
        // window it hosts aside. The model's leftovers: HostModel's launchWindows, WindowKinds rule 8b.)
        if hosts[id] === host, host.launchedByMargin, case .app = host.target {
            let others = Set(hosts.values.map(\.window))
            host.launchWindows = Set(HostWindowChoice.candidates(serverList(pid: pid) ?? [], pid: pid, excluded: { others.contains($0) }).map(\.number))
        }
        return result
    }

    // The window a copy made, by the window server (every Space): a layer-0 window of Safari's pid, at least 200×200,
    // that wasn't there before the ask and isn't hosted; of several, the one at the copy's bounds. (window, how many new)
    // The extension may have its window before the bulk server list sees
    // a normal layer-zero document. Try once on our own first launch. Require
    // the exact frame from the extension, AX and an independent server read.
    private func confirmNewSafariDocument(_ app: HostApp, before: Set<Int>, matching frame: CGRect) async -> Int? {
        let pid = app.pid
        func current() -> Bool {
            !quitting && openWanted?() != false && !sys.screenAway() && app.identifies(launched[pid]) &&
                app.identifies(sys.app(pid: pid)) && !hosts.values.contains(where: { $0.pid == pid })
        }
        guard current(), frame.width >= 200, frame.height >= 200,
              let windows = await sys.windows(pid: pid), windows.count == 1, let doc = windows.first,
              !before.contains(doc.number), !doc.modal, !doc.minimized, doc.canFullScreen,
              await sys.focusedWindow(pid: pid) == doc.number,
              let ax = await sys.frame(pid: pid, window: doc.number), HostLayout.near(ax, frame, within: 1),
              await sys.asking(pid: pid, window: doc.number) == false, current(),
              sys.windowOwner(doc.number) == pid, sys.orderedIn(window: doc.number) == true,
              let model = sys.bounds(window: doc.number), HostLayout.near(model, frame, within: 1),
              let rows = sys.serverWindows(pid: pid),
              !rows.contains(where: { $0.number != doc.number && !before.contains($0.number) &&
                  $0.layer == 0 && $0.bounds.width >= 200 && $0.bounds.height >= 200 }) else { return nil }
        Diagnostics.note("host: confirmed new Safari window \(doc.number) by focus and matching frames")
        return doc.number
    }

    private func newSafariWindow(pid: pid_t, before: Set<Int>, near: CGRect?) -> (Int?, Int) {
        // (The rule: the core's, host/acquire.rs `new_browser_window`.)
        let server = (serverList(pid: pid) ?? []).filter { $0.pid == pid }
        let hosted = server.map(\.number).filter { isHosted(window: $0) }
        let a = core.call(["type": "newBrowserWindow", "server": server.map(\.coreJSON), "pid": Int(pid), "before": before.sorted(), "hosted": hosted,
                           "near": near.map(\.coreJSON) ?? NSNull()])
        let window = (a["window"] as? NSNumber)?.intValue
        let fresh = (a["fresh"] as? NSNumber)?.intValue ?? 0
        // (Told apart from others by the copy's bounds: said, with them. 2026-11-20 13:45: a window chosen so at a launch
        // was gone a moment later, likely one Safari had restored and Margin was closing.)
        if let window, fresh > 1 {
            let freshWindows = Set((a["freshWindows"] as? [NSNumber] ?? []).map(\.intValue))
            let others = server.filter { $0.number != window && freshWindows.contains($0.number) }
            Diagnostics.note("host: Safari's new window \(window) told apart by the copy's bounds from \(others.map { "\($0.number) \(r($0.bounds))" }.joined(separator: ", "))")
        }
        return (window, fresh)
    }

    // An app's windows Margin could host (HostWindowChoice.candidates), never one drawn nowhere: in a Space but ordered
    // out while its app isn't hidden (FaceTime's closed windows, kept listed in their Desktop: 2026-12-07).
    private func hostable(pid: pid_t, excluded: (Int) -> Bool) -> [ServerWindow] {
        HostWindowChoice.candidates(serverList(pid: pid) ?? [], pid: pid, excluded: excluded, orderedIn: { self.sys.orderedIn(window: $0) },
                                    inSpace: { !(self.sys.spaces(window: $0) ?? []).isEmpty }, hidden: sys.isHidden(pid: pid))
    }

    // Which of an app's windows to host (HostWindowChoice: Accessibility's main or focused window, else the window
    // server's on screen, else a standard one Accessibility lists, else one in a Space, else its front one), from what
    // Accessibility lists now (`listed`; its minimized ones never) and the window server's windows on every Space.
    private func chooseWindow(pid: pid_t, listed: [HostWindow], serverAllowed: Bool, for host: Host? = nil) async -> (number: Int, rule: HostWindowChoice.Rule)? {
        let minimized = Set(listed.filter(\.minimized).map(\.number))
        let taken = Set(hosts.values.filter { $0 !== host }.map(\.window)).union(revealedWindows.keys) // (hosted by another, or revealed: the person's)
        let candidates = hostable(pid: pid) { taken.contains($0) || minimized.contains($0) }
        let main = await sys.mainWindow(pid: pid)
        let focused = main == nil ? await sys.focusedWindow(pid: pid) : nil
        let standard = listed.filter { !$0.minimized }.map(\.number)
        return HostWindowChoice.choose(candidates: candidates, inSpace: { !(self.sys.spaces(window: $0) ?? []).isEmpty }, main: main.flatMap { minimized.contains($0) ? nil : $0 },
                                       focused: focused.flatMap { minimized.contains($0) ? nil : $0 }, standard: standard, serverAllowed: serverAllowed)
    }

    // ---- a new app's window, taken as it is ----

    // ---- window mode ----

    // A window-mode host shown: the one shown before parked first (its app hidden), then its window placed in the page
    // area, under Margin's window, its app in front. Under the freeze.
    private var destination: HostDestination? {
        HostDestination(system: sys, window: marginWindow, space: marginSpace, allowDesktop: true)
    }

    // Assignment and AXHidden affect an entire process. Only the launch we
    // started and only windows we can account for are eligible. Recheck the
    // server list after the asynchronous AX reads, immediately before writing.
    // What `controlledLaunch` found unverified, in words (nil: verified).
    private func launchUnverified(_ host: Host) async -> String? {
        let pid = host.pid
        let own = Set(hosts.values.filter { $0.pid == pid && $0.launchedByMargin }.map(\.window))
        guard host.launchedByMargin else { return "not Margin's launch" }
        guard let app = launched[pid], app.launchedAt != nil else { return "its launch not recorded" }
        guard app.identifies(sys.app(pid: pid)) else { return "its launch changed" }
        guard sys.windowOwner(host.window) == pid else { return "its window's owner \(sys.windowOwner(host.window).map { "\($0)" } ?? "unread")" }
        if asking(host) { return "asking (the model)" }
        let reply = await sys.asking(pid: pid, window: host.window)
        if reply != false { return reply == nil ? "whether it's asking unread" : "asking (Accessibility)" }
        if await !accountedWindows(pid, known: own) {
            let extra = (sys.serverWindows(pid: pid) ?? []).filter { !own.contains($0.number) && $0.layer == 0 && $0.alpha > 0 && $0.bounds.width >= 100 && $0.bounds.height >= 100 }
            let ax = await sys.windows(pid: pid)
            return "other windows (Accessibility \(ax.map { $0.map(\.number) }.map { "\($0)" } ?? "unread"), the window server \(extra.map(\.number)))"
        }
        return nil
    }

    private func controlledLaunch(_ host: Host) async -> HostApp? {
        let pid = host.pid
        let own = Set(hosts.values.filter { $0.pid == pid && $0.launchedByMargin }.map(\.window))
        guard host.launchedByMargin, let app = launched[pid], app.launchedAt != nil,
              app.identifies(sys.app(pid: pid)), sys.windowOwner(host.window) == pid,
              !asking(host), await sys.asking(pid: pid, window: host.window) == false,
              await accountedWindows(pid, known: own), hosts[host.id] === host,
              app.identifies(sys.app(pid: pid)), sys.windowOwner(host.window) == pid else { return nil }
        return app
    }

    private enum DocumentCheck {
        case verified(HostWindow)
        case unavailable(String)
        case refused(String)
    }

    private func checkDocument(_ app: HostApp, borrowing: Bool = false, inspectFullScreen: Bool = false) async -> DocumentCheck {
        let pid = app.pid
        guard app.identifies(sys.app(pid: pid)) else { return .refused("launch changed") }
        guard let windows = await sys.windows(pid: pid) else { return .unavailable("document list") }
        let window: HostWindow
        if let listed = windows.first {
            guard windows.count == 1 else { return .refused("document state") }
            window = listed
        } else {
            // AXWindows can be empty on an inactive desktop. An explicit loan
            // can resolve the same standard document via two independent AX
            // attributes. The server must still account for every other window.
            guard borrowing, groupOperations != nil, let n = await sys.mainWindow(pid: pid),
                  await sys.focusedWindow(pid: pid) == n, let main = await sys.window(pid: pid, number: n),
                  main.number == n, main.role == "AXWindow/AXStandardWindow", sys.orderedIn(window: n) == true
            else { return .unavailable("document list") }
            window = main
        }
        guard !window.modal, !window.minimized, inspectFullScreen || !window.fullScreen else { return .refused("document state") }
        guard let asking = await sys.asking(pid: pid, window: window.number) else { return .unavailable("prompt status") }
        guard !asking else { return .refused("prompt") }
        guard await accountedWindows(pid, known: [window.number]) else { return .refused("unaccounted windows") }
        guard app.identifies(sys.app(pid: pid)), sys.windowOwner(window.number) == pid else { return .refused("owner changed") }
        return .verified(window)
    }

    private func soleDocument(_ app: HostApp) async -> HostWindow? {
        guard case let .verified(window) = await checkDocument(app) else { return nil }
        return window
    }

    // No window of its at all: none Accessibility lists, none at a document's size the window server has in any Space
    // (on another Desktop too: Accessibility can list none there), not hidden (a hidden app's windows are the person's,
    // only out of sight). A window kept ordered out with no Space, as a closed one can be, isn't one.
    private func windowless(_ app: HostApp) async -> Bool {
        // (The window server's list first: Accessibility is asked only of an app it lists no window of. A window its app
        // closed but keeps is ordered out, though still listed in the Space it left: HostsMachine's, the real Mac
        // 2026-12-18 10:58; one unread counts as a window.)
        guard sys.isHidden(pid: app.pid) == false, let list = sys.serverWindows(pid: app.pid),
              !list.contains(where: { w in
                  w.pid == app.pid && w.layer == 0 && w.alpha > 0 && w.bounds.width >= 100 && w.bounds.height >= 100 &&
                      (w.onScreen || sys.orderedIn(window: w.number) != false)
              }) else { return false }
        return await sys.windows(pid: app.pid)?.isEmpty == true
    }

    // A reopened window can still have AppKit's full-screen flag from a previous
    // tile even though WindowServer has it alone on a normal Desktop. Never send
    // an exit to a real full-screen Space, a moving window or a different launch.
    private func repairReopenedWindow(_ app: HostApp, number n: Int, desktop: UInt64,
                                      shell: Int, space: UInt64, since start: Double) async -> Bool {
        func unchanged() -> Bool {
            marginWindow == shell && marginSpace == space && !quitting && !sys.screenAway() &&
            openWanted?() != false && sys.uninterrupted(since: start) && app.identifies(sys.app(pid: app.pid)) &&
            (coverAbove || screenHeld) && sys.spaces(window: shell) == [space] && sys.windowOwner(n) == app.pid && sys.spaces(window: n) == [desktop] &&
            sys.spaceType(desktop) == ManagedSpace.desktopType && sys.desktop(onDisplayOf: space) == desktop &&
            sys.currentSpace(onDisplayOf: space) == desktop && sys.orderedIn(window: n) == true &&
            sys.windowOnScreen(n)?.onScreen == true && (sys.frontProcess() ?? sys.frontApp()) == app.pid &&
            sys.isHidden(pid: app.pid) == false && !isHosted(window: n) && !quickWindows.contains(n) &&
            revealedWindows[n] == nil && launched[app.pid] == nil && assignments[app.pid] == nil
        }
        guard unchanged(), await sys.mainWindow(pid: app.pid) == n, await sys.focusedWindow(pid: app.pid) == n,
              let info = await sys.window(pid: app.pid, number: n), info.role == "AXWindow/AXStandardWindow",
              info.canFullScreen, info.fullScreen, !info.modal, !info.minimized,
              case .verified(let same) = await checkDocument(app, borrowing: true, inspectFullScreen: true),
              same.number == n, same.fullScreen, unchanged() else { return false }
        Diagnostics.note("host: clearing stale full-screen state for reopened Desktop window \(n)")
        return await sys.setFullScreen(pid: app.pid, window: n, false)
    }

    // setCurrentSpace acknowledges a request. The old Space can still be
    // current for a few frames. Do not focus or borrow until the switch lands,
    // and never retry the selection over new input or a third Space.
    private func selectForWindow(_ target: UInt64, from source: UInt64, desktop: UInt64, since start: Double) async -> Bool {
        guard sys.uninterrupted(since: start), sys.setCurrentSpace(target, from: source, launchDesktop: desktop) else { return false }
        let deadline = sys.now() + options.memberWait
        while !quitting, !sys.screenAway(), sys.uninterrupted(since: start) {
            let current = sys.currentSpace(onDisplayOf: target)
            if current == target { return true }
            guard current == source, sys.now() < deadline else { break }
            await sys.sleep(options.memberEvery)
        }
        return false
    }

    // Reopening can make the Dock select the app's Desktop. Only undo that
    // specific activation, under the transition cover, before borrowing the window.
    private func reopenedWindow(_ app: HostApp, id: HostID) async -> HostWindow? {
        let t0 = sys.now(), shell = marginWindow, space = marginSpace
        let initial = sys.currentSpace(onDisplayOf: space)
        guard sys.reopen(pid: app.pid) else { return nil }
        var candidate: (number: Int, desktop: UInt64, since: Double)?
        var repaired: Int?
        var why = "no document"
        func valid() -> Bool {
            !quitting && !sys.screenAway() && openWanted?() != false && marginWindow == shell && marginSpace == space &&
            app.identifies(sys.app(pid: app.pid)) && sys.uninterrupted(since: t0)
        }
        func recover(_ desktop: UInt64) async -> Bool {
            guard initial == space, valid(), desktop != space, sys.desktop(onDisplayOf: space) == desktop,
                  sys.spaceType(desktop) == ManagedSpace.desktopType, sys.currentSpace(onDisplayOf: space) == desktop,
                  sys.spaces(window: shell) == [space], (sys.frontProcess() ?? sys.frontApp()) == app.pid,
                  coverAbove || screenHeld else { return false }
            return await selectForWindow(space, from: desktop, desktop: desktop, since: t0)
        }
        while sys.now() - t0 < options.reopenWindowWait, valid() {
            await sys.sleep(options.lookEvery)
            let window: HostWindow
            switch await checkDocument(app, borrowing: true, inspectFullScreen: true) {
            case .refused(let reason), .unavailable(let reason):
                why = reason
                candidate = nil
                if reason == "prompt" { return nil }
                continue
            case .verified(let w): window = w
            }
            guard valid(), let places = sys.spaces(window: window.number), places.count == 1,
                  let home = places.first, home == space || sys.spaceType(home) == ManagedSpace.desktopType,
                  window.canFullScreen, repaired == nil || repaired == window.number else {
                why = "ineligible window or Space"
                break
            }
            if window.fullScreen {
                why = "full-screen flag on a Desktop"
                guard home != space, initial == space else { break }
                // Keep the normal allowance for slow launches. Once we have a document,
                // bound the inconsistent state separately and never issue a second exit.
                if let seen = candidate, sys.now() - seen.since >= 1 { break }
                if repaired != nil { continue }
                // A genuine full-screen transition can briefly report these same facts.
                guard let seen = candidate, seen.number == window.number, seen.desktop == home else {
                    candidate = (window.number, home, sys.now())
                    continue
                }
                guard sys.now() - seen.since >= 0.3 else { continue }
                guard await repairReopenedWindow(app, number: window.number, desktop: home, shell: shell, space: space, since: t0)
                else { break }
                repaired = window.number
                continue
            }
            if home != space && sys.currentSpace(onDisplayOf: space) == home {
                guard await recover(home) else { return nil }
            }
            guard valid(), sys.currentSpace(onDisplayOf: space) == space, sys.windowOwner(window.number) == app.pid,
                  sys.spaces(window: window.number) == places else { return nil }
            Diagnostics.note("host: \(id): its app ran with no window: reopened, its new window \(window.number) borrowed in \(ms(since: t0)) ms")
            return window
        }
        if let desktop = sys.desktop(onDisplayOf: space) { _ = await recover(desktop) }
        Diagnostics.note("host: \(id): reopen stopped (\(why)) after \(ms(since: t0)) ms")
        return nil
    }

    private func soleDesktopWindow(_ app: HostApp, orReopenedIn margin: UInt64? = nil) async -> HostWindow? {
        guard case let .verified(window) = await checkDocument(app, borrowing: true),
              let places = sys.spaces(window: window.number), places.count == 1, let home = places.first else { return nil }
        if let margin, home == margin {
            let tiled = sys.tiles(of: margin).map { $0.contains { self.sys.tileWindow($0) == window.number } } ?? true
            return tiled ? nil : window
        }
        return sys.spaceType(home) == ManagedSpace.desktopType ? window : nil
    }

    private func accountedWindows(_ pid: pid_t, known: Set<Int>) async -> Bool {
        guard let windows = await sys.windows(pid: pid), windows.allSatisfy({ known.contains($0.number) }) else { return false }
        return strangers(pid, known: known) == false
    }
    // Whether the window server lists a window of the app Margin doesn't know (a document-sized one, drawn or ordered
    // in); nil: unread.
    private func strangers(_ pid: pid_t, known: Set<Int>) -> Bool? {
        guard let list = sys.serverWindows(pid: pid) else { return nil }
        return list.contains { w in
            w.pid == pid && !known.contains(w.number) && w.layer == 0 && w.alpha > 0 &&
                w.bounds.width >= 100 && w.bounds.height >= 100 &&
                (w.onScreen || sys.orderedIn(window: w.number) != false)
        }
    }
    // A host given back out of its Space ready to be hidden (`controlledLaunch`'s window server half): no question up,
    // no window of its app Margin doesn't know.
    private func settledForHide(_ host: Host) -> Bool {
        let own = Set(hosts.values.filter { $0.pid == host.pid && $0.launchedByMargin }.map(\.window))
        return !asking(host) && strangers(host.pid, known: own) == false
    }

    private func showProcess(_ pid: pid_t, restoring window: Int? = nil) async -> Bool {
        await bringBack(pid, restoring: window).shown
    }

    // `showProcess`, with how many times it was asked. An ask can come to nothing though it was taken: Calculator, asked
    // half a millisecond after its Desktop became the current Space, stayed hidden and its show failed (once in 50 on the
    // real Mac, 2026-12-22: decisions/2026-12-22-parked-tiles-aside-first.md). So it's asked again every `parkWait / 4`
    // while its window isn't listed, all in the `parkWait` one ask had (an app already back does nothing with it);
    // the last also through its running application, which doesn't activate it.
    private func bringBack(_ pid: pid_t, restoring window: Int? = nil) async -> (shown: Bool, asks: Int) {
        guard let entry = assignments[pid], entry.hidden else { return (true, 0) }
        // Accessory apps can report isHidden == false throughout a successful
        // AX hide. Wait for the window server to list a guest again instead.
        let numbers = window.map { [$0] } ?? hosts.values.filter { $0.pid == pid }.map(\.window)
        func same() -> Bool { entry.launch.identifies(sys.app(pid: pid)) }
        func listed() -> Bool {
            if numbers.isEmpty { return sys.isHidden(pid: pid) == false }
            return numbers.contains { sys.windowOwner($0) == pid && sys.bounds(window: $0) != nil }
        }
        let step = options.parkWait / 4
        var asks = 0, until: Double?
        repeat {
            guard same() else { return (false, asks) }
            asks += 1
            let taken = await sys.setHidden(false, for: entry.launch)
            guard same() else { return (false, asks) }
            let end = until ?? sys.now() + options.parkWait
            until = end
            let left = max(0, end - sys.now())
            if !taken || left <= step { _ = sys.unhide(pid: pid) }
            if await wait(min(step, left), every: options.memberEvery, listed) {
                guard same() else { return (false, asks) }
                if asks > 1 { Diagnostics.note("host: pid \(pid) out of hiding at ask \(asks)") }
                assignments[pid]?.hidden = false
                return (true, asks)
            }
            Diagnostics.note("host: pid \(pid) still hidden after ask \(asks) (\(taken ? "taken" : "refused"), says hidden \(sys.isHidden(pid: pid).map { "\($0)" } ?? "unread"))")
        } while until.map { sys.now() < $0 } ?? true
        return (false, asks)
    }

    // A window-mode window in a full-screen Space of its own, out of it (to its Desktop, or Margin's Space): nil when it's
    // out, else why not. Safari opens every new window in full screen while its main one is (main a member of Margin's
    // Space), the preview card's too, asked as a normal window or not, focused or not. Asked out 0.3 s after, still on its
    // way in, the copy's ask did nothing; and while its new Space slides in, Accessibility doesn't list it, so its launch
    // didn't read as Margin's: every card failed, the screen left on Safari's Space (the real Mac 2026-12-19 00:00:20 and
    // 00:06:57). So its way in is waited for first (`fullScreenWait` at most: Accessibility reads it in full screen), then
    // it's asked out, and asked again by Accessibility every `lookWait / 2` while it stays, three asks at most (one taken
    // 1.7 s after it was made left within 0.1 s, the real Mac 00:04:34).
    private func leaveOwnSpace(_ host: Host, _ space: UInt64, _ target: HostDestination, _ app: HostApp) async -> String? {
        let pid = host.pid
        // (Gone: Margin quitting, the host replaced, its launch changed, or its window another process's. Its window not
        // listed at all is no sign: the window server drops it from its list for a moment on its way out, the real Mac
        // 00:17:55.62.)
        func gone() -> String? {
            if quitting { return "Margin quitting" }
            if hosts[host.id] !== host { return "its host replaced" }
            if !app.identifies(sys.app(pid: pid)) { return "its launch changed" }
            if let owner = sys.windowOwner(host.window), owner != pid { return "its window another process's" }
            return nil
        }
        func alive() -> Bool { gone() == nil }
        func stays() -> Bool { alive() && sys.windowOwner(host.window) == pid && guestSpace(host, sys.spaces(window: host.window)) == space }
        func out() -> Bool {
            guard app.identifies(sys.app(pid: pid)), sys.windowOwner(host.window) == pid,
                  let places = sys.spaces(window: host.window), places.count == 1, let place = places.first else { return false }
            return place == target.space || sys.spaceType(place) == ManagedSpace.desktopType
        }
        let since = sys.now()
        let settled = await wait(options.fullScreenWait, every: options.lookEvery) {
            if gone() != nil || out() { return true }
            guard stays(), await self.controlledLaunch(host) != nil else { return false }
            return await self.sys.isFullScreen(pid: pid, window: host.window) == true
        }
        if out() { return nil }
        if let why = gone() { return "\(why) on its way in" }
        guard stays() else { return "it went elsewhere on its way in (Spaces \(String(describing: sys.spaces(window: host.window))))" }
        guard await controlledLaunch(host) != nil else { return "its launch not read as Margin's in \(Int(options.fullScreenWait)) s" }
        guard await isFullScreen(host) == true else { return "not read in full screen" }
        if settled, sys.now() - since > options.lookEvery {
            Diagnostics.note("host: \(host.id): its own full-screen Space \(space) settled in \(Int((sys.now() - since) * 1000)) ms")
        }
        // (On its way out its Spaces read as neither (none, or two) for a moment: waited through, never taken for gone, the
        // real Mac 00:13:39.35. Asked again only while it's still in its own Space.)
        var rounds = 0, asks = 0, refused = 0
        while rounds < 3 {
            if rounds == 0 || stays() {
                // (The first ask its own way (a copy's window: its copy); each next one Accessibility's, as the green button.)
                let asked = asks == 0 ? await setFullScreen(host, false) : await sys.setFullScreen(pid: pid, window: host.window, false)
                asks += 1
                if !asked { refused += 1 }
            }
            rounds += 1
            if await wait(rounds == 3 ? options.lookWait : options.lookWait / 2, { out() || !alive() }), out() {
                if asks > 1 { Diagnostics.note("host: \(host.id): out of its own full-screen Space \(space) at ask \(asks)") }
                return nil
            }
            if let why = gone() { return "\(why) on its way out" }
        }
        return refused == asks ? "its asks out refused" : "asked out \(asks) time(s), not out (Spaces \(String(describing: sys.spaces(window: host.window))))"
    }

    private func guestSpace(_ host: Host, _ spaces: [UInt64]?) -> UInt64? {
        guard let spaces, spaces.count == 1, let space = spaces.first, space != marginSpace,
              sys.spaceType(space) == ManagedSpace.fullScreenType,
              sys.fullScreenSpaceOwners()?[space] == host.pid, ownsWindow(host) else { return nil }
        return space
    }

    // macOS 27.3 can still move a full-screen tile, even though it ignores the
    // bridge's window moves and writes to individual TileRects. A fresh Space
    // has two slots. Keep the transparent owner first, with the guest above it
    // and the nonactivating interface panel covering the whole display.
    var groupOperations: FullScreenGroup.Operations?
    // One group per Margin window, by its full-screen Space: each window's apps are tiles in its own Space (a second
    // Margin window, ⌘N, has its own). One window hosts at a time; a host moves to the window asking for it by leaving
    // its group (`returnDirect`) and joining that window's. Every check of a member reads its own group (`groups[d.space]`)
    // and its own window (`d.shell`): read through the window asking now, a member of the other window's group was never
    // intact, couldn't leave, and its group failed every check after (the real Mac 2026-12-18 16:18:24: Antigravity asked
    // of a second Margin window, then iBooks, HostsMachine, Freeform and Music each thrown onto the Desktop, the Dock up).
    private var groups: [UInt64: FullScreenGroup] = [:]
    private var retiredGroups: [FullScreenGroup] = []
    // A group with no member left, its Space as it was: out of `groups`, kept to retire at the quit.
    private func retire(group g: FullScreenGroup) {
        if groups[g.space] === g { groups[g.space] = nil }
        retiredGroups.removeAll { $0 === g }
        retiredGroups.append(g)
    }
    // The hosts that are members of `g` (their tile in its Space).
    private func members(of g: FullScreenGroup) -> [Host] {
        hosts.values.filter { $0.direct.map { $0.space == g.space && g.members[$0.tile] != nil } == true }
    }

    // After the final detach AppKit can still remember a split. Leave
    // full screen before closing our own, now solitary, base on quit.
    func retireGroupWindow() async {
        for retiredGroup in retiredGroups {
            guard quitting, groups[retiredGroup.space] == nil, retiredGroup.members.isEmpty,
                  retiredGroup.ownsShell(), sys.tiles(of: retiredGroup.space) == [retiredGroup.base],
                  let window = NSApp.window(withWindowNumber: retiredGroup.shell) as? MarginWindow,
                  window.styleMask.contains(.fullScreen), !sys.screenAway() else { continue }
            window.locksFullScreen = false
            window.toggleFullScreen(nil)
            let removed = await wait(options.fullScreenWait, every: options.lookEvery) {
                self.sys.spaceExists(retiredGroup.space) == false
            }
            Diagnostics.note("host: single-Space base \(retiredGroup.space) retired: \(removed)")
        }
    }

    struct DirectTile {
        let source: UInt64
        let tile: UInt64
        let space: UInt64
        let base: UInt64
        let shell: Int
        let document: Int
        let spacing: CGSize
        let edges: SlotEdges
        var layout: HostPlacement?
        var split: CGRect? // (the split's page it was last laid out in, as one of its panes; nil: the page area itself)
    }

    private func ownsNativeDocument(pid: pid_t, number: Int, source: UInt64, tile: UInt64) -> Bool {
        sys.windowOwner(number) == pid && sys.spaces(window: number) == [source] &&
            sys.tiles(of: source) == [tile] && sys.tileWindow(tile) == number &&
            sys.fullScreenSpaceOwners()?[source] == pid
    }

    private func ownsWindow(_ host: Host) -> Bool {
        (host.borrowed ?? (host.launchedByMargin ? launched[host.pid] : nil))?.identifies(sys.app(pid: host.pid)) == true &&
            sys.windowOwner(host.window) == host.pid && hosts[host.id] === host
    }

    // Which of `ownsWindow`'s reads says no, for the log (nil: it says yes). It said only "window not its own" when GitHub
    // Desktop's and Cursor's admissions stopped (the real Mac 2026-12-18 10:19:24, 10:29:42).
    private func notOwned(_ host: Host) -> String? {
        guard !ownsWindow(host) else { return nil }
        if hosts[host.id] !== host { return "another host for its item" }
        guard let launch = host.borrowed ?? (host.launchedByMargin ? launched[host.pid] : nil) else {
            return host.launchedByMargin ? "its launch no longer Margin's" : "no launch of its"
        }
        let now = sys.app(pid: host.pid)
        guard launch.identifies(now) else {
            guard let now else { return "its app not running" }
            return "its app read as another launch (\(launch.launchedAt.map { "\($0)" } ?? "unread") → \(now.launchedAt.map { "\($0)" } ?? "unread"))"
        }
        return sys.windowOwner(host.window).map { "its window \(host.window)'s owner pid \($0)" } ?? "its window \(host.window)'s owner unread"
    }

    // Only its window's owner read off (unread, or another's), for a moment as the window leaves full screen: its item,
    // its launch and the open all still as they were.
    private func ownerOnlyOff(_ host: Host) -> Bool {
        guard !ownsWindow(host), hosts[host.id] === host, !quitting, openWanted?() != false,
              let launch = host.borrowed ?? (host.launchedByMargin ? launched[host.pid] : nil) else { return false }
        return launch.identifies(sys.app(pid: host.pid)) && sys.windowOwner(host.window) != host.pid
    }

    // isHidden can be false for an accessory app while its window is still
    // missing. No assignment or full-screen request until both lists agree.
    private func awaitLaunchWindow(_ host: Host, _ app: HostApp) async -> Bool {
        let n = host.window, pid = host.pid
        func ready() -> Bool {
            sys.windowOwner(n) == pid && sys.bounds(window: n) != nil && sys.orderedIn(window: n) != false &&
                sys.spaces(window: n)?.isEmpty == false && sys.isHidden(pid: pid) != true
        }
        if ready() { return true }
        guard app.identifies(sys.app(pid: pid)), sys.windowOwner(n).map({ $0 == pid }) != false else { return false }
        if sys.isHidden(pid: pid) == true { _ = sys.unhide(pid: pid) }
        if !ready() { _ = await sys.setHidden(false, for: app) }
        if await wait(options.unhideWait, every: options.lookEvery, { ready() }) { return true }
        guard !quitting, hosts[host.id] === host, app.identifies(sys.app(pid: pid)),
              sys.windowOwner(n).map({ $0 == pid }) != false else { return false }
        _ = await sys.frontmost(pid: pid)
        return await wait(options.lookWait, every: options.lookEvery, { ready() })
    }

    // A split's pane taken into the group as a tile (`options.paneTiles`): only with the group, only in a pane's role.
    private func paneTile(_ host: Host) -> Bool { options.paneTiles && groupOperations != nil && host.role == .pane }
    // A split's first app opened within it, another pane still shown (it quit, its row picked again: HostsMachine beside
    // Calculator came back in window mode, the real Mac 2026-12-22): taken in at its pane, as the others are. (With none shown
    // it's opened alone first, `applyLayout`; Safari's always.)
    private func freshMain(_ host: Host) -> Bool {
        guard case .app = host.target else { return false }
        return options.paneTiles && groupOperations != nil && applyingLayout && host.role == .main && host.rect != nil &&
            host.launchedByMargin && !host.taken && !host.everShown
    }

    // The split's own page while `host` is laid out at its pane (a pane's rect, main's in a split: `rect`), for its tile's
    // layout (`FullScreenGroup.Plan`'s `split`): `page` the page area this layout is for (a drag's frame, else Margin's).
    // Nil: laid out at the page area itself, as a lone show is.
    private func splitPage(_ host: Host, _ page: CGRect? = nil, live: Bool = false) -> CGRect? {
        (live ? liveRects[host.id] ?? host.rect : host.rect) != nil ? page ?? placement.page : nil
    }

    // The base remains the display's width. The second tile starts at
    // base.width + spacing.width. Only the other three edges are shared.
    // Live changes reuse the core's coalescing and in-flight frame limit.
    // (`split`: the split's page while it's laid out at a pane, `splitPage`.)
    private func layoutDirect(_ host: Host, _ p: HostPlacement, force: Bool = false, tracking: Bool = false, split: CGRect? = nil) -> Bool {
        guard let d = host.direct, d.space == marginSpace, d.shell == marginWindow, d.document == host.window,
              let group = groups[d.space], group.fit(p, tile: d.tile, force: force, tracking: tracking, split: split) else { return false }
        host.direct?.layout = p
        host.direct?.split = split
        return true
    }

    // A tile ID can outlive its window. Keep both window identities across
    // waits and check the actual pair before touching the shared layout.
    // Only this member, for its return (`leaveGroup`): its own tile in Margin's Space, its window its own there, Margin's
    // window and tile as the group knows them. Not the whole group's count: one stray tile (a member gone uncounted,
    // another app's window there) refused every member's return at once at a quit (the real Mac 2026-12-17 23:12:47).
    // (Its own group and Margin window, whichever window is asked now: a member of another window's group leaves it so.)
    private func memberIntact(_ d: DirectTile, _ host: Host) -> Bool {
        guard let group = groups[d.space], group.base == d.base, group.shell == d.shell,
              let member = group.members[d.tile], member.window == host.window, d.document == host.window, ownsWindow(host),
              let tiles = sys.tiles(of: d.space), tiles.first == d.base, tiles.contains(d.tile), group.ownsShell() else { return false }
        return group.owns(d.tile, member, in: d.space)
    }

    private func verifiedPair(_ d: DirectTile, _ host: Host) -> Bool {
        guard let group = groups[d.space], group.base == d.base, group.shell == d.shell,
              group.members[d.tile]?.window == host.window, d.document == host.window, ownsWindow(host),
              let tiles = sys.tiles(of: d.space) else { return false }
        return group.verified(tiles)
    }

    private func coveredTitle(of d: DirectTile, at frame: CGRect) -> Int? {
        guard frame.minY > placement.area.minY + 2,
              let pid = sys.windowOwner(d.document) else { return nil }
        return sys.serverWindows(pid: pid)?.first { strip in
            strip.number != d.document && strip.pid == pid && strip.layer == 0 && strip.onScreen &&
                strip.alpha == 1 && strip.bounds.height <= WindowKinds.stripMaxHeight &&
                abs(strip.bounds.minY - placement.area.minY) <= 2 &&
                Self.clippedToolbar(strip.bounds, window: frame) &&
                sys.spaces(window: strip.number) == [d.space] &&
                sys.associatedWindows(strip.number)?.contains(d.document) == true
        }?.number
    }

    private func fitDirect(_ host: Host, selecting: Bool = false, admitting: Bool = false) async -> Bool {
        guard let d = host.direct, destination == .fullScreen(d.space), verifiedPair(d, host) else { return false }
        // (A question up, selecting it, is no reason to stop: its window is laid out by its tile, never pressed.)
        func current() -> Bool {
            !selecting || (!quitting && openWanted?() != false)
        }
        for retry in [false, true] {
            let p = fitted(host)
            guard current(), layoutDirect(host, p, force: retry, split: splitPage(host)) else { return false }
            let fit = await wait(retry ? options.memberWait : options.tileWait, every: options.memberEvery) {
                self.sys.bounds(window: d.document).map { HostLayout.near($0, p.page, within: self.options.tolerance) } == true
            }
            guard current(), host.direct?.tile == d.tile, verifiedPair(d, host) else { return false }
            if fit && fitted(host) == p {
                // The old split can finish laying out after the first
                // matching frame. Keep the source reversible until the
                // destination holds. Warm switches never take this path.
                if admitting {
                    let held = await stableAdmission(whileValid: current) {
                        self.sys.bounds(window: d.document).map { HostLayout.near($0, p.page, within: self.options.tolerance) } == true
                    }
                    guard current(), host.direct?.tile == d.tile, verifiedPair(d, host),
                          sys.currentSpace(onDisplayOf: d.space) == d.space, groups[d.space]?.ready() == true else { return false }
                    if !held || fitted(host) != p { continue }
                    // A running app did not get our launch defaults. Its document
                    // can fit while macOS keeps its controls at the screen edge.
                    // Check before closing the companion, while we can still undo
                    // the transfer. Never put a window-list read on the drag path.
                    if host.borrowed != nil, pageToolbarEnabled(),
                       let strip = coveredTitle(of: d, at: p.page) {
                        // A title strip can trail its document during the split.
                        // Allow one settling interval only on a positive match.
                        await sys.sleep(options.lookEvery)
                        guard current(), host.direct?.tile == d.tile, verifiedPair(d, host),
                              sys.currentSpace(onDisplayOf: d.space) == d.space, groups[d.space]?.ready() == true,
                              fitted(host) == p, let b = sys.bounds(window: d.document),
                              HostLayout.near(b, p.page, within: options.tolerance) else { return false }
                        if pageToolbarEnabled(), coveredTitle(of: d, at: b) == strip {
                            host.loanTitleBlocked = true
                            return false
                        }
                    }
                }
                host.placedPage = pageOf(host)
                return true
            }
        }
        Diagnostics.note("host: \(host.id): native frame \(sys.bounds(window: host.window).map(r) ?? "missing"), wanted \(r(fitted(host).page))")
        return false
    }

    // If the guest's tile already left the group's Space, finish its
    // removal. Never touch another member.
    private func resetDirect(_ host: Host) {
        guard let d = host.direct else { return }
        if let group = groups[d.space], sys.tiles(of: d.space)?.contains(d.tile) == false {
            finishRemoval(host, d, group)
        }
    }

    // `staying`: Margin's Space kept current as the tile goes (a close's, a give-up's: `releaseDirect`), never for a move
    // to another destination.
    private func returnDirect(_ host: Host, staying: Bool = false) async -> Bool {
        forgetDeparted()
        guard let d = host.direct else { return true }
        let wasCurrent = staying && !quitting && sys.currentSpace(onDisplayOf: d.space) == d.space
        host.exitSpace = nil
        let done = await leaveGroup(host, d)
        if wasCurrent { await stayCurrent(d, after: host) }
        return done
    }

    // A tile's way out of the group (its row's close, a give-back) leaves Margin's Space current, as it was: the app's
    // own activation as its window is ordered front in its exit Space (not visible) makes the Dock switch there, then to
    // the Desktop as that Space goes (Slack's row closed, the real Mac 2026-12-18 11:03:12: "switching to space 16305
    // … ordered on non-visible space", then the Desktop current, Margin's Space left behind). Only from that Desktop, its
    // exit Space or a Space still holding its tile; never at a quit.
    private func stayCurrent(_ d: DirectTile, after host: Host) async {
        let s = d.space
        guard !quitting, sys.spaceExists(s) == true, let now = sys.currentSpace(onDisplayOf: s), now != s else { return }
        let desktop = sys.spaceType(now) == ManagedSpace.desktopType
        guard desktop || now == host.exitSpace || sys.tiles(of: now)?.contains(d.tile) == true else { return }
        let sent = desktop ? sys.setCurrentSpace(s, from: now, launchDesktop: now)
                           : sys.makeCurrent(s, hiding: now) || sys.setCurrentSpace(s, from: now, launchDesktop: nil)
        let back = sent ? await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: s) == s } : false
        Diagnostics.note("host: \(host.id): \(desktop ? "its Desktop" : "its exit Space") \(now) made current as it left Margin's Space (its app's own activation): Margin's Space current again\(back ? "" : sent ? " (not seen)" : " (not asked)")")
    }

    // A member macOS took out of the single Space on its own (its app's own exit from full screen, the green button or
    // ⌃⌘F; Margin's Space gone with its display): its tile no longer in that Space, or that Space no longer there, and
    // its window, still its launch's, in one Space, a Desktop. Every group check fails on it (`verified` counts the
    // tiles), so it held every member's park, switch and close. Its membership ends here, where it stands: the group's
    // layout fitted to the others (`finishRemoval`), nothing written to its tile, its window or a Space that's gone. It
    // may enter full screen again from that Desktop at its next show (`departedTo`). Anything less certain (a tile, a
    // Space or a window unread, the window anywhere else) stays a member and fails closed as before.
    // (A member Margin is taking out itself, `leaveGroup`, is left to it: on its way to the Desktop it reads the same,
    // and its own return removes it once.)
    private var leaving: Set<HostID> = []
    // Members whose app quit or whose window closed (`appQuit`, `windowGone`): out of the group at once, their host
    // forgotten. Kept a member, every group check failed on its count (`verified`): each later open went to window mode
    // and every other member refused its return at Margin's quit (the real Mac 2026-12-17 22:13: Music and Games quit
    // from the Dock, then five refusals). With three tiles or more its tile stays in Margin's Space with a placeholder
    // window of the window server's, and on 27.3 nothing removes it: a destroy is rejected, and a tile moved out leaves a
    // Space no sweep removes (decisions/2026-12-18-placeholder-tiles.md). So it stays where it is, counted by the group
    // as a placeholder (`bury`), parked out of sight with the others, and forgotten once macOS lists it no longer (a
    // pair's goes at once). The layout is fitted again whenever the count changes (`settleGroup`).
    private var groupSettle = false
    private var memberWentAt = -Double.infinity // (`lookBroughtForward`: macOS's own activation after it)
    private func forgetMember(_ host: Host, why: String) {
        guard let d = host.direct else { return }
        memberWentAt = sys.now()
        host.direct = nil
        host.placedPage = nil
        host.directHome = nil
        guard let group = groups[d.space], group.members[d.tile] != nil else { return }
        if sys.tiles(of: d.space)?.contains(d.tile) == true {
            group.bury(d.tile)
        } else {
            group.remove(d.tile)
            groupSettle = true
        }
        Diagnostics.note("host: \(host.id) out of the single Space's group (\(why)): tile \(d.tile)\(group.dead.contains(d.tile) ? " kept as a placeholder" : ""), \(group.members.count) member(s) and \(group.dead.count) placeholder(s) left")
        settleGroup()
    }
    private func settleGroup() {
        guard !groups.isEmpty else { groupSettle = false; return }
        var settle = groupSettle
        for group in groups.values where !group.dead.isEmpty {
            guard let tiles = sys.tiles(of: group.space) else { continue }
            let before = group.dead
            group.prune(tiles)
            if group.dead != before {
                settle = true
                Diagnostics.note("host: placeholder tile(s) \(before.subtracting(group.dead).sorted()) gone from Margin's Space \(group.space), \(group.dead.count) left")
            }
        }
        groupSettle = settle
        guard groupSettle, underWay.isEmpty else { return }
        // (Each group verified is laid out again; one not verified now is settled at the next look.)
        var pending = false
        for group in Array(groups.values) {
            guard let tiles = sys.tiles(of: group.space), group.verified(tiles) else { pending = true; continue }
            if group.members.isEmpty {
                if group.dead.isEmpty, group.restore() {
                    retire(group: group)
                    Diagnostics.note("host: the single Space's group empty: Margin's Space \(group.space) as it was")
                }
            } else if let survivor = survivor(in: group), let tile = survivor.direct?.tile {
                _ = group.fit(fitted(survivor), tile: tile, force: true, split: splitPage(survivor))
            }
        }
        groupSettle = pending
        saveMarker()
    }
    // The member whose layout the group keeps once another leaves: the one shown, if it's in this group, else any of it.
    private func survivor(in group: FullScreenGroup) -> Host? {
        let mine = members(of: group)
        if let id = shown, let host = mine.first(where: { $0.id == id }) { return host }
        return mine.first
    }
    // (The visible ones found taken apart into Spaces of their own, `dissolvedTo`: the poll's word to its session.)
    @discardableResult private func forgetDeparted() -> [HostID] {
        settleGroup()
        var dissolved: [HostID] = []
        for host in Array(hosts.values) {
            guard let d = host.direct, !leaving.contains(host.id), let group = groups[d.space],
                  group.members[d.tile] != nil, host.window == d.document else { continue }
            let out = sys.tiles(of: d.space).map { !$0.contains(d.tile) } ?? (sys.spaceExists(d.space) == false)
            guard out, ownsWindow(host), let places = sys.spaces(window: d.document), places.count == 1,
                  let desktop = places.first else { continue }
            // (Or alone in a full-screen Space of its own, its tile there holding its window: macOS took the group apart,
            // every member into a Space of its own at once (a divider's drag with a tile left of the page area, the real
            // Mac 2026-12-20 18:09-18:26). Kept a member, each placing's return was refused ("member intact false") and
            // each show brought those Spaces forward: taken back in from there instead, `dissolvedTo`.)
            let own = sys.spaceType(desktop) != ManagedSpace.desktopType
            if own {
                guard guestSpace(host, places) == desktop, let tiles = sys.tiles(of: desktop), tiles.count == 1,
                      let tile = tiles.first, sys.tileWindow(tile) == d.document else { continue }
            }
            if sys.spaceExists(d.space) == false {
                // (Its Space gone: nothing of the group's left to fit or restore.)
                group.remove(d.tile)
                host.direct = nil
                host.placedPage = nil
                if group.members.isEmpty, groups[d.space] === group { groups[d.space] = nil }
                saveMarker()
            } else {
                finishRemoval(host, d, group)
            }
            // (Its own full-screen Space its home now: left for window mode from there if it isn't taken back in.)
            host.directHome = own ? desktop : nil
            if host.launchedByMargin, host.borrowed == nil {
                if own { host.dissolvedTo = desktop } else { host.departedTo = desktop }
            }
            if own, host.dissolvedTo != nil, isVisible(host.id) { dissolved.append(host.id) }
            Diagnostics.note("host: \(host.id) left the single Space on its own (tile \(d.tile) \(sys.spaceExists(d.space) == false ? "gone with Space \(d.space)" : "no longer in Space \(d.space)"), its window \(own ? "alone in a full-screen Space of its own \(desktop)" : "on Desktop \(desktop)")): no longer a member\(host.dissolvedTo != nil ? ", taken back in from there at its next placing" : "")")
        }
        return dissolved
    }

    // A question's state as Accessibility reads it. One unread state is no answer (Accessibility can miss a read while
    // focus or a Space changes): read again, twice more at most within `memberWait`, while `current` holds. Nil: still
    // unread, or no longer current; never taken for "no question".
    private func promptRead(pid: pid_t, window: Int, while current: () -> Bool) async -> Bool? {
        if let answer = await sys.asking(pid: pid, window: window) { return answer }
        let until = sys.now() + options.memberWait
        for attempt in 1...2 {
            await sys.sleep(attempt == 1 ? options.memberEvery : options.lookEvery)
            guard sys.now() < until, current() else { return nil }
            if let answer = await sys.asking(pid: pid, window: window) { return answer }
        }
        return nil
    }

    private func releaseDirect(_ host: Host) async {
        let document = host.window
        guard await returnDirect(host, staying: true) else { return }
        guard let home = host.directHome, ownsWindow(host),
              host.window == document, !asking(host), await sys.asking(pid: host.pid, window: document) == false,
              host.window == document, host.direct == nil, host.directHome == home, ownsWindow(host), !asking(host),
              sys.spaces(window: document) == [home], let tiles = sys.tiles(of: home), tiles.count == 1, let tile = tiles.first,
              sys.tileWindow(tile) == document, sys.fullScreenSpaceOwners()?[home] == host.pid else { return }
        // AX can acknowledge an exit without actually leaving full screen.
        // An app closing its last document needs no extra wait. A borrowed
        // or resized document must be back before we restore its frame.
        guard await setFullScreen(host, false) else { return }
        if host.borrowed != nil || host.frameChanged {
            guard await wait(options.lookWait, every: options.lookEvery, {
                guard let places = self.sys.spaces(window: document), places.count == 1, let s = places.first else { return false }
                return self.sys.spaceType(s) == ManagedSpace.desktopType
            }) else { return }
        }
        guard host.window == document, host.directHome == home, host.direct == nil, ownsWindow(host) else { return }
        host.directHome = nil
    }

    // A member's way out of the group as its row closes (`releaseDirect`), held off the screen: its app's own activation
    // as its window leaves takes the display to its exit Space and the Desktop, and its window shrinks out of full
    // screen there, until `stayCurrent` brings Margin's Space back. Seen whole, ~1.6 s of black, the Desktop with its
    // windows, the window shrinking and a flat green frame (Contacts' row closed, the real Mac 2026-12-20 02:10:51).
    // Only while Margin's Space is the one showing. Its hole closed first, its page drawn without it, so Margin's window
    // is opaque there; then the screen's cover over the transitions, on the screen before anything moves, else (a hole
    // of another's still open, no cover in its own Space) the freeze.
    enum GroupExitHold { case none, cover, freeze }
    private func holdForGroupExit(_ host: Host) async -> GroupExitHold {
        guard let d = host.direct, !quitting, !releasing, marginWindow != 0, !sys.screenAway(),
              sys.currentSpace(onDisplayOf: d.space) == d.space else { return .none }
        if shown == host.id || visibleHosts.contains(where: { $0 === host }) {
            hostedClosed?(host.window)
            if let page = layoutDrawn?(), !page.drawn() {
                let cap = HostCore.shared.constant("layoutDrawnWait") ?? 0.25
                _ = await wait(cap, every: HostCore.shared.constant("layoutDrawnEvery") ?? 0.004, page.drawn)
            }
        }
        if holdCover() {
            if coverAbove {
                if let drawn = screenCoverDrawn, !drawn() { _ = await wait(Self.coverRevealMax, every: 1.0 / 120, drawn) }
                Diagnostics.note("host: \(host.id): its way out of Margin's Space under the screen's cover")
                return .cover
            }
            releaseCover()
        }
        if holdFreeze() {
            Diagnostics.note("host: \(host.id): its way out of Margin's Space under the freeze (no screen cover over the transitions)")
            return .freeze
        }
        return .none
    }
    private func letGoGroupExit(_ held: GroupExitHold) {
        switch held {
        case .none: break
        case .cover: releaseCover()
        case .freeze: releaseFreeze(true)
        }
    }

    private enum DirectResult { case placed, ordinary, failed }

    // An app's one native slot only. Browser selection also needs the
    // connection and profile generations and cannot be inferred here.
    private func presentationGuest(_ host: Host, launch: HostApp) -> MarginGuest? {
        guard presentations != nil, case .app = host.target, let started = launch.launchedAt,
              started.isFinite, started != 0, let pid = UInt32(exactly: host.pid),
              let window = UInt32(exactly: host.window) else { return nil }
        return MarginGuest(launch: started.bitPattern, pid: pid, window: window)
    }

    private func canRetryDirect(_ host: Host, in space: UInt64) -> Bool {
        guard host.directAttempt == .retryOnSelection, case .app = host.target,
              host.phase == .parked, host.mode == .window, host.role == .main,
              host.taken, host.launchedByMargin, host.borrowed == nil, host.directHome == nil,
              host.guestFullScreen == nil, host.draggedIn == nil, !host.fixedLauncher,
              host.outsideOpens == 0, assignments[host.pid]?.destination == space,
              !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }),
              !closingHosts.values.contains(where: { $0.pid == host.pid }) else { return false }
        return !quitting && openWanted?() != false
    }

    // A companion in the source makes the move reversible until the frame
    // and membership checks pass. Never close a Space by its numeric ID.
    private func companionTile(_ companion: FullScreenGroup.Companion, in space: UInt64) -> UInt64? {
        guard companion.number > 0, sys.windowOwner(companion.number) == ownPid,
              sys.spaces(window: companion.number) == [space], let tile = sys.tiles(of: space)?.first,
              sys.tileWindow(tile) == companion.number else { return nil }
        return tile
    }

    // Four consecutive readings one display interval apart, as in the
    // five-application fixture. Only during initial full-screen admission.
    private func stableAdmission(whileValid: () -> Bool, matches: () -> Bool) async -> Bool {
        for sample in 0..<4 {
            if sample > 0 { await sys.sleep(1.0 / 60) }
            guard whileValid(), matches() else { return false }
        }
        return true
    }

    // `docked`: the pair made by the Dock's add-tile (`admitDocked`): its companion and the companion's tile, in a
    // one-tile Space of Margin's never made current. Then nothing is shown or switched: the pair is read where it is.
    private func admitGroup(_ host: Host, _ d: DirectTile, launch: HostApp, ops: FullScreenGroup.Operations,
                            docked: (helper: FullScreenGroup.Companion, anchor: UInt64)? = nil) async -> Bool {
        let s = d.space, src = d.source
        // (Read where the pair is: its source shown for the old way, Margin's Space for a docked pair.)
        let pairShown = docked == nil ? src : s
        // Some launches publish the tile before the managed display
        // reports the incoming Space. Accept only these two selections.
        if docked == nil, sys.currentSpace(onDisplayOf: s) == s {
            _ = await wait(options.tileMoveWait, every: options.memberEvery) {
                self.sys.currentSpace(onDisplayOf: s) != s || self.openWanted?() == false || self.quitting
            }
        }
        // (Each stop said, with what it read: a stop with no word left 2026-12-17's Warp unexplained.)
        func stop(_ why: String) -> Bool {
            Diagnostics.note("host: \(host.id) admission stopped: \(why)")
            return false
        }
        guard let group = groups[s] ?? FullScreenGroup(ops, system: sys, space: s, shell: d.shell, base: d.base) else {
            return stop("no group for Space \(s) (tiles \(sys.tiles(of: s) ?? []), most \(sys.maxTiles(of: s) ?? 0), reserved \(String(describing: sys.reserved(space: s))))")
        }
        guard group.space == s, group.shell == d.shell, group.base == d.base else {
            return stop("the group's Space \(group.space), shell \(group.shell), base \(group.base) not this tile's")
        }
        guard group.members[d.tile] == nil else { return stop("tile \(d.tile) already a member") }
        guard let key = ops.identity(d.tile, d.document) else { return stop("tile \(d.tile)'s identity unread for window \(d.document)") }
        guard group.ready() else {
            return stop("the group not ready (tiles \(sys.tiles(of: s) ?? []), \(group.members.count) members, reserved \(String(describing: sys.reserved(space: s))))")
        }
        guard FullScreenGroup.Plan(fitted(host), guests: group.guests + 1, split: splitPage(host)) != nil else {
            return stop("no layout for \(group.guests + 1) guests")
        }
        var member = FullScreenGroup.Member(launch: launch, window: d.document, identity: key)
        func current() -> Bool {
            !quitting && !liveOn && !sys.screenAway() && openWanted?() != false &&
                marginWindow == d.shell && marginSpace == s && ownsWindow(host) && host.window == d.document &&
                host.outsideOpens == 0 && !asking(host)
        }
        func sourceIntact() -> Bool {
            guard current(), group.owns(d.tile, member, in: src) else { return false }
            // (A docked pair's Space is the companion's, made by Margin: its owner isn't read there (macOS lists none
            // for it, the real Mac 2026-12-17 22:42), its two tiles are, by every check below.)
            if docked != nil { return true }
            return sys.nativeSpaces(source: src, shell: s)?.owner == host.pid
        }
        func why() -> String {
            let off = [("quitting", quitting), ("live", liveOn), ("screen away", sys.screenAway()),
                       ("not wanted", openWanted?() == false), ("another shell", marginWindow != d.shell),
                       ("another Space", marginSpace != s), ("window not its own: \(notOwned(host) ?? "")", !ownsWindow(host)),
                       ("another window", host.window != d.document), ("outside opens", host.outsideOpens != 0),
                       ("asking", asking(host))].filter { $0.1 }.map { $0.0 }
            return "current \(current())\(off.isEmpty ? "" : " (\(off.joined(separator: ", ")))"), source owned \(group.owns(d.tile, member, in: src)), owner \(sys.nativeSpaces(source: src, shell: s).map { "\($0.owner)" } ?? "unread"), source tiles \(sys.tiles(of: src) ?? []), shown \(sys.currentSpace(onDisplayOf: s) ?? 0)"
        }
        // An app that activates itself while it's admitted makes the Space its window is in current: its Desktop, or the
        // docked pair's own Space, the Dock switching there itself for a window "ordered on non-visible space" (the real
        // Mac 2026-12-18: HostsMachine and Antigravity (their Desktop), GitHub Desktop and Cursor (the pair's Space),
        // each admission stopped there, and the Dock left believing its Desktop current, shown over Margin's Space until
        // the person's next switch). Margin's Space made current again under the cover, by a real change of the current
        // Space the Dock hears (never a Space destroyed while it's current), `reclaimLimit` times in one admission at most.
        // The pair's own Space only for a docked pair (never shown anywhere else). True: Margin's Space current again.
        var switchedBack = 0
        func reclaim(_ when: String) async -> Bool {
            guard current(), switchedBack < options.reclaimLimit, let now = sys.currentSpace(onDisplayOf: s), now != s else { return false }
            let desktop = sys.spaceType(now) == ManagedSpace.desktopType
            guard desktop || (docked != nil && now == src) else { return false }
            let sent = desktop ? sys.setCurrentSpace(s, from: now, launchDesktop: now)
                               : sys.makeCurrent(s, hiding: now) || sys.setCurrentSpace(s, from: now, launchDesktop: nil)
            guard sent else { return false }
            switchedBack += 1
            let back = await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: s) == s }
            Diagnostics.note("host: \(host.id): \(desktop ? "its Desktop" : "its pair's Space") \(now) made current \(when) (its app's own activation): Margin's Space current again\(back ? "" : " (not seen)") (\(switchedBack))")
            return back
        }
        if let docked {
            if sys.currentSpace(onDisplayOf: s) != s { _ = await reclaim("as its pair was made") }
            guard sourceIntact(), sys.tiles(of: src) == [docked.anchor, d.tile], sys.currentSpace(onDisplayOf: s) == s else {
                docked.helper.close()
                return stop("its docked pair not intact (\(why()))")
            }
        } else {
            guard sourceIntact(), sys.tiles(of: src) == [d.tile], let here = sys.currentSpace(onDisplayOf: s),
                  here == src || (here == s && sys.setCurrentSpace(src, from: s)) else { return stop("its source not intact before the pair (\(why()))") }
            guard await wait(options.tileMoveWait, every: options.memberEvery, { self.sys.currentSpace(onDisplayOf: s) == src }) else {
                return stop("its source Space \(src) not shown (\(why()))")
            }
            guard sourceIntact(), sys.tiles(of: src) == [d.tile] else { return stop("its source changed as it was shown (\(why()))") }
        }
        guard group.ready() else {
            docked?.helper.close()
            return stop("the group not ready as its source was shown (tiles \(sys.tiles(of: s) ?? []))")
        }
        defer {
            if group.members.isEmpty, group.restore(), groups[s] === group { groups[s] = nil }
        }
        // One tile for the shell and one per document. The layout above
        // checks the actual available width before we change the Space.
        let required = group.guests + 2
        guard sys.maxTiles(of: s) == group.capacity else {
            docked?.helper.close()
            return stop("room for \(sys.maxTiles(of: s) ?? 0) tiles, the group's \(group.capacity)")
        }
        if required > group.capacity {
            guard group.ready(), ops.capacity(required, s),
                  await wait(options.tileMoveWait, every: options.memberEvery, {
                      self.sys.maxTiles(of: s) == required || !current()
                  }), group.confirmCapacity(required) else {
                docked?.helper.close()
                Diagnostics.warn("host: macOS did not confirm room for \(required - 1) documents in one Space")
                return false
            }
        }
        guard sourceIntact(), group.ready(), sys.currentSpace(onDisplayOf: s) == pairShown else {
            docked?.helper.close()
            return stop("its source changed before the companion (\(why()))")
        }
        guard let helper = docked?.helper ?? ops.companion(d.shell, src) else { return stop("no companion window for Space \(src)") }
        var closed = false
        defer { if !closed { helper.close() } }
        func paired() -> Bool {
            guard let first = companionTile(helper, in: src) else { return false }
            return sys.tiles(of: src) == [first, d.tile] && group.owns(d.tile, member, in: src)
        }
        func returnLoan() async {
            guard host.borrowed != nil, host.direct == nil, host.directHome == src, paired() else { return }
            helper.close()
            closed = true
            _ = await finishGroupReturn(host, d, group, member: member, spare: src)
        }
        // AppKit can publish the split before finishing the companion
        // transition. Only switch away from a consistently separated pair.
        func separated() -> Bool {
            guard paired(), let a = sys.bounds(window: helper.number), let b = sys.bounds(window: d.document)
            else { return false }
            guard !a.isEmpty, !b.isEmpty, !a.intersects(b) else { return false }
            // Measure before transfer, while the source pair has no Margin
            // reservation. An app can ignore the launch default or already
            // reserve its own menu band. Never infer it from a fitted frame.
            if !isSafari(host) {
                member.titleInset = FullScreenGroup.titleInset(document: b, area: placement.area)
            }
            return true
        }
        func singleLoan() async -> Bool {
            guard let borrowed = host.borrowed else { return true }
            guard let documents = await sys.windows(pid: host.pid), documents.count == 1,
                  let document = documents.first, document.number == d.document, document.fullScreen,
                  !document.modal, !document.minimized, await accountedWindows(host.pid, known: [d.document])
            else { return false }
            return borrowed.identifies(sys.app(pid: host.pid)) && sys.isHidden(pid: host.pid) == false
        }
        var consecutive = 0
        let readUntil = sys.now() + options.fullScreenWait
        var read = false
        while true {
            read = await wait(max(0, readUntil - sys.now()), every: 1.0 / 60) {
                guard current(), self.sys.currentSpace(onDisplayOf: s) == pairShown else { return true }
                consecutive = separated() ? consecutive + 1 : 0
                return consecutive == 4
            }
            // (Its activation took the current Space away mid-reading: taken back, the four readings begun again.)
            guard docked != nil, read, consecutive < 4, sys.now() < readUntil, await reclaim("as its pair was read") else { break }
            consecutive = 0
        }
        // (Its question state read again a moment while its app is busy starting: unread is a read to repeat, never "none".)
        var asked: Bool?
        if read, consecutive == 4 {
            for attempt in 0..<3 {
                asked = await sys.asking(pid: host.pid, window: d.document)
                if asked != nil || !current() { break }
                if attempt < 2 { await sys.sleep(options.lookEvery) }
            }
        }
        // (Each check said: Music's stop, 2026-12-18 10:19:07, read 4 of 4 and gave no reason.)
        var failed: [String] = []
        if !read || consecutive < 4 { failed.append("readings \(consecutive) of 4\(read ? "" : " in \(Int(options.fullScreenWait)) s")") }
        else if asked != false { failed.append(asked == nil ? "its question state unread" : "a question up") }
        else if await !singleLoan() { failed.append("its loan not its one window") }
        else if !current() { failed.append("not current") }
        else if !separated() { failed.append("the pair not separated") }
        else if !group.ready() { failed.append("the group not ready") }
        guard failed.isEmpty else {
            await returnLoan()
            let a = sys.bounds(window: helper.number), b = sys.bounds(window: d.document)
            Diagnostics.warn("host: \(host.id) could not verify the source pair\(docked == nil ? "" : " (docked)"): \(failed.joined(separator: ", ")), readings \(consecutive) of 4, paired \(paired()), companion \(a.map { "\($0)" } ?? "unread"), its window \(b.map { "\($0)" } ?? "unread"), group ready \(group.ready()), \(why())")
            return false
        }
        // (Back to Margin's Space for the old way's pair; a docked pair was never shown.)
        if docked == nil {
            guard sys.setCurrentSpace(s, from: src),
                  await wait(options.tileMoveWait, every: options.memberEvery, { self.sys.currentSpace(onDisplayOf: s) == s }) else {
                await returnLoan()
                Diagnostics.warn("host: \(host.id) could not verify the source pair")
                return false
            }
        }
        guard current(), paired(), group.ready(), let anchor = companionTile(helper, in: src) else {
            await returnLoan()
            Diagnostics.warn("host: \(host.id) could not verify the source pair")
            return false
        }
        groups[s] = group
        host.direct = d
        group.add(member, tile: d.tile)
        saveMarker()
        guard sys.transferTile(d.tile, to: s, afterBase: true),
              await wait(options.tileMoveWait, every: options.memberEvery, {
                  self.sys.tiles(of: src) == [anchor] && self.verifiedPair(d, host)
              }) else {
            if paired() {
                group.remove(d.tile)
                host.direct = nil
                await returnLoan()
            }
            Diagnostics.warn("host: \(host.id) single-Space move unconfirmed")
            return false
        }
        host.directHome = nil
        host.mode = .fullScreen
        learnMinimum(host, tile: d.tile)
        // An app that activates itself once its window is placed can make the Desktop with its other windows current,
        // mid-fit or just after it (VS Code, every docked open on the real Mac 2026-12-17: the Desktop current ~0.5 s in,
        // its tile in Margin's Space by then; one switch back missed it and the admission was undone into a stray tile).
        // While its tile stays a verified member: Margin's Space made current again under the cover (three times at most)
        // and the fit tried again, for `fullScreenWait` at most.
        // (Cursor and GitHub Desktop, docked: the pair's Space, the companion's alone by then, made current by the Dock
        // for their window as it was placed, the real Mac 2026-12-18 10:19:22 and 10:29:40: taken back the same way.)
        var fitted = false
        let fitUntil = sys.now() + options.fullScreenWait
        while !fitted, current(), verifiedPair(d, host), sys.now() < fitUntil {
            guard let now = sys.currentSpace(onDisplayOf: s) else { await sys.sleep(options.lookEvery); continue }
            if now != s {
                let switches = switchedBack
                if await reclaim("as it was placed") { continue }
                // (Sent, not seen yet: read again; not sent: stopped.)
                if switchedBack > switches { continue }
                break
            }
            fitted = await fitDirect(host, selecting: true, admitting: true)
            if !fitted { await sys.sleep(options.lookEvery) }
        }
        // (Its activation can land just after a fit: read the current Space again a moment later.)
        if fitted, docked != nil, current() {
            await sys.sleep(options.lookEvery)
            if verifiedPair(d, host), await reclaim("just after it was placed") {
                fitted = await fitDirect(host, selecting: true, admitting: true)
            }
        }
        guard fitted, current(), sys.currentSpace(onDisplayOf: s) == s,
              current(), group.ready(), companionTile(helper, in: src) == anchor, sys.tiles(of: src) == [anchor] else {
            Diagnostics.warn("host: \(host.id) placed in Margin's Space but not fitted: fitted \(fitted), current Space \(sys.currentSpace(onDisplayOf: s) ?? 0), switched back \(switchedBack), group ready \(group.ready()), member \(verifiedPair(d, host)), companion's tiles \(sys.tiles(of: src) ?? []), \(why())")
            if verifiedPair(d, host), companionTile(helper, in: src) == anchor, sys.tiles(of: src) == [anchor],
               sys.transferTile(d.tile, to: src, afterBase: true),
               await wait(options.tileMoveWait, every: options.memberEvery, { paired() }) {
                host.directHome = src
                finishRemoval(host, d, group)
                await returnLoan()
            }
            return false
        }
        helper.close()
        closed = true
        let gone = await wait(options.fullScreenWait, every: options.memberEvery) { self.sys.spaceExists(src) == false }
        // (Its activation can make its Desktop current here too, as the companion goes: GitHub Desktop, docked, the real
        // Mac 2026-12-17 23:49:25. Margin's Space made current again.)
        if gone, verifiedPair(d, host), await reclaim("as its companion went") {
            _ = await fitDirect(host, selecting: true, admitting: true)
        }
        guard gone, current(), verifiedPair(d, host), sys.currentSpace(onDisplayOf: s) == s else {
            Diagnostics.warn("host: \(host.id) placed, then not confirmed: companion's Space gone \(gone), member \(verifiedPair(d, host)), current Space \(sys.currentSpace(onDisplayOf: s) ?? 0), \(why())")
            return false
        }
        Diagnostics.note("host: \(host.id) in one Space \(s) with \(group.members.count) guests\(group.dead.isEmpty ? "" : " and \(group.dead.count) placeholder(s)")")
        return true
    }

    private func finishRemoval(_ host: Host, _ d: DirectTile, _ group: FullScreenGroup) {
        group.remove(d.tile)
        host.direct = nil
        host.placedPage = nil
        if group.members.isEmpty {
            if group.restore() {
                retire(group: group)
            } else if !group.dead.isEmpty {
                Diagnostics.note("host: no member left in the single Space, \(group.dead.count) placeholder(s) kept there")
            } else {
                Diagnostics.warn("host: base topology not restored after last detach: expected \(d.base), tiles \(sys.tiles(of: d.space) ?? []), base window \(sys.tileWindow(d.base) ?? 0), membership \(sys.spaces(window: d.shell) ?? []), owner \(group.ownsShell())")
            }
        } else if let survivor = survivor(in: group),
                  let tile = survivor.direct?.tile, let tiles = sys.tiles(of: d.space), group.verified(tiles) {
            _ = group.fit(fitted(survivor), tile: tile, force: true, split: splitPage(survivor))
        }
        saveMarker()
    }

    // A document returned from the single Space as Margin quits: why its app can't be asked to quit, or nil. Its launch
    // and its window its own by every read (one read of another owner during its return is enough to stop), and no
    // question up by Accessibility's word: an unread state read again within a bound, never taken for "none".
    private func quitUnverified(_ host: Host) async -> String? {
        func same() -> Bool { ownsWindow(host) && !host.foreignOwnerRead }
        guard same() else { return host.foreignOwnerRead ? "its window read as another process's" : "its launch or window not its own" }
        if asking(host) { return "a question up" }
        switch await promptRead(pid: host.pid, window: host.window, while: same) {
        case false?: return same() && !asking(host) ? nil : "its launch or window changed"
        case true?: return "a question up"
        case nil: return "its question state unread"
        }
    }

    // The final pair is an ordinary split. For an exclusive launch
    // that Margin is already quitting, let the application close its
    // own full-screen document. Asking for an AX exit first can leave
    // that document without any Space. A polite quit can still be refused.
    private func quitFinalGuest(_ host: Host, _ d: DirectTile) async -> Bool {
        guard quitting, !isSafari(host), let group = groups[d.space], group.guests == 1,
              host.launchedByMargin, host.borrowed == nil, !host.frameChanged, !host.gone,
              host.outsideOpens == 0, !asking(host), verifiedPair(d, host),
              !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }),
              let launch = await controlledLaunch(host),
              let documents = await sys.windows(pid: host.pid), documents.count == 1,
              let doc = documents.first, doc.number == d.document, !doc.modal,
              await sys.asking(pid: host.pid, window: d.document) == false,
              await accountedWindows(host.pid, known: [d.document]),
              host.outsideOpens == 0, !asking(host), ownsWindow(host), verifiedPair(d, host),
              !sys.screenAway(), group.ready(), !quitAsked.contains(host.pid) else { return false }
        let before = Set((sys.serverWindows(pid: host.pid) ?? []).map(\.number))
        let asked = sys.now()
        askQuit(host.pid, bundle: launch.bundleId)
        // (Its app may answer with a question instead (unsaved work: TextEdit's "keep this new document?", the real Mac
        // 2026-12-18 06:31:13): up in this Space, which stays its own as Margin goes, where the person is. Nothing to wait
        // for then: the person answers it once Margin is gone, so Margin's quit is never held `quitWait` for it.)
        var question = false
        let left = await wait(options.quitWait, every: options.lookEvery) {
            if !self.sys.processRuns(pid: host.pid) { return self.sys.tiles(of: d.space) == [d.base] && group.ownsShell() }
            question = self.asking(host) || self.questionSince(host, before: before)
            return question
        }
        if question {
            Diagnostics.note("host: \(host.id): its app answered Margin's quit with a question \(ms(since: asked)) ms after it was asked: left in its full-screen Space with it, where the person is")
            return true
        }
        guard left else {
            Diagnostics.warn("host: final guest still present after quit request")
            return true
        }
        if host.direct?.tile == d.tile { finishRemoval(host, d, group) }
        if hosts[host.id] === host {
            assignments[host.pid] = nil
            launched[host.pid] = nil
            setHost(host.id, nil)
            if shown == host.id { shown = nil }
            sys.stopWatchingOpens(pid: host.pid)
            saveMarker()
            emit(.closed(host.id))
        }
        Diagnostics.note("host: \(host.id) quit from final pair")
        return true
    }

    private func leaveGroup(_ host: Host, _ d: DirectTile) async -> Bool {
        guard let group = groups[d.space], let member = group.members[d.tile] else { return false }
        func owned() -> Bool {
            !asking(host) && !sys.screenAway() && host.direct?.tile == d.tile && memberIntact(d, host)
        }
        guard owned() else {
            Diagnostics.warn("host: \(host.id) not taken out of the single Space: asking \(asking(host)), screen away \(sys.screenAway()), its tile \(host.direct?.tile ?? 0) (was \(d.tile)), member intact \(memberIntact(d, host)), tiles \(sys.tiles(of: d.space) ?? []), its window in \(sys.spaces(window: d.document) ?? [])")
            return false
        }
        leaving.insert(host.id)
        defer { leaving.remove(host.id) }
        // (A previous member's departure can briefly interrupt Accessibility: the read only is repeated, never an exit
        // or a sheet's dismissal.)
        let prompt = await promptRead(pid: host.pid, window: d.document, while: owned)
        guard prompt == false, owned() else {
            Diagnostics.warn("host: \(host.id) not taken out of the single Space: question \(prompt.map { "\($0)" } ?? "unread"), still a member \(owned())")
            return false
        }
        if group.guests == 1 {
            // Moving the last tile away can cause AppKit to re-home the
            // base and leave a vacant parent. Exit as a normal pair.
            // (At Margin's quit, its app made the active one first: the exit of an inactive app's last tile left its
            // window in no Space, TextEdit kept open at the quit, the real Mac 2026-12-18 13:28:22: its tile left Margin's
            // Space and its window never reached a Desktop. Discord's, its app active, reached its Desktop at 11:56:09.)
            // (The same from another Margin window, the person on that one's Space, its own not shown: Music moved from the
            // first window to the second, the real Mac 2026-12-18 17:23:01, "last return incomplete", its window in no
            // Space. Under the screen's cover then, held by its move: `placeProcess`.)
            // (And as its Margin window closes, `releaseGroupNow`: its parked apps not the active one, as at the quit.)
            let away = !quitting && sys.currentSpace(onDisplayOf: d.space) != d.space
            if away, memberIntact(d, host), let now = sys.currentSpace(onDisplayOf: d.space) {
                // (Its Space made the one shown first, and settled, before its app's activation and its exit: an exit asked
                // as the activation's own switch there was still under way left its window in no Space, the real Mac
                // 2026-12-18 17:34:29.)
                let sent = sys.spaceType(now) == ManagedSpace.desktopType ? sys.setCurrentSpace(d.space, from: now, launchDesktop: now)
                    : sys.makeCurrent(d.space, hiding: now) || sys.setCurrentSpace(d.space, from: now, launchDesktop: nil)
                var still = 0
                let there = sent ? await wait(options.fullScreenWait, every: options.memberEvery) {
                    still = self.sys.currentSpace(onDisplayOf: d.space) == d.space ? still + 1 : 0
                    return Double(still) * self.options.memberEvery >= 0.3
                } : false
                Diagnostics.note("host: \(host.id): the last in Margin's Space \(d.space), not the Space shown (\(now)): made current for its exit\(there ? "" : sent ? " (not seen)" : " (not asked)")")
                guard there, memberIntact(d, host) else { return false }
            }
            if quitting || away || releasing, memberIntact(d, host), (sys.frontProcess() ?? sys.frontApp()) != host.pid {
                let made = await sys.activate(pid: host.pid, window: d.document, focus: nil) { self.memberIntact(d, host) }
                let when = quitting ? "at its quit" : away ? "\(d.space), not the Space shown" : "as its Margin window closes"
                Diagnostics.note("host: \(host.id): the last in Margin's Space \(when), its app made the active one before its exit\(made ? "" : " (not taken)")")
            }
            guard memberIntact(d, host), await setFullScreen(host, false) else { return false }
            let returned = await wait(options.fullScreenWait, every: options.lookEvery) {
                if !self.sys.processRuns(pid: host.pid) {
                    return self.sys.tiles(of: d.space) == [d.base] && group.ownsShell()
                }
                if let owner = self.sys.windowOwner(d.document), owner != host.pid { host.foreignOwnerRead = true }
                guard let places = self.sys.spaces(window: d.document), places.count == 1, let desktop = places.first,
                      self.sys.spaceType(desktop) == ManagedSpace.desktopType, self.ownsWindow(host) else { return false }
                return self.sys.tiles(of: d.space) == [d.base] && group.ownsShell()
            }
            guard returned else {
                Diagnostics.warn("host: last return incomplete, shell \(sys.spaces(window: d.shell) ?? []), document \(sys.spaces(window: d.document) ?? []), tiles \(sys.tiles(of: d.space) ?? [])")
                return false
            }
            finishRemoval(host, d, group)
            host.directHome = nil
            Diagnostics.note("host: \(host.id) returned from final pair")
            return true
        }
        guard let helper = group.ops.companion(d.shell, nil) else { return false }
        var closed = false
        defer { if !closed { helper.close() } }
        var target: (UInt64, UInt64)?
        guard await wait(options.fullScreenWait, every: options.memberEvery, {
            guard let places = self.sys.spaces(window: helper.number), places.count == 1, let spare = places.first,
                  spare != d.space, let anchor = self.companionTile(helper, in: spare),
                  self.sys.tiles(of: spare) == [anchor],
                  let pair = self.sys.nativeSpaces(source: spare, shell: d.space),
                  pair.owner == self.ownPid || pair.owner == 0 else { return false }
            target = (spare, anchor)
            return true
        }), let (spare, anchor) = target, !asking(host), memberIntact(d, host) else {
            Diagnostics.warn("host: \(host.id) return companion \(helper.number), membership \(sys.spaces(window: helper.number) ?? []), destination \(target?.0 ?? 0)")
            return false
        }
        guard group.ops.detach(d.tile, spare),
           await wait(options.tileMoveWait, every: options.memberEvery, {
               self.sys.tiles(of: spare) == [anchor, d.tile] && group.owns(d.tile, member, in: spare) &&
                   self.sys.tiles(of: d.space)?.contains(d.tile) == false
           }) else {
            Diagnostics.warn("host: \(host.id) return transfer to \(spare) found \(sys.tiles(of: spare) ?? []), expected \(anchor) and \(d.tile)")
            return false
        }
        host.directHome = spare
        host.exitSpace = spare
        finishRemoval(host, d, group)
        // Exit only a sole document. AXFullScreen on a pair can strand
        // the departing window between Spaces while the sibling is alive.
        guard companionTile(helper, in: spare) == anchor, sys.tiles(of: spare) == [anchor, d.tile] else { return false }
        helper.close()
        closed = true
        return await finishGroupReturn(host, d, group, member: member, spare: spare)
    }

    // The system can keep both tiles alive after the companion closes.
    // Recheck identity before asking the remaining document to exit.
    private func finishGroupReturn(_ host: Host, _ d: DirectTile, _ group: FullScreenGroup,
                                   member: FullScreenGroup.Member, spare: UInt64) async -> Bool {
        func returned() -> Bool {
            // Closing the spare can also end the guest process. Its
            // window can never reach a desktop in that case.
            if !sys.processRuns(pid: host.pid) { return sys.spaceExists(spare) == false }
            // (An unread owner is a read to repeat; another process's, even once, is remembered: `quitUnverified`.)
            if let owner = sys.windowOwner(d.document), owner != host.pid { host.foreignOwnerRead = true }
            guard ownsWindow(host), let places = sys.spaces(window: d.document),
                  places.count == 1, let desktop = places.first else { return false }
            return sys.spaceType(desktop) == ManagedSpace.desktopType && sys.spaceExists(spare) == false
        }
        func alone() -> Bool {
            sys.tiles(of: spare) == [d.tile] && group.owns(d.tile, member, in: spare)
        }
        guard await wait(options.fullScreenWait, every: options.lookEvery, { returned() || alone() }) else {
            Diagnostics.warn("host: \(host.id) return still paired in \(spare), tiles \(sys.tiles(of: spare) ?? [])")
            return false
        }
        if !returned() {
            // (Read again while it stays alone there: Accessibility can miss the read just after its Space changed. A
            // single miss left the App Store, Music, Freeform and Warp full screen at a quit, the real Mac 2026-12-17
            // 20:36:22, "question unread".)
            let answer = await promptRead(pid: host.pid, window: d.document) { alone() && self.ownsWindow(host) && !self.asking(host) }
            // Closing the companion can itself return the app while AX
            // is answering. In that case no exit action is left to send.
            if returned() {
                host.directHome = nil
                return true
            }
            guard answer == false, !asking(host), alone(), ownsWindow(host), !sys.screenAway() else {
                // (Left full screen in the spare: say which read stopped it. 2026-12-17: the App Store left so at a quit.)
                Diagnostics.warn("host: \(host.id) return left in \(spare): question \(answer.map { "\($0)" } ?? "unread"), asking \(asking(host)), alone \(alone()), its window \(ownsWindow(host)), screen away \(sys.screenAway())")
                return false
            }
            let sent = await setFullScreen(host, false)
            // (At Margin's quit, an exit not taken isn't waited for: an install's quit, the copies unlinked as the extension
            // reloads, waited 3 s for each of a split's Safari tiles, its Safari asked to quit that much later and still
            // quitting when the new build started (the real Mac 2026-12-19 20:40: "already open outside Margin").)
            guard await wait(quitting && !sent ? options.lookEvery : 3, every: options.lookEvery, { returned() }) else {
                Diagnostics.warn("host: \(host.id) return exit \(sent) unconfirmed, membership \(sys.spaces(window: d.document) ?? []), tiles \(sys.tiles(of: spare) ?? [])")
                return false
            }
        }
        host.directHome = nil
        Diagnostics.note("host: \(host.id) returned from single Space, spare \(spare) retired")
        return true
    }

    // The Dock's add-tile admission (decisions/2026-12-17-dock-tile-admission.md): a companion of Margin's restored into a
    // one-tile Space of its own (never made current), the document asked to join it by the Dock (DockTiles.swift: the
    // document's app joins as a tile with no transition), then the pair taken in as the old way's is (`admitGroup`): its
    // tile moved into Margin's Space, fitted, the companion closed. No ask of the document's own, no Space of its own,
    // no Space change, no Desktop made current. Where the Dock has the request (27.3) it's the only way a document goes
    // full screen (decisions/2026-12-18-dock-tiles-only.md): the full-screen ask is kept for builds without it.
    // Nil: not tried, nothing changed (the caller decides: window mode where the Dock is the only way); true: admitted;
    // false: failed after the Dock took it, its window not back where it was.
    private func admitDocked(_ host: Host, launch: HostApp, ops: FullScreenGroup.Operations, space s: UInt64, base: UInt64,
                             shell: Int, document: Int, spacing: CGSize, edges: SlotEdges, start: [UInt64]) async -> Bool? {
        guard options.dockTiles, let dockTile = ops.dockTile else { return nil }
        func requested() -> Bool {
            !quitting && !liveOn && !sys.screenAway() && openWanted?() != false &&
                marginWindow == shell && marginSpace == s && hosts[host.id] === host && host.window == document &&
                host.outsideOpens == 0 && !asking(host)
        }
        func current() -> Bool { requested() && ownsWindow(host) }
        func offReasons() -> String {
            [("quitting", quitting), ("live", liveOn), ("screen away", sys.screenAway()),
             ("not wanted", openWanted?() == false), ("another shell", marginWindow != shell), ("another Space", marginSpace != s),
             ("window not its own: \(notOwned(host) ?? "")", !ownsWindow(host)), ("another window", host.window != document),
             ("outside opens", host.outsideOpens != 0), ("asking", asking(host))].filter { $0.1 }.map { $0.0 }.joined(separator: ", ")
        }
        // Where its window is asked from: where it was (`start`), or, after a failure, the Desktop its window came back to
        // out of full screen (a launch's window opens in Margin's Space, and leaves full screen to its Desktop: Cursor and
        // GitHub Desktop, the real Mac 2026-12-18 10:19:24 and 10:29:42, each then never asked again and left outside).
        var home = start
        func backHome() -> Bool {
            guard let places = sys.spaces(window: document) else { return false }
            return places == home || (places.count == 1 && sys.spaceType(places[0]) == ManagedSpace.desktopType)
        }
        // After a failure once the Dock took it: Margin's Space current again, its member forgotten if the group still
        // counts it (never a tile it doesn't count: `memberIntact` keeps one still in Margin's Space), its window let
        // settle. True: back where it was, or alone on its Desktop, nothing of it left anywhere else (asked again by the
        // Dock); false: not. Its window's owner read off a moment as it leaves full screen is waited for, never a stop
        // (Cursor's, the real Mac 2026-12-18 10:29:42: "window not its own" 30 ms after its exit, never asked again).
        func settleBack(_ why: String, tile: UInt64?) async -> Bool {
            if let tile, let g = groups[s], g.members[tile] != nil {
                g.remove(tile)
                if host.direct?.tile == tile { host.direct = nil }
                if g.members.isEmpty, g.restore(), groups[s] === g { groups[s] = nil }
                saveMarker()
            }
            host.directHome = nil
            if let now = sys.currentSpace(onDisplayOf: s), now != s, sys.spaceType(now) == ManagedSpace.desktopType,
               sys.setCurrentSpace(s, from: now, launchDesktop: now) {
                _ = await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: s) == s }
            }
            // (Its own exit from full screen let finish, the window still a moment, before it's asked again.)
            var still = 0
            _ = await wait(options.fullScreenWait, every: options.memberEvery) {
                guard current() || self.ownerOnlyOff(host) else { return true }
                let settled = current() && backHome() && self.sys.bounds(window: document) != nil
                still = settled ? still + 1 : 0
                return still * Int(self.options.memberEvery * 1000) >= 300
            }
            if current(), await sys.isFullScreen(pid: host.pid, window: document) == true {
                _ = await wait(options.fullScreenWait, every: options.memberEvery) { (!current() && !self.ownerOnlyOff(host)) || backHome() }
            }
            // (Not where it was if it's a tile in Margin's Space: an ordinary window there reads the same Space.)
            let tiled = sys.tiles(of: s).map { $0.contains { self.sys.tileWindow($0) == document } } ?? true
            guard current(), !tiled, backHome(), sys.currentSpace(onDisplayOf: s) == s,
                  await sys.isFullScreen(pid: host.pid, window: document) != true else {
                Diagnostics.warn("host: \(host.id): \(why): its window in \(sys.spaces(window: document) ?? []) (it was in \(home)), current \(sys.currentSpace(onDisplayOf: s) ?? 0)\(tiled ? ", a tile in Margin's Space" : "")\(offReasons().isEmpty ? "" : ", " + offReasons()): not asked again")
                return false
            }
            if let places = sys.spaces(window: document), places != home {
                Diagnostics.note("host: \(host.id): its window back on its Desktop \(places) (it was in \(home)): asked from there")
                home = places
            }
            return true
        }
        // A freshly launched app's own activation makes its Desktop current, before the Dock's ask or while the companion
        // is made (the real Mac 2026-12-18 00:40:44: Music, the App Store, Freeform and Games, each opened then in window
        // mode): Margin's Space made current again, under the screen's cover. True: current.
        func backToMargin(_ when: String) async -> Bool {
            guard let now = sys.currentSpace(onDisplayOf: s), now != s else { return sys.currentSpace(onDisplayOf: s) == s }
            guard current(), sys.spaceType(now) == ManagedSpace.desktopType, sys.setCurrentSpace(s, from: now, launchDesktop: now) else { return false }
            let ok = await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: s) == s }
            Diagnostics.note("host: \(host.id): its Desktop \(now) made current \(when): Margin's Space current again\(ok ? "" : " (not seen)")")
            return ok
        }
        // One try: nil, not tried (nothing changed); true, admitted; false, failed after the Dock took it (`back` says
        // whether its window is back where it was).
        var back = false
        func once(_ attempt: Int) async -> Bool? {
            back = false
            _ = await backToMargin("before the Dock's ask")
            guard current(), sys.currentSpace(onDisplayOf: s) == s, sys.spaces(window: document) == home,
                  let group = groups[s] ?? FullScreenGroup(ops, system: sys, space: s, shell: shell, base: base),
                  group.space == s, group.shell == shell, group.base == base, group.ready(),
                  FullScreenGroup.Plan(fitted(host), guests: group.guests + 1, split: splitPage(host)) != nil else {
                Diagnostics.note("host: \(host.id): not asked of the Dock (try \(attempt)): \(offReasons().isEmpty ? "" : offReasons() + ", ")current Space \(sys.currentSpace(onDisplayOf: s) ?? 0), its window in \(sys.spaces(window: document) ?? []) (it was in \(home)), group ready \(groups[s]?.ready().description ?? "none yet")")
                return nil
            }
            let t0 = sys.now()
            guard let helper = ops.companion(shell, nil) else {
                Diagnostics.note("host: \(host.id): no companion window for the Dock's parent (try \(attempt))")
                return nil
            }
            var handed = false
            defer { if !handed { helper.close() } }
            var source: UInt64 = 0, anchor: UInt64 = 0
            func companionSpace() async {
                _ = await wait(options.tileMoveWait, every: options.memberEvery) {
                    guard requested() else { return true }
                    // LaunchServices can briefly lose Safari during startup. Keep
                    // waiting only while its original window is still there.
                    // Never ask the Dock without the full launch check below.
                    guard self.ownsWindow(host) else {
                        return !self.isSafari(host) || !host.launchedByMargin ||
                            self.sys.windowOwner(document) != launch.pid ||
                            self.sys.app(pid: launch.pid).map { !launch.identifies($0) } == true
                    }
                    guard let spaces = self.sys.spaces(window: helper.number), spaces.count == 1, let c = spaces.first, c != s,
                          self.sys.spaceType(c) == ManagedSpace.fullScreenType, let a = self.companionTile(helper, in: c) else { return false }
                    source = c
                    anchor = a
                    return true
                }
            }
            await companionSpace()
            if current(), sys.currentSpace(onDisplayOf: s) != s, await backToMargin("as its companion was made"), source == 0 {
                await companionSpace()
            }
            guard source != 0, current(), sys.currentSpace(onDisplayOf: s) == s, sys.spaces(window: document) == home else {
                let off = offReasons()
                Diagnostics.note("host: \(host.id): no one-tile Space of the companion's within \(ms(since: t0)) ms (try \(attempt))\(off.isEmpty ? "" : " (\(off))")\(sys.currentSpace(onDisplayOf: s) == s ? "" : " (Margin's Space not current)")")
                return nil
            }
            // (The Dock refuses while a Space change is under way (its `switching`): asked again for `memberWait`.)
            var tile = dockTile(source, document)
            if tile == nil {
                let until = sys.now() + options.memberWait
                while tile == nil, sys.now() < until, current(), sys.tiles(of: source) == [anchor], sys.spaces(window: document) == home {
                    await sys.sleep(options.lookEvery)
                    tile = dockTile(source, document)
                }
            }
            guard let tile else {
                Diagnostics.note("host: \(host.id): the Dock didn't add its window \(document) to Space \(source) (try \(attempt), asked for \(ms(since: t0)) ms)")
                return nil
            }
            let t1 = sys.now()
            guard await wait(options.tileMoveWait, every: options.memberEvery, {
                !current() || (self.sys.tiles(of: source) == [anchor, tile] && self.sys.tileWindow(tile) == document &&
                               self.sys.spaces(window: document) == [source])
            }), current(), sys.tiles(of: source) == [anchor, tile], sys.spaces(window: document) == [source] else {
                Diagnostics.warn("host: \(host.id): the Dock's tile \(tile) for window \(document) not seen beside the companion (try \(attempt), tiles \(sys.tiles(of: source) ?? []), its window in \(sys.spaces(window: document) ?? []))")
                helper.close()
                await leaveDocked(host, from: source, margin: s)
                back = await settleBack("the Dock's tile not seen", tile: tile)
                return false
            }
            Diagnostics.note("host: \(host.id) joined Space \(source) by the Dock's tile \(tile) in \(ms(since: t1)) ms (its companion's \(ms(since: t0)) ms in all\(attempt > 1 ? ", try \(attempt)" : "")), Margin's Space current")
            host.directHome = source
            let d = DirectTile(source: source, tile: tile, space: s, base: base, shell: shell, document: document, spacing: spacing, edges: edges)
            handed = true
            guard await admitGroup(host, d, launch: launch, ops: ops, docked: (helper, anchor)) else {
                helper.close()
                // (Still a member in Margin's Space, its move back not taken: kept so, fitted at its next show, never left
                // a stray tile the group doesn't count: one such tile failed every later open and every return at the
                // quit, the real Mac 2026-12-17 23:07:48, VS Code.)
                if host.direct?.tile == tile, memberIntact(d, host), current() {
                    Diagnostics.warn("host: \(host.id): the Dock admission stopped with its tile \(tile) in Margin's Space: kept a member there")
                    return true
                }
                Diagnostics.warn("host: \(host.id) Dock admission stopped at \(sys.currentSpace(onDisplayOf: s) ?? 0) (try \(attempt)), document \(sys.spaces(window: document) ?? []), source \(source)")
                await leaveDocked(host, from: source, margin: s)
                back = await settleBack("the Dock admission stopped", tile: tile)
                return false
            }
            return true
        }
        // (A failure with its window back where it was, nothing of it left elsewhere: asked of the Dock once more. Its
        // app may have left the tile on its own as it activated; a second ask finds it settled.)
        let first = await once(1)
        guard first == false, back else { return first }
        Diagnostics.note("host: \(host.id): its window back where it was: asked of the Dock again")
        return await once(2)
    }

    // A docked admission that failed after the Dock took the window: its companion closed, the window alone in full
    // screen in what was the companion's Space; asked out of full screen, so no Space of its own is left behind (the real
    // Mac 2026-12-17 22:42: App Store, Warp and Games each left in one). Only its own window, still there.
    // Never while that Space is the current one: Margin's made current first, a real change the Dock hears. A current
    // Space destroyed under the Dock sends it to the Desktop while the window server makes Margin's current: the Dock then
    // believes its Desktop current and shows itself over Margin's Space until the person's next switch (Cursor, the real
    // Mac 2026-12-18 10:29:42: the Dock up over the page for every app after it).
    // (Or in a full-screen Space of its own by then: a launch that activates itself has the Dock slide to its Desktop, and a
    // tile moved during that slide is put in one as it ends (HostsMachine, the real Mac 2026-12-22 10:07:39). It never left
    // that by itself: its open failed 12 s later, the window left there.)
    private func leaveDocked(_ host: Host, from source: UInt64, margin s: UInt64) async {
        _ = await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.tiles(of: source)?.count ?? 0 <= 1 }
        func inFullScreen() -> UInt64? {
            guard ownsWindow(host), let places = sys.spaces(window: host.window), places.count == 1, let own = places.first, own != s,
                  own == source || sys.spaceType(own) == ManagedSpace.fullScreenType else { return nil }
            return own
        }
        func alone(_ own: UInt64) -> Bool { sys.tiles(of: own).map { $0.count == 1 && self.sys.tileWindow($0[0]) == host.window } ?? false }
        if let own = inFullScreen(), own != source { _ = await wait(options.memberWait, every: options.memberEvery) { inFullScreen() != own || alone(own) } }
        guard let own = inFullScreen(), alone(own) else { return }
        if sys.currentSpace(onDisplayOf: s) == own {
            let sent = sys.makeCurrent(s, hiding: own) || sys.setCurrentSpace(s, from: own, launchDesktop: nil)
            let back = sent ? await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: s) == s } : false
            Diagnostics.note("host: \(host.id): the Dock's Space \(own) current as its admission failed: Margin's Space made current first\(back ? "" : " (not seen)")")
        }
        let out = await setFullScreen(host, false)
        let left = await wait(options.fullScreenWait, every: options.memberEvery) { self.sys.spaceExists(own) == false }
        host.directHome = nil
        Diagnostics.note("host: \(host.id): its window asked out of the Dock's Space \(own)\(own == source ? "" : " (one of its own)") after the failed admission\(out ? "" : " (Accessibility didn't take it)")\(left ? ", the Space gone" : ", the Space still there")")
    }

    private func tryDirect(_ host: Host, in target: HostDestination, launch: HostApp, retry: Bool, restoringPane: Bool = false) async -> DirectResult {
        // From 27.3 single-Space is the only full-screen route (decisions/2026-12-17-remove-tile-and-document-routes.md).
        // Without its group, ordinary placement takes the window.
        guard let ops = groupOperations else { return .ordinary }
        // (A split's pane is taken in within its layout, at its pane (`paneTile`); anything else only as a lone show.)
        // Re-admitting a tile we just detached must also work for the main
        // pane, which already has its split rect during rollback.
        let pane = paneTile(host) || restoringPane || freshMain(host)
        if applyingLayout, !pane, host.rect != nil || core.layoutCount > 1 { return .ordinary }
        guard options.directTiles, case .fullScreen(let space) = target, pane || (host.id.safariRole == .main && host.role == .main),
              host.directAttempt == .ready || retry, !quitting, !host.fixedLauncher,
              let list = sys.tiles(of: space), let base = list.first,
              groups[space]?.verified(list) ?? (list.count == 1),
              sys.tileWindow(base) == marginWindow, let spacing = groups[space]?.originalSpacing ?? sys.tileSpacing(space),
              let edges = sys.reserved(space: space), edges.usable, FullScreenGroup.Plan(placementFor(host), guests: 1, split: splitPage(host)) != nil,
              ownsWindow(host) else { return .ordinary }
        let shell = marginWindow, document = host.window
        // Only the explicit Open in Margin action can lend a desktop window.
        // This authorizes its new tile, never its process or an existing Space.
        // (A loan taken out of another Margin window's group by Margin itself, back alone on its Desktop: lent again here
        // (`departedTo`), as it was by Open in Margin.)
        func eligibleForGroup() -> Bool {
            guard let borrowed = host.borrowed else { return host.launchedByMargin }
            return !host.launchedByMargin && (!host.taken || host.departedTo != nil) && !retry &&
                borrowed.identifies(launch) && assignments[host.pid] == nil && launched[host.pid] == nil &&
                sys.isHidden(pid: host.pid) == false && ownsWindow(host)
        }
        // (Another host of the same process only for a window a copy made, beside the others its copy made: a browser's
        // main and its panes, each a window of its own; the lab's two windows of one app, side by side as tiles.)
        func sharesProcess() -> Bool {
            let copyMade = pane || (host.dissolvedTo != nil && host.role == .main)
            return hosts.values.contains { $0 !== host && $0.pid == host.pid && (!copyMade || host.safariWindow == nil || $0.safariWindow == nil) }
        }
        // (Main taken apart from the group into a Space of its own (`dissolvedTo`) is taken back in at its pane's rect,
        // alone, before its split is laid out around it: `applyLayout`.)
        let rejoinAlone = !applyingLayout && host.dissolvedTo != nil && host.role == .main
        guard eligibleForGroup(), host.outsideOpens == 0,
              pane || (!applyingLayout && host.rect == nil) || rejoinAlone, !liveOn, !sys.screenAway(),
              !sharesProcess(),
              FullScreenGroup.Plan(fitted(host), guests: list.count, split: splitPage(host)) != nil else { return .ordinary }
        let guest = presentationGuest(host, launch: launch)
        var request = guest.flatMap { presentations?.reserve($0, pane: 0) }
        if guest != nil && request == nil { Diagnostics.note("host: native presentation reservation disagreed") }
        defer { request?.retire() }
        func wanted() -> Bool {
            !quitting && openWanted?() != false && host.window == document &&
                marginWindow == shell && marginSpace == space && hosts[host.id] === host
        }
        func source() -> UInt64? { guestSpace(host, sys.spaces(window: host.window)) }
        func declined() -> DirectResult {
            host.directAttempt = !retry && host.launchedByMargin && !isSafari(host) ? .retryOnSelection : .declined
            return .ordinary
        }
        func admitted() async -> DirectResult { await admittedDirect(host, launch: launch, space: space) }
        let restored = source()
        Diagnostics.note("host: \(host.id) admission window \(sys.spaces(window: document) ?? []), restored \(restored ?? 0), selected \(sys.currentSpace(onDisplayOf: space) ?? 0)")
        // WindowServer can publish a window while AX is still starting or
        // changing Spaces. Only repeat missing reads on an unchanged launch.
        func launchPrompt(in location: UInt64) async -> Bool? {
            let answer = await sys.asking(pid: host.pid, window: document)
            guard answer == nil, !retry, restored == nil,
                  case .app = host.target, host.launchedByMargin, !host.taken, host.borrowed == nil,
                  host.outsideOpens == 0, wanted(), !asking(host), screenHeld, !sys.screenAway(),
                  let here = sys.currentSpace(onDisplayOf: space), here == space || here == location,
                  sys.spaces(window: document) == [location] else { return answer }
            func unchanged() -> Bool {
                wanted() && ownsWindow(host) && destination == target && !asking(host) &&
                    launch.identifies(sys.app(pid: host.pid)) && host.outsideOpens == 0 &&
                    screenHeld && !sys.screenAway() && sys.currentSpace(onDisplayOf: space) == here &&
                    sys.spaces(window: document) == [location] && sys.tiles(of: space) == list &&
                    sys.tileWindow(base) == shell
            }
            let until = sys.now() + options.memberWait
            for attempt in 1...3 {
                await sys.sleep(attempt == 1 ? options.memberEvery : options.lookEvery)
                guard sys.now() < until, unchanged() else { return nil }
                let reply = await sys.asking(pid: host.pid, window: document)
                guard unchanged() else { return nil }
                if let reply { return reply }
            }
            Diagnostics.note("host: \(host.id): prompt state still unavailable for window \(document) in \(location)")
            return nil
        }
        // A regular launch may need focus before it can enter full screen.
        // Only undo our own activation, never a move to another Space.
        var activatedDesktop: UInt64?
        var selectedAt: Double?
        func restoreLaunchSpace() {
            guard let desk = activatedDesktop, let selectedAt, sys.uninterrupted(since: selectedAt) else { return }
            activatedDesktop = nil
            guard wanted(), destination == target, !sys.screenAway(), host.outsideOpens == 0,
                  sys.tiles(of: space) == list, sys.tileWindow(base) == shell,
                  sys.frontApp() == host.pid, ownsWindow(host), launch.identifies(sys.app(pid: host.pid)),
                  !asking(host) else { return }
            _ = sys.setCurrentSpace(space, from: desk, launchDesktop: desk)
        }
        // Margin's screen held by its picture (`screenCover`) from the first ask to the end of the entry, as the
        // ordinary route's ask holds it: the freeze alone holds ~1.7 s, and an entry that outlasts it (Warp taken in
        // with Open in Margin, 1990 ms, the real Mac 2026-12-17 16:51:32) showed the slide back from its own Space as
        // the screen shifting. Let go under the freeze (taken again if its watchdog revealed it meanwhile), with
        // Margin's Space current again (`restoreLaunchSpace` first).
        var covered = false
        func uncoverEntry() {
            guard covered else { return }
            covered = false
            let f = holdFreeze()
            freezeAgain()
            releaseCover()
            releaseFreeze(f)
        }
        defer { restoreLaunchSpace(); uncoverEntry() }
        var refusalCheck: (after: Double, start: [UInt64])?
        // An ask taken but never acted on because its app wasn't in front: macOS made the launch's Desktop current for
        // the ask and that Desktop's last app took the front (System Settings over Warp, 2026-12-17 11:31:39: no Space
        // of its own, declined at the refusal check, then window mode, which can't reach a full-screen Space on 27.3).
        // Asked once more: its Desktop current, its app in front, the ask again. Only with another app read in front, or its own asked with its Desktop not current (its own
        // in front asked from its Desktop, or the front unread: its refusal is its app's, window mode at once as before),
        // for one fresh launch, under the screen cover, nothing pressed since.
        // (Also with its own app in front when its first ask was made with Margin's Space current, its Desktop not:
        // the app in front at its launch, so not made so by Margin first, its Desktop made current by macOS only after
        // the ask, and no transition begun (Warp, the real Mac 2026-12-17 17:05:22: window mode then, which on 27.3
        // can't reach a full-screen Space). Asked from its Desktop, its app in front, it's the ask the activation
        // below makes for an app not in front.)
        // (Also its window opened in Margin's Space, the current one, and its ask refused there: an app that takes it
        // only on a Desktop (Reminders, the real Mac 2026-11-28; on 27.3 declined into window mode, which can't reach a
        // full-screen Space). Its process placed on its Desktop first (`assign`: its windows go with it, as a launch's
        // window opens there), then asked there as above, whatever app is in front.)
        var askedAgain = false
        var askedOffDesktop = false
        // A fresh document asked from Margin's Space first, its Desktop's activation left to the ask again (true); the
        // old way, activated first (false); neither applies (nil).
        var askedFirst: Bool?
        // The Spaces its window was asked from again (its Desktop), nil: not asked.
        func askAgainInFront(_ start: [UInt64]) async -> [UInt64]? {
            let inMargin = start == [space]
            let other = sys.frontApp()
            guard !askedAgain, inMargin || other.map({ $0 != host.pid || askedOffDesktop }) == true,
                  !retry, case .app = host.target, host.launchedByMargin, !host.taken,
                  host.borrowed == nil, host.directHome == nil, host.outsideOpens == 0, !applyingLayout, !liveOn,
                  host.rect == nil, start.count == 1, let from = start.first,
                  let desktop = inMargin ? sys.desktop(onDisplayOf: space) : from, desktop != space,
                  sys.spaceType(desktop) == ManagedSpace.desktopType, sys.desktop(onDisplayOf: space) == desktop,
                  wanted(), ownsWindow(host), destination == target, !asking(host),
                  launch.identifies(sys.app(pid: host.pid)), sys.spaces(window: document) == start,
                  sys.tiles(of: space) == list, sys.tileWindow(base) == shell,
                  let here = sys.currentSpace(onDisplayOf: space), here == space || here == desktop else { return nil }
            askedAgain = true
            freezeAgain()
            guard screenHeld, !sys.screenAway() else { return nil }
            let t0 = sys.now()
            if inMargin {
                guard await controlledLaunch(host) != nil, wanted(), destination == target, sys.spaces(window: document) == start,
                      sys.assign(launch, to: desktop),
                      await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: document) == [desktop] }),
                      wanted(), ownsWindow(host), destination == target, launch.identifies(sys.app(pid: host.pid)) else {
                    Diagnostics.note("host: \(host.id): its full screen refused in Margin's Space: its process not placed on its Desktop \(desktop) (its window in \(sys.spaces(window: document) ?? []))")
                    return nil
                }
                Diagnostics.note("host: \(host.id): its full screen refused in Margin's Space: its process placed on its Desktop \(desktop) in \(ms(since: t0)) ms, to be asked there")
            }
            let asked = [desktop]
            guard await launchPrompt(in: desktop) == false else { return nil }
            let focus = DesktopFocus(launch: launch, window: document, desktop: desktop, shell: space, started: t0)
            var selected = false
            if sys.currentSpace(onDisplayOf: space) != desktop {
                guard sys.setCurrentSpace(desktop, from: space, launchDesktop: desktop),
                      await wait(options.askAgainFrontWait, every: options.memberEvery, {
                          self.sys.currentSpace(onDisplayOf: space) == desktop
                      }) else { return nil }
                selected = true
                if activatedDesktop == nil {
                    activatedDesktop = desktop
                    selectedAt = t0
                }
            }
            var fronted = sys.frontApp() == host.pid
            if !fronted, await sys.focusLaunch(focus) {
                fronted = await wait(options.askAgainFrontWait, every: options.memberEvery) { self.sys.frontApp() == host.pid }
            }
            guard fronted, wanted(), ownsWindow(host), !asking(host), sys.spaces(window: document) == asked,
                  sys.currentSpace(onDisplayOf: space) == desktop, sys.uninterrupted(since: t0) else {
                Diagnostics.note("host: \(host.id): its full screen not asked again with \(other.map { "\($0)" } ?? "the front unread") in front (front now \(sys.frontApp() ?? 0), current \(sys.currentSpace(onDisplayOf: space) ?? 0), its Desktop \(desktop))")
                return nil
            }
            let taken = await setFullScreen(host, true)
            let why = inMargin ? "its window in Margin's Space" : other == host.pid ? "its app in front, asked with its Desktop not current" : "\(other ?? 0) in front"
            Diagnostics.note("host: \(host.id): its full screen not begun within \(String(format: "%.1f", options.fullScreenRefusal)) s with \(why): \(selected ? "its Desktop made current, " : "")its app in front, asked again\(taken ? "" : " (Accessibility didn't take it)") in \(ms(since: t0)) ms")
            return taken ? asked : nil
        }
        if retry && restored != nil { return .failed }
        if host.borrowed != nil, let restored, restored != host.directHome { return .failed }
        if restored == nil {
            let wasOnDesktop = assignments[host.pid]?.destination == host.originalSpace && host.originalSpace != nil
            // (A member macOS returned to a Desktop, still there: `forgetDeparted`.)
            let departed = host.departedTo.map { sys.spaces(window: host.window) == [$0] } ?? false
            guard !host.taken || host.directHome != nil || wasOnDesktop || departed || retry,
                  let start = sys.spaces(window: host.window), start.count == 1,
                  let desktop = start.first, desktop == space || sys.spaceType(desktop) == ManagedSpace.desktopType,
                  !asking(host) else { return .ordinary }
            guard await launchPrompt(in: desktop) == false else { return .ordinary }
            if !isSafari(host) {
                let info = await sys.window(pid: host.pid, number: host.window)
                Diagnostics.note("host: \(host.id) initial AX resizable \(info?.resizable == true), eligible \(info?.canFullScreen == true), modal \(info?.modal == true), full \(info?.fullScreen == true)")
                if retry {
                    // No Dock negotiation, relaunch, desktop jump or extra
                    // request for a shared process or a user-owned window.
                    guard let info, info.resizable, info.canFullScreen, info.zoomable, !info.fullScreen,
                          !info.modal, !info.minimized, start == [space], info.number == host.window,
                          await controlledLaunch(host) != nil, canRetryDirect(host, in: space),
                          info.number == host.window, !asking(host),
                          screenHeld, !sys.screenAway(), sys.currentSpace(onDisplayOf: space) == space,
                          sys.spaces(window: host.window) == start, sys.orderedIn(window: host.window) == true,
                          sys.tiles(of: space) == list, sys.tileWindow(base) == marginWindow,
                          sys.fullScreenSpaceOwners()?.values.contains(host.pid) == false else { return .ordinary }
                }
                if let info {
                    guard !info.modal, !info.minimized else { return .ordinary }
                    host.resizable = info.resizable
                    host.mode = info.canFullScreen ? .fullScreen : .window
                    if !info.canFullScreen {
                        guard info.resizable, await controlledLaunch(host) != nil,
                              await dockForFullScreen(host, isNew: false) == .fullScreen else { return .ordinary }
                    }
                } else if !host.unseen && !host.resizable { return .ordinary }
            }
            if let borrowed = host.borrowed {
                // (In Margin's Space only the window Margin's reopen of a windowless app just made, an ordinary window
                // there, never a tile: Open in Margin itself lends only a Desktop's, `soleDesktopWindow`.)
                guard let loan = await soleDesktopWindow(borrowed, orReopenedIn: host.reopenedLoan ? space : nil),
                      loan.number == host.window, loan.canFullScreen,
                      sys.spaces(window: document) == start, sys.bounds(window: document) != nil, !asking(host),
                      eligibleForGroup(), host.outsideOpens == 0, sys.currentSpace(onDisplayOf: desktop) == space,
                      sys.desktop(onDisplayOf: space) == desktop || (host.reopenedLoan && desktop == space)
                else { return .failed }
            }
            guard wanted(), ownsWindow(host), destination == target else { return .failed }
            // (Safari with no toolbar: this window's made again while it's still an ordinary one, before the cover; a
            // bare freeze over it renewed after it, `renewFreeze`.)
            if await bareBefore(host) { renewFreeze("\(host.id)'s toolbar made again") }
            guard wanted(), ownsWindow(host), destination == target else { return .failed }
            if !quitting, !sys.screenAway(), sys.currentSpace(onDisplayOf: space) == space {
                covered = holdCover()
            }
            if !host.taken && !host.frameChanged {
                host.original = sys.bounds(window: host.window)
                host.originalSpace = sys.spaceType(desktop) == ManagedSpace.desktopType ? desktop : sys.desktop(onDisplayOf: space)
            }
            // The Dock's add-tile (`admitDocked`): an ordinary window on its Desktop, or in Margin's Space (a launch with no
            // Dock icon opens there), joins a companion's one-tile Space with no ask of its own and no Space change, then
            // is taken in. Every such document where the Dock has the request: a fresh launch, a retry, one shown before
            // and back on its Desktop, a window lent by Open in Margin. Not tried there (nothing changed): window mode,
            // asked again at its next selection; the full-screen ask below only where the Dock has no such request.
            if ops.dockTile != nil, options.dockTiles {
                guard host.directHome == nil, desktop == space || sys.spaceType(desktop) == ManagedSpace.desktopType,
                      pane || (!applyingLayout && host.rect == nil), !liveOn, isSafari(host) || host.mode == .fullScreen else { return .ordinary }
                switch await admitDocked(host, launch: launch, ops: ops, space: space, base: base, shell: shell,
                                         document: document, spacing: spacing, edges: edges, start: start) {
                case true?: return await admitted()
                case false?: return .failed
                case nil:
                    guard wanted(), ownsWindow(host), destination == target else { return .failed }
                    return isSafari(host) ? .ordinary : declined()
                }
            }
            // Some apps accept AXFullScreen on an inactive desktop and never
            // start the transition. Activate the one fresh document while the
            // screen is covered. Existing apps and background work stay put.
            // (Asked from Margin's Space first now: this activation only if
            // that ask hasn't begun within `askFirstRefusal`, by the ask
            // again from its Desktop, `askAgainInFront`.)
            if !retry, case .app = host.target,
               !host.taken, host.borrowed == nil, host.launchedByMargin, host.directHome == nil,
               host.outsideOpens == 0, !applyingLayout, !liveOn, host.rect == nil,
               desktop != space, sys.policy(pid: host.pid) == .regular,
               sys.frontApp() != host.pid, screenHeld, !sys.screenAway(),
               sys.currentSpace(onDisplayOf: space) == space, sys.desktop(onDisplayOf: space) == desktop,
               !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }) {
                askedFirst = !options.frontBeforeAsk
            }
            if askedFirst == false, !retry, case .app = host.target,
               !host.taken, host.borrowed == nil, host.launchedByMargin, host.directHome == nil,
               host.outsideOpens == 0, !applyingLayout, !liveOn, host.rect == nil,
               desktop != space, sys.policy(pid: host.pid) == .regular,
               sys.frontApp() != host.pid, screenHeld, !sys.screenAway(),
               sys.currentSpace(onDisplayOf: space) == space, sys.desktop(onDisplayOf: space) == desktop,
               !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }),
               await controlledLaunch(host) != nil {
                func currentLaunch() -> Bool {
                    wanted() && ownsWindow(host) && launch.identifies(sys.app(pid: host.pid)) &&
                        destination == target && !asking(host) && host.outsideOpens == 0 &&
                        sys.spaces(window: document) == start && sys.orderedIn(window: document) == true &&
                        sys.tiles(of: space) == list && sys.tileWindow(base) == shell && !sys.screenAway()
                }
                guard currentLaunch(), screenHeld, sys.currentSpace(onDisplayOf: space) == space else { return .failed }
                let deadline = sys.now() + options.askAgainFrontWait
                // Selecting a desktop can put Finder in front even after
                // the app accepted AXFrontmost. Select first, then request
                // focus only on the verified launch desktop, at most once.
                let focus = DesktopFocus(launch: launch, window: document, desktop: desktop, shell: space,
                                         started: sys.now())
                guard sys.setCurrentSpace(desktop, from: space, launchDesktop: desktop) else { return .failed }
                activatedDesktop = desktop
                selectedAt = focus.started
                var requested = false
                func ready() async -> Bool {
                    while wanted(), screenHeld, !sys.screenAway(), !asking(host),
                          let here = sys.currentSpace(onDisplayOf: space), here == desktop || here == space {
                        if here == desktop, !requested || sys.frontApp() == host.pid {
                            guard currentLaunch() else { break }
                            guard await launchPrompt(in: desktop) == false else {
                                // Leave a possible question where it appeared.
                                activatedDesktop = nil
                                return false
                            }
                            guard currentLaunch(), screenHeld, sys.currentSpace(onDisplayOf: space) == desktop,
                                  sys.uninterrupted(since: focus.started) else { break }
                            if sys.frontApp() == host.pid { return true }
                            if !requested {
                                guard sys.now() < deadline, await sys.focusLaunch(focus) else { break }
                                requested = true
                                continue
                            }
                        }
                        guard sys.now() < deadline else { break }
                        await sys.sleep(options.memberEvery)
                    }
                    Diagnostics.note("host: \(host.id): launch did not settle (requested \(requested), desktop \(desktop), current \(sys.currentSpace(onDisplayOf: space) ?? 0), front \(sys.frontApp() ?? 0))")
                    return false
                }
                guard await ready() else { return .failed }
            }
            askedOffDesktop = desktop != space && sys.currentSpace(onDisplayOf: space) != desktop
            var asked = await setFullScreen(host, true)
            if !asked && source() == nil {
                // A busy launching app can complete a refused AX write later.
                // Wait for that one transition before trying the same window
                // once more. The browser already has its own request budget.
                let arrived = await wait(options.memberWait, every: options.lookEvery) {
                    source() != nil || self.quitting || self.openWanted?() == false
                }
                guard wanted(), ownsWindow(host), destination == target else { return .failed }
                if !arrived, !retry, !isSafari(host), await sys.isFullScreen(pid: host.pid, window: host.window) == false,
                   await sys.asking(pid: host.pid, window: host.window) == false,
                   wanted(), ownsWindow(host), sys.spaces(window: host.window) == start, destination == target {
                    asked = await setFullScreen(host, true)
                }
                if !asked && source() == nil {
                    Diagnostics.note("host: \(host.id): full-screen request declined")
                    return isSafari(host) ? .ordinary : declined()
                }
            }
            if host.launchedByMargin && !isSafari(host) {
                refusalCheck = (sys.now() + (askedFirst == true ? options.askFirstRefusal : options.fullScreenRefusal), start)
            }
        }
        // The Space is announced before the app has finished entering it.
        // Wait for membership AND the tile's own window ID. A late system
        // switch may only be undone from that specific guest Space.
        var pair: (UInt64, UInt64)?
        var lostRestoredSpace = false
        _ = await wait(options.fullScreenWait, every: options.every) {
            if self.quitting || !self.sys.processRuns(pid: host.pid) || self.hosts[host.id] !== host { return true }
            guard let src = source() else {
                // Safari can create our normal window in a restored Space
                // while macOS removes it. That Space can never yield a tile.
                // Require both the disappearance and a known landing place.
                if let restored, !retry, !host.taken, host.launchedByMargin, host.safariWindow != nil,
                   let now = self.sys.spaces(window: document), now.count == 1, let next = now.first,
                   next == space || self.sys.spaceType(next) == ManagedSpace.desktopType,
                   self.sys.listedFullScreenSpaces()?.contains(restored) == false {
                    lostRestoredSpace = true
                    return true
                }
                // AX can acknowledge without starting a transition. Check
                // once, only after the refusal deadline. Any progress or
                // uncertain read keeps the full native transition budget.
                if let check = refusalCheck, self.sys.now() >= check.after {
                    refusalCheck = nil
                    if await self.sys.isFullScreen(pid: host.pid, window: host.window) == false,
                       self.sys.spaces(window: host.window) == check.start,
                       self.sys.fullScreenSpaceOwners()?.values.contains(host.pid) == false {
                        // (Once: its own refusal check again after the ask again.)
                        guard let asked = await askAgainInFront(check.start) else { return true }
                        refusalCheck = (self.sys.now() + self.options.fullScreenRefusal, asked)
                    }
                }
                return false
            }
            refusalCheck = nil
            guard let tiles = self.sys.tiles(of: src) else { return false }
            if tiles.count > 1 { return true }
            guard let t = tiles.first,
                  self.sys.tileWindow(t) == host.window else { return false }
            pair = (src, t)
            return true
        }
        // Some launches create the full-screen Space without selecting it.
        // Return to the verified shell before selecting that new document.
        restoreLaunchSpace()
        guard host.window == document, hosts[host.id] === host else { return .failed }
        if let (src, _) = pair, restored == nil { host.directHome = src }
        guard wanted() else {
            Diagnostics.note("host: \(host.id) launch superseded during full-screen entry")
            return .failed
        }
        if lostRestoredSpace {
            guard ownsWindow(host), destination == target, launch.identifies(sys.app(pid: host.pid)),
                  sys.tiles(of: space) == list, sys.tileWindow(base) == shell else { return .failed }
            request?.retire()
            request = nil
            Diagnostics.note("host: restored Safari Space retired under a new window, requesting full screen on its current display")
            return await tryDirect(host, in: target, launch: launch, retry: true)
        }
        guard let (src, tile) = pair, !quitting, ownsWindow(host), destination == target,
              sys.tiles(of: space) == list, sys.tileWindow(base) == marginWindow else {
            Diagnostics.note("host: \(host.id): no verified single native tile after the full-screen request")
            if restored == nil, host.launchedByMargin, !isSafari(host), !quitting,
               destination == target, ownsWindow(host), source() == nil { return declined() }
            return .ordinary
        }
        // A new launch can restore its own full-screen Space before AX sees
        // the window. Admit it into the group only for one verified launch
        // and one window. Do not transfer its existing tile if admission fails.
        let restoring = restored != nil &&
            host.launchedByMargin && host.borrowed == nil && !host.taken && !isSafari(host) &&
            !applyingLayout && host.rect == nil
        // (A split's Safari pane made by its copy while Safari's main is a member: Safari opens every new window in full
        // screen in a Space of its own (decisions/2026-12-19-card-window-route27.md), so the pane arrives a one-tile Space
        // already, the very place a full-screen ask would have put it: taken into the group from there, as any tile
        // asked in is. Its Space's one tile, its window and its owner are checked below as for any entry.)
        // (Or a member macOS took apart from the group into a Space of its own (`dissolvedTo`, still that one), main or a
        // pane: in a full-screen Space of its own alone, as a pane born there is, so taken back in from there the same way.)
        let rejoining = restored != nil && restored == host.dissolvedTo && (pane || host.role == .main) &&
            host.launchedByMargin && host.borrowed == nil && !retry
        let paneBorn = (restored != nil && pane && isSafari(host) && host.safariWindow != nil &&
            host.launchedByMargin && host.borrowed == nil && !host.taken && !retry) || rejoining
        // (One not taken in from there is still a window in a full-screen Space of its own: window mode's exit from it
        // (`leaveOwnSpace`), the way a pane was shown before panes were tiles, never a failed pane.)
        func paneOut() -> DirectResult {
            guard paneBorn, wanted(), ownsWindow(host), destination == target else { return .failed }
            Diagnostics.note("host: \(host.id): not taken in from its own Space \(source().map(String.init) ?? "none"): window mode")
            return .ordinary
        }
        var selectedRestoration: Double?
        defer {
            if let selectedRestoration, sys.uninterrupted(since: selectedRestoration),
               sys.currentSpace(onDisplayOf: space) == src, sys.spaces(window: shell) == [space],
               sys.tileWindow(base) == shell, sys.tiles(of: space) == list, source() == src,
               sys.tiles(of: src) == [tile], sys.tileWindow(tile) == document,
               !asking(host), !sys.screenAway() {
                _ = sys.setCurrentSpace(space, from: src)
            }
        }
        if restoring {
            var restoredWindows = await sys.windows(pid: host.pid)
            // A restored window can precede its AX application. Only retry
            // missing data, while the original sole tile remains intact.
            if restoredWindows?.isEmpty ?? true {
                if sys.nativeSpaces(source: src, shell: space)?.current == space,
                   screenHeld, !sys.screenAway(), !asking(host), host.outsideOpens == 0,
                   wanted(), source() == src, sys.tiles(of: src) == [tile], sys.tileWindow(tile) == document,
                   sys.tiles(of: space) == list, sys.tileWindow(base) == shell, sys.reserved(space: src)?.isZero == true {
                    let start = sys.now()
                    if sys.setCurrentSpace(src, from: space) { selectedRestoration = start }
                }
                let deadline = sys.now() + options.tileMoveWait
                while (restoredWindows?.isEmpty ?? true) && sys.now() < deadline {
                    await sys.sleep(options.lookEvery)
                    guard wanted(), !asking(host), host.outsideOpens == 0, !sys.screenAway(),
                          let current = sys.currentSpace(onDisplayOf: space), current == space || current == src,
                          launch.identifies(sys.app(pid: host.pid)), source() == src,
                          sys.tiles(of: src) == [tile], sys.tileWindow(tile) == document,
                          sys.tiles(of: space) == list, sys.tileWindow(base) == shell else { return .failed }
                    restoredWindows = await sys.windows(pid: host.pid)
                }
            }
            func restoredVerified() async -> Bool {
                guard host.outsideOpens == 0, !sys.screenAway(), wanted(),
                      let windows = restoredWindows, windows.count == 1,
                      let w = windows.first, w.number == document, w.fullScreen, !w.modal, !w.minimized,
                      await controlledLaunch(host) != nil, wanted(), host.outsideOpens == 0 else { return false }
                return true
            }
            var verified = await restoredVerified()
            // (Read again while it settles, its Spaces and Margin's as they were, never while it asks something:
            // Antigravity's was checked 0.14 s after a reopen activated it, the real Mac 2026-12-18 12:53:26.)
            if !verified, !retry, host.outsideOpens == 0, wanted(), !sys.screenAway(), !asking(host),
               await sys.asking(pid: host.pid, window: document) != true {
                let t0 = sys.now()
                var moved = false
                verified = await wait(options.restoredSettleWait, every: options.lookEvery) {
                    guard wanted(), !self.sys.screenAway(), !self.asking(host), source() == src, self.sys.tiles(of: src) == [tile],
                          self.sys.tileWindow(tile) == document, self.sys.tiles(of: space) == list,
                          self.sys.tileWindow(base) == shell, launch.identifies(self.sys.app(pid: host.pid)) else { moved = true; return true }
                    restoredWindows = await self.sys.windows(pid: host.pid)
                    return await restoredVerified()
                } && !moved
                if verified { Diagnostics.note("host: \(host.id) restored document verified \(ms(since: t0)) ms on, as it settled") }
            }
            guard verified else {
                // (Which read failed, said: Antigravity's restored full screen, the real Mac 2026-12-18 12:53:26, said only
                // "AX windows 1, full true", every read named here passing.)
                var why: [String] = []
                if host.outsideOpens != 0 { why.append("opened from outside \(host.outsideOpens)×") }
                if sys.screenAway() { why.append("the screen away") }
                if !wanted() { why.append("no longer wanted") }
                if let ws = restoredWindows {
                    if ws.count != 1 { why.append("Accessibility lists \(ws.count) windows") }
                    if let w = ws.first, ws.count == 1 {
                        if w.number != document { why.append("Accessibility's window \(w.number), not \(document)") }
                        if !w.fullScreen { why.append("not in full screen by Accessibility") }
                        if w.modal { why.append("modal") }
                        if w.minimized { why.append("minimized") }
                    }
                } else { why.append("its windows unread") }
                if let launchWhy = await launchUnverified(host) { why.append(launchWhy) }
                Diagnostics.note("host: \(host.id) restored document not verified: \(why.isEmpty ? "unread" : why.joined(separator: ", "))")
                // A launch of Margin's own, nothing of the person's in it yet, that restored its window straight into a
                // full-screen Space of its own (Antigravity, an Electron app restoring its last state): never given up
                // there, out of Margin, every later open "already open outside Margin". Its full screen left once, its
                // window back on its Desktop, then admitted as any new launch is.
                if !retry, !host.restoredLeft, host.launchedByMargin, host.borrowed == nil, !host.taken, host.outsideOpens == 0,
                   wanted(), !sys.screenAway(), !asking(host), source() == src, sys.windowOwner(document) == host.pid,
                   launch.identifies(sys.app(pid: host.pid)), let ws = restoredWindows, ws.count == 1, let w = ws.first,
                   w.number == document, !w.modal, !w.minimized,
                   await sys.asking(pid: host.pid, window: document) == false, await accountedWindows(host.pid, known: [document]),
                   wanted(), launch.identifies(sys.app(pid: host.pid)) {
                    host.restoredLeft = true
                    let t0 = sys.now()
                    if await setFullScreen(host, false), await wait(options.fullScreenWait, every: options.lookEvery, {
                        guard let places = self.sys.spaces(window: document), places.count == 1, let place = places.first else { return false }
                        return self.sys.spaceType(place) == ManagedSpace.desktopType
                    }), wanted(), launch.identifies(sys.app(pid: host.pid)), ownsWindow(host),
                       sys.tiles(of: space) == list, sys.tileWindow(base) == shell {
                        request?.retire()
                        request = nil
                        Diagnostics.note("host: \(host.id): its restored full screen left in \(ms(since: t0)) ms, its window on its Desktop: admitted as a new launch")
                        return await tryDirect(host, in: target, launch: launch, retry: true)
                    }
                    Diagnostics.note("host: \(host.id): its restored full screen not left within \(Int(options.fullScreenWait)) s")
                }
                if host.freshLaunch, !host.everShown, !host.restoredLeft || sys.spaces(window: document) == [src] {
                    host.launchAdrift = "restored in a full screen of its own"
                }
                return .failed
            }
        }
        // A parked document may now be on a different display or have
        // acquired a dialog. Never bring that display to the foreground.
        // (The window server's lists can trail an entry that has just landed: read again for `tileMoveWait` at most
        // before giving up, and say which read failed. Safari's entry failed this three times running, a second into
        // its own Space, Warp's once (the real screen, 2026-12-17 20:56), with nothing to say why.)
        func unverified() -> [String] {
            var failed: [String] = []
            if !ownsWindow(host) { failed.append("its window not Margin's") }
            if sys.spaces(window: document) != [src] { failed.append("its window in \(sys.spaces(window: document) ?? [])") }
            if sys.spaces(window: shell) != [space] { failed.append("Margin's window in \(sys.spaces(window: shell) ?? [])") }
            if sys.tiles(of: src) != [tile] { failed.append("its Space's tiles \(sys.tiles(of: src) ?? [])") }
            if sys.tileWindow(tile) != document { failed.append("its tile's window \(sys.tileWindow(tile) ?? 0)") }
            if sys.tiles(of: space) != list { failed.append("Margin's Space's tiles \(sys.tiles(of: space) ?? [])") }
            if sys.tileWindow(base) != shell { failed.append("Margin's tile's window \(sys.tileWindow(base) ?? 0)") }
            if let observed = sys.nativeSpaces(source: src, shell: space) {
                if observed.owner != host.pid { failed.append("its Space's owner \(observed.owner)") }
            } else { failed.append("no owners read") }
            return failed
        }
        // (A pane born in its Space: Accessibility can't always read a window in a Space not shown, its answer unread
        // then; a window its copy made a moment ago asks nothing. Taken as no question, every other read below as for any.)
        let prompt = await launchPrompt(in: src)
        guard !asking(host), prompt == false || (paneBorn && prompt == nil), wanted(), !asking(host) else {
            Diagnostics.note("host: \(host.id): could not verify both owners after entry into \(src) (a question, or another item picked)")
            return paneOut()
        }
        var failedReads = unverified()
        if !failedReads.isEmpty {
            let t0 = sys.now()
            _ = await wait(options.tileMoveWait, every: options.memberEvery) {
                guard wanted(), !self.asking(host), !self.quitting else { return true }
                failedReads = unverified()
                return failedReads.isEmpty
            }
            guard failedReads.isEmpty, wanted(), !asking(host) else {
                Diagnostics.note("host: \(host.id): could not verify both owners after entry into \(src) (\(failedReads.isEmpty ? "a question, or another item picked" : failedReads.joined(separator: ", ")), read for \(ms(since: t0)) ms)")
                return paneOut()
            }
            Diagnostics.note("host: \(host.id): both owners verified after entry into \(src) \(ms(since: t0)) ms later")
        }
        // (A pane born in its Space: taken in only once Safari's own entry into it has finished, Accessibility reading it in
        // full screen. Still on its way, the companion's join into its Space is refused: "no companion window", the pane
        // left in window mode, its Space settled 0.48 s after (the real Mac 2026-12-19 21:07:29).)
        func paneSettled() async -> Bool {
            guard paneBorn else { return true }
            let t0 = sys.now()
            var settled = false
            _ = await wait(options.fullScreenWait, every: options.lookEvery) {
                guard wanted(), !self.asking(host), !self.quitting, source() == src, self.sys.tiles(of: src) == [tile],
                      self.sys.tileWindow(tile) == document else { return true }
                settled = await self.sys.isFullScreen(pid: host.pid, window: document) == true
                return settled
            }
            if settled, sys.now() - t0 > options.lookEvery {
                Diagnostics.note("host: \(host.id): its own full-screen Space \(src) settled in \(ms(since: t0)) ms, then taken in")
            }
            return settled && wanted() && !asking(host) && source() == src && sys.tiles(of: src) == [tile]
        }
        guard await paneSettled() else {
            Diagnostics.note("host: \(host.id): its own full-screen Space \(src) not settled within \(Int(options.fullScreenWait)) s")
            return paneOut()
        }
        // (A pane born in its own Space: its toolbar made again there, out of sight, before it's taken in; what's read
        // below is read after it.)
        if paneBorn {
            if await bareBefore(host) { renewFreeze("\(host.id)'s toolbar made again") }
            guard wanted(), !asking(host), source() == src, sys.tiles(of: src) == [tile], sys.tileWindow(tile) == document else { return paneOut() }
        }
        // The new tile can be listed before its reservation is published.
        // Only wait for a missing answer. Never clear an existing inset.
        if restored == nil, sys.reserved(space: src) == nil {
            _ = await wait(options.memberWait, every: options.lookEvery) {
                self.sys.reserved(space: src) != nil || !wanted() || self.asking(host) ||
                    self.sys.screenAway() || source() != src || self.sys.tiles(of: space) != list
            }
            guard wanted(), source() == src, sys.tiles(of: src) == [tile], sys.tileWindow(tile) == document,
                  sys.tiles(of: space) == list, sys.tileWindow(base) == shell, !asking(host),
                  await launchPrompt(in: src) == false, wanted(), !asking(host) else { return .failed }
        }
        if host.borrowed != nil {
            guard restored == nil, host.directHome == src, host.original != nil,
                  await accountedWindows(host.pid, known: [document]), wanted(), source() == src else { return .failed }
        }
        guard eligibleForGroup(), pane || (!applyingLayout && host.rect == nil) || rejoinAlone,
              host.outsideOpens == 0, !liveOn, !sys.screenAway(),
              !sharesProcess(),
              restored == nil || restoring || paneBorn, sys.reserved(space: src)?.isZero == true else {
            Diagnostics.note("host: \(host.id) group entry declined after transition, outside opens \(host.outsideOpens), reserved \(String(describing: sys.reserved(space: src))), layout \(applyingLayout), away \(sys.screenAway()), restored \(restored ?? 0)")
            // (A Safari pane declined here is still a window in a full-screen Space of its own: window mode's exit from
            // it (`leaveOwnSpace`) is the way it was shown before panes were tiles.)
            return paneBorn || (pane && isSafari(host)) ? .ordinary : .failed
        }
        let d = DirectTile(source: src, tile: tile, space: space, base: base, shell: shell,
                           document: document, spacing: spacing, edges: edges)
        // (A pane born in its Space, its admission stopped with its Space and Margin's as they were: tried once more, a
        // moment on, before it's left in window mode.)
        func againForPane() async -> Bool {
            guard paneBorn, wanted(), !asking(host), !quitting, !sys.screenAway() else { return false }
            await sys.sleep(options.paneAdmitAgain)
            guard wanted(), !asking(host), !quitting, ownsWindow(host), source() == src, sys.tiles(of: src) == [tile],
                  sys.tileWindow(tile) == document, sys.tiles(of: space) == list, sys.tileWindow(base) == shell,
                  sys.spaces(window: shell) == [space], await sys.isFullScreen(pid: host.pid, window: document) == true else { return false }
            Diagnostics.note("host: \(host.id): its admission tried again from its own Space \(src)")
            return await admitGroup(host, d, launch: launch, ops: ops)
        }
        var admittedNow = await admitGroup(host, d, launch: launch, ops: ops)
        if !admittedNow { admittedNow = await againForPane() }
        guard admittedNow else {
            Diagnostics.warn("host: \(host.id) admission stopped at \(sys.currentSpace(onDisplayOf: space) ?? 0), document \(sys.spaces(window: document) ?? []), source \(src), shell \(space)")
            return paneOut()
        }
        return await admitted()
    }

    // What an admitted host keeps (`tryDirect`'s and `admitDocked`'s).
    private func admittedDirect(_ host: Host, launch: HostApp, space: UInt64) async -> DirectResult {
        host.directAttempt = .ready
        host.taken = true
        host.unseen = false
        host.guestFullScreen = nil
        host.departedTo = nil
        host.dissolvedTo = nil
        host.foreignOwnerRead = false
        host.originalSpace = host.originalSpace ?? sys.desktop(onDisplayOf: space)
        if host.launchedByMargin, assignments[host.pid] == nil, let date = launch.launchedAt, let desktop = host.originalSpace {
            assignments[host.pid] = HostMarker.Assignment(pid: host.pid, bundleId: launch.bundleId, launchedAt: date, desktop: desktop)
        }
        if case .safariWindow = host.target { _ = await hideSidebar(host) }
        saveMarker()
        return .placed
    }

    // A fixed-size chooser can be listed on a desktop before its app has
    // ever activated. Only after a no-op move, retry once with the same
    // foreground launch. If the chooser closes first, accept only a single
    // verified document from that process, never a second or outside open.
    private func finishChooser(_ host: Host, launch: HostApp, from desktop: UInt64, to target: HostDestination) async -> Bool {
        let old = host.window, pid = host.pid
        func wanted() -> Bool {
            !quitting && openWanted?() != false && host.outsideOpens == 0 &&
                hosts[host.id] === host && host.window == old && launch.identifies(sys.app(pid: pid)) &&
                destination == target
        }
        guard host.fixedLauncher, !host.fittedReplacement, host.phase == .preparing, host.launchedByMargin, !host.everShown,
              host.role == .main, case .fullScreen(let space) = target,
              sys.spaceType(desktop) == ManagedSpace.desktopType, sys.desktop(onDisplayOf: space) == desktop,
              sys.currentSpace(onDisplayOf: space) == space, wanted() else { return false }
        // (Not on the single Space's route: its app's activation with its window on a Desktop not shown makes the Dock
        // switch there, seen as the freeze ran out, and macOS still keeps a window that can't go full screen out of
        // Margin's full-screen Space, assigned or not (Calculator, the real Mac 2026-12-20 02:06:17: the Desktop shown,
        // then "process placement did not reach Space"). Its chooser's replacement is still waited for below.)
        if groupOperations == nil, sys.spaces(window: old) == [desktop], screenHeld,
           await controlledLaunch(host) != nil, wanted() {
            _ = await sys.frontmost(pid: pid)
            if sys.spaces(window: old) == [desktop], await controlledLaunch(host) != nil, wanted(),
               sys.spaces(window: old) == [desktop], sys.assign(launch, to: space) {
                _ = await wait(options.parkWait, every: options.lookEvery) {
                    self.sys.spaces(window: old) != [desktop] || self.quitting
                }
            }
            if sys.currentSpace(onDisplayOf: space) == desktop, sys.frontApp() == pid, wanted() {
                _ = sys.setCurrentSpace(space)
            }
        }
        let until = sys.now() + HostReconciler.launcherGrace + options.lookWait
        while wanted() {
            let places = sys.spaces(window: old)
            if places == [space], ownsWindow(host), sys.bounds(window: old) != nil, sys.orderedIn(window: old) != false {
                assignments[pid]?.destination = space
                saveMarker()
                return true
            }
            if (places == [] || sys.windowOwner(old) == nil || sys.orderedIn(window: old) == false),
               let next = await sys.mainWindow(pid: pid), next != old,
               let info = await sys.window(pid: pid, number: next), info.resizable, info.canFullScreen,
               !info.modal, !info.minimized, !info.fullScreen,
               await sys.asking(pid: pid, window: next) == false, await accountedWindows(pid, known: [next]),
               wanted(), sys.windowOwner(next) == pid, sys.orderedIn(window: next) == true,
               let newPlaces = sys.spaces(window: next), newPlaces == [desktop] || newPlaces == [space],
               !isHosted(window: next), revealedWindows[next] == nil, !quickWindows.contains(next) {
                host.window = next
                host.directAttempt = .ready
                host.resizable = true
                host.fittedReplacement = true
                host.unseen = false
                host.taken = false
                host.original = sys.bounds(window: next)
                host.originalSpace = desktop
                host.windowMin = nil
                saveMarker()
                Diagnostics.note("host: \(host.id): document \(next) replaced chooser \(old) during placement")
                return await placeProcess(host)
            }
            guard sys.now() < until, !asking(host), sys.screenAway() == false else { break }
            await sys.sleep(0.2)
        }
        return false
    }

    // Accessory apps can restore an ordinary window over the current
    // full-screen app on a second display. It is safe to position that one
    // window only if it is demonstrably not a tile of the other Space.
    private func launchSource(_ number: Int, pid: pid_t, in target: HostDestination) -> UInt64? {
        guard let spaces = sys.spaces(window: number), spaces.count == 1, let source = spaces.first else { return nil }
        if source == target.space || sys.spaceType(source) == ManagedSpace.desktopType { return source }
        guard sys.spaceType(source) == ManagedSpace.fullScreenType,
              let owners = sys.fullScreenSpaceOwners(), let owner = owners[source], owner > 0,
              owner != ownPid, !owners.values.contains(pid),
              sys.currentSpace(onDisplayOf: source) == source,
              let tiles = sys.tiles(of: source), !tiles.isEmpty,
              tiles.allSatisfy({ tile in
                  guard let w = sys.tileWindow(tile), w > 0, w != number, let p = sys.windowOwner(w) else { return false }
                  return p > 0 && p != pid
              }) else { return nil }
        return source
    }

    // macOS creates the native Space on the display containing the document.
    // Move just its position before asking for full screen. Never change the
    // current Space of the display it came from or transfer someone else's tile.
    private func alignLaunch(_ host: Host, in target: HostDestination, app: HostApp) async -> Bool {
        let n = host.window, pid = host.pid
        func wanted() -> Bool {
            !quitting && openWanted?() != false && host.window == n && ownsWindow(host) &&
                host.outsideOpens == 0 && !asking(host) && destination == target
        }
        func settled() -> UInt64? {
            guard let places = sys.spaces(window: n), places.count == 1, let s = places.first,
                  s == target.space || sys.spaceType(s) != nil else { return nil }
            return s
        }
        // An ordered-in window can still be between Spaces for a few frames.
        // Do not delay a normal launch or activate an ambiguous window.
        var landing = settled()
        if landing == nil {
            _ = await wait(options.unhideWait, every: options.lookEvery) {
                landing = settled()
                return landing != nil || !wanted()
            }
            guard wanted() else { return false }
        }
        guard let source = landing else {
            Diagnostics.note("host: \(host.id): launch window \(n) did not settle in one Space (\(String(describing: sys.spaces(window: n))))")
            return false
        }
        if source == target.space { return true }
        guard let original = sys.bounds(window: n) else { return false }
        let area = placement.area
        func onDisplay(_ r: CGRect) -> Bool { area.contains(CGPoint(x: r.midX, y: r.midY)) }
        let desktop = sys.spaceType(source) == ManagedSpace.desktopType
        if desktop && onDisplay(original) { return true }
        if !desktop && guestSpace(host, [source]) != nil { return true }
        guard let home = sys.desktop(onDisplayOf: source), let here = sys.desktop(onDisplayOf: target.space) else { return false }
        if home == here { return true }
        guard !area.isEmpty, !original.isEmpty else { return false }
        func checkMove() async -> DocumentCheck {
            guard wanted(), !sys.screenAway() else { return .refused("selection changed") }
            let document = await checkDocument(app)
            guard case let .verified(window) = document else { return document }
            guard window.number == n else { return .refused("document changed") }
            guard let info = await sys.window(pid: pid, number: n) else { return .unavailable("window details") }
            guard info.number == n, !info.modal, !info.minimized, !info.fullScreen,
                  info.canFullScreen || info.zoomable || info.role == "AXWindow/AXStandardWindow" else { return .refused("window state") }
            guard wanted(), !sys.screenAway(), placement.area == area else { return .refused("destination changed") }
            guard sys.currentSpace(onDisplayOf: target.space) == target.space,
                  sys.desktop(onDisplayOf: source) == home, sys.desktop(onDisplayOf: target.space) == here,
                  launchSource(n, pid: pid, in: target) == source else { return .refused("Space changed") }
            guard let ordered = sys.orderedIn(window: n), let hidden = sys.isHidden(pid: pid),
                  let frame = sys.bounds(window: n) else { return .unavailable("window visibility") }
            guard ordered, !hidden, frame == original else { return .refused("visibility or frame changed") }
            guard let group = sys.associatedWindows(n) else { return .unavailable("window group") }
            guard group == [n] else { return .refused("grouped window") }
            return document
        }
        // The initial Space membership can arrive before AX or the window
        // group. Repeat only missing reads, never a move or a known refusal.
        let deadline = sys.now() + min(options.unhideWait, 3 * options.lookEvery)
        var retries = 0
        verification: while true {
            switch await checkMove() {
            case .verified: break verification
            case .unavailable(let missing) where retries < 3 && sys.now() + options.lookEvery <= deadline:
                retries += 1
                Diagnostics.note("host: \(host.id): waiting for \(missing) before moving launch window \(n)")
                await sys.sleep(options.lookEvery)
            case .unavailable(let why), .refused(let why):
                Diagnostics.note("host: \(host.id): could not verify launch window \(n) in Space \(source) for display change to \(target.space) (\(why))")
                return false
            }
        }
        host.original = original
        host.originalSpace = desktop ? source : home
        host.frameChanged = true
        saveMarker()
        let position = CGPoint(x: (area.midX - original.width / 2).rounded(), y: (area.midY - original.height / 2).rounded())
        _ = await sys.setFrame(pid: pid, window: n, CGRect(origin: position, size: original.size), size: false)
        func arrived() -> Bool {
            guard let frame = sys.bounds(window: n), onDisplay(frame), let s = settled() else { return false }
            return s == target.space || (sys.spaceType(s) == ManagedSpace.desktopType && sys.desktop(onDisplayOf: s) == here)
        }
        _ = await wait(options.parkWait, every: options.memberEvery) {
            arrived() || self.quitting || self.openWanted?() == false || host.window != n
        }
        guard wanted(), arrived(), await controlledLaunch(host) != nil, wanted(), arrived(),
              !sys.screenAway(), sys.currentSpace(onDisplayOf: target.space) == target.space,
              sys.desktop(onDisplayOf: target.space) == here, sys.orderedIn(window: n) == true else {
            Diagnostics.note("host: \(host.id): launch window \(n) did not reach display of \(target.space) from \(source) (\(String(describing: sys.spaces(window: n))))")
            return false
        }
        Diagnostics.note("host: \(host.id): positioned launch window \(n) on Margin's display from Space \(source)")
        return true
    }

    // During native restoration an app can publish a second, temporary
    // window above the real document. Only the sole tile in that launch's
    // own Space identifies the document. Admission still verifies AX, the
    // display, all other windows and prompts before moving it.
    private func restoredLaunchDocument(_ host: Host, _ app: HostApp) -> Int? {
        guard let owners = sys.fullScreenSpaceOwners() else { return nil }
        let sources = owners.keys.filter { owners[$0] == app.pid && $0 != marginSpace }
        guard sources.count == 1, let source = sources.first,
              let tiles = sys.tiles(of: source), tiles.count == 1, let tile = tiles.first,
              let n = sys.tileWindow(tile), n > 0, n != host.window,
              sys.windowOwner(n) == app.pid, sys.spaces(window: n) == [source],
              sys.nativeSpaces(source: source, shell: marginSpace)?.owner == app.pid,
              !isHosted(window: n), !quickWindows.contains(n), revealedWindows[n] == nil else { return nil }
        return n
    }

    private func resolveLaunchDocument(_ host: Host, _ app: HostApp) async {
        let first = host.window
        func current() -> Bool {
            !quitting && !applyingLayout && openWanted?() != false && !sys.screenAway() &&
                hosts[host.id] === host && host.window == first && host.outsideOpens == 0 && !asking(host) &&
                app.identifies(launched[app.pid]) && app.identifies(sys.app(pid: app.pid)) &&
                !hosts.values.contains(where: { $0 !== host && $0.pid == app.pid }) &&
                destination == .fullScreen(marginSpace)
        }
        guard current() else { return }
        let deadline = sys.now() + options.tileMoveWait
        repeat {
            if let n = restoredLaunchDocument(host, app) {
                guard await sys.asking(pid: app.pid, window: first) == false, current(),
                      restoredLaunchDocument(host, app) == n else { return }
                Diagnostics.note("host: \(host.id) restored document \(n) replaced launch surface \(first)")
                host.window = n
                host.unseen = true
                host.mode = .fullScreen
                saveMarker()
                return
            }
            // Never wait on a normal document or an actual dialog.
            guard sys.windowOwner(first) == nil || sys.orderedIn(window: first) == false || host.fixedLauncher,
                  sys.now() < deadline else { return }
            await sys.sleep(options.lookEvery)
        } while current()
    }

    // Some windows explicitly opt out of joining another app's full-screen Space: the window server
    // keeps them out of one whatever is asked (27.3: their tags lack the bit such a Space asks for, and
    // an assignment can succeed and still leave the window on its original Desktop). Margin's Space
    // stays the current one and that Desktop is drawn beneath it (`showBeneath`): the window shows
    // through the page's hole as any hosted one does, an opaque backing of Margin's right under it on
    // its Desktop (decisions/2026-12-21-windowed-apps-beneath.md). Keep both real Space IDs. In
    // particular never feed the Desktop to the group, or record an assignment that didn't land.
    struct DesktopMember: Equatable {
        let id: HostID
        let pid: pid_t
        let document: Int
        init(_ host: Host) { id = host.id; pid = host.pid; document = host.window }
    }
    struct DesktopPage {
        let token = UUID()
        let shell: Int
        let space: UInt64
        let desktop: UInt64
        var members: [DesktopMember]
        var pid: pid_t { members[0].pid }
        var document: Int { members[0].document }
        var windows: [Int: pid_t] {
            Dictionary(members.map { ($0.document, $0.pid) }, uniquingKeysWith: { first, _ in first })
        }
    }
    // Whether the page can be seen: its shell's Space the current one of its display. During a
    // Space change both sets of windows can report on-screen together: only the selection says.
    func desktopPageHere(_ token: UUID) -> Bool {
        guard let p = desktopPage, p.token == token, p.shell == marginWindow, p.space == marginSpace else { return false }
        return sys.currentSpace(onDisplayOf: p.space) == p.space
    }

    // Each backing in the page's Desktop alone: one AppKit left in Margin's own Space covers its document.
    func desktopBackingsHere(_ p: DesktopPage, backings: [Int]) -> Bool {
        desktopPageHere(p.token) && backings.count == p.members.count &&
            backings.allSatisfy { sys.spaces(window: $0) == [p.desktop] }
    }

    func windowSpaces(_ number: Int) -> [UInt64]? { sys.spaces(window: number) }
    var frontPid: pid_t? { sys.frontProcess() ?? sys.frontApp() }

    var updateDesktopPage: ((DesktopPage) -> Bool)?
    // Its Desktop drawn beneath again after a Space change of macOS's own, or Margin the active app over it: the keys back
    // to the app shown.
    var desktopShownAgain: ((DesktopPage) -> Void)?
    var presentDesktopPage: ((DesktopPage) -> Bool)?
    var dismissDesktopPage: ((DesktopPage) -> Void)?
    var desktopPageReady: ((DesktopPage) -> Bool)?
    private(set) var desktopPage: DesktopPage?
    // Apps macOS kept out of Margin's Space, shown from their Desktop, this session: never tried as a tile again beside others.
    private var desktopOnly: Set<String> = []
    private var desktopTargets: Set<HostID> = []

    // Margin's Space current with the page's Desktop drawn beneath it and `document` on screen there.
    // Its Desktop current instead (its launch took the display there): Margin's Space made current
    // over it, which leaves the Desktop drawn. Never from a third Space: the person's choice.
    private func showDesktopBeneath(_ p: DesktopPage, document: Int) async -> Bool {
        func seen() -> Bool {
            sys.currentSpace(onDisplayOf: p.space) == p.space && sys.windowOnScreen(document)?.onScreen == true
        }
        guard let now = sys.currentSpace(onDisplayOf: p.space) else { return false }
        if now == p.desktop {
            guard sys.setCurrentSpace(p.space, from: p.desktop, launchDesktop: p.desktop) else { return false }
            if await wait(options.memberWait, every: options.lookEvery, seen) { return true }
            guard sys.currentSpace(onDisplayOf: p.space) == p.space else { return false }
        } else if now != p.space {
            return false
        } else if seen() {
            return true
        }
        guard sys.showBeneath(p.desktop, under: p.space) else { return false }
        return await wait(options.memberWait, every: options.lookEvery, seen)
    }

    // A window of Margin's Space is drawn over every ordinary window of a Desktop beneath it, whatever
    // their order (the probes, 2026-12-21; neither a tile's level nor a Space's weight changes it). A
    // parked member stays in its tile at the page area, so it would cover the document: each is laid out
    // past the display's right edge, its size kept, Margin's own tile unmoved (the group's pane layout,
    // host/layout.rs `group_pane`). Under Margin's page, before its hole opens. Its next show lays it out
    // at the page again, as any parked member whose frame is out of date.
    private func setMembersAside(_ p: DesktopPage) async -> Bool {
        await setMembersAside(space: p.space, shell: p.shell, desktop: p.desktop)
    }
    private func setMembersAside(space: UInt64, shell: Int, desktop: UInt64) async -> Bool {
        guard let group = groups[space] else { return true }
        let page = placement.page, area = placement.area
        func covers(_ window: Int) -> Bool {
            guard let b = sys.bounds(window: window) else { return false }
            let over = b.intersection(page)
            return !over.isNull && over.width > 1 && over.height > 1
        }
        let covering = hosts.values.filter { h in
            guard let d = h.direct, d.space == space, d.shell == shell, d.document == h.window,
                  h.phase == .parked, group.members[d.tile]?.window == h.window else { return false }
            return covers(h.window)
        }.sorted { $0.window < $1.window }
        guard !covering.isEmpty else { return true }
        var targets: [(tile: UInt64, window: Int, placement: HostPlacement, split: CGRect)] = []
        for h in covering {
            guard let d = h.direct, let b = sys.bounds(window: h.window) else { return false }
            var to = placement
            to.page = b.minY >= area.minY && b.maxY <= area.maxY ? b : page
            to.page.origin.x = area.maxX - 1
            targets.append((d.tile, h.window, to, page))
        }
        guard group.fitPanes(targets, beforeTransfer: {}) != nil else {
            Diagnostics.warn("host: \(covering.count) parked window(s) not moved aside for Desktop \(desktop)")
            return false
        }
        for (h, target) in zip(covering, targets) {
            h.direct?.layout = target.placement
            h.direct?.split = target.split
            h.placedPage = nil
        }
        let clear = await wait(options.memberWait, every: options.memberEvery) { !covering.contains { covers($0.window) } }
        Diagnostics.note("host: \(covering.count) parked window(s) moved aside for Desktop \(desktop)\(clear ? "" : " (not seen)")")
        return clear
    }

    // macOS stops drawing the Desktop at the end of a Space change of its own (a swipe away and
    // back, Mission Control): shown again once Margin's Space is the current one. From the poll only
    // after two reads in a row, never in the middle of a change; at once when Margin's window says
    // its Space was shown (`marginSpaceShown`). A backing AppKit took out of the Desktop is put back.
    private var desktopOffReads = 0
    private var desktopRepairs = 0, desktopRepairAt = 0.0
    private var desktopRepairing = false
    private func keepDesktopBeneath(_ p: DesktopPage, _ host: Host, now: Bool = false) {
        guard !desktopRepairing, host.phase == .shown, desktopOfPage(host) == p.desktop, !quitting, !sys.screenAway(),
              sys.currentSpace(onDisplayOf: p.space) == p.space, sys.isHidden(pid: host.pid) != true,
              sys.orderedIn(window: host.window) == true, let state = sys.windowOnScreen(host.window) else { return }
        func ready() -> Bool { state.onScreen && desktopPageReady?(p) != false }
        if ready() {
            desktopOffReads = 0
            desktopRepairs = 0
            if now { keysBackBeneath(p) }
            return
        }
        desktopOffReads += 1
        guard now || desktopOffReads >= 2 else { return }
        // (Drawn, its backing alone out of place: put right in place, no change of any Space. What that doesn't settle is
        // looked at in full, less and less often: a backing waits for its app to be the active one, and a repair that
        // can't take is never tried four times a second.)
        if state.onScreen {
            _ = updateDesktopPage?(p)
            if ready() { desktopOffReads = 0; desktopRepairs = 0; return }
            guard now || sys.now() >= desktopRepairAt else { return }
        }
        desktopRepairs = min(desktopRepairs + 1, 6)
        desktopRepairAt = sys.now() + 0.25 * pow(2, Double(desktopRepairs)) // 0.5 s, 1, 2, … 16
        desktopOffReads = 0
        desktopRepairing = true
        Task {
            await serial {
                defer { self.desktopRepairing = false }
                guard self.desktopPage?.token == p.token, let page = self.desktopPage, self.desktopOfPage(host) == page.desktop,
                      host.phase == .shown, !self.quitting, !self.sys.screenAway(),
                      self.sys.spaces(window: host.window) == [page.desktop], self.ownsWindow(host),
                      self.sys.isHidden(pid: host.pid) != true,
                      self.sys.currentSpace(onDisplayOf: page.space) == page.space else { return }
                guard await self.spaceStill(page) else { return }
                let shown = self.sys.windowOnScreen(host.window)?.onScreen == true
                guard await self.setMembersAside(page), self.desktopPage?.token == page.token,
                      await self.showDesktopBeneath(page, document: host.window),
                      self.desktopPage?.token == page.token else { return }
                _ = self.updateDesktopPage?(page)
                if !shown { Diagnostics.note("host: \(host.id): Desktop \(page.desktop) shown beneath Margin's Space again") }
                if !shown || self.marginActive { self.desktopShownAgain?(page) }
            }
        }
    }

    // Margin opened again with a windowed app shown (its Dock icon, after an update) is the active app itself, and nothing
    // gave that app its keys back; a backing not under it yet waited for that, see-through, whatever lay on that Desktop
    // seen wherever the app's window wasn't (the real Mac, 2026-12-22). Given back once Margin's Space is still.
    private var marginActive: Bool { (sys.frontProcess() ?? sys.frontApp()) == ProcessInfo.processInfo.processIdentifier }
    private var keysGoingBack = false
    private func keysBackBeneath(_ p: DesktopPage) {
        guard marginActive, !keysGoingBack else { return }
        keysGoingBack = true
        Task {
            defer { self.keysGoingBack = false }
            guard await self.spaceStill(p), !self.quitting, self.desktopPage?.token == p.token, self.marginActive else { return }
            self.desktopShownAgain?(p)
        }
    }

    // Another app brought to the front (⌘Tab, the Dock) whose window is on a Desktop drawn beneath Margin's Space: to
    // macOS that Desktop is shown already, so it changes no Space and the app would have the keys behind Margin. The
    // Dock is asked for the change it would have made. After any selection that leaves a Desktop drawn, a windowed
    // app's page or not: what says so is the app's own window, on screen while it's on another Space than the current one.
    // The Dock's own changes from `space`, its display's current one, to `target`. One Space at a time, each seen before
    // the next: one too many at the end of the row bounces every Space across the screen, and the Dock can pass a Space
    // the window server lists (the real Mac, 2026-12-22). Where it ended, how many were asked, the Spaces on the way.
    private func swipeAcross(to target: UInt64, from space: UInt64) async -> (at: UInt64, asked: Int, way: [UInt64]) {
        var at = space, asked = 0, way: [UInt64] = []
        while at != target, asked < 16, sys.swipe(to: target, from: at) {
            asked += 1
            let was = at
            guard await wait(options.memberWait, every: 0.01, { self.sys.currentSpace(onDisplayOf: space) != was }),
                  let now = sys.currentSpace(onDisplayOf: space) else { break }
            at = now
            way.append(now)
        }
        return (at, asked, way)
    }

    private var uncovering: pid_t?
    private func uncoverDesktop(for pid: pid_t) {
        guard marginSpace > 0, pid != ProcessInfo.processInfo.processIdentifier, uncovering != pid, !quitting,
              sys.policy(pid: pid) == .regular else { return }
        uncovering = pid
        let begun = sys.now()
        Task {
            // (Its window ordered in. macOS's own change, when one is coming, is to a Desktop that isn't drawn: no window of
            // the app's on screen here then.)
            await self.sys.sleep(self.options.lookEvery)
            await self.serial {
                defer { if self.uncovering == pid { self.uncovering = nil } }
                let space = self.marginSpace
                guard !self.quitting, !self.liveOn, !self.sys.screenAway(), (self.sys.frontProcess() ?? self.sys.frontApp()) == pid,
                      !self.hosts.values.contains(where: { $0.pid == pid && $0.phase == .shown }),
                      self.sys.currentSpace(onDisplayOf: space) == space, let list = self.sys.onScreenWindows() else { return }
                let desktop = list.lazy.filter { $0.pid == pid && $0.layer == 0 && $0.alpha > 0 && $0.bounds.width > 40 && $0.bounds.height > 40 && !self.isHosted(window: $0.number) }
                    .compactMap { w -> UInt64? in
                        guard let s = self.sys.spaces(window: w.number), s.count == 1, let at = s.first, at != space,
                              self.sys.spaceType(at) == ManagedSpace.desktopType else { return nil }
                        return at
                    }.first
                guard let desktop else { return }
                let (at, asked, way) = await self.swipeAcross(to: desktop, from: space)
                // (The Dock puts the app it last had there in front as it arrives, Stage Manager's stage with it, when the
                // person's app was still coming forward: theirs again, once.)
                var again = false
                if at == desktop, self.sys.uninterrupted(since: begun) {
                    again = await self.wait(self.options.memberWait / 2, every: self.options.lookEvery) { (self.sys.frontProcess() ?? self.sys.frontApp()) != pid }
                    if again, self.sys.uninterrupted(since: begun), self.sys.currentSpace(onDisplayOf: space) == desktop, !self.quitting {
                        _ = await self.sys.frontmost(pid: pid, focus: nil)
                    }
                }
                Diagnostics.note("host: an app of Desktop \(desktop) made the front one with that Desktop drawn beneath Margin's Space: \(at == desktop ? "changed to it" : at != space ? "left for Space \(at)" : asked > 0 ? "the change asked, not seen" : "no change could be asked") (\(asked) asked: \(way.map(String.init).joined(separator: ", "))\(again ? "; put in front again" : ""))")
            }
        }
    }

    // Margin's Space done sliding in: its window drawn where it is, three reads in a row. The Desktop asked for in the
    // middle of a change of the Dock's is taken away again at its end, and the app given the keys then had the Dock
    // change to that Desktop (the real Mac, 2026-12-22). False: another Space current.
    private func spaceStill(_ p: DesktopPage) async -> Bool {
        var still = 0
        let until = sys.now() + options.spaceStillWait
        while sys.currentSpace(onDisplayOf: p.space) == p.space {
            guard let list = sys.onScreenWindows(), let model = sys.bounds(window: p.shell) else { return true }
            let drawn = list.first { $0.number == p.shell }?.bounds
            still = drawn.map { abs($0.minX - model.minX) < 1 && abs($0.minY - model.minY) < 1 } == true ? still + 1 : 0
            if still >= 3 || sys.now() >= until { return true }
            await sys.sleep(options.lookEvery)
        }
        return false
    }

    // An app with a Dock icon that activates itself orders its window in, and the Dock then changes to that window's
    // Desktop, which it doesn't count as shown (Phone and a test app, the real Mac 2026-12-22; one Margin started with no
    // Dock icon never has it do so). Made the front one by the window server instead, its window the key one and no
    // window ordered; raised over the other windows of its Desktop after, which changes nothing once it's the front app.
    // False: not such an app, or not taken: activated as any other.
    func keysInPlace(_ pid: pid_t, _ window: Int) -> Bool {
        sys.policy(pid: pid) == .regular && sys.focusWithoutRaise(pid: pid, window: window)
    }
    private func frontInPlace(_ pid: pid_t, _ window: Int, page p: DesktopPage) async -> Bool {
        guard keysInPlace(pid, window),
              await wait(options.memberWait / 2, every: options.lookEvery, { (self.sys.frontProcess() ?? self.sys.frontApp()) == pid }) else { return false }
        if let launch = launched[pid] {
            _ = await sys.raiseDesktopWindow(DesktopFocus(launch: launch, window: window, desktop: p.desktop, shell: p.shell == marginWindow ? p.space : 0,
                                                          started: sys.now(), beneath: true))
        }
        return sys.currentSpace(onDisplayOf: p.space) == p.space
    }

    // Margin's window says its Space is the current one again (the end of a Space change).
    func marginSpaceShown() {
        guard let p = desktopPage, p.shell == marginWindow, p.space == marginSpace,
              let host = p.members.lazy.compactMap({ self.hosts[$0.id] }).first(where: { $0.phase == .shown }) else { return }
        keepDesktopBeneath(p, host, now: true)
    }

    // Activation can leave the document under another window. Give normal
    // ordering a chance, then raise only the verified utility once. Split panes
    // have their own ordering and can overlap deliberately.
    private func confirmDesktopPage(_ p: DesktopPage, host: Host, focus: DesktopFocus,
                                    ready: (DesktopPage) -> Bool, valid: () -> Bool) async -> Bool {
        func current() -> Bool {
            valid() && sys.currentSpace(onDisplayOf: p.space) == p.space &&
            (sys.frontProcess() ?? sys.frontApp()) == host.pid
        }
        if p.members.count == 1, !ready(p) {
            await sys.sleep(options.lookEvery)
            if !ready(p), current(), await controlledLaunch(host) != nil, current() {
                _ = await sys.raiseDesktopWindow(focus)
            }
        }
        func visible() async -> Bool {
            await wait(options.memberWait, every: options.lookEvery) {
                ready(p) && (self.sys.frontProcess() ?? self.sys.frontApp()) == host.pid
            }
        }
        if await visible() { return current() }
        // A backing ordered while its document was still coming forward can sit over it, or in
        // Margin's own Space. Put the backings right once more.
        guard current(), let updateDesktopPage, await controlledLaunch(host) != nil, current(),
              updateDesktopPage(p) else { return false }
        Diagnostics.note("host: \(host.id): rechecking its backing on Desktop \(p.desktop)")
        return await visible() && current()
    }

    private func desktopOfPage(_ host: Host) -> UInt64? {
        guard let p = desktopPage, p.shell == marginWindow, p.space == marginSpace,
              p.members.contains(DesktopMember(host)) else { return nil }
        return p.desktop
    }

    private func removeDesktopMember(_ id: HostID) {
        guard var p = desktopPage, p.members.contains(where: { $0.id == id }) else { return }
        p.members.removeAll { $0.id == id }
        if p.members.isEmpty { endDesktopPage(); return }
        desktopPage = p
        _ = updateDesktopPage?(p)
    }

    // `returnToShell`: a show that failed with the display left on the launch's Desktop (its
    // launch took it there). A Space the person chose is never changed: every other end leaves it.
    private func endDesktopPage(returnToShell: Bool = false) {
        guard let p = desktopPage else { return }
        desktopPage = nil
        desktopOffReads = 0
        if returnToShell, !quitting, !sys.screenAway(), sys.spaces(window: p.shell) == [p.space],
           sys.currentSpace(onDisplayOf: p.space) == p.desktop {
            _ = sys.setCurrentSpace(p.space, from: p.desktop, launchDesktop: p.desktop)
        }
        dismissDesktopPage?(p)
    }

    // Keep the user's choice through failure cleanup, including the time spent waiting
    // for the failed launch to quit. That cleanup normally brings Margin forward.
    private func desktopInterrupted(_ host: Host) -> Bool {
        guard let attempt = host.desktopAttempt else { return false }
        guard sys.uninterrupted(since: attempt.started), let current = sys.currentSpace(onDisplayOf: marginSpace) else { return true }
        return current != marginSpace && current != attempt.source
    }

    // A process assignment affects every document. A Desktop split can use only
    // launches wholly accounted for by Margin, never a loan or an unrelated tab.
    private func desktopLaunch(_ h: Host, page p: DesktopPage) async -> HostApp? {
        func matches() -> Bool {
            hosts[h.id] === h && desktopTargets.contains(h.id) && h.role != .card && h.borrowed == nil &&
            h.outsideOpens == 0 && !h.foreignOwnerRead && !asking(h) && !h.gone &&
            !quitting && openWanted?() != false && !sys.screenAway() && ownsWindow(h) &&
            marginWindow == p.shell && destination == .fullScreen(p.space) &&
            sys.desktop(onDisplayOf: p.desktop) == sys.desktop(onDisplayOf: p.space) &&
            !hosts.values.contains { $0 !== h && $0.pid == h.pid && !desktopTargets.contains($0.id) }
        }
        guard matches(), let app = await controlledLaunch(h), matches(),
              let info = await sys.window(pid: h.pid, number: h.window),
              !info.modal, !info.minimized, matches() else { return nil }
        return app
    }

    // Convert only the selected member. All normal native layouts keep their tiles.
    private func prepareDesktopWindow(_ h: Host, page p: DesktopPage, started: Double) async -> Bool {
        guard let launch = await desktopLaunch(h, page: p), let date = launch.launchedAt,
              sys.uninterrupted(since: started) else { return false }
        if let d = h.direct {
            guard d.space == p.space, d.shell == p.shell, memberIntact(d, h),
                  await returnDirect(h, staying: true) else { return false }
        }
        guard let locations = sys.spaces(window: h.window), locations == [p.desktop] || locations == [p.space],
              let info = await sys.window(pid: h.pid, number: h.window), !info.fullScreen,
              let original = h.original ?? sys.bounds(window: h.window),
              let home = h.originalSpace ?? assignments[h.pid]?.desktop ?? sys.desktop(onDisplayOf: p.space),
              sys.spaceType(home) == ManagedSpace.desktopType,
              launch.identifies(await desktopLaunch(h, page: p)), sys.uninterrupted(since: started),
              sys.spaces(window: h.window) == locations else { return false }
        var entry = assignments[h.pid] ?? HostMarker.Assignment(pid: h.pid, bundleId: launch.bundleId, launchedAt: date, desktop: home)
        guard entry.launch.identifies(launch) else { return false }
        h.original = original
        h.originalSpace = home
        h.taken = true
        h.mode = .window
        h.resizable = info.resizable
        h.unseen = false
        h.guestFullScreen = nil
        if locations != [p.desktop] || entry.destination != p.desktop {
            entry.moved = true
            assignments[h.pid] = entry
            h.away = true
            saveMarker()
            guard sys.assign(launch, to: p.desktop),
                  await wait(options.parkWait, every: options.memberEvery, {
                      self.sys.spaces(window: h.window) == [p.desktop]
                  }) else { return false }
            assignments[h.pid]?.destination = p.desktop
            saveMarker()
        }
        return ownsWindow(h) && !desktopInterrupted(h)
    }

    private func fitDesktopWindow(_ h: Host, page p: DesktopPage, started: Double) async -> Bool {
        guard await desktopLaunch(h, page: p) != nil, sys.uninterrupted(since: started),
              sys.spaces(window: h.window) == [p.desktop], await showDesktopBeneath(p, document: h.window),
              await front(h), sys.uninterrupted(since: started),
              sys.currentSpace(onDisplayOf: p.space) == p.space else { return false }
        return await placeWindow(h)
    }

    private func joinDesktopPage(_ h: Host, page old: DesktopPage) async -> Bool {
        guard let updateDesktopPage, let desktopPageReady, !liveOn,
              old.members.filter({ desktopTargets.contains($0.id) }).count < 4, !old.members.contains(where: { $0.id == h.id || $0.document == h.window }),
              sys.currentSpace(onDisplayOf: old.space) == old.space else { return false }
        let started = sys.now()
        h.desktopAttempt = (started, old.desktop)
        let held = holdCover()
        defer { if held { releaseCover() } }
        if coverAbove {
            guard await wait(options.memberWait, every: options.lookEvery, { self.screenCoverDrawn?() != false }) else { return false }
        }
        guard coverAbove || screenHeld, await prepareDesktopWindow(h, page: old, started: started),
              desktopPage?.token == old.token, !desktopInterrupted(h),
              await showDesktopBeneath(old, document: h.window), desktopPage?.token == old.token else { return false }
        var page = old
        page.members.append(DesktopMember(h))
        desktopPage = page
        var joined = false
        defer { if !joined { removeDesktopMember(h.id) } }
        guard updateDesktopPage(page), await front(h),
              await wait(options.memberWait, every: options.lookEvery, { desktopPageReady(page) }),
              !desktopInterrupted(h), desktopPage?.token == page.token,
              sys.currentSpace(onDisplayOf: page.space) == page.space, openWanted?() != false,
              page.members.allSatisfy({ member in
                  sys.windowOwner(member.document) == member.pid && sys.spaces(window: member.document) == [page.desktop]
              }) else { return false }
        h.desktopAttempt = nil
        joined = true
        return true
    }

    private func presentOnDesktop(_ host: Host, launch: HostApp, source: UInt64, target: HostDestination) async -> Bool {
        guard let presentDesktopPage, let desktopPageReady, dismissDesktopPage != nil, groupOperations != nil,
              case .fullScreen(let space) = target, case .app = host.target, host.mode == .window,
              host.direct == nil, host.borrowed == nil, host.launchedByMargin, host.safariWindow == nil,
              !liveOn, host.role != .card,
              (host.role == .main && host.rect == nil && core.layoutCount <= 1 && !applyingLayout) ||
                  (desktopTargets.contains(host.id) && updateDesktopPage != nil),
              source == host.originalSpace, sys.spaceType(source) == ManagedSpace.desktopType,
              let home = sys.desktop(onDisplayOf: space), sys.desktop(onDisplayOf: source) == home,
              desktopPage == nil else { return false }
        let started = sys.now()
        host.desktopAttempt = (started, source)
        // (A pane that's a tile stays one (`placeProcess`): only a window with no tile comes along to the Desktop.)
        let partners = visibleHosts.filter { $0 !== host && desktopTargets.contains($0.id) && $0.phase == .shown && $0.direct == nil }
        let p = DesktopPage(shell: marginWindow, space: space, desktop: source,
                            members: [DesktopMember(host)] + partners.map(DesktopMember.init))
        func invalid() -> String? {
            if quitting || openWanted?() == false || hosts[host.id] !== host || host.window != p.document || destination != target { return "no longer wanted" }
            if sys.screenAway() { return "the screen is away" }
            if asking(host) { return "its app asks something" }
            if !sys.uninterrupted(since: started) { return "the person pressed something" }
            if host.outsideOpens != 0 || hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }) ||
                quickWindows.contains(p.document) || revealedWindows[p.document] != nil { return "its app is used elsewhere" }
            if !launch.identifies(sys.app(pid: p.pid)) { return "its launch changed" }
            if sys.windowOwner(p.document) != p.pid { return "its window went" }
            if sys.spaces(window: p.document) != [source] { return "its window left Desktop \(source)" }
            return sys.orderedIn(window: p.document) == true ? nil : "its window is ordered out"
        }
        func valid() -> Bool { invalid() == nil }
        func declined(_ why: String) -> Bool {
            Diagnostics.note("host: \(host.id): not shown from Desktop \(source): \(invalid() ?? why)")
            return false
        }
        // (An app still starting can leave Accessibility's question unanswered, or list a window it's about to drop: asked
        // again for a moment. Phone, one open in six, the real Mac 2026-12-22.)
        guard valid() else { return declined("no longer valid") }
        var alone = await controlledLaunch(host) != nil
        let aloneUntil = sys.now() + options.memberWait * 2
        while !alone, valid(), sys.now() < aloneUntil {
            await sys.sleep(options.lookEvery * 2)
            alone = await controlledLaunch(host) != nil
        }
        guard alone, valid() else { return declined("its launch isn't Margin's alone") }
        // Some apps publish their AX document only once its Desktop is drawn.
        // Decline known unsuitable windows before it's shown and verify again there.
        if let info = await sys.window(pid: p.pid, number: p.document),
           info.modal || info.minimized || info.fullScreen || info.canFullScreen {
            return declined("its window (modal \(info.modal), minimized \(info.minimized), full screen \(info.fullScreen), can be \(info.canFullScreen))")
        }
        guard valid(),
              let current = sys.currentSpace(onDisplayOf: space),
              current == space || (current == source && (sys.frontProcess() ?? sys.frontApp()) == p.pid) else { return declined("another Space is current") }
        // Margin's Space stays the current one, so nothing of this is seen: the Desktop is drawn
        // under Margin's page, which has no hole for this window yet. Only a pane taken out of
        // the single Space to sit beside it has a transition of macOS's own: covered as before.
        let held = !partners.isEmpty && holdCover()
        defer { if held { releaseCover() } }
        if held, coverAbove {
            guard await wait(options.memberWait, every: options.lookEvery, { self.screenCoverDrawn?() != false }) else { return false }
        }
        guard partners.isEmpty || coverAbove || screenHeld, valid(), sys.currentSpace(onDisplayOf: space) == current,
              await controlledLaunch(host) != nil, valid() else { return false }
        // A utility added beside an existing tile needs the tile's actual
        // document on this Desktop. Check every launch before detaching any.
        for h in partners {
            guard await desktopLaunch(h, page: p) != nil, valid() else { return false }
        }
        var changed: [(host: Host, tiled: Bool)] = []
        func prepareAndMount() async -> Bool {
            for h in partners {
                guard valid() else { return false }
                changed.append((h, h.direct != nil))
                guard await prepareDesktopWindow(h, page: p, started: started) else { return false }
            }
            guard valid(), let now = sys.currentSpace(onDisplayOf: space), now == source || now == space else { return false }
            return await mount()
        }
        func mount() async -> Bool {
            desktopPage = p
            var mounted = false
            defer {
                if !mounted { endDesktopPage(returnToShell: !desktopInterrupted(host)) }
            }
            guard await setMembersAside(p) else { return declined("a parked window over the page") }
            guard await showDesktopBeneath(p, document: p.document), valid() else { return declined("its Desktop not drawn") }
            // The backing must sit immediately behind this document on its Desktop, above anything else there.
            let focus = DesktopFocus(launch: launch, window: p.document, desktop: source, shell: space, started: started, beneath: true)
            func inFront() async -> Bool {
                if (sys.frontProcess() ?? sys.frontApp()) == p.pid { return true }
                if valid(), await frontInPlace(p.pid, p.document, page: p) { return true }
                guard await sys.focusLaunch(focus) else { return false }
                return await wait(options.memberWait, every: options.lookEvery) { (self.sys.frontProcess() ?? self.sys.frontApp()) == p.pid }
            }
            // (An app lists no window to Accessibility while its Desktop isn't the current Space, only its main one, and it
            // has none until it has been the active app: the real Mac, 2026-12-22. In front first then, and read again.)
            var read = await sys.window(pid: p.pid, number: p.document)
            if read == nil, valid(), await inFront() {
                let until = sys.now() + options.memberWait
                while read == nil, valid(), sys.now() < until {
                    read = await sys.window(pid: p.pid, number: p.document)
                    if read == nil { await sys.sleep(options.lookEvery) }
                }
            }
            guard let info = read else { return declined("its window unread") }
            guard !info.modal, !info.minimized, !info.fullScreen, !info.canFullScreen else {
                return declined("its window (modal \(info.modal), minimized \(info.minimized), full screen \(info.fullScreen), can be \(info.canFullScreen))")
            }
            guard await controlledLaunch(host) != nil, valid(), sys.currentSpace(onDisplayOf: space) == space,
                  sys.assign(launch, to: source) else { return declined("its process not kept on its Desktop") }
            for h in partners {
                guard valid(), await fitDesktopWindow(h, page: p, started: started) else { return declined("\(h.id) beside it") }
            }
            guard await inFront() else { return declined("its app didn't come in front") }
            guard valid(), sys.currentSpace(onDisplayOf: space) == space,
                  sys.windowOnScreen(p.document)?.onScreen == true else { return declined("its Desktop gone as its app came in front") }
            guard presentDesktopPage(p) else { return declined("its backing not placed") }
            guard await confirmDesktopPage(p, host: host, focus: focus, ready: desktopPageReady, valid: valid) else {
                return declined("its window not seen in the page with its backing under it")
            }
            host.resizable = info.resizable
            host.unseen = false
            host.guestFullScreen = nil
            // (Its Dock icon got it no full screen: started with none from its next launch.)
            if host.startedDocked, hidesFromDock(), let bundle = host.bundleId, let version = version(of: host.pid) {
                rememberDock(bundle, version: version, needs: false, testedAtLaunch: true)
            }
            assignments[p.pid]?.destination = source
            if let bundle = host.bundleId { desktopOnly.insert(bundle) }
            mounted = true
            host.desktopAttempt = nil
            saveMarker()
            Diagnostics.note("host: \(host.id): \(p.members.count) window(s) shown from Desktop \(source), beneath Margin's Space")
            return true
        }
        if await prepareAndMount() { return true }
        // A failed admission must leave the original row usable. If the person
        // left, park instead of reversing their Space or focus change.
        for (h, tiled) in changed where hosts[h.id] === h && h.phase == .shown && h.direct == nil {
            if !desktopInterrupted(host), !quitting, openWanted?() != false, destination == target {
                if tiled, let app = await controlledLaunch(h), !desktopInterrupted(host) {
                    h.mode = .fullScreen
                    h.departedTo = source
                    if case .placed = await tryDirect(h, in: target, launch: app, retry: false, restoringPane: true) { continue }
                    h.mode = .window
                }
                if await placeProcess(h) { _ = await placeWindow(h); continue }
            }
            _ = await parkProcess(h)
        }
        return false
    }

    // Windowed apps seen out of hiding without making themselves the active app (`placeProcess`), by process.
    private var quietReturns: Set<pid_t> = []
    private func placeProcess(_ host: Host, retryDirect: Bool = false) async -> Bool {
        host.desktopAttempt = nil
        let pid = host.pid
        // (A move from another Margin window's Space: the screen's cover held until this placement is over.)
        var acrossCovered = false
        defer { if acrossCovered { releaseCover() } }
        guard let target = destination else {
            Diagnostics.note("host: \(host.id): could not verify Margin's destination for placement")
            return false
        }
        guard let app = host.borrowed ?? launched[pid], app.launchedAt != nil,
              host.launchedByMargin || host.borrowed != nil else {
            Diagnostics.note("host: \(host.id): no recorded launch for placement")
            return false
        }
        var current = NativeFocus.currentLaunch(app) { sys.app(pid: pid) }
        // (Unread while its process runs: read again for up to 0.5 s. A Safari Margin started read as nothing for an
        // instant as it made itself a normal app, 50 ms before that was seen: the real Mac 2026-12-20 16:30:31, its
        // placement failed and Margin quit it.)
        let unreadSince = sys.now()
        while current == nil, sys.processRuns(pid: pid), sys.now() - unreadSince < 0.5 {
            await sys.sleep(0.05)
            current = NativeFocus.currentLaunch(app) { sys.app(pid: pid) }
        }
        guard app.identifies(current) else {
            Diagnostics.note("host: \(host.id): launch \(current?.launchedAt == nil ? "unavailable" : "changed") at placement")
            return false
        }
        // (A windowed app out of hiding orders its window in as the active app, a moment after it is one: with Margin's
        // Space the current one the Dock changes to that window's Desktop for it (Phone, the real Mac 2026-12-22). Its
        // Desktop the current Space for that moment then, the screen held; Margin's Space made current over it after,
        // which leaves the Desktop drawn beneath (`showDesktopBeneath`).)
        var over: (desktop: UInt64, space: UInt64)?
        defer {
            if let o = over, !quitting, !sys.screenAway(), sys.currentSpace(onDisplayOf: o.space) == o.desktop {
                _ = sys.setCurrentSpace(o.space, from: o.desktop, launchDesktop: o.desktop)
            }
        }
        if assignments[pid]?.hidden == true {
            // The Desktop `host`'s window comes back to, when all of the above holds now.
            func returnsOver() -> (desktop: UInt64, space: UInt64)? {
                guard case .fullScreen(let space) = target, case .app = host.target, host.mode == .window, host.direct == nil, host.everShown,
                      host.launchedByMargin, host.borrowed == nil, !quietReturns.contains(pid), presentDesktopPage != nil, desktopPage == nil, screenHeld || coverAbove,
                      assignments[pid]?.hidden == true, let desktop = assignments[pid]?.destination, sys.spaceType(desktop) == ManagedSpace.desktopType,
                      sys.desktop(onDisplayOf: space) == desktop, sys.currentSpace(onDisplayOf: space) == space else { return nil }
                return (desktop, space)
            }
            // (A parked tile over the page moved aside before the Desktop is current, never while it is: laid out as Margin's
            // Space was away, then that Space current again at once, macOS now and then waited out its 0.5 s for a tile's app
            // that had been out of sight to draw, every app on the screen with it. The real Mac, 2026-12-22:
            // decisions/2026-12-22-parked-tiles-aside-first.md.)
            if let o = returnsOver() { _ = await setMembersAside(space: o.space, shell: marginWindow, desktop: o.desktop) }
            if !quitting, openWanted?() != false, hosts[host.id] === host, destination == target, let o = returnsOver(),
               sys.setCurrentSpace(o.desktop, from: o.space, launchDesktop: o.desktop) {
                over = o
            }
            let back = await bringBack(pid, restoring: over == nil ? nil : host.window)
            guard back.shown else { return false }
            if over != nil {
                func active() -> Bool { (sys.frontProcess() ?? sys.frontApp()) == pid }
                _ = await wait(options.memberWait / 4, every: 0.01) { active() || self.sys.windowOnScreen(host.window)?.onScreen == true }
                // (One that doesn't make itself the active app needs none of this: not done for it again. Only when its
                // first ask brought it back: a later one says nothing of how it comes back by itself.)
                if !active(), back.asks == 1 { quietReturns.insert(pid) }
                if !active(), await sys.frontmost(pid: pid) { _ = await wait(options.memberWait / 2, every: 0.01, active) }
                await sys.sleep(options.lookEvery)
            }
        }
        await restoreParked(host)
        // A fixed utility already identified through AX on the right Desktop
        // has a usable window. Avoid waiting for a speculative replacement,
        // assigning it to an unsupported full-screen Space and waiting again.
        // Leave ambiguous launches and known restoring apps on the chooser path.
        var utilityDesktop: UInt64?
        if host.fixedLauncher, host.freshLaunch, !host.unseen, !host.taken, !host.everShown,
           host.launchedByMargin, host.borrowed == nil, host.role == .main, host.rect == nil,
           !applyingLayout, !liveOn, core.layoutCount <= 1, groupOperations != nil,
           presentDesktopPage != nil, desktopPageReady != nil, dismissDesktopPage != nil,
           desktopPage == nil, target == .fullScreen(marginSpace),
           let home = sys.desktop(onDisplayOf: marginSpace), sys.spaces(window: host.window) == [home],
           sys.orderedIn(window: host.window) == true, sys.fullScreenSpaceOwners()?.values.contains(pid) == false,
           await sys.mainWindow(pid: pid) == host.window,
           let info = await sys.window(pid: pid, number: host.window),
           !info.resizable, !info.canFullScreen, !info.fullScreen, !info.modal, !info.minimized,
           await controlledLaunch(host) != nil, ownsWindow(host), destination == target,
           sys.spaces(window: host.window) == [home], sys.orderedIn(window: host.window) == true {
            utilityDesktop = home
        }
        if utilityDesktop == nil, groupOperations != nil, case .app = host.target, host.launchedByMargin, host.borrowed == nil,
           host.role == .main, !host.taken, !host.everShown, host.directHome == nil, host.direct == nil,
           !retryDirect, target == .fullScreen(marginSpace) {
            if sys.isHidden(pid: pid) == true, app.identifies(sys.app(pid: pid)), !quitting, openWanted?() != false {
                _ = sys.unhide(pid: pid)
            }
            if host.fixedLauncher || host.unseen || sys.windowOwner(host.window) == nil || sys.orderedIn(window: host.window) == false {
                await resolveLaunchDocument(host, app)
                guard !quitting, openWanted?() != false, hosts[host.id] === host, app.identifies(sys.app(pid: pid)) else { return false }
            }
        }
        if host.borrowed == nil, !host.taken || host.directHome != nil, await !awaitLaunchWindow(host, app) {
            Diagnostics.note("host: \(host.id): launch did not order in a verifiable window")
            if host.freshLaunch, !host.everShown { host.launchAdrift = "its window never ordered in" }
            return false
        }
        guard ownsWindow(host), destination == target else { return false }
        if let page = desktopPage, desktopTargets.contains(host.id) {
            if desktopOfPage(host) == page.desktop { return sys.spaces(window: host.window) == [page.desktop] }
            // (An app that can be a tile of Margin's Space stays one, or is taken in as one, beside a windowed app: a tile
            // is drawn over the Desktop beneath, at its own pane. Put on that Desktop too, it lost its full screen, and every
            // click on it took the display there: HostsMachine beside Calculator, the real Mac 2026-12-22.)
            // (A window taken in can change the Space on its way: the windowed apps' Desktop drawn beneath again after it.)
            func keepBeneath() async -> Bool {
                guard let p = desktopPage, let m = p.members.first(where: { hosts[$0.id]?.phase == .shown }) else { return true }
                return await showDesktopBeneath(p, document: m.document)
            }
            if let d = host.direct {
                if target == .fullScreen(d.space), sys.spaces(window: host.window) == [d.space], await fitDirect(host), await keepBeneath() { return true }
            } else if host.launchedByMargin || host.borrowed != nil, !(host.bundleId.map(desktopOnly.contains) ?? false) {
                if case .placed = await tryDirect(host, in: target, launch: app, retry: retryDirect) { return await keepBeneath() }
                guard !quitting, openWanted?() != false, hosts[host.id] === host, ownsWindow(host) else { return false }
            }
            if await joinDesktopPage(host, page: page) { return true }
            if case .app = host.target, host.freshLaunch, !host.everShown, host.launchedByMargin,
               host.borrowed == nil, sys.spaces(window: host.window) == [page.desktop] {
                host.launchAdrift = "its window could not join the Desktop split"
                host.assignRefused = true
            }
            return false
        }
        if let d = host.direct {
            if target == .fullScreen(d.space), sys.spaces(window: host.window) == [d.space] {
                return await fitDirect(host)
            }
            // (Out of another Margin window's Space: under the screen's cover until it's placed here (or not), the Space
            // shown changing under it as its app leaves the other one: `leaveGroup`; this window's Space shown again after.)
            if case .fullScreen(let here) = target, here != d.space, !quitting, !acrossCovered {
                acrossCovered = holdCover()
            }
            guard await returnDirect(host) else { return false }
            if case .fullScreen(let here) = target, here != d.space, !quitting, let now = sys.currentSpace(onDisplayOf: here), now != here {
                let desktop = sys.spaceType(now) == ManagedSpace.desktopType
                let sent = desktop ? sys.setCurrentSpace(here, from: now, launchDesktop: now)
                                   : sys.makeCurrent(here, hiding: now) || sys.setCurrentSpace(here, from: now, launchDesktop: nil)
                let back = sent ? await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: here) == here } : false
                Diagnostics.note("host: \(host.id): out of Margin's window \(d.shell)'s Space, \(now) current: this window's Space \(here) shown again\(back ? "" : sent ? " (not seen)" : " (not asked)")")
            }
            // (Out of another Margin window's group, its window alone on its Desktop: taken in here from there, as a
            // member macOS returned to a Desktop is (`departedTo`).)
            if target != .fullScreen(d.space), host.launchedByMargin != (host.borrowed != nil), host.direct == nil,
               let places = sys.spaces(window: host.window), places.count == 1, let desktop = places.first,
               sys.spaceType(desktop) == ManagedSpace.desktopType {
                host.departedTo = desktop
                Diagnostics.note("host: \(host.id): out of Margin's window \(d.shell)'s Space \(d.space), its window on Desktop \(desktop): taken into this window's Space")
            }
        }
        // A newly launched browser can restore its window on another display too.
        // Once full screen, its Space cannot safely be transferred across displays.
        if !host.taken, host.borrowed == nil, host.directHome == nil,
           host.launchedByMargin, host.role == .main, assignments[pid] == nil,
           !isSafari(host) || (groupOperations != nil && host.safariRole == .main && target == .fullScreen(marginSpace)),
           await !alignLaunch(host, in: target, app: app) {
            Diagnostics.note("host: \(host.id) launch alignment declined")
            return false
        }
        let placementResult = await tryDirect(host, in: target, launch: app, retry: retryDirect)
        if groupOperations != nil { Diagnostics.note("host: \(host.id) native result \(placementResult)") }
        switch placementResult {
        case .placed: return true
        case .failed: return false
        case .ordinary:
            host.mode = .window
            host.departedTo = nil
            host.dissolvedTo = nil
        }
        // (Each way out below said: a card's window mode failing gave no reason, the real Mac 2026-12-18 23:43.)
        func declined(_ why: String) -> Bool { Diagnostics.note("host: \(host.id): window mode placement declined: \(why)"); return false }
        guard host.launchedByMargin else { return declined("not Margin's launch") }
        // A restored launch or a guest returning to a windowed shell may
        // still be in its own native Space. Never exit somebody else's split.
        if let space = guestSpace(host, sys.spaces(window: host.window)),
           !host.taken || space == host.directHome {
            if options.directTiles {
                guard let tiles = sys.tiles(of: space), tiles.count == 1, let tile = tiles.first,
                      sys.tileWindow(tile) == host.window else { return declined("in a full-screen Space \(space) not its own alone") }
            }
            if let why = await leaveOwnSpace(host, space, target, app) { return declined("its own full-screen Space \(space) not left (\(why))") }
        }
        if !host.taken {
            host.original = host.original ?? sys.bounds(window: host.window)
            host.originalSpace = host.originalSpace ?? assignments[pid]?.desktop ?? sys.spaces(window: host.window)?.first {
                sys.spaceType($0) == ManagedSpace.desktopType
            } ?? sys.desktop(onDisplayOf: target.space)
            guard host.original != nil, host.originalSpace != nil else { return declined("its frame or Desktop unread (frame \(host.original.map(r) ?? "none"), Spaces \(String(describing: sys.spaces(window: host.window))))") }
            host.taken = true
        }
        host.directHome = nil
        // A new window of an assigned app generally arrives in the right
        // place on its own. A switch back requires no further Space writes.
        if sys.spaces(window: host.window) != [target.space] || assignments[pid]?.destination != target.space {
            guard let launch = await controlledLaunch(host), let date = launch.launchedAt,
                  let desktop = host.originalSpace, destination == target, !quitting else {
                Diagnostics.note("host: \(host.id): could not confirm sole control of the launch for placement")
                return false
            }
            if let existing = assignments[pid], !existing.launch.identifies(launch) { return declined("its process assigned for another launch") }
            var entry = assignments[pid] ?? HostMarker.Assignment(pid: pid, bundleId: launch.bundleId, launchedAt: date, desktop: desktop)
            let spaces = sys.spaces(window: host.window)
            if spaces != [target.space] {
                // The shell can change modes while a guest stays open. Only
                // its previously verified destination is ours to leave.
                guard let spaces, spaces.count == 1, let source = spaces.first,
                      source == entry.destination || sys.spaceType(source) == ManagedSpace.desktopType else {
                    Diagnostics.note("host: \(host.id): no single desktop or previous destination for placement (window \(host.window), Spaces \(String(describing: spaces)), target \(target.space))")
                    return false
                }
                if entry.destination == source, host.everShown, target == .fullScreen(marginSpace),
                   await presentOnDesktop(host, launch: launch, source: source, target: target) { return true }
                if desktopInterrupted(host) { return false }
                entry.moved = true
                assignments[pid] = entry
                host.away = true
                saveMarker()
                // (Its process assigned to Margin's Space already (the preview card's window before it): assigned there
                // again, macOS moves nothing, and a split's pane window, out of its own full-screen Space onto its
                // Desktop, stayed there ("process placement did not reach", the real Mac 2026-12-19 02:42:13). Assigned to
                // that Desktop first, then to Margin's Space: a change each time. Only for a new Safari window placed the
                // first time, under the screen's cover: the process's other windows go along, there and back.)
                if host.safariWindow != nil, !host.everShown,
                   assignments[pid]?.destination == target.space, source != target.space, sys.spaceType(source) == ManagedSpace.desktopType,
                   sys.assign(launch, to: source) {
                    Diagnostics.note("host: \(host.id): its process assigned to Margin's Space already: assigned to its window's Desktop \(source) first, then back")
                }
                let utility = utilityDesktop == source
                let sent = !utility && sys.assign(launch, to: target.space)
                let arrived = sent ? await wait(options.parkWait, every: options.memberEvery, {
                    self.sys.spaces(window: host.window) == [target.space]
                }) : false
                if !arrived {
                    if utility || sent, await presentOnDesktop(host, launch: launch, source: source, target: target) { return true }
                    // An ordered-out launcher may still hand off to a document.
                    // A verified, live utility has no such handoff to wait for.
                    let replacing = sys.orderedIn(window: host.window) == false || sys.windowOwner(host.window) == nil
                    if sent || (utility && replacing), !desktopInterrupted(host),
                       await finishChooser(host, launch: launch, from: source, to: target) { return true }
                    Diagnostics.warn("host: \(host.id): placement not confirmed (Desktop \(source), shell \(target.space), utility \(utility))")
                    // (A launch of Margin's own whose fixed-size window macOS keeps on its Desktop (one that can't go full screen,
                    // on the single Space's route): quit as the open fails (`giveUp`, `launchAdrift`), never left running
                    // outside Margin for the next open to call "already open outside Margin". Never started again with
                    // its Dock icon for it: a regular app's window isn't moved either.)
                    if groupOperations != nil, case .app = host.target, host.safariWindow == nil, host.fixedLauncher, host.freshLaunch, !host.everShown,
                       sys.spaces(window: host.window) == [source], sys.spaceType(source) == ManagedSpace.desktopType {
                        host.launchAdrift = "its window stayed on its Desktop: macOS didn't move it into Margin's full-screen Space"
                        host.assignRefused = true
                    }
                    return false
                }
            }
            entry.destination = target.space
            assignments[pid] = entry
        }
        if host.unseen || host.safariWindow != nil && !host.frameChanged {
            host.resizable = await sys.window(pid: pid, number: host.window)?.resizable ?? true
            host.unseen = false
        }
        guard destination == target, app.identifies(sys.app(pid: pid)), sys.windowOwner(host.window) == pid,
              sys.spaces(window: host.window) == [target.space], sys.bounds(window: host.window) != nil else {
            return declined("not in Margin's Space at the end (destination \(destination == target ? "kept" : "changed"), its Spaces \(String(describing: sys.spaces(window: host.window))), owner \(sys.windowOwner(host.window).map { "\($0)" } ?? "none"))")
        }
        host.guestFullScreen = nil
        return true
    }

    // `again`: a parked host hidden as any other (a member given back out of its Margin window's Space parked there on
    // its Desktop: `releaseGroupNow`).
    private func parkProcess(_ host: Host, emitting: Bool = true, again: Bool = false) async -> Bool {
        if host.phase == .parked, !again { return true }
        if host.direct != nil { forgetDeparted() }
        if let d = host.direct {
            // Parked, a member stays where it is, under Margin's page, nothing of it moved or hidden: a question it has up
            // (a sheet, an app-modal alert as macOS 27 draws them) stays on its window, there again when its row is shown.
            // Never a reason to hold the person on it: Podcasts' first-run sheet made every later open fail ("the one
            // shown before couldn't leave Margin's Space", the real Mac 2026-12-18 10:30:05) until it was answered.
            guard host.direct?.tile == d.tile, verifiedPair(d, host) else { return false }
            if asking(host) { Diagnostics.note("host: \(host.id) parked with a question up: left as it is, its question there when it's shown again") }
            host.phase = .parked
            if shown == host.id { shown = nil }
            saveMarker()
            if emitting { emit(.parked(host.id)) }
            return true
        }
        let pid = host.pid
        // A split or card may still need another window of this launch.
        // The extension orders those windows individually when focus changes.
        let sharesPage = hosts.values.contains { $0 !== host && $0.pid == pid && $0.phase == .shown }
        if sharesPage, groupOperations != nil, host.direct == nil, host.mode == .window, host.phase == .shown {
            // (On 27 a window-mode window in Margin's Space is drawn over a member whatever the order, so the extension
            // ordering it behind does nothing: the preview card's window, parked as the card closed, stayed over the page,
            // empty, the real Mac 2026-12-19 00:23:10. Minimized instead (as a leftover is: `minimizeOther`), restored at
            // its next placement (`placeProcess`); one that doesn't minimize is left where it is, said. Moved aside first,
            // past its display's edge under Margin's frame (`parkAside`): minimized, it showed in the Dock beside Safari's
            // icon (Tirth, 2026-12-19); minimized only where no edge is free.)
            if await !parkAside(host) { await minimizeParked(host) }
        }
        let held = desktopOfPage(host) != nil && holdFreeze()
        defer { if held { releaseFreeze(true) } }
        if !sharesPage {
            guard let entry = assignments[pid], let app = await controlledLaunch(host),
                  entry.launch.identifies(app) else { return false }
            assignments[pid]?.hidden = true
            saveMarker()
            guard await sys.setHidden(true, for: app),
                  await wait(options.parkWait, every: options.memberEvery, {
                      if self.sys.isHidden(pid: pid) == true { return true }
                      if let state = self.sys.windowOnScreen(host.window) { return !state.onScreen }
                      return self.sys.onScreenWindows()?.contains { $0.number == host.window } == false
                  }) else {
                _ = await showProcess(pid)
                saveMarker()
                return false
            }
        }
        host.phase = .parked
        removeDesktopMember(host.id)
        if shown == host.id { shown = nil }
        saveMarker()
        if emitting { emit(.parked(host.id)) }
        return true
    }

    // A window-mode window parked while another window of its app is shown (`parkProcess`), moved aside: past its
    // display's right edge (else its left), at its bottom, where macOS keeps the least of a window on its display (a
    // point's width and the height of its title bar, the real Mac 2026-12-19: 1 × 52 pt at its corner), under Margin's
    // frame, outside the page area. Never toward another display (it'd be seen there). Taken only when Accessibility
    // put it where nothing of it is in the page area or on another display; else false (minimized instead). Its next
    // placement puts it back at its rect, as any placing does.
    private var parkedAside: Set<Int> = []
    private var reparking: Set<HostID> = []
    private func parkAsideAgain(_ id: HostID) async {
        guard let host = hosts[id], host.phase == .parked, parkedAside.remove(host.window) != nil else { return }
        if await !parkAside(host) { await minimizeParked(host) }
    }
    private func parkAside(_ host: Host) async -> Bool {
        let pid = host.pid, n = host.window, display = placement.display, page = placement.page
        guard sys.windowOwner(n) == pid, display.width >= 1, display.height >= 1, page.width >= 1,
              let frame = await sys.frame(pid: pid, window: n), frame.width >= 1, frame.height >= 1 else { return false }
        let others = (sys.displayFrames() ?? [display]).filter { !HostLayout.near($0, display, within: 1) }
        for x in [display.maxX - 1, display.minX - frame.width + 1] {
            // (Wherever macOS puts it up and down, in that column: no other display there.)
            let column = CGRect(x: x, y: display.minY - frame.height, width: frame.width, height: display.height + frame.height * 2)
            guard !others.contains(where: { $0.intersects(column) }) else { continue }
            var refresh = true
            guard await setFrame(host, CGRect(x: x, y: display.maxY - 1, width: frame.width, height: frame.height), size: false, refresh: &refresh),
                  let now = await sys.frame(pid: pid, window: n) else { continue }
            let seen = now.intersection(display)
            if !others.contains(where: { $0.intersects(now) }), seen.isNull || (seen.width <= 2 && !seen.intersects(page)) {
                parkedAside.insert(n)
                Diagnostics.note("host: \(host.id): parked over another window of its app shown: its window \(n) moved aside, past its display's \(x > display.midX ? "right" : "left") edge (\(Int(now.minX)),\(Int(now.minY)))")
                return true
            }
        }
        Diagnostics.note("host: \(host.id): parked over another window of its app shown: its window \(n) not moved aside (another display there, or Accessibility kept it in sight): minimized")
        return false
    }

    // A window-mode window parked while another window of its app is shown (`parkProcess`): minimized, Accessibility's
    // word waited for (`closeWait` at most). Restored at its next placement (`restoreParked`).
    private var parkedMinimized: Set<Int> = []
    private func minimizeParked(_ host: Host) async {
        let pid = host.pid, n = host.window
        guard sys.windowOwner(n) == pid else { return }
        let t0 = sys.now()
        var taken = await sys.minimize(pid: pid, window: n)
        while taken, await sys.window(pid: pid, number: n)?.minimized != true {
            guard sys.now() - t0 < options.closeWait, !quitting else { taken = false; break }
            await sys.sleep(options.lookEvery)
        }
        if taken { parkedMinimized.insert(n) }
        Diagnostics.note("host: \(host.id): parked over another window of its app shown: its window \(n) \(taken ? "minimized" : "not minimized (Accessibility refused it or it didn't take): left where it is")")
    }
    // (Minimized, the window server doesn't list it at all on 27.3 (its owner reads as none): it's found by Accessibility,
    // which does, and waited for until the window server lists it again as its app's. Asked only while its launch is
    // the one Margin started, the real Mac 2026-12-19 00:28:15: the card shown again failed at once, its window unlisted.)
    private func restoreParked(_ host: Host) async {
        let pid = host.pid, n = host.window
        parkedAside.remove(n) // (its placement puts it back at its rect)
        guard parkedMinimized.remove(n) != nil, host.launchedByMargin, launched[pid]?.identifies(sys.app(pid: pid)) == true,
              hosts[host.id] === host, await sys.window(pid: pid, number: n)?.minimized == true else { return }
        let back = await sys.restore(pid: pid, window: n)
        let seen = back ? await wait(options.closeWait, every: options.lookEvery, {
            guard self.sys.windowOwner(n) == pid else { return false }
            return await self.sys.window(pid: pid, number: n)?.minimized == false
        }) : false
        Diagnostics.note("host: \(host.id): its window \(n) minimized as it was parked \(seen ? "restored" : back ? "asked back, not seen back" : "not restored")")
    }

    private func releaseProcessIfLast(_ host: Host) async {
        guard !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }) else { return }
        await releaseProcess(host.pid, window: host.window)
        host.away = false
    }

    private func releaseProcess(_ pid: pid_t, window: Int?) async {
        guard let entry = assignments[pid] else { return }
        guard entry.launch.identifies(sys.app(pid: pid)) else {
            if !sys.processRuns(pid: pid) || sys.app(pid: pid) != nil { assignments[pid] = nil }
            return
        }
        if entry.hidden, await !showProcess(pid, restoring: window) {
            Diagnostics.warn("host: could not make pid \(pid) visible again")
            return
        }
        if entry.moved {
            guard let desktop = home(entry.desktop, display: marginSpace),
                  sys.spaceType(desktop) == ManagedSpace.desktopType else { return }
            let homeAlready = entry.destination == desktop && window.map { sys.spaces(window: $0) == [desktop] } == true
            guard homeAlready || sys.assign(entry.launch, to: desktop) else {
                Diagnostics.warn("host: couldn't return pid \(pid) to its desktop")
                return
            }
            if let window, await !wait(options.parkWait, every: options.memberEvery, {
                self.sys.windowOwner(window).map { $0 != pid } == true || self.sys.spaces(window: window) == [desktop]
            }) {
                Diagnostics.warn("host: window \(window) didn't return to desktop \(desktop)")
                return
            }
        }
        assignments[pid] = nil
    }

    // A drag only sizes the visible document. Fit a stale target under
    // the current document before giving it focus. Warm switches stay read-only.
    private func switchGrouped(from previous: Host, to host: Host, started: Double) async -> HostResult {
        let cancelled = HostResult.failed(.superseded, "The active document changed.")
        guard let d = host.direct, let old = previous.direct, old.space == d.space, let group = groups[d.space],
              let member = group.members[d.tile], let prior = group.members[old.tile] else { return cancelled }
        let placement = fitted(host)
        func current() -> Bool {
            !quitting && !applyingLayout && !liveOn && !sys.screenAway() && openWanted?() != false &&
                groups[d.space] === group && host.window == d.document && previous.window == old.document &&
                isShown(previous) && previous.phase == .shown && host.phase == .parked &&
                host.direct?.tile == d.tile && previous.direct?.tile == old.tile && !host.gone && !previous.gone &&
                host.outsideOpens == 0 && previous.outsideOpens == 0 &&
                sys.currentSpace(onDisplayOf: d.space) == d.space && d.space == marginSpace && d.shell == marginWindow
        }
        // A question up, its or the one before's, holds nothing: each stays on its window, the person's to answer, there
        // as its row is shown (Podcasts' first-run sheet held every switch, the real Mac 2026-12-18 10:30). Read only so a
        // question's own window over the document (a sheet, an alert as macOS 27 draws it) is taken for the document's
        // own in front, and its focus for the document's. (Unread: taken as one up; nothing is pressed or moved for it.)
        var questionUp = false
        func ready() async -> Bool {
            guard current() else { return false }
            questionUp = asking(host)
            if !questionUp { questionUp = await sys.asking(pid: host.pid, window: d.document) != false }
            return current() && fitted(host) == placement && group.uses(placement, tile: d.tile, split: splitPage(host)) && group.ready() &&
                member.window == d.document && prior.window == old.document
        }
        func onTop(_ n: Int) -> Bool { n == d.document || (questionUp && n != 0 && sys.windowOwner(n) == host.pid) }
        func fits(_ window: Int) -> Bool {
            guard let frame = sys.bounds(window: window) else { return false }
            return HostLayout.near(frame, placement.page, within: options.tolerance)
        }
        guard await ready(), let frame = sys.bounds(window: d.document) else { return cancelled }
        if !HostLayout.near(frame, placement.page, within: options.tolerance) {
            // Only the divider may move here. A different reservation
            // belongs to a layout change and must not be overwritten.
            guard fits(old.document), layoutDirect(host, placement),
                  await wait(options.tileWait, every: options.memberEvery, { !current() || fits(d.document) }),
                  await ready(), fits(old.document), fits(d.document) else { return cancelled }
        }
        let bounds = placement.page
        let focus = NativeFocus(launch: member.launch, window: d.document, tile: d.tile, source: d.space,
                                shell: d.space, groupBase: d.base)
        let before = ms(since: started)
        let accepted = await sys.frontmost(pid: host.pid, focus: focus)
        let requested = ms(since: started)
        guard accepted else { return cancelled }
        // The process can become active before its document receives
        // pointer input. Verify both before committing the UI change.
        // Ask Accessibility once, after the window is actually on top.
        // Focus reported during the transition can already be stale when
        // the pointer arrives. Recheck after the asynchronous read too.
        // The wait checks immediately and after each suspension. Keep its
        // successful reading through the synchronous handoff to AX.
        var inFront = false
        let ordered = await wait(options.orderWait, every: options.memberEvery, {
            guard current() else { return true }
            inFront = self.sys.frontApp() == host.pid && onTop(group.ops.hit(d.shell, bounds))
            return inFront
        })
        let focused = ordered && inFront && !questionUp ? await sys.focusedWindow(pid: host.pid) : nil
        guard ordered, inFront, questionUp || focused == d.document,
              current(), sys.frontApp() == host.pid, onTop(group.ops.hit(d.shell, bounds)),
              group.owns(d.tile, member, in: d.space), fitted(host) == placement, fits(d.document) else {
            Diagnostics.note("host: \(host.id) grouped focus unconfirmed after \(ms(since: started)) ms")
            return cancelled
        }
        previous.phase = .parked
        host.phase = .shown
        host.placedPage = pageOf(host)
        shown = host.id
        let total = ms(since: started)
        emit(.parked(previous.id))
        emit(.shown(host.id, ms: total))
        Diagnostics.note("host: \(host.id) switched in \(total) ms (one Space, check \(before), focus \(requested - before), confirm \(total - requested))\(questionUp ? ", its question up" : "")")
        return .shown(host.id, placed: true)
    }

    private func bringInWindow(_ host: Host, isNew: Bool, retrying: Bool) async -> HostResult {
        defer { host.desktopAttempt = nil }
        let started = sys.now()
        var times: [String] = []
        func step(_ name: String, _ t0: Double) { times.append("\(name) \(ms(since: t0))") }
        // A member that left the single Space on its own comes back through admission, not a switch.
        if host.direct != nil { forgetDeparted() }
        // A simultaneous page change (for example a different toolbar)
        // still needs the normal placement path to change the reservation.
        if !isNew, !retrying, host.phase == .parked, host.direct != nil, !applyingLayout,
           let old = before(host.id), let space = host.direct?.space, space == marginSpace, old.direct?.space == space,
           host.direct?.shell == marginWindow, alone(host.id),
           let tile = host.direct?.tile, groups[space]?.uses(fitted(host), tile: tile, split: splitPage(host)) == true {
            return await switchGrouped(from: old, to: host, started: started)
        }
        let retryDirect = options.directTiles && !isNew && !retrying &&
            host.directAttempt == .retryOnSelection && destination == .fullScreen(marginSpace) &&
            assignments[host.pid]?.hidden == true && canRetryDirect(host, in: marginSpace)
        // (A member of another Margin window's group moves here: out of that window's Space, into this one's. Never warm:
        // the same page area on the same display reads as placed already, and its move ran with nothing held over it.)
        let otherWindow = host.direct.map { $0.space != marginSpace || $0.shell != marginWindow } ?? false
        let onDesktop = assignments[host.pid]?.destination.map { $0 != marginSpace } == true
        let atPage = !isNew && !retryDirect && !otherWindow && !onDesktop && host.frameChanged && atPageArea(host)
        let warm = host.direct != nil && !otherWindow && atPageArea(host)
        let frozen = atPage || warm ? false : holdFreeze()
        var released = false
        defer { if !released { releaseFreeze(frozen) } }
        let previous = before(host.id)
        // (The order and what a failure does: the core's run, host/show.rs; each step done here.)
        let run = core.showBegin(isNew: isNew, retrying: retrying, hasPrevious: previous != nil)
        var answers: [String: Any] = [:]
        var t0 = sys.now()
        var placed = false
        var frontedBeforeFit = false
        showing: while true {
            if let previous { answers["previousReady"] = previousReady(previous) }
            let next = core.showNext(run, answers)
            switch next["step"] as? String {
            case "retire":
                t0 = sys.now()
                let ok = await retire(previous!)
                answers["retired"] = ok
                if ok { step("park \(previous!.id)", t0) }
            case "moveIn":
                // Into Margin's Space: its process placed there (assigned to it, or a member of the single Space).
                t0 = sys.now()
                let ok = await placeProcess(host, retryDirect: retryDirect && frozen)
                answers["movedIn"] = ok
                guard ok else { continue showing }
                step(desktopOfPage(host) == nil ? "into Margin's Space" : "its Desktop beneath", t0)
            case "place":
                // (A new tile in Margin's Space, behind Margin's page, its hole not open yet: the rest of the show under a
                // whole freeze of its own, `renewFreeze`.)
                if desktopOfPage(host) != nil { frontedBeforeFit = true }
                if frozen, isNew, host.direct != nil { renewFreeze("\(host.id) in Margin's Space") }
                host.phase = .shown
                shown = host.id // (Margin's window in front of it from now: hostedWindow)
                saveMarker()
                // An inactive app can still constrain its first resize to the
                // desktop it just left. Activate once in the verified Space.
                if !frontedBeforeFit, host.direct == nil, isNew, host.resizable, frozen,
                   let b = sys.bounds(window: host.window), b.height < windowArea(host).height {
                    frontedBeforeFit = await front(host)
                    step("activate", t0)
                }
                t0 = sys.now()
                // placeProcess already verified the native frame.
                let ok = host.direct != nil ? true : await placeWindow(host)
                step("place", t0)
                answers["placed"] = ok
                answers["coversSidebar"] = !ok && (sys.bounds(window: host.window).map(coversSidebar) ?? false)
            case "keepOut":
                // (Not fitted and over Margin's sidebar, larger than the page area: never shown so. Its frame given back
                // and parked out of sight, still hosted, behind the loader; the item is kept and its next show tries again.)
                let b = sys.bounds(window: host.window).map(r) ?? "unread"
                let reason = "its window couldn't be fitted to the page area (it's at \(b), over Margin's sidebar): kept out of sight, tried again at its next show"
                Diagnostics.note("host: \(host.id): \(reason)")
                if await !retire(host) {
                    await restoreFrame(host)
                    _ = await parkProcess(host, emitting: false)
                }
                if shown == host.id { shown = nil }
                host.phase = .parked
                saveMarker()
                let result = fail(host.id, .place, reason)
                if next["showPrevious"] as? Bool == true, let previous, previousReady(previous) {
                    Diagnostics.note("host: \(previous.id) shown again after \(host.id)'s show failed")
                    _ = await bringIn(previous, isNew: false, retrying: true)
                }
                return result
            case "giveUp":
                let away = awayFromMargin(host)
                let failed = next["failed"] as? String
                let showPrevious = next["showPrevious"] as? Bool == true ? previous : nil
                if isNew {
                    // Declining a process move must never turn into a quit
                    // request to a launch with an unaccounted-for document.
                    if host.direct != nil || host.directHome != nil { await releaseDirect(host) }
                    if case .app = host.target, host.frameChanged, ownsWindow(host), !asking(host),
                       await sys.asking(pid: host.pid, window: host.window) == false, ownsWindow(host) {
                        await restoreFrame(host)
                    }
                    // A launch of Margin's whose only document is the one placed, nothing asked, no other host of it:
                    // still Margin's after the failure (`launched` kept), as a launch given up with no window is. Its
                    // next open takes it as Margin's (no "open outside Margin" card: its row's close then quits it), and
                    // Margin's quit asks it to quit. Forgotten, it stayed on the Desktop past Margin's quit and the next
                    // session met it as the person's, its row's close giving it back (Warp, the real Mac 2026-12-17 16:51).
                    // (Single-Space placement only: there a failure is final, window mode can't reach a full-screen
                    // Space on 27.3. Its window back on the Desktop of Margin's display: never one restored elsewhere.)
                    var keepLaunch = false
                    if groupOperations != nil, case .app = host.target, host.launchedByMargin, host.borrowed == nil,
                       let launch = launched[host.pid], launch.identifies(sys.app(pid: host.pid)),
                       host.outsideOpens == 0, !quitting, ownsWindow(host),
                       !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }), !asking(host),
                       await sys.asking(pid: host.pid, window: host.window) == false,
                       await soleDocument(launch)?.number == host.window,
                       launch.identifies(sys.app(pid: host.pid)), ownsWindow(host), !quitting {
                        keepLaunch = true
                    }
                    // A process Margin started for this open whose window never reached a place to take it from
                    // (`launchAdrift`), nothing of the person's in it, nothing asked and no window but that one
                    // (`accountedWindows`: one with another document is left alone, as before): quit, never left running
                    // outside Margin. Left, a dockless app's window stayed wherever it reached, in a
                    // full-screen Space of its own or floating over every app with no Dock icon to find it by, and every
                    // later open said "already open outside Margin" (Antigravity and ChatGPT, the real Mac 2026-12-18
                    // 12:53). Started with no Dock icon: started again once with it (a docked trial, docked.rs), as many
                    // apps only order in a window they can take full screen as a regular app.
                    var quitFresh = false
                    if groupOperations != nil, case .app = host.target, host.safariWindow == nil, host.freshLaunch, host.launchAdrift != nil,
                       host.launchedByMargin, host.borrowed == nil, !host.promoted, host.outsideOpens == 0, !quitting,
                       !relaunchedPids.contains(host.pid), let launch = launched[host.pid], launch.identifies(sys.app(pid: host.pid)),
                       !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }), !asking(host),
                       await sys.asking(pid: host.pid, window: 0) == false, await sys.asking(pid: host.pid, window: host.window) == false,
                       await accountedWindows(host.pid, known: [host.window]),
                       !quitting, launch.identifies(sys.app(pid: host.pid)), host.outsideOpens == 0 {
                        quitFresh = true
                        keepLaunch = false
                    }
                    var dockRetry: (bundle: String, version: String)?
                    if quitFresh, let bundle = host.bundleId, let version = version(of: host.pid) {
                        if !host.startedDocked, !host.assignRefused, hidesFromDock(), !dockRetried.contains(bundle),
                           core.dockKnown(bundle, version: version) == nil || core.dockLaunch(bundle, version: version, hideFromDock: true).docked,
                           openWanted?() != false {
                            dockRetry = (bundle, version)
                        } else if host.startedDocked, dockRetried.contains(bundle) {
                            // (Its docked trial failed too: never started with its Dock icon for that again.)
                            rememberDock(bundle, version: version, needs: false, testedAtLaunch: true)
                        }
                    }
                    if case .app = host.target, let launch = launched[host.pid], host.launchedByMargin,
                       host.outsideOpens == 0, !quitting, ownsWindow(host) {
                        failedPlacements[host.pid] = (launch, host.window, sys.now())
                    }
                    await releaseProcessIfLast(host)
                    // (A Safari Margin started for this open: quit once its copy closed its window, as a failed open's close
                    // quits it (core host/close.rs `quits`): never while another host has it, anything of the person's is
                    // open in it (`safariOthersOpen`) or it's asking something. Left running, it stayed with no window and
                    // no Dock icon, and forgotten, Margin's quit never asked it either. A window its copy didn't close is
                    // kept to close later (`leftSafariWindows`), its Safari with it.)
                    var quitSafari: HostApp?
                    if let ext = host.safariWindow {
                        if let launch = launched[host.pid], launch.identifies(sys.app(pid: host.pid)),
                           await sys.asking(pid: host.pid, window: host.window) == false,
                           launch.identifies(sys.app(pid: host.pid)), ownsWindow(host) {
                            if await closeAskedSafariWindow(ext, profile: host.profile, pid: host.pid, number: host.window, why: "placement failed"),
                               host.launchedByMargin, !quitting, !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }),
                               launch.identifies(sys.app(pid: host.pid)), !safariOthersOpen(host),
                               await sys.asking(pid: host.pid, window: 0) != true {
                                quitSafari = launch
                            }
                        } else {
                            emit(.releasedSafariWindow(host.profile, host.id.safariRole, ext))
                        }
                    }
                    setHost(host.id, nil)
                    if let launch = quitSafari, !hosts.values.contains(where: { $0.pid == launch.pid }), launch.identifies(sys.app(pid: launch.pid)) {
                        Diagnostics.note("host: \(host.id): its placement failed: the Safari Margin started for it (pid \(launch.pid)) quit, its window closed by its copy")
                        await quitApp(launch.pid, bundle: launch.bundleId)
                    }
                    var quitDone = false
                    if quitFresh, !hosts.values.contains(where: { $0.pid == host.pid }), let launch = launched[host.pid],
                       launch.identifies(sys.app(pid: host.pid)), !quitting {
                        // (Nothing known of it: its next start a docked trial; known to need its icon: started with it as is.)
                        if let dockRetry {
                            dockRetried.insert(dockRetry.bundle)
                            if core.dockKnown(dockRetry.bundle, version: dockRetry.version) == nil {
                                rememberDock(dockRetry.bundle, version: dockRetry.version, needs: false, testedAtLaunch: false)
                            }
                        }
                        if marginWindow != 0, desktopPage == nil, !desktopInterrupted(host), (sys.frontProcess() ?? sys.frontApp()) == host.pid { _ = makeMarginFront(window: marginWindow) }
                        failedPlacements[host.pid] = nil
                        await quitApp(host.pid, bundle: launch.bundleId)
                        quitDone = launched[host.pid] == nil && !sys.processRuns(pid: host.pid)
                        Diagnostics.note("host: \(host.id): its placement failed (\(host.launchAdrift ?? "")): the app Margin started for it (pid \(host.pid)) \(quitDone ? "quit" : "asked to quit, still running")\(dockRetry != nil ? ", started again with its Dock icon" : "")")
                    }
                    if !hosts.values.contains(where: { $0.pid == host.pid }) {
                        if keepLaunch, launched[host.pid]?.identifies(sys.app(pid: host.pid)) == true,
                           let home = sys.desktop(onDisplayOf: marginSpace), sys.spaces(window: host.window) == [home] {
                            Diagnostics.note("host: \(host.id): its placement failed: its launch (pid \(host.pid)) still Margin's, its one window left where it is")
                        } else {
                            launched[host.pid] = nil
                        }
                        sys.stopWatchingOpens(pid: host.pid)
                    }
                    saveMarker()
                    // (Started again at once, behind the loader: the one shown before stays parked for it, as `opened`'s redock.)
                    if dockRetry != nil, quitDone, !quitting, openWanted?() != false {
                        return .failed(.redock, "its window wasn't placed with no Dock icon: started again with it")
                    }
                    await backToMargin(host, why: "its open failed", away: away)
                    if !desktopInterrupted(host), let showPrevious, previousReady(showPrevious) {
                        _ = await bringIn(showPrevious, isNew: false, retrying: true)
                    }
                    if host.loanTitleBlocked {
                        return fail(host.id, .windowMode, "This app’s controls would be covered. Quit the app and open it from Margin, or turn off “Show toolbar above the page”.")
                    }
                    if quitDone { return fail(host.id, .windowMode, "Could not place this app in Margin, so it was quit.") }
                    return fail(host.id, .windowMode, "Could not safely place this app in Margin. Its other windows were left alone.")
                }
                if failed == "park" {
                    return await giveUp(host, isNew: isNew, .park, "the one shown before (\(previous?.id.description ?? "")) couldn't leave Margin's Space", previous: nil)
                }
                return await giveUp(host, isNew: isNew, .windowMode, "its window didn't come into Margin's Space", previous: showPrevious)
            default: // ("shown")
                placed = next["placed"] as? Bool == true
                break showing
            }
        }
        // (Shown once it's in place: its app in front after, not counted in the switch, which the person sees done by then.)
        let total = ms(since: started)
        emit(.shown(host.id, ms: total))
        t0 = sys.now()
        let fronted = frontedBeforeFit ? true : await front(host)
        let frontMs = ms(since: t0)
        // (Its hole is its window's bounds: the freeze let go once Margin's window has drawn it, as a layout's switch.)
        let drawnSaid = await untilDrawn(frozen)
        // (Its own freeze let go by its watchdog before the end: said so, not "under the freeze". Let go on purpose
        // before, `revealNow`: no holds left.)
        let heldToEnd = !frozen || freezeHolds == 0 || screenHeld
        releaseFreeze(frozen)
        released = true
        // (Shown again from parked: a switch, said as one.)
        Diagnostics.note("host: \(host.id) \(isNew ? (host.direct == nil ? "shown in window mode" : "shown in full screen") : "switched in") \(total) ms (\(isNew ? "" : (host.direct == nil ? "window mode: " : "full screen: "))\(times.joined(separator: ", "))\(frozen ? "; under the freeze\(heldToEnd ? "" : " (let go by its watchdog before the end)")\(drawnSaid.map { ", \($0)" } ?? "")" : ""))\(placed ? "" : "; NOT fitted to the page area")\(fronted && !frontedBeforeFit ? "; its app in front \(frontMs) ms after" : "")")
        return .shown(host.id, placed: placed)
    }

    // The page area for a window-mode host (Margin's own layout's, its window its whole width); a split's pane narrower
    // or lower than its window's minimum: its cut frame, the rest away from the other panes (docs/PEEK-SPLIT.md §4b,
    // decisions/2026-12-18-route27-panes.md).
    // A Safari card's window in window mode (macOS 27: a normal window, its title bar and toolbar its own) lies with them
    // under the theme's card bar, its page in the card's page (decisions/2026-12-19-card-toolbar-under-bar.md): the bar
    // is at least that tall (`TOOLBAR_ROOM`, card.rs `default_card_rect`), drawn by Margin's panel over the window.
    private func windowArea(_ host: Host) -> CGRect {
        let area = isCut(host) ? frame(host) : pageOf(host)
        return outerFrame(host, area, top: placementFor(host).area.minY)
    }

    private func outerFrame(_ host: Host, _ area: CGRect, top: CGFloat) -> CGRect {
        guard tucksToolbar(host) else { return area }
        // (Never above Margin's content area's top: macOS keeps a window's top at or below it (a pane's asked at 22 went
        // to 34, the real Mac 2026-12-19 03:10:57), and a frame it won't take is a failed place. Its toolbar's rest lies
        // under the page's strip.)
        return HostLayout.underBar(area, chrome: tuckHeight(host), top: top)
    }
    private func tucksToolbar(_ host: Host) -> Bool {
        guard groupOperations != nil, isSafari(host), host.direct == nil else { return false }
        switch host.id.safariRole {
        case .card: return true
        case .pane: return host.role == .pane
        // (Main in window mode: a fallback, its admission into the group declined.)
        case .main: return host.role == .main && host.mode == .window
        }
    }

    // macOS may cap an ordinary window at the desktop's usable height.
    // If it fills the width, keep its top edge flush with Margin's toolbar.
    private func heightLimitedFrame(_ host: Host, _ page: CGRect, _ size: CGSize) -> CGRect? {
        guard host.resizable, let measured = host.ownFrameFor,
              HostLayout.near(measured, page, within: options.tolerance),
              abs(size.width - page.width) <= options.tolerance, size.height < page.height - options.tolerance else { return nil }
        return CGRect(origin: page.origin, size: size)
    }

    // Whether a window-mode host's window is where `placeWindow` puts it: the page area, or its own size centred in it
    // (a fixed size, or a resizable one at its own limits). The core's: `at_page_area`.
    private func atPageArea(_ host: Host) -> Bool {
        let area = windowArea(host)
        guard let b = sys.bounds(window: host.window) else { return false }
        if keepPlacement(host, frame: b, page: area) { return true }
        if let fit = heightLimitedFrame(host, area, b.size) { return HostLayout.near(b, fit, within: options.tolerance) }
        return HostLayout.atPageArea(b, area, ownFor: host.resizable ? host.ownFrameFor : nil, within: options.tolerance)
    }

    // The same, or it sized itself where Margin put it (a fixed size's: Calculator's history opened) and still fits: left
    // there, centred at its next show. Moved after each it slid aside once it was open and back once it was closed, or
    // while it was still at it, until the reconciler's tries ran out (Tirth, 2026-12-22).
    private func inPlace(_ host: Host) -> Bool {
        if noteRest(host) { return true }
        let area = windowArea(host)
        guard !host.resizable, visibleHosts.count < 2, let b = sys.bounds(window: host.window) else { return false }
        if sizingItself == host.id { return true }
        guard let rests = host.restsAt, HostLayout.near(rests.area, area, within: options.tolerance) else { return false }
        return HostLayout.near(CGRect(origin: rests.origin, size: b.size), b, within: options.tolerance) &&
            area.insetBy(dx: -options.tolerance, dy: -options.tolerance).contains(b)
    }
    @discardableResult private func noteRest(_ host: Host) -> Bool {
        guard atPageArea(host), let b = sys.bounds(window: host.window) else { return false }
        host.restsAt = (b.origin, windowArea(host))
        return true
    }

    // A window-mode host's window in the page area, through Accessibility (it's on the current Space, Margin's):
    // resizable, the page area (an app's own minimum or maximum size kept: the size it took, centred in what's left,
    // its top left in the page area when it's bigger); a fixed size, centred. Checked by the window server's bounds.
    // Its frame is recorded (and `frameChanged` saved) before anything is set.
    @discardableResult private func placeWindow(_ host: Host) async -> Bool {
        if host.direct != nil { return await fitDirect(host) }
        guard host.phase == .shown, host.mode == .window, host.guestFullScreen == nil else { return false }
        defer { noteRest(host) }
        var page = windowArea(host)
        guard page.width >= 1, page.height >= 1 else {
            emit(.failed(host.id, .place, "no page area"))
            return false
        }
        guard let now = sys.bounds(window: host.window) else {
            emit(.failed(host.id, .place, "its window's bounds didn't read"))
            return false
        }
        if keepPlacement(host, frame: now, page: page) { return true }
        host.draggedIn = nil
        // (A fixed size: its size now is its minimum, its pane cut at it; never kept as its app's, another of its windows
        // may be another size.)
        if !host.resizable, learnWindowMinimum(host, now.size, keep: false) { page = windowArea(host) }
        // (There already, or placed by Margin before and still there: at its own limits, centred. A switch to it sets
        // nothing. The core's: `window_frame`.)
        // A centred frame from a smaller desktop window is not evidence of
        // a size limit in a larger page. Honour actual measured limits only.
        guard var want = heightLimitedFrame(host, page, now.size) ??
            HostLayout.windowFrame(page, now: now, resizable: host.resizable, ownFor: host.ownFrameFor, placedBefore: false, within: options.tolerance),
            !HostLayout.near(now, want, within: options.tolerance) else { return true }
        if host.original == nil { host.original = now }
        host.frameChanged = true
        saveMarker()
        var got = now
        var refresh = true
        for attempt in 1...2 {
            // (Sized only when asked another size than its own: one keeping a frame of its own is only moved.)
            let sized = host.resizable && attempt == 1 && !(abs(want.width - got.width) <= options.tolerance && abs(want.height - got.height) <= options.tolerance)
            if await !setFrame(host, want, size: sized, refresh: &refresh),
               sys.spaces(window: host.window) != [desktopOfPage(host) ?? marginSpace] || sys.windowOnScreen(host.window)?.onScreen == false { return false }
            got = await settled(host, at: want, from: got)
            // (Resizable, asked for its page area: a size it took past it is its own minimum there, its pane's floor in a
            // split, `floor`; a new one told to its page at once. Less than asked and more along no axis: a frame of its
            // own there (an aspect ratio, a maximum), never asked of it again in that page area.)
            if attempt == 1, sized {
                let learnt = HostLayout.learnWindowMin(host.windowMin, want: want.size, got: got.size, within: options.tolerance)
                if learnt != host.windowMin {
                    host.windowMin = learnt
                    if visibleHosts.count > 1 { sayMinimum() }
                }
                let own = HostLayout.learnOwnFrame(host.ownFrameFor, page: page, want: want.size, got: got.size, within: options.tolerance)
                if own != host.ownFrameFor {
                    host.ownFrameFor = own
                    func r(_ c: CGRect) -> String { "\(Int(c.minX)),\(Int(c.minY)) \(Int(c.width))×\(Int(c.height))" }
                    Diagnostics.note("host: \(host.id): its window keeps a frame of its own (\(Int(got.width))×\(Int(got.height)) for \(r(page)))\(own == nil ? ": no longer" : ""): never sized again in this page area")
                }
                // (Its minimum as a tile's would be: kept as its app's, and a split's pane cut at it from now.)
                if let learnt, learnWindowMinimum(host, learnt, keep: true) { page = windowArea(host) }
            }
            if HostLayout.near(got, want, within: options.tolerance) { return true }
            // Its own size limits (or a position it adjusted): the size it took, centred, set once more (position only).
            want = heightLimitedFrame(host, page, got.size) ?? HostLayout.inside(page, got.size)
            if HostLayout.near(got, want, within: options.tolerance) { return true }
        }
        func r(_ c: CGRect) -> String { "\(Int(c.minX)),\(Int(c.minY)) \(Int(c.width))×\(Int(c.height))" }
        Diagnostics.note("host: place \(host.id) (window mode): wanted \(r(want)) in \(r(page)), it's at \(r(got))")
        emit(.failed(host.id, .place, "its window didn't take its place in the page area"))
        return false
    }

    // The window server's bounds of a window Accessibility was just asked to move or resize: as soon as they're `want`
    // within 1 pt, or once they've changed from `from` and held still for `placeSettle` (the size it took: an app's own
    // limits; seen 2026-11-15: FaceTime at its own maximum waited out a fixed 1.5 s before it was centred), at most
    // `windowPlaceWait` (no change at all).
    private func settled(_ host: Host, at want: CGRect, from: CGRect) async -> CGRect {
        // (When it's settled: the core's run, host/evidence.rs `SettleRun`.)
        let run = core.settleBegin(want: want, from: from, now: sys.now(), options: options)
        while true {
            switch core.settleNext(run, now: sys.now(), bounds: sys.bounds(window: host.window)) {
            case .done(let b): return b
            case .wait(let every): await sys.sleep(every)
            }
        }
    }

    // A window-mode host's frame given back as it was recorded, through Accessibility, which sees only the current
    // Space's windows: one that isn't on it (parked, or left elsewhere) is brought there first. Checked by the window
    // server, with no fixed wait: done once it's at its frame, or once it moved and held still elsewhere (the app's own
    // limits: asking again gets the same); Accessibility not taking it is asked again only `frameAskWait` (a window just
    // brought here is listed a moment late), then given up (kept in the marker). True: it's at its recorded frame (or
    // Margin never changed it).
    @discardableResult private func restoreFrame(_ host: Host) async -> Bool {
        guard host.frameChanged else { return true }
        // Accessibility can accept a full-screen exit that never happened.
        // Don't resize a native tile as if it were a desktop window.
        if host.direct != nil || host.directHome != nil { return false }
        guard let original = host.original else { host.frameChanged = false; return true }
        if let b = sys.bounds(window: host.window), HostLayout.near(b, original, within: options.tolerance) {
            host.frameChanged = false
            saveMarker()
            return true
        }
        let from = sys.bounds(window: host.window) ?? original
        var refresh = true
        let took = await wait(options.frameAskWait, every: options.lookEvery) { await self.setFrame(host, original, size: host.resizable, refresh: &refresh) }
        let got = took ? await settled(host, at: original, from: from) : from
        let ok = took && HostLayout.near(got, original, within: options.tolerance)
        host.axRefused = !took
        if ok { host.frameChanged = false } else {
            Diagnostics.warn("host: \(host.id): its frame wasn't given back (\(took ? "Accessibility took it, the window is at \(r(got))" : "Accessibility didn't take it")): kept in the marker")
        }
        saveMarker()
        return ok
    }

    // A window-mode host's frame set through Accessibility. Refused: Accessibility's error said and, once per placing or
    // give-back (`refresh`), its kept element dropped and found again by its number, then the frame set once more. (The
    // Phone, 2026-11-17: placed once, then from its first park on every set refused and the window never moved, while
    // the window server moved it between Spaces as asked: the element kept since it was found, gone stale.)
    private func setFrame(_ host: Host, _ frame: CGRect, size: Bool, refresh: inout Bool) async -> Bool {
        if await sys.setFrame(pid: host.pid, window: host.window, frame, size: size) { return true }
        guard refresh else { return false }
        refresh = false
        let code = sys.frameError(window: host.window)
        if code == Self.axCannotComplete {
            // (Its app busy, still launching: asked again a moment, as a full-screen ask is.)
            let t0 = sys.now()
            var tries = 1
            var interrupted = false
            let ok = await wait(options.axSettleWait, every: options.axSettleEvery) {
                if host.phase == .shown,
                   self.sys.spaces(window: host.window) != [self.marginSpace] || self.sys.windowOnScreen(host.window)?.onScreen == false {
                    interrupted = true
                    return true
                }
                tries += 1
                return await self.sys.setFrame(pid: host.pid, window: host.window, frame, size: size)
            }
            if interrupted { return false }
            Diagnostics.note("host: \(host.id): Accessibility refused its frame (error \(Self.axCannotComplete): its app busy): asked again for \(ms(since: t0)) ms, \(ok ? "taken at try \(tries)" : "refused \(tries) times")")
            if ok { return true }
        }
        let found = await sys.refreshWindow(pid: host.pid, window: host.window)
        let ok = found ? await sys.setFrame(pid: host.pid, window: host.window, frame, size: size) : false
        let again = ok ? "taken" : "refused again (error \(sys.frameError(window: host.window).map { "\($0)" } ?? "unknown"))"
        Diagnostics.note("host: \(host.id): Accessibility refused its frame (error \(code.map { "\($0)" } ?? "unknown")): its element \(found ? "found again by its number, the frame \(again)" : "not found again")")
        return ok
    }

    static let axCannotComplete: Int32 = -25200 // kAXErrorCannotComplete

    // Where a host's window goes back to: the Space it was in when it's still a Desktop, else its display's Desktop.
    private func home(_ original: UInt64?, display: UInt64?) -> UInt64? {
        if let o = original, sys.spaceExists(o) == true, sys.spaceType(o) == ManagedSpace.desktopType { return o }
        return sys.desktop(onDisplayOf: display ?? original ?? marginSpace) ?? sys.desktop(onDisplayOf: marginSpace)
    }

    // A window Margin took out of its Space (window mode, the person's own app) back in it.
    private func returnHome(_ host: Host) async {
        await releaseProcessIfLast(host)
    }


    // ---- showing ----

    // How a host is shown: each of its points decided by the core (host/model/visible.rs `bring_in`), in turn, between
    // the same waits as before (a reopen, a take, a tile's sizing).
    // An app started for hosting: with no Dock icon (the person's default: `hidesFromDock`), or with its Dock icon when
    // they turned that off, or when a regular launch is needed or still to be tested at this version (docked.rs).
    // An app made ready for hosting (margin-core host/launch.rs, the order there): each instance a row's close asked to
    // quit waited for (taken back at its cap), a running one reused, else started once the keys it reads as it starts
    // are let go (given up if `wanted` says the open isn't any more), its process listed within `launchWait`. What's
    // read and done is here; what's next is the core's. A started one is Margin's (`launched`, the marker saved).
    enum ReadyFail { case superseded, notStarted, noProcess }
    enum ReadyOutcome { case reused(HostApp), launched(HostApp), failed(ReadyFail) }
    struct Ready { var outcome: ReadyOutcome; var docked = false; var trial = false; var exitsWaited: Int? }
    private func makeReady(_ id: HostID?, bundle: String, wanted: (@MainActor () -> Bool)?, hidden: Bool = false) async -> Ready {
        let run = core.launchBegin(bundle, quitWait: options.quitWait, keysWait: options.keysWait, keysEvery: options.keysEvery,
                                   launchWait: options.launchWait, every: options.every)
        var asked: Bool?
        var docked = false, trial = false
        var pinned = false // (a Safari started with its toolbars pinned hidden: SafariBare.swift)
        var exitsFrom: Double?
        var keysFrom: Double?
        var live: [HostApp] = []
        func done(_ outcome: ReadyOutcome) -> Ready {
            Ready(outcome: outcome, docked: docked, trial: trial, exitsWaited: exitsFrom.map { ms(since: $0) })
        }
        var closingFrom: Double?
        var closingSaid = false
        var endedFrom: Double?
        while true {
            let listed = sys.running(bundleId: bundle)
            live = listed.filter { sys.processRuns(pid: $0.pid) }
            // (LaunchServices' list can leave out an app that runs on, as `appRuns` says: an instance Margin started counts
            // while its process is there. The launch's preparation found no Safari 3.5 s after Margin started it (its copies
            // linked), asked for another, was refused ("couldn't be started with no Dock icon") and was given up: the page
            // came ~3 s later by the slower show (2026-12-10 18:51:30, the real screen).)
            if listed.isEmpty, let mine = launched.values.first(where: { $0.bundleId == bundle && sys.processRuns(pid: $0.pid) }) {
                live = [mine]
            }
            // (An instance whose process ended still listed (NSWorkspace, its exit's notice not handled yet): LaunchServices
            // refuses a launch of the app until it isn't, its answer given later (the real Mac, 2026-12-07 20:13:21:
            // Calculator quit to be opened again with no Dock icon, its launch 21 ms on refused, the open failed 10 s
            // later). Waited for as an instance still being closed, the core's cap.)
            let ended = listed.count > live.count
            if ended, endedFrom == nil { endedFrom = sys.now() }
            if !ended, let from = endedFrom {
                endedFrom = nil
                Diagnostics.note("host: \(id?.description ?? bundle): its ended instance still listed for \(ms(since: from)) ms: started once it wasn't")
            }
            // (An instance of it whose row's close goes on in the background: that close waited for first, the core's.)
            // (A revealed window's close still going on too: its app may yet be asked to quit by it.)
            let closing = (!closingHosts.isEmpty && live.contains { app in closingHosts.values.contains { $0.pid == app.pid } })
                || live.contains { app in revealedWindows.values.contains { $0.closing && $0.pid == app.pid } }
            if closing, closingFrom == nil { closingFrom = sys.now() }
            if !closing, let from = closingFrom, !closingSaid {
                closingSaid = true
                Diagnostics.note("host: \(id?.description ?? bundle): its last instance's close (in the background) waited for \(ms(since: from)) ms")
            }
            let step = core.launchNext(run, now: sys.now(), live: live.map(\.pid), held: sys.heldModifierKeys(), wanted: wanted?() ?? true, asked: asked, closing: closing || ended)
            let pid = (step["pid"] as? NSNumber).map { pid_t(truncating: $0) }
            switch step["step"] as? String {
            case "wait":
                await sys.sleep((step["every"] as? NSNumber)?.doubleValue ?? options.every)
            case "exited":
                if exitsFrom == nil { exitsFrom = sys.now() }
                if let pid, core.exitsHas(pid) { exited(pid) } // (its notice not heard yet)
            case "takeBack":
                if exitsFrom == nil { exitsFrom = sys.now() }
                if let pid, let back = takeBack(pid) { await sayNotQuit(back) }
            case "reuse":
                guard let pid, let app = live.first(where: { $0.pid == pid }) else { core.launchEnd(run); return done(.failed(.noProcess)) }
                return done(.reused(app))
            case "keysHeld":
                let keys = step["keys"] as? [String] ?? []
                if keysFrom == nil {
                    keysFrom = sys.now()
                    Diagnostics.note("host: \(id?.description ?? bundle): \(keys.joined()) held: \(bundle) started once they're let go (an app reads them as it starts)")
                }
                onKeysHeld?(id, bundle, keys)
            case "keysDone":
                onKeysHeld?(id, bundle, nil)
                let end = step["end"] as? String
                Diagnostics.note("host: \(id?.description ?? bundle): \(end == "givenUp" ? "another item picked while keys were held: \(bundle) not started" : end == "letGo" ? "the keys let go after \(keysFrom.map { ms(since: $0) } ?? 0) ms: \(bundle) started" : "keys still held after \(Int(options.keysWait)) s: \(bundle) started all the same")")
            case "launch":
                // LaunchServices can find a new instance while we wait for
                // modifier keys to be released. Never claim that launch.
                if let other = live.first {
                    core.launchEnd(run)
                    return done(.reused(other))
                }
                var arguments = bundle == options.safariBundle ? options.safariArguments
                    : HostTarget.isChromium(bundle: bundle) ? options.chromiumArguments : hostedAppArguments
                if hidden, quitting || wanted?() == false {
                    core.launchEnd(run)
                    return done(.failed(.superseded))
                }
                // (Safari with no toolbar: every toolbar configuration pinned hidden for this process, SafariBare.swift.)
                if bundle == options.safariBundle, bundle == safariIdentifier {
                    let bare = options.safariBareArguments()
                    pinned = bare.arguments.map { !$0.isEmpty } ?? false
                    if let list = bare.arguments { arguments += list; bareIds.formUnion(SafariBare.pinnedIdentifiers(arguments: list)) }
                    Diagnostics.note("host: Safari's toolbar: \(pinned ? "pinned hidden (\(bare.why)): none in the windows Margin hosts once each is made again" : "as before, auto-hidden (\(bare.why))")")
                }
                let launch = launchForHosting(bundle, arguments: arguments, hidden: hidden)
                asked = launch.asked
                docked = launch.docked
                trial = launch.trial
            case "launched":
                guard let pid, let app = live.first(where: { $0.pid == pid }) else { core.launchEnd(run); return done(.failed(.noProcess)) }
                launched[app.pid] = app
                if pinned {
                    bareSafari.insert(app.pid)
                    bareRan = true
                    keepBareTimer()
                    sayBare()
                }
                saveMarker()
                return done(.launched(app))
            case "failed":
                switch step["why"] as? String {
                case "superseded": return done(.failed(.superseded))
                case "notStarted": return done(.failed(.notStarted))
                default: return done(.failed(.noProcess))
                }
            default:
                core.launchEnd(run)
                return done(.failed(.noProcess))
            }
        }
    }

    // The keys an app reads as it starts held while it's to be started (margin-core host/keys.rs: Music's safe mode with
    // ⌥⌘, the person still holding ⌘⌥↑): told as they change (its loader says to let go), nil once the wait is over
    // (`makeReady`, the core's run).
    var onKeysHeld: ((HostID?, String, [String]?) -> Void)?
    // On displays without a camera housing, the system can pin a separate
    // full-screen toolbar to the screen edge. Ask AppKit to manage that row
    // within the tile. This is a process argument, filtered by HostSystem
    // for system apps only. Keep the menu bar agent disabled.
    var pageToolbarEnabled: () -> Bool = { false }
    private var hostedAppArguments: [String] {
        guard groupOperations != nil, pageToolbarEnabled(), destination == .fullScreen(marginSpace) else {
            return options.appArguments
        }
        return options.appArguments + ["-AppleMenuBarVisibleInFullscreen", "YES"]
    }

    private func launchForHosting(_ bundle: String, arguments: [String], hidden: Bool) -> (asked: Bool, docked: Bool, trial: Bool) {
        let hide = hidesFromDock()
        let plan = core.dockLaunch(bundle, version: hide ? sys.appVersion(bundleId: bundle) : nil, hideFromDock: hide)
        if plan.docked, sys.launchDocked(bundleId: bundle, arguments: arguments, hidden: hidden) { return (true, true, plan.trial) }
        guard !plan.docked || plan.trial else { return (false, true, false) }
        return (sys.launchDockless(bundleId: bundle, arguments: arguments, hidden: hidden), false, false)
    }

    // A launch-time policy can work even when changing it on the running process did nothing.
    // Never cycle a borrowed app, a document handoff, or an app waiting for an answer.
    private func canRetryLaunch(_ host: Host, window: HostWindow?) async -> Bool {
        func keep(_ reason: String) -> Bool {
            Diagnostics.note("host: \(host.id): keeping the original process after Dock change (\(reason))")
            return false
        }
        guard !quitting, host.launchedByMargin, !host.promoted, host.outsideOpens == 0 else {
            return keep("no longer a new launch")
        }
        guard !relaunchedPids.contains(host.pid) else { return keep("it started itself again (an update's relaunch)") }
        guard let window, window.number == host.window, window.resizable, !window.minimized, !window.modal else {
            return keep("window changed or unreadable")
        }
        guard window.zoomable else { return keep("no enabled green button") }
        guard let windows = await sys.windows(pid: host.pid), windows.allSatisfy({ $0.number == host.window }) else {
            return keep("other or unreadable windows")
        }
        guard await sys.asking(pid: host.pid, window: host.window) == false, !asking(host) else {
            return keep("question or unreadable app")
        }
        guard let app = launched[host.pid], let current = sys.app(pid: host.pid), app.matches(current),
              app.bundleId == host.bundleId, app.launchedAt != nil, current.launchedAt != nil else { return keep("process changed or unreadable") }
        // While LaunchServices changes the policy, an off-screen window may be absent from a
        // single-window read. Check its owner and any other documents in one all-Spaces read.
        guard let candidates = sys.serverWindows(pid: host.pid),
              candidates.contains(where: { $0.pid == host.pid && $0.number == host.window && $0.layer == 0 }),
              !closedByItsApp(host) else { return keep("original window gone") }
        guard !candidates.contains(where: { $0.number != host.window && $0.layer == 0 && $0.alpha > 0
            && $0.bounds.width >= 100 && $0.bounds.height >= 100
            && ($0.onScreen || sys.spaces(window: $0.number) != []) }) else { return keep("another document on server") }
        guard !quitting, openWanted?() != false, hosts[host.id] === host, host.launchedByMargin,
              !host.promoted, host.outsideOpens == 0, hidesFromDock(),
              !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }) else { return keep("open changed") }
        return true
    }

    private func rememberDock(_ bundle: String, version: String, needs: Bool, testedAtLaunch: Bool) {
        if core.dockedResult(bundle, version: version, needs: needs, testedAtLaunch: testedAtLaunch), let dockedURL {
            core.saveDocked(to: dockedURL)
        }
    }

    enum DockOutcome { case none, fullScreen, useless }
    // Apps quit and opened again with no Dock icon this session (never given one again before Margin's next launch,
    // whatever docked.json says: a loop's guard).
    private var redocked: Set<String> = []
    // Apps started again with their Dock icon this session after a dockless first show failed (one retry each).
    private var dockRetried: Set<String> = []
    private func dockForFullScreen(_ host: Host, isNew: Bool) async -> DockOutcome {
        if host.dockTrial {
            host.dockTrial = false
            // Only wait for late support if the normal acquisition saw a resizable window
            // that could not yet go full screen.
            guard isNew, host.mode == .window, host.resizable, let bundle = host.bundleId,
                  host.launchedByMargin, let version = version(of: host.pid),
                  sys.policy(pid: host.pid) == .regular else { return .none }
            var read: HostWindow?
            let can = await wait(options.dockReadWait) {
                read = await self.sys.window(pid: host.pid, number: host.window)
                return read?.canFullScreen == true
            }
            guard let read, read.number == host.window, read.resizable, !read.minimized, !read.modal else { return .none }
            if can {
                host.mode = .fullScreen
                return .fullScreen
            }
            guard await canRetryLaunch(host, window: read) else { return .none }
            rememberDock(bundle, version: version, needs: false, testedAtLaunch: true)
            redocked.insert(bundle)
            return .useless
        }
        // Only check the policy of a window-mode app that Margin started without its Dock icon.
        guard let bundle = host.bundleId, host.launchedByMargin, !host.docked, !redocked.contains(bundle), sys.policy(pid: host.pid) == .accessory,
              let version = version(of: host.pid), let read = await sys.window(pid: host.pid, number: host.window) else { return .none }
        guard core.giveDockIcon(bundle, version: version, launchedByMargin: host.launchedByMargin, dockless: true, window: read) else {
            // (Said once per host: what the rule read, so a window-mode app that should have had its icon can be told.)
            if !host.dockSaid {
                host.dockSaid = true
                Diagnostics.note("host: \(host.id): window mode with no Dock icon (\(bundle) \(version)): resizable \(read.resizable), green button \(read.zoomable), minimized \(read.minimized), full screen \(read.canFullScreen)")
            }
            return .none
        }
        let t0 = sys.now()
        host.docked = true
        guard sys.launchDocked(bundleId: bundle, arguments: hostedAppArguments, hidden: false) else {
            host.docked = false
            Diagnostics.note("host: \(host.id): its window can't go full screen with no Dock icon, and LaunchServices couldn't be asked to give \(bundle) its Dock icon: window mode")
            return .none
        }
        guard await wait(options.dockWait, { self.sys.policy(pid: host.pid) == .regular }) else {
            Diagnostics.note("host: \(host.id): \(bundle) asked for its Dock icon, still without it \(ms(since: t0)) ms on: window mode")
            return .none
        }
        var now: HostWindow?
        let can = await wait(options.dockReadWait, { now = await self.sys.window(pid: host.pid, number: host.window); return now?.canFullScreen == true })
        if can {
            host.mode = .fullScreen
            if let now { host.resizable = now.resizable }
            saveMarker()
        }
        rememberDock(bundle, version: version, needs: can, testedAtLaunch: false)
        Diagnostics.note("host: \(host.id): \(bundle) \(version) given its Dock icon in \(ms(since: t0)) ms, full screen available: \(can)")
        if can { return .fullScreen }
        guard isNew, await canRetryLaunch(host, window: now) else { return .none }
        return .useless
    }

    private func bringIn(_ host: Host, isNew: Bool, retrying: Bool = false) async -> HostResult {
        jumps = 0
        // (A show: the reconciler's budgets anew.)
        core.resetTries(host: host.id.raw)
        host.offScreenReads = 0
        // (Its window went while it was parked, its app still running: a Dock-icon click first, the window it makes
        // adopted, behind the loader; nothing came: gone as a closed window.)
        if core.bringIn(host.handle, .start) == .reopen {
            say(loading: host.id)
            await reopen(host)
            say(loading: nil)
            if host.gone || hosts[host.id] !== host {
                if hosts[host.id] === host { windowGone(host) }
                return fail(host.id, .window, "its window went and its app made no other")
            }
            if host.phase == .shown { return .shown(host.id, placed: true) }
        }
        // A new app's window as it was (its frame, its Space) before anything moves it; then how it's shown.
        defer { say(cover: nil) } // (the window taken in to be read: shown by now, or given back)
        return await bringInWindow(host, isNew: isNew, retrying: retrying)
    }

    // Full screen failed, or its window didn't take the page area's size that way: an app's window backed out of
    // whatever it reached and shown in window mode (many AppKit apps refuse full screen with no Dock icon); Safari's
    // fails (its window is Margin's own).
    private func fallBack(_ host: Host, isNew: Bool, retrying: Bool, _ step: HostStep, _ reason: String, previous: Host?) async -> HostResult {
        if closedWhilePlaced(host, step, reason) { return .failed(step, "its window closed while it was placed again") }
        // (Being prepared out of sight: never shown as a window instead.)
        var isApp = false
        if case .app = host.target { isApp = true }
        guard core.showRules(superseded: false, previousReady: false, isApp: isApp, preparing: false).fallsBack else { return await giveUp(host, isNew: isNew, step, reason, previous: previous) }
        // (It can go full screen: tried again at its next show, once; window mode for the rest of the session after that.)
        let retry = core.fullScreenFailed(host.handle)
        Diagnostics.note("host: \(host.id): \(step.rawValue) failed (\(reason)): backed out, shown in window mode (it can go full screen: \(retry ? "tried again the next time it's shown" : "failed again, window mode from now on"))")
        let frozen = holdFreeze()
        await backOut(host)
        await outForGood(host)
        releaseFreeze(frozen)
        host.mode = .window
        saveMarker()
        return await bringInWindow(host, isNew: isNew, retrying: retrying)
    }

    // A full-screen attempt backed out, before its window is shown as a window: nothing of full screen left (2026-11-17,
    // Mail: its ask taken late, after Margin had given up on it; backed out, it was still in full screen, its frame
    // refused (kAXErrorCannotComplete), and its toolbar strip, a window of its own across the display's top, was let in
    // front of Margin's window). Its AXFullScreen still on (or still in a full-screen Space of its own): taken out of
    // full screen again on the current Space, as a member is. Then the strips its app made since the ask (`isStrip`, new
    // since `windowsBeforeAsk`, in a user Space) waited for to go, `memberWait`; still there: asked out once more, said.
    private func outForGood(_ host: Host) async {
        let ownFull = (sys.spaces(window: host.window) ?? []).contains { $0 != marginSpace && sys.spaceType($0) == ManagedSpace.fullScreenType }
        if await sys.isFullScreen(pid: host.pid, window: host.window) == true || ownFull {
            Diagnostics.note("host: \(host.id): still in full screen after it was backed out (an ask taken late): taken out of it again")
            _ = await leaveFullScreen(host)
        }
        func strips() -> [ServerWindow] {
            (serverList(pid: host.pid) ?? []).filter { w in
                w.number != host.window && !host.windowsBeforeAsk.contains(w.number) && !isHosted(window: w.number) && w.layer == 0 && WindowKinds.isStrip(w.bounds, in: placementFor(host))
                    && !(sys.spaces(window: w.number) ?? []).isEmpty
            }
        }
        guard !strips().isEmpty else { return }
        if await wait(options.memberWait, every: options.memberEvery, { strips().isEmpty }) { return }
        _ = await sys.setFullScreen(pid: host.pid, window: host.window, false)
        let gone = await wait(options.memberWait, every: options.memberEvery) { strips().isEmpty }
        Diagnostics.note("host: \(host.id): its full screen's toolbar strip (\(strips().map { "\($0.number) at \(r($0.bounds))" }.joined(separator: ", "))) stayed after it was backed out: asked out of full screen once more, \(gone ? "gone" : "still there (never let in front of Margin's window)")")
    }

    // Whether a window at `b` covers at least `sidebarCover` of Margin's sidebar (the display's area left of the page
    // area, none narrower than 40 pt: hidden): the core's `covers_sidebar` (host/front.rs).
    private func coversSidebar(_ b: CGRect) -> Bool {
        var pl = placement.margin
        return margin_front_covers_sidebar(b.marginRect, &pl, Double(options.sidebarCover))
    }

    // Safari's sidebar read from its View menu and hidden if open (the hosted window is Safari's main one).
    private func hideSidebar(_ host: Host) async -> HostSidebar {
        let sidebar = await sys.safariSidebar(pid: host.pid)
        guard sidebar == .open else { return sidebar }
        let pressed = await sys.pressSafariSidebar(pid: host.pid)
        Diagnostics.note("host: \(host.id): Safari's sidebar \(pressed ? "hidden by its View menu" : "open, and its menu item didn't press")")
        return pressed ? .closed : .open
    }

    // A Safari window a copy made: full screen and back through that copy (`setWindowState`), read by the window
    // server. Accessibility sees only the current Space's windows, and this one is on another (a Desktop, its own
    // full-screen Space). Apps' windows: Accessibility, as before.
    private func viaCopy(_ host: Host) -> Bool { host.safariWindow != nil && safariFullScreen != nil }

    private func setFullScreen(_ host: Host, _ on: Bool) async -> Bool {
        if let ext = host.safariWindow, let ask = safariFullScreen { return await ask(host.profile, ext, on) }
        return await sys.setFullScreen(pid: host.pid, window: host.window, on)
    }

    // Whether its window is in full screen. Through the copy: in a full-screen Space by the window server (nil: in no
    // user Space, a private one, so it doesn't read); else Accessibility's AXFullScreen.
    private func isFullScreen(_ host: Host) async -> Bool? {
        guard viaCopy(host) else { return await sys.isFullScreen(pid: host.pid, window: host.window) }
        guard let list = sys.spaces(window: host.window), !list.isEmpty else { return nil }
        return list.contains { sys.spaceType($0) == ManagedSpace.fullScreenType }
    }

    // Whether `window` fills full-screen Space `s`: Margin's full-screen area less what `s` reserves (Safari's full-screen
    // windows measured exactly that: 240,41 1264×933 in a 240/8/8/8 Space; a woken one 1512×949 in its own). A normal
    // window that only stands in a full-screen Space doesn't (Safari's asked-for window, 667×865, opened in the Space a
    // woken window had, 2026-11-20 19:11:29). Nil: unread (no full-screen area known yet, its bounds unread).
    private func fills(_ window: Int, space s: UInt64) -> Bool? {
        let a = placement.area
        guard a.width > 0, a.height > 0, let b = sys.bounds(window: window) else { return nil }
        let e = sys.reserved(space: s) ?? .zero
        return b.width >= a.width - e.left - e.right - 40 && b.height >= a.height - e.top - e.bottom - 60
    }

    // Whether a copy's window is really in full screen: a member of Margin's Space, or in a full-screen Space it fills. A
    // normal window standing in a full-screen Space (Margin's once the Space it opened in was gone) isn't: asked out of
    // full screen it changes nothing, and the wait for it to leave waited 7 s, twice (19:11:33-47). Unread (no Space, or
    // one whose fill doesn't read): as `isFullScreen` says.
    private func copyFullScreen(_ host: Host) async -> Bool? {
        guard let list = sys.spaces(window: host.window), !list.isEmpty else { return await isFullScreen(host) }
        let full = list.filter { sys.spaceType($0) == ManagedSpace.fullScreenType }
        if full.isEmpty { return false }
        var unread = false
        for s in full {
            switch fills(host.window, space: s) {
            case true?: return true
            case nil: unread = true
            default: break
            }
        }
        return unread ? await isFullScreen(host) : false
    }


    // How a window went into full screen: in a Space of its own (the slow path: steps 5-7 to come), already a member of
    // Margin's Space at the page area (the early path), or not at all.
    private enum Entry { case own, member(String), failed(String) }

    // ---- members of Margin's Space ----

    // The Space showing on the host's display (Margin's, when it's current).
    private func currentSpace(for host: Host) -> UInt64? {
        for s in [marginSpace, host.originalSpace ?? 0] where s > 0 {
            if let c = sys.currentSpace(onDisplayOf: s) { return c }
        }
        return nil
    }

    // A window out of full screen. Accessibility acts only on the current Space's windows (proven: AXFullScreen false
    // on a window in the current Space leaves no Space behind), and a window is never moved between Spaces: an app's
    // window elsewhere isn't taken out; Safari's leaves through its copy wherever it is. True: out, as the window server
    // (or Accessibility) shows it, never on the copy's word.
    private func leaveFullScreen(_ host: Host) async -> Bool {
        let copy = viaCopy(host)
        if !copy, let current = currentSpace(for: host), sys.spaces(window: host.window)?.contains(current) != true {
            Diagnostics.note("host: \(host.id): its window didn't come to the current Space to leave full screen")
            return false
        }
        // Done once Accessibility reads it out; otherwise by the window server alone: its window off the frame it had
        // as a member and still (macOS put it back as a window). Safari's too: its copy's answer says only that Safari
        // was asked (seen 2026-11-17: the copy said "normal" 64 ms after the ask, Safari was asked into full screen again
        // 50 ms later, mid-exit, and never made a full-screen Space; the window was lost). Not taken (Accessibility
        // neither taking nor reading it; the copy busy or not linked): asked again `exitUnansweredWait`, then given up
        // (it won't leave by itself; no fixed wait for it).
        let member = sys.bounds(window: host.window) // (its frame as a member, before it's asked)
        let asked = sys.now()
        var answered = await setFullScreen(host, false)
        var moved: (CGRect, Double)?
        var unanswered = false
        let out = await wait(options.exitWait) {
            let full = await self.sys.isFullScreen(pid: host.pid, window: host.window)
            if full == false { return true }
            if !answered {
                answered = await self.setFullScreen(host, false)
                if !answered, self.sys.now() - asked >= self.options.exitUnansweredWait { unanswered = true; return true }
                return false
            }
            if full == true, !copy { return false } // (asked, still leaving: an app animates it)
            guard let b = self.sys.bounds(window: host.window), let m = member, !HostLayout.near(b, m, within: 0.5) else { moved = nil; return false }
            if let (last, since) = moved, HostLayout.near(b, last, within: 0.5) { return self.sys.now() - since >= self.options.placeSettle }
            moved = (b, self.sys.now())
            return false
        } && !unanswered
        host.exitUnconfirmed = !out
        if !out { Diagnostics.note("host: \(host.id): out of full screen not confirmed in \(ms(since: asked)) ms (\(unanswered ? (copy ? "its copy didn't ask Safari" : "Accessibility neither took nor read it") : "still at the frame it had as a member: \(sys.bounds(window: host.window).map(r) ?? "unread")"))") }
        if out {
            host.placedPage = nil
            host.toolbars = []
            saveMarker()
        }
        return out
    }

    // The one shown in the page area as it is now: a member of the single Space fitted to it; any other its process
    // placed in Margin's Space, its window framed by Accessibility.
    @discardableResult private func place(_ host: Host) async -> Bool {
        guard host.phase == .shown else { return false }
        if let d = host.direct {
            if d.space == marginSpace, sys.spaces(window: host.window) == [d.space] { return await fitDirect(host) }
            guard await placeProcess(host) else { return false }
            return host.direct != nil ? true : await placeWindow(host)
        }
        if let desktop = desktopOfPage(host) {
            guard sys.spaces(window: host.window) == [desktop], sys.currentSpace(onDisplayOf: desktop) == marginSpace,
                  ownsWindow(host) else { return false }
            return await placeWindow(host)
        }
        if assignments[host.pid]?.destination != marginSpace,
           await !placeProcess(host) { return false }
        return await placeWindow(host)
    }

    // Its app in front (the keys) and its window raised; never once Margin quits. True: asked.
    // AXFrontmost first (the app activates itself: Margin, never the active app since its UI is a panel, can't hand it
    // the activation; 2026-11-17, a window-mode app started hidden stayed off screen until it was the front app), then
    // the window raised (and NSRunningApplication's activation, which macOS takes only while Margin is active).
    // Whether window `a` is behind window `b` in the window server's on-screen order (front to back); nil: unread (either
    // not listed on screen).
    private func windowBehind(_ a: Int, _ b: Int) -> Bool? {
        guard let list = sys.onScreenWindows()?.map(\.number), let ia = list.firstIndex(of: a), let ib = list.firstIndex(of: b) else { return nil }
        return ia > ib
    }

    private func front(_ host: Host) async -> Bool {
        guard !quitting else { return false }
        // (A windowed app made the active one with its Desktop not drawn: macOS changes Space for it. Drawn beneath
        // Margin's Space first, or not activated at all from another Space.)
        if let p = desktopPage, desktopOfPage(host) == p.desktop {
            guard await showDesktopBeneath(p, document: host.window) else { return false }
            if await frontInPlace(host.pid, host.window, page: p) { return true }
        }
        // (An app kept active takes AppKit's own activation for done: the window server makes it the front one first.)
        if actives.kept[host.pid] != nil { _ = sys.makeFront(pid: host.pid, window: host.window) }
        let asked = await sys.frontmost(pid: host.pid, focus: nil)
        let fronted = await sys.activate(pid: host.pid, window: host.window, focus: nil) { true } || asked
        if let ext = host.safariWindow, let safariFocus,
           hosts.values.contains(where: { $0.pid == host.pid && $0 !== host }) {
            // Raising an app cannot select between two of its own windows.
            _ = await safariFocus(host.profile, ext)
        }
        if !revealedWindows.isEmpty { await keepRevealedInFront() }
        return fronted
    }

    // ---- a window's own minimum (docs/HOSTING-CORE.md "A window's minimum size") and cut panes (docs/PEEK-SPLIT.md §4b) ----
    // The core's (host/model/panes.rs), each asked where it was decided here before, typed (`frame` per follower per
    // frame of a drag): a host's window frame, its tile's rect, a cut pane's sides and slides, the panes it lies under.

    // A rule that read a host's minimum as its app's kept one with its process's version unread (`wanted`): each such
    // version read now (`minimum`: once per process; unreadable, the kept one holds) and the rule asked again, so it's
    // read in the same call as before and the answer is the one with it.
    private func versioned<R>(_ ask: () -> (R, wanted: Bool)) -> R {
        var (r, wanted) = ask()
        var tried: [UInt32] = []
        while wanted {
            let new = core.versionsWanted().filter { !tried.contains($0) }
            if new.isEmpty { break }
            for h in new {
                tried.append(h)
                if let host = byHandle[h] { _ = minimum(host) }
            }
            (r, wanted) = ask()
        }
        return r
    }

    // Where a host's window goes for a page area (`p`, else its own): window mode, a card: the page area; a split's pane:
    // cut at its window's own minimum (Arc's 220 its pane's least), at its slide while its pane is still the one it was
    // slid in, else away from the other panes, held within the display unless it's a tile (macOS keeps a tile past the
    // display's edge, never a full-screen Space's reservation); else the page area, or (its own minimum wider or taller)
    // that minimum, its right edge and top the page area's (HostLayout.fit). A card's or a pane's rect is never
    // overflowed under the sidebar: one below its minimum isn't laid out (`belowMinimum`).
    private func frame(_ host: Host, _ p: HostPlacement? = nil) -> CGRect {
        let requested = versioned { core.frame(host.handle, p) }
        guard let d = host.direct, let inset = groups[d.space]?.members[d.tile]?.titleInset, inset > 0 else { return requested }
        // Turning off the page toolbar cannot remove an AppKit launch inset.
        // Keep the bottom edge in place without a negative Space reservation.
        let top = (p ?? placementFor(host)).area.minY + inset
        guard requested.minY < top, top < requested.maxY else { return requested }
        return CGRect(x: requested.minX, y: top, width: requested.width, height: requested.maxY - top)
    }
    // Its placement as its own full-screen Space reserves it (its window entering, a member placed): a cut pane's frame
    // held within the display, whatever its tile's would be.
    private func entryFitted(_ host: Host) -> HostPlacement { versioned { core.entryFitted(host.handle) } }
    // The visible panes a cut pane's window lies under (it passes its own pane into theirs): it's kept behind them. None
    // for one that isn't cut, or whose rest is past the display's edge or under Margin's window.
    private func lyingUnder(_ h: Host) -> [Host] { versioned { core.lyingUnder(h.handle) }.compactMap { byHandle[$0] } }
    // (At `at`: its window's frame as a drag lays it out.)
    private func tucked(_ h: Host, at: CGRect? = nil) -> Bool { versioned { core.tucked(h.handle, at: at) } }
    // Whether a visible pane's window is wider or taller than its pane (cut), and so lies partly under another.
    func isCut(_ host: Host) -> Bool { versioned { core.isCut(host.handle) } }
    private func fitted(_ host: Host, _ p: HostPlacement? = nil) -> HostPlacement {
        var pl = p ?? placementFor(host)
        pl.page = frame(host, pl)
        return pl
    }

    // ---- several visible hosts per Margin window (docs/PEEK-SPLIT.md §1) ----
    // The layout, the one shown and what's decided of them are the core's (host/model/visible.rs); each read here is a
    // typed call, nothing copied.

    // A host's own page area: its rect in its role (a card's, a pane's; a split's main pane's), else Margin's page area.
    // Kept on the host while it's parked, so a parked card is never sized for the page area.
    private func pageOf(_ host: Host) -> CGRect { core.pageOf(host.handle) }
    // Margin's placement with the host's own page area in it.
    private func placementFor(_ host: Host) -> HostPlacement { core.placementFor(host.handle) }
    // Visible now: in the layout and shown (with one host: the one shown).
    private func isVisible(_ id: HostID) -> Bool { core.isVisible(id) }
    // The hosts visible now, back to front (`z`), the focused one last among equals.
    private var visibleHosts: [Host] { core.visible().compactMap { byHandle[$0] } }
    // The visible host at the page area's own role (main), else the focused one.
    private var mainHost: Host? { host(core.mainHost) }
    // A card's or a pane's rect narrower or lower than its window's own minimum: never laid out so (never under the
    // sidebar, never below its minimum: the UI clamps first, §4). (A split's pane never is: its window is cut, `frame`.
    // A card only.)
    private func belowMinimum(_ host: Host, _ rect: CGRect? = nil) -> Bool {
        let a = core.belowMinimum(host.handle, rect)
        // (Its app's kept minimum, its process's version read now, once: unreadable, the one kept holds.)
        guard a.needsVersion, let v = version(of: host.pid) else { return a.below }
        core.setVersion(host.handle, v)
        return core.belowMinimum(host.handle, rect).below
    }

    // ---- every app's own window minimum, known before its window is made (docs/PEEK-SPLIT.md §4) ----
    // The real screen, 2026-11-21 13:26:54: a third Safari pane let into a split of two (3 × 574 + gaps > 1264), its
    // window made and refused 0.6 s later: the page knew only the minimums of the hosts shown, and a new pane's window
    // doesn't exist yet. Now each app's minimum, as its tile said it (`learnMinimum`: Safari's from any of its windows),
    // is kept per app and per version of it, in minimums.json beside routes.json (as the routes are, so it's known from
    // the next launch on), told to the page for every pane (`appMinimums`), and checked before anything is opened.
    // What's kept, the version it holds for and each host's own are the core's (host/minimums.rs, host/model.rs); the
    // versions are read here, once per process (the core never reads one), and the file read and written here.
    private var minimumsURL: URL? { markerURL?.deletingLastPathComponent().appendingPathComponent("minimums.json") }
    private var versions: [pid_t: String] = [:] // (read once per process: a minimum looked up per frame of a drag reads none)
    // Told whenever an app's known minimum changes (the session tells Margin's window's page: `knownAppMinimums`).
    var onAppMinimums: (() -> Void)?
    // The app a host's window belongs to, by its bundle id (every Safari window: Safari's).
    private func appKey(_ target: HostTarget) -> String {
        switch target {
        case .app(let bundle): return bundle
        case .safariWindow: return options.safariBundle
        case .browserWindow: return target.chromium?.bundle ?? ""
        }
    }
    private func version(of pid: pid_t) -> String? {
        if let v = versions[pid] { return v }
        let v = sys.appVersion(pid: pid)
        if let v { versions[pid] = v }
        return v
    }
    // A host's minimum: its own as read, else its app's kept one for its own process's version (nil: none known).
    // `known`: a target's (a window-mode host's is its own business: none).
    private func minimum(_ host: Host, known: Bool = false) -> CGSize? {
        switch core.minimum(host.handle, known: known) {
        case .none: return nil
        case .known(let m): return m
        case .needsVersion(let m):
            // (Its app's kept one, its process's version read now, once: unreadable, the one kept holds.)
            guard let v = version(of: host.pid) else { return m }
            core.setVersion(host.handle, v)
            if case .known(let m) = core.minimum(host.handle, known: known) { return m }
            return nil
        }
    }
    // An app's known minimum with no host of it (nil: none known, or kept for another version of it than the one running).
    private func appMinimum(_ key: String) -> CGSize? {
        guard core.hasMinimum(key) else { return nil }
        return core.knownMinimum(key, version: sys.running(bundleId: key).first.flatMap { version(of: $0.pid) })
    }
    // A target's window's minimum: its own host's as learnt, else its app's known one. Nil: none known (a window-mode
    // host's is its own business).
    func knownMinimum(of target: HostTarget) -> CGSize? {
        if let h = hosts[target.id] { return minimum(h, known: true) }
        return appMinimum(appKey(target))
    }
    // Every app's known minimum, by bundle id (the running version's only).
    var knownAppMinimums: [String: CGSize] {
        var out: [String: CGSize] = [:]
        for key in core.minimumApps() { if let m = appMinimum(key) { out[key] = m } }
        for h in hosts.values where h.mode != .window || h.resizable { if let m = h.minSize { out[appKey(h.target)] = m } }
        return out
    }
    // A host's minimum as just learnt, kept as its app's (and saved) when it's new for that app's version.
    private func rememberMinimum(_ host: Host, _ m: CGSize) {
        let v = version(of: host.pid)
        guard core.rememberMin(host.handle, version: v) else { return }
        saveMinimums()
        Diagnostics.note("host: \(appKey(host.target)) \(v ?? "?"): its windows' minimum \(Int(m.width))×\(Int(m.height)) kept for it (before any of its windows is made, from now on)")
        onAppMinimums?()
    }
    private func loadMinimums() {
        if let minimumsURL { core.loadMinimums(from: minimumsURL) }
    }
    private func saveMinimums() {
        if let minimumsURL { core.saveMinimums(to: minimumsURL) }
    }
    // (`shown` changed outside a whole layout's change: the layout is it alone (main at the page area, never a pane's
    // rect kept on it, which every placing reads: `pageOf`), or what's left. The core's, as it's set: `set_shown`.)
    // The order hosts are looked at in: the focused one, the others visible, the rest.
    private func rank(_ id: HostID) -> Int { core.rank(id) }
    // The one shown before `id` comes in, to be parked as it does: none while both are in the layout (a card or a pane
    // comes in beside main, never in its place).
    private func before(_ id: HostID) -> Host? { host(core.before(id)) }
    // At the end of each operation: the layout as it is (hosts parked or gone out of it, never the one shown), the focus
    // where it was asked (`setLayout`, `focus`: forgotten with one visible host; or on the frontmost one left when the
    // focused one went), said to Margin's window if any of it changed. Nothing with one visible host (nothing changes
    // then). Each step the core's, the one shown set here (Margin's window told as it is).
    private func settleVisible() {
        let was = (core.generation, shown)
        guard let next = core.settleBegin() else { return }
        if let next { shown = host(next)?.id }
        if let f = core.settleFocus() { shown = host(f)?.id }
        if core.generation != was.0 || shown != was.1 || !hostedWindowsSaid.isEmpty || core.layoutCount > 1 { announceHosted() }
    }

    // Its window's minimum read from its tile (a member of the single Space's): a change said once, and told to Margin's
    // window while it's the one shown (the sidebar's edge stops there). One read of the tile's values: never per frame of
    // a drag. True: it changed.
    @discardableResult private func learnMinimum(_ host: Host, tile t: UInt64) -> Bool {
        guard host.mode != .window else { return false }
        // (Rounded up to whole points, its own when it's new; a tile that says none now, its minimum read before: kept (an
        // app's minimum doesn't go), said once. The core's: host/model.rs `learn_min`.)
        switch core.learnMin(host.handle, sys.tileMinSize(t)) {
        case .same: return false
        case .unreadSay:
            Diagnostics.note("host: \(host.id): its tile \(t) says no minimum now (\(host.phase == .parked ? "parked" : "shown")): its minimum as read before kept")
            return false
        case .changed: break
        }
        let m = host.minSize ?? .zero
        Diagnostics.note("host: \(host.id): its window's own minimum \(Int(m.width))×\(Int(m.height)) (its tile's): never sized smaller, the sidebar's edge stops there while it's shown")
        rememberMinimum(host, m)
        // (A split's pane's too: its page's divider stops there, docs/PEEK-SPLIT.md §4.)
        if shown == host.id || mainHost === host || isVisible(host.id) { sayMinimum() }
        return true
    }

    // A window-mode host's window's own minimum (a resizable one's as learnt from a placing, `keep`: kept as its app's;
    // a fixed size's its size): no tile to read it from on macOS 27 (decisions/2026-12-18-route27-panes.md), the
    // core's as a tile's minimum is (its pane cut at it, told to its page). True: it changed.
    private func learnWindowMinimum(_ host: Host, _ m: CGSize, keep: Bool) -> Bool {
        guard host.mode == .window, core.learnMin(host.handle, m) == .changed else { return false }
        let now = host.minSize ?? .zero
        Diagnostics.note("host: \(host.id): its window's own minimum \(Int(now.width))×\(Int(now.height)) (window mode, \(keep ? "learnt from a placing" : "its fixed size")): its pane cut at it")
        if keep { rememberMinimum(host, now) }
        if shown == host.id || mainHost === host || isVisible(host.id) { sayMinimum() }
        return true
    }

    private func held(_ host: Host, _ width: CGFloat) { core.held(host.handle, width) }

    // The one shown's own minimum width, told to Margin's window (nil: none, or nothing shown) whenever the one shown
    // or its minimum changes (the window says it to its page only when it's another: MarginWindowController
    // `setPageMinimum`; a host moved to another Margin window is told there too): its sidebar's edge stops where the
    // page area would be narrower (ui/behaviors/resize.ts), like Split View's divider.
    var onMinimum: ((CGFloat?) -> Void)?
    private func sayMinimum() { onMinimum?(shownMinimumWidth) }
    // (Several visible: main's, the one at the page area; a card's or a pane's minimum never stops the sidebar's edge.)
    var shownMinimumWidth: CGFloat? { core.shownMinWidth }

    // Margin's window is on another display now (its controller's word as it happens: a monitor connected or gone, the
    // lid closed, another resolution): the placement's display taken at once. Its page measured again then places the
    // one shown (`pageRectChanged`).
    func displayChanged(_ display: CGRect, marginWindow window: Int) {
        guard window == marginWindow, display.width >= 1, display.height >= 1, placement.display.size != display.size else { return }
        var p = placement
        p.display = display
        placement = p
    }

    // ---- the loop guard (the hosting core's guard.rs) and the routes (routes.rs) ----

    // A reaction about to be applied for `host` (`key`: what it is): true, go. Stopped: the host moved to a safer route
    // (said), false. Held (too many reactions across every host this second): false, nothing more this time.
    private func guarded(_ host: Host, _ key: String) -> Bool {
        guard !planned, options.loopGuard else { return true }
        switch core.react(now: sys.now(), host: host.id.raw, key: key) {
        case .go: return true
        case .hold(let until):
            Diagnostics.note("host: \(host.id): \(key) held: too many reactions this second across every host (\(Int(max(0, until - sys.now()) * 1000)) ms more)")
            return false
        case .stop(_, let k, let count):
            stepDown(host, why: "\(k) \(count) times within \(Int(core.constant("guardWithin") ?? 5)) s")
            return false
        }
    }

    // The routes this host could take now (full screen only for a window that can).
    private func availableRoutes(_ host: Host) -> [HostRoute] {
        if case .app = host.target, observer.model.apps[host.pid]?.windows[host.window]?.ax?.canFullScreen == false { return [.window] }
        if case .app = host.target { return [.members, .window] }
        return [.members] // (Safari's window is Margin's own: always full screen)
    }

    private func routeOf(_ host: Host) -> HostRoute { host.mode == .window ? .window : .members }

    // Its app's identity for the routes: bundle id and version (a new version tries the better route again).
    private func identity(_ host: Host) -> (bundle: String, version: String) {
        (host.bundleId ?? host.id.main.raw, sys.appVersion(pid: host.pid) ?? "?") // (a card's or pane's: its profile's main window's)
    }

    // The route a host opens on, the routes held (an app that fought its tile in an earlier run of this version: a
    // member from the start).
    private func applyHeldRoute(_ host: Host) {
        let (bundle, version) = identity(host)
        let (route, why) = core.route(bundle: bundle, version: version, available: availableRoutes(host))
        guard let route, route != .tiles, why != nil else { return }
        host.noTiles = true
        Diagnostics.note("host: \(host.id): held at \(route.text) for this version of its app (\(why ?? "")): no tile for it")
    }

    // The loop guard stopped `host`: moved one rung down (tiles → members → window mode), remembered for this version of
    // its app (tried again after an update), said in the log and in the sidebar (`onRoute`).
    private func stepDown(_ host: Host, why: String) {
        let from = routeOf(host)
        let (bundle, version) = identity(host)
        let next = core.stepDown(now: sys.now(), bundle: bundle, version: version, from: from, available: availableRoutes(host), why: why)
        core.cleared(host: host.id.raw)
        movedDown(host, from: from, to: next, why: why, version: version)
    }

    // A step down made (here, or by the core's loop at a stop: `admitted`): saved, said, and the host moved.
    private func movedDown(_ host: Host, from: HostRoute, to next: HostRoute?, why: String, version: String) {
        if let routesURL { core.saveRoutes(to: routesURL) }
        guard let next else {
            Diagnostics.warn("host: \(host.id): \(why), on \(from.text), nothing safer below: left as it is")
            return
        }
        Diagnostics.warn("host: \(host.id): \(why): moved from \(from.text) to \(next.text) for this version of its app (\(version)), tried again after an update")
        onRoute?(host.id, next.text)
        // (Margin's own operation from here: what it changes is its plan, not a reaction.)
        Task { await serial(planned: true) { await self.move(host, to: next) } }
    }

    private func move(_ host: Host, to route: HostRoute) async {
        guard hosts[host.id] === host else { return }
        switch route {
        case .tiles: return
        case .members:
            host.noTiles = true
        case .window:
            core.movedToWindow(host.handle)
            if shown == host.id, host.phase == .shown {
                _ = await fallBack(host, isNew: false, retrying: true, .place, "the loop guard moved it to window mode", previous: nil)
            } else {
                host.mode = .window
                host.placedPage = nil
            }
        }
        saveMarker()
    }

    // ---- the sidebar's edge dragged: the one shown follows live ----

    // A drag of the sidebar's edge began (true) or is over (false). True back: the one shown follows it live (a member of
    // the single Space's group by its divider, or a window-mode window by Accessibility); false: it doesn't (the session
    // holds the page area's changes until the drag is over, as before).
    @discardableResult func dragging(_ on: Bool) -> Bool {
        if on {
            // (Several visible, docs/PEEK-SPLIT.md §1: every visible member or window-mode window follows, each its own rect.
            // The core's: none under way, not quitting, the one shown shown, and it or another visible one follows.)
            guard core.liveStart(now: sys.now(), quitting: quitting) != nil, let host = shown.flatMap({ hosts[$0] }) else { return false }
            liveGesture &+= 1
            splitRelease = nil
            let panes = visibleHosts
            splitFollows = panes.count > 1 && panes.allSatisfy { $0.direct?.split != nil && $0.role != .card }
            liveStats = LiveStats(since: sys.now(), grouped: host.direct != nil)
            liveMovedAt = sys.now()
            liveRects = [:]
            Diagnostics.note("host: live resize: began, \(host.id) at \(Int(sys.bounds(window: host.window)?.width ?? 0)) pt: " + (liveStats.grouped ? "following the shared Space's divider" : "no tile follows, Margin's Space not told"))
            return true
        }
        guard core.liveEnd() else { return false }
        let panes = visibleHosts
        splitFollows = false
        if panes.count > 1, panes.contains(where: { $0.direct?.split != nil }), !panes.contains(where: { $0.role == .card }) {
            splitRelease = (Set(panes.map(\.window)), sys.now())
        }
        liveRects = [:]
        Diagnostics.note("host: live resize: in \(ms(since: liveStats.since)) ms: \(liveStats.line) (wait \(Int(options.liveWait * 1000)) ms)" + (liveStats.grouped ? "; shared Space divider" : "; nothing resized, its Space never told"))
        lastLive = liveStats
        liveMovedAt = sys.now()
        return true
    }

    // The one shown is a member of the single Space: it fills the page area as it follows a drag (a window-mode one may
    // be smaller, centred).
    var shownFillsPage: Bool { shown.flatMap { hosts[$0] }.map { $0.direct != nil } ?? false }
    // Whether the one shown can be placed past the display's edge: a member can, its group laid out by the core's
    // host/layout.rs `group`: past the right edge with a negative right reservation, past the left with the gap after
    // Margin's base tile (never a left reservation, which moves Margin's own tile): a theme's Library slides the page
    // there, its width kept, as Arc's, on either side (Tirth, 2026-12-18). A window-mode one can't (its own Space's
    // reservation is never negative): made room for.
    var shownPassesEdge: Bool { shownFillsPage }

    // The page area during a drag (each of the page's layouts): the one shown follows, at most one change a display frame
    // and one in flight; the newest wins. Not Margin's desired page area yet: that's the drag's end (`pageRectChanged`).
    func follow(_ p: HostPlacement) { follow(p, rects: [:]) }
    // `rects`: the other visible hosts' rects in this frame of the drag (a card's, a pane's: the page's measure); one
    // not given keeps its own. The newest frame wins for every host at once.
    func follow(_ p: HostPlacement, rects: [HostID: CGRect]) {
        // (The newest frame, the drag's page area: the core's.)
        let now = sys.now()
        guard core.liveFollow(now: now, p) else { return }
        liveStats.asked += 1
        liveMovedAt = now
        if let last = liveStats.lastAsk { liveStats.gaps.append(now - last) }
        liveStats.lastAsk = now
        if !rects.isEmpty, rects != liveRects {
            liveRects = rects
        }
        if livePump == nil { livePump = Task { await self.pumpLive() } }
    }
    private var liveRects: [HostID: CGRect] = [:]

    // All tiled panes of one tick, at one set of measurements. Do not run an
    // accessibility request or let a second pointer event in between the writes.
    private func sendPanes(_ panes: [Host], _ p: HostPlacement, beforeTransfer: () -> Void) -> [(Host, CGRect)]? {
        guard let group = groups[marginSpace], group.shell == marginWindow else { return nil }
        var targets: [(tile: UInt64, window: Int, placement: HostPlacement, split: CGRect)] = []
        for h in panes {
            guard let d = h.direct, d.space == group.space, d.shell == group.shell, d.document == h.window,
                  d.base == group.base, let split = splitPage(h, p.page, live: true) else { return nil }
            var next = p
            next.page = liveRects[h.id] ?? h.rect ?? p.page
            targets.append((d.tile, h.window, fitted(h, next), split))
        }
        guard let moved = group.fitPanes(targets, beforeTransfer: beforeTransfer) else { return nil }
        return zip(panes, targets).compactMap { h, target in
            h.direct?.layout = target.placement
            h.direct?.split = target.split
            return moved.contains(target.tile) ? (h, target.placement.page) : nil
        }
    }

    // Resolve the entire batch before the first suspension. The next pointer event
    // may change both the split rects and the core's page used for minimum-size cuts.
    private struct LiveWindow {
        let host: Host
        let number: Int
        let before: CGRect?
        let want: CGRect
        let size: Bool
    }

    private func liveWindow(_ h: Host, _ p: HostPlacement, rects: [HostID: CGRect]) -> LiveWindow? {
        guard h.direct == nil, h.mode == .window, !h.gone,
              case .frame(let page, let centred) = versioned({ core.liveSend(h.handle, p, given: rects[h.id], home: nil) }) else { return nil }
        let number = h.window
        let before = sys.bounds(window: number)
        let area = outerFrame(h, page, top: p.area.minY)
        let want = centred ? HostLayout.inside(area, before?.size ?? area.size) : area
        guard before != want else { return nil }
        return LiveWindow(host: h, number: number, before: before, want: want, size: h.resizable)
    }

    // Only the setter for this window is outstanding. The core can still schedule
    // the others while this app is busy, keeping the newest request for this one.
    private func writeLive(_ write: LiveWindow, gesture: UInt64) {
        let h = write.host, key = h.handle
        guard liveWrites[key] == nil else { return }
        core.liveWriting(key, true)
        liveWrites[key] = Task { [self] in
            defer {
                liveWrites[key] = nil
                core.liveWriting(key, false)
            }
            @MainActor func current() -> Bool {
                liveOn && gesture == liveGesture && !quitting && !busy && hosts[h.id] === h &&
                    h.window == write.number && !h.gone && h.phase == .shown && h.mode == .window &&
                    h.direct == nil && !asking(h)
            }
            guard current(), sys.windowOwner(write.number) == h.pid else { return }
            // A window that originally fit exactly may never have needed an AX
            // write. Preserve its original frame before the first live change.
            if !h.frameChanged {
                guard let original = h.original ?? write.before else { return }
                h.original = original
                h.frameChanged = true
                saveMarker()
            }
            let at = sys.now()
            let sent = await sys.setLiveFrame(pid: h.pid, window: write.number, write.want, size: write.size, from: write.before)
            // Never apply a late completion to a replacement or a new gesture.
            guard current() else { return }
            if sent {
                core.liveSent(key, at: at, want: write.want)
                liveStats.sent(h.id)
            } else {
                liveStats.missed(h.id)
                // AX may move the window and then refuse its size. No flight
                // will report this partial change if the pointer stops here.
                // A transfer already takes a joint reading before its reveal.
                if freezeHolds == 0, let number = shownWindow { liveFrameLanded?(number) }
            }
        }
    }

    private func sendTile(_ h: Host, _ p: HostPlacement, rects: [HostID: CGRect]) -> CGRect? {
        var next = p
        next.page = rects[h.id] ?? h.rect ?? p.page
        let fit = fitted(h, next)
        let split = (rects[h.id] ?? h.rect) == nil ? nil : p.page
        return layoutDirect(h, fit, tracking: true, split: split) ? fit.page : nil
    }

    // The drag's frames to every visible host that follows (a tile, a window-mode window): each its own rect, at most one
    // change a display frame and one in flight per host, the newest frame winning. Per host, never in lockstep: a host
    // whose last rect has landed gets the newest frame at once, whatever another one is still doing (2026-11-21, a
    // divider between two Safari panes: 255 frames followed, median 26 ms, p95 49 ms, every frame waiting for the slower
    // of the two before either got the next; one window alone: 4-5 ms). Hosts free in the same tick are sent in the
    // same tick, tiles first (nothing awaited between them), a window-mode window's frame after.
    private func pumpLive() async {
        defer { livePump = nil }
        // (Each host's flight, when it was last sent, the frame and who's owed it: the core's, for this run.)
        var run: UInt64?
        while liveOn {
            if run != liveGesture {
                // A new press may arrive while the old pump is yielding to AppKit.
                // Drain old setters before resetting its flight records. Keep pending input.
                for write in liveWrites.values { await write.value }
                guard liveOn else { break }
                run = liveGesture
                core.livePumpBegin()
            }
            let now = sys.now()
            // (Landed (its window's bounds read, near its rect), or given up on after `liveWait`: free for the next frame;
            // the newest frame owed to every follower; held while an operation runs, Margin quits, or the one shown left
            // its tile in this drag or isn't shown; then the followers free for it, tiles first.)
            var missedGroup: UInt32?
            var settled: UInt32?
            var windowSettled = false
            let t = core.liveTick(now: now, timing: MarginLiveTiming(frame: options.liveFrame, wait: options.liveWait, tolerance: options.tolerance),
                                  busy: busy, quitting: quitting, bounds: { sys.bounds(window: $0) }) { h, took in
                guard let follower = byHandle[h] else { return }
                let id = follower.id
                if follower.direct == nil { windowSettled = true }
                if let took {
                    liveStats.landed(id, took)
                    settled = h
                } else {
                    liveStats.missed(id)
                    if byHandle[h]?.direct != nil { missedGroup = h }
                }
            }
            guard t.go else {
                if t.held { liveStats.held += 1 }
                if t.stop { break }
                await sys.sleep(options.liveFrame)
                continue
            }
            // Layout messages refresh the hole during motion. If the pointer
            // stops, the last window frame can arrive after the last message.
            if windowSettled, let host = byHandle[t.shown] {
                if host.mode == .window, hostedWindowsSaid.isEmpty { tellHosted(host.window) }
                liveFrameLanded?(host.window)
            } else if settled != nil, t.owedEmpty, t.sends.isEmpty, let host = byHandle[t.shown],
                      host.direct != nil {
                liveFrameLanded?(host.window)
            }
            // A newer request gets full placement below. With a stationary
            // pointer there may be no next request until mouse-up.
            if missedGroup == t.shown, t.owedEmpty, !t.sends.contains(t.shown),
               let host = byHandle[t.shown], let d = host.direct, let p = d.layout,
               let group = groups[d.space], d.space == marginSpace,
               d.shell == marginWindow, d.document == host.window, !host.gone,
               group.members[d.tile]?.window == d.document, !asking(host), !sys.screenAway(),
               sys.currentSpace(onDisplayOf: d.space) == d.space {
                group.repairEdge(d.tile, placement: p, split: d.split)
            }
            var presentedTransfer = false
            if !t.sends.isEmpty, let host = byHandle[t.shown] {
                let sends = t.sends.compactMap { byHandle[$0] }.filter { !$0.gone && !asking($0) }
                var tiles = sends.filter { $0.direct != nil }
                let split = tiles.contains { $0.direct?.split != nil }
                if split, let adjacent = groups[marginSpace]?.adjacent {
                    // Sweep back through the row from the last tile. Jumping from
                    // the rightmost pane to the leftmost grows the intervening
                    // window by the full row width for every gap in the group.
                    if splitFollows {
                        tiles.sort { a, b in
                            let x = liveRects[a.id] ?? a.rect ?? t.frame.page
                            let y = liveRects[b.id] ?? b.rect ?? t.frame.page
                            return (x.minY, x.minX) < (y.minY, y.minX)
                        }
                    }
                    if let first = tiles.firstIndex(where: { $0.direct?.tile == adjacent }), first > 0 {
                        if splitFollows && first == tiles.count - 1 { tiles.reverse() }
                        else { tiles.insert(tiles.remove(at: first), at: 0) }
                    }
                }
                let rects = liveRects, gesture = liveGesture
                let windows = sends.compactMap { liveWindow($0, t.frame, rects: rects) }
                var sentNow: [Host] = []
                // A transferred tile momentarily inherits its predecessor's size.
                // Hold this step only, through the update of the matching openings.
                var tickFrozen = false
                var beforeFreeze = sys.now(), writeStart = beforeFreeze
                func beforeTransfer() {
                    beforeFreeze = sys.now()
                    tickFrozen = holdFreeze()
                    writeStart = sys.now()
                }
                defer { releaseFreeze(tickFrozen) }
                var tilesSent: [(Host, CGRect)] = []
                // (Revealed once every tile sent is at its rect, `liveLandWait` at most: the window server lays a tile out
                // a moment after its writes, each step of it shown if revealed at once.)
                // (Read again a window-server frame after: a tile can be laid out again after it first reads at its rect (a
                // row's divider dragged, the real Mac 2026-12-19 21:28: a pane blank at each drag's start, revealed between).
                // Only at a drag's start, its first two ticks: never seen after (the real Mac, 2026-12-20: nine drags, not
                // one tile laid out again after it landed), and ~9 ms a tick saved, the panes following the pointer closer.)
                func revealTiles() async {
                    guard tickFrozen else { return }
                    let waitStart = sys.now()
                    let until = waitStart + options.liveLandWait
                    func landed() -> Bool {
                        if !liveOn || gesture != liveGesture || quitting { return true }
                        return tilesSent.allSatisfy { h, want in self.sys.bounds(window: h.window).map { HostLayout.near($0, want, within: self.options.tolerance) } == true }
                    }
                    var there = await wait(options.liveLandWait, every: options.liveLandEvery) { landed() }
                    if there, !tilesSent.isEmpty, liveStats.reveals < 2, liveOn, gesture == liveGesture {
                        await sys.sleep(options.liveLandSettle)
                        if !landed() {
                            liveStats.strayed += 1
                            there = await wait(max(0, until - sys.now()), every: options.liveLandEvery) { landed() }
                        }
                    }
                    guard liveOn, gesture == liveGesture, !quitting else { return }
                    liveStats.reveals += 1
                    if !there { liveStats.revealedOff += 1 }
                    // (Margin's holes placed again where the tiles landed, still frozen: revealed with them, never a
                    // tick's holes ahead of their windows.)
                    sayHostedWindows(live: t.frame, rects: rects)
                    liveFrameLanded?(host.window)
                    let beforeReveal = sys.now()
                    releaseFreeze(tickFrozen)
                    tickFrozen = false
                    presentedTransfer = true
                    liveStats.writes.append(waitStart - writeStart)
                    liveStats.waits.append(beforeReveal - waitStart)
                    liveStats.covers.append((writeStart - beforeFreeze) + (sys.now() - beforeReveal))
                }
                if split && tiles.allSatisfy({ $0.direct?.split != nil }) {
                    // A failed group check is not permission to retry its members
                    // separately. Reconcile on the next frame or final placement.
                    guard let sent = sendPanes(tiles, t.frame, beforeTransfer: beforeTransfer) else {
                        for h in tiles { liveStats.missed(h.id) }
                        liveFrameLanded?(host.window)
                        continue
                    }
                    tilesSent = sent
                    for (h, want) in sent {
                        core.liveSent(h.handle, at: writeStart, want: want)
                        liveStats.sent(h.id)
                        sentNow.append(h)
                    }
                } else {
                    if split { beforeTransfer() }
                    for h in tiles {
                        let at = sys.now()
                        guard let want = sendTile(h, t.frame, rects: rects) else { continue }
                        core.liveSent(h.handle, at: at, want: want)
                        liveStats.sent(h.id)
                        sentNow.append(h)
                        tilesSent.append((h, want))
                    }
                }
                if !tickFrozen { sayHostedWindows(live: t.frame, rects: rects) }
                await revealTiles()
                guard liveOn, gesture == liveGesture, !busy, !quitting else { continue }
                for write in windows {
                    writeLive(write, gesture: gesture)
                    sentNow.append(write.host)
                }
                if !sentNow.isEmpty {
                    liveStats.ticks += 1
                    if sentNow.count > 1 { liveStats.together += 1 }
                    if t.owedEmpty { liveStats.frames += 1 }
                }
            }
            if core.liveDone() { break }
            // The next transition can otherwise hold the preceding frame
            // again before the display presents the one just released.
            if presentedTransfer, let presentLiveFrame {
                await presentLiveFrame()
            } else { await sys.sleep(options.tileEvery) }
        }
    }

    // ---- parking ----

    // The one shown parked with nothing in its place (Margin's window leaving full screen, its window strayed): a
    // member as it is, a window its frame given back first; failing that, out of full screen wherever it is, then
    // parked. Margin's old Space, left with no window of Margin's, destroyed (Mission Control would list it).
    // Several visible (docs/PEEK-SPLIT.md §1): every one of them parked so, the one shown last; `only`: that one alone (its
    // window strayed), the focus then on the frontmost one left.
    private func parkShownNow(why: String, only: Host? = nil) async {
        for h in visibleHosts.reversed() where h.id != shown && (only == nil || h === only) {
            let t0 = sys.now()
            if await !retire(h) {
                Diagnostics.note("host: \(h.id) remains visible after a refused hide (\(why))")
                continue
            }
            core.setLayout(h.id, nil)
            saveMarker()
            Diagnostics.note("host: \(h.id) parked (\(why)) in \(ms(since: t0)) ms")
            emit(.unshown(h.id))
        }
        if let only, only.id != shown { return }
        let rest = only == nil ? [] : visibleHosts.filter { $0.id != shown }
        defer { if let next = rest.last(where: { $0.phase == .shown }), shown == nil { shown = next.id } }
        guard let id = shown, let host = hosts[id] else { return }
        let t0 = sys.now()
        if await !retire(host) {
            Diagnostics.note("host: \(host.id) remains visible after a refused hide (\(why))")
            return
        }
        shown = nil
        saveMarker()
        Diagnostics.note("host: \(id) parked, nothing shown (\(why)) in \(ms(since: t0)) ms")
        emit(.unshown(id))
    }

    // A hosted window its app closed (the person's ⌘W, its close button, its app's own close) that the window server still
    // lists: Accessibility said its element was destroyed, and it's in no Space or off screen (an NSWindow its app keeps
    // after its close stays listed at its last frame, off screen: Chameleon's windowless close, 2026-11-17 19:04, was
    // taken for a stray, brought back, placed again, refused, and reopened: a window the person closed came back). A
    // window on screen isn't taken for closed whatever was said (one Accessibility lists again is taken off by the
    // observer).
    // A window's place by its Spaces as read, for the core's decisions (host/model/watch.rs `Place`): unread, in no
    // Space, in Margin's Space alone, elsewhere.
    private func place(_ spaces: [UInt64]?) -> HostCore.Place {
        guard let spaces else { return .unread }
        return spaces.isEmpty ? .nowhere : spaces == [marginSpace] ? .inPage : .elsewhere
    }

    private func closedByItsApp(_ host: Host) -> Bool {
        guard observer.model.apps[host.pid]?.closed.contains(host.window) == true else { return false }
        if (sys.spaces(window: host.window) ?? []).isEmpty { return true }
        // (Or off screen by its own read: a closed window-mode window stays listed in Margin's Space, off screen.)
        return sys.windowOnScreen(host.window).map { !$0.onScreen } ?? false
    }

    // The poll found a host where it mustn't be. The one shown, outside Margin's Space: with Margin's window out of its
    // Space too (macOS took it out of full screen), parked with nothing in its place. With Margin's window still there
    // (seen 2026-11-17, 0.4-0.7 s after the first show of a Safari window made ready at launch: "parked, nothing shown",
    // the launcher again, a second click needed), something else moved the hosted window (its app finishing its own
    // full-screen change late, macOS on its first activation): placed again by its process's assignment and kept shown
    // (`putBack`), what the poll saw said in the log. (A parked one in a user Space: left as it is.)
    private func strayed(_ id: HostID, marginHere: Bool) async {
        // (Closed meanwhile, its close told after the poll's read: the poll's gone path and the reconciler's grace, never
        // brought back: a closed window put back in Margin's Space was placed again, refused, and reopened, 19:04.)
        guard let host = hosts[id], !closedByItsApp(host) else { return }
        if isVisible(id) {
            let spaces = sys.spaces(window: host.window)
            // (Mid-drag: not followed again until it's over, whatever comes of it; never twice in one drag.)
            if liveOn, spaces != [marginSpace] { core.liveHold() }
            let seen = "its window in \(spaces.map { $0.isEmpty ? "no user Space" : $0.map { "\($0) (type \(sys.spaceType($0).map(String.init) ?? "?"))" }.joined(separator: ", ") } ?? "Spaces that don't read"), Margin's Space \(marginSpace), Margin's window \(marginHere ? "in it" : "out of it")"
                + ", its bounds \(sys.bounds(window: host.window).map(r) ?? "unread")" + (host.askedFullScreenAt.map { ", \(ms(since: $0)) ms after it was last asked into full screen" } ?? "")
            // (Read again now, after whatever ran since the poll's read: both where they should be, nothing to do. An
            // operation in between put it right, or the poll's one read of it in no Space was the bridge's move landing.)
            // (The core's, with its returns' budget: past it parked alone. Bringing it back is the guard's "put back", a
            // reaction it counts.)
            let marginNow = marginWindow == 0 || sys.spaces(window: marginWindow).map { $0.contains(marginSpace) } ?? true
            if marginNow, let native = guestSpace(host, spaces) {
                host.guestFullScreen = native
                return
            }
            switch core.stray(host.handle, now: sys.now(), place: place(spaces), marginHere: marginHere, marginNow: marginNow) {
            case .nothing: return
            case .park:
                Diagnostics.note("host: \(id): shown, found where it mustn't be (\(seen))")
                return await parkShownNow(why: "its window left Margin's Space, or Margin's window did")
            case .parkOnly(let count):
                Diagnostics.note("host: \(id): shown, out of Margin's Space again (\(seen)), \(count) times in \(Int(options.returnsWithin)) s: parked")
                return await parkShownNow(why: "its window keeps leaving Margin's Space", only: host)
            case .putBack:
                guard guarded(host, "put back") else { return }
                if await placeProcess(host) { _ = await placeWindow(host) }
                else { await parkShownNow(why: "its window could not follow Margin", only: host) }
            }
        }
    }

    // The poll's on-screen look found the one shown, or Margin's own window, missing from the window server's on-screen
    // list though Margin's Space reads as the current one (`lookOnScreen`). Read again now (the list, and the hosted
    // window's own read); still missing: what the window server says is logged (each display's current Space, both
    // windows' Spaces, the hosted window's own flag and alpha), then:
    // - Margin's own window on screen, Margin's Space the current one and the hosted window in it alone: it's in the
    //   Space that's showing, so neither a Space made current nor a move can bring it (2026-11-17 14:05: the Phone's
    //   window-mode window, ordered out by its app, and Margin made its own, current Space current again and moved the
    //   window into the Space it was in, three times in 2 s). Nothing is moved and no Space changed: its app brought
    //   forward (its own order), then placed again. Once per show.
    // - otherwise (Margin's own window off screen too, or the display on another Space, or the window out of Margin's
    //   Space): Margin's Space made current again only if it isn't (or Margin's window isn't on screen: the display shows
    //   a Space that's gone though it reads Margin's); a window is never moved between Spaces. Not on screen by that: a
    //   member of the single Space placed again. `returnsMax` times in `returnsWithin` at most, then left as it is, said
    //   once.
    private func backOnScreen(_ id: HostID) async {
        guard let host = hosts[id], isVisible(id), let look = screenLook(sys.onScreenWindows(), of: host),
              HostCore.stillOff(margin: look.margin, host: look.host, own: nil) else { return }
        let own = sys.windowOnScreen(host.window)
        guard HostCore.stillOff(margin: look.margin, host: look.host, own: own.map { $0.onScreen && $0.alpha > 0 }) else { return }
        let spaces = sys.spaces(window: host.window)
        let current = sys.currentSpace(onDisplayOf: marginSpace)
        let seen = "Margin's window \(look.margin ? "on" : "off") screen, its window \(host.window) \(look.host ? "on" : "off") screen and in \(spaces.map { "\($0)" } ?? "Spaces that don't read")"
            + (own.map { ", by its own read \($0.onScreen ? "on" : "off") screen at alpha \(String(format: "%.2f", $0.alpha))" } ?? "")
            + ", Margin's Space \(marginSpace), its window in \(sys.spaces(window: marginWindow).map { "\($0)" } ?? "Spaces that don't read")"
            + ", the displays' current Spaces \(sys.currentSpaces().map { $0.joined(separator: ", ") } ?? "unread")"
            + (host.askedFullScreenAt.map { ", \(ms(since: $0)) ms after it was last asked into full screen" } ?? "")
        // (The core's: in place or elsewhere, its own budget (a split's other panes' tries never use it up,
        // docs/PEEK-SPLIT.md §4; in place once a show), what's made current and moved; each action counted toward the
        // loop guard's per-second hold.)
        let makeCurrent: Bool, moveIn: Bool
        switch core.offScreen(host.handle, now: sys.now(), marginOn: look.margin, hostOn: look.host, currentIsMargin: current == marginSpace, place: place(spaces), guarded: options.loopGuard) {
        case .held(let until): return Diagnostics.note("host: \(id): brought back on screen held: too many reactions this second across every host (\(Int(max(0, until - sys.now()) * 1000)) ms more)")
        case .inPlaceSpent(let say):
            if say { Diagnostics.note("host: \(id): shown, still not on screen in Margin's Space (\(seen)): left as it is until it's shown again") }
            return
        case .giveUp(let say, let count):
            if say { Diagnostics.warn("host: \(id): shown, not on screen (\(seen)), \(count) times in \(Int(options.returnsWithin)) s: left as it is") }
            return
        case .act(let made, let moved): makeCurrent = made; moveIn = moved
        case .inPlace:
            // (Its app's own first, the reconciler's rungs not tried yet this show: an app that ordered its window out
            // orders it in again at its activation or its reopen (ordersOut after: placing it again only took it out of
            // full screen and back, again and again). Then placed again: macOS's own change that left it undrawn.)
            Diagnostics.note("host: \(id): shown, not on screen though it's in Margin's Space, the current one (\(seen)): no Space made current, nothing moved; its app brought forward first, placed again if that doesn't bring it")
            for rung in HostForward.allCases where core.tried(now: sys.now(), host: host.id.raw, key: HostCorrection.bringForward(rung).key) == 0 {
                core.record(now: sys.now(), host: host.id.raw, key: HostCorrection.bringForward(rung).key)
                await bringForward(host, rung)
                if sys.windowOnScreen(host.window).map({ $0.onScreen && $0.alpha > 0 }) == true { hostedSaid = nil; return announceHosted() }
            }
            if await place(host) { hostedSaid = nil; announceHosted() }
            return
        }
        let t0 = sys.now()
        Diagnostics.note("host: \(id): shown, not on screen (\(seen))\(makeCurrent ? ": Margin's Space made current again" : "")\(moveIn ? " (its window not in Margin's Space: never moved between Spaces)" : "")")
        if makeCurrent { _ = sys.setCurrentSpace(marginSpace) }
        let back = await wait(options.memberWait, every: options.memberEvery) { self.screenLook(self.sys.onScreenWindows(), of: host).map { $0.margin && $0.host } ?? true }
        if back {
            Diagnostics.note("host: \(id) on screen again in \(ms(since: t0)) ms, still shown")
            hostedSaid = nil
            return announceHosted()
        }
        guard host.direct != nil else { return Diagnostics.note("host: \(id): still not on screen after that") }
        Diagnostics.note("host: \(id): still not on screen after that: placed again")
        if await place(host) { hostedSaid = nil; announceHosted() }
    }

    // The one shown before, out of Margin's Space: its process parked.
    private func retire(_ host: Host) async -> Bool {
        await parkProcess(host)
    }

    // A step of a placing failed: its window closed by the person mid-way? The core's rule (host/model/watch.rs
    // `gone_while_placed`): shown this show and placed again, its window not there now, its app running: their close, as
    // a shown one's (Tirth, 2026-11-17: a window the person closes closes its item, never reopened): marked gone and the
    // one shown again (its phase shown), the reconciler's grace for another main window of its app's, then its item
    // closed. Never fallen back to window mode, parked or unshown: nothing of it is backed out here (its window's gone),
    // and it's in `shown` again if its placing took it out (the page area keeps its item until the reconciler closes it).
    private func closedWhilePlaced(_ host: Host, _ step: HostStep, _ reason: String) -> Bool {
        let read: HostCore.PollRead = closedByItsApp(host) ? .closed : sys.bounds(window: host.window) == nil ? .unread : .read
        guard core.goneWhilePlaced(host.handle, now: sys.now(), read: read, runs: sys.processRuns(pid: host.pid)) else { return false }
        if shown == nil, !isVisible(host.id) { shown = host.id }
        saveMarker()
        Diagnostics.note("host: \(host.id): \(step.rawValue) failed (\(reason)) and its window \(host.window) is gone, its app running: closed by the person while it was placed again → its item closed unless another main window of its app's comes within \(Int(host.replacementGrace * 1000)) ms")
        return true
    }

    // A step failed while showing `host`: it leaves full screen (its Space goes with it), an emptied Space of its is
    // destroyed; a new one is closed again, one shown before is parked again. `previous`: the one shown before, already
    // parked by this show: shown again.
    // The one shown before can be shown again now: parked, nothing shown, still hosted.
    private func previousReady(_ previous: Host) -> Bool { previous.phase == .parked && shown == nil && hosts[previous.id] != nil }
    private func giveUp(_ host: Host, isNew: Bool, _ step: HostStep, _ reason: String, previous: Host?) async -> HostResult {
        if closedWhilePlaced(host, step, reason) { return .failed(step, "its window closed while it was placed again") }
        let away = awayFromMargin(host)
        let result = fail(host.id, step, reason)
        await backOut(host)
        if isNew { await closeNow(host.id, why: "its open failed") } else { await park(host) }
        await backToMargin(host, why: "its show failed", away: away)
        if !desktopInterrupted(host), let previous, previousReady(previous) {
            Diagnostics.note("host: \(previous.id) shown again after \(host.id)'s show failed")
            _ = await bringIn(previous, isNew: false, retrying: true)
        }
        return result
    }

    // A failed open or show never leaves the person outside Margin: another Space current (its app's own full-screen
    // one, or the Desktop it left for), or its app in front. Margin's Space shown again and its window brought in front
    // (the preview card's Safari window in a Space of its own: the screen left on Safari's or the Desktop, the real Mac
    // 2026-12-18 23:43:33 and 2026-12-19 00:00:22; Tirth: "it opened safari outside").
    // Read before its window is closed (its own Space goes with it): the person taken away from Margin by this open,
    // the failed app's own full-screen Space or a Desktop current, or the failed app in front over Margin's. Never so
    // for another app's Space the person went to meanwhile.
    private func awayFromMargin(_ host: Host) -> Bool {
        guard marginWindow != 0, marginSpace != 0, let now = sys.currentSpace(onDisplayOf: marginSpace) else { return false }
        if now == marginSpace { return (sys.frontProcess() ?? sys.frontApp()) == host.pid }
        return sys.fullScreenSpaceOwners()?[now] == host.pid || sys.spaceType(now) == ManagedSpace.desktopType
    }
    private func backToMargin(_ host: Host, why: String, away: Bool) async {
        guard away, marginWindow != 0, marginSpace != 0, !quitting, openWanted?() != false, !desktopInterrupted(host) else { return }
        if let page = desktopPage, page.shell == marginWindow, page.space == marginSpace {
            // A rejected newcomer cannot select the empty base behind the surviving panes.
            guard sys.currentSpace(onDisplayOf: page.space) == page.space,
                  let member = page.members.first(where: { $0.id == shown }) ?? page.members.first,
                  let survivor = hosts[member.id], desktopOfPage(survivor) == page.desktop,
                  sys.spaces(window: member.document) == [page.desktop], ownsWindow(survivor) else { return }
            _ = await front(survivor)
            return
        }
        let now = sys.currentSpace(onDisplayOf: marginSpace)
        let front = sys.frontProcess() ?? sys.frontApp()
        var shown = now == marginSpace
        if let now, now != marginSpace {
            let desktop = sys.spaceType(now) == ManagedSpace.desktopType
            let sent = desktop ? sys.setCurrentSpace(marginSpace, from: now, launchDesktop: now)
                               : sys.makeCurrent(marginSpace, hiding: now) || sys.setCurrentSpace(marginSpace, from: now, launchDesktop: nil)
            shown = sent ? await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == self.marginSpace } : false
        }
        let fronted = makeMarginFront(window: marginWindow)
        Diagnostics.note("host: \(host.id): \(why) away from Margin's Space (\(now.map(String.init) ?? "none") current, front pid \(front.map(String.init) ?? "none")): Margin's Space \(shown ? "shown" : "not shown") again, its window \(fronted ? "in front" : "not in front")")
    }

    // Out of full screen, wherever it is (on the current Space by Accessibility, or anywhere through its copy).
    private func backOut(_ host: Host) async {
        let copy = viaCopy(host)
        host.toolbars = [] // (out of full screen: its toolbar window, if it stays, a strip)
        if copy ? await copyFullScreen(host) == true : await isFullScreen(host) == true {
            // (Through the copy: only one really full screen (`copyFullScreen`): one whose Space went is a normal window now.)
            _ = await setFullScreen(host, false)
            _ = await wait(options.exitWait) {
                let full = copy ? await self.copyFullScreen(host) : await self.isFullScreen(host)
                return full == false
            }
        }
        host.placedPage = nil
        if isShown(host) { shown = nil }
        saveMarker()
    }

    // Out of sight: its process parked.
    private func park(_ host: Host) async {
        _ = await parkProcess(host, emitting: false)
    }

    // ---- closing ----

    // Given back: out of full screen (a member on the current Space by Accessibility, under the freeze: it's seen; a
    // Safari window parked first and out through its copy, unseen), a window-mode one its frame as it was, the windows
    // of the person's apps and window-mode ones back in their Space, then an app Margin started quit (after its frame
    // is back, so it saves that one; its window closed first when that's harmless: `closeFirst`); an app the person
    // opened is never quit. Not waiting for its exit (`.watched`: a row closed; `.atQuit`: Margin quits, every host at
    // once): the app is asked to quit once, its window on its Desktop (the person's there if the app doesn't quit); at Margin's quit what isn't done is kept for the marker (`leftWindows`).
    // `.waited` (a failed open): its exit waited for. Each step's time is in the log line.
    enum CloseExit { case waited, watched, atQuit }
    // `quiet`: not said to the session (`closed`): its open goes on (a redock, docked.rs).
    // The order and each decision are the core's run (host/closing.rs `CloseRun`, close.rs's decisions asked at their
    // points with the host's facts as they are then: a step before may have changed them); each step done here.
    // A row closed while its app is asking something (a sheet or an alert of its own on screen): a Mac app does nothing
    // else until it's answered (Books, 2026-11-18 23:21: out of full screen not taken for 7 s, its close button refused,
    // its quit refused, then left on the Desktop). Never hidden (the next switch would park it, its question unseen, its
    // app running on): its window revealed instead (`reveal`: in front of Margin's window with its keys, no longer a
    // host), then pressed once its question is answered (one this close quits), or left to the person (`left`). A hidden
    // row's close whose window stays open after its press (a prompt the person couldn't see holds it) is revealed and
    // pressed once more (the first press standing while its prompt is up), closed or left the same way.
    // `detached`: passed once the run lets the queue go (`detach`, a row's close of an app, out of sight by then); the
    // caller's operation ends there, the rest of this close runs on outside the queue, said under way (the poll held off
    // as for any operation), its host in `closingHosts` until it's over.
    private func closeNow(_ id: HostID, why: String, exit: CloseExit = .waited, quiet: Bool = false, detached: HostGate? = nil) async {
        guard let host = hosts[id] else { return }
        if let borrowed = host.borrowed, !borrowed.identifies(sys.app(pid: host.pid)) {
            setHost(id, nil)
            saveMarker()
            return
        }
        if let entry = assignments[host.pid], !entry.launch.identifies(sys.app(pid: host.pid)) {
            // Never press, move or terminate a recycled pid.
            assignments[host.pid] = nil
            launched[host.pid] = nil
            setHost(id, nil)
            saveMarker()
            return
        }
        // (Parked: its app shown again for its close, its window where it was in Margin's Space. Shown again while another
        // is shown, it may come in front of that one: never taken for covered (`covered` below).)
        let unhidden = assignments[host.pid]?.hidden == true
        if unhidden { _ = await showProcess(host.pid) }
        if host.direct != nil || host.directHome != nil || returnedAtQuit.contains(id) {
            // (Moved out with the others at Margin's quit (`returnGroupAtOnce`): still a member's close, verified alike.)
            let grouped = host.direct != nil || returnedAtQuit.contains(id)
            if grouped, exit == .atQuit, let d = host.direct, await quitFinalGuest(host, d) { return }
            let held = await holdForGroupExit(host)
            await releaseDirect(host)
            letGoGroupExit(held)
            if grouped && !sys.processRuns(pid: host.pid) {
                assignments[host.pid] = nil
                launched[host.pid] = nil
                setHost(id, nil)
                if shown == id { shown = nil }
                sys.stopWatchingOpens(pid: host.pid)
                saveMarker()
                if !quiet { emit(.closed(id)) }
                return
            }
            if grouped && (host.direct != nil || host.directHome != nil) {
                Diagnostics.warn("host: \(id) refused to close an unconfirmed group member, tile \(host.direct?.tile ?? 0), return Space \(host.directHome ?? 0)")
                return
            }
            // (Margin's quit asks only a verified exclusive launch to quit; one it can't verify is left running, never
            // asked by this close or the quit's last pass: decisions/2026-12-16-signed-single-space.md.)
            if grouped, exit == .atQuit, host.launchedByMargin, let why = await quitUnverified(host) {
                host.launchedByMargin = false
                if quitForAnotherBuild, isSafari(host), let app = launched[host.pid] {
                    nextBuildsSafari[host.pid] = app
                    Diagnostics.note("host: \(id): its Safari kept Margin's for the next build (Margin quits for another build), which asks it to quit")
                }
                launched[host.pid] = nil
                saveMarker()
                Diagnostics.note("host: \(id): returned from the single Space, \(why): its app left running, not asked to quit")
            }
        }
        if host.direct == nil { host.mode = .window }
        // Its launch isn't let go here (its process placed back on its Desktop): its window stays in Margin's Space for the
        // run, where a question of its app's is revealed (`reveal` needs it there), its close button is pressed with
        // Margin's window over it (Accessibility presses on the current Space only), and its frame is given back first
        // (`giveBack`, while it's here: Accessibility can lose a window as it moves to a different desktop). Its launch is
        // let go as the run takes it home (`home`, `homeBeforeQuit`), or once the run is over (`letGo` below); a revealed
        // window's once it's gone (`forgetRevealed`). (Let go first, its window was on its Desktop for the whole run:
        // never revealed, never pressed, its app asked to quit with its question up: decisions/2026-12-18-route27-closing.md.)
        // A member just returned from the single Space is on its Desktop already: its frame given back there, as before.
        if host.frameChanged && sys.windowOwner(host.window) == host.pid && sys.spaces(window: host.window)?.contains(marginSpace) != true {
            await restoreFrame(host)
        }
        var checkDocuments = host.launchedByMargin && !isSafari(host)
        let kind: HostClose.Exit = exit == .watched ? .watched : exit == .atQuit ? .atQuit : .waited
        let run = core.closeBegin(kind, waits: options)
        let started = sys.now()
        var times: [String] = []
        var t0 = started
        func step(_ name: String) { times.append("\(name) \(ms(since: t0))"); t0 = sys.now() }
        var frozen = false
        defer { releaseFreeze(frozen) }
        // (Hidden first: out of `hosts`, said closed then; under way in the background from its detach to its end.)
        var hidden = false
        var background: Int?
        defer {
            if let background {
                // (As an operation's end, but what's visible: settled already as it hid, in the queue.)
                underWay[background] = nil
                activity()
                observer.sync(observed())
            }
            closingHosts[host.handle] = nil
        }
        // (Its close button: under the freeze from its start to its end; the current Space read once, at its start.)
        var pressFrozen = false
        defer { releaseFreeze(pressFrozen) }
        var pressFrom = started
        // (Whether its window was on screen as its close button was pressed: one its app only hides at that press, still
        // listed but off screen after, is closed (`open`).)
        var pressedOnScreen = false
        // (Whether it was in the current Space as it was pressed: one there that's off screen after is hidden, wherever
        // the window server put it as it was brought (a window moved into Margin's Space for the press can read off
        // screen at that press, under the freeze: TV and Music, 2026-12-11).)
        var pressedOnCurrent = false
        var current: UInt64?
        var answer: Bool?
        let bundle = { self.sys.app(pid: host.pid)?.bundleId ?? id.raw }
        // (Revealed: its window in front of Margin's, the person's from then (`revealed`); said closed as it came.)
        var revealedHere = false
        var released = false
        var askingNow = false
        // (Its app asked to quit by this row's close with its window still open: when, and its app's windows then. Its
        // answer is watched from then (core host/close.rs `watches_answer`): a window of its app's made since is the
        // question it answered with.)
        var quitAskedAt: Double?
        var windowsAtAsk: Set<Int> = []
        closing: while true {
            // (Margin quits meanwhile: a revealed window and its app left alone, never pressed or asked to quit again.)
            if revealedHere, quitting {
                core.closeEnd(run)
                revealedWindows[host.window]?.closing = false
                Diagnostics.note("host: \(id): Margin quits while its revealed window is up: left to the person, its app not asked to quit")
                break closing
            }
            // (...or while its app's answer to this close's quit is watched: the watch over, its app asked already; a
            // question it puts up is on its Desktop, where the person lands as Margin's Space goes.)
            if quitAskedAt != nil, quitting {
                core.closeEnd(run)
                step("watched")
                break closing
            }
            let sharesApp = hosts.values.contains { $0 !== host && $0.pid == host.pid }
            // (Hidden: Margin's window over it, while Margin's Space is the one showing, and either it's in Margin's Space
            // already (shown when its row closed: behind Margin's window, and behind any window that comes in after it, as
            // the next item's does) or nothing shows through Margin's page area now. A parked one shown again for its close
            // isn't behind what's shown for certain: not covered while anything is shown.)
            let covered = hidden && !revealedHere && marginSpace > 0 && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
                && ((!unhidden && sys.spaces(window: host.window)?.contains(marginSpace) == true) || (shown == nil && visibleHosts.isEmpty))
            // (A row's close: whether its app asks something read at each step, Accessibility's word too: what the observed
            // model can't see, a sheet or an alert as macOS 27 draws it.)
            askingNow = exit == .watched ? await isAsking(host) : asking(host)
            if !askingNow, quitAskedAt != nil { askingNow = questionSince(host, before: windowsAtAsk) }
            // macOS can report a sheet as a standard window. Let the normal prompt
            // flow reveal it first, then check for other documents before quitting.
            if checkDocuments {
                checkDocuments = false
                if !askingNow, !sharesApp, separateDocument(host) != nil {
                    host.launchedByMargin = false
                    launched[host.pid] = nil
                    saveMarker()
                    Diagnostics.note("host: \(id): possible separate document, giving the app back to the desktop")
                }
            }
            // (Quiet: a redock, opened again at once.)
            let next = core.closeNext(run, now: sys.now(), facts: closeFacts(host, sharesApp: sharesApp, asking: askingNow, covered: covered, reopens: quiet), answer: answer)
            answer = nil
            switch next["step"] as? String {
            case "hide":
                // Out of sight at once (Tirth, 2026-11-30: "close tabs immediately, stop showing whatever we're showing"):
                // no longer the window Margin's page area shows (its hole closed: Margin's window over it, the next item's
                // show comes next), out of `hosts` so nothing else acts on it (a reopen of its app waits for this close:
                // `closingHosts`, launch.rs), said closed. Its app, when this close quits it, finishing from now: out of
                // `launched`, in the exits as asked (an open of that app meanwhile waits for its exit, or takes it back).
                hidden = true
                // (Its app the front one: Margin made the front app first, its window still where it was. Left in front,
                // macOS takes the display to wherever its app's window goes next, the Desktop as it's taken home or
                // revealed (Music, 2026-12-11: every ⌘W of its tab slid to the Desktop). The next item's show brings its
                // own app in front, as any switch does.)
                // (One that isn't shown, in front only from its way out of its tile: the app shown gets the keys back, with no
                // window raised. Left to macOS, the next app in line was one of the person's on a Desktop, and closing a
                // tab in the background took the display there: the real Mac, 2026-12-22.)
                if !quiet, !quitting, (sys.frontProcess() ?? sys.frontApp()) == host.pid, shown != id,
                   let kept = shown.flatMap({ hosts[$0] }), kept !== host, kept.pid != host.pid, kept.phase == .shown,
                   sys.currentSpace(onDisplayOf: marginSpace) == marginSpace, sys.focusWithoutRaise(pid: kept.pid, window: kept.window) {
                    Diagnostics.note("host: \(id): its app in front as its row closes, \(kept.id) shown: the keys back to it")
                } else if !quiet, !quitting, marginWindow != 0, (sys.frontProcess() ?? sys.frontApp()) == host.pid {
                    let taken = makeMarginFront(window: marginWindow)
                    Diagnostics.note("host: \(id): its app in front as its row closes: Margin made the front app\(taken ? "" : " (not taken)")")
                }
                // (Its hole closed first, while it's still the window shown: a switch's grace keeps the hole as it was
                // until the next window is in front of it; a closed window is never seen again, whatever the page draws
                // before the next item's show, its layout's boxes see-through: Tirth's screen, 2026-12-01 01:49:35.)
                if shown == id || visibleHosts.contains(where: { $0 === host }) { hostedClosed?(host.window) }
                closingHosts[host.handle] = host
                setHost(id, nil)
                core.resetTries(host: id.raw)
                if shown == id { shown = nil }
                announceHosted() // (several visible: the holes without it)
                if next["finishing"] as? Bool == true, let app = launched.removeValue(forKey: host.pid) ?? sys.app(pid: host.pid) {
                    let stamp = sys.now()
                    core.exitsAsked(Exiting(app: app, id: id, askedAt: stamp))
                }
                saveMarker()
                step("out of sight")
                if !quiet { emit(.closed(id)) }
            case "detach":
                // (The queue let go: the caller's operation ends here, the next item's show goes first. The rest is said
                // under way, as an operation is: the poll held off, Margin's quit waits for it. Revealed: never under way,
                // the person answers as long as they like: the poll goes on (it reads their answer: its app's question
                // gone from the observed model) and Margin's quit never waits for it.)
                if !revealedHere {
                    turns += 1
                    background = turns
                    underWay[turns] = ("close of \(id) (in the background)", sys.now())
                }
                detached?.pass()
            case "read":
                switch next["what"] as? String {
                case "keepsWindows":
                    answer = sys.keepsWindowsAtQuit(pid: host.pid)
                case "inMargin": answer = sys.spaces(window: host.window)?.contains(marginSpace) == true
                case "runs" where quitAskedAt != nil:
                    // (Its answer watched: still running as this close's ask. Gone, or taken back by the poll `quitWait`
                    // after it (Margin's again, said not quit): the watch is over.)
                    answer = sys.processRuns(pid: host.pid) && core.exitsHas(host.pid)
                case "pressable":
                    // (Accessibility presses its close button on the current Space, where it reads windows.)
                    current = sys.currentSpace(onDisplayOf: host.originalSpace ?? marginSpace)
                    // (Or on screen from its Desktop drawn beneath it, a windowed app's: macOS never brings that one in.)
                    answer = current.map { sys.spaces(window: host.window)?.contains($0) == true } ?? false
                        || sys.windowOnScreen(host.window)?.onScreen == true
                case "open":
                    // (Still listed but off screen after a press it was on screen for: its app hid it, keeping it for its next
                    // show (Music's main window, 2026-12-06), closed by its own word as `closedByItsApp` reads a window-mode
                    // one. Read open, it was revealed as if a prompt held it: Music in front with no window, a ⌘W's beep.)
                    // (Off screen; or no longer in the window server's list for that window at all, read on screen at its
                    // press: TV's hidden window, 2026-12-11, "pressed on screen, now unlisted".)
                    let now = sys.windowOnScreen(host.window)
                    let hiddenByItsApp = now.map { !$0.onScreen && (pressedOnScreen || pressedOnCurrent) } ?? pressedOnScreen
                    answer = sys.bounds(window: host.window) != nil && !hiddenByItsApp
                default: answer = sys.processRuns(pid: host.pid) // ("runs")
                }
            case "wait":
                await sys.sleep((next["every"] as? NSNumber)?.doubleValue ?? options.every)
            case "bringToReveal":
                // Its app answered this close's quit with a question (unsaved work), its window home on its Desktop, out
                // of sight: brought back into Margin's Space by process placement (`bringToPress`, the entry kept so the
                // close lets it go after), only while Margin's Space is the one the person sees. Seen: it's revealed next.
                let here = !quitting && marginSpace > 0 && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
                answer = here ? await bringToPress(host, to: marginSpace, why: "to be revealed: left on its Desktop") : false
                step(answer == true ? "brought back" : "not brought back")
                Diagnostics.note("host: \(id): its app answered its quit with a question \(ms(since: quitAskedAt ?? started)) ms after it was asked, its window on its Desktop: \(answer == true ? "brought back into Margin's Space to be revealed" : here ? "couldn't be brought back: left there" : "Margin's Space not the one shown: left there")")
            case "reveal":
                // Its window in front of Margin's with its keys (`reveal`), its question answered by the person. Not
                // brought: closed as before (hidden first, or taken home).
                let again = hidden
                let came = await reveal(host, first: !hidden, quiet: quiet)
                answer = came
                if came {
                    revealedHere = true
                    released = released || !hidden
                    // (Hidden first and under way since its detach: never under way once revealed, as one revealed at its
                    // start. The person answers as long as they like, the poll goes on, Margin's quit never waits for it.)
                    if let b = background {
                        underWay[b] = nil
                        background = nil
                        activity()
                    }
                }
                step(came ? "revealed" : "not revealed")
                let why = quitAskedAt != nil ? "its app answered its quit with a question" : again ? "still open after its press (\(askingNow ? "its app asking: that press's question up" : "a prompt holds it"))" : "its app is asking something as its row closes"
                Diagnostics.note("host: \(id): \(why): its window \(came ? "revealed in front of Margin's with its keys, no longer a host" : "couldn't be revealed: \(again ? "taken home" : "hidden and closed as before")")")
            case "left":
                // (Still asking at `quit`, or still open after its press in front: its prompt cancelled, or still at it.
                // Its app never asked to quit, its window never hidden, parked or moved by Margin; the item isn't
                // brought back.)
                revealedWindows[host.window]?.closing = false
                step("left")
                Diagnostics.note("host: \(id): its revealed window left to the person (its question still up, or cancelled): its app not asked to quit")
            case "freeze":
                frozen = holdFreeze()
            case "giveBack":
                switch next["what"] as? String {
                case "frame":
                    await restoreFrame(host)
                    step("frame")
                case "outOfFullScreen":
                    // (Through its copy only a Safari window Margin asked for, mid-way in its own Space; a member: toNormal below.)
                    await backOut(host)
                    step("out of full screen")
                default: break
                }
                if isShown(host) { shown = nil }
            case "closeFirst":
                // Its window closed by its close button before its app's quit (its frame back first: closing saves it as it
                // is), when that's harmless: an app that doesn't keep its windows across a quit (macOS's default, "Close
                // windows when quitting an application") discards that window at the quit anyway, so closing it first
                // changes nothing it reopens; one that keeps them would lose the window it reopens: never closed, taken
                // home instead. Closing first is what makes an iPad (UIKit) app's quit fast: its quit hides its windows first
                // and, started with no Dock icon, waits out its own 5 s watchdog while one is ordered in on any Space
                // (FaceTime, 2026-11-15; Phone closed first: out in 0.75 s, 2026-11-15 21:25). A window elsewhere is
                // brought to the current Space first, under the freeze, and pressed again a moment (`closePressWait`: listed
                // late); one already there is pressed once. Gone by the window server's reading within `closeWait`.
                pressFrom = sys.now()
                pressFrozen = next["freeze"] as? Bool == false ? false : holdFreeze()
            case "bring":
                // (Brought by process placement, the route's one way between Spaces: a member just returned to its
                // Desktop, or Margin's Space not the current one at Margin's quit.)
                answer = await bringToPress(host, to: current)
            case "press":
                // (Revealed after its press left it open, its app asking (that press's prompt up): the first press stands,
                // never pressed twice. A second press while a sheet is up is a no-op in AppKit (the window's close button
                // is disabled under its sheet), but not every app's own prompt is a sheet; Windows' Paint took a second
                // close as Cancel.)
                if revealedHere, hidden, await promptUp(host) {
                    answer = true
                    Diagnostics.note("host: \(id): its first press's prompt is up: that press stands, not pressed again")
                } else {
                    pressedOnScreen = sys.windowOnScreen(host.window)?.onScreen == true
                    pressedOnCurrent = sys.currentSpace(onDisplayOf: host.originalSpace ?? marginSpace).map { sys.spaces(window: host.window)?.contains($0) == true } ?? false
                    answer = await sys.close(pid: host.pid, window: host.window)
                }
            case "closedFirst":
                let end = next["end"] as? String
                switch end {
                case "closed":
                    host.away = false
                    saveMarker()
                    Diagnostics.note("host: \(id): its window closed before its quit in \(ms(since: pressFrom)) ms")
                case "notBrought": break // (said as it failed)
                default:
                    // (Its app asking now: revealed next, never quit with it open.)
                    let error = end == "stillOpen" ? nil : sys.pressError(window: host.window)
                    let pressed = end == "stillOpen" ? "pressed" : "not pressed\(error.map { " by Accessibility's word (its error \($0))" } ?? "")"
                    Diagnostics.note("host: \(id): its window didn't close by its close button in \(ms(since: pressFrom)) ms (\(pressed); pressed \(pressedOnScreen ? "on screen" : "off screen")\(pressedOnCurrent ? " in the current Space" : ""), now \(sys.windowOnScreen(host.window).map { $0.onScreen ? "on screen" : "off screen" } ?? "unlisted")): \(askingNow && hidden && !revealedHere ? "its app asking (that press's question up): revealed" : "quit with it open")")
                }
                releaseFreeze(pressFrozen)
                pressFrozen = false
                step(end == "closed" ? "closed" : "close tried")
            case "home":
                await returnHome(host)
                step("home")
            case "homeBeforeQuit":
                // Not waiting for the app (a row closed, Margin quits): on its Desktop before it's asked, out of Margin's
                // Spaces; one that doesn't quit (unsaved work) is the person's there.
                host.away = true
                await returnHome(host)
                step("home")
            case "outOfSight":
                // An app Margin quits whose window is still in Margin's Space (its open failed): its process out of
                // sight until its quit is done, never standing on its own over Margin meanwhile (seen 2026-11-15:
                // Dictionary's window over Margin while it quit).
                if await parkProcess(host, emitting: false) { Diagnostics.note("host: \(id): its window out of sight before its quit") }
            case "toNormal":
                // (A window a copy made for Margin is closed by that copy where it is: its process placed, never a member
                // to take out of full screen first.)
                break
            case "closeByCopy":
                guard let ext = host.safariWindow else { answer = false; continue closing }
                let closed = await closeAskedSafariWindow(ext, profile: host.profile, pid: host.pid, number: host.window, why: why)
                step(closed ? "closed by its copy" : "not closed by its copy")
                answer = closed
            case "releaseOthers":
                await releaseOthers(host)
            case "toDesktop", "leftParked":
                // (The core asks these only of a window in a private Space: none since macOS 27,
                // decisions/2026-12-18-remove-route-before-27.md.)
                break
            case "askQuit":
                askQuit(host.pid, bundle: bundle())
                step("asked to quit")
            case "askQuitWatched":
                if revealedHere, !isSafari(host), separateDocument(host) != nil {
                    revealedWindows[host.window]?.app = nil
                    launched[host.pid] = nil
                    _ = core.exitsExited(host.pid)
                    saveMarker()
                    step("another document remains")
                    break
                }
                // (Revealed and closed since: Margin's launch of its app back for its ask, as if it had never been taken.)
                if revealedHere, let app = revealedWindows[host.window]?.app {
                    launched[host.pid] = app
                    revealedWindows[host.window]?.app = nil
                }
                let before = Set((sys.serverWindows(pid: host.pid) ?? []).map(\.number))
                askQuitWatched(host.pid, bundle: bundle(), id: id)
                step("asked to quit")
                // (Its window still open: its app's answer watched from here (the core's `watches_answer`). Never under
                // way meanwhile: the poll goes on and Margin's quit ends the watch at once.)
                if !revealedHere, sys.bounds(window: host.window) != nil {
                    quitAskedAt = sys.now()
                    windowsAtAsk = before
                    if let b = background {
                        underWay[b] = nil
                        background = nil
                        activity()
                        observer.sync(observed())
                    }
                }
            case "terminate":
                answer = quitAsk(host.pid)
            case "quitEnd":
                await quitEnded(next, pid: host.pid, bundle: bundle(), parked: host)
                step("quit")
            case "unfinished":
                // What Margin's quit couldn't finish for this host, for the marker: its frame not given back, its exit from
                // full screen not confirmed, or its window (still open) left in Margin's Space. The next
                // launch's recovery finishes it while that app (the person's, or one of Margin's that didn't quit) still runs.
                leftWindows.append(markerWindow(host))
            case "closed":
                if quitAskedAt != nil, !revealedHere { step("watched") }
                break closing
            default:
                core.closeEnd(run)
                Diagnostics.warn("host: \(id): its close's run answered \(next): left as it is")
                return
            }
        }
        if revealedHere { revealedWindows[host.window]?.closing = false }
        // (Hidden first: out of `hosts` already, and a new host of its id since, a reopen's, is never touched.)
        if hosts[id] === host {
            setHost(id, nil)
            core.resetTries(host: id.raw)
        }
        // Its launch let go now, the run over (not let go by a step taking it home): pressed and closed, its app asked to
        // quit; still running, its windows go to its Desktop and none comes into Margin's Space again. Never while a host
        // or a revealed window still open has its app (its question answered in Margin's Space: `forgetRevealed`).
        await letGo(host.pid, window: host.window)
        closingHosts[host.handle] = nil
        if !hosts.values.contains(where: { $0.pid == host.pid }) { sys.stopWatchingOpens(pid: host.pid) }
        saveMarker()
        let how = revealedHere ? " (its window revealed, the rest in the background)" : hidden ? " (out of sight from its first step, the rest in the background)" : ""
        Diagnostics.note("host: \(id) closed (\(why)) in \(ms(since: started)) ms\(times.isEmpty ? "" : " (" + times.joined(separator: ", ") + ")")\(how)")
        if !quiet, !hidden, !released { emit(.closed(id)) }
    }

    // A closed host's launch let go (its process placed back on its Desktop, `releaseProcess`), unless a host or a
    // revealed window still open has its app. Its window passed only while it's open (a closed one is never seen on the
    // Desktop: the wait for it would only run out).
    private func letGo(_ pid: pid_t, window: Int? = nil) async {
        guard assignments[pid] != nil, !hosts.values.contains(where: { $0.pid == pid }),
              !revealedWindows.values.contains(where: { $0.pid == pid && sys.bounds(window: $0.window) != nil }) else { return }
        await releaseProcess(pid, window: window.flatMap { sys.bounds(window: $0) != nil ? $0 : nil })
        saveMarker()
    }

    // A close's `bring` (core host/closing.rs): its window brought to the current Space to have its close button pressed
    // (Accessibility presses there only), by process placement, the route's one way between Spaces: its launch assigned
    // there (the entry kept, so the close lets it go after), its window read there within `parkWait`. Under the freeze
    // (close.rs `press_freeze`: not covered). Only a launch of its app's that's still the one it was. Also a close's
    // `bringToReveal`: its window brought back into Margin's Space from its Desktop, its app's question with it (`why`).
    private func bringToPress(_ host: Host, to current: UInt64?, why: String = "to be closed: quit with it open") async -> Bool {
        let n = host.window
        guard let current, marginSpace > 0, let app = sys.app(pid: host.pid), let date = app.launchedAt,
              sys.windowOwner(n) == host.pid, sys.bounds(window: n) != nil else { return false }
        if let entry = assignments[host.pid], !entry.launch.identifies(app) { return false }
        guard let desktop = assignments[host.pid]?.desktop ?? home(host.originalSpace ?? sys.spaces(window: n)?.first, display: current) else { return false }
        var entry = assignments[host.pid] ?? HostMarker.Assignment(pid: host.pid, bundleId: app.bundleId, launchedAt: date, desktop: desktop)
        entry.moved = true
        entry.destination = current
        assignments[host.pid] = entry
        host.away = true
        saveMarker()
        guard sys.assign(app, to: current),
              await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: n)?.contains(current) == true }) else {
            Diagnostics.note("host: \(host.id): its window didn't come to the current Space \(why)")
            return false
        }
        return true
    }

    // ---- a close's window revealed (core host/closing.rs `Reveal`, `Left`; host/front.rs `revealed`) ----
    // A row's close of an app asking something, or whose window stayed open after its press: its window revealed
    // instead of hidden (2026-12-01, both OSes: a hidden app is never left running with a question up). No longer a
    // host, it stays where it is in Margin's Space (a tile at the page area, a window-mode window centred in it), in front
    // of Margin's window with its app's keys, and Margin never parks, moves or hides it again:
    // - Margin's window lets it in front, as it lets in a window the person opened (MarginWindowController `yield`: at
    //   the normal level, right below it), the core's rule (front.rs: a revealed window on screen first, at once);
    // - a show raises the item it shows (its app's activation): the revealed window raised again after every operation
    //   and front change while a hosted window is above it (`keepRevealedInFront`), its app given the keys back;
    // - never a host's leftover, replacement or own window (`situation`), never the window an open of its app hosts
    //   (`chooseWindow`), never in the marker (a crash's recovery never gives it back or quits its app);
    // - Margin's quit leaves it and its app alone: its app out of `launched` while it's up (`app`), Margin's again once
    //   it's gone, unless its close asked it to quit (asked at Margin's quit then, as any app Margin started).
    // Why in place, Margin's window yielding, rather than its window taken to the person's Desktop: an app asking
    // something doesn't leave full screen (Books, 2026-11-18: 7 s, refused), its app's activation there would take the
    // person out of Margin's Space, and a Margin-started app has no Dock icon to find it by once it's covered there.
    // Margin's sidebar stays seen around it, the next item shows in the hole under it. Kept until it's gone or its app
    // quit. `closing`: its close's run goes on (an open of its app waits for it; its app followed, so its question is
    // read).
    struct Revealed: Equatable {
        let id: HostID
        let pid: pid_t
        let window: Int
        let bundle: String
        let at: Double
        var closing = true
        var app: HostApp?
    }
    private(set) var revealedWindows: [Int: Revealed] = [:]

    // Its window revealed, in Margin's Space (none out of it is), Margin's window told to let it in front, its app made the front one by Accessibility and the window raised (its question with it: a sheet is
    // its window's, an alert its app's front window). True: it came (on screen, its app took the keys). `first`: still a
    // host (asking as its row closed), released only once it came (said closed then, unless `quiet`); else hidden
    // already (pressed and still open), out of the background closes now: no longer in the marker, its app no longer
    // said finishing (a quit not asked yet: its close asks it if its window goes within `close`).
    private func reveal(_ host: Host, first: Bool, quiet: Bool, takeExit: Bool = true) async -> Bool {
        let n = host.window
        guard marginSpace > 0, sys.bounds(window: n) != nil else { return false }
        if sys.spaces(window: n)?.contains(marginSpace) != true {
            Diagnostics.note("host: \(host.id): its window didn't come into Margin's Space to be revealed")
            return false
        }
        revealedWindows[n] = Revealed(id: host.id, pid: host.pid, window: n, bundle: sys.app(pid: host.pid)?.bundleId ?? host.bundleId ?? host.id.raw, at: sys.now())
        say(other: n)
        let keys = await sys.frontmost(pid: host.pid)
        let raised = await sys.activate(pid: host.pid, window: n)
        let visible = sys.windowOnScreen(n).map { $0.onScreen && $0.alpha > 0 } ?? (sys.bounds(window: n) != nil)
        guard keys && visible else {
            revealedWindows[n] = nil
            if otherSaid == n { say(other: nil) }
            Diagnostics.note("host: \(host.id): its window not revealed (\(keys ? "" : "its app didn't take the keys")\(keys || visible ? "" : ", ")\(visible ? "" : "not on screen")\(raised ? "" : ", its raise not taken"))")
            return false
        }
        if first {
            revealedWindows[n]?.app = launched.removeValue(forKey: host.pid)
            if hosts[host.id] === host {
                setHost(host.id, nil)
                core.resetTries(host: host.id.raw)
            }
            if shown == host.id { shown = nil }
            announceHosted()
            saveMarker()
            if !quiet { emit(.closed(host.id)) }
        } else {
            closingHosts[host.handle] = nil
            if takeExit { revealedWindows[n]?.app = core.exitsExited(host.pid)?.app }
            saveMarker()
        }
        observer.sync(observed())
        return true
    }

    // The poll's: a revealed window gone (closed by its app or the person) or its app quit, its close over, forgotten;
    // one left to the person and closed since finishes its row's close (`finishLeft`).
    private func lookAtRevealed() {
        for r in revealedWindows.values.sorted(by: { $0.window < $1.window }) where !r.closing {
            if !sys.processRuns(pid: r.pid) { forgetRevealed(r.window, why: "its app quit") } else if sys.bounds(window: r.window) == nil { finishLeft(r) }
        }
        if revealedWindows.values.contains(where: { sys.spaces(window: $0.window)?.contains(marginSpace) == true }) { Task { await self.keepRevealedInFront() } }
    }

    // A window left to the person (its close's run over: `Left`), closed since (the person answered its question after
    // it was left, Save or Don't Save, or closed it): its row's close finishes as it would have (core host/close.rs
    // `left_gone_quits`): its app asked to quit and its exit watched, as a row's close asks, when Margin started it (that
    // same launch), no host has its app now, nor another revealed window, and no other window of its app's is open (one
    // in a Space, not tiny, ordered in: the person's work). Else Margin's again as before (asked at Margin's quit). Without
    // this, an app Margin started (no Dock icon) ran on with no window, unseen, until Margin quit. (A window its app keeps
    // ordered out isn't one: TextEdit's 500×500 one, never drawn, held it running after its last document was closed,
    // the real Mac 2026-12-18 06:37:25.)
    private func finishLeft(_ r: Revealed) {
        let same = r.app.map { a in sys.app(pid: r.pid).map { HostExits.sameLaunch(a.launchedAt, $0.launchedAt) } ?? false } ?? false
        let shares = hosts.values.contains { $0.pid == r.pid } || revealedWindows.values.contains { $0.pid == r.pid && $0.window != r.window }
        let others = (sys.serverWindows(pid: r.pid) ?? []).contains {
            $0.number != r.window && $0.layer == 0 && $0.bounds.width >= 100 && $0.bounds.height >= 100 && !(sys.spaces(window: $0.number) ?? []).isEmpty
                && sys.orderedIn(window: $0.number) != false
        }
        var f: HostClose.Facts = [.anApp]
        if same { f.insert(.launchedByMargin) }
        if shares { f.insert(.sharesApp) }
        guard HostClose.leftGoneQuits(f, othersOpen: others) else { forgetRevealed(r.window, why: "closed"); return }
        forgetRevealed(r.window, why: "closed", finishing: true)
        askQuitWatched(r.pid, bundle: r.bundle, id: r.id)
    }

    // A revealed window forgotten: Margin's launch of its app, still running as that launch, Margin's again (asked at Margin's quit; `finishing`: asked
    // now by its close, `finishLeft`).
    private func forgetRevealed(_ window: Int, why: String, finishing: Bool = false) {
        guard let r = revealedWindows.removeValue(forKey: window) else { return }
        var back = false
        if let app = r.app, launched[r.pid] == nil, let now = sys.app(pid: r.pid), HostExits.sameLaunch(app.launchedAt, now.launchedAt) {
            launched[r.pid] = app
            back = true
        }
        saveMarker()
        observer.sync(observed())
        // (Its launch, kept in Margin's Space while it was up, let go now: as `windowGone` lets a host's go.)
        if assignments[r.pid] != nil {
            let pid = r.pid
            Task { await serial { await self.letGo(pid) } }
        }
        let then = finishing ? " (left to the person before: its close finishes, its app asked to quit)" : back ? " (its app Margin's again, asked to quit at Margin's quit)" : ""
        Diagnostics.note("host: \(r.id): its revealed window \(window) \(why): forgotten\(then)")
    }

    // Every revealed window in Margin's Space below a hosted window in the window server's order (an item shown or
    // fronted after it: its app's activation raised its window): raised again, its app given the keys back, then read
    // again. One list read; nothing while none is revealed or Margin quits, one at a time.
    private var frontingRevealed = false
    private func keepRevealedInFront() async {
        guard !revealedWindows.isEmpty, !quitting, !frontingRevealed, let list = sys.onScreenWindows()?.map(\.number) else { return }
        frontingRevealed = true
        defer { frontingRevealed = false }
        let hosted = Set(hosts.values.map(\.window))
        func behind(_ n: Int, _ list: [Int]?) -> Bool {
            guard let list, let i = list.firstIndex(of: n) else { return false }
            return list.prefix(i).contains { hosted.contains($0) }
        }
        for r in revealedWindows.values.sorted(by: { $0.at < $1.at }) {
            guard behind(r.window, list) else { continue }
            _ = await sys.frontmost(pid: r.pid)
            _ = await sys.activate(pid: r.pid, window: r.window)
            let raised = await wait(options.orderWait, every: options.memberEvery) { !behind(r.window, self.sys.onScreenWindows()?.map(\.number)) }
            Diagnostics.note("host: \(r.id): its revealed window \(r.window) was behind a hosted window: raised again, its app given the keys\(raised ? "" : " (still behind)")")
        }
    }

    // A window's kind as the observed model has it (the tests read it).
    func modelKind(pid: pid_t, window: Int) -> WindowKind? { observer.model.apps[pid]?.windows[window]?.kind }

    // ---- an app's own keys taken by Margin (Shortcuts.swift AppKey, Shell.runAppKey) ----

    // Which window of a hosted app has its keyboard now (Accessibility's focused window): the one Margin hosts (or a
    // strip of its: Safari's toolbar in full screen), another of its app's own (a meeting, a draft, Safari's Settings),
    // or unread (none, Accessibility busy, an app Margin doesn't host).
    enum KeyWindow: Equatable { case hosted(HostID), other(Int), unread }
    func keyWindow(pid: pid_t) async -> KeyWindow {
        let mine = hosts.values.filter { $0.pid == pid }
        guard !mine.isEmpty, let focused = await sys.focusedWindow(pid: pid) else { return .unread }
        if let h = mine.first(where: { $0.window == focused }) { return .hosted(h.id) }
        if modelKind(pid: pid, window: focused) == .strip, let h = mine.first(where: { $0.phase == .shown }) ?? mine.first { return .hosted(h.id) }
        return .other(focused)
    }

    // Another window of a hosted app's closed as its close button would, or minimized as its yellow one would (never a
    // window Margin hosts: those are its items, closed through Margin). True: asked.
    func closeOther(pid: pid_t, window: Int) async -> Bool {
        guard !hosts.values.contains(where: { $0.pid == pid && $0.window == window }) else { return false }
        return await sys.close(pid: pid, window: window)
    }
    func minimizeOther(pid: pid_t, window: Int) async -> Bool {
        guard !hosts.values.contains(where: { $0.pid == pid && $0.window == window }) else { return false }
        return await sys.minimize(pid: pid, window: window)
    }

    // A host's facts for the close's decisions (host/close.rs), as they are now (`sharesApp`, `asking`: the caller's,
    // read when it reads them).
    private func closeFacts(_ host: Host, sharesApp: Bool = false, asking: Bool = false, covered: Bool = false, reopens: Bool = false) -> HostClose.Facts {
        var f: HostClose.Facts = []
        if covered { f.insert(.covered) }
        if reopens { f.insert(.reopens) }
        if host.launchedByMargin { f.insert(.launchedByMargin) }
        if host.safariWindow != nil { f.insert(.copyWindow) }
        if asking { f.insert(.asking) }
        if sharesApp { f.insert(.sharesApp) }
        if case .app = host.target { f.insert(.anApp) }
        if host.phase == .shown { f.insert(.shown) }
        if host.mode == .window { f.insert(.windowMode) }
        if host.frameChanged { f.insert(.frameChanged) }
        if viaCopy(host) { f.insert(.viaCopy) }
        if host.personApp { f.insert(.person) }
        if host.madeByMargin { f.insert(.madeByMargin) }
        if isSafari(host) { f.insert(.safari) }
        if host.axRefused { f.insert(.axRefused) }
        if host.exitUnconfirmed { f.insert(.exitUnconfirmed) }
        if isSafari(host), !quitting, safariOthersOpen(host) { f.insert(.othersOpen) } // (Margin's quit quits the Safari it started, as before)
        return f
    }

    private func separateDocument(_ host: Host, windows: [ServerWindow]? = nil) -> ServerWindow? {
        let model = observer.model.apps[host.pid]
        return (windows ?? sys.serverWindows(pid: host.pid))?.first { w in
            guard w.number != host.window, w.pid == host.pid, w.layer == 0, w.alpha > 0,
                  w.bounds.width >= 100, w.bounds.height >= 100,
                  let spaces = sys.spaces(window: w.number), !spaces.isEmpty else { return false }
            if let other = model?.windows[w.number] {
                switch other.kind {
                case .dialog, .strip, .transient, .leftover, .helper: return false
                case .main, .own, .auxiliary: break
                }
                if other.ax?.minimized == true { return true }
            }
            // An unseen window on a Desktop is still the person's. In Margin's Space, only
            // count an observed standard window, never an attached toolbar or alert.
            guard sys.orderedIn(window: w.number) != false else { return false }
            if !spaces.contains(marginSpace) { return true }
            return model?.windows[w.number]?.ax?.subrole == "AXStandardWindow"
        }
    }

    // Another window of Safari's open in a user Space, not hosted (another profile's window, one the person opened in
    // it): a Safari Margin started isn't quit by a close (a failed open's, a row's) while one is (core host/close.rs
    // `quits`); Margin's quit quits it as before. A layer-0 window of its process at least 100 pt on a side (not its
    // full-screen toolbar), in a Space (not parked in a private one).
    // The Safari Margin started (`launched`, that same launch), every host of it a copy's window with no question up, and
    // nothing of the person's open in it: Margin's to quit at its quit, wherever its windows are.
    private func safariOnlyCopies(_ pid: pid_t) -> Bool {
        let mine = hosts.values.filter { $0.pid == pid }
        guard let launch = launched[pid], launch.bundleId == options.safariBundle, launch.identifies(sys.app(pid: pid)),
              !mine.isEmpty, mine.allSatisfy({ isSafari($0) && $0.launchedByMargin && !asking($0) }),
              let first = mine.first, !safariOthersOpen(first) else { return false }
        return true
    }

    private func safariOthersOpen(_ host: Host) -> Bool {
        let hosted = Set(hosts.values.map(\.window)).union([host.window])
        // (Made before the first window Margin hosted in it: restored as it started, Margin's to close. The Mac's window
        // numbers rise as windows are made.)
        let restoredBelow = safariFirstHosted[host.pid] ?? host.window
        return (sys.serverWindows(pid: host.pid) ?? []).contains {
            $0.pid == host.pid && !hosted.contains($0.number) && $0.number > restoredBelow
                && $0.layer == 0 && $0.bounds.width >= 100 && $0.bounds.height >= 100 && !(sys.spaces(window: $0.number) ?? []).isEmpty
        }
    }

    // Whether the app of `host` is asking something: a sheet or an alert of its own (the model's dialog kind) in Margin's
    // Space or on screen. Such an app does nothing else until it's answered.
    private func asking(_ host: Host) -> Bool {
        guard let app = observer.model.apps[host.pid] else { return false }
        return app.windows.values.contains { $0.kind == .dialog && ($0.place == .margin || $0.onScreen == true) }
    }

    // ...or by Accessibility's word, read now (HostSystem `asking`: a sheet on its window, a modal window of its app's):
    // the observed model doesn't see a sheet or an alert as macOS 27 draws it (the real screen, 2026-12-01: Chameleon's
    // sheet already up as its row closed, read as "another window of its app", hidden and pressed; its app-modal alert,
    // above layer 0, transient). A row's close reads it at each of its steps.
    private func isAsking(_ host: Host) async -> Bool {
        if asking(host) { return true }
        return await sys.asking(pid: host.pid, window: host.window) == true
    }

    // The question an app answered its quit with, by the window server's word: Accessibility lists no window of an app's
    // off the current Space, so a sheet on a window taken home to its Desktop isn't read there (TextEdit's "keep this new
    // document?" sheet, the real Mac 2026-12-18: Accessibility listed none of its windows, the window server a 390×318
    // window of its app's on that Desktop 0.3 s after the ask). A window of its app's made since its quit was asked (not
    // among `before`, its windows then), not its own, drawn at layer 0 or above (a sheet; an app-modal alert), not a
    // sliver (100×50 at least), in a Space.
    private func questionSince(_ host: Host, before: Set<Int>) -> Bool {
        (sys.serverWindows(pid: host.pid) ?? []).contains { w in
            !before.contains(w.number) && w.number != host.window && w.layer >= 0 && w.alpha > 0
                && w.bounds.width >= 100 && w.bounds.height >= 50 && !(sys.spaces(window: w.number) ?? []).isEmpty
        }
    }

    // Whether its app shows something over its window now (a sheet hanging from it, an alert of its own): `isAsking`,
    // or the window server's word alone (a hidden close's app isn't followed any more): an on-screen window of its
    // app's, not its own, no bigger than it and over it.
    private func promptUp(_ host: Host) async -> Bool {
        if await isAsking(host) { return true }
        guard let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return false }
        return list.contains { $0.number != host.window && $0.layer >= 0 && $0.onScreen && $0.bounds.width <= f.width && $0.bounds.height <= f.height && $0.bounds.intersects(f) }
    }

    // Margin quits: an app Margin started asked to quit (politely, once), not waited for: it finishes on its own (an iPad
    // app's own watchdog can take 5 s). Its window is where it belongs already. Still running as Margin's quit ends: in
    // the marker (`quitAsked`), asked again by the next launch if that same launch still runs.
    private func askQuit(_ pid: pid_t, bundle: String) {
        guard sys.app(pid: pid) != nil else {
            // (2026-11-17 real-apps: the Safari Margin started got no quit Apple event at Margin's quit and ran on, and
            // the quit's "still quitting" list didn't name it: its ask was skipped here or its entry gone before.)
            if sys.processRuns(pid: pid) { Diagnostics.warn("host: \(bundle) (pid \(pid)) not asked to quit: its process runs, NSWorkspace lists no app for it") }
            launched[pid] = nil; saveMarker(); return
        }
        quitAsked.insert(pid)
        if !sys.terminate(pid: pid) { Diagnostics.note("host: \(bundle) (pid \(pid)): its quit ask not taken (macOS takes none from an app already quitting, as one whose last window just closed): its exit waited for as for any") }
        saveMarker()
    }

    // A row closed (Margin keeps running): an app Margin started asked to quit once (never forced) and forgotten at
    // once, so the close and whatever comes after it never wait for its exit (Maps holds its quit 5 s, its own watchdog).
    // Its exit is heard in the background (`appQuit`, NSWorkspace's termination notice), which takes it out of the
    // marker. One still running `quitWait` after the ask didn't quit (unsaved work): Margin's again (`takeBack`), seen
    // by the poll, an open of that app, or Margin's quit, whichever comes first. An open of the same app meanwhile
    // waits for that exit (`makeReady`): the dying instance is never hosted.
    private func askQuitWatched(_ pid: pid_t, bundle: String, id: HostID) {
        guard let now = sys.app(pid: pid) else {
            launched[pid] = nil
            leftSafariWindows.removeAll { $0.pid == pid }
            exited(pid) // (finishing since its close hid it: gone already)
            saveMarker()
            return
        }
        core.exitsAsked(Exiting(app: launched.removeValue(forKey: pid) ?? now, id: id, askedAt: sys.now()))
        if !sys.terminate(pid: pid) { Diagnostics.note("host: \(bundle) (pid \(pid)): its quit ask not taken (macOS takes none from an app already quitting, as one whose last window just closed): its exit waited for as for any") }
        saveMarker()
    }

    // Heard: an app asked to quit by its row's close is gone. Out of the marker.
    private func exited(_ pid: pid_t) {
        assignments[pid] = nil
        failedPlacements[pid] = nil
        guard let entry = core.exitsExited(pid) else { return }
        heardExit(entry)
    }
    private func heardExit(_ entry: Exiting) {
        let pid = entry.app.pid
        leftSafariWindows.removeAll { $0.pid == pid } // its windows went with it
        Diagnostics.note("host: \(entry.app.bundleId) (pid \(pid)) quit \(ms(since: entry.askedAt)) ms after its row's close asked it")
        saveMarker()
    }

    // An app a row's close asked to quit, `quitWait` later: still that same launch running, it didn't quit: Margin's
    // again (an open reuses it, Margin's quit asks it again), said with what can be read of why. Gone unheard: forgotten.
    // Nil: nothing taken back.
    private func takeBack(_ pid: pid_t) -> Exiting? {
        // (Still that same launch, its bundle and launch time the same: the core's.)
        guard core.exitsHas(pid) else { return nil }
        let entry: Exiting
        switch core.exitsTakeBack(pid, now: sys.app(pid: pid)) {
        case .none: return nil
        case .exited(let e): heardExit(e); return nil
        case .back(let e): entry = e
        }
        launched[pid] = entry.app
        lateQuits[pid] = entry.app
        saveMarker()
        emit(.failed(entry.id, .quit, "didn't quit"))
        return entry
    }
    private func sayNotQuit(_ entry: Exiting) async {
        Diagnostics.warn("host: \(entry.app.bundleId) (pid \(entry.app.pid)) didn't quit within \(Int(options.quitWait)) s (\(await whyNotQuit(entry.app.pid, hosted: nil))): left running, its window on the Desktop")
    }
    private func overdue() -> [pid_t] { core.exitsOverdue(now: sys.now(), quitWait: options.quitWait) }

    // An open (or start) of an app whose last instance a row's close asked to quit and is still finishing: waits for
    // that exit (heard, or until `quitWait` after the ask: then it's Margin's again, reused), so the dying instance is
    // never hosted, nor taken for the person's. Nil: nothing to wait for; else the ms waited.
    // The app's running instances whose process still runs: NSWorkspace lists an app a moment after its process ended
    // (its notice not handled yet), and an open right after an exit took that ended instance for the person's, waited for
    // a window it would never make, and failed (2026-11-19, Journal reopened as its last instance quit).
    private func liveInstances(of bundle: String) -> [HostApp] {
        sys.running(bundleId: bundle).filter { sys.processRuns(pid: $0.pid) }
    }


    // An app Margin started, quit (politely) and its exit waited for (core host/closing.rs `QuitRun`, the order a failed
    // open's close waits by too): once gone it's forgotten. One that doesn't quit within `quitWait` (it may be asking
    // about unsaved work) has its window put on the Desktop for the person, its host failed `quit`.
    private func quitApp(_ pid: pid_t, bundle: String) async {
        let run = core.quitAppBegin(quitWait: options.quitWait, every: options.every)
        var answer: Bool?
        while true {
            let next = core.quitAppNext(run, now: sys.now(), answer: answer, privateSpace: false)
            answer = nil
            switch next["step"] as? String {
            case "terminate": answer = quitAsk(pid)
            case "read": answer = sys.processRuns(pid: pid) // ("runs")
            case "wait": await sys.sleep((next["every"] as? NSNumber)?.doubleValue ?? options.every)
            case "quitEnd": await quitEnded(next, pid: pid, bundle: bundle, parked: nil); return
            default: return
            }
        }
    }
    // A waited quit asked (its `terminate`): false, forgotten, when no app runs as it. One NSWorkspace no longer lists
    // whose process still runs is quitting on its own (a UIKit app attempting termination as its last window closed:
    // FaceTime given its Dock icon for nothing, the real Mac 2026-12-07 01:13, gone 0.6 s after its close): its exit
    // waited for as any other's. Taken for gone ("quit 4" ms), its open went on at once, LaunchServices' launch went
    // to that dying process, listed again with its Dock icon, and it was hosted as "an app the person opened".
    private func quitAsk(_ pid: pid_t) -> Bool {
        guard sys.app(pid: pid) != nil || sys.processRuns(pid: pid) else { launched[pid] = nil; saveMarker(); return false }
        quitAsked.insert(pid)
        _ = sys.terminate(pid: pid)
        return true
    }
    // A waited quit's end (`quitEnd`): gone, forgotten; not quit, said, its host failed `quit`; "notListed": forgotten already, nothing asked.
    private func quitEnded(_ end: [String: Any], pid: pid_t, bundle: String, parked: Host?) async {
        switch end["end"] as? String {
        case "gone":
            launched[pid] = nil
            leftSafariWindows.removeAll { $0.pid == pid } // its windows went with it
        case "notQuit":
            Diagnostics.warn("host: \(bundle) (pid \(pid)) didn't quit within \(Int(options.quitWait)) s (\(await whyNotQuit(pid, hosted: parked))): left running, its window on the Desktop")
            emit(.failed(parked?.id ?? HostID(raw: "app:" + bundle), .quit, "didn't quit"))
        default: return
        }
        saveMarker()
    }

    // Why an app asked to quit is still running, as far as can be read (numbers and kinds only): its type now (promoted
    // to a Dock app, or still none), windows of its own on screen that aren't the hosted one (a sheet or an alert: it may
    // be asking about unsaved work), and whether Accessibility still answers for it (no: it's busy or hung).
    private func whyNotQuit(_ pid: pid_t, hosted: Host?) async -> String {
        var parts: [String] = []
        switch sys.policy(pid: pid) {
        case .regular?: parts.append("a normal app with a Dock icon now\(hosted?.promoted == true ? " (promoted while hosted)" : "")")
        case .accessory?: parts.append("still no Dock icon")
        case .prohibited?: parts.append("a background app")
        case nil: parts.append("its type doesn't read")
        }
        let others = (serverList(pid: pid) ?? []).filter { $0.alpha > 0 && $0.number != hosted?.window && $0.onScreen }
        parts.append(others.isEmpty ? "no other window of its own on screen" : "\(others.count) other window\(others.count == 1 ? "" : "s") of its own on screen (it may be asking something)")
        parts.append(await sys.windows(pid: pid) == nil ? "Accessibility doesn't answer for it (busy, or quitting slowly)" : "Accessibility still answers for it")
        return parts.joined(separator: "; ")
    }

    // ---- Safari windows Margin asked for ----

    // A Safari window a copy made for Margin, closed by that copy; confirmed by the window server when its number is
    // known. Not confirmed: kept in the marker (`leftSafariWindows`) and closed later. True: closed.
    @discardableResult private func closeAskedSafariWindow(_ ext: Int, profile: String?, pid: pid_t, number: Int?, why: String) async -> Bool {
        var closed = false
        // The copy's word that it's gone from Safari's windows is the confirmation (HostedSession.closeSafariWindow): the
        // window server keeps a closed Safari window's number for a while, so it can't confirm it.
        if let closer = closeSafariWindow, await closer(profile, ext) {
            closed = true
        }
        leftSafariWindows.removeAll { $0.pid == pid && $0.safariWindow == ext }
        if !closed {
            leftSafariWindows.append(HostMarker.SafariWindow(safariWindow: ext, profile: profile, pid: pid, appLaunchedAt: sys.app(pid: pid)?.launchedAt, number: number))
            Diagnostics.warn("host: Safari window (the copy's \(ext)\(number.map { ", window \($0)" } ?? "")) Margin asked for wasn't closed (\(why)): kept in the marker, closed later")
        } else {
            Diagnostics.note("host: Safari window (the copy's \(ext)) Margin asked for closed by its copy (\(why))")
        }
        saveMarker()
        return closed
    }

    // A window closed: gone from the window server within quitWait (its number unknown: the copy's answer is all).
    private func gone(_ number: Int?) async -> Bool {
        guard let number else { return true }
        return await wait(options.quitWait) { self.sys.bounds(window: number) == nil }
    }

    // The Safari windows whose close wasn't confirmed: each closed by its copy, while it's still that Safari's (the
    // same pid and launch) and its window is there.
    // Its id can be stale: Safari gives every window a new id when its copy's background starts again (an update of
    // Margin reloads it), and the core's renames (session/relearn.rs) are this Margin's only, so an entry kept across a
    // quit, or made before a restart the core never saw, names no window of its copy's. Asked by it, the copy answered
    // "Window not found" every 2 s for as long as Margin ran (the real Mac, 2026-12-20 15:43:51 on). So when its copy is
    // linked and lists no window by that id, the window is found by its place: the one window of its copy's at the
    // window server's bounds of it, no window Margin hosts there too, and closed by that id. Found by neither for
    // `leftUnfoundTries` tries while linked: forgotten, said (decisions/2026-12-20-stale-safari-ids-after-an-update.md).
    private func closeLeftSafariWindows() async {
        for entry in leftSafariWindows {
            guard let now = sys.app(pid: entry.pid), now.bundleId == options.safariBundle, HostExits.sameLaunch(entry.appLaunchedAt, now.launchedAt),
                  entry.number.map({ sys.bounds(window: $0) != nil }) ?? true else {
                leftSafariWindows.removeAll { $0 == entry } // gone (with its Safari, or closed by the person)
                leftUnfound[entry] = nil
                continue
            }
            var id = entry.safariWindow
            var how = ""
            if let profile = entry.profile, let listed = safariCopyWindows?(profile), !listed.contains(where: { $0.id == id }) {
                guard let found = leftWindowByPlace(entry, listed) else {
                    let tries = (leftUnfound[entry] ?? 0) + 1
                    leftUnfound[entry] = tries
                    if tries >= Self.leftUnfoundTries {
                        leftSafariWindows.removeAll { $0 == entry }
                        leftUnfound[entry] = nil
                        Diagnostics.warn("host: a Safari window Margin asked for (the copy's \(id)\(entry.number.map { ", window \($0)" } ?? "")): its copy no longer has that id and lists no window where it is, \(tries) tries: forgotten, left as it is")
                    }
                    continue
                }
                id = found
                how = " (its id \(entry.safariWindow) gone as its copy started again: found as \(found) by its place)"
            }
            // (A normal window first: Safari doesn't close one in full screen, seen 2026-11-15; a no-op for one that's normal.)
            if let ask = safariFullScreen { _ = await ask(entry.profile, id, false) }
            guard let closer = closeSafariWindow, await closer(entry.profile, id) else { continue }
            do { // (the copy's word is the confirmation: closeAskedSafariWindow)
                leftSafariWindows.removeAll { $0 == entry }
                leftUnfound[entry] = nil
                Diagnostics.note("host: a Safari window Margin asked for (the copy's \(id)) closed later by its copy\(how)")
            }
        }
        saveMarker()
    }

    // A left window found among its copy's windows by its place (`listed`: the copy's ids and bounds): the one at the
    // window server's bounds of its window (within a point), when no window Margin hosts is there too. Nil: its window
    // unknown or gone, none there, or more than one (never a guess).
    private func leftWindowByPlace(_ entry: HostMarker.SafariWindow, _ listed: [(id: Int, bounds: CGRect)]) -> Int? {
        guard let number = entry.number, let place = sys.bounds(window: number), place.width > 0, place.height > 0 else { return nil }
        let there = listed.filter { HostLayout.near($0.bounds, place) }
        guard there.count == 1, let found = there.first else { return nil }
        let hostedThere = hosts.values.contains { $0.pid == entry.pid && $0.window != number && sys.bounds(window: $0.window).map { HostLayout.near($0, place) } == true }
        return hostedThere ? nil : found.id
    }

    // A hosted Safari window found among its copy's windows by its place, after its copy started again and its pages
    // couldn't tell (margin-core session/relearn.rs; the real Mac, 2026-12-20 17:40:41: a split's pane whose page was
    // in another window of that Safari too, kept stale, its pane "Couldn't open"): the one window its copy lists at the
    // window server's bounds of the hosted window (within a point), when no other window Margin hosts is there too.
    // Nil: not hosted, its window unread, the copy's list not had, none there, or more than one (never a guess).
    func copyWindowByPlace(_ id: HostID, profile: String) -> Int? {
        guard let h = hosts[id], !h.gone, h.window > 0, let place = sys.bounds(window: h.window), place.width > 0, place.height > 0,
              let listed = safariCopyWindows?(profile) else { return nil }
        let there = listed.filter { HostLayout.near($0.bounds, place) }
        guard there.count == 1, let found = there.first else { return nil }
        let hostedThere = hosts.values.contains { $0 !== h && !$0.gone && $0.window > 0 && sys.bounds(window: $0.window).map { HostLayout.near($0, place) } == true }
        return hostedThere ? nil : found.id
    }

    // ---- what the system says ----

    // An app heard as quit (NSWorkspace's termination notice, or its NSRunningApplication gone at a poll): quit only once
    // its process is gone by a second, independent read (`processRuns`: kill(pid, 0)). 2026-11-17, Maps (UIKit's), parked
    // with no window in any user Space, attempted termination and went on running; Margin took it for quit by the person,
    // forgot it had started it, and at its next open hosted the same process as "an app the person opened". Its process
    // still running: nothing changes (still hosted, still Margin's), said once. (The core's, host/gone.rs.)
    private func appQuit(_ pid: pid_t) {
        let runs = sys.processRuns(pid: pid)
        if !runs { bareGone(pid) } // (a pinned Safari: its saved settings checked at once)
        if !runs { versions[pid] = nil; safariFirstHosted[pid] = nil; minimizedOthers[pid] = nil; othersLeft[pid] = nil } // (its version read again for whatever runs as that pid next)
        let ids = hosts.values.filter { $0.pid == pid }.map(\.id.description).sorted()
        let said = core.saidQuit(pid: pid, runs: runs, ours: !ids.isEmpty || launched[pid] != nil, busy: busy)
        if said.kept {
            if said.say {
                Diagnostics.note("host: \(ids.isEmpty ? "pid \(pid)" : ids.joined(separator: ", ")): its app was said to have quit, its process \(pid) still runs: kept\(launched[pid] != nil ? ", still Margin's" : "")")
            }
            return
        }
        exited(pid)
        let late = lateQuits.removeValue(forKey: pid)
        if !runs, enteringSafari?.pid == pid { enteringSafari = nil } // (a Safari started ahead, gone before its window was asked)
        if actives.kept[pid] != nil || actives.touched[pid] != nil { actives.gone(pid); onKeptActive?(Set(actives.kept.keys)) }
        let gone = hosts.values.filter { $0.pid == pid }
        // (A host whose close goes on in the background: its own run finishes it.)
        // (A window a close revealed goes with its app.)
        for r in revealedWindows.values where r.pid == pid { forgetRevealed(r.window, why: "its app quit") }
        let oldLaunch = launched[pid]
        let wasLaunched = launched.removeValue(forKey: pid) != nil
        relaunchedPids.remove(pid)
        guard !gone.isEmpty || wasLaunched else { return }
        for host in gone {
            if !said.forget { continue } // the operation running decides (it quit it, or its waits fail)
            let wasShown = shown == host.id
            forgetMember(host, why: "its app quit")
            setHost(host.id, nil)
            core.resetTries(host: host.id.raw)
            if shown == host.id { shown = nil }
            sys.stopWatchingOpens(pid: pid)
            Diagnostics.note("host: \(host.id) quit, not by Margin")
            // (Its app carried out a quit Margin had asked for earlier (`lateQuits`), not the person's: the one shown, with
            // Margin or an app it hosts in front, opened again at once behind the loader; otherwise its row's next show
            // opens it anew.)
            if let late, late.identifies(oldLaunch), !quitting, case .app = host.target, host.role == .main, host.launchedByMargin,
               host.borrowed == nil {
                let front = sys.frontProcess() ?? sys.frontApp()
                let inFront = front == ProcessInfo.processInfo.processIdentifier || front == pid
                    || hosts.values.contains { $0.pid == front }
                guard wasShown, inFront, sys.currentSpace(onDisplayOf: marginSpace) == marginSpace else {
                    Diagnostics.note("host: \(host.id): its app carried out the quit Margin asked for before: opened anew at its row's next show")
                    emit(.quitByUser(host.id))
                    continue
                }
                Diagnostics.note("host: \(host.id): its app carried out the quit Margin asked for before, while shown: opened again")
                let id = host.id, target = host.target
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    let result = await self.serial(planned: true) { () -> HostResult in
                        guard !self.quitting, self.hosts[id] == nil, self.shown == nil else { return .failed(.superseded, "another item shown") }
                        return await self.openNow(target)
                    }
                    if case .failed = result { self.emit(.quitByUser(id)) }
                }
                continue
            }
            // (Its app may be starting itself again, an update's relaunch: waited on before its row is told.)
            if !quitting, case .app = host.target, host.role == .main, let old = host.borrowed ?? oldLaunch,
               old.pid == pid, old.launchedAt != nil, host.launchedByMargin || host.borrowed != nil {
                watchRelaunch(host.id, RelaunchWatch(old: old, target: host.target, ours: host.launchedByMargin, wasShown: wasShown))
            } else {
                emit(.quitByUser(host.id))
            }
        }
        saveMarker()
    }

    private func windowGone(_ host: Host) {
        // The assignment also applies to a future window opened from the Dock.
        // Drop it as soon as there are no remaining hosts of this launch.
        if assignments[host.pid] != nil {
            let pid = host.pid
            Task { await serial {
                guard !self.hosts.values.contains(where: { $0.pid == pid }) else { return }
                await self.releaseProcess(pid, window: nil)
                self.saveMarker()
            } }
        }
        // (A launch surface shown, gone with its app running, Margin's launch still: its document is what comes next, as
        // it does after Discord's updater's splash (the real Mac 2026-12-18 11:41:44, its document restored full screen in
        // a Space of its own, the screen taken there, its row closed): its item opened again, its document taken in.)
        // (Only with another window of its app's there already: a fixed-size app whose window the person closed isn't
        // opened again.)
        let document = host.launchSurface && (shown == host.id || host.phase == .shown) && !quitting && host.launchedByMargin &&
            launched[host.pid]?.identifies(sys.app(pid: host.pid)) == true &&
            (!hostable(pid: host.pid, excluded: { self.isHosted(window: $0) || $0 == host.window }).isEmpty ||
             sys.fullScreenSpaceOwners()?.contains { $0.key != marginSpace && $0.value == host.pid } == true)
        forgetMember(host, why: "its window closed")
        setHost(host.id, nil)
        core.resetTries(host: host.id.raw)
        if shown == host.id { shown = nil }
        saveMarker()
        Diagnostics.note("host: \(host.id): its window closed (its app still runs)\(document ? ": a launch surface, its document taken in next" : "")")
        guard document else { return emit(.windowClosed(host.id)) }
        let id = host.id, target = host.target, pid = host.pid
        Task { @MainActor [weak self] in
            guard let self else { return }
            let result = await self.serial(planned: true) { () -> HostResult in
                guard !self.quitting, self.hosts[id] == nil else { return .failed(.superseded, "opened meanwhile") }
                await self.marginSpaceBack(id, "as its document came", pid: pid)
                return await self.openNow(target)
            }
            switch result {
            case .shown: break
            case .failed(.superseded, _) where self.hosts[id] != nil: break
            default: self.emit(.windowClosed(id))
            }
        }
    }

    private func heard(_ code: Int32, pid: pid_t) {
        let what = code == HostCalls.openRequestCode ? "openRequest" : code == HostCalls.promotedCode ? "typeChanged" : ""
        guard !what.isEmpty else { return }
        for host in hosts.values where host.pid == pid {
            // (What's done: the core's, host/gone.rs `heard`.)
            switch core.heard(what, docked: host.docked, launchedByMargin: host.launchedByMargin, promoted: host.promoted) {
            case "outsideOpen":
                host.outsideOpens += 1
                Diagnostics.note("host: \(host.id): opened from outside (LaunchServices \(code)): kept hosted")
                emit(.outsideOpen(host.id))
                lookBroughtForward(pid, "LaunchServices \(code)")
                // (If the promotion arrived first, return to the Space showing the same window.)
                if host.promoted { revealPromoted(host) }
            case "readType":
                // (LaunchServices' 561 says its type changed, not to what: an iPad app quitting makes itself a background
                // app first, seen 2026-11-15 with FaceTime, the Dock saying "App background type did not change". A
                // promotion whose policy reads regular only later is the poll's.)
                switch sys.policy(pid: pid) {
                case .regular?: promote(host, why: "LaunchServices \(code)"); revealPromoted(host)
                case let p: Diagnostics.note("host: \(host.id): its type changed (LaunchServices \(code)), now \(p == .prohibited ? "a background app" : p == .accessory ? "still no Dock icon" : "unread")\(quitAsked.contains(pid) ? ", as it quits" : ""): not a Dock app")
                }
            default: break
            }
        }
    }

    // ---- the person's own open of an app it hosts (Tirth, 2026-12-07) ----

    // Its app opened by the person (LaunchServices' open request, or its app made the front one: the Dock, Spotlight,
    // ⌘-Tab, a notification) while its window is parked, shown before: looked at once what's under way is over (a show
    // of Margin's own has it shown by then), and Margin brought in front with its item (`broughtForward`) when the core
    // says so (host/gone.rs `to_margin`): its app still the front one, nothing of it in sight, no window of it outside
    // Margin (the same windows an open would find: macOS goes there). One look per app at a time; any other app: nothing.
    // When macOS has already activated a parked guest in the current
    // group, selecting its row must not activate Margin over it.
    func groupAlreadyFront(_ id: HostID, shell: Int) -> Bool {
        guard shell == marginWindow, let host = hosts[id], host.phase == .parked,
              let d = host.direct, d.shell == shell, d.space == marginSpace,
              sys.currentSpace(onDisplayOf: d.space) == d.space,
              (sys.frontProcess() ?? sys.frontApp()) == host.pid else { return false }
        return verifiedPair(d, host)
    }

    private var forwardLooks: Set<pid_t> = []
    // An activation (not an open request) is looked at a moment later: as a hosted app quits or its last window closes,
    // macOS makes another app the front one, a parked guest among them, and that's not the person opening it (the real
    // Mac 2026-12-18 00:14:35: Notes quit from outside, Reminders made the front one 9 ms before the quit was heard,
    // taken for an open, its show failed and it left full screen).
    private func lookBroughtForward(_ pid: pid_t, _ why: String, activation: Bool = false) {
        // (An app's window only: a browser's activations, many, never queue a look.)
        func parkedApp(_ h: Host) -> Bool {
            guard h.pid == pid, h.phase == .parked, h.everShown, case .app = h.target else { return false }
            return true
        }
        guard !forwardLooks.contains(pid), let parked = hosts.values.first(where: parkedApp) else { return }
        forwardLooks.insert(pid)
        let id = parked.id
        Task {
            if activation { await self.sys.sleep(self.options.lookEvery * 4) }
            await self.serial {
                defer { self.forwardLooks.remove(pid) }
                guard let host = self.hosts[id] else { return }
                if activation {
                    let quitting = self.hosts.values.filter { $0.pid != pid && $0.direct != nil && !self.sys.processRuns(pid: $0.pid) }
                    if self.sys.now() - self.memberWentAt < 1.5 || !quitting.isEmpty {
                        Diagnostics.note("host: \(id): its app made the front one by macOS as a hosted app went\(quitting.isEmpty ? "" : " (\(quitting.map(\.id.description).joined(separator: ", ")))"): left as it is")
                        return
                    }
                }
                var isApp = false
                if case .app = host.target { isApp = true }
                let front = (self.sys.frontProcess() ?? self.sys.frontApp()) == pid
                let visible = self.hosts.values.contains { $0.pid == pid && $0.phase == .shown }
                // A window of it outside Margin: one Margin doesn't host on a Space that isn't Margin's or a hosted window's
                // own. One in no Space (an off-screen or helper window, the window server lists none) isn't (real Mac
                // 2026-12-07: Notes' and Music's such windows left every Dock click to macOS).
                var outsideNote = ""
                var outside = false
                if isApp && front && !visible {
                    let others = self.hostable(pid: pid) { self.isHosted(window: $0) }.map { (number: $0.number, spaces: self.sys.spaces(window: $0.number)) }
                    if let n = self.core.outsideWindow(others, margin: [self.marginSpace]) {
                        outside = true
                        let spaces = others.first { $0.number == n }?.spaces
                        outsideNote = " (window \(n), Spaces \(spaces.map { "\($0)" } ?? "unread"))"
                    }
                }
                guard margin_host_to_margin(isApp, true, host.phase == .parked && host.everShown, front, visible, outside) else {
                    if outside { Diagnostics.note("host: \(id): its app opened by the person (\(why)) with a window of it outside Margin\(outsideNote): left to macOS") }
                    return
                }
                Diagnostics.note("host: \(id): its app opened by the person (\(why)), its window parked: Margin brought in front with it")
                self.emit(.broughtForward(id))
            }
        }
    }

    // Margin's window `window` on the current Space of its display: its Space made current when another is (an app it
    // hosts opened by the person on another Space, a Desktop: they're taken to it). True: current now.
    func showSpace(of window: Int) -> Bool {
        guard let space = sys.spaces(window: window)?.first else { return false }
        if sys.currentSpace(onDisplayOf: space) == space { return true }
        return sys.setCurrentSpace(space)
    }

    private func promote(_ host: Host, why: String) {
        host.promoted = true
        Diagnostics.note("host: \(host.id): now a normal app with a Dock icon (\(why)): kept hosted")
        emit(.promoted(host.id))
    }

    // Closed for a fresh launch with the next Dock policy, unsaid to the session. Margin made
    // the front app first when its app is: macOS gives the activation to another app as the front one quits, and the
    // display goes where that one's windows are (the real screen, 2026-12-07 20:36:59: Finder, the Desktop, 0.8 s
    // there until the new instance was shown).
    private func redockClose(_ host: Host, why: String) async {
        if marginWindow != 0, (sys.frontProcess() ?? sys.frontApp()) == host.pid {
            let taken = makeMarginFront(window: marginWindow)
            Diagnostics.note("host: \(host.id): its app in front as it's quit to be opened again: Margin made the front app first\(taken ? "" : " (not taken)")")
        }
        await closeNow(host.id, why: why, quiet: true)
    }

    // An outside open can carry a document, including when the only window so far
    // is a chooser. Preserve the process and let the observer adopt the new window.
    private func revealPromoted(_ host: Host) {
        guard shown == host.id, case .app = host.target,
              core.revealPromoted(isApp: true, windowMode: host.mode == .window, launchedByMargin: host.launchedByMargin,
                                  docked: host.docked, promoted: host.promoted, openedFromOutside: host.outsideOpens > 0) else { return }
        let id = host.id
        Task {
            await self.serial {
                guard self.hosts[id] === host, self.shown == id, self.alone(id), !self.quitting,
                      self.marginWindow != 0 else { return }
                if !self.showSpace(of: self.marginWindow) {
                    Diagnostics.note("host: \(id): Margin's Space couldn't be made the current one")
                }
            }
        }
    }


    // ---- dead tiles and Spaces ----

    // A window someone still owns: listed, its owner a running app (a closed window's placeholder is the window
    // server's own, and no running app's).
    private func liveWindow(_ window: Int?) -> Bool {
        guard let window, let owner = sys.windowOwner(window) else { return false }
        return sys.app(pid: owner) != nil
    }

    // Full-screen Spaces nobody owns any more whose tiles hold no live window (a Margin Space a quit or a crash left
    // listed: the real Mac, 2026-11-28, four "Fullscreen" in Mission Control, each with closed Safari windows'
    // placeholders and nothing else), never Margin's own or a host's: swept by the helper.
    private var heldLeftovers: [UInt64] = []
    private func destroyDeadSpaces(_ when: String) async {
        guard let unowned = sys.unownedFullScreenSpaces(), !unowned.isEmpty else { return }
        // On 27.3 WindowManager rejects another process's bridged destroy and the window server ignores a direct one:
        // the leftovers are handed to the helper (SpaceSweep.swift), which takes each over and exits. Never one shown on
        // its display (the Desktop isn't switched to), never Margin's own or a host's, never one with a live window.
        let ours: Set<UInt64> = [marginSpace]
        func candidate(_ space: UInt64) -> Bool {
            !ours.contains(space) && sys.currentSpace(onDisplayOf: space) != space &&
                !(sys.tiles(of: space) ?? []).contains { liveWindow(sys.tileWindow($0)) }
        }
        let candidates = unowned.sorted().filter(candidate)
        // (One still holding a closed window's placeholder tile can't be removed: taken over, it stays listed, and
        // nothing an app sends removes the tile (decisions/2026-12-18-placeholder-tiles.md). Two or more: the
        // helper gathers their tiles into one Space of its own first, then sweeps the emptied ones with the empty
        // ones: one leftover is left, holding them all. One alone is left as it is, said once.)
        let held = candidates.filter { !(sys.tiles(of: $0) ?? []).isEmpty }
        let dead = candidates.filter { !held.contains($0) }
        let gathering = held.count >= 2 ? held : []
        if !held.isEmpty, held != heldLeftovers {
            heldLeftovers = held
            Diagnostics.note("host: leftover full-screen Spaces \(when) holding placeholder tiles of closed windows, which macOS keeps until the person logs out: \(held.map(String.init).joined(separator: ", "))\(gathering.isEmpty ? "" : ": gathered into one")")
        }
        let sweep = (dead + gathering).sorted()
        guard !sweep.isEmpty else { return }
        let ran = await sys.sweepSpaces(sweep)
        var removed: [UInt64] = []
        for space in sweep where await wait(options.destroyWait, { self.sys.spaceExists(space) == false }) { removed.append(space) }
        let kept = sweep.filter { !removed.contains($0) }
        Diagnostics.note("host: leftover full-screen Spaces \(when): \(removed.count) of \(sweep.count) removed (\(removed.map(String.init).joined(separator: ", ")))\(kept.isEmpty ? "" : "; still listed \(kept.map(String.init).joined(separator: ", "))")\(ran ? "" : " (the sweep didn't finish)")")
        if !gathering.isEmpty {
            let left = (sys.unownedFullScreenSpaces() ?? []).filter { candidate($0) && !(sys.tiles(of: $0) ?? []).isEmpty }.sorted()
            heldLeftovers = left
            Diagnostics.note("host: leftover full-screen Spaces \(when): \(gathering.count) holding placeholder tiles, \(left.count) now (\(left.map(String.init).joined(separator: ", ")))")
        }
    }

    // ---- leftover Spaces holding only placeholders: the Dock's exit, under the cover ----

    // The leftovers the Dock's exit may take away now, beside Margin's Space `space` (decisions/2026-12-18-leftover-
    // space-exit.md): every check of the sweep's (`destroyDeadSpaces`): listed, full screen, owned by nobody, never
    // Margin's own, not the one shown on its display (Margin's Space is: the person is looking at Margin, nothing else),
    // and every tile a placeholder (a window, owned by no running app: never a Space with a live window). Read again
    // right before each is made current. `trying`: made current again after the screen was taken from it, whichever
    // Space its display shows (the leftover, or the one that took it).
    private func placeholderLeftover(_ leftover: UInt64, beside space: UInt64, trying: Bool = false) -> Bool {
        guard leftover != space, sys.spaceExists(leftover) == true, sys.spaceType(leftover) == ManagedSpace.fullScreenType,
              sys.unownedFullScreenSpaces()?.contains(leftover) == true, trying || sys.currentSpace(onDisplayOf: leftover) == space,
              let tiles = sys.tiles(of: leftover), !tiles.isEmpty else { return false }
        return tiles.allSatisfy { tile in sys.tileWindow(tile).map { $0 > 0 && !liveWindow($0) } ?? false }
    }
    private func placeholderLeftovers(beside space: UInt64) -> [UInt64] {
        (sys.unownedFullScreenSpaces() ?? []).sorted().filter { placeholderLeftover($0, beside: space) }
    }

    // Margin's window `window` going into full screen (its first entry, from macOS's slide: MarginWindowController
    // `onFirstEntry`; a later one once it's in: `onEnteredFullScreen`), `space` its full-screen Space once it's there:
    // each leftover beside it holding only placeholder tiles, which nothing else removes and which outlives its owner
    // until logout (decisions/2026-12-18-placeholder-tiles.md), taken away by the Dock's exit (DockTiles.swift
    // `DockExit`), the person seeing Margin's cover and live page meanwhile, never the leftover:
    // - only before a hosted window is shown, with a cover drawn above the transitions. A bare
    //   freeze expires before a stalled Dock exit returns. A delayed retry once took an entire
    //   restored split off its active Space (2026-12-20). Leave it for the next entry instead.
    // - the leftover made current (the Dock refuses any other), `leftoverSettle`, then the exit with Margin's Space to
    //   go to after: the Dock slides back to it under the cover and the leftover goes. The screen taken to another Space
    //   meanwhile (macOS gives the front to another app as Margin's windows leave the screen, and that app's window
    //   ordered in elsewhere has the Dock switch to it): made current again, `leftoverTries` times at most;
    // - refused, or not gone within `leftoverGoneWait`: Margin's Space made current again; two or more refused are
    //   handed to the sweep helper to gather into one (`destroyDeadSpaces`' gathering), said.
    // Through `serial`, after the launch's sweep (which gathers two or more into one first) and before the item the
    // window shows again at launch, which the page asks for during the slide (with an app shown through the page area
    // no cover is possible): queued at the slide's start, waited for. Nothing queued when no leftover holds only
    // placeholders (one read). Margin started in the background with no window: nothing until its window's entry.
    var exitsLeftovers: Bool { options.leftoverExit && sys.exitsLeftovers }
    private var leftoverExitQueued = false
    func exitLeftovers(marginWindow window: Int, marginSpace space: @escaping @MainActor () -> UInt64?, shown: @escaping @MainActor () -> Bool) async {
        guard exitsLeftovers, window > 0, !quitting, !leftoverExitQueued, self.shown == nil, !liveOn, anyPlaceholderLeftover() else { return }
        leftoverExitQueued = true
        defer { leftoverExitQueued = false }
        await serial {
            await self.exitLeftoversNow(window, space, shown)
        }
    }
    // Whether any leftover, on any display, holds only placeholders (Margin's Space not known yet).
    private func anyPlaceholderLeftover() -> Bool {
        (sys.unownedFullScreenSpaces() ?? []).contains { leftover in
            leftover != marginSpace && sys.currentSpace(onDisplayOf: leftover) != leftover &&
                (sys.tiles(of: leftover)).map { !$0.isEmpty && $0.allSatisfy { t in sys.tileWindow(t).map { $0 > 0 && !liveWindow($0) } ?? false } } == true
        }
    }

    private func exitLeftoversNow(_ window: Int, _ spaceOf: @escaping @MainActor () -> UInt64?, _ shown: @escaping @MainActor () -> Bool) async {
        guard !quitting, self.shown == nil, !liveOn, anyPlaceholderLeftover() else { return }
        var space: UInt64 = 0
        guard await wait(options.leftoverShownWait, {
            guard shown(), let s = spaceOf(), s > 0 else { return false }
            space = s
            return true
        }), !quitting, self.shown == nil, !liveOn else {
            Diagnostics.note("host: leftover full-screen Spaces holding only placeholder tiles: Margin's window \(window) not shown in full screen within \(options.leftoverShownWait) s: left for its next entry")
            return
        }
        // (Read again once shown: the person may have gone to another Space meanwhile.)
        let found = placeholderLeftovers(beside: space)
        guard !found.isEmpty, sys.currentSpace(onDisplayOf: space) == space, !sys.screenAway() else { return }
        Diagnostics.note("host: leftover full-screen Spaces \(found.map(String.init).joined(separator: ", ")) holding only placeholder tiles: Margin's window \(window) shown in full screen in \(space): the Dock's exit under the screen's cover")
        guard let (gone, refused) = await exitUnderCover(found, window, space) else { return }
        // (The fallback, the cover down: two or more the exit didn't take, still holding only placeholders, gathered
        // into one by the sweep helper, as at launch.)
        let left = refused.filter { placeholderLeftover($0, beside: space) }
        Diagnostics.note("host: leftover full-screen Spaces holding only placeholder tiles: \(gone.count) of \(found.count) taken away by the Dock's exit\(left.isEmpty ? "" : "; \(left.map(String.init).joined(separator: ", ")) still listed\(left.count >= 2 ? ": handed to the sweep to gather into one" : "")")")
        if left.count >= 2 {
            _ = await sys.sweepSpaces(left)
            let still = placeholderLeftovers(beside: space)
            heldLeftovers = still
            Diagnostics.note("host: leftover full-screen Spaces after the gathering: \(still.count) holding placeholder tiles (\(still.map(String.init).joined(separator: ", ")))")
        } else if !gone.isEmpty {
            heldLeftovers = heldLeftovers.filter { !gone.contains($0) }
        }
    }

    private func exitUnderCover(_ found: [UInt64], _ window: Int, _ space: UInt64) async -> (gone: [UInt64], refused: [UInt64])? {
        // (The cover is over the Margin window the engine knows: this one, for this operation, if none or another.)
        let before = marginWindow
        marginWindow = window
        defer { if marginWindow == window { marginWindow = before } }
        guard holdCover() else { return nil }
        defer { releaseCover() }
        guard coverAbove else { return nil }
        if let drawn = screenCoverDrawn, !drawn() {
            guard await wait(Self.coverRevealMax, every: 1.0 / 120, drawn) else { return nil }
        }
        guard coverAbove, shown == nil, !liveOn else { return nil }
        var gone: [UInt64] = [], refused: [UInt64] = []
        for leftover in found.prefix(options.leftoverExitLimit) {
            // (Every check again, right before it's made current; the person still on Margin's Space.)
            guard !quitting, !sys.screenAway(), sys.currentSpace(onDisplayOf: space) == space, coverAbove else { break }
            guard placeholderLeftover(leftover, beside: space) else { continue }
            let t0 = sys.now()
            var answer: Bool?, made = false, tries = 0, stalled = false, out: [UInt64] = []
            while tries < options.leftoverTries, coverAbove, !quitting, !sys.screenAway() {
                tries += 1
                guard let from = sys.currentSpace(onDisplayOf: space) else { break }
                if from != leftover {
                    guard sys.makeCurrent(leftover, hiding: from) else { break }
                }
                made = true
                await sys.sleep(options.leftoverSettle)
                answer = nil
                // (Each tile in turn while it's current: the Dock takes out the one it's given, its placeholder window
                // gone with it, and the Space goes with its last; the real Mac 27.3, 2026-12-18 12:11:13: Discord's of
                // two taken out, Slack's left in it.)
                while coverAbove, !quitting, !sys.screenAway(), sys.currentSpace(onDisplayOf: space) == leftover, let tile = sys.tiles(of: leftover)?.first,
                      let placeholder = sys.tileWindow(tile) {
                    answer = sys.exitLeftover(leftover, tile: tile, window: placeholder, goto: space)
                    guard answer == true else { break }
                    let left = await wait(options.leftoverGoneWait, {
                        self.sys.spaceExists(leftover) == false || self.sys.tiles(of: leftover)?.contains(tile) == false
                    })
                    guard left else { stalled = true; break }
                    out.append(tile)
                    // (Gone with it: done. Another tile still in it, every one still a placeholder: its next.)
                    guard sys.spaceExists(leftover) != false else { break }
                    answer = nil
                    guard placeholderLeftover(leftover, beside: space, trying: true), coverAbove else { break }
                    tries = 0
                }
                if answer == true || stalled { break }
                if answer == false, sys.currentSpace(onDisplayOf: space) == leftover {
                    _ = await wait(options.leftoverSwitchWait, { self.sys.currentSpace(onDisplayOf: space) != leftover })
                }
                // (Refused, or the screen taken to another Space before the exit: macOS gave the front to another app
                // as Margin's windows left the screen, and that app's window ordered in elsewhere had the Dock switch
                // to it, the Dock refusing while it switched (12:11:12.891), that switch waited for (`leftoverSwitchWait`).
                // Made current again, the leftover checked again, while the screen is still held and its time lasts.)
                let on = sys.currentSpace(onDisplayOf: space).map(String.init) ?? "none"
                let again = tries < options.leftoverTries && !quitting && !sys.screenAway() && coverAbove &&
                    sys.spaceExists(leftover) != false && placeholderLeftover(leftover, beside: space, trying: true)
                Diagnostics.note("host: leftover full-screen Space \(leftover): \(answer == false ? "the Dock's exit refused, the screen on \(on)" : "the screen taken to \(on) before the Dock's exit") (try \(tries))\(again ? ": made current again" : "")")
                if !again { break }
            }
            guard made else {
                Diagnostics.note("host: leftover full-screen Space \(leftover): not made current: left")
                refused.append(leftover)
                continue
            }
            let went = answer == true && !stalled ? await wait(options.leftoverGoneWait, {
                self.sys.spaceExists(leftover) == false && self.sys.currentSpace(onDisplayOf: space) == space
            }) : false
            let tiles = out.map(String.init).joined(separator: ", ")
            if went {
                gone.append(leftover)
                Diagnostics.note("host: leftover full-screen Space \(leftover) (placeholder tile\(out.count == 1 ? "" : "s") \(tiles)) taken away by the Dock's exit under the screen's cover in \(Int((sys.now() - t0) * 1000)) ms\(tries > 1 ? " (try \(tries))" : ""), Margin's Space \(space) current again")
            } else {
                refused.append(leftover)
                Diagnostics.note("host: leftover full-screen Space \(leftover): the Dock's exit \(answer == nil ? "not sent or unanswered" : answer == true ? "accepted, but the Space still listed or Margin's Space not current after \(options.leftoverGoneWait) s" : "refused")\(out.isEmpty ? "" : " (placeholder tile\(out.count == 1 ? "" : "s") \(tiles) taken out of it)")")
            }
            // (Back on Margin's Space whatever happened: the Dock's `gotospace` does it, or this.)
            // By the Dock's own change while the leftover is still the current one: left by the window server's selection it
            // stays drawn, its placeholders over every Desktop until the Dock next leaves it (the real Mac, 2026-12-22).
            if sys.currentSpace(onDisplayOf: space) == leftover, coverAbove, sys.spaceExists(leftover) != false {
                let way = await swipeAcross(to: space, from: leftover)
                if way.at == space { Diagnostics.note("host: leftover full-screen Space \(leftover): left by the Dock's own change, no longer drawn (\(way.asked) asked)") }
            }
            if let now = sys.currentSpace(onDisplayOf: space), now != space {
                let back = sys.makeCurrent(space, hiding: now)
                let there = back ? await wait(options.leftoverGoneWait, { self.sys.currentSpace(onDisplayOf: space) == space }) : false
                Diagnostics.note("host: Margin's Space \(space) made current again after the leftover's exit (from \(now)): \(there ? "done" : "not done")")
                if !there { break }
            }
        }
        if !gone.isEmpty { await sys.sleep(options.leftoverAfter) }
        return (gone, refused)
    }

    // ---- all panes active (PanesActive.swift) ----
    // Never through `serial`: a front change re-asserts the split's other panes at once, whatever operation runs.

    // Margin's hosting window's split as the pane click tap is told it (nil: none shown on the current Space).
    // Only its panes' windows, apps and roles and its focused window count (a drag's rects every frame: nothing).
    func panesShown(_ scene: PaneClickScene?) {
        let next = scene.map { s in PaneClickScene(panes: s.panes.map { PaneClickScene.Pane(rect: .zero, pid: $0.pid, window: $0.window, card: $0.card) }, focused: s.focused) }
        guard next != activeScene else { return }
        activeScene = next
        queueActives()
    }

    // An app made the front one (NSWorkspace's activation, the tap's focus): counted only if it is the window server's
    // front process now (a record's activation is never the window server's).
    func frontChanged(_ pid: pid_t?) {
        if let pid {
            lookBroughtForward(pid, "its app made the front one", activation: true)
            uncoverDesktop(for: pid)
        }
        // (A cut pane's app made the front one some other way (⌘-Tab, the app itself): macOS raised its window over a pane
        // it lies under: the order put right again, its keys kept without a raise. Only then: one read of the window list,
        // nothing for any other app or a cut pane still behind (Margin's own focus without a raise).)
        if let pid, visibleHosts.contains(where: { $0.pid == pid && overPaneItLiesUnder($0) }) { Task { _ = await self.repairCutOrder(pid) } }
        // (No split shown and nothing kept: nothing, whatever app comes in front.)
        guard activeScene != nil || !actives.kept.isEmpty, sys.keepsPanesActive || !actives.kept.isEmpty else { return }
        if let pid, (sys.frontProcess() ?? sys.frontApp()) == pid { actives.heardFront(pid) }
        queueActives()
    }

    // `h`'s window raised over `below`'s (overlapping: a neighbour over a cut pane lying under it, a cut pane over another
    // lying under it). Its activation must be a real one for AppKit to raise its window: not kept active by records (let
    // go first; PanesActive keeps it again later), and not the front app already (the front handed to `below` first,
    // without a raise): the sequence the real screen took, 2026-11-21/22. Its app raises its window as it takes the
    // activation, on its own thread: the keys moved on before then and it never does (2026-11-22: a neighbour activated
    // and the keys back 10 ms later, its window still under, eight tries). Waited for until the window server shows it
    // over, `orderWait` at most; unread: not waited for.
    private func raiseOver(_ h: Host, _ below: Host) async -> Bool {
        if let w = actives.kept[h.pid] { sys.releaseActiveNow([PaneWindow(pid: h.pid, window: w)]) }
        if (sys.frontProcess() ?? sys.frontApp()) == h.pid { _ = sys.focusWithoutRaise(pid: below.pid, window: below.window) }
        let ok = await front(h)
        _ = await wait(options.orderWait, every: options.memberEvery) { self.windowBehind(below.window, h.window) ?? true }
        return ok
    }
    // Whether a visible cut pane's window is over a pane it lies under (the window server's order; `list`: an on-screen
    // list already read, the poll's; nil: read now). False: it isn't, it lies under none, or unread.
    private func overPaneItLiesUnder(_ h: Host, list: [Int]? = nil) -> Bool {
        if let list { return versioned { core.overUnder(h.handle, list) } }
        return lyingUnder(h).contains { windowBehind($0.window, h.window) == true }
    }
    // A visible cut pane of `pid`'s app whose window is over a pane it lies under now, nil: none.
    private func cutWindowOver(_ pid: pid_t) -> Host? { visibleHosts.first { $0.pid == pid && overPaneItLiesUnder($0) } }
    // That cut pane put back under the panes it lies under, its keys kept without a raise (`frontVisible`). True: it was over.
    func repairCutOrder(_ pid: pid_t) async -> Bool {
        await serial(planned: true) {
            guard let h = self.cutWindowOver(pid) else { return false }
            // (A loop's guard: put back 3 times in 5 s and over again each time (the app raising it again), or 3 put-backs
            // in a row that didn't take (its neighbour's raise refused): left as it is, said once, and not tried again
            // until its window is seen behind them (the poll) or it leaves the split. Never a few tries every 5 s for good.)
            switch self.core.spend(h.handle, .cutRepair, now: self.sys.now(), guarded: self.options.loopGuard) {
            case .go: break
            case .held(let until):
                Diagnostics.note("host: \(h.id): put back under the panes it lies under held: too many reactions this second across every host (\(Int(max(0, until - self.sys.now()) * 1000)) ms more)")
                return false
            case .say(_, let streak):
                Diagnostics.warn("host: \(h.id): " + (streak ? "put back under the panes beside it 3 times and it never went under: left as it is" : "put back under the panes beside it 3 times in 5 s and over them again: left as it is"))
                return false
            case .said: return false
            }
            Diagnostics.note("host: \(h.id): its app came in front some other way, its window over a pane it lies under: put back under it")
            await self.frontVisible()
            let took = self.cutWindowOver(pid) == nil
            let failed = self.core.repairTook(h.handle, took)
            if !took { Diagnostics.note("host: \(h.id): put back, still over the pane it lies under (\(failed) in a row)") }
            return true
        }
    }
    // (Seen behind the panes it lies under, or out of the split: its loop's guard reset.)
    private func cutOrderRight(_ h: Host) { core.cutOrderRight(h.handle) }

    var keptActive: Set<pid_t> { Set(actives.kept.keys) }
    var paneFronting: PaneFronting? { sys.paneFronting }
    var paneDelivery: PaneFronting? { sys.paneDelivery }
    // Margin itself made the window server's front process, `window` its window, as a person's click would (the menu bar
    // over an app with a Dock icon: MarginWindowController `barAtEdge`). AppKit's own activation is refused then (macOS's
    // cooperative activation: Margin isn't the active app, the person didn't act in it; 2026-11-28 on screen). True: taken.
    func makeMarginFront(window: Int) -> Bool { sys.makeFront(pid: ProcessInfo.processInfo.processIdentifier, window: window) }

    private func queueActives() {
        guard sys.keepsPanesActive || !actives.kept.isEmpty else { return } // (off with nothing kept: nothing at all)
        guard options.activesCoalesced else { return stepActives() }
        guard !activeQueued else { return }
        activeQueued = true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.activeQueued = false
            self.stepActives()
        }
    }

    // One step of the keeper over the scene, the window server's front app and what's hosted; its records sent off the
    // main thread (RealHostSystem's queue); a let-go waiting for its grace stepped again then (no timer otherwise).
    func stepActives() {
        activeDue?.cancel()
        activeDue = nil
        let touched = actives.touched, kept = actives.kept
        let actions: [PanesActiveKeeper.Action]
        if quitting || !sys.keepsPanesActive {
            actions = actives.releaseAll(why: quitting ? "Margin quits" : "panes active off")
        } else {
            let scene = activeScene
            let front = sys.frontProcess() ?? sys.frontApp()
            actions = actives.step(panes: scene?.panes ?? [], focused: scene?.focused, front: front, margin: ownPid,
                                   hosted: { pid in self.hosts.values.contains { $0.pid == pid } },
                                   allowed: { p in !self.core.exitsHas(p.pid) && self.hosts.values.contains { $0.window == p.window && $0.pid == p.pid && $0.phase == .shown } },
                                   ending: { pid in self.core.exitsHas(pid) || self.quitAsked.contains(pid) }, now: sys.now())
        }
        for a in actions {
            switch a {
            case .keep(let w): sys.keepActive(w)
            case .move(let w, let from): sys.moveActive(w, from: from)
            case .release(let w, _): sys.releaseActive(w)
            }
        }
        if !actions.isEmpty { sayActives(actions) }
        if actives.touched != touched { saveMarker() }
        if actives.kept != kept { onKeptActive?(Set(actives.kept.keys)) }
        if let due = actives.due {
            let item = DispatchWorkItem { [weak self] in self?.stepActives() }
            activeDue = item
            DispatchQueue.main.asyncAfter(deadline: .now() + max(0.01, due - sys.now()), execute: item)
        }
    }

    // Every app kept let go at once, its records sent before this returns (Margin quits or ends).
    func releaseActivesNow(why: String) {
        activeDue?.cancel()
        activeDue = nil
        let actions = actives.releaseAll(why: why)
        guard !actions.isEmpty else { return }
        sys.releaseActiveNow(actions.compactMap { if case .release(let w, _) = $0 { return w }; return nil })
        sayActives(actions)
        saveMarker()
        onKeptActive?([])
    }

    // One line a step: what was kept, moved, let go (and why), and the app with the keys.
    private func sayActives(_ actions: [PanesActiveKeeper.Action]) {
        func name(_ w: PaneWindow) -> String { hosts.values.first { $0.window == w.window }.map { "\($0.id)" } ?? "pid \(w.pid)" }
        let parts = actions.map { a -> String in
            switch a {
            case .keep(let w): return "\(name(w)) kept active (its \(w))"
            case .move(let w, let from): return "\(name(w)) kept active by its \(w) (was window \(from))"
            case .release(let w, let why): return "\(name(w)) let go (\(why); its \(w))"
            }
        }
        let front = sys.frontProcess() ?? sys.frontApp()
        let keys = front.flatMap { f in hosts.values.first { $0.pid == f }.map { "\($0.id)" } } ?? front.map { "pid \($0)" } ?? "unread"
        Diagnostics.note("panes active: " + parts.joined(separator: "; ") + " (the keys: \(keys); \(actives.kept.count) kept)")
    }

    // After a crash: each app the marker says was kept active, still that launch (`ours`: the core's recovery plan), not
    // the front one, and still taking itself for the active app (AppKit's word; unread: taken as so), deactivated
    // (host/recovery.rs `releases_kept`). Their count.
    private func releaseCrashedActives(_ list: [HostMarker.Kept], ours: [Bool]) async -> Int {
        var n = 0
        for (k, ours) in zip(list, ours) where ours {
            let front = (sys.frontProcess() ?? sys.frontApp()) == k.pid
            guard core.recoveryReleasesKept(front: front, active: front ? nil : await sys.appActive(pid: k.pid)) else { continue }
            sys.releaseActiveNow([PaneWindow(pid: k.pid, window: k.window)])
            n += 1
        }
        if !list.isEmpty { Diagnostics.note("panes active: a crashed Margin kept \(list.count) app\(list.count == 1 ? "" : "s") active: \(n) let go (deactivated), \(list.count - n) gone, in front or not active") }
        return n
    }

    // ---- the crash marker ----

    private func saveMarker() {
        announceHosted()
        guard let markerURL else { return }
        var m = HostMarker(pid: ownPid, marginSpace: hosts.isEmpty && closingHosts.isEmpty && leftWindows.isEmpty ? nil : marginSpace)
        if !assignments.isEmpty { m.assignments = assignments.values.sorted { $0.pid < $1.pid } }
        m.apps = launched.values.sorted { $0.pid < $1.pid }.map {
            HostMarker.App(pid: $0.pid, bundleId: $0.bundleId, launchedAt: $0.launchedAt, quitAsked: quitting && quitAsked.contains($0.pid) ? true : nil)
        } + core.exitsAll().map { HostMarker.App(pid: $0.app.pid, bundleId: $0.app.bundleId, launchedAt: $0.app.launchedAt, quitAsked: true) }
          + nextBuildsSafari.values.filter { launched[$0.pid] == nil && sys.processRuns(pid: $0.pid) }.sorted { $0.pid < $1.pid }
              .map { HostMarker.App(pid: $0.pid, bundleId: $0.bundleId, launchedAt: $0.launchedAt) }
        // (A host whose close goes on in the background too: given back by the next launch's recovery after a crash.)
        m.windows = (Array(hosts.values) + closingHosts.values).sorted { $0.window < $1.window }.map(markerWindow) + leftWindows
        m.leftSafariWindows = leftSafariWindows.isEmpty ? nil : leftSafariWindows
        // (All panes active: apps sent active, for the next launch to let go after a crash.)
        if !actives.touched.isEmpty {
            m.keptActive = actives.touched.sorted { $0.key < $1.key }.map { pid, window in
                let app = sys.app(pid: pid)
                return HostMarker.Kept(pid: pid, window: window, bundleId: app?.bundleId, launchedAt: app?.launchedAt)
            }
        }
        if m.isEmpty { try? FileManager.default.removeItem(at: markerURL); return }
        if !m.write(markerURL) {
            Diagnostics.warn("host: the crash marker wasn't written")
        }
    }

    // A host as the marker has it: what giving its window back needs after a crash.
    private func markerWindow(_ h: Host) -> HostMarker.Window {
        var w = HostMarker.Window(number: h.window, pid: h.pid, ownSafariWindow: h.madeByMargin, safariWindow: h.safariWindow, profile: h.profile, appLaunchedAt: h.safariWindow == nil ? nil : sys.app(pid: h.pid)?.launchedAt)
        if h.mode == .window || h.personApp || h.directHome != nil || h.frameChanged {
            w.mode = h.mode
            w.bundleId = h.bundleId
            w.personApp = h.personApp
            w.appLaunchedAt = h.appLaunchedAt
            w.frame = h.original
            w.frameChanged = h.frameChanged
            w.resizable = h.resizable
        }
        if h.mode == .window || h.personApp || h.directHome != nil || h.frameChanged { w.originalSpace = h.originalSpace }
        return w
    }

    private func recoverNow() async {
        guard let markerURL, let m = HostMarker.read(markerURL) else { return }
        let started = sys.now()
        // Which records are still ours and what's done about each (the core's host/recovery.rs): each record as facts,
        // with what runs as its pid now (a pid used again by another app or launch is never taken for it).
        func running(_ pid: Int32) -> Any { sys.app(pid: pid).map { ["bundle": $0.bundleId, "launchedAt": coreOptional($0.launchedAt)] as [String: Any] } ?? NSNull() }
        let facts: [String: Any] = [
            "pid": Int(m.pid), "writerNow": running(m.pid), "ownPid": Int(ownPid), "ownBundle": coreOptional(Bundle.main.bundleIdentifier), "safariBundle": options.safariBundle,
            "apps": m.apps.map { ["pid": Int($0.pid), "bundle": $0.bundleId, "launchedAt": coreOptional($0.launchedAt), "quitAsked": $0.quitAsked == true, "now": running($0.pid)] as [String: Any] },
            "windows": m.windows.map { w in
                ["pid": Int(w.pid), "ownSafariWindow": w.ownSafariWindow, "copyWindow": w.safariWindow != nil, "personApp": w.personApp == true, "bundle": coreOptional(w.bundleId),
                 "appLaunchedAt": coreOptional(w.appLaunchedAt), "windowMode": w.mode == .window, "frame": w.frame != nil, "frameChanged": coreOptional(w.frameChanged), "now": running(w.pid)] as [String: Any]
            },
            "safariWindows": (m.leftSafariWindows ?? []).map { ["pid": Int($0.pid), "appLaunchedAt": coreOptional($0.appLaunchedAt), "now": running($0.pid)] as [String: Any] },
            "kept": (m.keptActive ?? []).map { ["pid": Int($0.pid), "bundle": coreOptional($0.bundleId), "launchedAt": coreOptional($0.launchedAt), "now": running($0.pid)] as [String: Any] },
            "leftSpaces": 0, "tiles": 0,
        ]
        guard let plan = core.recoveryPlan(facts) else { Diagnostics.warn("host: recovery: the crash marker's facts were refused (kept for the next launch)"); return }
        if plan.anotherMargins { return } // another Margin's, running
        var alive = plan.alive
        for entry in m.assignments ?? [] {
            let pid = entry.pid
            // A failed return can outlive the launch record. This permits
            // restoring the desktop only. The core still decides who may quit.
            guard entry.launch.identifies(sys.app(pid: pid)) else {
                alive.removeAll { $0 == pid }
                continue
            }
            let known = Set(m.windows.filter { $0.pid == pid }.map(\.number))
            assignments[pid] = entry
            await releaseProcess(pid, window: known.sorted().first)
            if assignments[pid] != nil || known.isEmpty {
                alive.removeAll { $0 == pid }
            } else if await !accountedWindows(pid, known: known) || !entry.launch.identifies(sys.app(pid: pid)) {
                // A document opened outside Margin after the crash can
                // belong to this exact same process.
                alive.removeAll { $0 == pid }
            }
        }
        let letGo = await releaseCrashedActives(m.keptActive ?? [], ours: plan.kept)
        var outOfFullScreen = 0, givenBack = 0
        for (w, act) in zip(m.windows, plan.windows) {
            if act.outOfFullScreen {
                if await sys.isFullScreen(pid: w.pid, window: w.number) == true {
                    _ = await sys.setFullScreen(pid: w.pid, window: w.number, false)
                    if await wait(options.exitWait, { await self.sys.isFullScreen(pid: w.pid, window: w.number) == false }) { outOfFullScreen += 1 }
                }
            }
            // A window-mode window, or the person's own: back in its Space, its frame as it was (before its app is quit
            // below, if Margin started it, so the app saves that frame).
            if act.giveBack, await giveBack(w, restoreFrame: act.restoreFrame, marginSpace: m.marginSpace) { givenBack += 1 }
            // A window a copy made for Margin in a Safari that keeps running: made normal and closed by that copy once it links.
            if let ext = w.safariWindow, act.closeLater {
                leftSafariWindows.append(HostMarker.SafariWindow(safariWindow: ext, profile: w.profile, pid: w.pid, appLaunchedAt: w.appLaunchedAt, number: w.number))
            }
        }
        for (entry, keep) in zip(m.leftSafariWindows ?? [], plan.safariWindows) where keep && !leftSafariWindows.contains(entry) {
            leftSafariWindows.append(entry)
        }
        // Asked all at once, then their exits waited for together (one wait, not one per app: the core's run). One still
        // running at the cap is left running (it didn't quit: unsaved work).
        let run = core.recoveryQuitBegin(alive, quitWait: options.quitWait, every: options.every)
        var quit = 0
        exits: while true {
            let step = core.recoveryQuitNext(run, now: sys.now(), live: alive.filter { sys.app(pid: $0) != nil })
            switch step["step"] as? String {
            case "quit":
                for pid in (step["pids"] as? [NSNumber] ?? []).map(\.int32Value) { _ = sys.terminate(pid: pid) }
            case "wait":
                await sys.sleep((step["every"] as? NSNumber)?.doubleValue ?? options.every)
            case "done":
                quit = (step["quit"] as? [NSNumber])?.count ?? 0
                break exits
            default:
                core.recoveryQuitEnd(run)
                quit = alive.filter { sys.app(pid: $0) == nil }.count
                break exits
            }
        }
        // Margin's old Space, if nothing owns it any more.
        let ownerless = Set(sys.ownerlessFullScreenSpaces() ?? [])
        var destroyed = 0
        if let space = m.marginSpace, sys.spaceType(space) == ManagedSpace.fullScreenType, ownerless.contains(space) {
            if let desktop = sys.desktop(onDisplayOf: space), sys.currentSpace(onDisplayOf: space) == space { _ = sys.setCurrentSpace(desktop) }
            if sys.destroyFullScreenSpace(space), await wait(options.destroyWait, { self.sys.spaceExists(space) == false }) { destroyed += 1 }
        }
        if let s = m.marginSpace, sys.spaceType(s) == ManagedSpace.fullScreenType, sys.spaceExists(s) == true, let r = sys.reserved(space: s), !r.isZero { _ = sys.reserve(.zero, space: s) }
        if assignments.isEmpty { try? FileManager.default.removeItem(at: markerURL) }
        else { saveMarker() }
        // Safari windows Margin asked for: closed by their copies now if linked, else kept in the marker for the poll.
        if !leftSafariWindows.isEmpty { await closeLeftSafariWindows() }
        // (Only apps asked to quit at Margin's last quit, nothing else left: that quit was clean, they were still finishing.)
        let asked = m.apps.filter { $0.quitAsked == true }
        if plan.cleanLastQuit {
            Diagnostics.note("host: \(asked.count) app\(asked.count == 1 ? "" : "s") asked to quit at Margin's last quit: \(alive.count) still running (asked again, \(quit) quit), in \(ms(since: started)) ms")
            return
        }
        Diagnostics.note("host: a marker from a Margin that didn't quit cleanly: \(m.apps.count) app\(m.apps.count == 1 ? "" : "s") (\(alive.count) still running, \(quit) quit), "
                         + (m.keptActive.map { "\($0.count) kept active (\(letGo) let go), " } ?? "")
                         + "\(m.windows.count) window\(m.windows.count == 1 ? "" : "s") (\(outOfFullScreen) out of full screen, \(givenBack) given back where they were), \(destroyed) Space\(destroyed == 1 ? "" : "s") destroyed, "
                         + "\(leftSafariWindows.count) Safari window\(leftSafariWindows.count == 1 ? "" : "s") Margin asked for still to close, in \(ms(since: started)) ms")
    }

    // A crashed run's window-mode window (or the person's own) at its recorded frame (its process's assignment released
    // above puts it back in its Space). True: at its frame (or its frame never changed); false: no Desktop to go back to,
    // or Accessibility doesn't see it.
    private func giveBack(_ w: HostMarker.Window, restoreFrame: Bool, marginSpace: UInt64?) async -> Bool {
        guard home(w.originalSpace, display: w.originalSpace ?? marginSpace) != nil else { return false }
        guard restoreFrame, let original = w.frame else { return true }
        func there() -> Bool { sys.bounds(window: w.number).map { HostLayout.near($0, original, within: options.tolerance) } ?? false }
        if there() { return true }
        let resizable = w.resizable ?? true
        if await sys.setFrame(pid: w.pid, window: w.number, original, size: resizable), await wait(options.windowPlaceWait, { there() }) { return true }
        Diagnostics.warn("host: recovery: a window-mode window's frame wasn't given back (Accessibility doesn't see it)")
        return false
    }

    // ---- helpers ----

    private func r(_ c: CGRect) -> String { "\(Int(c.minX)),\(Int(c.minY)) \(Int(c.width))×\(Int(c.height))" }

    // A window a browser's copy made for Margin (Safari's, Chrome's, Edge's): hosted as Safari's always were.
    private func isSafari(_ host: Host) -> Bool { host.target.copyWindow != nil }
    static func browserName(_ browser: String) -> String { browser == "edge" ? "Edge" : browser == "chrome" ? "Chrome" : browser }

    private func isHosted(window: Int) -> Bool { hosts.values.contains { $0.window == window } }

    private func emit(_ event: HostEvent) { activity(); onEvent?(event) }

    // ---- when it looks again (the hosting core's schedule.rs) ----

    // The last activity: an event, an operation's end, a correction, a notification heard (its next looks come fast for
    // a while: macOS's own changes land late).
    private(set) var lastActivity: Double?
    // Its next look wanted at once (a notification heard): the shell's read, now.
    var onWake: (() -> Void)?
    private func activity() { lastActivity = sys.now() }
    // A notification of a hosted app's: activity, and the shell's read now, at most one every `FAST` (its fast window
    // reads that often anyway), never during a drag (the window dragged says it moved and resized every frame: a poll for
    // each took the main thread from the drag's own writes, its p95 26-36 ms, 2026-11-18).
    private var lastWake = -Double.infinity
    private func heardSomething() {
        activity()
        guard margin_schedule_wake_due(sys.now(), lastWake, liveOn) else { return }
        lastWake = sys.now()
        onWake?()
    }
    // Something not settled: a read to confirm, an exit or a retry due, a drag, an operation running or queued, the late
    // watch after a show. The poll comes every 0.25 s until it is.
    // (Whether: the core's, host/evidence.rs `pending`; each fact read here.)
    var pollPending: Bool {
        core.pollPending(busy: busy || liveOn || reconcileQueued || quitting,
                         finishing: core.exitsCount() > 0 || !woken.isEmpty || !leftSafariWindows.isEmpty,
                         lateWatch: shown != nil && sys.now() - shownAt < options.lateWatch,
                         toConfirm: hosts.values.contains { $0.unread > 0 || $0.strays > 0 || $0.offScreenReads > 0 || $0.offPageReads > 0 || $0.gone || $0.phase == .preparing })
    }
    // Seconds until its next look (nil: none until an event), with `links` (a browser copy linked: the shell's keys).
    func nextPoll(links: Bool) -> Double? {
        core.nextPoll(hosting: hasHosts || hasLeftSafariWindows, links: links, pending: pollPending, activeFor: lastActivity.map { sys.now() - $0 })
    }

    private func fail(_ id: HostID, _ step: HostStep, _ reason: String) -> HostResult {
        Diagnostics.note("host: \(id): \(step.rawValue) failed: \(reason)")
        emit(.failed(id, step, reason))
        return .failed(step, reason)
    }

    private func ms(since t: Double) -> Int { Int(((sys.now() - t) * 1000).rounded()) }

    private func wait(_ seconds: Double, every: Double? = nil, _ done: () async -> Bool) async -> Bool {
        let until = sys.now() + seconds
        while true {
            if await done() { return true }
            if sys.now() >= until { return false }
            await sys.sleep(every ?? options.every)
        }
    }
}

// Whether the operation before one is over (`serial`'s `held`: set by a task of its own, read by the hold).
private final class TurnOver { var over = false }

// A moment waited for once (a close out of sight, its queue let go): passed once; whoever waits then or after goes on.
final class HostGate {
    private var passed = false
    private var waiting: [CheckedContinuation<Void, Never>] = []
    func pass() {
        guard !passed else { return }
        passed = true
        let all = waiting
        waiting = []
        for c in all { c.resume() }
    }
    func wait() async {
        if passed { return }
        await withCheckedContinuation { waiting.append($0) }
    }
}
