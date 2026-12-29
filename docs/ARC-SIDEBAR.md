# Arc's sidebar in Arcadia (M2.10, study and plan, 2026-11-25)

Branch `feat/arc-sidebar`, from `refactor/hosted-only` at `2ffe0327`. Commit scope: `m2.10`, the next of Track 2's Arc
features (M2.1–M2.9).

**Update (2026-12-11)** — Arcadia now includes New Easel under + and Easels between Downloads and Spaces.
The space-title chevron folds the pins and Change Icon works on folders, including nested ones (since 2026-12-28 on spaces
too, in Margin's icon picker).
See [the workspace decision](../decisions/2026-12-11-arcadia-workspace.md) for the changes since the study below.

What Tirth asked for (2026-11-25):

- Arcadia's sidebar should be Arc's exactly: its layout, its sizes, its transitions and animations.
- Arc's details too:
  - a space whose icon was removed shows as a dot in the space switcher;
  - when the spaces' icons don't fit, the switcher shows only the active space's icon and the rest as dots;
  - the switcher's tooltips.
- The page's depth: Arc's shadow around the page card, and its border, whatever it is.
- Controls for features Margin doesn't have yet (Boost, Easel, Downloads, the media player, Little Arc) are drawn
  anyway, inert (Tirth's choice; all of them work or are gone since 2026-12-28, decisions/2026-12-28-no-dead-buttons-over-the-page.md).
- Arcadia is the theme that changes (Tirth's choice); no new theme.

Part A is the study; Part B is the plan. Built on the branch (2026-11-25): steps 1–7 (each's entry in DECISIONS.md,
"M2.10 step …"); left: the second measuring session (step 8), the tooltip's profile chip, and two of Tirth's calls
(below, "Open").

---

# Part A: the study

## Sources and method

- **Arc 1.174.2 (build 91442), installed and running on Tirth's Mac** (a MacBook Air: a 60 Hz Retina screen, 2 px per
  point). Tirth allowed driving it for the measurements. Everything below was read from the running app; nothing of
  Arc's (its images, icons, Lottie files, code) goes into Margin, as for M2.9.
- **Geometry**: the accessibility tree of Arc's window (every element's frame, in points, with Arc's own identifiers
  such as `SidebarDockItem-<space>`, `sidebarSpaceName`, `sidebarPlusButton`), read with the AX API. Exact to the
  half point.
- **Colours and shadows**: screenshots of the window at 2×, averaged over hundreds of rows or columns, because Arc's
  window carries a grain texture. A white page was used where an edge had to be read against white.
- **Motion**: the screen recorded losslessly at 60 frames a second while the app was driven (key presses, clicks,
  pointer moves), then read frame by frame: an edge's position, a text's position, a region's colour. Curves were
  fitted to the samples.
- **Binary**: `Arc.app/Contents/MacOS/Arc` keeps its Swift type names (`SidebarDock.SidebarDockView`,
  `SidebarDockCollectionViewLayout`, `SidebarDockCollectionViewItem`, `SidebarPlusButtonGradientBackgroundView`,
  `SidebarSpaceViewController`). Hopper's analysis of the 80 MB arm64 slice was started but not finished (its demo's
  licence dialog and session limit): no constant below comes from disassembly, all from measurement.
