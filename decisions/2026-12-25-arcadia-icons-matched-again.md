# Arcadia's icons and their motion, drawn again (`feat/windowed-trial`, 2026-12-25)

The icons and their animations weren't good enough yet. Numbers and what each icon does: `docs/SIDEBAR.md`,
"The Library's icons" and "The sidebar's icons".

- **No outline is copied.** Apple's symbols have no licence that lets Margin ship them (public repository, Chrome and Edge
  builds too). Every shape is drawn from circles, straight strokes and rounded rects to its size, weight and place.
- **Folders are two panels turned in depth**, not five clipped layers keyframed frame by frame: it reverses from any
  point, and it's far less CSS.
- **The folder's and the Library's colours follow luminance**, so a pale space's icons stay readable. Engines without
  relative colours get plain mixes.
- **Stop is a new action** (`nav.stop`), with one name for the button that is both (`nav.reloadOrStop`): the runtime picks by whether
  the tab in front loads. No extension call stops a load, so the copy runs `window.stop()` in the page. Where Margin has no access to the page nothing
  happens. The page toolbars keep Reload alone.
- **Left**: the speaker shows only where the state says a tab is playing, which
  Margin.app's own state doesn't yet.
