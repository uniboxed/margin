# Match the page toolbar to the active tab (`feat/arcadia-library`, 2026-12-12)

Arcadia's normal page toolbar uses a matching site theme color or a solid color shared by at least
two points at the top of the visible page. A transparent canvas, gradient or image alone leaves the
choice to the Space's appearance and then the system. The quiet loader keeps its own canvas color.
Reading that value for the toolbar could give a red header a white bar.

The Safari copy reads CSS in the visible, hosted top document. No screen capture, new permission,
page edits or scroll listener. The app checks the profile and current item/tab pair. Each window
keeps up to 128 colors in memory and uses one only for an exact tab and URL match. A color change
updates the toolbar directly, leaving open panels, page layout and the window under it alone.
Other themes can use the two color variables without losing their own layout or default palette.

The normal bar is 32 pt, with a centered domain and copy action. Site controls holds screenshots
and extension management. Developer Mode keeps 40 pt for a striped Space background, a full
address without credentials and developer shortcuts. Navigation remains in Site controls there.
Both heights use the same page inset as the sheet covers. Space changes interpolate the visible
height while following the hosted content's top edge, extending 2026-12-12-toolbar-motion.md.

Checked with local fixtures in WebKit and Chromium, the Rust session and the off-screen hosted
window suite. Live website colors and the physical display still need review in an installed build.
