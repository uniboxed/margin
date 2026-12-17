# Keep the opposite edge stationary during a sidebar drag (`feat/arcadia-library`, 2026-12-17)

Supersedes the speed-dependent border and divider stepping in
[resize coverage](2026-12-17-resize-coverage.md). A fast drag used to
move the far side of the toolbar and page inward by up to 32 points
for the rest of the gesture. The divider could only catch up 16 points
at a time, even when the pointer had already stopped moving.

Keep the Space's normal frame and clip to the actual window coverage.
Only a sidebar covering the page waits for WebKit presentation. On
expansion send the newest width straight to the existing live pump.
Keep one request in flight and drop superseded widths. The toolbar
and Space background still follow the same opening.

The unfenced full-screen divider can translate the previous window
surface before the app redraws. On 26C62 the system divider sends a
drawing fence and the Space layout code skips that translation when
given a fence. For live single-Space sizing, send a fence from Margin's
own window and target the parent Space so the selected app still gets
its resize. Keep the ordinary divider on admission, selection, repair
and when a fence is unavailable. Do not force a synchronous redraw.

## Checks on this build

On display 1 at 2560 × 1440, six rapid back-and-forth drags in Safari
originally showed a wider border in 123 of 144 recorded frames. Removing
the inset alone exposed the background in 55 of 151 frames. With the
fence, the right inset stayed at eight points in 149 + 150 frames. In
a separate pass the toolbar and page had the same leading pixel in 141
frames. These are cropped samples of one page, not a refresh-rate claim.

At 15 points per input, sampled about every 17 ms against the previous
input, median origin error as the page grew fell from 45 to 15 points.
As it shrank the median went from 33.5 to 30. Fast reversals still lag.
The short wait to cover before shrinking is intentional.

In the five-app fixture the shell supplies the leading inset only while
first. After a removal the guest goes first and needs the explicit inset.
Both divider variants failed that check with the old fixture. With the
correct reservation the fenced trial followed 300 of 300 drag writes and
completed removal. Active display restoration timed out inside the probe.
The independent post-exit check matched both original displays, Spaces
and the active display. A separate launch with Margin on display 2 and
Safari on display 1 failed ownership verification before any live drag.
Retained that safety check. Relaunching on display 1 hosted Safari again.
