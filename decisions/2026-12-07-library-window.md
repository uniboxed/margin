# The Library's list drawn windowed (`perf/library-visible-rows`, 2026-12-07)

**Decision (2026-12-07).** The renderer's `<m-for>` takes a `window` flag: only the rows near the view are drawn, and
two empty `<m-spacer>` elements stand for the rows that aren't, as tall as those rows would be. Arcadia's Library draws
its archived tabs this way, from a new flat `library.items` (each day's heading, then its rows) instead of nested
`groups` and `rows` lists. `groups` stays in the view model for themes that use it.

**Why.** The memory pass (2026-12-06) found the Library's ~12,000 nodes (a row per archived tab) raising WebKit's own
memory by 27–33 MB after it closes, and more with each reopen (46 → 101 MB over six). Freeing the kept DOM saved
nothing: the cost comes from building that many nodes at all. With the window, about 40–70 rows are built at a time,
whatever the archive holds.

**What doesn't change.** What's on screen. Arcadia's rows are one height per kind (a day's heading 28 px, a row 56 px),
measured once drawn, so the spacers are exact. The list's height, its scrollbar and every row's place are the same as
when everything was drawn. `tests/theme/library-window.test.ts` holds it pixel for pixel against the same list drawn
whole, in WebKit and Chromium, across 13 checks: seven scroll positions from top to bottom, a scroll back, a search and
two window sizes.

**How.** `ListWindow` in `ui/render.ts`. The list's parent element is its scroller. Rows are drawn to two of its
heights past the view on each side, and drawn again:
- when a scroll comes within one height of their edge (on the scroll event, before the frame is painted);
- when the scroller's size changes (its `ResizeObserver`, which also covers the first layout);
- when the items change.

A row's height is measured from its first element to the next row's. A row never drawn is taken as tall as the drawn
ones of its kind (its item's `kind`). Rows that leave are pooled, up to as many as are drawn. The rules for themes are in
the themes README, "Long lists".
