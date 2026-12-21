# Preserve the selected windowed page across a Space swipe (`feat/arcadia-library`, 2026-12-21)

This supersedes the return behaviour of `2026-12-21-windowed-apps.md` and
`2026-12-21-windowed-splits-and-colors.md`. The same eligibility and ownership rules still apply.

## Returning to Margin

In the 06:59 recording a swipe selected Margin's full-screen Space while Calculator remained on its
Desktop. The original panel had given its content to the Desktop. The poll treated arriving back as a
request to park the selected app, which cleared the selection. Reassigning a fixed-size utility to the
full-screen group did not reliably move it in isolated tests. Showing both Spaces exposed other windows.

Put a native, opaque return view in the full-screen panel as soon as the interface leaves it. On arrival,
move the same sidebar back, suppress guest clicks, title-button masks and automatic keyboard handoff,
and keep the selected document or split. Restore a detached WebKit view before placing the return view
below it. There is no automatic second Space selection. Resume checks the original presentation, selected
pane, launch identities, window owners, display and input before choosing the Desktop. Return to the
button if the reveal fails and the user has not moved on. A different item, close or quit releases the
presentation normally.

One live utility must also be reachable at its centre under Margin's panel. A frontmost process and
an on-screen window number were insufficient in the recording. Allow normal ordering first, then one
guarded raise of the same document. Check again before revealing it. For a split, keep checking the
whole stack since a clipped window's centre can legitimately fall in a neighbour.

## Reopening a windowless app

HostsMachine reopened on the same display's Desktop with AXFullScreen set. The window server reported
a normal Desktop throughout. Clearing that flag on the same focused document left its window number and
Desktop intact. In Margin this repair is confined to a windowless launch just asked to reopen. Require
a stable discrepancy, a single verified document, the same main and focused window, no sheet, a covered
transition and no intervening input. Issue one exit request, then verify the state again. Only reverse
the Dock's selection if that launch is still in front and the original pair of Spaces is current.
Preserve the normal time allowance for apps that are slow to produce their first window.

## Verification and limits

On a temporary display, an opaque window placed in front of a disposable utility caused the actual
surface to refuse readiness. Removing it restored readiness. One through four test apps retained their
click targets and stacking through focus changes, suspension and restoration. The host tests cover stale
reopens, ownership, interruptions, failed reveals and resuming mixed splits. The offscreen app checks
exercise the live sidebar, controls and painted page. See `TESTING.md` for the remaining physical gestures.

macOS still animates a user's swipe and can show the Dock and menu bar on a normal Desktop. Resuming
from the full-screen side takes a click. The return view needs no guest image or Screen Recording access.
