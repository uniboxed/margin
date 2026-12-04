# Safari's windows found again by their pages after a copy's background starts again (`fix/safari-window-ids-relink`, 2026-12-04)

Issue #124. Tirth: "please fix it".

- **What happened** (real Mac, 2026-12-04, Safari 27.2): Safari gives every window a new id when a copy's background
  starts again, which Safari 27.2 does by itself. One Margin session saw 573/571 → 699/697 → 125/106 → 505/508. Margin
  kept the old ids (`safari_windows`), so every tab show after it was refused (`Window not found`) and the page area
  showed whatever page Safari had in front, until Margin started again. It did this before and after #118.
- **The rule** (margin-core session/relearn.rs, both platforms'):
  - **When:** when the profile's copy links again (`Input::Linked`, Safari's). Also when a show's window isn't found
    (requests.rs `ask_show_tries`, layouts.rs `show_tab`); that show is then asked once more in the window found, never
    a third time.
  - **What's asked:** the copy is asked `hostWindows`: every window of its profile and its tabs' addresses
    (extension/background/hosted.ts `windows`; at most 50 windows, 200 addresses each, each cut at 2048 characters;
    nothing kept).
  - **What's looked for:** only a window whose id the copy no longer has. It's the copy's window holding the most of
    the pages Margin shows in it (its items' addresses, fragment and last slash left out, as `route::plain` compares;
    the card's page; blank pages tell nothing). The match is taken only if that window holds more of them than any
    other, holds one at least, and no other of Margin's windows is found there too. Margin's windows still there and
    items' own windows are never taken.
  - **Found:** its new id kept, and kept as one Margin made (`made`: never swept as a woken window). The old id is
    remembered as renamed (`window_renames`, `window_now`), so a show asked with the old one goes to the new.
  - **Not found:** left as it was, and said. Never a guess. A pane window holding only a blank page is one: its next
    show is refused as before, and Margin's next start opens it again.
- **Why by pages, not bounds:** a parked window can share its frame with another. The copy has no other mark that
  survives its background (window and tab ids both change). The pages are what Margin itself put in each window.
- **Tests** (failing first: with the look stubbed out, the four tests that use it fail):
  - session/relearn_tests.rs:
    - the matching rule: most pages, ties none, none of its pages none, never shared;
    - the errors read as "window gone";
    - a relink with new ids finds main and pane1 (and `made` follows; the person's own window is never taken);
    - the same ids, or no windows of Margin's: nothing;
    - a window not told apart is left and said, and a copy that doesn't answer leaves all;
    - a refused show asked again in the window found, once only;
    - a split whose ids went stale shows both panes.
  - tests/hosted-tabs.test.ts: `windows` lists, caps, cuts, and changes nothing.
- **Left:** a check on the real screen. Safari restarting a copy's background can't be caused on purpose. Margin's
  log says `found again as … by its pages` when it happens.