- Measured with the sidebar at Tirth's width, 259 pt, and with his settings: tab rows with Arc's top toolbar shown
  (View › Hide Toolbar puts the address in the sidebar, Arc's default; both were measured).

## The window and the page card

- The page card sits **10 pt** inside the window's top, right and bottom edges, and starts at the sidebar's edge
  (x = the sidebar's width). With the toolbar shown, the toolbar is inside the card.
- **No border.** On a white page the card's edge pixel is pure white and the shade outside it falls off smoothly: no
  hairline, inside or out. (Arcadia today draws a 0.5 px hairline, `0 0 0 0.5px rgba(0,0,0,.14)`.)
- **The shadow**: one shadow fits the measured falloff on all four sides to within 0.002 (RMS of the darkening):
  black at 25%, 1 pt down, a Gaussian of σ = 3 pt (`0 1px 6px` in CSS terms). At the card's edge the background is
  11% darker at the sides, 9% at the top, 15% at the bottom. WebKit draws a CSS blur a little tighter than a Gaussian:
  rendered at 2×, `box-shadow: 0 1px 7px rgba(0, 0, 0, 0.25)` matches Arc's falloff within 0.5% at every pixel (RMS
  0.005, the measurement's own noise; 6 px gives 0.009).
- **The corner**: 6 pt. The half-coverage contour of the bottom-left corner on a white page, row by row, fits a plain
  circle of radius 12 px (6 pt) within 0.2 px except its last two rows (Arc's continuous corner eases in a hair
  longer): `border-radius: 6px`.
- **The sidebar is translucent**: the window's colour is the desktop behind it, blurred, under the space's colour and a
  grain image (the AX tree has an image named `grain` over the window). Margin draws the space's own colour and
  texture (M2.9), so the sidebar's colour is Margin's, not measured here.
- **Followed in Arcadia** since 2026-12-18 (`decisions/2026-12-18-arcadia-as-arc.md`): the page card 10 pt in with its
  6 pt corner (its top 8 pt down, level with the top row's buttons, Tirth's choice), and the sidebar out over the page Arc's 5 pt / 12 pt panel below. (From 2026-11-25 until then, Tirth's
  choice: the card 8 pt in, the panel in the card's frame with its corners.) Since 2026-12-29 that panel is there with no frame
  only; on a framed page it lies on the card (`decisions/2026-12-29-the-panel-on-the-page-card.md`).
- **The sidebar out over the page (the peek)**: a floating panel 5 pt from the window's left, top and bottom, the
  sidebar's width; its corner about 12 pt (its inner contour fits a 23–24 px circle); a 1 pt rim just inside its edge,
  white at 30% (luma 188 over 160); a soft shadow over the page, black at about 16.5%, σ ≈ 4 pt (read on its right
  side, over a white page).
  When it comes out and when it goes is Margin's own rule, one for every theme: at the edge at once, and away 150 ms after the pointer is
  off it (a moment longer just beside it or just over the window's edge), looked at also with no move (`../decisions/2026-12-29-peek-goes-with-the-pointer.md`).
- **The window out of focus** pales the sidebar (to about `#ECEBE5` over a light desktop) and greys the traffic lights.

## The sidebar, top to bottom (259 pt wide)

### The top bar (Arc's default: no toolbar)

| What | Frame (x, y, w × h) |
|---|---|
| traffic lights | 12, 16 / 35, 16 / 58, 16, each 16 × 16 |
| Hide sidebar | 77, 7.5, 32 × 32 |
| Back, Forward, Reload | 153, 187, 221 (y 7.5), each 32 × 32 |
| the address | text at 20, 55, 227 × 18, in a pill from x 8 to 251, about 36 tall, radius 10 |

- On hover the pill shows three 20 pt icons at its right: a pinned extension, **Copy URL** (a link), and **site
  controls** (sliders). Margin has Copy URL; site controls is one of the inert ones.
- Back and Forward are dimmed when there's nowhere to go.

### The space's title row

- With the toolbar shown it's at y 49 (95 without): the icon 26 × 26 at x 13, the name at x 41 (18 tall), the More
  button at the right (x 244).
- The name is drawn in a muted colour (secondary text), semibold, about 32 pt for "Work".
- **Hover**: a pill the width of the list (x 8 to 251) in the hover colour; the icon turns into a chevron (collapse
  the pinned tabs) and `•••` (the space's menu) shows at the right.

### Rows

- A row is **40 pt tall, 41 pt apart** (a 1 pt gap). A folder's rows are indented 16 pt (button from x 16), loose
  rows from x 0.
- Inside a row: the favicon 18 × 18 at row x + 17 (33 in a folder), the title at row x + 43 (59 or 61), 19 pt tall;
  a second line (the subtitle, e.g. "Back to Pinned URL", `localhost:4028`) 16 pt tall under it.
- **Font**: the system font at **13.5 px, weight ≈ 450** (fitted in WebKit against seven measured words: RMS 0.6 pt).
  Folders' names are bold (semibold).
- **Hover**: a fill **36 pt tall**, 2 pt inside the row's top and bottom, from 8 pt inside the row's left (24 in a
  folder) to 8.5 pt inside the sidebar's right; corner radius **≈ 11 px**; **black at 5%** (every channel × 0.949).
  It appears and goes **at once** (one frame: no fade either way). A **×** (close) shows at the right on hover.
- **A name being renamed** (a tab, a folder, a pin, the space's; from a published picture): the name where it was, in
  its own letters, with no field or line; only the text is marked, 17 pt high, in the folders' outline colour at a
  third over the row. The row's × is gone meanwhile. `tests/theme/rename.test.ts`.
- **Selected**: the same 36 pt shape, a near-white card (≈ `#EEEBE9` over a beige sidebar, `#F1F1F0` over a light
  one; no grain: it's opaque, mixed from the background, not white at an alpha), a brighter rim along its top edge
  (about 4 levels over 3 px) and a short, crisp shadow under it (16% at the first pixel, gone in 3 px: ≈
  `0 1px 1.5px rgba(0,0,0,.16)`).
- **A pinned tab that left its URL** shows a `/` after its favicon and "Back to Pinned URL" under its title.
- **Folders**: a folder icon (an open or closed folder) in the favicon's place and a bold name.
- **The Today divider**: a hairline, and **"↓ Clear"** at its right whenever the pointer is anywhere in the sidebar
  (not only on the divider).
- **New Tab**: a row with `+` (18 pt at x 17) and "New Tab" in the muted colour.

### The bottom bar

| What | Frame |
|---|---|
| the hairline above it | across the sidebar, where the list scrolls under |
| Home (Arc's library; Margin's archive) | 8, (bar), 32 × 32 |
| the spaces | from x 41 to the `+`'s left; 34 tall |
| `+` | sidebar width − 40, 32 × 32 |

- Home's hover shows a rounded-square fill and Arc's latest download (a file's icon, name and age) above it. Margin shows
  a download as a card over the bottom bar instead, from its start to its end (decisions/2026-12-28-downloads-seen.md).
- `+`'s hover: the same rounded-square fill.

## The space switcher (Arc's "dock")

Measured by dragging the sidebar from 500 to 260 pt with 10 spaces, reading every item's frame at each width.

- **Items overlap by 2 pt.** Each is a slot; the slots fill the room between Home and `+` (x 41 to width − 39):
  `slot = min(36, (room − 2) / n + 2)`, centred when they're at 36.
- **Icons or dots**: while every slot would be **at least 24 pt** (`n × 22 + 2 ≤ room`), every space shows its icon.
  Below that, **only the active space shows its icon** (its slot kept at 24 pt) and every other space is a **dot**,
  the rest of the room shared between them (`(room − 24) / (n − 1) + 2` each; 19 pt with 10 spaces at 259). With 10
  spaces the change happens between a 302 pt sidebar (icons) and 300 (dots).
- **A space without an icon is a dot**, in either mode (Tirth's report; Arc's "Change Icon…" can remove it).
- **Icons**: the active space's in full colour; the others desaturated and faded (grey). Hovering an inactive icon
  shows a rounded-square fill behind it and its own colour.
- **Dots**: small round dots in the sidebar's foreground colour, faded.
- **Hovering a dot** (dots mode): that space's icon grows out of the dot in its place while the active space's icon
  shrinks to a dot: **≈ 230 ms, eased in and out**. Leaving the dock brings it back.
- **The tooltip** (dots mode; none appeared over an icon within 1.2 s): **≈ 470 ms** after the pointer arrives, all at
  once (no fade), above the dock: a dark pill (`≈ #2B2410` on the beige space: the space's colour, very dark) holding
  the space's **name** (white, semibold), a **chip** with the space's profile (its icon and name, on a light
  tinted pill) and the **shortcut** as two key caps (`⌃` `2`).

## Motion

| What | Measured | As CSS |
|---|---|---|
| a row's hover | at once, on and off | `transition: none` |
| the dock's hover swap | ≈ 230 ms, ease in and out | `230ms cubic-bezier(.42, 0, .58, 1)` (to verify side by side) |
| the tooltip | 470 ms delay, no fade | `transition: visibility 0s 470ms` |
| switching spaces (a key, a dock click) | the pages side by side one sidebar width apart, sliding; a spring with a fast start: response 130 ms, damping 1.35, initial velocity 72 widths/s (RMS 2.5 pt over 15 frames) | the `cubic-bezier()` nearest to that spring, ≈ 200 ms (0.3% off on average, 2.4% at most; the system plays it, a `linear()` the page does and it stands still while the page is busy) |
| hiding the sidebar | the page's left edge 259 → 10 pt in ≈ 70 ms | Margin.app's (native) |
| showing it | ≈ 70 ms, a steep ease-out (61%, 83%, 95%, 99.6% of the way at each frame) | Margin.app's |
| the peek (pointer at the window's left edge, sidebar hidden) | a spring with a slight overshoot: response ≈ 205 ms, damping ≈ 0.79 (from 10 to 274 pt, back to 270) | the nearest `cubic-bezier()` to that spring (the system plays it; a `linear()` the page does) |

The pages of a space switch: the outgoing one moves out as the incoming one comes in, both at the same speed; the space's
colour changes with it (M2.9 draws that).

## The ends of the spaces (measured 2026-11-25, `feat/arc-sidebar-ends`)

Read from Tirth's two recordings (Arc at 1×: 1 px = 1 pt; the first at 75 fps, the second at about 25) and Arc's own
accessibility tree (its Library and its Create a Space opened through its own buttons, then closed: nothing made).

**Past the first space, the Library** (Arc's `Home` button opens the same one, on its switch spring: 6%, 71% by the
second frame, done in ≈ 200 ms):
- **It follows the fingers**, a page of its own: the sidebar widens 259 → 417 pt as the fingers go (the page beside it
  moving with it), the Library slides in from the left at the same progress (its list exactly at
  `−(1 − p) × 417`), opaque, on the space's own colour. The space under it fades over the first 55% of the way
  (`1 − p / 0.55`), shrinks about its middle (`1 − 0.1 p`) and drifts right (`27 p` pt). Let go, it settles on the
  swipe's spring (back: ≈ 12 frames at 75 fps).
- **Its layout**: 417 pt wide. A rail of six 97 × 80 pt buttons 100 pt apart, 8 pt from the left, centred down the
  window (Media, Downloads, Easels, Spaces, Boosts, Archived Tabs; the icon's middle 31 pt into each, its label's 56,
  11 pt semibold; the one shown on a lighter pill; the icons a dark shade of the space's colour). At the bottom, 32 pt
  buttons at x 8 and 73: back, and Arc's gift. The section beside it from x 112 (305 wide): a 36 pt search pill 10 pt
  down (its glass 15 pt in, the text 44 pt in, "Search Downloads…"), Filter (73 pt) beside it for Downloads and
  Archived Tabs; then the list: a day's heading (28 pt: "Today", "Yesterday", "1 day ago" (two calendar days back,
  under 48 hours), "2 days ago"…, "1 week ago") and its rows (56 pt: the icon 18–22 pt in, the title at 52 pt in,
  14 pt, the address under it at 12 pt, no scheme or www). Easels empty: its icon, "Out of ideas!", a line. Spaces is
  a whole-window manager (a card per space).
- **In Margin** (Tirth's choices, 2026-11-25): Archived Tabs is Margin's archive; Media, Downloads, Easels, Spaces and
  Boosts are drawn with words saying they aren't in Margin yet; the box button opens it as Arc's does. 417 pt (never
  narrower than the sidebar); where the page area may pass the window's edge (`m-page-slides`: margin-core's
  `page_slides`, Margin's own page or a hosted window in a tile) the page slides right as Arc's does, its width kept, the rest past the
  window's edge (Tirth, 2026-11-26: "shifts on the right, not resize"): a hosted window is then only moved, followed
  live (its tile moved: nothing laid out again), never resized at every frame (each width placed Safari again, out of
  full screen and back). The browsers' overlay (a real page under it) makes room instead. Margin's window a tile beside
  the app (its width can't change): the sidebar's width, the rail's icons only, the page where it is (and the space
  doesn't drift over it).

**Past the last space, the pull and Create a Space**:
- **The pull**: the rubber band as before (the space up to ≈ 40 pt past its end). A light along the sidebar's right
  edge (an ellipse ≈ 83 pt wide and the window's height, white at ≈ 19% at the edge's middle) slides in from the edge
  over the first 16 pt (5.2 × the distance drawn) and stays as it is; a 30 pt "+" at the window's middle comes out of
  the edge to 28 pt in (1.65 × the distance): blue (`#2124ff`) with a white "+", a white ring filling round it as it
  nears the threshold; at ≈ 24 pt drawn it turns white with a blue "+" (the blue shrinking to nothing, the "+"
  forming: ≈ 110 ms). Let go there: Create a Space at once, in place, and the "+" and the light slide out of the edge
  in about three frames. Short of it: back, the "+" going the same way.
- **Create a Space** (259 pt): three tilted cards (🌴 💻 📚) 82–124 pt down, "Create a Space" (17 pt bold) at 140, two
  lines of 13 pt ("Separate your tabs for life, work, projects, and more.") at 171, then 36 pt fields 14 pt in from
  the sidebar's sides: the name (a dashed 18 pt icon box at 22, "Space name…" at 48) at 237, Profile (its chip, an ⓘ)
  at 279, Choose a Theme at 323; Create Space (36 pt, Arc's blue, faint until there's a name) at 1308 and Cancel at
  1358. The dock shows it as the space in front. Its ground is the new space's colour (Arc picks one). A swipe toward
  the previous space takes it away (the space coming back, the "+" flashing out of the edge).
- **In Margin**: nothing is made until Create Space (the host's `createSpace` with the name, icon, colour and profile:
  Margin.app's core takes the profile; no icon typed, none: the dot shown meanwhile); Cancel and Escape make nothing.
  Every New Space opens it. In Choose a Theme's place are the eight colours, the page drawn in the one pressed
  (decisions/2026-12-28-spaces-icons-and-colors.md: "theme" is the theme store's word in Margin).

## The Library's sections, as Arc draws them (2026-11-25, `feat/arc-library-ui`)

Tirth: the same icons, spaces and UI as Arc's, even where the feature isn't built.
- **Its icons**: Arc's are two-colour (a primary, the space's colour darkened, for the outline; a secondary for the
  inside), drawn as animations in its app (ARC_HomeButton.bundle's `screenshots`, `downloads`, `easels`, `spaces`,
  `boosts`, `archive`), rendered here only to look at. Margin's are drawn anew to their shapes (two photos with a sun and
  a hill, a circled arrow, a card with a filled bar and a squiggle, two cards, a tilted card with a brush and sparkles, a
  lidded box), not taken from Arc's files: unselected the outline alone, the one shown darker with its inside white, on
  a darker pill (black at about 7%), its label black (the others' grey, 11 pt bold).
- **Their words** (read from Arc's app): Archived Tabs "Nothing here yet!" / "Hover your mouse over a tab and press the
  ✕ to archive it." (its search: "No results found for “…”"); Downloads "Come back after you've found some cool stuff
  to save." (its heading not in Arc's binary as text: "Nothing here yet!", Arc's other one); Media "Save media to your
  Documents, Desktop, and Download Folders to see them here, alongside your Captures" (Arc's ends "in Arc"); Easels
  "Out of ideas!" / "Click the + sign in the Sidebar to create a new Easel."; Boosts "Nothing Boosted Yet!" / "Type
  “New Boost” in URL bar to make your own, or grab one from the Boost Gallery." (its first words not in the binary as
  text: Arc's own Boost prompt). Archived rows: Arc's restore and delete under the pointer (delete: no such request in
  Margin yet, drawn).
- **Spaces, Arc's space manager**: the panel across the window but its last 56 pt, over the page (Arc pushes its page
  to that sliver; Margin's page stays 417 pt in, under it, so a hosted app isn't placed again), a row of 240 pt cards
  24 pt apart, 48 pt from the top and bottom, each in its space's colour (its background's colours as a gradient where
  it has one): its icon, name, profile chip and pencil (Edit Space), its folders and pins and today's tabs as its
  sidebar has them (a row opens it), Arc's move handle and ••• at its foot (drawn).
  Since 2026-12-29 the panel is only as wide as its cards need (Arc's was the whole width with one space too), the page
  live beside it; a card is as high as its rows; each has its space's own background, as its window draws it
  (`decisions/2026-12-29-library-spaces-size.md`).

## The Library's icons (2026-11-27, `feat/arcadia-icons`)

Tirth: the same icons and icon animations as Arc's. Arc's six (Media, Downloads, Easels, Spaces, Boosts, Archived Tabs)
are Lottie animations in its app (ARC_HomeButton.bundle: 128 pt designs, 60 fps; markers `hover-start` 1, `hover-end`
11, `selection-end` 35, Boosts 45; two colours, `primaryColor` the outline and `secondaryColor` the inside). Nothing of
them goes into Margin: they were played only to measure.
- **Their shapes**: four of Arc's are built on Apple's SF Symbols at 96 pt, split into parts (Arc's layers are named
  after them): `archivebox` (its box, lid, slot), `arrow.down.circle` (ring, shaft, head), `photo.on.rectangle.angled`
  (the front photo, its sun and hills), and for Boosts `paintbrush` and `sparkle`; Easels' squiggle is `scribble`.
  Margin doesn't draw Apple's symbols (their license allows them only in apps on Apple's platforms, never
  redistributed; Margin's repository is public and Arcadia ships in the Chrome and Edge build, on Windows too): each
  of those parts is **Margin's own drawing** (2026-11-27, `feat/arcadia-own-icons`), built from simple shapes and
  fitted on the part's size, place and weight, so the motion below plays on it unchanged:
  - Archive: the lid a stroked rounded rect (86.2 × 18.6, corners 4.5, a 7.2 line); the box's walls a U of two
    straight walls and a floor, its corners rounded (outer 13.2, 7.5 thick), drawn twice as before (the second mirrored
    for Arc's mask layer); the slot as it was (a stroke).
  - Downloads: the ring a stroked circle (r 43.9, a 7.9 line); the head a two-segment stroke (16.1 out and 15.6 up from
    its tip, 6.4), round caps and join; the shaft as it was.
  - Media: the front photo a stroked rounded rect (85.2 × 65.3, corners 9.6, a 7.5 line); its sun a circle (r 9.95);
    its hills a polygon of two peaks and a valley, each corner rounded (3.75), its foot following the frame's inside
    corners.
  - Boosts: the brush in a frame along its axis (−45.6°): the ferrule a stroked rounded rect across it (14.8 × 50.4,
    corners 3.1, a 7 line); the handle an outline from the ferrule to a round end (r 11.9) with a ring for its hole; the
    bristles a closed outline (one straight side, a straight far edge, a curve swept back to the ferrule, its corners
    rounded); the paint a sickle of two quadratic curves; their insides the same outlines filled. Each sparkle a
    four-pointed star of quadratic sides, its points rounded by a round-joined edge.
  The overlap with the symbols' render they replace (soft ink overlap at 2x, 32 pt, rest and 4 frames of the motion):
  WebKit Media 99%, Downloads 99%, Boosts 94–95%, Archive 96–98% (insides 95–100%); Chromium, the icons held still,
  99 / 97 / 94 / 97%; Chromium with its paused animation (each part rasterized as an animated layer, which blurs some
  parts by a pixel: the old drawings too) 97–99 / 90–97 / 93–94 / 89–97%. Arc's Lottie art and Apple's glyphs were
  only references: no outline of either is copied. The rest are plain shapes drawn to Arc's measures: Easels' window (93.4 × 86.3, corners
  12.2, a 7.5 frame, its bar to 21.4), Spaces' cards (73.3 × 93.5, corners 11.2, a 7.5 frame), Boosts' rounded square
  (88 × 88, corners 20.5, a 7.7 frame), Media's back photo (the front photo's frame), and every inside. Where Arc cuts
  a part behind another (Spaces' back card behind the front one, Boosts' square round the brush, Media's back photo
  behind the front one), ours is cut the same way, once, as a static shape, while the insides are clear; in the one
  shown each part is whole and the front one covers it (2026-12-25).
- **Their motion**: each part moves as Arc's layer does, frame by frame: its whole transform (position, rotation,
  scale, its parents') every half frame, relative to rest, as CSS keyframes (frames on a straight line between their
  neighbours dropped). Arc's few changes of shape done with transforms of our parts: the Downloads shaft shortening
  (from its top, its head narrowing), the Archive slot bowing into a smile, the Boosts brush head swinging on its
  joint (its peak −14.5° at frame 27), and the Archive box's masks (its walls hidden as the lid comes down, its top
  shown as it lifts) as insets of the part's own box.
- **Checked** against Arc's own animation, played locally, frame by frame (512 pt silhouettes, the outline and the
  inside apart): 93–98% the same at every frame tested for every icon, the insides clear or filled; in WebKit
  (WKWebView) as in Chromium.
- **When they play** (measured on Arc's screen, 2026-11-27): **never on hover** (the pointer over a section changes
  nothing); **choosing one** plays its icon from rest through Arc's hover and selection frames (1 → 35, Boosts 45:
  ≈ 567 ms, Boosts ≈ 733: Arc's took 33 and 41 frames); the one it leaves goes back to rest at once; **opening the
  Library** shows the chosen one's last pose, nothing playing. Arc's Easels aren't in Margin (Tirth, 2026-11-27). None
  with less motion (the icons at rest).

## The sidebar's icons (2026-11-27, `feat/arcadia-icons`)

Tirth: the sidebar's icons and their animations as Arc's. Measured on the real Mac (Arc 2x, its window full screen
from 34 pt), each icon's ink fitted on Arc's (coverage between the sidebar and the darkest ink, the sidebar's grain
dropped); Arc's catalogue images played only as references. Nothing of Arc's goes into Margin.
- **Where Arc's are Apple's symbols**, Margin's own drawings at their size and weight (2026-11-27,
  `feat/arcadia-own-icons`; Apple's symbols may not be redistributed or used off Apple's platforms, and Arcadia ships
  in the Chrome and Edge build): the sidebar toggle (Arc's `sidebar.left`: a stroked rounded rect 18.5 × 14.6, a 1.54
  line, a divider and three short round-capped lines), Back and Forward (`arrow.left` / `arrow.right`: a shaft and a
  two-segment head, 1.69), Reload (`arrow.clockwise`: a stroked arc of 284° and a two-segment head, 1.5), all 16 pt
  medium; Copy URL (`link`, 14 pt: two stadiums, each drawn with two gaps where the other passes, 1.34); the title
  row's chevron (`chevron.down`: a two-segment stroke, 1.92, 11.1 × 6.6 pt) and `•••` (three dots r 1.34, 12.2 ×
  2.7 pt); every stroke round-capped and round-joined, in the same viewBox and place as before. Each top-bar icon
  sits where Arc's does in its 32 pt button: up to 0.45 pt below the centre (as an SF symbol sits on its baseline).
  Their overlap with Apple's symbols' render (2x): toggle 99 / 98% (WebKit / Chromium), Back 98 / 98, Forward 98 /
  98, Reload 99 / 96, link 94 / 93, chevron 99 / 98, ••• 99 / 97. Apple's glyphs were only a reference for size,
  weight and place: no outline of theirs is copied.
- **Plain strokes** (round caps) fitted to Arc's: New Tab's `+` 11.8 pt, 1.56 pt lines; the bottom bar's `+` 13.9 pt,
  1.97; a tab's `×` 10.5 pt, 2.02; Clear's arrow 7.7 × 9.4 pt, 1.36. Site controls (inert in Margin): a rounded
  square 14.6 pt (corners 3.9, 1.25 lines), two lines each broken by a ring (1.04). 95–98% of Arc's ink.
- **Folders**: Arc's closed folder is 19 × 19 pt, centred on the favicon's 18 pt box; open, 22.5 × 16.5 on the same
  bottom line, its back tilted (its left edge leaning in) and its front a parallelogram, shaded from its top left
  (black 0 → 16.5% at its bottom right; closed, flat). The outline 1.18 pt, ≈ half the back's colour (Arcadia's
  `--space-color` mixed half with black). **Opening and closing** morph the two panels: closing 233 ms, opening 217 ms,
  each fast at first; the back's top first (done in ≈ 70 ms), its foot and the front after (≈ 180 ms), along curves
  (a turn in depth, not straight lines). Drawn as five layers each clipped to its shape (`clip-path: path()`, which
  WebKit interpolates), keyframed every 1/60 s from Arc's recording (each frame's polygons fitted by colour: 2.4–5% of
  pixels differ, Arc's own screenshot and recording of the same folder 1.2–1.9%).
- **The Library button** (bottom left): Arc's sidebar draws a box (ARCUI's `box`, 12.2 × 9.1 pt, corners 1.3 and 2.9,
  a 4.2 × 2 pt slot) with a star (rounded, cut flat 0.9 pt over the box), a dot and a triangle over it: not its
  catalogue's `library-icon`, whose parts sit elsewhere (67% the same). Its parts are posed separately: **hovering the
  icon** (not the button: the pointer on the button's edge plays nothing) the star turns 110° and rises 1.8 pt, the
  triangle shrinks away and comes back turned, the dot vanishes and reappears higher (550 ms); **leaving**, back (567
  ms, the triangle and the dot again shrinking away and back); each starts ≈ 50 ms after the pointer. Each part's
  move, turn and scale fitted every 1/60 s from two recordings (86–93% of Arc's ink per frame; frames a popup crossed
  filled in between their neighbours).
- **Not moving on load**: both animations are held still (paused) and set by a number (`--fold`, `--lib`) that a
  transition carries over Arc's time when the state changes, so a folder drawn open or closed, a space switched to, a
  button drawn under the pointer, shows its pose at once. Less motion: the pose at once.
- **Not done**: Arc's speaker (a tab playing sound: none on the real Mac at the time), the `+` menu's pictures, the
  pinned tab's "back to its URL" icon, Tidy.

## The split's row (2026-12-27, `feat/arcadia-details`)

Tirth: the split in the sidebar didn't look or work as Arc's. Measured in a picture of Arc's window at 2x (a split of two beside a
179 pt sidebar), what it does from Arc's help pages and its menus.

- **One row**, 36 tall, a tab row's place and corner. **In front**: the tab's pill, in it a box for each pane, all alike: 28 tall, 4 in
  and 4 apart, corner 8, black at 7%; the icon 6 in, then the name. Which pane has the keys is the ring's to say, on the page.
- **Not in front**: nothing behind it, a short line between the panes, the icon and name where a tab's are.
- **The pointer on a part**: that part a little darker, a × at its right. The parts never change their width for it; only the name is
  cut sooner. With no room for a name (four panes in a slim sidebar) the icon alone, the × in its place.
- **Press** a part: the split, that pane with the keys. **⌥-click**: every pane a tab of its own again. **⌥ held**: the × becomes the
  one that takes that pane out.
- **Right-click** a part: that tab's menu, *Separate from Split View* and, from three panes, *Separate All Tabs* in it.
- **Dragged** by any part it moves as one row: among the tabs, or onto another space's icon.
- **Not done**: a split among the pinned tabs or in a folder (`decisions/follow-ups.md`).

## The page toolbar (2026-12-25, `feat/windowed-trial`)

Tirth: the toolbar didn't look exactly like Arc's. From a picture of Arc 1.170 with two panes (1.08 pt a pixel) and numbers others measured
on Arc 1.170 to 1.178. All in points; every shape is Margin's own drawing.

- **The bar**: 32 tall in the page's card, a line under it of about 5% of its ink. White till the page gives a colour, in a dark
  appearance Margin's own dark grey. Its colour is the page's **top right corner** as drawn once it's there, never the
  colour a site names (`theme-color`: Margin's fallback only). Over an app: light or dark as the system is, not the Space. Ink: black 60% on a light bar, near white (85%) on a dark one, icons a little less.
- **Left**: ← → ↻ in boxes 37 × 26, corner 7, edge to edge: middles at 21, 58 and 95. Arrows 12 to 13 wide, lines 1.4.
- **Right**: boxes of 32, 4 apart, the last one's middle 21 from the end: pinned extensions, site controls (a rounded square of 14.6 with two
  sliders), Split View (14 square, lines 1.3, one down its middle).
- **The address** is in the middle of the bar, whatever is beside it, and moves only as far as the buttons make it. 13 pt medium, the host
  alone; its fill 24 tall, 7 round the text. Copy URL is its own 24 square to its left, the address starting 20 into it. Too long, it's
  cut at its start (`…mi.kildahl.dk`).
- **A split's pane**: no Split View; its options and its close (✕) at the end, edge to edge. In Arc a pane not in focus has only ← →, the
  address and ✕ till the pointer is on its bar. In Margin every pane's bar has all it has, whichever pane has the keys
  (Tirth, 2026-12-27; decisions/2026-12-27-a-splits-bars-stay-the-same.md).
- **Narrow**: ↻ goes under about 375, site controls and Copy URL under about 308. A pane whose bar has no room for the site
  controls has them in its Split View Options' menu (Site Controls). A small window's pane loses ← → under 250 and the address under
  150; its options and its close stay to the last, the options alone in a strip under 84 (Close Split Pane is in their menu).
- **Loading**: ↻ is ✕ once half a second has passed.
- **Developer Mode**: 40 tall, boxes of 28 edge to edge, rules between the groups (28, 17 and 17 apart), the lock 14, the address from 40. Not in a
  split: its tools are in the site controls there.
- **← and → with nowhere to go** are at about a third of the others' strength (measured on the same picture), and can't be pressed.
- **Pinned extensions** are their own icons, 16 square. On a Mac where Margin hides Safari's toolbar it's
  brought in for a moment, under Margin's own bar, to read and open them (decisions/2026-12-25-safari-toolbar-for-a-moment.md).

## The icons, matched again (2026-12-25, `feat/windowed-trial`)

Tirth: Arcadia's icons and their animations still weren't Arc's. Arc itself no longer opens (its makers switched it off), so
these come from Arc's own demo videos (1.875 px a point), its catalogue images and numbers read from its code (1.174 to 1.178).
Where they differ from the two sections above, these hold. Every shape is still Margin's own drawing.
- **Folders**: two flat 16 pt panels (the front 12 pt tall, a 1.5 pt line, corners 2), hinged at their bottom left corner. Open, 3 pt
  to the right, the back turned 32° across and 28° down, the front 32° and −30°, seen from 343.3 pt; the shades over them come in.
  Both ways .25 s, `ease`. Colours by luminance, the space's hue kept: the dark shade at .1, the middle between .306 and .495, the pale one at .856 or more;
  the line dark and the front pale, the other way round in dark. A mark sits on the front panel.
- **The Library button**: box 12 × 9, star, dot and triangle posed about the button's middle. Under the pointer one critically damped spring
  (14.5 a second) moves them, both ways; at .14 s the triangle is swapped for one coming in at 1.4×, the dot is gone until .3 s. In
  dark a light fans up out of the box, the star and triangle whiter in it (76%, 60% at rest). It plays over the whole button, not the icon alone.
- **Presses**: a button's fill draws in to .93 (150 ms); Back and Forward go 2.8 pt their way and spring back, Reload turns 90° on
  a spring. The `+` turns into × past its end and back. Copy URL: the link shrinks away, a checkmark draws itself, holds, and
  the link springs back (1.9 s; the runtime marks the button `m-copied` once the address is on its way to the clipboard).
- **While the page loads, Reload is Stop**: the one goes to .7 and out as the other comes in, 85 ms. It stops the load
  (`nav.reloadOrStop`, `nav.stop`; the copy's `stop` runs the page's `window.stop`).
- **An open pin put back**: its row jumps to .9 and comes back on a critically damped spring (14 a second), no overshoot.
- **A tab's ×** in a 24 pt box, corners 6, 6.5 pt from the fill's right. **The speaker** between the icon and the title: a click mutes.
- **The Library's rail**: icons 28 pt (were 32), 4 pt over the label; the outline the space's dark shade (the pale one in dark) at 70%;
  the one shown whole and white inside, its line in dark the middle shade (Tirth's choice, 2026-12-25; Arc's own code has a dark inside there);
  the fill the text's colour at 10%, 5% under the pointer; pressed, the fill alone draws in by 2 pt. Labels at 70% and 100%.
- **The command bar**: a new tab's empty field keeps the magnifier, 11.9 pt with a short handle, in the text's colour; the rows' arrow
  12.6 pt (was 8.5).

## The space's colour in a switch (measured 2026-11-25, `feat/space-color-blend`)

Read from the first session's two recordings of a dock click (Work → Personal and back, 60 fps, lossless; the mean
colour of two empty parts of the sidebar, the top bar right of its buttons and a strip at its left edge, each frame;
the list's offset with `shift`):
- **It starts in the slide's first frame**, both ways: the frame the list first moves is the first that changes colour.
- **On the slide's curve**: about 90% of the way 100 ms in (six frames), all but a trace when the slide lands (≈ 200
  ms), the last of it by ≈ 280 ms. Arc's sidebar is translucent (the desktop blurred under the space's colour), so a
  channel's path isn't a straight line between the two (a dip, a slight overshoot); the average of the channels keeps
  to the list's progress within a frame or two.
- **So in Margin**: the colour follows where the space is drawn, frame by frame (a swipe's fingers, the settle's
  spring, a click's slide), not a curve or a fade of its own. The space's background (Margin's layer, M2.9) the same:
  the one coming in drawn over as far as it's come, the one shown as it lands, where it used to cross-fade 0.3 s after
  the slide.
- **As the space coming in will be drawn** (2026-12-08, decisions/2026-12-08-space-blend-own-look.md): toward its own
  light or dark (a dark space's dark ground, not the light ground with its colour), the theme's default colour for a
  space with none, and to or from a space with a background the same way; its copy in its own light or dark.

## Measured in the second session (2026-11-25)

- **A folder**: unfolding, the rows after it on `cubic-bezier(0.5, 0.8, 0.75, 1)` over 210 ms (0.31 pt RMS), its rows
  out from under it; folding, `cubic-bezier(0.25, 0, 0.25, 1)` over 250 ms (0.27 pt).
- **"+"**: a dark popover (≈ `#140f00` over the beige space), 210 pt wide, 8 pt in, 40 pt rows, its groups apart:
  New Space, New Folder · New Easel ⌃⇧E, New Boost · New Split ⌃⇧=, New Tab ⌘T; the row under the pointer olive
  (`#625729`); an arrow down to the button, which shows × while it's open.
- **Closing a tab**: the × 26 pt, 4.5 pt in; the title ending before it; the row fading where it was as the rows after
  it slide up over it.
- **Dark** (a dark space): a row's hover, white at 10%.
- Arc also shows a round ↑ (or ↓) over the list when it's scrolled away from its top or bottom.

## Still to measure (a second, shorter session)

- A folder opening and closing (the attempt hit a stuck modifier key and opened the folder's menu instead; nothing
  was changed in Arc).
- Favorites (Tirth has none in Arc; one can be added and removed).
- The media player, a tab being closed and dropped in, a drag.
- The New Tab row's hover; the close button's frame and hover.

---

# Part B: the plan

## What the code says (at `2ffe0327`)

- Arcadia (`app/shared/ui/themes/arcadia/`) already has Arc's structure: the top bar with window controls, the
  sidebar toggle and back/forward/reload; the address pill; favorites; the space's title; pins and folders; the Today
  divider with Clear; the media player; the bottom bar (archive, the space chips, `+`). Its sizes and its look are
  its own approximation; its chips are emoji only.
- The page's frame is the `.page` box's huge spread shadow (`--frame`), its depth `.card-edge`'s shadow (a 0.5 px
  hairline and `0 1px 3px rgba(0,0,0,.08)`), its corner `--card-radius`; with a space's background (M2.9) Margin's
  layer draws the frame.
- Themes run no JavaScript (SPEC). What needs measuring is a behavior in `app/shared/ui/behaviors/`, opted into by an
  attribute (`sanitize.ts` `BEHAVIORS`). Whether the dock's icons fit is one of those: CSS can't count a list against
  its width.
- The swipe already offers Arc's feel (`--m-swipe-feel: arc`); Arcadia uses Dia's.
- A space's emoji can't be removed today: `updateSpace` ignores an empty one, and a new space gets `✨`. The library's
  rules are margin-core's (step 4 of the core refactor); `extension/state/model.ts` is the reference the shared
  vectors check.
- A space knows its browser and profile (margin-core `library/actions.rs`), and Margin.app has `space-1`…`space-9`
  commands (`Shortcuts.swift`): the tooltip's chip and key caps have real data to show, once the view model carries
  them.

## Order (one commit each; `npm run test:quick -- --base refactor/hosted-only` before each; `npm run gate` once before merging)

1. **This study and plan** (docs).
2. **The page card**: Arc's inset, corner and shadow, no hairline; the window out of focus paled.
3. **The sidebar's rows and bars**: every size above (top bar, address pill and its hover icons, the title row and its
   hover, rows, hover, selected card, folders, the Today divider's Clear on sidebar hover, New Tab, the bottom bar and
   its hairline), the fonts; the inert controls (site controls, Home's downloads preview).
4. **The dock**: Arc's slots and overlap; icons, greyed when inactive; a new behavior that says when the icons don't
   fit (`m-fit` on the dock: Margin sets `m-crowded` while each item at its least roomy size wouldn't fit), dots then,
   the hovered dot's icon swapping with the active one's.
5. **A space without an icon**: the model allows removing a space's emoji (margin-core first, the reference and the
   vectors with it); the editor and the space's menu offer it; its chip is a dot.
6. **The dock's tooltip**: the view model gives each chip its profile's name and icon and its shortcut's text;
   Arcadia draws Arc's tooltip after 470 ms, in dots mode.
7. **Motion**: switching spaces on Arc's spring, the swipe on Arc's feel, the peek's spring, the dock's swap.
8. **The rest, measured in a second session**: folders opening and closing, favorites, the media player, closing a
   tab.
9. **Docs**: where it stands, the manual checks.

Each step is checked side by side: Arcadia rendered in WebKit at 2× with the same tabs, folders and spaces as the
measured window, against Arc's screenshot.

## Open (2026-11-25), answered

- **The space swipe's feel**: Dia's stays (Tirth, 2026-11-25).
- **The tooltip's profile chip**: built (step 6b; Margin.app tells the page its profiles' names).
- **The second session**: done (DECISIONS.md "M2.10 step 8"): folders, "+", closing a tab, dark. Not measured:
  favorites (a drop landed in the pinned list; undone), the media player, an iconless space's title row.
