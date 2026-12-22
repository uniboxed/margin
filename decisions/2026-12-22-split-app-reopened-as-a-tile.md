# An app that can be a tile comes back as one, in a split and after the Dock's slide (`feat/arcadia-library`, 2026-12-22)

Two ways HostsMachine still failed to be a tile, found on the real screen while checking `2026-12-22-windowed-apps-stay-put.md`.

## Reopened inside its split

HostsMachine quit while its split with Calculator was up, and its row was picked again: it came back in window mode, on the
Desktop. A split's first app is opened alone first and taken in then (`applyLayout`), but not while another pane is still
shown, and within a layout only a pane was taken in (`tryDirect`). It wasn't about windowed apps: beside a second tile the
stand-in did the same. A first app started afresh within its split is now taken in at its pane as the others are
(`freshMain`), Safari's excepted. On the real Mac, quit and picked again 12 times: a tile each time, in 0.58 to 0.79 s.

## Put in a full-screen Space of its own by the Dock

Once in the real-apps suite its open failed after 13 s ("Could not safely place this app in Margin"), its window left in a
full-screen Space of its own. An app that activates itself as it launches has the Dock slide to its Desktop, about 60 ms
after its window opens. In Margin's log of the day, 81 launches: no slide in 72, one before the Dock was asked for the tile
in 5 (all placed), one just after it in 4, of which this one failed: the tile was moved during the slide, and the Dock
undid it at the slide's end.

- Not done: waiting for a slide before each ask. Most apps come to the front with none, so it would slow every launch.
- Done: `leaveDocked`, which asks a window out of the Dock's Space after a failed admission, now knows it in a Space of its
  own too. The window goes back to its Desktop and the Dock is asked once more, in the same open.

The stand-in failed the same way, with the same message after 13 s, and places it now. The race didn't come up again in the
12 opens above, so the second ask hasn't been seen on the real screen.
