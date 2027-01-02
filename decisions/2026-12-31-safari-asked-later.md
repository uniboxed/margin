# Safari is asked for its copies 5.5 s after its start, no sooner, so it keeps no Dock icon (`feat/arcadia-library`, 2026-12-31)

With the toolbar hidden, one start had every page's title bar painted over, and the next had it out of the page (`2026-12-31-title-bar-out-of-the-page.md`). Nothing had failed: that Safari was an app
with a Dock icon, and Stage Manager was on.

- **Why it had one.** Margin starts Safari with none. 2 s later, its copy not linked yet, Margin asked for it (`appUp`, `SFSafariApplication.dispatchMessage`: `2026-12-15-faster-safari-and-themes.md`).
  macOS opens Safari for that, and 78 ms on its log said "restoring application type from UIElement to Foreground". Of the starts in the system's log, the two asked that way ended with a Dock icon, the one
  that wasn't had none. That copy linked after 3.5 s.
- **What it cost:** Stage Manager keeps such an app's windows below the screen's line, so `HostEngine.lifts` leaves them there. It also brings them in slower, and Safari was in the Dock with that turned off.
- **Now** it's asked once its copy is 5.5 s late, after macOS was asked whether Margin is on in Safari at all. A copy that comes by itself before then is never asked for.
- **What that may cost:** a Safari whose extension stays asleep is woken 3.5 s later than before. It gets its Dock icon then, and its title bars are covered as before. Margin's log says so once.

**Not tried yet** on the real Safari: how often a copy needs longer than 5.5 s.
