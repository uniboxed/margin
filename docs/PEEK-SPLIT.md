# The preview card, Quick Tab and split view in Margin.app (design, 2026-11-21)

**Since 2026-12-23 every pane and card is an ordinary window on Margin's own Desktop (`docs/WINDOWED-HOSTING.md`).** Still
holds: the decisions, the words, the card (§2), Quick Tab (§3), how a split is laid out and its least sizes (§4). History:
the engine's part of §1 (tiles, members, parking), "Every pane draws active" (only the app in front does), and §4b and §4c
where they speak of tiles. How a pane smaller than its app is shown now (from its top left corner, the rest under the panes
beside and below it) is in `docs/WINDOWED-HOSTING.md`; §4c's floor holds only where the private calls that takes aren't there.

Margin.app showed one hosted window per Margin window. The preview card, Quick Tab and split view need several at once, each at a
rect of its own, in one page area. This is the plan they're built from. Track 2's UI pieces (feat/arc-suite, M2.5 and
M2.7) are kept where they fit; their missing native half is this.

## Tirth's decisions (2026-11-21)

| Topic | Decision |
|---|---|
| Preview motion | Quick and light: the backdrop dims and the card fades and scales in, about 150 ms, compositor only; closing reverses it. Reduce Motion: a fade. |
| Out of the link (2026-12-05) | "The same animation in peek as Arc has": a card a page's click opens grows out of the clicked link and closes back into it, on Arc's measured spring (docs/ARC-MOTION.md); the 150 ms fade and scale stays for the rest (Quick Tab, a card shown again, Expand). |
| Quick Tab | A quick card from ⌥⌘N over the current space, on the preview's machinery: an address or search first, then the page; Expand into the space, or close. No default-browser change. |
| Split view | 2–4 panes, any mix of Safari tabs and hosted Mac apps, side by side or stacked, resized live by their dividers. Each Safari pane is a Safari window of its own in the space's profile. |
| Mini player | Safari tabs now; hosted apps later (MediaRemote is closed to other apps since macOS 15.4). |
| Shift+click, auto-preview | On by default while this is a test branch. |

## Words

- **Visible hosts:** the hosted windows a Margin window shows now, each with its **rect** (in the page area) and its
  **role**: `main` (the item shown, as before), `pane` (a split's other panes) or `float` (the preview card, Quick Tab's too,
  above the rest).
- **Focused host:** the visible host with the keys: the card while it's open, else the pane last clicked, else main.
  Today's `shown` becomes this.
