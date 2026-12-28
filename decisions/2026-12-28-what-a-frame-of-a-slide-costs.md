# What a frame of a slide costs, whatever the number of tabs (`perf/ui`, 2026-12-28)

A swipe between spaces, the Library's slide and the blend into another theme each did work that grew with the list, or
with the window, in every frame. How they look hasn't changed; the way they're drawn has.

**Found, for the long frame where the blend into another theme begins** (each layer and how often it's painted, asked of WebKit's inspector; its
processes sampled): the time went in painting, in WebKit's own process for it, and the page waits for that before its next frame.

- An open folder's icon was turned in three dimensions. That makes a layer in WebKit, and in the copy of the space sliding in every row after one
  became a layer too: about 160 in a crowded space, all painted again as the blend began. The same turn is written flat now
  (a sixth of a point off at the most). **No 3D transform in a row.**
- The new drawing was painted whole again for every step of the card: the color under it was part of it. It's a layer of its own under it now, and
  the opening is always there, whole at first: a shape added or taken off paints the drawing anew, another shape doesn't.
- It's painted ahead (`warmUp`), out of sight, while the pointer is over the sidebar: one at the most, gone 1.5 s after the pointer.

**Decided, for the slides:**

- **Margin draws both grounds** (`m-space-blend-drawn`), one over the other: a frame changes one
  layer's opacity. Mixed in the theme, each step styled every row anew and painted the window. What isn't the ground (the
  words' trace of the space's color in the bars) goes over as the space lands, or half way where light turns dark; the dots of the
  window's buttons, which are the ground's color, follow it. The themes still mix it themselves in a split, for Liquid Glass's
  lights in the space's color, in a look from a space with a background to one without (its stripes come and go with it), and
  every imported theme, in fortieths of the way.
- **What changes stops at the parts that move**: Arcadia's sheet says it again as a constant inside them. Making the variables ones that aren't
  inherited (`CSS.registerProperty`) would do the same, but for every theme at once and for good: one that reads
  `--m-swipe-offset` further in, as the README lets it, would stand still.
- **The Library** draws only the rows in view while it slides, the rest 120 ms after. What takes the pointer is read as it begins
  and once it rests; the scroll arrows wait for its end.
- **The neighbours' copies** are made again after half a second without a change; in the first second and a half in a space, at once.
- **The bar's mark and the ring** round a split's focused pane come with the blend: the mark is set in the old drawing as the blend begins, and
  the pane's edge is left out of the opening.

**Tried:** the whole page a layer of its own from the start, so it isn't made one as the blend begins: no difference worth 20 MB.

Tests: tests/theme/slide-cost.test.ts. Milliseconds: `node tests/theme/bench-motion.ts --slides`.
