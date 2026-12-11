# Each theme's own sidebar side over the one for every theme (`feat/theme-side-override`, 2026-12-11)

Follows [the sidebar on the left or the right](2026-12-11-sidebar-side.md). Tirth (2026-12-11): one sidebar position
for every theme, and each theme able to override it.

**Decided:**
- **Every theme's stays** (Settings › Appearance › Sidebar position, `settings.sidebarSide`). Each theme that draws
  both sides gets its own **Sidebar position** in its settings group: "Same as every theme (Left/Right)", Left or
  Right. A theme that draws one side gets none.
- **Kept by Margin, not the theme:** `settings.sidebarSides`, a theme's id → `left` or `right` (one entry per theme
  that has its own; "Same as every theme" takes its entry out). It's Margin's, as the shortcuts are, so a theme's own
  settings (`settings.themes[id]`, checked against its theme.json) stay the theme's alone. The core keeps it as it keeps
  the shortcuts' maps (window_source.rs `STRING_MAPS`).
- **Drawn:** the theme's own if it has one, else every theme's, and either only where the theme draws it
  (ui/sidebar-side.ts `chosenSide`, then `sidebarSide`). Every theme's field says when the theme on screen has its own.
- **Per theme, not per space:** spaces that use the same theme show the sidebar on the same side.

**Checked:** unit tests for the choice, the field and its save (set, back to every theme's, the others kept); the
core keeps the map and drops any other shape; the theme tests' Settings pages with the new field.
