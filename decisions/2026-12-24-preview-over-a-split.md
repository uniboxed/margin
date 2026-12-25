# A link's preview over a split, clean (`feat/windowed-trial`, 2026-12-24)

A link's card opened over four apps showed a few things of what's under it, on its page:

- **Smudges** where an app's three buttons lie under the card: they're painted out over the panes, and the card's page is
  seen through the same layer. Nothing is painted there where the card is (`AppColorPatch.cover` `but`), nor a corner filled
  (`fillCorners`).
- **Light specks** where two panes' corners meet under it: each pane's hole was rounded there, in the core
  (`page/holes.rs` `under`) and in the space's background (`roundAtPanes`). A corner in the middle of the card is square.
- **A light line** along its right and lower edge: the card stood at parts of a pixel, its window can't. It's laid out on
  whole ones (`round(down, …, 1px)` in the themes and Margin's default card).

The page's lower corners, square behind the card's round ones, are filled since: `2026-12-24-last-small-things.md`.
