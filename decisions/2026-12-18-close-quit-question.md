# A row's close watches its app's answer to its quit, and a question it answers with is brought back and revealed in Margin's Space (`fix/close-quit-question`, 2026-12-18)

Follows `decisions/2026-12-18-route27-closing.md` (a question already up at close revealed in place) and
DECISIONS.md "A close's window revealed, never hidden with a question up" (2026-12-01), which wants the person to see
and answer what a row's app asks.

## The bug (the real Mac, 27.3, 2026-12-18 06:04:58)

TextEdit hosted as a member of Margin's single Space, an edited untitled document. Closing its row:

- `releaseDirect` took it out of the group to its Desktop before the run began (`returned from single Space`).
- The run gave its frame back, took it home, and asked TextEdit to quit (`closed (closed) in 42 ms (out of sight 7,
  frame 14, home 12, asked to quit 7)`). TextEdit keeps its windows across a quit, so it's never closed first.
- TextEdit answered with its "Do you want to keep this new document?" sheet, on that Desktop, out of sight. The run
  was already over.
- Six seconds later: "didn't quit within 6 s (still no Dock icon; no other window of its own on screen …)". The person
  never saw the question, and TextEdit ran on with no Dock icon. Reopening it in Margin failed ("could not confirm sole
  control of the launch for placement").

The rule of 2026-12-01 covered a question up at the close's start, or one a press brought up. It didn't cover a
question that answers the quit itself, after the window has gone home.

Measured on the same Mac (probes in the session's scratchpad):

- The sheet came 0.3–0.6 s after the ask, as a separate 390×318 window of TextEdit's on its Desktop, off screen.
- Accessibility listed none of TextEdit's windows then (off the current Space), so `HostSystem.asking` can't read the
  question there. Only the window server sees it.

## What changed

- **The core (host/close.rs `watches_answer`, host/closing.rs `Phase::Watch`, `CloseStep::BringToReveal`):**
  - A row's close that asks its app to quit with its window still open watches the app's answer until its exit or
    `quit` after the ask. That's a kept app taken home, or a window its press didn't close.
  - If its app asks something (`asking`), the window is brought back into Margin's place (`BringToReveal`) and
    revealed there (`Reveal`). Its quit stands: never asked again, never pressed.
  - Not brought back: left where it is, its exit watched as before. Brought back but not revealed: taken home again.
  - Not watched: Margin's quit, a failed open's (waited for), a copy's window, a window closed first.
  - The Windows shell answers `BringToReveal` at once (no Spaces: its window is where the person is).
- **The Mac (HostEngine `closeNow`):**
  - From its ask, a window of its app's made since then (`questionSince`: not among its windows at the ask, layer 0 or
    above, drawn, 100×50 at least, in a Space) counts as its question, along with Accessibility's word.
  - `bringToReveal` brings it back by process placement (`bringToPress` with Margin's Space as the target), only while
    Margin's Space is the one shown. The run's existing `reveal` then lets it in front of Margin's window with its
    keys, and takes its app out of the exits (the revealed window's app from then).
  - From there the revealed window's own rules follow it (`lookAtRevealed`):
    - Delete or Save: its app quits, and the window is forgotten.
    - Cancel: the window is the person's, never said "didn't quit".
    - Closed by the person later: its close finishes (`finishLeft`) and its app is asked again.
  - The watch is never "under way" (as a revealed window's close): the poll goes on, and Margin's quit ends it at once.
    Its host stays in `closingHosts` until the watch ends, so an open of that app waits for it, as it waits for the
    exit.
- **`finishLeft` no longer counts a window its app keeps ordered out** as the person's work. TextEdit keeps a 500×500
  window never drawn (`SLSWindowIsOrderedIn` false, the real Mac). It counted as "another window of its app open" and
  kept TextEdit running windowless after the person cancelled, closed the window and deleted the document.
- **Margin's quit, the single Space's last guest (`quitFinalGuest`):** an app that answers the quit with a question
  ends the wait at once. Its window stays in its full-screen Space with the question, where the person is as Margin
  goes. Before, the quit was held the whole `quitWait` (the real Mac, 06:31:13: "everything given back in 6240 ms").
  The outcome is the same as after that wait, only 6 s sooner.

## Not changed, and why

- **Kept apps still go home before the quit.** They restore their windows on the Desktop next launch, and one that
  refuses mustn't be left in a Space that goes with Margin (DECISIONS.md "Close before quit, by what the app does",
  "never left in a private Space"). Asking the quit while the window is still in Margin's Space was the other way
  considered. It's no way for a member: `releaseDirect` has already taken it out of full screen to its Desktop before
  the run (an app asking something doesn't leave full screen, and a kept app quit in full screen reopens in full
  screen). So the question is brought back after it comes, not prevented.
- **Margin's quit with a question coming at its ask (any host but the last guest):** its window goes to its Desktop,
  asked once, its question up there. The person lands on that Desktop as Margin's Space goes. Seen on the real Mac:
  TextEdit's sheet on Desktop 1, on screen once Margin was gone. Nothing to bring back to: Margin's Space is going. The
  rule for a question already up at Margin's quit is unchanged (to its Desktop, still open, never asked).

## Tests

- **core:**
  - closing/tests.rs, new: a kept app answering its quit with a question (brought back, revealed, its quit standing);
    not brought, or not revealed (taken home again); quitting, or running on without asking (the watch ends at its
    exit or `quit`); only a row's close with its window open watches (`watches_answer`).
  - Changed: two runs that ended right after the ask now read `runs` first (closing/tests.rs, api.rs's JSON door).
  - margin-core's host tests: 295 before, 299 after. margin-windows: 259 before and after, all passing.
- **The stand-in (host-tests.swift):**
  - `sheetOnQuit`: an app that answers its quit with a sheet on its window, wherever that window is (its Desktop),
    running on until it's answered (`answerQuit`).
  - Its `asking` is now honest off the current Space while `axCurrentOnly` (the real Mac's rule): false.
- **New checks:**
  - A member and a window-mode host, each answered Delete, Cancel (then closed by the person, its app asked again and
    gone), and unanswered (left at Margin's quit, never asked again).
  - Its question while the Desktop is the one shown: never brought back, said "didn't quit" as before.
  - A kept app that quits 1 s after its ask (the watch ends then), or runs on (Margin's quit not held).
  - The last guest answering Margin's quit with a question: the quit not held, the window left in full screen with
    its question, asked once.
- **Changed:** two checks that took `close` (all of the close) for "returned before its exit" now take
  `closeOutOfSight` and a moment: a kept app's close lasts until its exit now.
- **Failing first:** the ordered-out window check failed without `finishLeft`'s change (2 checks). The others were
  written with their code.
- **Counts:** the app's unit checks went from 3,231 before (all passing) to 3,267 after, all passing.

## Seen on the real Mac (27.3, this build installed, 2026-12-18)

- **TextEdit (member, edited untitled document), its row closed, Calendar next:**
  - "its app answered its quit with a question 186 ms after it was asked, its window on its Desktop: brought back into
    Margin's Space to be revealed".
  - Then "revealed in front of Margin's with its keys"; the close "in 588 ms (out of sight 6, frame 16, home 10, asked
    to quit 10, brought back 189, revealed 353)". Again later: 195 ms, the close 304–309 ms.
  - The screen: Calendar shown at once, then TextEdit's window with its sheet in front of Margin's, over the page
    area's left edge.
  - For about 0.35 s between "brought back" and "revealed" (the first run), the window sat behind Margin's sidebar
    before the raise.
- **Delete (⌘⌫):** TextEdit quit, "its revealed window … its app quit: forgotten", Calendar shown.
- **Cancel (Esc):** the window stayed in front, TextEdit running, nothing said for 7 s.
  - ⌘W and Delete then: "closed: forgotten (left to the person before: its close finishes, its app asked to quit)".
  - TextEdit "quit 84 ms after its row's close asked it". Before `finishLeft`'s change: "its app Margin's again, asked
    to quit at Margin's quit", TextEdit left running windowless.
- **A plain close (Calendar's row, TextEdit next):** TextEdit shown in the first frame (3 ms), nothing of Calendar
  seen. "closed (closed) in 85 ms (… asked to quit 17, watched 34)".
- **Margin's quit, TextEdit the last guest with an edited document:**
  - "answered Margin's quit with a question 234 ms after it was asked: left in its full-screen Space with it, where the
    person is"; "everything given back in 405 ms" (was 6,240).
  - Then TextEdit in front in its full-screen Space with its sheet. Delete: it quit and its Space went.
  - A Notes window's title bar (the person's, from the Desktop) was drawn across the top of that leftover Space. It's
    the final pair's own state as Margin goes, not changed here.

## Left

- A question whose app's window can't come back into Margin's Space (process placement refused): left on its Desktop,
  said "didn't quit" as before.
- An app-modal alert drawn elsewhere than its window's Space is taken for a question wherever it's listed; it's not
  been seen on the real Mac yet.
