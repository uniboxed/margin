# An install waits for Margin's quit while it's still under way (`feat/arcadia-library`, 2026-12-18)

## What happened

`npm run safari` puts the new build in place, then sends the running Margin.app a SIGTERM. Margin quits as when it's
quit: every hosted app is given back, and the apps it started are asked to quit. The installer (`scripts/app-swap.sh`)
waited 5 s and then killed it.

On the real Mac, 2026-12-18 04:12, Margin hosted 17 apps. Its quit was still giving group members back
("returned from single Space, spare … retired", one every 0.2–0.4 s) when the kill came. The next launch's recovery
then read the crash marker: "17 apps (15 still running, 15 quit)". The person ended up where a clean quit would have
left them, but by a kill, with whatever the quit hadn't finished left to recovery.

## Decision

- **Margin beats while it quits.** `QuitBeat` (`app/platforms/macos/shell/QuitBeat.swift`) writes
  `Application Support/Margin/quitting` as the quit starts (`applicationShouldTerminate`, which a SIGTERM reaches too),
  again every 0.5 s, and removes it when the quit is done.
  - The beat runs on the main run loop, in every mode. A quit stuck on the main thread stops it.
- **The installer waits on the beat.** It still waits 5 s (`MARGIN_QUIT_WAIT`). Past that, it goes on waiting while the
  beat is fresh: written within the last 2 s (`MARGIN_QUIT_FRESH`). It waits 30 s in all at most (`MARGIN_QUIT_MAX`),
  which covers a quit stuck off the main thread. Then any Margin left is killed, as before.
  - It says so: "Margin.app is still quitting (its quit beat is fresh): waiting for it", then "Margin.app quit in N s".
- **Not chosen:**
  - **A longer fixed wait.** It would slow every install where Margin really is stuck.
  - **Keeping the person's apps through an install** (the new Margin taking them over). Tirth: not needed.
- **Also to do:** a faster quit with many group members, as a change of its own in the engine's quit
  (`returnGroupAtOnce`: each member is moved out one at a time today).

## Tests

- **`tests/app-swap.test.ts`:**
  - A stand-in that ignores the SIGTERM, with a fresh beat, is waited for past the 1 s wait and never killed.
  - A beat that goes stale is killed soon after, not at the cap.
  - A beat that never stops is killed at the most.
  - The earlier cases are unchanged (the beat's file is the test's own: `MARGIN_QUIT_BEAT`).
- **The Swift checks (`quitBeat`):** the beat is written at once, written again, removed at the end, and has the path
  the installer reads.
