# The hosting engine keeps one route: process placement and the single full-screen Space (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-18-hosting-needs-macos-27.md`, which hosts apps on macOS 27 and later only, always by
process placement. Everything that ran only when `HostEngine.Options.processPlacement` was off (the route Margin used
before 27.3) could no longer run, so it's gone, with what existed only for it. On macOS 27 Margin does what it did.

## What went

- **The engine's old route:**
  - the early full-screen path, its freeze and its waits;
  - a window moved into Margin's Space as a member by the bridge, then its own Space destroyed;
  - a private Space for each parked window;
  - the tiles' live resize (a hosted window's tile moved into Margin's Space, its rect set on each change);
  - the anchors;
  - Safari prepared out of sight at launch;
  - the launch-argument check that took a Safari started by an earlier Margin for Margin's;
  - Safari's page-layout asks from the narrowed page;
  - the startup hiding.
- **Options removed:** `processPlacement`, `tiles`, `anchors`, the early path's five waits, `fullScreenAskAgain`,
  `copyFullScreenMax`, `fullScreenSettle`, `placeWait`, `privateRetire`, `destroyAfterMove`, `memberSettle`,
  `memberReadds`, `desktopLookWait`, `enhancedLookWait`, `tileLimitWait`, `tileSettleWatch`, `relayCap`,
  `safariScalingOffSince`, `unhideSettle`, `unhideSettleWait`.
- **The engine's members that only that route reached:** among others `Early`, `chooseAgain`, `undoJump`,
  `askAgainProperly`, `outAndBack`, `prepare`, `preparesOutOfSight` and the `preparing` state, `hasHostingArguments`,
  `HostOnce`, `HostPageLayout`, and the `.orphans` and `.listed` events.
  - `HostEngine.swift` went from 12,331 lines to 8,885.
- **`HostSystem`:**
  - `launchArguments`, `arguments(procargs:)`;
  - `createPrivateSpace`, `move(window:to:)`, `destroyPrivateSpace`;
  - `tilesAvailable`, `tileRect`, `setMaxTiles`, `setTileRect`, `moveTile`, `destroyTile`;
  - `anchorsAvailable`, `createTile`, `setLiveResizing`;
  - `usesProcessPlacement`.
- **`HostCore`:** `copyAsksFromDesktop`, `explainRelayout`, `guardHeldUntil`, `learnFromLeaving`, `noteSized`,
  `tileRect`.
- **`HostMarker.Window`:** `privateSpace`, `fullScreenSpace`, `member`, `tile`.
  - **`HostMarker`:** `leftSpaces`, `marginTile`, `goneTiles`, `anchors`.
  - An older marker still reads: unknown keys are ignored.
- **Plumbing:**
  - the session's `preparesOutOfSight`, `prepare`, `stopHidingStartup` and `wokenParked`, and its `prepare` and
    `start` operations (the core asks neither once `preparesOutOfSight` answers 0);
  - `MarginWindowController`'s narrowed hook.
- **Private calls** (`docs/PRIVATE-APIS.md`):
  - `PrivateCalls`' park part: `SLSSpaceCreate`, `SLSSpaceDestroy`, the bridged add-and-remove operation and its
    perform, with the class and selector checks;
  - `HostCalls`' tile writes: the bridged tile move and set-values operations, and the anchors' create-tile
    operation.
  - The tiles part now only reads.
  - `WindowManagement.framework` is opened by the host's check instead (still needed for the bridged destroy). The
    host is off without it, as before.

## What stays

- **Process placement:** window mode, `parkProcess`, the assignments, `.ordinary`.
- **The single-Space group:**
  - `FullScreenGroup`, `GroupCalls`, `DockTiles`;
  - admission, leave, return and switching;
  - placeholder tiles and the leftover Spaces' sweep (`SpaceSweep`);
  - the Accessibility full-screen ask as its fallback.
- **Also unchanged:**
  - Safari hosting, panes and splits, panes active, the press tap, the cover and the freeze;
  - the reconciler and the core (Rust untouched).
- **One version gate:**
  - `HostDestination.requiresProcessPlacement` is renamed `hostsApps(_:)`, with `hostsAppsHere` for this Mac.
  - `ShellHost.startHost` gates on it.
  - `GroupCalls.requested` and the window code read `hostsAppsHere`.
