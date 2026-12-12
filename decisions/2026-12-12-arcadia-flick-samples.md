# Read the neighbour after its frame and lift with the trackpad samples (`feat/page-toolbar`, 2026-12-12)

The toolbar CI run 48933460612 saw the Library stay open after a flick out of Spaces. The retry read empty
text for the space next to the current one. The sidebar places its neighbour in an animation frame, while
the synthetic wheel events use timers. On a busy Mac a timer can finish before the frame, or the trip back
to the test runner can take the whole velocity sampling window.

Read the result in the page after the next frame, then lift in the same task. Send the steady flick's
distance and timing through the same event as Margin.app. The tests still check the actual neighbour,
draw counts, Library close and the single pair of resize notifications. The tests for wheel-only gestures
remain independent. Also include the wait from 2026-12-11-arcadia-pull-transition.md for the blue dot.
