# Check the pull indicator after its transition (`perf/live-page-resize`, 2026-12-11)

The resize merge queue run on top of the swipe changes caught Arcadia's blue dot still shrinking in WebKit
on both attempts. Its scale was 0.117 and 0.086. The sidebar had already armed at the expected threshold.
Keep the immediate arming check, then wait for the armed dot's own transition to finish before checking
its exact zero scale. With reduced motion there is no transition to wait for. The release and space
creation checks remain in place. No gesture timing or rendering code changed.
