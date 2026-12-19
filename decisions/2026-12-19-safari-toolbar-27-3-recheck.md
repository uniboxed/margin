# Safari's toolbar still can't be taken off an ordinary window on macOS 27.3 (`feat/arcadia-library`, 2026-12-19)

On 2026-12-12 (macOS 27.2.1) the search for a way to keep a hosted Safari window toolbar-free was put off until 27.3,
with four checks to make after the update. On 27.3 every split pane and preview card is an ordinary Safari window, so
its 52 pt title bar and toolbar always show (Margin's strip covers it). The four checks, and one more, on 26C62, Safari
27.3 (22626.1.17.11.6):

- **Safari's toolbar code, 27.2 (26B123's cryptex, read in place) against 27.3, static only.** Unchanged:
  - `windowDidLoad` attaches the toolbar and calls `_ensureLocationBarIsVisibleIfWindowIsNotInFullScreen`, which shows
    a hidden toolbar outside full screen.
  - `_hidesToolbarInFullScreen` and `AutoShowToolbarInFullScreen` are read only in full screen.
  - `setToolbarsVisible:` is reached only for popups, `safari_setShowsToolbar:` only from web apps.
  - The extension's `windows.create` and `windows.update` take no toolbar option.
  - New in 27.3: a `TabBarStyle` default (Vertical Tabs), behind a feature flag. The window still has a toolbar.
- **AppKit forcing the toolbar visible under a sheet: still unconditional.** Static (sheet begin and end at
  `0x18AAF31B0` and `0x18AAF31C4`) and live: a throwaway full-screen app with auto-hide had its toolbar window at y −32
  at rest, at y 34 over the page with a sheet up, and back at −32 after the sheet.
- **Another process's changes to a window: none applied.** A second throwaway process set alpha, clip shape, shape,
  position and transform on a window of the first, directly and in a committed transaction. Every call returned 0.
  A third process's window list showed the window unchanged throughout. The second process's own bounds read showed
  the move, but only from its own connection. `SLSSetWindowAlpha` and `SLSSetWindowClipShape` look the window up in
  the caller's own table.
- **New window-management calls: none that bear on this.** SkyLight adds four exports, AppKit and WindowManager
  nothing for another app's window chrome.
- **The toolbar pushed above the screen's top edge: not honoured.** An Accessibility position is set with
  `setFrame:display:`, which constrains the frame to the screen's visible frame. A test window on the Desktop asked for
  y 0, −40 or −200 stayed at y 34, under the menu bar's room. The split's parked Safari pane in Margin's Space, asked
  for y 0, stayed at 34 too (Margin put it back afterwards). Margin's Space has the same visible frame as the Desktop
  (34 pt under the top, the Dock's room at the bottom), so a pane's toolbar always lands on screen.

## Decided

Nothing changes. Margin keeps covering the toolbar of a window-mode Safari window with its own bar or strip
(`decisions/2026-12-19-card-toolbar-under-bar.md`, `decisions/2026-12-19-pane-toolbar-covered.md`).

## Left open

- **A key binding to `toggleToolbarShown:`** sent while Safari's address field has the keys might hide a loaded
  window's toolbar, and Safari never shows it again after load. It isn't traced past the responder chain (the field
  may take the command first). It would need a `~/Library/KeyBindings/DefaultKeyBinding.dict`, which is the person's
  file and affects every app. It would change the window's height, might be saved into Safari's toolbar settings,
  and would have to be done again for each new window.
- Safari's own full screen and popups remain the only ways seen to show no toolbar, with the costs
  `docs/SAFARI-TOOLBAR.md` records.
