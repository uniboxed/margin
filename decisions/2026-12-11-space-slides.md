# Slides at a close, a white menu bar at a first open, and a slide while switching spaces fast (`fix/space-slides`, 2026-12-11)

Tirth (2026-12-11): opening any app showed the menu bar as it opened; switching spaces fast slid Margin's window away
and back; closing Music slid the display to the Desktop.

**What the log and the screen showed:**
- **Music's close, Margin's own Music.** The close presses its window's close button; Music hides its window instead of
  closing it, so the window server stops listing it (TV does the same). The "open" read after the press saw the window
  still there (its bounds), took it for one a prompt held, and revealed it: Music came in front with its window on the
  Desktop and macOS slid there.
- **Music's close, a Music the person opened.** Its window goes home to the Desktop while Music is still the front app,
  so macOS follows it there.
- **The white bar at a first open.** It wasn't macOS's menu bar: the screen cover held over a window's full-screen
  ask is a picture of Margin's windows, and on a display with a camera housing the strip above a full-screen window is
  black on the screen but Margin's light ground in the picture. The cover lit it as an empty white bar for as long as it
  was up (~0.4 s, every first open). Making Margin the front app through the open changed nothing (tried, dropped).
- **Fast switching.** A profile not linked yet was passed over (its window's ask given up, "no longer wanted"), but
  the engine took that for a failure and showed the item before it again, bringing Safari in front just as the next
  switch began; Safari's activation took the display off Margin's Space for ~0.4 s (10:42:47.9, 10:42:52.5).

**Decided:**
- The "open" read after a close's press: a window that was on screen (or in the current Space) at the press and is off
  screen or unlisted now was hidden by its app, so it's closed, not held by a prompt.
- A close of a row whose app is in front makes Margin the front app first (as `redockClose` does before a quit), so
  its window going home never takes the display with it.
- The screen cover paints the strip above a full-screen window (the screen's top safe-area inset) black, as the screen
  shows it.
- A Safari window's ask given up because another item was picked is `superseded`, like an app's open given up for the
  same reason: the one before isn't shown again, the next open follows.

**Checked on the real screen:** TV's close (Margin's own and the person's) stays in Margin; TV's first open shows no
light frame at the top; ten space switches 0.35 s apart after a relaunch (profiles not linked) show no slide.
