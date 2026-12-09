# A space of another theme slides in on that theme's own ground (`fix/swipe-theme-ground`, 2026-12-09)

Tirth: swiping to a space with another theme still didn't go to that theme's actual background colour and texture; it
worked for some themes and not others.

- **Why some and not others:** while it slid, the space coming in was drawn by the theme on screen (2026-12-08's
  "Between two themes"): that theme's formula for the space's colour, in its own look. A space with a colour came out
  as the theme on screen's version of it (Arcadia's mix where Neubrutalism has a dotted tint, Pixel's ground ignores the
  colour altogether). A space with none came out as the theme on screen's own default, which looked like nothing at
  all. Only as it landed did the real theme come in, with the cover and the circle.
- **What now:** in Margin.app's own window (a theme per space), a space of another built-in theme with no background of
  its own slides in on that theme's own ground. Margin draws it in its background layer (`ui/background.ts blend`),
  whole under the theme on screen, which gives way to it as far as it's come, through the rules every built-in theme
  already has for a space with a background (`m-space-blend-background` and its palette). The ground is the theme's
  colour for that space in its light or dark, Neubrutalism's and Pixel's dots, and Liquid Glass's three lights left of
  the page card (`ui/theme-grounds.ts`, the same formulas as each theme's style sheet). As it lands, that ground stays,
  whole, until its theme is drawn and this runtime goes (`held` in ui/runtime.ts), so nothing flashes back to the old
  theme's version before the cover. Another space asked for meanwhile lets it go.
- **Unchanged:** a space with a background of its own (Margin's layer draws that, the same in any theme), a space of the
  same theme, an imported theme (Margin doesn't know its ground: drawn by the theme on screen, as before), and hosts
  without a theme per space (a browser's pages).
- **Exact:** `tests/theme/theme-grounds.test.ts` holds each built-in's ground (colour, dots, lights) to what the theme
  itself resolves, light and dark, for no colour and two colours, in WebKit and Chromium. Browsers work an `oklch()`
  past sRGB unclipped through a `color-mix(in srgb, …)` and clip only as they paint, so `color.ts oklchExtended` does
  the same (Liquid Glass's third light was off by 33/255 when clipped first). The same file slides from Arcadia to a
  space of Neubrutalism: its ground under Arcadia's, which gives way, kept as it lands, gone with another space.
  `tests/theme-ground-table.test.ts` covers the table's rules (defaults, plain values, legible words).
- **Cost:** worked out once per slide (again only if the system's light or dark changes meanwhile); per frame only the
  slide's progress changes, as before.
