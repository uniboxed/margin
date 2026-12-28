# The Dock stays away at the display's edge on Margin's Desktop (`feat/arcadia-library`, 2026-12-28)

**What was asked:** "when i go to bottom edge, dock shouldn't be opening at all." Until now Margin only had the Dock hide itself on its
Desktop, and it came up over the page whenever the pointer reached the edge, as any hidden Dock.

**What's built** (`shell/DockEdge.swift`): while Margin's full-screen look is on the Desktop shown and the pointer is within 250 points
of the Dock's edge, a tap on moves and drags holds the pointer 4 points off that edge, and cuts the push that would take it there.
The Dock never hears of the edge. On whichever side the Dock is. Not where another display lies beyond the edge, nor in a corner with a
hot corner set. Margin as an ordinary window, and every other Desktop: the Dock as always.

**Measured on 27.3** (pushes given to IOKit as a mouse's): untouched, the Dock is up 0.28 s after the pointer is in the last 2 points,
or 8 points off with a push that would reach it. A tap that moved the place alone wasn't enough, the push has to go with it. With both:
never up in 9 pushes of 10 (six of them IOKit's), and up in the very first, by a test program just started; not seen again.

**Turned down:** `NSApplication.PresentationOptions.hideDock` (counts only while Margin itself is the front app, and an app it shows mostly
is); a longer delay in the Dock's own settings (the person's, and the Dock has to be restarted for it); a window over the edge (the Dock
hears the pointer, not the windows).

**What it costs:** the last 4 points of the page can't be pointed at (the frame is there in nearly every theme). Off the edge nothing is
listened to.
