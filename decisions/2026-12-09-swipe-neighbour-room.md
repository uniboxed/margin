# The space sliding in is one whole slot away (`fix/swipe-neighbour-room`, 2026-12-09)

2026-12-09. Follows 2026-12-09-swipe-whole-slot.md. Tirth, after it: swiping, the space coming in sat right against
this one. Its "10 tabs" ran into this one's name, and the two Clear buttons touched. Behaviors/swipe.ts put the
neighbour's copy one swiping-part width away: Neubrutalism 256 px, Pixel 252 px. In those two themes that part is
exactly as wide as its rows, which left no room between the spaces. Until #191 the cut at the part's edges hid it.

Now the neighbour is one whole slot away: the part's width plus its `--m-swipe-bleed`. Each space is its own page,
with as much room from the next as it has to the window's edge and the page card. It's never closer than 16 px
(`SWIPE_GAP`, Arcadia's own: its sidebar's padding) to the moving parts' widest extent, their shadows included. The
offset a swipe settles at is the same distance, so the copy lands exactly where the space is drawn.

| theme | before | now |
|---|---|---|
| Neubrutalism | 256 | 276 |
| Pixel | 252 | 286 |
| Arcadia, Material, Liquid Glass | 260, 280, 264 | unchanged |

The space-blend theme test checks, for every theme in both engines, that the copy is a whole slot on, part for part,
and at least 16 px clear. Without the change Neubrutalism and Pixel fail: 256 and 252 px, against 276 and 286.

The same fingers now go a little less far in Pixel, whose slot grew most. In WebKit the ground's check at about 20%
alpha then read 4 levels off in blue: a colour stored premultiplied by its alpha and read back at 54/255 is ±5 a level.
That check now compares the premultiplied colour, within 1.5 of a level; it passes at 0.26 as before.
