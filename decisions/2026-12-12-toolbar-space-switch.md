# Draw the toolbar with the destination page (`feat/arcadia-library`, 2026-12-12)

This extends `2026-12-12-settings-first-frame.md` and `2026-12-12-toolbar-motion.md`.
In the 22:53 recording, Settings first had a centered address. On the return
swipe the website showed a light full URL before its dark domain appeared.
The page already had the right address. The outgoing sidebar still supplied
the toolbar layout, stylesheet and profile until its slide or momentum ended.

Wait for the host to confirm the window's selected Space. During a change of
bundled themes, keep the old controls inert until the destination is ready.
After lift, use the same checked package read for the toolbar, Settings and
the eventual sidebar. Keep one set of buttons in the page's measured slot
and isolate the incoming styles there. With the same theme, reuse its sheets
and take the destination's profile and colours while the sidebar catches up.
Reuse the existing background palette and tab tint. Moving the card must
leave that tint live even if it changes during the animation.

Four off-screen WebKit round trips replayed the swipe with simulated host
replies. From sending the new state to sampling the destination toolbar,
Settings went from 333–345 ms to 30–42 ms and the website from 524–548 ms to
25–28 ms. In the revised build the first frame sampled in each direction
already had the final address format, height, background and field border.
Across WebKit and Chromium, 16 mid-swipe reversals with both motion preferences
kept the Settings address and a single form through 1,099 frame samples.

Two Chromium comparisons ran ten round trips per build after warm-up, with
the order reversed on the second run. Renderer task time was 2,457 and
2,581 ms before, 2,454 and 2,561 ms after. The post-collection JavaScript
heap ended at 6.95–7.14 MiB before and 6.97–7.17 MiB after. Each return
sample had 5,059 DOM nodes and 116 listeners. This measures the overlay,
with no estimate of whole-app CPU or memory on a live Mac.

Imported layouts still use their full mount. A late host message, theme
validation or a site's first colour report can still take time. Check the
actual display and Safari composition using the steps in `TESTING.md`.
