# Keep the page toolbar above apps and Margin pages (`feat/arcadia-library`, 2026-12-12)

This extends `2026-12-11-page-toolbar.md` and `2026-12-12-toolbar-tint.md`. The global toolbar
preference applies to every page in a Mac app window. An app, Settings, New Tab or a restore card
keeps the ordinary theme bar. Selecting its title opens the command bar for a new tab, preserving
the current item. Website navigation, site color, developer tools and extension actions belong
only to a hosted web page. Per-site Developer Mode still works with the global preference off.
A window that only holds the sidebar has no page area for a bar.

Choose the bar before measuring the page. Theme launchers and loading cards sit beside the page
in the markup, so they need the same top inset. The default loader and restore overlays already
use the measured content box. When changing Spaces, the theme slots follow the bottom of the
moving toolbar, even across themes with different bar heights and frame widths.

The browser tests check toolbar placement, clicks and switching among these views in each
built-in theme. Real app windows and their native controls still need a local review.
