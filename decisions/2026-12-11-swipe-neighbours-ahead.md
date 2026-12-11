# The spaces beside the one shown made ahead, while nothing goes on (`perf/swipe-ready`, 2026-12-11)

Measured on Tirth's Mac (decisions/2026-12-11-smooth-sidebar-measured.md): a swipe's touch made the copies of the two
spaces beside the one shown (ui/behaviors/swipe.ts `prepareNeighbours`), 11-25 ms of the page's at that moment: on a
quick swipe, its first move a frame or two late. Tirth (2026-12-11): "sure", to making them while Margin is idle.

**Decided:** after the sidebar is drawn, once that frame is on screen and no swipe, slide or other gesture is under way,
the two spaces beside are made (`prepareAhead`): asked once however many drawings come before that frame, nothing made
again while what they're drawn from is unchanged (the runtime's model and the app's state, the same objects: `prepare`).
A theme with no space swipe (no `m-swipe="spaces"`) makes none. Made at the touch still when they're not ready.

**Measured on his Mac** (dev-hook swipes, timings in the page): three swipes, no copy made at the touch; one made
12 ms after a swipe lands (the new neighbours); none in 30 s with nothing going on (the state unchanged, nothing made
again); a burst while Margin starts (its pages loading).

Tests: tests/theme/arcadia.test.ts (the next space made ahead once the sidebar is drawn, nothing at the touch; made
again when it changed since).
