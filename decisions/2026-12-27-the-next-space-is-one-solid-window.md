# The next space comes in as one solid window (`feat/arcadia-details`, 2026-12-27)

Tirth, of the slide between two themes as built that morning: "it looks hideous now, cuz what if the size of the content window and all
is changing too and all when we swipe some of the themes only transition the half part cuze we are keeping the favourutes".

**What was wrong.** Within one theme the favorites, the bar and the page card stay where they are and the list slides. Between two
themes they aren't in the same place: there the list slid while all the rest faded from one theme to the other, each part seen twice
half-way, the page card at two sizes.

**Decided:**

- **Between two themes nothing is mixed.** The next space's whole window, drawn ahead in its own theme, slides over the one shown: its
  sidebar, favorites, bars, frame and page card, one solid sheet. The one below stands still, dimmed a little as it's covered.
- **Its sidebar comes first, whichever way.** From the side the page is on it slides in whole. From the sidebar's side it is uncovered:
  its edge passes over the window and the sheet itself hardly moves, or an empty page area would come before anything else.
- **Its page area is a plain plate in the page's own colour** until the app's window stands there: one plate for each pane of a split. No
  window is seen at a size it won't keep, and nothing is a picture of a window. An app's plate is dark on a dark Mac, white on a light one
  (ui/plate-color.ts): the theme's own page colour, light in most, flashed before every dark app (seen by hand that evening).
- **It is already the space as it'll be:** its row lit, its address in the bar, its split laid out.
- **The app is asked as the sheet is all but there** (93%), a split as it lands; the plate goes over 120 ms once the app says its window is
  in place, and after 0.7 s whatever it says.
- **It settles as a thing with weight does**, from the speed the fingers left it at, never past its place. A swipe caught before the
  middle is held; past it, it lands and the next begins from there.
- Within one theme nothing changed: the list slides, all else stays.
- **What it costs.** Two drawings kept as before, a third while one is in front; one CSS animation a slide.

Whole pixels only: Chromium draws a layer moved by part of a pixel that much off for as long as it's a layer.

Tests: tests/theme/next-space.test.ts (what's in front at each moment, both ways, a sidebar on the right, a split, Settings, nothing in
front, caught and turned back; every theme the same picture before and after the page draws it), tests/next-space.test.ts. The other
transitions in Settings (the circle and the effects) are as they were.
