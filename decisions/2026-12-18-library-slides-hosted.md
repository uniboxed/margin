# The Library slides a hosted app's live window past the screen's edge, as Arc's (`feat/arcadia-library`, 2026-12-18)

## What was asked

- Tirth: opening the Library should move the page to the right, but it hid the page's left side instead.
- A first fix made room (the app narrower from its left). Tirth: it should slide the page as Arc's does, not shrink it.
- Asked to research how, keeping the feature.
- Then: make it slide for the sidebar on the right too.

## What was wrong

On the real Mac, the Library opened over TextEdit and covered its first two ruler inches. Arcadia's page card slid 157 pt right and kept its width, past the window's right edge (`m-page-slides`). The window didn't move. The log said "page area changed: 1420×1055 (not fitted: shown at the frame it had)".

Since 2026-12-16 every hosted window is a member of its Margin window's full-screen group, laid out by the group's divider and the Space's shared edge reservation. Core `host/layout.rs` `group` refused any page past the area. The way a tile used to pass the display's edge, its rect written through the bridge, went with the route before macOS 27 (`decisions/2026-12-18-remove-route-before-27.md`).

## The research (the real Mac, macOS 27.3, TextEdit shown, each step undone after)

- **A transform on the member's tile Space** (`SLSSpaceSetTransform`): answered 0, read back as identity, nothing moved. Ignored for another process's tile.
- **The bridged tile-rect write** (`SLSBridgedSpaceSetValuesOperation`, `TileRect` 437 wide 1420): ignored. The Space's layout manager owns the tile's frame and the rect read back unchanged.
- **A negative right reservation** (`SLSSpaceSetEdgeReservation`, right −147): worked. The layout rect grew past the display and TextEdit's window went to 280, 1577 wide, past the 1710 pt display's edge, drawn clipped there. Setting 10 again gave it its 1420 back.
- **A negative gap between the tiles** (`SLSSpaceSetInterTileSpacing`, −438 with Margin's tile 281 wide at 0): worked. TextEdit's tile started at −157, 1857 wide, past the display's left edge. Margin's own tile stayed at 0 and its panel at 0,34. Setting −1 again put everything back.
- A negative left reservation would do the same for TextEdit, but it moves Margin's own tile, and its panel with it, off the display.

## Decision

- The group lays a page past the area's edge out so the window keeps its width (core `group`):
  - past the right edge, with a negative right reservation and the divider at the page's left;
  - past the left edge, with the divider just after Margin's 1 pt base tile and the gap after it negative, as far as the page's left. The left reservation stays 0, never negative.
  - Never past the top or bottom, and at least a point of the page stays on the area.
- `FullScreenGroup.fit` sends the gap whenever it changes (before, once per Space), so the window follows it live.
- `SkyLight.reserveEdges` and `SlotEdges.usable` allow a negative right edge, never the others.
- Admission takes such a page too (`tryDirect` checks it as the group would).
- The engine says a member can pass the edge (`HostEngine.shownPassesEdge`: a member). `page_slides` stays true, so Arcadia's Library slides the page past the window's edge, and the window follows each frame live by the divider and the reservation, as a sidebar drag.
- So the Library slides a hosted app's page on either side, as Margin's own pages. (A first version made room for it with the sidebar on the right; gone.)
- A reservation outlives Margin; quit and crash recovery set the original one back, as before.

## Tests

- **Rust** (core `host/layout.rs`): a page 157 pt past the right edge gives a −147 right reservation, the divider at its left and its width kept. With two members, their room is still reserved. A page 147 pt past the left edge gives a left reservation of 0, the divider at 1 and a gap that starts the guest at −147, its width kept; at rest the gap is −1. A page past the top or bottom, or wholly past either side, is refused.
- **Private calls:** a negative right edge is sent; a negative top or bottom never is.
- **`tests/host-tests.swift`:** a member tells Margin's window it may pass the edge. Its window follows a page past the right edge (a negative right reservation) and past the left (the gap, no left reservation), and comes back at rest with the gap −1 again.
- **Arcadia's theme tests:** the Library slides the page on either side, for Margin's own pages and a hosted app's.
- **On the real Mac**, with TextEdit shown:
  - the Library's opening was followed live, every frame (10 of 10, median 4.9 ms);
  - TextEdit's window ended at 417 pt, 1420 wide, past the display's edge, its ruler from 0;
  - closing gave it 280, 1420 again (10 of 10, median 6.1 ms).
  - with the sidebar on the right, the Library's opening was followed live (10 of 10, median 7.3 ms): TextEdit's window ended at −127 pt, 1420 wide, its right edge at the Library's left, Margin's own tile still at 0 and its panel at 0,34; closing gave it 10, 1420 again (11 of 11, median 4.3 ms).
