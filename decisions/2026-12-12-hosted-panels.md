# Keep a hosted page in place when its app opens a panel (`feat/arcadia-library`, 2026-12-12)

This follows 2026-12-11-page-toolbar.md. On the Mac, opening another Safari
window demoted the hosted window to a dialog. The engine adopted the new
window in its place and tried to fit it twice. A subsequent Settings window
appeared above the page but below both overlay windows. Each return to the
Space also handed the keyboard back to the page.

A hosted window reporting AXDialog stays a main candidate. The usual frame
and visibility checks still decide genuine replacements. When giving back
the keyboard, check the current order before raising the host. Leave a
separate window of that app above it in the same Space. A direct click on
the page still works normally.

The existing order check can yield to a focused auxiliary window, dialog
or popover inside the page when already above the host. Keep the checks
for visible apps, a stable Space, toolbar strips and sidebar overlap.
The check uses the existing poll. No new periodic work or permissions.

Send a native toolbar request before dismissing the menu. Cancel the
pending click and Space-return hand-backs and let the menu release the
keyboard without raising the page. Listing extensions, copying a screenshot
and dismissing a menu normally keep the ordinary focus behavior.

Exercise a hosted dialog with a separate Settings window in the shared
Chameleon scenarios. Also check pre-poll window order, Space changes,
normal focus restoration and toolbar buttons in the off-screen suites.
Real popup position and keyboard input still need an installed Mac check.

The original classification failed the new regression with the page marked
Dialog and the panel Main. In the app harness, closing Preview reports its
geometry and pointer regions in separate messages. Check for both before
starting the pointer tests. Two other intermittent failures, the backdrop
layer at full-screen entry and a late reply in a simulated second window,
passed in isolation. Keep the original assertions and deadlines for both.
