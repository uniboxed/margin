# Rebuild a displaced interface on the selected Desktop (`feat/arcadia-library`, 2026-12-21)

This supersedes the panel reuse and first placement details in `2026-12-21-windowed-app-returns.md`.
The document, split and WebKit session still survive a return. The two temporary panels need not.

## Evidence

On the installed build, Calculator's first open at 07:53:22 took over eight seconds and ended with the
launch being quit. The next attempt worked. After a swipe back to Margin, three Resume attempts each
selected the correct Desktop and then selected the full-screen Space again. A live repeat with the same
document showed the problem. The window server placed the floating interface in Margin's full-screen
Space and left the backing with Calculator on Desktop 1. The old panel could never pass the check that
required it to be active before moving the sidebar. During the transition the on-screen list included
windows from both Spaces, so membership in that list alone could not tell us where to put the interface.

A second live trace caught the first-open failure too. After the Desktop became current, the hit below
the new interface still went to the outgoing full-screen panel. That panel was at level 1, above the
level 0 document. Recreating the interface on the correct Desktop alone could not fix that order.
The isolated display reproduced the obstruction with a parent and child covering the utility.

## Placement

Use the selected Space on Margin's display to distinguish returning home, returning to the guest and
switching away. Order out the old pair at home. On return, create a fresh pair on the guest's verified
Desktop and move the same sidebar to it. Check both panels' actual Space membership, ordering, ownership
of each document and the single utility's centre hit. When an initial mount fails those checks and the
same launch is still eligible, allow one panel replacement before rolling back. A stale activation on a
third Space must leave the page alone.

While on the Desktop, keep the painted return view and its parent one level below normal windows and
make the panel ignore the mouse. The transparent full-screen base already ignores it. Restore the saved
level on return or dismissal. This keeps the outgoing Space from covering the document even while the
system lists both Spaces as visible. The centre hit must still lead to the real application.

A verified, fixed-size, non-full-screen main document on the same Desktop can start there directly.
Waiting for a speculative replacement, assigning the process to a Space the document cannot join and
then waiting for that assignment exhausted the display freeze watchdog. Leave ambiguous launches, apps
restoring full screen, and real launcher handoffs on their existing paths. No new permission or guest
image is needed.

## Checks

The engine tests model a mismatched pair, a recoverable ordering failure, a permanent failure and an
expired token. The offscreen app tests move the same live WebKit view through a hidden-page timeout,
an activation elsewhere, a new pair and another return. The manual checks are in `TESTING.md`.

On an isolated display the readiness check rejected the obstructed utility and accepted it once the
pair was lowered. Ordering and hit tests passed with one to four live windows. The original display
and active Space were restored.

On the signed installation, Calculator took 457 ms to open and another 623 ms to appear in Margin.
Three programmatic returns to Margin's Space followed by pressing **Resume Calculator** through
Accessibility all brought the same Calculator window (143860) back to the foreground on Desktop 1.
Each time the window underneath the interface at the keypad centre was Calculator, and the backing
was below it. These checks exercised real Space switches but did not measure a trackpad animation.
