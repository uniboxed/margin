# A split shows what's ready while an app is slow, and keeps its panes as one is opened (`feat/windowed-trial`, 2026-12-24)

Two ways a pane was lost, both found while testing dividers:

- **"Couldn't open", with its window there.** An app still busy with its start came in front later than a split waits (0.15 s an
  app). Now the ones missing are asked once more, each by itself (up to 0.8 s), then all are put in their order with longer waits
  (`HostEngine.pile`, `again`). What's there already is seen meanwhile.
- **A pane thrown out as another was opened by its arrow.** With one pane opened the least sizes of all the others were let go, also
  in rows and columns the opened one isn't in. There one fell under 220 pt and left the split. Only the opened one's own row or
  column lets go now (`split.ts` `sync`).

And one that was only slow kept all of them behind their loaders, up to 12 s:

- **What's ready is shown after 1.5 s** (`togetherWait`, `showsReady`), each in its own pane and to be used, a loader where one is
  still coming. Panes that come together within that are still seen together. When the last one is there the keys stay in the pane
  the person went to meanwhile; where they went to none, they go to the one picked.
