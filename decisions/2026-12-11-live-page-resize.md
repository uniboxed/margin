# Follow a hosted page through a drag and a space switch (`perf/live-page-resize`, 2026-12-11)

A Google results page appeared to catch up in steps during a drag and at the end of a switch between spaces
with different page sizes. Margin's log for a sidebar drag showed 109 layout changes, 86 sends, 28.9 ms median
until the window reached its bounds, two misses at the 50 ms limit and no frames held by another operation.
These timings cover window geometry. Safari and the website determine when content paints.

- A sidebar move used to rebuild the view model and run every behavior. Only a template reading `settings`
  needs that full draw. On other themes the runtime updates the settings and schedules the existing layout.
  On Arcadia and Material it can also skip changing an inherited CSS variable on every tab. Both opt into
  `m-resize-box` for their sidebar and matching page, edge, loader and launcher. Other layouts keep using CSS
  for their own gutters and masks. A state push, cancellation or release reconciles the stylesheet and clears
  temporary box styles. A drag's style changes alone need no second layout from the overlay's observer.
- A divider's first frame and a frame after a state push check the whole split. Between those, only the two
  adjacent flex weights and the divider's accessible value change. The measured pane rectangles still go to
  the host together. Release runs the full layout and saves once.
- Supersedes the fixed-size part of 2026-12-11-theme-card-edge.md for one tiled Safari window. A shrinking
  axis follows the card directly. A growing axis gets a head start under the old card, then takes the current
  size plus a third of the remaining distance, rounded outwards up to the target. That covers about 20 ms
  of the card's 0.32 s critically damped spring. The existing settle before growth and exact final placement
  remain. Other apps and covered routes keep their earlier behavior. Simply removing the settle risks showing
  a strip of the browser window before the page draws.
- Kept the existing limit of one outstanding change per host and the newest pending layout. A shorter timeout
  would have allowed more work to pile up on a busy Safari. No extra timer, polling, page script or snapshot.
  Live reflow can cost the browser more during the switch. A slow page can still miss frames.

**Measured locally against 69d0e5d1.** Headless, hosted Arcadia in a 1440 × 900 document with the mock host.
After one warm-up, alternate five runs per build, each 60 synthetic pointer moves of 3 px reversing halfway.
Flush the layout after each move and require all 60 reports. Median elapsed time per move across the runs
fell from 11.23 to 2.52 ms in WebKit and 4.27 to 0.80 ms in Chromium. An earlier run before freezing the
updated view model gave 8.58 to 2.02 ms and 3.04 to 0.55 ms respectively. Replacing just the CSS rule or writing
the same inherited variable on the sidebar still left most of the WebKit cost. These are synchronous theme
measurements, excluding transport, native painting and the hosted site's own work.

**Checks.** `tests/theme/behaviors.test.ts` covers both sides in all five themes, mid-drag state, cancellation,
bound settings and lost capture. The split and motion suites exercise the browser layouts. Rust session tests
check intermediate and final placements, reversing, mixed axes and fallbacks. Real Safari paint timing, edge
flicker and resource use during repeated switches need the live page resize check in TESTING.md.
