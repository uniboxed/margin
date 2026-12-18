# A leftover's exit tried again when the screen is taken from it, each tile exited in turn, under the freeze when there's no cover (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-18-leftover-space-exit.md`. A leftover full-screen Space (16373, holding Discord's and Slack's
placeholder tiles, left by test installs) stayed through three launches of Margin, from 11:50 to 12:11. Tirth: "yes look
into the leftover empty space too".

## What was found (real Mac, 27.3 26C62)

- **Another app takes the screen from the leftover.** Once the leftover is current, Margin has no window on the screen.
  macOS then gives the front to the next app in line, HostsMachine here (System Settings at 10:57). When that app has a
  window on another Space and orders it in, the Dock switches there: "switching to space 1 for window(1909e) …
  ordered on non-visible space", 0.19 s after the leftover was made current (11:50:31.197, 12:11:12.891,
  12:17:37.073). It doesn't happen every time: in a bare test at 12:04:37 HostsMachine came to the front and nothing
  switched.
  - When the switch has begun before the exit is sent, the Dock refuses the exit. The current-Space read still says
    the leftover until the Dock's slide lands, about 0.28 s later (12:17:37.073 to .352).
  - The fixed 0.2 s wait then one exit lost the race twice (11:50:31, 12:11:12).
- **No cover when an app's row is shown again at launch.** Margin's page area was see-through ("Margin's 4 window(s)
  see-through where they're seen", 11:55:23), so nothing was tried. Later entries with a hosted window shown were
  refused for the same reason.
- **The Dock's exit takes out the tile it's given, not the whole Space.** With two tiles, Discord's was taken out
  ("tileWindowLeft", 12:11:13.714) and its placeholder window went with it (in no Space any more). The Space stayed
  with Slack's tile, and the Dock didn't go back to `gotospace`. One tile alone: the Space goes, as before.

## Decision

- **Each tile in turn.** While the leftover is current, each tile gets its own exit. The next is sent once the one
  before has left, every remaining tile still a placeholder. The Space goes with its last tile.
- **Tried again, `leftoverTries` (3) times at most:**
  - when the screen is taken to another Space before the exit: the leftover is made current again from where the
    screen went;
  - when the exit is refused: the Dock's switch away is waited for first (`leftoverSwitchWait`, 0.4 s at most, while
    the read still says the leftover).

  Every check of the leftover is read again before each try, the current Space excepted. Each try is logged with the
  Space the screen went to. A tile taken out counts as progress, and the tries start again for the next one.
- **No cover: the freeze in its place.** When no cover over the transitions can be had, Margin's screen freeze is
  held instead (a cover that isn't over the transitions is let go first). This happens when a hosted window, or a page
  not drawn yet, shows through the page area.
  - The freeze is the one app switches use, and macOS lets go of it at about 2 s, so it covers one leftover only.
  - A try begins only within `leftoverFreezeStart` (0.6 s) of the freeze.
  - The freeze is let go before the Dock's 0.35 s settling, not after.
  - With neither a cover nor a freeze, nothing is done, as before.

## Evidence

- **Real Mac (27.3):**
  - 16373 at 12:11 (the retry alone): the screen was taken to the Desktop and the leftover made current again. The
    exit was accepted and took out Discord's tile only.
  - 12:17: under the freeze (Claude's row shown again), the two tries fell inside the Dock's slide, before the switch
    wait was added. Then, under the cover at the window's next entry, Slack's tile was taken out with the Space
    ("taken away … in 749 ms").
  - A fresh two-tile leftover (16472: Calendar and Reminders hosted, quit from outside, then an install) at 12:22:18.
    The exit was refused as the Dock switched to the Desktop for HostsMachine. The switch was waited for, the leftover
    made current again from the Desktop, and both tiles exited: "(placeholder tiles 16488, 16483) taken away by the
    Dock's exit under the screen's cover in 1490 ms".
  - A recording at 8 frames a second shows Margin's page and loader throughout; the leftover never shows.
  - The person's own full-screen Spaces (Safari, T3 Code, Dia) were untouched.
- **Unit checks:** 3,340. The stand-in's Dock now takes out the tile it's given and the Space with its last, and a
  Space made current can be taken from it (`takeScreen`). The new checks:
  - each tile in turn;
  - no cover, and a cover not over the transitions: under the freeze, one leftover;
  - neither a cover nor a freeze: nothing;
  - the screen taken before the exit, once and every time;
  - refused as the screen was taken;
  - refused while the Dock's switch is still running;
  - the screen taken between two tiles;
  - the freeze's time bound.

## Left

- The freeze path's retry, now with the switch wait, isn't yet seen succeeding on the real screen. The 12:17 run used
  the freeze before the wait was added, and the 12:22 run had a cover.
