# A fresh launch's full screen asked from Margin's Space first (`feat/arcadia-library`, 2026-12-17)

## What happened

On the real Mac (27.3, 20:27), Freeform's and App Store's entries took 2.2–2.3 s, longer than the freeze holds (its
watchdog lets go at 1.7 s, macOS at ~2 s). The end of each entry could then be seen.

Before its full-screen ask, a fresh regular launch had its Desktop made current and its app brought in front (some
apps take AXFullScreen on a Desktop that isn't current and never begin). That detour cost ~0.5 s and two Space
changes. Freeform's log shows it: Margin's Space, then its Desktop with System Settings in front (20:27:12.323), then
its own full-screen Space, then Margin's again.

## Decision

- **The first ask comes from Margin's Space.** The Desktop isn't made current and the app isn't brought in front
  before it.
- **The refusal check comes sooner after that ask:** `askFirstRefusal`, 0.5 s, not 1.5 s. If the window has no
  full-screen Space of its own by then, nor AXFullScreen on, the existing ask again (`askAgainInFront`) makes its
  Desktop current, brings its app in front and asks once more, with the usual 1.5 s check after.
- **The old order is kept behind `frontBeforeAsk`**, off. Its checks run with it on.
- Most apps go in from Margin's Space, so the detour, and its ~0.5 s, is spent only on an app that needs it.

## Checks

- **A fresh launch** is asked once, its Desktop is never current, it isn't brought in front before the ask, and it's
  placed with nothing frozen at the end.
- **An app that goes into full screen only from its Desktop** (the stand-in's `currentOnlyFullScreen`) is asked
  twice, the second time from its Desktop, and placed.
- **With the old order as the default**, both checks fail.
- **The old order's twelve scenarios** pass with `frontBeforeAsk` on.
