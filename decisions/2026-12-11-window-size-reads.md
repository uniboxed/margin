# A window's outer size read once, kept till it resizes: the page never waits on Margin.app at each drawing (`perf/window-size-reads`, 2026-12-11)

Tirth (2026-12-11), once back-to-back swipes took every time: the sidebar's swipe still doesn't feel native, as Arc's
and Dia's do.

**What timing the page showed (simulated swipes on his Mac, each of the page's drawings, the app's messages and the
page's frames timed):**
- **The page stalled 51-286 ms after each space switch, three to six times a run of four swipes,** as the swipe settled
  and the next one began.
- **Most of each drawing was peek's after-drawing step (4-42 ms, the rest ~2 ms),** run at every drawing, three or four
  times a switch (the swipe's own switch, then the app's `state` and two `pageSlides`). Peek reads the window's outer
  size and its screen's for its reveal zone (`window.outerWidth`, `outerHeight`, `screen.width`, `height`). WebKit asks
  its app for each and the page waits for the answer, so the page waited on Margin.app's main thread, busiest just then
  (the hosted window switching). It also read them at every pointer position the app hands in.
- The page already draws at the display's rate (`PreferPageRenderingUpdatesNear60FPSEnabled` off, #14): not the cause.

**Decided:** peek reads them once and keeps the zone till the window's `resize` (ui/behaviors/peek.ts `zonePx`). No
other page code reads them (tests/window-reads.test.ts keeps it so). After it, the same runs had no stall over 50 ms
and two frames over 22 ms (from about a dozen); the swipe's own switch draws in 13-24 ms, most of it the new space's
background (`followBackground`: its styles worked out, which the next frame would do anyway).

**Not done:** that 13-24 ms switch drawing, done as the settle starts. Next lead: start the switch's drawing after the
settle's first frames, or reuse the swipe's copy of the space it lands on instead of drawing it again.
