# Keep ordinary window hosting experimental after the display 1 tests (`feat/arcadia-library`, 2026-12-14)

Follow [the macOS 27 plan](2026-12-14-macos-hosting-plan.md) with a
[disposable test host](../tools/hosting-lab/README.md). Keep the existing
[tile path](2026-12-14-native-app-tiles.md) available for full height. An empty
source Space in Mission Control is still a defect. Neither route is ready to
replace the other globally. No change to the installed app or release minimum.

On 27.3 (26C62) a fresh accessory launch could share the test host's only new
full-screen Space. The document stopped 103 points short of the page. Assigning
before creating the window, activating the host or guest, and changing the order
of geometry writes did not fix it. The guest's own AppKit resize was constrained
too. All four layouts fitted inside the smaller usable desktop. Shrinking the
page to that rectangle would leave a gap. One regular Dock launch reported a
successful assignment but stayed on its desktop. Require observed membership,
frame, order and input before considering a placement ready.

Continue studying per-window ordering for desktop use. In three complete runs,
two documents of one process switched 60 times with the expected key recipient
and a third document still in place. A fourth attempt stopped after a different
window intercepted one corner. The test restored the starting Spaces in every
case. Verify the actual first visible frame, overlap, minimizing, independent
presenters, saves, recovery and resource use before enabling the desktop route.
One display on one OS build cannot certify the rest of the release matrix.
