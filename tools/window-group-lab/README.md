# Window grouping observation (macOS 27.2.1, build 26B131)

**History (2026-11-10), of the overlay Margin drew over a browser's full-screen windows then.** Since 2026-12-23 Margin's
window and those it hosts are ordinary ones on a Desktop of their own (`docs/WINDOWED-HOSTING.md`). The text below is as written.

**Mission Control previews remain unresolved.** This is an isolated research fixture, never part of
Margin.app, its helper, or the automatic app tests. It does not demonstrate a Mission Control fix.

The user confirmed that changing the native overlays from `managed` to `stationary` did not fix the
detached/scaled previews; the normal layout is correct after leaving Mission Control. That policy
experiment is reverted. The existing prepared-layout/Space-switch fixes remain.

## Run

```sh
swiftc -O -warnings-as-errors tools/window-group-lab/probe.swift -o /tmp/margin-window-group-lab
/tmp/margin-window-group-lab          # prints the plan; creates no windows
/tmp/margin-window-group-lab --run    # the explicit, bounded observation
```

The probe refuses any OS build other than 26B131. Both processes are this executable. Their three
panels are transparent, ignore input and are off every display (checked before and after ordering).
The second process's window owner is independently verified before grouping calls. There is an
eight-second child deadline and a twelve-second parent watchdog. Every window/process is ended.
No real browser, page, user window, setting or Space is changed; no screen/page is captured.
Only test window IDs, process IDs, relationship metadata and call results are printed.

## Observed readback

| Operation | Relationship readback |
| --- | --- |
| Public AppKit `addChildWindow`, same process | Association contains both windows; movement children contains the child; iterator parent ID equals the parent |
| Private movement + ordering, same process | Association and movement membership both established |
| Private movement + ordering, different owned processes | No combined association |
| Foreign parent, owned child (Margin's ownership direction) | No combined association; the child's iterator parent ID stays zero |
| Transaction variants, foreign parent/owned child | Same: no combined association and parent ID zero |
| `SLSSetWindowParent`, foreign parent/owned child | Same: parent ID stays zero |

These calls can report zero without establishing a relationship. Readback, not the return value, is the
evidence. The transaction commit's return register is not treated as an acknowledgement. AppKit's pending
removal is allowed to flush before the private same-process control, so that it cannot overwrite the test
operation afterwards. `result-26B131.json` retains the final observation excerpt, executable digest, cleanup
result and capture limitations.

This tests ordinary off-screen panels, not native fullscreen or Mission Control's compositor. It does
not prove that every cross-process mechanism is impossible, or that fullscreen has the same restrictions.
No unverified grouping call, capture-group operation, browser-rendered preview, injection or snapshot
cache was added to the product.

## Signature and behavior evidence

- [Historical yabai grouping implementation](https://github.com/asmvik/yabai/blob/v3.3.0/src/osax/payload.m#L860-L885): movement and ordering groups, with cleanup. It executes in an injected Dock connection. Its [border implementation](https://github.com/asmvik/yabai/blob/v3.3.0/src/border.c#L50-L63) detaches on native-fullscreen entry; it is not a modern fullscreen solution.
- [Current query/iterator declarations](https://github.com/asmvik/yabai/blob/master/src/misc/extern.h#L64-L75): association, parent ID and owner readback.
- [TotalFinder developer's movement-group readback](https://github.com/lwouis/alt-tab-macos/issues/84#issuecomment-641548525): `CopyWindowGroup` with `movementGroup`, caller-freed IDs.
- On 26B131 the transaction movement arguments are `(transaction, parent, child)` and the ordering arguments `(transaction, child, order, parent)`. These differ from the older non-transaction ordering API.

The probe doesn't look at the live desktop: the failed visual check was made by hand. Successful off-screen policy
assertions alone were insufficient. The actual compositor implementation, native-fullscreen cases, and the installed
signed app's permission context remain unverified by this fixture.
