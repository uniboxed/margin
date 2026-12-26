# The page stays where it is while Safari's panel is open (`feat/windowed-trial`, 2026-12-26)

Tirth, of a site's settings and an extension's button in Margin's page toolbar: "i want you to keep those 2 buttons working while keeping the
toolbar removed".

Both open from Safari's own toolbar and from nowhere else, so it's still brought in for as long as one is open (2026-12-25-safari-toolbar-for-a-moment.md),
under Margin's bar. macOS lets no window lie higher, so the page moved down by 14 points, or by 52 with several tabs, and back after. Now
nothing moves.

## Looked for first, on Safari 27.3

- The toolbar can't be made lower than 52 points (its sizes in Safari's arguments do nothing), and the row of tabs under it comes as soon as a window has two.
- No window's top goes above y = 34, by Accessibility or by an extension's `windows.update`, and its height is cut to the screen's.
- The toolbar can't go while the panel stays: the panel closes with it.
- The vertical Tab Layout is as tall, with a sidebar beside it.

## What's done

- **The page's own picture lies over it** while the toolbar is in (`PageStills.swift`), taken by that profile's copy with `tabs.captureVisibleTab`. No screen recording, no private
  call. Every page of Safari's shown has one, in every pane and window: the toolbar comes into them all.
- **It's open where the panel is**, and nowhere else. A click in the panel, and in a menu of it, is the panel's. One anywhere else closes the panel and does nothing in
  the page, which isn't where it seems to be.
- **What changes in the page goes on in the picture**, looked at every 0.25 s. The page under it is laid out for a lower window, so what stands at its foot or in its middle has moved:
  only a changed part whose whole surroundings are where they are in the picture is drawn. A page that turned into another at one go and stays that
  (its zoom changed in the panel) is drawn whole.
- **It goes once the page is as large as in it again**, over 0.1 s, or at once if something else is shown there.
- The panel is up about half a second after the press, 0.1 s of that for the picture. Margin takes about a tenth of one core while it's open, nothing otherwise.
- Pressing a Tab Layout twice in a row leaves a row of tabs in Safari's windows for good, the pages 38 points lower. Margin pressed again when a press got no answer: it looks first whether
  a toolbar is still there.

## Left as it is

- **Something in motion all over the page** (a game, a map being drawn) stands still while the panel is open.
- **Glass in a page** (`backdrop-filter`) is sharp in Safari's pictures. The page says so (`content/page-still.ts`), and its picture fades in.
- **A protected film** is taken to be black in such a picture, so a page with one in view gets none and moves as before. Not tried: the one test page found never started its film here.
- No picture either of a private window or of Safari's own warnings.
- Not tried: another maker's extension. None is turned on on the Mac this was made on.
