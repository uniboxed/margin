# Reveal the far edge of the page when the hosted window covers it (`feat/arcadia-library`, 2026-12-12)

Following `2026-12-12-toolbar-motion.md`, opening Library could still expose the native background
at the edge opposite the sidebar. The covering frame has to paint before the hosted window moves.
That frame was also uncovering the far margin, where the hosted window could still be eight points
short. The native report can be the intersection of the requested and actual window positions.

Use that report to advance the outer edge independently. Keep the rounded frame, toolbar clip and
background cut together until the corner clears the display. Ignore a stale report moving that edge
back. The toolbar and page keep their full layout width, including while the margin is covered.
Use the existing native reports and slide cleanup without an extra timer or window.

The off-screen pixel check failed on the previous code in both WebKit and Chromium. It holds a
partial window under the moving page and checks the outer margin before and after the window catches
up, including a stale report, both sidebar sides, solid and gradient backgrounds and the toolbar
on and off. Display timing with a real Safari window remains a manual check.
