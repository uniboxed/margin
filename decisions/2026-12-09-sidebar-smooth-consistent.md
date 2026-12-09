# Every theme's sidebar swipes with Dia's feel, one sidebar width for every theme, and a theme that comes before its hosted window moves the card (`fix/sidebar-smooth-consistent`, 2026-12-09)

Tirth: the other themes' sidebars aren't as smooth as Arcadia's (the swipe, its haptics), a sidebar resized in one
space should keep its width in a space with another theme, and the switch that showed the circle alone when it
should have moved the card should be fixed properly.

- **Swipe feel:** Neubrutalism, Pixel, Liquid Glass and Material now ask for Dia's feel as Arcadia does
  (`--m-swipe-feel: dia`, ui/behaviors/swipe.ts): the list at half the fingers' distance, the choice from their speed
  at the lift, its rubber band, a haptic tick in Margin.app as the nearer space changes, the spring settle as a CSS
  animation from `--m-swipe-from` (Margin gives no time with less motion, so the old reduced-motion rules for the
  settle went), and a click's or key's switch slid in too. Each theme's old settle transition is gone, Pixel's
  `steps(5)` too: "just as smooth" was the ask. Arcadia's own ends (the Library, pull to create:
  `--m-swipe-ends: arc`) stay Arcadia's.
- **One sidebar width:** `settings.sharedSidebarWidth` (px), written by a drag of the sidebar's edge
  (behaviors/resize.ts) and by a theme's "Sidebar width" field in Settings, in any theme. Every theme whose
  `sidebarWidth` setting exists reads it over its own saved one, as close as that theme allows (its setting's and
  layout's min and max), in the setting's own type: `ui/theme-schema.ts themeOwnSettings`, used where a theme's
  settings are read (the runtime, the overlay's mount and its "drawn already" key, Settings). Not the old top-level
  `sidebarWidth` (from before themes, taken into Arcadia's and dropped by normalizeState). Until a width is first
  set, each theme keeps its own as saved; a theme without the setting is unchanged. A double-click on the edge sets
  this theme's default as the one width.
- **The circle alone:** a theme that comes while an app's window is on its way into the page area (2026-12-09's log:
  Notes parked, the theme decided ~16 ms before Safari's `hostedFrame`) now waits for the window, at most
  HOSTED_WAIT_MS (300 ms) and tied to the `hostedFrame` message (no blind delay), then moves the card. Only while
  hosting, with no window there yet, and not for a page state whose window isn't coming (minimized, elsewhere,
  outside); Margin's own pages (Settings) and a split or a card still take the circle, as designed.
- **Tests:** `tests/theme-settings.test.ts` the width rule and Settings' field and save; `tests/theme/behaviors.test.ts`
  a drag saves the one width; the app's e2e checks a theme before its window (`themeComing`, then the card moved)
  and the glue's resize save. The dev hook's resize sets the one width.
