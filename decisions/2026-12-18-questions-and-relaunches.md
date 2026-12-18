# A question up holds nothing, and an app that starts itself again stays in Margin (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-18-activation-space-reclaim.md`. Tirth, 2026-12-18: "we don't want to restrict apps/users
from doing anything … it should be able to show prompts and it should be able to self update and show up again in
margin".

## What went wrong

- **A question held every other app.** Podcasts' first-run "What's new" sheet came up right after it was shown (the
  real Mac 2026-12-18 10:29:54). Margin parks the one shown before it shows another, and refused to park a member
  with a question up, so the question wouldn't go under Margin's page. Every later open then failed with "park failed:
  the one shown before couldn't leave Margin's Space" (Postman, Slack and Discord, 10:30:05–10:30:32). A switch
  between rows was held the same way ("grouped switch held: a question up").
- **An app that started itself again lost its row.** Discord's launch at 11:11:01 exited a second later to update, so
  Margin gave up ("exited before opening a window"). Its new process came 4.2 s later and showed its window on the
  Desktop, which took the screen there. A hosted app that quits and starts again (an update's "restart") had its row
  told it quit at once.
- **A splash was taken for the window.** Discord's updater shows a fixed-size splash first (it can't be resized,
  though it says it can go full screen). Margin took it as the app's window (11:41:40, 11:50:32). Discord's document
  then came up full screen in a Space of its own: the screen went there, Margin tried to park it as a leftover, and
  when the splash closed, the row closed.

## Decision

- **Parking never waits on a question.** A member with a question up (a sheet, an app-modal alert, or a state that
  can't be read) is parked as it is: it stays under Margin's page, nothing of it is moved or pressed, and its question
  stays on its window. The log says "parked with a question up".
- **Switching is allowed with a question up.** A switch to or from an app with its question up goes ahead.
  - The question state is read only to recognise the window in front: a question's own window over the document
    (what the window server finds at the page's centre) counts as the document's.
  - Its focus isn't required to be the document's while a question is up.
  - The log adds "its question up".
- **Selecting it fits it.** Selecting an asking member fits it by its tile as usual. Its window is never pressed.
- **The moves stay guarded.** Leaving full screen, detaching, admission and the quit still wait on a question, because
  there a sheet does matter.
- **A launch that relaunches is followed.** Margin's launch can exit before any window, with a new process of the same
  app starting within `relaunchWait` (15 s). That new process is taken as Margin's launch: it's quit with its row or
  with Margin, and never cycled for its Dock icon. Its window is then taken in as this open's, and Margin's Space is
  made current again if the Desktop was. This is followed twice in turn at most, and never for a launcher whose
  successor is its dashboard's (`dashboardReplacement`).
- **A hosted app that quits by itself is waited on.** Its row isn't told until `relaunchWait` has passed with no new
  process.
  - If it starts again and was the one shown, it's taken in again where it was (Margin's launch still, if it was; the
    person's app borrowed again).
  - If it starts again and was parked, its row is told, and its next show opens it as Margin's launch, with no card.
  - If its row is shown meanwhile, that show takes the wait over, behind the loader.
  - If its row is closed meanwhile, nothing is opened again, and Margin's new process is asked to quit once it's
    there.
- **A splash's document is taken in.** A first window of Margin's launch that can't be resized is a launch surface.
  While it's hosted, its app's other windows aren't parked as leftovers. When it goes with its app still running and
  another window of its app's already there, the item is opened again. That takes in the document wherever it is,
  with Margin's Space taken back from the app's own full-screen Space. A fixed-size app's only window closed by the
  person still closes its row.

## Verified on the real Mac (11:39–11:55)

- **A dialog up in TextEdit** ("Margin test: a question up", app-modal): Slack's first open went ahead with TextEdit
  parked. Switching back to TextEdit worked ("switched in 155 ms … its question up"), with the dialog on its window in
  the page area.
- **Slack quit from outside and started again 3 s later:** "waited on 15 s at most", then "started itself again as pid
  82352: taken as Margin's launch". It was shown again about 7 s after it quit, and its row was never closed.
- **Discord's first launch ended before its window** and started again 3 s later: "started itself again as pid 85273",
  opened and shown. The splash case followed on its own at 11:50 (Margin's restore of its row). The fix for that is
  checked by the unit checks. Discord has updated since, so its splash no longer comes up.

## Trade-off

An app that quits for good (not by Margin) keeps its row for up to 15 s, its page empty, before the row is told. A
launch that exits with no window fails 15 s later instead of at once. Relaunches came up to 4.2 s after the exit on
the real Mac, and an update's install can take longer.

## Tests

- **Questions:**
  - A member with a modal alert, a sheet, or an unread question state parks as it is and is shown again with it.
  - A grouped switch away from a member with its sheet up, and back, with the sheet's own window found in front.
  - Another app's first open while the one shown has a sheet up.
  - An unread question state holds no switch.
  - A selection changed under a switch is never guessed or undone.
- **Relaunches:**
  - An app that starts itself again at its first open (out of sight, and with its Desktop made current): its new
    process is Margin's launch, taken in, and quit with its row.
  - A hosted app that starts itself again: shown, parked, shown meanwhile, closed meanwhile, and the person's own.
  - The app quit by the person: told once it hasn't started again.
  - A launch surface's document taken in once the surface goes. A fixed-size app's only window closed: its row closed,
    nothing opened again.
