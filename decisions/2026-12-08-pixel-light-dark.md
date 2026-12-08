# Pixel is a light and a dark look, calm: "Paper arcade" and "Quiet night" (`feat/pixel-light-dark`, 2026-12-08)

Tirth picked two new looks for the built-in Pixel theme from the prototype canvas: `PixelPaper` ("Paper arcade") as its
light look and `PixelNight` ("Quiet night") as its dark one. Until now Pixel was dark only. He described the old one as
"ugly, big letters, not smooth": Press Start 2P and Pixelify Sans at sizes that cut tab titles off early, a "WORLD 1-1
PERSON… ×200" header, a big bordered panel round the sidebar, and few transitions.

What Pixel is now (`app/shared/ui/themes/pixel/`):

- **Two looks, the system's mode choosing**, done as Arcadia does: `color-scheme: light dark`, colour tokens on the root
  swapped under `@media (prefers-color-scheme: dark)`. Text tokens are kept apart from line and shadow tokens, so the
  hard shadows stay near-black in the dark look while the text turns light. Light: a cream ground `#F3EEE2`, ink
  `#2B2340`, secondary `#6B6380`, white panels with a 2 px ink border, an ink drop shadow. Dark: `#1D1B36`, text
  `#ECEAF7`, secondary `#9C98C2`, `#121029` wells with a 2 px `#35315E` border, a `#0D0C1F` drop shadow. Both with a
  faint 16 px dot grid.
- **Calm type.** Pixelify Sans for what's read (tab titles 14 px, the space's name 15 px / 600). Press Start 2P only for
  the tiny labels at 7 px: the world tag, the tab count, TODAY, chip numbers, keys, small buttons.
- **No panel round the sidebar.** It sits straight on the ground. Rows are 28 px. Hover shows a faint wash with the ▶
  shown faintly. The row shown gets a fill (dark `#2D2A52`; light a white "key" with an ink rim and a darker bottom
  edge), and the ▶ in the space's colour slides in.
- **Notched corners.** Rows, fields, chips and buttons get a 2 px stepped `clip-path`; on rows only where they paint
  (hover, shown), so 200 resting rows carry no clip. A floating panel (menu, palette, editor, notice, prompt, picker,
  chrome card, the sidebar out over the page) gets four hard box-shadows for its notched border and four more for a
  notched hard shadow, with no clip, because a clip would cut the shadow off. The page card gets a stepped 2 px + 4 px
  hard shadow at its bottom right. Its corners stay square: the page's own window is under them, and the card is
  reported with radius 0, as before.
- **Stepped motion**, `steps(2)` at about 120 ms, on background, colour, opacity and transform only. Playing-audio
  bars scale, they don't grow. Reduced motion stops all of it.
- **The space's colour as an accent** is mixed so it reads. In light it is deepened toward the ink (50 % for the ▶ and
  arrows, 3:1; 40 % for the world tag's words, 4.5:1 against every colour in Margin's palette). In dark it is lifted
  70/30 toward white. Chips and the page meter keep the raw colour. Chip numbers are always `#1D1B36`: Margin's palette
  is mostly bright, so dark numbers read on more of it than the prototype's white did.
- **Contrast.** All text is at least 4.5:1 in both looks. A sleeping tab's title uses the secondary ink (the
  prototype's `#8C849E` was 3.1:1 on cream). Danger words are `#C42039` in light and `#FF5C7A` in dark.
  `prefers-contrast: more` makes secondary text and lines stronger.
- **A space's background** (`[m-background]`): the ground and the dots give way, and the card keeps only its stepped
  shadow. The sidebar's words take Margin's `--m-fg` / `--m-fg-2` / `--m-hover` / `--m-selected` / `--m-accent`, and
  its panels (address, mini player, splits) take the background's appearance (`m-appearance`), not the system's. Out
  over the page with a background, the sidebar is a card of `--m-bg`.

What was kept on purpose:

- **The geometry**: 16 px gutter, 18 px gap, a 252 px sidebar. The behaviour tests that pin the page's box are unchanged.
- **Still cursors at rest**, which the prototype doesn't have. Pixel's cursors stand still because a blink kept the
  sidebar repainting and cost WebKit's GPU process about 57 MB (2026-11-29). The address's block cursor blinks only
  while the address is pointed at or focused, and the launcher's only while its field has focus.
- **Today's markup**, with every binding, part and accessible name. `theme.html` changed only for the look: no border
  class on the sidebar, the world tag "n-1" (the launcher's title screen keeps "WORLD n-1"), a 4 × 7 ▶, the
  prototype's 8 × 7 toolbar icons, and a plain library icon instead of the coloured chest.

The tests in `tests/theme/pixel.test.ts` that pinned the old look's values were changed to the new ones: the world tag's
text, the space name's case and font, the sidebar's panel, the row shown, the sleeping title, the border and ground
round the page box, the menu, the prompt title, the select, the loader's ground, and "one look in both modes". That
last one became "two looks" with both sets of values. No behaviour assertion was removed.

Two cross-theme tests needed something too:

- `tests/theme/nested-indent.test.ts` holds each theme's absolute row, icon and title positions as a baseline. Pixel's
  line was measured again, because the sidebar no longer has a padded panel round it, so everything sits 10 px further
  left. The positions are the same in Chromium and WebKit. The steps between levels are checked as before.
- `tests/theme/pane-ring.test.ts` asks that a focused pane's ring stand out from the ground. Pixel's ring is now four
  hard shadows in the focus colour (`#2F6FDB` light, `#FFEC27` dark) and nothing else, so the test's colour reading
  gets the ring and not the card's dark drop shadow. No test was changed for this.
