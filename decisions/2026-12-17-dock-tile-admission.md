# Fresh documents admitted by the Dock's add-tile, under a cover raised above the transitions (`feat/arcadia-library`, 2026-12-17)

## Why

On the real Mac (27.3, 26C62), with every earlier fix in, opening an app in a tab still looked wrong:

- Music and GitHub Desktop flickered.
- Safari took long.
- The loader stalled.

All three come from the same route:

1. The guest's own full-screen Space is entered through Accessibility, and macOS animates that entry.
2. Margin then shows that Space, joins a companion and takes readings.
3. It switches back, moves the tile, and fits it.

To hide this, Margin freezes the screen (`SLSNewTransition`) with a 2 s hard limit. A frozen screen also stops the
loader. The panel cover sits at level 0, which is under the Dock's transition Spaces, so on its own it can't hide them.

## What we found

This came from Margin's own reading of AppKit, the Dock and SkyLight on 26C62, plus two outside reviews. The notes are
kept out of the repo.

- **The Dock has an add-tile request.** It goes over `com.apple.dock.fullscreen`:
  - Message 16 asks whether a tile can be added (`wid`, `spid`; the reply carries `add` and `switching`).
  - Message 17 adds it (plus `left`; the reply carries `success` and, in `spid`, the new tile).
- **What the add does:** the Dock tells the window's app to join as a tile with duration 0. There is no animation, no
  Space of its own, and no Space switch.
- **The parent Space must hold one tile.** The Dock refuses a parent holding two. Margin's Space already holds two once
  one app is in, so the parent is a companion of Margin's, restored into a one-tile Space of its own and never shown.
  The new tile is then moved into Margin's Space, as the old route already does.
- **The request is AppKit's own.** `+[NSDockConnection connectionWithServiceName:]` returns AppKit's shared
  connection. The Dock checks only that the sender's PID owns its registered connection, so no entitlement is needed.
- **A private Space can sit above the transitions.** `SLSSpaceCreate` and `SLSSpaceSetAbsoluteLevel` (under 750 needs
  no entitlement) put one at level 100, above the Dock's transition Spaces (levels 1–3).
- **`NSFullScreenTransitionDuration` doesn't help.** It is only a fallback for a NaN duration; the Dock sends 0.5 s.
- **Two apps' tiles in one Space list its `pid` as an array.** So the Space's owner can't be read there.

## Experiments

The programs are in `tools/hosting-lab/dock-tiles/`; the README there has the numbers.

| Experiment | Result |
| --- | --- |
| E1, cover at level 100 | **Passed.** None of the zooming guest showed, and the spinner kept turning. At level 0, up to 96% of the guest showed, and the spinner stood still in 506 of 657 frames. |
| E2, add-tile | **Passed.** Accepted in 6–9 ms, with no zoom and no Space change. |
| E2b, a second guest through a companion's Space | **Passed.** The companion's Space came in 79 ms, the add took 4 ms and the move under 51 ms. |
| E3, an opaque window of Margin's put between two apps' tiles | **Failed.** The window server keeps Margin's window in front of the other app's tile. |

E3 failing means a see-through guest, like Warp, can't be backed with Margin's own window. That needs parking
instead (below).

## Decision

### The cover

- **`ScreenCover` raises its panel into a private Space at level 100** (`CoverSpace.swift`) while it is up, and
  destroys that Space when it goes.
- This only happens in Margin's own single-Space full screen, not in tests or the harness. `MarginCoverSpace` = NO
  turns it off.
- **While the raised cover is up, a freeze becomes virtual.**
  - The engine's bookkeeping of the freeze is unchanged.
  - The screen itself is never frozen, so the loader under the cover keeps moving.
  - When the cover goes, a hold still open freezes as before. With only the panel cover, freezing works as before.

### Admission

A fresh document is admitted by the Dock's add-tile (`DockTiles.swift`, `HostEngine.admitDocked`) when all of these
hold:

- it isn't a retry, a borrowed or taken window, or a re-home;
- no layout or live drag is running;
- it has no saved rect;
- the app is Safari or asked for full screen;
- its window is on its Desktop or in Margin's Space.

The steps:

1. A companion is restored into a one-tile Space.
2. The document is added as a tile to that Space.
3. Margin waits until the Space's tiles are the companion and the document.
4. The existing group step moves the tile in, fits it and closes the companion. For this pair it skips showing the
   source Space and switching back.

**When it fails:**

- **The Dock refuses, or the request can't be sent:** the old route runs in the same open.
- **The app leaves the tile on its own,** as VS Code does when it restores its own window state:
  - the stale member is removed;
  - Margin's Space is made current again if the app's Desktop was;
  - the window is waited on to settle.
  - If it is back where it started, the old route runs in the same open; otherwise the open fails.
- **Either way, the app's version is remembered** in `MarginDockDeclined` (UserDefaults, `[bundle: version]`). That
  version goes the old way first from then on, and a new version is tried again.

If a docked app's own activation makes its Desktop current while it is placed, Margin's Space is made current again
once and the fit tried again.

`MarginDockTiles` = NO turns admission off. The old route stays whole as the fallback.

## Real Mac

Times are from the click to placed, on 27.3.

| App | Docked | Old route, earlier today |
| --- | --- | --- |
| App Store | 0.51–0.70 s | 1.5–4 s for these apps |
| Warp | 0.44–0.57 s | |
| Freeform | 0.76–0.99 s | |
| Games | 1.10 s | |
| GitHub Desktop | 1.26 s | |
| Safari, at start | 0.78 s | |
| Music, one run | 1.23 s | |

Nothing zoomed or slid in front of Margin, and the loader under the cover didn't stop.

## Known gaps

- **VS Code** leaves the Dock's tile on its first open. The old route after that ignored the full-screen ask for 6 s,
  so it ended in window mode. That broke parking for the next apps.
- **Music** has failed the source pair's check once on the docked route. The log now says which read failed.
- **Quitting doesn't always hand apps back.** "Refused to close an unconfirmed group member" leaves Spaces with no
  windows, and Safari still in full screen. This was already there. Apps then restore into those Spaces, or by name
  into Margin's.
- **Warp's see-through background shows the page behind it.** Hiding guests that aren't shown, in a hidden full-screen
  Space, is the next step.
- **The add-tile messages are private and were read on 26C62.** Their signatures are checked at launch, and a refusal
  falls back to the old route. They still need checking on each new macOS build.
