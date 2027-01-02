# Looks can have another shape of window (`feat/looks-own-parts`, 2026-12-28)

A look (`ARCADIA_LOOKS`) had two shapes to choose from: Arcadia's sidebar beside the page, or `bar`, Arcadia's own top row and address
laid across the top. Now also a bar of its own across the top (`strip`: a title bar, a row of menus), one across the bottom (`foot`:
a taskbar), a column past the page (`side`: a dock), a strip on the page's own box (`lid`: its title bar), the sidebar's parts in any
order or as separate boxes, a rail or a dock beside the list, and a clock (`m-clock`). How: `app/shared/ui/themes/README.md` "Another shape of
window".

- **The bars stay parts of the sidebar.** They're the sidebar's own elements, laid across the window only while it's docked
  (`looks/across.css`). So nothing had to learn of a new kind of window: hidden or out over the page they're rows of the sidebar
  again, and the page, the Library, a swipe and the place a browser's window is put follow four sizes, `--k-strip`, `--k-foot`, `--k-side`
  and `--k-lid`.
- **They stay with Margin's toolbar over the page.** That toolbar has the address and Back, Forward and Reload; it has no spaces,
  Library or title. So `strip` and `foot` stay and only `bar`, with nothing left in it, goes. Luna and Chicago keep their taskbars
  there now (before, theirs went back into the sidebar).
- **Examples are files that run** (`looks/shapes/`), not snippets in the guide: `scripts/look-part.ts --shape` copies one into a look, and
  `tests/theme/look-shapes.test.ts` draws each one in both engines. They're no theme and ship in none.
- **Hidden, none of it stays.** A panel or a dock that kept its place with the sidebar hidden would be a second kind of hidden: the page
  no longer the whole window, and the sidebar coming out over the page with half its parts elsewhere. Some of the desktops these looks
  are drawn after do keep theirs; not done.
- **A dock past the page slides away with it** when the Library opens in Margin's own window, as the page does: a browser's window
  can't be drawn over there. The strip on the page's box keeps to what shows of it, as the window's buttons may be at its end.
- **A dock at the near edge is the sidebar's own column**, not a flag: outside the sidebar, everything that starts at the window's edge
  (the Library, the resize edge, a drag of the width) would have had to start somewhere else.
- **The clock is Margin's**, not the template language's: `{{time}}` would draw the whole window again every minute.
- **Order and a rail need no flag**: they're the look's own `parts/sidebar.html`. For them Margin itself follows where things are:
  "+" opens its menu under it in the window's upper half, the site's card opens over an address that's low, favorites in one
  column are dropped over or under a tile, and `data-swipe-box` keeps a sliding space off what's beside the list.
