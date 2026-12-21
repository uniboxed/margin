# Coordinate live resizing across hosted windows (`feat/arcadia-library`, 2026-12-20)

Extends [live split windows](2026-12-20-live-split-windows.md) and the
[stationary group interface](2026-12-17-stationary-group-interface.md).
Keep the real window and its existing tab, process, Space and ownership
throughout a gesture. There is no picture of the page in the drag path.

## One layout per step

A newer pointer event could arrive inside the first ordinary window's
Accessibility call. With two 40 pt movements the second window could receive
the second layout while the first received the first layout. The virtual
TextEdit and Notes pair then had a 48 pt gap in one direction and 32 pt of
overlap in the other. Checking only the released positions missed both.

Resolve all target rectangles, including the room for a covered toolbar,
before waiting. The Rust scheduler tracks a setter in progress separately
from a window whose bounds have yet to land. Each ordinary window can
have one setter in progress and one replaceable pending target. The AX
element cache stays serialized. A resolved element can be written on a
worker while other apps respond. Drain writes before final placement or a
switch. Check the host, window and gesture again before accepting a result.

## Stationary surfaces and measured edges

A vertical reservation can move the transparent base's top and change its
size in separate operations. AppKit can carry the interface panel and the
backdrop between those operations. During a stacked drag, temporarily
remove both child links, retaining the existing surfaces in the same Space.
Check visibility, placement in the window order and the backdrop's level.
Restore the links if the checks fail, after placement, on cancellation or
when the display, Space or hosting changes. Retain the fixed left origin.
The offscreen test moves the base's top by 579 and 413 points independently
of its size and checks both AppKit frames and WindowServer bounds.

Sample the windows together at accepted steps and on landings. Clip the
openings and hit regions to measured coverage. Close a missing split
window's opening until it returns. Read again after a refused frame since
an app may have accepted only the move. The page still measures and reports the
pointer's requested layout. On macOS the pane edges, grips and toolbar
cards follow the reported openings. Partition nested splits by axis since
window stacking order can differ from pane order.

## Mac integration checks

The four initial hosting failures also reproduced on unchanged `c2efeeaf`.
The stand-in window manager lacked window ownership, process assignment and
hiding after [the old route was removed](2026-12-18-remove-route-before-27.md).
It now models these operations. Exercise the ordinary window route through
the real page and shell, checking live bounds, pointer routing, no loader or
Space transition, and the copy's current close request at quit. Distinguish
a window known to be on a Desktop from one with no known Space. Only the
former can safely be moved back. The full-screen group has separate tests.

## Limits

The shared full-screen layout on macOS 27.3 still sizes only the guest
beside the base. Skip unchanged windows and avoid holding the display for
a single adjacent edge or a verified, already settled release. A transfer
can briefly put one real window in another's place. Keep the protective
hold for such steps and for uncertain final placement. A refused group
check stops that batch instead of retrying its windows individually.

This does not remove the existing macOS private full-screen operations
or Accessibility requirement for controlling ordinary apps. An app may
refuse a size, enforce a minimum, or paint later than its reported bounds.
The tests establish geometry and scheduling. The visible frame cadence,
Space behavior and other apps' paint timing need the on-screen checks in
[TESTING.md](../TESTING.md).
