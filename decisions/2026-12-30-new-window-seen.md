# ⌘N opens a window to see, small over the ones there, over the display once something's picked in it (`feat/arcadia-library`, 2026-12-30)

- **What was wrong.** Each Margin window lies exactly over its display (since 2026-11-15), so ⌘N's new one covered the one it came
  from to the pixel, in the same space and theme. All there was to see of it was its command bar: it looked as if ⌘N opened only
  that, and pressed again it opened another one exactly over the first. Tirth: ⌘N "should open a new window not just open command
  pallet".
- **Now** a new one with another Margin window in view opens smaller than the display, with round corners and a shadow, a step
  down and right of the last. The one it came from stays as it is behind it, its app live. Its command bar is open in it, as before.
- **Over the display as soon as something's picked in it**, or its third button is pressed, or its top is double-clicked. A
  picture of it stays where it was until its page has drawn at the new size, half a second at most, so nothing flashes.
- **Until then** it hosts nothing: it can be dragged by its top (to another display too), ⌘W closes it, a press on the one behind,
  its app's Dock icon or ⌘Tab goes back to that one, and ⌘` goes round all of them. Another app in front stays in front of it.
  Switching its space only looks through that space: the page shown last there isn't one picked in this window.
- **The keys are the new one's**, though the app behind it is live: Margin's own, ⌘W and the other window keys whichever window of
  that app has the keyboard, and what's typed after Escape in its command bar (Margin is the front app from then on).
- **The one behind goes only when something takes its place**: its page stays in view until the new one is there. One with a browser
  still to start is left at the pick, the loader in the new one; one that can't be shown leaves its card there, never the old page
  with the keys unseen. Closed behind a new one, with no other there, the new one lies over the display.
- **Only this one moment is small.** An app or page is still hosted over the whole display: a small window with a hosted app in it
  would have to carry that app's window along as it's dragged. The first window, one opened with none in view, and one opened by
  a link are over the display from the start.
- A window closed now leaves the one used last before it in front, not the one opened last.

It changes one point of `2026-12-18-new-window-palette.md` (what a new window looks like), `2026-12-25-several-margin-windows.md`
(windows of one display exactly over each other) and DECISIONS.md's "Always full screen" of 2026-11-15; the rest of them stands.

Left to see on a real display: Stage Manager and Mission Control with a small one open.
