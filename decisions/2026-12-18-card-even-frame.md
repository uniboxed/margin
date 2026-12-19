# Arcadia's page card sits 8 pt in on every side (`feat/arcadia-library`, 2026-12-18)

## Asked

Tirth: "are we not showing the same top bottom left right spacing on the tab content view section?"

## Before

The gaps around the page card weren't the same:

| Side | Gap | Why |
| --- | --- | --- |
| Top | 8 pt | Lined up with the top row's buttons (Tirth, earlier on 2026-12-18) |
| Right | 10 pt | Arc's inset, from `decisions/2026-12-18-arcadia-as-arc.md` |
| Bottom | 10 pt | Arc's inset, from `decisions/2026-12-18-arcadia-as-arc.md` |
| Left (docked) | 8 pt | The sidebar's own padding (`--pad`), between its rows and the card |
| Left (hidden) | 10 pt | Arc's inset |

## Decided

- **8 pt on every side.** `--frame-inset` is 8 pt and `--frame-top` follows it.
  - The top stays level with the top buttons.
  - The right and bottom are now as far in as the top.
  - The docked left gap was already 8 pt (`--pad`). With the sidebar hidden, the left is 8 pt as well.
- **Arc's 10 pt is not followed.** This brings back Tirth's own 8 pt of 2026-11-25.
- **Native placement follows the card.** A hosted window's place is the page card's rect as the page reports it
  (`--m-page-*`), so nothing native changes.
- **Unchanged:**
  - the card's corner, Arc's 6 pt;
  - the floating sidebar's panel (5 pt in, 12 pt corner);
  - "↓ Clear"'s 10 pt.

## Checks

- **`tests/theme/arcadia.test.ts`:**
  - The card is 8 pt from the window's top, right and bottom.
  - There are 8 pt between the sidebar's rows and the card.
  - It is 8 pt all round with the sidebar hidden, mirrored with the sidebar on the right, and beside the Library.
- **`tests/theme/easels.test.ts`, fixed here too:**
  - The change that made Media the folders' pictures and videos (`8a8738da`) left this file waiting for the old list's
    "Video ·" row.
  - The test now gives the Mac's `media` answer and waits for the video tile.
