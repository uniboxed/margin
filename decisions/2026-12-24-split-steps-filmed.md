# A split's divider and arrows, filmed and mended (`feat/windowed-trial`, 2026-12-24)

After [2026-12-24-split-divider-live.md](2026-12-24-split-divider-live.md), four apps filmed as their dividers were dragged and
their arrows pressed. Five things weren't smooth.

- **An arrow in a pane without the keys flickered for 50 to 200 ms.** The screen's hold was let go as the engine began, and the
  windows were ordered twice. The hold goes on from the press until the layout is done (`joinHold`; 0.5 s at most, as ever), and
  the order is made once, with the keys (`pageRectChanged` waits up to 40 ms for the pane asked for). One step now, both ways. An
  app still to be opened isn't held for: its loader is seen.
- **An app dragged below its least size lay over the pane under it** till the divider was let go: its least size isn't known
  before it's met, and nothing is raised while the mouse button is down. So as a drag begins, each window is put under what's
  right of it and below it, whether it reaches there yet or not (`pileAhead`). The keys stay where they are. The order stays
  after it, until a pane is clicked.
- **Dots in a title bar as it moved up or down.** Its three buttons are painted out at each place the window may be at, filled
  from the line under each: the wrong one at every other place. Going up or down each row is filled from its own, just beside
  the buttons (`AppColorPatch.rows`).
- **3 pt of the app's colour along the divider** from the moment a drag began: the page round a small app covers that window's
  own light edge, and took the middle of the gap for one (`rimless`, `drag`).
- **A pane dark for a frame or two**, beside two panes one above the other: where two holes overlapped, one was cut in pieces,
  and a piece was taken for the whole window. Each ends at its share of the page (`apart`).

What's left is the apps' own: one that's sized draws its new part a frame or two later, in the colour of its title bar or
background.
