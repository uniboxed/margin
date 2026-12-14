# Draw compact icons at rest and animate changes from the visible state (`feat/arcadia-library`, 2026-12-13)

Seeking paused CSS animations via a custom property gave different results in
the app and in an isolated theme. Leaving the Library button partway through
its turn took the star from 76° to 6° in one frame in WebKit. The isolated
view could skip the turn altogether.

The whole Library button now drives separate rotation, lift and scale
transitions. Reversing picks up the painted position. Folder flaps and
Library section drawings have static resting shapes. Themes can opt a class
binding into `data-motion-class`. Only a change on a live row supplies
`m-changed`, so initial layout, remounts and inert swipe previews need no
animation. Reduced motion keeps the resting drawings.

Use original paths and the supplied 2× measurements for the creation menu,
site controls, toolbar and folder symbols. Custom folder emoji remain text.
The two menus share their appearance and highlight. Keep Copy URL accessible
beside pinned extensions, give the reset and close actions their own targets,
and reveal media titles above the stationary controls. Unsupported actions
stay disabled. The site panel describes only the state the host can report.

In the same off-screen fixture in WebKit and Chromium, the folder and Library
icons held 16 paused animations at rest and 53 with Library open. Both counts
are now zero. Each engine highlighted the new row and cleared the previous
one on the next frame in all 30 menu crossings, before and after. These checks
measure the browser view. They do not measure the physical display's refresh
rate, the window compositor or whole-app resource use.

The theme switch checks also exposed a focus race in the outgoing Settings
page. Both engines can keep its last button focused for one frame after the
form becomes inert. Release focus inside that form when the hold begins.
An immediate focus attempt must fail, and cancelling the switch must make
the same form usable again.
