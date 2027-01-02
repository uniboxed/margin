# Show a windowed app on the Desktop where macOS keeps it (`feat/arcadia-library`, 2026-12-21)

This supersedes the fixed-window failure path in `2026-12-20-no-flash-open-close.md` for a single, verified
document launched by Margin. The earlier cleanup still applies when a safe presentation is unavailable.

## What failed

On macOS 27.3 the system accepted a process assignment to Margin's full-screen Space but kept a test window
that opted out of full screen on its Desktop. Both a fixed-size window and a resizable one reproduced it.
Changing activation order, hiding and restoring the app, and trying the assignment earlier did not reliably
change the window's membership. Revealing two Spaces together also revealed an unrelated window.

## What changed

Keep the real document on its original Desktop on the same display. Under the existing transition cover,
check the launch, sole window, Space, focus and user input again. Temporarily put Margin's existing interface
in a nonactivating panel above the app and an opaque backing below it. Verify the ordering before revealing
the page. Keep Margin's full-screen group in place and track the two Space IDs separately. Switching items
parks the guest and returns the same interface to its original panel. A user switching Spaces takes priority.
Leave splits, borrowed apps, other displays, sheets and unverified launches on their existing paths.

The page around a single windowed app uses the system window background in the current appearance. The
click-through area stays the size of the guest. Accessibility supplies the standard title-button rectangles.
An AppKit material blends over the live toolbar there. The mask moves with the window, and the existing
host poll checks for late or moved controls. No guest pixels are captured or sampled. A custom toolbar can
differ from the system material, and controls without reliable Accessibility geometry stay uncovered.

## Checks and limits

Three isolated virtual-display trials used the Swift panel with disposable fixed and resizable windows.
Window order, front process, hit testing and hiding and restoring the panels passed. The host tests simulate
Calculator and Phone on first open, return, switching away and failed presentation. The offscreen WebKit
checks cover the surround, click regions and delayed and moved buttons. These tests cannot judge the visual
match of a particular app or its launch behaviour. Check both actual apps as described in `TESTING.md`.
This Desktop presentation can show the system menu bar or Dock according to the user's settings.
