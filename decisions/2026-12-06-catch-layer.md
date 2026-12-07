# Margin's click catcher is a shape layer, not a window-sized bitmap (`perf/catch-layer`, 2026-12-06)

The memory pass (Tirth's Mac, 2026-12-06): the largest item in Margin's own process (107 MB) was one IOSurface of
44.5 MB, a 3040 × 1920 half-float "CA Whippet Drawable". That's the bitmap AppKit keeps for `CatchView`
(`PassThrough.swift`), the window-sized view under the page. It draws an alpha 0.01 fill everywhere but the page's hole,
so the window server sends the pointer to Margin there and through to the hosted app in the hole.

- **The change:** `CatchView` is backed by a `CAShapeLayer`, filled at alpha 0.01 from one path. The path is:
  - the whole view, less the hole (its rounded rect) or the holes;
  - plus the page's own boxes (`hits`), joined with `CGPath` union and subtraction, so each point is filled once, as before.

  The view no longer draws, so AppKit keeps no bitmap for it; the window server fills the shape. The region and when it
  changes are as before (`CatchRegion`, from margin-core).
- **Measured off screen, before choosing this:**
  - drawing the same fill into our own 8-bit image: 5.6 MB, but 7–19 ms per redraw;
  - a self-drawing layer: 17 MB;
  - a plain layer colour and the ground's `CAShapeLayer`: no surface at all.

  The shape layer keeps the rounded hole exactly, where rect layers would need a staircase at each corner.
- **Tests:** `tests.swift`, the catcher's checks, now read the layer:
  - it's a shape layer holding no bitmap, with one fill at alpha 0.01;
  - the frame and every box are filled, overlapping or not, and the page is left clear;
  - a rounded hole's corner is caught and its inside clear;
  - several holes are cut, with the gap between them caught;
  - all of it is filled when asked, and the path follows the view's size.

  Off screen, the layer rendered to alpha 3/255 on the frame and 0 in the hole. Pass-through on the real screen: the
  real-screen suite's `core` (b1 a click in the page area reaches the hosted app, b2 a click on Margin's frame reaches
  Margin, k1 a click on the sidebar) and `pane-clicks` (a split's several holes).
- **Before (measured):** the installed Margin, IOSurface 44.5 MB, footprint 105–112 MB.
- **After (measured 2026-12-07, the installed build of this branch, 2542c678):** Margin's window was on screen
  (1512 × 949), sampled every 10 s for 2 min with `footprint` and `vmmap`. IOSurface was 0 MB dirty (the bitmap is gone),
  and the footprint 45–46 MB. Of the drop from 105–112 MB, 44.5 MB is this change. The rest is the earlier
  `perf/pushed-heads` and less uptime (Malloc Small 33 MB, against 46–51 MB).
- **On the real screen (the installed build, clicks posted for real):**
  - `core`: 36 passed, 0 failed, 1 skipped (w: the case didn't happen). That includes b1 (a click in the page area
    reaches the hosted app), b2 (a click on Margin's frame reaches Margin) and k1 (a click on the sidebar).
  - `pane-clicks`: 23 passed, 0 failed.
- The window server now fills the shape itself. Its own memory for that can't be told apart per app, so it isn't
  counted here.
