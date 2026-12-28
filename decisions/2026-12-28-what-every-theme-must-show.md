# What a person must be able to read or press is checked in every theme at once (`fix/sheet-finds`, 2026-12-28)

The sheets of every surface (`scripts/theme-sheet.ts`) showed the same faults in many themes: a space's name under the
mini player, a muted tab with the speaker of a playing one, an emoji where a menu's folders have icons.

- **One test for all of them** (`tests/theme/every-theme.test.ts`): it draws a surface as the sheets do and asks what a
  person would (is the name on top, is a muted tab's speaker another shape, has each folder its icon, do the Brief's
  words stand on a ground), not how Arcadia's HTML does it. So it holds for a look's own part too. A find that's in
  every theme goes there, not into one theme's test.
- **What a tab's speaker does is Margin's word** (`sound` on a tab's, pin's and favorite's row and a split's part,
  `media.sound` for the player: "Mute Tab", "Unmute Tab", or empty with nothing to draw), so no theme decides it by
  itself. A look that draws its own rows or player names its button with it and has two shapes in it (`sound+mute`).
- **A menu's folder or space has its own icon** where the other rows have theirs (`mark` in `menu`'s rows), the theme's
  folder for one without, a dot for a space without. The words stay words: an emoji in them was read aloud and stood
  before the name.
- **Favorites show no speaker**, in any theme (their tile has no room for one): a muted one's icon is paler.
- **A notice lies over the page, in its corner by the sidebar**, as far in as a toast in the other one. It was in the
  window's own corner, on the three buttons, which every theme draws there. A look that puts something of its own at the
  page's top moves both down.
