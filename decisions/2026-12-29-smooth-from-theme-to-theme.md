# Smooth from theme to theme (`feat/arcadia-details`, 2026-12-29)

Tirth: "when i switch between themes it happens so instantly that it looks like it flickering … it all needs to be smooth". Filmed frame by
frame on his Mac, it wasn't the fade: several things around it changed all at once.

- **What slides or springs is a `cubic-bezier()`, never a `linear()` of many points.** WebKit moves the latter on the page's own thread, frame
  by frame, so a slide stood still for as long as the page was busy drawing the next theme; a bézier the system plays by itself. The nearest one to
  each spring is worked out (`bezierOf`): 0.3% off Arc's switch on average, 2.4% at most. The color goes with the slide the same way (`playSpace`).
- **A click to a space of another theme starts from rest** (`themedEasing`, 0.28 s). Arc's own switch is more than half of the way there in its first
  frame, which with a whole new look after it read as a flash. Within Arcadia it's still exactly Arc's; a theme whose whole window is
  in the space's color can ask for the softer one (`--m-swipe-click: soft`: Liquid Glass). The list is drawn where it starts first and moves
  two frames later, else drawing the space that's coming ate the slide's beginning: 40% of the way was gone in the first frame seen.
- **Light and dark change under the whole drawing.** The window turned with the click, while the theme before was still in sight: it went white, or dark, in one
  frame. The page now asks the app to keep it (`appearance`, `hold`) until the next theme's drawing covers all of it; the app lets go by itself after 3 s.
  With no slide (the sidebar hidden, less motion) it's asked before the space is; a swipe begun while the window turns keeps the theme it's in.
- **The theme on screen stays in its own light or dark to the end**, and so does the space sliding in in it: a dark space coming turned
  Linear's bar white, and Liquid Glass's glass dark, in one frame before the next theme covered them (`keptIn`).
- **A space far along the list**: only the themes of the three nearest are read ahead. Another's is read as the slide begins, not once it has landed
  (`hurry`), and the window is kept in its light or dark till that drawing is in, for a second at most.
- **Nothing is taken away before its place is taken.** To Settings, a theme's page or an empty space, the app was told at once that no window stands
  there any more and closed its opening: bare ground for a frame or two. It's told once that's covered, and the app keeps the opening until the page
  has drawn there. The base goes over a window left only then too.
- **The page area belongs to the space that's coming, from the click on**: Settings came in the colors of the space before and turned at the end.
- **The first split after a start covers nothing.** A pane's window made just as Safari's toolbars were being hidden wasn't known to have none, so the page
  beside it went away for a loader. It's looked at when it's asked for (`seesBare`).
- **Settings' switches are drawn as they are**: they slid into place each time it opened.
- **What's open over a page is in front of an app's second window too** (the sidebar brought out, the command bar, a menu, a panel of an
  added theme's).
- **The curves are worked out once**, not with each landing: the search for the nearest bézier took a few milliseconds, just as a slide begins.
