# A preview's corners, a small app behind it, an app that won't quit (`feat/windowed-trial`, 2026-12-24)

- **A preview's page is as round at the bottom as its card.** The page is a window of its own behind the theme's card, square, so a
  bit of it stood past each curve. The page says how round its card is (`measurePeekPage`, `PeekRect`), and Margin draws each row
  past the curve from what lies right beside the card (`CardCorners`, live, no Screen Recording). Without those layers
  (`MarginAppColors` NO, public calls only) the corners are square, as before.
- **The colour round an app smaller than its pane stays while a preview is open.** The plain ground was there until the card was
  closed. It's drawn as ever but for where the card lies (`WindowGroundView.cut`), its colour read where the app is still seen
  (`AppColorFill.around` `but`). An app wholly under the card: the plain fill.
- **No specks at the card's edges:** a pane's hole that a card cuts in pieces is round only at the pane's own corners
  (`roundAtPanes`).
- **An app that answers a quit with no** (HostsMachine lives on in the menu bar) has its windows closed, as by their own red buttons,
  if it still runs 3 s after Margin asked it to quit and asks nothing itself. One with a question open keeps its windows and is shown, as
  before.

## Looked at again and left

- **The shadow in a split.** Brightening the strip by as much was thought through once more. Margin can hear a click before macOS
  moves the shadow, so that flash could be avoided. But how strong a shadow is differs with the app and with who has the keys, and
  some apps throw none; Margin can't see it without Screen Recording. A wrong guess would leave a bright strip there for good.
  Measured on one pair of apps: up to a quarter darker right at the edge with the upper one in front, under a tenth with the lower one.
- **Margin's Desktop after a crash.** The second process (`DockKeeper`) could remove it, but only by opening Mission Control in
  front of the person at that moment. Margin's next start uses it and removes it as it closes.
