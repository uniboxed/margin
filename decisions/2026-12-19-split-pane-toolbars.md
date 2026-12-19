# Each pane of a split has its own toolbar; with the toolbar off, the sidebar shows the focused pane's (`feat/arcadia-library`, 2026-12-19)

**Asked (Tirth).** "If the toolbar is on, every split window should have its own toolbar on top. If the toolbar is
off, whichever is in focus should be shown." Before this, a split had one page toolbar across all its panes, and each
top pane a 12 pt strip under it (Margin's cover over the rest of Safari's toolbar; Arcadia's 52 − 40). The strip's
title and site were cramped in it.

**Tried first: panes as full-screen tiles side by side.** Tirth asked why a split isn't the full-screen tiles a single
item is, only resized. The hosting lab (`tools/hosting-lab/run.sh --group-side`) tried it on a test display. Margin's
group puts every guest in one frame (negative spacing), and only the divider next to the base tile moves on 26C62. A
positive spacing and a divider moved with other spacer arguments (`SLSSpaceMoveSpacersToPoint(…, 2, 0, …)`) did put
two guests side by side (209 and 699 pt, an 8 pt gap). But the same move took the base tile, Margin's own window, out
of the group, and the restore then lost two guests as well (6 tiles to 3; the test display removed, Spaces and
displays as they were). Margin's window leaving its own group can't be risked, so panes stay window-mode windows with
their toolbar under Margin's window.

**Decided** (behaviors/toolbar.ts):
- **The toolbar on:** one bar over each pane's column. A top pane's bar runs from the page area's top, the room the
  toolbar keeps there, down past the strip (44 pt in Arcadia, the strip's 12 in it). A stacked pane's bar covers the
  band above it, but a gap's height at the band's top. The focused pane has the live bar. The others have the same
  bar drawn for their own page (`m-face`: back, forward, reload, the address, copy, site controls). A press on one
  focuses its pane (`split.focus`), then does what was pressed once that pane's tab is in front (forgotten after 3 s).
  A press on the bar itself, not on a button, only focuses its pane.
- **The toolbar off:** no bar over the panes. Tirth, after the first try drew the focused pane's bar in its strip:
  "when toolbar is off, we are showing it on the sidebar right so in the sidebar we show the info of focus pane". The
  sidebar's address and site controls are the tab in front's, which in a split is the focused pane's
  (`split.focus` activates its tab; a press on a pane's page does too), so they follow the focus as they do for a
  single page. Each pane keeps the strip Margin draws over Safari's toolbar, with its title and site. A developer
  site in front still gets the one bar above the page area, as before.
- **Drawn as one card:** the bars lie under the panes (z 0), and a pane with a bar has its mask and Arcadia's focus
  ring extended up over it (`--m-tools-above`), so the ring goes round bar and page together. The strip's own cover is
  hidden under a bar. A band under a bar loses its title and grip, and the bar lets the pointer through to the divider
  except on its buttons, so the band can still be dragged.
- **The strip follows the page's own top.** The strip is the band past the page area's top inset, so turning the
  toolbar off or on moves it (12 pt to 44 in Arcadia). Margin's window told its page only when the band changed, so on
  the real Mac the toolbar turned off over a split left a 12 pt strip drawn where a 44 pt one was. Margin's window now tells its page again, and places its windows again, whenever a layout
  of its page moves the strip (MarginWindowController `followStrip`).
- Placed after the split's panes are drawn (the toolbar's `afterRender`, the behaviour now after the split's and the
  covers'), and again as panes and the page area are resized (a ResizeObserver, re-observed only when what it watches
  changes: a new watch reports at once).

**Checked.** tests/theme/pane-toolbars.test.ts, Arcadia and Material in WebKit and Chromium: a bar per pane over its
column, from the page area's top to its pane's, then down past a 12 pt strip, the strip's cover hidden under it; a
press on the other pane's reload focuses it and then reloads it, and the live bar moves there; the toolbar off draws no bar over
the panes with a 12 or a 44 pt strip, the panes where they were, and the sidebar's address and site controls are the
focused pane's, following the focus to the other pane; stacked, the lower
pane's bar over the band, pointer through, the band marked. margin-window-tests "page strip: it follows the page's own
top…" (the toolbar's room gone: 44; back: 12). The theme tests that use the toolbar or splits all pass
(426).

**Left open.** A stacked pane that isn't Safari has only a plain gap above it, so no bar of its own with the toolbar
on; while it's focused the page's one bar is drawn as before.
