# Desktop and native full-screen hosting experiments

Can two documents switch inside one desktop page without moving a third window of the same app?
Can a regular document fill a native full-screen host without creating its own Space?
Can the shell instead join a native document, show a local page and stay put on release?

This is a disposable test host. It uses [Chameleon](../screen-tests/apps/Chameleon/) and
[the screen suite's window metadata](../screen-tests/suite/WindowServer.swift). Neither the host
nor the test-only `MARGIN_HOSTING_LAB` hooks run in Margin. No installation is required.

## Running the experiment

Use Apple silicon, macOS 27 or later, Rust and the Swift toolchain. Run from the repository root.

```sh
tools/hosting-lab/run.sh --dry-run
tools/hosting-lab/run.sh --self-check
```

Both commands syntax-check the group fixture, compile the Swift fixtures in
a temporary directory and exit before starting AppKit. Only the live group
tests build the Rust library. The self-check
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
display 1. The lab never enables permissions, moves the pointer, records the screen,
changes Dock settings or operates a user's app. The tests in this table temporarily
change the primary display's active Space and can take keyboard focus. Only the
separate [group overview case](#five-documents-with-verified-removal) opens Mission Control.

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

### Five documents with verified removal

Run `tools/hosting-lab/run.sh` with `--group`, `--group-abrupt`, `--group-interrupted`,
`--group-return`, `--group-interface`, `--group-drag`, `--group-overview` or `--group-recover` separately on an idle
arm64 test Mac with build 26C62, separate Spaces and existing Accessibility and
event posting access. These opt-in cases use [Group.m](Group.m) with Margin's
[shared presentation coordinator](../../app/shared/core/src/host/presentation.rs).
A temporary 1400 × 900 display isolates the test windows. It does not mirror a
screen or read pixels. The test can change focus and the active menu bar, show
Dock icons, and briefly create additional full-screen Spaces on the test display.
Allow it to finish. If display or Space restoration fails, stop and investigate
the recorded identities before another run.

`--group-overview` also opens Mission Control on **all** displays and
dismisses it without selecting a thumbnail. Run this case only with
permission to show the overview on every connected display. Read the
positions and count of thumbnails on the test display without reading
titles. Require the same app to have focus after dismissal.

On 26C62, Accessibility reported three display groups and two ordered
thumbnails on the temporary display, the desktop and the single group.
All five apps were present. The overview closed, the same document had
focus and all 42 selections passed the 300 ms checks (40.44 ms median,
57.60 ms p95, 64.37 ms maximum). This counts the Spaces row. It cannot
establish the artwork inside that thumbnail, or what appears during
admission or release. The active display changed after the process left,
requiring separate restoration. The runner now compares Space order,
selection and active display again from outside the supervisor.

The system shortcut is Control–Up Arrow, with Escape to dismiss. An early
run left a synthetic Control modifier set. It was released and both keyboard
states were checked. The runner explicitly releases the shortcut modifiers
and will not send another shortcut when a modifier is held.

Five separate regular AppKit processes hold one document each. The coordinator
rejects a competing claim from another logical window and checks each selection
against the process start time, PID and window number. After setup, the test
display must have just the desktop and the group. Switching asks only for
activation. Check the foreground PID, the center and four inset corners, the
focused AX document, receipt of a key posted directly to the test process, and
the same frame, focus and hits after a stability interval. No pointer input is
synthesized. The early tests below used a 55 ms interval.

After twenty selections, resize from 1132 × 850 to 1028 × 850. Retire four
background guests in a nonsequential order. The abrupt variant uses `_exit`
for these four. The last document always closes normally. During removal, put
the selected document first and the base second in the same transaction that
moves the verified dead tile to an inactive helper. Check the helper's UUID,
the tile's identity and the absence of a live guest. Wait for actual membership
before restoring a disposable window into the vacated slot. Check the parent
disappears. Do not assume that AppKit accepting a request proves ownership or
cleanup. Clear reservations and spacing and expand the last shell at the
display's actual origin.

On 26C62 two runs recorded 42 selections each, including the four checks before
closure. Median time to the directed key was 29.05 ms for normal close and
29.18 ms for abrupt exit. The slowest were 90.94 and 89.25 ms. Over 1,449 and
1,463 samples during removal there was no detected loss of the foreground app,
page frame, five pointer targets or current Space. Both displays recovered
their Space lists and current Spaces. An earlier run checked too early and
left a stale test Space. Requiring observed removal fixed that run's failure.
Other runs have exceeded 99 ms. These timings exclude setup, Margin's UI and
paint. Sampling cannot prove continuous visibility, Mission Control previews
or the delivery of a physical click. This is a fixture, not an app setting.

`--group-recover` uses another process to own the base window. Save a checkpoint
and stop that process abruptly with all five guests present. Discard the
coordinator, claims and cached AX objects. Require the same display, group and
tile UUIDs, the original launch times, live window numbers, and a verified
placeholder. Exchange a fresh base with the dead tile using a temporary inactive
helper. Recheck every frame before selecting any document. One parked guest
needed its width restored from 514 to 1028 points. The test supervisor stays
alive to own the display, so this covers the base owner dying within a run.

On 26C62 the owner recovery case completed all 47 selections, including one
for every recovered app. One directed key took 104.55 ms. All four background
removals passed 1,436 intermediate samples. This test still needs a separate
check of recovery after the entire app exits during a transaction.

`--group-interrupted` opens an actual close sheet, attempts another selection,
cancels the sheet with its own Cancel button and verifies input to the same
window. A cancelled sheet left the process in front with all five hits correct
and no focus on its document. An explicit raise of the verified window restored
the keys. The run then lost the foreground process to an abrupt exit four
times. Each time the test checked the surviving document before removing the
old tile. If an unrelated process is selected, the test must stop.

On 26C62, 49 selections took 28.21 ms median to a directed key and 89.51 ms
at most. From requesting each foreground exit through verifying stable input
to the next document took 122–134 ms, including the 55 ms stability check.
All 1,454 intermediate samples during tile removal passed. The original Spaces
were still selected. The active menu bar display needed separate restoration.

`--group-return` leaves the four departing apps running. Move a live app
and the temporary occupant of a new inactive Space in opposite directions
in one transaction. Put the selected document first and the base second.
The departing document must be alone in the inactive Space. Require the
same launch, the same AX document, no modal or sheet and full-screen status
before asking for exit. The app may omit the window from AXWindows while
away. Its original AX reference must still resolve to the same window.
Check its original desktop, exact original frame and the removal of its
temporary Space. Verify the returned windows again after each further
release and after the last guest closes.

With two temporary windows owned by one process, removing both interrupted
focus in 67 samples and lost pointer targets in 66. A short-lived separate
process now owns the exchange window. Once the real document is home, only
that test process exits and its verified placeholder follows the same
removal path as an independent close. No helper is needed on a warm switch.
First admission and release still involve temporary Spaces and take seconds.

#### Persistent controls and 300 ms stability

The current checks keep two nonactivating panels for the sidebar and toolbar
in the group. Like Margin's document panel, they keep the requested frame
even when the desktop menu bar would push the toolbar down by 30 points.
Check the initial frame before requesting focus. For 300 ms after the key,
sample the selected process, frame, Space and all seven hit targets, then
recheck keyboard focus and membership. Report median, nearest-rank p95,
maximum and selections above 99 ms. Slow runs fail after cleanup. The timer
starts with selection and ends at the directed key acknowledgement. These
panels have no theme or web view.

The first `--group-return` run with controls recorded 42 stable selections,
39.68 ms median, 51.87 ms p95 and 61.58 ms maximum. All four documents
returned alive and 2,996 removal samples passed. The corresponding
`--group-interrupted` run recorded 49 selections, 36.55 ms median, 56.95 ms
p95 and 63.16 ms maximum. All 1,436 removal samples passed. These samples
start after the temporary window is ready and cannot prove uninterrupted
input between observations or during setup.

The first owner-loss test with the stricter prompt checks stopped before
the first selection after recovery. Rebuild the AX elements for all five
documents from the live window list and check for prompts before replacing
the base. The rerun completed 47 stable selections with a median of 39.91 ms,
p95 of 54.89 ms and maximum of 79.39 ms. Its 1,458 removal samples passed.

The shared coordinator now checks both admissions against the protected
selection before each move. The next four live returns passed 2,968 removal
samples and all 42 selections (median 38.76 ms, p95 55.51 ms, maximum 65.75 ms).
The menu bar display was restored separately. Exit 49 now also covers a
change to the active display even when all the original Spaces are selected.

With the external comparison enabled, `--group-recover` passed all 47
selections (39.22 ms median, 54.71 ms p95, 57.15 ms maximum) and 1,422
removal samples. After the process exited, both physical displays had their
original ordered Spaces, selections and active display. This run did not
open Mission Control.

#### Timing the bundled sidebar and toolbar

`--group-interface` builds the bundled overlay, serves it from a local directory
to a nonpersistent WKWebView, and supplies five synthetic app records. The test
page has no network access. Ten off-screen selections check the DOM at two
sidebar widths. WebKit can withhold animation frames off-screen, so only the
live test times the page's two-frame `drawn` reply. Time the key and the
page from the same selection request. At the end of each stability interval,
check the page is visible and its sole active row, app name, app address,
remaining documents and reported layout agree with the actual selection.
The web view stays in one nonactivating panel above the two input probes.
It ignores mouse events. This exercises WebKit and the real theme but
does not run Margin's click routing, session or signed window controller.

The page reports a top inset of 40 points. Require 1132 × 852 and then
1028 × 852, leaving 8 points at the right and bottom. With the original
delays, 42 selections took 22.52 ms median and 44.43 ms maximum for
`drawn`, 38.65 ms median and 55.39 ms maximum for the key. All 1,426
removal samples passed. A `drawn` message establishes that WebKit ran the
callbacks. It cannot establish the time of a pixel change on a monitor.

In this case only, wait for the guest's full-screen notification and check
Space membership, ownership and frame changes over consecutive observations
instead of assuming transitions have finished after a delay. The first run
admitted each process in 1.82–1.89 seconds and passed all 42 selections.
The first three retirements still took 2.86–2.90 seconds each. During
replacement the server can keep its snapshot as the recorded tile window.
Check the replacement's owner and sole membership in the verified inactive
Space as well. Only the lab's own replacement may be closed. Require the
Space to disappear before releasing the claim.

With that check the four retirements took 1.38–1.42 seconds each. All 514
removal samples retained the selected document, frame, pointer targets and
Space. The five admissions took 1.62–1.74 seconds each, including 1.12–1.27
seconds through full-screen entry. The 42 selections took 21.41 ms median,
39.33 ms p95 and 44.08 ms maximum for the WebKit reply. The corresponding
times for directed keys were 37.80, 47.07 and 52.41 ms. The external
display check passed. Keep the real-screen run separate from off-screen
app tests. Adding and removing the display can invalidate their layouts.

#### Live resize in one Space

`--group-drag` drives the bundled page's resize handle in both directions,
120 points over 120 animation frames and 60 over 30. Keep one resize in
flight for the selected document. Coalesce changed insets until it arrives.
Use a one-point base for this case. On release verify the foreground frame
and leave parked documents alone. Include a stale document's fit in the
selection time. Verify the previous document still has focus and receives
pointer input before requesting the switch. Revisit the document from the
first drag and check all five frames together before removal.

Time from the page's layout message to the observed document bounds. Require
at least one change per three steps, p95 within 25 ms and the final rectangle.
Check 47 selections including the first switch after resizing and switches
after each removal. The independent recovery and exit cases retain their
original 48-point base.

The display is 1×. Check the last sidebar pixel, each pixel of the handle
over the page and the first document pixel beyond it at mid-height. While
dragging, only the controls and the selected document can own the handle.
Check both adjacent pixels at the exact page edge again on release. The
events are local DOM events. The window server reports potential click
targets separately. This does not send physical clicks or measure paint.

On 26C62 the first edge test found a background app at the last
sidebar pixel in 209 samples. Waiting for exact adjacency
on every step cost up to 48.45 ms at p95. The bundled theme's handle
extends four points into the page. Moving the input panel to the middle
of this overlap during the drag let its frame and the foreground app
update independently, with strict checks on both sides of the overlap.

Three earlier runs that resized every parked document on release issued 898
size changes across 900 pointer moves. All 898 arrived. Over 12 drags,
p95 ranged from 12.91 to 22.87 ms. No sampled drag hit went to another
app. The other four documents reached the released size in 52.59–67.30
ms. Directed keys for 135 selections took 32.09 ms median, 49.91 ms p95
and 83.70 ms maximum. Admission still took 1.58–1.74 s per document.

Only the second of those runs passed every check. The active display
changed after the supervisor exited on the first and was restored
separately. On the third, one of 1,653 removal samples across the three
runs showed the remaining app 48 points too narrow and lost a hit target.
This happened when removing the penultimate document, after the drag
and the subsequent switches. Keep the removal and external display
checks independent of the drag timings.

In the drag case, when only the shell and the dead tile precede the
remaining document, release the dead tile's 48-point reservation first.
Recheck ownership and order before promoting the survivor. Three runs
after that change passed all 1,703 removal samples, all 899 size changes
from 900 pointer moves and all 135 selections. Across the twelve drags
p95 was 12.87–22.94 ms. Directed keys took 36.92 ms median, 50.02 ms p95
and 88.10 ms maximum. Admission took 1.56–1.69 s per app. Retirement
took 1.35–1.50 s each. This covers one order of removal in five test apps.

The second run again failed the separate active-display check. The original
monitor was restored and both selections verified. Removing an empty test
display alone passed three trials. For the last group run, also log the
active display before removal and observe the original selection for
300 ms before leaving the supervisor. The original display was inactive
immediately before display removal, then stayed active through the external
check. This last pass cannot establish reliable restoration. Keep exit 49
as a failure and investigate any later display change before another run.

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


### Checking a live return with real applications

The disposable lab used to sample a return once at 910 ms. A separate local
probe using Dictionary and Games on arm64 26C62 found that the original
frame can be back before the document has reached the desktop. Wait for
the same launch, window, desktop and frame together and for the helper
Space to disappear. Keep checking the survivor throughout. Stop after
three seconds or as soon as the selection, process or display is lost.
The timer is a failure bound. It never proves that a return succeeded.

The local probe combined those two apps and three disposable guests on the
temporary display. Real windows were checked by focus and hit targets.
Only disposable guests received directed keys. The probe was separate from
both the committed disposable lab and the signed app. See the
[results and remaining checks](../../decisions/2026-12-16-real-native-hosting.md).

The test uses the shared core's `margin_layout_group` for the spacing,
edge reservations and divider coordinates on admission, resize, recovery
and return. The expected window frames and hit targets are computed
independently. Count the departing slot through the exchange. Only its
removal releases the corresponding trailing inset. This is an isolated
geometry check. It does not enable the group in the signed host.

The off-screen interface check also publishes a new tab and simulates a
focus refusal. Require the previous tab and address to agree again. Run
the same rejection after a newer selection and require that selection to
win. On a live refusal the lab checks the actual focused window, app launch,
tile, bounds and hit targets before an immediate redraw. Never raise a
window to make it match the controls. A refused live switch still fails.

For a dead slot with no snapshot, verify the window number, name and tile
UUID saved while its process still owned the window. A different name,
recycled ID or unknown owner fails the check. The separately verified
Window Server snapshot case still requires its own membership and layer.

Slow selections report the focus wait, confirmation and directed-key
time separately. The slowest fit of each drag reports time before the
write, until the matching bounds were observed and to finish the cover.
The pre-write time includes checks and waiting for a previous fit. None
of these intervals measures paint inside a third-party app.

The directed key check logs post-to-dispatch from the start of posting
through the guest's key handler on the shared uptime clock. This includes
time in the post call. The acknowledgement interval includes sending the
receipt through the guest’s pipe and reading it in the parent. The 99 ms check still ends
when the parent verifies the sequence, window number and timestamp. It
includes the first post and all verification work.

For a timing baseline run `--group-drag` after compilation and the test
suites finish. Record results from competing workloads separately. Keep
the same thresholds, pixel checks and display restoration checks in both
cases. A missed deadline under load remains a failed run.

The live interface reports load-to-ready and load-to-first-draw separately.
It sends the same numbered page state as Margin's first-frame check and
requires its reply before interacting. It makes no selection and sends no
keys during startup. All 47 switches, including the first, still count.
The empty hit panel commits its input area without forcing a second
paint. The bundled WebKit page above it draws the actual interface.
