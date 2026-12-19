# Arcadia's sidebar arrows follow the tab shown, as Arc's, and "↓ Clear" sits further right (`feat/arcadia-library`, 2026-12-18)

## Asked

Tirth: "can you also move the clear text a bit on the right please … and also you're showing that up and bottom arrow
on the sidebar when we scroll down and up, arc only shows that when let's say you have an app/tab open on top and you
scroll down and that tab is not visible anymore yk and vice versa."

## Decided

- **When the arrows show** (`behaviors/scroll.ts`, Arcadia only, as before):
  - ↑ shows only while the row shown has scrolled wholly out of the list above it.
  - ↓ shows only while it has scrolled out below.
  - "The row shown" is the tab, pin, split or New Tab row open now (`.active`).
  - Neither arrow shows while that row is in sight, while it isn't drawn (in a closed folder), or while the list is
    too short.
  - The arrows are worked out again after each draw, because the row shown can change with no scroll, and on each
    scroll and resize.
- **What a click does:** it brings that row to the middle of the list, smoothly, or at once with reduced motion. Before,
  the arrows showed whenever the list could scroll that way, and a click went to the list's top or bottom.
- **Their label:** "Scroll to current tab".
- **"↓ Clear":** its words now end 6 pt in from the rows' right edge (they were 10 pt in, Arc's). Its line still stops
  8 pt before the arrow.

## Checks

- **`tests/theme/library-panels.test.ts`** uses a tab well down the list:
  - with the tab in sight, no arrow shows;
  - with the list at its top, only ↓ shows, and its click brings the tab back into sight;
  - with the list at its end, only ↑ shows, and its click does the same.
- **`tests/theme/arcadia.test.ts`:** Clear's words end 6 pt in.
