# A split's sheets keep its other panes in sight, a split comes back from Margin's own page held whole, a divider's drag keeps each hole behind its window with live arrows, and a Safari window lost to an update is found again by its place (`feat/arcadia-library`, 2026-12-20)

## What was seen

Tirth's screen recording, 2026-12-20 16:57:57, a split of four Safari panes (Margin's own Safari: no toolbar), Settings
in another space:

1. **⌘P in a pane** (16:58:05): Print's panel came up 0.4 s after the key, taller than its short pane, and Margin's
   divider and pane lines were drawn across its lower part. The log said "no sheet within 1000 ms ... nothing covered":
   the print key's run looked for Safari raising its window or putting its toolbar down, and a toolbar-less tile does
   neither; and `sheet_rect` took no box taller than 0.9 of its window, as Print's is over a short pane.
2. **⌘S in a pane**: the chrome look found the sheet and drew the backdrop over the whole page area (Tirth's design of
   2026-11-30, made for Safari's toolbar coming down) and lifted Margin's window: every other pane hidden, only the
   saving one's sheet seen.
3. **Back to the split from Settings**: 560-630 ms each time, the page area's loader ("Opening …") 120 ms in, then the
   panes' windows one by one. A single tab's switch takes 59-71 ms. No pick hold applies when nothing is hosted (Settings
   in front), so the split took the usual loader grace; the page re-lays out from Settings to the split (~330 ms) before
   any window moves.
4. **A divider dragged**: cuts between the panes. In a follow, each pane's hole was the page's newest rect while its
   window was a tick (40-50 ms) behind it: a growing pane showed what's under Margin's page, a shrinking one's window
   showed past its neighbour's edge.
5. **The arrows** (open to fit its app) were hidden for the whole drag (`!drag`), and only read again a frame after a
   layout.

## Decided

- **A sheet's box is said on its own** (core host/chrome.rs `Chrome::sheet`), with or without a backdrop. The backdrop
  is only for a sheet with Safari's toolbar down under it (or a window moved for its sheet), and is drawn over the item's
  own box: its pane in a split, the page area for one item. A split's other panes stay in sight and their own. No lift
  when there's nothing to cover. While any sheet is up, Margin's dividers, pane rings, loaders, titles and arrows are
  hidden and take no pointer (`m-sheet-up`), so nothing of Margin's crosses a sheet larger than its pane; the app is
  told drawn (`chromeDrawn`) when a sheet's box starts, moves or ends, as for a backdrop, so the print key's freeze ends
  with it.
- **A sheet is seen by its box** in the print or save key's run for every window, not only window-mode ones (only
  windows new since the key count). `sheet_rect` takes a box taller than 0.9 of its window when it's centred on it
  (within `SHEET_CENTRED_WITHIN`, 2 pt) and narrower than it: Print's panel over a short pane. A box is also taken
  while the print or save key's run is on (`sheet_key`), not only once Accessibility says a sheet: while Safari draws
  Print's preview its sheet goes unanswered for a read or two, and the box was dropped for 27 ms (the dividers flashed
  across the panel).
- **A split whose windows are all open, picked where nothing is hosted** (Margin's own page in front, or a close of it
  with the split next), holds the screen as a pick with something hosted does (`PickHold::Hold`, session/screen.rs):
  frozen at the pick, let go once Margin's page has drawn the split with every pane's window in, so the panes appear
  together. A quiet cover (each pane in its page's colour) was tried first: with no page colour known yet it showed the
  page area white for ~220 ms, so it is kept only past the hold's cap (`HOLD_CHAIN_MAX`, `PickHold::Quiet`). On Tirth's
  Mac (install of 2026-12-20): Settings to the split in 218-224 ms (was 560-630 ms), the freeze let go 41-49 ms after the
  show, no white or loader between.
- **In a follow, a split's holes are where its windows are** (core page `set_frames` read in the follow, as one window's
  `set_follow_frame` since 2026-12-10): each hole is its window's bounds within its pane's rect; the gap at a growing
  pane's edge is the ground's colour for a moment. Margin's window reads the panes' bounds at each placing in a follow,
  and the engine tells it each tick's tiles landed before the tick's freeze lets go, so the windows and their holes are
  revealed together. The tiles' settle read (`liveLandSettle`, 9 ms) is only at a drag's first two ticks now (nine drags
  that day: not one tile laid out again after it landed). Put back at every tick for an hour when a drag took the
  split apart (below), then taken off again: the build before any of this broke the same way.
- **The arrows are live in a drag**: read in the same frame as the sizes the drag draws, every pane read before any is
  drawn. The opened pane's back arrow is none in a drag (nothing is open then).

- **A Safari window found by neither its pages nor elimination is found by its place** (session/relearn.rs, the engine's
  `copyWindowByPlace`). After Safari loads a new build of the extension (an install), every window has a new id; on
  2026-12-20 17:40 one pane's window (its page open in another window of that Safari too; five windows listed, one of them not Margin's) matched neither way
  and stayed "Couldn't open". The engine answers only when exactly one listed window is at the hosted window's bounds
  (within a point) and no other hosted window is there; the id is taken only if it's free and no other role claimed
  it.

## Not done

- The switch back is held frozen for its ~220 ms rather than shown sooner; what the page spends it on (its space's
  slide, a theme drawn) isn't measured yet.
- **A divider's drag takes the split apart when its first bottom pane is cut to the left** (the real Mac 2026-12-20
  18:09:17, then every drag tried from 18:18 to 18:26, slow or fast, a row's or a column's, on this branch and on
  519d0b69, the build before this work): macOS moved all four windows out of Margin's Space at the drag's first tick or
  two, each into a full-screen Space of its own, their tiles gone from Margin's. Every one of those drags began with the
  bottom row's first pane narrower than Safari's 574 pt, its window hanging left under the sidebar (`layout::cut`, a
  pane at the page's start; its tile's gap after the base about -237 pt); the drags that held (18:03, 18:08) began with
  that window at the page area's left. Laid out at rest (a restore) the same tiles hold. Not fixed yet. Margin has no
  way back from it either: each window stays a member (`forgetDeparted` ends a membership only for a window on a
  Desktop), every placing's return is refused ("member intact false"), and each show brings those Spaces forward.
- A row's divider drag is still slow: each of the four tiles lands in turn (34-58 ms each, a tick every 52.7 ms over a
  29 s drag), Safari's full-screen toolbar strips shown and hidden throughout. A column's (two tiles moving) was
  followed every 17 ms without the settle. The fenced divider for a split's tiles is untried.
- **A split restored at Margin's start, with Safari started again too, can keep Safari's band** (52 pt above each
  stacked Safari pane) though "Safari's windows have no toolbar" was said seconds before its panes came in: its windows
  laid out with the band's gap (17:30 and 17:56 that day, "no toolbar" said 3.6-3.8 s after the window opened; right at
  16:28, 16:35, 16:40 and 17:38, said within 1.2 s). The page's pane pictures at 17:56:18 and 17:56:24 were still the
  band's, so the page hadn't laid the split out again on `hostBare`. The next show of the split puts every window where
  its pane is. Not found yet: why the page kept the band (one hello, no reload).
