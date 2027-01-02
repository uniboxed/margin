# Flexible split view

**Built, all four steps (2026-11-28); kept as written.** Still holds: how a pane opens (step 1), dropping a row (as step 3 has
it: step 2's `between` and split of four are gone), the tree, the layouts and the keys. History: `panesFit` (it's `treeMin`),
the others folding as a pane opens (they only get narrower), and how a window is cut (`layout::cut`, `host/model/panes.rs`):
it lies from its pane's top left corner (`docs/WINDOWED-HOSTING.md`).

Asked for (2026-11-28), after the prototype: three changes to the split view (docs/PEEK-SPLIT.md §4, §4b), in
this order.

1. **A pane opens to fit its app, by its arrow** (changed 2026-11-28: never by itself; one exception since
   2026-12-26, a Chrome or Edge page for as long as an extension's panel is open in it: `paneOpens`). A pane narrower or
   lower than its app has an arrow on the edge it's cut at; pressed, the pane opens to its app's minimum and the
   others just get narrower. Pressed again, the split is back at its sizes. (First built as hover-to-open with the
   others folded into blurred cards; see "Before: hover and folded cards" below.)
2. **Drag from the sidebar into the page.** A row dropped on a pane's edge splits that pane on that side. Dropped in
   its middle, it replaces the pane. Dropped between two panes, it goes between them.
3. **A split tree.** Panes can be split in any direction (rows inside columns inside rows), with no limit of four.
4. **Extras**, once 1–3 are in: layout presets, keys to move between panes and move panes, and swapping panes.

Each step is its own branch off main, merged after the gate and an on-screen check.

## Where each part lives

The layout rules live where the split's layout already lives:

- **The page** decides pane sizes from the split's ratios. That code is `app/shared/ui/behaviors/split.ts`: one
  copy, shared by every platform and theme, next to `dragRatios` and `panesFit`.
- **margin-core** decides each window's frame from its pane's box (`layout::cut`, `host/model/panes.rs`).
- **The page core** decides the holes and where the pointer goes (`core/page`, `passthrough.rs`).

The Mac code is mechanism only. It places windows, cuts holes and draws the blur. The look is the theme's: `m-pane`
attributes and Margin's own elements, styled by CSS.

## Step 1: a pane opens to fit its app

### The rule (split.ts `expandSizes`, pure, unit-tested)

- The opened pane gets its app's minimum along each node's axis on its way from the root, capped at the room less
  each other kid's floor (`floorOf`: PANE_FLOOR's 220, a node's own panes and gaps, a Safari pane's band).
- The others share what's left by their sizes now. None goes below its floor: they just get narrower, nothing folds.
- In a window too small for every floor (a split made in a larger one) the others keep a strip each instead (`openFloors`, 64 pt), so
  the one opened is as good as alone and any other is one press of its own arrow away.
- A pane that already fits, or whose neighbours are at their floors already, has nothing to open: no arrow.
- The ratios are never saved. A divider dragged while a pane is open saves the sizes shown then and ends the open
  state.

### The arrow

- `<m-pane-open m-edge>` in the pane, Margin's own element: a theme styles it (themes/README.md) but can't write it.
- Its edge is where the app is cut, by `layout::cut`'s rule along the axis it opens on first: a pane at the page's end
  (no pane past it) is cut past it (`right`, `bottom`), any other before it (`left`, `top`). Its chevron points out.
- It takes the pointer (host-app.ts `hitRects`), so a press reaches Margin, not the app under it.
- Pressed: the pane opens and its pane is focused. Its arrow stays on that edge with `m-opened`, pointing back; pressed,
  the split is back at its sizes.
- Read again after each layout (a frame after `sync`, and when the page area resizes): the panes' sizes and the apps'
  minimums decide it.
- Nothing opens by itself: no hover, no press into the pane, no setting (`splitExpand` removed). Settings › Apps is
  offered only where it has the Dock setting.

### The motion

**In Margin.app since 2026-12-24 it opens in one step**, the windows placed behind the held screen: they can't follow frame by frame.
Its arrow is on the right or the bottom, where the window is cut now (`docs/WINDOWED-HOSTING.md`). What follows holds elsewhere.

