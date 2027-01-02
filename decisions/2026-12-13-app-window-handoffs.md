# Follow an app from its first window to its document and back to the desktop (`feat/arcadia-library`, 2026-12-13)

Partly supersedes `2026-12-11-nested-tabs.md`. The palette belongs to the current Space. Opening it over an app creates no row. Picking an app reuses its row in that Space or adds one independent row. Automatic app nesting remains available for expanded link previews. Manual nesting and website openers are unchanged.

Supersedes `2026-12-07-redock-promoted-window-mode.md`. A LaunchServices open can be a document handoff. With the previous rule, an open of a temporary project triggered a restart of the project chooser and dropped the project. Keep a promoted process alive. Bring its Space forward when appropriate and accept a visible Dock icon if the system requires it.

## Starting an app

A launch request can succeed while the process immediately exits. The local logs showed a long wait for a window after the process had already died. Keep AppKit command-line defaults for system applications and the browser, leave other applications' command lines empty, and end acquisition when the process exits. During full-screen restoration, allow a short gap between Accessibility reporting full screen and the window server publishing the Space.

Some tools start Margin with `ELECTRON_RUN_AS_NODE`. A temporary windowless app launched by the same path confirmed it inherited the flag. Clear that flag once in Margin before AppKit starts. The probe then received no flag. This leaves the invoking tool and the system environment alone.

A menu-bar service can contain a separate foreground dashboard. Offer that dashboard only for a single matching foreground bundle in the service's executable directory, with a matching version, name prefix, distinct identifier and a real executable inside the bundle. Leave ambiguous bundles and background services out. The installed Docker Desktop bundle matched in a read-only check.

## Following and closing windows

Allow a fixed-size chooser up to three seconds to hand off to a project. Adopt an eligible replacement as soon as it appears. If it is resizable and supports full screen, try to fit it immediately through the normal placement path. On the real Mac the chooser went off screen before its destroy notification and the only newer main window briefly had no Space. Suppress competing raise and reopen actions in that interval. For a process Margin started, consider that unplaced window only if the chooser has closed, the replacement is new and unambiguous, and the app confirms its identity. Exclude private, parked, minimized, shared and quick windows. Ordinary windows retain their one-second grace period. No extra polling loop or resident application is needed.

An app open can still be waiting when its highlighted row closes. Cancel that request and respect any newer selection. For an app already open outside Margin, only the explicit Open in Margin action can bring a personal window out of a single-window full-screen Space. Leave shared layouts alone. Return borrowed windows to their desktop on close. For an app Margin started, keep other documents open and let the person answer any save prompt. A sheet can look like a standard window on macOS, so check for a pending question before deciding ownership.

## Verification

The off-screen tests cover immediate and delayed replacement, closing during launch, a second document, save sheets, external full screen and split protection. The local review covered four apps across the review builds. Warp, TV and Visual Studio Code reached the page area. The palette command over TV and Visual Studio Code left the app visible and added no rows. Closing the TV row quit its test instance.

On the final build, opening one empty project through LaunchServices with the Xcode chooser in front reproduced the unplaced main window. Margin picked it up on the first open, kept the process and row, and completed placement in 949 ms from adoption. The resulting 2192 × 1392 window matched the page. Closing the row quit that instance and returned to the previous item.

This review skipped the full screen suite. The physical keyboard shortcut, clicking a recent project in the chooser and the dashboard's interaction with its service still need live validation.
