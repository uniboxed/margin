# A first open commits the page area's cover before the window shown before leaves (`fix/loading-commit`, 2026-12-09)

2026-12-09. Seen on screen after #194 was installed, in a 60 fps capture of a click switch from a Neubrutalism space
hosting Notes to a Pixel space whose Safari window hadn't opened yet. For one frame, the whole page card was the
system's dark window colour, before the theme's loader drew. Notes' last frame came before it, the loader after it.

Why: a first open (HostEngine `openNow`) says `loading` and then parks the window shown before (`retire`), in the same
main-thread turn. Saying `loading` closes the hole: the panel's own background becomes the ground (#194: the loader's
colour) and the ground's cut is cleared. Those changes reach the screen only when this turn's transaction is committed.
Moving the old window out of Margin's Space reaches the window server at once. So one frame showed the old window
gone through a hole still open: the backdrop behind the hosted window, in the system's window colour.

Now `setLoading`, once the page area is covered (no hole), draws Margin's window and commits it at once
(`displayIfNeeded`, `CATransaction.flush`) before returning to the engine. `HostSystem.reveal` already flushes the same
way before a freeze's reveal.

- Only for `setLoading` (the engine's slow step, said right before a park). Other paths that close the hole (the
  loader's grace running out, a card) don't move the shown window in the same turn.
- Checked: the glue e2e records, as the engine moves the app's window out of Margin's Space for a first open, that the
  hole was already closed and a commit had happened (`coverCommits`). The stand-in can't show the compositing itself;
  that is the on-screen check after install.
