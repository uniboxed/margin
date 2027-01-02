# Resize the real windows throughout a split drag (`feat/arcadia-library`, 2026-12-20)

Supersedes the drag pictures in `2026-12-20-split-resize-and-restore.md`. Keep the restore,
Space cleanup and final placement fixes. Keep the separate covers used for opening a window or
changing Spaces. A divider or sidebar drag never requests a page picture or installs an image layer.
A page can now respond to viewport changes, play video and scroll its own content while resizing.

## Native placement

macOS 27.3 lays out only the tile next to the base. Moving a pane into that slot briefly gives
it the previous pane's frame. A gap is counted once for every guest when the server calculates
the available width. Jumping from the rightmost to the leftmost pane can therefore send a large
intermediate width to Safari.

- Compute the native frames for a whole tick before writing the first one. Skip tiles already at
  their requested frames. Start with the adjacent tile, working back through the row when the
  previous tick ended on the right. Keep the base at its original width and the gap and reservation
  writes in the order that protects the minimum width.
- Verify the group before and after the sequence. Check the base, count, tile position and
  destination window's identity after each transfer before writing any geometry. Submit the
  divider writes together, without a separate drawing fence on each pane. The individual
  divider path still uses its fence.
- The existing short display hold protects one native step. It ends after the windows land and
  Margin updates its openings. Bind the openings to the measurements for that step. New pointer
  events during the wait replace the pending request. Never publish the previous gesture's
  openings during a second drag. The regular placement and focus checks run on release.
- At startup LaunchServices occasionally stopped listing Safari while its window was still present.
  This left the first pane in window mode. During companion creation, allow that lookup to recover
  within the existing deadline, only for a Safari launched by Margin and still owning the same
  window. The Dock request still needs the original launch, window and Space.

## What the experiments ruled out

One pane above three on the Mac, 120 pt out and back over four seconds. Only the divider's
brightness at four points and the four window bounds were sampled. The first experiment used
a display update deferral in place of the transition hold. It exposed intermediate layouts on
32 of 237 samples. Removing the individual drawing fences and preparing the writes up front
reduced this to 4 of 155. Keeping the gap fixed and moving the base divider between panes
made the problem worse again, with 35 of 189 samples missing the common gap. Neither the
display deferral calls nor the varying base width are used.

## Presentation and checks

With a new hold immediately after the previous one, all four windows could reach their
destinations 76 times in a drag while only 28 changes of the divider reached the display.
After each release, wait for the panel's next display callback, capped at 25 ms if the display
stops. Keep accepting the newest measurement during that wait. A single pane uses the
existing direct path.

On the signed build, the column drag in the lower row sent 105 sets of window placements
in 4.1 seconds. All 420 bounds checks passed. Only the two affected windows changed.
The two outer panes kept their frames. The common divider was present in all 124 samples,
with 62 distinct movements and a median of 50 ms between movements. The final placement
completed 30 ms after mouse-up. The sample counts include unchanged frames around the drag.

Two row drags on that layout sent 65 and 76 sets of placements. Both showed 42 movements
of the divider, with a median interval of 66.7 ms. The common gap stayed visible in 64 of
64 and 82 of 82 samples respectively. The first drag had one late placement at reveal and
took 1.2 seconds to finish, including bringing a Safari window to the front. In the repeat,
all 304 placements were confirmed and the final layout completed in 30 ms. The four windows
returned to their starting bounds both times.

The shared Space still requires separate native transfers. Full-rate presentation and
flicker-free page contents are unproven. The divider check cannot detect a page that paints
late inside its own frame. Repeat with moving content and with mixed apps as in TESTING.md.
