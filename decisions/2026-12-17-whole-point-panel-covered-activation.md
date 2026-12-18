# Margin's page panel on whole points, and a windowless launch covered from its activation (`feat/arcadia-library`, 2026-12-17)

## What happened

The real Mac, 27.3, on the 14" built-in display (18:18), with Music, Warp and Safari hosted.

- **A light line between Margin's toolbar and every hosted app.** The display's safe inset is 33.5 pt. Margin's
  full-screen window, and so its page panel, started at 33.5, and the page's 40-pt toolbar ended at 73.5. A hosted
  window is a tile of Margin's Space and only goes at whole points. It started at 74. Half a point of the backdrop
  (the theme's light ground) showed between the two, one pixel row on the screen.
- **Music was seen outside, then slid in.** Margin launched Music with no window and asked it to the front ("no
  window at first reopen, requested activation"). Music restored its window into a full-screen Space of its own,
  and macOS slid the display there. Margin then took the window into its own Space (593 ms, under the freeze).
  - The launch's screen cover only goes up once a window is listed. It's let go before a reopen step.
  - So nothing covered the activation. The full-screen entry's own cover (2026-12-17 "single-Space Warp opens")
    goes up only for a window still on its Desktop, with Margin's Space current.

## Decision

- **The interface's height is whole points** (`MarginWindowGeometry.interfaceHeight`, rounded down). The panel
  starts at 34, under the black band macOS keeps to 34 over a full-screen Space, the same point as the hosted
  windows' tiles. The panel, its web view, the page's measure and the content frame all stay at 1073.
- **The screen cover's black band is rounded up the same way** (34), so its picture shows no light row where the
  panel now starts.
- **A fresh launch asked to the front with no window is covered from the ask.**
  - Only on the single-Space route, for Margin's own launch going to Margin's Space.
  - The same cover as a staged launch's window (`holdCover`). It's held until the open ends (placed or failed), or
    let go after twice `tileMoveWait` if no window comes, or when the screen is away.
- The ordinary route (before 27.3) is unchanged.

## Checks

- **Whole points.** The 33.5 inset gives 1073 whether the window is full size, a 301-pt tile or the pinned area.
- **Covered activation.** A fresh launch with no window, activated:
  - Restoring into its own full-screen Space, it's covered at the ask and placed. The covers are `[true, false]`.
  - Restoring to its Desktop, the same.
  - With the activation cover switched off, both checks fail.
