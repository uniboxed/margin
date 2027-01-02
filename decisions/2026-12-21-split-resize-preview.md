# Preview split sizes and place the windows on release (`feat/arcadia-library`, 2026-12-21)

Superseded by [2026-12-24-split-divider-live.md](2026-12-24-split-divider-live.md).

Supersedes `2026-12-20-live-split-windows.md` for Mac pointer drags on split dividers only.
The earlier trials showed visible gaps when independent windows presented different steps of
the same drag. A pause in the gesture is still part of the drag.

Keep the existing split tree, sizing constraints, centre snap and haptic. WebKit measures the
layout locally and draws the guide, pane outlines and “Release to resize”. Only the leaves of
the adjacent branches get effects. Behind the page and its masks, the panel adds an AppKit
visual effect and dim layer over each original pane. These views take no input. Reduce
Transparency keeps only the dim layer. Reduce Motion skips the fade.

The Mac bridge holds measurements from both the runtime and the surrounding overlay. Release
hands off one final layout. The session skips its live follow for that measurement and lets the
normal release placement handle the group. Completion removes only the effects for that
gesture. A 1.25 second fallback clears them if placement is superseded or deduplicated.
A cancelled drag restores the prior layout and saves no ratios. Reload, loss of hosting and
teardown clear the effects. No snapshots or additional permissions are involved.

Keyboard sizing, double-click reset, expanding a clipped pane, sidebar drags and the Windows
host retain their existing paths. The last native placement can still take time when a guest
is slow. The checks and remaining limits were in the motion audit (`docs/MOTION-AUDIT.md`, outdated
and taken out on 2026-12-31, still in git's history).
