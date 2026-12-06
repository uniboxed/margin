# A split is a row in the tab list, in its newest tab's place (`fix/splits-in-tab-list`, 2026-12-06)

Tirth, 2026-12-06: "why are the new tabs opening below the split tabs? shouldn't they be opening below new tab?"

**What the logs and his library showed:**
- His new tabs got the newest places (`order` 89–91 in `items/tabs.json`).
- His two splits' tabs were older (86–88).
- Every theme drew `space.splits` before `space.today`, so each split sat right under New Tab whatever its age, and
  the new tabs were drawn under them.
- ⌘⌥↓/↑ (`cycleTab`) went in the same order.

**Decided:**
- A split is one row among the tabs, in the place of its newest pane in the newest-first list. A tab opened after a
  split is above it, as in Arc.
- The rule is `withSplits` in shared/view.ts. The sidebar's list (`space.rows` in the view model) and ⌘⌥↓/↑ both
  use it.
- A split none of whose panes is in the list (each bound to a pin) is first, as all splits were before.
- `space.splits` and `space.today` keep their meaning for themes that draw them. The five built-in themes draw
  `space.rows`.
- The newest pane decides the place, so a split made with a new tab is at the top, and a split doesn't move when
  its panes are used. Their places only change when a tab is opened, moved or dragged.

**Also fixed:** Material's split row's swap control (class `icon`) took the row ×'s absolute place, so on hover it
was drawn at the top of the sidebar, not in its row.
