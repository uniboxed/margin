# Little Margin's bar as Little Arc's (`feat/arcadia-details`, 2026-12-27)

Tirth: "you don't have a bunch of other stuff properly not looking or behaving like arc either like [...] little margin, link copy icon".
Ours was the preview card's old bar: a grey strip, "Work · host" at the left, two sheets of paper for Copy, a blue button, a plain list.

**Decided** (measured on pictures of Little Arc):

- **The space's own ground.** The bar is in the colours of the space the page opens in, its background and grain with it, light or dark as
  that space is (`quick_bar` sends `color`, `emoji`, `background`; drawn as the Library's cards are).
- **The field**: 31 pt, the profile a pill at its left, the host in the middle, the sidebar's own link icon at its end, which turns into a
  checkmark. One shape for Copy URL everywhere.
- **Open in ⟨space⟩**: a white button with ⌘O in a cap, the menu's chevron its last part.
- **The menu**: every space, the one it opens in first and chosen, under a search field. Typing filters, the arrows and the pointer choose,
  Return opens it there, Esc or a press elsewhere closes. The bar's panel is key only while the menu is open; Margin isn't made the app in
  front for it, and Safari has the keys back after.
- **The window is dragged by the field too**, most of the bar: once the press has moved 4 pt it's a drag, and nothing is copied.
- **As tall as what it covers**: 52 pt over Safari's toolbar, 32 where Margin has taken that out (Arc's is 47). Reaching above the window for
  the rest would put a piece without a shadow over whatever is behind it.
- The looks have it in their own icons, corners and lines. The four themes with their own layout keep their bar.

**Not done:** Arc's extension button in the field (Safari's extensions have none to press there), and its question before a page moves to
another profile's space.

Tests: tests/theme/quick-bar.test.ts, session/links_tests.rs, quick-bar-tests.swift.
