# A space's slide shows across the sidebar's whole slot (`fix/swipe-whole-slot`, 2026-12-09)

2026-12-09. Tirth, swiping between spaces in Neubrutalism: empty cut-out strips in the sidebar. The slide was cut
at the edges of the swiping part (`overflow: clip` on the `m-swipe` element, behaviors/swipe.ts). In Arcadia and
Material that part is the whole sidebar, from the window's edge to the page card. In Neubrutalism and Pixel it's a
column inside the window's frame and gutter: the rows stopped 10 px (Pixel 16 px) short of the window's edge and
10 px (Pixel 18 px) short of the page card, with an empty strip of ground each side.

A theme now says how far past its swiping part the slide shows: `--m-swipe-bleed: <left> <right>` (px). The swipe
then cuts it with `clip-path: inset(0 -right 0 -left)` instead of `overflow: clip`, and puts both back as it ends.
Unset, it's cut at the part's edges as before.

| theme | where | bleed |
|---|---|---|
| Neubrutalism | beside the page | `var(--frame) var(--gutter)`: the window's edge to the card |
| Neubrutalism | out over the page | `10px`: its panel's padding, out to the panel's border |
| Pixel | beside the page | `var(--gutter) var(--gap)` |
| Pixel | out over the page | `0px` (its column is the panel) |

Arcadia, Material and Liquid Glass are unchanged. Liquid Glass's column is its own glass panel, and the slide is
rightly cut at the panel's edge.

The space-blend theme test checks, for each theme in both engines, where the held slide is cut. Beside the page:
the window's edge and the page card, or the theme's own panel. Out over the page: the panel's inside. Nothing stays
cut once it's settled. Without the change it fails for Neubrutalism and Pixel: cut at [10, 266], slot [0, 276].
