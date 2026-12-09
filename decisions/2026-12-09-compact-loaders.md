# Neubrutalism and Pixel load pages with a compact loader on the card's top edge, the space above the card shrunk (`feat/compact-loaders`, 2026-12-09)

Tirth approved two prototypes (boards "Neubrutalism A · Hazard edge" and "Pixel C · Runner"): the page-loading bar no
longer needs a strip of the frame above the page card, so the card goes up and pages get the height.

- **Neubrutalism, "Hazard edge":** while the tab in front loads, a 180 px stretch of the card's 2 px top border, centred
  on the card (not the window, and never over its rounded corners), marches in the space's colour (`--accent`) and the
  rim's (ink by day, black by night), 10 px each; only its `background-position` moves. The card's top border's outer
  edge is 2 px from the window's top (the page 4 px down, was 12 px).
- **Pixel, "Runner":** a 7 x 6 sprite of 1 px cells (box-shadow pixels on a 1 px box: its body in the theme's accent (the space's colour mixed for contrast on the ground), two
  pairs of legs in `--ink` swapped every 0.12 s) runs back and forth in 6 px steps along a 220 px lane centred over the
  card, its feet on the card's top edge; moved by `transform` only. The card's top is 8 px down (was 16 px): the lane.
- **One variable:** `--frame-top`, the frame above the card only (`min(frame, 2px)` / `min(gutter, 8px)`), used by the
  root's padding, the dots' mask and every slot laid over the card (page loader, gesture layer, launcher); left, right
  and bottom keep the old frame. The sidebar does not go up with the card: `--side-top` keeps its toolbar 8 px down in
  Neubrutalism (was 10) and 12 px in Pixel (was 16), by a top margin, none when it peeks as a floating card.
- **Windowed keeps the whole gutter above the card** (`--frame-top` is the frame there): the window's rounded corners and
  its controls are at the top, and a card 2 px from a rounded window corner would be cut by it.
- **No frame** ("keep the frame" off, sidebar hidden): `--frame-top` is 0 with the frame; the stretch lies over the
  page's top edge (3 px), the runner just inside it.
- **Split View:** nothing new; the stretch lies where the card's border is, over the panes' top rings (side by side, it can cross the gap between two panes).
- Animated only while loading (decision 2026-11-29: an always-running animation costs WebKit GPU memory); with reduced
  motion both hold still and stay visible (the runner in the lane's middle).
