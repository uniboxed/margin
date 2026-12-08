# A refused full-screen ask is asked again with its app really in front and its Desktop current (`fix/full-screen-ask-again`, 2026-12-07)

Tirth, 2026-12-07: Notes, already open outside Margin, taken in with Open in Margin, came up in window mode, though it
can go full screen. If it can go full screen, it should open in full screen.

**What happened (the real Mac, 22:33).** Notes' window (pid 17284, a normal window on its Desktop) was brought into
Margin's Space and asked into full screen there; nothing came within `fullScreenRefusal` (1.5 s). The same window had
gone full screen that way at 15:43 (the Dock made its Space 0.2 s after the ask); at 22:33 the Dock logged nothing, so
the ask never reached it. Why a first ask from Margin's Space is sometimes refused isn't known: Music's was too, at
15:43:34, both apps the person's, inactive. That's what `askAgainProperly` is for, and it failed twice for reasons in
Margin:

- **Its app was never brought in front.** It used NSRunningApplication's activation alone, which macOS's cooperative
  activation refuses while Margin isn't the active app, and with an app shown it never is (its UI is a panel; `front`'s
  own note says so). Calculator stayed the front app from 22:33:16 to 22:33:36.9; the log still said "its app in front"
  (the window's AXRaise counted as the activation). Notes became front only after the fallback, through `front`'s
  AXFrontmost (its own connection, 58 ms after).
- **Its Desktop was never current.** The ask again moves the window onto its Desktop and counts on its app's
  activation to make that Desktop current; an ask from a Space that isn't current is refused (the Dock's "not the
  current space", DECISIONS.md, 2026-11-17). At its next show (22:33:47) Notes was in front already, so its activation
  switched nothing: refused again, then "window mode from now on". Music's ask again at 15:43:35, which worked, had both:
  Music made front by Margin, its Desktop shown.

**Now** (`HostEngine.askAgainProperly`): its app brought in front as `front` does (AXFrontmost, then the activation and
the raise), that activation seen (`frontApp`, `askAgainFrontWait` 0.5 s at most), then the Desktop its window is on
made current if macOS hasn't, all under the freeze taken anew; then the ask. The caller makes Margin's Space current
again as before (refused) or undoes macOS's jump to the new Space (taken). The line says what really happened: "its
Desktop made current", "its app in front", or "its app not in front within 500 ms". Not while it's made ready out of
sight, nor as Margin quits (as before).

**Tests.** `host-tests.swift`: the stand-in world's `frontShowsDesktop` (only AXFrontmost shows its Desktop, and only
as its app becomes the front one); "tried again from its Desktop, another app in front (its activation refused)" and
"…its app in front already". Both failed before the change exactly as Notes did (refused twice, window mode from now
on). Not checked on the real screen yet.

**Left.** Why the first ask from Margin's Space is refused for some of the person's apps (the ask again now recovers,
about 1.5 s later). A host shown again after a failure is unparked onto its Desktop, which isn't current, so its first
ask there is always refused and only the ask again can take (`placeFullScreenNow`; Safari's, through its copy, goes
full screen from there): `decisions/follow-ups.md`.
