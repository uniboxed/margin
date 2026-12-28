# A name is edited where it stands, with nothing round it (`feat/arcadia-details`, 2026-12-27)

The user: renaming a tab "shifts the whole text and creates a blue border"; Arcadia's should be exactly Arc's, the other
themes' as close to it.

**What Arc does**, measured in a published picture of a tab being renamed: the name stays at the same point in the same
letters, with no field and no line. Only the text is marked, 17 pt high on the 36 pt row, in the colour of the folders'
outline at a third. The row's × is gone.

**So, in every theme:**
- The runtime's own rules (`ui/render.ts`) take the browser's focus line off a name being edited and mark it in the
  text's colour at a quarter. That holds for themes from outside too.
- Arcadia marks it as Arc does. A look has its own marking (`--mark`, `--mark-fg`), so that it shows on its rows: Luna's
  and Gray's solid blue, Pixel's reverse video, Metro's accent, a light one on Aqua's and Blocks' solid rows.
- The × and ••• beside a name go while it's edited, their room the name's; "…" goes too, as text cut off can't be edited.
- The space's name doesn't move under the pointer either: One UI, Pixel, Carbon, Aqua, Material, Luna and Adwaita made
  room for its arrow only as it came. In Metro the next space's name lay over the arrow and •••, and took their clicks;
  the arrow has a place of its own now.

**Rules of the edit** (`behaviors/rename.ts`):
- A name left as it was saves nothing. Before, a double-click on a tab and a click away saved its page's title cut to 40
  letters.
- A split's part is renamed on its row, as any tab. "Rename Favorite" and "Rename Tab" are in the menu only where the
  name is on screen; on a favorite's tile, which shows none in most themes, it did nothing.
- A tab that isn't in front is renamed as well. Its first click brings its app or page up, which takes the keyboard, and
  the edit ended there. What Margin itself brings in front no longer keeps the keys from a field of Margin's in use
  (`HostEngine.bringsFront`, `MarginWindowController.keepsKeys`, public functions); a click into the app still ends the
  edit and saves the name. The name waits a quarter of a second for the keys before it takes them as gone.

`tests/theme/rename.test.ts` holds this for all themes, in both engines, light and dark: the sidebar being edited is the
sidebar that isn't, to the pixel, and the marking is plain to see.
