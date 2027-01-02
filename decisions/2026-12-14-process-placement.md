# Place ordinary guest windows in a verified Space on macOS 27.3 (`feat/arcadia-library`, 2026-12-14)

WindowManager on 26C62 accepted submissions to the old bridge and then rejected the moves,
tile changes and attempts to park individual windows. The same startup window could trigger
over a hundred failed requests. Safari had a second problem. A missed profile menu item
remained cached across launches, even when the extension had subsequently linked.

## Placement

Keep the existing path through 27.2. From 27.3, open ordinary guest windows and use
`SLSProcessAssignToSpace` for a process Margin started. This private function affects the
whole process and future windows. Verify the process, bundle, launch time, known windows
and destination before assignment. Check the resulting window membership before showing it.
Requests to move a native full-screen guest or to park in a private Space could return
success with no actual move. Avoid both. A running app that belongs to the person stays on
the desktop and its card can bring it forward.

The shell's destination and the guest's window style are separate. The shipping Mac shell
still opens full screen. A shell configured to allow a regular desktop uses the existing
windowed session and page measurements, including for the last selected item. Recheck
placement on a destination change. A smaller centred frame from the previous layout is
insufficient evidence of an app's maximum size. Activate a verified new guest under cover
before fitting it when it needs to grow vertically. If it only accepts the desktop height
at full width, keep the top edge at the toolbar and remember that limit for this pane.

A launch restored into a native full-screen Space may leave it once its identity, windows
and Space owner are confirmed. A guest entering native full screen after placement keeps
control until it returns. Stop retrying a failed resize when the window goes off screen.
Keep a refused hide visible, including when an app is waiting for an answer. An independent
launch during a key wait or Safari restart remains outside Margin.

Hide a launch through Accessibility only when its last visible pane goes away. Use the
extension's window focus for windows of the same Safari process. Record the home desktop,
frame and visibility for normal release and crash recovery. Check launch identity again
before changing visibility or returning a process. Skip parked windows during normal
polling. No additional timer, background browser or permission prompt is required.

Request ordinary windows from Safari for the main page, split panes and cards. A menu
miss expires with the process or a successful link. Late callbacks from older requests
cannot undo a link. Give the default profile a bounded extra wait at cold start only.
When Accessibility reports the extension's window destroyed and the window server has
lost its frame or Space, forget its ID on that poll. Waiting for a replacement document
left a new tab targeting the closed window during the one-second grace for native apps.

## Verification and remaining work

The Mac tests exercise both destinations, a round trip with a resize, failed transfers,
prompts, outside documents, splits, shared Safari windows, quit and crash recovery.
The off-screen WebKit harness uses a private workspace notification centre so switching
real desktops during a run cannot add artificial focus or window-order events. A raised
backdrop gets one correction below normal and is removed if the server still reports it
above the apps.

A disposable guest on a virtual display reached the full-screen host, fitted the page
four times, hid and returned three times, then regained its frame and desktop. The
physical display's active Space changed during this run. The display isolation check
therefore failed. The test covered geometry and visibility. Keyboard delivery, Safari's
chrome and sustained frame rate need separate checks.

In the first installed build on 26C62, the Safari link came up in 1.7 s and the transfer
took 12 ms. Notes also opened and switched back in. Quit returned both hosts in 530 ms.
That run exposed the height limit, a refused unhide, native full-screen entry and the
closed-window race above. The subsequent regressions run off screen. The real-screen
suite declined to start on an active Mac. These timings are individual observations.

Keep the public windowed switch out until desktop focus, movement, minimisation and
multi-display behaviour have been checked on a real desktop. Ordinary windows can expose
native title bars and toolbars. Browser preloading that depended on invisible full-screen
parking remains disabled on this path. Recheck the private placement call after OS updates.
