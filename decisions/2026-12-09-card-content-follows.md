# A page of Margin's own in the card moves with the card on a switch to another theme (`fix/card-content-follows`, 2026-12-09)

2026-12-09. Tirth's recording (Settings shown, a space's theme from Neubrutalism to Arcadia and back) showed the left
of the new page cut off while the old theme came apart. The other way, the old card's page showed beside the new one.
The two themes' cards differ: Arcadia's starts about 18 pt left of Neubrutalism's (their sidebar widths and frames
differ).

Why: a hosted window follows the card on such a switch (`movingSwap`, the sidebar drag's live follow). A page of
Margin's own (Settings, the launcher, the page loader) took the circle alone (`heldSwap`). The new theme drew it at the
new card from the start, under the old picture cut where both cards overlap, so whatever was past that overlap stayed
hidden or stale until the picture had gone.

Now such a page moves with the card, as a hosted window does. `movingSwap` runs with no hosted window too (Margin's own
window only; splits and a card's windows still take the circle). `moveCard` lays out what the new theme draws in the
card each frame at the card in between (space-switch-motion.ts `followCard`). Those are the card's siblings that are
positioned (absolute or fixed), inside its box (each edge at most 40 px in) and at least half its size: the
launcher/Settings slot, the page loader, a theme's layer over the page, the quiet loader. Each keeps its own insets
from the card. Their inline place is overridden per frame and given back at the end, when it's the card's own box
again, so nothing moves. The card itself isn't moved: its box is the page's place, told to the app each frame already.

- Every built-in theme puts those parts at the card that way (absolutely positioned beside the card), so no theme
  changed.
- Cost: the page in the card laid out each frame of the card's move (about 0.35 s), as during a drag of the
  sidebar's edge.
- Checked: browser tests in WebKit and Chromium (a page 6 px inside the card at the old card until the effect is under
  way, its insets kept each frame, at the new card at the end, its inline style back as it was; the other way round;
  finished at once). On screen, Settings shown in both, a switch between a Neubrutalism space and an Arcadia space in
  each direction: the page whole and moving with the card's edge every frame, nothing cut off.
