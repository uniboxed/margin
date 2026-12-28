# The window's buttons are each theme's own (`feat/window-buttons`, 2026-12-28)

Close, minimize and full screen were three gray dots in every theme: a theme said only where, and the Mac app moved macOS's own
buttons there, in a window alone.

- **A theme draws them** in its `<m-window-controls>` as ordinary buttons (`window.close`, `window.minimize`, `window.fullscreen`), in a window
  and over the display alike; what it needs to draw them right is in the view model's `window` (`focused`, `full`, the three names). The app no
  longer hears where they are. macOS's three are out of sight but for its own full screen's bar, before macOS 27.
- **An empty box gets Margin's plain three** (`ui/window-buttons.ts`), so a theme made before still has them. The looks have Arcadia's as plain
  dots until each has its own part (`controls`).
- **They stay with the Library open**, in the very same place, as the system's own would: the Library, over the sidebar, has them too.
- **`window.minimise` still works**, the action's name until now; it had never done anything.
- **Minimize over the display hides Margin**, all of it, as Hide Margin does: a window that fills a Desktop of its own can't go into the Dock, and
  this leaves the person where they were, Margin a click away in the Dock. ⌘M is the same, over a page too (it did nothing there: the page's own
  window would have gone without Margin). As a window, it goes into the Dock.
- **The third button on the Mac doesn't leave the display.** Margin is always full screen there (2026-11-15), on a Desktop made for it, and what
  it shows is laid out by that: a window among others would be a change of its own. So the button goes between Margin around the page and the page
  alone to the display's edges, sidebar and frame away: this window's, never saved, and back from the sidebar out over the page or by the
  sidebar's own button. Where an app can do both, it goes between the two (`windowLook`: Windows).
- **In front** is while Margin or an app it holds is the front app, so the buttons don't go quiet as a page takes the keys. Of several Margin
  windows, the one in use.
- **Not kept:** the green button's menu of places for a window. macOS gives it to its own button alone, and Margin's window over the display has
  no place to go to. The Window menu's items stay.
