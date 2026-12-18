# The screen's cover held to the first window, and let go only once Margin's page has drawn (`feat/arcadia-library`, 2026-12-17)

## What happened

With the live page on the cover (2026-12-17 "live page on screen cover"), Tirth saw two things on the real Mac (27.3,
19:31): an app sometimes still slid in, and an app showed whole first, then inside Margin's page area. The log showed
four causes.

- **Margin's page hadn't drawn when the app was revealed** (Freeform, VS Code: "layout pending on a hidden panel").
  - The cover was an opaque window over everything, so the window server counted Margin's own panel as occluded, and
    WebKit didn't draw the page given back to it.
  - Margin's wait for the page to draw is skipped for a panel that can't draw, so the freeze was let go at once. The
    app was seen whole, with no sidebar or toolbar over it, until the page drew (~0.5 s, "its app in front 512 ms
    after").
- **A slow launch outlasted the cover** (VS Code, 4.1 s to its first window).
  - The launch's cover was held 2 s, dropped at the reopen step, raised again at the activation for 2 s more, and let
    go 0.1 s before the window came.
  - The window was seen on Margin's Space as a normal window until the entry's cover went up.
- **Safari's new window wasn't covered before it came.** It was made on Margin's Space as a normal window, seen whole
  for 0.2 s before the entry's cover went up.
- **The cover could hide a question.** Held longer, a question the launching app puts up mustn't be under it.

## Decision

- **The cover is not opaque to the window server.** As drawn it's opaque, since the picture fills it. Margin's panel
  is never occluded by it, so WebKit draws the page the moment it's given back, and the wait for it to draw works.
- **The cover goes only once the page has drawn in its own window.**
  - Given back, the page's state is pushed again with a number, and the cover waits for the page's word that it drew
    it: 34 ms at least, 0.5 s at most.
  - The log says how long it took ("screen cover: down, its page drawn in its own window in N ms").
- **A launch's cover is held for its first window**: `launchCoverWait`, 6 s at most from the launch, then
  `tileMoveWait` past the window.
  - It's kept through the reopen step and the activation, and the activation gives it 2 s more at least.
  - It's dropped before a question: read every 0.5 s while it's up, and once more as the window search ends, since
    the question may be what the search found.
- **A new Safari window for Margin's Space is covered from its ask**, on the single-Space route, Margin's Space
  current.
  - It's the same cover as its entry's (one hold), let go as the open ends.
  - A question Safari puts up meanwhile is never under it: read every 0.5 s while the window is awaited, and before
    Safari's own question check.

## Checks

- **A staged launch whose window comes 4 s in** (VS Code's case) is covered when the window comes, with one cover
  `[true, false]`. With the old 2 s it fails.
- **A question a launching app puts up at 0.3 s**: the cover is let go within 0.6 s. Without the reads it stayed 3.5 s
  and the check fails.
- **A new Safari window**: covered at its ask and through its placing, with one cover. Without the ask's cover it fails.
- **A question Safari puts up during its window's ask**: the open is left for the person to answer it, and the cover
  goes at once.
- **Not checkable here:** WebKit drawing in a panel under a non-opaque cover, and the time the cover waits for it.
  That's for the real screen.
