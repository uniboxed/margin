# Keep full-screen apps in their own occupied Spaces (`feat/arcadia-library`, 2026-12-15)

The [previous experiment](2026-12-15-native-presentation-handoffs.md) left an empty Space
when a tile moved next to Margin. A later experiment selected a disposable app's actual
Mission Control thumbnail on macOS 27.3. The correct document received the keys. The
library could select its original tab in a different Margin Space without issuing a
second system switch. The experiment used simple panels and a disposable library.
It did not measure first paint in the installed app.

On the process placement path, keep an eligible app launched by Margin in the native
full-screen Space it just created. Reserve room there for the interface. Move the
window's existing WebKit content into one nonactivating panel on that display after
checking the document, geometry and panel membership. Retain the document and its
identity when switching away. There is no renderer per app or new polling timer.
Selecting Margin itself returns the controls and shows a card for the app.

The workspace notifications share a check on the engine queue. Match the launch,
window, display, Space and tile, then validate the original Margin window and tab before
committing the selection. Reject ambiguous ownership, prompts, pending user requests
and split layouts. The existing crash marker records the applied insets at committed
sizes. Release them only when the same document still owns the matching reservation.

Mission Control lists each occupied Space. A different display, a different Margin
window or an app with a replacement document needs fresh verification. Safari, borrowed
windows, splits and windowed hosting continue to use the existing placement mechanisms.
`MARGIN_INDEPENDENT_APPS=0` disables the new path for comparison. No new permission,
screen capture, virtual display or deployment target change. The tests cover the
session and real WebKit view off screen. The screen suite's app-switching part can
select verified test Spaces without opening Mission Control. Check real thumbnails,
first visible frames, resource use and multiple displays separately.
