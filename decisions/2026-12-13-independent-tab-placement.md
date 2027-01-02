# Keep tab placement independent of the theme (`feat/arcadia-library`, 2026-12-13)

Extends `2026-12-11-theme-toolbar-side.md` and `2026-12-12-toolbar-space-switch.md`.
Changing a Space's theme should preserve where someone looks for their tabs,
the order they use for shortcuts, and how they move a tab. Appearance has one
Tab position preference. In sidebar remains the default. A separate vertical
strip follows the chosen side and leaves the sidebar available for pins,
folders and Spaces. Top and bottom work with either side. The page toolbar
is an independent choice. All five bundled themes support all four placements.

Themes get `window.tabPosition`. A package can opt into a managed strip or
draw its own layout, including one without a sidebar. Existing packages keep
their own markup. A managed theme provides one unconditional tab list and
page. Move the actual list, keep its bindings, reserve the strip in the
measured page geometry and restore the list in place when the page is in a
separate window. Skip detached rows when preparing a swipe's neighboring
sidebar. Use the list's axis for drag targets, gaps and edge scrolling. Keep
one pending scroll callback when a drag stays at the edge.

Toolbar density is a manifest choice. During a confirmed switch, a checked
theme can paint its toolbar using the incoming page's ancestor elements and
bindings before the rest of the theme lands. Use the theme's existing sheets,
one live set of controls and no second interactive layout. Arbitrary imported
Settings forms and styles that rely on sibling elements wait for the full
layout. Theme-specific shortcut overrides are outside this change.

In a Chromium trace, defining the strip colors in the default theme caused
roughly twice as many elements to be restyled during the transition to
Settings. Reuse its existing color variables in the shared strip sheet,
loaded only for a separate strip. The horizontal wheel listener also lives
only with the horizontal strip. No new polling or background windows.

Measured a website to Settings and back across two different themes, with
the page toolbar on, in headless Chromium against the previous build. Two
runs of eight round trips per layout, reversing their order, averaged 124 ms
of renderer task time per switch before, 126 ms in the sidebar, 123 ms on
top and 122 ms vertically. Retained JS heap after collection was 7.09–7.16
MiB across these runs. A separate four round trips with 60 extra tabs per
Space took 1,450 ms before, 1,486 ms in the sidebar, 1,221 ms on top and
1,281 ms vertically. These are small samples of work over the whole gesture,
including animation. They measure neither input latency nor total app RAM.

Check physical trackpad swipes, native drag handoff and alignment of live
hosted windows in Safari on a Mac before release. Off-screen tests use a
simulated host for window order and page replies.
