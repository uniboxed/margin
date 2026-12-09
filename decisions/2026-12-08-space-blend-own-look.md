# A space sliding in is drawn as it will be once it lands: its own light or dark, the default colour for none, its background to and from none (`fix/swipe-ground`, 2026-12-08)

Tirth: swiping to a space in dark mode still changed the ground toward the light ground's colour, and a space with no
colour of its own (the theme's default colour and texture) didn't change it at all. The ground, and the copy of the
space coming in, now follow that space as it will be drawn once it lands.

- **What Margin gives the theme** (runtime `blendSpace`, themes README "A space sliding in"): `--m-space-blend` for every
  space coming in (before: only one with a colour of its own); `--m-space-blend-color` unset for one with none (the
  theme's default then); `m-space-blend-appearance`, its light or dark (its own, else the system's); `m-space-blend-past`
  past halfway; `m-space-blend-background` with its palette (`--m-space-blend-bg` and the rest) while its background is
  drawn. Only the progress changes frame by frame (as before); the rest is set once per space coming in.
- **Arcadia:** the ground is `--frame-own` (this space's, its own light or dark) mixed toward `--frame-to` (the one
  coming in's colour, or `--space-default`, over the near-white or near-black of its light or dark, or its background
  as one colour). The copy coming in (`.m-swipe-ghost`) has its own light or dark's text and fills from the first
  frame. What doesn't slide (toolbar, address bar, bottom bar) takes them past halfway, where both sets read equally
  well, not as it lands. (The copy's values repeat the root's light and dark; a test holds them equal.)
- **To and from a space with a background** (before: it changed only as the space landed): from none, its background is
  drawn whole under the theme's ground, and the ground (`--ground`) gives way to it as far as it's come; to none, the
  theme's ground comes in over the background the same way. With the sidebar out over the page, its panel's copy of
  the background lies over the panel's own fill, so the ground there is painted over it (`::after`) while that slides.
- **The system's light or dark** is said by Margin.app (`systemAppearance`): its web view draws in the shown space's own,
  so the page's media query isn't the system's when that space has one. Used for a space that follows the system
  sliding in, and for the Library's space cards (which had the same mix-up).
- **Cost:** no new per-frame work beyond the existing blend (one custom property on the root per frame); the background
  drawn under the ground doesn't change as it slides (no `will-change`, opacity 1), only the ground over it does.
- **Every built-in theme** (Tirth, after the first install: the ground changed sliding from Arcadia to Neubrutalism,
  never from Neubrutalism to Pixel and on; each space has its own theme, and only Arcadia drew the slide). Neubrutalism,
  Pixel, Liquid Glass and Material now draw it the same way, in rules that apply only while a space slides in
  (`[m-space-blend-appearance]`), so nothing changes at rest: the ground round the page card, its dots or lights, the
  docked sidebar where it's the ground, the sidebar out over the page and a split's divider go from this space's toward
  the one coming in's as far as it's come (`--ground-now`, `--float-now`), to and from a background as Arcadia's; the
  copy coming in is in its own colour and light or dark (each theme's tokens declared again on it, its `color-scheme`
  and `color`, which it would otherwise inherit as the root resolved them), the rest of the sidebar past halfway. Where
  a theme keeps its dark in a media query (Pixel, Material) the copy's dark is a copy of it, held equal by
  `tests/theme/space-blend.test.ts`, which also slides each of the four through Arcadia's cases in both engines.
- **Between two themes** (a space of one theme sliding in over a space of another): while it slides, the space coming in
  is drawn in the theme on screen (its colour, light or dark and background); as it lands, the theme changes with
  Margin's own cover and circle reveal, as before.
- **The app tests' stand-in extension** (`tools/app-tests/fake-extension.mts`) read a built-in's style sheet as written;
  Arcadia's, now over 256 KB that way, was refused, Arcadia drew as the fallback with its notice over the page card's
  corner, and the window-picture and pointer checks in `e2e-glue` failed. It now reads it as the build ships it
  (minified), as the real extension does.
- **Arcadia's source passes 256 KB** (about 263 KB as written, 215 KB as shipped). Per decision 2026-12-06 the limit is on
  what Margin ships (minified); the last test that sanitized a built-in's source as written
  (`tests/theme-guard.test.ts`, every built-in with nothing removed) now reads it as shipped, as the security suite does.