The split moves from its sizes to the new ones over `EXPAND_TIME` (0.2 s, eased out), one frame each, through the
divider drag's own path: `split.resizing` on, the page measured each frame, the windows following live, then off.
The opened pane's window was cut at its minimum and now gets its box; the others' windows are cut at their minimums
where they're narrower (`layout::cut`, `tucked_order`), with their own arrows.

### Before: hover and folded cards (built 2026-11-28, replaced the same day)

The pane under the pointer opened after 0.3 s (or at a press, or on click by a setting), and the others folded into
64 pt cards over their app's window blurred by Margin.app. It opened by itself, felt unsteady, and the blur was
unwanted. Its native side (one behind-window blur per folded rect: margin-core's `PagePane::folded` and `Page::blurs`,
`margin_page_blurs`, Margin.app's `WindowBlurView`) was removed the same evening (fix/dead-fullscreen-spaces).

### Tests

- **split.ts (unit):** `expandSizes` (two, three and four panes, a floor each, past the room, already fits).
- **Theme tests (both engines, every built-in theme):** the arrow on the cut edge (right at the page's end, left
  otherwise, top in a column), readable, taking the pointer; nothing opens as the pointer rests; pressed, open to the
  app's minimum, the other narrower, nothing folded, the move through the drag's path; pressed back; capped at the
  other's floor; no arrow where every app fits.
- **Settings:** no opening setting; no Apps category without the Dock setting.
- **Screen suite (`cut-panes`):** a real click on the arrow opens the pane; held steady; a click back.

## Step 2: drag from the sidebar into the page

Built 2026-11-28 on feat/split-drop.

### Where a row goes (split.ts `dropPlace`, pure, unit-tested)

`dropPlace(boxes, axis, x, y, canAdd)` takes the boxes shown and the pointer:

- **The page shown alone** (`axis` null, its one box): the nearest of its four edges. The dropped item goes on that
  side of the item shown, as a new split: left or right side by side, top or bottom stacked. The mark is the half
  of the page it would take (`side`).
- **A split's panes** (in order, along its axis): each pane's ends (`DROP_EDGE`, a quarter each) and the gap between
  two panes put it between them (`between`, its place among the panes; the mark a `DROP_BAR` line on that edge). A
  pane's middle puts it in that pane's place (`replace`; the mark that pane's box).
- **A split of four** (`canAdd` false): a pane's whole box is its `replace`, and the gaps take nothing.
- Only the split's own axis has edges here. A pane split across the axis waits for step 3's tree.

### What a drop runs

- **Which rows:** a tab's, a pin's or a favorite's, open or not: the rows Add to Split View is on. A pin leaves the
  pinned area with its page (a split's pages are tabs; Undo pins it again); a favorite stays one. Only in Margin's own
  window with a window hosted in the page area. Never one of Margin's own pages, the item shown, or a pane of the
  split shown.
- **The behavior:** the sidebar's drag (drag.ts) asks the split behavior over the page when no sidebar zone is under
  the pointer (`dropAt`). The behavior draws the mark, `<m-drop-zone m-kind>`: Margin's own element on the theme's
  root, styled by the theme's CSS. A drop runs `split.drop`, for a pin `split.dropPin`, for a favorite `split.dropFavorite` (behavior-only). It is refused with a toast when the
  panes wouldn't fit at their least sizes (`refusesDrop`, the same room check as an add).
- **The library:** `split.drop` asks the library's `addToSplit` with three more fields, in both copies (library.ts
  over model.ts, and margin-core's port; the shared vectors re-recorded):
  - `at`: the place among the panes.
  - `replace`: the pane's item it takes the place of. That pane's ratio is kept, and that item leaves the split but
    stays an item. The count stays the same, so a split of four takes it.
  - `axis`: a new split's axis. `at` 0 puts the dropped one first.
- **The room check is unchanged.** Folded panes are not counted at `PANE_FOLD`, as planned. With more panes than fit
  at rest, a middle pane's window would cross its neighbours (only the end panes' windows can pass the page's edge),
  so that question goes with step 3.

### The pointer over the holes

A drag that starts on Margin's sidebar stays Margin's while the button is held:
- Margin.app's pass-through changes nothing while a button is held.
- The press tap delivers a press on Margin's panel, its drags and its release to the panel.

So the page sees the drag over the hosted windows' holes. No native code changes. Two things the real screen showed:

- **A press switches** (behaviors/press.ts): pressing a row shows its tab at once, so the page under the drag
  was the dragged tab itself, with nothing to drop beside. The first time the drag reaches the page, the press's
  switch is undone (`switchBack`): the tab or split shown before the press comes back, and the row drops beside or
  into it. A click, and a drag within the sidebar, are as before.
- **WebKit's `buttons`** reads none on the press tap's moves: it asks the window server, which the tap took the press
  from. So in Margin's own window the sidebar's drag ends at the release, not at a move with no button. Margin's own
  window always gets a press's release (from the tap, else from AppKit). Elsewhere the check stays.

### Tests

- **split.ts (unit):** `dropPlace`: a page's four edges and outside it, a pane's ends and middle, the gap, a full
  split, stacked.
- **Library (unit, both copies):** a new split's order and axis; between two panes with equal ratios; places that
  aren't places; a replace keeping the ratio; a replace in a split of four; a pane taken from another split.
- **Theme tests (both engines, every built-in theme):** the marks drawn where they go, and the requests each drop
  sends. None outside Margin's own window.
- **Screen suite (`split-drop`):** real drags from the sidebar: on the page shown alone (a new split), on a pane (in
  its place), on the gap between two (between them). 9 of 9 on the real screen, 2026-11-28.

## Step 3: a split tree

Built 2026-11-28 on feat/split-tree.

### The data (extension/shared/split-tree.ts: one copy for the state, the library and the page)

- **Flat splits are stored as before:** `axis`, `panes`, a ratio each. There's no migration, and every flat change
  runs its old path. Ratios normalized twice at 4 decimals aren't the same (0.3333 ×3 becomes 0.3334), so a flat split
  never goes through the tree's rules.
- **A nested split also stores `tree`:** `{ axis, kids, ratios }`, a kid being an item or a node. Its `panes` are its
  leaves in order, `axis` is its root's, and `ratios` is each pane's share of the whole area (a flat split's ratios are
  that too). So whatever reads `panes` and `ratios` reads them as before: the sidebar capsule, `splitForItem`, the
  hosting.
- **The canonical form:** a node has two kids or more; a kid that's a node runs across its parent; every node's ratios
  are normalized. A stored tree is read only when it's one for the stored panes (`storedTree`), copied with its axes,
  kids and ratios only. Otherwise the split reads flat.
- **The limit is 16 panes** (`MAX_SPLIT_PANES`; the native side's `MAX_PANES`). The page area is the real limit: the
  room check (`treeMin`) needs every pane at 220 both ways, with the gaps and Safari's bands.

### The library (both copies; the shared vectors re-recorded, the generator storing nested and broken trees)

- **`addToSplit`** gains `beside` (a pane's item) and `side` (left, right, top, bottom). The two share that pane's
  room, half each: in its node when the node runs that way, else that pane becomes a node across it. `at` and
  `replace` stay. An add with neither goes last among the root's kids, those made equal.
- **`resizeSplit` and `toggleSplitAxis`** take a `path`, the node's kid indexes from the root. Turning a node turns
  everything in it; a node turned to its parent's way merges into it.
- **The tree is kept canonical** through remove, settle, swap (places traded, sizes kept) and replace.

### The page (ui/behaviors/split.ts)

- **Groups:** each node below the root is an `<m-split-group m-split m-path>`. Every pane and divider sits in its
  node's group, dividers marked `m-axis`.
- **Per node:** layout, divider drag and keys (`split.resize` with its `path`), double-click, least sizes (`treeMin`),
  and bands (a column's divider above a kid with a Safari pane at its top).
- **Opening a pane** works along each node on its way from the root, the others folding (step 1's rule per node).
- **The corner masks** come from where the pane sits (`paneEdges`, `maskClip`): a half, an L of three corners, or all
  four. They're set as `--m-pane-clip` (render.ts `m-pane::before`). A flat split's are the same strings as before
  (tests/theme/pane-mask-seam).
- **Dropping a row:** any pane's four edges (DROP_EDGE each) put the row beside it on that side, marked by the half it
  would take (`m-drop-zone[m-kind="beside"]`). A gap puts it beside the nearest pane. `split.drop` is `{ tab, split,
  nextTo, pane, side }`.
- **The built-in themes'** column dividers are styled by `m-divider[m-axis="column"]`. A theme's `m-page[m-split] >
  m-divider` still matches a flat split's dividers.
- **The native side** reads up to 16 panes (the page report, the FFI's fixed arrays, Margin.app's lists). It has no
  new layout code: it places each pane's window at its box, as before.

### Asked, then decided

A split keeps only as many panes as fit at their least sizes. Holding more, with the rest folded, would put a middle
pane's window over its neighbours'. This is the conservative choice, and changing it
later is a room-check change.

### Tests

- **Unit (tests/split-tree.test.ts):** the tree rules, the library's nested changes in sequence, settle, the limit.
  Its calls are recorded into the vectors.
- **split-view.test.ts:** `dropPlace` for any side, `treeMin`, the bands, the edges and masks.
- **margin-core:** split_tree_tests.rs, and every vector answered as library.ts answers it.
- **Theme tests (both engines, every built-in theme):**
  - tests/theme/split-tree.test.ts: a pane beside a column of two; each box and the report; the cursors; the masks;
    the column's divider saving its path; a pane opened along the column, its neighbour folded.
  - split-drop: below a pane, beside the nearer one at a gap.
- **Screen suite (`split-drop`, four copies):** Chameleon 4's row dropped near Chameleon 2's bottom edge, the two
  stacked in its place, each window at its pane's box in Margin's Space. 11 of 11 on the real screen.

## Step 4: layouts, keys and moves

Built 2026-11-28 on feat/split-moves.

### Layouts

- **The layouts** are a rule in extension/shared/split-tree.ts, `presetTree(panes, preset, main)`:
  - `columns`: side by side.
  - `rows`: stacked.
  - `grid`: rows of ⌈√n⌉ columns, the last row what's left.
  - `main`: a main pane at 0.6 beside the rest stacked; the pane named, else the first.
- **The library's `arrangeSplit`** (`splitId`, `preset`, `main`) applies it to the split's panes, in both copies and the
  extension's handlers, then shows the split again. The vectors were re-recorded.
- **The split's menu** (a pane's row) offers them from three panes: Arrange in Columns, in Rows, in a Grid, and Make
  This the Main Pane, the one it's in marked (since 2026-12-28), each with its own icon. `split.arrange` is behavior-only.

### Keys (Margin.app's hot keys, margin-core's commands)

- **The commands:** `focus-pane-left|right|up|down` (default ⌃⌥ + arrow) shows the pane beside the focused one.
  `move-pane-*` (⌃⌥⇧ + arrow) moves the focused pane there; it trades places with that pane through `swapSplit` (a flat
  split's ratios move with their panes; a tree's places keep their sizes).
- **Where they run:** over any hosted app (not browser-only), once a press (no repeat). The Mac's only, for now, like
  Margin's other later keys.
- **The neighbour:** the pane beside is the page's rule, `paneToward`. Of the panes past the focused one's edge that
  way and overlapping its span, it's the nearest, then the one overlapping most, then the first.
- **Settings:** each set is one field (`paneFocus`, `paneMove` in shared/app-keys.ts), as the numbered keys are. The
  combination is taken with an arrow and stands for all four; its four combinations count when a key is checked for
  being taken.

### Not done

Dragging a pane within the split: a split's panes are one row in the sidebar, so there's no pane row to drag, and a
pane of the split shown takes no drop. Moving a pane is its key or its menu's layouts.

### Tests

- **Unit:**
  - `presetTree` and `arrangeSplit` in sequence (tests/split-tree.test.ts, recorded into the vectors).
  - `paneToward`, the menu's layouts, and the two actions' checks and requests (split-view.test.ts).
  - The keys' Settings fields and bindings (settings-form.test.ts).
  - The core's 39 commands and their defaults.
- **Theme tests (both engines, every built-in theme, tests/theme/split-moves.test.ts):** in a pane beside a column of
  two, the pane beside toward each side, none past the edges, and a move sending `swapSplit`.
- **Screen suite (`split-drop`):** real ⌃⌥↑, ⌃⌥← and ⌃⌥⇧→ posted to Margin.app's hot keys. The focus follows
  Margin's layout, and Chameleon 1 and 2 trade places, each window at its box. 14 of 14 on the real screen.
