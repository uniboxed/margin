# Smoother switches: what was measured, and the cloth's sheet off the main thread (`perf/sidebar-smooth`, 2026-12-11)

Tirth (2026-12-11), after reading how Zen Browser's HTML/CSS sidebar feels smooth: make sidebar scrolling never go
through our own code, and let WebKit run more of our animations itself. Measured first, on his Mac (dev-hook swipes,
cloth chosen, timings recorded in the page, `sample` of Margin.app's process).

**Found:**
- Zen's sidebar is Firefox's own UI: its scrolling is Firefox's async scrolling (no script per frame), its space swipe
  Firefox's swipe tracker (patched for its own threshold), its background fade one browser-run animation on a spring
  sampled into a `linear()` easing.
- Margin already does the same where it can: the space swipe's settle is one CSS animation on the spring sampled into
  `linear()` (ui/behaviors/swipe.ts), row moves and the card's are Web Animations. The loops left frame by frame in
  script are the ones the hosted window follows each frame (the card's move, a split's, the Library's slide): the app
  must be told each frame's layout, which no browser-run animation tells.
- The page's own work during a swipe is small: 11-25 ms to draw the spaces beside at the touch, 5-23 ms per redraw as
  it settles. The ~70 ms block at about 0.64 s is the new theme drawn as the swipe's hold ends, under the transition's
  picture: not seen.
- The sidebar's scrolling: the list scrolls natively (its scroll listener only places rows near its edges). The space
  swipe's wheel listener isn't passive, so WebKit waits for the page at the first wheel event of each gesture over the
  sidebar; the page is idle then nearly always (its work comes at switches), and its `preventDefault` is what keeps the
  list still under a sideways swipe. Kept as it is.
- The frames lost while the page was idle: Margin.app's main thread. While the cloth played, about a third of it went to
  the cloth's sheet (CoverCloth.step: 3 sub-steps × 14 passes over ~6,000 links, 1-4 ms a frame at 120 Hz), the main
  thread that also moves the hosted window after the card each frame.

**Decided:** the cloth's sheet is worked out on its own queue, a frame ahead of what's drawn (three vertex buffers taken
in turn; one not done by the next frame is never waited for: the last drawn again, its time owed to the next). Its
links' pass runs on the arrays' own storage, the same sums in the same order (the same sheet, checked to the bit
against the old code: ~20% faster). Drawing stays on the main thread (its first frame shows in the same transaction
as the picture's layer hides).

**Measured after** (same swipes, `sample` over 3 s): the cover's frame work on the main thread 226 samples → 47-89;
the sheet's 145-190 samples on its own thread; the cloth still 201-206 frames over 1.76 s (201 before).
