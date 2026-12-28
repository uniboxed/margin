# A theme from somebody else is drawn by Margin itself in the store (`feat/theme-store`, 2026-12-27)

Margin has pictures of its own themes only. One the author sent could show anything, and the server can't draw them on
its free plan. So the store draws the theme itself, on the person's computer, as its card comes into view.

- **The theme, not a picture of it**: the package Margin keeps, checked and sanitized as at every load, in the ordinary
  runtime over the invented library Margin's own pictures use (`theme-store/sample.ts`). Its window, its sidebar close up
  and its command bar on its page; light and dark. Nothing of the person's is in it.
- **In a frame of its own** (`theme-store/drawing.ts`), so the window's size, the fonts and light or dark are the
  picture's. The frame loads nothing: the app's page rule `frame-src 'none'` stays, and an empty frame is allowed under
  it. No pointer, keys, focus or VoiceOver reach it, nothing in it moves, and nothing it asks goes anywhere.
- **Only of a theme that's here.** One still in the store says "Margin draws its picture once it's here": looking at a
  list downloads nobody's package. Try It shows it for real. One that can't be drawn says so.
- **Made only when nothing moves** (`theme-store/drawings.ts`): one at a time, not while the store opens, the list scrolls
  or a card turns. Given back as its card leaves the view, and all of them, with their packages, as the store closes.
- **Not a saved picture**: it would have to be made again with every version of the theme or of Margin, and kept
  somewhere. Drawing takes less time than it would be worth.

Measured on this Mac in Playwright's engines, 23 cards of which four are other people's, 1440 by 900 at 2x:

| | WebKit | Chromium |
|---|---|---|
| Opening the store, to its first frame | 21 ms | 18 ms |
| Scrolling, 180 frames: usual, slowest | 17, 19 ms (once 74) | 16.7, 16.8 ms |
| A card turning: usual, slowest frame | 17, 28 to 32 ms | 16.7, 16.8 to 33 ms |
| One theme drawn | 20 to 65 ms | 20 to 80 ms |
| The page's memory: closed, open, with three drawn | 174, 188, 206 MB | |
| Closed again after seven openings | 179 MB | as many nodes and listeners as before it was ever opened |

Opening took 54 ms in WebKit while drawings could begin with it.

In Chromium a theme that asks the system for dark (`prefers-color-scheme`) and not `light-dark()` is drawn in the
system's. Margin for Windows has no store of other people's themes yet; `decisions/follow-ups.md` has it.
