# A page made ready ahead stays out of a split beside an app (`feat/windowed-trial`, 2026-12-25)

Tirth: with an app and a browser tab in a split, the app sometimes flickers and goes black. The black was no fault of the app's: it was
the empty dark page Margin keeps ready for a split's second half, a window of the same Safari at the very place the app had.

- **A click in the page brought it there.** The press tap made Safari the front app through Accessibility, which brings every window an app
  has. It now asks for the clicked window alone, by the call a switch between tabs has used since 2026-12-23 (`PaneActivator.becomesFront`,
  no new private call), and Accessibility's way stays for where that call isn't there.
- **It stayed there for seconds.** The engine puts back a window that comes over what's shown, six times in five seconds at most, so that it
  never fights an app without end. A few clicks to and fro used those up. Each pick of the person's now counts anew; an app that keeps
  coming back by itself still meets the limit.
- **It was noticed late.** A browser's windows rise up to 50 ms after it's the front app, after the look Margin takes then, and the next one
  was up to 2 s away. Margin now looks a few times in the first quarter of a second whenever something of its is out of sight.
- **A frame or two of Margin's own ground, another cause.** When some other app opened a window behind the panes just as one was clicked,
  Margin put its base back "under the last pane", and that pane had just become the first: the base lay over the other (10 of 14 rounds
  on the real screen with an app that opens windows all the time). It now goes over the window behind the panes, which no click moves.
- **On the real screen** (a page and a stand-in app clicked to and fro, the app's pane filmed): no odd frame in 60 rounds with another app
  opening windows all the time, 14 of them with the ready page right behind what was filmed, nor in 20 without; and in 67 before the
  base's own fix, with nothing else opening. A pane has the keys in about 20 ms, it was 35 to 75.
- **Not done: keeping the ready page somewhere else.** Off the display or at another size it would have to be moved as it's picked, which is
  the wait and the jump it's there to spare.
