# A page that closes itself takes its row with it, and the page it came from is back (`fix/browsers`, 2026-12-28)

A sign-in, a payment or "Connect" opens in a new tab, which Margin gives a row, and closes itself when it's done. The row stayed: in Safari over another
tab's page, elsewhere over an empty one.

- **Now** its row closes as ⌘W closes it: into the archive, a pin's or favorite's page only no longer open, a split without that pane. The page it was
  opened from comes back while it's open, else what comes after any close. A page closed in the browser itself counts the same.
- **Safari** (a tab of a shared window): its copy says so, `hostTabClosed`. Not for a tab that goes with its window (Safari quitting) or is only moved.
- **The others** (a window per page): the engine's word that the window went. A browser that quits closes its windows one by one first, by the same word,
  and its rows must stay. So its copy is asked which windows are left: 0.15 s after, enough where there are others, and once more a second later when it was the last. No answer:
  the row stays, as before. The opener's row is in front from the start, so there's no launcher in between.

## Left

- The last page of a Safari window, or one alone in a split's window: Safari closes the window with it, which looks like a quit. Its row stays, not open.
