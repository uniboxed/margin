# A switch to a space with another theme moves the page card and shows the new theme in a circle (`feat/space-theme-transition`, 2026-12-08)

Asked for on 2026-12-08: when moving to a space whose theme is different, the tab content window should first take the new
space's place and look over a short time: its size, its border, its shadow, its corners. Meanwhile the rest of the window
should change to the new space's design in a circle that grows over the old one. It has to be smooth, cheap on memory
and work, and must not cause new problems. Two things were chosen: the hosted app is resized every frame as the card moves
(not once at the end), and the circle grows from the card's centre.

This replaces "A space's theme: no animation, Safari at its size first" (DECISIONS.md, 2026-11-20) when there's motion.
That way stays for reduced motion, a hidden page, a WebKit without view transitions, and `marginApp.setMotion(false)`
(the app's tests of it).

**How it's drawn** (app/shared/ui/space-switch-motion.ts, its rules in app/shared/host/overlay.html, the overlay's
`swapTheme`):

- **One hosted window, the page drawn whole** (`moveCard`). Before the old theme is pictured, the card's border, its own
  shadows and its outline go to our frame (`#m-theme-card`), drawn at the card's exact look. Nothing changes on screen;
  a browser test checks this pixel by pixel. That covers `<m-page>` and anything the theme draws exactly on it, such as
  Arcadia's and Material's `.card-edge` shadow.
  - The document's view transition then pictures the old theme. The new theme is drawn live under it, and its card is
    handed over the same way.
  - Each display frame, a critically damped spring (no overshoot, about 470 ms) mixes the two looks: box, corners,
    border widths and colours, and shadows layer by layer. Colours are premultiplied, so a colour fading in keeps its
    hue.
  - The frame is drawn at the mixed look. Both pictures are cut out at its box, by a Web Animations effect on
    `::view-transition-image-pair(root)`, so each frame restyles only that layer, never the page. The hosted window shows
    through the cut.
  - The layout in between is said to the app (`reportLayout(…, { motion: true })`; the page's own reports are held
    meanwhile, `holdLayout`). The app's live follow is told it's on (`sidebar.resizing`, the same as dragging the
    sidebar's edge). So each frame the hosted window and the native ground's hole follow the card, and at the end the
    app places the window once more at the final page area.
  - The new picture shows in a circle from the new card's centre. It starts as the biggest circle there that fits inside
    the old card, so nothing jumps at its first frame, and grows past the window's farthest corner in 560 ms on
    `cubic-bezier(0.4, 0, 0.2, 1)`. The compositor runs it.
  - The theme's fill (Arcadia's `0 0 0 100vmax var(--frame)`) stays on each picture's own card. The frame never draws
    it.
- **Otherwise: the circle alone, the new theme whole in it** (`heldSwap(pkg, true)`). This covers no hosted window, a
  split's panes, a card's window, or a new card not readable, including a split shown by the time the new theme is
  drawn. A bigger page area still waits for the hosted window first, at most 300 ms, as before.
- **Ending at once.** Another theme pushed while one moves, or the window resized, ends the motion where it is
  (`finish`: at once to the end), then draws the next.
- **At the end**, our frame goes, both cards draw as their themes do, and the page's mark and variables go. Each card's
  inline values are put back with transitions still off, then its own `transition` is given back, so Neubrutalism's
  `transition: box-shadow .3s` never fades its shadow in after our frame has gone. Then the layout as it is is said and
  the follow ends.

**WebKit.** WebKit pictures an element that has a view transition name inside its border box only. So our frame is a box
grown by its shadows' reach, with the card's border and shadows drawn on a box inside it. Playwright's WebKit
screenshots paint the page and leave out what a named element draws past its box, so its test checks the frame's shadow
in Chromium only. WebKit itself draws it: checked in the window server's own picture of a real WKWebView
(tools/glass-shots's `shot --capture`, the test page mid-motion), along with the circle, the cut and the cut's
animation on the pseudo-element.

**Cost.** One picture of the window for the old theme (the view transition's: about 1512 × 982 × 2² × 4 bytes ≈ 24 MB
at 2×, freed as it ends, under 0.6 s), one live picture of our frame, and two elements of ours. Per frame: one element's
inline style, one pseudo-element's keyframes, and one layout message to the app (as a drag of the sidebar's edge
sends). There's no layout of the theme's own while it moves: the frame is fixed, out of its flow and `contain`ed. The
page's other observers ignore it, because it's outside the theme's root.

**Known limits.**
- Anything the theme draws inside the card (a loader over the page area, Liquid Glass's `.page-over`) is cut out with the
  card for that half second.
- Where the hosted window lags its frame by a display frame, or doesn't follow (a window that isn't a tile, or none shown
  yet as the switch starts: the core's `sidebar_resizing` then holds and places once at the end), the native ground's
  colour shows in the gap. While the card only grows, that's the new theme's colours around the corners (`fills`);
  otherwise the old one's, what the old picture has around it.
- The core's log calls it a drag (`layout::drag_line`).

**Checks.**
- tests/space-switch-motion.test.ts: the spring, colours, shadows, mixing, the layout in between, the circle, the cut.
- tests/theme/space-switch-motion.test.ts, in WebKit and Chromium:
  - the hand-over changes no pixel;
  - mid-motion: the old theme outside the circle, the new one in it, the card cut out (past the old card too), our
    frame's border over the old picture;
  - `finish`: the page as the new theme draws it, nothing of ours left, no transition running;
  - no card to move to: the circle alone.
- tools/app-tests/e2e-hosted.swift, Margin's real window and page:
  - the old held checks with the motion off;
  - a hidden page (the harness's windows are off every display, and WebKit draws them no frames) switches without the
    motion;
  - with the motion asked for even so (`marginApp.setMotion('always')`): the card moved; the page areas the app took run
    from the old to the new, each side one way only, the last one the new theme's; nothing of the motion is left.
  - The motion's frames themselves are the browser tests'. Harness pages get none, so tools/app-tests/e2e-glue.swift's
    theme switches (an app really hosted) take the way without the motion, as before: its 256 checks pass unchanged.
