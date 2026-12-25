# Arcadia's icons and their motion, matched to Arc's again (`feat/windowed-trial`, 2026-12-25)

Tirth: the icons aren't exact yet and the animations aren't the same. Numbers and what each icon does: `docs/ARC-SIDEBAR.md`,
"The icons, matched again".

- **Measured without Arc running.** Arc shows only a goodbye window now. That isn't worked around: the references are its demo videos,
  its catalogue images and constants read from its code by others (Cra's notes, MIT). So nothing was compared against a running Arc.
- **No outline is copied.** Arc's art and Apple's symbols have no licence that lets Margin ship them (public repository, Chrome and Edge
  builds too). Every shape is drawn from circles, straight strokes and rounded rects to the measured size, weight and place.
- **Folders are two panels turned in depth**, not five clipped layers keyframed from a recording: two measurements by others and the video
  agree on it within 1%, it reverses from any point, and it's far less CSS.
- **The folder's and the Library's colours follow luminance**, as Arc's do, so a pale space's icons stay readable. Engines without relative
  colours get plain mixes.
- **Stop is a new action** (`nav.stop`), with one name for the button that is both (`nav.reloadOrStop`): the runtime picks by whether
  the tab in front loads. No extension call stops a load, so the copy runs `window.stop()` in the page. Where Margin has no access to the page nothing
  happens. The page toolbars keep Reload alone.
- **Left**: Arc's note icon (Margin has no notes); the speaker shows only where the state says a tab is playing, which
  Margin.app's own state doesn't yet.
