# Spaces: one icon picker, colors, making and deleting one (`fix/spaces-colors`, 2026-12-28)

Two people went through how spaces are made, edited, colored and themed; these are the choices behind the fixes.

- **The icon picker is Margin's own panel in every theme** (`ui/icon-picker/`, `ui/behaviors/icon-picker.ts`), not a part a
  theme draws: a grid of 1,300 icons and its search are too much for a template, and a theme made before it gets it too.
  It wears the theme's panel colors, corners and type (`panelTokens`). A theme's plain icon field opens it.
- **An icon is one character, kept as text** (`ui/icon-text.ts`), so every theme, menu and message draws it
  with nothing new stored. The monochrome icons are therefore Unicode symbols in the text's own color, not drawings:
  drawings would need a new field and every theme's template. Emoji's names and search words are written for Margin;
  the flags' names are the system's (`Intl.DisplayNames`).
- **macOS's own emoji panel isn't opened** (`orderFrontCharacterPalette`): it floats at the caret, takes the keys and is Mac
  only. ⌃⌘Space still works in the search field, and what it types is taken at once.
- **Create a Space offers colors, not "Choose a Theme"**: "theme" means the theme store everywhere else in Margin, and that
  row made the space on the spot, unnamed. `newSpace.theme` stays for themes that have a button for it; it needs a name.
- **New Space always opens Create a Space where the theme has it.** Where it hasn't, the space is made at once and its
  editor opens; Cancel deletes it again, unless something was opened in it meanwhile.
- **Deleting a space is asked in Margin's question**, naming the space, how many tabs and pins move and where to. The two-press
  "Really delete?" is left for themes that draw no question. It can't be undone yet: putting the library back would
  lose what was opened since, so it needs an inverse of its own in margin-core.
- **Use for All Spaces with no color picked gives every space this one's own color** and no background, so they look alike.
  Its button takes it back while nothing else changed; ⌘Z and Escape do too, for every space.
- **The slider and the dial start from the space's own color** when none is picked; Light and Dark still don't
  (decisions/2026-12-08-space-appearance-alone.md).
- **A preview of somebody else's theme ends 30 seconds after the last click or key**, not after 30 seconds: it still can't
  trap anyone, and it can be looked at.
