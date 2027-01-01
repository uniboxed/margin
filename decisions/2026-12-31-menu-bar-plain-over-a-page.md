# The menu bar is plain over Margin's Desktop, with a page's title bar out of the way too (`feat/arcadia-library`, 2026-12-31)

With the pointer at the top edge the wallpaper sometimes showed behind the menu bar, in place of its plain ground.

- **Why.** As soon as an ordinary window reaches one point into the bar's strip, macOS 27.3 lays its own copy of the wallpaper behind
  the bar, over any window of any level below the bar's. However small, far off or see-through that window is. A page whose title bar
  is out of the way (`2026-12-31-title-bar-out-of-the-page.md`) reaches in by a few points, so it came and went with the page shown.
  Measured in numbers on a display made for it.
- **Now** the bar is asked to look as over an app's own full screen, black with light words, for as long as it's down (a private call
  on Margin's own menu, row 69 in `docs/PRIVATE-APIS.md`). Without that call it's as before.
- **With a hosted app's menus in the bar** Margin can't ask for that: the bar is that app's. The pages behind it that reach in go down
  out of the strip meanwhile, and up again as they're next shown.
- **Left as it is:** a page beside such an app, both in view. The page would have to move under the person's eyes.
