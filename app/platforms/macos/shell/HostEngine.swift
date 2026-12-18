// The host engine (docs/MARGIN-APP.md phase 3, "Mission Control" in its "Not solved yet"): another app's window
// shown in Margin's page area, as the test kit proved it on the real Mac (2026-11-15, /tmp/margin-toolbar-test/mc/mc8,
// mc10: real apps, macOS 27.2.1). A state machine over HostSystem, so every step and every fallback runs in the unit
// tests against a stand-in (shell/tests/host-tests.swift).
//
// Margin's window keeps its whole width (its own full-screen Space, nothing reserved at its edges, never a tile): the
// theme draws its frame around the page area, and the hosted window sits under Margin's window, in the page area, seen
// through it there (Margin's window in front of what it hosts, 2026-11-17: MarginWindowController `keepFront`).
//
// The first open of an app whose window can go full screen (`open`): the slow path, once per app, with Margin's loading
// animation in the page area (`loading`), each step timed in the log:
//   1. launch   an app is normally started with no Dock icon. Only system apps and the browser receive
//               AppKit defaults on the command line (HostSystem). An app already running (the
//               person opened it, its Dock icon) is hosted as it is: never started again, never quit, its Dock icon
//               left; its window given back exactly as it was when Margin stops hosting it. (Safari the person opened:
//               the person is asked first whether Margin restarts it with those arguments, margin-core
//               session/restart.rs; on Restart it's quit and started again here, `restartSafari`, Margin's from then
//               on; on Not now it's hosted as it is.) Safari: Margin asks its
//               own extension for a new window there (`requestSafariWindow`) and hosts only that window; Safari is
//               never restarted. The one shown before is parked first, so the loading animation is what's seen.
//   2. window   its main window (Safari: the new one Margin asked for, found by the window server: a new layer-0
//               window of Safari's pid. Accessibility lists only the current Space's windows, and a normal window
//               can't open in Margin's full-screen Space, so Safari's opens on a Desktop). An app the person opened
//               whose window Accessibility can't see (on another Space): found by the window server, its frame and
//               Space recorded, then brought into Margin's Space to be read. Its frame and Space are recorded before
//               anything moves it. The person's window already full screen in a Space of its own: left alone. One of an
//               app Margin started that came up in full screen in a Space of its own (restored so): placed from there
//               (steps 5-7), never brought into Margin's Space to be read.
//   3. full screen  AXFullScreen on (Safari's window: its copy's `setWindowState fullscreen`, Accessibility can't see
//               it); done once the window is in a full-screen Space of its own, as the window server reads it. Under
//               the freeze from the ask until macOS's jump to that Space is undone (the display set back to Margin's
//               Space): the only moment macOS would visibly change Spaces; the loading animation shows otherwise.
//               First tried early (`early`), under the same freeze: the new Space reserved as soon as it's listed
//               (~40 ms), the window moved into Margin's Space and that Space destroyed once macOS has brought the
//               window into it and switched to it (~600 ms; never before: moved on its page frame alone, the window
//               ended in no Space): steps 5-7 done then. Any doubt: this slow path, from the same ask.
//               An app's ask with nothing to show for it 1.5 s on (no new full-screen Space of its app, its AXFullScreen
//               not on) was refused: asked once more on its Desktop with its app in front, then failed (window mode,
//               tried again at its next show). Asked from where it is (an accessory app's window opens in Margin's
//               Space, and goes full screen from there); first onto its Desktop when it's in another app's full-screen
//               Space, and out of full screen first when it reads full screen with no Space of its own.
//   4. sidebar  (Safari, a window Margin made or a Safari Margin started) its own sidebar hidden by its View menu,
//               only while the hosted window is surely Safari's main one; Accessibility reads it only on the current
//               Space, so its own Space is made current a moment for it, under the freeze.
//   5. place    its own Space's four edges reserved (SLSSpaceSetEdgeReservation) so its window is the page area,
//               planned from the placement Margin's window gives (HostLayout.plan, never from bounds mid-transition),
//               verified on the window's bounds within 1 pt, sent once more.
//   6. member   moved into Margin's full-screen Space as a plain member (the bridge, options 7), Margin's Space made
//               current first: it stays full screen there, at its frame, with no title bar or toolbar.
//   7. destroy  its own Space, emptied of its window (its tile stays behind), destroyed by the window manager's bridge,
//               never while it's showing: Mission Control lists Margin's Space only again.
//   8. front    its app activated (the front app, the keys); Margin's window stays in front of its window
//               (`hostedWindow`): the current Space and the windows stay as they are (proven: mc10).
// Switching to a host already opened (`show`, `open` again): the fast path, no full-screen exit or entry, no freeze:
// the target moved into Margin's Space (out of its private Space), then the one shown before moved into a private Space
// (`SLSSpaceCreate(cid, 1, nil)`, as parking does: still full screen, ready), the target activated; target: well under
// 100 ms. Web items of one Safari profile stay a tab switch (the session's, the engine isn't asked).
// Live resize (docs/HOSTING-CORE.md "Live resize: tiles in Margin's Space", 2026-11-17): with the tiles part on and its
// check passed, step 6 moves the window's own tile into Margin's Space (the window with it) instead of the window alone,
// and every tile's rect is set (Margin's own the display's, each hosted one the page area's; a tile added or taken out
// lays the first two of the layout out again, so every rect is set again after each). A hosted window's size is then
// its tile's rect: the page area changing (`pageRectChanged`: a theme, the display, a drag's end) sets the shown one's
// rect at once and the parked ones' one at a time after it (the reconciler's `sizeTile`), no full-screen change; during
// a drag of the sidebar's edge the one shown follows each page area live (`dragging`, `follow`: at most one change a
// display frame, one in flight); a switch to a parked one sizes it first, out of sight. A window-mode window follows a
// drag by Accessibility. Off (no tiles, a check that failed, a step that didn't take: `tilesOff`, said once), as before:
// the page area changing (the session asks once, when a drag is over, HostedSession.sidebarResizing): a member's frame
// can't follow a reservation any more (its own Space is gone), so the one shown is placed again: out of full screen (on
// the current Space, where Accessibility acts; Safari's through its copy, parked first so its exit isn't seen), then
// steps 3 and 5-8, with the loading animation. A parked one is placed again only when it's next shown and its frame
// isn't the page area's.
//
// Window mode (a window whose AXFullScreen isn't settable, or whose full screen or placing failed: backed out first,
// its full screen tried again at its next show, once):
// its normal window brought into Margin's full-screen Space as a window (the bridge, options 7) and placed in the page
// area by Accessibility (resizable: the page area, within its own minimum and maximum, what's left centred; fixed:
// centred), checked by the window server; shown under Margin's window the same way. Parked: its frame given back first
// (while it's on the current Space, where Accessibility sees it), then into a private Space; shown again: back into
// Margin's Space and placed again. Given back (closed, quit, a failure): its frame as it was, its Space as it was, and
// only then is an app Margin started quit, so it saves the frame it had.
//
// Margin's window leaving full screen (`parkShown`), or the shown window found outside Margin's Space by the poll:
// the one shown is parked at once (nothing of it stands alone on a Desktop or in a Space of its own); shown again when
// it's asked for in Margin's full screen.
// A failure falls back without leaving anything behind: the window out of full screen (its Space then goes), an
// emptied Space destroyed, an app Margin started for that open quit again, the one shown before shown again. A
// Safari window Margin asked for is closed by its copy at every failure after the ask; one whose close isn't
// confirmed is kept in the marker (`leftSafariWindows`) and closed later (the poll, quit, the next launch).
// A hosted window is never left in no Space. It's moved into Margin's Space only once macOS's own full-screen change
// has brought it into its own Space and switched to it (2026-11-17, the real Mac: moved earlier, macOS finished its
// change afterwards and the window ended in no Space, the display on a Space that was gone). A Space it was just moved
// out of isn't destroyed in the same breath (a private one later, its own full-screen one once the move has held); it's
// in place only once it has stayed in Margin's Space after that destroy; the poll puts the one shown back at the first
// read that finds it in none, undoes a late switch by macOS, and looks at the window server's on-screen list too.
// Mission Control: after every operation, a hosted window's own full-screen Space still listed is said (`listed`):
// outside a first open or a re-placing, it lists Margin's Space only.
//
// Safety: the only windows Accessibility moves or resizes are a window-mode host's, its frame recorded first (in the
// marker too) and given back before it leaves Margin's Space and before its app is quit; only the apps Margin hosts
// (and the Safari windows it made) are touched; never a click. A marker (hosted.json) lists them for the next launch
// after a crash (`recover`), which brings each to the current Space, takes it out of full screen, gives a window-mode
// window its frame and its Desktop back, puts the person's apps' windows back where they were, and quits only the apps
// Margin started (never leaving an app saved as in full screen or at Margin's page area). Every operation runs one at
// a time, in order; Margin's quit gives its hosts back at once inside its own, and neither it nor a row's close waits
// for an app's exit (heard in the background; an open of that app meanwhile waits for it).

// The hosting core's reconciler (HostReconciler.swift, docs/HOSTING-CORE.md stage 3) drives it: a first open and a show
// take their placement from it (`launch` → a window, `reopen` when its app runs with none, `bringForward` when its
// window isn't listed until its app is, then `placeFromOwnSpace` / `outThenAsk` / `askFullScreen` / `frameWindow`, the
// steps above), and the poll reconciles every host with what it should be (the observed model, HostModel.swift),
// applying one correction at a time in this engine's queue, each logged as `host: <app>: <observed> → <correction>
// (<budget left>)`: leftovers and strips parked (or closed), a replaced or reopened window adopted, a window-mode window
// off screen brought forward, the predictable fallback when a budget's spent. A window-mode window parked keeps the page
// area's frame (given back only with it): a switch to or from it is a move each way.

import AppKit
import MarginCore

final class HostEngine {
    // (The OS-neutral waits' defaults: the core's, host/waits.rs; a test sets its own.)
    struct Options {
        var processPlacement = false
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
        var fullScreenAskAgain = 4.0 // a Safari copy's full screen asked once more if no Space came by then (as the kit did)
        // A copy's full-screen ask not answered yet keeps the wait going past `fullScreenWait` (Safari's extension, slow
        // under load, may read it many seconds late: 2026-12-10, 3.4 s, then refused as late), up to this from the wait's
        // start; answered, its Space has `fullScreenSettle` more to come.
        var copyFullScreenMax = 30.0
        var fullScreenSettle = 3.0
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
        // ...its app's activation for that ask again (AXFrontmost: it activates itself) seen at most this long after, its
        // Desktop then made current if macOS hasn't (the real Mac, 2026-12-07 22:33:36: Notes front 58 ms after its ask).
        var askAgainFrontWait = 0.5
        var wakeAwayWait = 1.2 // a press made on the Desktop (`pressAway`): its window waited for this at most (the freeze's own watchdog is ~1.7 s)
        // The early path (under the freeze, as the slow one): its new Space listed and reserved at once, so macOS lays the
        // window out at the page area itself; moved in only once macOS has brought the window into that Space (~525 ms
        // after the ask on the real Mac) and switched to it (undone at once; `earlySwitchWait` after the window came
        // with no switch seen: moved then); then that Space destroyed. Its new Space listed at most `earlyWait` from the
        // ask, the window at the page area at most `earlyFrameWait` and in its Space at most `earlyMemberWait` from that
        // Space's reservation, read `earlyEvery`; else the slow path.
        var earlyFullScreen = true
        // A show revealed as soon as its window is in Margin's Space at the page area, Margin's Space current (2026-11-18
        // night, Tirth: "trust then correct"): its own Space's destroy and its staying there are checked after, unseen,
        // the reconciler and those checks putting back what macOS moves. Off: revealed once the whole placing is done
        // (0.4-0.5 s later: the destroy confirmed, `memberSettle` held).
        var revealEarly = true
        var earlyWait = 1.5
        var earlyFrameWait = 1.0
        var earlyMemberWait = 1.5
        var earlySwitchWait = 0.25
        var earlyEvery = 0.005
        // After a full-screen ask, macOS's own change can still finish once the engine is done: for `lateWatch` after
        // the ask, and after a show, the poll undoes a switch to a Space that wasn't listed before the ask, and acts
        // on a shown window that isn't on screen at its first read.
        var lateWatch = HostCore.wait("lateWatch", 3.0)
        var memberWait = 0.6 // a window moved by the bridge (into Margin's Space, or parked): there by then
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
        var placeWait = 1.5 // its own Space's reservation taking effect
        var windowPlaceWait = HostCore.wait("windowPlaceWait", 0.6) // a window-mode host's frame set by Accessibility: at most this long for the window server's bounds
        var placeSettle = HostCore.wait("placeSettle", 0.1) // ...or as soon as its bounds changed and then held this long (the size it took: its own limits)
        var parkWait = 0.6 // two tries of 300 ms, as the parker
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
        // A Space a hosted window was just moved out of is never destroyed in the same breath (2026-11-17, the real
        // Mac: destroyed as the move was asked, the window was left in no Space at all, at its frame and unseen, about a
        // second after it was shown). A private Space is destroyed `privateRetire` after the window left it (the poll,
        // Margin's quit; 0: at once, the tests' stand-in for the old way). A window's own full-screen Space (Mission
        // Control lists it, so it can't wait as long) once the move has shown for `destroyAfterMove` (out of Margin's
        // Space again before that: moved in again); the window is in place once it has then stayed in Margin's Space
        // alone for `memberSettle`, put back if it's found in none (each at most `memberReadds` times). What it costs:
        // 0.2 s per first open and per placing (the two together; 0.15 s on the slow path); nothing on a switch.
        var privateRetire = 1.0
        var destroyAfterMove = 0.05
        var memberSettle = 0.15
        var memberReadds = 3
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
        // (`-NSDisableAutomaticTermination YES`: an app Margin parks has no window in any user Space, which is when AppKit
        // and UIKit may end it on their own; Maps, 2026-11-17, `isAttemptingTermination` twice while parked. The argument
        // domain only: nothing of the app's own settings is written.)
        var appArguments = ["-NSMenuEnableMenuBarAgent", "NO", "-NSDisableAutomaticTermination", "YES"]
        var safariArguments = ["-NSMenuEnableMenuBarAgent", "NO", "-AutoShowToolbarInFullScreen", "YES", "-NSDisableAutomaticTermination", "YES"]
        var personWindowWait = HostCore.wait("personWindowWait", 2.0) // an app the person opened: its window (it has one already, or none)
        var lookWait = 2.0 // a window brought into Margin's Space to be read: Accessibility lists it (by its number)
        var lookEvery = 0.05
        var desktopLookWait = 1.0 // still unlisted: read once more with its Desktop made current (under the freeze)
        var serverAfter = HostCore.wait("serverAfter", 3.0) // an app Margin started whose window Accessibility doesn't list by then: the window server's
        var unhideWait = HostCore.wait("unhideWait", 0.5) // a hidden app unhidden: no longer hidden by then
        // A Safari Margin started (started hidden) unhidden before a window is made ready out of sight in it: its window
        // server's list settled (unchanged this long, at most `unhideSettleWait`) before the list the new window is told
        // apart from is read, so windows it orders in as it's unhidden are never taken for the new one.
        var unhideSettle = 0.15
        var unhideSettleWait = 1.0
        var enhancedLookWait = 1.0 // still unlisted in Margin's Space: read again this long with AXEnhancedUserInterface on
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
        // Live resize (docs/HOSTING-CORE.md "Live resize: tiles in Margin's Space"): a hosted window's tile moved into
        // Margin's Space lands within `tileMoveWait`; a tile's rect set, its window is there within `tileWait` (the kit:
        // 10-26 ms, shown or parked); Margin's Space's tile limit read back within `tileLimitWait`. During a drag of the
        // sidebar's edge the one shown follows at most once a display frame (`liveFrame`), one change in flight, each
        // waited for at most `liveWait` (its window at the page area).
        var tiles = true
        // The hosting core's loop guard (guard.rs): on. Off only for a test that shows a loop it stops.
        var loopGuard = true
        // The anchors (docs/HOSTING-CORE.md "Anchors"): Margin's own two empty tiles at its Space's front, where macOS lays
        // a tile change out again. Off: Margin's window and the first hosted one take those re-layouts (the old way).
        var anchors = true
        var tileMoveWait = 1.0
        // A launch's screen cover (Margin's live page on it) held for its first window this long at most: VS Code's came
        // 4.1 s into its launch, after the 2 s the cover had, and was seen on Margin's Space (the real screen, 2026-12-17).
        var launchCoverWait = 6.0
        var tileWait = 0.3
        var tileLimitWait = 0.5
        var tileEvery = 0.002
        var tileSettleWatch = 0.03 // the first switch after a tile change watched this long for the tiles laid out again
        var liveFrame = 1.0 / 120
        var liveWait = 0.05
        // A Safari tile a drag narrowed, laid out again (`relayNarrowed`): how long its page may take to say it's drawn at
        // each width at most (a cap: its answer lets the screen go, never a time).
        var relayCap = 0.5
        // Since when Safari's own scaling of its full-screen pages is off (SafariScaling.swift, seconds since 1970): a
        // Safari started at or after it lays its page out as a drag narrows it, and needs no `relayNarrowed`. nil: not off.
        var safariScalingOffSince: Double? = nil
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
        var fullScreenSpace: UInt64? // its own full-screen Space while it has one (a first open, a re-placing)
        var privateSpace: UInt64? // while parked
        // Its full-screen window is a member of Margin's Space (its own Space destroyed), shown or parked.
        var member: Bool { get { model.flag(handle, .member) } set { model.setFlag(handle, .member, newValue) } }
        // The page area a member's frame was reserved for.
        var placedPage: CGRect? { get { model.rect(handle, .placedPage) } set { model.setRect(handle, .placedPage, newValue) } }
        var promoted = false
        // Given its Dock icon by Margin (docked.rs): started with it, or made a regular app in place so its window goes
        // full screen. Its own open and type change are Margin's, never said as an open from outside or a promotion.
        var docked = false
        var dockTrial = false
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
        var draggedIn: CGRect? // A placement the user chose, valid for this pane only.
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
        // Its window read as another process's while it returned from the single Space: Margin's quit never asks
        // its app to quit (decisions/2026-12-16-signed-single-space.md: a failed identity check is never overridden).
        var foreignOwnerRead = false
        // A single desktop window entrusted through Open in Margin. Never
        // authorize process assignment, hiding, closing, or quitting with it.
        var borrowed: HostApp?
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
        // Live resize: its window's own tile, moved into Margin's Space (its window sized by the tile's rect, shown or
        // parked; `placedPage` the page area that rect was set for and seen taken). Nil: a plain member, or window mode.
        // (The tile's id is the Mac's; whether it has one, the core's `tiled`, set with it.)
        var tile: UInt64? { didSet { if (tile != nil) != (oldValue != nil) { model.setFlag(handle, .tiled, tile != nil) } } }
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
        // A card's or a pane's new Safari window (asked in full screen, born in a full-screen Space of its own: `openNew`):
        // the full-screen Spaces listed before its ask (its own is the new one), the freeze taken at that ask and handed to
        // its placing (macOS's switch to its Space comes as the window does), and whether that switch was seen and undone
        // already while its window was awaited (its early path then waits for no switch).
        var bornBefore: Set<UInt64>?
        var bornFrozen = false
        var bornSwitched = false
        // Its window came into Margin's Space with its tile a moment ago (its first open): a raise doesn't take for it
        // (made a moment ago, moved between Spaces), so it's brought in front by the move out and back at once
        // (`frontVisible`). Cleared once it has been fronted.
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
        var profile: String? {
            if case .safariWindow(let p, _) = target { return p }
            return nil
        }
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
            shownID = newValue
            core.setShown(newValue, now: sys.now())
            announceHosted()
        }
    }
    // Every host visible in Margin's page area now (`shown` among them), each at its rect (nil: the page area), its role
    // and its place back to front. With one visible host: `[shown: main at the page area]`, kept so by `shown` itself.
    // The core's (its layout): read by the decisions there; here as a whole only for the tests.
    var visible: [HostID: HostVisible] { core.layoutEntries() }
    // A whole layout being applied (`setLayout`), or held (`holdLayout`): the layout is the layout's, not `shown`'s,
    // until it's done. The core's.
    private var applyingLayout: Bool { core.applying }
    private(set) var launched: [pid_t: HostApp] = [:] // apps Margin started, while they run
    // A placement failure doesn't authorize quit. On the next explicit
    // attempt, only the same launch with the same sole window can be retried.
    private var failedPlacements: [pid_t: (app: HostApp, window: Int, at: Double)] = [:]
    private(set) var leftSpaces: Set<UInt64> = [] // hosted windows' own full-screen Spaces a destroy hasn't taken yet
    private(set) var leftSafariWindows: [HostMarker.SafariWindow] = [] // Safari windows Margin asked for, their close not confirmed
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
    private var quitAsked: Set<pid_t> = [] // apps asked to quit during Margin's quit
    // Apps Margin started, asked to quit by their row's close (Margin keeps running) and not gone yet: no longer
    // Margin's (`launched` doesn't have them), their exit heard in the background (`appQuit`); in the marker as asked.
    // (The apps a row's close asked to quit, their exits watched: the core's, host/exits.rs, `core.exits*`.)
    private typealias Exiting = HostCore.Exiting
    private var leftWindows: [HostMarker.Window] = [] // windows Margin's quit couldn't finish giving back: the marker's, for the next launch
    private var ownSpaces: Set<UInt64> = [] // every full-screen Space a hosted window went into, until it's gone (Mission Control's check)
    var onEvent: ((HostEvent) -> Void)?
    // Wired by the shell to the extension's request for a new window (a profile's; nil the default one): the copy's
    // answer (its id for the window, its bounds), nil if it wasn't made.
    var requestSafariWindow: ((String?) async -> HostSafariWindow?)?
    // ...and for a window in another role (a card, a pane: docs/PEEK-SPLIT.md §1): its profile and role. Nil: only main
    // windows are asked for (a card's or a pane's first open fails at its window).
    var requestRoleWindow: ((String?, SafariRole) async -> HostSafariWindow?)?
    // Told every visible host's window as they change (docs/PEEK-SPLIT.md §1: Margin's window's holes): each one's
    // window, rect, role, place and focus, back to front; only while more than one is visible, and once ([]) after.
    var hostedWindows: (([HostShownWindow]) -> Void)?
    private var hostedWindowsSaid: [HostShownWindow] = []
    // Wired by the shell to the copy's close of a window it made for Margin (the profile, the copy's id). True: asked.
    var closeSafariWindow: ((String?, Int) async -> Bool)?
    // Wired by the shell to the copy's `setWindowState` (the profile, the copy's id, full screen or normal): a Safari
    // window's full screen, which Accessibility can't set while it's on another Space. True: the copy asked Safari.
    var safariFullScreen: ((String?, Int, Bool) async -> Bool)?
    // Wired by the shell to the copy's `hostFocusWindow` (the profile, the copy's id): a Safari window brought in front of
    // its app's others by Safari itself, when Accessibility's raise didn't take (frontVisible). True: done.
    var safariFocus: ((String?, Int) async -> Bool)?
    // Wired by the shell to the copy's `hostPageLayout` (the profile, the copy's id, whether to wait until it's drawn whole,
    // a layout width to wait to be under, how long the page may take): how Safari lays out that window's shown page, its
    // own word (`relayNarrowed`). Nil: no shown page, or no answer.
    var safariPageLayout: ((String?, Int, Bool, Double?, Double) async -> HostPageLayout?)?
    // Wired by the shell: waits until that profile's extension copy is linked (true), before Safari's windows are read
    // and a window asked for, so windows a Safari just started restores meanwhile are never taken for Margin's own.
    var safariLinked: ((String?) async -> Bool)?
    // Told the window of the host now shown in Margin's Space (nil: none is): Margin's window is in front of it, its
    // page area a hole over it (MarginWindowController `setHosted`).
    var hostedWindow: ((Int?) -> Void)?
    var liveFrameLanded: ((Int) -> Void)?
    // Told the window of a host its row's close takes out of sight (core host/closing.rs `Hide`), before `hostedWindow`
    // says it's no longer the one shown: its hole closed at once, never kept (MarginWindowController `closeHole`).
    var hostedClosed: ((Int) -> Void)?
    // Whether the window shown lies in a tile of Margin's Space (`shownFillsPage`: it can be placed past the display's
    // edge), said before each window `hostedWindow` says and when its tile goes: Margin's window decides with it whether
    // its page area may pass the window's edge (the core's `page_slides`).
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
    // Whether the screen's cover is up in its own Space over macOS's transitions (MarginWindows `screenCoverAbove`,
    // CoverSpace.swift): then it holds the screen in the freeze's place, and no freeze is taken under it (a freeze holds
    // every frame still, Margin's live page on the cover with it; the cover over the transitions hides them alone).
    var screenCoverAbove: (() -> Bool)?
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
    private var retired: [UInt64: Double] = [:] // private Spaces a window was moved out of, and when: destroyed later (`privateRetire`)
    // The last full-screen ask: when, and the full-screen Spaces listed before it (the poll's late watch, `lateWatch`).
    private var lateAsk: (at: Double, before: Set<UInt64>)?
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
    private var preparing = false // a window made ready out of sight (`prepare`): parked once it's placed, never shown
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
    // Windows of a hosted app's the reconciler parked out of sight (leftovers, strips), each app's in one private Space
    // of its own, given back to its Desktop as its app is given back.
    private var parkedOthers: [pid_t: (space: UInt64, windows: Set<Int>)] = [:]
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

    // Live resize: hosted windows' tiles in Margin's Space (docs/HOSTING-CORE.md "Live resize: tiles in Margin's Space").
    // Checked once per Margin Space (`tilesReady`); off for the run once a tile step didn't take (`tilesOff`, said once):
    // the host as before (a page area's change re-fits the one shown when it's over, parked ones at their next show).
    private var tilesFor: UInt64 = 0 // the Margin Space the check was made for (0: none yet)
    private var tilesOK = false // ...passed
    private(set) var tilesOff: String? // why the tiles are off for the run
    private(set) var marginTile: UInt64? // Margin's own tile in its Space
    private var tileHome: CGRect? // ...its rect: the display's whole tile, from its top left
    private var tileCount = 0 // the tiles Margin's Space had at the last look (another count: every rect set again)
    private var tilesSettled = true // no tile came into or left Margin's Space since the last switch (its first one is watched)
    private var goneTiles: Set<UInt64> = [] // hosted tiles whose host went (its app quit or crashed, its window closed): destroyed if they stay
    private(set) var anchorTiles: [UInt64] = [] // Margin's own empty tiles, its Space's layout's first two (none: not made)
    // The sidebar's edge dragged (`dragging`): the one shown follows (`follow`), one change in flight (`livePump`).
    // Who follows, the newest frame, each one's flight and when it's free, and the drag held (the one shown left its
    // tile in it) are the core's (host/model/live.rs): the pump asks it each tick and sends what it says.
    var liveOn: Bool { core.liveOn }
    private var livePump: Task<Void, Never>?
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
    // An app can quit before Margin, leaving only empty tiles in Mission Control. Give quitAll
    // the chance to release them without keeping the host poll alive after the last app exits.
    var needsQuitCleanup: Bool {
        hasHosts || !assignments.isEmpty || hasLeftSafariWindows || closingInBackground || !anchorTiles.isEmpty || !goneTiles.isEmpty
            || !leftSpaces.isEmpty || !retired.isEmpty || !woken.isEmpty || !startup.isEmpty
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
            await self.followDisplay()
            self.openWanted = wanted
            self.openAsksFirst = asksFirst ? target.id : nil
            self.takingOutside = takeOutside && !asksFirst ? target.id : nil
            defer { self.openWanted = nil; self.openAsksFirst = nil; self.takingOutside = nil }
            // (Several visible, or it was in another role: a layout of it alone, the others parked.)
            let r = self.alone(target.id) ? await self.openNow(target) : await self.applyLayout(main: target, mainRect: nil, extras: [], focused: nil)[target.id] ?? .failed(.window, "not laid out")
            self.checkListed("after \(target.id)'s open")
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
            await self.followDisplay()
            // (Its apps' opens given up once another item is picked, as one item's open is: an app waiting for the keys.)
            self.openWanted = wanted
            defer { self.openWanted = nil }
            let r = await self.applyLayout(main: main, mainRect: mainRect, extras: extras, focused: focused)
            self.checkListed("after a layout's change")
            return r
        }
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
    // A host coming in beside the ones shown (a split's new pane: opened, or unparked): the ones shown keep their rects
    // and stay shown until it's in place (under its own loader meanwhile), then they're laid out again all at once, a
    // tile's rects sent in one go (the real screen, 2026-11-21 13:26:01: main shrunk at once, an empty box beside it for
    // the 1.4 s the new pane took). One that doesn't come: they're laid out as asked all the same (a pane whose window
    // didn't open stays in its split, its box Margin's word, 2026-11-29). Main left alone keeps its pane's rect; anything
    // else left alone goes to the page area.
    private func applyLayout(main: HostTarget, mainRect: CGRect?, extras: [HostExtra], focused: HostID?) async -> [HostID: HostResult] {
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
        // (Main shown already and staying: the others come in beside it, the ones shown laid out again after them; only
        // when those can be laid out again in place, a tile's rect or a window's frame: a plain member's placing is out of
        // full screen and in, its app activated after, under its own loader: placed first, as before, so the newcomer
        // still comes in last, in front. The ones shown take their new role and rect now unless they're held so; the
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
                // The ones shown, laid out again now the others are in: every tile's rect sent in one go, then waited for
                // together. (One that didn't come too: the session keeps a pane whose window didn't open in its split, its
                // box Margin's word, so the ones shown take their rects beside it, never left over it (Tirth, 2026-11-29).)
                let cameIn = arriving.allSatisfy { if case .shown? = results[$0] { return true }; return false }
                let list = core.layoutRelayHeld().compactMap { byHandle[$0] }
                let t1 = sys.now()
                await placeTogether(list)
                for h in list { results[h.id] = .shown(h.id, placed: isVisible(h.id)) }
                Diagnostics.note("host: layout: \(list.map(\.id.description).joined(separator: ", ")) laid out again with \(arriving.map(\.description).joined(separator: ", ")) in \(ms(since: t1)) ms, \(cameIn ? "once \(arriving.count == 1 ? "it was" : "they were") in place" : arriving.count == 1 ? "though it didn't come" : "though not all of them came")")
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
                if loadingHeld { loadingHeld = false; say(loading: nil) }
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

    // Hosts already shown, laid out again at their new rects as one change (a layout's): each tile's rect sent in the
    // same turn, then all waited for together (`tileWait`); anything not there by then, or not a tile, placed its own way.
    private func placeTogether(_ list: [Host]) async {
        let tiled = list.filter { $0.phase == .shown && $0.tile != nil && !$0.noTiles && !belowMinimum($0) }
        for h in tiled { if let t = h.tile, let rect = tileRect(for: h) { sendTileRect(h, t, rect) } }
        func there(_ h: Host) -> Bool { sys.bounds(window: h.window).map { HostLayout.near($0, frame(h), within: options.tolerance) } ?? false }
        if !tiled.isEmpty { _ = await wait(options.tileWait, every: options.tileEvery) { tiled.allSatisfy(there) } }
        for h in tiled where there(h) { h.placedPage = pageOf(h); h.offPageReads = 0; held(h, frame(h).width) }
        for h in list { _ = await place(h) }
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
    // out to a private Space and back, 19 ms, in front): the focused one, if fresh and not in front at the first read
    // after its raise, goes out and back at once, no wait, no copy asked (it's under its own loader: never seen).
    // Only the order that shows is kept (the real screen, 2026-11-21 14:30:00: a pane's first open beside main, side by
    // side, fronted twice: once in its layout, then again by the page's next report of its panes' rects, after Safari had
    // put main's window back in front as the copy moved the pane's tab in from it; raise, its copy, out to a private
    // Space and back, ~590 ms and a second move between Spaces, for an order nobody could see). Two visible hosts need
    // an order only when they overlap (`overlapping`: their windows, a full-screen window's toolbar above it): a card over
    // the panes, a stacked pane's toolbar against the pane above. Panes side by side never do; the focused one only needs
    // the keys (its app made active, its window made its app's main one: that takes even when the raise doesn't).
    // Nothing more is done for an order among non-overlapping hosts, whatever Safari does to its own windows' order.
    // The order wanted, the pairs whose order shows and what's raised in what order are the core's (host/model/order.rs:
    // a cut pane lying under another behind the ones it lies under, the focused one too, given the keys without a
    // raise; a pane raised over a cut one lying under it by `raiseOver`): read here, each window's bounds and the window
    // server's order, then raised as it says. The plan is made before the first raise, as this did.
    private func frontVisible(fresh: Set<HostID> = []) async {
        let wanted = versioned { core.frontWanted() }.compactMap { byHandle[$0] } // (back to front)
        guard let top = wanted.last else { return }
        let t0 = sys.now()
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
        // (The keys: the focused one's, by a raise when it's in front of the others, without one when it's cut.)
        if plan.keys {
            if plan.cutFocused, let f = focused { _ = sys.focusWithoutRaise(pid: f.pid, window: f.window) } else { _ = await front(top) }
            return
        }
        guard plan.confirm != .none else { return }
        // (Read again: the focused one behind a host it overlaps. Unread: taken as in front, as before.)
        let windows = wanted.map(\.window)
        func topBehind() -> Bool { core.topBehind(windows: windows, below: plan.belowTop, screen: sys.onScreenWindows()?.map(\.number)) }
        if plan.confirm == .fresh {
            if !topBehind() { return }
            await outAndBack(top, wanted, since: t0, why: "its window just came in with its tile (its raise doesn't take then)", behind: topBehind)
            return
        }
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
        await outAndBack(top, wanted, since: t0, why: "nothing else brought it in front", behind: topBehind)
    }

    // The last way to bring `top` in front of the other visible hosts: its window out to a private Space and straight back
    // in. A window moved into Margin's Space comes in front of the others there (the real screen, 2026-11-21: a card
    // window that came in with its tile stayed behind main whatever raised it; the same window parked and switched in, a
    // move, was in front). Done under its own loader (a card's or a pane's opening: the window isn't revealed yet), so no
    // freeze. Its rect set again if its tile was laid out meanwhile.
    private var movingOutAndBack = 0
    private func outAndBack(_ top: Host, _ wanted: [Host], since t0: Double, why: String, behind: () -> Bool) async {
        guard sys.spaces(window: top.window) == [marginSpace], let priv = sys.createPrivateSpace() else { return }
        movingOutAndBack += 1
        defer { movingOutAndBack -= 1 }
        let t1 = sys.now()
        var out = false, back = false
        if sys.move(window: top.window, to: priv) { out = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: top.window) == [] } }
        if out || sys.spaces(window: top.window) != [marginSpace] {
            if sys.move(window: top.window, to: marginSpace) { back = await wait(options.memberWait, every: options.memberEvery) { self.sys.spaces(window: top.window) == [self.marginSpace] } }
        }
        retirePrivate(priv)
        _ = await front(top)
        if top.tile != nil, let b = sys.bounds(window: top.window), !HostLayout.near(b, frame(top), within: options.tolerance) { await reapplyTiles(first: top) }
        let now = await wait(options.orderWait, every: options.memberEvery) { !behind() }
        Diagnostics.note("host: \(top.id): out to a private Space and back into Margin's (\(why); \(out ? "out" : "not out"), \(back ? "back" : "not back")) in \(ms(since: t1)) ms, \(ms(since: t0)) ms from its first raise: \(now ? "in front now" : "still not in front")")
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
            guard self.options.processPlacement, self.options.safariBundle == safariIdentifier,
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

    // The Safari running: its process, whether it has Margin's hosting arguments (Margin started it, or its launch had
    // them: read from its process, so one a Margin before this one started counts), and whether Margin hosts any window
    // of it now. Nil: none runs. (Whether to ask, and what an answer does, are the core's.)
    func safariRun() -> HostSafariRun? {
        guard let app = liveInstances(of: options.safariBundle).first else { return nil }
        let hosting = options.processPlacement ? launched[app.pid]?.identifies(app) == true :
            launched[app.pid] != nil || Self.hasHostingArguments(sys.launchArguments(pid: app.pid), options.safariArguments)
        return HostSafariRun(pid: app.pid, hosting: hosting, hosted: hosts.values.contains { $0.pid == app.pid })
    }
    // Whether a launch's arguments have the menu bar one of Margin's hosting arguments (its key, then its value).
    nonisolated static func hasHostingArguments(_ args: [String]?, _ hosting: [String]) -> Bool {
        let key = "-NSMenuEnableMenuBarAgent"
        guard let args, let k = hosting.firstIndex(of: key), k + 1 < hosting.count else { return false }
        return zip(args, args.dropFirst()).contains { $0 == key && $1 == hosting[k + 1] }
    }

    // That Safari asked to quit (politely, once: it may ask about a download, and the person may keep it), its exit
    // waited for on its process (`quitWait` at most), then started again as `start` starts one: no Dock icon, the hosting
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
            case .reused(let app):
                // A different launch can win the race after the quit. Its
                // windows and future documents must stay on its desktop.
                if self.options.processPlacement { return .notRestarted("Safari was opened independently during the restart") }
                found = app
                self.launched[app.pid] = app
                self.saveMarker()
            case .failed(.notStarted): return .notRestarted("it quit, and couldn't be started again")
            case .failed: return .notRestarted("it quit, and didn't start again within \(Int(self.options.launchWait)) s")
            }
            Diagnostics.note("host: Safari (pid \(pid)) restarted with no Dock icon and the hosting arguments in \(self.ms(since: t0)) ms (quit \(quit)), pid \(found.pid)")
            return .restarted(found.pid)
        }
    }

    var preparesOutOfSight: Bool { !options.processPlacement && options.earlyFullScreen && sys.fullScreenSpaceOwners() != nil }

    // Made ready out of sight (the person's default browser's window, at Margin's launch, Tirth 2026-11-16): opened as a
    // first open is, never shown: no loading bar, covered by Margin's window (`cover`) while it's a member of Margin's
    // Space, then parked at once (a private Space), its app never activated; its next show is a switch. Only with the
    // early full screen (no Space switch to hide) and nothing shown in Margin's Space (it would come in over that);
    // else not prepared, said (its first use opens it as before). `.shown` here: prepared (parked).
    func prepare(_ target: HostTarget, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64) async -> HostResult {
        await serial(planned: true) {
            let id = target.id
            if self.hosts[id] != nil { return .shown(id, placed: true) }
            guard self.shown == nil else { return .failed(.park, "something is shown in Margin's Space: not prepared out of sight") }
            guard self.preparesOutOfSight else { return .failed(.fullScreen, "the early full screen isn't available: not prepared out of sight") }
            self.placement = placement
            self.marginWindow = marginWindow
            self.marginSpace = marginSpace
            guard self.sys.spaceType(marginSpace) == ManagedSpace.fullScreenType, self.sys.spaces(window: marginWindow)?.contains(marginSpace) == true else {
                return self.fail(id, .margin, "Margin's window isn't in a full-screen Space of its own (\(marginSpace))")
            }
            self.preparing = true
            defer { self.preparing = false }
            let r = await self.openNew(target)
            self.checkListed("after \(id)'s preparing")
            return r
        }
    }

    func show(_ id: HostID) async -> HostResult {
        await serial(planned: true) {
            guard let host = self.hosts[id] else { return .failed(.window, "not hosted") }
            // (Several visible, or it was in another role: a layout of it alone, the others parked.)
            guard self.alone(id) else { return await self.applyLayout(main: host.target, mainRect: nil, extras: [], focused: nil)[id] ?? .failed(.window, "not laid out") }
            var r: HostResult = self.shown == id ? .shown(id, placed: await self.place(host)) : await self.bringIn(host, isNew: false)
            // (Quit to have no Dock icon again: opened again as a first open, behind the loader, the one shown before parked.)
            if case .failed(.redock, _) = r { r = await self.openNow(host.target) }
            self.checkListed("after \(id)'s show")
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
            guard let handle = self.hosts[id]?.handle else { return nil }
            let detached = HostGate()
            let task = Task {
                await self.closeNow(id, why: "closed", exit: .watched, detached: detached)
                detached.pass()
                self.closingTasks[handle] = nil
            }
            self.closingTasks[handle] = task
            await detached.wait()
            self.checkListed("after \(id)'s close\(self.closingHosts.isEmpty ? "" : " (out of sight; the rest in the background)")")
            return task
        }
    }

    // The placement moved (another theme, the display): the one shown placed again (window mode: by Accessibility; full
    // screen: out of it and in again, its own Space reserved for the new page area); parked ones when they're shown.
    // Several visible (docs/PEEK-SPLIT.md §1): `rects` gives the ones whose rect moved with it (a card's, a pane's, a
    // split's main pane's), each placed at its own after the one shown.
    func pageRectChanged(_ placement: HostPlacement) async -> Bool { await pageRectChanged(placement, rects: [:]) }
    func pageRectChanged(_ placement: HostPlacement, rects: [HostID: CGRect]) async -> Bool {
        return await serial(planned: true) {
            self.placement = placement
            await self.followDisplay()
            for (id, r) in rects { self.core.layoutMove(id, r) } // (each laid out one's rect, its host's and its place's)
            // (Live resize: the parked ones' tiles then, one at a time, by the reconciler: `sizeTile`.)
            defer { self.sizeTilesSoon() }
            guard let id = self.shown, let host = self.hosts[id] else { return true }
            // (Several visible: the layout held as it is while each is placed again; a plain member's placing goes out of
            // full screen and in, the one shown with it, which alone would make it the layout by itself and the others
            // never placed: docs/PEEK-SPLIT.md §4, a split's divider let go. The core's hold, as `holdLayout`'s, the
            // page's own way: every one still laid out kept, the one placed shown when nothing is.)
            let several = self.core.hold(id, page: true)
            let placed = await self.place(host)
            for h in self.visibleHosts where h !== host { _ = await self.place(h) }
            if several {
                if case .set(let h) = self.core.release() { self.shown = self.host(h)?.id }
                self.settleVisible()
                await self.frontVisible()
                self.hostedSaid = nil
                self.hostedWindowsSaid = []
                self.announceHosted()
            }
            self.checkListed("after placing \(id) again")
            return placed
        }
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

    // Margin quits: every host given back at once (each one's own steps in order: its frame and Space back, out of
    // full screen, its window closed first or taken home, Safari's closed by its copy), every app Margin started asked
    // to quit, the Safari windows it made closed, its Spaces given back. Margin never waits for an app's exit (Maps
    // took 5 s, its own watchdog, 2026-11-16): once every window is where it belongs and each app is asked, the quit
    // is done; the apps finish on their own. The one wait: an app Margin started that still has a window out of sight
    // (a copy's window its copy didn't close, a woken one still parked), whose private Space Margin's going would drop
    // onto the screen: its exit waited for `quitWait` at most, its windows put on the Desktop if it still runs then
    // (2026-12-10: the quit kept parked windows off the screen). What isn't done stays in the marker for the next
    // launch's recovery: a window not given back (`leftWindows`), an app asked to quit and still running then (asked
    // again if it still runs).
    // The order, the hold and who's asked are the core's run (host/closing.rs `QuitAllRun`); each step done here.
    func quitAll() async {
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
        await serial(held: held) {
            let started = self.sys.now()
            self.quitAsked = []
            self.leftWindows = []
            self.quitParked = []
            var order: [HostID] = []
            quitting: while true {
                let next = self.core.quitAllNext(run, now: self.sys.now(), aheadOver: true, shown: self.shown, hosts: Array(self.hosts.keys),
                                                 launched: Array(self.launched.keys), asked: Array(self.quitAsked), closing: self.closingInBackground,
                                                 parked: self.quitParkedApps())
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
                    // (Live resize: a window out of full screen leaves its tile in Margin's Space, empty, until its app quits
                    // (the real Mac, 2026-11-17 23:32): destroyed now, under the freeze, or Margin's Space outlives Margin's
                    // window, listed with nothing in it.)
                    if !self.goneTiles.isEmpty || !self.anchorTiles.isEmpty {
                        let frozen = self.holdFreeze()
                        await self.dropGoneTiles()
                        await self.dropAnchors()
                        self.releaseFreeze(frozen)
                    }
                    // (Any other tile left with no live window: a placeholder of a window its app closed under it that no host
                    // knew as gone (Safari's, its copy reloaded by an update, 2026-11-28): kept, Margin's Space outlives
                    // Margin's window, an empty "Fullscreen" in Mission Control.)
                    await self.dropDeadTiles(in: self.marginSpace, keeping: Set([self.marginTile].compactMap { $0 }))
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
                        if self.groupOperations != nil && self.hosts.values.contains(where: {
                            $0.pid == pid && ($0.direct != nil || $0.directHome != nil)
                        }) { continue }
                        if let app = self.launched[pid] { self.askQuit(pid, bundle: app.bundleId) }
                    }
                case "parkedToDesktop":
                    // (Still running `quitWait` after its ask, a window of its out of sight: it's asking something, its
                    // windows the person's, never left in a private Space Margin's going takes down.)
                    for n in next["pids"] as? [NSNumber] ?? [] { await self.parkedToDesktop(pid_t(truncating: n)) }
                default: break quitting // ("finish")
                }
            }
            // (A reservation on Margin's own Space is never made now; one left by an older build is given back.)
            if !self.options.processPlacement, self.marginSpace > 0, let r = self.sys.reserved(space: self.marginSpace), !r.isZero { _ = self.sys.reserve(.zero, space: self.marginSpace) }
            await self.destroyLeftSpaces()
            // (The windows left out of sight for their app's exit: gone with it, or on the Desktop by now.)
            for p in self.quitParked { self.retirePrivate(p.space) }
            self.quitParked = []
            for bundle in self.woken.keys.sorted() { self.releaseWoken(bundleId: bundle) }
            // (The private Spaces the windows Safari ordered in at its start were parked in: gone with Margin.)
            for bundle in self.startup.keys.sorted() { if let space = self.startup.removeValue(forKey: bundle)?.space { self.retirePrivate(space) } }
            await self.destroyRetired(all: true)
            self.checkOrphans("at quit")
            self.checkListed("at quit")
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

    // Margin's quit: the windows of a copy its copy didn't close, left where they're parked for their Safari's exit
    // (`leftParked`), each with the private Space it's in.
    private struct QuitParked { var pid: pid_t; var window: Int; var space: UInt64 }
    private var quitParked: [QuitParked] = []

    // The apps Margin started, still running, with a window out of sight that Margin's quit would otherwise leave in a
    // private Space it takes down (onto the screen): one left so (`quitParked`), or one opened only to wake a profile
    // or ordered in at its start, still parked. Waited for by the quit (core host/closing.rs `QuitAllFacts::parked`).
    private func quitParkedApps() -> [pid_t] {
        var pids = Set<pid_t>()
        for p in quitParked where sys.bounds(window: p.window) != nil { pids.insert(p.pid) }
        for w in Array(woken.values) + Array(startup.values) where w.space != nil && w.parked.contains(where: { sys.bounds(window: $0) != nil }) {
            pids.insert(w.pid)
        }
        return pids.filter { launched[$0] != nil && sys.processRuns(pid: $0) }.sorted()
    }

    // An app's windows Margin's quit kept out of sight, on the Desktop: it didn't quit (asking something). Each landed
    // there before their private Spaces are taken down (`parkWait` at most, as `unpark`).
    private func parkedToDesktop(_ pid: pid_t) async {
        guard let desktop = sys.desktop(onDisplayOf: marginSpace) else { return }
        var moved: [Int] = []
        for p in quitParked where p.pid == pid && sys.bounds(window: p.window) != nil {
            if sys.move(window: p.window, to: desktop) { moved.append(p.window) }
        }
        for w in Array(woken.values) + Array(startup.values) where w.pid == pid {
            for n in w.parked where sys.bounds(window: n) != nil { if sys.move(window: n, to: desktop) { moved.append(n) } }
        }
        _ = await wait(options.parkWait) { moved.allSatisfy { self.sys.bounds(window: $0) == nil || self.sys.spaces(window: $0)?.contains(desktop) == true } }
        let bundle = launched[pid]?.bundleId ?? "pid \(pid)"
        Diagnostics.note("host: quit: \(bundle) still running \(options.quitWait) s after its quit ask: its \(moved.count) window\(moved.count == 1 ? "" : "s") kept out of sight put on the Desktop")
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
        var shared = ids.filter { hosts[$0]?.direct != nil }
        let exits = shared.count > 1 ? await returnGroupAtOnce(shared) : []
        shared = ids.filter { hosts[$0]?.direct != nil }
        // (The rest of the group's returns, one at a time, beside the exits; each moved-out one's close after its exit.)
        let members = Task { for id in shared { await self.closeNow(id, why: "Margin quits", exit: .atQuit) } }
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
    private func returnGroupAtOnce(_ ids: [HostID]) async -> [Task<Bool, Never>] {
        guard quitting, let group, let ops = groupOperations else { return [] }
        let t0 = sys.now()
        var legs: [(host: Host, d: DirectTile, member: FullScreenGroup.Member)] = []
        for id in ids.dropLast() {
            guard let host = hosts[id], let d = host.direct, let member = group.members[d.tile], memberIntact(d, host),
                  !asking(host), !sys.screenAway() else { continue }
            guard await promptRead(pid: host.pid, window: d.document, while: { self.memberIntact(d, host) && !self.asking(host) }) == false,
                  memberIntact(d, host) else { continue }
            legs.append((host, d, member))
        }
        guard !legs.isEmpty else { return [] }
        let frozen = holdFreeze()
        defer { releaseFreeze(frozen) }
        var moved: [(host: Host, d: DirectTile, member: FullScreenGroup.Member, spare: UInt64, helper: FullScreenGroup.Companion)] = []
        for leg in legs {
            guard memberIntact(leg.d, leg.host), let helper = ops.companion(leg.d.shell, nil) else { continue }
            var spare: UInt64 = 0, anchor: UInt64 = 0
            _ = await wait(options.tileMoveWait, every: options.memberEvery) {
                guard let places = self.sys.spaces(window: helper.number), places.count == 1, let c = places.first,
                      c != leg.d.space, let a = self.companionTile(helper, in: c), self.sys.tiles(of: c) == [a] else { return false }
                spare = c
                anchor = a
                return true
            }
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
        Diagnostics.note("host: quit: \(moved.count) of \(ids.count) group members moved out of Margin's Space in \(ms(since: t0)) ms, their exits asked at once")
        return moved.map { m in
            Task { await self.finishGroupReturn(m.host, m.d, group, member: m.member, spare: m.spare) }
        }
    }

    // ---- windows opened only to wake something ----

    // A window an app opens only so something links (a Safari profile with no window: one opened from Safari's own
    // menu so its copy starts, HostedSession.safariLinked), parked out of sight the moment the window server lists it,
    // never seen (2026-11-17 14:05: one opened in Margin's Space, the current one, at the normal level, and showed through
    // the page area over Maps; the preparation it was for was given up and the window was never closed). From now until
    // `releaseWoken` (its close): the first new layer-0 window of that app's (one per press, `wakeHideFor` at most after
    // it), in a user Space, not hosted and not there at the press, goes into a private Space of its own (the poll, and
    // the end of every operation). Never more windows than presses: a window the person opens in that app after it is
    // theirs. `stopHidingWoken`: one last look, then no more new ones (a window Margin asks of it next is its own).
    private struct Woken { var pid: pid_t; var known: Set<Int>; var until: Double; var space: UInt64?; var parked: [Int] = []; var budget = 0; var seen = 0 }
    private var woken: [String: Woken] = [:]
    var wakeHideFor = 10.0
    // The windows a Safari Margin started orders in before Margin asks it for one (the ones it restored from its last
    // session, its own start-up window), parked out of sight the moment the window server lists them, as the woken ones
    // are: never seen. They stood in Margin's Space, the current one, over the page area until its copy linked and
    // closed them (2026-12-10 16:06:17, launch with Contacts shown: Safari's restored "Work" window over Contacts for
    // ~1.7 s). From its launch until Margin asks it for a window (`stopHidingStartup`, before every window ask), its copy
    // first linked, or `startupHideFor` at most; each still closed by its copy as before (SafariWaker's sweep), the
    // private Space they're in retired once they're all gone. The woken ones are the woken's (looked at first).
    private var startup: [String: Woken] = [:]
    var startupHideFor = 30.0
    func hideStartup(bundleId: String, pid: pid_t) {
        guard !options.processPlacement else { return }
        startup[bundleId] = Woken(pid: pid, known: [], until: sys.now() + startupHideFor, space: nil, budget: 64)
        Diagnostics.note("host: \(bundleId): the windows it orders in before Margin asks it for one parked out of sight as they come (pid \(pid))")
    }
    func stopHidingStartup(bundleId: String) {
        guard startup[bundleId].map({ $0.budget > 0 && sys.now() <= $0.until }) == true else { return }
        parkWoken()
        startup[bundleId]?.budget = 0
        Diagnostics.note("host: \(bundleId): its windows no longer parked as they come (\(startup[bundleId]?.parked.count ?? 0) parked)")
    }
    func hideWoken(bundleId: String) {
        guard let app = sys.running(bundleId: bundleId).first else { return }
        let known = Set((serverList(pid: app.pid) ?? []).map(\.number))
        var w = woken[bundleId].flatMap { $0.pid == app.pid ? $0 : nil } ?? Woken(pid: app.pid, known: [], until: 0, space: nil)
        w.known.formUnion(known)
        w.until = sys.now() + wakeHideFor
        w.budget += 1
        woken[bundleId] = w
    }
    func stopHidingWoken(bundleId: String) {
        parkWoken()
        woken[bundleId]?.budget = 0
    }
    // Its windows closed (or given up): the private Space they were in retired.
    func releaseWoken(bundleId: String) {
        guard let w = woken.removeValue(forKey: bundleId) else { return }
        if let space = w.space { retirePrivate(space) }
    }
    // Windows parked so, still open (their close not confirmed yet).
    func wokenParked(bundleId: String) -> [Int] { woken[bundleId]?.parked.filter { sys.bounds(window: $0) != nil } ?? [] }
    // The windows the presses opened so far, looked for now (out of sight at once: HostedSession.safariLinked asks while
    // an open waits for the link, when the poll is held off by that open; the woken window sat in Margin's Space, over
    // the page area, for the 15 s the link took, 2026-11-17 20:47).
    func wokenWindows(bundleId: String) -> Int {
        parkWoken()
        return woken[bundleId]?.seen ?? 0
    }
    // The menu's press that opens a window only to wake a profile (`press`, after `hideWoken`), made on the Desktop of
    // Margin's display when one of its app's windows is hosted in full screen: there, in Margin's Space, the window came
    // as a window, parked as it was listed, and its app took it into full screen ~250 ms later, in a Space of its own
    // (Margin's Space holds that app's tiles): macOS slid there, and that Space taken down under it left the display on
    // the Desktop until the page was placed again, ~2.5 s (2026-12-10 20:33:34, the real screen: Safari's Start Page, then
    // the Desktop, over a pick in Contacts' space; 19:44:33 the same over a swipe). On the Desktop it's a window and stays
    // one, as for a copy's ask (`frontBeforeAsk`). Under the freeze: that Desktop current, the press, its window waited for
    // and parked (`wakeAwayWait` at most), Margin's Space current again. Not in the engine's queue: an open there may be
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
                self.parkWoken()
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
            : came ? "its Desktop current in \(awayIn) ms, its window listed and parked \(cameIn) ms after the press"
            : "its Desktop current in \(awayIn) ms, no window within \(Int(options.wakeAwayWait * 1000)) ms of the press (parked when it comes)"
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
    private func parkWoken() {
        // (The windows a Safari Margin started orders in at its start too, woken ones or none: `parkStartup`.)
        defer { parkStartup() }
        guard !woken.isEmpty, !quitting, !quickOnItsWay else { return }
        for bundle in woken.keys.sorted() {
            guard var w = woken[bundle] else { continue }
            if sys.now() > w.until { w.budget = 0 }
            guard sys.processRuns(pid: w.pid) else { woken[bundle] = w; continue }
            // (Its windows parked so far kept parked, its budget spent or not.)
            keepParked(w, bundle: bundle, what: "it opened only to wake a profile")
            guard w.budget > 0 else { woken[bundle] = w; continue }
            for win in serverList(pid: w.pid) ?? [] where w.budget > 0 && !w.known.contains(win.number) && win.layer == 0 && win.bounds.width >= 100 && win.bounds.height >= 100 && !isHosted(window: win.number)
                && !quickWindows.contains(win.number) {
                let was = sys.spaces(window: win.number) ?? []
                guard !was.isEmpty else { continue } // (not ordered in yet: looked at again)
                w.known.insert(win.number)
                w.seen += 1
                if options.processPlacement { w.budget -= 1; continue }
                if w.space == nil { w.space = sys.createPrivateSpace() }
                guard let space = w.space, sys.move(window: win.number, to: space) else {
                    Diagnostics.warn("host: \(bundle): the window \(win.number) it opened only to wake a profile couldn't be parked out of sight")
                    continue
                }
                w.parked.append(win.number)
                w.budget -= 1
                Diagnostics.note("host: \(bundle): the window \(win.number) it opened only to wake a profile parked out of sight (it was in \(sys.currentSpace(onDisplayOf: marginSpace) == marginSpace ? "Margin's Space" : "a user Space"))")
                for s in was where s != marginSpace && sys.spaceType(s) == ManagedSpace.fullScreenType { dropWokenSpace(s, pid: w.pid, bundle: bundle, leaving: win.number) }
            }
            woken[bundle] = w
        }
    }

    // A window parked so that its app took into full screen afterwards, out of the private Space into a Space of its own
    // (2026-12-10 19:44:33, the real screen: a woken window parked as it was listed, Safari's full screen of it under way,
    // in its own Space with its toolbar 250 ms later; macOS slid the display there and back, Margin's window off it, and
    // the window shown then was taken for one off screen and placed again, ~1 s of a swipe). Back into its private Space
    // at once, that Space dropped as a woken window's first one is (`dropWokenSpace`: destroyed before macOS switches to
    // it, or Margin's Space shown again).
    private func keepParked(_ w: Woken, bundle: String, what: String) {
        guard let space = w.space else { return }
        for n in w.parked {
            guard let now = sys.spaces(window: n), !now.contains(space) else { continue }
            let full = now.filter { $0 != marginSpace && sys.spaceType($0) == ManagedSpace.fullScreenType }
            guard !full.isEmpty else { continue }
            guard sys.move(window: n, to: space) else {
                Diagnostics.warn("host: \(bundle): the window \(n) \(what) went into full screen and couldn't be parked again")
                continue
            }
            Diagnostics.note("host: \(bundle): the window \(n) \(what) went into full screen in a Space of its own after it was parked: parked again")
            for s in full { dropWokenSpace(s, pid: w.pid, bundle: bundle, leaving: n) }
        }
    }

    // The startup windows' look (`startup`): after the woken ones', never one the woken took or knew of at a press.
    private func parkStartup() {
        guard !startup.isEmpty, !quitting, !quickOnItsWay else { return }
        for bundle in startup.keys.sorted() {
            guard var w = startup[bundle] else { continue }
            if sys.now() > w.until { w.budget = 0 }
            // (Its app gone: its windows with it, their private Space retired.)
            guard sys.processRuns(pid: w.pid) else { if let space = w.space { retirePrivate(space) }; startup[bundle] = nil; continue }
            keepParked(w, bundle: bundle, what: "it ordered in at its start")
            if w.budget == 0 {
                // (No more taken: its private Space retired once every one parked in it is gone.)
                if w.parked.allSatisfy({ sys.bounds(window: $0) == nil }) {
                    if let space = w.space { retirePrivate(space) }
                    startup[bundle] = nil
                } else {
                    startup[bundle] = w
                }
                continue
            }
            let byWoken = woken[bundle].map { $0.known.union($0.parked) } ?? []
            for win in serverList(pid: w.pid) ?? [] where w.budget > 0 && !w.known.contains(win.number) && !byWoken.contains(win.number) && win.layer == 0 && win.bounds.width >= 100 && win.bounds.height >= 100
                && !isHosted(window: win.number) && !quickWindows.contains(win.number) {
                let was = sys.spaces(window: win.number) ?? []
                guard !was.isEmpty else { continue } // (not ordered in yet: looked at again)
                w.known.insert(win.number)
                if w.space == nil { w.space = sys.createPrivateSpace() }
                guard let space = w.space, sys.move(window: win.number, to: space) else {
                    Diagnostics.warn("host: \(bundle): the window \(win.number) it ordered in at its start couldn't be parked out of sight")
                    continue
                }
                w.parked.append(win.number)
                w.budget -= 1
                Diagnostics.note("host: \(bundle): the window \(win.number) it ordered in at its start (restored, or its own) parked out of sight (it was in \(was.contains(marginSpace) ? "Margin's Space" : "a user Space"))")
                for s in was where s != marginSpace && sys.spaceType(s) == ManagedSpace.fullScreenType { dropWokenSpace(s, pid: w.pid, bundle: bundle, leaving: win.number) }
            }
            startup[bundle] = w
        }
    }

    // A full-screen Space a woken window came up in, emptied by its parking. Opened from a full-screen window of its app's
    // (Safari's in Margin's Space), the window gets a full-screen Space of its own, and macOS switches the display to it a
    // few hundred ms later: Tirth's screen jumped away and back, and Safari's next window, the one Margin asked for, opened
    // in that Space and was taken for full screen there (2026-11-20 19:11:29, macOS's log: Space 764 added for window
    // 9788, current 300 ms later). Destroyed at once, before that switch, as an early full screen's own Space is: only its
    // app's (or no one's), with no other window of its app's in it and no hosted window. One already showing: Margin's
    // Space shown again first, the Space left for the poll to destroy (`destroyLeftSpaces`).
    // (`leaving`: the woken window itself, which may still read as in it right after its move.)
    private func dropWokenSpace(_ s: UInt64, pid: pid_t, bundle: String, leaving: Int) {
        guard let owner = sys.fullScreenSpaceOwners()?[s], [pid, 0].contains(owner) else { return }
        let others = (serverList(pid: pid) ?? []).contains { $0.number != leaving && $0.layer == 0 && $0.bounds.width >= 100 && $0.bounds.height >= 100 && sys.spaces(window: $0.number)?.contains(s) == true }
        guard !others, !hosts.values.contains(where: { sys.spaces(window: $0.window)?.contains(s) == true }) else { return }
        if sys.currentSpace(onDisplayOf: s) != s, sys.destroyFullScreenSpace(s) {
            Diagnostics.note("host: \(bundle): the full-screen Space \(s) the woken window came up in destroyed as it left (macOS never switches to it)")
            return
        }
        if sys.currentSpace(onDisplayOf: s) == s { _ = sys.setCurrentSpace(marginSpace) }
        leftSpaces.insert(s)
        saveMarker()
        Diagnostics.note("host: \(bundle): the full-screen Space \(s) the woken window came up in was showing: Margin's Space shown again, the Space destroyed at the next poll")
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
        let windows = hosts.values.compactMap { options.processPlacement && $0.phase == .parked ? nil : $0.window }
        await sys.prefetch(windows: windows + (marginWindow > 0 ? [marginWindow] : []))
    }

    private func pollNow() {
        if !picks.isEmpty { dropStalePicks() }
        // (A window out to a private Space and back (`outAndBack`, not always under `serial`): read mid-way it's "in no
        // Space", a stray brought back and placed alone (2026-11-22: a split's pane, the split gone). Held off as by an
        // operation.)
        if busy || movingOutAndBack > 0 || pressingAway > 0 {
            if let since = pollHeldSince {
                if since >= 0, sys.now() - since > 1 { Diagnostics.note("host: poll held off by an operation for over \(ms(since: since)) ms"); pollHeldSince = -1 }
            } else { pollHeldSince = sys.now() }
            return
        }
        pollHeldSince = nil
        forgetDeparted()
        // (A drag of the sidebar's edge never said over, no page area of it for `liveForget`: over.)
        if core.liveForgotten(now: sys.now(), forget: liveForget) { Diagnostics.note("host: live resize: no page area of the drag for \(Int(liveForget)) s and never said over: over"); dragging(false) }
        parkWoken()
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
            if options.processPlacement, host.phase == .parked, let d = host.direct, !leaving.contains(host.id),
               closedByItsApp(host),
               (sys.tiles(of: d.space).map { !$0.contains(d.tile) } ?? false) || (sys.tileWindow(d.tile).map { $0 != host.window } ?? false) {
                windowGone(host)
                continue
            }
            // AXHidden can remove a window from both lists until the app is shown again.
            if options.processPlacement && host.phase == .parked { continue }
            if host.launchedByMargin, !host.promoted, !host.docked, sys.policy(pid: host.pid) == .regular { promote(host, why: "its policy reads regular"); revealPromoted(host) }
            // (Closed and still listed by the window server, in no Space or off screen: gone at once, as two reads that
            // missed. Its unread reads counted by the core: twice in a row gone, one read can miss mid-transition.)
            let read: HostCore.PollRead = closedByItsApp(host) ? .closed : sys.bounds(window: host.window) == nil ? .unread : .read
            // The extension targets a specific Safari window. Waiting for a
            // replacement document after a confirmed close leaves the next
            // tab targeting a dead ID. An unread frame alone is insufficient.
            if options.processPlacement, host.safariWindow != nil, host.phase == .shown,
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
            if options.processPlacement, host.phase == .shown, marginHere {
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
        keepCurrentLate()
        lookOnScreen()
        lookForOthers()
        lookFront()
        lookAtTiles()
        lookAtShownBounds()
        if !retired.isEmpty { Task { await serial { await self.destroyRetired() } } }
        if !leftSpaces.isEmpty, marginSpace > 0, sys.currentSpace(onDisplayOf: marginSpace) == marginSpace {
            Task { await serial { await self.destroyLeftSpaces() } }
        }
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
        guard let id = shown, let host = hosts[id], host.phase == .shown, host.mode == .fullScreen, let app = observer.model.apps[host.pid],
              let mine = app.windows[host.window], let spaces = mine.spaces, !spaces.isEmpty else { return }
        let f = mine.bounds
        let fitSpace = host.tile != nil ? marginSpace : nil
        var seen: [Int: String] = [:]
        for w in app.windows.values where w.kind == .strip && w.spaces == spaces && WindowKinds.toolbarOf(w.bounds, window: f) {
            seen[w.number] = Self.toolbarState(w.bounds, alpha: w.alpha, layer: w.layer, onScreen: w.onScreen, window: f)
            if !host.toolbarFitAttempted, host.direct == nil, Self.clippedToolbar(w.bounds, window: f), w.alpha == 1, w.layer == 0,
               w.onScreen == true, w.misses == 0, mine.onScreen == true, mine.misses == 0,
               !liveOn, !isSafari(host), alone(id), !asking(host),
               let fitSpace, spaces == [fitSpace],
               HostLayout.near(f, frame(host), within: options.tolerance) {
                host.toolbarFitAttempted = true
                let window = host.window, strip = w.number
                Task { await self.serial { await self.fitToolbar(host, window: window, strip: strip) } }
            }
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

    // ---- Safari's own chrome (margin-core host/chrome.rs: the rules; SafariChrome.swift: the reads) ----
    // Each visible Safari window's keys kept out of its address field, and Margin's covers over what Safari draws over
    // it (the toolbar a sheet brings down, a page dialog, the find banner), told to its page (`onChrome`: the host and
    // its covers' JSON, nil: none). Looked at when its app says something of its chrome (the watch: at once), and at the
    // poll while a toolbar of one is out or a cover is up (a sheet's own notification can come seconds late). One look at a time; one asked meanwhile runs once it's done.
    var onChrome: ((HostID, String?) -> Void)?
    private var chromeSent: [HostID: String] = [:]
    private var chromeTries: [HostID: Int] = [:]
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

    private var chromeHosts: [Host] { visibleHosts.filter { $0.safariWindow != nil && $0.phase == .shown && $0.mode == .fullScreen } }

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
                "focusTries": chromeTries[h.id] ?? 0, "window": around.window ?? NSNull(), "others": around.others, "sheetKey": sheetKeys[h.id] ?? "none",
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

    // Its sheet's box now, on the screen (top left), nil: not read (the core's: its answer's backdrop hole, chrome.rs
    // `sheet_rect`, from its box's top left).
    private func sheetHole(_ h: Host) -> CGRect? {
        let last = chromeLast[h.id]
        let facts = chromeFacts(h, read: HostChromeRead(focus: "other", sheet: true, dialog: last?.dialog, find: last?.find))
        let answer = (core.call(["type": "chrome", "facts": [facts]])["chrome"] as? [[String: Any]])?.first
        guard let r = (answer?["backdrop"] as? [String: Any])?["hole"] as? [NSNumber], r.count == 4 else { return nil }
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
            if act, (answer["focusPage"] as? Bool) == true {
                chromeTries[h.id, default: 0] += 1
                focus.append(h)
            } else if act, keys != "address" && keys != "elsewhere" {
                chromeTries[h.id] = nil
            }
            // (Its print or save key's sheet gone: the run's hold let go; its window, moved for it, put back by the
            // engine's own placing, under the backdrop: the core's, chrome.rs `sheet_over`, `put_back`.)
            if (answer["sheetOver"] as? Bool) == true, sheetKeys[h.id] == "up" {
                sheetKeys[h.id] = nil
                sheetBefore[h.id] = nil
                Diagnostics.note("host: \(h.id): its print or save sheet gone")
            }
            if (answer["putBack"] as? Bool) == true { putBackAfterSheet(h) }
            var covers: [String: Any] = [:]
            if let bar = answer["bar"] as? NSNumber { covers["bar"] = bar }
            if let d = answer["dialog"] as? [String: Any] { covers["dialog"] = d }
            if let f = answer["find"] as? [String: Any] { covers["find"] = f }
            if let b = answer["backdrop"] as? [String: Any] { covers["backdrop"] = b }
            if (answer["lift"] as? Bool) == true, !covers.isEmpty { covers["lift"] = true }
            let json = covers.isEmpty ? nil : (try? JSONSerialization.data(withJSONObject: covers, options: [.sortedKeys])).flatMap { String(data: $0, encoding: .utf8) }
            if chromeSent[h.id] != json {
                let hole = (covers["backdrop"] as? [String: Any]).map { _ in "backdrop with its sheet's hole" }
                let kinds = [hole, covers["bar"] != nil ? "its toolbar's bar" : nil, (covers["dialog"] as? [String: Any]).map { "a \($0["kind"] ?? "?") card" }, covers["find"] != nil ? "a find bar" : nil].compactMap { $0 }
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
    // frozen, the window centred on its pane (a tile's rect moved sideways: a split's pane whose window is cut wider than
    // it), the key passed on to Safari exactly as pressed (a page that takes it still gets it), its sheet waited for on
    // the window server's word, then Margin's backdrop and its window lifted, the screen released once its page says
    // the backdrop's drawn. No sheet by the cap: the window put back, the screen released. The window stays moved until
    // its sheet is gone (`putBackAfterSheet`). Safari prints and saves: Margin replaces nothing of its panel.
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
        guard let h = hosts[id], h.pid == pid, chromeHosts.contains(where: { $0 === h }) else {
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
        // (Only a tile moves sideways at once (its rect); another window is left where it is.)
        let pane = pageOf(h), frame = h.tile != nil ? sys.bounds(window: h.window) : nil
        let begun = core.sheetKeyBegin(pane: pane, window: frame, tolerance: Double(options.tolerance), every: options.every)
        // (Its toolbar out before the key (its address field's) is no sheet's sign.)
        let outBefore = toolbarOut(h) != nil
        func seen() -> Bool { windowLayer(h) > 0 || !outBefore && toolbarOut(h) != nil }
        var a: [String: Any] = [:], frozen = false, said: [String] = []
        while true {
            a["now"] = sys.now()
            if a["passed"] as? Bool == true { a["sheet"] = seen() }
            if a["sheet"] as? Bool == true {
                let hole = sheetHole(h)
                a["hole"] = hole != nil
                // (Past the page area (Margin's sidebar, its edge): how far its window slides, the core's `sheet_shift`;
                // a tile only, which moves sideways at once. Asked once, before it's slid.)
                if let hole, a["shifted"] == nil, h.tile != nil {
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
                said.append(moved ? "its window centred on its pane (x \(Int(x)))" : "its window not moved (its tile's rect didn't take)")
            case "shift":
                let dx = (step["dx"] as? NSNumber)?.doubleValue ?? 0
                let x = (sys.bounds(window: h.window)?.minX ?? 0) + CGFloat(dx)
                let slid = await moveForSheet(h, x: x)
                if slid { movedForSheet.insert(id) }
                a["shifted"] = slid
                a["shift"] = NSNull()
                said.append(slid ? "its window slid \(Int(dx)) pt so its sheet stays inside the page area" : "its window not slid (its tile's rect didn't take)")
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

    // A tile's window moved sideways, its left edge to `x`, its size kept (its tile's rect moved by as much). True: there
    // within `tileWait`.
    private func moveForSheet(_ h: Host, x: CGFloat) async -> Bool {
        guard let tile = h.tile, let f = sys.bounds(window: h.window), let rect = sys.tileRect(tile) else { return false }
        let dx = x - f.minX
        let to = rect.offsetBy(dx: dx, dy: 0), want = f.offsetBy(dx: dx, dy: 0)
        sized(h, [to, want])
        guard sys.setTileRect(tile, to) else { return false }
        return await wait(options.tileWait, every: options.tileEvery) { self.sys.bounds(window: h.window).map { abs($0.minX - want.minX) <= self.options.tolerance } ?? false }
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
        guard let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return nil }
        let others = Set(hosts.values.map(\.window))
        return list.first { w in w.number != host.window && !others.contains(w.number) && w.bounds.height <= WindowKinds.stripMaxHeight && WindowKinds.toolbarOf(w.bounds, window: f) }?.number
    }

    // Its own full-screen toolbar out over its window now (the window server's read): how far and its height.
    private func toolbarOut(_ host: Host) -> (over: Int, height: Double)? {
        guard let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return nil }
        let others = Set(hosts.values.map(\.window))
        let spaces = sys.spaces(window: host.window)
        for w in list where w.number != host.window && !others.contains(w.number) && w.onScreen && w.bounds.height <= WindowKinds.stripMaxHeight && WindowKinds.toolbarOf(w.bounds, window: f) {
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

    // How far its own full-screen toolbar window is out over its window's top now (pt), nil: resting (or none).
    private func toolbarOver(_ host: Host) -> Int? {
        guard let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return nil }
        let others = Set(hosts.values.map(\.window))
        let spaces = sys.spaces(window: host.window)
        for w in list where w.number != host.window && !others.contains(w.number) && w.onScreen && w.bounds.height <= WindowKinds.stripMaxHeight && WindowKinds.toolbarOf(w.bounds, window: f) {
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

    // The first real width change lays out both windows. Grow into the edge by two points
    // and return under the same freeze, never shrinking below an app's minimum.
    private func fitToolbar(_ host: Host, window: Int, strip: Int) async {
        guard !quitting, !liveOn, isShown(host), host.phase == .shown, host.mode == .fullScreen,
              host.window == window, alone(host.id), !asking(host), !isCut(host),
              sys.windowOwner(strip) == host.pid, sys.associatedWindows(strip)?.contains(window) == true,
              let f = sys.bounds(window: window), HostLayout.near(f, frame(host), within: 1),
              let b = sys.bounds(window: strip), Self.clippedToolbar(b, window: f),
              let state = sys.windowOnScreen(strip), state.onScreen, state.alpha == 1 else { return }
        guard host.direct == nil else { return }
        guard let tile = host.tile, sys.tileWindow(tile) == window, let rect = tileRect(for: host),
              sys.tileRect(tile) == rect, let home = tileHome, rect.width + 2 <= home.width,
              sys.spaces(window: window) == [marginSpace], sys.spaces(window: strip) == [marginSpace],
              holdFreeze() else { return }
        defer { releaseFreeze(true) }
        var wide = rect
        wide.size.width += 2
        if wide.maxX > home.maxX { wide.origin.x -= 2 }
        sized(host, [wide, rect])
        guard sys.setTileRect(tile, wide) else { return }
        _ = await wait(options.liveWait, every: options.tileEvery) {
            self.sys.bounds(window: window).map { abs($0.width - wide.width) < 1 } ?? true
        }
        // The frame read can lag the request. Always undo the change while the tile is still
        // ours, using the current layout if the page area changed during the wait.
        guard host.tile == tile, host.window == window, sys.tileWindow(tile) == window else {
            sizeTilesSoon()
            return
        }
        let restored = sys.setTileRect(tile, tileRect(for: host) ?? rect)
        if restored {
            _ = await wait(options.liveWait, every: options.tileEvery) {
                self.sys.bounds(window: window).map { HostLayout.near($0, f, within: 1) } ?? true
            }
        } else { sizeTilesSoon() }
        Diagnostics.note("host: \(host.id): resized once for clipped toolbar \(strip), restored tile: \(restored)")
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
        s.member = host.member
        s.window = host.window
        s.windowGone = host.gone
        s.goneFor = host.gone ? host.goneAt.map { sys.now() - $0 } : nil
        s.fixedLauncher = host.gone && host.fixedLauncher
        s.wasShown = host.wasShown
        s.offPageReads = host.offPageReads
        s.marginCurrent = marginWindow == 0 || (sys.spaces(window: marginWindow)?.contains(marginSpace) != false && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace)
        s.offScreenReads = host.offScreenReads
        s.strayReads = host.strays
        if host.mode == .window, host.phase == .shown { s.atPage = atPageArea(host) }
        // (Live resize: its tile not at the page area: placed for another one, or found off it twice in a row.)
        s.tile = host.tile != nil
        s.tileStale = host.tile != nil && (!(host.placedPage.map { HostLayout.near($0, pageOf(host), within: options.tolerance) } ?? false) || host.offPageReads >= HostReconciler.offPageAfter)
        s.dragging = liveOn
        guard let app = observer.model.apps[host.pid] else { return s }
        let mine = app.windows[host.window]
        s.place = mine?.place ?? .unread
        s.onScreen = mine?.onScreen
        // (Never a window another host has, nor one a close revealed: the person's.)
        var others = Set(hosts.values.filter { $0 !== host }.map(\.window)).union(revealedWindows.keys)
        // (Live resize: a tile whose window closed keeps a placeholder window of its own, its app's, at the tile's rect
        // (the real Mac, 2026-11-18 01:19: Chameleon's windowless close, its placeholder 83816 at 260,8 1244×966 taken
        // for a replacement and adopted): never a replacement; the tile goes with its host.)
        for h in hosts.values { if let t = h.tile, let w = sys.tileWindow(t), w != h.window { others.insert(w) } }
        let parked = parkedOthers[host.pid]?.windows ?? []
        // (Only one host of an app speaks for its leftovers and strips: the core's, host/leftovers.rs `speaker`.)
        let speaks = core.speaks(host.id)
        // (A leftover or strip parked already is left alone while it stays parked; one its app took back out into a user
        // Space (restore-code, 2026-11-17: a leftover parked mid-way into its own full screen landed in that Space a
        // second later) is acted on again.)
        func stillParked(_ w: HostModelWindow) -> Bool { parked.contains(w.number) && [.parked, .nowhere, .unread].contains(w.place) }
        let rest = speaks ? app.windows.values.sorted(by: { $0.number < $1.number }).filter { !stillParked($0) && !others.contains($0.number) && $0.number != host.window } : []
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
            s.leftovers = a.leftovers.compactMap { l in app.windows[l.number].map { HostOther(number: l.number, place: $0.place, onScreen: $0.onScreen, closable: l.closable) } }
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
               !app.woken.contains(next.number), !parked.contains(next.number),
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
                guard w.alpha > 0, w.misses == 0 else { continue }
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
            if options.processPlacement && host.phase == .parked { continue }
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
            if host.member, host.phase == .shown, isVisible(id) || host.tile != nil { noteOffPage(host) } else if host.tile != nil, host.phase == .parked { noteOffPage(host) } else { host.offPageReads = 0 }
            guard let c = decide(host) else { continue }
            reconcileQueued = true
            Task { await serial {
                self.reconcileQueued = false
                guard let host = self.hosts[id] else { return }
                // (A tile sized or a member placed again for a window that left full screen by itself: back into full
                // screen instead, never a try of these.)
                if [.sizeTile, .placeAgain].contains(c), await self.leftFullScreen(host) { return }
                // (Read again in its turn: an operation in between may have settled it.)
                let now = self.situation(host)
                guard self.decide(host, now) == c, let tried = self.admitted(host, c) else { return }
                await self.apply(c, host, now, tried: tried)
            } }
            return
        }
    }

    // Live resize: the reconciler's `sizeTile` for the next host whose tile isn't at the page area (the one shown first),
    // asked at once rather than at the next poll, each its own turn in the queue (a show asked meanwhile goes between
    // them; it sizes its own tile first). Nothing while a drag is under way.
    private func sizeTilesSoon() {
        guard !quitting, !liveOn, tilesOK, !reconcileQueued else { return }
        // (The loop guard holding every reaction this second: no step now, since each would be held (its re-entry
        // budgeted, its sizing admitted) and ask for the next at once, again and again while the hold lasts. Asked once
        // more when the hold ends, the core's time.)
        if let until = core.guardHeldUntil(now: sys.now()) { return sizeTilesWhenHeldEnds(until) }
        for id in hosts.keys.sorted(by: { (rank($0), $0.raw) < (rank($1), $1.raw) }) {
            guard let host = hosts[id], host.tile != nil, host.phase != .preparing, !movedForSheet.contains(id) else { continue }
            guard decide(host) == .sizeTile else { continue }
            reconcileQueued = true
            Task { await serial {
                self.reconcileQueued = false
                guard let host = self.hosts[id] else { return self.sizeTilesSoon() }
                if await self.leftFullScreen(host) { return self.sizeTilesSoon() }
                let now = self.situation(host)
                guard self.decide(host, now) == .sizeTile, let tried = self.admitted(host, .sizeTile) else { return self.sizeTilesSoon() }
                await self.apply(.sizeTile, host, now, tried: tried)
            } }
            return
        }
    }

    // One retry of the tiles' sizing when the loop guard's hold ends (`until`, the core's), waited for on the engine's
    // clock as its other deadlines are; one at a time (a hold asked of again meanwhile keeps the one waiting).
    private var sizeRetryWaiting = false
    private func sizeTilesWhenHeldEnds(_ until: Double) {
        guard !sizeRetryWaiting else { return }
        sizeRetryWaiting = true
        let ends = sys.deadline(max(0, until - sys.now())) // (set now: no other wait on the clock passes it first)
        Task { [weak self] in
            await ends()
            guard let self else { return }
            self.sizeRetryWaiting = false
            self.sizeTilesSoon()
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

    // ---- a hosted window out of full screen by itself ----

    // Its window, shown as a full-screen member (a tile or a plain member), left full screen by itself and is still in
    // Margin's Space as a normal window: Safari's own Esc in its page exits its window's full screen (the real screen,
    // 2026-11-21, twice: its toolbar strip gone first, the window at its own frame, 0,46 667×865, its tile empty). Sizing
    // its tile or placing it as a member can't bring it back (its window isn't in the tile; it isn't full screen to leave),
    // and counted as a tile's fight it moved Safari down to members for its version, saved. Why it's taken so (nil: it
    // isn't, or not surely): its tile in Margin's Space holding no window of its; every toolbar window of its own gone
    // with the window still listed; Accessibility reading it out of full screen. A window full screen in its tile that
    // doesn't take the rect is a real fight: the loop guard's.
    private func leftFullScreenSign(_ host: Host) -> String? {
        guard host.phase == .shown, host.member, host.mode == .fullScreen, isVisible(host.id), !host.gone,
              sys.bounds(window: host.window) != nil, sys.spaces(window: host.window) == [marginSpace] else { return nil }
        if let t = host.tile {
            // (Still in its tile: full screen there, whatever else reads.)
            if sys.tileWindow(t) == host.window { return nil }
            if sys.tiles(of: marginSpace)?.contains(t) == true, sys.tileRect(t) != nil {
                return sys.tileWindow(t).map { "its tile \(t) holds another window, \($0)" } ?? "its tile \(t) is empty"
            }
        }
        if !host.toolbars.isEmpty, host.toolbars.allSatisfy({ sys.bounds(window: $0) == nil }) {
            return "its own toolbar window\(host.toolbars.count == 1 ? "" : "s") \(host.toolbars.sorted().map(String.init).joined(separator: ", ")) gone"
        }
        if observer.model.apps[host.pid]?.windows[host.window]?.ax?.fullScreen == false { return "Accessibility reads it out of full screen" }
        return nil
    }

    // In the reconciler's turn, before a tile is sized or a member placed again: its window out of full screen by
    // itself (`leftFullScreenSign`, else Accessibility's read now) is put back into full screen at its rect instead.
    // True: it was (nothing else to do this turn).
    private func leftFullScreen(_ host: Host) async -> Bool {
        guard hosts[host.id] === host, host.phase == .shown, host.member, host.mode == .fullScreen, isVisible(host.id) else { return false }
        var why = leftFullScreenSign(host)
        // (The window server's read alone isn't taken while Accessibility reads it full screen: its tile can read empty
        // for a moment after its window came back into Margin's Space (the real Mac, 2026-12-08 19:19:57: Safari's window
        // switched in 46 ms before, as the tiles were sized for a theme's new page area; its tile, destroyed under it as a
        // window out of full screen, left it full screen with no Space of its own: three full-screen asks failed, 6 s
        // each, behind "Opening Safari…", then the launcher). Left to the next read; out of full screen, Accessibility
        // reads it so.)
        if let sign = why, await sys.isFullScreen(pid: host.pid, window: host.window) == true {
            Diagnostics.note("host: \(host.id): \(sign), while Accessibility reads its window full screen: not taken for out of full screen (read again next time)")
            return false
        }
        if why == nil, sys.spaces(window: host.window) == [marginSpace], host.tile.map({ sys.tileWindow($0) != host.window }) ?? true,
           await sys.isFullScreen(pid: host.pid, window: host.window) == false {
            why = "Accessibility reads it out of full screen"
        }
        guard let why else { return false }
        return await reenterFullScreen(host, why)
    }

    // A "left full screen" event: back into full screen at its rect (the page area, its pane's, its card's), behind the
    // loader, the layout held; its old tile out of Margin's Space (empty: destroyed with the next look). Margin's own
    // operation: never a reaction the loop guard stops a host for, its budgets anew, its route kept (it comes back on
    // tiles when they're on). `returnsMax` times within `returnsWithin`; past that, false (left to the reconciler, said
    // once). Each one counts toward the guard's per-second hold (held: true, nothing else this turn).
    private func reenterFullScreen(_ host: Host, _ why: String) async -> Bool {
        switch core.spend(host.handle, .reentry, now: sys.now(), guarded: options.loopGuard) {
        case .go: break
        case .held(let until):
            Diagnostics.note("host: \(host.id): back into full screen held: too many reactions this second across every host (\(Int(max(0, until - sys.now()) * 1000)) ms more)")
            return true
        case .say(let count, _):
            Diagnostics.warn("host: \(host.id): its window left full screen again (\(why)), \(count) times in \(Int(options.returnsWithin)) s: left to the reconciler")
            return false
        case .said: return false
        }
        planned = true // (what this changes is Margin's plan, not a reaction)
        let t0 = sys.now()
        Diagnostics.note("host: \(host.id): its window left full screen by itself (\(why)), at \(sys.bounds(window: host.window).map(r) ?? "?") in Margin's Space: back into full screen at \(r(pageOf(host))), behind the loader (no tile's fight: no try counted, its route kept)")
        core.resetTries(host: host.id.raw)
        core.cleared(host: host.id.raw)
        let release = holdLayout(for: host)
        if host.tile != nil { await tileLeft(host) }
        host.member = false
        host.placedPage = nil
        host.toolbars = []
        host.offPageReads = 0
        host.phase = .preparing
        let result = await placeFullScreenNow(host, isNew: false, retrying: false)
        await release?()
        if case .failed = result, !isVisible(host.id) { emit(.unshown(host.id)) }
        if case .shown = result { Diagnostics.note("host: \(host.id): back in full screen at its rect in \(ms(since: t0)) ms") }
        checkListed("after \(host.id) came back into full screen")
        return true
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

    // A member shown in Margin's Space, the current one at rest, whose bounds aren't the page area it was placed for
    // (its app re-laid it out: restore-code's second window going full screen made the first the display's size):
    // counted (the reconciler places it again at the second read in a row). Not while macOS's own change may still land.
    private func noteOffPage(_ host: Host) {
        // (Live resize: a tile's window, shown or parked, off the page area its rect was set for: a tile change laid it
        // out again. Not during a drag: the one shown follows it, the others wait for its end.)
        if host.tile != nil {
            // (Parked: never counted. Its tile laid out again by a tile change Margin didn't make is left as it is
            // until it's shown (sized then, out of sight): sizing a parked tile makes its app draw a window in Margin's
            // Space, whose close lays the first two tiles out again: a loop, seen as blinking (Weather, 2026-11-18).)
            if host.phase == .parked { host.offPageReads = 0; return }
            var b: CGRect?
            if !liveOn, let placed = host.placedPage, HostLayout.near(placed, pageOf(host), within: options.tolerance) { b = sys.bounds(window: host.window) }
            let readable = b != nil && (host.phase == .parked ? sys.spaces(window: host.window) == [] : sys.spaces(window: host.window) == [marginSpace])
            host.offPageReads = core.offPageCount(host.offPageReads, readable: readable, atFrame: b.map { HostLayout.near($0, frame(host), within: options.tolerance) } ?? false)
            return
        }
        var b: CGRect?
        if sys.now() - shownAt > options.lateWatch, sys.spaces(window: host.window) == [marginSpace], sys.currentSpace(onDisplayOf: marginSpace) == marginSpace { b = sys.bounds(window: host.window) }
        let readable = b != nil && host.placedPage.map { HostLayout.near($0, pageOf(host), within: options.tolerance) } == true
        host.offPageReads = core.offPageCount(host.offPageReads, readable: readable, atFrame: b.map { HostLayout.near($0, pageOf(host), within: options.tolerance) } ?? false)
    }

    // One correction, through the engine's own steps, its line in the log (what was observed, what's done, the budget
    // left of it).
    private func apply(_ c: HostCorrection, _ host: Host, _ s: HostSituation, tried: Int) async {
        let left = HostReconciler.budget(of: c) - tried
        Diagnostics.note("host: \(host.id): \(s.text) → \(c.text) (\(left) left)")
        switch c {
        case .parkLeftover(let n), .parkStrip(let n):
            await parkOther(n, of: host)
        case .closeLeftover(let n):
            if await !closeOther(n, of: host) { await parkOther(n, of: host) }
        case .putAway(let n, let home):
            await putAway(n, home: home, of: host)
        case .parkAgain:
            await parkAgain(host)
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
                if options.processPlacement, host.guestFullScreen != nil || sys.spaces(window: host.window) != [marginSpace] ||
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
            if host.phase == .shown, host.member {
                host.placedPage = nil
                // (A tile whose rect didn't take: placed again out of full screen and in, the old way; its tile leaves
                // Margin's Space with its full screen, a new one comes in with the next.)
                if host.tile != nil {
                    Diagnostics.note("host: \(host.id): its tile's rect didn't take: placed again out of full screen and in")
                    _ = await placeFullScreen(host, isNew: false, retrying: false)
                } else {
                    _ = await place(host)
                }
            }
        case .sizeTile:
            if await sizeTile(host), isVisible(host.id) { hostedSaid = nil; hostedWindowsSaid = []; announceHosted() }
            sizeTilesSoon()
        default:
            break
        }
    }

    // A leftover or a strip of a hosted app's out of sight in a private Space of its app's (one for all of them), and a
    // full-screen Space of its own it leaves behind destroyed (owned by its app: never one of the person's).
    private func parkOther(_ n: Int, of host: Host) async {
        guard !options.processPlacement else { return }
        let spaces = sys.spaces(window: n) ?? []
        let owners = sys.fullScreenSpaceOwners() ?? [:]
        let own = spaces.filter { $0 != marginSpace && sys.spaceType($0) == ManagedSpace.fullScreenType && owners[$0] == host.pid }
        var entry = parkedOthers[host.pid]
        if entry == nil, let space = sys.createPrivateSpace() { entry = (space, []) }
        guard var e = entry else { return Diagnostics.note("host: \(host.id): no private Space for its window \(n)") }
        guard sys.move(window: n, to: e.space), await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: n) == [] }) else {
            parkedOthers[host.pid] = e.windows.isEmpty ? nil : e
            if e.windows.isEmpty { retirePrivate(e.space) }
            return Diagnostics.note("host: \(host.id): its window \(n) didn't go out of sight")
        }
        e.windows.insert(n)
        parkedOthers[host.pid] = e
        for space in own where sys.spaceExists(space) == true {
            ownSpaces.insert(space)
            if await !destroyOwn(space) { leftSpaces.insert(space) }
        }
        saveMarker()
    }

    // The person's own window (the core's `putAway`) out of Margin's Space, back on its Desktop: `home`, the Desktop it was
    // last read in, while that's still a Desktop; else the Desktop of Margin's display. Never closed, never parked: it's
    // theirs, as they left it (its frame untouched).
    private func putAway(_ n: Int, home: UInt64?, of host: Host) async {
        let dest = home.flatMap { sys.spaceExists($0) == true && sys.spaceType($0) == ManagedSpace.desktopType ? $0 : nil } ?? sys.desktop(onDisplayOf: marginSpace)
        guard let dest else { return Diagnostics.note("host: \(host.id): the person's own window \(n) not put away: no Desktop found") }
        guard sys.move(window: n, to: dest), await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: n) == [dest] }) else {
            return Diagnostics.note("host: \(host.id): the person's own window \(n) didn't go back on its Desktop \(dest)")
        }
        Diagnostics.note("host: \(host.id): the person's own window \(n) put back on its Desktop \(dest)\(dest == home ? "" : " (Margin's display's)")")
    }

    // A leftover Margin may close (`HostOther.closable`): its own close button (Accessibility, on the current Space). True:
    // gone. Not gone (its app asked about unsaved work, or the press wasn't taken): parked by the caller, said.
    private func closeOther(_ n: Int, of host: Host) async -> Bool {
        let pressed = await sys.close(pid: host.pid, window: n)
        let gone = pressed ? await wait(options.closeWait, every: options.lookEvery) { self.sys.bounds(window: n) == nil } : false
        if !gone { Diagnostics.note("host: \(host.id): its leftover \(n) \(pressed ? "didn't close (its app may be asking about unsaved work)" : "wasn't closed (its close button wasn't pressed)"): parked instead") }
        return gone
    }

    // The leftovers and strips parked for an app given back to its Desktop (before its app quits: one that doesn't
    // quit keeps them where the person can find them), their private Space retired.
    private func releaseOthers(_ pid: pid_t) async {
        guard let e = parkedOthers.removeValue(forKey: pid) else { return }
        if let desktop = sys.desktop(onDisplayOf: marginSpace) {
            for n in e.windows.sorted() where sys.bounds(window: n) != nil { _ = sys.move(window: n, to: desktop) }
        }
        retirePrivate(e.space)
        saveMarker()
    }

    // Parked, found in a user Space (macOS put it on a Desktop, its app took it to full screen): parked again.
    private func parkAgain(_ host: Host) async {
        guard !options.processPlacement else { return }
        guard host.phase == .parked, let spaces = sys.spaces(window: host.window), !spaces.isEmpty else { return }
        let own = spaces.filter { $0 != marginSpace && sys.spaceType($0) == ManagedSpace.fullScreenType }
        if !host.member, !own.isEmpty {
            let frozen = holdFreeze()
            await backOut(host)
            releaseFreeze(frozen)
        }
        if let priv = host.privateSpace, sys.move(window: host.window, to: priv) {
            _ = await wait(options.parkWait) { self.sys.spaces(window: host.window) == [] }
        } else {
            host.privateSpace = nil
            _ = await parkMember(host, emitting: false)
        }
        host.strays = 0
        for space in own where sys.spaceExists(space) == true && ownSpaces.contains(space) {
            if await !destroyOwn(space) { leftSpaces.insert(space) }
        }
        saveMarker()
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

    // A new window of its app's hosted in place of the one it replaced (or that went): as a window in the page area
    // (fast: no full-screen change), its full screen tried again the next time it's shown from parked (if it can go
    // full screen). Shown: into Margin's Space, framed, its app in front; parked: into its private Space. One already
    // in full screen stays so (the core's, host/model/budget.rs `adopted`; 2026-12-05, Safari's transient window made its
    // main while still full screen was taken for a window and later asked into full screen again): a member where it
    // stands in Margin's Space, kept as it is at the page area, else placed again; one in a full-screen Space of its own
    // placed from there; parked, a member in its private Space, placed again at its next show.
    private func adopt(_ host: Host, _ n: Int) async {
        let old = host.window
        guard host.borrowed == nil else { return }
        if let d = host.direct, sys.tileWindow(d.tile) == old, ownsWindow(host) {
            guard await returnDirect(host) else { return }
        }
        let replacingLauncher = host.fixedLauncher
        // Some splash windows are themselves resizable and can enter full screen.
        // Let the first replacement use the same immediate fit as a chooser's document.
        let replacingStartup = !host.fittedReplacement && host.launchedByMargin && !isSafari(host)
            && host.mode == .fullScreen && host.outsideOpens == 0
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
        // (Live resize: its tile, left with a placeholder window of its app's at the tile's rect, on screen in Margin's
        // Space (the real Mac, 2026-11-18 01:25: replacesWindow's), destroyed with it, under the freeze; every rect again.)
        if let t = host.tile {
            host.tile = nil
            goneTiles.insert(t)
            tilesSettled = false
            let frozen = holdFreeze()
            await dropGoneTiles()
            await reapplyTiles()
            releaseFreeze(frozen)
        }
        let info = await sys.window(pid: host.pid, number: n)
        // (In full screen: Accessibility's word (read on the current Space only), else the window server's: in a
        // full-screen Space of its own app's, or no one's, that isn't Margin's.)
        let spaces = sys.spaces(window: n) ?? []
        let inMargin = spaces.contains(marginSpace)
        let owners = sys.fullScreenSpaceOwners()
        let ownFull = spaces.first { s in s != marginSpace && sys.spaceType(s) == ManagedSpace.fullScreenType && (owners.map { [host.pid, 0].contains($0[s] ?? host.pid) } ?? true) }
        let isFull = info?.fullScreen == true || ownFull != nil
        // (A shown member's failures forgotten: not a failure, its app's own doing. Full screen tried again at its next
        // show when its window can and it never failed. Its mode: the core's, per host and per run.)
        resetDirect(host)
        host.directHome = nil
        host.directAttempt = .ready
        host.departedTo = nil
        let asFull = core.adopted(host.handle, canFullScreen: !options.processPlacement && (info?.canFullScreen ?? true), fullScreen: !options.processPlacement && isFull)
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
        host.member = false
        host.placedPage = nil
        host.fullScreenSpace = nil
        host.unseen = false
        host.taken = !options.directTiles
        host.away = true
        host.frameChanged = false
        host.original = isFull ? nil : sys.bounds(window: n)
        host.originalSpace = spaces.first { sys.spaceType($0) == ManagedSpace.desktopType } ?? sys.desktop(onDisplayOf: marginSpace)
        host.resizable = info?.resizable ?? true
        host.mode = asFull ? .fullScreen : .window
        if asFull, inMargin {
            // (A member already: its place kept if it's the page area's.)
            host.member = true
            if sys.bounds(window: n).map({ HostLayout.near($0, frame(host), within: options.tolerance) }) == true { host.placedPage = pageOf(host) }
        }
        saveMarker()
        switch host.phase {
        case .shown where asFull:
            if host.member, host.placedPage != nil {
                hostedSaid = nil
                announceHosted()
                _ = await front(host)
                Diagnostics.note("host: \(host.id): its app's window \(n) adopted in place of \(old) in \(ms(since: t0)) ms (in full screen, a member at the page area already: kept as it is)")
            } else {
                if !inMargin, let own = ownFull { host.fullScreenSpace = own; ownSpaces.insert(own) }
                saveMarker()
                var placedNow = false
                if case .shown = await placeFullScreen(host, isNew: false, retrying: false) { placedNow = true }
                Diagnostics.note("host: \(host.id): its app's window \(n) adopted in place of \(old) in \(ms(since: t0)) ms (in full screen \(inMargin ? "in Margin's Space" : ownFull != nil ? "in a Space of its own" : "unread where"): placed in full screen\(placedNow ? "" : ", NOT shown"))")
            }
        case .shown:
            if options.processPlacement {
                guard await placeProcess(host) else { return }
            } else if sys.spaces(window: n) != [marginSpace] {
                _ = sys.move(window: n, to: marginSpace)
                _ = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: n) == [self.marginSpace] }
            }
            // The new document replacing a chooser or splash is already the selected page. Consume
            // the ordinary retry here, without a second open, relaunch or a switch away and back.
            if !options.processPlacement, replacingLauncher || replacingStartup, host.retryFullScreen, isVisible(host.id), !quitting, !preparing,
               sys.spaces(window: n) == [marginSpace] {
                var project = info
                if project == nil {
                    _ = await wait(options.memberWait, every: options.lookEvery) {
                        project = await self.sys.window(pid: host.pid, number: n)
                        return project != nil || self.quitting || self.sys.windowOwner(n) != host.pid
                    }
                }
                if let project, project.canFullScreen, project.resizable, !project.minimized, !project.modal,
                   project.role?.hasSuffix("AXStandardWindow") != false, !(await isAsking(host)),
                   !quitting, hosts[host.id] === host, isVisible(host.id), host.window == n,
                   sys.windowOwner(n) == host.pid, sys.spaces(window: n) == [marginSpace],
                   core.bringIn(host.handle, .route, isNew: false, retrying: false, preparing: preparing) == .fullScreenAgain {
                    host.fittedReplacement = true
                    host.resizable = true
                    hostedSaid = nil
                    saveMarker()
                    let result = await placeFullScreen(host, isNew: false, retrying: false)
                    Diagnostics.note("host: \(host.id): its app's window \(n) adopted in place of \(old) in \(ms(since: t0)) ms (fitted replacement, \(host.mode.rawValue): \(result))")
                    return
                }
            }
            let placed = await placeWindow(host)
            hostedSaid = nil
            announceHosted()
            _ = await front(host)
            Diagnostics.note("host: \(host.id): its app's window \(n) adopted in place of \(old) in \(ms(since: t0)) ms (window mode\(placed ? "" : ", NOT fitted")\(host.retryFullScreen ? "; full screen tried again at its next show" : ""))")
        case .parked:
            if host.privateSpace == nil { host.privateSpace = sys.createPrivateSpace() }
            if let priv = host.privateSpace { _ = sys.move(window: n, to: priv) }
            if asFull {
                // (Still full screen in its private Space: a parked member, placed again at its next show; a Space of its
                // own it left, emptied, destroyed with the others left.)
                host.member = true
                if !inMargin, let own = ownFull { leftSpaces.insert(own) }
            }
            saveMarker()
            Diagnostics.note("host: \(host.id): its app's window \(n) adopted in place of \(old) (parked\(asFull ? ", in full screen: a member, placed again at its next show" : ""))")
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

    // What the observer follows: every app Margin hosts a window of or started, its hosted windows, the ones parked in a
    // private Space Margin made, the ones it opened only to wake it.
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
            if host.phase == .parked, let priv = host.privateSpace { t.parked[host.window] = priv }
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
        for (pid, p) in parkedOthers {
            guard var t = out[pid] else { continue }
            for n in p.windows { t.parked[n] = p.space }
            out[pid] = t
        }
        for w in woken.values {
            guard var t = out[w.pid] else { continue }
            t.woken.formUnion(w.parked)
            if let space = w.space { for n in w.parked { t.parked[n] = space } }
            out[w.pid] = t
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
        let fine = host.phase == .preparing || (host.phase == .shown ? spaces == [marginSpace] && marginHere && screen.isEmpty : spaces == [])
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

    // macOS finishing its own full-screen change after the engine is done with it (2026-11-17): for `lateWatch` after a
    // full-screen ask, a Space made current on Margin's display that wasn't listed before the ask is undone at the
    // poll's read (said). A Space the person had (listed before, or any Desktop) is never touched.
    private func keepCurrentLate() {
        guard let ask = lateAsk else { return }
        guard sys.now() - ask.at < options.lateWatch else { lateAsk = nil; return }
        guard marginSpace > 0, !quitting, let now = sys.currentSpace(onDisplayOf: marginSpace), now != marginSpace, !ask.before.contains(now),
              sys.spaceType(now) != ManagedSpace.desktopType else { return }
        let done = sys.setCurrentSpace(marginSpace)
        Diagnostics.note("host: macOS made Space \(now) current \(ms(since: ask.at)) ms after a full-screen ask, once the engine was done: Margin's Space \(done ? "made current again" : "couldn't be made current again")")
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

    // At launch after a clean quit (no marker): with process placement only, the leftover full-screen Spaces swept (destroyDeadSpaces).
    func sweepAtLaunch() async {
        guard options.processPlacement else { return }
        await serial { await self.destroyDeadSpaces("at launch") }
    }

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
    // A window-mode host's window's floor in a split's pane (docs/PEEK-SPLIT.md §4c, margin-core's `window_floor`): its
    // window can't be made smaller, and a window-mode window doesn't lie under the next pane as a tile does (it's drawn
    // over it, or past the display's edge), so its pane is never laid out below it. A fixed size: its size now; a
    // resizable one: its own minimum as learnt. Nil: none (another mode's window is cut at its pane, §4b).
    func floor(of id: HostID) -> CGSize? {
        guard let h = hosts[id], h.mode == .window, let b = sys.bounds(window: h.window) else { return nil }
        return HostLayout.windowFloor(resizable: h.resizable, size: b.size, learnt: h.windowMin)
    }

    // The visible host whose window (else whose rect) is under a point (top left), the frontmost first: a press's.
    func visibleHost(at point: CGPoint) -> HostID? {
        for h in visibleHosts.reversed() {
            if (sys.bounds(window: h.window).map { $0.intersection(frame(h)) } ?? frame(h)).contains(point) { return h.id }
        }
        return nil
    }

    // A private Space a window was just moved out of: destroyed later, never in the same breath as the move.
    private func retirePrivate(_ space: UInt64) {
        guard options.privateRetire > 0 else { _ = sys.destroyPrivateSpace(space); return }
        retired[space] = sys.now()
    }

    // The retired private Spaces old enough, destroyed (the poll); `all`: every one, the youngest's settle waited out
    // first (Margin's quit: 0.3 s at most, so a window just given back to its Desktop isn't taken with its Space).
    private func destroyRetired(all: Bool = false) async {
        if all, let youngest = retired.values.max() {
            let left = min(options.privateRetire, 0.3) - (sys.now() - youngest)
            if left > 0 { await sys.sleep(left) }
        }
        for (space, at) in retired where all || sys.now() - at >= options.privateRetire {
            _ = sys.destroyPrivateSpace(space)
            retired[space] = nil
        }
    }

    // A window just moved into Margin's Space, the Space it came from destroyed: in place only once it has stayed in
    // Margin's Space alone, where it should be, for `memberSettle` (the read right after the destroy said so on the real
    // Mac and the window was in no Space a moment later). Found in no Space meanwhile: put back into Margin's Space
    // (`memberReadds` times at most), the clock started again. (in place, how many times it was put back)
    private func settleMember(_ host: Host, at ok: () -> Bool = { true }, each: () -> Void = {}) async -> (Bool, Int) {
        var since: Double?
        var readds = 0
        let settled = await wait(options.memberWait + options.memberSettle * Double(options.memberReadds + 1), every: options.memberEvery) {
            each()
            let spaces = self.sys.spaces(window: host.window)
            if spaces == [], readds < self.options.memberReadds {
                readds += 1
                since = nil
                _ = self.sys.move(window: host.window, to: self.marginSpace)
                return false
            }
            guard spaces == [self.marginSpace], ok() else { since = nil; return false }
            let from = since ?? self.sys.now()
            since = from
            return self.sys.now() - from >= self.options.memberSettle
        }
        if readds > 0 { Diagnostics.note("host: \(host.id): its window was in no Space after its move into Margin's (\(readds) time\(readds == 1 ? "" : "s")): put back\(settled ? ", there now" : ", still not there")") }
        return (settled, readds)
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
    // loading again (giveUp, fallBack). Never for a window made ready out of sight (`preparing`: covered, then parked).
    private func revealNow(_ host: Host) {
        parkWoken() // (a window ordered in meanwhile, the poll held off by this operation: out of sight before the hole opens)
        // (Not Safari's: its own sidebar is hidden after this point, `settleSidebar`; revealed then, as before.)
        // (Whether: the core's, host/evidence.rs `reveal_now`; its place read only when the rest allows it.)
        let early = options.revealEarly, later = isSafari(host), already = revealed == host.id
        let inPlace = early && !preparing && !later && !already && sys.spaces(window: host.window) == [marginSpace]
            && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
            && sys.bounds(window: host.window).map({ HostLayout.near($0, frame(host), within: options.tolerance) }) == true
        guard core.revealNow(early: early, preparing: preparing, later: later, revealed: already, inPlace: inPlace) else { return }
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
        hostedTile?(shownFillsPage)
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
        for h in watchedForBounds { if let b = sys.bounds(window: h.window) { seen[h.window] = b } }
        boundsSaid = seen
        hostedWindow?(number)
    }

    // A visible window-mode host's window sized or moved since Margin's window last read it, by its app (VoiceOver
    // Utility, the real Mac 2026-12-06: placed at 819×540, it made itself 857×553 a moment after, its top left kept; the
    // reconciler centred it again, but its hole stayed the old one, the window cut by Margin's window until the next
    // switch to it) or by anything else: Margin's window told again, its holes read again; in a split its pane's floor
    // asked again with it (`announceHosted`'s `sayMinimum`: its page lays its pane out at the window's new size). The
    // reconciler centres it (`frameWindow`). Not in a drag's frames, nor mid-way through a layout.
    private var boundsSaid: [Int: CGRect] = [:]
    private var watchedForBounds: [Host] {
        let visible = visibleHosts
        return (visible.isEmpty ? shown.flatMap { hosts[$0] }.map { [$0] } ?? [] : visible).filter { $0.mode == .window && $0.phase == .shown }
    }
    func windowedAppPID(_ number: Int) -> pid_t? {
        guard let host = watchedForBounds.first(where: { $0.window == number }), case .app = host.target else { return nil }
        return host.pid
    }

    func windowDragged(pid: pid_t, window: Int) {
        guard !liveOn, !applyingLayout, !busy, let host = watchedForBounds.first(where: { $0.window == window && $0.pid == pid }),
              case .app = host.target else { return }
        host.draggedIn = windowArea(host)
        lookAtShownBounds()
    }

    private func keepPlacement(_ host: Host, frame: CGRect, page: CGRect) -> Bool {
        guard let area = host.draggedIn, HostLayout.near(area, page, within: options.tolerance) else { return false }
        return PointerWatch.buttonsDown || page.insetBy(dx: -options.tolerance, dy: -options.tolerance).contains(frame)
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
        }
        guard !changed.isEmpty else { return }
        Diagnostics.note("host: \(changed.joined(separator: "; ")) since Margin's window read it: told again")
        hostedSaid = nil
        announceHosted()
    }

    // Every visible host's window, back to front, while more than one is visible (Margin's window's holes), and once
    // ([]) when it's one again: nothing said while only one ever is. Not mid-way through a layout's change (said at
    // its end, as it is then).
    // `live`: a drag's frame (`follow`): each one's rect as the page measured it in that frame, not its window's frame yet.
    private func sayHostedWindows(live: HostPlacement? = nil) {
        guard !applyingLayout, let tell = hostedWindows else { return }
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
            sys.reveal()
            freezeVirtual = true
            Diagnostics.note("host: the freeze let go for the screen's cover over the transitions")
        }
        return true
    }
    // (A cover that is only a panel, in the ordinary Spaces' tier, doesn't hide macOS's own drawing of a window going
    // into full screen or of a Space sliding: without the freeze under it, apps were seen zooming and sliding over Margin
    // (the real screen, 2026-12-17 20:21). Only a cover in its own Space over the transitions takes the freeze's place.)
    private func releaseCover() {
        guard coverHolds > 0 else { return }
        coverHolds -= 1
        guard coverHolds == 0 else { return }
        // (Holds still on the screen: frozen again for them as the cover goes, its page back under the freeze.)
        if freezeVirtual, freezeHolds > 0, sys.freeze() { freezeVirtual = false }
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
        if freezeVirtual { freezeVirtual = false } else { sys.reveal() }
    }
    private func say(loading id: HostID?) {
        if id == nil, loadingHeld { return }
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
        guard sys.freeze() else { return false }
        freezeHolds = 1
        return true
    }
    // The screen frozen again under the holds there are, when the freezer's watchdog revealed it meanwhile (a step that
    // outlasted its ~1.7 s): the next moment frozen for them all, revealed as the last lets go, as before.
    private func freezeAgain() {
        guard freezeHolds > 0, !screenHeld else { return }
        if sys.freeze() { freezeVirtual = false }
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

    // The full-screen Space `number` (Margin's window) is in, nil if it's in none.
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? {
        guard let spaces = sys.spaces(window: number) else { return nil }
        if allowDesktop && options.processPlacement {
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
            self.parkWoken() // (a window opened to wake a profile during it: out of sight before anything else is seen)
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
        // (Live resize: Margin's window in another full-screen Space now: its hosts' tiles taken over from the old one.)
        if tilesFor != 0, tilesFor != marginSpace, hosts.values.contains(where: { $0.tile != nil }) { await adoptTiles(from: tilesFor) }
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
        }
        // (The app reused as it runs, or started: the core's run, host/launch.rs.)
        let stage = groupOperations != nil && options.processPlacement && options.directTiles &&
            !preparing && !applyingLayout && destination == .fullScreen(marginSpace) &&
            bundle != options.safariBundle && sys.stageLaunch(bundleId: bundle)
        let ready = await makeReady(id, bundle: bundle, wanted: openWanted, hidden: stage)
        if let waited = ready.exitsWaited { times.append("its last instance's exit waited for \(waited) ms") }
        var app: HostApp
        var startedNow = false
        let startedDocked = ready.docked
        switch ready.outcome {
        case .reused(let first):
            // (An app the person opened is hosted as it is: never started again or quit, its Dock icon left.)
            app = first
            if case .safariWindow = target, let pending = enteringSafari, pending.identifies(first) {
                enteringSafari = nil
                startedNow = true
                times.append("launch during full-screen entry")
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
        if options.processPlacement, let previous = failedPlacements[app.pid] {
            // A first click while the window is still settling (or asking a
            // question) must not turn every later retry into an outside open.
            if startedNow || !previous.app.identifies(app) || sys.now() - previous.at > options.returnsWithin {
                failedPlacements[app.pid] = nil
            } else if case .app = target, !preparing, !quitting, openWanted?() != false,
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
        if options.processPlacement {
            // Never assign a person's whole process. The explicit card can lend
            // one eligible window through its own, newly created native tile.
            guard launchedByMargin, launched[app.pid]?.identifies(app) == true else {
                if takingOutside == id, case .app = target, app.identifies(sys.app(pid: app.pid)) {
                    if options.directTiles, case .fullScreen = destination, !preparing, !quitting,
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
        }
        var number: Int?
        if case .safariWindow(let profile, let role) = target, options.processPlacement || !launchedByMargin || profile != nil || role != .main || hosts.values.contains(where: { $0.pid == app.pid }) {
            // A window of Margin's own in Safari: asked of its extension, known as the window that wasn't there before.
            if !launchedByMargin {
                switch sys.safariAutoShowsToolbar() {
                case false?: Diagnostics.note("host: Safari's own AutoShowToolbarInFullScreen is off: its toolbar shows over the page in full screen (known gap; its setting is left as it is)")
                case nil: Diagnostics.note("host: Safari's AutoShowToolbarInFullScreen didn't read: its own setting decides whether its toolbar shows")
                default: break
                }
            }
            let linked = await safariLinked?(profile) ?? true
            // A restored tab can ask about access while the link or its first
            // snapshot is arriving. Don't create another window under the dialog.
            let firstSafari = options.processPlacement && role == .main && launchedByMargin &&
                !hosts.values.contains(where: { $0.pid == app.pid })
            if firstSafari, let failure = await safariStartupQuestion(app, id: id) { return failure }
            if !linked {
                if startedNow { await quitApp(app.pid, bundle: bundle) }
                return fail(id, .window, "Safari's extension didn't link")
            }
            // A window made ready out of sight in a Safari started hidden (LaunchServices' hide option, as every app Margin
            // starts with no Dock icon): unhidden first, never activated. Seen on the real Mac 2026-11-16: a hidden
            // Safari asked for an unfocused window answers its id but orders nothing in, so the window server never
            // lists it. It's asked focused (as every other window Margin asks of Safari), so Safari unhides and orders
            // it in anyway; unhidden first, the windows it orders in as it's unhidden come before the list below.
            if preparing, sys.isHidden(pid: app.pid) == true {
                let t = sys.now()
                if sys.unhide(pid: app.pid) {
                    var last = Set((serverList(pid: app.pid) ?? []).map(\.number)), since = sys.now()
                    _ = await wait(options.unhideSettleWait, every: options.memberEvery) {
                        let now = Set((self.serverList(pid: app.pid) ?? []).map(\.number))
                        if now != last { last = now; since = self.sys.now() }
                        return self.sys.isHidden(pid: app.pid) != true && self.sys.now() - since >= self.options.unhideSettle
                    }
                    times.append("unhidden \(ms(since: t))")
                } else {
                    Diagnostics.note("host: \(id): Safari is hidden and didn't take the unhide: its window asked anyway")
                }
            }
            // Every window Safari has now, on every Space (the window server's), and the ones Accessibility lists: read
            // before the ask, so the window it makes is the one that wasn't there.
            let before = Set((serverList(pid: app.pid) ?? []).map(\.number)).union((await sys.windows(pid: app.pid) ?? []).map(\.number))
            // A card's or a pane's window (docs/PEEK-SPLIT.md §2, §4) is asked in full screen (the session's newWindow
            // `fullscreen`): Safari makes it in a full-screen Space of its own, and macOS switches the display to that
            // Space as the window comes (the real screen, 2026-11-21 13:26:01: a pane's window, the Dock's
            // `fullscreened` then `becameCurrent` of the new Space and back, animated: "it slided the window"). So the
            // freeze is held from the ask (it's the only moment macOS would visibly change Spaces) and handed to the
            // window's placing, which takes its new Space by the early path (reserved for its rect, its tile moved into
            // Margin's Space, that Space destroyed) and lets the freeze go as soon as that Space is gone. Margin's Space
            // is kept current meanwhile: macOS's switch undone at once (a Space the person went to is left alone).
            // A profile's main window asked while Safari is in front (one of its windows shown, in full screen): Safari
            // may make it in full screen too, in a Space of its own, and macOS slid to that Space as the window came,
            // its page over the whole screen for ~0.5 s before Margin took it (2026-12-10, the real screen: p464's
            // window asked over p646's, "none on a Space shown" 0.5 s into the ask). Held as a card's is, whichever
            // way it comes: frozen from the ask, Margin's Space kept current, a Space of its own taken by the early path.
            // Not only with Safari in front: one of its windows hosted in full screen is enough (2026-12-10 19:44:41, the
            // real screen: a search's window asked with Contacts in front came up in a Space of its own, and macOS slid
            // to it for ~0.1 s, Margin's window off the display).
            let fullScreenHosted = hosts.values.contains { $0.pid == app.pid && $0.mode == .fullScreen && $0.phase != .preparing }
            let born = !options.processPlacement && (role != .main || sys.frontApp() == app.pid || fullScreenHosted) && !preparing
            let bornBefore: Set<UInt64>? = born ? sys.fullScreenSpaceOwners().map { Set($0.keys) } : nil
            let bornFrozen = born && holdFreeze()
            // Out of sight: Margin's Space kept current while Safari makes its window (asked focused, Safari comes to the
            // front and macOS may switch to the Space its new window opens in, the Desktop): undone at once.
            let keepSpace = (preparing || born) && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
            var undone = 0
            func keepMarginCurrent() {
                guard keepSpace, let now = sys.currentSpace(onDisplayOf: marginSpace), now != marginSpace else { return }
                if born, bornBefore?.contains(now) == true || sys.spaceType(now) == ManagedSpace.desktopType { return } // (the person's)
                if sys.setCurrentSpace(marginSpace) { undone += 1 }
            }
            // Its new window comes on Margin's Space as a normal window, or in a full-screen Space of its own, before
            // Margin takes it in: covered from the ask, Margin's live page on the cover (the real screen, 2026-12-17:
            // Safari's window seen whole on Margin's Space for 0.2 s before the entry's cover went up).
            // A question Safari puts up meanwhile is never under it (read every half second, and before its own wait).
            var safariCovered = options.processPlacement && options.directTiles && groupOperations != nil && !preparing &&
                !quitting && destination == .fullScreen(marginSpace) && !sys.screenAway() &&
                sys.currentSpace(onDisplayOf: marginSpace) == marginSpace && holdCover()
            var safariAskRead = sys.now()
            func uncoverSafari() { if safariCovered { safariCovered = false; releaseCover() } }
            func uncoverSafariIfAsking() async {
                guard safariCovered else { return }
                safariAskRead = sys.now()
                if await sys.asking(pid: app.pid, window: 0) == true { uncoverSafari() }
            }
            defer { uncoverSafari() }
            // (The window asked for now is Margin's own: never parked as one Safari ordered in at its start.)
            stopHidingStartup(bundleId: bundle)
            // (A card's or a pane's window: asked for in its role, kept apart from the profile's main one.)
            let ask: ((String?) async -> HostSafariWindow?)? = role == .main ? requestSafariWindow : requestRoleWindow.map { r in { await r($0, role) } }
            guard let request = ask, let asked = await request(profile) else {
                releaseFreeze(bornFrozen)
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
                return fail(id, .window, "Safari's extension wasn't asked for a window (no link)")
            }
            keepMarginCurrent()
            var seen = 0
            let requestedAt = sys.now()
            var checkedAX = false
            _ = await wait(options.windowWait, every: born ? options.memberEvery : options.every) {
                keepMarginCurrent()
                if safariCovered, self.sys.now() - safariAskRead >= 0.5 { await uncoverSafariIfAsking() }
                (number, seen) = self.newSafariWindow(pid: app.pid, before: before, near: asked.bounds)
                if number == nil, seen == 0, firstSafari, !checkedAX,
                   self.sys.now() - requestedAt >= self.options.memberWait, let bounds = asked.bounds {
                    checkedAX = true
                    number = await self.confirmNewSafariDocument(app, before: before, matching: bounds)
                }
                return number != nil || self.quitting || self.openWanted?() == false
            }
            keepMarginCurrent()
            if undone > 0 { times.append("\(undone) Space change\(undone == 1 ? "" : "s") undone\(bornFrozen ? " under the freeze" : "")") }
            // Also cover a question raised by making the window itself. An
            // unanswered dialog keeps its parent, even if no document was found.
            await uncoverSafariIfAsking()
            if firstSafari, let failure = await safariStartupQuestion(app, id: id) {
                emit(.releasedSafariWindow(profile, role, asked.id))
                return failure
            }
            guard let window = number else {
                releaseFreeze(bornFrozen)
                await closeAskedSafariWindow(asked.id, profile: profile, pid: app.pid, number: nil, why: "its window wasn't found")
                if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
                if startedNow { await quitApp(app.pid, bundle: bundle) }
                return fail(id, .window, seen > 1 ? "\(seen) new Safari windows within \(Int(options.windowWait)) s, none told apart by the copy's bounds"
                                                  : "no new Safari window in the window server's list within \(Int(options.windowWait)) s")
            }
            times.append("window \(ms(since: windowStarted)) (by the window server\(bornFrozen ? ", under the freeze from its ask" : ""))")
            let host = Host(model: core, app: appKey(target), id: id, target: target, pid: app.pid, window: window, launchedByMargin: launchedByMargin, madeByMargin: !launchedByMargin, safariWindow: asked.id)
            if options.processPlacement {
                host.appLaunchedAt = app.launchedAt
                host.bundleId = bundle
            }
            host.bornBefore = bornBefore
            host.bornFrozen = bornFrozen
            host.bornSwitched = undone > 0
            return await opened(host, started: started, times: times)
        }
        // Its main window as Accessibility lists it (the current Space's), else its front window by the window server
        // (on another Space, where Accessibility can't see it): at once for an app the person opened, after a moment for
        // one Margin started (its window may still be coming). Never a minimized one.
        let personal = !launchedByMargin
        var isApp = false
        if case .app = target { isApp = true }
        let dashboard = isApp && startedNow && !preparing ? sys.dashboardURL(app) : nil
        var info: HostWindow?
        var minimizedOnly = false
        var minimizedWindow: Int? // (its first minimized window, when it has only those: the card's to bring back)
        var rule: HostWindowChoice.Rule?
        // (When the window server first listed a window of it, and Accessibility first did: said with its window's time.)
        var serverSeenAt: Double?, axSeenAt: Double?
        // (Given up for another item picked meanwhile: an app's own open only, never while made ready out of sight.)
        var givenUp = false
        var reopensSent: UInt32 = 0 // (a window found after one may be the reopen's, not the person's: `asks_first`)
        let wanted = isApp && !preparing ? openWanted : nil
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
                        let current = !preparing && !quitting && wanted?() != false && !sys.screenAway()
                            && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
                        if current, !waitedForAnswer, step["ladder"] as? Bool != true, app.matches(sys.app(pid: pid)) {
                            // An accessory launch can report visible while neither
                            // Accessibility nor the server lists a window. Ask
                            // once before a reopen could create a second document.
                            if options.processPlacement, launched[pid]?.identifies(app) == true {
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
                            if groupOperations != nil, options.processPlacement, options.directTiles,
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
                                await presentStartupQuestion(app)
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
                        // The agent started the successor. Borrow its one new window, never own the service.
                        let host = Host(model: core, app: appKey(target), id: id, target: target, pid: next.app.pid,
                                        window: next.window.number, launchedByMargin: false, madeByMargin: false)
                        host.bundleId = bundle
                        host.appLaunchedAt = next.app.launchedAt
                        host.mode = next.window.canFullScreen ? .fullScreen : .window
                        host.resizable = next.window.resizable
                        times.append("dashboard handed off from pid \(app.pid) to \(next.app.pid)")
                        return await opened(host, started: started, times: times)
                    }
                    if quitting || openWanted?() == false { return .failed(.superseded, "another item was picked") }
                }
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
        if isApp, startedNow, launchedByMargin, options.processPlacement, options.directTiles,
           groupOperations != nil, !preparing, case .fullScreen(let shell) = destination,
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
        if case .app = target {
            if let info { host.mode = info.canFullScreen ? .fullScreen : .window; host.resizable = info.resizable } else { host.unseen = true }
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
        if !preparing, !quitting, openWanted?() != false, !sys.screenAway(), front == ownPid || front == pid {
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

    // Only a single, independently movable app-modal window belongs here. Never move a sheet,
    // another process's permission prompt, an off-screen proxy, or a window group.
    private func presentStartupQuestion(_ app: HostApp) async {
        guard !options.processPlacement else { return }
        let pid = app.pid
        guard let n = await sys.focusedWindow(pid: pid), let read = await sys.window(pid: pid, number: n),
              read.role == "AXWindow/AXDialog", read.modal, !read.minimized, !read.canFullScreen, !read.fullScreen,
              !quitting, openWanted?() != false, !sys.screenAway(), sys.currentSpace(onDisplayOf: marginSpace) == marginSpace,
              app.matches(sys.app(pid: pid)), sys.windowOwner(n) == pid,
              sys.associatedWindows(n) == [n], let spaces = sys.spaces(window: n), spaces.count == 1,
              spaces[0] == marginSpace || sys.spaceType(spaces[0]) == ManagedSpace.desktopType,
              let item = sys.serverWindows(pid: pid)?.first(where: { $0.number == n && $0.pid == pid }),
              item.layer == Int(CGWindowLevelForKey(.modalPanelWindow)), item.alpha > 0,
              sys.orderedIn(window: n) == true, !isHosted(window: n), !quickWindows.contains(n),
              revealedWindows[n] == nil, placement.page.width >= item.bounds.width,
              placement.page.height >= item.bounds.height else { return }
        if spaces[0] == marginSpace, placement.page.contains(item.bounds) { return }
        if spaces[0] != marginSpace {
            guard sys.move(window: n, to: marginSpace) else { return }
            _ = await wait(options.parkWait) {
                self.quitting || self.openWanted?() == false || self.sys.spaces(window: n) == [self.marginSpace]
            }
            guard !quitting, openWanted?() != false, sys.spaces(window: n) == [marginSpace],
                  await sys.focusedWindow(pid: pid) == n, app.matches(sys.app(pid: pid)),
                  sys.windowOwner(n) == pid, sys.associatedWindows(n) == [n] else { return }
        }
        let page = placement.page, size = item.bounds.size
        let rect = CGRect(x: (page.midX - size.width / 2).rounded(), y: (page.midY - size.height / 2).rounded(),
                          width: size.width, height: size.height)
        _ = await sys.setFrame(pid: pid, window: n, rect, size: false)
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
        if freshApp, options.processPlacement, options.directTiles, case .fullScreen(let space) = destination,
           case .app = host.target, host.role == .main, host.mode == .window, host.resizable,
           let tiles = sys.tiles(of: space), tiles.count == 1, let base = tiles.first,
           sys.tileWindow(base) == marginWindow, await controlledLaunch(host) != nil,
           !preparing, !quitting, openWanted?() != false,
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
        // (The freeze from a born window's ask, if its placing never took it: let go now, whatever happened.)
        if host.bornFrozen { host.bornFrozen = false; releaseFreeze(true) }
        host.bornBefore = nil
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

    // An app's window Accessibility didn't list, chosen again right before it's first moved (its app unhidden by then: a
    // hidden app's windows may all be ordered out, the real one ordered in only once it's unhidden). Another chosen:
    // that one's hosted, said.
    private func chooseAgain(_ host: Host) async {
        guard case .app = host.target, host.unseen else { return }
        let others = Set(hosts.values.filter { $0 !== host }.map(\.window))
        let listed = (await sys.windows(pid: host.pid) ?? []).filter { !others.contains($0.number) }
        guard let chosen = await chooseWindow(pid: host.pid, listed: listed, serverAllowed: true, for: host) else { return }
        guard chosen.number != host.window else { return }
        Diagnostics.note("host: \(host.id): its window chosen again before it's moved: \(chosen.number) (\(chosen.rule.rawValue)), not \(host.window)")
        host.window = chosen.number
        if let info = listed.first(where: { $0.number == chosen.number && !$0.minimized }) {
            host.unseen = false
            host.mode = info.canFullScreen ? .fullScreen : .window
            host.resizable = info.resizable
        }
        saveMarker()
    }

    // ---- a new app's window, taken as it is ----

    // Only the outside card's explicit click can ask a personal window to leave its own full
    // screen. Require the same process, one Space and a single matching tile. AppKit owns the
    // transition and retires that Space. Never move a tile out of a person's layout.
    private func leaveOutsideFullScreen(_ host: Host, space: UInt64) async -> Bool {
        func singleWindow() -> Bool {
            guard takingOutside == host.id, !preparing, !quitting, openWanted?() != false,
                  sys.spaces(window: host.window) == [space], sys.windowOwner(host.window) == host.pid,
                  sys.fullScreenSpaceOwners()?[space] == host.pid,
                  let tiles = sys.tiles(of: space), tiles.count == 1, let tile = tiles.first,
                  sys.tileWindow(tile) == host.window, let app = sys.app(pid: host.pid),
                  app.bundleId == host.bundleId, HostExits.sameLaunch(host.appLaunchedAt, app.launchedAt) else { return false }
            return true
        }
        guard singleWindow(), sys.currentSpace(onDisplayOf: space) == marginSpace, holdFreeze() else { return false }
        defer {
            if sys.currentSpace(onDisplayOf: marginSpace) != marginSpace { _ = sys.setCurrentSpace(marginSpace) }
            releaseFreeze(true)
        }
        guard sys.setCurrentSpace(space),
              await wait(options.parkWait, { self.sys.currentSpace(onDisplayOf: space) == space }),
              let window = await sys.window(pid: host.pid, number: host.window),
              window.fullScreen, !window.minimized, singleWindow() else { return false }
        takingOutside = nil
        guard await sys.setFullScreen(pid: host.pid, window: host.window, false) else { return false }
        return await wait(options.lookWait) {
            guard let places = self.sys.spaces(window: host.window), places.count == 1, let home = places.first,
                  self.sys.spaceType(home) == ManagedSpace.desktopType else { return false }
            return await self.sys.isFullScreen(pid: host.pid, window: host.window) == false
        }
    }

    // Its frame and its Space recorded before anything moves it. One Accessibility didn't list (on
    // another Space): brought into Margin's Space (current), where it's read (`look`); still unread: not hosted.
    private func take(_ host: Host, selected: Bool = false) async -> (HostStep, String)? {
        if host.unseen, !selected {
            // Unhidden first (as the kit found: a hidden app's window isn't listed, and may not be ordered in at all), then
            // its window chosen again, before anything records or moves it.
            await unhideIfHidden(host)
            await chooseAgain(host)
        }
        let spaces = sys.spaces(window: host.window) ?? []
        let owners = sys.fullScreenSpaceOwners()
        let fullScreenSpaces = spaces.filter { sys.spaceType($0) == ManagedSpace.fullScreenType && $0 != marginSpace }
        // (Its app's own: owned by its app, or by none.)
        let ownFull = fullScreenSpaces.first { s in owners.map { [host.pid, 0].contains($0[s] ?? host.pid) } ?? true }
        if host.personApp, !fullScreenSpaces.isEmpty {
            guard let space = ownFull, await leaveOutsideFullScreen(host, space: space) else {
                return (.fullScreen, "its window is already in full screen. Leave full screen in the app, then open it here.")
            }
            guard openWanted?() != false, !quitting, sys.windowOwner(host.window) == host.pid else {
                return (.superseded, "the requested window changed")
            }
            // Observe its ordinary Desktop and frame afresh, including the return address for ×.
            host.unseen = true
            return await take(host, selected: true)
        }
        // (A full-screen window's bounds are its Space's, not a frame it can be given back: Maps', 2026-11-17, was asked
        // for the display's whole area at every park and kept "not given back" at its own frame. Window mode records the
        // frame it has once it's a window, before it sets one.)
        var fullElsewhere = false
        if ownFull == nil, !host.unseen, spaces.contains(where: { sys.spaceType($0) == ManagedSpace.fullScreenType }) {
            fullElsewhere = await sys.isFullScreen(pid: host.pid, window: host.window) == true
        }
        host.original = ownFull == nil && !fullElsewhere ? sys.bounds(window: host.window) : nil
        host.originalSpace = spaces.first { sys.spaceType($0) != ManagedSpace.fullScreenType }
        host.taken = true
        host.away = true // (from here on, it's put back where it was when it's given back)
        saveMarker()
        // Already in full screen in a Space of its own (an app Margin started that restored its window so: Maps,
        // 2026-11-17, its own log `windowIsFullScreen=1 appIsHidden=1`, the Dock adding its Space before Margin found the
        // window): that is where a full-screen ask would have brought it, so it's placed from there (its Space reserved,
        // the window moved in, that Space destroyed), never brought into Margin's Space to be read first. Brought in, it
        // read full screen with no Space of its own: nothing was asked, nothing came, 6 s, then window mode.
        if host.unseen, case .app = host.target, let own = ownFull {
            host.unseen = false
            host.mode = .fullScreen
            host.fullScreenSpace = own
            ownSpaces.insert(own)
            saveMarker()
            Diagnostics.note("host: \(host.id): its window came up in full screen in a Space of its own (\(own), its app restored it so): placed from there, never moved into Margin's Space to be read")
            return nil
        }
        guard host.unseen else { return nil }
        // Covered by Margin's window while it's in Margin's Space to be read (its app unhidden above).
        say(cover: host.window)
        guard sys.move(window: host.window, to: marginSpace), await wait(options.parkWait, { self.sys.spaces(window: host.window) == [self.marginSpace] }) else {
            return (.windowMode, "its window didn't come into Margin's Space to be read")
        }
        var read = await look(host)
        // Still unlisted: a window never ordered in until its app is brought forward (the Phone's, 2026-11-17; Chameleon's
        // ordersOut untilActive): the reconciler's `bringForward`, a rung at a time (its app activated, then a Dock-icon
        // click), looked at again after each. Never while it's made ready out of sight, nor as Margin quits.
        if read == nil, !preparing, !quitting {
            for (i, rung) in [HostForward.activate, .reopen].enumerated() {
                Diagnostics.note("host: \(host.id): first open, window \(host.window) in Margin's Space, not listed by Accessibility (never ordered in?) → bring forward (\(rung.rawValue)) (\(1 - i) left)")
                switch rung {
                case .activate:
                    _ = sys.unhide(pid: host.pid)
                    _ = await front(host)
                default:
                    _ = sys.reopen(pid: host.pid)
                }
                // (Its app's window by Accessibility's word now another one, as its reopen made it: FaceTime's, the real
                // Mac 2026-12-06 22:29:23, its never-listed spare chosen as its only window, a new main window made by the
                // reopen, only the spare looked for. That one hosted instead, the other put back where it went before.)
                await chooseMade(host, after: rung)
                // (Ordered in where its app put it: brought into Margin's Space again if that isn't it.)
                if sys.spaces(window: host.window) != [marginSpace] {
                    _ = sys.move(window: host.window, to: marginSpace)
                    _ = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: host.window) == [self.marginSpace] }
                }
                if await wait(options.lookWait / 2, every: options.lookEvery, { read = await self.sys.window(pid: host.pid, number: host.window); return read != nil }) {
                    Diagnostics.note("host: \(host.id): Accessibility found its window after \(rung.rawValue)")
                    break
                }
            }
        }
        guard let info = read else {
            return (.window, "Accessibility doesn't list its window, even on the current Space or with its Desktop current, nor once its app was brought forward")
        }
        if info.minimized { return (.window, "its window is minimized: left as it is") }
        host.unseen = false
        host.mode = info.canFullScreen ? .fullScreen : .window
        host.resizable = info.resizable
        saveMarker()
        Diagnostics.note("host: \(host.id): its window read in Margin's Space: \(host.mode.rawValue)\(host.mode == .window ? (host.resizable ? ", resizable" : ", a fixed size") : "")")
        return nil
    }

    // A host's app brought forward (`take`'s ladder) whose window by Accessibility's word (its main or focused one, or one
    // it lists) is another than the one looked for: that one taken instead, its frame and Space recorded, and the one
    // looked for put back in its Desktop.
    private func chooseMade(_ host: Host, after rung: HostForward) async {
        let listed = await sys.windows(pid: host.pid) ?? []
        guard let other = await chooseWindow(pid: host.pid, listed: listed, serverAllowed: false, for: host), other.number != host.window else { return }
        Diagnostics.note("host: \(host.id): after \(rung.rawValue), its app's window by Accessibility's word is \(other.number) (\(other.rule.rawValue)), not \(host.window): hosted instead")
        if let dest = home(host.originalSpace, display: host.originalSpace ?? marginSpace), sys.spaces(window: host.window) != [dest] {
            _ = sys.move(window: host.window, to: dest)
        }
        host.window = other.number
        let spaces = sys.spaces(window: other.number) ?? []
        let full = spaces.contains { sys.spaceType($0) == ManagedSpace.fullScreenType }
        host.original = full ? nil : sys.bounds(window: other.number)
        host.originalSpace = spaces.first { sys.spaceType($0) != ManagedSpace.fullScreenType }
        saveMarker()
        say(cover: host.window)
    }

    // A window the window server found (on another Space), now in Margin's Space, read by Accessibility. Accessibility
    // lists a window only on the current Space and only once the window server has moved it there (seen 2026-11-15:
    // Calculator, started while Margin's Space was current, opened on the Desktop; brought in, it wasn't listed within
    // a second), so it's asked every 50 ms for up to 2 s for the element whose window number is the server's, whatever
    // its role or subrole (Calculator's needn't be a standard window). Still nothing: once more with its Desktop made
    // current (where a stand-alone test saw Calculator's window at once), under the freeze, then back into Margin's
    // Space; Accessibility keeps the element it found. Nil: not read.
    private func look(_ host: Host) async -> HostWindow? {
        let t0 = sys.now()
        var info: HostWindow?
        func found() async -> Bool {
            info = await sys.window(pid: host.pid, number: host.window)
            return info != nil
        }
        if await wait(options.lookWait, every: options.lookEvery, found) {
            Diagnostics.note("host: \(host.id): Accessibility found its window in Margin's Space after \(ms(since: t0)) ms (by its number\(info?.role.map { ", \($0)" } ?? ""))")
            return info
        }
        // Still unlisted: its app unhidden if it hid again, and asked once with AXEnhancedUserInterface on (what assistive
        // apps set: some apps expose their windows only then), set back as it was after.
        let unhid = await unhideIfHidden(host)
        let enhancedBefore = await sys.enhancedUserInterface(pid: host.pid)
        var enhanced = false
        if enhancedBefore != true { enhanced = await sys.setEnhancedUserInterface(pid: host.pid, true) }
        let t2 = sys.now()
        var seenEnhanced = false
        if unhid || enhanced { seenEnhanced = await wait(options.enhancedLookWait, every: options.lookEvery, found) }
        if enhanced { _ = await sys.setEnhancedUserInterface(pid: host.pid, false) }
        if seenEnhanced {
            Diagnostics.note("host: \(host.id): Accessibility found its window in Margin's Space after \(ms(since: t0)) ms, \(ms(since: t2)) ms after \([unhid ? "its app was unhidden" : nil, enhanced ? "AXEnhancedUserInterface was on" : nil].compactMap { $0 }.joined(separator: " and ")) (by its number\(info?.role.map { ", \($0)" } ?? ""))")
            return info
        }
        if !unhid, !enhanced { Diagnostics.note("host: \(host.id): AXEnhancedUserInterface \(enhancedBefore == true ? "was on already" : "wasn't taken")") }
        let frozen = holdFreeze()
        defer { releaseFreeze(frozen) }
        guard freezeHolds > 0, let desktop = home(host.originalSpace, display: host.originalSpace ?? marginSpace), desktop != marginSpace else {
            Diagnostics.note("host: \(host.id): Accessibility didn't list its window in Margin's Space within \(ms(since: t0)) ms\(freezeHolds > 0 ? "" : " (no freeze: its Desktop isn't made current)")")
            return nil
        }
        let t1 = sys.now()
        if sys.move(window: host.window, to: desktop) { _ = await wait(options.parkWait) { self.sys.spaces(window: host.window)?.contains(desktop) == true } }
        let wentThere = sys.setCurrentSpace(desktop)
        if wentThere { _ = await wait(0.5) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == desktop } }
        var seen = false
        if wentThere { seen = await wait(options.desktopLookWait, every: options.lookEvery, found) }
        // (Back: Margin's Space current again, the window in it.)
        if sys.currentSpace(onDisplayOf: marginSpace) != marginSpace {
            _ = sys.setCurrentSpace(marginSpace)
            _ = await wait(0.5) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == self.marginSpace }
        }
        var back = sys.move(window: host.window, to: marginSpace)
        if back { back = await wait(options.parkWait) { self.sys.spaces(window: host.window) == [self.marginSpace] } }
        Diagnostics.note("host: \(host.id): Accessibility didn't list its window in Margin's Space within \(ms(since: t0)) ms; with its Desktop current \(seen ? "it found it (by its number\(info?.role.map { ", \($0)" } ?? ""))" : wentThere ? "it didn't either" : "(not made current)") in \(ms(since: t1)) ms\(back ? "" : "; its window didn't come back into Margin's Space")")
        return seen && back ? info : nil
    }

    // An app hidden (started so: LaunchServices' hide option) unhidden, never activated: a hidden app's windows aren't in
    // Accessibility's list (seen 2026-11-15: Dictionary's window, read by the window server only, never listed in
    // Margin's Space or on its Desktop). Waited for at most `unhideWait`. True: it was hidden and isn't now.
    @discardableResult private func unhideIfHidden(_ host: Host) async -> Bool {
        guard sys.isHidden(pid: host.pid) == true else { return false }
        let t0 = sys.now()
        guard sys.unhide(pid: host.pid) else {
            Diagnostics.note("host: \(host.id): its app is hidden and wasn't unhidden")
            return false
        }
        let done = await wait(options.unhideWait) { self.sys.isHidden(pid: host.pid) == false }
        Diagnostics.note("host: \(host.id): its app was hidden: \(done ? "unhidden in \(ms(since: t0)) ms" : "asked to unhide, still hidden after \(ms(since: t0)) ms")")
        return done
    }

    // ---- window mode ----

    // A window-mode host shown: the one shown before out of Margin's Space first (a member parked, still full screen;
    // a window its frame given back, then parked), then its window into Margin's Space (out of its private Space, or off
    // its Desktop) and placed in the page area, under Margin's window, its app in front. Under the freeze.
    private var destination: HostDestination? {
        HostDestination(system: sys, window: marginWindow, space: marginSpace, allowDesktop: options.processPlacement)
    }

    // Assignment and AXHidden affect an entire process. Only the launch we
    // started and only windows we can account for are eligible. Recheck the
    // server list after the asynchronous AX reads, immediately before writing.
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

    private func checkDocument(_ app: HostApp, borrowing: Bool = false) async -> DocumentCheck {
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
        guard !window.modal, !window.minimized, !window.fullScreen else { return .refused("document state") }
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

    private func soleDesktopWindow(_ app: HostApp) async -> HostWindow? {
        guard case let .verified(window) = await checkDocument(app, borrowing: true),
              let places = sys.spaces(window: window.number), places.count == 1, let home = places.first,
              sys.spaceType(home) == ManagedSpace.desktopType else { return nil }
        return window
    }

    private func accountedWindows(_ pid: pid_t, known: Set<Int>) async -> Bool {
        guard let windows = await sys.windows(pid: pid), windows.allSatisfy({ known.contains($0.number) }),
              let list = sys.serverWindows(pid: pid) else { return false }
        return !list.contains { w in
            w.pid == pid && !known.contains(w.number) && w.layer == 0 && w.alpha > 0 &&
                w.bounds.width >= 100 && w.bounds.height >= 100 &&
                (w.onScreen || sys.orderedIn(window: w.number) != false)
        }
    }

    private func showProcess(_ pid: pid_t, restoring window: Int? = nil) async -> Bool {
        guard let entry = assignments[pid], entry.hidden else { return true }
        guard entry.launch.identifies(sys.app(pid: pid)) else { return false }
        if await !sys.setHidden(false, for: entry.launch), entry.launch.identifies(sys.app(pid: pid)) {
            _ = sys.unhide(pid: pid)
        }
        // Accessory apps can report isHidden == false throughout a successful
        // AX hide. Wait for the window server to list a guest again instead.
        let numbers = window.map { [$0] } ?? hosts.values.filter { $0.pid == pid }.map(\.window)
        guard await wait(options.parkWait, every: options.memberEvery, {
            if numbers.isEmpty { return self.sys.isHidden(pid: pid) == false }
            return numbers.contains { self.sys.windowOwner($0) == pid && self.sys.bounds(window: $0) != nil }
        }), entry.launch.identifies(sys.app(pid: pid)) else { return false }
        assignments[pid]?.hidden = false
        return true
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
    private var group: FullScreenGroup?
    private var retiredGroup: FullScreenGroup?

    // After the final detach AppKit can still remember a split. Leave
    // full screen before closing our own, now solitary, base on quit.
    func retireGroupWindow() async {
        guard quitting, group == nil, let retiredGroup, retiredGroup.members.isEmpty,
              retiredGroup.ownsShell(), sys.tiles(of: retiredGroup.space) == [retiredGroup.base],
              let window = NSApp.window(withWindowNumber: retiredGroup.shell) as? MarginWindow,
              window.styleMask.contains(.fullScreen), !sys.screenAway() else { return }
        window.locksFullScreen = false
        window.toggleFullScreen(nil)
        let removed = await wait(options.fullScreenWait, every: options.lookEvery) {
            self.sys.spaceExists(retiredGroup.space) == false
        }
        Diagnostics.note("host: single-Space base \(retiredGroup.space) retired: \(removed)")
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

    // The base remains the display's width. The second tile starts at
    // base.width + spacing.width. Only the other three edges are shared.
    // Live changes reuse the core's coalescing and in-flight frame limit.
    private func layoutDirect(_ host: Host, _ p: HostPlacement, force: Bool = false, tracking: Bool = false) -> Bool {
        guard let d = host.direct, d.space == marginSpace, d.shell == marginWindow, d.document == host.window,
              let group, group.space == d.space, group.fit(p, tile: d.tile, force: force, tracking: tracking) else { return false }
        host.direct?.layout = p
        return true
    }

    // A tile ID can outlive its window. Keep both window identities across
    // waits and check the actual pair before touching the shared layout.
    // Only this member, for its return (`leaveGroup`): its own tile in Margin's Space, its window its own there, Margin's
    // window and tile as the group knows them. Not the whole group's count: one stray tile (a member gone uncounted,
    // another app's window there) refused every member's return at once at a quit (the real Mac 2026-12-17 23:12:47).
    private func memberIntact(_ d: DirectTile, _ host: Host) -> Bool {
        guard let group, group.space == d.space, group.base == d.base, group.shell == marginWindow,
              let member = group.members[d.tile], member.window == host.window, d.document == host.window, ownsWindow(host),
              let tiles = sys.tiles(of: d.space), tiles.first == d.base, tiles.contains(d.tile), group.ownsShell() else { return false }
        return group.owns(d.tile, member, in: d.space)
    }

    private func verifiedPair(_ d: DirectTile, _ host: Host) -> Bool {
        guard let group, group.space == d.space, group.base == d.base, group.shell == marginWindow,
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
        func current() -> Bool {
            !selecting || (!preparing && !quitting && openWanted?() != false && !asking(host))
        }
        for retry in [false, true] {
            let p = fitted(host)
            guard current(), layoutDirect(host, p, force: retry) else { return false }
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
                          sys.currentSpace(onDisplayOf: d.space) == d.space, group?.ready() == true else { return false }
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
                              sys.currentSpace(onDisplayOf: d.space) == d.space, group?.ready() == true,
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
        if let group, sys.tiles(of: d.space)?.contains(d.tile) == false {
            finishRemoval(host, d, group)
        }
    }

    private func returnDirect(_ host: Host) async -> Bool {
        forgetDeparted()
        guard let d = host.direct else { return true }
        return await leaveGroup(host, d)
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
        guard let group, group.space == d.space, group.members[d.tile] != nil else { return }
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
        guard let group else { groupSettle = false; return }
        if !group.dead.isEmpty, let tiles = sys.tiles(of: group.space) {
            let before = group.dead
            group.prune(tiles)
            if group.dead != before {
                groupSettle = true
                Diagnostics.note("host: placeholder tile(s) \(before.subtracting(group.dead).sorted()) gone from Margin's Space, \(group.dead.count) left")
            }
        }
        guard groupSettle, underWay.isEmpty, let tiles = sys.tiles(of: group.space), group.verified(tiles) else { return }
        groupSettle = false
        if group.members.isEmpty {
            if group.dead.isEmpty, group.restore() {
                retiredGroup = group
                self.group = nil
                Diagnostics.note("host: the single Space's group empty: Margin's Space as it was")
            }
        } else if let survivor = shown.flatMap({ hosts[$0] }).flatMap({ $0.direct != nil ? $0 : nil }) ??
                    hosts.values.first(where: { $0.direct != nil }), let tile = survivor.direct?.tile {
            _ = group.fit(fitted(survivor), tile: tile, force: true)
        }
        saveMarker()
    }
    private func forgetDeparted() {
        settleGroup()
        guard let group else { return }
        for host in Array(hosts.values) {
            guard let d = host.direct, !leaving.contains(host.id), self.group === group, group.space == d.space,
                  group.members[d.tile] != nil, host.window == d.document else { continue }
            let out = sys.tiles(of: d.space).map { !$0.contains(d.tile) } ?? (sys.spaceExists(d.space) == false)
            guard out, ownsWindow(host), let places = sys.spaces(window: d.document), places.count == 1,
                  let desktop = places.first, sys.spaceType(desktop) == ManagedSpace.desktopType else { continue }
            if sys.spaceExists(d.space) == false {
                // (Its Space gone: nothing of the group's left to fit or restore.)
                group.remove(d.tile)
                host.direct = nil
                host.placedPage = nil
                if group.members.isEmpty { self.group = nil }
                saveMarker()
            } else {
                finishRemoval(host, d, group)
            }
            host.directHome = nil
            if host.launchedByMargin, host.borrowed == nil { host.departedTo = desktop }
            Diagnostics.note("host: \(host.id) left the single Space on its own (tile \(d.tile) \(sys.spaceExists(d.space) == false ? "gone with Space \(d.space)" : "no longer in Space \(d.space)"), its window on Desktop \(desktop)): no longer a member")
        }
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
        guard await returnDirect(host) else { return }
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
        return !quitting && !preparing && openWanted?() != false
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
        guard let group = group ?? FullScreenGroup(ops, system: sys, space: s, shell: d.shell, base: d.base) else {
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
        guard FullScreenGroup.Plan(fitted(host), guests: group.guests + 1) != nil else {
            return stop("no layout for \(group.guests + 1) guests")
        }
        var member = FullScreenGroup.Member(launch: launch, window: d.document, identity: key)
        func current() -> Bool {
            !quitting && !preparing && !liveOn && !sys.screenAway() && openWanted?() != false &&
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
            let off = [("quitting", quitting), ("preparing", preparing), ("live", liveOn), ("screen away", sys.screenAway()),
                       ("not wanted", openWanted?() == false), ("another shell", marginWindow != d.shell),
                       ("another Space", marginSpace != s), ("window not its own", !ownsWindow(host)),
                       ("another window", host.window != d.document), ("outside opens", host.outsideOpens != 0),
                       ("asking", asking(host))].filter { $0.1 }.map { $0.0 }
            return "current \(current())\(off.isEmpty ? "" : " (\(off.joined(separator: ", ")))"), source owned \(group.owns(d.tile, member, in: src)), owner \(sys.nativeSpaces(source: src, shell: s).map { "\($0.owner)" } ?? "unread"), source tiles \(sys.tiles(of: src) ?? []), shown \(sys.currentSpace(onDisplayOf: s) ?? 0)"
        }
        if let docked {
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
            if group.members.isEmpty, group.restore() { self.group = nil }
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
        guard await wait(options.fullScreenWait, every: 1.0 / 60, {
            guard current(), self.sys.currentSpace(onDisplayOf: s) == pairShown else { return true }
            consecutive = separated() ? consecutive + 1 : 0
            return consecutive == 4
        }), consecutive == 4, await sys.asking(pid: host.pid, window: d.document) == false,
           await singleLoan(), current(), separated(), group.ready() else {
            await returnLoan()
            let a = sys.bounds(window: helper.number), b = sys.bounds(window: d.document)
            Diagnostics.warn("host: \(host.id) could not verify the source pair\(docked == nil ? "" : " (docked)"): readings \(consecutive) of 4, paired \(paired()), companion \(a.map { "\($0)" } ?? "unread"), its window \(b.map { "\($0)" } ?? "unread"), group ready \(group.ready()), \(why())")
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
        self.group = group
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
        var fitted = false
        var switchedBack = 0
        let fitUntil = sys.now() + options.fullScreenWait
        while !fitted, current(), verifiedPair(d, host), sys.now() < fitUntil {
            guard let now = sys.currentSpace(onDisplayOf: s) else { await sys.sleep(options.lookEvery); continue }
            if now != s {
                guard switchedBack < 3, sys.spaceType(now) == ManagedSpace.desktopType,
                      sys.setCurrentSpace(s, from: now, launchDesktop: now) else { break }
                switchedBack += 1
                guard await wait(options.tileMoveWait, every: options.memberEvery, { self.sys.currentSpace(onDisplayOf: s) == s }) else { continue }
                Diagnostics.note("host: \(host.id): its Desktop \(now) made current as it was placed (its app's own activation): Margin's Space current again (\(switchedBack))")
                continue
            }
            fitted = await fitDirect(host, selecting: true, admitting: true)
            if !fitted { await sys.sleep(options.lookEvery) }
        }
        // (Its activation can land just after a fit: read the current Space again a moment later.)
        if fitted, docked != nil, current() {
            await sys.sleep(options.lookEvery)
            if let now = sys.currentSpace(onDisplayOf: s), now != s, switchedBack < 3, verifiedPair(d, host),
               sys.spaceType(now) == ManagedSpace.desktopType, sys.setCurrentSpace(s, from: now, launchDesktop: now),
               await wait(options.tileMoveWait, every: options.memberEvery, { self.sys.currentSpace(onDisplayOf: s) == s }) {
                Diagnostics.note("host: \(host.id): its Desktop \(now) made current just after it was placed: Margin's Space current again")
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
        // Mac 2026-12-17 23:49:25. Margin's Space made current again, once more at most.)
        if gone, current(), verifiedPair(d, host), switchedBack < 4, let now = sys.currentSpace(onDisplayOf: s), now != s,
           sys.spaceType(now) == ManagedSpace.desktopType, sys.setCurrentSpace(s, from: now, launchDesktop: now),
           await wait(options.tileMoveWait, every: options.memberEvery, { self.sys.currentSpace(onDisplayOf: s) == s }) {
            Diagnostics.note("host: \(host.id): its Desktop \(now) made current as its companion went: Margin's Space current again")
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
                retiredGroup = group
                self.group = nil
            } else if !group.dead.isEmpty {
                Diagnostics.note("host: no member left in the single Space, \(group.dead.count) placeholder(s) kept there")
            } else {
                Diagnostics.warn("host: base topology not restored after last detach: expected \(d.base), tiles \(sys.tiles(of: d.space) ?? []), base window \(sys.tileWindow(d.base) ?? 0), membership \(sys.spaces(window: d.shell) ?? []), owner \(group.ownsShell())")
            }
        } else if let survivor = shown.flatMap({ hosts[$0] }).flatMap({ $0.direct != nil ? $0 : nil }) ??
                    hosts.values.first(where: { $0.direct != nil }),
                  let tile = survivor.direct?.tile, let tiles = sys.tiles(of: d.space), group.verified(tiles) {
            _ = group.fit(fitted(survivor), tile: tile, force: true)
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
        guard quitting, !isSafari(host), let group, group.guests == 1,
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
        askQuit(host.pid, bundle: launch.bundleId)
        let left = await wait(options.quitWait, every: options.lookEvery) {
            !self.sys.processRuns(pid: host.pid) && self.sys.tiles(of: d.space) == [d.base] && group.ownsShell()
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
        guard let group, let member = group.members[d.tile] else { return false }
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
            guard await wait(3, every: options.lookEvery, { returned() }) else {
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
        func current() -> Bool {
            !quitting && !preparing && !liveOn && !sys.screenAway() && openWanted?() != false &&
                marginWindow == shell && marginSpace == s && ownsWindow(host) && host.window == document &&
                host.outsideOpens == 0 && !asking(host)
        }
        func offReasons() -> String {
            [("quitting", quitting), ("preparing", preparing), ("live", liveOn), ("screen away", sys.screenAway()),
             ("not wanted", openWanted?() == false), ("another shell", marginWindow != shell), ("another Space", marginSpace != s),
             ("window not its own", !ownsWindow(host)), ("another window", host.window != document),
             ("outside opens", host.outsideOpens != 0), ("asking", asking(host))].filter { $0.1 }.map { $0.0 }.joined(separator: ", ")
        }
        // After a failure once the Dock took it: Margin's Space current again, its member forgotten if the group still
        // counts it (never a tile it doesn't count: `memberIntact` keeps one still in Margin's Space), its window let
        // settle. True: back where it was, nothing of it left anywhere else (asked again by the Dock); false: not.
        func settleBack(_ why: String, tile: UInt64?) async -> Bool {
            if let tile, let g = group, g.members[tile] != nil {
                g.remove(tile)
                if host.direct?.tile == tile { host.direct = nil }
                if g.members.isEmpty, g.restore() { group = nil }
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
                guard current() else { return true }
                let settled = self.sys.spaces(window: document) == start && self.sys.bounds(window: document) != nil
                still = settled ? still + 1 : 0
                return still * Int(self.options.memberEvery * 1000) >= 300
            }
            if current(), await sys.isFullScreen(pid: host.pid, window: document) == true {
                _ = await wait(options.fullScreenWait, every: options.memberEvery) { !current() || self.sys.spaces(window: document) == start }
            }
            // (Not where it was if it's a tile in Margin's Space: an ordinary window there reads the same Space.)
            let tiled = sys.tiles(of: s).map { $0.contains { self.sys.tileWindow($0) == document } } ?? true
            guard current(), !tiled, sys.spaces(window: document) == start, sys.currentSpace(onDisplayOf: s) == s,
                  await sys.isFullScreen(pid: host.pid, window: document) != true else {
                Diagnostics.warn("host: \(host.id): \(why): its window in \(sys.spaces(window: document) ?? []) (it was in \(start)), current \(sys.currentSpace(onDisplayOf: s) ?? 0)\(tiled ? ", a tile in Margin's Space" : "")\(offReasons().isEmpty ? "" : ", " + offReasons()): not asked again")
                return false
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
            guard current(), sys.currentSpace(onDisplayOf: s) == s, sys.spaces(window: document) == start,
                  let group = group ?? FullScreenGroup(ops, system: sys, space: s, shell: shell, base: base),
                  group.space == s, group.shell == shell, group.base == base, group.ready(),
                  FullScreenGroup.Plan(fitted(host), guests: group.guests + 1) != nil else {
                Diagnostics.note("host: \(host.id): not asked of the Dock (try \(attempt)): \(offReasons().isEmpty ? "" : offReasons() + ", ")current Space \(sys.currentSpace(onDisplayOf: s) ?? 0), its window in \(sys.spaces(window: document) ?? []) (it was in \(start)), group ready \(self.group?.ready().description ?? "none yet")")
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
                    guard current() else { return true }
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
            guard source != 0, current(), sys.currentSpace(onDisplayOf: s) == s else {
                let off = offReasons()
                Diagnostics.note("host: \(host.id): no one-tile Space of the companion's within \(ms(since: t0)) ms (try \(attempt))\(off.isEmpty ? "" : " (\(off))")\(sys.currentSpace(onDisplayOf: s) == s ? "" : " (Margin's Space not current)")")
                return nil
            }
            // (The Dock refuses while a Space change is under way (its `switching`): asked again for `memberWait`.)
            var tile = dockTile(source, document)
            if tile == nil {
                let until = sys.now() + options.memberWait
                while tile == nil, sys.now() < until, current(), sys.tiles(of: source) == [anchor], sys.spaces(window: document) == start {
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
                await leaveDocked(host, from: source)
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
                await leaveDocked(host, from: source)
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
    private func leaveDocked(_ host: Host, from source: UInt64) async {
        _ = await wait(options.tileMoveWait, every: options.memberEvery) { self.sys.tiles(of: source)?.count ?? 0 <= 1 }
        guard ownsWindow(host), sys.spaces(window: host.window) == [source], sys.tiles(of: source)?.count == 1,
              let tile = sys.tiles(of: source)?.first, sys.tileWindow(tile) == host.window else { return }
        let out = await setFullScreen(host, false)
        let left = await wait(options.fullScreenWait, every: options.memberEvery) { self.sys.spaceExists(source) == false }
        host.directHome = nil
        Diagnostics.note("host: \(host.id): its window asked out of the Dock's Space \(source) after the failed admission\(out ? "" : " (Accessibility didn't take it)")\(left ? ", the Space gone" : ", the Space still there")")
    }

    private func tryDirect(_ host: Host, in target: HostDestination, launch: HostApp, retry: Bool) async -> DirectResult {
        // From 27.3 single-Space is the only full-screen route (decisions/2026-12-17-remove-tile-and-document-routes.md).
        // Without its group, ordinary placement takes the window.
        guard let ops = groupOperations else { return .ordinary }
        if applyingLayout, host.rect != nil || core.layoutCount > 1 { return .ordinary }
        guard options.directTiles, case .fullScreen(let space) = target, host.id.safariRole == .main, host.role == .main,
              host.directAttempt == .ready || retry, !quitting, !preparing, !host.fixedLauncher,
              let list = sys.tiles(of: space), let base = list.first,
              group?.verified(list) ?? (list.count == 1),
              sys.tileWindow(base) == marginWindow, let spacing = group?.originalSpacing ?? sys.tileSpacing(space),
              let edges = sys.reserved(space: space), edges.usable, HostLayout.plan(placementFor(host)) != nil,
              ownsWindow(host) else { return .ordinary }
        let shell = marginWindow, document = host.window
        // Only the explicit Open in Margin action can lend a desktop window.
        // This authorizes its new tile, never its process or an existing Space.
        func eligibleForGroup() -> Bool {
            guard let borrowed = host.borrowed else { return host.launchedByMargin }
            return !host.launchedByMargin && !host.taken && !retry && !preparing &&
                borrowed.identifies(launch) && assignments[host.pid] == nil && launched[host.pid] == nil &&
                sys.isHidden(pid: host.pid) == false && ownsWindow(host)
        }
        guard eligibleForGroup(), host.outsideOpens == 0,
              !applyingLayout, host.rect == nil, !liveOn, !sys.screenAway(),
              !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }),
              FullScreenGroup.Plan(fitted(host), guests: list.count) != nil else { return .ordinary }
        let guest = presentationGuest(host, launch: launch)
        var request = guest.flatMap { presentations?.reserve($0, pane: 0) }
        if guest != nil && request == nil { Diagnostics.note("host: native presentation reservation disagreed") }
        defer { request?.retire() }
        func wanted() -> Bool {
            !quitting && !preparing && openWanted?() != false && host.window == document &&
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
        // Asked once more the way `askAgainProperly` does for the ordinary route: its Desktop current, its app in
        // front, the ask again. Only with another app read in front, or its own asked with its Desktop not current (its own
        // in front asked from its Desktop, or the front unread: its refusal is its app's, window mode at once as before),
        // for one fresh launch, under the screen cover, nothing pressed since. True: asked.
        // (Also with its own app in front when its first ask was made with Margin's Space current, its Desktop not:
        // the app in front at its launch, so not made so by Margin first, its Desktop made current by macOS only after
        // the ask, and no transition begun (Warp, the real Mac 2026-12-17 17:05:22: window mode then, which on 27.3
        // can't reach a full-screen Space). Asked from its Desktop, its app in front, it's the ask the activation
        // below makes for an app not in front.)
        var askedAgain = false
        var askedOffDesktop = false
        // A fresh document asked from Margin's Space first, its Desktop's activation left to the ask again (true); the
        // old way, activated first (false); neither applies (nil).
        var askedFirst: Bool?
        func askAgainInFront(_ start: [UInt64]) async -> Bool {
            guard !askedAgain, let other = sys.frontApp(), other != host.pid || askedOffDesktop,
                  !retry, case .app = host.target, host.launchedByMargin, !host.taken,
                  host.borrowed == nil, host.directHome == nil, host.outsideOpens == 0, !applyingLayout, !liveOn,
                  host.rect == nil, start.count == 1, let desktop = start.first, desktop != space,
                  sys.spaceType(desktop) == ManagedSpace.desktopType, sys.desktop(onDisplayOf: space) == desktop,
                  wanted(), ownsWindow(host), destination == target, !asking(host),
                  launch.identifies(sys.app(pid: host.pid)), sys.spaces(window: document) == start,
                  sys.tiles(of: space) == list, sys.tileWindow(base) == shell,
                  let here = sys.currentSpace(onDisplayOf: space), here == space || here == desktop else { return false }
            askedAgain = true
            freezeAgain()
            guard screenHeld, !sys.screenAway(), await launchPrompt(in: desktop) == false else { return false }
            let t0 = sys.now()
            let focus = DesktopFocus(launch: launch, window: document, desktop: desktop, shell: space, started: t0)
            var selected = false
            if sys.currentSpace(onDisplayOf: space) != desktop {
                guard sys.setCurrentSpace(desktop, from: space, launchDesktop: desktop),
                      await wait(options.askAgainFrontWait, every: options.memberEvery, {
                          self.sys.currentSpace(onDisplayOf: space) == desktop
                      }) else { return false }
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
            guard fronted, wanted(), ownsWindow(host), !asking(host), sys.spaces(window: document) == start,
                  sys.currentSpace(onDisplayOf: space) == desktop, sys.uninterrupted(since: t0) else {
                Diagnostics.note("host: \(host.id): its full screen not asked again with \(other) in front (front now \(sys.frontApp() ?? 0), current \(sys.currentSpace(onDisplayOf: space) ?? 0), its Desktop \(desktop))")
                return false
            }
            let taken = await setFullScreen(host, true)
            let why = other == host.pid ? "its app in front, asked with its Desktop not current" : "\(other) in front"
            Diagnostics.note("host: \(host.id): its full screen not begun within \(String(format: "%.1f", options.fullScreenRefusal)) s with \(why): \(selected ? "its Desktop made current, " : "")its app in front, asked again\(taken ? "" : " (Accessibility didn't take it)") in \(ms(since: t0)) ms")
            return taken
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
                guard let loan = await soleDesktopWindow(borrowed), loan.number == host.window, loan.canFullScreen,
                      sys.spaces(window: document) == start, sys.bounds(window: document) != nil, !asking(host),
                      eligibleForGroup(), host.outsideOpens == 0,
                      sys.currentSpace(onDisplayOf: desktop) == space, sys.desktop(onDisplayOf: space) == desktop
                else { return .failed }
            }
            guard wanted(), ownsWindow(host), destination == target else { return .failed }
            if !quitting, !preparing, !sys.screenAway(), sys.currentSpace(onDisplayOf: space) == space {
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
                      !applyingLayout, !liveOn, host.rect == nil, isSafari(host) || host.mode == .fullScreen else { return .ordinary }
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
                        guard await askAgainInFront(check.start) else { return true }
                        refusalCheck = (self.sys.now() + self.options.fullScreenRefusal, check.start)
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
            guard host.outsideOpens == 0, !sys.screenAway(), wanted(),
                  let windows = restoredWindows, windows.count == 1,
                  let w = windows.first, w.number == document, w.fullScreen, !w.modal, !w.minimized,
                  await controlledLaunch(host) != nil, wanted(), host.outsideOpens == 0 else {
                Diagnostics.note("host: \(host.id) restored document not verified, AX windows \(restoredWindows?.count ?? -1), full \(restoredWindows?.first?.fullScreen == true)")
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
        guard !asking(host), await launchPrompt(in: src) == false, wanted(), !asking(host) else {
            Diagnostics.note("host: \(host.id): could not verify both owners after entry into \(src) (a question, or another item picked)")
            return .failed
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
                return .failed
            }
            Diagnostics.note("host: \(host.id): both owners verified after entry into \(src) \(ms(since: t0)) ms later")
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
        guard eligibleForGroup(), !applyingLayout, host.rect == nil,
              host.outsideOpens == 0, !liveOn, !sys.screenAway(),
              !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }),
              restored == nil || restoring, sys.reserved(space: src)?.isZero == true else {
            Diagnostics.note("host: \(host.id) group entry declined after transition, outside opens \(host.outsideOpens), reserved \(String(describing: sys.reserved(space: src))), layout \(applyingLayout), away \(sys.screenAway())")
            return .failed
        }
        let d = DirectTile(source: src, tile: tile, space: space, base: base, shell: shell,
                           document: document, spacing: spacing, edges: edges)
        guard await admitGroup(host, d, launch: launch, ops: ops) else {
            Diagnostics.warn("host: \(host.id) admission stopped at \(sys.currentSpace(onDisplayOf: space) ?? 0), document \(sys.spaces(window: document) ?? []), source \(src), shell \(space)")
            return .failed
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
        host.foreignOwnerRead = false
        host.originalSpace = host.originalSpace ?? sys.desktop(onDisplayOf: space)
        if host.launchedByMargin, assignments[host.pid] == nil, let date = launch.launchedAt, let desktop = host.originalSpace {
            assignments[host.pid] = HostMarker.Assignment(pid: host.pid, bundleId: launch.bundleId, launchedAt: date, desktop: desktop)
        }
        if isSafari(host) { _ = await hideSidebar(host) }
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
            !preparing && !quitting && openWanted?() != false && host.outsideOpens == 0 &&
                hosts[host.id] === host && host.window == old && launch.identifies(sys.app(pid: pid)) &&
                destination == target
        }
        guard host.fixedLauncher, !host.fittedReplacement, host.phase == .preparing, host.launchedByMargin, !host.everShown,
              host.role == .main, case .fullScreen(let space) = target,
              sys.spaceType(desktop) == ManagedSpace.desktopType, sys.desktop(onDisplayOf: space) == desktop,
              sys.currentSpace(onDisplayOf: space) == space, wanted() else { return false }
        if sys.spaces(window: old) == [desktop], screenHeld,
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
            !quitting && !preparing && openWanted?() != false && host.window == n && ownsWindow(host) &&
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
            !quitting && !preparing && !applyingLayout && openWanted?() != false && !sys.screenAway() &&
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

    private func placeProcess(_ host: Host, retryDirect: Bool = false) async -> Bool {
        let pid = host.pid
        guard let target = destination else {
            Diagnostics.note("host: \(host.id): could not verify Margin's destination for placement")
            return false
        }
        guard let app = host.borrowed ?? launched[pid], app.launchedAt != nil,
              host.launchedByMargin || host.borrowed != nil else {
            Diagnostics.note("host: \(host.id): no recorded launch for placement")
            return false
        }
        let current = NativeFocus.currentLaunch(app) { sys.app(pid: pid) }
        guard app.identifies(current) else {
            Diagnostics.note("host: \(host.id): launch \(current?.launchedAt == nil ? "unavailable" : "changed") at placement")
            return false
        }
        if assignments[pid]?.hidden == true {
            guard await showProcess(pid) else { return false }
        }
        if groupOperations != nil, case .app = host.target, host.launchedByMargin, host.borrowed == nil,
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
            return false
        }
        guard ownsWindow(host), destination == target else { return false }
        if let d = host.direct {
            if target == .fullScreen(d.space), sys.spaces(window: host.window) == [d.space] {
                return await fitDirect(host)
            }
            guard await returnDirect(host) else { return false }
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
        }
        guard host.launchedByMargin else { return false }
        // A restored launch or a guest returning to a windowed shell may
        // still be in its own native Space. Never exit somebody else's split.
        if let space = guestSpace(host, sys.spaces(window: host.window)),
           !host.taken || space == host.directHome {
            if options.directTiles {
                guard let tiles = sys.tiles(of: space), tiles.count == 1, let tile = tiles.first,
                      sys.tileWindow(tile) == host.window else { return false }
            }
            guard await controlledLaunch(host) != nil, await isFullScreen(host) == true,
                  guestSpace(host, sys.spaces(window: host.window)) == space, !quitting,
                  await setFullScreen(host, false), await wait(options.lookWait, {
                      guard let places = self.sys.spaces(window: host.window), places.count == 1,
                            let place = places.first else { return false }
                      return place == target.space || self.sys.spaceType(place) == ManagedSpace.desktopType
                  }), app.identifies(sys.app(pid: pid)), sys.windowOwner(host.window) == pid else { return false }
        }
        if !host.taken {
            host.original = host.original ?? sys.bounds(window: host.window)
            host.originalSpace = host.originalSpace ?? assignments[pid]?.desktop ?? sys.spaces(window: host.window)?.first {
                sys.spaceType($0) == ManagedSpace.desktopType
            } ?? sys.desktop(onDisplayOf: target.space)
            guard host.original != nil, host.originalSpace != nil else { return false }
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
            if let existing = assignments[pid], !existing.launch.identifies(launch) { return false }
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
                entry.moved = true
                assignments[pid] = entry
                host.away = true
                saveMarker()
                let sent = sys.assign(launch, to: target.space)
                let arrived = sent ? await wait(options.parkWait, every: options.memberEvery, {
                    self.sys.spaces(window: host.window) == [target.space]
                }) : false
                if !arrived {
                    if sent, await finishChooser(host, launch: launch, from: source, to: target) { return true }
                    Diagnostics.warn("host: \(host.id): process placement did not reach Space \(target.space)")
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
              sys.spaces(window: host.window) == [target.space], sys.bounds(window: host.window) != nil else { return false }
        host.guestFullScreen = nil
        return true
    }

    private func parkProcess(_ host: Host, emitting: Bool = true) async -> Bool {
        if host.phase == .parked { return true }
        if host.direct != nil { forgetDeparted() }
        if let d = host.direct {
            // Parked, a member stays where it is, under Margin's page: a question Accessibility alone sees (a sheet, an
            // app-modal alert as macOS 27 draws them) would be hidden there. Left shown with it, as the person's to answer.
            func held() -> Bool { host.direct?.tile == d.tile && verifiedPair(d, host) && !asking(host) }
            guard held(), await promptRead(pid: host.pid, window: d.document, while: held) == false, held() else { return false }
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
        if shown == host.id { shown = nil }
        saveMarker()
        if emitting { emit(.parked(host.id)) }
        return true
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
        guard let group, let d = host.direct, let old = previous.direct,
              let member = group.members[d.tile], let prior = group.members[old.tile] else { return cancelled }
        let placement = fitted(host)
        func current() -> Bool {
            !quitting && !preparing && !applyingLayout && !liveOn && !sys.screenAway() && openWanted?() != false &&
                self.group === group && host.window == d.document && previous.window == old.document &&
                isShown(previous) && previous.phase == .shown && host.phase == .parked &&
                host.direct?.tile == d.tile && previous.direct?.tile == old.tile && !host.gone && !previous.gone &&
                !asking(host) && !asking(previous) && host.outsideOpens == 0 && previous.outsideOpens == 0 &&
                sys.currentSpace(onDisplayOf: d.space) == d.space && d.space == marginSpace && d.shell == marginWindow
        }
        func ready() async -> Bool {
            guard current(), await promptRead(pid: previous.pid, window: old.document, while: current) == false,
                  await promptRead(pid: host.pid, window: d.document, while: current) == false else {
                Diagnostics.note("host: \(host.id) grouped switch held: a question up, or its state still unread")
                return false
            }
            return current() && fitted(host) == placement && group.uses(placement, tile: d.tile) && group.ready() &&
                member.window == d.document && prior.window == old.document
        }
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
        guard await wait(options.orderWait, every: options.memberEvery, {
                  guard current() else { return true }
                  inFront = self.sys.frontApp() == host.pid && group.ops.hit(d.shell, bounds) == d.document
                  return inFront
              }), inFront, await sys.focusedWindow(pid: host.pid) == d.document,
              current(), sys.frontApp() == host.pid, group.ops.hit(d.shell, bounds) == d.document,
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
        Diagnostics.note("host: \(host.id) switched in \(total) ms (one Space, check \(before), focus \(requested - before), confirm \(total - requested))")
        return .shown(host.id, placed: true)
    }

    private func bringInWindow(_ host: Host, isNew: Bool, retrying: Bool) async -> HostResult {
        let started = sys.now()
        var times: [String] = []
        func step(_ name: String, _ t0: Double) { times.append("\(name) \(ms(since: t0))") }
        // A member that left the single Space on its own comes back through admission, not a switch.
        if host.direct != nil { forgetDeparted() }
        // A simultaneous page change (for example a different toolbar)
        // still needs the normal placement path to change the reservation.
        if !isNew, !retrying, host.phase == .parked, host.direct != nil, !applyingLayout,
           let old = before(host.id), old.direct != nil, alone(host.id),
           let tile = host.direct?.tile, group?.uses(fitted(host), tile: tile) == true {
            return await switchGrouped(from: old, to: host, started: started)
        }
        let retryDirect = options.processPlacement && options.directTiles && !isNew && !retrying &&
            host.directAttempt == .retryOnSelection && destination == .fullScreen(marginSpace) &&
            assignments[host.pid]?.hidden == true && canRetryDirect(host, in: marginSpace)
        let atPage = !isNew && !retryDirect && host.frameChanged && atPageArea(host)
        let warm = host.direct != nil && atPageArea(host)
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
                // Into Margin's Space, as a window (the bridge, options 7: out of every other Space).
                t0 = sys.now()
                var ok = true
                if options.processPlacement {
                    ok = await placeProcess(host, retryDirect: retryDirect && frozen)
                } else if sys.spaces(window: host.window) != [marginSpace] {
                    host.away = true
                    ok = sys.move(window: host.window, to: marginSpace)
                    if ok { ok = await wait(options.parkWait, { self.sys.spaces(window: host.window) == [self.marginSpace] }) }
                }
                answers["movedIn"] = ok
                guard ok else { continue showing }
                if let priv = host.privateSpace {
                    retirePrivate(priv)
                    host.privateSpace = nil
                }
                step("into Margin's Space", t0)
            case "place":
                host.phase = .shown
                shown = host.id // (Margin's window in front of it from now: hostedWindow)
                saveMarker()
                // An inactive app can still constrain its first resize to the
                // desktop it just left. Activate once in the verified Space.
                if options.processPlacement, host.direct == nil, isNew, host.resizable, frozen,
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
                if await !retireWindow(host) {
                    await restoreFrame(host)
                    _ = await parkMember(host, emitting: false)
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
                let failed = next["failed"] as? String
                let showPrevious = next["showPrevious"] as? Bool == true ? previous : nil
                if options.processPlacement, isNew {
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
                       host.outsideOpens == 0, !quitting, !preparing, ownsWindow(host),
                       !hosts.values.contains(where: { $0 !== host && $0.pid == host.pid }), !asking(host),
                       await sys.asking(pid: host.pid, window: host.window) == false,
                       await soleDocument(launch)?.number == host.window,
                       launch.identifies(sys.app(pid: host.pid)), ownsWindow(host), !quitting {
                        keepLaunch = true
                    }
                    if case .app = host.target, let launch = launched[host.pid], host.launchedByMargin,
                       host.outsideOpens == 0, !quitting, !preparing, ownsWindow(host) {
                        failedPlacements[host.pid] = (launch, host.window, sys.now())
                    }
                    await releaseProcessIfLast(host)
                    if let ext = host.safariWindow {
                        if let launch = launched[host.pid], launch.identifies(sys.app(pid: host.pid)),
                           await sys.asking(pid: host.pid, window: host.window) == false,
                           launch.identifies(sys.app(pid: host.pid)), ownsWindow(host) {
                            await closeAskedSafariWindow(ext, profile: host.profile, pid: host.pid, number: host.window, why: "placement failed")
                        } else {
                            emit(.releasedSafariWindow(host.profile, host.id.safariRole, ext))
                        }
                    }
                    setHost(host.id, nil)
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
                    if let showPrevious, previousReady(showPrevious) {
                        _ = await bringIn(showPrevious, isNew: false, retrying: true)
                    }
                    if host.loanTitleBlocked {
                        return fail(host.id, .windowMode, "This app’s controls would be covered. Quit the app and open it from Margin, or turn off “Show toolbar above the page”.")
                    }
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
        releaseFreeze(frozen)
        released = true
        // (Shown again from parked: a switch, said as one.)
        Diagnostics.note("host: \(host.id) \(isNew ? (host.direct == nil ? "shown in window mode" : "shown in full screen") : "switched in") \(total) ms (\(isNew ? "" : (host.direct == nil ? "window mode: " : "full screen: "))\(times.joined(separator: ", "))\(frozen ? "; under the freeze\(drawnSaid.map { ", \($0)" } ?? "")" : ""))\(placed ? "" : "; NOT fitted to the page area")\(fronted && !frontedBeforeFit ? "; its app in front \(frontMs) ms after" : "")")
        return .shown(host.id, placed: placed)
    }

    // The page area for a window-mode host (Margin's own layout's, its window its whole width).
    private func windowArea(_ host: Host) -> CGRect { pageOf(host) }

    // macOS may cap an ordinary window at the desktop's usable height.
    // If it fills the width, keep its top edge flush with Margin's toolbar.
    private func heightLimitedFrame(_ host: Host, _ page: CGRect, _ size: CGSize) -> CGRect? {
        guard options.processPlacement, host.resizable, let measured = host.ownFrameFor,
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


    // A window-mode host's window in the page area, through Accessibility (it's on the current Space, Margin's):
    // resizable, the page area (an app's own minimum or maximum size kept: the size it took, centred in what's left,
    // its top left in the page area when it's bigger); a fixed size, centred. Checked by the window server's bounds.
    // Its frame is recorded (and `frameChanged` saved) before anything is set.
    @discardableResult private func placeWindow(_ host: Host) async -> Bool {
        if host.direct != nil { return await fitDirect(host) }
        guard host.phase == .shown, host.mode == .window, host.guestFullScreen == nil else { return false }
        let page = windowArea(host)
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
        // (There already, or placed by Margin before and still there: at its own limits, centred. A switch to it sets
        // nothing. The core's: `window_frame`.)
        // A centred frame from a smaller desktop window is not evidence of
        // a size limit in a larger page. Honour actual measured limits only.
        let placedHere = host.frameChanged && !options.processPlacement
        guard var want = heightLimitedFrame(host, page, now.size) ??
            HostLayout.windowFrame(page, now: now, resizable: host.resizable, ownFor: host.ownFrameFor, placedBefore: placedHere, within: options.tolerance),
            !HostLayout.near(now, want, within: options.tolerance) else { return true }
        if host.original == nil { host.original = now }
        host.frameChanged = true
        saveMarker()
        var got = now
        var refresh = true
        for attempt in 1...2 {
            // (Sized only when asked another size than its own: one keeping a frame of its own is only moved.)
            let sized = host.resizable && attempt == 1 && !(abs(want.width - got.width) <= options.tolerance && abs(want.height - got.height) <= options.tolerance)
            if await !setFrame(host, want, size: sized, refresh: &refresh), options.processPlacement,
               sys.spaces(window: host.window) != [marginSpace] || sys.windowOnScreen(host.window)?.onScreen == false { return false }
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
        let display = host.originalSpace ?? marginSpace
        if !options.processPlacement, let current = sys.currentSpace(onDisplayOf: display), sys.spaces(window: host.window)?.contains(current) != true {
            host.away = true
            if sys.move(window: host.window, to: current) {
                _ = await wait(options.parkWait) { self.sys.spaces(window: host.window)?.contains(current) == true }
                if let priv = host.privateSpace { retirePrivate(priv); host.privateSpace = nil }
            }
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
                if self.options.processPlacement, host.phase == .shown,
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

    // A window Margin took out of its Space (window mode, the person's own app) back in it, out of any private Space.
    private func returnHome(_ host: Host) async {
        if options.processPlacement {
            await releaseProcessIfLast(host)
            return
        }
        guard host.away || host.privateSpace != nil else { return }
        if let dest = home(host.originalSpace, display: host.originalSpace ?? marginSpace), sys.spaces(window: host.window) != [dest] {
            if sys.move(window: host.window, to: dest) {
                _ = await wait(options.parkWait) { self.sys.spaces(window: host.window)?.contains(dest) == true }
            } else {
                Diagnostics.warn("host: \(host.id): its window didn't go back to its Space")
            }
        }
        if let priv = host.privateSpace { retirePrivate(priv); host.privateSpace = nil }
        host.away = false
        // (The person's window macOS took out of full screen: its frame as it was, if it's not and Accessibility sees it.)
        if host.personApp, host.mode == .fullScreen, let o = host.original, let b = sys.bounds(window: host.window), !HostLayout.near(b, o, within: options.tolerance) {
            _ = await sys.setFrame(pid: host.pid, window: host.window, o, size: host.resizable)
        }
        saveMarker()
    }

    // A window-mode host out of Margin's Space, into a private Space as it is (no full-screen exit: it's a window), at the
    // page area's frame: its frame is given back only when it's given back (its row closed, Margin's quit, a crash's
    // recovery: the marker has it), so a switch to it and away from it is a move each way, with no frame set and no
    // freeze (2026-11-17's real apps: 214-519 ms a switch, its frame given back and set again under the freeze).
    private func retireWindow(_ host: Host) async -> Bool {
        if options.processPlacement { return await parkProcess(host) }
        guard let priv = sys.createPrivateSpace() else { return false }
        guard sys.move(window: host.window, to: priv), await wait(options.parkWait, { self.sys.spaces(window: host.window) == [] }) else {
            retirePrivate(priv)
            // (Still shown in Margin's Space: in the page area again.)
            if sys.spaces(window: host.window) == [marginSpace] { await placeWindow(host) }
            return false
        }
        host.away = true
        host.privateSpace = priv
        host.phase = .parked
        if shown == host.id { shown = nil }
        saveMarker()
        emit(.parked(host.id))
        return true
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
                if options.processPlacement, let other = live.first {
                    core.launchEnd(run)
                    return done(.reused(other))
                }
                let arguments = bundle == options.safariBundle ? options.safariArguments : hostedAppArguments
                if hidden, quitting || wanted?() == false {
                    core.launchEnd(run)
                    return done(.failed(.superseded))
                }
                let launch = launchForHosting(bundle, arguments: arguments, hidden: hidden)
                asked = launch.asked
                docked = launch.docked
                trial = launch.trial
            case "launched":
                guard let pid, let app = live.first(where: { $0.pid == pid }) else { core.launchEnd(run); return done(.failed(.noProcess)) }
                launched[app.pid] = app
                saveMarker()
                if bundle == options.safariBundle { hideStartup(bundleId: bundle, pid: app.pid) }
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
        guard !preparing, !quitting, host.launchedByMargin, !host.promoted, host.outsideOpens == 0 else {
            return keep("no longer a new launch")
        }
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
            // (Its window opened in Margin's Space, the current one, as an app with no Dock icon's do; a full-screen ask
            // from there isn't taken (Reminders, 2026-11-28: no Space of its own within 1.5 s, the slow path's move to its
            // Desktop seen). Onto its Desktop first, where an app started with its Dock icon has its window: the early path
            // asks from there. Out of sight: the current Space stays Margin's.)
            if !options.processPlacement, sys.spaces(window: host.window)?.contains(marginSpace) == true,
               let desk = sys.desktop(onDisplayOf: marginSpace), sys.move(window: host.window, to: desk) {
                let there = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: host.window) == [desk] }
                host.away = true
                Diagnostics.note("host: \(host.id): given its Dock icon in Margin's Space: its window moved onto its Desktop for the full-screen ask\(there ? "" : " (not seen there)")")
            }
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
        if options.processPlacement {
            return await bringInWindow(host, isNew: isNew, retrying: retrying)
        }
        let isApp: Bool = { if case .app = host.target { return true }; return false }()
        if core.bringIn(host.handle, .take, isNew: isNew, isApp: isApp, taken: host.taken) == .take, let (failed, why) = await take(host) {
            guard host.taken else {
                // (Nothing of it was touched: forgotten, never backed out of a full screen that's the person's.)
                setHost(host.id, nil)
                core.resetTries(host: host.id.raw)
                if !hosts.values.contains(where: { $0.pid == host.pid }) { sys.stopWatchingOpens(pid: host.pid) }
                saveMarker()
                return fail(host.id, failed, why)
            }
            return await giveUp(host, isNew: isNew, failed, why, previous: nil)
        }
        if isApp, host.mode == .window || host.dockTrial, await dockForFullScreen(host, isNew: isNew) == .useless {
            await redockClose(host, why: "full screen still unavailable, trying the next launch policy")
            return .failed(.redock, "its Dock icon didn't let it go full screen")
        }
        switch core.bringIn(host.handle, .route, isNew: isNew, retrying: retrying, preparing: preparing) {
        case .fullScreenAgain:
            // (Window mode only after its full screen failed: full screen tried again as it's shown, behind the loader;
            // its mode full screen from now, its retry spent.)
            saveMarker()
            Diagnostics.note("host: \(host.id): in window mode since its full screen failed (it can go full screen): full screen tried again as it's shown")
            return await placeFullScreen(host, isNew: false, retrying: false)
        case .window: return await bringInWindow(host, isNew: isNew, retrying: retrying)
        // (Live resize: a tile placed for another page area sized first, out of sight (a switch never shows the old size:
        // the target ahead of any other tile's sizing); one whose rect doesn't take is placed again the old way. Held
        // below tiles since it was parked: out of its tile, placed again as a plain member, behind the loader (its
        // placed page forgotten).)
        case .sizeFirst:
            // (Its rect read, not only the page area it was sized for: a parked tile laid out again meanwhile is left so.)
            let stale = !tileAtPage(host)
            if await sizeTile(host), stale { Diagnostics.note("host: \(host.id): its tile sized to the page area before it's shown") }
        default: break
        }
        switch core.bringIn(host.handle, .placed) {
        case .switchIn: return await switchIn(host)
        case .placedElsewhere: Diagnostics.note("host: \(host.id): placed for another page area (\(host.placedPage.map(r) ?? "none")): placed again as it's shown")
        default: break
        }
        return await placeFullScreen(host, isNew: isNew, retrying: retrying)
    }

    // A member shown again (the fast path, no full-screen exit or entry): into Margin's Space out of its private Space,
    // then the one shown before out of it (a member parked as it is; a window its frame given back first, under the
    // freeze). The new one comes in before the old one leaves: Margin's page area isn't seen between the two. Its app is
    // brought in front alongside, never waited for (Tirth, 2026-12-06: "show the next tab instantly"; the app's answer
    // took 54-242 ms of every app switch): its window is seen drawn as inactive until its app's activation takes, the
    // trade he chose over 2026-11-20's "focus flicker" wait. The next operation waits for that activation (`fronting`).
    private func switchIn(_ host: Host) async -> HostResult {
        let started = sys.now()
        var times: [String] = []
        func step(_ name: String, _ t0: Double) { times.append("\(name) \(ms(since: t0))") }
        let previous = before(host.id) // (a window-mode one leaves as it is, at the page area's frame: no freeze)
        // (Live resize: the first switch after a tile came into or left Margin's Space can lay the first two tiles out again
        // as its window comes in or the one before leaves (the real Mac, 2026-11-17 23:52:23: the second tile's window at a
        // quarter's width for 21 ms, Margin's own window with it): that switch under the freeze, watched `tileSettleWatch`
        // after its moves, every rect set again if it was, then revealed.)
        let settling = (host.tile != nil || previous?.tile != nil) && !tilesSettled && tilesOK
        let frozen = settling ? holdFreeze() : false
        var t0 = sys.now()
        if sys.spaces(window: host.window) != [marginSpace] {
            guard sys.move(window: host.window, to: marginSpace),
                  await wait(options.memberWait, every: options.memberEvery, { self.sys.spaces(window: host.window) == [self.marginSpace] }) else {
                if let priv = host.privateSpace, sys.spaces(window: host.window) != [] { _ = sys.move(window: host.window, to: priv) } // (back out of sight)
                releaseFreeze(frozen)
                return fail(host.id, .unpark, "its window didn't come into Margin's Space")
            }
        }
        step("in", t0)
        // (Its app brought in front alongside: the switch goes on without its answer, said once it came.)
        let frontFrom = sys.now()
        fronting = Task { [self] in
            let fronted = await front(host)
            Diagnostics.note("host: \(host.id): \(fronted ? "its app in front \(ms(since: frontFrom)) ms after its window came in (alongside its switch, not waited for)" : "its app not brought in front")")
        }
        if let previous {
            t0 = sys.now()
            guard await retire(previous) else {
                // (The one before stays shown: this one back out of sight, in the private Space it came from, once its
                // app's activation is over: never moved away while macOS raises it.)
                await fronting?.value
                if let priv = host.privateSpace, sys.move(window: host.window, to: priv) {
                    _ = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: host.window) == [] }
                } else { host.privateSpace = nil; _ = await parkMember(host, emitting: false) }
                releaseFreeze(frozen)
                return fail(host.id, .park, "the one shown before (\(previous.id)) couldn't leave Margin's Space")
            }
            step("park \(previous.id)", t0)
        }
        if settling {
            t0 = sys.now()
            let page = frame(host), area = placement.area
            var relaid = false
            _ = await wait(options.tileSettleWatch, every: options.tileEvery) {
                let marginOff = self.sys.bounds(window: self.marginWindow).map { $0.width < area.width - 1 } ?? false
                let hostOff = host.tile != nil && (self.sys.bounds(window: host.window).map { !HostLayout.near($0, page, within: self.options.tolerance) } ?? false)
                if marginOff || hostOff { relaid = true; return true }
                return false
            }
            if relaid { await reapplyTiles(first: host.tile != nil ? host : nil) }
            tilesSettled = true
            releaseFreeze(frozen)
            step(relaid ? "its tiles laid out again: every rect set again, under the freeze" : "the tiles watched, under the freeze", t0)
        }
        if let priv = host.privateSpace {
            retirePrivate(priv)
            host.privateSpace = nil
        }
        host.phase = .shown
        shown = host.id // (Margin's window in front of it from now: hostedWindow)
        saveMarker()
        // (Switched once it's in and the one before is out; its app's activation goes on alongside, never counted in it.)
        let total = ms(since: started)
        emit(.shown(host.id, ms: total))
        Diagnostics.note("host: \(host.id) switched in \(total) ms (\(times.joined(separator: ", "))); its app brought in front alongside")
        return .shown(host.id, placed: true)
    }

    // A full-screen host's slow path: its first open, or a member placed for another page area (out of full screen
    // first). Margin's page area shows the loading animation meanwhile; the freeze holds only from the full-screen ask
    // until macOS's jump to the new Space is undone (and, for an app's member placed again, its exit before it, which is
    // seen on the current Space).
    // Several visible (a split's pane, main under a card): the layout held while it's placed again on its own (a
    // correction, a route's change, a window brought back), each one's rect kept, the focus put back after. Its placing
    // goes out of full screen and in, its window parked on the way: the one shown changing outside a layout's change made
    // it the layout alone, the others still on screen and its rect still its pane's (the real screen, 2026-11-21:
    // "placed again … reserved 240/8/8/635", the old pane's rect, the engine's layout saying main at the page area).
    private func placeFullScreen(_ host: Host, isNew: Bool, retrying: Bool) async -> HostResult {
        guard let release = holdLayout(for: host) else { return await placeFullScreenNow(host, isNew: isNew, retrying: retrying) }
        let r = await placeFullScreenNow(host, isNew: isNew, retrying: retrying)
        await release()
        return r
    }

    // The layout as it is, held while `host` (visible, beside others) is placed on its own, outside a whole layout's
    // change (`applyingLayout`); nil: nothing to hold (one visible host, or a layout being applied already). The release
    // puts back each one still shown at its rect, the focus where it was asked, fronts them back to front and tells
    // Margin's window. (The core's hold, one for this and a page area's change: `pageRectChanged`.)
    private func holdLayout(for host: Host) -> (() async -> Void)? {
        guard core.hold(host.id, page: false) else { return nil }
        return { [self] in
            if case .set(let h) = core.release() { shown = self.host(h)?.id }
            settleVisible()
            if core.layoutCount > 1 { await frontVisible() }
            hostedSaid = nil
            hostedWindowsSaid = []
            announceHosted()
        }
    }

    private func placeFullScreenNow(_ host: Host, isNew: Bool, retrying: Bool) async -> HostResult {
        let started = sys.now()
        revealed = nil
        var times: [String] = []
        func step(_ name: String, _ t0: Double) { times.append("\(name) \(ms(since: t0))") }
        let prepared = preparing && !host.member
        if prepared {
            say(cover: host.window) // (Margin's window above it while it's in Margin's Space: never seen)
        } else {
            say(loading: host.id)
        }
        defer { if !prepared { say(loading: nil) } }
        let again = host.member
        let previous = before(host.id)
        // (A card's or a pane's new window born in full screen: the freeze from its ask, held on through its full screen.)
        var frozen = host.bornFrozen
        host.bornFrozen = false
        // 1. the one shown before out (parked), so the loading animation is what's seen.
        var t0 = sys.now()
        if let previous {
            let parked = await retire(previous)
            guard parked else { releaseFreeze(frozen); return await giveUp(host, isNew: isNew, .park, "the one shown before (\(previous.id)) couldn't leave Margin's Space", previous: nil) }
            step("park \(previous.id)", t0)
        }
        // 2. a member placed again: out of full screen first. Safari's through its copy wherever it is: parked first, its
        // exit isn't seen. An app's on the current Space (Accessibility acts only there): seen, so under the freeze, which
        // holds on through its full screen below.
        if again {
            t0 = sys.now()
            if viaCopy(host) {
                if host.phase == .shown { _ = await parkMember(host, emitting: false) }
            } else {
                frozen = holdFreeze()
            }
            guard await leaveMember(host) else {
                releaseFreeze(frozen)
                // (Still the full-screen member it was: never torn down for a placing that didn't start.)
                return await keepAsPlaced(host, "it didn't leave full screen to be placed again")
            }
            if shown == host.id { shown = nil }
            host.phase = .preparing
            step("out of full screen", t0)
        }
        // A window parked out of full screen (Safari's placed again, one shown again after a failure): on its display's
        // Desktop (not showing), to go full screen from there.
        if host.privateSpace != nil, sys.spaces(window: host.window) == [] {
            t0 = sys.now()
            guard await unpark(host) else {
                releaseFreeze(frozen)
                return await giveUp(host, isNew: isNew, .unpark, "its window didn't come out of its private Space", previous: previous)
            }
            step("unpark", t0)
        }
        // 3. full screen, under the freeze (held on from a seen exit above). The early path first: its new Space reserved
        // to the page area as soon as it's listed, its window moved into Margin's Space and that Space destroyed once
        // macOS has brought the window into it and switched to it (undone: Margin's Space kept current). Else the slow
        // path: in a Space of its own, macOS's jump there undone, then steps 5-7.
        t0 = sys.now()
        jumps = 0
        let entry = await enterFullScreen(host, frozen: &frozen)
        releaseFreeze(frozen)
        let early: Bool
        switch entry {
        case .failed(let reason):
            return await fallBack(host, isNew: isNew, retrying: retrying, .fullScreen, reason, previous: previous)
        case .own:
            early = false
            step("full screen\(jumps > 0 ? " (\(jumps) jump\(jumps == 1 ? "" : "s") undone\(frozen ? " under the freeze" : ", the freeze not taken"))" : "")", t0)
        case .member(let how):
            early = true
            step("full screen, at the page area and in Margin's Space early (\(how)\(frozen ? "; under the freeze" : "; the freeze not taken"))", t0)
        }

        // 4. Safari's own sidebar hidden, in a window Margin may touch (early: read in Margin's Space, the current one).
        let sidebarOurs = isSafari(host) && (host.launchedByMargin || host.madeByMargin)
        var sidebar = HostSidebar.closed
        var mainOurs = false
        if sidebarOurs {
            t0 = sys.now()
            (sidebar, mainOurs) = await settleSidebar(host)
            step("sidebar", t0)
        }

        if !early {
            // 5. its own Space's edges reserved: its window the page area.
            t0 = sys.now()
            var placed = await reserve(host)
            if !placed, sidebarOurs, mainOurs, sidebar == .unknown {
                // Its sidebar's state didn't read (another language, its closed title not learned yet): pressed once, and
                // back if the window still doesn't fit.
                if await withOwnSpaceCurrent(host, { await self.sys.pressSafariSidebar(pid: host.pid) }) == true {
                    placed = await reserve(host)
                    if !placed { _ = await withOwnSpaceCurrent(host, { await self.sys.pressSafariSidebar(pid: host.pid) }) }
                    Diagnostics.note("host: \(host.id): its window didn't fit with its sidebar unread: pressed once, \(placed ? "it fits" : "pressed back")")
                }
            }
            step("place", t0)
            guard placed else {
                // (A member that doesn't fit would cover Margin's sidebar: never shown so.)
                return await fallBack(host, isNew: isNew, retrying: retrying, .place, "its window didn't take the page area's size in its own Space", previous: previous)
            }

            // 6. into Margin's Space, a plain member (still full screen, at its frame); live resize: its tile, under the
            // freeze (Margin's own window is laid out as a split's half while the tile comes in), its rect the page area.
            t0 = sys.now()
            var tiled = false
            if let own = host.fullScreenSpace, await tilesReady(for: host) {
                if sys.currentSpace(onDisplayOf: marginSpace) != marginSpace {
                    _ = sys.setCurrentSpace(marginSpace)
                    _ = await wait(0.5) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == self.marginSpace }
                }
                let frozen = holdFreeze()
                let result = await tileIn(host, from: own)
                releaseFreeze(frozen)
                switch result {
                case .placed: tiled = true
                case .notMoved(let why): turnOffTiles("a tile didn't move into Margin's Space (\(why))")
                case .notSized(let why):
                    turnOffTiles("a tile's rect didn't take (\(why))")
                    return await fallBack(host, isNew: isNew, retrying: retrying, .place, "its tile's rect didn't take in Margin's Space", previous: previous)
                }
            }
            var entered = tiled
            if !tiled { entered = await enterMargin(host) }
            guard entered else {
                return await giveUp(host, isNew: isNew, .member, "its window didn't come into Margin's Space", previous: previous)
            }
            step(tiled ? "its tile into Margin's Space" : "into Margin's Space", t0)
            revealNow(host) // (seen from here: its own Space's destroy and the settle below aren't)

            // 7. its own Space, emptied of its window, destroyed: Mission Control lists Margin's Space only.
            if let own = host.fullScreenSpace {
                t0 = sys.now()
                host.fullScreenSpace = nil
                if await destroyOwn(own) { step("destroy", t0) } else {
                    leftSpaces.insert(own)
                    emit(.failed(host.id, .destroy, "its own Space \(own) didn't go: tried again later"))
                }
                // (In Margin's Space for good only once it has stayed there after that destroy: put back if it's in none.)
                t0 = sys.now()
                guard await settleMember(host).0 else {
                    return await giveUp(host, isNew: isNew, .member, "its window didn't stay in Margin's Space once its own Space was destroyed", previous: previous)
                }
                step("settled", t0)
            }
        }
        host.member = true
        host.placedPage = pageOf(host)
        // (Its first open into a layout, its window in with its tile: brought in front by the move out and back at once.)
        host.freshFront = isNew && applyingLayout && host.tile != nil
        if prepared {
            // 8. made ready out of sight: parked at once, its app not activated.
            t0 = sys.now()
            cover?(host.window) // (Margin's window in front of it now it's in Margin's Space: the ordering way orders it there)
            guard await parkMember(host) else {
                return await giveUp(host, isNew: isNew, .park, "prepared, but its window couldn't leave Margin's Space", previous: nil)
            }
            step("parked", t0)
            let total = ms(since: started)
            Diagnostics.note("host: \(host.id) prepared out of sight in \(total) ms (\(times.joined(separator: ", ")))")
            return .shown(host.id, placed: true)
        }
        host.phase = .shown
        shown = host.id // (Margin's window in front of it from now: hostedWindow)
        saveMarker()

        // 8. its app in front (after it's shown: not counted in its time).
        let total = ms(since: started)
        emit(.shown(host.id, ms: total))
        t0 = sys.now()
        let fronted = await front(host)
        Diagnostics.note("host: \(host.id) \(again ? "placed again" : "shown") in \(total) ms (\(times.joined(separator: ", ")))\(fronted ? "; its app in front \(ms(since: t0)) ms after" : "")")
        return .shown(host.id, placed: true)
    }

    // A member whose placing again didn't start (its exit from full screen wasn't confirmed by the window server): kept
    // hosted as it is, at the frame it had. Back into Margin's Space (Safari's was parked for its exit), shown, its app
    // in front, `placedPage` unchanged: Margin's window draws its hole at the window's own bounds (the theme's frame
    // colour in any gap, the sidebar over what it covers), and the next show or change of the page area tries again.
    // The item is never closed for it (2026-11-17: a failed second placing lost the Safari window).
    private func keepAsPlaced(_ host: Host, _ reason: String) async -> HostResult {
        emit(.failed(host.id, .exitFullScreen, reason))
        Diagnostics.note("host: \(host.id): \(reason): kept as it was (\(host.placedPage.map(r) ?? "its frame"); the page area is \(r(pageOf(host))))")
        if sys.spaces(window: host.window) != [marginSpace] {
            guard sys.move(window: host.window, to: marginSpace),
                  await wait(options.memberWait, every: options.memberEvery, { self.sys.spaces(window: host.window) == [self.marginSpace] }) else {
                await park(host)
                return .failed(.unpark, "its window didn't come back into Margin's Space after \(reason)")
            }
        }
        if let priv = host.privateSpace {
            retirePrivate(priv)
            host.privateSpace = nil
        }
        host.phase = .shown
        shown = host.id
        saveMarker()
        _ = await front(host)
        return .shown(host.id, placed: false)
    }

    // Full screen failed, or its window didn't take the page area's size that way: an app's window backed out of
    // whatever it reached and shown in window mode (many AppKit apps refuse full screen with no Dock icon); Safari's
    // fails (its window is Margin's own).
    private func fallBack(_ host: Host, isNew: Bool, retrying: Bool, _ step: HostStep, _ reason: String, previous: Host?) async -> HostResult {
        if closedWhilePlaced(host, step, reason) { return .failed(step, "its window closed while it was placed again") }
        // (Being prepared out of sight: never shown as a window instead.)
        var isApp = false
        if case .app = host.target { isApp = true }
        guard core.showRules(superseded: false, previousReady: false, isApp: isApp, preparing: preparing).fallsBack else { return await giveUp(host, isNew: isNew, step, reason, previous: previous) }
        // (Its first open, its app Margin's: its full screen failed while another window of its app is full screen in a
        // Space of its own (the app put it there as it launched, and macOS won't take a second beside it: restore-code,
        // 2026-11-19, its main window by Accessibility the other one mid-launch). That one hosted instead, once: it's
        // already as Margin wants it. The first, backed out as any, is the reconciler's from then (a leftover, parked).)
        if step == .fullScreen, isNew, !retrying, host.launchedByMargin, let other = fullScreenSibling(host) {
            Diagnostics.note("host: \(host.id): its full screen failed (\(reason)) while its app's window \(other) is full screen in a Space of its own: that one hosted instead")
            let frozen = holdFreeze()
            await backOut(host)
            await outForGood(host)
            releaseFreeze(frozen)
            host.window = other
            host.fullScreenSpace = nil
            host.member = false
            host.placedPage = nil
            host.original = nil
            host.originalSpace = sys.desktop(onDisplayOf: marginSpace)
            saveMarker()
            return await placeFullScreen(host, isNew: isNew, retrying: true)
        }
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

    // The one other window of the app of `host` in a full-screen Space of its own (its app's, or one macOS names no owner
    // of), not hosted; nil: none, or more than one.
    private func fullScreenSibling(_ host: Host) -> Int? {
        guard let owners = sys.fullScreenSpaceOwners() else { return nil }
        let found = HostWindowChoice.candidates(serverList(pid: host.pid) ?? [], pid: host.pid, excluded: { $0 == host.window || self.isHosted(window: $0) }).filter { w in
            (sys.spaces(window: w.number) ?? []).contains { $0 != marginSpace && owners[$0].map { $0 == host.pid || $0 == 0 } == true }
        }
        return found.count == 1 ? found[0].number : nil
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
            _ = await leaveMember(host)
            // (A full-screen Space its app was given for that late ask, emptied: destroyed.)
            if let ask = lateAsk, let owners = sys.fullScreenSpaceOwners() {
                for (space, owner) in owners where owner == host.pid && space != marginSpace && !ask.before.contains(space) && sys.spaceExists(space) == true {
                    ownSpaces.insert(space)
                    if await !destroyOwn(space) { leftSpaces.insert(space) }
                }
            }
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

    // Safari's sidebar read from its View menu and hidden if open, in its hosted window when that's Safari's main one.
    // Accessibility reads Safari's main window only on the current Space: unread where it is (its own Space, Margin's
    // current), it's read with its own Space current for a moment, under the freeze. (state, the window is Safari's main one)
    private func settleSidebar(_ host: Host) async -> (HostSidebar, Bool) {
        func here() async -> (HostSidebar, Bool)? {
            guard let main = await sys.mainWindow(pid: host.pid) else { return nil }
            guard main == host.window else { return (.unknown, false) }
            return (await hideSidebar(host), true)
        }
        if let read = await here() {
            if !read.1 { Diagnostics.note("host: \(host.id): its window isn't Safari's main window: its sidebar is left as it is") }
            return read
        }
        Diagnostics.note("host: \(host.id): Safari's main window doesn't read (Accessibility lists only the current Space's windows): read with its own Space current a moment")
        if let read = await withOwnSpaceCurrent(host, here), let read {
            if !read.1 { Diagnostics.note("host: \(host.id): its window isn't Safari's main window: its sidebar is left as it is") }
            return read
        }
        Diagnostics.note("host: \(host.id): Safari's main window still doesn't read: it can't be known to be the hosted one, its sidebar is left as it is")
        return (.unknown, false)
    }

    // `body` run with the host's own full-screen Space current for a moment (Accessibility reads only the current
    // Space's windows), under the freeze, then Margin's Space current again. Nil: its Space couldn't be made current.
    private func withOwnSpaceCurrent<T>(_ host: Host, _ body: () async -> T) async -> T? {
        guard let own = host.fullScreenSpace else { return nil }
        let frozen = holdFreeze()
        defer { releaseFreeze(frozen) }
        var value: T?
        if sys.setCurrentSpace(own), await wait(0.5, { self.sys.currentSpace(onDisplayOf: self.marginSpace) == own }) {
            value = await body()
        }
        if sys.currentSpace(onDisplayOf: marginSpace) != marginSpace {
            _ = sys.setCurrentSpace(marginSpace)
            _ = await wait(0.5) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == self.marginSpace }
        }
        return value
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
    // full-screen Space, a private Space). Apps' windows: Accessibility, as before.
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
        if host.member, full.contains(marginSpace) { return true }
        var unread = false
        for s in full where s != marginSpace || !host.member {
            switch fills(host.window, space: s) {
            case true?: return true
            case nil: unread = true
            default: break
            }
        }
        return unread ? await isFullScreen(host) : false
    }

    private func copyBackOutAsks(_ host: Host, own: UInt64?) async -> Bool {
        let full = await copyFullScreen(host)
        return full == true || (full == nil && own != nil)
    }

    // How a window went into full screen: in a Space of its own (the slow path: steps 5-7 to come), already a member of
    // Margin's Space at the page area (the early path), or not at all.
    private enum Entry { case own, member(String), failed(String) }

    // Full screen asked (Accessibility's AXFullScreen; a Safari window Margin's copy made: its copy's setWindowState),
    // the early path tried first; failing it, the slow path. Both under the freeze, from the ask on (`frozen`: taken
    // here if it isn't held yet, released by the caller as this returns, whatever it returns; the freezer's own
    // watchdog reveals 1.7 s after it was taken, whatever happens): macOS switches to the window's new Space on its
    // way, which showed as a flash of that Space on a first open (2026-11-17: `1 Space change undone … no freeze`).
    // What's frozen is Margin's window with its loader.
    private func enterFullScreen(_ host: Host, frozen: inout Bool) async -> Entry {
        // (A page area its full-screen window can't be put at (a pane's rect past the display's edge: no plan): never
        // asked. Asked, its own Space was made, the slow path ran and the place failed anyway, each time: the real screen,
        // 2026-11-21 19:32, Safari's pane at 949…1523 beside Notes, five Spaces made and dropped in 12 s.)
        let target = entryFitted(host)
        if HostLayout.plan(target) == nil { return .failed("no room for it: its page area can't be reached from the display's (\(target.text))") }
        func ownSpace() -> UInt64? {
            guard let list = sys.spaces(window: host.window) else { return nil }
            return list.first { $0 != marginSpace && sys.spaceType($0) == ManagedSpace.fullScreenType }
        }
        let copy = viaCopy(host)
        // Through the copy, its answer comes once Safari says the window is in full screen (up to 3 s): asked beside
        // the wait, so macOS's jump to the new Space is undone as soon as the window server shows the Space.
        final class Ask { var answer: Bool?; var at: Double? }
        var ask: Ask?
        func askCopy() {
            let a = Ask()
            ask = a
            Task {
                let answer = await self.setFullScreen(host, true)
                a.at = self.sys.now()
                a.answer = answer
            }
        }
        // Margin's screen held by its picture from here to the end of the entry (`screenCover`), let go under the freeze
        // with Margin's Space current again (its window's Desktop left current by a failed ask: Margin's again).
        let covered = !quitting && holdCover()
        defer {
            if covered {
                let f = holdFreeze()
                if let d = sys.desktop(onDisplayOf: marginSpace), sys.currentSpace(onDisplayOf: marginSpace) == d, sys.setCurrentSpace(marginSpace) { jumps += 1 }
                releaseCover()
                releaseFreeze(f)
            }
        }
        // During restoration AXFullScreen can turn true before WindowServer publishes the new
        // Space. An exit request in that gap can be acknowledged but ignored. Wait only for this
        // conflicting first read, without freezing the display or slowing normal switches.
        var initialFull: Bool?
        if !copy, !frozen, host.phase == .preparing, host.launchedByMargin, case .app = host.target, ownSpace() == nil {
            initialFull = await sys.isFullScreen(pid: host.pid, window: host.window)
        }
        if initialFull == true {
            _ = await wait(options.memberWait, every: options.every) {
                ownSpace() != nil || !self.sys.processRuns(pid: host.pid) || self.quitting
            }
            if quitting || !sys.processRuns(pid: host.pid) { return .failed("its app quit during restoration") }
        }
        // Already in full screen in a Space of its own by the window server (a window that came up so: `take`): nothing
        // to ask, and Accessibility may not read it there (that Space isn't current): the window server's word is enough.
        // In a full-screen Space that isn't its app's (another app's: it opened while that one was current), or one it
        // isn't full screen in: onto its display's Desktop first, where macOS takes the ask.
        var had: UInt64?
        if !frozen { frozen = holdFreeze() }
        if !copy, let s = ownSpace() {
            let its = sys.fullScreenSpaceOwners().map { [host.pid, 0].contains($0[s] ?? host.pid) } ?? true
            if its, await sys.isFullScreen(pid: host.pid, window: host.window) != false {
                had = s
            } else if let desk = sys.desktop(onDisplayOf: marginSpace), sys.move(window: host.window, to: desk) {
                let there = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: host.window) == [desk] }
                host.away = true
                saveMarker()
                Diagnostics.note("host: \(host.id): its window was in a full-screen Space \(its ? "it isn't full screen in" : "of another app's") (\(s)): moved onto its Desktop first\(there ? "" : " (not seen there)"), then asked")
            }
        }
        // Through the copy: a normal window standing in a full-screen Space (Margin's: Safari opened it beside its window
        // that's a member there, or one it restored into it; another it doesn't fill: `fills`) gets no full-screen Space of
        // its own when asked there. Onto its display's Desktop first, then asked, never taken for full screen in that
        // Space (the core's, host/acquire.rs `copy_ask_from`).
        if copy {
            let other = ownSpace()
            let inMargin = sys.spaces(window: host.window)?.contains(marginSpace) == true
            // (In Margin's Space and full screen by Accessibility: a member there all the same, never moved onto a Desktop.)
            var member = host.member
            if !member, inMargin, other == nil { member = await sys.isFullScreen(pid: host.pid, window: host.window) == true }
            if core.copyAsksFromDesktop(member: member, inMargin: inMargin, inOther: other != nil, fills: other.flatMap { fills(host.window, space: $0) }),
               let desk = sys.desktop(onDisplayOf: marginSpace), sys.move(window: host.window, to: desk) {
                let there = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: host.window) == [desk] }
                host.away = true
                saveMarker()
                let stood = other.map { "a full-screen Space it doesn't fill (\($0), not full screen there)" } ?? "Margin's Space, not full screen there"
                Diagnostics.note("host: \(host.id): its window stood in \(stood): moved onto its Desktop first\(there ? "" : " (not seen there)"), then asked")
            }
        }
        // The full-screen Spaces listed before the ask: the early path watches for a new one (nil: not tried, as when
        // its window already has a Space of its own, or the list doesn't read).
        var before: Set<UInt64>?
        // (A card's or a pane's window born in full screen, in a Space of its own that wasn't there at its ask: nothing to
        // ask, that Space taken by the early path from here, under the freeze held from the ask.)
        var born = false
        if options.earlyFullScreen, ownSpace() == nil, let owners = sys.fullScreenSpaceOwners() { before = Set(owners.keys) }
        else if options.earlyFullScreen, copy, let was = host.bornBefore, let s = ownSpace(), !was.contains(s) { before = was; born = true }
        host.bornBefore = nil
        let listed = before ?? Set(sys.listedFullScreenSpaces() ?? [])
        var axBefore: Bool? // its AXFullScreen right before the last ask (true after false: macOS took the ask)
        var ours: UInt64? // the Desktop made current for the ask (`frontBeforeAsk`): not the person's
        if copy {
            if ownSpace() == nil {
                if let (desk, how) = await frontBeforeAsk(host, covered: covered) {
                    ours = desk
                    Diagnostics.note("host: \(host.id): before its copy's ask, under the screen cover: \(how)")
                }
                askCopy()
            }
        } else if had != nil {
            before = nil // (its Space is the slow path's to read)
        } else {
            if initialFull == false { axBefore = false }
            else { axBefore = await sys.isFullScreen(pid: host.pid, window: host.window) }
            if axBefore == true {
                // Full screen by Accessibility with no full-screen Space of its own (a full-screen window moved into another
                // Space): an ask changes nothing and no Space of its own would ever come (2026-11-17: Maps, 6 s, then
                // window mode). Out of full screen where it is first (on the current Space, where Accessibility acts),
                // then asked as a window.
                Diagnostics.note("host: \(host.id): its window reads full screen with no full-screen Space of its own (in \(sys.spaces(window: host.window).map { "\($0)" } ?? "?")): out of full screen first, then asked")
                guard await leaveMember(host) else { return .failed("it read full screen with no full-screen Space of its own and didn't leave it") }
                axBefore = await sys.isFullScreen(pid: host.pid, window: host.window)
            }
            host.windowsBeforeAsk = Set((serverList(pid: host.pid) ?? []).map(\.number))
            guard await askFullScreenSettling(host, listed: listed, axBefore: axBefore) else { return .failed("AXFullScreen couldn't be set (refused for \(String(format: "%.1f", options.axSettleWait)) s)") }
        }
        var asked = sys.now()
        host.askedFullScreenAt = asked
        lateAsk = (asked, listed)
        if let before {
            let t = sys.now()
            switch await early(host, before: before, refused: { copy && ask?.answer == false }, switched: born && host.bornSwitched, ours: ours) {
            case .placed(let how):
                Diagnostics.note("host: \(host.id): full screen by the early path in \(ms(since: t)) ms (\(born ? "born in full screen, " : "")\(how)), \(frozen ? "under the freeze" : "the freeze not taken")")
                return .member(how)
            case .slow(let why):
                Diagnostics.note("host: \(host.id): the early full screen fell back after \(ms(since: t)) ms (\(why)): the slow path")
            case .again(let why):
                Diagnostics.note("host: \(host.id): the early full screen fell back after \(ms(since: t)) ms (\(why)): backed out and asked again, the slow path")
                await backOut(host)
                if copy {
                    askCopy()
                } else {
                    axBefore = await sys.isFullScreen(pid: host.pid, window: host.window)
                    if axBefore != true {
                        guard await askFullScreenSettling(host, listed: listed, axBefore: axBefore) else { return .failed("AXFullScreen couldn't be set again") }
                    }
                }
                asked = sys.now()
                host.askedFullScreenAt = asked
                lateAsk = (asked, listed)
            }
        }
        // An ask macOS took shows within ~40 ms (its new Space listed, owned by its app; or its AXFullScreen on, from
        // off): an app's window with neither `fullScreenRefusal` after the ask was refused, and waiting on can't change
        // that (2026-11-17: 6 s for Maps). Asked once more the proper way (`askAgainProperly`: on its Desktop, its app in
        // front); refused again as soon: failed now. Taken, it has up to `fullScreenWait` to come into its Space.
        // (A new Space of its app's is progress only when the app has no other window that could be going full screen, or
        // its window is in it: restore-code, 2026-11-19 02:22, its second window's Space taken for progress, the ask macOS
        // dropped mid-way through that other change never made again, 6 s waited, then window mode.)
        func progressed() async -> Bool {
            if let owners = sys.fullScreenSpaceOwners() {
                let alone = HostWindowChoice.candidates(serverList(pid: host.pid) ?? [], pid: host.pid, excluded: { $0 == host.window }).isEmpty
                let mine = { (s: UInt64) in self.sys.spaces(window: host.window)?.contains(s) == true }
                if owners.contains(where: { !listed.contains($0.key) && $0.key != marginSpace && $0.value == host.pid && (alone || mine($0.key)) }) { return true }
            } else if !Set(sys.listedFullScreenSpaces() ?? []).subtracting(listed).subtracting([marginSpace]).isEmpty {
                return true
            }
            guard axBefore == false else { return false }
            return await sys.isFullScreen(pid: host.pid, window: host.window) == true
        }
        var askedAgain = false
        var progress = false, retried = false, refused = false
        var desk: UInt64? // (the Desktop its window was on for the ask again)
        var space: UInt64?
        // (Through the copy: on past `fullScreenWait` while its ask isn't answered, then `fullScreenSettle` after its
        // answer, never past `copyFullScreenMax`.)
        let waitFrom = sys.now()
        let until = { () -> Double in
            let base = waitFrom + self.options.fullScreenWait
            guard copy, let a = ask else { return base }
            guard let at = a.at else { return max(base, min(self.sys.now() + 1, waitFrom + self.options.copyFullScreenMax)) }
            return min(max(base, at + self.options.fullScreenSettle), waitFrom + self.options.copyFullScreenMax)
        }
        let came = await waitUntil(until, every: covered ? options.memberEvery : nil) {
            // (Under the screen cover, the screen kept frozen the whole wait, taken again each time the freezer's watchdog
            // lets go (each look; the cover shown meanwhile, the same picture): macOS's zoom into its new Space is drawn
            // over every window, the cover too, and its Space is listed only once the zoom is over (2026-12-10: ~0.5 s of
            // it seen after a slow copy's ask). Never past the wait: a Margin that stopped looking is revealed by the
            // watchdog as before.)
            if covered { if !frozen { frozen = self.holdFreeze() } else { self.freezeAgain() } }
            space = ownSpace()
            if let s = space {
                self.undoJump(to: s)
                if copy { return true }
                let full = await self.sys.isFullScreen(pid: host.pid, window: host.window)
                return full == true || (full == nil && had != nil)
            }
            if copy {
                if ask?.answer == false {
                    // The copy didn't ask Safari (not linked, busy): once more at once, then no more waiting.
                    if askedAgain { return true }
                    askedAgain = true
                    askCopy()
                    return false
                }
                if !askedAgain, self.sys.now() - asked >= self.options.fullScreenAskAgain {
                    askedAgain = true
                    if !self.preparing, !self.quitting { _ = await self.sys.activate(pid: host.pid, window: host.window) }
                    if ask?.answer != nil { askCopy() }
                }
                return false
            }
            if !progress { progress = await progressed() }
            if !progress, self.sys.now() - asked >= self.options.fullScreenRefusal {
                if retried { refused = true; return true }
                retried = true
                (desk, axBefore) = await self.askAgainProperly(host)
                asked = self.sys.now()
                host.askedFullScreenAt = asked
                self.lateAsk = (asked, listed)
            }
            return false
        }
        // (Its Desktop made current by its app's activation for the ask again, and still current: Margin's again, whether
        // the window was moved there for it or was there already, as one unparked onto it to be tried again.)
        if let d = desk, sys.currentSpace(onDisplayOf: marginSpace) == d, sys.setCurrentSpace(marginSpace) { jumps += 1 }
        guard came, !refused, let space else {
            if copy, ask?.answer == false { return .failed("its copy didn't ask Safari for full screen (setWindowState)") }
            if refused { return .failed("refused: no full-screen Space of its own within \(String(format: "%.1f", options.fullScreenRefusal)) s of the ask, nor of the ask again from its Desktop with its app in front") }
            if copy, ask?.at == nil { return .failed("its copy didn't answer its full-screen ask within \(Int(options.copyFullScreenMax)) s") }
            return .failed("no full-screen Space of its own within \(Int(options.fullScreenWait)) s")
        }
        host.fullScreenSpace = space
        ownSpaces.insert(space)
        saveMarker()
        undoJump(to: space)
        return .own
    }

    // An app's full-screen ask through Accessibility. Refused (an app still launching answers kAXErrorCannotComplete for a
    // moment: Mail, 2026-11-17 14:06:04, "AXFullScreen couldn't be set" 0.6 s after its window came, then it went into
    // full screen all the same, with its toolbar strip, while Margin had backed out to window mode): asked again every
    // `axSettleEvery` for up to `axSettleWait`, done as soon as one is taken or the app shows it took an earlier one (a new
    // full-screen Space of its own listed, its AXFullScreen on after off). Said once. False: refused all that time.
    private func askFullScreenSettling(_ host: Host, listed: Set<UInt64>, axBefore: Bool?) async -> Bool {
        if await sys.setFullScreen(pid: host.pid, window: host.window, true) { return true }
        let t0 = sys.now()
        var tries = 1
        var how = ""
        var closed = false
        let ok = await wait(options.axSettleWait, every: options.axSettleEvery) {
            if self.closedByItsApp(host) {
                closed = true
                how = "the app closed this window"
                return true
            }
            if let owners = self.sys.fullScreenSpaceOwners(), owners.contains(where: { !listed.contains($0.key) && $0.key != self.marginSpace && $0.value == host.pid }) {
                how = "it went into full screen all the same (its new Space listed)"
                return true
            }
            if axBefore != true, await self.sys.isFullScreen(pid: host.pid, window: host.window) == true {
                how = "it went into full screen all the same (its AXFullScreen on)"
                return true
            }
            tries += 1
            if await self.sys.setFullScreen(pid: host.pid, window: host.window, true) { how = "taken at try \(tries)"; return true }
            return false
        }
        Diagnostics.note("host: \(host.id): Accessibility didn't take its full screen at first (its app may still be launching): \(ok ? how : "refused \(tries) times") in \(ms(since: t0)) ms")
        return ok && !closed
    }

    // A full-screen ask macOS refused (neither a full-screen Space of its own nor its AXFullScreen came), asked once
    // more the way a person's would be: its window on its display's Desktop if it's in a full-screen Space (Margin's,
    // or another's), its app in front and that Desktop current (not while it's made ready out of sight, nor as Margin
    // quits), then the ask. Under a freeze taken anew (the freezer reveals 1.7 s after it was taken: till now it held
    // Margin's loader, all there is to see). (The Desktop it's on for the ask, moved there or there already; its
    // AXFullScreen read before the ask.)
    // Its app in front as `front` brings it: AXFrontmost, the app activating itself. NSRunningApplication's activation
    // alone is refused while Margin isn't the active app, which it never is with an app shown (its UI is a panel), and an
    // ask from a Desktop that isn't current is refused too (the Dock's "not the current space", 2026-11-17): the real
    // Mac, 2026-12-07 22:33:35, Notes (the person's) asked again with Calculator in front, its activation refused, its
    // Desktop never current, refused; window mode. macOS makes that Desktop current as its app becomes the front one, but
    // never for an app in front already (Notes again, 22:33:47, refused the same way): made current here then, once its
    // app's activation is seen (macOS's own switch, to wherever its app's window is, comes first).
    // Through the copy, under the screen cover, its window on the Desktop of Margin's display: its app in front and that
    // Desktop current before the ask, as the ask again does. The copy's ask is focused: with Safari the active app
    // already (one of its windows shown), that focus switched the display to the window's Desktop as the ask came, and
    // macOS dropped the full screen mid-way. No Space of its own came until the ask again with Safari in front 4 s
    // later: every first open of a profile's window took ~5 s (2026-12-10, the real screen: its ask at 47.09, Safari in
    // front at 47.25, nothing; asked again at 50.91, its Space at 51.5). Never while a window is made ready out of sight
    // (Margin's own item shown meanwhile keeps the keys) nor with no cover (the Desktop would be seen). Its Desktop when that is current after it; nil: not done.
    private func frontBeforeAsk(_ host: Host, covered: Bool) async -> (UInt64?, String)? {
        guard covered, !preparing, !quitting, let d = sys.desktop(onDisplayOf: marginSpace), sys.spaces(window: host.window) == [d] else { return nil }
        let t0 = sys.now()
        _ = await front(host)
        let fronted = await wait(options.askAgainFrontWait, every: options.memberEvery) { self.sys.frontApp() == host.pid }
        var current = sys.currentSpace(onDisplayOf: marginSpace) == d
        if !current, sys.setCurrentSpace(d) {
            current = await wait(options.askAgainFrontWait, every: options.memberEvery) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == d }
        }
        return (current ? d : nil, "\(fronted ? "its app in front" : "its app not in front within \(Int(options.askAgainFrontWait * 1000)) ms"), \(current ? "its Desktop current" : "its Desktop not current") in \(ms(since: t0)) ms")
    }

    private func askAgainProperly(_ host: Host) async -> (UInt64?, Bool?) {
        if freezeHolds > 0, !freezeVirtual { sys.reveal(); _ = sys.freeze() }
        let t0 = sys.now()
        var moved: UInt64?
        let spaces = sys.spaces(window: host.window) ?? []
        let from = spaces == [marginSpace] ? "Margin's Space" : "a full-screen Space"
        if spaces.contains(where: { sys.spaceType($0) == ManagedSpace.fullScreenType }), let desk = sys.desktop(onDisplayOf: marginSpace), sys.move(window: host.window, to: desk),
           await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: host.window) == [desk] }) {
            moved = desk
            host.away = true
            saveMarker()
        }
        let on = moved ?? sys.spaces(window: host.window)?.first { sys.spaceType($0) == ManagedSpace.desktopType }
        var fronted = false, madeCurrent = false
        if !preparing, !quitting {
            _ = await front(host)
            fronted = await wait(options.askAgainFrontWait, every: options.memberEvery) { self.sys.frontApp() == host.pid }
            // (Only the Desktop of Margin's display: the one the caller makes Margin's Space current on again after.)
            if let d = on, d == sys.desktop(onDisplayOf: marginSpace), sys.currentSpace(onDisplayOf: marginSpace) != d, sys.setCurrentSpace(d) {
                madeCurrent = await wait(0.5) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == d }
            }
        }
        let axNow = await sys.isFullScreen(pid: host.pid, window: host.window)
        let taken = await sys.setFullScreen(pid: host.pid, window: host.window, true)
        Diagnostics.note("host: \(host.id): its full screen refused (no full-screen Space of its own within \(String(format: "%.1f", options.fullScreenRefusal)) s of the ask): \(moved != nil ? "moved out of \(from) onto its Desktop first, " : "")\(madeCurrent ? "its Desktop made current, " : "")\(fronted ? "its app in front, " : (preparing || quitting ? "" : "its app not in front within \(Int(options.askAgainFrontWait * 1000)) ms, "))asked again\(taken ? "" : " (Accessibility didn't take it)") in \(ms(since: t0)) ms")
        return (on, axNow)
    }

    private enum Early { case placed(String), slow(String), again(String) }

    // The early full screen. Measured on the real Mac (2026-11-16, /tmp/margin-toolbar-test/fsopen/early2.swift): a
    // window asked into full screen has its new Space listed, owned by its app, at ~40 ms; that Space's edges reserved
    // at once make macOS lay the window out at the page area itself (at ~35 ms in some runs, only after the window is in
    // its Space, ~585 ms, in others). The window server says the window is in its Space at ~525 ms, and macOS switches
    // to that Space at ~600 ms.
    // The window is moved into Margin's Space only after both (2026-11-17, check10e/f on the real Mac: every placing
    // that moved it as soon as it had the page frame, at ~90 ms, ended with the window in no Space and neither window
    // on screen about a second later, 4 of 4; every one that moved it after "in its Space" held, 10 of 10: macOS
    // finishes its own change afterwards whatever the bridge did meanwhile, into a Space that's gone by then). So:
    // 1. its new Space listed, reserved at once (preparation only); 2. the window at the page area AND in its own Space
    // by the window server AND macOS's switch to that Space seen and undone (or `earlySwitchWait` with none): macOS's
    // change is over; 3. moved in, held, its Space destroyed, settled (`settleMember`). Margin's Space is kept current
    // all along, under the freeze the caller holds (macOS's switch would be seen). `.slow`: nothing undone, the ask
    // still running (the slow path takes it from there, its Space as the one found); `.again`: the window isn't where it
    // should be after the move and destroy (backed out and asked again by the caller).
    // `switched`: macOS's switch to its Space seen and undone already while its window was awaited (a card's or a pane's
    // window born in full screen, nothing asked here): none waited for. A card's or a pane's freeze is
    // let go as soon as its own Space is gone (nothing of macOS's change can show after that; its window is under its
    // own loader until its layout is done), not after the settle.
    private func early(_ host: Host, before: Set<UInt64>, refused: () -> Bool, switched already: Bool = false, ours: UInt64? = nil) async -> Early {
        guard var edges = HostLayout.plan(entryFitted(host)) else { return .slow("no plan for its page area (\(entryFitted(host).text))") }
        // (Live resize: its tile moved into Margin's Space in place of the window alone, below.)
        let tiling = await tilesReady(for: host)
        let t0 = sys.now()
        var page = entryFitted(host).page
        var space: UInt64?
        var reservedAt = t0
        var memberAt: Double? // when the window server first had the window in its own Space: macOS's change brought it there
        var switched = already // macOS made a Space current that wasn't listed before the ask (undone): the last step of its change
        var sized = false
        var times: [String] = []
        func mark(_ what: String) { times.append("\(what) \(ms(since: t0))") }
        if already { mark("macOS's switch undone as its window came") }
        func said() -> String { times.joined(separator: ", ") + (jumps > 0 ? "; \(jumps) Space change\(jumps == 1 ? "" : "s") undone" : "") }
        func there() -> Bool { sys.bounds(window: host.window).map { HostLayout.near($0, page, within: options.tolerance) } ?? false }
        func inOwn(_ s: UInt64) -> Bool { sys.spaces(window: host.window)?.contains(s) == true }
        // Margin's Space kept current: a Space made current that wasn't listed before the ask (macOS's switch to the new
        // one) is undone at once. A Space the person went to meanwhile (a full-screen one listed before, any Desktop) is
        // left alone, and is the one gone back to when macOS's switch takes them from it. The Desktop Margin made current
        // for the ask (`ours`, under the screen cover) isn't the person's: left current until macOS switches, then
        // Margin's Space gone back to, never that Desktop: going back there, the Dock showed on it until the cover went
        // and then slid away over Margin's window as Margin's Space was made current (2026-12-10, the real screen).
        var home = marginSpace
        func keepCurrent() {
            guard let now = sys.currentSpace(onDisplayOf: marginSpace) else { return }
            if let ours, now == ours { return }
            if now == marginSpace || before.contains(now) || sys.spaceType(now) == ManagedSpace.desktopType { home = now; return }
            if !switched { switched = true; mark("macOS's switch undone") }
            if sys.setCurrentSpace(home) { jumps += 1 }
        }
        // 1. its new Space listed (owned by its app, or holding its window), its edges reserved to the page area at once;
        // 2. its window at the page area, in its own Space, and macOS's switch to that Space seen (or waited for).
        while true {
            if refused() { return .slow("its copy didn't ask Safari for full screen") }
            if let s = space, memberAt == nil, inOwn(s) { memberAt = sys.now(); mark("in its Space") }
            if space == nil, let owners = sys.fullScreenSpaceOwners() {
                // (A Space of its app's is its window's only when the app has no other window that could be going full screen:
                // restore-code, 2026-11-19 01:57, its second window's new Space taken for the hosted one's, which never came
                // into it; seen once Margin found the window 0.1 s sooner, mid-way through the app's own full screen of both.
                // With others, its window in it is the evidence.)
                let alone = HostWindowChoice.candidates(serverList(pid: host.pid) ?? [], pid: host.pid, excluded: { $0 == host.window }).isEmpty
                let new = owners.keys.filter { s in !before.contains(s) && s != marginSpace && (inOwn(s) || (alone && owners[s] == host.pid)) }.sorted()
                if new.count > 1 { return .slow("\(new.count) new full-screen Spaces of its app: which is its window's isn't known") }
                if let s = new.first {
                    mark("listed")
                    space = s
                    host.fullScreenSpace = s
                    ownSpaces.insert(s)
                    saveMarker()
                    if inOwn(s) { memberAt = sys.now(); mark("in its Space") }
                    // (Its window's own minimum, from its new Space's tile: reserved for no less, never a size it can't take.)
                    if let t = ownTile(host, in: s), learnMinimum(host, tile: t), let e = HostLayout.plan(entryFitted(host)) { edges = e; page = entryFitted(host).page; mark("its minimum \(Int(host.minSize?.width ?? 0)) wide") }
                    _ = sys.reserve(edges, space: s)
                    reservedAt = sys.now()
                    mark("reserved \(edges.text)")
                }
            }
            keepCurrent()
            let here = space != nil && there()
            if here, !sized { sized = true; mark("page-sized") }
            // (Never moved before macOS has brought it into its own Space: page-sized earlier is preparation only.)
            if here, let at = memberAt, switched || sys.now() - at >= options.earlySwitchWait { break }
            if space == nil, sys.now() - t0 >= options.earlyWait {
                return .slow("no new full-screen Space listed within \(ms(since: t0)) ms")
            }
            if space != nil, memberAt == nil, sys.now() - reservedAt >= options.earlyMemberWait {
                return .slow("macOS didn't bring its window into its own Space within \(ms(since: reservedAt)) ms of the reservation (\(said()))")
            }
            if space != nil, !here, sys.now() - reservedAt >= options.earlyFrameWait {
                let b = sys.bounds(window: host.window).map(r) ?? "?"
                return .slow("its window didn't take the page area \(r(page)) within \(ms(since: reservedAt)) ms of the reservation, at \(b) (\(said()))")
            }
            await sys.sleep(options.earlyEvery)
        }
        guard let own = space else { return .slow("no Space") }
        if !switched { mark("no switch by macOS") }
        // 3. into Margin's Space, then its own Space destroyed (Margin's current), then checked: in Margin's Space only, at
        // the page area, its Space no longer listed, still full screen. Live resize: its tile moved in (its window with
        // it), every rect set again, under the freeze held; a tile that didn't move: the window alone, as a member.
        keepCurrent()
        var tiled = false
        if tiling {
            switch await tileIn(host, from: own, each: keepCurrent) {
            case .placed:
                tiled = true
                page = frame(host) // (a tile now: a cut pane's window where its tile puts it, past the display's edge too)
                mark("its tile in Margin's Space at the page area")
            case .notMoved(let why):
                turnOffTiles("a tile didn't move into Margin's Space (\(why))")
            case .notSized(let why):
                turnOffTiles("a tile's rect didn't take (\(why))")
                return .again("its tile's rect didn't take in Margin's Space: \(why)")
            }
        }
        guard tiled || sys.move(window: host.window, to: marginSpace) else { return .slow("the bridge didn't take its move into Margin's Space") }
        // Its own Space destroyed only once the move shows and has held `destroyAfterMove` (asked in the same instant,
        // the destroy took the window with it: in no Space at all, seen on the real Mac 2026-11-17, check10); then in
        // place only once it has stayed in Margin's Space for `memberSettle`, put back if it's found in none.
        // Seen there and out of it again before the destroy (macOS finishing its own full-screen change puts the window
        // back in its Space), or in none: moved in again, `memberReadds` times at most.
        var landed: Double? = tiled ? sys.now() - options.destroyAfterMove : nil
        var seen = tiled
        var again = 0
        let moved = await wait(options.memberWait, every: options.earlyEvery) {
            keepCurrent()
            let spaces = self.sys.spaces(window: host.window)
            if spaces == [self.marginSpace] {
                landed = landed ?? self.sys.now()
                seen = true
            } else {
                landed = nil
                if seen || spaces == [], again < self.options.memberReadds {
                    again += 1
                    seen = false
                    _ = self.sys.move(window: host.window, to: self.marginSpace)
                }
            }
            return landed.map { self.sys.now() - $0 >= self.options.destroyAfterMove } ?? false
        }
        mark((moved ? "moved in" : "its move into Margin's Space not seen") + (again > 0 ? " (moved in again \(again)×)" : ""))
        if moved {
            keepCurrent()
            revealNow(host)
            if revealed == host.id { mark("revealed") }
        }
        let destroyed = moved && sys.currentSpace(onDisplayOf: marginSpace) != own && sys.destroyFullScreenSpace(own)
        if destroyed { mark("its Space destroyed") }
        var inPlace = false, gone = false
        if moved {
            // (Its Space gone from the list first, the destroy really done; then the membership, read after it.)
            if destroyed { gone = await wait(options.memberWait, every: options.earlyEvery) { keepCurrent(); return self.sys.spaceExists(own) == false } }
            // (A card's or a pane's: its Space gone, macOS has nothing left to switch to; under its own loader still.)
            if gone, host.role != .main || host.safariRole != .main, freezeHolds == 1 {
                freezeHolds = 0
                revealHeld()
                mark("the freeze let go")
            }
            let (settled, readds) = await settleMember(host, at: there, each: keepCurrent)
            inPlace = settled
            if readds > 0 { mark("put back into Margin's Space \(readds)×") }
            if !gone { gone = sys.spaceExists(own) == false }
        }
        var full = false
        if inPlace { full = await isFullScreen(host) == true }
        if inPlace, full {
            host.fullScreenSpace = nil
            if gone {
                ownSpaces.remove(own)
            } else {
                leftSpaces.insert(own)
                emit(.failed(host.id, .destroy, "its own Space \(own) didn't go: tried again later"))
            }
            mark(gone ? "in place, its Space gone" : "in place, its Space still listed")
            return .placed(said())
        }
        let where_ = "\(sys.bounds(window: host.window).map(r) ?? "?") in \(sys.spaces(window: host.window).map { "\($0)" } ?? "?"), full screen \(inPlace ? "\(full)" : "unread")"
        if inOwn(own), sys.spaceExists(own) == true { return .slow("its window went into its own Space instead: \(where_) (\(said()))") }
        if gone { host.fullScreenSpace = nil; ownSpaces.remove(own) }
        let stillFull = await isFullScreen(host) == true
        host.member = sys.spaces(window: host.window) == [marginSpace] && stillFull
        saveMarker()
        return .again("not in place after its move and destroy: \(where_) (\(said()))")
    }

    // macOS shows a window's new full-screen Space: the display set back to Margin's at once (under the freeze it
    // isn't seen). Only that Space: a Space the person went to is left alone.
    private func undoJump(to space: UInt64) {
        guard sys.currentSpace(onDisplayOf: marginSpace) == space else { return }
        if sys.setCurrentSpace(marginSpace) { jumps += 1 }
    }

    // ---- members of Margin's Space ----

    // Its own full-screen Space's four edges reserved from the placement (HostLayout.plan), until its window's bounds
    // are the page area within 1 pt; sent once more. Its own Space is laid out like Margin's (the display's full-screen
    // area), so the page area is the same rect there.
    private func reserve(_ host: Host) async -> Bool {
        guard let own = host.fullScreenSpace else { return false }
        // (Its window's own minimum, from its own Space's tile: reserved for no less.)
        if let t = ownTile(host, in: own) { learnMinimum(host, tile: t) }
        guard let edges = HostLayout.plan(entryFitted(host)) else {
            Diagnostics.note("host: place \(host.id): no plan (\(entryFitted(host).text))")
            return false
        }
        let page = entryFitted(host).page
        func there() -> Bool { sys.bounds(window: host.window).map { HostLayout.near($0, page, within: options.tolerance) } ?? false }
        for attempt in 1...2 {
            // (At the page area with its Space reserved for it: a window at the page area's frame as a window, mid-way into
            // full screen, isn't placed until its Space is reserved: a window-mode window parked at that frame, 2026-11-17.)
            if there(), sys.reserved(space: own) == edges { return true }
            let reserved = sys.reserved(space: own) ?? .zero
            Diagnostics.note("host: place \(host.id) attempt \(attempt): its window \(sys.bounds(window: host.window).map(r) ?? "\(host.window) not listed by the window server (gone?)"), its Space reserving \(reserved.text), \(placement.text) → reserving \(edges.text)")
            if reserved != edges || attempt == 2 { _ = sys.reserve(edges, space: own) }
            // (At the page area and held there `placeSettle`: mid-way in, a window's bounds can still be the frame it had
            // as a window, which may be the page area's.)
            var since: Double?
            if await wait(options.placeWait, {
                guard there() else { since = nil; return false }
                let from = since ?? self.sys.now()
                since = from
                return self.sys.now() - from >= self.options.placeSettle - 1e-9
            }) { return true }
        }
        return false
    }

    // Its full-screen window into Margin's Space as a plain member (the bridge, options 7), Margin's Space current first.
    private func enterMargin(_ host: Host) async -> Bool {
        if sys.currentSpace(onDisplayOf: marginSpace) != marginSpace {
            _ = sys.setCurrentSpace(marginSpace)
            _ = await wait(0.5) { self.sys.currentSpace(onDisplayOf: self.marginSpace) == self.marginSpace }
        }
        guard sys.move(window: host.window, to: marginSpace) else { return false }
        return await wait(options.memberWait, every: options.memberEvery) { self.sys.spaces(window: host.window) == [self.marginSpace] }
    }

    // A window out of sight in a private Space, as it is (a member stays full screen there, ready to come back).
    @discardableResult private func parkMember(_ host: Host, emitting: Bool = true) async -> Bool {
        if options.processPlacement { return await parkProcess(host, emitting: emitting) }
        guard let priv = sys.createPrivateSpace() else { return false }
        guard sys.move(window: host.window, to: priv), await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: host.window) == [] }) else {
            retirePrivate(priv)
            return false
        }
        if let old = host.privateSpace, old != priv { retirePrivate(old) }
        host.privateSpace = priv
        host.away = true
        host.phase = .parked
        if isShown(host) { shown = nil }
        saveMarker()
        if emitting { emit(.parked(host.id)) }
        return true
    }

    // A parked window onto its display's Desktop (not the one showing), out of its private Space.
    private func unpark(_ host: Host) async -> Bool {
        guard let priv = host.privateSpace, let desktop = sys.desktop(onDisplayOf: marginSpace), sys.move(window: host.window, to: desktop),
              await wait(options.parkWait, { self.sys.spaces(window: host.window)?.contains(desktop) == true }) else { return false }
        retirePrivate(priv)
        host.privateSpace = nil
        saveMarker()
        return true
    }

    // The Space showing on the host's display (Margin's, when it's current).
    private func currentSpace(for host: Host) -> UInt64? {
        for s in [marginSpace, host.originalSpace ?? 0] where s > 0 {
            if let c = sys.currentSpace(onDisplayOf: s) { return c }
        }
        return nil
    }

    // A member out of full screen. Accessibility acts only on the current Space's windows (proven: AXFullScreen false on
    // a member in the current Space leaves no Space behind), so an app's window is brought there first; Safari's leaves
    // through its copy wherever it is. After: a normal window where it was (the current Space, or its private Space).
    // True: out, as the window server (or Accessibility) shows it, never on the copy's word.
    private func leaveMember(_ host: Host) async -> Bool {
        let copy = viaCopy(host)
        if !copy, let current = currentSpace(for: host), sys.spaces(window: host.window)?.contains(current) != true {
            host.away = true
            guard sys.move(window: host.window, to: current),
                  await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: host.window)?.contains(current) == true }) else {
                Diagnostics.note("host: \(host.id): its window didn't come to the current Space to leave full screen")
                return false
            }
            if let priv = host.privateSpace { retirePrivate(priv); host.privateSpace = nil }
            saveMarker()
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
        if out, host.tile != nil { await tileLeft(host) }
        if !out { Diagnostics.note("host: \(host.id): out of full screen not confirmed in \(ms(since: asked)) ms (\(unanswered ? (copy ? "its copy didn't ask Safari" : "Accessibility neither took nor read it") : "still at the frame it had as a member: \(sys.bounds(window: host.window).map(r) ?? "unread")"))") }
        if out {
            host.member = false
            host.placedPage = nil
            host.toolbars = []
            saveMarker()
        }
        return out
    }

    // A hosted window's own full-screen Space, once its window has left it, destroyed by the window manager: Margin's
    // Space showing first (destroying the one showing drops the display to the Desktop); never one a hosted window is in.
    private func destroyOwn(_ space: UInt64) async -> Bool {
        if sys.spaceExists(space) == false { ownSpaces.remove(space); return true }
        if sys.currentSpace(onDisplayOf: space) == space, marginSpace != space {
            _ = sys.setCurrentSpace(marginSpace)
            _ = await wait(0.5) { self.sys.currentSpace(onDisplayOf: space) != space }
        }
        guard sys.currentSpace(onDisplayOf: space) != space, !hosts.values.contains(where: { sys.spaces(window: $0.window)?.contains(space) == true }) else { return false }
        guard sys.destroyFullScreenSpace(space) else { return false }
        let gone = await wait(options.destroyWait) { self.sys.spaceExists(space) == false }
        if gone { ownSpaces.remove(space) }
        return gone
    }

    private func destroyLeftSpaces() async {
        for space in leftSpaces.sorted() {
            if sys.spaceExists(space) == false { leftSpaces.remove(space); ownSpaces.remove(space); continue }
            if await destroyOwn(space) { leftSpaces.remove(space) }
        }
        saveMarker()
    }

    // The one shown in the page area as it is now: a window by Accessibility; a member placed for another page area
    // placed again (out of full screen and in, with the loading animation).
    @discardableResult private func place(_ host: Host) async -> Bool {
        guard host.phase == .shown else { return false }
        if let d = host.direct {
            if d.space == marginSpace, sys.spaces(window: host.window) == [d.space] { return await fitDirect(host) }
            guard await placeProcess(host) else { return false }
            return host.direct != nil ? true : await placeWindow(host)
        }
        if host.mode == .window {
            if options.processPlacement, assignments[host.pid]?.destination != marginSpace,
               await !placeProcess(host) { return false }
            return await placeWindow(host)
        }
        if let placed = host.placedPage, HostLayout.near(placed, pageOf(host), within: options.tolerance), host.tile == nil || sys.bounds(window: host.window).map({ HostLayout.near($0, frame(host), within: options.tolerance) }) == true { return true }
        // (Live resize: its tile's rect, no full-screen change; failing that, placed again the old way. Its window gone (closed,
        // its item about to close): nothing placed.)
        if host.tile != nil, sys.bounds(window: host.window) == nil || host.gone { return false }
        if host.tile != nil {
            let t0 = sys.now()
            if await sizeTile(host) {
                hostedSaid = nil
                announceHosted()
                Diagnostics.note("host: \(host.id): its tile sized to the page area \(r(pageOf(host))) in \(ms(since: t0)) ms")
                return true
            }
            Diagnostics.note("host: \(host.id): its tile's rect didn't take: placed again out of full screen and in")
        }
        Diagnostics.note("host: \(host.id): the page area moved (\(host.placedPage.map(r) ?? "none") → \(r(pageOf(host)))): placed again")
        if case .shown(_, let placed) = await placeFullScreen(host, isNew: false, retrying: false) { return placed && isVisible(host.id) }
        return false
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
        // (An app kept active takes AppKit's own activation for done: the window server makes it the front one first.)
        if actives.kept[host.pid] != nil { _ = sys.makeFront(pid: host.pid, window: host.window) }
        let asked = await sys.frontmost(pid: host.pid, focus: nil)
        let fronted = await sys.activate(pid: host.pid, window: host.window, focus: nil) { true } || asked
        if options.processPlacement, let ext = host.safariWindow, let safariFocus,
           hosts.values.contains(where: { $0.pid == host.pid && $0 !== host }) {
            // Raising an app cannot select between two of its own windows.
            _ = await safariFocus(host.profile, ext)
        }
        if !revealedWindows.isEmpty { await keepRevealedInFront() }
        return fronted
    }

    // ---- live resize: tiles in Margin's Space (docs/HOSTING-CORE.md) ----
    // A hosted full-screen window's own tile is moved into Margin's Space (instead of the window alone, as a member), its
    // own Space destroyed as before (Mission Control lists Margin's Space only), and the tile's rect (`TileRect`) set to
    // the page area: the window follows in 10-26 ms, shown or parked in a private Space (the kit, 2026-11-17,
    // /tmp/margin-toolbar-test/live-resize/opt4). Tiles may overlap. Margin's own tile is the display's. A tile added to
    // or taken out of Margin's Space lays the first two of its layout out again (a split's halves: Margin's own window
    // and the first hosted one), so every rect is set again after each (`reapplyTiles`), under the freeze for Margin's
    // own changes. Never a reservation on Margin's Space (it would lay them out again too).

    private enum TileIn { case placed, notMoved(String), notSized(String) }

    // Whether hosted windows go into tiles of Margin's Space now. Checked once per Margin Space (at the first open or
    // preparing there): the tiles part on, Margin's own tile found (its window's), its rect the display's while it's
    // alone, and a bridged write that takes: Margin's Space's tile limit raised to what the next tile needs, read back.
    // ...for this host: never one held below tiles (`noTiles`).
    private func tilesReady(for host: Host) async -> Bool {
        if host.noTiles { return false }
        return await tilesReady()
    }

    private func tilesReady() async -> Bool {
        guard options.tiles, sys.tilesAvailable, tilesOff == nil, marginSpace > 0 else { return false }
        if tilesFor == marginSpace { return tilesOK }
        tilesFor = marginSpace
        tilesOK = false
        let t0 = sys.now()
        guard let list = sys.tiles(of: marginSpace), let mine = list.first(where: { sys.tileWindow($0) == marginWindow }) else {
            return turnOffTiles("Margin's own tile wasn't found in its Space \(marginSpace)")
        }
        let read = sys.tileRect(mine)
        guard let home = HostLayout.home(placement) ?? read else { return turnOffTiles("Margin's own tile's rect didn't read") }
        // (With hosted tiles in it already, Margin's own rect may be laid out as a split's half: set back below.)
        if list.count == 1, let read, !HostLayout.near(read, home, within: 1) {
            return turnOffTiles("Margin's own tile is at \(r(read)), not the display's \(r(home))")
        }
        guard HostLayout.tile(placement, home: home) != nil else { return turnOffTiles("no tile rect for \(placement.text) in \(r(home))") }
        marginTile = mine
        tileHome = home
        tileCount = list.count
        guard await raiseTileLimit(to: list.count + 1) else { return turnOffTiles("Margin's Space's tile limit didn't take (\(sys.maxTiles(of: marginSpace).map(String.init) ?? "unread"))") }
        tilesOK = true
        Diagnostics.note("host: live resize: hosted windows go into tiles of Margin's Space \(marginSpace) (its own tile \(mine), \(r(home)); tile limit \(sys.maxTiles(of: marginSpace).map(String.init) ?? "?")), checked in \(ms(since: t0)) ms")
        await placeAnchors()
        return true
    }

    // Margin's window in another full-screen Space than its hosts' tiles (it left full screen and came back): each tile
    // moved into the new one (its id kept, its window with it: the kit's recovery, 2026-11-17, 360 ms for three), every
    // rect set again, the old Space destroyed once it's empty and nothing owns it. A tile that doesn't move: that host a
    // plain member from now (placed again the old way at its next show), the tiles off for the run.
    private func adoptTiles(from old: UInt64) async {
        let moving = hosts.values.filter { $0.tile != nil }.sorted { $0.id.raw < $1.id.raw }
        let t0 = sys.now()
        guard await tilesReady() else {
            for h in moving { h.tile = nil; h.placedPage = nil }
            return
        }
        let frozen = holdFreeze()
        defer { releaseFreeze(frozen) }
        var moved = 0
        for h in moving {
            guard let tile = h.tile else { continue }
            let list = sys.tiles(of: marginSpace) ?? []
            if list.contains(tile) { moved += 1; continue }
            guard await raiseTileLimit(to: list.count + 1), sys.moveTile(tile, to: marginSpace, index: list.count),
                  await wait(options.tileMoveWait, every: options.tileEvery, { self.sys.tiles(of: self.marginSpace)?.contains(tile) == true }) else {
                h.tile = nil
                h.placedPage = nil
                turnOffTiles("a hosted tile didn't move into Margin's new Space")
                continue
            }
            moved += 1
        }
        // (The anchors in the old Space: destroyed, or it keeps its tiles and isn't destroyed; new ones at the new one's front.)
        await dropAnchors(in: old)
        await placeAnchors()
        await reapplyTiles()
        if sys.spaceExists(old) == true, sys.tiles(of: old)?.isEmpty != false, sys.fullScreenSpaceOwners()?[old] ?? 0 == 0 {
            if await destroyOwn(old) { Diagnostics.note("host: Margin's old Space \(old) destroyed (its hosted tiles moved out)") }
        }
        saveMarker()
        Diagnostics.note("host: live resize: \(moved) of \(moving.count) hosted tile\(moving.count == 1 ? "" : "s") moved from Margin's old Space \(old) into \(marginSpace) in \(ms(since: t0)) ms")
    }

    // ---- the anchors (docs/HOSTING-CORE.md "Anchors") ----

    // Margin's own two empty tiles (no window: they draw nothing) made at its Space's layout's front, so a tile change
    // macOS lays out again (a tile added or taken out: the first two of the layout, as a split's halves) lays only them
    // out, never Margin's window or a hosted one: no flash, no re-layout to undo, nothing for an app to answer (the
    // loop Weather made, 2026-11-18 13:30, as the layout's second tile). The kit (2026-11-18, opt5 a2): made in 5 ms,
    // moved to the front within the Space; a tile added, one destroyed, a window parked and back: only the anchors'
    // rects changed. Under the freeze: Margin's own window is laid out once as they're made. Not made: as before.
    @discardableResult private func placeAnchors() async -> Bool {
        guard options.anchors, sys.anchorsAvailable, tilesOK, marginSpace > 0 else { return false }
        let space = marginSpace
        var list = sys.tiles(of: space) ?? []
        if anchorTiles.count == 2, Array(list.prefix(2)) == anchorTiles { return true }
        let t0 = sys.now()
        guard await raiseTileLimit(to: list.count + 3) else { return saidNoAnchors("Margin's Space's tile limit didn't take") }
        let frozen = holdFreeze()
        defer { releaseFreeze(frozen) }
        var made = anchorTiles.filter { list.contains($0) }
        while made.count < 2 {
            let before = Set(list)
            guard let said = sys.createTile(in: space) else { break }
            var new: UInt64?
            _ = await wait(options.tileMoveWait, every: options.tileEvery) {
                let now = self.sys.tiles(of: space) ?? []
                new = said > 0 && now.contains(said) ? said : Set(now).subtracting(before).subtracting(made).first
                return new != nil
            }
            guard let t = new else { break }
            made.append(t)
            list = sys.tiles(of: space) ?? list
        }
        guard made.count == 2 else {
            for t in made { _ = sys.destroyTile(t) }
            anchorTiles = []
            return saidNoAnchors("\(made.count) of 2 empty tiles made")
        }
        for (i, t) in made.enumerated() { _ = sys.moveTile(t, to: space, index: i) }
        let front = await wait(options.tileMoveWait, every: options.tileEvery) { Array((self.sys.tiles(of: space) ?? []).prefix(2)) == made }
        guard front else {
            for t in made { _ = sys.destroyTile(t) }
            anchorTiles = []
            return saidNoAnchors("the empty tiles didn't go to the front (\(sys.tiles(of: space).map { "\($0)" } ?? "?"))")
        }
        anchorTiles = made
        tilesSettled = false
        saveMarker()
        await reapplyTiles()
        tileCount = sys.tiles(of: space)?.count ?? tileCount
        Diagnostics.note("host: anchors: Margin's own empty tiles \(made.map(String.init).joined(separator: ", ")) at its Space's front in \(ms(since: t0)) ms: tile changes lay only them out again")
        return true
    }
    private var anchorsSaid = false
    private func saidNoAnchors(_ why: String) -> Bool {
        if !anchorsSaid { anchorsSaid = true; Diagnostics.note("host: anchors not made (\(why)): tile changes lay Margin's window and the first hosted one out again, set back as before") }
        return false
    }

    // The anchors destroyed (Margin quits, its window moved to another Space): their Space empty of Margin's tiles.
    private func dropAnchors(in space: UInt64? = nil) async {
        guard !anchorTiles.isEmpty else { return }
        let from = space ?? marginSpace
        let dead = anchorTiles
        for t in dead { _ = sys.destroyTile(t) }
        _ = await wait(options.destroyWait, every: options.tileEvery) { !(self.sys.tiles(of: from) ?? []).contains(where: { dead.contains($0) }) }
        anchorTiles = []
        saveMarker()
    }

    // Off for the run, said once: every later open is a member's (today's way), a page area's change re-fits on release.
    @discardableResult private func turnOffTiles(_ why: String) -> Bool {
        tilesOK = false
        if tilesOff == nil {
            tilesOff = why
            Diagnostics.warn("host: live resize off for this run: \(why); a change of the page area places the one shown again when it's over, as before")
        }
        return false
    }

    // Margin's Space's tile limit at least `count` (a tile moved in past it isn't taken), read back.
    private func raiseTileLimit(to count: Int) async -> Bool {
        if (sys.maxTiles(of: marginSpace) ?? 0) >= count { return true }
        guard sys.setMaxTiles(marginSpace, count) else { return false }
        return await wait(options.tileLimitWait, every: options.tileEvery) { (self.sys.maxTiles(of: self.marginSpace) ?? 0) >= count }
    }

    // The tile rect that puts a full-screen window at the page area (nil: none, or the tiles aren't checked).
    private func tileRect(_ p: HostPlacement? = nil) -> CGRect? { tileHome.flatMap { HostLayout.tile(p ?? placement, home: $0) } }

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
        guard let d = host.direct, let inset = group?.members[d.tile]?.titleInset, inset > 0 else { return requested }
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
        for h in hosts.values where h.mode != .window { if let m = h.minSize { out[appKey(h.target)] = m } }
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
    // A card's or a pane's rect below its window's minimum, said once for that rect (and told as a failed placing).
    private var belowSaid: [HostID: CGRect] = [:]
    private func sayBelowMinimum(_ host: Host) {
        guard let r = host.rect, belowSaid[host.id] != r else { return }
        belowSaid[host.id] = r
        let m = host.minSize ?? .zero
        Diagnostics.note("host: \(host.id): its \(host.role.rawValue) rect \(self.r(r)) is below its window's minimum \(Int(m.width))×\(Int(m.height)): not laid out there (never under the sidebar)")
        emit(.failed(host.id, .place, "its \(host.role.rawValue) rect is below its window's minimum"))
    }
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
    // Its tile's rect for a page area: never narrower than its window's minimum.
    private func tileRect(for host: Host, _ p: HostPlacement? = nil) -> CGRect? { tileHome.flatMap { home in versioned { core.tileRect(host.handle, p, home: home) } } }

    // Its window's tile in a full-screen Space of its own (by its window; the only one there).
    private func ownTile(_ host: Host, in space: UInt64) -> UInt64? {
        guard let list = sys.tiles(of: space) else { return nil }
        return list.first { sys.tileWindow($0) == host.window } ?? (list.count == 1 ? list.first : nil)
    }

    // Its window's minimum read from a tile (its own in Margin's Space, or the one of its own full-screen Space): a
    // change said once, and told to Margin's window while it's the one shown (the sidebar's edge stops there). One read
    // of the tile's values: never per frame of a drag. True: it changed.
    @discardableResult private func learnMinimum(_ host: Host, tile: UInt64? = nil) -> Bool {
        guard host.mode != .window, let t = tile ?? host.tile else { return false }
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

    private func held(_ host: Host, _ width: CGFloat) { core.held(host.handle, width) }

    // No minimum said by its tile, and it left one (`tileBack`): the narrowest it held is taken for its minimum (it took
    // that, and not the rect that made it leave): said once, told like a read one.
    private func learnMinimumFromLeaving(_ host: Host) {
        guard let w = core.learnFromLeaving(host.handle) else { return }
        Diagnostics.note("host: \(host.id): its tile says no minimum and it left one narrower than \(Int(w)): \(Int(w)) taken for its minimum width (never sized narrower)")
        if shown == host.id || mainHost === host { sayMinimum() }
    }

    // The one shown's own minimum width, told to Margin's window (nil: none, or nothing shown) whenever the one shown
    // or its minimum changes (the window says it to its page only when it's another: MarginWindowController
    // `setPageMinimum`; a host moved to another Margin window is told there too): its sidebar's edge stops where the
    // page area would be narrower (ui/behaviors/resize.ts), like Split View's divider.
    var onMinimum: ((CGFloat?) -> Void)?
    private func sayMinimum() { onMinimum?(shownMinimumWidth) }
    // (Several visible: main's, the one at the page area; a card's or a pane's minimum never stops the sidebar's edge.)
    var shownMinimumWidth: CGFloat? { core.shownMinWidth }

    // Its window's own tile (in its own full-screen Space `own`) into Margin's Space at the end of its layout (its window
    // with it, still full screen), the tile limit raised first, then every rect set again, its own to the page area.
    // Under the freeze the caller holds: Margin's own window is laid out as a split's half for that moment. `.placed`:
    // its window in Margin's Space at the page area; `.notMoved`: nothing moved, the window still in its own Space (a
    // member's way from there); `.notSized`: in Margin's Space, its rect not taken (backed out by the caller).
    private func tileIn(_ host: Host, from own: UInt64, each: () -> Void = {}) async -> TileIn {
        let t0 = sys.now()
        guard let ownTiles = sys.tiles(of: own), let tile = ownTiles.first(where: { sys.tileWindow($0) == host.window }) ?? (ownTiles.count == 1 ? ownTiles.first : nil) else {
            return .notMoved("its own Space's tile didn't read")
        }
        let list = sys.tiles(of: marginSpace) ?? []
        guard await raiseTileLimit(to: list.count + 1) else { return .notMoved("Margin's Space's tile limit didn't take") }
        each()
        guard sys.moveTile(tile, to: marginSpace, index: list.count) else { return .notMoved("the bridge didn't take its tile's move") }
        let landed = await wait(options.tileMoveWait, every: options.tileEvery) {
            each()
            return self.sys.tiles(of: self.marginSpace)?.contains(tile) == true && self.sys.spaces(window: host.window) == [self.marginSpace]
        }
        let inMargin = sys.tiles(of: marginSpace)?.contains(tile) == true
        guard landed || inMargin else {
            return .notMoved("its tile didn't come into Margin's Space within \(ms(since: t0)) ms (its window in \(sys.spaces(window: host.window).map { "\($0)" } ?? "?"))")
        }
        host.tile = tile
        host.member = true
        tilesSettled = false
        tileCount = sys.tiles(of: marginSpace)?.count ?? list.count + 1
        saveMarker()
        learnMinimum(host)
        var sized = await reapplyTiles(first: host, each: each)
        // (One more look before tiles go off for the run: under load the window server can lay Margin's own window out
        // again, after a tile change, later than `tileWait` — the real Mac, 2026-11-21 15:09, with other test apps
        // busy: the window at its rect, Margin's own still a split's half, and live resize was off for the whole run.)
        if landed, !sized {
            let t1 = sys.now()
            sized = await reapplyTiles(first: host, each: each)
            if sized { Diagnostics.note("host: \(host.id): its tile's rect and Margin's own window took \(ms(since: t1)) ms more than \(Int(options.tileWait * 1000)) ms: tiles kept") }
        }
        guard landed, sized else {
            let mine = sys.bounds(window: marginWindow)
            return .notSized("its tile \(tile) \(landed ? "came in" : "came in without its window") and its window is at \(sys.bounds(window: host.window).map(r) ?? "?") (wanted \(r(frame(host)))), Margin's own window at \(mine.map(r) ?? "?") (wanted the display's width \(Int(placement.area.width)))")
        }
        Diagnostics.note("host: \(host.id): its tile \(tile) moved into Margin's Space and sized to the page area in \(ms(since: t0)) ms (\(tileCount) tiles there)")
        return .placed
    }

    // Every rect in Margin's Space set as it should be: Margin's own tile the display's, each hosted tile the page
    // area's (`first`, then the one shown, then the others). Waits for Margin's own window and `first`'s (or the one
    // shown) at their places; the others' are set, and seen taken by the reconciler (`sizeTile`) when they aren't.
    // True: the ones waited for are there.
    @discardableResult private func reapplyTiles(first: Host? = nil, each: () -> Void = {}) async -> Bool {
        guard let mine = marginTile, let home = tileHome, tileRect() != nil else { return false }
        // (Its tile's rect can read as the display's while its window isn't: after a display change the window manager
        // set the tile's rect for the smaller display and left the window at the bigger one's width, the real Mac,
        // 2026-11-25. Sent again then, whatever the rect reads.)
        if marginAtHome(home) { setTileRectIfNeeded(mine, home) } else { _ = sys.setTileRect(mine, home) }
        let lead = first ?? shown.flatMap { hosts[$0] }.flatMap { $0.tile != nil ? $0 : nil }
        var order = hosts.values.filter { $0.tile != nil && $0 !== lead }.sorted { $0.id.raw < $1.id.raw }
        if let lead { order.insert(lead, at: 0) }
        // (A host held below tiles, on its way out of its tile: its rect never sent again.)
        for h in order where (h === lead || !parkedAtPage(h)) && !h.noTiles { if let t = h.tile, let rect = tileRect(for: h) { sendTileRect(h, t, rect) } }
        keepRevealedTiles()
        let area = placement.area
        let leadFrame = lead.map { frame($0) }
        let ok = await wait(options.tileWait, every: options.tileEvery) {
            each()
            let marginBack = self.marginAtHome(home) && self.sys.bounds(window: self.marginWindow).map { $0.width >= area.width - 1 } ?? true
            let leadThere = lead.map { h in self.sys.bounds(window: h.window).map { HostLayout.near($0, leadFrame ?? self.pageOf(h), within: self.options.tolerance) } ?? false } ?? true
            return marginBack && leadThere
        }
        for h in order where h === lead || !parkedAtPage(h) {
            if h === lead, ok { h.placedPage = pageOf(h); h.offPageReads = 0; held(h, frame(h).width) } else if h !== lead { h.placedPage = sys.bounds(window: h.window).map { HostLayout.near($0, frame(h), within: options.tolerance) } == true ? pageOf(h) : nil }
        }
        tileCount = sys.tiles(of: marginSpace)?.count ?? tileCount
        return ok
    }

    // A hosted tile's rect sent (only if it isn't that already), Margin's sizing told to the observer (a window its app
    // makes at that size right after is its answer: a helper, never one of its own) and to the causes.
    private func sendTileRect(_ h: Host, _ tile: UInt64, _ rect: CGRect) {
        if sys.tileRect(tile).map({ HostLayout.near($0, rect, within: 0.5) }) == true { return }
        // (A card's or a pane's rect below its window's minimum: never sent, it would leave its tile.)
        if belowMinimum(h) { return sayBelowMinimum(h) }
        sized(h, [rect, frame(h)])
        _ = sys.setTileRect(tile, rect)
    }
    private func sized(_ h: Host, _ rects: [CGRect]) {
        observer.sized(pid: h.pid, rects: rects)
        core.noteSized(now: sys.now(), host: h.id.raw)
    }

    // Margin's own tile is its display's (`tileHome`), read when tiles were first set up in its Space; another display
    // since (a monitor connected, the lid closed, another resolution: the placement's display the new one's) and every
    // rect is set again for the new one. Without it the tile watcher put Margin's own tile back to the old display's
    // size: Margin's window left at the laptop's size on a bigger monitor, the rest of it blank, and the hosted window
    // sized by macOS past it (Tirth, 2026-11-25). In the engine's queue (the callers' `serial`).
    private func followDisplay() async {
        if takeDisplayHome() { await reapplyTiles() }
    }
    // The placement's display taken as Margin's own tile's home when it's another one; true: taken (every rect to set
    // again).
    private func takeDisplayHome() -> Bool {
        guard tilesOK, tilesFor == marginSpace, !quitting, marginTile != nil, let was = tileHome,
              let home = HostLayout.home(placement), !HostLayout.near(was, home, within: 1) else { return false }
        tileHome = home
        Diagnostics.note("host: Margin's display changed (\(r(was)) → \(r(home))): its own tile and every hosted one set again")
        return true
    }

    // Margin's window is on another display now (its controller's word as it happens: a monitor connected or gone, the
    // lid closed, another resolution). Taken at once, before the window manager's re-layout of Margin's Space for it is
    // answered (`marginNarrowed`, the tile watcher), so they put Margin's own tile at the new display's size and not back
    // at the old one's; every rect then set again in the queue. Until then a page that measured narrower than its
    // display ("a split's half") never sent the new placement, and the watcher kept Margin's window at the old size
    // (the real Mac, 2026-11-25: 1512 pt wide on an 1800 pt display, the hosted tile sized past it three times, then
    // moved off tiles).
    // (Its queued work returned: a test waits for it.)
    @discardableResult func displayChanged(_ display: CGRect, marginWindow window: Int) -> Task<Void, Never>? {
        guard window == marginWindow, display.width >= 1, display.height >= 1, placement.display.size != display.size else { return nil }
        var p = placement
        p.display = display
        placement = p
        guard takeDisplayHome() else { return nil }
        // (Margin's own tile at once: it needs only the display. The page area is the old display's until Margin's window
        // has the new size, and the hosted rects wait for it: a smaller display's page area never came while Margin's
        // window stayed at the bigger one's width, the real Mac, 2026-11-25. Its page measured again then places the one
        // shown, `pageRectChanged`.)
        if let mine = marginTile, let home = tileHome { _ = sys.setTileRect(mine, home) }
        return Task { _ = await serial(planned: true) { await self.reapplyTiles() } }
    }

    // Margin's own window as wide as its tile's home, the display's (unread: taken as so).
    private func marginAtHome(_ home: CGRect) -> Bool {
        sys.bounds(window: marginWindow).map { abs($0.width - home.width) <= 1 } ?? true
    }

    // A tile's rect sent only when it isn't that already (a rect sent again makes its app lay its window out again).
    private func setTileRectIfNeeded(_ tile: UInt64, _ rect: CGRect) {
        if sys.tileRect(tile).map({ HostLayout.near($0, rect, within: 0.5) }) == true { return }
        _ = sys.setTileRect(tile, rect)
    }

    // A parked host's tile sized for the page area as it is now (whatever a tile change Margin didn't make did to it
    // since: left so until it's shown).
    private func parkedAtPage(_ h: Host) -> Bool {
        h.phase == .parked && h.placedPage.map { HostLayout.near($0, pageOf(h), within: options.tolerance) } == true
    }

    // Its tile's rect the page area's, and its window there.
    private func tileAtPage(_ host: Host) -> Bool {
        guard let tile = host.tile, let rect = tileRect(for: host) else { return false }
        let want = frame(host)
        return sys.tileRect(tile).map { HostLayout.near($0, rect, within: 0.5) } == true
            && sys.bounds(window: host.window).map { HostLayout.near($0, want, within: options.tolerance) } == true
    }

    // One hosted tile set to the page area's rect, its window seen there (`tileWait`), shown or parked. True: there.
    @discardableResult private func sizeTile(_ host: Host) async -> Bool {
        guard let tile = host.tile else { return false }
        learnMinimum(host)
        if belowMinimum(host) { sayBelowMinimum(host); return false }
        guard let rect = tileRect(for: host) else { return false }
        let page = pageOf(host), want = frame(host)
        func there() -> Bool { sys.bounds(window: host.window).map { HostLayout.near($0, want, within: options.tolerance) } ?? false }
        if there(), sys.tileRect(tile).map({ HostLayout.near($0, rect, within: 0.5) }) == true { host.placedPage = page; host.offPageReads = 0; return true }
        let t0 = sys.now()
        sized(host, [rect, want])
        guard sys.setTileRect(tile, rect) else { return false }
        let ok = await wait(options.tileWait, every: options.tileEvery) { there() }
        if ok {
            host.placedPage = page
            host.offPageReads = 0
            held(host, want.width)
        } else {
            Diagnostics.note("host: \(host.id): its tile \(tile) set to \(r(rect)), its window still at \(sys.bounds(window: host.window).map(r) ?? "?") after \(ms(since: t0)) ms")
        }
        return ok
    }

    // A host's tile taken out of Margin's Space (its window out of full screen, given back): every rect set again (the
    // first two of the layout are laid out again), under the freeze (Margin's own window is seen otherwise).
    private func tileLeft(_ host: Host) async {
        guard let tile = host.tile else { return }
        host.tile = nil
        // (The one shown out of its tile: its page area can't pass the window's edge any more, Margin's window told.)
        if isShown(host) { hostedTile?(false) }
        tilesSettled = false
        // (Still in Margin's Space with no window of the host's: a tile its window left; gone with the next look.)
        if sys.tiles(of: marginSpace)?.contains(tile) == true { goneTiles.insert(tile) }
        guard !quitting, tilesOK else { return }
        let frozen = holdFreeze()
        await dropGoneTiles()
        await reapplyTiles()
        releaseFreeze(frozen)
    }

    // Hosted tiles whose host went and that stayed in Margin's Space (a placeholder its app left as it crashed; a tile its
    // window left) destroyed through the bridge. The caller sets every rect again after (a tile taken out lays the first
    // two out again).
    private func dropGoneTiles() async {
        guard !goneTiles.isEmpty, let list = sys.tiles(of: marginSpace) else { return }
        let live = Set(hosts.values.compactMap(\.tile))
        let dead = goneTiles.filter { list.contains($0) && !live.contains($0) }
        goneTiles.subtract(goneTiles.filter { !list.contains($0) })
        guard !dead.isEmpty else { return }
        tilesSettled = false
        for t in dead.sorted() { _ = sys.destroyTile(t) }
        let gone = await wait(options.destroyWait, every: options.tileEvery) { !(self.sys.tiles(of: self.marginSpace) ?? []).contains(where: { dead.contains($0) }) }
        if gone { goneTiles.subtract(dead) }
        Diagnostics.note("host: \(dead.count) tile\(dead.count == 1 ? "" : "s") of a host that went (\(dead.sorted().map(String.init).joined(separator: ", "))) \(gone ? "destroyed" : "NOT destroyed (tried again at the next look)")")
    }

    // The poll's look at Margin's Space's tiles: another count (a tile added or taken out by anything: an app quit or
    // crashed, a window closed), a host's tile left behind by its host, or Margin's own tile not the display's: every
    // rect set again (in the engine's queue).
    private func lookAtTiles(force: Bool = false) {
        guard tilesOK, tilesFor == marginSpace, !quitting, let mine = marginTile, let home = tileHome, let list = sys.tiles(of: marginSpace) else { return }
        let left = goneTiles.contains { list.contains($0) }
        let homeOff = sys.tileRect(mine).map { !HostLayout.near($0, home, within: 1) } ?? false
        guard force || left || homeOff || list.count != tileCount else { return }
        let why = left ? "a tile of a host that went is still there" : homeOff ? "Margin's own tile isn't the display's" : list.count != tileCount ? "\(tileCount) tiles → \(list.count)" : "Margin's window laid out as a split's half"
        tileCount = list.count
        // (The poll's own find: a reaction, guarded like marginNarrowed's; from marginNarrowed: counted there.)
        if !force, homeOff, !left, !planned, !relayoutGuarded(core.explainRelayout(now: sys.now())) { return }
        Task { await serial {
            guard self.tilesOK, !self.quitting else { return }
            Diagnostics.note("host: Margin's Space's tiles changed (\(why)): every rect set again")
            let frozen = left ? self.holdFreeze() : false
            await self.dropGoneTiles()
            await self.reapplyTiles()
            self.releaseFreeze(frozen)
        } }
    }

    // Margin's window laid out as a split's half while it hosts (a tile change in its Space Margin didn't make: an app
    // quit or crashed, its window closed by the person): its tiles looked at now rather than at the next poll. Margin's
    // own operations set every rect again themselves.
    // Every rect is sent again at once, whatever runs (the same rects the running operation sets: harmless), so the split
    // is seen for as short a moment as the window manager takes (the real Mac, 2026-11-17 23:31:42: a switch laid Margin's
    // window and the one shown out as a split's thirds; the poll set them back 120 ms later); checked by the next look.
    //
    // A tile change of Margin's own operation is its plan (`planned`): every rect sent again, nothing counted. Any other is a
    // reaction: its cause worked out first (the hosting core's causes: a window that came or went just before, and whose),
    // and counted against that host by the loop guard. Margin's own tile is always put back (no app answers it); the
    // hosted rects are sent only while the guard lets them. Stopped (the same re-layout three times within 5 s: Weather,
    // 2026-11-18 13:30, answered each of its tile's resizes with a window whose close laid the tiles out again, 54 rounds
    // in 18 s): that host moved to a safer route; with no cause seen, the tiles off for the run.
    func marginNarrowed() {
        guard tilesOK, tilesFor == marginSpace, !quitting, let mine = marginTile, let home = tileHome else { return }
        setTileRectIfNeeded(mine, home)
        let now = sys.now()
        if !planned {
            let cause = core.explainRelayout(now: now)
            guard relayoutGuarded(cause) else { return }
            Diagnostics.note("host: Margin's window laid out as a split's part by a tile change (\(cause.text)): every rect sent again at once")
        } else {
            Diagnostics.note("host: Margin's window laid out as a split's part by its own tile change: every rect sent again at once")
        }
        sendHostedRects()
        if !busy { lookAtTiles(force: true) }
    }

    // Every hosted tile's rect at once (the one shown first), each only if it isn't that already.
    private func sendHostedRects() {
        guard tileRect() != nil else { return }
        let order = hosts.values.filter { $0.tile != nil }.sorted { (rank($0.id), $0.id.raw) < (rank($1.id), $1.id.raw) }
        for h in order where !parkedAtPage(h) && !h.noTiles { if let t = h.tile, let rect = tileRect(for: h) { sendTileRect(h, t, rect) } }
        keepRevealedTiles()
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

    // The same for a re-layout of Margin's Space's tiles: counted against the host whose window caused it, else
    // Margin's own window (no cause seen).
    private func relayoutGuarded(_ cause: HostCause) -> Bool {
        if cause.person || !options.loopGuard { return true }
        let blamed = hosts.values.first { $0.id.raw == cause.host }
        switch core.react(now: sys.now(), host: blamed?.id.raw ?? "margin", key: "tiles laid out again") {
        case .go: return true
        case .hold: return false
        case .stop(_, _, let count):
            let why = "Margin's Space's tiles laid out again \(count) times within \(Int(core.constant("guardWithin") ?? 5)) s (\(cause.text))"
            if let blamed {
                stepDown(blamed, why: why)
            } else {
                // (No host to blame: every tiled host a plain member from its next placing, the tiles off for the run.)
                turnOffTiles(why)
                for h in hosts.values where h.tile != nil { h.noTiles = true; h.placedPage = nil }
                if let id = shown, let h = hosts[id], h.phase == .shown { Task { await self.serial(planned: true) { _ = await self.placeFullScreen(h, isNew: false, retrying: false) } } }
            }
            return false
        }
    }

    // The routes this host could take now (tiles only where they work here; full screen only for a window that can).
    private func availableRoutes(_ host: Host) -> [HostRoute] {
        var out: [HostRoute] = []
        if options.tiles, sys.tilesAvailable, tilesOff == nil { out.append(.tiles) }
        if case .app = host.target, observer.model.apps[host.pid]?.windows[host.window]?.ax?.canFullScreen == false { return out.filter { $0 == .window } + [.window] }
        out.append(.members)
        if case .app = host.target { out.append(.window) } // (Safari's window is Margin's own: always full screen)
        return out
    }

    private func routeOf(_ host: Host) -> HostRoute { host.mode == .window ? .window : host.tile != nil ? .tiles : .members }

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
            guard host.tile != nil else { return }
            host.placedPage = nil
            // (Shown: out of its tile and in again as a plain member now, behind the loader. Parked: at its next show.)
            if shown == host.id, host.phase == .shown { _ = await placeFullScreen(host, isNew: false, retrying: false) }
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

    // A drag of the sidebar's edge began (true) or is over (false). True back: the one shown follows it live (a tile's
    // window, or a window-mode window by Accessibility); false: it doesn't (the session holds the page area's changes
    // until the drag is over, as before). Margin's Space is told a live resize is under way (`LiveResizing`, set false
    // after: the hosted app gets one live-resize start and end, not one per frame: the kit's lead 4), once a frame
    // resizes a tile: a slide that only moves them never tells it.
    @discardableResult func dragging(_ on: Bool) -> Bool {
        if on {
            // (Several visible, docs/PEEK-SPLIT.md §1: every visible tile or window-mode window follows, each its own rect.
            // The core's: none under way, not quitting, the one shown shown, and it or another visible one follows.)
            guard let others = core.liveStart(now: sys.now(), quitting: quitting), let host = shown.flatMap({ hosts[$0] }) else { return false }
            liveStats = LiveStats(since: sys.now(), grouped: host.direct != nil)
            liveMovedAt = sys.now()
            liveRects = [:]
            // (Its minimum read once more as the drag begins (one read, none per frame): the page's edge stops there.)
            liveSpace = nil
            liveWidest = [:]
            // (Each tile's rect as the drag begins: Margin's Space is told a live resize only once a frame resizes one,
            // `sendLive`; a slide that only moves them (the Library's) tells it nothing.)
            liveBegan = [:]
            if let tile = host.tile { learnMinimum(host); liveBegan[host.id] = sys.tileRect(tile) }
            for o in others.compactMap({ byHandle[$0] }) {
                guard let tile = o.tile else { continue }
                learnMinimum(o)
                liveBegan[o.id] = sys.tileRect(tile)
            }
            // (Safari's tiles' widths as the drag begins, those of a Safari that may still scale its pages: `relayNarrowed`
            // at its end.)
            for h in [host] + others.compactMap({ byHandle[$0] }) where h.safariWindow != nil && safariMayScale(h.pid) {
                if let tile = h.tile, let r = sys.tileRect(tile) { liveWidest[h.id] = r.width }
            }
            Diagnostics.note("host: live resize: began, \(host.id) at \(Int(sys.bounds(window: host.window)?.width ?? 0)) pt: " + (liveStats.grouped ? "following the shared Space's divider" : liveBegan.isEmpty ? "no tile follows, Margin's Space not told" : "Margin's Space told once a frame resizes a tile"))
            return true
        }
        guard core.liveEnd() else { return false }
        liveRects = [:]
        liveBegan = [:]
        // (Told it's over whenever it was told it began, tiles on or not now: a Space left in its live resize keeps its
        // windows' own (a web view in one lays out at the width it began at and shrinks to fit any narrower).)
        let told = liveSpace
        liveSpace = nil
        let over = told.map { sys.setLiveResizing($0.space, false) }
        Diagnostics.note("host: live resize: in \(ms(since: liveStats.since)) ms: \(liveStats.line) (wait \(Int(options.liveWait * 1000)) ms)" + (over.map { $0 ? "; its Space told it's over" : "; its Space told it's over (NOT taken)" } ?? (liveStats.grouped ? "; shared Space divider" : "; nothing resized, its Space never told")))
        lastLive = liveStats
        liveMovedAt = sys.now()
        // (A Safari tile the drag left narrower than it was in it: laid out again at its width, `relayNarrowed`.)
        let widest = liveWidest
        liveWidest = [:]
        if !widest.isEmpty { Task { await self.serial(what: "relayNarrowed") { await self.relayNarrowed(widest) } } }
        return true
    }

    // Safari's tiles followed in this drag: each one's widest tile width in it (as it began, or any frame sent).
    // Whether that Safari may still scale its full-screen pages: started before its scaling was turned off
    // (SafariScaling.swift), or its start unread, or not turned off.
    private func safariMayScale(_ pid: pid_t) -> Bool {
        guard let since = options.safariScalingOffSince, let started = sys.app(pid: pid)?.launchedAt else { return true }
        return started < since
    }

    private var liveWidest: [HostID: CGFloat] = [:]

    // A drag that narrows a Safari tile over many frames leaves the tab shown in it laid out at the width it had as the
    // narrowing began, the page shrunk to fit any narrower, through later drags, a switch and a reload, until its window is
    // as wide again or the page's zoom changes (Safari's own scaling of a full-screen window's pages, the real Mac
    // 2026-11-26: DECISIONS.md "A Safari tab locked laid out wider than its window after a drag"; one step narrower never
    // locks it; a Safari started since SafariScaling.swift turned it off never gets here, `safariMayScale`). So, the drag
    // over: each Safari tile it left narrower than its widest in it whose page says it's drawn shrunk is set at that width
    // again and back at its own rect in one step, under the freeze (nothing of it seen), each step held exactly until the
    // page says it's drawn at that width (`pageLayout`: its own word, capped): Safari lays its page out again at the width
    // it ends at.
    private func relayNarrowed(_ widest: [HostID: CGFloat]) async {
        var list: [(host: Host, tile: UInt64, own: CGRect, wide: CGRect)] = []
        for (id, width) in widest.sorted(by: { $0.key.raw < $1.key.raw }) {
            guard let h = hosts[id], let tile = h.tile, h.phase == .shown, let own = sys.tileRect(tile), width - own.width >= 1 else { continue }
            // (Wider to the left, its right edge kept: as a drag of the sidebar's edge widens it.)
            list.append((h, tile, own, CGRect(x: own.maxX - width, y: own.minY, width: width, height: own.height)))
        }
        // (Only a page drawn shrunk now, its own word: a drag that left it whole needs nothing. Unanswered: laid out
        // again, as it may be shrunk.)
        var whole: [String] = []
        if safariPageLayout != nil {
            var shrunk: [(host: Host, tile: UInt64, own: CGRect, wide: CGRect)] = []
            for e in list {
                if let now = await pageLayout(e.host, whole: false, below: nil), now.scale >= Self.pageWholeAt { whole.append("\(e.host.id)"); continue }
                shrunk.append(e)
            }
            list = shrunk
        }
        guard !list.isEmpty else {
            if !whole.isEmpty { Diagnostics.note("host: \(whole.joined(separator: ", ")): drawn whole after a drag that narrowed it, nothing laid out again") }
            return
        }
        let t0 = sys.now()
        let mine = holdFreeze()
        defer { releaseFreeze(mine) }
        for e in list { observer.sized(pid: e.host.pid, rects: [e.wide]); _ = sys.setTileRect(e.tile, e.wide) }
        let wide = await wait(options.liveWait * 4, every: options.tileEvery) { list.allSatisfy { abs((self.sys.bounds(window: $0.host.window)?.width ?? 0) - $0.wide.width) < 1 } }
        // (Each page drawn whole at its wider width, its layout width then kept: the next step waits for a narrower one.)
        var wideInner: [HostID: Double] = [:]
        for e in list { if let l = await pageLayout(e.host, whole: true, below: nil), l.met { wideInner[e.host.id] = l.inner } }
        for e in list { observer.sized(pid: e.host.pid, rects: [e.own]); _ = sys.setTileRect(e.tile, e.own) }
        let back = await wait(options.liveWait * 4, every: options.tileEvery) { list.allSatisfy { abs((self.sys.bounds(window: $0.host.window)?.width ?? 0) - $0.own.width) < 1 } }
        // (…and drawn whole at its own, laid out narrower than at the wider one: the screen let go then.)
        var drawn = 0
        for e in list where await pageLayout(e.host, whole: true, below: wideInner[e.host.id].map { $0 - 0.5 })?.met == true { drawn += 1 }
        let asked = safariPageLayout != nil
        Diagnostics.note("host: " + list.map { "\($0.host.id): laid out again at \(Int($0.own.width)) pt after a drag that narrowed it from \(Int($0.wide.width))" }.joined(separator: "; ")
                         + " (at that width and back, \(mine ? "under the freeze" : "NOT frozen")"
                         + (asked ? ", its page drawn whole at the wider width: \(wideInner.count) of \(list.count), at its own: \(drawn) of \(list.count)" : ", its page not asked") + ")"
                         + (whole.isEmpty ? "" : "; \(whole.joined(separator: ", ")) drawn whole, not touched")
                         + "\(wide ? "" : ", its wider width NOT read")\(back ? "" : ", its own width NOT read back") in \(ms(since: t0)) ms")
    }

    // A page Safari draws at a scale this close to 1 is whole (content/page-scale.ts SHRUNK_BELOW).
    static let pageWholeAt = 0.995

    // How Safari lays out the page shown in a host's Safari window, its own word (`safariPageLayout`): now, or once it's
    // `whole` / laid out `below` a width, answered after the frame that draws it. The page answers by `relayCap` at the
    // latest; never waited for more than twice that (a copy that doesn't answer: nil), as the screen is held still.
    private func pageLayout(_ h: Host, whole: Bool, below: Double?) async -> HostPageLayout? {
        guard let ask = safariPageLayout, let copy = h.safariWindow else { return nil }
        let cap = options.relayCap
        return await capped(cap * 2) { await ask(h.profile, copy, whole, below, cap) }
    }

    // `body`'s answer, or nil once `seconds` passed on the engine's clock (a cap, for a wait the screen is held still
    // through; `body` left to end on its own).
    // (Both on the main actor, the engine's: `once` is only ever read and set there. The limit's deadline is set as the
    // wait begins, before either task runs, so a clock that moves on sleepers (the tests' world) always sees it.)
    private func capped<T>(_ seconds: Double, _ body: @escaping @MainActor () async -> T?) async -> T? {
        let once = HostOnce()
        return await withCheckedContinuation { (k: CheckedContinuation<T?, Never>) in
            let finish: @MainActor (T?) -> Void = { v in
                guard !once.done else { return }
                once.done = true
                k.resume(returning: v)
            }
            let ends = sys.deadline(seconds) // (set now: no other wait on the clock passes it first)
            Task { @MainActor in await ends(); finish(nil) }
            Task { @MainActor in finish(await body()) }
        }
    }

    // Margin's Space told a live resize began, once a drag, at its first frame that resizes a tile (`sendLive`): the
    // Space, and whether the window server took it. Each tile's rect as the drag began (`dragging`), nil: unread.
    private var liveSpace: (space: UInt64, taken: Bool)?
    private var liveBegan: [HostID: CGRect?] = [:]
    private func liveBegin() {
        guard liveSpace == nil else { return }
        liveSpace = (marginSpace, sys.setLiveResizing(marginSpace, true))
    }

    // The one shown is a tile: it fills the page area as it follows a drag (a window-mode one may be smaller, centred).
    var shownFillsPage: Bool { shown.flatMap { hosts[$0] }.map { $0.tile != nil || $0.direct != nil } ?? false }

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
            // (Several visible: Margin's window told every one's rect in this frame at once, its holes and the pointer's
            // way through them following the page, as the one shown's hole follows the page area: docs/PEEK-SPLIT.md §4.)
            sayHostedWindows(live: p)
        }
        if livePump == nil { livePump = Task { await self.pumpLive() } }
    }
    private var liveRects: [HostID: CGRect] = [:]

    // One visible host sent its rect for this frame of a drag (its tile's rect, or its window's frame by Accessibility),
    // nothing read: the one shown at its own rect in the frame (a split's pane, a card: the page's measure) or the page
    // area; another visible one at its own, never below its minimum (not sent this frame). What its window should be
    // at after, nil: nothing sent.
    private func sendLive(_ host: Host, _ p: HostPlacement) async -> CGRect? {
        // (Which rect, and whether at all: the core's. Never narrower than its window's own minimum: a comparison,
        // nothing read. The page's divider and the sidebar's edge stop there already; this holds for a minimum learnt
        // mid-drag too.)
        if host.direct != nil {
            var next = p
            next.page = liveRects[host.id] ?? host.rect ?? p.page
            let fit = fitted(host, next)
            // Only a live size change of the selected document is coordinated.
            // Keep the exact final edge and the parked windows' frames throughout.
            let tracking = host.direct != nil && host.rect == nil && liveRects.isEmpty
            return layoutDirect(host, fit, tracking: tracking) ? fit.page : nil
        }
        switch versioned({ core.liveSend(host.handle, p, given: liveRects[host.id], home: tileHome) }) {
        case .none: return nil
        case .tile(let rect, let page):
            guard let tile = host.tile else { return nil }
            // (Margin's Space told a live resize is under way before the first frame that resizes a tile: the core's,
            // host/model/live.rs `live_resizes`.)
            if liveSpace == nil {
                let began = liveBegan[host.id] ?? nil
                let resizes = withUnsafePointer(to: began?.raw ?? MarginRect()) { margin_live_resizes(began == nil ? nil : $0, rect.raw) }
                if resizes { liveBegin() }
            }
            observer.sized(pid: host.pid, rects: [rect, page]) // (no cause noted a frame: a drag is the person's)
            guard sys.setTileRect(tile, rect) else { return nil }
            if let w = liveWidest[host.id], rect.width > w { liveWidest[host.id] = rect.width }
            return page
        case .frame(let page, let centred):
            let want = centred ? HostLayout.inside(page, sys.bounds(window: host.window)?.size ?? page.size) : page
            guard await sys.setFrame(pid: host.pid, window: host.window, want, size: host.resizable) else { return nil }
            host.frameChanged = true
            return page
        }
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
        core.livePumpBegin()
        while liveOn {
            let now = sys.now()
            // (Landed (its window's bounds read, near its rect), or given up on after `liveWait`: free for the next frame;
            // the newest frame owed to every follower; held while an operation runs, Margin quits, or the one shown left
            // its tile in this drag or isn't shown; then the followers free for it, tiles first.)
            var missedGroup: UInt32?
            var settled: UInt32?
            let t = core.liveTick(now: now, timing: MarginLiveTiming(frame: options.liveFrame, wait: options.liveWait, tolerance: options.tolerance),
                                  busy: busy, quitting: quitting, bounds: { sys.bounds(window: $0) }) { h, took in
                guard let id = byHandle[h]?.id else { return }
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
            if settled == t.shown, t.owedEmpty, t.sends.isEmpty, let host = byHandle[t.shown],
               host.direct != nil || host.tile != nil {
                liveFrameLanded?(host.window)
            }
            // A newer request gets full placement below. With a stationary
            // pointer there may be no next request until mouse-up.
            if missedGroup == t.shown, t.owedEmpty, !t.sends.contains(t.shown),
               let host = byHandle[t.shown], let d = host.direct, let p = d.layout,
               let group, group.space == d.space, d.space == marginSpace,
               d.shell == marginWindow, d.document == host.window, !host.gone,
               group.members[d.tile]?.window == d.document, !asking(host), !sys.screenAway(),
               sys.currentSpace(onDisplayOf: d.space) == d.space {
                group.repairEdge(d.tile, placement: p)
            }
            if !t.sends.isEmpty, let host = byHandle[t.shown] {
                let free = t.sends.compactMap { byHandle[$0] }
                var sentNow: [Host] = []
                for h in free {
                    let at = sys.now()
                    guard let want = await sendLive(h, t.frame) else { continue }
                    core.liveSent(h.handle, at: at, want: want)
                    liveStats.sent(h.id)
                    sentNow.append(h)
                }
                if !sentNow.isEmpty {
                    liveStats.ticks += 1
                    if sentNow.count > 1 { liveStats.together += 1 }
                    if t.owedEmpty { liveStats.frames += 1 }
                    // (A window-mode window's hole is its bounds: Margin's window reads them again now it's moved.)
                    if host.mode == .window, sentNow.contains(where: { $0 === host }) { tellHosted(host.window) }
                    if sentNow.contains(where: { $0 !== host && $0.mode == .window }) { hostedWindowsSaid = []; sayHostedWindows(live: liveOn ? t.frame : nil) }
                }
            }
            if core.liveDone() { break }
            await sys.sleep(options.tileEvery)
        }
    }

    // Live resize: the one shown left its tile for a full-screen Space of its own (its app's answer to a tile it
    // couldn't take: Weather on the real Mac, 2026-11-18 09:08, its tile sent narrower than its minimum): its tile there
    // moved back into Margin's Space and sized (never below its minimum, read from that tile first), that Space
    // destroyed, under the freeze: still shown, no full-screen exit or entry, no loader (was: the window moved in alone,
    // then placed again out of full screen and in, 2-3 s behind the loader, each time). False: not that case, or its
    // tile didn't come back (the old way from there).
    private func tileBack(_ host: Host, from own: [UInt64], since t0: Double) async -> Bool {
        guard tilesOK, tilesFor == marginSpace, !quitting, host.mode != .window, host.tile != nil, own.count == 1, let space = own.first,
              let tile = ownTile(host, in: space) else { return false }
        if !learnMinimum(host, tile: tile), host.minSize == nil { learnMinimumFromLeaving(host) }
        // (Its old tile, if it's still in Margin's Space with a placeholder: destroyed with the next look.)
        if let old = host.tile, old != tile, sys.tiles(of: marginSpace)?.contains(old) == true { goneTiles.insert(old) }
        let frozen = holdFreeze()
        defer { releaseFreeze(frozen) }
        ownSpaces.insert(space)
        guard case .placed = await tileIn(host, from: space) else {
            Diagnostics.note("host: \(host.id): its tile in its own Space \(space) didn't come back into Margin's Space: brought back the old way")
            return false
        }
        if await !destroyOwn(space) { leftSpaces.insert(space) }
        _ = await settleMember(host)
        await dropGoneTiles()
        await reapplyTiles(first: host)
        saveMarker()
        hostedSaid = nil
        announceHosted()
        Diagnostics.note("host: \(host.id) back in its tile in Margin's Space in \(ms(since: t0)) ms, still shown, at \(sys.bounds(window: host.window).map(r) ?? "?") (no full-screen exit or entry)")
        return true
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
                if options.processPlacement {
                    Diagnostics.note("host: \(h.id) remains visible after a refused hide (\(why))")
                    continue
                }
                let frozen = holdFreeze()
                await backOut(h)
                releaseFreeze(frozen)
                await park(h)
                emit(.parked(h.id))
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
        // (Strayed, it may be in a full-screen Space of its own by now: given back once it's left.)
        let was = (sys.spaces(window: host.window) ?? []).filter { $0 != marginSpace && sys.spaceType($0) == ManagedSpace.fullScreenType && ownSpaces.contains($0) }
        if await !retire(host) {
            if options.processPlacement {
                Diagnostics.note("host: \(host.id) remains visible after a refused hide (\(why))")
                return
            }
            let frozen = holdFreeze()
            await backOut(host)
            releaseFreeze(frozen)
            await park(host)
            emit(.parked(id))
        }
        shown = nil
        for space in was where sys.spaceExists(space) == true {
            if await !destroyOwn(space) { leftSpaces.insert(space) }
        }
        if !options.processPlacement, marginSpace > 0, sys.spaceExists(marginSpace) == true, sys.spaces(window: marginWindow)?.contains(marginSpace) == false {
            ownSpaces.insert(marginSpace)
            if await destroyOwn(marginSpace) { Diagnostics.note("host: Margin's old Space, left with no window of Margin's, destroyed") }
        }
        saveMarker()
        Diagnostics.note("host: \(id) parked, nothing shown (\(why)) in \(ms(since: t0)) ms")
        emit(.unshown(id))
        checkListed("after \(id) was parked")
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
    // full-screen change late, macOS on its first activation): brought back into Margin's Space as it is and kept shown
    // (`bringBack`), what the poll saw said in the log. (A parked one in a user Space: the reconciler's `parkAgain`.)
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
            if options.processPlacement, marginNow, let native = guestSpace(host, spaces) {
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
                if options.processPlacement {
                    if await placeProcess(host) { _ = await placeWindow(host) }
                    else { await parkShownNow(why: "its window could not follow Margin", only: host) }
                    return
                }
                Diagnostics.note("host: \(id): shown, found out of Margin's Space (\(seen)): brought back")
                await bringBack(host, from: spaces ?? [])
            }
        }
    }

    // The one shown, found outside Margin's Space while Margin's window is in it: moved back in (the bridge, as a
    // switch does), a full-screen Space of its own it was found in destroyed (never one of the person's: only one its
    // app owns or the engine made), and kept shown, with no unshown and no launcher in between. No longer at the frame
    // it was placed at (it left full screen on its own): placed again behind the loader, as a moved page area does.
    // Not back in Margin's Space: parked with nothing shown, as before.
    private func bringBack(_ host: Host, from spaces: [UInt64]) async {
        let t0 = sys.now()
        let owners = sys.fullScreenSpaceOwners() ?? [:]
        let own = spaces.filter { $0 != marginSpace && sys.spaceType($0) == ManagedSpace.fullScreenType && (ownSpaces.contains($0) || owners[$0] == host.pid) }
        if sys.currentSpace(onDisplayOf: marginSpace) != marginSpace, own.contains(where: { sys.currentSpace(onDisplayOf: marginSpace) == $0 }) { _ = sys.setCurrentSpace(marginSpace) }
        if await tileBack(host, from: own, since: t0) { return }
        guard sys.move(window: host.window, to: marginSpace),
              await wait(options.memberWait, every: options.memberEvery, { self.sys.spaces(window: host.window) == [self.marginSpace] }) else {
            // In no Space at all and the bridge doesn't put it back: out of full screen and placed again (what the early
            // path's own fallback did on the real Mac, 2026-11-17), behind the loader. Else parked, nothing shown.
            guard spaces.isEmpty, host.mode != .window else { return await parkShownNow(why: "its window left Margin's Space and didn't come back into it", only: host) }
            Diagnostics.note("host: \(host.id): in no Space and not put back by a move: out of full screen and placed again")
            let frozen = holdFreeze()
            await backOut(host)
            releaseFreeze(frozen)
            host.phase = .preparing
            if case .failed = await placeFullScreen(host, isNew: false, retrying: false), !isVisible(host.id) { emit(.unshown(host.id)) }
            return
        }
        for space in own where sys.spaceExists(space) == true {
            ownSpaces.insert(space)
            if await !destroyOwn(space) { leftSpaces.insert(space) }
        }
        if !own.isEmpty { _ = await settleMember(host) }
        saveMarker()
        let bounds = sys.bounds(window: host.window)
        let inPlace = host.mode == .window || (host.placedPage.flatMap { p in bounds.map { HostLayout.near($0, p, within: options.tolerance) } } ?? false)
        Diagnostics.note("host: \(host.id) back in Margin's Space in \(ms(since: t0)) ms, still shown\(inPlace ? "" : " (its bounds \(bounds.map(r) ?? "unread"), not the frame it was placed at: placed again)")")
        // (Margin's window told again: the hole follows its bounds as they are now.)
        hostedSaid = nil
        announceHosted()
        if !inPlace, host.mode != .window {
            // (No longer the full-screen member it was: placed as a window that isn't in full screen yet.)
            host.member = false
            host.placedPage = nil
            if shown == host.id { shown = nil }
            host.phase = .preparing
            if case .failed = await placeFullScreen(host, isNew: false, retrying: false), !isVisible(host.id) { emit(.unshown(host.id)) }
        }
        checkListed("after \(host.id) was brought back")
    }

    // The poll's on-screen look found the one shown, or Margin's own window, missing from the window server's on-screen
    // list though Margin's Space reads as the current one (`lookOnScreen`). Read again now (the list, and the hosted
    // window's own read); still missing: what the window server says is logged (each display's current Space, both
    // windows' Spaces, the hosted window's own flag and alpha), then:
    // - Margin's own window on screen, Margin's Space the current one and the hosted window in it alone: it's in the
    //   Space that's showing, so neither a Space made current nor a move can bring it (2026-11-17 14:05: the Phone's
    //   window-mode window, ordered out by its app, and Margin made its own, current Space current again and moved the
    //   window into the Space it was in, three times in 2 s). Nothing is moved and no Space changed: a window-mode window
    //   is raised once (its app's own order), a full-screen member is placed again behind the loader. Once per show.
    // - otherwise (Margin's own window off screen too, or the display on another Space, or the window out of Margin's
    //   Space): Margin's Space made current again only if it isn't (or Margin's window isn't on screen: the display shows
    //   a Space that's gone though it reads Margin's), the hosted window moved into it only if it isn't there alone (or
    //   Margin's window isn't on screen). Not on screen by that: out of full screen and placed again behind the loader
    //   (what brought it back on the real Mac, 2026-11-17). `returnsMax` times in `returnsWithin` at most, then left as it
    //   is, said once.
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
            Diagnostics.note("host: \(id): shown, not on screen though it's in Margin's Space, the current one (\(seen)): no Space made current, nothing moved; its app brought forward first, out of full screen and placed again if that doesn't bring it")
            for rung in HostForward.allCases where core.tried(now: sys.now(), host: host.id.raw, key: HostCorrection.bringForward(rung).key) == 0 {
                core.record(now: sys.now(), host: host.id.raw, key: HostCorrection.bringForward(rung).key)
                await bringForward(host, rung)
                if sys.windowOnScreen(host.window).map({ $0.onScreen && $0.alpha > 0 }) == true { hostedSaid = nil; return announceHosted() }
            }
            let frozen = holdFreeze()
            await backOut(host)
            releaseFreeze(frozen)
            host.phase = .preparing
            if case .failed = await placeFullScreen(host, isNew: false, retrying: false), !isVisible(host.id) { emit(.unshown(host.id)) }
            return
        }
        let t0 = sys.now()
        Diagnostics.note("host: \(id): shown, not on screen (\(seen)): \([makeCurrent ? "Margin's Space made current again" : nil, moveIn ? "its window moved into it again" : nil].compactMap { $0 }.joined(separator: ", "))")
        if makeCurrent { _ = sys.setCurrentSpace(marginSpace) }
        if moveIn { _ = sys.move(window: host.window, to: marginSpace) }
        let back = await wait(options.memberWait, every: options.memberEvery) { self.screenLook(self.sys.onScreenWindows(), of: host).map { $0.margin && $0.host } ?? true }
        if back {
            Diagnostics.note("host: \(id) on screen again in \(ms(since: t0)) ms, still shown")
            hostedSaid = nil
            return announceHosted()
        }
        guard host.mode != .window else { return Diagnostics.note("host: \(id): still not on screen after that") }
        Diagnostics.note("host: \(id): still not on screen after that: out of full screen and placed again")
        let frozen = holdFreeze()
        await backOut(host)
        releaseFreeze(frozen)
        host.phase = .preparing
        if case .failed = await placeFullScreen(host, isNew: false, retrying: false), !isVisible(host.id) { emit(.unshown(host.id)) }
    }

    // The one shown before, out of Margin's Space: a member parked as it is (still full screen); a window its frame
    // given back first, then parked.
    private func retire(_ host: Host) async -> Bool {
        if options.processPlacement || host.mode == .window { return await retireWindow(host) }
        if host.member { return await parkMember(host) }
        await backOut(host) // (not a member yet: nothing of it in Margin's Space)
        await park(host)
        return true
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
        let result = fail(host.id, step, reason)
        let frozen = host.member && !viaCopy(host) ? holdFreeze() : false
        await backOut(host)
        releaseFreeze(frozen)
        if isNew { await closeNow(host.id, why: "its open failed") } else { await park(host) }
        if let previous, previousReady(previous) {
            Diagnostics.note("host: \(previous.id) shown again after \(host.id)'s show failed")
            _ = await bringIn(previous, isNew: false, retrying: true)
        }
        return result
    }

    // Out of full screen, wherever it is (a member on the current Space by Accessibility, or anywhere through its
    // copy), and no Space of its left behind.
    private func backOut(_ host: Host) async {
        let own = host.fullScreenSpace
        let copy = viaCopy(host)
        host.toolbars = [] // (out of full screen: its toolbar window, if it stays, a strip)
        if host.member {
            _ = await leaveMember(host)
        } else if !copy, let own, sys.spaces(window: host.window)?.contains(own) == true, await isFullScreen(host) == nil {
            // (In its own full-screen Space, not the current one, never read there by Accessibility: a window that came up
            // full screen. Out of it on the current Space, where Accessibility acts, as a member would be.)
            _ = await leaveMember(host)
        } else if copy ? await copyBackOutAsks(host, own: own) : await isFullScreen(host) == true {
            // (Through the copy: only one really full screen (`copyFullScreen`): one whose Space went is a normal window now.
            // Unread with a Space of its own recorded: asked, as before.)
            _ = await setFullScreen(host, false)
            _ = await wait(options.exitWait) {
                let full = copy ? await self.copyFullScreen(host) : await self.isFullScreen(host)
                // (Through the copy, out of a private Space: in no Space at all it doesn't read; a normal window is one on
                // a Desktop, read by the window server.)
                return copy && host.privateSpace != nil ? full != true : full == false
            }
        }
        if let own, sys.spaceExists(own) == true, await !destroyOwn(own) { leftSpaces.insert(own) }
        host.fullScreenSpace = nil
        host.member = false
        host.placedPage = nil
        if isShown(host) { shown = nil }
        saveMarker()
    }

    // Out of sight in a private Space (not in Mission Control); a window-mode one's frame given back first (while it's
    // on the current Space).
    private func park(_ host: Host) async {
        if options.processPlacement { _ = await parkProcess(host, emitting: false); return }
        if host.mode == .window { await restoreFrame(host) }
        if host.privateSpace == nil { _ = await parkMember(host, emitting: false) }
        host.phase = .parked
        if isShown(host) { shown = nil }
        saveMarker()
    }

    // ---- closing ----

    // Given back: out of full screen (a member on the current Space by Accessibility, under the freeze: it's seen; a
    // Safari window parked first and out through its copy, unseen), a window-mode one its frame as it was, the windows
    // of the person's apps and window-mode ones back in their Space, then an app Margin started quit (after its frame
    // is back, so it saves that one; its window closed first when that's harmless: `closeFirst`); an app the person
    // opened is never quit. Not waiting for its exit (`.watched`: a row closed; `.atQuit`: Margin quits, every host at
    // once): the app is asked to quit once, so its window is never left in a private Space (no one takes it out if the
    // app doesn't quit) but on its Desktop; at Margin's quit what isn't done is kept for the marker (`leftWindows`).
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
        if options.processPlacement {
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
            if assignments[host.pid]?.hidden == true { _ = await showProcess(host.pid) }
            if host.direct != nil || host.directHome != nil || returnedAtQuit.contains(id) {
                // (Moved out with the others at Margin's quit (`returnGroupAtOnce`): still a member's close, verified alike.)
                let grouped = host.direct != nil || returnedAtQuit.contains(id)
                if grouped, exit == .atQuit, let d = host.direct, await quitFinalGuest(host, d) { return }
                await releaseDirect(host)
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
                    launched[host.pid] = nil
                    saveMarker()
                    Diagnostics.note("host: \(id): returned from the single Space, \(why): its app left running, not asked to quit")
                }
            }
            if host.direct == nil { host.mode = .window }
            // Accessibility can lose the window as soon as it moves to a
            // different desktop. Restore its saved frame while it is here.
            if host.frameChanged && sys.windowOwner(host.window) == host.pid { await restoreFrame(host) }
            await releaseProcessIfLast(host)
        }
        var checkDocuments = (exit == .watched || options.processPlacement) && host.launchedByMargin && !isSafari(host)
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
        closing: while true {
            // (Margin quits meanwhile: a revealed window and its app left alone, never pressed or asked to quit again.)
            if revealedHere, quitting {
                core.closeEnd(run)
                revealedWindows[host.window]?.closing = false
                Diagnostics.note("host: \(id): Margin quits while its revealed window is up: left to the person, its app not asked to quit")
                break closing
            }
            let sharesApp = hosts.values.contains { $0 !== host && $0.pid == host.pid }
            // (Hidden: Margin's window over it, while Margin's Space is the one showing, and either it's in Margin's Space
            // already (shown when its row closed: behind Margin's window, and behind any window that comes in after it, as
            // the next item's does) or nothing shows through Margin's page area now. Not a parked one brought in from its
            // private Space while something is shown: a window moved in from a private Space comes in front of the others
            // there (the real screen's, `moveFronts`), over the one shown, so under the freeze as before.)
            let covered = hidden && !revealedHere && marginSpace > 0 && sys.currentSpace(onDisplayOf: marginSpace) == marginSpace
                && (sys.spaces(window: host.window)?.contains(marginSpace) == true || (shown == nil && visibleHosts.isEmpty))
            // (A row's close: whether its app asks something read at each step, Accessibility's word too: what the observed
            // model can't see, a sheet or an alert as macOS 27 draws it.)
            askingNow = exit == .watched ? await isAsking(host) : asking(host)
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
                if !quiet, !quitting, marginWindow != 0, (sys.frontProcess() ?? sys.frontApp()) == host.pid {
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
                case "pressable":
                    // (Accessibility presses its close button on the current Space, where it reads windows.)
                    current = sys.currentSpace(onDisplayOf: host.originalSpace ?? marginSpace)
                    answer = current.map { sys.spaces(window: host.window)?.contains($0) == true } ?? false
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
                let why = again ? "still open after its press (\(askingNow ? "its app asking: that press's question up" : "a prompt holds it"))" : "its app is asking something as its row closes"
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
                guard !options.processPlacement, let current else { answer = false; continue closing }
                host.away = true
                guard sys.move(window: host.window, to: current), await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: host.window)?.contains(current) == true }) else {
                    Diagnostics.note("host: \(id): its window didn't come to the current Space to be closed: quit with it open")
                    answer = false
                    continue closing
                }
                if let priv = host.privateSpace { retirePrivate(priv); host.privateSpace = nil }
                saveMarker()
                answer = true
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
                // Spaces; one that doesn't quit (unsaved work) is the person's there. (A private Space is destroyed below, or
                // goes with Margin, and its window with it.)
                host.away = true
                await returnHome(host)
                step("home")
            case "outOfSight":
                // An app Margin quits whose window is still in Margin's Space (taken in to be read, its open failed): out of
                // sight in a private Space until its quit is done, never standing on its own over Margin meanwhile (seen
                // 2026-11-15: Dictionary's window over Margin while it quit). One that doesn't quit goes to the Desktop then.
                if await parkMember(host, emitting: false) { Diagnostics.note("host: \(id): its window out of sight before its quit") }
            case "toNormal":
                if options.processPlacement { break }
                // A window a copy made for Margin: a normal window first (a member parked and out of full screen through its
                // copy, then out of its private Space onto the Desktop), then closed by that copy and confirmed (before its
                // Safari is quit, if Margin started it: a window closed isn't one Safari restores). Seen 2026-11-15: asked to
                // close while still parked or full screen, it wasn't. At Margin's quit (`inPlace`) left where it's parked,
                // never on the Desktop first (it may be on screen), under the freeze its run took: its exit from full
                // screen is drawn over the Desktop all the same (core host/close.rs `copy_close_in_place`,
                // `quit_exit_freeze`).
                let inPlace = next["inPlace"] as? Bool == true
                await toNormal(host, inPlace: inPlace)
                step(inPlace ? "normal where it's parked" : "normal")
            case "closeByCopy":
                guard let ext = host.safariWindow else { answer = false; continue closing }
                let closed = await closeAskedSafariWindow(ext, profile: host.profile, pid: host.pid, number: host.window, why: why)
                step(closed ? "closed by its copy" : "not closed by its copy")
                answer = closed
            case "toDesktop":
                if options.processPlacement { await releaseProcessIfLast(host); break }
                guard let desktop = sys.desktop(onDisplayOf: marginSpace) else { continue closing }
                // (From its private Space, landed before that Space is retired, as `unpark` has it: never taken with it.)
                if sys.move(window: host.window, to: desktop), host.privateSpace != nil {
                    _ = await wait(options.parkWait) { self.sys.spaces(window: host.window)?.contains(desktop) == true }
                }
                if next["why"] as? String == "copyNotClosed" {
                    Diagnostics.note("host: \(id): Safari's window wasn't closed by its extension: on the Desktop until its copy closes it") // (closed later)
                } else {
                    Diagnostics.note("host: \(id): Safari's window isn't one a copy made for Margin: left on the Desktop") // (not Margin's to close)
                }
            case "leftParked":
                // Margin's quit, its copy didn't close it: left where it's parked, out of sight, for its Safari's exit (asked
                // by this quit) to take with it; its private Space kept until then, its windows on the Desktop only if that
                // Safari still runs `quitWait` later (`quitAll`'s `parkedToDesktop`; core host/close.rs
                // `copy_window_left_parked`).
                if let priv = host.privateSpace {
                    quitParked.append(QuitParked(pid: host.pid, window: host.window, space: priv))
                    host.privateSpace = nil
                    Diagnostics.note("host: \(id): Safari's window wasn't closed by its extension: left out of sight for its Safari's quit")
                }
            case "releaseOthers":
                // (Its app's leftovers and strips the reconciler parked: on its Desktop before its app is asked to quit, so one
                // that doesn't quit leaves them where the person finds them.)
                await releaseOthers(host.pid)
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
                askQuitWatched(host.pid, bundle: bundle(), id: id)
                step("asked to quit")
            case "terminate":
                answer = quitAsk(host.pid)
            case "quitEnd":
                await quitEnded(next, pid: host.pid, bundle: bundle(), parked: host)
                step("quit")
            case "unfinished":
                // What Margin's quit couldn't finish for this host, for the marker: its frame not given back, its exit from
                // full screen not confirmed, or its window (still open) left in Margin's Space or a private Space. The next
                // launch's recovery finishes it while that app (the person's, or one of Margin's that didn't quit) still runs.
                var w = markerWindow(host)
                w.privateSpace = nil // (destroyed as Margin quits)
                if next["asMember"] as? Bool == true { w.member = true } // (the next launch takes it out of full screen on the current Space)
                leftWindows.append(w)
            case "closed":
                break closing
            default:
                core.closeEnd(run)
                Diagnostics.warn("host: \(id): its close's run answered \(next): left as it is")
                return
            }
        }
        if let priv = host.privateSpace { retirePrivate(priv) }
        if revealedHere { revealedWindows[host.window]?.closing = false }
        // (Hidden first: out of `hosts` already, and a new host of its id since, a reopen's, is never touched.)
        if hosts[id] === host {
            setHost(id, nil)
            core.resetTries(host: id.raw)
        }
        closingHosts[host.handle] = nil
        if !hosts.values.contains(where: { $0.pid == host.pid }) { sys.stopWatchingOpens(pid: host.pid) }
        saveMarker()
        let how = revealedHere ? " (its window revealed, the rest in the background)" : hidden ? " (out of sight from its first step, the rest in the background)" : ""
        Diagnostics.note("host: \(id) closed (\(why)) in \(ms(since: started)) ms\(times.isEmpty ? "" : " (" + times.joined(separator: ", ") + ")")\(how)")
        if !quiet, !hidden, !released { emit(.closed(id)) }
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
    // read); `tile`: its tile in Margin's Space, kept at its rect then (`rect`: a tile added or taken out lays the first
    // two of the layout out again), destroyed once it's gone.
    struct Revealed: Equatable {
        let id: HostID
        let pid: pid_t
        let window: Int
        let bundle: String
        let at: Double
        var closing = true
        var app: HostApp?
        var tile: UInt64?
        var rect: CGRect?
        var backs = 0 // brought in front by a move out and back since it was last seen in front (`keepRevealedInFront`)
    }
    private(set) var revealedWindows: [Int: Revealed] = [:]

    // Its window revealed: into Margin's Space if it's out of it (parked in a private Space), Margin's window told to let
    // it in front, its app made the front one by Accessibility and the window raised (its question with it: a sheet is
    // its window's, an alert its app's front window). True: it came (on screen, its app took the keys). `first`: still a
    // host (asking as its row closed), released only once it came (said closed then, unless `quiet`); else hidden
    // already (pressed and still open), out of the background closes now: no longer in the marker, its app no longer
    // said finishing (a quit not asked yet: its close asks it if its window goes within `close`).
    private func reveal(_ host: Host, first: Bool, quiet: Bool, takeExit: Bool = true) async -> Bool {
        let n = host.window
        guard marginSpace > 0, sys.bounds(window: n) != nil else { return false }
        if sys.spaces(window: n)?.contains(marginSpace) != true {
            guard sys.move(window: n, to: marginSpace), await wait(options.parkWait, every: options.memberEvery, { self.sys.spaces(window: n)?.contains(self.marginSpace) == true }) else {
                Diagnostics.note("host: \(host.id): its window didn't come into Margin's Space to be revealed")
                return false
            }
            if let priv = host.privateSpace { retirePrivate(priv); host.privateSpace = nil }
            host.away = true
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
            revealedWindows[n]?.tile = host.tile
            revealedWindows[n]?.rect = host.tile.flatMap { sys.tileRect($0) }
            host.tile = nil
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
    // in a Space, not tiny: the person's work). Else Margin's again as before (asked at Margin's quit). Without this, an
    // app Margin started (no Dock icon) ran on with no window, unseen, until Margin quit.
    private func finishLeft(_ r: Revealed) {
        let same = r.app.map { a in sys.app(pid: r.pid).map { HostExits.sameLaunch(a.launchedAt, $0.launchedAt) } ?? false } ?? false
        let shares = hosts.values.contains { $0.pid == r.pid } || revealedWindows.values.contains { $0.pid == r.pid && $0.window != r.window }
        let others = (sys.serverWindows(pid: r.pid) ?? []).contains {
            $0.number != r.window && $0.layer == 0 && $0.bounds.width >= 100 && $0.bounds.height >= 100 && !(sys.spaces(window: $0.number) ?? []).isEmpty
        }
        var f: HostClose.Facts = [.anApp]
        if same { f.insert(.launchedByMargin) }
        if shares { f.insert(.sharesApp) }
        guard HostClose.leftGoneQuits(f, othersOpen: others) else { forgetRevealed(r.window, why: "closed"); return }
        forgetRevealed(r.window, why: "closed", finishing: true)
        askQuitWatched(r.pid, bundle: r.bundle, id: r.id)
    }

    // A revealed window forgotten: its tile, a placeholder now, destroyed at the next look at Margin's Space's tiles;
    // Margin's launch of its app, still running as that launch, Margin's again (asked at Margin's quit; `finishing`: asked
    // now by its close, `finishLeft`).
    private func forgetRevealed(_ window: Int, why: String, finishing: Bool = false) {
        guard let r = revealedWindows.removeValue(forKey: window) else { return }
        if let t = r.tile, sys.tiles(of: marginSpace)?.contains(t) == true {
            goneTiles.insert(t)
            lookAtTiles(force: true)
        }
        var back = false
        if let app = r.app, launched[r.pid] == nil, let now = sys.app(pid: r.pid), HostExits.sameLaunch(app.launchedAt, now.launchedAt) {
            launched[r.pid] = app
            back = true
        }
        saveMarker()
        observer.sync(observed())
        let then = finishing ? " (left to the person before: its close finishes, its app asked to quit)" : back ? " (its app Margin's again, asked to quit at Margin's quit)" : ""
        Diagnostics.note("host: \(r.id): its revealed window \(window) \(why): forgotten\(then)")
    }

    // Revealed tiles at the rect each had as it was revealed, sent again with the hosted ones' (only if it isn't that
    // already): a tile added to or taken out of Margin's Space lays the first two of its layout out again, and the
    // person's window would jump to a split's half. Never another size: it's where the person left it.
    private func keepRevealedTiles() {
        for r in revealedWindows.values.sorted(by: { $0.window < $1.window }) {
            guard let t = r.tile, let rect = r.rect, let now = sys.tileRect(t), !HostLayout.near(now, rect, within: 0.5) else { continue }
            _ = sys.setTileRect(t, rect)
        }
    }

    // Every revealed window in Margin's Space below a hosted window in the window server's order (an item shown or
    // fronted after it: its app's activation raised its window): raised again, its app given the keys back, then read
    // again. One list read; nothing while none is revealed or Margin quits, one at a time.
    // Its raise not taken (the real screen, 2026-12-01: a window still a full-screen member in its tile, its sheet up so
    // its exit from full screen refused, raised again ~30 times in 13 s and never over the next item's tile window): out
    // to a private Space and straight back, as `outAndBack` brings a host in front (a window moved into Margin's Space
    // comes in front of the others there), at most `revealedBacks` times until it's seen in front again (never a move
    // at every poll); its tile's rect sent again after (`keepRevealedTiles`).
    private var frontingRevealed = false
    static let revealedBacks = 2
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
            guard behind(r.window, list) else {
                if r.backs > 0 { revealedWindows[r.window]?.backs = 0 }
                continue
            }
            _ = await sys.frontmost(pid: r.pid)
            _ = await sys.activate(pid: r.pid, window: r.window)
            let raised = await wait(options.orderWait, every: options.memberEvery) { !behind(r.window, self.sys.onScreenWindows()?.map(\.number)) }
            guard !raised, !quitting, revealedWindows[r.window] != nil, r.backs < Self.revealedBacks, sys.spaces(window: r.window) == [marginSpace], let priv = sys.createPrivateSpace() else {
                Diagnostics.note("host: \(r.id): its revealed window \(r.window) was behind a hosted window: raised again, its app given the keys\(raised ? "" : " (still behind)")")
                continue
            }
            revealedWindows[r.window]?.backs += 1
            let t0 = sys.now()
            var out = false, back = false
            if sys.move(window: r.window, to: priv) { out = await wait(options.parkWait, every: options.memberEvery) { self.sys.spaces(window: r.window) == [] } }
            if out || sys.spaces(window: r.window) != [marginSpace] {
                if sys.move(window: r.window, to: marginSpace) { back = await wait(options.memberWait, every: options.memberEvery) { self.sys.spaces(window: r.window) == [self.marginSpace] } }
            }
            retirePrivate(priv)
            keepRevealedTiles()
            _ = await sys.frontmost(pid: r.pid)
            _ = await sys.activate(pid: r.pid, window: r.window)
            let now = await wait(options.orderWait, every: options.memberEvery) { !behind(r.window, self.sys.onScreenWindows()?.map(\.number)) }
            Diagnostics.note("host: \(r.id): its revealed window \(r.window) was behind a hosted window and its raise didn't take: out to a private Space and back into Margin's (\(out ? "out" : "not out"), \(back ? "back" : "not back")) in \(ms(since: t0)) ms, its app given the keys: \(now ? "in front now" : "still behind")")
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
        if host.member { f.insert(.member) }
        if viaCopy(host) { f.insert(.viaCopy) }
        if host.fullScreenSpace != nil { f.insert(.ownSpace) }
        if host.personApp { f.insert(.person) }
        if host.privateSpace != nil { f.insert(.privateSpace) }
        if host.madeByMargin { f.insert(.madeByMargin) }
        if isSafari(host) { f.insert(.safari) }
        if host.axRefused { f.insert(.axRefused) }
        if host.exitUnconfirmed { f.insert(.exitUnconfirmed) }
        if isSafari(host), !quitting, safariOthersOpen(host) { f.insert(.othersOpen) } // (Margin's quit quits the Safari it started, as before)
        return f
    }

    private func separateDocument(_ host: Host, windows: [ServerWindow]? = nil) -> ServerWindow? {
        let model = observer.model.apps[host.pid]
        let parked = parkedOthers[host.pid]?.windows ?? []
        return (windows ?? sys.serverWindows(pid: host.pid))?.first { w in
            guard w.number != host.window, w.pid == host.pid, w.layer == 0, w.alpha > 0,
                  w.bounds.width >= 100, w.bounds.height >= 100, !parked.contains(w.number),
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
    private func safariOthersOpen(_ host: Host) -> Bool {
        let hosted = Set(hosts.values.map(\.window)).union([host.window])
        let parked = parkedOthers[host.pid]?.windows ?? []
        // (Made before the first window Margin hosted in it: restored as it started, Margin's to close. The Mac's window
        // numbers rise as windows are made.)
        let restoredBelow = safariFirstHosted[host.pid] ?? host.window
        return (sys.serverWindows(pid: host.pid) ?? []).contains {
            $0.pid == host.pid && !hosted.contains($0.number) && !parked.contains($0.number) && $0.number > restoredBelow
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

    // Whether its app shows something over its window now (a sheet hanging from it, an alert of its own): `isAsking`,
    // or the window server's word alone (a hidden close's app isn't followed any more): an on-screen window of its
    // app's, not its own, no bigger than it and over it.
    private func promptUp(_ host: Host) async -> Bool {
        if await isAsking(host) { return true }
        guard let f = sys.bounds(window: host.window), let list = sys.serverWindows(pid: host.pid) else { return false }
        return list.contains { $0.number != host.window && $0.layer >= 0 && $0.onScreen && $0.bounds.width <= f.width && $0.bounds.height <= f.height && $0.bounds.intersects(f) }
    }

    // A Safari window Margin made, back to a normal window before its copy closes it: a member parked first (its exit
    // isn't seen) and taken out of full screen by its copy there, then out of its private Space onto its display's
    // Desktop; one still in full screen elsewhere out of it there, waited for until the window server has it on a Desktop.
    // `inPlace` (Margin's quit): left in its private Space, out of full screen there through its copy, never on the
    // Desktop first.
    private func toNormal(_ host: Host, inPlace: Bool = false) async {
        if host.member {
            if host.phase == .shown { _ = await parkMember(host, emitting: false) }
            _ = await leaveMember(host)
        }
        if host.privateSpace != nil, !inPlace { _ = await unpark(host) }
        // (Through the copy: only one really full screen, `copyFullScreen`.)
        let copy = viaCopy(host)
        guard (copy ? await copyFullScreen(host) : await isFullScreen(host)) == true else { return }
        _ = await setFullScreen(host, false)
        _ = await wait(options.exitWait) { (copy ? await self.copyFullScreen(host) : await self.isFullScreen(host)) == false }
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
    // A waited quit's end (`quitEnd`): gone, forgotten; not quit, said, its window on the Desktop when the core says so
    // (it was in a private Space), its host failed `quit`; "notListed": forgotten already, nothing asked.
    private func quitEnded(_ end: [String: Any], pid: pid_t, bundle: String, parked: Host?) async {
        switch end["end"] as? String {
        case "gone":
            launched[pid] = nil
            leftSafariWindows.removeAll { $0.pid == pid } // its windows went with it
        case "notQuit":
            if end["toDesktop"] as? Bool == true, let parked, let desktop = sys.desktop(onDisplayOf: marginSpace) { _ = sys.move(window: parked.window, to: desktop) }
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
    private func closeLeftSafariWindows() async {
        for entry in leftSafariWindows {
            guard let now = sys.app(pid: entry.pid), now.bundleId == options.safariBundle, HostExits.sameLaunch(entry.appLaunchedAt, now.launchedAt),
                  entry.number.map({ sys.bounds(window: $0) != nil }) ?? true else {
                leftSafariWindows.removeAll { $0 == entry } // gone (with its Safari, or closed by the person)
                continue
            }
            // (A normal window first: Safari doesn't close one in full screen, seen 2026-11-15; a no-op for one that's normal.)
            if let ask = safariFullScreen { _ = await ask(entry.profile, entry.safariWindow, false) }
            guard let closer = closeSafariWindow, await closer(entry.profile, entry.safariWindow) else { continue }
            do { // (the copy's word is the confirmation: closeAskedSafariWindow)
                leftSafariWindows.removeAll { $0 == entry }
                Diagnostics.note("host: a Safari window Margin asked for (the copy's \(entry.safariWindow)) closed later by its copy")
            }
        }
        saveMarker()
    }

    // ---- what the system says ----

    // An app heard as quit (NSWorkspace's termination notice, or its NSRunningApplication gone at a poll): quit only once
    // its process is gone by a second, independent read (`processRuns`: kill(pid, 0)). 2026-11-17, Maps (UIKit's), parked
    // with no window in any user Space, attempted termination and went on running; Margin took it for quit by the person,
    // forgot it had started it, and at its next open hosted the same process as "an app the person opened". Its process
    // still running: nothing changes (still hosted, still Margin's), said once. (The core's, host/gone.rs.)
    private func appQuit(_ pid: pid_t) {
        let runs = sys.processRuns(pid: pid)
        if !runs { versions[pid] = nil; safariFirstHosted[pid] = nil } // (its version read again for whatever runs as that pid next)
        let ids = hosts.values.filter { $0.pid == pid }.map(\.id.description).sorted()
        let said = core.saidQuit(pid: pid, runs: runs, ours: !ids.isEmpty || launched[pid] != nil, busy: busy)
        if said.kept {
            if said.say {
                Diagnostics.note("host: \(ids.isEmpty ? "pid \(pid)" : ids.joined(separator: ", ")): its app was said to have quit, its process \(pid) still runs: kept\(launched[pid] != nil ? ", still Margin's" : "")")
            }
            return
        }
        exited(pid)
        if actives.kept[pid] != nil || actives.touched[pid] != nil { actives.gone(pid); onKeptActive?(Set(actives.kept.keys)) }
        let gone = hosts.values.filter { $0.pid == pid }
        // (A host whose close goes on in the background: its own run finishes it; its tile, a placeholder now, goes at
        // the next look.)
        var closingTile = false
        for c in closingHosts.values where c.pid == pid { if let tile = c.tile { goneTiles.insert(tile); c.tile = nil; closingTile = true } }
        // (A window a close revealed goes with its app.)
        for r in revealedWindows.values where r.pid == pid { forgetRevealed(r.window, why: "its app quit") }
        let wasLaunched = launched.removeValue(forKey: pid) != nil
        guard !gone.isEmpty || wasLaunched else {
            if closingTile { saveMarker(); lookAtTiles(force: true) }
            return
        }
        if let e = parkedOthers.removeValue(forKey: pid) { retirePrivate(e.space) }
        for host in gone {
            if !said.forget { continue } // the operation running decides (it quit it, or its waits fail)
            if let tile = host.tile { goneTiles.insert(tile) } // (its tile, a placeholder now: destroyed at the next look)
            if let priv = host.privateSpace { retirePrivate(priv) }
            if let own = host.fullScreenSpace, sys.spaceExists(own) == true { leftSpaces.insert(own) }
            forgetMember(host, why: "its app quit")
            setHost(host.id, nil)
            core.resetTries(host: host.id.raw)
            if shown == host.id { shown = nil }
            sys.stopWatchingOpens(pid: pid)
            Diagnostics.note("host: \(host.id) quit, not by Margin")
            emit(.quitByUser(host.id))
        }
        saveMarker()
        if closingTile || gone.contains(where: { $0.tile != nil }) { lookAtTiles(force: true) } // (its tile out of Margin's Space, or a placeholder: every rect again now)
        checkOrphans("after an app quit")
    }

    private func windowGone(_ host: Host) {
        // The assignment also applies to a future window opened from the Dock.
        // Drop it as soon as there are no remaining hosts of this launch.
        if options.processPlacement, assignments[host.pid] != nil {
            let pid = host.pid
            Task { await serial {
                guard !self.hosts.values.contains(where: { $0.pid == pid }) else { return }
                await self.releaseProcess(pid, window: nil)
                self.saveMarker()
            } }
        }
        if let tile = host.tile { goneTiles.insert(tile); host.tile = nil; lookAtTiles(force: true) } // (its placeholder: destroyed now)
        if let priv = host.privateSpace { retirePrivate(priv) }
        if let own = host.fullScreenSpace, sys.spaceExists(own) == true { leftSpaces.insert(own) }
        forgetMember(host, why: "its window closed")
        setHost(host.id, nil)
        core.resetTries(host: host.id.raw)
        if shown == host.id { shown = nil }
        saveMarker()
        Diagnostics.note("host: \(host.id): its window closed (its app still runs)")
        emit(.windowClosed(host.id))
        checkOrphans("after a window closed")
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
                    if let n = self.core.outsideWindow(others, margin: [self.marginSpace] + Array(self.ownSpaces)) {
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

    private func checkOrphans(_ when: String) {
        guard !options.processPlacement else { return }
        guard let list = sys.ownerlessFullScreenSpaces(), !list.isEmpty else { return }
        Diagnostics.warn("host: \(list.count) ownerless full-screen Space\(list.count == 1 ? "" : "s") \(when): \(list.map(String.init).joined(separator: ", "))")
        emit(.orphans(list))
    }

    // ---- dead tiles and Spaces ----

    // A window someone still owns: listed, its owner a running app (a closed window's placeholder is the window
    // server's own, and no running app's).
    private func liveWindow(_ window: Int?) -> Bool {
        guard let window, let owner = sys.windowOwner(window) else { return false }
        return sys.app(pid: owner) != nil
    }

    // The tiles of `space` holding no live window (none, or a closed one's placeholder), but `keeping`, destroyed through
    // the bridge. True: none of them left (or none there).
    @discardableResult private func dropDeadTiles(in space: UInt64, keeping: Set<UInt64>) async -> Bool {
        guard !options.processPlacement else { return false }
        guard space > 0, let list = sys.tiles(of: space) else { return true }
        let dead = list.filter { !keeping.contains($0) && !liveWindow(sys.tileWindow($0)) }
        guard !dead.isEmpty else { return true }
        for t in dead { _ = sys.destroyTile(t) }
        let gone = await wait(options.destroyWait, every: options.tileEvery) { !(self.sys.tiles(of: space) ?? []).contains(where: { dead.contains($0) }) }
        Diagnostics.note("host: \(dead.count) tile\(dead.count == 1 ? "" : "s") with no live window in Space \(space) (\(dead.map(String.init).joined(separator: ", "))) \(gone ? "destroyed" : "NOT all destroyed")")
        return gone
    }

    // Full-screen Spaces nobody owns any more whose tiles hold no live window (a Margin Space a quit or a crash left
    // listed: the real Mac, 2026-11-28, four "Fullscreen" in Mission Control, each with closed Safari windows'
    // placeholders and nothing else), never Margin's own or a host's: their tiles destroyed, then each Space.
    private var heldLeftovers: [UInt64] = []
    private func destroyDeadSpaces(_ when: String) async {
        guard let unowned = sys.unownedFullScreenSpaces(), !unowned.isEmpty else { return }
        // On 27.3 WindowManager rejects another process's bridged destroy and the window server ignores a direct one:
        // the leftovers are handed to the helper (SpaceSweep.swift), which takes each over and exits. Never one shown on
        // its display (the Desktop isn't switched to), never Margin's own or a host's, never one with a live window.
        if options.processPlacement {
            let ours = Set([marginSpace] + hosts.values.compactMap(\.fullScreenSpace) + Array(ownSpaces))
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
            return
        }
        let ours = Set([marginSpace] + hosts.values.compactMap(\.fullScreenSpace) + Array(ownSpaces))
        var destroyed: [UInt64] = [], kept: [UInt64] = []
        for space in unowned.sorted() where !ours.contains(space) {
            let tiles = sys.tiles(of: space) ?? []
            if tiles.contains(where: { liveWindow(sys.tileWindow($0)) }) { kept.append(space); continue }
            await dropDeadTiles(in: space, keeping: [])
            if let desktop = sys.desktop(onDisplayOf: space), sys.currentSpace(onDisplayOf: space) == space { _ = sys.setCurrentSpace(desktop) }
            if sys.destroyFullScreenSpace(space), await wait(options.destroyWait, { self.sys.spaceExists(space) == false }) { destroyed.append(space) } else { kept.append(space) }
        }
        if !destroyed.isEmpty || !kept.isEmpty {
            Diagnostics.note("host: unowned full-screen Spaces \(when): \(destroyed.count) with no live window destroyed (\(destroyed.map(String.init).joined(separator: ", ")))\(kept.isEmpty ? "" : "; kept \(kept.map(String.init).joined(separator: ", ")) (a live window in it, or the destroy didn't take)")")
        }
    }

    // ---- Mission Control ----

    // Outside a first open or a placing again, Mission Control lists Margin's Space only: a hosted window's own
    // full-screen Space still listed after an operation is said (a destroy that didn't take is tried again: leftSpaces).
    private func checkListed(_ when: String) {
        guard !options.processPlacement else { return }
        guard let listed = sys.listedFullScreenSpaces() else { return }
        for s in ownSpaces where !listed.contains(s) { ownSpaces.remove(s) }
        let still = listed.filter { ownSpaces.contains($0) && $0 != marginSpace }.sorted()
        guard !still.isEmpty else { return }
        Diagnostics.warn("host: Mission Control still lists \(still.count) Space\(still.count == 1 ? "" : "s") of a hosted window's \(when): \(still.map(String.init).joined(separator: ", "))")
        emit(.listed(still))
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
        if let pid { lookBroughtForward(pid, "its app made the front one", activation: true) }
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
        var m = HostMarker(pid: ownPid, marginSpace: hosts.isEmpty && closingHosts.isEmpty && leftWindows.isEmpty && goneTiles.isEmpty && anchorTiles.isEmpty ? nil : marginSpace)
        if !assignments.isEmpty { m.assignments = assignments.values.sorted { $0.pid < $1.pid } }
        m.apps = launched.values.sorted { $0.pid < $1.pid }.map {
            HostMarker.App(pid: $0.pid, bundleId: $0.bundleId, launchedAt: $0.launchedAt, quitAsked: quitting && quitAsked.contains($0.pid) ? true : nil)
        } + core.exitsAll().map { HostMarker.App(pid: $0.app.pid, bundleId: $0.app.bundleId, launchedAt: $0.app.launchedAt, quitAsked: true) }
        // (A host whose close goes on in the background too: given back by the next launch's recovery after a crash.)
        m.windows = (Array(hosts.values) + closingHosts.values).sorted { $0.window < $1.window }.map(markerWindow) + leftWindows
        m.leftSpaces = leftSpaces.sorted()
        m.leftSafariWindows = leftSafariWindows.isEmpty ? nil : leftSafariWindows
        // (Live resize: Margin's own tile, and tiles of hosts that went still to destroy: the next launch's after a crash.)
        if !hosts.isEmpty || !closingHosts.isEmpty || !goneTiles.isEmpty { m.marginTile = marginTile; m.goneTiles = goneTiles.isEmpty ? nil : goneTiles.sorted() }
        // (The anchors: a killed Margin's stay in its Space and keep it listed; its next launch destroys them.)
        if !anchorTiles.isEmpty { m.anchors = anchorTiles; m.marginTile = marginTile }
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
        var w = HostMarker.Window(number: h.window, pid: h.pid, ownSafariWindow: h.madeByMargin, privateSpace: h.privateSpace, fullScreenSpace: h.fullScreenSpace,
                                  safariWindow: h.safariWindow, profile: h.profile, appLaunchedAt: h.safariWindow == nil ? nil : sys.app(pid: h.pid)?.launchedAt)
        if h.mode == .window || h.personApp || h.directHome != nil || h.frameChanged {
            w.mode = h.mode
            w.bundleId = h.bundleId
            w.personApp = h.personApp
            w.appLaunchedAt = h.appLaunchedAt
            w.frame = h.original
            w.frameChanged = h.frameChanged
            w.resizable = h.resizable
        }
        if h.mode == .window || h.personApp || h.member || h.directHome != nil || h.frameChanged { w.originalSpace = h.originalSpace }
        if h.member { w.member = true }
        w.tile = h.tile
        return w
    }

    private func recoverNow() async {
        guard let markerURL, let m = HostMarker.read(markerURL) else { return }
        let started = sys.now()
        // (The marker's tiles: each hosted window's, those of hosts that went, the anchors, Margin's own.)
        let tileIds = Set(m.windows.compactMap(\.tile) + (m.goneTiles ?? []) + (m.anchors ?? []) + [m.marginTile].compactMap { $0 })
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
            "leftSpaces": m.leftSpaces.count, "tiles": tileIds.count,
        ]
        guard let plan = core.recoveryPlan(facts) else { Diagnostics.warn("host: recovery: the crash marker's facts were refused (kept for the next launch)"); return }
        if plan.anotherMargins { return } // another Margin's, running
        var alive = plan.alive
        for entry in m.assignments ?? [] where options.processPlacement {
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
        // The Space showing on that window's display (Accessibility acts only there).
        func current(_ w: HostMarker.Window) -> UInt64? {
            for s in [m.marginSpace, w.originalSpace, w.fullScreenSpace].compactMap({ $0 }) {
                if let c = sys.currentSpace(onDisplayOf: s) { return c }
            }
            return nil
        }
        var outOfFullScreen = 0, givenBack = 0
        for (w, act) in zip(m.windows, plan.windows) {
            if act.outOfFullScreen {
                // A member (or a window mid-way in its own Space): on the current Space first, where Accessibility acts.
                if let cur = current(w), sys.spaces(window: w.number)?.contains(cur) != true, w.member == true || w.privateSpace != nil || sys.spaces(window: w.number) == [] {
                    if sys.move(window: w.number, to: cur) { _ = await wait(options.parkWait) { self.sys.spaces(window: w.number)?.contains(cur) == true } }
                }
                if await sys.isFullScreen(pid: w.pid, window: w.number) == true {
                    _ = await sys.setFullScreen(pid: w.pid, window: w.number, false)
                    if await wait(options.exitWait, { await self.sys.isFullScreen(pid: w.pid, window: w.number) == false }) { outOfFullScreen += 1 }
                }
            }
            // A window-mode window, or the person's own: back in its Space, its frame as it was (before its app is quit
            // below, if Margin started it, so the app saves that frame).
            if act.giveBack, await giveBack(w, restoreFrame: act.restoreFrame, marginSpace: m.marginSpace) { givenBack += 1 }
            if act.toDesktop, w.privateSpace != nil || sys.spaces(window: w.number) == [],
               let space = m.marginSpace ?? w.fullScreenSpace ?? m.leftSpaces.first, let desktop = sys.desktop(onDisplayOf: space) {
                _ = sys.move(window: w.number, to: desktop) // in no Space: on the Desktop until its copy closes it (normal first)
            }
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
        for w in m.windows { if let p = w.privateSpace { _ = sys.destroyPrivateSpace(p) } }
        // Live resize: hosted tiles left in Margin's old Space destroyed (a placeholder of an app that went with Margin, a
        // tile its window left), never one a window of the marker's is still in (its exit not confirmed: the person's to
        // see), so that Space is empty and goes below. Margin's own tile went with its process.
        // (Margin's own tile too: a killed Margin's stays in its old Space with no window, which keeps that Space from being
        // empty and ownerless: the real Mac, 2026-11-18 01:15, its old Space left listed.)
        var tilesDestroyed = 0
        if let old = m.marginSpace, !tileIds.isEmpty, sys.spaceType(old) == ManagedSpace.fullScreenType, sys.spaceExists(old) == true {
            let stillIn = Set(m.windows.filter { sys.bounds(window: $0.number) != nil && sys.spaces(window: $0.number)?.contains(old) == true }.map(\.number))
            let left = (sys.tiles(of: old) ?? []).filter { t in tileIds.contains(t) && !(sys.tileWindow(t).map { stillIn.contains($0) } ?? false) }
            for t in left where sys.destroyTile(t) { tilesDestroyed += 1 }
            if !left.isEmpty { _ = await wait(options.destroyWait) { !(self.sys.tiles(of: old) ?? []).contains(where: { left.contains($0) }) } }
        }
        // The hosted windows' own Spaces left, and Margin's old Space if nothing owns it any more.
        let ownerless = Set(sys.ownerlessFullScreenSpaces() ?? [])
        var destroyed = 0
        for space in Set(m.leftSpaces + m.windows.compactMap(\.fullScreenSpace) + [m.marginSpace].compactMap { $0 }).sorted()
        where sys.spaceType(space) == ManagedSpace.fullScreenType && (ownerless.contains(space) || (space != m.marginSpace && sys.spaceExists(space) == true && !m.windows.contains { sys.spaces(window: $0.number)?.contains(space) == true })) {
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
            checkOrphans("after recovery")
            return
        }
        Diagnostics.note("host: a marker from a Margin that didn't quit cleanly: \(m.apps.count) app\(m.apps.count == 1 ? "" : "s") (\(alive.count) still running, \(quit) quit), "
                         + (m.keptActive.map { "\($0.count) kept active (\(letGo) let go), " } ?? "")
                         + "\(m.windows.count) window\(m.windows.count == 1 ? "" : "s") (\(outOfFullScreen) out of full screen, \(givenBack) given back where they were), \(destroyed) Space\(destroyed == 1 ? "" : "s") destroyed, "
                         + (tileIds.isEmpty ? "" : "\(tilesDestroyed) of \(tileIds.count) hosted tile\(tileIds.count == 1 ? "" : "s") destroyed, ")
                         + "\(leftSafariWindows.count) Safari window\(leftSafariWindows.count == 1 ? "" : "s") Margin asked for still to close, in \(ms(since: started)) ms")
        checkOrphans("after recovery")
    }

    // A crashed run's window-mode window (or the person's own) back in its Space and at its recorded frame. Accessibility
    // sees only the current Space's windows: when its Space isn't current and the current one is a Desktop, it's set
    // there and then put back. True: in its Space, at its frame (or its frame never changed).
    private func giveBack(_ w: HostMarker.Window, restoreFrame: Bool, marginSpace: UInt64?) async -> Bool {
        let display = w.originalSpace ?? marginSpace ?? w.fullScreenSpace
        guard let dest = home(w.originalSpace, display: display) else { return false }
        if sys.spaces(window: w.number) != [dest], sys.move(window: w.number, to: dest) {
            _ = await wait(options.parkWait) { self.sys.spaces(window: w.number)?.contains(dest) == true }
        }
        guard restoreFrame, let original = w.frame else { return true }
        func there() -> Bool { sys.bounds(window: w.number).map { HostLayout.near($0, original, within: options.tolerance) } ?? false }
        if there() { return true }
        let resizable = w.resizable ?? true
        if await sys.setFrame(pid: w.pid, window: w.number, original, size: resizable), await wait(options.windowPlaceWait, { there() }) { return true }
        guard let current = sys.currentSpace(onDisplayOf: dest), current != dest, sys.spaceType(current) == ManagedSpace.desktopType, sys.move(window: w.number, to: current) else {
            Diagnostics.warn("host: recovery: a window-mode window's frame wasn't given back (Accessibility doesn't see it)")
            return false
        }
        _ = await wait(options.parkWait) { self.sys.spaces(window: w.number)?.contains(current) == true }
        _ = await sys.setFrame(pid: w.pid, window: w.number, original, size: resizable)
        let ok = await wait(options.windowPlaceWait) { there() }
        _ = sys.move(window: w.number, to: dest)
        return ok
    }

    // ---- helpers ----

    private func r(_ c: CGRect) -> String { "\(Int(c.minX)),\(Int(c.minY)) \(Int(c.width))×\(Int(c.height))" }

    private func isSafari(_ host: Host) -> Bool {
        if case .safariWindow = host.target { return true }
        return false
    }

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
        core.pollPending(busy: busy || liveOn || reconcileQueued || preparing || quitting,
                         finishing: core.exitsCount() > 0 || !woken.isEmpty || !leftSafariWindows.isEmpty || !leftSpaces.isEmpty || !goneTiles.isEmpty || !retired.isEmpty,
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
    // As `wait`, its end read again at each look (a wait that goes on while what it waits for is still on its way).
    private func waitUntil(_ until: () -> Double, every: Double? = nil, _ done: () async -> Bool) async -> Bool {
        while true {
            if await done() { return true }
            if sys.now() >= until() { return false }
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

// (Once a wait is over: `capped`'s first answer taken, any later one dropped.)
final class HostOnce { var done = false }
