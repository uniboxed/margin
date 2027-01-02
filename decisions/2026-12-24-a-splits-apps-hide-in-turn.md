# A split's apps hide in turn, and aren't shown while they do (`feat/windowed-trial`, 2026-12-24)

With Stage Manager on, what's out of sight is hidden 0.4 s after a switch, or it would slide in from the strip at its next pick
(`HostEngine.tidyStages`). Three things went wrong with the apps of a split, all found with random picks (Margin Trial, 27.3.1):

- **Left for a page, one of them came over it** about 0.45 s later (14 times in 40 switches). As the app that had the stage hides,
  macOS makes the next one on it the front app, over a page of Safari's, which has no Dock icon there. That app is hidden last now,
  once the others are gone (`hideOthers`). 0 in 40 since.
- **Picked again just as they were being hidden, three of its four panes stayed empty.** They were shown first, and the hiding asked
  a moment before came after it. A pick waits for that now, 0.35 s at most (`hiding`, `haveHid`).
- **The page lost the keys** as that last one hid: after a visit to the person's Desktop macOS made Finder the front app, with no
  window there, at every switch from the split to a page. What's shown is brought in front again when that comes within 0.3 s of
  Margin's own hiding with no click and no ⌘-Tab since (`byTidying`): within 50 ms, 52 of 52. Before, the keys stayed gone until
  the page was clicked.
