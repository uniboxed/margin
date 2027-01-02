# Small leftovers of the windowed hosting (`feat/windowed-trial`, 2026-12-24)

- **An app that restarts itself** (an update) was shown again only if it came up in front. It's shown in any case now where it was
  the one shown and nothing else was picked since (`endedByItself`, `shown`).
- **An app that puts in its own toolbar** has its buttons read 20, 45 and 80 ms after a press too, not from 120 ms on.
- **A page's window its Safari copy can't close** (its number lost) is closed by its own close button after the sixth ask. It
  stayed under Margin's window, with its tabs, until Safari quit.
- **An app that quits just after the person has gone on to another** doesn't bring them back: tested for one app and for a split.

## The shadow in a split stays

The window with the keys throws macOS's shadow on a pane lower in order: 13 % darker at the edge, gone after 35 points; in the gap
between them Margin's own page covers it. Looked at and not done:

- **No app can be told to throw none** from outside; AppKit has no setting for it.
- **Brightening the pane beside it by as much**, live: macOS takes the shadow over to another window at each change of focus, one or
  two frames before Margin could follow, so a bright strip would flash at every click. The soft shade is the smaller fault.
- **The window with the keys lowest in order:** macOS raises a window that's clicked, so it would have to go back at every click. That has another app in
  front for a moment each time (`pile`): an open menu closes, a key typed then is that app's.
