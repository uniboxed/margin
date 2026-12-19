# A split's Safari pane keeps its own toolbar under Margin's window, a strip drawn over it (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real screen, macOS 27.3).** A split's Safari pane is made the way the preview card is: on 27 it's
a normal Safari window in window mode (decisions/2026-12-19-card-window-route27.md), so it showed Safari's own title
bar and toolbar (52 pt) at the pane's top. Unlike the card (decisions/2026-12-19-card-toolbar-under-bar.md), a pane
has no bar of its own to lie under: above the page area there's only Margin's room (the page area's top inset, 40 pt
in Arcadia).

**Decided.** The covered route Windows has for Chrome and Edge (margin-core host/layout.rs `covered_strip`), on the Mac:

- **The band:** every layout of the engine (`applyLayout`), and a show or open of one host alone, tells Margin's window
  the band lying under it (`onBand`): Safari's toolbar room (`options.toolbarRoom`, 52 pt) while it hosts with
  full-screen groups and a split has a Safari pane, else none. Margin's window gives it to its page core
  (`margin_page_set_band`), whose strip is the band past the room above the page area (52 − 40: 12 pt); its page draws
  that strip as each top pane's bar (`hostStrip`: the item's title and site, the theme's `<m-chrome-bar>`), the panes
  and the hosted window's place below it.
- **The pane's window** is placed at its pane extended up by the toolbar's room (`tucksToolbar`, now a Safari pane
  too): its title bar and toolbar under Margin's room and the strip, its page in the pane.
- **The first layout:** its rects are the page's from before the strip (the page's new ones come after this layout),
  so the engine moves its top row as the page does (`HostLayout.belowStrip`: main's and each top pane's rect the
  strip's change lower and shorter, a stacked pane below them and a card as they were). Without it the pane was placed
  12 pt too high first, a failed place before the next layout put it right (3.3 s).

**Checked.** margin-window-tests "page strip: …" (the core's strip, the placement and panes below it, the page area
whole; `belowStrip`'s top row, the rest as it was, back up when the strip goes); host-tests "split pane: Safari's toolbar
room said to Margin's window, its window's toolbar above the pane below the strip…", "split pane: the split gone, no
band". On the real Mac (a card opened and closed first): the pane showed in 1.3 s under the screen's cover, no failed
place; each pane had Margin's bar along its top and no Safari toolbar; with the split removed the strip went and main's
hole was 280,74 again.

**Left open.** The strip is 12 pt in Arcadia: the bar's title and site are tight in it. A Safari main window in window
mode (the launch's fallback when its full-screen tile fails) still shows Safari's toolbar.
