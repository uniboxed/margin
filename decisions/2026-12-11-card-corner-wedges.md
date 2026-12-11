# A theme switch never shows the new card's corners over the page (`fix/card-corners`, 2026-12-11)

Tirth (2026-12-11, a screen recording, Arcadia to Liquid Glass): "there is still border radius coming through in
liquid glass and god knows how many themes". He asked for it fixed generically, once.

**What the screen showed (full-resolution captures, Safari's window bounds polled alongside):** for the first ~0.5 s
of the card's motion, while the card was still at the old card's place (the hosted window there too, at 252 pt), a
second rounded corner stood inside the page. It had Liquid Glass's larger radius and its ground colour (e2e4f3), at
the new card's corners (269 pt), and was gone once the card had moved. It showed at all four corners. Liquid Glass's
right edge is nearly Arcadia's, so its two right corners showed just inside the old edge.

**Cause:** while the card moves, the new theme is cleared from the card in between (space-switch-motion.ts
`followCard`), so only the page shows there. The card itself was cleared except its own box, kept whole so that what's
inside the card stays drawn. That box was square. Every built-in theme draws its ground as the card's fill shadow
(`box-shadow: 0 0 0 100vmax …`). A shadow is drawn outside the card's rounded shape, which includes the four corners of
its square box. So those corners kept the ground colour inside the card in between: the new card's corners over the
page.

**Decided:** the card keeps its own rounded shape, with its own corners as drawn (`holePath`'s `own`), never its square
box. Its fill is cleared everywhere in the card in between, its corners included. The rule is in the motion, not in any
theme, so it holds for every theme, imported ones too: any theme whose card has rounded corners and draws its ground as
a fill had these corners showing (Arcadia, Liquid Glass, Material, Neubrutalism).

**Checked:** tests/theme/space-switch-motion.test.ts reads three of the new card's corner pixels inside the card in
between, in WebKit and Chromium. On main they were the fill's colour (40, 60, 120) in both; with the change, neither
fill. On screen (installed from the branch, Arcadia to Liquid Glass), every captured frame of the switch was clean at
the top-left and top-right corners: no second corner. The grey bar inside the page's right edge in the same frames is
Safari's own scroll bar, shown for a moment after its window is resized.
