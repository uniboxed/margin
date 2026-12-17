# Leave an orphaned full-screen Space to macOS on 27.3 (`feat/arcadia-library`, 2026-12-17)

The App Store's former full-screen Space (13381) stayed listed after its
process exited: no owner, one tile whose window is a Window Server
placeholder. Margin's launch sweep reported it kept each time.

Measured on 27.3: WindowManager logs "Rejecting bridged window management
operation SLSBridgedSpaceDestroyOperation" for every destroy Margin sends,
for the Space and for its tile. A direct `SLSSpaceDestroy` from another
connection is ignored. The Spaces the sweep reported destroyed (13387,
13429) were removed by macOS itself (`removed` in the Dock's space-change
deltas), not by Margin. Relaunching the App Store hidden did not reclaim it.

On 27.3 the sweep now sends nothing and does not switch to the Desktop.
It logs the unowned Spaces it saw. 27.2 keeps the bridged sweep. No
third-party process can remove such a Space here. A logout or restart
rebuilds the Spaces. Keep preventing the cause: the earlier record's
shutdown observation, a host refused at Margin's quit while its return
Space stayed behind (`2026-12-17-staged-app-launch.md`).
