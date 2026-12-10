# A first open waits for the page area's cover to be on the screen before the window shown before leaves (`fix/cover-on-screen`, 2026-12-09)

2026-12-09. After #195 was installed, the one grey frame at the start of a switch to a space whose window wasn't open
yet was still there in 4 of 5 60 fps captures (Neubrutalism ⇄ Pixel spaces, Notes and a Safari window). It was the whole
page card in the backdrop's grey, between the old window's last frame and the theme's loader.

Why: #195 commits Margin's cover before the park, but a commit isn't the screen. Moving the old window out of Margin's
Space shows in the window server's next frame. Margin's committed layers are drawn into its window in that frame and
shown in the one after. A capture of Margin's windows alone showed the cover there about 45 ms after the switch was
asked. Painting the colour on the panel's content layer as well (so it goes with the commit, not the window's next
draw) changed nothing on screen; it was tried and dropped.

Now a first open with a window shown before (HostEngine `openNow`) awaits `coverDrawn` between saying `loading` and
parking that window. The Margin window hosting it (the core's notice `coverDrawn`, to the window hosting) returns
after two of the display's frames from its own display link: the frame the commit is drawn into and the one that
shows it. Capped at 100 ms. It returns at once when the page area isn't covered (a hole), in the harness, or while
the window isn't seen (no frames come then).

- The cost is about one frame: 13–18 ms between the cover and the park in the logs.
- Checked on screen: 8 of 8 captures (both directions, Margin restarted for each so every one was a first open) had
  no grey frame. Before the change, 4 of 5 had one.
- Host engine check: the wait comes once, before the old window's move out of Margin's Space, and not for an item
  opened before. Core check: the notice goes to the window hosting only.
