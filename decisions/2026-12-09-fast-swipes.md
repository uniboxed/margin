# A theme switch gives way to a swipe begun meanwhile (`fix/fast-swipes`, 2026-12-09)

2026-12-09. Tirth: swiping fast back and forth between spaces with two fingers, it slowed down and stopped between
spaces, though nothing crashed.

Measured on screen with a new dev hook (`swipe=<plan>`: swipes over the sidebar fed to the page as the trackpad does,
WebKit's wheel events plus Margin.app's `wheelPhase`; said: the space after each step, the spaces asked for, and the
page's frame gaps over 50 ms with whether its timers ran meanwhile). Between spaces with different themes, each landing
started the theme switch: the app's picture of the window (a 100–160 ms stall of the page's frames), the new theme read
(100–280 ms of the page's main thread), then its card motion and its circle or effect (0.56–1.9 s), the theme before
pictured over the window all that time. A swipe begun meanwhile:

- while the theme was read: went on in the old sidebar, then the new runtime replaced it, and that swipe was gone with
  it (it stopped between spaces);
- while the motion ran: moved the sidebar under the picture, so on screen nothing moved until the picture went (it
  looked stuck, then jumped).

Now (`app/shared/host/overlay.ts`):

- A swap starts only once no swipe is coming: the sidebar not sliding (`m-swiping`, `m-settling`, as before) and the
  fingers not moving on the trackpad over Margin's UI (`wheelPhase` `began` until `ended` or `cancelled`; at most 4 s,
  as before). Fingers only resting (`mayBegin`, no scroll) hold nothing back.
- A swipe begun before the new theme is drawn (as its picture goes up, or while it's read) is given way to: nothing
  drawn, the picture gone, the runtime with the swipe kept, and the swap tried again once it has landed (unless
  another theme came meanwhile). A theme already read and given up has its fonts removed and the system's materials
  put back as the drawn theme wants them (`materials.restore`). Just before swapping in, the page lets input already
  queued be handled first, so a swipe whose first events came in while the theme was read counts.
- A swipe begun while a switch's motion is under way ends that motion at once (the card at its end, the picture
  gone), so the fingers move the sidebar that's drawn. Only a swipe ends it: a vertical scroll or a touch doesn't.
- `marginApp.stats()` counts `themesDeferred` and `themesReadUnused`; the log says when a theme gave way.

Not changed: a swipe over spaces that share a theme draws no theme (nothing to wait for), and a sidebar made while the
fingers are down already treats their next move as a new gesture (`touched = phases.fingers`, ui/behaviors/swipe.ts).

Tests: tools/app-tests/e2e-hosted.swift (a swipe begun as the picture goes up, while the theme is read, and during the
card's motion), tests/host-materials.test.ts (`restore`). The dev hook: app/engines/webkit/safari/DevHooks.swift
(`swipe`), its parsing in devhooks-tests.swift.
