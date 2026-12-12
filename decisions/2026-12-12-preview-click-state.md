# Observe the preview closing before the click returns (`ci/reuse-queue-checks`, 2026-12-12)

In run 48938870775 WebKit had already removed the default preview when the test read its closing
state after Expand. A 230 ms delay returning from the mouse click reproduced this for both the default
card and Neubrutalism. The close animation lasts 150 ms.

Observe the closing render in the page during a real button click. Check the action, closing state,
exit animation, cover and eventual removal even if the runner gets control back late. Both delayed
click cases passed with the observer. The delay was only for reproduction.

The retry also measured a scaled card and the Arcadia tests saw an unfinished Library gesture.
Include the shared test changes from 2026-12-11-preview-card-state.md and
2026-12-12-arcadia-flick-samples.md. No app code or CI pass criteria changed.