- **`MarginTiles` NO** still turns the direct tiles off.

## Tests

The stand-in plays macOS 27: no private Space, no bridged move (after the removal it has neither call). Every
world is a process-placement world. Each old-route block was ported to a process-placement or grouped world with what the route
really does, or deleted when it only tested the old route's mechanics. Each suite's count of checks run:

| Suites | Before | After | Deleted groups (why) |
| --- | --- | --- | --- |
| host-tests, from the cover wait on (first open, keys, failures, closing, Safari, crash) | 292 | 166 | early full screen, old-Space destroys, close-button presses, left-Space recovery, the person's own Safari hosted, Safari's sidebar and copy-entry blocks, "never left in no Space": none happens on 27 |
| host-tests: window mode, refused full screen, the 14:05 session | 276 `check(` calls | 199 | the person's FaceTime and Phone, minimized-only, asked-first, enhanced interface, late Space, own-Space refusals, strip back-outs, startup hiding: old-route mechanics; four more were already covered elsewhere |
| sessions (hosted, front, prepared browser, peek, multi-host session, close-next, launch-split, split-first-open, session rules) | 469 | 451 | `liveSidebarResizeTests` (the tiles' live resize); Safari prepared out of sight; the "fails twice" launcher block (needs a failed full-screen entry) |
| splits and panes (split, pane fronting, split real use, chrome, screen card, pane click, panes active) | 336 | 310 | born-in-full-screen and early-path, out-and-back, toolbar rest; minimums learnt from tiles; chrome H3 (centring needs a tile) |
| engine (behaviours, closed while placed, loop guard, screen engine, Safari members, model, multi-host, live resize) | 489 | 310 | every tiles and anchors block, the Weather tile loop, a member leaving full screen, re-placing into full screen, the members' Safari window, cut panes (a window-mode pane isn't cut) |
| private calls and host calls | (in the totals) | (in the totals) | the park part's functions, class and selectors; the tile and anchor classes and selectors; the launch arguments |

- **Ported, with the route's real behaviour:**
  - A row closed while its app shows a sheet: its window is given back on its Desktop and its app is asked to quit once,
    never pressed or revealed.
  - A dashboard's successor, which isn't Margin's launch, is declined and left alone.
- **Added:** the host check with no `WindowManagement.framework`.
- **Whole quick tier:** 3,584 checks before, 3,154 after the port (`243ce754`), 3,129 after the removal.

## Seen while porting, not changed (the route's behaviour on 27 already)

- **Closing:**
  - A row closed while its app asks something isn't revealed. The close lets the launch go first, so its app is asked
    to quit with the question up. The rule of 2026-12-01 wants it revealed.
  - Close-first never presses the close button.
  - A failed placement of a Safari Margin started leaves that Safari running.
- **Windows not taken or not placed:**
  - A dashboard's successor window isn't placed.
  - Leftovers, twins and strips aren't parked; a lingering strip trips the loop guard.
  - A group member whose app replaces its window is lost to window mode.
  - Five behaviour scenarios are marked unreachable on this route: `restore-normal`, `replacesWindow-twin`, `strip`,
    `replacesWindow-every`, `replacesWindow-startup`.
- **Panes, cards and sizes:**
  - A window-mode pane is never cut.
  - Window-mode hosts never learn their minimum.
  - Cards and panes are still asked in full screen first (about 400 ms).
  - A window that nothing can raise stays behind main.
  - Sheet centring needs a tile.
- **Asks:** a Reminders-like app that takes the full-screen ask only on a Desktop falls to window mode.

## Kept because unsure

- **The Rust side:** the narrowed-page FFI, the core's private-Space facts, the `toDesktop`, `leftParked` and
  `releaseOthers` close steps (answered as no-ops), and the core's `prepare` and `start` ops.
- **Values and fields:**
  - The `HostStep` cases (wire values).
  - `HostModelWindow.privateSpace` and the observer's `parked`.
  - Four options unused already before this change.
- **Test stand-in state:** the fake's `priv` field and its `anchorsOn` flag, which its single-Space group still
  uses.
- **Untouched:** `CoverSpace`'s own private Space (the cover).
- **Docs and comments:**
  - `docs/HOSTING-CORE.md`'s "Live resize" and "Anchors" sections are kept as history, marked removed.
  - Some engine comments still name members.
