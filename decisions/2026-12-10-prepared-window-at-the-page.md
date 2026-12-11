# The window Safari makes ready at launch opens at the page the window waits on (`perf/reuse-safari-windows`, 2026-12-10)

**Seen:** At a launch whose last item is a web page, the start makes the browser's window ready out of sight first
(`prepare_browser`). That window was asked for at a blank page. When it was shown, the copy made the item's tab and
closed the blank one. On the real screen that show took 300–430 ms of the copy's own time (one run: query 21 ms,
create 28 ms, remove 218 ms), and the page only began loading then.

**Decided:**
1. When the start is waiting for that web item (`resume_last`'s gate), the prepared window is asked at the item's address
   (`waited_item_url`). This applies to Safari's main window, an item of that same profile, and http(s) addresses only;
   anything else is still a blank page. The extension keeps that one tab as the item's (`madeAtPage`, as for a main window
   since decisions/2026-12-10-quick-safari-start.md). Its show takes the tab, and the page loads while the window goes
   into full screen out of sight. Another item picked meanwhile replaces that tab, as a blank one was replaced. Nothing
   more is kept: still one window and one tab.
2. Measured on the real screen (three launches): the copy's own work for that show went from 302–426 ms to 16 ms or less,
   and the page showed 0.05 s after the preparation ended instead of 0.4–0.5 s. Where the show was still slow, the time
   was spent before the copy answered (Safari's extension background at background priority), not in its own work.

**Not done: using the window Safari's File › New Window opens to wake a profile.** When a profile has no window, Margin
presses that menu so the profile's copy starts. The window it opens is then closed, and the copy is asked for Margin's
own. Keeping that window was looked at and left:
- The only time it would save is the copy's window ask and the window coming (~0.2 s), on a path that's rare. In the one
  real run of it that day (18:02:37), the copy linked 54 ms after the press, since Safari was starting it anyway.
- That window opens at Safari's Start Page with its address field focused. That is what kept Safari's toolbar down over
  the page, which the previous decision removed by making main windows at their page.
- It's in the private Space of woken windows, and it's known only by its copy's id. Taking it into Margin's Space would
  need a new path through parking and window finding.
Tirth's condition was no new bug and the same smoothness, which this doesn't meet.

**Ruled out for Safari's start (Tirth, 2026-12-10):** starting Safari before Margin's window (it could show first, and
saves ~0.4 s), keeping it running between runs (memory), asking people to turn extensions off, and a picture in place of
the page (it can't be used). The launch flags `-ApplePersistenceIgnoreState YES -AlwaysRestoreSessionAtLaunch NO
-OpenPrivateWindowWhenNotRestoringSessionAtLaunch NO` measured no gain (3.42 s against 3.55 s from Safari's start to the
link, within noise).
