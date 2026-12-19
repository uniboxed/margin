# A Margin's first message waits for the Safari its recovery will quit, not only the one the last Margin asked to quit (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-18-safari-started-behind.md` ("The Safari the last Margin asked to quit is never revived by
the new one's first message").

## Seen

Tirth: "why is it then safari is staying when the app is quit? … i see safari open after you installed the app". A
regular Safari, with its Dock icon, ran on after installs and after Margin quit. The real Mac's log, 2026-12-18:

- **22:22:06, the install's quit.** Margin (pid 67615) gave 3 hosts back. Safari's window was a group member whose
  return was refused ("refused to close an unconfirmed group member"), so its app wasn't asked to quit (the quit's
  `askQuit` skips the app of a refused detach). Safari (79734) stayed in the marker as Margin's launch, not asked.
- **22:22:14.448, the new Margin's first message.** `appUp` was handed to Safari 79734. The guard looked only for a
  Safari the marker says was asked to quit, and this one wasn't.
- **22:22:14.556–14.963, the recovery.** It quit every app of the marker still that launch, Safari 79734 included
  ("3 apps (1 still running, 1 quit)"). Safari exited at 14.820.
- **22:22:15.95.** The message, finding no Safari, had macOS start a new one (81233): regular, with its Dock icon and
  its restored window. To Margin it's the person's Safari, so no Margin quit asks it (the 22:30 install's quit
  didn't), and it stays.

## Decided

`SafariDispatch.quitting` (ExtensionLink.swift) counts as quitting:

- **From a Margin that's gone,** every Safari of its marker that is still that launch, asked to quit or not. The
  recovery quits each one (core `host/recovery.rs` `plan`, `alive`).
- **From this Margin's own marker,** only a Safari asked to quit, as before. Margin's own running Safari is never
  waited for.
- **From another Margin still running:** none. Its Safari is its own.

The wait is the same as before: `quittingWait`, 10 s at most. If the Safari is gone by then, nothing is dispatched
(Margin starts its own behind its window, `start_browser_behind`). If it's still running, the message goes to it.

## Not changed

The quit's skip of an app whose window's return was refused. A refused detach may be a sheet, a changed owner or a
missing membership, so the app isn't asked to quit there. The next launch's recovery quits it, as here.

## Checks

- **Swift (`safari-dispatch-tests.swift`, 8 checks):**
  - a gone Margin's Safari is waited for, asked or not;
  - this Margin's own Safari is waited for only once asked;
  - another running Margin's Safari, a reused pid (another launch), a record or a read without a launch time, and
    another app are never taken for it.
- The "not asked" check fails with the old rule.
- The unit run passes, 3,458 checks.
