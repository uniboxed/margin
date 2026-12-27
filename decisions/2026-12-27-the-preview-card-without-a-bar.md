# The preview card has no bar in Arcadia, as Arc's Peek (`feat/arcadia-details`, 2026-12-27)

Tirth: "you don't have a bunch of other stuff properly not looking or behaving like arc either like [...] preview". Ours was a dialog: a 52 pt
bar with six controls over a page 8% in from the sides, black over the page behind. Arc's Peek is the page alone.

**Decided** (measured on Arc's own help pages about Peek):

- **The card** is the page, 10 pt from the page card's top and bottom, 81% as wide, corners of 8, over the page's toolbar too. Beside its
  upper right corner three round buttons, 34 pt and 43 apart: Close, Open in the space, Open in Split View. The page behind is under 70% of
  the frame's own colour, not black.
- **The other controls are where they always are.** While the card is up the sidebar's address, Copy, Back, Forward and Reload are its
  page's (`vm.address`, runtime.ts `IN_CARD`), and a right-click on Open in the space offers the other spaces and Copy URL.
- **The bar was there to cover the window's title bar.** That is now painted over in the page's own colour, as a pane's is. An app that
  can't (Windows, public calls only) doesn't say `bareCards`, and the theme draws the bar as before.
- **The page's toolbar is veiled with the page**, not cut, while the card grows out of its link or goes back into it.
- **The cover of a first card** (Safari's pages move while a new window's toolbar is taken out) is in the page's own colour, not white.
- The four themes with their own layout keep their bar. Quick Tab keeps its field.

**Found on the way:** the first page opened right after a start kept its address as its title: its load was said before its show
was answered, and dropped. Such a word now waits for its tab, as a page's colour already did (`route.rs` `early_visit`).

**Not done:** a dark page's card turns to the panel's light colour as it closes: the card's own colour isn't known to the page that draws
it (follow-ups.md). Arc's small badge of the card's site on its tab.

Tests: tests/theme/peek-card.test.ts ("without a bar"), page/tests.rs, windowed-engine-tests.swift.
