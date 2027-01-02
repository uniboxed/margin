# Trigger Enhanced feedback early on short space swipes (`feat/arcadia-library`, 2026-12-12)

This revises the first cue in 2026-12-12-swipe-feedback.md. A flick could move to
another space on velocity alone while the displayed list moved less than the
32 points needed for feedback. A tick requested after lift may never be felt.

Use 4 points of new visible travel for a fast flick and 6 for a slower drag.
A first event covering 6 points can represent several merged samples. Give
it the single flick cue even without a velocity reading. Keep a slow drag's
halfway cue, the edge resistance threshold, and the existing switch decision.
A spring caught mid-flight contributes no distance to the early cue.

Checked both directions, small jitters, and widths from 160 to 500. In offscreen
WebKit and Chromium, a merged 12-point input with three native samples moved
the list 6 points and switched spaces. Enhanced requested one tick before lift.
Subtle and Off requested none. The physical feel needs a trackpad review.
