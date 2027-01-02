# A close keeps its window's launch in Margin's Space until its run lets it go, and a failed placement quits Margin's Safari (`fix/route27-closing`, 2026-12-18)

Fixes three closing bugs that `decisions/2026-12-18-remove-route-before-27.md` lists under "Seen while porting, not
changed". The route from macOS 27 already had them.

## The root cause: the close let the launch go before its run

`HostEngine.closeNow` gave a window-mode host's frame back and released its process placement
(`releaseProcessIfLast`) before the core's close run (`CloseRun`) began. So the app was assigned back to its
Desktop, and its window went with it. Margin's Space stayed the current one. Every step of the run that needs the
window where it was then failed:

- **A row closed while its app asks something wasn't revealed.** `reveal` needs the window in Margin's Space, and
  it was on its Desktop. The reveal failed, the run hid it as for any close, and its app was asked to quit with the
  question up, out of sight. The rule of 2026-12-01 (DECISIONS.md "A close's window revealed, never hidden with a
  question up") wants it revealed so the person can answer.
- **Close-first never pressed the close button.** Accessibility presses only on the current Space, so `pressable`
  read false. `bring` then always answered false ("never moved between Spaces"). So every app Margin started was
  asked to quit with its window open. An iPad app's quit waited out its own 5 s watchdog (FaceTime; the stand-in
  measured 5,029 ms for "closed first", the same as "kept").

## What changed

- **`closeNow` no longer lets the launch go before the run.** The window stays in Margin's Space, so:
  - its frame is given back in place by the run's `giveBack` (Accessibility still reaches it);
  - a question is revealed where the window is: Margin's window yields, its app is made the front one, and the
    window is raised;
  - its close button is pressed there, behind Margin's window and the next item.
- **The launch is let go when the run takes the window home** (`home`, `homeBeforeQuit`, as before), **or once the
  run is over** (`letGo`).
  - A window that's still open goes to its Desktop with its app.
  - A window that's closed passes no window, so the release never waits for it.
  - It's never let go while a host, or a revealed window that's still open, has its app.
- **A revealed window keeps its launch in Margin's Space while it's up.** Its question and any panel it opens stay
  where the person is. Its launch is let go once it's forgotten: the window gone or its app quit (`forgetRevealed`).
  At Margin's quit, every launch is released as before, so a window that was revealed and left goes to its Desktop,
  still open. Its app is never asked to quit.
- **A member of the single Space is returned as before** (out of the group and out of full screen to its Desktop).
  Its frame is given back there. If the run asks for its window to be pressed, `bring` now brings it to the current
  Space by process placement (`bringToPress`), under the freeze. The entry is kept so the close lets it go after.
- **`covered`:** a parked one, its app shown again for its close, isn't taken for covered while anything is shown.
  It may come in front of what's shown, so its close stays under the freeze, as the old route's parked close did.
- **The core (Rust) is unchanged.** Its run already had every step. The Mac's side now does them where the window is.

## A failed placement of a Safari Margin started

The show's `giveUp` for a new host closed the Safari window through its copy. It then cleared `launched`, so the
Safari Margin started ran on with no window and no Dock icon, and Margin's quit didn't ask it either.

It is now quit (`quitApp`, its exit waited for, as a failed open's close waits) only when all of these hold:

- its copy confirmed the window closed;
- Margin started it (`launchedByMargin`, the same launch);
- no other host has it;
- nothing of the person's is open in it (`safariOthersOpen`, as core host/close.rs `quits`);
- it isn't asking anything.

A window its copy didn't close is kept to close later (`leftSafariWindows`), with its Safari running, as before.
Quitting Safari then would take that window with it, outside the copy's word. A Safari the person had running is
never quit.

## Tests

- **The stand-in:** no change. It already played macOS 27: `assign` moves the app's windows, Accessibility presses
  only on the current Space (`axCurrentOnly`), and questions are drawn as on 27 (`question`, `sheetOn`, `appModal`,
  `alertOnPress`, `sheetOnPress`).
- **host-tests.swift, ported from asserting the broken behaviour:**
  - The row's close: its frame is given back and its close button pressed in Margin's Space, never on its Desktop
    first. It's closed before its app is asked to quit, and its launch is let go after. Nothing is seen and nothing
    freezes.
  - A row closed while its app shows a sheet: revealed at once where it is, never framed, moved or pressed. Then:
    - the next item is shown under it;
    - cancelled: pressed once and left;
    - saved: pressed once, closed and its app quit;
    - unanswered: left at `quit`;
    - Margin's quit meanwhile ends it as left.
  - (c), a sheet as macOS 27 draws it; (e), an app-modal alert after the press; (a, b), a sheet from the press.
  - A hidden close whose window stays open after its press: revealed and pressed once more. A first press's prompt
    stands. An app that only hides its window at its press (Music).
  - The close-first rule: FaceTime closed first, out at once (0 ms, was 5,029). Calculator closed first. The
    at-once quit: Notes and Calculator closed first. A row's close closed first.
  - Margin's quit during a row's close: revealed and left, never asked to quit.
  - "Quit releases hidden apps": the surviving launch's release only.
- **Added:**
  - a left window closed later by the person, its app still running: its launch let go;
  - a member's row closed: out of the group, brought back under the freeze, pressed in Margin's Space, then quit.
- **safari-members-tests.swift:**
  - a failed open quits the Safari Margin started;
  - with the person's own window open in it, that Safari is left running;
  - the person's own Safari is never quit.
- **Counts:** the app's unit checks went from 3,129 before (all passed) to 3,149 after, all passing. Each check
  that asserted the broken behaviour now asserts the behaviour above.

## Not changed

- **A member of the single Space with a question up at its row's close:** `leaveGroup` refuses while its app asks
  something (a group member is never detached with a question), so `closeNow` returns early with "refused to close
  an unconfirmed group member". The window stays a member, shown with its question (the person can answer it),
  but the closed row's host is left behind. Revealing it in place would mean releasing a member from the group
  while it stays a tile there (`forgetMember` buries a tile still in the Space as a placeholder, parked out of sight).
  That's the group's own design, left to it.
- `docs/HOSTING-CORE.md` doesn't describe these steps. The engine's comments (`closeNow`, `letGo`, `bringToPress`)
  do.

## Not verified on the real screen

- **A window-mode app asked something at its row's close** (Chameleon `asks`, the `close-asks` parts): revealed in
  front of Margin's window in Margin's Space, with the keys.
- **A window-mode app's close button pressed in Margin's Space behind the next item:** nothing of it seen.
- **An iPad app (FaceTime) closed first:** out at once.
- **A member's `bring` by process placement:** a window just out of full screen assigned back to Margin's
  full-screen Space under the freeze, and pressed there.
- **A revealed window's launch let go at Margin's quit:** its window goes to its Desktop.
