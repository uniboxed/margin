# A staged launch is covered from its launch (`feat/arcadia-library`, 2026-12-17)

## What happened

On the real Mac (27.3, 18:43), GitHub Desktop opened inside Margin but looked as if it slid in.

- It's a staged launch (an app that doesn't take AppKit's launch arguments, so Margin can't tell it not to restore
  its windows). It restored its window into a full-screen Space of its own, and macOS slid the display there.
- The launch's screen cover went up only once a window was listed. The window server listed it 860 ms in, and the
  cover's picture took another 79 ms. By then the slide had begun, and part of it showed before the cover.
- The rest went as it should: the window was taken into Margin's Space under the freeze (448 ms), and the cover was
  let go at the end.

## Decision

- **A staged launch is covered from the launch**, not from its first listed window. The same conditions as before
  apply: single-Space route, Margin's Space current, Margin's own launch, and the screen not away.
- **How long it's held:**
  - With no window, to the reopen gate (`reopenAfter` + `unhideWait`, 2 s).
  - Once a window is listed, at least `tileMoveWait` (1 s) past it.
  - As before, it's held until the open ends (placed or failed), and dropped before a question.
- **The activation cover** (2026-12-17 "whole-point panel, covered activation") goes up again at the activation if
  the launch's cover was dropped at the reopen step. Before, it only went up when no cover had been tried.
- **The cost:** the screen shows Margin's loading page as a still picture for up to 2 s while a staged app starts.
  That's accepted over seeing another Space slide by.
- **Apps that take AppKit's arguments are left as they were.** They're launched with their windows' restoration
  turned off. An app that still restores on activation, as Music does, is covered by the activation cover.

## Checks

- A staged launch whose window comes 0.8 s in is covered before that window comes, whether the window restores into
  its own full-screen Space or onto its Desktop. In both cases it's placed, and the covers are `[true, false]`.
- With the old rule (a cover only once a window is listed), both checks fail.
