# Keep attached toolbar rows with their hosted window (`feat/arcadia-library`, 2026-12-13)

Extends `2026-12-11-parked-strip-space.md`. On the Mac at 01:37 and 01:41,
Music showed a 52 pt toolbar and a second 32 pt strip, each as wide as
its main window in the same macOS Space. Each time Margin tried to park
that second strip the main window went off screen into no Space. Bringing
it back brought the strip back too. Repeated corrections cost Music its
tile, then its full-screen placement. Nine placements took 1.04–2.11 s
each. In window mode the window kept a height of 1,289 pt for a 1,392 pt
page. This is independent of the HTML tab layout.

The native host required every strip to touch the top edge even though
the classifier recognizes a band below that edge. Use the existing core
`toolbar_of` check for a hosted window too. Keep the same process,
full-screen and Space checks, the loop guard and orphan handling. No
extra window reads. A new build retries the best route through the
existing build-specific hold rule. Leave the user's route store intact.

The log recorded sizes and Space membership, without the second row's
exact vertical offset. Model it directly below the first row in Chameleon
and the off-screen host. Before the change the host tried to park the row
three times and stepped down. Check that an attached row stays with its
tile through a drag and reversal, and keep the existing orphan strip test.
The live check is to show Music, drag the sidebar both ways, leave the
Space and return. Watch for a missing window, a fresh placement or a
route change. The off-screen tests cannot verify Music's actual geometry.
