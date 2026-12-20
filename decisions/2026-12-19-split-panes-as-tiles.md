# A split's panes can be full-screen tiles on macOS 27.3, any number, side by side or stacked, one placed at a time (`feat/arcadia-library`, 2026-12-19)

Follows `decisions/2026-12-19-split-pane-toolbars.md`, whose first try at side-by-side tiles lost Margin's own tile.
Tirth: "there has to be a way to put two fullscreen windows using our current method". On 27.3 a split's panes other
than main are window-mode windows (`decisions/2026-12-18-route27-panes.md`), so each shows Safari's toolbar (covered by
Margin's strip) and stops at the Dock's room (`decisions/2026-12-19-window-mode-dock-clamp.md`).

## How the group lays out its tiles (static read of 26C62 and the lab)

- **Only the first two tiles are laid out.** WindowServer's relayout (`pkg_tile_manager_relayout_with_spacer`,
  `0x1827DC870`) solves for tiles 0 and 1 and sets only their rects. The layout rect is the display less the
  reservation. The room is its width less the gap times (n − 1), n every tile. Tile 0 takes the forced divider's width,
  tile 1 the rest, both the layout's height.
- **Every other tile keeps the rect it had when it was last at index 1.** That's why every guest shares one frame
  today: each was laid out there with the same plan.
- **The divider call:** `SLSSpaceMoveSpacersToPoint(cid, space, v, h, point, options)`. Any `v` from 1 to n − 1 is
  the edge between tiles 0 and 1, `h` is never read, only `point.x` is used, and `options` bit 0 forces it.
- **A tile is taken out when a relayout can't meet a tile's size limits.** WindowServer tells the Dock (notification
  0x58e), and the Dock removes one of the two laid-out tiles. The first try's base had a full-screen width of exactly
  48 (min = max). The divider move asked it to widen, so it was taken out. Margin's own window has no upper limit
  (`MarginWindow.swift`), and with none in the lab (`MARGIN_LAB_SIDE_FLEX`) the same move kept every tile.
- **No other way in.** There's no three-column layout ("Max Tile Config" height is a capacity, not a grid).
  `SLSSpaceSetValues` ignores layout keys from a non-owner. AppKit's messages to the Dock (1–20) have no resize,
  ratio, order or swap.

## The lab (`tools/hosting-lab/run.sh --group-side` with `MARGIN_LAB_SIDE_FLEX=1 MARGIN_LAB_SPLIT=1`)

Five disposable apps in one group on a temporary 1400 × 900 display. Pane B is moved to index 1 and laid out at the
page's right half with the group's own plan (`margin_layout_group`: reservation, gap, divider). Pane A is then moved
to index 1 and laid out at the left half, which leaves B at index 2, where it was.

| Run | Base | Result |
| --- | --- | --- |
| 1 | 48 pt, no upper limit | A and B exact halves (562 pt each, 8 pt apart), 6 tiles kept, base kept. Stable with each app put in front and after 2 s. Each pane took its five hit points once its app had been put in front (not before: the guest in front before kept them). Both put back on the whole page; the whole `--group` run after it passed. |
| 2 | 1 pt, Margin's own | As run 1. The divider between them dragged 120 pt: A's edge followed in 12 ms (A at index 1), B's in 13 ms (B to index 1 and back). Stacked: A the top half, B the bottom half, exact, both hit. Everything passed. |
| 3 | 1 pt, B's left edge given by a wider gap instead of the divider | Taken out: the gap counts n − 1 times, the room fell below the minimums, 6 tiles to 3 (base among them). The test display was removed and every display and Space restored. Never widen the gap past the plan. |

**Seen in run 2: the base follows the tile at index 1.** It widened to 831 pt while B was laid out (its right edge is
the divider) and came back to 261 when A was. In the stacked split it took the top pane's height (421 of 850).
Margin's base is its sidebar's window, so a stacked split laid out this way would cut the sidebar to the top half.
A side-by-side split only changes it while B is placed.

## Any number of panes, the base kept (`MARGIN_LAB_SIDE_FLEX=1 MARGIN_LAB_MULTI=1 MARGIN_LAB_BASE1=1`)

Run 3 showed the gap can't simply be widened. The gap is subtracted once per gap between tiles, n − 1 times, so the
right reservation has to give that room back. Each pane is placed this way, with X, Y, D, H the display's frame, f0 the
base's width (the page's left inset plus the base's 1 pt) and n every tile in the group:

