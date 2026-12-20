# A split's panes are full-screen tiles in Margin, any number, side by side, stacked or a grid (`feat/arcadia-library`, 2026-12-19)

Builds `decisions/2026-12-19-split-panes-as-tiles.md` into Margin. Tirth: "it should be fullscreen window like we had in
27.2 and show no toolbar and show up from top to bottom … and should allow more than 2 splits like that and should be
smooth and consistant and can be resized". On macOS 27.3 a split's panes other than main were window-mode windows
(`decisions/2026-12-18-route27-panes.md`), each with Safari's toolbar inside it, covered by Margin's bar.

## What's built

- **Each pane a tile** (`HostEngine.paneTile`, `Options.paneTiles`). Margin's single full-screen group takes a split's
  panes in as tiles, main included. Each is placed by the lab's recipe: moved to index 1, its gap and reservations
  written in a safe order (core `host/layout.rs` `group_pane`, `group_reservation_first`), then the divider. The base's
  width never changes. The page is full height with no toolbar inside it. Safari's full-screen toolbar rests above each
  window: off the top of the screen for the top row, and for a stacked pane in the gap above it, under Margin's title
  strip there, as on 27.2.
- **A pane Safari opens in a full-screen Space of its own** is taken in from there. Safari does this for every new
  window while its main window is a member. Its entry into that Space must be finished first (`paneSettled`:
  Accessibility reads it in full screen). Before that, the companion's join into the Space is refused ("no companion
  window"), which left one pane in two in window mode on the real Mac. A stopped admission is tried once more 0.3 s on
  (`againForPane`). One still not taken in falls back to window mode (`paneOut`), never a failed pane.
- **A layout's re-placement under one freeze, larger tiles first** (`placeTogether`). The drag's end now does the same
  (`pageRectChanged`). A tile moved next to Margin's takes the rect of the one before it for a moment. Unfrozen, a pane
  was blank for about 50 ms at the end of 2 of 6 column drags.
- **A live drag frozen per tick** (`pumpLive`). Each tick's tiles are sent under one freeze, unchanged panes skipped
  (`FullScreenGroup.fit` with a split). The reveal comes once every tile reads at its rect, read again one window-server
  frame later (`liveLandSettle`), `liveLandWait` (0.15 s) at most. The live-resize log line counts frozen ticks, strays
  after landing and reveals off their rect.
- **Margin's quit with the copies unlinked** (an install's reload) doesn't wait 3 s per exit that wasn't taken
  (`finishGroupReturn`), so its Safari is asked to quit sooner.

## Measured on the real Mac (macOS 27.3, 26C62, 1710×1107 pt), Safari, three panes

- **Opening**: the three-pane grid opened with every pane a tile in each of the last three launches, 5.5–6.3 s from
  Margin's start including Safari's own. Before `paneSettled`, the launch just before them and earlier runs left a pane
  in window mode.
- **Column divider** (two tiles a tick): about 14 updates a second. Landing median 50 ms, p95 70–80 ms.
- **Row divider** (three tiles): about 10 a second, median ~90 ms.
- **Sidebar's edge** (every tile): about 8.5 a second, median ~100 ms.
- **Frames**: across 11 recorded drags (2,100+ frames), no frame showed Margin's background through a pane and every
  frame had exactly one divider gap. Every tick was revealed with its tiles at their rects (0 strays, 0 off). The
  sidebar was unmoved in the mid-drag frames checked. Before the last two fixes, 4 of 8 drags showed a blank pane for
  1–3 frames: 2 of 6 column drags at their end, and both row drags at their start.
- **Focus between panes** by clicking: 286 frames, nothing blank.
- **⌘Q with three tiles**: Safari quit and no Space of Margin's was left. The copy sometimes answers "Window not found"
  for windows moved to their spare Spaces at quit, so their exits aren't taken. Margin then asks the Safari it started
  to quit, which it does.

## Checks

`tests/pane-tile-tests.swift` (in `host-tests.swift`'s run) covers:
- three panes as tiles;
- a drag's frames each under a freeze, only the panes that change moved;
- the drag's end under one freeze;
- stacked;
- back to main alone;
- a pane closed with no placeholder left;
- panes Safari opens in full screen and still settling (`FakeSafariCopy.opensSettling`; without `paneSettled` they fall
  to window mode);
- the quit with the copies unlinked under 3 s.

The suite: 3514 checks. `test:quick --rust` passed.

## Left open

- **Live rate.** 8.5–14 updates a second, not 60. Each tile must be moved to index 1 and laid out by the window server
  in turn, about 50 ms a tile; drawing a tick before it lands shows the in-between rects. The fenced divider
  (`GroupCalls.position` with its window) is still untried.
- **An install while a split is shown.** The copy's window ids go stale when Safari reloads the extension. The exits
  then fail and the old Safari can still be quitting as the new Margin starts ("already open outside Margin"). Quit
  Margin before an install.
- **Safari's toolbar strip read as a sheet.** Once in four row drags, main's toolbar strip was laid at a transient width
  mid-drag and taken for a sheet. Margin's window was lifted to level 9 for 0.6 s, with nothing seen.
- **The base takes the last pane's top and bottom reservations.** Margin's panel is a child at the display's frame, so
  nothing moves on screen. A theme whose base draws would show it.
- **Preview cards are still window-mode windows**, and so are panes of apps whose copy can't make a window.
