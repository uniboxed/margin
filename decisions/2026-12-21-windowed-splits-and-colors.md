# Share a Desktop across windowed panes and remember chosen colours (`feat/arcadia-library`, 2026-12-21)

Extends `2026-12-21-windowed-apps.md`. A utility that macOS keeps out of full screen previously worked
alone. Adding a pane retired the presentation and sent the utility back through the assignment that
macOS had already declined.

## Window placement

Keep the ordinary native route until a verified launch needs the Desktop. Use one nonactivating panel
and one backing for the split. Track document numbers, owning processes, the original shell and both
Space IDs. A focus change within this set keeps the presentation alive. Order the backing below the
rearmost member and check every member's identity and order before revealing the page.

If the utility arrives second, verify the existing launches before returning their tiles to ordinary
windows under the transition cover. The same documents are fitted to their pane rectangles. If a new
pane fails, preserve the surviving presentation or restore the detached tile. Honour newer user input.
Cards, borrowed windows, unaccounted-for windows, prompts and different displays cannot authorize a
process move. A Desktop presentation can expose the system menu bar or Dock.

## Colour

(Superseded 2026-12-22: the colours are the apps' own, live, and the menu is gone. `2026-12-22-windowed-apps-stay-put.md`.)

The automatic mode still uses the system window background and a live AppKit material over accessible
title controls. Custom themes do not publish a reliable toolbar colour. Right-clicking the surround or
covered buttons offers a deliberate pick through Apple's
[NSColorSampler](https://developer.apple.com/documentation/appkit/nscolorsampler). Margin receives
one selected colour. It never reads a screenshot or requests Screen Recording for this feature. Store
the surround and toolbar choices separately by bundle and light or dark system appearance. Cancellation
and stale selections leave the settings alone. A changed custom theme can be matched again or reset.

Only the wallpaper cut expands to the app's pane. The window and its button rectangles still determine
where clicks go. Keep the gap between panes intact and continue the surround behind transparent corners.

## Verification

On an isolated virtual display, four disposable processes joined one Swift surface. Window order, front
process and five hit targets per window were checked as the panes were added and focus moved between
them. Suspension, resumption and removal preserved the same backing. Both trials restored the original
display and Spaces. Offscreen checks cover saved colour choices, separate pane surrounds, launching in
both orders, failure recovery and returning to the shell. Real app themes, the interactive colour picker
and actual browser sessions remain manual checks in `TESTING.md`.
