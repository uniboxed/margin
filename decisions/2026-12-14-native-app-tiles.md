# Restore full-screen hosting on macOS 27.3 (`feat/arcadia-library`, 2026-12-14)

This supersedes 2026-12-14-process-placement.md for eligible full-screen windows.
On 26C62 the bridge ignored window and tile changes. Using ordinary windows for every
launch kept the shell running but lost height in some apps. Some accessory launches had
already published an Accessibility window while the window server had yet to order it in.

## Placement

For the main page on a full-screen display, check the direct tile functions separately.
Verify both processes, the two individual windows, the source owner and the destination's
only tile. Reuse a restored guest tile or request native full screen and wait for that
window's actual tile. A late result can complete a refused request. Allow at most one
additional request for an app that still reports an ordinary window. Safari has its own
request budget. Use the move only after verifying membership and then the resulting frame.

The transparent base keeps the full display width. The divider positions the guest's
left edge. Reserve the remaining edges for the theme and toolbar. Keep the interface
at the measured display size during the resize, including the one-point notch inset change
seen on this Mac. Reuse the existing resize coordinator and skip unchanged layout writes.
Return the tile to its verified source and restore the insets and divider on switch.
Hiding a returned app could fail or drop it out of full screen. A brief activation caused
by this return must not reselect it. Explicit opens still take precedence.

Keep ordinary placement for a desktop shell, fixed windows and unsupported configurations.
Check for a window ordered in on a real Space before placing an owned launch. A failed
attempt can be retried on a new user request only for the same recent launch and sole
window. For a sole new window that needs a regular launch, run the same bounded Dock
policy negotiation as earlier macOS versions before taking its window. Never restart a
running outside app or an app with another document. After an acknowledged move leaves
a fixed chooser on its original desktop, allow one activation and retry. If it closes,
allow a short wait for one verified replacement from that launch. An outside app stays
outside unless the person chooses Open in Margin and a single eligible desktop window
can be verified. Borrowing it gives no right to assign
the process, hide it, press close or quit it. Leave prompts and independent splits alone.
The older system path stays as it was.

## Evidence and limits

On a disposable display the guest measured 1132 by 850 at (260, 42), then 912 wide
at x 480 and 1132 wide at x 8 with the sidebar on the right. Native moves and returns
worked where bridge writes to individual tile rectangles had no effect. The first local
build placed Notes, Games and Safari at the requested 1432 by 1025. Switching exposed
the redundant hide and activation issues above. The stand-in suite covers the return
and re-entry, late launches, PID reuse, failed moves, prompts, borrowed windows,
both sidebar sides, desktop transitions, loss of the display while parking and cleanup.
After losing focus during the initial screen runs, check for user activity again between
the full-screen launch and the first window measurement.

On the installed build, `npm run test:screen -- --part app-switching` passed all 13
checks. Chameleon reused the same two window and tile IDs over four switches (66, 71,
60 and 74 ms in the host log). All 57 subsequent reads were at the page area during
the 30-second hold. After cleanup the four original Spaces were present with no orphan.

The real startup suite then passed activation-only launch and the replacement of a
full-screen startup window. It reproduced a launch-time full-screen refusal and
a fixed chooser left on the desktop before the Mac locked. The extra recovery paths
above pass off screen, including the replacement document and the case of a second
open document blocking a restart. The final startup rerun stopped at the idle check.
Repeat those two cases and both toolbar variants on an idle Mac.

The guest's original Space can still appear in Mission Control while it is in use.
Keep it available for return. Destroy requests were ineffective on this system.
The full real-screen run was interrupted after the initial launch check. Recheck
Safari profiles and Mission Control on an idle Mac after system updates.
