# A cut tile hangs right, so a divider's drag never takes the split apart (`feat/arcadia-library`, 2026-12-20)

Follows `decisions/2026-12-20-split-sheets-switch-back-and-drag.md`, whose "Not done" listed it.

## What was seen

The real Mac (macOS 27.3), a split of four Safari panes (one on top, three in the bottom row), 18:09 and then every drag
tried from 18:18 to 18:26:
- At a divider drag's first tick or two, macOS moved all four windows out of Margin's Space. Each went into a
  full-screen Space of its own, and their tiles were gone from Margin's.
- It happened with a row's or a column's divider, dragged slow or fast. It happened on this branch and on `519d0b69`,
  the build before the day's work.
- Every drag that broke began with the bottom row's first pane narrower than Safari's minimum (574 pt). That pane's
  window hung left, under the sidebar. Its tile started left of the page area, so the group's gap after the base was
  negative (about -237 pt).
- The drags that held (18:03, 18:08) began with that window at the page area's left.
- Laid out at rest (a restore), the same tiles held.

## Cause

`layout::cut`, asked no direction, hangs a pane's window away from the other panes. A pane at the page's start hangs
before its pane, under the sidebar. As a tile, that window starts left of the page area. `group_pane` then writes a
negative Space-wide gap for it, and the other tiles' gaps change sign through every tick of a drag. macOS holds that
layout at rest, but not while it's re-laid every tick.

## Decided

- **A tile hangs right.** Across, a cut tile's window starts at its pane's start (`pane_frame`, `end_x` `Some(false)`).
  Its rest lies under the pane after it, or past the display's edge for the last pane. Every tile's start is then at
  or after the page area's left, so the gap is never negative. Each tile lies under the one after it only: a chain,
  never two over each other's (`lying_under`, `tucked_order` unchanged).
- **Window-mode panes keep the old chain.** A pane that isn't a tile is held within the display. The last one can't
  go past the display's edge, so the chain must run the other way: each rest before its pane. `layout::cut` itself is
  unchanged.
- **Stacked: unchanged.** Only the across direction changed. Nothing was seen up and down.
- **The arrow follows.** The page draws a cut pane's arrow on the edge its window continues past
  (`behaviors/split.ts` `edgeOf`). It's told that a split's panes are tiles by the hello's new `paneTiles`. That is
  `true` on the single-Space route (margin-core `HelloFacts.pane_tiles`, the FFI's `MarginHelloFacts.pane_tiles`, Swift
  `PageCore.hello`, `host-app.ts`). With tiles, a cut pane's arrow is on its right edge across. Without them, it stays
  as before (Windows, the harness).

## Checks

- **margin-core:**
  - `three_panes_a_chain`: tiles hang right, each tile never left of its pane wherever its pane is, the chain's order;
    the old leftward chain for panes that aren't tiles.
  - `a_frame_for_each_role_and_mode`: a tile at its start, one not a tile as before.
  - `two_cut_panes_out_of_order_raised_both`: the old chain for panes that aren't tiles.
  - The hello's `paneTiles`, said only when true.
- **Page:** `tests/ui-host-app.test.ts` (`paneTiles` from the hello, only in Margin's own window) and
  `tests/theme/split-view.test.ts` (a tile's arrow on its right edge, back on its left without tiles).
- **Run here:** 1174 core tests, 3604 Swift checks, the quick tier, the split-view theme file.
- **The real Mac, 18:47-18:48:**
  - The split restored with the bottom row's middle pane cut at its pane's start (x 889), its arrow on its right edge.
  - The first bottom divider dragged to 600 (that pane 306 pt, its window at 290, 574 wide, under the next pane) and
    back. Then fast and slow, the second divider, the row's divider both ways, and the first divider far right and
    back.
  - Nothing left Margin's Space. No poll found a window elsewhere, no tile strayed.
  - A column's drag: a tick every 16.7 ms, followed in a median 12.5-15.9 ms.

## Not done

- A row's divider drag is still slower: all four tiles move, each laid out after the one before (the group takes one
  tile at a time). Followed in a median 52-54 ms against a column's 13 ms. That's inherent to laying out one tile at a
  time.
