# The hosting engine's flow into margin-core

**Since 2026-12-23 the Mac's `HostEngine.swift` is another engine (`docs/WINDOWED-HOSTING.md`): ordinary windows on a Desktop of
its own, its order of steps in Swift.** The steps below moved the flow of the engine before it. What they put into
margin-core still drives Windows; the Mac uses the waits (step 1), the choice of a window and whether a running app is the
launch it knew (step 2), nothing else of it. Kept as written: `bring_in`, `front_plan` and `events_complete` are no
longer in the code.

Decided 2026-11-30: the hosting engine's remaining OS-independent flow moves out of the Mac's
`HostEngine.swift` into margin-core **before** Windows builds its engine (step 6b-2 of
docs/HOSTED-WINDOWS-CHROMIUM.md), so both OSes drive one copy.

## Where it stands

Earlier moves (docs/CORE-REFACTOR.md step 2) already put the single decisions in the core: `bring_in` points
(host/model/visible.rs), the layout calls, `front_plan`, the poll's reads (model/watch.rs), every close predicate
(close.rs), exits.rs, choice.rs, keys.rs, docked.rs, and the steady state's reconcile loop (driver.rs, which Windows
already drives through its `HostAdapter`). What's left in Swift is mostly the **order of steps between awaits**, plus
a few rules and constants written inline. HostObserver, HostSystem and Host.swift are mechanism.

## The shape

Each flow becomes a core step machine: `Run::next(facts) -> Action | Wait { deadline, evidence } | Done`. The Mac drives
it from its async code (reading as often as `every`, as now); Windows drives it from its WinEvents. A wait is a cap tied
to evidence, never a sleep. A run is per host (several closes run at once at Margin's quit), and each decision is asked
with the facts read at that point. macOS's own ideas (Spaces, full screen, Accessibility's listing, the freeze) stay
facts or optional ports, never core logic.

## The steps

Each step is one commit with failing-first core tests, the Mac switched to it, and the Swift suite unchanged.

| # | Step | From HostEngine.swift | Windows |
|---|------|-----------------------|---------|
| 1 | The waits (host/waits.rs) | Options' OS-neutral caps | needed first |
| 2 | An app's exit and the kind of gone (quit by the person, window closed, closed) | appQuit, windowGone, the poll's gone path | needed |
| 3 | Reuse or launch (dying instance, reuse, held keys, launch, superseded and no-window outcomes) | openNew, start, awaitExits, keysLetGo | unblocks 6b-2 |
| 4 | Finding the window (the evidence ladder and its time gates; a browser's new window) | lookForWindow, chooseWindow, take, look, newSafariWindow | unblocks 6b-2 |
| 5 | A show's outcome (park first, the one before shown again, the sidebar-cover refusal, the window-mode steps) | openNow, bringInWindow, giveUp, fallBack | unblocks 6b-2 |
| 6 | The shown evidence and off-screen counting (`reads_final`, `events_complete`, pending) | revealNow, placeWindow, noteOffScreen | ends Windows' one-read trick |
| 7 | Close and quit (one host's sequence; Margin's quit of all at once, held at most `quit_held`) | closeNow, closeBeforeQuit, askQuit, quitApp, quitAll | close and quit |
| 8 | Leftovers: the one host speaking for an app, which may be closed, the replacement | situation | leftovers |
| 9 | The layout run (main first, held skipped, dropped parked, fronting) | applyLayout, placeTogether, frontVisible | splits, later |
| 10 | Recovery after a crash (which records are ours, each one's action; the marker stays per OS) | recoverNow, giveBack | its marker.rs meanwhile |
| 11 | The off-screen ladder | backOnScreen | Mac mostly |

About 1,000 lines of rules and flow (1,300 with the log lines they touch). After 1–5 Windows can open and show one
item through the core; 2 and 7 add close and quit.

## Windows' part

Windows implements only the ports each step names (start a process, list a process's windows, place and raise a
window, press its close, quit a process, read held keys) and drives the runs from its events. Until a step lands,
Windows doesn't write that flow itself.

## Status (2026-11-30)

All eleven steps are done: 1–5 merged first (DECISIONS.md "steps 1–5"), 6–10 together (DECISIONS.md "steps 6–11");
step 11 needed nothing moved. Windows drives the runs from its events (its engine: feat/hosted-engine).
