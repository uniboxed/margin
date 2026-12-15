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
| `--regular` | Repeat with a regular Dock app. A temporary icon may appear. |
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

**Release still fails.** Closing the shell first let the guest return to its original
900 × 560 frame and desktop. In `--joined-release`, the document also returned to that frame,
but macOS switched the display to its desktop while the shell remained full screen. This
happened even after making the shell key. The run correctly failed and restored the original
Spaces on both displays. In separate trials, hiding the test process left a visible strip,
and requesting full screen from inside the shell created a second Space. Neither solves
switching to another native app.

## Decision

Keep ordinary placement experimental. Do not trade the current full height for a blank strip or
move an entire shared app to place a single document. The current tile implementation can still
leave an empty source Space. Prioritize replacing a native document in place without switching
desktops. Keep the joined experiment isolated until that and prompt handling are verified.
See the [release criteria](../../docs/MACOS-HOSTING-PLAN.md#implementation-order-and-exit-criteria)
and [manual checks](../../TESTING.md#independent-window-hosting-prototype-2026-12-14).
