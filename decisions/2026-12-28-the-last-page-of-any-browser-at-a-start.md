# The page shown last comes back at a start, whatever its browser (`feat/arcadia-details`, 2026-12-28)

Margin opened on an empty New Tab when the page shown last was Chrome's, Edge's, Brave's or Firefox's. Only a page of Safari's and an app came back:
`last_item` had left the others out since before Margin could host them.

- **Now** any page Margin hosts is shown again. Its loader has the page's title from the window's first frame, its browser is started by the page's own
  show, and the start screen waits for nothing (docs/LINK-RESILIENCE.md, section 2). Safari is still made ready behind it, as behind an app, where Safari is the chosen browser.
- **The wait for that browser is outside the session's turn** (`browser_copy`). It can take many seconds to start, or never link, and a pick meanwhile
  went nowhere: every show waited its turn behind it. Now another pick is shown at once and the wait is given up; so is one whose window or page is
  closed, or as Margin quits. If another Margin window hosts by then and is in front, the page doesn't take the page area from it: its window has its card, and
  shows it once it's in front. A wait given up for a pick is over for good, also once that pick's own show is done; one given
  up for another window goes on if its window is in front again before the turn comes back.
- **A browser the last Margin left** (it ended without its quit) is waited out and started again, never taken for the person's own. Whether it's
  theirs is looked at only after the engine has dealt with that.
- **The person's own browser, open outside Margin,** is left alone. The page's card says so, by the browser's name, with a notice (`browser-outside`): why Margin has
  to quit it, what's lost, Quit and Not now. Quit is Settings › Browser's button for it; once the browser has gone, the page is shown. Before, the notice
  said that Margin couldn't start the browser, which wasn't the reason. The same for a page picked at any other time, and for a split.
- **Once the browser has quit** only the window in front shows its page, another window's when it comes in front. A split shown without that page gets it
  by itself: the page's pane has its loader, the pane beside it stays as it is (a small app keeps its surround), and the pane in use stays in use.
- **The page toolbar has the page's address from the start.** While a page opened it had the browser's, `app://google-chrome`: the loader names the
  browser for its icon, and the toolbar took that for an app being opened.
- **Not linked in time** (30 s after its start: Margin's copy isn't in it, or is turned off): the launcher, and the notice there was.
