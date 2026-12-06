# ⌘W on a split closes the whole split (`fix/close-whole-split`, 2026-12-06)

Tirth, 2026-12-06: "one time i tried to close split view tab, but it only close one of the app of the split view and
not the entire tab yk which was wrong". The log has it: ⌘W in Music, a pane of a split, at 18:26:11.320 closed Music
alone and showed the split's other pane (`closeTab` of the pane in front, its next the split's next pane). Since #144 a
split is one row of the tab list, and Arcadia's split row has no close button of its own, so ⌘W was the only way to
close it, and it took the split apart instead.

**Decided:**

1. ⌘W (Margin's Close Tab: its menu, and a hosted app's ⌘W, session/ui.rs) in a window showing a split asks the
   library's `closeTab` with `split: true`. A close from the sidebar (`tab.close`, `split.closePane`) is unchanged: it
   closes that one pane and the split goes on.
2. The library's `closeTab` with `split: true` on a split's pane (`close_split`) closes every pane: each to the archive
   (forgotten, a pin's or Favorite's), the split gone. What comes next (`picks::after_split_close`) is the space's item
   used last but the panes, a pin's or Favorite's too, as after any close (Tirth, 2026-12-06: "closing all tabs should
   bring up the favourites"); none, the space's empty page, only when the space has no other item.
3. It asks the hosting as one `closeTab` per pane: the pane in front first, with `next` and `whole`, then each other
   pane with `along` (the pane in front's id). The session (requests.rs) shows the next item after the first close
   (the screen held until it, as any close); an `along` close neither holds the screen nor shows its window's split
   again. A `whole` close with nothing next clears its window's layout, so the page draws the empty page at once, and
   the other panes close behind it out of sight.
