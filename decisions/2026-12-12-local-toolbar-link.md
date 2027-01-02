# Keep only the link icon beside local addresses (`feat/arcadia-library`, 2026-12-12)

Extends `2026-12-12-toolbar-response-and-addresses.md`. The address identifies the app
or Margin page. Show it with just the Copy URL button, including in narrow toolbars.
Remove the separate Settings gear from this bar. Clicking the address opens the command
bar, where `margin://settings` still works. Keep app icons in the sidebar, command bar
and loading card. Website and Developer Mode controls stay as they were.

Checked in all five built-in themes in headless WebKit and Chromium, including an app
with an icon, restore states and a 410 px toolbar. The installed build needs a visual check.
