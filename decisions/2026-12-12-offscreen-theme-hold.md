# Send the hosted frame during the theme's hold (`ci/reuse-queue-checks`, 2026-12-12)

The off-screen Mac check in run 48942753050 missed Arcadia's hold. The page took its 300 ms
fallback after 302 ms. In a temporary copy of the overlay, delaying the test's 2 ms polls to a
second while Neubrutalism was visible reproduced the failure and the related missed window arrival.

For a growing page area, observe Arcadia mounting and check the hold after the mount promise
resumes. For a window coming before the theme mounts, use a message to check after the swap's
queued promises run. In both cases the test must see the actual wait before sending the frame.
The separate missing-window test still requires the fallback. No production timers changed.

Include the prepared-tab check from 2026-12-12-shown-before-switch.md so the two branches
can run the Mac suite independently.
