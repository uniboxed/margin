# A tab's row dragged onto the page opens its split with no switch to it and back, the page seen kept seen, the drop's mark held into the freeze and no move after the hold (`feat/arcadia-library`, 2026-12-20)

Asked (Tirth): dragging a sidebar tab row onto the page to open a Split View should be perfectly smooth: no flicker, no flash, no jump. A research pass over the code and a real log found four causes. Each one was checked in the code before it was fixed.

## 1. The page switched to the dragged tab and back before the drop (high)

Found: a press on any tab row in Margin's window switched at once (`behaviors/press.ts`, `tab.activate` on pointerdown). When the drag reached the page, it asked for the tab shown before back (`switchBack`). With a hosted page, each switch swaps a whole hosted window, unfrozen. So the screen showed A, then B, then A, then the split.

Done, `behaviors/press.ts`:
- In Margin's window with a page hosted (`appWindow && pageHosted`), a press on a tab row that drags (`m-drag="tab"`) waits to switch.
- It switches on the release if no drag began.
- It also switches once the press has held still for `SWITCH_HOLD_MS` (150 ms), so a long press still switches while the button is down.
- Moving past `DRAG_START_PX` cancels the long-press switch. The release decides then.
- A drag that begins drops the waiting switch (`press.dragStarted`, called from `drag.ts` `start`). With nothing switched, `switchBack` has nothing to ask back.
- `consumes()` counts the waiting press, so the click after the release sends nothing more.
- Everywhere else (a browser's pages, Margin's window with nothing hosted, pins, folders) the press still switches on pointerdown.
- If a long press already switched and then drags onto the page, `switchBack` asks for the earlier tab back, as before. That is the deliberate case.

## 2. A pane that already showed content became a loader for about 2.3 s (high)

Found:
- `pick_hold` gives `Panes` when the drop's split needs a window. The cover hid every window hosted as it began (`old`) until the engine said it again, and that happens only at the layout's end.
- `show_split` picked the Safari main as `had.or_else(|| webs.first())`. A drop on the left or top edge puts the dropped tab first, so the dropped tab became main. The page seen then moved into a new `#pane1` window, under a loader.

Done (a), core `session/layouts.rs` `split_main`:
- Main is the window's layout of this split if there is one.
- Otherwise main is the page shown there now, when it is one of the split's web panes.
- Otherwise main is the split's first web pane, then its first pane.
- `show_split` uses this rule. `cover_list` and `pick_hosts` (`session/screen.rs`) name a profile's Safari windows in the same order through `laid_order`, so the cover's `hold`s and the pick's "every window hosted" check agree with the layout.
- The page seen stays in its profile's main window, and only the dropped tab's window is made.

Done (c), core `page/cover.rs`:
- `cover_list` marks the pane of the page seen, kept in its own window, as `stays` (it travels in the cover list's JSON).
- If exactly one window was hosted alone as the cover began and one pane `stays`, that window is not one of `old`. Its hole stays open inside its own pane, chosen by item rather than by where its frame lies most. Its pane's loader goes at once.
- Until the engine moves it to its pane's rect, the window is still at the page area, so the page seen shows inside its pane's box, cropped, never as a loader.
- Once the engine says it in the new layout, it is placed like any other window.
- Several windows visible as the cover began (split to split): which window is which isn't the page core's to say, so they stay covered as before.

Skipped (b), placing staying windows at their new rects before the newcomer arrives:
- The deferral in `applyLayout` (`layout_begin`'s `held`, `relayHeld`) is no longer only about the 2026-11-21 empty box. It also sends every tile's rect in one turn (`placeTogether`, DECISIONS.md "Main kept until the new pane is in place").
- `split-real-use-tests.swift` "split real use 1" pins that main is framed only after the new pane is at its own rect, for this very pick (`PickHold::Panes`).
- Moving a tile alone ahead of its partner can't be checked off the real screen.
- (c) gives the visible result (no loader over the page seen) without changing that order.

## 3. The drop's mark went before the freeze was taken (medium-high)

Found: `drop()` called `endDrag()`, which took the mark away (`markDrop(null)`) before `split.drop` was even dispatched. The copy faded at once. Margin.app's hold comes 30 to 70 ms later.

Done:
- `drag.ts`: a drop on the page ends the drag with `keepMark`.
- If the dispatch is refused (no room: a toast), the mark goes at once and the copy glides back.
- Otherwise `split.ts` `keepDrop` keeps the mark and the copy. They go together once the page shows the drop: the split shown has the dropped row's pane, or Margin.app covers its panes with loaders (`panesCover`). `HANDOFF_MS` (1.5 s) is the most it waits.
- The copy's fade starts at that same moment.
- A new press ends the hand-off. A blur doesn't, because the window brought in for the drop may take the focus.

## 4. The layout changed after the hold was let go (medium)

Found:
- `applyLayout` said the band again after the windows were placed (`sayBand`). When a pane's window came in with its toolbar under Margin's window, that moved the strip. The page laid out again and a queued `place_again` moved the windows after the hold (a 12 pt jump).
- A `place_again` queued behind a layout could also re-send exactly what the layout had just placed.

Done:
- **The engine** (`HostEngine.swift` `sayBandHeld`). When the band said after a placing moves the strip, the screen is held from then until the next `pageRectChanged` has placed the windows at the page's new rects and its page has drawn them (`untilDrawn`). Then the strip and the windows move in one frame. The hold also ends at `bandHoldMax` (0.5 s, by the poll) or before any window is opened (`dropPicks`). If the strip didn't move, nothing is held.
- **The core** (`session/page_area.rs`). `place_again` skips a placing that would send the same page area and rects just placed in that window: by a split's layout (`placed_now`) or by the placing before. This happens once, within `PLACED_FOR` (2 s). Any other layout forgets what was placed.
- **The core** (`session/screen.rs` `after_pick`). A placing queued during a held pick runs before the hold is let go (`place_queued`), so it moves the windows under the hold.

## Checked

- TypeScript (`tests/theme/split-drop.test.ts`, all five themes, WebKit and Chromium):
  - no `activateTab` at all for a drag onto the page;
  - the mark and the copy kept after the drop, and gone once the split is shown, once its panes are covered, or on their own after about 1.5 s;
  - a refused drop takes the mark at once;
  - in Margin's window a click switches on the release, and a still press switches while held;
  - elsewhere a press switches on pointerdown.
- Rust (`margin-core`):
  - `a_row_dropped_beside_the_page_seen_keeps_that_page_in_its_window_the_new_pane_alone_opened`;
  - `a_splits_main_is_the_one_laid_out_there_already`;
  - `the_page_seen_kept_in_its_window_stays_seen_in_its_pane_only_the_new_pane_loads`;
  - `a_placing_queued_behind_a_splits_layout_that_sends_the_same_is_skipped_once`.
- Swift (`multi-host-tests.swift`): the strip's hold is taken after a layout, let go by the next `pageRectChanged`, let go at its cap by the poll, and never taken when the strip didn't move.
- Not checked on the real screen (not run here): the feel of the drag, how the cropped page seen looks for the ~2 s before its relayout, and how well the band hold hides the 12 pt move.
