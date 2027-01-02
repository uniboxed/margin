# A right-click on the sidebar's empty part is the space's (`feat/arcadia-library`, 2026-12-31)

Anywhere in the spaces' column with nothing pressed under it opens the menu of the space shown, the same one as on its chip or name, at the pointer. Before, nothing opened there.

- **Wider than the double-click's rule** (`docs/SIDEBAR-PRESS.md`): the gaps of a bar, a heading, a widget's background and the strip the window is moved by count too (`ui/empty.ts` `isSideGround`). A second
  menu there costs nothing, a command bar opened by mistake does.
- **Not** on a row, a button or a field, in the Library, or while a space is being made. New Tab and the other buttons still have no menu.
- Every theme by itself: nothing for a theme to opt into. Checked at every point of the column in all of them, in both engines (`tests/theme/side-menu.test.ts`).
