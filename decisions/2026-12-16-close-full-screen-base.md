# Observe the base window's Space during shutdown (`feat/arcadia-library`, 2026-12-16)

On macOS 27.3, the screen suite relaunched Margin with the last hosted app
selected. The second quit left a full-screen Space containing only a system
placeholder. The tile's original window number matched the relaunched Margin
base exactly. The guest's own Space had gone. The affected test Space was
removed separately and both displays returned to their original Space lists
and selections.

The session owns restoration. Disable AppKit restoration of the base window.
With independent hosting, collect the full-screen Spaces of Margin's own
base windows just before closing them. Allow AppKit to finish removing them
before replying to termination. Share a one-second deadline with link shutdown.
If the system cannot report membership, quit normally. No read runs during
ordinary use and no production code closes or activates a Space in this step.

Keep the one-Space check in the core suite. Its relaunch step used to accept
the visible document panel as the base while the actual base was off screen.
Resolve the new process's base by its exact window number across all Spaces.
The separate `app-relaunch` check verifies independent presentation and both
quits. After restoration, a newly ownerless full-screen Space stops the next
part even if the total Space count is unchanged. The suite never tries to
repair an unknown Space.
