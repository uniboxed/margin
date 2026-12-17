# Single-Space drops a member macOS took out, reads Accessibility's question state, and quits only a verified launch (`feat/arcadia-library`, 2026-12-17)

Follows [the per-app tile and native document routes are gone](2026-12-17-remove-tile-and-document-routes.md).
Putting back the checks those routes had turned up six differences in
group mode. All six were present before the routes were removed. Tirth
approved fixing five of them. The sixth, a windowed shell placing a
parked full-screen member, stays open; the shipped app keeps Margin in
full screen, so only the harness reaches it.

## A member macOS took out on its own

- **Cause.** `host.direct` was cleared only by Margin's own leave paths,
  by `setHost` and by `adopt`. Nothing reread membership. When a
  member's app left full screen by itself (the green button, ⌃⌘F), or
  when Margin's Space went away with its display, AppKit put the window
  on a Desktop, but the host stayed a member.
- **Effect.** `FullScreenGroup.verified` counts tiles, so every group
  check then failed, for that member and for all the others:
  - `parkProcess` refused the park;
  - `switchGrouped` returned "The active document changed.";
  - the close refused "an unconfirmed group member", so its app was
    never asked to quit;
  - a show of the one shown returned `shown(placed: false)` while its
    window sat on the Desktop.
- **Fix: `forgetDeparted`.** A member counts as departed only when all
  of these read true:
  - its tile is gone from the group's Space, or that Space no longer
    exists;
  - its window is still its launch's;
  - that window is in exactly one Space, and that Space is a Desktop.

  Its membership then ends where it stands. `finishRemoval` fits the
  others' layout; with the Space gone, there is nothing to fit or
  restore. Nothing is written to the tile it left or to its window. If
  anything reads less certain, it stays a member and fails closed as
  before.
- **Where it runs.** At each poll, at Margin's quit, and before a
  member's show, park or return.
- **Readmission.** `departedTo` lets that same window go through normal
  admission from that same Desktop at its next show: full screen again,
  no relaunch. A shown member found there is taken back by the poll's
  usual "put back". In a windowed shell, the departed member takes
  ordinary placement.

## A question only Accessibility sees

- **Park.** `parkProcess` for a member checked only the observed model.
  A parked member stays in Margin's Space under the page, so a sheet or
  an app-modal alert was hidden there. It now also reads
  `sys.asking(pid:window:)`, the read the old route made. It parks only
  on an explicit "no question"; a question up, or a state still unread,
  leaves the member shown.
- **Switch.** `switchGrouped` cancelled on one unread read.
  `promptRead` now reads an unread state again, twice more at most within
  `memberWait`, and only while the switch is still current. It never
  takes an unread read for an answer. If the state is still unread, or
  the selection changed meanwhile, the switch is cancelled as before.

## Margin's quit

[Signed single-Space](2026-12-16-signed-single-space.md) says to
request a normal quit only from a verified exclusive launch and never
to override a failed identity or prompt check.

- **What was wrong.** After a member's return, the close's generic run
  read only the observed model and then asked the app to quit. It asked
  even when the returned document showed a sheet, when its question
  state couldn't be read, or when one read during the return named
  another owner.
- **Fix: `quitUnverified`.** At quit it reads the returned document
  again: the launch, the window's owner, and the question state through
  `promptRead`. If any check fails, the app is left running and taken
  out of `launched`, so neither the close nor the quit's last pass asks
  it to quit.
- **Another owner.** One read naming another owner during the return is
  enough to stop (`foreignOwnerRead`). This is the old route's rule.
- **An extra window at quit is left running.** The case: when the close
  decides, an unaccounted window of the app sits on the Desktop and the
  document itself is ordered out. That launch isn't verified exclusive,
  so it isn't asked to quit. At that moment, an exit animation's
  surface and a real second document look the same. The removed route
  waited for the surface to go; the group doesn't wait at quit. Asking
  to quit could take a document the person still has open; leaving the
  app costs them one quit.

## Checks

- **New checks in `host-tests.swift`.** They run in the group world:
  - a guest returned to the desktop re-enters full screen, parked and
    shown, with no relaunch and no write to its old tile;
  - after the shell's Space is gone, the member isn't reported shown;
    it is shown again in a windowed shell, and admitted again into a
    new full-screen Space;
  - a modal, a sheet and an unread state each keep a member shown, and
    a switch away leaves the question in front;
  - one lost prompt read recovers; a persistent loss or a new selection
    still cancels the switch within its bound;
  - Margin's quit with a prompt, a late sheet, a state that stays
    unread, a conflicting owner read, a delayed inventory and a late
    prompt read.
- **Expectations changed.**
  - The persistent-loss switch now reads three times instead of once,
    because of the bounded retry.
  - The stand-in's `marginEntersFullScreen` now models a Space that was
    destroyed as a new one: nothing reserved, room for two tiles.
- **Still open.** The windowed shell placing a parked member that is
  still full screen. A member taken into a full-screen Space of its own
  (not a Desktop) also still fails closed.

## A member Margin takes out itself

When the last member leaves the single Space, `leaveGroup` waits across
several suspension points for its window to reach the Desktop. In that
moment the member matches "left on its own". At quit, other hosts close
in parallel tasks, and a non-member's `returnDirect` runs
`forgetDeparted`. It could then remove the member before its own return
did, restoring the group twice and marking it departed. A member that
`leaveGroup` is taking out is now skipped until that return ends. The
test world can't place a parallel close inside that wait, so there's no
unit check for it. The other callers of `forgetDeparted` (the poll, held
while an operation runs; `closeAtOnce` before any member leaves; park and
switch at their start) can't reach that wait.
