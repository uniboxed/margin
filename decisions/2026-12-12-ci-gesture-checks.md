# Share the pinch and pull checks with the CI branch (`ci/reuse-queue-checks`, 2026-12-12)

The full Chromium run on the CI branch counted a late `pip.size` among the button actions on both attempts
in job 150516172348. The previous WebKit run needed a retry for Arcadia's pull dot. These checks already
have corrections on separate branches. Use the same waits here so this branch can pass independently.

As in 2026-12-11-final-pinch.md, require the final pinch's own 400-point size in device pixels. As in
2026-12-11-arcadia-pull-transition.md, check the armed state immediately and the exact zero scale when
the transition ends. Keep the button list, gesture thresholds and production code unchanged.