- Names (2026-11-21: never Arc's in the product): the card is the **preview card** (Arc's Peek), the card with an
  address field first **Quick Tab** (Arc's Little Arc). Themes see `vm.preview`, the `preview.*` and `quickTab.open`
  actions, the `<m-preview>` slot, the `preview` part and `<m-preview-page>`. "Peek" stays the sidebar's hover reveal
  (`m-peek` attribute, `window.sidebar === 'peek'`). Native code calls the card `card`; the wire names between the
  copy, the page and the app keep their first names (`peekOpen`, `peekAnswer`, `peek.*` performs, the `peek` push,
  `little-arc`), and so does this file's name.

## 1. Foundation: several visible hosts per Margin window

Behaviour with one visible host stays exactly as today (every existing test passes unchanged).

**Identity.** `HostTarget.safariWindow(profile)` gains a role: `.safariWindow(profile, SafariRole)` with
`main | card | pane(1...3)`. `HostID.raw` stays `safari:<profile>` for main (markers, routes and logs unchanged) and is
`safari:<profile>#card`, `#pane1`…`#pane3` for the others. Routes stay keyed by bundle id (a card that loops demotes
Safari as a whole: the same as today's rule for an app).

**Engine (HostEngine.swift).**
- `shown: HostID?` stays the focused host. New `visible: [HostID: Visible]` (`rect`, `role`, `z` back to front)
  holds every visible host, `shown` among them. With only main, `visible == [shown: page]`.
- `desired()`: every visible host Shown at its rect; the rest Parked as now.
- Each host's rect replaces `placement.page` wherever a tile, a member's reservation or a window-mode frame is
  computed or checked: `frame`/`fitted`/`tileRect(for:)`, `reapplyTiles`, `sizeTile`, `sendHostedRects`,
  `noteOffPage`, `tileStale`, window mode's frame. `HostLayout.fit` for a pane never puts overflow under the sidebar:
  a pane below its minimum isn't laid out (the UI clamps first, §4).
- `show(layout)` takes the whole wanted layout (main + panes + card, rects) as one change: hosts newly visible are
  brought in (opened or unparked) at their rect, hosts no longer visible are parked, the focused one fronted. Never
  "park the shown host first" for a card or a pane (`openNow`'s retire only applies to the role it replaces).
- Live resize (`dragging`/`follow`/`pumpLive`): every visible tile or window-mode host follows its rect per frame,
  one rect in flight per host; `LiveResizing` on Margin's Space as now. Rects come from the UI's measure each frame.
- `activateShown`/front: raises visible hosts back to front so their order is right, the focused one last (its app
  active, its window key). `keysBack` → `fieldClosed` → this (never raises main over the card).
- The stray rule, leftovers, strips, `lookFront`/`lookOnScreen`, `announceHosted`, `shownMinimumWidth`: per visible
  host. `is_strip` measured against the host's own rect, so a card's or pane's toolbar is its own.
- Order fallback (`FrontMechanism.order`): Margin is placed above the frontmost visible host; `frontRead` checks all.

**Session (HostedSession.swift).** `shown[w]` stays the focused item; new `layout[w]` (items + roles + rects).
`safariWindows` becomes `[SafariKey: Int]` (profile + role). `requestSafariWindow` takes the role; restored-window
sweeps and `closeWoken` spare every role's window (`made_`). `live()` marks the focused item `active` and the other
visible items `visible` (the sidebar highlights a split's panes as one capsule).

**Margin's window (MarginWindowController.swift, MarginWindow.swift, PassThrough.swift).**
- `holes: [CGRect]`: each visible host's frame ∩ its rect, once that host is in place (per-host `shown` signal). The
  ground view's even-odd path draws them all; the corners rounded only where they meet the page card's.
- The pointer's slot: a list of rects (each pane's hole), less the theme's hits; while a card is open, only the
  card's content rect (the dimmed page around it caught: a click there closes the card).
- `pressed(at)`: the press's host found by rect; a press in another pane focuses that pane (no raise of main).
  While several are visible, the pane click tap (PaneClickTap.swift, 2026-11-21) holds a left press in a pane without
  the keys until Accessibility has made its window key, so the press itself reaches the page (one click, not two);
  the monitor's own press then leaves it (`paneTapClaimed`) and the session records the focus without fronting
  anything (`HostEngine.focus(_:fronted:)`).
- `hostedFrame` pushes the focused host's frame (theme swap unchanged) plus `hostedFrames` for all.

**Browser copy (extension/background/hosted.ts).** `hostShow {windowId, itemId, url}` shows the item's tab in that
window: a tab Margin knows in another of Margin's windows is moved there (`tabs.move`, keeps the page; ~170 ms
measured) before it's made active. Tabs in a card window aren't the space's (not in the sidebar, not archived) until
Expand.

## 2. The preview card

- **Open:** Shift+click on a link, or a click on a link to another site from a pinned tab or favorite (auto-preview), in a
  window Margin draws (the copy knows: `appDrawn`). Anywhere else, and in a dormant copy, nothing is intercepted. The
  page asks the background, which asks the app; the click is cancelled only once the app accepts (`peekOpen` answered
  `ok`). Answer late or refused: the link opens as it would have (same tab, or a new one for `_blank`).
- **Window:** one card window per profile (`safari:<profile>#card`), made at the first preview, parked while closed, closed
  after 15 minutes unused (and with its profile's main window). Opening a parked one is a switch (~25–36 ms). The
  first open asks its copy for a normal window (`fullscreen: false`), placed in Margin's Space in window mode as it's
  made, a pane's window the same; never asked into full screen first only to be taken out again (~400 ms; macOS 27,
  decisions/2026-12-18-route27-panes.md; before 27 it took its new Space by the early path); the card shows its loader
  meanwhile.
- **Rect:** the theme's `preview` part has an `m-preview-page` element; the overlay measures it as it measures `<m-page>`
  and the app places the card window there. Margin's default part: centred, 8% side and 7% top/bottom margins,
  420×320 minimum, a 52 pt bar for the theme above the page (at least: the card window's Safari toolbar rests in those 52 pt) (back, forward, the address, copy, Expand, close).
  In Arcadia on the Mac there's no bar (2026-12-27, [decision](../decisions/2026-12-27-the-preview-card-without-a-bar.md)): the card
  is 10 pt from the page card's top and bottom and 81% as wide, over the page's toolbar too, its three buttons beside it. What's
  left of the window's title bar in the card is painted over in the page's own colour (`MarginWindowController.cardRoom`, `updateWindowAppGround`).
- **Look:** the overlay dims the page area (translucent, so main shows through, dimmed), the card's page area is
  clear and its window is in the hole. Open: dim to its level and the card from 0.96 scale and 0 opacity, 150 ms,
  transform and opacity only; the window revealed at the end (it's under the card's loader until it's in place).
  Close: the reverse, then the window parked. Reduce Motion: opacity only.
- **Out of the clicked link** (2026-12-05, Arc's Peek as measured: docs/ARC-MOTION.md): the page's click sends the
  link's box in its visible viewport (content/peek.ts `linkBox`, checked by the copy and again by margin-core); the core
  places it in the window that showed the page (main's page area, a pane's or the card's own rect; the viewport at its
  window's bottom, the part outside cut: card.rs `link_box`) and pushes it with the card (`peek.from`, the page area's
  points) and `growing`. The theme's card box (`m-preview-card`) is played from the link to its place (ui/card-motion.ts:
  spring 0.245 s / 0.87, one scale from the widths, the bottom cropped while the link is wider than the card, an opacity
  of 1 − (1 − p)³), the page area dimmed whole meanwhile (`preview.morphing`). The core shows the card's tab in its
  parked window at once (the page loads meanwhile) but puts the window in place only once the page says `peek.grown`
  (CARD_GROW_WAIT, 1.2 s, at most), so the window is never seen beside a card still on its way. The page says it once
  the card is within 0.2% of its place for good (about 200 ms in: its overshoot after that is the card a little bigger,
  still over the window); its cover fades out over the window (100 ms) once the motion is over and the window in place.
  Close (a person's: the app's `peek: null` says `into`): the page covered at once, the card held where it is (a running
  animation: WebKit plays the theme's own close on the compositor over a finished one's fill) until the app says the
  window is gone (`{ type: peek, gone: true }`, pushed once the layout without the card is done; 400 ms at most), then
  back into the link, gone at p = 0.1. Closed on its way out: back from where it got to, the window never placed. Not from
  a link (Quick Tab, a card shown again with its opener), hidden with its opener, Expand, Reduce Motion, or a theme with
  no `m-preview-card`: the 150 ms motion above.
- **On the real screen** (2026-12-05, Liquid Glass, a 160 × 24 pt link, warm card window, recorded at 60 fps): the card
  out of the link to its place in about 175 ms, its overshoot (8 px at 2x) settled by about 300 ms, as Arc's; the page
  shown whole in one frame 350-470 ms after the click's card began (the window placed under the card's cover, never
  beside it); the close held 4-5 frames over the window, the page never seen, then into the link in about 100 ms.
- **Inside:** links stay in the card. A new tab in the card window becomes the card's page. Esc in the page (not
  handled by it, not in a field) closes the card; ⌘W closes the card, never the main item; a click on the dimmed area
  closes it.
- **Expand (bar button, ⌘↩):** the tab moves into the space's main window and becomes the space's tab, shown; the card
  closes. **Close:** the card's tab closes; the window stays, parked.
- **Attached to its opener:** switching away hides the card (parked, kept); coming back to the opener shows it again.
  One card per profile: a new preview elsewhere replaces it.

## 3. Quick Tab

⌥⌘N: the card opens with Margin's address field instead of a page (the theme's `preview` part, `preview.isQuickTab`, no
window yet). A search or address chosen opens the card window at it (never Safari's own empty page: its address field
keeps Safari's toolbar down). Then it's the preview card: Expand puts it in the current space. Esc or a click outside closes it.

## 4. Split view

- **Model:** the library's `splits` (items, axis, ratios) as Track 2 made it. A split is shown when one of its items is
  picked; its other items are the panes, the picked one focused.
- **Hosts:** an app pane is that app's host (an app can be in a split once). Web panes of one profile: the first uses
  the profile's main window, the others `#pane1`…`#pane3`, each tab moved into its window by `hostShow`. Every split
  of a profile shares its pane windows. One in no split shown is parked, then given back (closed by its copy, its tabs
  with it): at once when no split of the library needs it any more (its split closed or broken up, its pages closed or
  moved: a split with k Safari pages of a profile needs its `#pane1`…`#pane(k-1)`), else after 15 minutes unused, so
  going back to a split soon finds its pages as they were (margin-core session/events.rs `sweep_pane_windows`).
- **Rects:** when the shown item is in a split, Margin's renderer puts `<m-pane>` boxes (one per pane, flex by the
  ratios) and `<m-divider>`s between them inside `<m-page>`; themes style the gap, the divider and the focused pane.
  The overlay measures each `m-pane` and sends the rects with the page's. Least size: Arc's, 220 pt each (its split
  view's `minimumPaneWidth`, its least height stacked too; read from Arc 1.174.0's binary, 2026-11-21), whatever the
  pane's window needs: a divider stops there (and snaps to an even split within 14 pt, Arc's, with the alignment
  haptic on a slow drag), a pane that can't have 220 isn't added, nor an axis toggled that wouldn't fit (a toast says
  so; Margin.app checks again before any window moves). A pane narrower than its window can be is shown cut (§4b).
  A pane just added that still finds no room leaves the split at once (a toast), the rest laid out again. One that was
  in the split already never does: shown where it hasn't 220 (a small window, a smaller display), its panes end at the page's
  edge, each with its part of what there is (`floorCss`), one with no room for its window as below, and it's whole again in a
  larger one ([decision](../decisions/2026-12-29-small-windows.md)). Just added means by the request that shows the split
  (`showSplit`): one shown by an item of it, as after an undo, was whole. A pane whose
  window didn't open (Safari slow at a launch, its app not starting) stays in the split (Tirth, 2026-11-29): its box
  says so, why, and the one thing that helps (Try Again, Quit Chrome…: `paneUnopened`, `<m-pane-unopened>`,
  `ui/page-card.ts`), the other panes keep their rects, and it's tried again whenever the split is shown. A new pane comes in beside the panes shown, which keep their rects until it's in
  place, then all are laid out at once.
