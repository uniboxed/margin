# Use one pointer for menu highlights and control hints (`feat/arcadia-library`, 2026-12-14)

This extends 2026-12-13-steady-controls.md and 2026-12-13-menu-panels.md. In a WebKit
replay, crossing the gap beside a submenu sometimes left two parent rows lit for
roughly 186 ms. A frozen WebKit hover, a delayed host point and a menu's open path
could each disagree about which row was current. Space labels, native titles and
floating hints could also outlive one another.

Use the latest point for each window. The Mac reports the sample time of a pending
point or leave so a newer direct move wins. Keep the display-paced sender and its
one outstanding call. Recheck the point on scroll and in the existing layout pass.
A stationary redraw cannot take over keyboard selection. Keep the submenu grace
period for diagonal movement and clear the previous row's fill on the first frame.
The Quick Window uses only host marks. Its long Space list needs one scrollable
column, including in Pixel.

In the bundled desktop themes, bind control titles to the same hint owner as Space
labels. Keep accessible names and draw private panel text inside its own root.
Dismiss on input, relevant scrolling, panel changes, exit or loss of focus. A scroll
elsewhere in the window must leave the current menu alone. Exclude hover marks and
floating hints from layout measurements. No idle pointer polling.

The off-screen regression tests use the app overlay in WebKit and Chromium, delayed
host replies, real pointer movements, keyboard navigation and scrolling. The Mac
harness checks delivery and idle shutdown. Physical high-refresh display timing and
the live focus handoff to Safari still need a hands-on check. Imported templates
keep their existing title behavior.
