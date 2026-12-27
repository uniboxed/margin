# A split's row in the sidebar looks and works as Arc's (`feat/arcadia-details`, 2026-12-27)

Tirth: "the split ui on the sidebar tab is not the same as arc. i want it to look and functions the same as arc please". The row had
a swap button at its end, its parts were as wide as their names, and it couldn't be dragged or right-clicked as one.

**Decided** (measures: docs/ARC-SIDEBAR.md "The split's row"):

- **The row** is a tab's, in front the tab's pill with a box for each pane, all alike. The swap button is gone from it in Arcadia: Swap Panes
  is in the menu, a pane is moved by dragging it on the page.
- **A part is a tab.** Its × closes that tab, a right-click opens that tab's menu, a press shows the split with that pane in front.
- **⌥** separates: a click all of them (`split.separate`, the library's `breakOutSplit` with `all`), on the × that one pane. A theme
  gets `m-option` on its root while ⌥ is held, as `m-command` for ⌘.
- **The menu says Separate**, not Remove and Break Out: two items that did nearly the same. *Separate All Tabs* from three panes.
- **It moves as one row.** `m-drag="split"`: among the tabs and onto another space. The library moves the whole split when any of its
  tabs is moved (`moveTab`, `moveTabToSpace`), and takes a split's place as its newest pane's. Before, moving one of its tabs left the split
  behind or was refused. Three recorded cases (`generated-03`, `-05`, `-06`) say the new rule.
- **The four themes with a row of their own** (Liquid Glass, Material, Neubrutalism, Pixel) keep their look and their swap button, and get
  the dragging, the menu and ⌥.

**Not done:** a split among the pinned tabs or in a folder. Arc has it; here a split is of today's tabs only (follow-ups.md).
