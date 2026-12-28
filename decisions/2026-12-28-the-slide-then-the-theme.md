# The space slides in first, then its own theme comes in over the whole window (`feat/space-switch-blend`, 2026-12-28)

Tirth: "i liked the space switching animation we had earlier where it first switches to the same space theme user is in and then
smoothly transitions … we just needed to make it smoother and efficient."

Replaces [the next space in its own theme](2026-12-27-the-next-space-in-its-own-theme.md) and
[the next space as one solid window](2026-12-27-the-next-space-is-one-solid-window.md). The drawing made ahead, compared with what comes
after, is theirs and stays; how it moves is written here.

**What was wrong with the earlier way.** The slide was right. After it came a wait: the fingers, a picture of the window, the new
theme read and drawn under it, and only then the change.

**Decided:**

- **The slide is the one within a theme**, whatever the next space's theme: its names, icons and colours in the theme on screen, the same
  distances and spring, favorites and frame in their place.
- **Its theme comes in as the slide ends:** from the last twentieth of the way, over 300 ms, the whole window at once (`ui/next-space.ts`). It's
  the drawing made ahead, so nothing is read or drawn then: its opacity is the browser's to run.
- **The page card goes from one theme's place to the other's** in those 300 ms, its corners too: one opening cut in both drawings, at whole
  points, the app's window following it as it follows a drag of the sidebar's edge. The shadow round each card fades out at the start and in at the
  end, or it stood where the card no longer is. A split's panes each go to their own place.
- **The space left isn't drawn again under it.** The slide's end is held until the new theme is whole; drawing the list anew in the middle of it held
  the card still for as long.
- **It turns back from as far in as it is:** another swipe begun, another space shown, its space deleted or given another theme. In a run of swipes
  only the last space's theme comes in.
- **What floats over the page** (the command bar, a menu, the sidebar out) is in the drawing too and never cut: the card doesn't move then, only fades.
- **A press on it does what's seen there**, never what the page under it has at that place.
- **The other ways in Settings are the same with another way in**, so none waits any more: the circle grows over the page, Off changes at once with the card
  still going to its place, the effects take the picture apart over the new theme, whole under it from the start (the card moves once half of it has
  come apart, as before; the picture is taken 60 ms after the slide's end, its last frames drawn, or the sidebar stood 14 points beside its place in it). "With the slide" is called "Smooth blend"; saved as `fade` still. An effect
  plays to its own end: what ends early is only one another space, a size or a hand on the list takes the place of.
- **Less motion asked for:** no slide, a fade of 150 ms, the card in its place at once.
- **To a split** the space lands first, as within one theme (the app puts its windows only where the page has laid out its panes), and the theme waits for
  them (0.45 s at most): the app holds the whole screen still while it lays one out, and a blend begun before that stood, then jumped. **To a space in the other light or dark** the app is asked with a tenth of the way to go:
  the window turns to it all at once.
- **What it costs.** Two drawings kept, as before, made while nothing goes on, and none after two minutes with nobody there (made again as the pointer
  comes back). A touch makes nothing for them any more. The page area is told to the app as it moves, no longer with the request for a space.
- Margin.app on the Mac only. On Windows a switch is as it was.

**Tried:**

- The slide's colour followed to its very end while the theme came in: each step is a style change of the whole theme (7 to 8 ms in Chromium, about 16 in
  Safari's engine on a busy Mac), and the last twentieth isn't seen under the blend.
- The space landed in the middle of the blend, as within one theme: that one drawing stopped the card for about 60 ms.
- The drawing painted a little early, at an opacity of 0.001 instead of 0, to take the first long frame out of the blend: no difference.

**Not there yet:** a frame of the blend takes 17 ms, but about one in each switch is long, where the blend begins, in Safari's engine without a screen (measured beside
the solid sheet on a very busy Mac, 95 % of its frames were under 92 to 151 ms, the sheet's under 29 to 59). The cuts, the card's shadow and the app's following aren't it. To be measured
on the real screen and on a quiet Mac. (Found since: [what a frame of a slide costs](2026-12-28-what-a-frame-of-a-slide-costs.md).)

Tests: tests/theme/next-space.test.ts (every frame read with the page's clock held), tests/next-space.test.ts. To look at it frame by frame:
`node tests/theme/film-spaces.ts --from arcadia --to luna`. Its frames' times: `node tests/theme/bench-motion.ts --spaces`.
