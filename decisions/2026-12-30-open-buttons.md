# What's open shows on its button, and the button closes it (`feat/arcadia-library`, 2026-12-30)

Tirth: "when I select something and it opens a menu and I select it again it should disappear", "it only opens the menu but
doesn't highlight that the menu is open", "selects, hovers, unselecting … small things are not good in any UI".

- **A button that opens something keeps the look it has under the pointer while it's open, and closes it pressed again**: the
  space's, "+", tab's, pane's, profile's and card's menus, the command bar (from the address or a Search or New Tab button), the
  Library, its filter, Ask, site controls, a folder's options. It says so to a screen reader too (`aria-expanded`). One rule in the runtime
  (`behaviors/menus.ts` `mark`, `palette.ts` `by`), so a theme needs nothing for it. Another button's menu opens in one press.
- **A menu never lies on the button it came from**: above it or under it, wherever there's room, beside it where there's neither;
  the second press then can't land on an item.
- **Every control in every built-in theme has a look for the pointer, for pressed, for open and for chosen**, light and dark: 32
  themes measured control by control (at rest against hovered, pressed, open, chosen), then looked at. Nothing moves or changes
  size for it. Shared parts (theme store, Boosts, Easels, icon and color pickers, site panel) have theirs in their own styles; a theme whose
  own rule at rest beats those is named there (`easel-style.ts` `looks`).
- **Escape goes back one step**: a menu or options, then a search, then a filter, then what they're in. A folder's card closes with it
  wherever the keys are.
- **A panel closes with a press begun and let go beside it** (`panel-root.ts` `dismissBeside`): words marked in a field and let go past
  the panel's edge closed it before, with what was typed.
- **Chosen tabs stay chosen** when ⌘ or ⇧ is held on a row that can't be chosen (a folder, a favorite, a split); a plain press lets them go.
- **A button's label stays away after a press** until the pointer has left the button, so it's never over what the press opened.
- The Boost Gallery opens with the keys in its search; an Easel opens with no ring round the window.

Checked in `tests/theme/open-buttons.test.ts` (every theme) and `tests/theme/small-presses.test.ts`.
