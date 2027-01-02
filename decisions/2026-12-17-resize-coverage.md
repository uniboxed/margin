# Paint the visible app opening and toolbar together during a sidebar drag (`feat/arcadia-library`, 2026-12-17)

Follow [the stationary base](2026-12-17-stationary-group-interface.md).
In Freeform, the window server's model put the right edge at 2552 in
all 363 samples. The displayed window moved up to four points past or
short of that edge. In a recording of repeated faster reversals a strip
of the app behind it showed in 45 of 134 frames.

Keep measuring the pointer's requested layout. For a single confirmed
full tile, intersect the opening with the reported window coverage.
Use that same rectangle for the toolbar and the existing Space picture,
gradient and grain. Extend the flat frame in the two built-in themes
that paint it with a spread shadow. Yield to other layouts, missing
windows and splits. On release allow up to 180 ms for confirmation. The
existing resize pump refreshes the opening on the last landing even
when the pointer stops. There is no new timer at rest.

On this Mac the window origin can move before its app draws the wider
frame. In the shared full-screen group, use up to eight points under the
right border during growth. Keep the extra width through reversals, then
place the exact frame at release. Leave parked apps alone. This alone
removed the strip in an ordinary drag, but still exposed seven points
in the fast case. Cover large steps with up to 32 more points of the
Space background. Hold that width for the gesture to avoid pulsing.
When a shrinking page covers the window, use the same WebKit presentation
callback as Library before moving the native window. Reversing cancels
the outstanding cover.

A first stress run left a single exposed frame before the cover appeared.
Allow for two coalesced steps and prepare the trailing edge on either
stroke. Wait for presentation on large leftward steps too. A turn can
receive a late report from before the widest sidebar position. Keep
that position covered until confirmed, with a 50 ms limit in case the
pump coalesced it away. The measured geometry stays independent of
these presentation insets. The shadow belongs to the visible opening.

The window server can combine several drag updates. During grouped
growth, advance the divider by at most 16 points at a time and give the
latest target back to the existing live pump. A newer pointer position
supersedes it. A paused pointer still reaches its target. Release does
the usual exact placement. This does not change the layout of splits or
make parked windows follow the drag.

An initial limit of 24 points still exposed eight points in one frame
out of 136 in a repeat run. Prepare the extra width on the first divider
move in either direction, so the first reversal no longer changes the
reservation. Two 16-point advances now fit the maximum extra cover.

With that adjustment the far edge stayed covered for all 264 sampled
frames, but on two of 331 sidebar frames the new origin arrived about
one step ahead of the app's pixels. On a fast expansion keep the previous
confirmed edge through the next animation callback. Coalesce incoming
reports into that callback and cancel it when the gesture is discarded.
This affects the opening and toolbar only. The native request is unchanged.

A single callback still allowed one reversal flash in 328 frames. On
the first fast expansion after a change of direction, wait through one
whole paint using two callbacks. Subsequent steps use the next callback.
Both WebKit and Chromium tests exercise the first callback explicitly.

One restart failed to verify Freeform's full-screen tile before resize
began. A normal quit of that test launch and a new selection in Margin
restored it. Admission is separate from this change and remains an open
issue. The screen checks used Freeform on the main display on 26C62.

Final signed review build, two repeated fast sweeps at about 900 points
per second and one ordinary sweep. No background from the other app
was detected on the right in 124 + 129 fast frames or 130 ordinary
frames. The toolbar and app's visible left edges agreed within one
pixel in 331 of 332 fast frames. A single reversal still exposed a
29-pixel strip there for one frame. Both runs restored x 340, width
2212. These are cropped samples, not a guarantee for a delayed client.
The separate long screen suite was not run.
