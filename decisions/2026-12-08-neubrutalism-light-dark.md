# Neubrutalism is a light and a dark look, Soft brutal and Night ink (`feat/neubrutalism-light-dark`, 2026-12-08)

**What.** The built-in Neubrutalism theme was one look in both system modes (a cream and ink board, 3 px borders, 6 px
shadows, big heavy type). It is now two, from the canvas boards: light is "Soft brutal" (`Main.dc.html`), dark is
"Night ink" (`NeuNight.dc.html`). The theme follows the system's mode the way Arcadia does: `color-scheme: light dark`,
the dark tokens in `@media (prefers-color-scheme: dark)`, and a space with its own background picks the mode from
`m-appearance` (`[m-background][m-appearance="dark"]` takes the dark tokens; `="light"` keeps the light ones in a dark
system). Only theme.css, theme.html (the space's count, the folder count, the chevron, three bars for "playing audio",
the mini player's play key), theme.json's description, the README lines and the tests that pinned the old look
changed.

- **Light:** the ground a pale tint of the space's colour (`oklch(from var(--space) 0.9 …)`, a `color-mix()` fallback),
  dotted; ink #1D1B16, secondary #5B5647; 1.5 px ink borders and 2 px hard shadows on white controls (30–34 px); the
  space's name a 13 px Archivo Black label with a muted count; folders plain rows; tab rows 30 px, Space Grotesk
  13 px/500; hover a white wash; the chosen tab a white card lifted 1 px; the page card a 14 px corner and a 4 px shadow.
- **Dark:** ground #16151A with faint dots, text #F2EEE3, secondary #A9A397, controls #24232B with #3D3B47 borders and
  black shadows; the space's name, the chosen tab (with dark words) and the page card's shadow in the space's colour,
  raised to a lightness of at least 0.8 so the dark words on it stay above 4.5:1.
- **Labels on colour** (tags, chips, the mini player's letter) take ink or white from the colour's lightness
  (`oklch(from var(--on) clamp(…))`), so any space colour reads.
- **Motion:** 140–200 ms, `cubic-bezier(.2, .8, .2, 1)`, on transform, shadows and colours only; the playing-audio bars
  scale. `prefers-reduced-motion` stops every loop; `prefers-contrast: more` strengthens the secondary text and the
  hover wash (and, in dark, the lines).
- **Kept from before:** a notice is seen from its first frame (it rises, never fades in), the focused pane's ring
  changes at once (its edge measured against the gap, 3:1), and the preview card's bar is 52 px, over the card window's
  own toolbar.

**The page card's border is 2 px.** The boards draw it 1.5 px, but engines round a border's width when they draw it,
and Margin measures the drawn one: Chromium reads a 1.5 px border as 1 px at 1× and at 2× alike, WebKit as 1 px at 1×.
The loader, the launcher and the covers placed over the page with `calc(var(--frame) + var(--edge))` then sat half a
pixel off the page's box (the theme test's "over the page's place exactly" caught it). A whole 2 px is drawn as written
in both engines at any scale, so they meet. The small parts (keys, tags, the chosen tab's ring) stay 1.5 px, drawn as
the engine rounds them.

**Drawn the same once repainted (Chromium).** The background test's "gone again: the theme's own look, to the pixel"
caught three things Chromium draws a shade apart (one level of one channel, at rounded edges) when the sidebar's
scrolling list is repainted after a background or a space switch, though nothing in it changed:
- rows that change colour with the background: the rows' text and washes now come from the background's appearance
  (`m-appearance` picks the light or dark tokens), not from `--m-fg`/`--m-fg-2`/`--m-hover`; only the space's name takes
  `--m-fg`, as before this redraw. A light background in light mode repaints no row;
- a site's icon clipped inside a 1.5 px (or 1 px) rounded border: the icon's rim is 2 px;
- the chosen tab's 1.5 px rounded border: its line is an inset ring (`box-shadow: inset 0 0 0 1.5px`), the rows have no
  border, so their text sits where it did.

The chosen tab is lifted by `position: relative` and a -1 px offset, not a transform: a row's transform is Margin's,
for its slides (tests/theme/intents.test.ts reads the rows' transforms as `none` when nothing slides).
Found by repainting in a loop off screen and bisecting the theme's rules; each fix held in 8 or more runs.

**Tests changed (look values only):** `tests/theme/neubrutalism.test.ts` pinned the old board: folder heads without a
count, a white loose-pin card, 2 px tag borders in #111, the page at 291/19 with a 15 px corner, the #111 border pixel,
the cream loader card with a 3 px border, 6 px shadow and 28 px words, the peeking card 16 px in, and "one look in
light and dark". They now pin the new values (the page at 278/12, corner 12; the loader white, night in dark, a thin
border, a 3 px shadow, a 13 px label; the peeking card 10 px in) and that the two modes differ as the boards do. The
page's place also changed in `tests/theme/browser.test.ts` (and its "200 tabs" count, no longer a pill),
`tests/theme/behaviors.test.ts` (docked at 278) and `tests/theme/nested-indent.test.ts` (Neubrutalism's measured
indents, the step between levels unchanged), and the ink in `tests/theme/background.test.ts`'s corner check (#1D1B16).
Every behaviour check stays as it was.
