# The Library makes room for a hosted window instead of sliding the page past the window's edge (`feat/arcadia-library`, 2026-12-18)

## What was asked

Tirth: opening the Library should move the page to the right, but it hid the page's left side instead.

## What was wrong

On the real Mac, the Library opened over TextEdit and covered its first two ruler inches. Arcadia's page card slid 157 pt right and kept its width, past the window's right edge (`m-page-slides`). The window didn't move. The log said "page area changed: 1420×1055 (not fitted: shown at the frame it had)".

The engine said the window shown "lies in a tile" (`hostedTile`, from `shownFillsPage`: any member of Margin's Space). The page core takes that to mean the page may pass the window's edge (`page_slides`). That was true of the old tile placing (core `host/layout.rs` `tile`, which macOS kept past the display's edge). Every member is now laid out by its group's divider and the Space's shared reservation instead. `host/layout.rs` `group` refuses a page past the area, so the window stayed where it was.

## Decision

- The engine says no hosted window can pass the display's edge (`HostEngine.shownPassesEdge`, false; `hostedTile` now carries it).
- `page_slides` is then false whenever a window is hosted, so the Library makes room. The page gets narrower from its left, as when the sidebar's edge is dragged, and the window follows it live by the divider.
- Margin's own page and its loader (nothing hosted) still slide, as before.
- `shownFillsPage` keeps its other uses (a live drag's followers).

## Tests

- `tests/host-tests.swift`: a member of the group tells Margin's window it can't pass the edge, never that it can.
- On the real Mac, with TextEdit shown:
  - the Library's opening was followed live, every frame (9 of 9, median 10 ms);
  - TextEdit's window ended at 417 pt, 1283 wide, its ruler from 0;
  - closing the Library gave it its 1420 back.
