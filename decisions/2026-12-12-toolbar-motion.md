# Keep the toolbar attached to the moving page (`feat/arcadia-library`, 2026-12-12)

This revises the timing in `2026-12-12-library-slide.md`. The blue edge still appeared in Library
and Spaces after a short on-screen sample missed it. The next animation callback can arrive before
WebKit presents the covering edge. On Mac, wait for the existing presentation callback for each
outward translation of a hosted tile. Apply only the position that requested it. A return or resize
supersedes outstanding moves. Bound the final wait in case the window goes off screen.

Keep the returning edge and background together until a matching native report arrives, with a
short timeout if the last report is lost. A reversal in Spaces starts from the last drawn progress.
Normal sidebar resizes and split divider drags still report immediately.

During a switch between themes the page is the reference for the destination layout. The toolbar
inside it was already at that destination while the frame moved. Use the same intermediate content
edges for the live toolbar, the host and a confirmed full tile's background cut. Keep native cuts
for partial windows and splits. Each bundled theme styles its toolbar and address field. Keep the
height and placement shared, and avoid fading dark text and a light surface through each other.

Off-screen checks cover delayed and reordered replies, reversals, both sidebar sides, Settings,
custom backgrounds and the five built-in themes. They cannot establish how a real Safari window and
WebKit composite on a particular display. The on-screen check remains in TESTING.md.
