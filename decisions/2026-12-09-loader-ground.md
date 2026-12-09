# While an item opens, the ground under the page area is its loader's colour, not the frame's (`fix/loader-ground`, 2026-12-09)

2026-12-09. Tirth's recording (a swipe from a Neubrutalism space hosting Notes to a Pixel space whose Safari tab was
still opening, ripple): as the swipe landed, the page card went black for two frames, then the cream card, then the
effect. He took it for the switch spilling its ground.

What it was: as the page leaves `shown` for `loading`, Margin.app closes the hole at once (so whatever the engine does
next is behind it) and fills the page area with the ground's colour (`MarginWindowController.placeHole`: no hole, the
panel's own background). That colour is the one most of the page card's corners have (host-app.ts `cornerFill`, core
`fill::ground`). That suits around a hole, at the card's rounded corners. Under the whole page area it's wrong: at
Neubrutalism's corner point its border shows, so the colour is its ink (`#1d1b16`). The page draws its loader over it
a frame or two later, after it has heard the state, and that's the two black frames.

Now the page also reports what its loader draws (`under`, ui/runtime.ts `pageLoaderColor`: the theme's
`<m-page-loader>` background, or its first part's, when opaque enough; null otherwise). It goes with the layout, beside
`fills`. A report that leaves it out keeps the last one, as `fills` does. During a theme switch's card motion, each frame
carries the new theme's colour. The core's page (`page/mod.rs place_hole_now`) uses it as the ground while it's
`loading` and hosting. In every other state, and where none is said, the colour stays the frame's as before. The
first frames after the hole closes are now the colour the loader then draws over them: Neubrutalism's sheet, Pixel's,
Arcadia's card.

- Only `loading`. Elsewhere, minimized and outside draw their card faded over the ground, a look the frame's colour
  gives today. Not changed here.
- A quiet loader (the open-tab wait, session/quiet_loader.rs) draws the item's own page colour over the loader. Before
  that frame, the loader's colour now shows instead of the frame's.
- Checked: core tests (the report read alike by `from_geometry` and straight, the random reports with `under` too; the
  ground loading, shown, not said, not a colour); the app host keeps it like `fills`; the theme test of the page card's
  state now also checks that each built-in theme's loader draws the colour it says, over most of the page's place.

Seen on screen first (Margin.app installed from main, 60 fps captures of the display, a space switch by the dev hook,
Neubrutalism ↔ Pixel with cloth): the card's edge clean through the effect and the card moving smoothly. What the
recording had, and these didn't, was the destination still opening. The blank frame a Safari window shows as it
comes in (WebKit's own first frame) is not this, and is left as it is.
