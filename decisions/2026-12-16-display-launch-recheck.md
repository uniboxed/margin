# Recheck incomplete cross-display launch information (2026-12-16)

In a three-app run on macOS 27.3 the third window appeared on the other
display. Margin refused placement 13 ms after finding it. The diagnostic
combined several conditions, so the original reason remains unknown.

For a fresh launch owned by Margin, repeat the pre-move verification only
when the document list is missing or empty, the prompt query or individual
window query cannot answer, or visibility or group information is missing.
Allow at most three sleeps within a 150 ms retry budget at the default
interval. Time spent in system calls can exceed that budget. A verified
first read proceeds immediately. Keep a known prompt, extra window, grouped
window, changed owner, frame, placement or Space as a refusal. Never repeat
the position write. Record which check delayed or stopped a move. No new
poll runs on warm switches or at idle.

The two-display fixture used to request an initial content rectangle that
AppKit could constrain to the primary display. Set the finished test window's
frame before ordering it in, then require evidence of visibility on display 2.
The opt-in run covers both a third app arriving while two are already hosted
and a fresh launch after a background close.

The signed build passed 31 checks in the three-app run and 25 in the
two-display run. Both cross-display launches started on display 2 and moved
to display 1. Both displays returned to their starting Spaces with no new
ownerless Space. Neither run logged a missing read. The simulated host tests
exercise the retry, permanent refusal and changes during the wait. The
original intermittent failure cannot be attributed to a specific read.

The seven normal warm selections reported shown in 91–135 ms, median
103 ms. One cross-display return took 175 ms. These timings exclude final
focus and paint. The 99 ms target remains open.
