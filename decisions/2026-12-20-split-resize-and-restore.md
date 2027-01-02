# Draw Safari panes during a drag and place their windows together on release (`feat/arcadia-library`, 2026-12-20)

Follows `2026-12-20-split-drag-keeps-its-tiles.md` and `2026-12-20-split-pane-under-cover.md`.
Supersedes the freeze fallback for empty Spaces in `2026-12-18-leftover-exit-retries.md`.

## What held up the drag

On macOS 27.3, a split of one Safari window above three reported new geometry every 61.8 ms at
the median during a 14 s drag. There were 208 display freezes. A tile has to move next to the base
before macOS can lay it out, temporarily taking the previous neighbour's size. Showing those moves
exposes unrelated panes. Hiding every move holds back the entire display, including the divider.

Reading owners together and starting with the adjacent tile saved a transfer. On a four-second row
drag with those changes, 71 native updates still took a median 22.5 ms writing tiles, 15.9 ms waiting
for them and 15.4 ms freezing and revealing the display. The mixed and window-mode paths keep live
placement, with each tile's launch, owner, identity and Space checked on both sides of a transfer.

## What changed

- For a split made entirely of Safari tiles, ask the existing Safari copy for its visible pages once
  per drag. The pictures stay in the native window in memory. The extension refuses private windows.
  Each picture is clipped to its own pane under the existing rounded ground. A growing pane shows
  the page's edge colour beyond its original extent. Text keeps its scale. The page contents, including
  video, stay at that instant until release. The real windows reflow under one hold through ordering
  and publishing the final holes. The panel keeps input away from the old window positions meanwhile.
- On release the original code still waited for every pane separately and requested Safari focus
  again. The trace showed the four windows taking each other's positions in turn, with a release
  taking up to 722 ms. Send the final sizes together under the hold. Check for the same windows,
  ownership and all four landing together, including a second read after a server frame. A miss
  takes the normal repair path. When nothing needs raising, keep focus if the front app and its
  focused window already match.
- Missing, mismatched, late or changed pictures fall back to native following using the newest frame.
  A cancelled request cannot attach to the next gesture. A change of visible hosts or page removes
  the pictures, as does the final placement. An unchanged placement can send nothing, so a 350 ms
  backstop also clears them. One window, cards and app splits keep their live paths.
- A restored Safari can lose a 52 pt toolbar band while opening the first window. Match the original
  pane measurements to their items, use the new row heights before taking the cover pictures, and
  recheck the actual placement requested in the session. A measurement arriving during a show can
  need a new placement even if there was no window for the first notification.
- A failed first Safari window request used to fall through to a second attempt inside the split.
  Even when that attempt succeeded, the main window missed single-window admission. It then opened
  in window mode with a different toolbar height. Retry once outside the split for transient launch,
  window or placement failures. A superseding pick or a dialog stops the request.
- A delayed empty-Space cleanup ran after four panes appeared. The Dock accepted the exit but stalled.
  The 1.7 s watchdog released the freeze and macOS reported a different active Space even though the
  panes were visible. Allow only one cleanup at a time, before hosting, with a cover drawn over Space
  changes. Leave an empty Space for a later entry when the cover is unavailable.

## Checks

The host tests exercise a four-pane row, cut panes, refusal, cancellation, placement on release and
covered cleanup. Page and session tests cover changed row heights before and after opening, including
a main pane out of page order. See `TESTING.md` for the remaining Mac checks.

## Measurements on the Mac

The signed build reopened all four panes with the corrected 500 pt top row. Each of the three
following window requests had a cover. No freeze watchdog fired during this restore. An old empty
Space was still listed. The repeated four-second, 120 pt row drag out and back reported 188 layout
changes, median 16.7 ms, p95 33.5 ms. No intermediate tile transfers or display freezes were needed.
A separate display sample tracked the divider at four points. The rightmost sample saw 187 position
changes (median 16.7 ms, p95 33.4 ms, maximum 50 ms), up from 27 in the earlier run with native
writes. All 257 samples had a common divider band across the four points. This is a measurement of
one split and display, with 60 pointer events per second. It cannot establish a minimum frame rate.

The final signed build, including the change to placement on release, reopened the same four panes
with matching bounds. The four-second repeat had 177 layout changes. On screen the divider changed
position 174 times, with a 16.7 ms median gap, 33.4 ms p95 and 50 ms maximum. All 322 samples had a
common divider band. In a separate test the top pane changed from 500 to 428 pt, then back to 500.
The last of the four windows reached its final bounds about 83 and 59 ms after release respectively.
Margin completed placement in 106 and 84 ms. Both short drags had a median interval of 16.7 ms.
The return drag had a long tail (116.3 ms p95 between page reports). Those delays occurred before
release, even with no intermediate native placement. The display sample ended partway through that
return, so it doesn't measure the whole of it.

Repeating that short test without sampling the display gave 71 and 54 page reports, both with
a 16.7 ms median and p95 of 17.6 and 35.0 ms respectively. The windows reached their final sizes
in about 86 ms each way. The earlier long gap didn't recur. Its cause remains unconfirmed.
