# Let the selected app activate and follow the reserved edge (`feat/arcadia-library`, 2026-12-17)

Extend [resize on selection](2026-12-16-resize-on-selection.md). Keep the
five-app trial gated. On arm64 26C62 two requests to front a specific
window stopped at the first selection in a five-document fixture. A
diagnostic repeat reported the correct active process and focused window
but failed pointer checks. Use the existing Accessibility activation
path. Verify the launch and Space on its queue and require the exact
document, keyboard focus and pointer target before publishing selection.

The lab now resolves the test window and checks for sheets during setup,
as the host already does, and still checks them when switching. Break
out key creation, posting and receipt. The first synthetic key carries
setup costs absent from later posts. Keep them in the 99 ms check.

For a moving left edge in a one-point group, place the divider on the
first change. Once the window follows, update the reservation alone while
the same tile stays adjacent. A timeout restores both writes for the
rest of the drag. Release checks the final bounds. Other edges, transfers,
forced retries and changes outside a drag still use full placement.

A paused pointer also gets one divider repair if its last reservation
timed out. Require the same selected document, a verified group, current
display, matching reservation and adjacent tile. A newer request wins.
No additional timer or work for an idle window. Check tile UUID and window
number together in one server response for every ownership check.

On first admission require four consecutive separated source frames
and four matching destination readings about 16.7 ms apart. Keep the
companion available through these checks. Retry a late split layout once
under the existing ownership and retry limits. This adds about 100 ms to
initial admission only. Reproduce a late layout and a replaced tile in
the stand-in world.

Build private test pages and sibling theme packages per macOS suite run.
The old suites read shared dist files which a concurrent build could
remove during a check. The isolated run and the subsequent concurrent
build both passed those theme checks.

## Rollout

Keep the signed experiment opt-in on arm64 26C62, up to five exclusive
guests. The 99 ms selection and 25 ms drag p95 checks still apply.
A concurrent build and test run missed three of 47 keyboard deadlines
and reached 78.70 ms drag p95. No sampled edge hit went to a different
window. Both original displays and their Space selections were restored.
The first key took 38.79 ms from posting to dispatch plus 17.91 ms to
observe its file acknowledgement. Keep both in the gate.

The signed real-native scenario requires a closed session with no library
items for its test apps. This session has four hosted applications and
existing Music and Games entries. Preserve them. Repeat real admissions,
switching, live resize, quit and recovery before enabling the replacement.

## Distinguishing dispatch, acknowledgement and paint

On one repeat the guest dispatched the first key 37.14 ms after posting
began. The observer took another 84.31 ms to read the file. Changing to
a pipe alone still left 53.49 ms in the observer. Wait directly on the
dedicated pipe, servicing the run loop without forcing synchronous window
updates, and require the sequence, window and timestamp. The lab also
stops asking the empty sidebar hit panel to paint over the WebKit UI.
These are measurement changes. Margin never synthesizes a key to select
a grouped document.

One repeat then took 212.61 ms for the first interface reply despite a
59.54 ms key result. The lab ran the first interaction as soon as the
bridge answered. Match the signed host's first-frame probe and report
the time to reach it separately. No synthetic input or prior selection
is part of that probe. Keep every switch and both timing limits.

The Mac suite passed 3,413 unit checks and 464 end-to-end checks.
The project suite passed 1,287 tests and Chromium passed 20.

Two consecutive runs with the revised lab passed all 94 selections and
600 resize requests. Keyboard maxima were 85.80 and 89.17 ms, interface
maxima 51.68 and 58.06 ms, drag p95 7.72 to 24.13 ms. With five concurrent
CPU workers all 47 keys passed (maximum 95.66 ms) and every issued resize
landed (299 of 300 pointer events issued). One short drag reached 26.16 ms
p95, a failure. No sampled edge hit went to the wrong window. The original
display and both active Spaces matched after each run. An earlier run
needed manual restoration of the active display after the probe exited.

The lab drives disposable AppKit windows and a separate WebKit page.
These measurements do not establish timing in signed Margin or paint
time inside real apps. The optimized review archive passed strict
signature verification. Leave the running installation unchanged.
