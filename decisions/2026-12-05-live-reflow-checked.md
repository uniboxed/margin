# Safari reflows live while a sidebar drag narrows it: checked on the real Mac, issue #33 closed with no change (`docs/live-reflow-checked`, 2026-12-05)

Issue #33 (Safari's page drawn smaller while a drag of the sidebar's edge narrows it). Tirth: "let's work on 33 properly".

- **Why nothing was built:** the cause was found and fixed the day after the issue was written (DECISIONS.md "Safari laid
  out live while a drag narrows it", 2026-11-27). Safari puts a full-screen window's web view in WebKit's layout mode 4
  (scale the page to fit), and Margin turns that off for Safari with `DebugDisableTiledFullScreenScalingMode`
  (SafariScaling.swift). That record left a check on the real Safari. The issue's own proposal (a hidden divider
  between Margin's tiles during a drag) isn't needed.
- **Checked** (real Mac, Safari 27.2 started after the switch was set, 2026-12-05; the dev hook's drag of the sidebar's
  handle in Margin's page, recorded with `screencapture -v`, every frame read):
  - **A fluid page** (a 200 pt black square, a long paragraph), the sidebar 200 pt wider over 60 frames (782 ms, the
    length that always shrank it before): the square 400 px (200 pt) in every frame while it moved 400 px. The text
    rewrapped narrower at the same size, during the drag and after.
  - **A page wider than its window** (a 1600 px bar), over 90 frames (1.1 s): the square 400 px in all 147 frames. The
    bar runs past the window's edge, scrolled to as in a plain window, never scaled to fit.
  - **Afterwards:** the sidebar dragged back the same amount (its width as before, read from the square's place), the
    test items removed.
- **Kept:** `relayNarrowed` (HostEngine) for a Safari started before the switch was set, as before.
