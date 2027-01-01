# Without a camera Margin goes up to the very top (`feat/arcadia-library`, 2027-01-01)

On a display without a camera Margin began under the menu bar, with a black band over the bar. The maintainer saw it on a Mac
with no notch: 30 points of black at the top, where any other app's full screen has none. Beside a camera the band stays: macOS
puts nothing there either.

- **Margin's window is the whole display there,** and the menu bar is out of sight. It comes down over Margin as the pointer stays
  at the top edge a moment, black with light words as in full screen, and goes as the pointer leaves it. Margin moves for
  neither.
- **The bar is taken out of sight on Margin's own Desktop alone** (`BarAway`, `SLSSetMenuBarSystemOverrideAlpha`,
  `docs/PRIVATE-APIS.md` row 70). The person's other Desktops and displays keep theirs, and no setting of theirs is touched. macOS
  shows it again by itself when Margin ends, also after a crash. And as Mission Control or App Exposé closes: it forgets what it
  was told, and the bar stayed over Margin. So Margin says it again all the while that closes (`BarAway.saysAgain`).
- **Another app in front on Margin's Desktop** has its menus the same way: down at the top edge.
- **Where macOS doesn't do it** (the call gone, or refused once) the black band over the bar is back, as before. So it is with
  `MarginPublicOnly`.
- **Pages go up to the top** as they do under a camera. **An ordinary app stays at the bar's line,** 30 points down, where macOS
  keeps it. That shows only with the toolbar hidden, and Margin's own ground is round it then, no black.

Turned down: having the bar hide by itself through macOS's own setting. It's the person's, and holds for every Desktop.
Margin's own `presentationOptions` hide it only while Margin is the front app, never over an app it shows.
