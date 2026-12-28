# What a person can change about a theme (`feat/theme-store`, 2026-12-27)

The user asked for as much customization as Margin can offer. Until now a theme had its sidebar's width. Twelve options now stand on each
theme's page in the theme store (docs/THEME-STORE.md §4 has the table).

- **Offered only where they work.** Each value is drawn in each theme in both engines (`tests/theme/theme-options.test.ts`): it must change
  something, by as much as it says, cut no words and keep them as easy to read. What failed isn't offered there: Blocks' rows are tiles of
  its own grid, seven themes are square all through, three have a line for a shadow.
- **Drawn by changing the theme's own numbers.** Its checked style sheet is read once more with the chosen numbers in place of its own
  (`tunedCss`), by the names of what they're for. A theme needs no rules for any of it, nothing is worked out while it draws, and with
  nothing chosen the sheet is the very same text. Variables in every rule would have cost each drawing something, in every theme. The
  five templates' row and tile heights became one number each (`--row-h`, `--tile-h`), which changes nothing in how they look.
- **A change is on screen in the next frame**: 17 ms from the change to drawn in WebKit and in Chromium, 2 to 3 of them work, in the
  largest sheets (Arcadia, Liquid Glass, Material, Luna). A slider is saved one request at a time, the last value always.
- **They're the theme's, wherever it's used**, not a space's: said on the page. Kept with the theme's settings under names of Margin's
  (`marginText` …), so older versions leave them alone, and Reset Options takes them out again.
- **More of a space's color never means words harder to read.** Mixed in as it was, a yellow over the dark took Arcadia's words from 5.9
  to 3.1. With More and Most the color is first held to the ground's side: no darker than 0.8 on light, no lighter than 0.4 on dark
  (oklch). Margin's own drawing of a theme's ground, under a swipe to another space, does the same.
- **Light or dark is the window's**: the core says it (`space_appearance`), as it does a space's own, which stays the stronger of the two.
  Only the Mac's window can be drawn so (`features.themeScheme`); in Margin for Windows the option isn't shown.
- **The sidebar's width is saved as the slider is let go**, the others as they move: the width moves the page, and the slider with it.
- **Not offered**: motion (macOS's Reduce Motion is followed everywhere, and the moves are timed with the apps' windows), a theme's
  texture (it's each theme's own: with the options of single themes, next).
