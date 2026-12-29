# A space's background belongs to its theme (`feat/background-per-theme`, 2026-12-29)

Tirth: a space given another theme kept the background made for the one before, so a new theme was seen under old paint.

- **A theme new to the space shows its own ground.** The background a space has goes in under the theme it leaves. Given that
  theme again, it has it back as it was: colors, wheel, intensity, texture and amount, light or dark, picture with its fit and
  focus, and none if there was none. Edit Theme Color changes the theme in use only. The background a space has today counts
  as its present theme's: nothing to migrate.
- **The rule is margin-core's** (`library/model/spaces.rs` `wear`), so the Mac and Windows have one. A space's theme is its own,
  else the profile's, else Arcadia; the same theme by another way (none, and the profile's by name) changes nothing. The
  profile's theme changed changes every space with none of its own, in the same save (`session/app_settings.rs`). One that
  isn't there isn't a space's theme: the apps tell the library which added themes Margin has (`Library::set_themes`), or a
  space naming a removed one lost its background as it was renamed, and kept the profile's under it once it was added again.
  A theme made here keeps its own background under the name worn (`themeInfo.worn`). Its built-in base only determines how
  to draw it (`Library::base_of`). The Library's cards follow the same rule.
- **The space's color goes with its background**, as Edit Theme Color sets both. In a theme new to the space it stays what the
  space is known by, in the switcher and the Library. But one picked for a background isn't what the new theme's own ground is
  drawn in: that ground takes a share of the space's color, and Liquid Glass drew the very same picture as with the background
  gone (most others were stained by it). Such a color is `painted`, and the theme is then drawn in its own (`themeColor` in
  `app/shared/ui/space-theme.ts`). A color chosen for the space itself, as it's made or in Edit Space, is no background's: each
  theme takes its share of it as ever, and spaces are told apart by it in a theme that has no backgrounds.
- **Kept in the space's `backgrounds`**, a list in the order the themes were left, 64 at most, the ones left longest ago going first.
  (More than are built in. Without a bound, trying themes for years would grow every space.) A version from before opens the
  library as it is; it drops the key of a space it writes. The page isn't told of the list. Pictures in it are kept from
  the clearing of unused ones (`prune_pictures`).
- **A theme removed from Margin**: the spaces that had it as their own have none from then on (`forgetTheme`, a new action the app's
  shells ask as the theme goes) and change by the same rule. What they had in it stays in the list, for the day it's
  added again.
- **The change is one blend.** Margin.app says the library first and the theme a moment later, and the theme before was drawn
  without its background, or with the next one's, for as long as that took. It keeps the look it had till it's gone (`runtime.ts`
  `asWorn`, 5 s at most should the theme never come), and the window is kept in its light or dark till the theme before is in
  the picture that fades (`overlay.ts` `keepTurn`). With less motion asked for nothing fades, but the window's turn and a picture
  to be read are waited for behind that picture all the same.
- **Theme's Own**, in Edit Theme Color: one button back to the theme's own ground, off while it's that already. In Margin's
  panel it's opposite the rule of the colors, − and + between them always in the same place; the 21 themes that draw the picker
  themselves have it as a button of theirs, mostly where "2 colors" stood. It saves no background and no light or dark (one
  chosen alone is something to go back from too). The color is what it was when the picker opened, `painted` if that was the
  background's. ⌘Z takes it back.
- **The theme store's Try, Put Back, Use and Undo** set the space's theme, and the background follows. Putting back a theme
  that's gone puts back the profile's. The store test plays those actions against the same cases the library runs.
