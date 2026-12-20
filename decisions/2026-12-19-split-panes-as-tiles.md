# A split's panes can be full-screen tiles side by side on macOS 27.3, one placed at a time (`feat/arcadia-library`, 2026-12-19)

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

## Decided

Side-by-side split panes as tiles are possible with Margin's current group, without new private calls:

1. Place each pane but the leftmost: move it to index 1 and lay it out with its own pane as the page, right to left.
2. Place the leftmost last.
3. Put both apps in front, the focused pane's last.

Nothing in Margin uses this yet. Building it is its own change.

## Left open

- **The base's transient size while a pane is placed.** It needs to be under the freeze, or kept by placing a
  right-hand pane some other way (the static read suggests a left reservation, which moves Margin's tile and its
  panels instead).
- **A stacked split.** The last pane placed sets the base's height. One way is a tile of Margin's own, laid out on the
  whole page last and kept behind the panes, but it must never come forward when Margin is activated.
- **The gap between panes** shows whatever tile lies behind (a parked guest's whole-page frame). It needs Margin's
  ground over it.
- **Tiles placed this way aren't corrected by macOS.** A display change or a pane's app resizing its own window needs
  Margin to place again. A parked guest's app put in front by the person (⌘-Tab, its Dock icon) comes over the panes
  with its whole-page frame.
- **Three or more panes,** and a pane whose app has a minimum wider than its share, are untried.
