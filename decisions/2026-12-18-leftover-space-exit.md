# The last leftover full-screen Space taken away by the Dock's exit under Margin's cover (`fix/leftover-space-exit`, 2026-12-18)

Follows `decisions/2026-12-18-gather-placeholder-leftovers.md`. After the gathering, one leftover was still listed in
Mission Control: a full-screen Space holding only placeholder tiles of closed windows, which stayed until logout.

## What was found (real Mac, 27.3 26C62)

- **Mission Control can remove it.** Its exit button on the leftover's black "Fullscreen" thumbnail removes it, so the
  Dock can, though none of the calls in `decisions/2026-12-18-placeholder-tiles.md` could.
- **Margin can send the same request.** It's the Dock's full-screen service (`com.apple.dock.fullscreen`), message 2:
  AppKit's `_NSFullScreenDockConnectionSendExitForSpace`. Its keys:
  - `wid`: the placeholder's window;
  - `spid`: the leftover;
  - `subspid`: the placeholder's tile;
  - `exitForClose` and `oldtransition`;
  - `gotospace`: a Space's name, where the Dock goes afterwards.
- **The Dock refuses it unless the leftover is current.** It answers `success` false and logs "not the current space".
  - **Made current first, it works.** The leftover is shown (`SLSShowSpaces`), made current
    (`SLSManagedDisplaySetCurrentSpace`) and the one before hidden (`SLSHideSpaces`). Then the exit is accepted, the
    leftover is destroyed, and the Dock goes back to `gotospace`. Done five times.
  - **Made current alone, it goes wrong.** Without showing and hiding, several Spaces' windows were drawn at once.
- **It shows on screen.** Without a cover, about 0.2–0.3 s of the leftover's content (the placeholder's last picture of
  its app) showed, then a slide.
- **Only a whole leftover can go.** One placeholder can't be taken out of Margin's own live Space this way: `success`
  comes back but nothing changes. The leftover has to be a whole Space nobody owns.
- **The app doesn't take it back.** Opening the placeholder's app again (Notes) doesn't reclaim its tile.

## Decision

- **When:** Margin's window going into full screen: its first entry (queued as macOS's slide begins), a later entry,
  or already in full screen when the engine starts. If no leftover holds only placeholders, nothing is queued. The
  check is one read.
  - A Margin started in the background with no window does nothing until its window's entry.
- **How:** through `serial` (`HostEngine.exitLeftovers`), after the launch's sweep.
  - It waits until Margin's window is shown in full screen in its Space.
  - It holds the screen's cover and requires it to be over the transitions. Otherwise it does nothing.
  - For each leftover (4 at most a time), it reads every sweep check again right before the leftover is made current:
    listed, full screen, owned by nobody, Margin's Space the current one on that display, every tile a window no
    running app owns.
  - Then: made current, 0.2 s, the exit with `gotospace` set to Margin's Space, then a wait for the leftover to be gone
    and Margin's Space current again (2 s at most).
  - After the last one, the Dock is given 0.35 s to settle before anything else, still under the cover. The next
    admission's pair read was once refused just after an exit.
- **If the Dock refuses:** Margin's Space is made current again by the same calls. Once the cover is down, two or more
  leftovers still there are gathered into one by the sweep helper, as before. Every step is logged.
- **Turned off with `MarginLeftoverExit` NO.** The calls are checked as the add-tile's are (`DockConnection`).
  `docs/PRIVATE-APIS.md` "Also used" has the row.

## Evidence

- **Real Mac (27.3):** a leftover was made with TextEdit, Calendar and Reminders hosted, Calendar quit from outside,
  then Margin quit. Margin was then launched with the screen recording:
  - The log: the cover up 10 ms after the window was shown, then "leftover full-screen Space 15657 … taken away by the
    Dock's exit under the screen's cover in 749 ms, Margin's Space 15711 current again", then the cover down.
  - Afterwards no leftover was listed, and the person's other full-screen Spaces (T3 Code, Dia) were untouched.
  - The recording at 10 frames a second shows Margin's page under the cover throughout. Calendar's picture never shows.
- **Unit checks:**
  - which Spaces are touched;
  - when: no cover, a cover that isn't over the transitions, another Space current, the exit off or not offered, the
    screen away, Margin's window never shown or shown late;
  - the stand-in's Dock refusing unless current;
  - refused, and accepted but unchanged, with the gathering fallback; one refused alone;
  - the limit of 4.
