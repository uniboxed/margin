# A runtime's switching takes its listeners with it (`fix/runtime-switching-listeners`, 2026-12-08)

**What happened.** After `fix/theme-switch-speed-swipes` was installed, Tirth saw Margin at 1.29 GB again. Margin's page
process read 1075 MB, and 989 MB of it was WebKit Malloc. Graphics were only 23 MB, so it wasn't the view-transition
pictures of `decisions/2026-12-08-theme-switch-memory.md`. That afternoon Margin had drawn a new theme 64 times as he
switched spaces, and the malloc had gone from about 480 MB to 989 MB, about 8 MB per theme drawn. This is the growth
`decisions/follow-ups.md` had noted the night before, there put down as a few MB per theme drawn.

**Cause.** Measured with Margin's real page (`dist/app/overlay.html`), a stand-in for the app and Chromium's heap tools:
- each theme swap left one more document and about 6,200 DOM nodes alive, with two more event listeners, none of them
  collected (40 swaps: 42 documents, 255,096 nodes);
- a heap snapshot's retaining path ran from the window to a `pagehide` listener, then to the switching's `onChange`,
  the old runtime (`rt`), its theme, and its template's document.

`createSwitching` (extension/shared/switching.ts) adds a `visibilitychange` listener on the document and a `pagehide`
listener on its window. Nothing removed them. Margin's page makes a runtime, and a switching with it, for every theme it
draws, in a document that lives as long as the window. So every theme ever drawn stayed in memory: its runtime, its
template and its whole drawing. Before themes per space this happened rarely (a theme changed in Settings); with themes
per space it happens at almost every switch.

**What changed.**
- The switching's listeners are added with an `AbortSignal`, and its `destroy()` ends any switch under way and removes
  them.
- The runtime's `destroy()` calls it.

The same measurement afterwards: 2 documents, 6,916 nodes and 98 listeners after 40 swaps as at the start, and the heap
flat at 6.8 MB.

tests/switching.test.ts has the check: a switching destroyed ends its switch and leaves nothing listening. It failed
before the change.
