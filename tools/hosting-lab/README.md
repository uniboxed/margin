# Desktop and native full-screen hosting experiments

Can two documents switch inside one desktop page without moving a third window of the same app?
Can a regular document fill a native full-screen host without creating its own Space?
Can the shell instead join a native document, show a local page and stay put on release?

This is a disposable test host. It uses [Chameleon](../screen-tests/apps/Chameleon/) and
[the screen suite's window metadata](../screen-tests/suite/WindowServer.swift). Neither the host
nor the test-only `MARGIN_HOSTING_LAB` hooks run in Margin. No installation is required.

## Running the experiment

Use Apple silicon, macOS 27 or later and the Swift toolchain. Run from the repository root.

```sh
tools/hosting-lab/run.sh --dry-run
tools/hosting-lab/run.sh --self-check
```

Both commands build in a temporary directory and exit before starting AppKit. The self-check
exercises Space membership, ownership, an unexpected extra Space, a reused destination, geometry
tolerance and hit points. Unknown arguments fail closed. Use one of the following flags for an
**on-screen run**. Run each separately while the Mac is idle with permission to switch display 1.

| Flag | Experiment |
| --- | --- |
| `--desktop` | Alternate two already open documents 20 times. Check a third document, the backing surface and toolbar. Move the pair and restore. |
| `--full-screen` | Move a fresh, single-window accessory process into the host's full-screen Space. Activate the guest and check left/right sidebar and toolbar on/off. |
| `--joined` | Enter full screen with the document first. Join with a new shell, check the four full-height layouts, switch to a local surface and back three times, then close the shell first. |
| `--joined-release` | Repeat the four layouts. Release the document first. Fail if the desktop becomes current, even when cleanup works. |
| `--joined-return` | Expand the shell first. Verify the detached document is alone on its new Space, release it in the background and check the shell stays key. |
| `--exchange` | Stage a second independent child in an occupied Space. Exchange their tiles 20 times in the foreground shell, check input, then return both children. |
| `--regular` | Repeat with a regular Dock app. A temporary icon may appear. |
| `--regular-early` | Assign a regular Dock app before its first document exists, without activating it. A temporary icon may appear. |
| `--early` | Assign the accessory launch before its first document exists. No explicit activation. |
| `--active-host` | Same early placement with the host made key. |
| `--size-first` | Same early placement with size, position, size instead of position, size, position. |
| `--local` | Ask the early guest to call `NSWindow.setFrame` itself on the main thread. |
| `--inset-control` | Use the desktop's smaller usable bounds for early placement. A diagnostic only. |

Display 1 means the non-mirrored primary display, confirmed against the first AppKit screen.
The fixture needs 2400 × 900 points for the desktop case, 1500 × 900 for the rest, separate
Spaces on multiple displays and existing Accessibility access. The desktop and joined runs need existing
event posting permission. Foreground runs require the active menu bar and a front document on
display 1. The lab never enables permissions, moves the pointer, records the screen, opens Mission
Control, changes Dock settings or operates a user's app. It does temporarily change the primary
display's active Space and can take keyboard focus.

The host checks the process and AX window against the server. Only its disposable single-document
child is eligible for the private `SLSProcessAssignToSpace` experiment. It never assigns the process
in the three-document test. Check the actual destination even on a successful return code.
The early fixture waits for a placement acknowledgement over a private pipe. The desktop test sends
one unmodified key directly to the child PID per switch and requires the expected key window in
the fixture's reply. Corner checks use window hit tests, without posting mouse events.

Each run checks for input, timeout, lock and unexpected Spaces at checkpoints. It tries to return
a moved child, closes its test windows, ends its processes, restores the starting Space if still
safe and compares active Spaces, IDs, types and reported full-screen owners across displays. The
test app also exits if orphaned. `STOP` fails the case immediately. A failed release or mismatched
final display state exits 3. Stop the series on a cleanup failure. A forced kill can prevent
restoration. This is separate from the [real-screen suite](../screen-tests/README.md).

## Physical display 1, 2026-12-14

macOS 27.3 (26C62), Apple silicon, Xcode 27.2, 2560 × 1440 points at 1× and 75 Hz. Separate Spaces
and Stage Manager were enabled. A 100 Hz display above the primary was left alone. Both started
in full screen. All runs, including failed cases, ended with both original Space sets and selections.
The temporary app emitted a sandbox extension warning at launch. The child started and the test
independently verified its PID, window, bounds and Space. No permissions were changed.

### Desktop

Raising the guest and immediately putting the backing window below it exposed the previous, larger
document along the edge on the second selection. Covering the edge alone also failed to establish
focus. The current experiment covers the old edge before switching to the smaller window, raises
and selects the desired document, waits for the order at their common center, then inserts the
backing surface below the selected document. Only a failed hit check needs an extra window list
for diagnostics. The bounds and input checks sample again after 25 ms and 300 ms. Before moving,
the backing surface covers the union of the two placements, then shrinks after both frames land.

Three completed runs each used a fresh process with two pre-positioned documents (910 × 475 and
840 × 405) and a third untouched 900 × 560 document. All 60 keys reached the expected document.
The other document's frame, Space and center hit remained stable. The pair moved 150 points left
and 30 down together. Both documents regained their original frames.

| Measured interval over completed runs | Median | p95 | Worst |
| --- | ---: | ---: | ---: |
| Request to confirmed center and exposed edge | 36.68 ms | 57.97 ms | 61.16 ms |
| Request to directed key acknowledgement | 48.21 ms | 76.21 ms | 79.74 ms |

Each interval starts immediately before covering or raising. These include the first activation
per process, test instrumentation, system calls and, for keys, log delivery. p95 is nearest rank.
They exclude process launch, the settling checks and the move. The executable prints both series.
These are standalone fixture latencies. Visible paint, physical input latency and Margin's own
per-switch CPU time remain unmeasured.

**One more run stopped on switch 15.** The key reached the intended document. One upper-right
sample hit another window whose metadata had disappeared by the follow-up read. Its cause remains
unknown. This attempt is excluded from the timing table. The lab now reports obstruction layer and
geometry immediately if available and keeps partial timing data. The failed check still fails the run.

The earlier [installed tile test](../../decisions/2026-12-14-native-app-tiles.md) logged 60–74 ms
for four warm placements. Both initial launches reached the 250 ms draw wait in the local trace.
Different layouts, displays, request endpoints and guest processes prevent a speedup claim. The
standalone driver includes active test polling. Its cost cannot establish idle CPU or RAM for Margin.

### Native full screen

The accessory guest reached the host's Space in about 3 ms in one post-launch placement. The server
showed one new Space, owned by the shell. Actual placement then failed a one-point tolerance check.
All rectangles below use top-left screen coordinates.

- The first left-sidebar, toolbar-on request was `(260, 42) 2292 × 1390`. Accessibility reported
  success but returned `(260, 42) 2292 × 1287`. Assigning before the first window, focusing the
  shell or guest and changing resize order all left the same 103-point deficit. The compound
  `AXFrame` attribute was unavailable. Each full-height run stopped at the first failed fit.
- AppKit inside the guest returned `(260, 30) 2292 × 1300`. Its top was 12 points under the toolbar.
  It reported 1300 usable points while the full-screen host reported 1410. This is consistent with
  [AppKit's usable area](https://developer.apple.com/documentation/appkit/nsscreen/visibleframe)
  and [window frame constraints](https://developer.apple.com/documentation/appkit/nswindow/constrainframerect(_:to:)).
  These measurements establish the limit for this configuration only.
- A separate control restricted the test to the desktop's usable area. All four layouts matched at
  the center and corners across the 300 ms check. Width was 2292, height 1250 with the toolbar and
  1284 without it. This would waste screen space as a product fallback.
- With a regular Dock launch, the placement call returned zero but the window stayed on the original
  desktop throughout the 750 ms verification window. No second placement was attempted.
- On 2026-12-16, `--regular-early` also returned zero. The 900 × 560 document was off screen
  with no reported Space membership at the readiness deadline. This run also logged a sandbox
  extension warning for the temporary bundle. It stopped before sizing or input checks, the
  fixture exited and both displays returned to their starting Spaces. A successful assignment
  call alone is insufficient evidence to admit a regular app.
- The primary desktop reserved 110 points at the bottom and 30 at the top on this setup.
  The ordinary guest's lower edge at about 1330 points fits that reservation. This is a
  possible explanation for the 103-point gap. No Dock preference was changed to test it.

### Joining a native full-screen document

On the same OS and display, Chameleon entered full screen first. The lab asked AppKit to
join that Space with its own new shell window. Only the test host uses these private AppKit
methods. It checks their signatures and verifies the child, Space and tile identities before
layout. The split lost its single reported owner, so an absent owner by itself cannot identify
an empty Space. The shell has to occupy the first tile. In the other order the document was
only 1006 points wide. A transparent or mouse-ignoring shell before joining could be refused.

With the shell first, reserve the right, top and bottom insets, change spacing for the left
edge and size the base once. Raising the document after resizing matters. An earlier trial
had a guest-owned overlay over all five points despite correct frame dimensions. Reject
that outcome. Accept a separate title bar only at the two top points, with matching process,
Space, width, position and strip height. The center and bottom hits must be the document.

Both joined modes measured 2292 × 1390 at x 260 and x 8 with the toolbar inset, then
2292 × 1424 on each side without it. Each returned to the initial layout. Directed keys
reached the document at every size. In `--joined`, a local test panel covered the page and
the shell took focus. All three returns kept the same Space and tile identities and delivered
a key to the document. The local panel represents a page such as Settings. It does not load
Margin or test a second external app. These are settled frame and input checks, with no
claim about first visible paint, switching latency or actual Mission Control previews.

**Document-first release failed.** Closing the shell first let the guest return to its original
900 × 560 frame and desktop. In `--joined-release`, the document also returned to that frame,
but macOS switched the display to its desktop while the shell remained full screen. This
happened even after making the shell key. The run correctly failed and restored the original
Spaces on both displays. In separate trials, hiding the test process left a visible strip,
and requesting full screen from inside the shell created a second Space. Neither solves
switching to another native app.

### Separating and exchanging native documents

On 2026-12-15, on the same 27.3 build and primary display, a disposable shell kept its
original Space, tile and keyboard focus by asking AppKit to expand **the shell** first.
The lab checks the signature of `_maximizeTileToFillScreen` on its own window. Once the
document occupies a separate, newly created Space by itself, the lab asks that child to
leave full screen. In one instrumented trial the split separated at 277 ms. After a
deliberate observation interval the child was back at its original 900 × 560 frame on its
desktop by 617 ms. The temporary Space disappeared. Both displays returned to their starting
selections in cleanup. This is a prototype timing including the observation interval.
An earlier cleanup raced the last Space closing. Cleanup now waits for the Space set to
settle and yields to user input before restoring a selection.

**Starting another app is a separate problem.** The second child accepted a background
full-screen request, then became current at 582 ms. Moving its tile after membership
settled still visited its Space and left the source empty. In a separate, early-transfer
experiment, the tile's window ID appeared at 79 ms. Moving at 81 ms still took the display
to the empty Space at 597 ms and the desktop at 721 ms. Even the correct final frame and
hit targets cannot rescue this route. The early transfer is excluded from the lab driver.

**Warm control.** The lab builds two bundles with distinct identifiers and launches one
document per process. It uses `SLSTransactionCreate`, two
`SLSTransactionSpaceTileMoveToSpaceAtIndex` calls and `SLSTransactionCommit` after checking
both exact documents, the base tile, all Space owners and both displays. It verifies
membership and ownership again before sizing or raising the incoming document. Establish
which window actually accepts input, then recheck it after 350 ms. The first exchange
reached the expected tiles but a different window intercepted all five hits. In another
run the first switch delivered a key in 85 ms and the return lost all five points after
initial success. Both attempts failed and cleaned up. The revised test waits for the
frame before activation and reports obstruction metadata without recording any screen content.

Four exchanges completed in a short run. Both documents returned to the desktop, the
joined document in 651 ms, with the shell still key and full screen. The trace revealed
a brief obstruction on the third exchange. The center hit the document at 92 ms,
another window at 100 ms and the document again at 111 ms. A control omitting layout
writes lost track of a test window. A width observed during cleanup cannot establish
what caused the obstruction.

The longer trial targeted 20 exchanges. The first two delivered directed keys in 95 and
77 ms. On the third, a key arrived but a different layer-zero window took the center
at 91 ms and held it through the 1.4 second deadline. Both children exited and both
displays were restored. The lab now fails even if input returns after a brief interruption.
The time to a first key excludes the subsequent stability check. A directed key does
not establish that a physical click or key will reach the right document. The control
also retains an occupied background Space, so a clean run would still leave a separate
single-Space design problem.

### Three through five full-height documents, 2026-12-16

On 27.3 (26C62), a separate disposable fixture placed a host and up to five
independent Chameleon apps on one full-screen Space. The host occupied the first
tile. The divider resized the leading pair only. Cycling each document through
the second tile, then checking the physical frame, let multiple documents occupy
the same 2292 × 1390 page below a toolbar on display 1. Admission still went
through temporary full-screen Spaces and the desktop.

After setup the three-, four- and five-app runs completed 9, 20 and 20 timed
selections respectively without a reported active Space change. The five-app
run measured 16.6 ms median to focus, 32.0 ms to verify pointer targets and
42.1 ms to receive a directed test key. These cumulative fixture timings exclude
first paint and admission. The membership checks did not inspect overview previews.

**Release failed.** Closing a parked document independently left a placeholder
even when its process reported leaving full screen. Keeping the process alive
or disabling the fixture's close animation did not fix it. Moving a live document
into a temporary inactive helper before exit restored the original frame and
preserved the current Space in the five-app run. During those four removals,
the selected guest lacked focus in 24 of 40 intermediate samples and one pointer
check failed. A final refocus would hide that regression.

All test Spaces were removed. Recovery of an inactive fixture whose windows
are all known and gone is unsuitable for a live Space with surviving documents.
The expanded tile experiment is disabled and absent from Margin. Reconsider it
only after proving spontaneous close, process death, prompt cancellation, exit
and host crash without lost input or residual Spaces. The release check must
include intermediate focus and pointer routing as well as final membership.

### Five ordinary documents, 2026-12-16

Five fresh single-window accessory apps shared the temporary full-screen host
without extra guest Spaces. Each stopped at 2292 × 1287 when asked for
2292 × 1390 at (260, 42). The desktop's usable area ended at y = 1330.
The 103-point loss is specific to this display and configuration.

At the reduced height, 24 selections passed. After selection 20 the third app
quit with the fifth selected. The fixture checked focus, frames, pointer targets
and directed input before continuing with four survivors. No active Space
changes were reported during placement or switching. A system overlay blocked
the first run. The repeat checked the window beneath Notification Center at the
upper-right corner. Both runs restored both displays and exited all test apps.
The full-height check still failed. A smaller rectangle does not qualify.

## Decision

Keep ordinary placement experimental. Do not trade the current full height for a blank strip or
move an entire shared app to place a single document. The current tile implementation can still
leave an empty source Space. Prioritize replacing a native document in place without switching
desktops. Keep the joined experiment isolated until that and prompt handling are verified.
See the [release criteria](../../docs/MACOS-HOSTING-PLAN.md#implementation-order-and-exit-criteria)
and [manual checks](../../TESTING.md#independent-window-hosting-prototype-2026-12-14).
