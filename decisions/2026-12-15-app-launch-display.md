# Position a restored document before requesting native full screen (`feat/arcadia-library`, 2026-12-15)

This extends [the native app path](2026-12-15-occupied-app-spaces.md). The Mac reported
GitHub Desktop's main window visible six milliseconds before Margin refused its placement.
The launch restored a frame saved on a different display. The old log did not record Space
membership. Five later requests treated the same launch as an outside app.

On macOS 27.3 a disposable accessory window restored over a different app's full-screen
Space on the other display. It was an ordinary window there. It owned none of the Space's
tiles. Moving only its position reached the test host's display in 16 ms. A second window
with explicit full-screen support reached that display in 10 ms and entered a new native
Space on it. It returned to its original frame on exit. Both runs preserved the other
display's selection and restored the starting Spaces. These times measure the position
change alone. We did not open the real GitHub Desktop or its projects.

On the process placement path, let ambiguous Space membership settle within the existing
unhide budget. Before a cross-display move verify the launch, sole document, ownership
of any full-screen tiles, prompts and target. Save the original frame and desktop before
the position write. Check the window's actual frame and Space before the native request
or windowed placement. Keep retries tied to the same recent launch and exact window.
A try during a prompt no longer consumes that record. Outside apps still require an
explicit request and a single eligible desktop window. No per-app list or background timer.

The off-screen tests cover both placements, cancelled or unconfirmed moves, unrelated
tiles, extra documents, prompts, changed launches and release. The opt-in screen scenario
`app-displays` puts a Chameleon window on display 2 and checks its hosting on display 1.
Its plan and self-check ran. The full idle screen suite, running that integrated scenario
on the installed build, and the original app's first visible frame remain to be checked.
