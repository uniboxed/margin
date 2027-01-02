# Keep a closed window's placeholder tile in Margin's Space, counted, never moved out (`feat/arcadia-library`, 2026-12-18)

## What happens

A hosted app can quit, or close its window, while its window is a tile in Margin's single full-screen Space. What
macOS 27.3 (26C62) does next depends on how many tiles that Space holds.

- **Two tiles (a pair):** the tile goes within 100 ms. This held for a lab guest that exited, for Notes quit by
  AppleScript, for a tile moved in with `SLSSpaceTileMoveToSpaceAtIndex`, and with Margin's tile rects set. It also held
  when Margin's bridged destroy was sent at the same moment.
- **Three tiles or more:** the tile stays. Its window becomes a placeholder owned by the window server (pid 199). Its
  values read `TileType` = `Unknown`, with no `pid`, and `fs_wid` naming the closed window. The `Max Tile Config` width
  makes no difference: set back to 2 with three tiles in, it still stays.

The tests used a host in full screen, guests added by the Dock's add-tile through a companion's Space and moved in, as
Margin does. On the real Mac, Notes, Calendar and Music each left one in Margin's Space, quit from outside with three or
more tiles in. TextEdit did the same when its parked window was closed.

## Nothing an app can send removes one

Each of these was tried on a placeholder, from the Space's owner where that matters:

| Tried | Result |
| --- | --- |
| Bridged destroy of the tile or its Space | Rejected by WindowManager (`decisions/2026-12-17-orphan-fullscreen-space.md`) |
| `SLSTileSpaceTakeOwnership`, then the process exits | Returns 0, nothing changes |
| The Dock's remove (message 7) | No reply, nothing changes |
| The Dock's ReplaceTile (message 20: `wid`, `parentspid`, `subspid`), with the sender's own window and with another app's | No reply, nothing changes |
| `SLSSpaceSetValues` with `TileWindowID`, `pid`, `TileType` | Returns 0, values unchanged |
| Moving the tile, or its window, into a private Space (`SLSSpaceCreate`), then destroying that Space | The move is refused |
| Moving it into an ownerless leftover | Refused |
| Moving it into a companion's one-tile Space, then that companion exits full screen or closes | The Space stays, holding only the placeholder |
| The launch sweep's takeover (`--sweep-full-screen-spaces`) | The Space stays listed |

A Space holding one stays in Mission Control after its owner exits, until the person logs out.

The day before, Margin moved such a tile into a companion's spare (`retireGoneTiles`). That made a new leftover each
time, with no way to remove it.

## Decision

- **A gone member's tile is kept where it is.** When a member's app quits or its window closes, and its tile is still
  listed, the group keeps the tile as a placeholder (`FullScreenGroup.dead`, `bury`):
  - It counts in `verified` and in the layout's guest count. That costs one point of the reserved edge, as a parked
    document does.
  - It stays out of sight behind Margin's window, like a parked document.
  - It is never moved and never destroyed.
  - When macOS removes it (a pair's goes at once), the group forgets it and fits the layout again.
- **The last member leaves through a spare while a placeholder is there.** It goes as the others do, never as the final
  pair (`guests` = members + placeholders).
- **A parked member's closed window is seen.** The window server may keep a closed window listed, off screen and in no
  Space. The single-Space poll skipped parked hosts, so such a member stayed counted with a placeholder in its tile. Every
  group check then failed, and at Margin's quit the return was refused. The poll now closes its item, as for a shown
  one.
- **macOS's own activation after a quit is not taken for an open.** As a hosted app quits, macOS makes another app the
  front one, and a parked guest can be that app. On the real Mac Reminders came forward 9 ms before Notes' quit was
  heard. Margin took that for the person opening Reminders, its show failed and Reminders left full screen. An activation
  is now looked at 200 ms later, and passed over if a member went within 1.5 s or a member's process is gone.
- **The launch sweep skips leftovers that hold a tile.** It takes over only empty ones, and names the others once in
  the log.

## Real Mac

- **Notes quit while parked:** its tile was kept. Maps was admitted beside it and the apps switched in 77–108 ms.
- **Calendar quit while shown:** the page area showed the new-tab page, with nothing of Calendar in sight. Reminders,
  made the front app by macOS, stayed hosted.
- **TextEdit's parked window closed:** its item closed and its tile was kept. The App Store was admitted beside it.
- **Margin's quit:** each case handed back every other app with no refusal. With an outside quit, Margin's Space
  stayed listed after the quit, holding the placeholders. When TextEdit's window had only been closed, it went once
  TextEdit quit with Margin.

## What's left

- Margin's Space stays as a leftover after a session in which a hosted app quit from outside with three or more tiles,
  until logout. One way to bound it: a helper that owns a full-screen Space gathers every placeholder into one Space.
  A move into an ownerless Space is refused, but a move into the mover's own Space works.
- Fewer placeholders in the first place: route ⌘Q and ⌘W of the shown app through Margin's own close. That moves the
  app into a pair first.
- After a quit or a close, the app macOS makes the front one may be a parked guest that can't be seen. Making Margin
  the active app there is not done yet.
