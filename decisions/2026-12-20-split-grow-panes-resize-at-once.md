# A split grown: the panes it had stay seen, take their new rects at once, only the new pane loads (`feat/arcadia-library`, 2026-12-20)

Asked (Tirth): "when i added a tab to split, it loaded all split tabs for some reason, when the other 2 should've just resized right and also it flickered the screen … the flickering and sliding of the window is still not gone."

## What the real Mac showed

- Live log (13:46:12, a tab added to a two-pane split): the screen's cover went up with every pane under its own loader. The page core kept only one staying window, and only when it was hosted alone (`decisions/2026-12-20-split-drop-smooth.md` 2c). With several visible, it kept none.
- A recording of the same add, a 3-pane split grown to 4 (14:04:51), after the fix below:
  - only the new pane was a loader;
  - for the ~2.5 s the new pane's window took, the panes already shown sat at their old rects, cropped to their new boxes, one shifted sideways (its window still at its old place);
  - once the screen's cover let go (53.33), the engine laid them out again (322 ms), each one jumping into its new box in turn.

  That jump is the "sliding" and the "flicker".
- The Desktop's Space switch while Safari makes the new window ("Margin's windows: none on a Space shown", ~0.7 s) was never seen in the recording. The screen's cover held it.

## Done

1. **Each pane that stays names its window** (commit `1fba1eb4`).
   - `cover_list` gives each staying pane its host. A pane stays when it was laid out in this window's split already, or when it is the page seen.
   - Margin.app adds the window number (`paneWindows`, `HostEngine.window(of:)`).
   - `set_panes_cover` keeps every such window seen in its own pane.
   - `split_laid_order` keeps each existing pane in its own Safari window (`#paneN`), so a grown split never moves a page to another window.
2. **The panes shown are laid out again before the newcomer opens** (core `host/layout_run.rs`, step 3).
   - The run sends `RelayHeld` (now with `early: true`) before the first `Open`, instead of after the hosts.
   - On the Mac, `applyLayout` does four things under one freeze:
     - places the held ones together (`placeTogether`);
     - puts them in the order the screen needs (`frontVisible(raisesOnly:)`, no keys given): a cut pane's window moved over the pane beside it had stayed in front of it (the window server's order sampled live: the cut pane in front from before, left so by the layout that took a pane out) and covered half its neighbour until the layout's end fronted them;
     - tells Margin's window their new places mid-layout (`sayHostedWindows(midLayout:)`, the newcomer not among them, still under its loader);
     - waits for its page to draw them (`untilDrawn`).

     Then the newcomer's window is asked for, and the screen's cover's pictures are of the new rects.
   - At the end only the parking, focus, fronting and announce are left. Nothing shown moves after the newcomer comes in.
   - Windows' engine passes no held ones, so it is unchanged.

3. **A pane said in the new layout keeps its hole in its own pane** (page core `page/cover.rs` `place_cover_holes`).
   - Found on the real Mac after step 2, with a narrow pane: its window is cut (Safari's 574 pt minimum, wider than its pane, docs/PEEK-SPLIT.md §4b) and lay mostly over the wide pane beside it.
   - The cover chose each window's pane by its window's frame, so the narrow pane lost its hole to its neighbour. It showed a loader, and a strip of ground beside the wide pane.
   - Now a window said in the new layout is placed by the hole the engine said for it.
   - A page seen kept in its window, not said yet, is still placed where its window is, inside its own pane only.

4. **The screen's cover draws the panes' pictures in the window server's order** (`ShellHostedGlue.swift` `takeCoverPage`, `MarginWindows.CoverPage.backToFront`).
   - The pictures were drawn in the layout's order. A cut pane's whole window lay over the pane beside it in the cover's picture: the wide pane looked narrower for the ~1.5 s the new window took, then jumped back as the cover let go.
   - Now the pictures are drawn back to front as the window server has the windows, so the cover's picture is the screen as it is.

## Why the old order is gone

- The old order (DECISIONS.md "Main kept until the new pane is in place", 2026-11-21) waited for the newcomer because main shrunk at once left an empty box beside it for 1.4 s.
- The newcomer's box has had its own pane loader since then (`PickHold::Panes`, `loadingHeld`), so there is no empty box any more. Waiting only showed the old rects cropped, then a jump.
- A newcomer that never comes:
  - a failed one leaves the split, which lays the rest out again;
  - a slow one stays in the split with its box saying so, the rest already at their rects ("split real use 3": main at its pane's rect, never stretched over the box).

## Checked

- Rust:
  - `a_split_grown_keeps_the_panes_it_had_seen_only_the_new_one_loads` adds a cut pane whose window lies mostly over its neighbour; it fails without step 3.
  - `layout_run` `main_first_the_staying_placed_the_held_laid_out_again_before_the_new_one_opens_then_the_rest_in_order`; margin-core 1170 passed.
- Swift:
  - "split real use 1" and "pane fronting C" now pin main framed before the new pane's window, and main seen before then only at its pane's rect;
  - the log line says "before it came in";
  - 3592/3592.
- Swift: "screen cover: a split's pictures drawn back to front as the window server has them" (3593/3593).
- The real screen, 15:11:11 (3-pane split, a tab dragged in as the 4th pane, recorded at 60 fps, Safari's window order sampled every 40 ms):
  - the panes shown were laid out again 250 ms after the drop, "before it came in", and put in order (the wide pane in front of the cut one);
  - the recording has two changes only: the drop (the new pane's loader), and the new pane's page appearing in its own box 3.3 s later;
  - no pane went to a loader, nothing moved after the drop, and the Desktop Space switch while Safari made the window stayed under the cover.
- Not checked on the real screen: a split made from one page (1 → 2). The stand-in checks cover it ("split real use 1").

## Seen, not fixed here

- After Safari's extension was restarted (its windows' ids renamed) and Margin was relaunched, two Safari windows left in Margin's quit marker were asked to close by their old ids. Each ask was refused ("Window not found"), and `closeLeftSafariWindows` asked again at every poll, about every 2 s.
- The marker entry is never dropped on that answer. It needs its own change: drop the entry, or find the window again by its number, when the copy says it doesn't know the id.
