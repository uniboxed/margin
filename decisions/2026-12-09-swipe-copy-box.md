# The copy of the space sliding in has its part's box exactly (`fix/swipe-copy-box`, 2026-12-09)

2026-12-09. Tirth, after #192: swiping to the next space, its Clear button sat nearer the page card than this space's
did, then jumped back as it landed. Behaviors/swipe.ts draws the space coming in as a copy of each moving part. The copy
was given the part's border-box width and height, but laid out with the part's own `box-sizing`. A part sized by its
content box, with padding, was drawn wider and taller by that padding:

| theme | head | list |
|---|---|---|
| Neubrutalism | +10 × 8 px | +5 × 5 px |
| Pixel | +10 × 8 px | — |
| one more theme | +16 × 6 px | — |

So the copy's right-hand items ("2 tabs", Clear) sat 5–10 px further right. When it landed, the real part replaced it
at the right size, and the items jumped back.

The copy now has `box-sizing: border-box`, so its box is the part's, whatever the theme's own sizing. Nothing else
changes and nothing costs more: it's one more property set when the copy is made.

The space-blend theme test checks, for every theme in both engines, that each copy has its part's width and height
and the same room inside: `offsetWidth`, `offsetHeight`, `clientWidth` and `clientHeight` all equal. Without the
change it fails in four places across the themes, as above.

Also in that test: the landed ground and panel are now read once their own transitions have finished. Neubrutalism's
page card changes its ground with `transition: box-shadow .3s`, and reading at once caught it part way, about one run
in two. That was the same failure seen once before this change.
