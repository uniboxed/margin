# A swipe's frames measure nothing, a space's colours set without a style sheet: less of the page's work as a swipe moves and settles (`perf/swipe-frame-work`, 2026-12-11)

Tirth (2026-12-11), after the window-size reads (decisions/2026-12-11-window-size-reads.md): it feels better; any
further improvement welcome. The next lead was the 13-24 ms the page spent switching space as a swipe settled.

**What timing the page showed (simulated swipes on his Mac):**
- **Every frame of a swipe laid the whole page out.** The swipe's frame sets its offset and the incoming space's colour
  (styles on the swipe's part and the theme's root); the overlay's change watcher took that as a change and measured
  the page slot (`measureNow`, 2-4 ms, about 40 times a swipe) and queued the hit areas. Nothing measured moves in a swipe:
  its slide is a transform, the colour a colour.
- **A space's colours were a style sheet replaced at each switch (5-16 ms).** `--m-bg` and the rest were one rule in a
  sheet adopted with the theme's (ui/background.ts); replacing its text, WebKit works out every sheet's rules again,
  the theme's whole sheet with them.

**Decided:**
- A change made only of a space swipe's frame (style and `m-space-blend-*` attributes while it slides, the Library's
  swipe excepted: it moves the page) measures nothing: only the colour round the page's corners is followed and said
  (`followFills`, with the layout last measured). The swipe's end (its class removed) measures it all again
  (app/shared/host/overlay.ts `swipeFrame`).
- The colours are set on the container's style (the document's root element, or a shadow root's host), each only where
  it changed (ui/background.ts `writeVars`). No theme sets them on the root itself, so what a theme reads is the same;
  rules on deeper elements still win as they did.
- Measured: measures during a run of four swipes ~40 → ~8; the swipe's own space switch 13-24 → 8-9 ms of the page's
  time; the sheet's 5-16 ms → 0.

**Not done:** frames still held up now and then outside the page's script (a 127 ms one with the page's timers running
meanwhile): Margin.app's main thread or WebKit's compositing as the hosted window switches. Next lead: what Margin.app does
on its main thread in the first frames of a settle.
