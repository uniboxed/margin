# Looks can have another shape of window (`feat/looks-own-parts`, 2026-12-28)

A look (`ARCADIA_LOOKS`) had two shapes to choose from: Arcadia's sidebar beside the page, or `bar`, Arcadia's own top row and address
laid across the top. Now also a bar of its own across the top (`strip`: a title bar, a row of menus), one across the bottom (`foot`:
a taskbar), the sidebar's parts in any order, and a rail beside the list. How: `app/shared/ui/themes/README.md` "Another shape of
window".

- **The bars stay parts of the sidebar.** They're the sidebar's own elements, laid across the window only while it's docked
  (`looks/across.css`). So nothing had to learn of a new kind of window: hidden or out over the page they're rows of the sidebar
  again, and the page, the Library, a swipe and the place a browser's window is put follow two heights, `--k-strip` and `--k-foot`.
- **They stay with Margin's toolbar over the page.** That toolbar has the address and Back, Forward and Reload; it has no spaces,
  Library or title. So `strip` and `foot` stay and only `bar`, with nothing left in it, goes. Luna and Chicago keep their taskbars
  there now (before, theirs went back into the sidebar).
- **Examples are files that run** (`looks/shapes/`), not snippets in the guide: `scripts/look-part.ts --shape` copies one into a look, and
  `tests/theme/look-shapes.test.ts` draws each one in both engines. They're no theme and ship in none.
- **Order and a rail need no flag**: they're the look's own `parts/sidebar.html`. For them Margin itself follows where things are:
  "+" opens its menu under it in the window's upper half, the site's card opens over an address that's low, favorites in one
  column are dropped over or under a tile, and `data-swipe-box` keeps a sliding space off what's beside the list.
