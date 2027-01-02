# A split's divider moves its windows live (`feat/windowed-trial`, 2026-12-24)

Supersedes [2026-12-21-split-resize-preview.md](2026-12-21-split-resize-preview.md): the divider moves the panes live, smooth and without
flickers. The preview (its guide, outlines, dimmed panes and "Release to resize") is gone, on the page and in Margin.app. A
divider goes the way the sidebar's edge does: `split.resizing` on, every frame's layout to the engine, off.

**Why it was rough before.** Not the apps: asking one for a size takes 0.3 ms. One step was told to Margin's window by each
window in turn (asked for, there, its bounds read), and each telling cut the holes, coloured the grounds and placed the button
covers again, with several calls to the window server: about 20 times a frame with four panes. The windows came at 20 frames a
second, up to 85 pt behind the divider.

**Now**

- The engine tells a step once for all its windows, before the first is asked for (`HostEngine.going`,
  `MarginWindowController.windowsGo`). What's told after that is drawn once, at most every 7 ms (`holeSoon`, `stepHole`), and a
  window's bounds are read once for all of it (`boundsNow`). The covers' hits are said when the drag is over: it has the pointer.
- The windows wait 12 ms for the page's own drawing instead of 100 (`HostEngine.onScreen`; also the sidebar's edge).
- What each window's colour fills beside it ends at the divider as the page has it, not midway between two windows that are
  late (`followShares`): no strip of one app's colour shows on the other's side.

**Filmed**, four apps, the divider swung 260 pt and back in 1.6 s: the divider moved in 80 of 108 frames (47–53 before), and in 2
of them a strip at most 10 pt wide was seen on the wrong side (in 84, up to 52 pt, with the old wait). A step takes Margin 1.7 ms.

**The arrow of the other pane.** With one pane opened by its arrow, the other one is narrower than its app but got no arrow until
the divider was dragged: whether it could open was worked out from the split's own ratios, not from the sizes on the screen.
It's read from what's on the screen now, so the arrow comes with the move. Pressed, it opens that pane; where both fit at the
split's own sizes, the split goes back to those.
