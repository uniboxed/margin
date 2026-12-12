# Keep navigation beside the page when the sidebar changes sides (`perf/theme-input`, 2026-12-11)

Updates the toolbar and page shadow choices in [the original sidebar decision](2026-12-11-sidebar-side.md).
Use the [per-theme override](2026-12-11-theme-sidebar-side.md) wherever one exists.

- In all five themes, Back, Forward and Reload stay together in that order at the edge by the page. The
  sidebar toggle sits at the outer edge. Window controls keep their native place. Arcadia and Material
  reserve room for the toggle so a narrow windowed sidebar can still hide the last navigation buttons.
- Neubrutalism casts the page card's heavy shadow away from the sidebar. Split page cards follow the same
  direction. The floating sidebar, buttons, tabs, menus and previews keep their own shadows.
- Pixel's page swaps the stepped shadow and the highlight. The cut-out for its dotted ground covers the
  four-pixel shadow on one side and the two-pixel highlight on the other, including during a swipe.
- The theme root carries `m-sidebar-side` and two optional horizontal signs, `--m-toward-page` and
  `--m-toward-sidebar`. They follow the resolved side. Theme authors choose which effects use them.
  Existing `window.side` bindings still work. No extra observers or per-frame work are needed.

The browser checks cover live overrides and resets, navigation actions, narrow windowed layouts, an imported
theme without a side binding, light and dark page shadows and the dots around Pixel's page. The installed
Mac layout and native window controls remain a manual check in TESTING.md.
