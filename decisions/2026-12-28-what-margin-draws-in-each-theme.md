# What Margin draws itself follows each theme's design (`feat/own-surfaces`, 2026-12-28)

Edit Theme Color, the site panel, the Library's panels, the theme store, the quit question and the rest looked the same in
every theme, or took a theme's colours from a list in Margin's code.

- **One table** (`ui/own-surfaces.ts`) of all of them: each surface's name, its parts and the pieces a theme can arrange. The
  README's "What Margin draws itself" is that table for a theme's author, and a test holds the two together.
- **Three ways in, the plainest first.** Tokens (`--own-paper`, `--own-ink`, …) on the theme's root colour every one. A block in
  the theme's sheet, `@layer margin-<name> { … }`, says the rest, by what each part is (`.ui-button`, `.ui-bar`: the same words
  in each surface) and by the surface's own classes. An arrangement (`<template m-part="own-<name>">`) lays one out again. What
  a surface does stays in Margin's code: a piece left out of an arrangement still shows, and what must hold can't be undone.
- **The same names as a look's own parts** (`scripts/look-parts.ts`): a block can stand in `<id>/parts/<name>.css` as in look.css.
- **Closed panels stay closed.** Their history, file names and forms are still in closed roots. A built-in's blocks are taken
  out of its sheet as it loads and given to each panel as it opens; the page's sheet doesn't grow. Margin's own style there is
  in a cascade layer, so a theme's plain rule wins without `!important`.
- **Margin's variables in the panels are `--m-…` now.** Named as a theme's (`--edge`, `--line`, `--face`), they hid the theme's.
- **The windows outside the page** (the quit question, picture in picture, Ask, the set-up window) get the tokens as plain
  colours and points, read once a look by the page and told to the app (`ownLook`): not a sheet, and not another page to load
  at ⌘Q. The last one said is kept for the set-up window, which opens with no page.
- **An imported theme** may say tokens only. Margin reads them, moves a colour too near what it's on until words stand 4.5:1,
  and lends them to its panels without the type (a type can draw one word as another).
- **An open list stays the system's.** `appearance: base-select` would draw it in Margin's page, which is under a hosted app's
  window outside Margin's own area. The closed one is the theme's.
- Gray and Material are done in full. The other looks keep their colours from `easel-style.ts` until they say their own.
- **Room for it.** Blocks took Gray and Material past the 5 % a look keeps free of the 256 KB. Every look carried 60 KB of keyframes
  for Arcadia's own Library icons, which none of them has: left out now (`scripts/build.ts` `withoutLibraryIcons`), and a custom
  property's value is minified like the rest. A look is 164 to 189 KB, 28 to 37 % free, and as much less to read as it loads.
