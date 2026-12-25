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

Later the same day, more films, and four smaller things:

- **Two pages of one browser** are sized one after the other: a strip of one stood in the other's pane for a frame. The window
  that lies over the other is written first, and a pane's hole ends where the window over it was last seen (`short`).
- **The gap widened by up to 24 px as a drag began**, until the app had said it draws round the windows itself. The app's
  window on the Mac says it can from the start (`fillsPanes`), and the page counts on it from the first move (`ahead`).
- **Dark strips beside a window that came late.** They were Margin's own fill, not the app's: of the three spots its colour is
  voted from, one lay on the title bar and one on a line of text. While a window is sized they're further in and lower.
- **A line under a pane's title bar, and three dots in the app's own** through a sideways drag: the gap is wide there, so the
  upper edge was taken for the window's own (`rimless`). It's told by the pane's edge as well now.

And one seen in a real split, HostsMachine beside Warp, which is slow to take a size and see-through:

- **The window beside a slow app flashed over it as the divider was let go, and was then seen through it for good.** While a
  drag is followed a window's place is the pane it had a frame or two ago, and a slow app is still as large as it was: by both,
  it lay over the pane beside it, so each of the two was to be under the other. They were raised in turn for 0.3 s, and the
  window that hides what's behind a see-through one (`Plate`) stayed below both. A window counts as never left of its own pane
  now (`pairs`), so nothing is raised at all; and wherever a split's windows are put in order, or found in another one, what
  lies between them is put right with them (`repiled`).

What's left: about one frame in twenty of a fast drag, a strip a few points wide where an app hasn't drawn its new part yet.
