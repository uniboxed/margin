# With the toolbar on, each split pane and its bar are one card: the focus ring, edge and shadow go round both (`feat/arcadia-library`, 2026-12-20)

Asked (Tirth): the focused pane's colour should run round its toolbar and page as one section, not stop beneath the toolbar, and every split window should have the same shadow and border.

## What was wrong (the real Mac, Arcadia, toolbar on, a tab split in three)

- **The ring under a stacked pane's bar.** Arcadia's ring (`m-pane[m-focused]::after`) already reached up over the bar (`--m-tools-above`). A top pane's bar lies under the panes (z 0), so its ring was drawn over it. A stacked pane's bar lies over its band (z 1, after the panes), so its ring was drawn under it and showed only beside the page.
- **No shadow beside the bars.** Every theme draws a pane's edge, ring and shadow as the `box-shadow` of the pane's own box, and the bar lies outside that box. Pixels beside a top pane's page were shadowed (177–190), those beside its bar weren't (205–216). Material's ring, Liquid Glass's edge, Neubrutalism's rim and Pixel's focus lines stopped at the bar the same way.
- **The page's shadow over the bar.** It fell up onto the bar's bottom: the white bar went from 255 to 238 over its last 14 px.

## Done

- **A pane with its bar is drawn above it** (render.ts `m-pane[m-tools]{z-index:2}`), so its ring and corner masks cover a stacked pane's bar as they do a top pane's.
- **Each pane's card** (`toolbar.ts` `card`): an `<m-pane-card>` from the bar's top to the page's bottom. It carries the pane's own computed `box-shadow` and corner radius, whatever the theme (user themes too). The pane's own box-shadow is taken off meanwhile (`[m-tools-card]`). The value is read with it back on, in the same frame, so the theme's focused or unfocused look is followed. It's hidden while panes move (`m-moving`), and gone with the bars when the toolbar is turned off.
- themes/README.md: `m-pane[m-tools]`, nothing new for a theme to style.

## Checked

- tests/theme/pane-toolbars.test.ts, Arcadia and Material in WebKit and Chromium, side by side and stacked, with Safari's toolbar and bare:
  - each pane's card runs from its bar's top to its page's bottom, with the pane's corners;
  - nothing is drawn on the pane's own box, and the pane is drawn above its bar;
  - the focused pane's card has its theme's ring or shadow;
  - the toolbar off: no card, the panes' own look back.
- The theme tests that use splits or the toolbar: 411 pass.
- The real Mac: the ring runs round the stacked pane's bar and page. Pixels beside the bar are now shadowed as beside the page (181–199 against 177–190). The bar is white down to its own 1-px line, with no shadow over it.
