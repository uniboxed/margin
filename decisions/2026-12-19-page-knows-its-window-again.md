# A page asks which tab and window it is again after its copy's background restarts (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real screen, macOS 27.3).** A Shift-click on a link in a Google page shown in Margin went to the
link in place, with no preview card. Safari had restarted Margin's extension background a moment before (it does so
each time Margin comes to the front), and Safari numbers every tab and window anew then. The page's script still held
the window number its first `hello` gave, so `marginHere()` (`drawsWindow(appLink, windowId ?? helloWindowId)`) asked
about a window the app no longer draws, and `content/peek.ts` left the click alone. The same stale number turned off
the page's keys and, through the stored tabs, could name another tab's window.

**Decided.**

- **Asked again (`greet`):** the page's `hello` is one function, sent as the page starts and again each time it sees
  the link come back with a new epoch (`relinked`), which is what a restarted background makes. Its answer sets the
  tab, the window, the card's and quick window's flags and the pin's, as at the start.
- **`appDrawn` gives the window too:** the background sends it to the tab in front of the window it names, so the page
  takes that window number as its own when it held another (and lays itself out again).

**Checked.** `tests/peek-click.test.ts` (the page core's source: `greet` at the start and on `relinked`, `appDrawn`
setting the window). On the real Mac after a restart the Shift-click opened the card again.

**Left open.** A page Safari keeps suspended sees no storage change until it's shown; it asks again as it's shown
(`shown()` reads storage, and the new epoch calls `greet`).
