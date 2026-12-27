# A panel over a short page, in a small pane, and sooner (`feat/windowed-trial`, 2026-12-26)

What [2026-12-26-page-held-under-a-toolbar.md](2026-12-26-page-held-under-a-toolbar.md) had left. Tirth: "fix the remaining things properly as well please".

## A page with nothing to scroll

It's made longer by as much as the toolbar takes (`min-height` on `<html>`, its scroll bar out of sight), scrolled by that, and put back as it was once the panel's gone. Only where that's sure to be
seen nowhere: nothing on the page scrolls, no picture behind it, its foot plain, and something in the page's middle keeps its place and height. If it doesn't hold, it's undone in the same frame.
In Safari the window goes up again a little just after its toolbar is in: the page is made longer anew at each such step.

## The plain colour as a panel opens and closes

Chrome and Edge have no way to put their toolbar into a window: the page moves to another one. Measured in Chrome, six times: the old window goes 27 to 62 ms after the ask, the new one is there at
43 to 89 ms, its page drawn a frame or two later. Making it in the background first changes nothing. So the page's own colour stays over it, but only as long as that:

- The page itself says once it's drawn in its new window (`hostHold` with no `on`: four frames; after two it was still black for one). It was a fixed wait.
- The page is seen again before the browser's menu is through: the colour stays only over the corner that menu comes in (560 by 640 points).
- A panel begins some points over the page's top, and the foot of the toolbar was seen there as a dark line for two frames after it closed. The panel's part of the picture begins at the page's top now.

Filmed: in Chrome 0.38 s before, 0.15 s now as it opens, 0.18 s before, 0.10 to 0.13 s now as it closes; in Edge 0.15 to 0.2 s (0.3 s the first time after a start) and 0.08 to 0.17 s.

## A pane narrower than the browser's window

Chrome makes no window with its toolbar narrower than 500 points, nor than some 770 with a side panel in it, nor lower than some 530: it lay over the pane beside it, or was cut off. **That pane opens to fit
by itself**, as by its arrow (`paneOpens`), before the toolbar comes, and the split is back at its sizes once the panel's gone. The arrow and the dividers are the person's meanwhile: a pane put back stays
back. It's the one pane that opens by itself (docs/FLEX-SPLIT.md step 1): nothing else says why a panel would be over the page beside it.

**In height too** (`ItemBrowser.barred`: Chrome and Edge make none lower than 375 points, Firefox 120). In a low pane the browser gave a taller window than asked for, and the page stood 35 points lower while the
panel was open. The pane is opened to that height before the toolbar comes, and goes back only once the toolbar is out: the other way round the page stayed some 39 points scrolled.

## A panel that didn't come, in a split

About one press in three in a split opened no panel (18 of 52; none missed on a single page), and its toolbar stayed for some 4 s. The page's last window goes as the panel comes, macOS gives the keys to
none, and Margin gave them back to the page (`rekey`, for an app whose dialog closed): an extension's panel shuts as its page gets the keys. Not while a press in the toolbar is on its way now. After it:
40 of 40, in Chrome and in Edge.

## Tried

A Margin of its own with Chrome for Testing 159 and Edge 159, an empty profile each, macOS 27.3; Margin's toolbar on and off; a short page, one that fills the window, a sign-in page in the middle: 0.0 points
off with a panel open and after it; panes of 30 and 50 % beside and above each other, panels and side panels.
Safari 27.3 with a site's settings: a short page, a long one and a split, 0.0 points off as well.

## Left

- A header that stays at the top looks taller while a panel is open, and a page laid out to the window's full height with colours of its own, or one that snaps from part to part, still moves: the browser's
  toolbar needs those points.
- The 0.1 to 0.15 s of plain colour is the browser's own change of windows.
- Edge squeezes a page beside its side panel to some 110 points in a pane of 500: its own least width. The pane's arrow and dividers make it wider.
- An extension's own panel in Safari goes the same way as a site's settings, not tried by hand.
- Firefox: the same since 2026-12-26-firefox-site-settings-extensions.md.
