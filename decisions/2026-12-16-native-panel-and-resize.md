# Verify native focus, panel clicks and final app sizes (`feat/arcadia-library`, 2026-12-16)

Continue [checking native selection](2026-12-16-native-focus-and-close.md).
An application can already have selected the requested window after activation.
Check the actual focused window and revalidate the Space, document, foreground
process and selection after the read. Skip the extra raise only on an exact
match. Keep the existing selection path for a different or unknown window.
Report elapsed time in each phase and report the final focus request separately.

The input tap can see a display-sized system window even when it accepts no
input at the press. Only for a covering rectangle spanning the panel, verify
the live panel and AppKit's top hit at that point on the main thread. Give the
read up to four milliseconds, recheck the scene and pass through on uncertainty.
Popups still take precedence. The tap delivers no events from a late lookup.

Resize the visible document while dragging. After the release, the committed
page rectangle can resize verified parked documents of this same library
window once. Require the same owner, display and prior reservation. Never
switch to a parked Space for sizing. For a verified clipped, attached toolbar
on the selected document, try the one width correction through its reservation
and restore the current layout only if still owned. Recheck the origin on the
return to the base window too.

The signed screen checks on 27.3 passed 11 input and 17 toolbar assertions.
Each toolbar held for 30 seconds. On display 2 all four live drags passed.
Parked windows reached the new size in 15–29 ms after the shown window's last
change. The full live-resize scenario still failed 15 of 31 checks. Four
background assertions require no Space membership, two overview checks
require one Space, the crash check requires a survivor in the base Space,
and eight switches exceeded 99 ms. Keep those criteria. These measurements
preceded the final focus shortcut. Its cost occurs after the switch timestamp.

The three-app signed switching scenario passed 32 of 32 on its last run.
Earlier runs passed 26 and 30. A missing launch record gets one fresh lookup.
A changed identity never gets a retry. Distinguish a missing launch, a missing
destination and a conflicting owner in diagnostics. The last change separated
diagnostics, so the pass cannot establish that every launch now works.

The eight timed native handoffs on that last run took 92–196 ms, including
61–164 ms preparing the panel, before the final focus check. Five exceeded
99 ms. No idle timer or spare web view was added. Measure the panel separately
from changing the Space and from attaching the existing interface.
