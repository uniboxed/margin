# Let the quit shortcut return before AppKit waits for cleanup (`feat/arcadia-library`, 2026-12-13)

The 16:43 quit had the same symptoms as `DECISIONS.md` “Margin's quit, bounded”.
AppKit accepted a deferred quit, but the host cleanup never started and its 20-second
timeout never fired. A subsequent Dock quit was ignored because termination was
already underway. Margin exited by force about 44 seconds after confirmation.

The log records the choice, but does not distinguish a key from a button. In an
isolated app with a simulated host, confirming with a second ⌘Q reproduced the
stall past the timeout. The shortcut also stalled with confirmation disabled.
Carbon delivers the shortcut on the main queue. Starting AppKit's termination
loop inside that callback blocks the queue needed by both cleanup and its timeout.

Schedule termination on the main run loop, as the installation and signal handlers
already do. The shortcut releases its guards immediately and returns before AppKit
waits. This adds no polling or new timeout to the app.

The off-screen hosting test delivers the second key on the main queue and exercises
AppKit's deferred quit with the shell, simulated apps and browser link. The delegate
declines the final exit after cleanup so the remaining tests can run. A test-only
deadline runs independently of the main queue. Separate disposable processes also
checked actual exit with the shortcut, Return, the button, Always quit, a cancelled
prompt followed by a retry, ⌥⌘Q and prompting disabled.
