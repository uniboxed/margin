# Spaces are edited and deleted without questions, and Settings keeps what was typed (`fix/ux-settings`, 2026-12-29)

## Spaces

- **A space is deleted at once.** The question from 2026-12-28 is gone: the toast's Undo and ⌘Z bring back the space, its
  pins and its tabs. `space.askDelete` stays the name a theme's button uses, and `editor.confirmDelete` is never true.
- **⌘Z puts back a space's name, icon, color, background, theme and browser profile.** All that one Save or one opening of
  Edit Theme Color changed is one step, and so is Use for All Spaces. A step the page took back itself (Esc in Edit Theme
  Color, Put Back after trying a theme) leaves nothing to undo.
- **Edit Space goes to the space first** when another one is shown, and leaving a space closes its editor. In the Library's
  Spaces a card is still edited in place.
- **Return and Esc are the form's** in Create a Space and Edit Space, wherever the keys are, as long as nothing lies over it.
  The colors are one stop for Tab, the arrows choose.
- **Create a Space keeps what was typed** when it's left by going to another space; Cancel or Create ends it.
- What a behavior keeps over a change of theme is in `behaviors/kept.ts`: another theme's space is drawn by a runtime of
  its own, so a variable in a behavior is gone with the switch.

## Settings and the theme store

- **What's typed in a field is saved as the field goes**, also when a key, a swipe or another space takes the page away.
- **Another browser's steps can be shown without choosing it** (`ui.settingsBrowser`): a page's card does so, and each other
  browser's line. "Done" is said only once nothing is left to do. One that isn't installed can't be chosen.
- **The theme store looks in every group as soon as something is typed.** A group pressed after that narrows it.
- **"Trying …" stands above what a theme keeps at the window's foot**, measured from the page's place, so no theme has to say so.
- **A start held up stops every theme's mark** in one rule (`m-startup[m-held]`, BASE_CSS).
- **Settings fits a small window in every theme.** A theme's settings page measures itself by the page, not the window
  (`.launcher-slot` is its container): five themes had such rules that never applied, eight more asked for windows narrower
  than Margin's smallest. Too narrow for both, the places are their pictures alone; what's set goes under its words when it
  doesn't fit beside them; a menu is as wide as what it shows.
