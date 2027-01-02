# The × on a page in a split takes it out of the split and keeps its tab (`fix/chrome-wakes-margin`, 2027-01-02)

Reported: the × on a page in a split closed the tab, where the split was meant to end and the other page to fill the
window again, as it did before the two were put together.

**Decided:**

- **The × takes that page out of the split.** Its tab stays open, a row of its own again; the rest is shown, of two pages the
  other one over the whole page. The same for the × on a part of the split's row in the sidebar (every theme), the × on the
  page's own bar, the menu's Close Split Pane and the command Close This Split Pane. It closed the tab since the split's row
  came (`2026-12-27-a-splits-row.md`), and ⌥ held made it this: the button for ⌥ is gone, the × does it by itself.
- **Closing stays closing**: ⌘W closes the whole split (`2026-12-06-close-whole-split.md`), a right-click's Close Tab that one tab.
- **A split that isn't the one in front** is changed where it is, without the window going to it.
- **One action less**: the library's `closeSplitPane` was `closeTab` by another name. `split.closePane` asks `removeFromSplit`,
  as `split.remove` does; the recorded cases that closed a pane that way say `closeTab`.
