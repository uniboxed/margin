# While a space background shows, a split's gaps and its panes' inner corners show that background, not a flat colour (`feat/arcadia-library`, 2026-12-20)

Asked (Tirth): the gaps between a split's windows should show the space's own colour and texture, as the frame does. They looked like a solid colour, and the corners behind the stacked pane's toolbar looked square.

Found: the corners were already round. Two things painted a flat colour over the grained background layer:
- each theme's divider colour (Arcadia's `var(--frame)`, which is `--m-bg` under a background; Neubrutalism's and Pixel's `--m-bg`);
- each pane's inner-corner mask (`m-pane::before`, `--m-pane-ground`).

That flat patch met the grain in a straight edge, which looked like a square corner. The masks were needed because Margin.app's ground holes are square where two panes meet: the core rounds a hole only on the page card's corners (`hole_radii`).

Done:
- **`ui/render.ts`.** While `m-background` is on the root, no divider colour and no `--m-pane-ground` (`!important`, over every theme). The exception is a slide to a space with no background (`m-space-blend-appearance` without `m-space-blend-background`). There the theme's ground comes in over the layer, and the gaps take it with the rest of the frame.
- **`ui/background.ts` `roundAtPanes`.** The background layer rounds each pane's window hole itself:
  - a hole belongs to the pane that covers most of it, so a window a frame behind a drag still counts;
  - each corner the core left square takes the pane's computed radius;
  - the top corners stay square under the pane's own bar (`m-tools`), because the card continues up over the bar;
  - a hole that no pane covers keeps the corners Margin.app gave it.
- **`ui/render.ts` `View.measurePaneCorners`.** Gives the panes as drawn. The runtime passes them to the layer, which reads them only while a background shows and a split has holes.
- **The page side only.** The core and Margin.app's native ground holes are unchanged. The layer sits above the hosted windows, so its rounded cut covers their square corners.

Checked:
- `tests/ui-background.test.ts`: the corner rules.
- New `tests/theme/split-background.test.ts`: all five themes, in WebKit and Chromium, with the toolbar on and off. It checks:
  - no divider colour or mask ground while a background shows;
  - the theme's colours come back without one;
  - the window shows inside its hole;
  - the inner corners are background (round), and square under a bar.

  With the rounding taken out, the corner check fails.
- Live on the Mac, a split of three (two side by side, one stacked) in Arcadia:
  - with the toolbar off and on, every gap and inner corner is grained and round, the stacked bar's corners included;
  - during a live divider drag the gap stayed clean grain, with no window peeking in;
  - the split was put back to its own sizes, and the toolbar left off.
