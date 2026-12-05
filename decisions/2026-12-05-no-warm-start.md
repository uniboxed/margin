# Margin isn't kept running with its window made out of sight to open faster (`docs/no-warm-start`, 2026-12-05)

Issue #32's step 3, not done. Tirth, asked whether Margin should be kept running from the Mac's start with its window and
page made out of sight (the slide about 0.1–0.2 s after a click, at a resident cost of about 50–100 MB): "we shouldn't
really do that. that would be just wrong".

- **As it stays:** Margin starts in the background only when a browser it works in opens (margin-helper), to link to its
  copies, with no window and no page made. Started that way and never opened, it quits after a minute with no browser
  open, no copy linked and nothing hosted (IdleQuit.swift).
- **What a click gets instead:** the faster start of `decisions/2026-12-05-faster-start.md` (the slide about 0.7 s sooner
  than before).
- **Don't propose again:** a Margin kept warm, or its window or page made ahead of being opened.
