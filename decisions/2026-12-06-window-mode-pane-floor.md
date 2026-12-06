# A window-mode app's pane is never narrower than its window (`fix/window-mode-split`, 2026-12-06)

Tirth, 2026-12-06, with a screenshot: "looks like split doesn't work in windowed mode properly". VoiceOver Utility
(window mode: it can't go full screen, a fixed 857×553) was split beside YouTube. Its pane was 665 wide. The window
was pinned to the pane's left edge with its right side past the pane, and the split's drawing waited out its 1.5 s.

**Decided:** a window-mode pane has a floor, its window's own size (docs/PEEK-SPLIT.md §4c). Its pane is never laid
out below it. A divider, the keys and the sidebar's edge stop there. An add, a drop or a turn that can't keep it is
refused with the usual toast. A resizable window-mode window's floor is the minimum it showed when asked for less.

**Why not a cut pane with an arrow** (what a full-screen app gets, §4b and FLEX-SPLIT.md step 1): a cut window's rest
goes past the display's edge or under the pane before it. A window-mode window can do neither:
- it lies over full-screen tiles, never under them, so its rest would draw over the pane beside it;
- a window-mode window hanging off the display's edge was ruled out on 2026-11-21.

So its pane opening by itself to fit isn't the "never by itself" opening Tirth turned down for tiles. Without it,
nothing would show the whole window.

**Left as before:** a window-mode app whose size wasn't known when it was added (its first open) and whose floor no
longer fits beside the others is shown as before (pinned, cut) rather than pushing the panes past the page card.
Removing a pane or widening the page area lets its floor take effect.
