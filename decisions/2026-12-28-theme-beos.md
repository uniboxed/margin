# BeOS, a desktop with windows on it (`feat/theme-beos`, 2026-12-28)

- **The ground is a desktop, not a tint.** It's the space's own hue held between two depths (43 to 53% lightness, 28 to 40% in
  dark), so white names are read on it whatever the color. More of the space's color (the option every theme has) makes it
  stronger at the same depth, never lighter: names would go. `ui/theme-grounds.ts` repeats the sum, and what Margin itself
  writes on such a ground is light in light too.
- **Yellow means in front.** One row, one tab, the window's boxes. The accent is kept out of it: it's the cross, the dot and the
  slider. A window of Margin's own takes the yellow from the page's tab while it's up; with another app in front all of it is gray.
- **The page's tab is always there; the strip is Margin's toolbar.** With the toolbar off, the arrows are in the Deskbar's tray and
  the address in a row under it, so nothing is shown twice. The strip has the site's icon, the address, then the arrows, by the
  order of its buttons alone.
- **The player is a window 105 high, not a strip of 33.** It folds to a row where the window is low.
- **Rows are 24 high.** The drawing's lists are 22; 24 is the least that can be hit.
- **Margin's own words can't be written by a theme** (its guard takes them out of `content` and of its panels' templates), so a
  label's colon is drawn as two dots, and a group with no label of Margin's has none.
- **A menu's red is left out.** What takes something away stands last, past a line.
