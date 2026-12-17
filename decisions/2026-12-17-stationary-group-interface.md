# Keep the full-screen base at a fixed horizontal origin (`feat/arcadia-library`, 2026-12-17)

Supersedes the left-edge optimization in
[following the reserved edge](2026-12-17-group-input-and-drag.md).
During an App Store drag all 45 submitted placements landed, yet the
sidebar moved bodily and a strip of the previous app appeared on the
right. Moving the left reservation translates the entire base tile.

Detaching the interface panel from the base was insufficient. The
window server reported a stationary local frame for every sample in a
three-app fixture. On the installed build a 180-point drag still moved
the displayed panel 180 points. A direct bounds read returned x = 0
while the on-screen window list returned x = -180. The recorded pixels
agreed with the latter. Keep normal AppKit parenting and Space behavior.

Keep the transparent base at the display's left edge. Its minimum stays
one point, cancelled by the existing negative gap. It grows under the
left inset as the divider moves. The selected document alone follows
the divider. Keep the existing right, top and bottom reservations,
including the trailing allowance for parked documents. A left drag
writes only the divider. A missed live write can be retried once under
the existing ownership checks. There is no additional idle work.

On 26C62 three disposable apps shared a full-screen Space on a temporary
display to the left of the main one. The base stayed at x = -1400
as its width changed from 201 to 441. The selected app resized and
the sampled parked app kept its frame. All 1,440 on-screen panel bounds
checks and 120 pairs of hit tests passed. Leaving and returning to
the Space preserved the panel. Both original display selections and
the active display were restored. Keep the off-screen suite separate
from display creation because AppKit repositions its test windows.

The signed review build with App Store kept the panel at x = 0 in
363 samples of a 450 to 270 point drag and back. The sidebar button
stayed in place in screen crops. A continuous repeat also held the
panel still. A separate cropped recording without per-frame window
queries showed a remaining right-edge redraw delay. The border widened
by 3 to 6 points in most affected frames and by up to 30 points in
one burst. The final page returned to x = 450, width = 2102. An
external probe did not confirm the live-resize flag, so leave it out.
These measurements cover the group movement issue. The 25 ms drag
target and a full real-app rollout remain open.
