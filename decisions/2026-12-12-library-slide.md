# Move the page, toolbar and background cut together in Library (`feat/arcadia-library`, 2026-12-12)

The recording showed two timing errors. At 0.85 s Safari had moved about 14 points farther than the
toolbar. At 5.33 s the old background still covered about 220 points of the page on the return from
Spaces. The hosted window, the toolbar and the native report of the visible page can land on different frames.

Translate the fixed-width page, frame, loader and own pages together during Library and Spaces motion.
For a confirmed full tile, move the background cut with the measured content. Keep the latest native
report for handoff, allowing up to two paints for the final report. Empty cuts, resizes and changed pane
layouts give control back to native placement. On Mac, coalesce outgoing tile moves until the next frame
so the covering edge can paint first. Reversals and real sidebar resizes are sent immediately.

The first installed check showed the returning page could still be one frame behind. Waiting one paint
helped, but a second run still caught blue in four samples out of 91. Use the reported edge on return,
bounded by the destination and the last position drawn so a late report cannot reverse the motion. The
toolbar, frame and cut all use that position. Exclude the visual offset from repeated measurements so
they cannot send the window back to its old position. Own pages need no hold. Give the final outgoing
move the same covering paint as every other step before releasing the host.

The toolbar owns the two outer upper corners. Give the content beneath it square upper corners and
preserve each lower radius. Test delayed reports in both engines, including Settings, both sidebar sides
and wide Spaces, and check the host's ordering with a controlled frame clock. The window server still
composites Safari separately, so keep a real-screen check in TESTING.md.

On the final installed build, a temporary Example Domain tab with the left sidebar went from 310 to
417 to 1654 points and back to 310. In this one run the toolbar and page edges measured within one
point and the blue strip was absent in all 88 samples. The check sampled the top of the window only.
The full real-screen suite was skipped for local review.
