# In a small window everything is drawn within what room there is, and nothing saved changes (`fix/ux-page`, 2026-12-29)

A window is made smaller often: half a screen beside another app, a smaller display. What was saved in a large one stays saved.

- **A split keeps its panes.** Shown where a pane can't have its 220 pt, a pane used to be taken out of the split, in the library
  too, with only a toast. Now only a pane just being added leaves for want of room. One that was in the split stays: the panes end at the
  page's edge, each with its part of the room (`behaviors/split.ts` `floorCss`), one whose window finds no room says so in its place
  and is tried again whenever the split is shown. Which pane is just added is known by the request: only `showSplit` adds one. A
  split shown by an item of it, as ⌘Z does after it was separated, is whole, though one pane alone was on screen.
- **One pane at nearly full width is one press away.** A pane's arrow (docs/FLEX-SPLIT.md step 1) was gone where the panes had
  less than their 220: it opens one there too now, the others a strip each with an arrow of their own. Never by itself: the panes
  a person arranged stay as they are till they press it. A narrow pane's bar keeps its options and its close to the last.
- **The sidebar takes at most 45% of the window** (`theme-schema.ts` `SIDEBAR_MOST`, never under the theme's least). One
  dragged to 500 in a large window is as wide again there. A press on its edge that moves nothing saves nothing.
- **The card in the page's place is one stack** (its picture, its words, what to do and the button; `runtime.ts` `stackRestore`). The
  picture stays where the loader had it while there's room, so it doesn't jump as a load fails; what to do starts
  under the words' last line; too short a page, and all of it goes up, the button always in sight. Its words are read whole, up
  to three lines.
- **The site's panel** opens over its button where it doesn't fit under it and there's more room over it, decided once as it opens. It
  stays open over what's changed in it (a pin, Developer Mode, Picture in Picture), the row pressed still under the pointer, so a
  second press takes back the first; Back, Forward and Reload, which Developer Mode adds over the rows, come the next time it's
  opened. Turning the toolbar itself on or off still closes it, its button moving with the bar.
- **⌘Z takes back a split separated, arranged or turned** as it does the library's other changes. How its panes lie (their order,
  axis, tree and shares) is put back as one, also with a divider moved since: that's part of the arrangement taken back, and no
  change of its own. Field by field, one drag kept the whole arrangement.

Left out: the page's place in the middle of the window for the card's stack (the picture would move as a load fails).
