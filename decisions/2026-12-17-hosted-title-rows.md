# Leave pinned app controls accessible in the shared Space (`feat/arcadia-library`, 2026-12-17)

Extends [the stationary interface](2026-12-17-stationary-group-interface.md)
and [the fixed resize edge](2026-12-17-fixed-resize-edge.md).

On 26C62 some apps have a separate full-screen title window. In a
controlled launch the same sample app placed that window with the
document as an accessory and at the screen top as a regular app. A width
nudge did not reliably move it. With a 40-point top inset, Freeform
and Games left 40 of 52 points behind Margin. Notes aligned both windows.

Use the selected document's window association, owner, Space, geometry
and visibility. Recheck with the existing observations while settled.
If the native row is pinned, place Margin's toolbar along the bottom
of the card and keep the document height. Restore the usual position
when the row aligns or the selection changes. Exclude Safari, splits
and unassociated windows. Remeasure even if the size stays the same.
Keep the loader, rounded corners and transition on the same edge.
When the system moves the base tile vertically it can move the interface
after the base's move notification. Align the child on its own move too.
On the display above the primary the panel used to stay 32 points low
after a switch to Safari. It returned to y = -1080 with the change.

A fresh main Safari window restored on another display now goes through
the same checked launch placement as an app before entering full screen.
Keep the limits on ownership, extra documents, prompts and window groups.
Simulated launches cover both remote desktop and remote full-screen
foreground cases and three refusal cases. The signed app hosted Safari on
both displays. The second-display run began with Safari already on that
display, so it does not establish a real wrong-display recovery.

The page inside Safari can still draw an earlier width during fast
reversals. A recording of six back-and-forth drags found a right-aligned
page control displaced by about 15 to 45 points while the outer edge
stayed in place. Changing divider flags and holding a drawing transaction
longer failed to keep it stationary. Keep those experiments out of the app.
