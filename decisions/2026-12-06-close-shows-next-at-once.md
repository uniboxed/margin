# ⌘W shows what comes next without the 50 ms look, and Safari closes the tab after (`perf/close-shows-next-at-once`, 2026-12-06)

Tirth, 2026-12-06: "when you do cmd+w, it should close the tab instantly with no delays… show the previously visited
tab instantly". His ⌘W closes at 16:06 each closed a Safari tab and went back to a Reminders + Music split. The closed
tab stayed on screen (the pick's hold, `session/screen.rs`) for 170–225 ms:

- ~65 ms before any window moved: the split's show waits for Margin's page to lay the split out (`pane_rects`), and
  core's `wait` only looked every 50 ms (`every`), so a layout the page reported 10 ms after the close was seen at the
  next step;
- ~105 ms moving the panes' windows in (Reminders 26 ms, Music 66 ms, each app brought in front before the next);
- ~35 ms until the page drew the new holes and the hold let go.

**Decided:**

1. `Core::wait` looks again as soon as what the session reads changes (`Exec::changed`, now an `Event` that
   `first_of` races against the step's sleep). A page's new layout (`page_rect_changed`) notifies. The step's rest is
   still waited out after a change, and a step whose time is used up counts whatever woke it, so the bound is the same
   number of steps as before and changes never stretch it.
2. A row's close (`closeTab`, `unloadTab`) shows what comes next first, then tells the copy to close the web item's tab
   (`hostClose`). Closed first, Safari made the closed tab's neighbour the window's tab for a moment, and the copy
   handled the close ahead of the next tab's `hostShow`. Its window's last tab is still replaced by a blank one first
   (background/hosted.ts `close`), so a parked window isn't closed with it. Other closes (`close`) are as before.

**Not yet:** the windows' part, each pane's app brought in front one after the other (Music's 56 ms). Bringing the
focused one's app in front while the others move in is the next lever, measured first on Tirth's screen with this in.
