# Arcadia's sidebar and page

What the default theme, Arcadia, draws round the page: sizes, colours and motion, in points unless it says otherwise. The code is
`app/shared/ui/themes/arcadia/`, checked by `tests/theme/arcadia.test.ts`. Every shape is Margin's own drawing: no system symbol
is used, since those may not be passed on or used off their own platform, and Arcadia also ships in the Chrome and Edge build.

## The window and the page card

- The page card sits **8** inside the window's top, right and bottom edges (its top level with the top row's buttons) and
  starts at the sidebar's edge. A page toolbar is inside the card.
- **No border.** One shadow only, `0 1px 7px rgba(0, 0, 0, 0.25)`. The corner is 6.
- **The sidebar out over the page (the peek)**: a floating panel 5 from the window's left, top and bottom, the sidebar's
  width, corner 12, a 1 pt rim just inside its edge and a soft shadow over the page. Since 2026-12-29 it's there with no frame only;
  on a framed page it lies on the card (`decisions/2026-12-29-the-panel-on-the-page-card.md`). When it comes out and when it goes is
  one rule for every theme: at the edge at once, and away 150 ms after the pointer is off it (a moment longer just beside it or
  just over the window's edge), looked at also with no move (`decisions/2026-12-29-peek-goes-with-the-pointer.md`).
- **The window out of focus** greys the window's buttons.

## The sidebar, top to bottom (260 wide)

### The top row and the address

| What | Frame (x, y, w × h) |
|---|---|
| the window's buttons | 17, 18 / 37, 18 / 57, 18, each 12 × 12, pressed in a box of 20 × 32 |
| Hide sidebar | 77, 8, 32 × 32 |
| Back, Forward, Reload | 154, 188, 222 (y 8), each 32 × 32 |
| the address | a pill at 8, 46, 244 × 36, corner 12, its text at x 21 |

On hover the pill shows Copy URL and the site controls at its right. Back and Forward are dimmed when there's nowhere to go.

### The space's title row

The icon 26 × 26 at x 13, the name at x 41 in the muted colour, semibold. **Hover**: a pill the width of the list in the
hover colour; the icon turns into a chevron (folds the pinned tabs) and `•••` (the space's menu) shows at the right.

### Rows

- A row is **36 tall, 41 apart**. A folder's rows are indented 16. The icon 16 × 16 at x 18 (34 in a folder), an app's 20, the
  title at x 43, 19 tall; a second line ("Back to Pinned URL") 14 tall under it.
- **Font**: the system's at **13.5 px**, weight 450; folders' names semibold.
- **Hover**: a fill over the row, corner 11.5, **black at 5%** (white at 10% in dark), there and gone **at once**. A **×** shows at the right.
- **A name being renamed** (a tab, a folder, a pin, the space's): the name where it was, in its own letters, with no field or
  line; only the text is marked, 17 high, in the folders' outline colour at a third over the row. The row's × is gone meanwhile.
  `tests/theme/rename.test.ts`.
- **Selected**: the same shape, a near-white card, opaque, a brighter rim along its top edge and a short, crisp shadow
  under it (`0 1px 1.6px rgba(0,0,0,.16)`).
- **A pinned tab that left its address** shows a `/` after its icon; the pointer on the icon shows "Back to Pinned URL" under
  its title ("Separate From Pinned Tab" with ⌘ held).
- **The Today divider**: a hairline, and **"↓ Clear"** at its right whenever the pointer is anywhere in the sidebar.
- **New Tab**: a row with `+` and "New Tab" in the muted colour.

### The bottom bar

A hairline where the list scrolls under it, the Library's button at 8, the spaces from x 41, and `+` at the sidebar's width − 40
(Ask's button before it, where there is one), each 32 × 32, a rounded-square fill under the pointer. A download is a card over the
bar, from its start to its end (`decisions/2026-12-28-downloads-seen.md`).

## The space switcher

- **Items overlap by 2.** Each is a slot; the slots fill the room between the Library's button and `+`:
  `slot = min(36, (room − 2) / n + 2)`, centred when they're at 36.
- **Icons or dots**: while every slot would be **at least 24** (`n × 22 + 2 ≤ room`), every space shows its icon. Below that,
  **only the active space shows its icon** (its slot kept at 24) and every other space is a **dot**, the rest of the room shared
  between them. A behavior says when they don't fit (`m-fit`, which sets `m-crowded`): CSS can't count a list against its width.
- **A space without an icon is a dot**, in either mode.
- **Icons**: the active space's in full colour, the others grey and faded; one under the pointer has a fill behind it and its own colour.
- **Hovering a dot**: that space's icon grows out of the dot while the active space's shrinks to one, 230 ms, eased in and out.
- **The tooltip** (dots mode): 470 ms after the pointer arrives, all at once, above the switcher: a dark pill in the space's colour
  with its **name**, a **chip** with its profile and its **shortcut** as two key caps.

## Motion

| What | How |
|---|---|
| a row's hover | at once, on and off |
| the switcher's hover swap | `230ms cubic-bezier(.42, 0, .58, 1)` |
| the tooltip | after 470 ms, no fade |
| switching spaces (a key, a click) | the pages side by side one sidebar width apart, sliding on a spring with a fast start: response 130 ms, damping 1.35; drawn as the `cubic-bezier()` nearest to it, about 200 ms (the system plays that one, where a `linear()` stands still while the page is busy) |
| hiding and showing the sidebar | hidden, it slides away as the peek does; shown, it's there at once |
| the peek | a spring with a slight overshoot, 236 ms, both ways, drawn as the `cubic-bezier()` nearest to it; on a framed page's card, no overshoot |
| a folder unfolding | its rows out from under it, `cubic-bezier(0.5, 0.8, 0.75, 1)` over 210 ms; folding, `cubic-bezier(0.25, 0, 0.25, 1)` over 250 ms |
| `+`'s popover | from 0.95 to 1 about its arrow, 100 ms, its opacity in 50 ms; out in 70 ms |
| closing a tab | the row fades where it was as the rows after it slide up over it |

A spring is written `(response, damping)`: `ui/spring.ts` samples it. With less motion the pose is there at once.

## The preview card

A card a page's click opens grows out of the clicked link and closes back into it (`ui/card-motion.ts`):

- **One spring both ways**, response 0.245 s, damping 0.87. The card's width and its middle follow one progress `p`.
- **One scale, from the widths**: with a link as tall as the card's shape the card keeps its own shape all the way; with a wide
  link it's as wide as the scale says but **cropped from the bottom**, its top shown, never squashed.
- **The content** comes in with `1 - (1 - p)³`; closing, the card is gone at p = 0.1. The backdrop fades over 150 ms.
- Margin's card window can't be scaled per frame, so the card's placeholder (the theme's card box, its page covered) is what
  grows; the window is put in place under it once it's there, and the cover fades out over it in 100 ms.

## The ends of the spaces

**Past the first space, the Library** (its button opens the same one, on the switch spring):

- **It follows the fingers**, a page of its own: the sidebar widens from 260 to 417 as the fingers go, the Library slides in from
  the left at the same progress, opaque, on the space's own colour. The space under it fades over the first 55% of the way
  (`1 − p / 0.55`), shrinks about its middle (`1 − 0.1 p`) and drifts right (`27 p`). Let go, it settles on the swipe's spring.
- **Its layout**: 417 wide, never narrower than the sidebar. A rail of buttons down its left, 8 in, centred down the window: Link Rules, Media,
  Downloads, Easels, Spaces, Boosts, Archived Tabs. The section beside it from x 112: a 36 pt search pill 10 down (none for
  Spaces), Filter beside it for Archived Tabs; then the list, a heading for each day (28) and its rows (56).
- **The page** slides right where it may pass the window's edge (`m-page-slides`: margin-core's `page_slides`, Margin's own page), its
  width kept, the rest past the window's edge (2026-11-26). A hosted window can't pass it: it makes room, its far edge where it was.

**Past the last space, the pull and Create a Space**:

- **The pull**: the rubber band (the space up to about 40 past its end). A light along the sidebar's right edge slides in over the
  first 16 and stays; a 30 pt "+" at the window's middle comes out of the edge to 28 in, blue with a white "+", a white ring filling
  round it as it nears the threshold; at about 24 drawn it turns white with a blue "+". Let go there: Create a Space at once, in
  place. Short of it: back, the "+" going the same way.
- **Create a Space**: three tilted cards, a heading, two lines, then the name (with its icon box), Profile and the eight colours, the
  page drawn in the one pressed; Create Space, faint until there's a name, and Cancel. The switcher shows it as the space in front. A
  swipe toward the previous space takes it away.
- Nothing is made until Create Space (the host's `createSpace` with the name, icon, colour and profile); Cancel and Escape make
  nothing. Every New Space opens it (`decisions/2026-12-28-spaces-icons-and-colors.md`).

## The Library's sections

- **Spaces**: a row of 240 pt cards 24 apart, 48 from the top and bottom, each in its space's colour: its icon, name, profile
  chip and pencil (Edit Space), its folders and pins and today's tabs as its sidebar has them (a row opens it). Since 2026-12-29
  the panel is only as wide as its cards need, the page live beside it; a card is as high as its rows; each has its space's own
  background, as its window draws it (`decisions/2026-12-29-library-spaces-size.md`).
- **Empty sections** say what goes there in a line or two.

## The Library's icons

Two colours: the space's dark shade for the outline, white inside for the one shown. 28 pt, 4 over the label, the outline at
70% till it's shown.

- **Their shapes** are built from simple parts so each part can move on its own: Archive a lid, a box and a slot; Downloads a ring, a
  shaft and a head; Media two photos, a sun and hills; Easels a window with a bar and a squiggle; Spaces two cards; Boosts a
  square, a brush and sparkles; Link Rules a way with a branch. Where one part lies behind another it's cut once, as a static shape, while the insides are clear;
  in the one shown each part is whole and the front one covers it.
- **When they move**: never on hover. **Choosing one** plays its icon from rest (about 567 ms, Boosts 733); the one it leaves goes
  back to rest at once; opening the Library shows the chosen one's last pose, nothing playing. None with less motion.

## The sidebar's icons

- Every stroke has round caps and joins. Each top-row icon sits up to 0.45 below the middle of its 32 pt button.
- **Folders**: two flat 16 pt panels (the front 12 tall, a 1.5 pt line, corners 2), hinged at their bottom left corner. Open, 3 to
  the right, the back turned 32° across and 28° down, the front 32° and −30°, seen from 343.3; the shades over them come in.
  Both ways .25 s, `ease`. Colours by luminance, the space's hue kept: the dark shade at .1, the middle between .306 and .495, the
  pale one at .856 or more; the line dark and the front pale, the other way round in dark. A mark sits on the front panel.
- **The Library button**: a box 12 × 9 with a star, a dot and a triangle over it, posed about the button's middle. Under the
  pointer one critically damped spring (14.5 a second) moves them, both ways; at .14 s the triangle is swapped for one coming in at
  1.4×, the dot is gone until .3 s. In dark a light fans up out of the box. It plays over the whole button.
- **Presses**: a button's fill draws in to .93 (150 ms); Back and Forward go 2.8 their way and spring back, Reload turns 90° on
  a spring. The `+` turns into × past its end and back. Copy URL: the link shrinks away, a checkmark draws itself, holds, and
  the link springs back (1.9 s; the runtime marks the button `m-copied` once the address is on its way to the clipboard).
- **While the page loads, Reload is Stop**: the one goes to .7 and out as the other comes in, 85 ms. It stops the load
  (`nav.reloadOrStop`, `nav.stop`; the copy's `stop` runs the page's `window.stop`).
- **An open pin put back**: its row jumps to .9 and comes back on a critically damped spring (14 a second), no overshoot.
- **A tab's ×** in a 24 pt box, corners 6, 6.5 from the fill's right. **The speaker** between the icon and the title: a click mutes.
- **Not moving on load**: animations are held still (paused) and set by a number (`--fold`, `--lib`) that a transition carries when
  the state changes, so a folder drawn open or closed, a space switched to, a button drawn under the pointer, shows its pose at once.
- **The command bar**: a new tab's empty field keeps the magnifier, 11.9 with a short handle; the rows' arrow 12.6.

## The split's row

- **One row**, 36 tall, a tab row's place and corner. **In front**: the tab's pill, in it a box for each pane, all alike: 28 tall, 4 in
  and 4 apart, corner 8, black at 7%; the icon 6 in, then the name. Which pane has the keys is the ring's to say, on the page.
- **Not in front**: nothing behind it, a short line between the panes, the icon and name where a tab's are.
- **The pointer on a part**: that part a little darker, a × at its right. The parts never change their width for it; only the name is
  cut sooner. With no room for a name (four panes in a slim sidebar) the icon alone, the × in its place.
- **Press** a part: the split, that pane with the keys. **⌥-click**: every pane a tab of its own again.
- **Its ×** takes that page out of the split: its tab stays, a row of its own again, and the rest is shown, of two the other one
  over the whole page. The same as the × on the pane's own bar. ⌘W closes the whole split, a right-click's Close Tab that tab.
- **Right-click** a part: that tab's menu, *Separate from Split View* and, from three panes, *Separate All Tabs* in it.
- **Dragged** by any part it moves as one row: among the tabs, or onto another space's icon.
- **Not done**: a split among the pinned tabs or in a folder (`decisions/follow-ups.md`).

## The page toolbar

- **The bar**: 32 tall in the page's card, a line under it of about 5% of its ink. White till the page gives a colour, in a dark
  appearance Margin's own dark grey. Its colour is the page's **top right corner** as drawn once it's there, never the
  colour a site names (`theme-color`: Margin's fallback only). Over an app: light or dark as the system is, not the space. Ink:
  black 60% on a light bar, near white (85%) on a dark one, icons a little less.
- **Left**: ← → ↻ in boxes 37 × 26, corner 7, edge to edge: middles at 21, 58 and 95. Arrows 12 to 13 wide, lines 1.4.
- **Right**: boxes of 32, 4 apart, the last one's middle 21 from the end: pinned extensions, site controls (a rounded square of 14.6 with two
  sliders), Split View (14 square, lines 1.3, one down its middle).
- **The address** is in the middle of the bar, whatever is beside it, and moves only as far as the buttons make it. 13 pt medium, the host
  alone; its fill 24 tall, 7 round the text. Copy URL is its own 24 square to its left, the address starting 20 into it. Too long, it's
  cut at its start (`…mail.example.org`).
- **A split's pane**: no Split View; its options and its close (✕) at the end, edge to edge. Every pane's bar has all it has, whichever
  pane has the keys (`decisions/2026-12-27-a-splits-bars-stay-the-same.md`).
- **Narrow**: ↻ goes under about 375, site controls and Copy URL under about 308. A pane whose bar has no room for the site
  controls has them in its Split View Options' menu (Site Controls). A small window's pane loses ← → under 250 and the address under
  150; its options and its close stay to the last, the options alone in a strip under 84 (Close Split Pane is in their menu).
- **Loading**: ↻ is ✕ once half a second has passed.
- **Developer Mode**: 40 tall, boxes of 28 edge to edge, rules between the groups (28, 17 and 17 apart), the lock 14, the address from 40. Not in a
  split: its tools are in the site controls there.
- **← and → with nowhere to go** are at about a third of the others' strength, and can't be pressed.
- **Pinned extensions** are their own icons, 16 square. On a Mac where Margin hides Safari's toolbar it's
  brought in for a moment, under Margin's own bar, to read and open them (`decisions/2026-12-25-safari-toolbar-for-a-moment.md`).

## The space's colour in a switch

- The colour follows where the space is drawn, frame by frame (a swipe's fingers, the settle's spring, a click's slide), not a curve
  or a fade of its own. The space's background is the same: the one coming in drawn over as far as it's come, the one shown as it lands.
- **As the space coming in will be drawn** (`decisions/2026-12-08-space-blend-own-look.md`): toward its own light or dark, the theme's
  default colour for a space with none, and to or from a space with a background the same way.
