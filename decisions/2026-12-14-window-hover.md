# Track rapid pointer moves in open menus (`feat/arcadia-library`, 2026-12-14)

This supersedes the focus handoff in 2026-12-14-hover-ownership.md and
extends 2026-12-11-palette-websites-and-hover.md. Opening a menu gave the
panel the keys and stopped the window's pointer reports. WebKit could then
deliver a crossing after the frame that should have lit the new row.

Use the Mac window's latest point for the theme, panels, hints, menu navigation
and palette throughout a focus change. Keep browser input for clicks, drags,
editing and cursors. Windows and extension pages keep browser hover. Only
rewrite selectors for a window that supplies points. Drop the document-wide
search for frozen browser hover. Ignore samples older than a press, keyboard
selection or dismissal. Recheck on scroll or layout without stealing keys.

Send the first move immediately. Allow a small amount of scheduling jitter
near a display interval so a regular move needn't wait another tick. Coalesce
faster moves and exits, keeping one WebKit call outstanding. Stop at rest.
Sending extra calls for large coordinate jumps cost up to 200 calls in two
seconds instead of 122 in a fast sweep, with little consistent improvement.

In an off-screen Mac WebKit replay, 125 samples per second, three per row,
reversing at the ends, the + menu matched the last sample on 75 of 119 frame
callbacks, up from 42 of 120. Site controls matched on 75 of 119, up from
43 of 119. This measures computed fills at frame callbacks on a 60 Hz Mac.
The timing of moves relative to frames matters, especially at 60 samples per
second. These are synthetic measurements, with no physical display latency
or whole-app CPU and memory measurements. Check real high-refresh hardware
separately. Regression tests cover the two popups, delayed browser moves,
keyboard navigation, scroll, hints, browser-only windows and idle shutdown.
