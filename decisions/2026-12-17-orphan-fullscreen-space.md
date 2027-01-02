# Sweep leftover full-screen Spaces on 27.3 with a helper process (`feat/arcadia-library`, 2026-12-17)

The App Store's former full-screen Space (13381) stayed listed after its
process exited: no owner, one tile whose window was a Window Server
placeholder. Every launch sweep reported it kept.

Measured on 27.3 (26C62):

- WindowManager logs "Rejecting bridged window management operation
  SLSBridgedSpaceDestroyOperation" for every destroy Margin sends, for a
  Space and for a tile. A direct `SLSSpaceDestroy` from another connection
  is ignored, and so is `SLSManagedDisplaySetCurrentSpace` toward an empty
  Space. The Spaces the old sweep reported destroyed (13387, 13429) were
  removed by macOS itself.
- The window manager removes a Space when the process that owns it exits.
  A process can take an empty leftover over. It makes a full-screen window
  of its own, joins a second window to it, and moves that tile into the
  leftover with `SLSTransactionSpaceTileMoveToSpaceAtIndex`. Then it closes
  both windows. Its own Space goes with the first window. The leftover goes
  as the process exits. Three empty leftovers were removed this way, each
  with no other Space left behind.
- Joining a window to an empty Space is refused. Mission Control does not
  remove a leftover.

What made 13381: at Margin's quit the App Store was moved into a return
spare, and the exit from full screen was not sent. The check that stopped
it logged nothing. The next launch's recovery quit the App Store about
34 s later, at the moment the new Margin entered full screen on that
display. A reconstruction of the spare with a test app did not reproduce
it. Quitting or killing the app removed the spare whether or not it was
shown, so the leftover came from that timing. The return now logs which
read stopped it.

Decision: on 27.3 Margin's launch sweep hands each leftover to a copy of
its own executable started with `--sweep-full-screen-spaces`. That copy
runs before AppKit's launch and does only the takeover above, then exits
(SpaceSweep.swift). It runs at every launch, not only after a crash.
Only a listed full-screen Space with no owner, no live window and not
shown on its display is taken. It is read twice at least 1 s apart and
once more before the move. Margin never sends a destroy there. Margin's
own Space, a host's Space and the person's Spaces are never handed over.
27.2 keeps the bridged destroy. Not measured: a leftover that still
holds a placeholder tile, as 13381 did. The log says whether it went.
