# Several Margin windows on one Desktop (`feat/windowed-trial`, 2026-12-25)

One window hosts at a time, as before (`decisions/2026-12-18-group-per-window.md`): the one in front. The others keep their item
and take it back as they come in front. With all of them on Margin's one Desktop, six things went wrong; each is put right:

- **Each window is told its own state** (`margin_session_state` takes the window). A new, empty one in front was drawn with what the
  other one showed.
- **Leaving a window lets go of what it had asked for** (`left_since`, `superseded`). An app that takes 6 s to start held up the
  window gone to meanwhile, and a split picked in the one behind wasn't there on the way back.
- **⌘` goes round all of it**: the panes of the window in front, then the next window, whatever that shows (`HostEngine` `round`).
  The round is Margin's own while ⌘ is held (`hearsCommand`), since macOS's order of windows has to stay as a split with
  overlapping apps needs it. It begins anew in each window (`roundOf`).
- **The keys go where Margin says they are** (`keysAgree`): two windows with the same split were at odds for good after ⌘` (one app
  in front, another one's pane drawn as the one in use). Looked at eight times in the second after, never later.
- **Close Window** is a command (the palette, ⇧⌘W with more than one window): a window that shows an app had no way to be closed, as
  ⌘W closes what it shows. With one window ⇧⌘W stays the app's.
- **The highlight** is on the row as the page changes, no longer 0.12 s later: the page is drawn from the window's own state.

Checked on the real Mac: two to four windows with apps, pages, the same split twice, an app that takes 6 s, and random steps
(⌘N, ⌘`, ⇧⌘W, picks, swipes, dividers) with the state read after each.
