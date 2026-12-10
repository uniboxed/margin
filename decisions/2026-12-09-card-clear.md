# The new theme's sidebar and fill are kept out of the card while it moves (`fix/card-clear`, 2026-12-09)

2026-12-09. After #198, on screen: a switch from an Arcadia space to a Neubrutalism space with Notes shown. While the
card was held at the old (Arcadia) card, until the effect was under way, the left of the hosted window was covered by
the new sidebar's search fields (white pills over Notes' left edge). The new theme is drawn at its final layout from
the start. Where the card in between reaches past the new card, what the new theme draws beside its card (the sidebar,
the card's own fill, a shadow past its edges) sat inside the card in between, over the hosted window.

Now `followCard` also clips those out of the card in between each frame (a `clip-path` of everything but that box,
its corners rounded as drawn), given back at the end:

- The card's other siblings that don't follow it and don't overlap the new card where it is (the sidebar beside it).
  What floats over the new card (a sidebar peeking over the page, a toast) is left whole, as are Margin's own floating
  parts (menus, the palette, notices, prompts, the page notes; `OVER_CARD`).
- The card itself: its fill past its edges cleared, what's in its own box kept (a nonzero path with its own box).

So only the card's content (the hosted window, or the page of Margin's own that follows it since #198) shows in the
card in between.

- Checked: browser tests in WebKit and Chromium (the new sidebar not drawn in the held card and drawn outside it, the
  card's fill not drawn there, what's in the card and what floats over it left whole, nothing left after); each fails
  without its part. On screen, Arcadia ⇄ Neubrutalism with Notes, Arcadia → Neubrutalism with Settings, Neubrutalism →
  Pixel with a Safari page: the window's edge clean every frame, the page moving with the card.
- Not this change: Safari's own blank first frame in the card on a switch into a space whose window hasn't drawn yet
  (parked with the loader churn).
