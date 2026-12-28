# A quicker start: three waits side by side, and one fewer (`perf/shell`, 2026-12-28)

Opened by hand, Margin took 1.4 to 2.0 s to show. The log of one start: its page asked for at 434 ms, that page's process there at
699, Margin's own Desktop at 1027, the page drawn at 1121, the window shown at 1368. The page and the Desktop each waited for work
they don't need, and the last quarter second was a second drawing of what was drawn already.

- **The page first.** Its web view is made and its page asked for as soon as the library is read (whether its JavaScript is
  compiled is a setting), before AppKit's launch, the session and the window (`OverlayPages.loadsAhead`). What it says meanwhile,
  its hello, waits for its window. Only for a start that shows a window: one in the background or for a link makes none, so
  `2026-12-05-no-warm-start.md` stands. (Tried: an empty page to start the process before the content rules are looked up. No
  sooner.)
- **Its own Desktop before the session.** Asked for as Margin's window is (`Shell.asksDesktop`); the cover's fade goes on while the
  session and the window are made. In the same turn, so nothing it says can come before there's somebody to hear it. After the
  permission is asked for and after another Margin still quitting is gone, as before.
- **The first drawing is enough.** The page says at which size its first frame was drawn. When that's the size the window has over
  the display, it's shown then; else a new drawing is asked for, as before. Whatever it was told since is still waited for.
- **Margin's own themes are cleaned as it's built** (`theme.<id>.clean.json`, 9 MB for all of them): 45 to 90 ms of the page at each
  start, and again at the first switch to each space's theme. The app says the result beside the package, and only for a package that
  is, word for word, one of its own files: the package can't claim it. Any other theme is cleaned at every load, as before, with
  nothing kept: a stored "already clean" would weaken that check for little.
- **The log says each wait** (`start +N ms`): its own Desktop asked for, there; its window over the display; its first frame asked
  for, or drawn at that size already; its page's word. And, once: how long its theme's reading, its layout and its frames took.

Not tried on the real screen by this branch. To compare: `its own Desktop there`, `its page drawn`, `its window over the display` and
`its window shown`, ten starts each way.
