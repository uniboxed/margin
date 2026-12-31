# Margin for Linux (later)

Not started. Margin.app's Linux side goes here, as `macos/` and `windows/` hold theirs: what only Linux does (its
windows, hosting other apps' windows, keys, the web view for the host page). What every OS shares is in `app/shared/` (core, the
connector, which already writes the Chromium browsers' host files under `~/.config/`, and the host page).

Open question first (DECISIONS.md, the Windows plan): Wayland gives an app no way to place another app's
windows in its page area, which hosting needs; X11 does.

What it takes, step by step: `docs/EXTENDING.md` "Add an OS".
