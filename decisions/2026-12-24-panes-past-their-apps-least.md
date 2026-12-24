# A split's panes go smaller than their apps do (`feat/windowed-trial`, 2026-12-24)

Tirth, 2026-12-24: "apps should be able to resize past their minimume size upto margin's minimum size both ways vertically and
horizontally without any issues". With apps as ordinary windows a pane had stopped at its app's own least size
(`2026-12-06-window-mode-pane-floor.md`), since a window larger than its pane would lie over the next one.

**Decided:** every pane goes down to Margin's 220 points both ways. The window keeps its app's least size and lies from its pane's
top left corner; the rest of it goes past the page's end, or under the windows of the panes beside and below it. The arrow is on the
edge it's cut at (right or bottom) and opens the pane to fit, in one step.

- **From the top left, always.** The way it was cut with full-screen tiles (away from the other panes, off the display's left or top
  edge) can't be had for the top row: macOS keeps a window's title bar below the menu bar. Under the next pane works for every place,
  and the top left is where an app has what matters most.
- **The order is kept by not raising.** Raised again after each click, one window flashed over the other. So the one under others gets
  the keys with nothing raised, and its presses as their own records (`docs/PRIVATE-APIS.md` rows 40, 41 and 43: calls Margin had
  already, one option more). Without them a pane stops at its app's least size, as before.
- **Only what's in the way is raised** when an order has to be put right. All four of a split raised in turn took 0.4 s and each was
  the front app for a moment; now it's one, in 20 to 50 ms.

Found on the way, and put right:

- **A Safari started hidden never showed its page.** Picked away from before it was out of hiding, it was taken for shown at every
  later pick: macOS says of an app with no Dock icon that it isn't hidden, and here even that its windows are on the screen. Asked of
  the list of windows on the screen now (`unseenDockless`).
- **The last of four stood 660 points too far left** as it came out of hiding, over two others, and stayed: put back before it's seen
  (`rights`), and any window moved with no word of it at the next look.
- **A swipe with the keys in the lower window bounced back** to Margin's Desktop: that app was hidden as the front one, and macOS made
  the next one it, there. The one on top is the front app first.

Checked in Margin Trial with four stand-ins (least sizes 900 by 300 to 1020 by 700), side by side, stacked and in a grid, and with two
Safari pages at 235 points: dividers, the sidebar's edge, clicks, typing, menus, text selection, the Dock icon, swipes both ways.

**Known limit:** while a menu is open in a pane that's cut, macOS has that app's window on top, so its rest lies over the pane beside it
until the menu closes, if that's another app's. Putting it right sooner would close the menu.
