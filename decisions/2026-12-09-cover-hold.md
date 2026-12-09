# A theme switch's reveal waits while a freeze holds the screen still (`fix/cover-hold`, 2026-12-09)

2026-12-09. Seen on screen in a 60 fps capture of a click switch from a Neubrutalism space hosting Notes to a Pixel
space whose Safari window hadn't opened yet (its profile's first open since Margin started). The cloth ran 1.77 s
(84 frames), and all but its last few frames ran under the 1.75 s freeze the engine holds while the new Safari window
gets its full-screen Space and is moved into Margin's. The screen showed the old theme still for 1.75 s, then the cloth's
last ~50 ms, then the new theme. The effect was there, but it couldn't be seen.

Now the freezer reports to the host system (`RealHostSystem` is its delegate: a freeze held, a reveal of Margin's own or
its watchdog's at 1.7 s), and the shell tells each Margin window (`MarginWindows.screenHeld`). Its theme cover holds:

- A reveal asked while held (the circle or an effect) starts once the screen is shown again (`ThemeCover.whenShown`).
- An effect already under way stops its clock and draws nothing while held, then goes on from where it was
  (`CoverClock`). Its card's move waits with it: the page's card moves once the effect is under way (#190).
- A cover ended meanwhile drops the reveal waiting for it.

Nothing waits on a timer: the freezer's watchdog bounds a freeze at 1.7 s, and the cover's own 6 s cap is still
there. The page side has no timeout on the reveal or on `underway`, so a held reveal only finishes later.

So a switch into a profile's first window shows the old theme still while the window is placed (as before), and then
the whole effect, its card moving partway through, onto the new theme with the page (or its loader) under it.

- Checked: Swift unit checks for the hold (a reveal waits, starts once, a second hold changes nothing, an ended cover's
  reveal is dropped) and for the clock (stands while held, goes on from where it was, started while held). The freeze
  itself is refused under the tests (RealFreezer), so the joined behaviour is the on-screen check after install.
