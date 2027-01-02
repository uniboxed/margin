# The Dock's add-tile is the only way into the single Space on 27.3; returns are per member and asked at once at the quit (`feat/arcadia-library`, 2026-12-18)

This supersedes the fallback part of `decisions/2026-12-17-dock-tile-admission.md` (the full-screen ask after a
Dock failure, and the `MarginDockDeclined` memory). The admission itself and the raised cover stand.

## Admission: the Dock only

On 27.3, whenever the Dock's add-tile request is there (`DockTiles` resolved, `MarginDockTiles` not off), every
full-screen document goes in by it. This now includes a retry, a borrowed or taken window, and Safari. The
Accessibility full-screen ask remains only for builds without the request.

- **It's tried** when its window is on a Desktop or in Margin's Space, it has no Space it's being returned to, no layout
  or live drag runs, it has no saved rect, and it's Safari or wants full screen. Otherwise it's placed as an ordinary
  window.
- **A Dock refusal** (its `switching`) is asked again for 0.6 s. A failure after the Dock took the window, with the
  window back where it was, is asked once more. Anything else fails the open; it never falls back to the full-screen
  ask. Not tried at all: window mode (Safari: ordinary).
- **`MarginDockDeclined` is removed**, along with its memory of which app versions went the old way.

### Why VS Code fell back

VS Code did not leave the Dock's tile. Its tile reached Margin's Space. Then VS Code's own activation made Desktop 1
current, so the fit failed, and the fallback removed the member while its tile stayed in Margin's Space. That tile, which
the group no longer counted, failed every later open and every return at the quit (the real Mac, 2026-12-17 23:07:48).

Now:

- Margin's Space is made current again whenever an activation takes the display to the app's Desktop:
  - while the tile is fitted, up to three times;
  - once more at the final check;
  - before the Dock's ask, and while the companion is made. On the real Mac on 2026-12-18 at 00:40:44, Music, the
    App Store, Freeform and Games each opened in window mode for this reason.
- A document whose tile is in Margin's Space but whose move back is refused is kept a member. It is never left as a
  tile the group doesn't count.

## Returns: one member at a time, and asked together at the quit

- **Gone members leave the group at once.** When a member's app quits or its window closes, it is no longer counted
  (`forgetMember`). Its tile is handled as in `decisions/2026-12-18-placeholder-tiles.md`. Before this, a member that
  quit from the Dock failed every group check for everyone, and five apps refused their return at Margin's quit (the
  real Mac 2026-12-17 22:13).
- **A return checks only its own member** (`memberIntact`: its tile, its window, Margin's base and Space), not the
  whole group. One member out of place no longer stops the others.
- **A question state that comes back unread is read again** within a bound (`promptRead`). It is never taken for
  "none".
- **Margin's quit moves members out together.** All members but the last are moved out of Margin's Space into
  companions' spares, one after another. Their apps' exits from full screen are then asked at once, alongside the last
  member's own return (`returnGroupAtOnce`). Before, each waited for the one before it, and ten apps took 11 s.

## Real Mac (27.3, 26C62)

Opened from Margin, each placed by the Dock's tile under the cover. Times are from the click to placed:

| App | Time |
| --- | --- |
| App Store | 0.56 s |
| TextEdit | 0.62 s |
| Games | 0.66 s |
| Music | 0.68 s |
| Notes | 0.81 s |
| Freeform | 0.82 s |
| Warp | 0.83–0.86 s |
| Maps | 0.94 s |
| GitHub Desktop | 0.95–1.34 s |
| VS Code | 1.11–1.58 s |

None was asked for full screen through Accessibility.

Margin's quit:

| Apps handed back | Time |
| --- | --- |
| 2 | 1.15 s |
| 3 (with 2 placeholders) | 2.34 s |
| 3 (with 1 placeholder) | 2.36 s |
| 4 | 3.26 s |

None was refused, and every app Margin launched quit.

Before the parked-close fix (`decisions/2026-12-18-placeholder-tiles.md`), a quit with nine apps moved seven out in
2.86 s. TextEdit, whose parked window had been closed, was refused.

## What's left

- The Dock's messages are private and were read on 26C62. They're checked at launch, and need checking again on each
  macOS build.
- Accessibility is still needed for everything else: watching windows, returns, window mode, focus, Safari's toolbar
  and links.
