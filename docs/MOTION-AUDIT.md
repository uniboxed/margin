# Margin motion audit, 2026-12-21

The divider's part is history: since 2026-12-24 its windows follow it live
([decision](../decisions/2026-12-24-split-divider-live.md)). The figures are that day's, with the
five built-in themes there were.

On this Mac, keeping the guest windows still during a split drag removed the repeated
window movements seen in the earlier trials. The screen checks below cover the divider
and the selected reference points. They cannot rule out every visual artifact in other
apps, on other displays or during a slow final placement.

## Four panes on a temporary display

The isolated test used the Arcadia runtime, the Swift pane effect, and four independent
disposable app processes with local WebKit pages. One pane sat above a row of three.
The test drove 135 pointer changes, reversed direction, paused for 350 ms, and released.
The test display was 1400 × 900 at 60 Hz. Only that display was sampled. No personal
browser window, profile or installed copy of Margin was involved.

- All four native window frames were unchanged in 125 checks during the gesture.
  The four pages reported zero resize events while held and one each after release.
  Their input values survived. Focus stayed on the same app during the drag.
- The screen sampler observed the guide 40 ms after the gesture started. From its
  first appearance through release, it stayed visible in all 179 sampled frames.
  The fixed sidebar colour sample never changed. The longest interval between
  samples during that period was 33.3 ms. This measures visibility, not 120 Hz output.
- The runtime saved once. All four windows reached their requested frames in 31.4 ms
  on this run. The test apps accepted one rectangle apiece over a local test channel.
  Real third-party apps use Margin’s native placement engine and can take longer.
- Transferring focus to each test app took 23–36 ms. All four windows kept their
  geometry and hit targets and remained in the same Space through the four changes.
- A separate run with four windows in one app also kept all frames fixed in 127 checks.
  All temporary displays were removed. The display list, Spaces and active display
  matched the starting state after each run.

The temporary display and app fixtures use existing lab facilities. Margin’s resize
preview itself uses the existing transparent panel and WebKit overlay. It takes no
pictures and makes no per-frame placement requests.

## Other interactions

Run `node tests/theme/bench-motion.ts` on an otherwise idle machine. It drives the real
theme runtime with a mock host and a 200-row starting Space, blocking network requests.
Each engine runs all five built-in themes. Each theme gets 32 changes per workflow,
plus 100 divider updates on a four-pane tree. Window mode changes exercise Margin’s
layout response. They do not time macOS’s full-screen animation.

The table gives the range across themes of each theme’s 95th percentile in milliseconds.
It measures the synchronous update through a forced layout read. A preview step checks
the previous guide and schedules the next movement. Its time excludes the following
animation callback, compositor and guest app work.

| Operation | WebKit | Chromium |
| --- | ---: | ---: |
| Switch tabs | 2–3 | 2–5 |
| Add and select a tab | 3–4 | 2.1–8.1 |
| Switch Margin Spaces | 8–19 | 3.3–7.4 |
| Create or close a four-pane split | 4–12 | 2–9.5 |
| Change full-screen mode | 2–9 | 1–2.7 |
| Hide or show sidebar | 6–14 | 1.9–7.4 |
| Drag sidebar | 4–11 | 1.7–3.7 |
| Check and dispatch a divider movement | 1 | 0.2–0.3 |

In a separate measurement, the benchmark also counted updates that took over 50 ms
to reach the next animation callback. Two exceeded that threshold in the first
run alongside other tests, one on a split change and one on a sidebar visibility
change in WebKit. None of the 3,240 updates exceeded it on the isolated run.
All ten preview runs kept the page width fixed and saved exactly once.

Space switches were the most expensive WebKit operation by this measure. The
slowest theme’s 19 ms already exceeds a 60 Hz frame interval. Sidebar visibility
had an individual 32 ms update. Neither result supports a blanket 120 Hz claim.

## App integration

The Mac suite runs the app’s real WebKit page, bridge, hosting session and placement
logic with stand-ins for the guest applications. It checked cancellation, paused
drags, release, focus handoff, app return, sidebar resizing, full-screen exit and
re-entry, and a delayed browser response. A parked app returned in 56 ms on the clean build,
within the 120 ms loader grace. Picking an app during an eight-second simulated tab stall took about
0.1 seconds. The pending tab request was cancelled. The browser suites also exercise
sidebar animation, Space swipes and theme changes.

Run `npm run test:app` separately from tests that attach a temporary display. An
overlapping run lost the Calculator fixture’s hit region and failed seven related
checks. They passed when rerun with the display configuration held steady.

The clean build passed 3,635 Mac unit checks and 470 integration checks. The project
unit suite passed 1,308 tests. The Chromium end-to-end suite passed 20 tests and the
WebKit host passed 24 scenarios. The theme suite passed 1,794 tests, with a single
picture-in-picture check skipped because the Chromium build lacks H.264 encoding.

The WebKit host now uses the app’s Swift source manifest so the link test includes
its recovery dependencies. Its background test uses the current read-only `owner`
request after the removal of `windowState`. Both 20-request bursts passed at the
original deadlines.

## Manual verification

Use a real Safari tab and another app, then a four-pane layout. Drag each axis,
pause, reverse, cancel and release, including while playing a video. Check that
the toolbars and sidebar stay put, focus and scroll position survive, and the effect
clears on release. Repeat after changing Spaces and leaving and returning to full
screen. Also check a high-refresh display, Reduce Transparency and Reduce Motion.
