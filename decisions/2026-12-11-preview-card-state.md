# Measure the preview at rest and interrupt its opening on the page (`feat/page-toolbar`, 2026-12-11)

WebKit's preview tests failed on two different themes in the same CI run. Liquid Glass measured an inset
of 83.85 points instead of 79.2 while the card was scaled. On Material the runner dispatched Close after
the app had already received the third opening notification.

Before measuring or clicking, check the drawn card against its unscaled layout width as well as checking
the backdrop's animations. For an interrupted opening, dispatch Close on the first frame in the page and
assert the card was still growing and had sent no new notification. Keep the final geometry tolerances,
the notification count after closing and the production animations unchanged.
