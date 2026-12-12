# Give a space swipe one tick at halfway or on a quick flick (`feat/arcadia-library`, 2026-12-12)

This supersedes 2026-12-12-short-swipe-feedback.md and the timing and pattern
choices in 2026-12-12-swipe-feedback.md. Trackpad review found that the early
cue on a slow drag felt like a second space change.

Subtle and Enhanced share the same timing. Give a steady drag one tick at
half the visible width. A short flick can switch before reaching halfway,
so allow that same tick in the first 90 ms if the existing finger samples
show outward motion at flick speed and at least 6 points of fresh movement
are visible. A single merged event has no speed reading. If it ends short
of halfway it can switch silently. Never guess from its distance alone or
send a delayed pulse after lift.

Use the native alignment pattern for Subtle and level change for Enhanced.
Both use alignment for edge resistance and deliberate reversals. Retain the
44% return threshold and 70 ms minimum spacing to filter jitter. The switch
decision, spring and native event stream are unchanged.

Check timing in both directions, caught springs, jitter, and short flicks
in unit tests. Check the requests before lift and through cancellation,
momentum and settling in WebKit and Chromium. Compare the two patterns by
touch on a Force Touch trackpad. macOS controls their physical strength.
