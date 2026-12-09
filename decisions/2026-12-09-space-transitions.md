# Space transitions: the old theme taken apart, nine ways, chosen in Settings (`feat/space-transitions`, 2026-12-09)

Tirth: "do you think we can do different kind of animations when we switch from one to another space, like one like
thanos snap like sand transition and other like the prev space skin becomes like a cloth and a hand comes from macos's
camera plateau and removes the cloth. i need you to make a bunch of creative animation/transitions please"

- **Where:** a switch to a space with another theme in Margin.app's own window on the Mac, where 2026-12-08's circle
  played (the old theme is a still picture over the page, ThemeCover.swift, the new one drawn live under it). The card
  still moves as before; only how the picture goes changes. A switch within one theme has no picture to take apart and
  stays as it was; extending it to every switch would need a picture at each, a later step if wanted.
- **What:** Settings › Appearance, "Space transition", with a Preview button (the one chosen played over the window as
  it is): Circle (the default, as before), Snap (to dust, blown off from the left in blotches, Thanos's), Cloth (a
  sheet: a cartoon glove comes down out of the camera housing, the notch's middle on a Mac with one, else the window's
  top middle, pinches the top, and pulls it up into the camera, the sheet unhooking, draping and folding as it goes),
  Shatter (cracks out from the card, then shards thrown and falling), Burn (charring out from the card's edge, the edge
  glowing), Melt (running down in drips), Genie (sucked up into the camera, as macOS minimizes into the Dock), Page curl
  (peeled from the bottom right corner, its back pale paper), Pixels (blocks growing, then going one by one), Ripple
  (rings out from the card, the picture dissolving behind them), and Shuffle (any but the circle, never the same twice
  running). A haptic tick where something happens: the pinch, the snap, the glass cracking.
- **How:** CoverEffects.swift + CoverShaders.swift: Metal, the picture as a texture, one layer over the page where the
  picture's own was (swapped in the same Core Animation transaction as its first frame, the picture exactly, so nothing
  jumps). Full-window fragment shaders (burn, melt, ripple, pixels, curl), instanced 3-point cells (snap), a shard mesh
  (shatter), a grid mesh moved by its vertex shader (genie) or by a Verlet cloth on the CPU (40 × 27 particles, its folds
  shaded from how much it bunches, a depth buffer for where it overlaps itself). The shaders compile as text when Margin
  first needs them (~50 ms; the page asks for that, `cover` `warm`, as the cover goes up once a style other than the
  circle is chosen). The effect is cut out at the card as the circle is (Tirth, 2026-12-09: never over the card,
  only behind it). Where Metal isn't there, or a style isn't known, the circle; with Reduce motion, none (as before).
- **Cost:** while one runs (1-2 s): the picture's texture (~24 MB at 1512 × 982) and the layer's two drawables (~24 MB
  each), let go of as it ends; nothing kept between switches but the compiled shaders. Snap draws ~165 k small quads a
  frame, the rest a few thousand triangles or one full-window pass.
- **Windows:** no effects yet (its cover is a view transition): the circle, and the setting isn't offered there.
- **Tests:** the Swift unit run draws each style off screen: its shaders compile, its first frame is the picture to the
  pixel, half way it has changed, its last frame leaves nothing. `tests/space-transitions.test.ts` (the setting, shuffle),
  `tests/settings-form.test.ts` (the field, where it's offered, what it saves).
