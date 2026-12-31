# MS-DOS (`dos`)

The window is one text screen of 9 × 20 pt cells, like a two-panel file manager of 1990. Nothing is drawn that couldn't stand in
a cell: a letter, a line, a block, one ink on one paper. It's like the real thing, not from its makers.

One rule carries the use: **the bright bar is where you are** (the page in front, the space you're in, the title of the panel
with the keys), **the dark one is the pointer**. Nothing else in a panel has a bar.

## Measures

- **Cell** 9 × 20 pt. Every box starts and ends on one; the sidebar is 23 to 55 columns wide (207 to 495 pt), 32 at first.
  What's left over at an odd width goes to the page's right and under the row of keys, never into a cell.
- **Type** one face, one size: Text Mode 16/20 pt, weight 400 (BlockZone; `fonts/SOURCES.txt`). A dot of it is one point, so only
  16 is sharp. No bold and no letter-spacing: color does that work. Other scripts and emoji come from the system's face.
- **Lines** are backgrounds, never letters (the letters are 16 high, the row 20). Down: 2 pt, 1 pt between two. Across: 1 pt, 1 pt
  between two. A double line is the panel with the keys, a single one a pane that hasn't them.
- **Corners** none. **Shadow** of a pop-up two columns right and one row down, black at 76%, never soft; a button's one column and
  half a row.
- **Rows** 20 pt (24 and 16 with Lines on the screen). Picture 16 pt in columns 2 and 3, the name from column 5.
- **Window**: the row of menus (20), the panels, the command line (20), the row of keys (20; `--k-keys`, none of it turned off). The page's frame is 9 pt at the
  sides, 20 over it (its title row), 15 under it.

## Colors

The sixteen of the CGA: `#000000 #0000AA #00AA00 #00AAAA #AA0000 #AA00AA #AA5500 #AAAAAA #555555 #5555FF #55FF55 #55FFFF #FF5555
#FF55FF #FFFF55 #FFFFFF`. A few beside them, each only darker for the reader's sake: `#840000` (red letters on gray), `#008200` (green
signs on white), `#000084` (several chosen, on green, cyan and gray paper), `#005500` and `#005555` (a green and a cyan space's
headings on white), `#2a2a2a` and `#004444` (second lines and what's off).

| What | Dark | Light |
|---|---|---|
| Panel | `#55FFFF` on `#0000AA` 10.8:1 | `#000000` on `#FFFFFF` 21:1 |
| Frame | `#55FFFF` | `#0000AA` |
| Sections, folder signs | `#FFFF55` 12.5:1 | `#AA0000` 7.8:1 |
| Folder names | `#FFFFFF` 13.3:1 | `#0000AA` 13.3:1 |
| Asleep, hints | `#AAAAAA` 5.7:1 | `#555555` 7.5:1 |
| In front | `#000000` on `#55FFFF` 17:1 | `#FFFFFF` on `#0000AA` 13.3:1 |
| Pointer | `#000000` on `#00AAAA` 7.3:1 | `#000000` on `#55FFFF` 17:1 |
| Signs in brackets | `#55FF55` 10:1 | `#008200` 5:1 |
| Command line, keys | `#AAAAAA`, `#FFFFFF` on `#000000` | `#555555`, `#000000` on `#FFFFFF` |
| Menus, dialogs | `#000000` on `#AAAAAA` 9:1, chosen on `#00AA00` 6.7:1 | the same |

- **A space's color is the panel's paper.** A text screen has eight and Margin offers eight: purple is blue, blue cyan, green green,
  yellow gray, orange brown, red red, pink magenta, gray black. A color of one's own gets blue (CSS can't pick the nearest of
  eight), a mix or a picture Margin's own ground. Inks follow the paper. In light the paper stays white and the color goes to the frame, the title and the bar.
- **Never**: white on cyan or on light gray, black on `#AA0000`, a word in `#5555FF`: too weak.
- Menus, dialogs and the command box are the same in both modes.
- A button is white on gray and on dark paper, gray on a panel that's white in light mode (`--d-btn`).

## States

| | |
|---|---|
| Pointer | a dark bar, `[x]` at the end; the name gets shorter, the row never moves |
| Pressed | white on black |
| Page in front | the bright bar |
| Reached by keys | the pointer's bar with `►` `◄` at its ends |
| Several chosen | yellow letters (dark blue on green, cyan and gray paper, red in light) |
| Asleep | gray name, every other dot of its picture gone |
| Playing, muted | `♫`, a speaker with a cross |
| Loading | `│ / ─ \` in turn |
| Dragged | a yellow line where it lands |
| A field | white on blue; in the Library and Create a Space black by dark, blue by light |
| Can't be used | gray, or the paper's own dim ink |
| The page in front is out of sight | `[▲]` or `[▼]` in the line over or under the list, so it covers no name |
| Where Enter goes (a question) | the yellow button; what deletes is red, and there Cancel is the yellow one |

## Motion

None of the eased kind. A hidden sidebar comes in three steps (90 ms), a swiped space goes by columns and settles in 24 steps, the cursor blinks every
457 ms (a VGA's 16 frames on, 16 off) and only where you type. The loading block runs, as Margin knows that a page loads, not how
far. With reduced motion all of it stands still.

## What each surface is after

| Surface | After |
|---|---|
| Window, sidebar, page, Library | Norton Commander's two panels: Brief view (favorites), Full view (Archived Tabs), `►SUB-DIR◄`, `►UP--DIR◄` |
| Row of menus, menus, window buttons, dialogs, `[X]`, fields | Borland's Turbo Vision |
| A question's white strip over the box | Commander's dialogs |
| Row of keys | Commander's, with Margin's own keys: F1 to F10 aren't Margin's to take |
| Command box, Quick Tab, a folder's card | the DOS prompt and `DIR` |
| Empty space, loading a page | Turbo Vision's desktop, dotted blue on gray |
| Light | DOS Shell's "Basic Blue" |
| Tooltip | ours: one yellow row |

Left out on purpose: Commander's own menus (white on cyan, 2.9:1) and dialogs (white on gray, 2.3:1), red first letters in menus
(typing a letter does nothing in Margin's), the keys F1 to F10, percent and times of what loads or plays (Margin doesn't
know them). What each part leaves out of Arcadia's: `parts/left-out.json`.

## Options

Colors (Commander, Turbo, Mono in green, amber or white), Lines on the screen (25, 43, 50), Row of keys: `theme-own-options.ts`.
Text size, row height and how much of a space's color shows aren't offered: they'd leave the cells.

## Sources

- Colors and cells: <https://en.wikipedia.org/wiki/Color_Graphics_Adapter>, <https://en.wikipedia.org/wiki/VGA_text_mode>
- Cursor: <https://www.scs.stanford.edu/10wi-cs140/pintos/specs/freevga/vga/textcur.htm>
- Commander 5.0: <https://ilyabirman.net/meanwhile/all/ui-museum-norton-commander-5-0/>
- Turbo Vision: <https://github.com/magiblot/tvision> (`app.h`, `tvtext1.cpp`, `tframe.cpp`)
- DOS Shell: <https://en.wikipedia.org/wiki/DOS_Shell>. QBasic: <https://en.wikipedia.org/wiki/QBasic>
- Letters: <https://github.com/ansilove/BlockZone> (SIL OFL 1.1)

No file, logo, sound or picture of the real systems is here. The letters' shapes are BlockZone's, the signs drawn for Margin.