- **Dividers** move the panes' windows live, as the sidebar's edge does
  ([decision](../decisions/2026-12-24-split-divider-live.md)). Let go, `split.resize` saves the ratios. Escape or cancelled
  pointer capture puts the sizes back. Double-click resets to equal sizes.
- **Focus:** the pane the pointer comes into has the keys and the sidebar's highlight, as has one clicked
  ([decision](../decisions/2026-12-27-focus-follows-the-pointer.md), `PaneHover.swift`). ⌘W closes the whole
  split ([decision](../decisions/2026-12-06-close-whole-split.md)); a pane's own × that pane. The first click in another pane goes through (the pane click tap,
  `PaneClickTap.swift`).
- **Every pane draws active** (`PanesActive.swift`, DECISIONS.md 2026-11-21): each visible pane whose app isn't the
  front one is kept active by the window server's records (its caret, selection, active toolbar, `document.hasFocus()`),
  one window per app (two panes of one app: only the one with its key window), while the keyboard and the menu bar stay
  the front app's, the pane last clicked. The theme's ring around the focused pane says where typing goes. Re-asserted
  at each change of the front app; let go 1 s after a pane's gone, at once when another app comes in front or its app
  quits, at Margin's quit, and after a crash by the next launch (the marker). A card open: the split's apps left as
  they are.
