# A split's pane the Library's slide pushes off the display keeps a point on it (`fix/slide-pane-off-screen`, 2026-12-06)

Tirth, 2026-12-06: "some crashes happened". Nothing crashed: no crash report, and Margin, Safari, Reminders and Music
kept running. Margin's log showed what looked like crashes. Reminders and Music were split, Music the right pane. The
Library opened over the hosted page: Arc's slide moves the page area right and keeps its width. That pushed Music's
pane to x 1730, wholly past the 1512-wide display.

A full-screen window's tile in Margin's Space needs at least a point on the display (margin-core `host::layout::tile`).
So Music's tile was refused, and Margin placed it again "out of full screen and in". That failed ("no room for it"), so
Margin backed Music out into window mode. Its own Space ended, macOS showed the Desktop with Finder in front, and
Music's window sat clamped at the display's edge, failing every place after.

**Decided:** in margin-core, `page::panes` (what the engine places a split's panes at) holds each pane with at least a
point on the window's content (`page::area::held_on`). A pane wholly past an edge moves back until one point is on,
its size kept. A pane partly on stays as it is. That point lies under Margin's window, outside the page area's hole,
so nothing of it shows. Its window stays a full-screen tile in Margin's Space through the slide and comes back with
the page area when the Library closes.

The loader covers' pane rects (`page::cover`) are left as the page laid them out: they're drawn in Margin's own
window, where off the display is simply not drawn.
