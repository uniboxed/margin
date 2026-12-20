# A split's new pane opens under the screen's cover, and a show's bare freeze is never held past its watchdog (`feat/arcadia-library`, 2026-12-20)

**What was seen (the real Mac, macOS 27.3, the log of 2026-12-19/20).** Opening a split's pane froze the screen for 1–2 s
(the loader stopped), and past 1.7 s the rest of the pane's way into Margin's Space played on screen before everything
jumped into place. 45 of 46 pane shows ran with no screen cover: the cover needs a picture of every Safari page that
shows through Margin's page area, and only one was ever taken (`CoverPage` held one picture, `covers` needed it to hold
every hole), so with a pane already shown it was refused ("a hosted window shows through its page area: none"). The
show's own freeze (`bringInWindow`) was then all that held the screen: 62 such freezes, median 1.3 s, 14 over 1.7 s, the
longest 2.9 s. Safari's toolbars made again (`bareRebuild`, View › Tab Layout away and back) ran inside it, 0.1–1.1 s,
and waited out the whole `bareWait` (1.5 s) for a window known to keep its toolbar.

**Decided.**

- **A picture per pane:** the shell asks each shown Safari pane's copy for its page's picture (`hostPicture`, `whole`),
  one after another, `coverPageWait` for one, twice that at most for several (`takeCoverPage`, the engine's host of each
  window, `HostEngine.id(ofWindow:)`). `CoverPage` holds them back to front, each at its own window's frame; it covers
  when every hole lies inside one of them. A window that isn't a Safari page's, a picture refused or late, or anything
  shown changed meanwhile: no cover, as before. The cover then holds the whole of the pane's ask and show (Safari's own
  Space for it, its toolbar made again, its entry), Margin's live page on it, with no 1.7 s limit.
- **A bare freeze renewed at a quiet moment:** where there's still no cover, a show's freeze held 0.8 s or more (or let
  go by its watchdog meanwhile) is let go and taken again at once (`renewFreeze`) after Safari's toolbars were made again
  and as a new tile is placed, only with Margin's Space current, the show's own freeze the only hold, nothing quitting.
  The screen then shows what it held, Margin's loader a moment on. Never while Safari's own Space for a pane is current:
  that would be what's seen.
- **No wait for a toolbar that stays:** a rebuild no longer waits for the windows a rebuild before left with their
  toolbar (a profile not pinned).
- **Said:** the freezer's watchdog reveal is logged with how long it held, and a show's line says when its freeze was
  let go by the watchdog before the end, not "under the freeze".

**Checked.** theme-cover-tests "screen cover: a split's pictures …" (the holes covered only inside the panes' frames;
both drawn under Margin's, opaque, Margin's own between them); pane-tile-tests "bare (on its Desktop / born in its own
Space): a pane's toolbar made again in 1.0 s under its show's bare freeze …" (no freeze over 1.7 s; renewed after the
rebuild, or as it's placed when born in its own Space; nothing renewed for a quick one; both fail without the change).

**Left open.** A pane whose split shows a window that isn't a Safari page (an app beside Safari panes) still has no
cover: no picture can be taken of it. Its show relies on the renewal, and a pane Safari opens in a Space of its own is
seen until it's placed there.
