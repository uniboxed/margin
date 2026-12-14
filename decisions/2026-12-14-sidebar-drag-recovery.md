# Keep sidebar drags independent of tab focus and return animations (`feat/arcadia-library`, 2026-12-14)

This extends 2026-12-13-steady-controls.md and 2026-12-14-window-hover.md.
The log recorded a drag start and several later switches, with no outcome
for the drag. In an off-screen Mac panel replay, giving up keyboard focus
during the second press canceled the drag and hid Clear. An animation on
the hidden window stayed at frame zero, leaving a row outside the hit
test. A later press on its close button reached the list underneath.

- Let the Mac window keep pointer ownership when its hosted page takes
  the keyboard. Trust drag event types even with an empty button mask.
  Use the release point for a missed hover report, respecting newer host
  samples and explicit exits. Keep hint dismissal independent of the fill.
- Each primary press retires stale drag markers, pointer capture, scrolling,
  click suppression and the previous visual return before activating a row.
  An outstanding edit still completes. An interrupted gesture sends no edit.
  Schedule only one edge scroll step per frame.
- Keep returning rows in the hit test across themes. Skip the animation
  when hidden and bound cleanup if playback stalls. Record the outcome
  without tab information. No idle polling or new window monitor.
- Replayed back-to-back drags in the off-screen Mac window and checked
  stalled returns, lost events, immediate close, scrolling, stale samples
  and a still pointer in WebKit and Chromium. Physical trackpad input with
  a live hosted page remains a separate check.