1. Move its tile to index 1 (a no-op when it's there already).
2. The divider stays at X + f0, so the base keeps its width.
3. The gap is s = r.minX − (X + f0): the pane's left edge comes from the gap, not the divider.
4. The right reservation is R = D − s·(n − 1) − f0 − r.width (negative past the display's right edge).
5. The top and bottom reservations are r.minY − Y and Y + H − r.maxY.
6. Whichever write leaves tile 1 more room in between goes first: the reservation when
   (s − s_now)·(n − 1) ≥ R − R_now, else the gap. Then the forced divider.

Panes are placed right to left. Every tile not at index 1 keeps its rect, so earlier panes stay where they are. Guests
not shown are placed the same way past the display's right edge (x = X + D + 40), once. Nothing of theirs shows in a
gap then.

| Step | Result (three runs: one without the twin, two with it) |
| --- | --- |
| A guest's TileRect written by Margin | Ignored (not its owner) |
| Two guests past the display | 27–34 ms, both exact |
| Three panes, 372 pt each | 33–35 ms, exact, every pane took its five hit points with no app put in front. The gaps showed the Space's own backdrop, no guest, no base. Stable after each app was put in front and 2 s. |
| Divider 0 \| 1 dragged 120 pt, 30 steps (two panes placed per step) | Mean 18–22 ms a step, worst 105–125 ms, none missed, the base's width unchanged throughout |
| Divider 1 \| 2 dragged 90 pt, 30 steps | Mean 20–23 ms, worst 89–116 ms, none missed, base unchanged |
| Same drag with both panes' writes sent before waiting for either | Median 11–12 ms, p95 104–113 ms: no better. About one step in ten waits ~100 ms whichever way. |
| Four panes, 277 pt each | 49–54 ms, exact, all hit |
| Stacked, two panes | Exact and both hit. The base took the last pane's height (421 of 850) until a guest past the display was placed last at the whole height: base back to 850. The gap between them showed the backdrop. A child window of the base at the display's frame (as Margin's panel is) didn't move at all, in the window server or in AppKit. |
| A second window of the same app (`MARGIN_LAB_TWIN`), its own tile beside the first (7 tiles) | Admitted as the guests were (its own full-screen Space, a companion joined there, its tile moved in). Placed side by side with the app's first window, 562 pt each: exact, both hit, unchanged after the app was put in front and 1.5 s. Moved out as a pair (below): the group back to 6 tiles, every other tile kept; its window then closed alone in its Space, which went with it. |
| Everything back on the whole page | Restored. Without the twin the whole run passed. With it, the older selection rounds after this block stopped (the twin's app had just lost a window), leaving no Space behind. |

The twin answers what Margin needs for Safari: a split's Safari panes are extra windows of the same Safari process as
main, and two windows of one app can be tiles side by side.

**A window closed among three tiles or more leaves a placeholder** (`decisions/2026-12-18-placeholder-tiles.md`). The
twin's first run stopped on purpose with it still in the group, and its window closed with its app. That left one
empty full-screen Space in Mission Control until logout. The lab now moves the twin out first: a spare Space of the
lab's own, made without a switch (`_enterFullScreenModeForRestoration`), takes it as its second tile, then the spare's
window closes, leaving the twin alone in its own Space. A pane leaving a split must leave the group the same way,
before its window closes. (`MARGIN_LAB_IGNORE_SPACES` names such a leftover so later lab runs can still start: macOS
moves it back onto the test display as that display is attached, and the lab otherwise refuses a display that isn't
clean.)

## Decided

A split's panes can be full-screen tiles in Margin's group, any number of them, side by side or stacked, with no new
private calls. Each is placed with the recipe above. Its tile rect is its pane's frame (cut at its window's minimum, as
today). The base's width never changes, so its panel and backdrop stay put. A pane leaves the group as a pair before
its window closes. Building it into Margin is its own change (`decisions/2026-12-19-split-panes-as-tiles-built.md`
once done).

## Left open

- **Drag smoothness.** About one step in ten waits ~100 ms. The fenced divider (`GroupCalls.position` with its
  window) is untried here.
- **Moving a tile in.** A tile moved to index 1 first takes the previous pane's rect. A window whose minimum is larger
  than that would make WindowServer take a tile out. Lay the larger panes first, or check against the known minimums.
- **Past the display's right edge is another display's room** on a Mac with one there. Parked guests shouldn't be put
  there in Margin; they stay at the page area behind the panes, as today.
- **A stacked split with nothing parked.** The base takes the last pane's height. A child at the display's frame
  doesn't move, but Margin's own reaction to its window's resize is unchecked.
- **Tiles placed this way aren't corrected by macOS.** A display change or a pane's app resizing its own window needs
  Margin to place again.
