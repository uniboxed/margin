# Arcadia's words, icons and dots seen on every space, light and dark (`feat/arcadia-details`, 2026-12-27)

Tirth: "light/dark mode sometimes text or dots not visible". Two causes, both in the theme:

- **A space's own light or dark didn't reach every colour.** The dark values were in `prefers-color-scheme`, so a light space in a dark
  window took some of each where the window keeps the system's (the browsers, Windows), and the sliding copy of a space had its own second list,
  which had to be kept equal by a test.
- **A greyed space icon vanished.** Arc fades it to 45% with a fifth of its colour. The default ✨ (and 🤍, ☁️) on a pale space, 🖤 on a dark
  one, had nothing left to see: four of Tirth's five spaces had no icon in the bottom bar.

**Decided:**

- One list of colours, each `light-dark()`, said once for the root and the sliding copy. `color-scheme` follows the space
  (`m-appearance`), then the system.
- A greyed icon keeps Arc's fifth of its colour, at 60%, with the ink drawn round it, so every icon reads on every ground. In colour (in
  front, under the pointer) it has a hair of the ink round it. Both are `text-shadow`: the first try, `drop-shadow()` after the greying,
  passed in the tests' browsers and drew nothing in Margin's own windows (Safari's engine leaves it out on the screen; seen in the trial
  app), so a test now refuses `drop-shadow()` in a theme.
- "New Tab" and the other quiet words are a little stronger (53% and 56% of black, were 40% and 50%): on a strong red they were hard to read.
- A dot is 5 pt at 45% of the ink, not Arc's 4 pt at 26%, which was hard to find on a strong colour.
- The focused pane's ring is the space's dark shade in light and its light one in dark: a yellow space's was lost on a white page.
- As Arc's now too: a favorite's tile (its fill and size, wide when there are one or two), "New Tab" fainter than its +, the space's
  name semibold, the bottom bar's edge only while the list goes on under it (`m-list-more`).

Tests: tests/theme/arcadia-details.test.ts, arcadia.test.ts, pane-ring.test.ts, split-row.test.ts.
