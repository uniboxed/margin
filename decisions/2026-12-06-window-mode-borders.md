# A window-mode app's own borders, and the space's background in the page card (`fix/window-mode-borders`, 2026-12-06)

Tirth, 2026-12-06, with a screenshot of VoiceOver Utility in window mode: it showed in a square, dark box, a little off
centre, and the page area around it was a flat colour where the sidebar has Arcadia's grain.

What it was:

- Margin's hole for a hosted window was its window server bounds, square at every corner but the page card's. A
  window-mode window has rounded corners (16 pt on macOS 27.2), so Margin's backdrop showed in them.
- Some apps leave part of their window's bounds see-through: VoiceOver Utility's bounds are 857 × 553 and it draws
  about 837 × 544 of that, its shadow over the rest. Behind it was Margin's backdrop, the system's window colour (dark
  grey in Dark Mode), so the window looked like it sat off-centre in a dark box. Its bounds were centred exactly.
- A space's background (its colours, picture and grain) was cut out of the whole page card, so anywhere in the card
  that no window covered showed Margin's flat ground colour.

What's done:

- The window's own corner radii are read from the window server (`SLSWindowIteratorGetCornerRadii` through a window
  query: docs/PRIVATE-APIS.md rows 48-51, the **corners** part). The core rounds the hole with them where the hole's
  corners are the window's own (`holes::window_corners`), and keeps the page card's where they meet. Full-screen
  windows read 0, so nothing changes for them. If the part is off, the holes stay square as before.
- While the one hole is short of the page area (window mode), the backdrop behind it takes the ground colour
  (`backdrop_ground`), so a see-through margin in the window's bounds is the page's colour rather than a grey box.
  Behind a full-screen app's glass it stays the system's grey (Tirth, 2026-11-19).
- Margin.app tells its page the holes it cuts (`groundHoles`, a numbered layout push the switch's freeze waits for).
  The space's background is cut there in place of the page card (`background.ts` `holes`), so the page card's empty
  parts show the space's background with its grain. A browser's page (no holes said) keeps the page card cut.

Left as it is: what an app draws inside its own bounds. A margin it leaves see-through shows the ground colour flat
(the backdrop is a native window and can't draw the web grain); the parts the page draws around the window carry the
grain. The new-tab launcher keeps its own look (its card is the theme's).
