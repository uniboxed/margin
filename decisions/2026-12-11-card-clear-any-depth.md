# A theme switch clears the new theme from the moving card at any depth (`fix/card-clear-nested`, 2026-12-11)

Tirth (2026-12-11), after the card-corner fix (#228): would themes need fixes one by one? Not if people can make their
own.

**What it was:** while the card moves at a switch to a space of another theme, the new theme is cleared from the card
in between (space-switch-motion.ts `followCard`), so only the page shows there. Only the card's own level was cleared:
the card's siblings and its parent's `::before`/`::after`. All five built-in themes put `<m-page>` straight in their
root, so that covered them. A theme with `<m-page>` in a wrapper of its own (`<main><m-page>` beside a `<nav>`) would
have its sidebar and its root's ground drawn over the page inside the card in between, the same kind of glitch as #228.

**Decided:** every level from the card up to the theme's root (`cardHosts`: the element whose parent is the body, or
whose parent is a shadow root) is treated as the card's own level was. What's beside the card and beside each element
it's in is cleared, or moved with the card if it's Margin's own page there. Each element it's in has its `::before`
and `::after` cut (CARD_CUT_CSS), with its own variables so none takes an outer one's. A theme can nest its card
however it likes.

**Not covered:** a wrapper's own background or shadow, painted over the card's way. It holds the card, so clipping it
would clip the card too. A theme can't paint under its own card at rest anyway ("Never paint under `<m-page>`"); the
theme guide (themes/README.md) asks for the ground as the card's spread shadow, a pseudo-element or a sibling layer.

Also: the quieted card is left with no `style` attribute after the motion if it had none, not an empty one.

**Checked:** tests/theme/space-switch-motion.test.ts, a nested template (sidebar beside the wrapper, a ground in the
root's `::before` and the wrapper's `::after`). In WebKit and Chromium, all three were absent from the card in between
and drawn again after, with nothing of ours left. On main, the sidebar showed in the card in between.