- **Leaving:** picking an item outside the split parks the other panes' windows; the split stays for next time.
- **Sidebar drag:** every pane follows live.

## 4b. A cut pane (Tirth, 2026-11-21: "allow them in there but show however much can fit", arrows to see the rest)

- **Its window** stays at its own minimum (its tile's, as read now: a tile narrower than its window's minimum makes
  macOS take the window out of its tile) along the short side, the rest of it past its pane; Margin's hole stays the
  pane. The frame is margin-core's `layout::cut`: along each axis its start (left, top) at the pane's start or its end
  at the pane's end; not asked, **away from the other panes**: a pane at the page area's end puts the rest past it, any
  other before it. So a pane at either edge lies under no other pane (its rest past the display's edge, or under
  Margin's window: the sidebar, the frame), and a pane between two lies under the one before it only (a chain).
- **Past the display's edge** (2026-11-22, Tirth: move it to the screen's edge properly rather than over the pane
  beside it): macOS keeps a full-screen window's tile past the display's edge and draws it clipped there: an 800 wide
  tile 388 past the right edge, 300 past the left, 400 past the bottom and 300 past the top, each held 1.5-2.5 s with
  Margin paused, no eject. AppKit takes a window out of its tile only when it can't take the tile's **size**
  (`-[_NSFullScreenContentController reshapeContentForTileFrame:contentFrame:fromFrame:]` and its delayed block, then
  `exitFullScreenMode:`), never for its position; it reads the tile from `SLSSpaceGetRect`. (The earlier "a tile past
  the edge is ejected in 0.6 s" was a tile narrower than its window's minimum.) Only a tile may: while a window enters
  (its own Space reserves its edges, never negative: `layout::plan`), as a member, or with tiles off, its frame is held
  within the display (`layout::within`).
- **Kept under the panes it lies under** (only those: `lyingUnder`: a pane between two, whose rest goes before it, or
  one held within the display), the focused one too (`frontVisible`, several in
  their chain's order, `tuckedOrder`): never raised over them; its keys given without a raise
  (`_SLPSSetFrontProcessWithOptions` with kCPSNoWindows, 0x400, and the make-key pair: yabai's). A press on it (any
  button, its drags and its release) goes to its window as the window server's records, built from the press's own
  record with its window and its point in it (`PaneRecords.delivered`), never routed: the window server's routing is
  what raises a clicked window (2026-11-22: a press, drags and a release delivered to a window behind another, each at
  its point, nothing raised or activated). Its app brought in front some other way (⌘-Tab): put back under them at
  once (`repairCutOrder`, on the activation). Its window raised with no activation (the app ordering it front itself,
  an Accessibility raise; with all panes active a kept app's activation raises nothing, so this is the only way left):
  no event says so, so the poll looks, from the on-screen list it shares, only while a cut pane lying under another is
  shown, and puts it back (at most 1.5 s later at rest). A loop's guard: 3 times in 5 s. A cut pane lying under none
  is as any pane: nothing kept, nothing polled.
- **Arrows: replaced 2026-11-28** by opening the pane to fit its app (docs/FLEX-SPLIT.md step 1); the page draws
  none, and the engine's slide was removed the same day (margin-core's `Slide`, `slide_for`, `slide_step`, the FFI's
  `margin_model_slide_for`/`_slide_step`/`margin_model_cut`, HostEngine's `slide`). What they were: (the page's `<m-pane-arrow m-mode="slide">`, on each hidden side, while the pointer is over that pane:
  Margin.app's `paneHover`, said as the pointer enters and leaves it): a **slide** to the other alignment along that
  axis, which shows that side whole (its tile's rect moved over 150 ms, eased, one rect a frame: ~0.2 ms each, the
  window a frame behind at most, with Safari). Coming in under a pane it will lie under: ordered behind it first, so it
  never shows over it on its way. Kept while its pane stays that rect (`slid`); a divider's drag or a new layout lays it
  out away from the other panes again. Never a slide that would put it over a cut pane whose own window lies over it
  (two panes over each other's: no order shows both): that arrow isn't offered.
- **Raising over another pane** (a pane over a cut one lying under it: `raiseOver`): with all panes active the app is
  kept active by records and takes an activation for done, never raising its window. So it's let go first, the front
  handed to the pane below without a raise if it's the front app already, then activated, and the window server's
  order waited for (`orderWait` at most) before the keys move on: handed back 10 ms later, its app never raised its
  window (2026-11-22, eight tries in a row). A press on Margin's own over the page area (a divider, a folded pane's card) is never
  a press on the pane under it, and the poll held off while a window was out to a private Space and back
  (`outAndBack`, removed 2026-12-18 with the route before macOS 27): read mid-way, it was a stray brought back alone,
  and the split was gone (2026-11-22).
- Tried and ruled out (2026-11-21/22): bringing a cut pane over its neighbours to show its side at the display's edge
  (a "reveal": Notes wouldn't come over Safari, and every order fix it needed; replaced by the slide past the edge); a
  window-mode (non-full-screen) window hanging off the display's edge (it draws over full-screen tiles, shows its title
  bar and stops short of the Dock); transforming or clipping a tile's own Space (stored, never drawn); a second
  full-screen Space shown beside Margin's (drawn only while it's the current Space, blanked by any click in the other).
- Not seen yet: a second display beside this one (a tile past the edge should stay clipped to its own display: tiles
  are drawn per display, `TileLimitedClipping` on every tile; check before saying so).

## 4c. A window-mode pane's floor (2026-12-06, Tirth: "split doesn't work in windowed mode properly")

A window-mode app (one that can't go full screen: VoiceOver Utility, Calculator, System Information) is centred in its
pane as it's centred in the page area. It isn't cut as a tile is (§4b) while its floor holds: a window-mode window lies
over full-screen tiles, never under them, so a rest before its pane draws over a tile beside it, and a rest past the
display's edge was ruled out above (when the floor can't hold, it's cut after all: below). The real screen, 2026-12-06: VoiceOver Utility's fixed 857×553 in a pane of 665, pinned to the
pane's left with its right cut off; the reconciler's `frameWindow` tried twice to fit it, and the split's drawing waited
out its 1.5 s for windows that couldn't be in place.

- **Its floor:** what its pane is never laid out below. A fixed-size window: its size now (an app that makes it bigger
  after its show raises it). A resizable one: its own minimum, learnt when it's asked for less and takes more
  (`learn_window_min`); none learnt: none (it takes any pane's size). margin-core's `layout::window_floor`; the
  engine's `floor(of:)`. A tile has none: its pane cuts it (§4b) and its minimum is the arrow's (FLEX-SPLIT.md step 1).
  What a resizable one learns is its minimum too (the engine's `learnWindowMinimum`: the core's `learn_min`, told to
  the page with the panes' minimums, kept as its app's).
- **Told** with the panes' minimums (the session's `refresh_pane_minimums`, ports `floor` and `set_pane_floors`,
  defaults none for a platform whose splits don't host window mode): the page's `paneMin` gives a floor as `[w,h,1]`,
  or `[w,h,floor w,floor h]` with an app's least size beside it (host-app.ts `paneMinOf`; a second display:
  decisions/2026-12-25-two-displays.md). Asked again whenever Margin's window is told the hosted window (`announceHosted`'s
  `sayMinimum`), and so when a visible window-mode window's bounds change (the poll's `lookAtShownBounds`).
- **Laid out:** split.ts's `treeMin` takes each pane's floor where it's more than the least, so the pane's CSS minimum,
  a divider's drag and keys, the sidebar's edge (`floor()`) and the room check of an add, a drop or a turn all keep it.
  As far as they fit the page area with the rest at their least (`floorsWithin`, since 2026-12-24): what's missing is taken
  off the last pane's floor, then the one before it, so the panes never go past the page card, and a window larger than its
  pane is cut at the page's end, over no other pane. (Before, one floor too many dropped them all, and a window lay over
  half of the next pane.)
