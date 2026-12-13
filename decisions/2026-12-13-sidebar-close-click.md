# Keep the sidebar close button visible through release (`feat/arcadia-library`, 2026-12-13)

With another window holding the keys the Mac panel supplies hover to WebKit. A movement of one point
with the button down cleared that hover. In the off-screen panel the press hit ×, the release hit
the title and the click went to their common row. That asked to activate the tab. ⌘W already reached
the same close operation as a successful × click.

Keep the last hover while a button is held inside the inactive panel. Leaving the panel, gaining
focus and releasing still refresh it. The theme runtime lets a mouse click that began on a close
control through only for the same control and item. This keeps drag-off cancellation and avoids
dispatching an extra close or activating a row on release. No polling or extra hover pushes.

The hosted panel test exercises the one-point movement. Theme tests cover cancellation and the
next row moving into place in both browser engines. The physical pointer check is in TESTING.md.
