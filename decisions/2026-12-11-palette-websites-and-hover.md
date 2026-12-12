# Offer website homepages and keep highlights with the pointer (`perf/theme-input`, 2026-12-11)

## The command bar

A new profile or a library with only deep links should still be able to open the homepage for a familiar name.
Keep the existing top hit, typed search, engine suggestions, apps, tabs, pins and Margin history in their order.
Append one explicit Website choice before the trailing archive rows when there is room. A late history answer
can add rows above it. An explicit keyboard or pointer selection follows its ID through that update. The
ordinary search and the launcher's Return keep their meaning. A website has its own checked action ID and
doesn't train the search row. Tab still searches within a supported site.

Use exact names from site search and a small built-in table (251 distinct destinations together). An exact
label from a matching HTTPS page can supply a less common host. Only look at rows already ranked for this
window. Skip an existing homepage, typed URLs, multi-word queries and scoped searches. Don't infer a .com
for an arbitrary word, suggest a domain from a page title, read Safari history, or add a lookup, favicon
request or visit when a row appears. Existing search-engine suggestions still follow the user's settings.
Coverage outside that list depends on matching local results. The table needs maintenance as sites change.

## Pointer and keyboard

This extends 2026-12-11-theme-input.md. A move within a palette uses its current immutable results. Update
the two highlights and field, reuse the rest of the window and check the current action again on activation.
Menu focus drives the highlight for both input methods. Ignore movement inside an item and return focus to
the menu when leaving a highlighted item for empty space. Remove delayed fills and markers on high-traffic
controls across the built-ins. Keep intentional opening, swipe and press effects. Imported themes choose
their own CSS and share the runtime changes.

On Mac, send the first move after a pause immediately. Coalesce a burst on the web view's display link with
the current screen's maximum as the preferred rate. Keep one call outstanding and retain the latest point
or leave. A single fallback covers a view whose display link has stopped ticking, including off-screen tests.
Pause on idle and invalidate on teardown. WebKit, macOS and the display determine the actual cadence.

## Checks

Headless WebKit and Chromium, all five built-ins with the test library, 40 results. Cycle five rows, dispatch
a pointer move and read the computed background. In six batches of 20, the upper median per move ranged
from 0.77 to 1.45 ms before and 0.035 to 0.165 ms after the selection change. This measures event handling
and style resolution. It excludes input latency, compositing and scanout. In a separate Chromium Arcadia
run with collection after a 100-move warmup and each 1,000 moves, 8,037 nodes and 92 listeners stayed
constant. JS heap samples were 4.97, 5.02 and 5.05 MB. Whole-app CPU and RAM remain unmeasured.

The action test caught an invalid dotted row ID. Use the same encoding as app IDs. The right-hand Library
test sometimes read the closed sidebar's 260 px report after opening. Wait for its 417 px report as the
sliding-page case does. Verify actual pointer feel, multi-display pacing and the hosted browser manually
with TESTING.md. No claim of physical 120 Hz delivery.