- **Learnt from what an app does, not how soon** (the engine's `learnFloor`, `learnLater`, 2026-12-24): some answer a size at
  once and take it 40 to 160 ms later. A window that still has the size it was asked to leave says nothing of its least yet:
  it's looked at for 0.6 s more. A floor learnt with the split shown is told to the page at once (`app_minimums_changed`).
- **Cut when its floor doesn't hold** (macOS 27, 2026-12-18, decisions/2026-12-18-route27-panes.md: every pane but a
  group member's is window mode there): as a tile's (§4b), at its window's minimum (a resizable one's learnt from its
  placing and kept as its app's in `minimums.json`, as a tile's was; a fixed size's its size, never its app's), its
  rest away from the other panes and held within the display, so under the window-mode pane beside it, kept behind it
  (`lyingUnder`, `repairCutOrder`, the poll). It never lies under a tile (a group member's: it's drawn over tiles
  whatever the order): a rest that would be over one goes the other way (held within the display), else past the
  display's edge (margin-core's `pane_frame`).

## 5. Order of work

1. Foundation (§1), with tests proving one-host behaviour unchanged and two visible hosts held at their rects.
2. The preview card and Quick Tab (§2, §3), the extension's click safety first.
3. Split view (§4).
4. On the real screen with real Safari (Tirth's one-time permission, 2026-11-21): card open/close/expand, splits of
   2–4 with tabs and apps, divider drags, sidebar drags, switches in and out, ⌘W, Esc, keys after a sidebar click.
   Then the gate and the screen suite before he's asked to install.

## Tests

- Engine: the stand-in world (behaviour-world.swift) hosts two and three windows at once; desired keeps them; a park
  of one leaves the others; live resize moves all; a card never parks main; the stray rule leaves a card alone.
- Overlay (real WKWebView, tools/app-tests): several holes; slot only the card's content while a card is open; a
  press in the dim closes it; `m-pane` and `m-preview-page` measured and sent.
- Extension: click interception only after the app accepts; `hostShow` moves a tab between Margin's windows; card
  tabs out of the sidebar until Expand.
- Themes: all 5 draw the card bar, the dim, panes and dividers, in both engines.
