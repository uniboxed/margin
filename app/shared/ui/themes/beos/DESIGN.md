# BeOS

The whole window is a desktop in the space's color, and on it stand small gray windows, each with a short yellow tab over a
part of its top edge. Modelled on BeOS Release 5 and, for the softer drawing, on Haiku. Every icon and shape here is drawn for
Margin; neither system's logo, icons, pictures, sounds or fonts are in it.

## The one idea

**Yellow is what's in front; everything else is gray.** One row, one window's tab and Margin's own three boxes are yellow. When
Find, Settings, the Library or a preview comes up, it has the yellow tab and the page's turns gray. With another app in front
nothing is yellow. The accent never takes that place: it's the cross in a check box, a radio's dot, a slider's fill,
and the line round what has the keys (a stronger blue made from it, so an accent of the person's own colors both).

## Type

Nacelle (SIL Open Font License, in `fonts/`), close to the Swiss 721 of the system. Regular and bold only.

| Where | Size/line |
| --- | --- |
| Rows, tabs, fields | 13/18, bold in front |
| Buttons, lists, panels, menus | 12/16 |
| Names under the board's desktops, a list's foot, hints of a second line | 11/14 |
| Find's own line | 15/20 |

## Measures

- A tab is 24 high, a window's frame five lines wide; a tab's box is 14 and pressed on 20 by 24, a row's on 24 by 24.
- Rows are 24, joined, with a light line over and a dark one under: density is the point. The drawing's lists are 22; here 24, to be hit.
- The page stands 12 from the window's edge, its tab over it. The Deskbar stands in the corner, no room round it.
- Buttons are 24 high and at least 76 wide, a pop-up 24, a field 22 to 28. A group is an etched line with its name on it.
- Everything is square; a button has 1 px off its corners, no more.

## Colors

All of them are tokens (`--b-…`) at the top of `look.css`, light and dark in one line each. The grays go in steps from the
panel's `#d8d8d8` (`#2b2b2b` in dark): two lighter, four darker; an edge is always a pair of them. The desktop is the space's
own hue, held between 43% and 52% lightness (28% and 40% in dark), so white names are read on it whatever the color.

## States

| | |
| --- | --- |
| Pointer | a shade lighter, its edge brighter; a box shows its sign |
| Pressed | dark, its edges turned round |
| In front | yellow, bold |
| Chosen in a list | gray, its name white on black |
| Keys | a blue line of 2 round it; a field's own edge turns blue |
| Asleep | gray words, a paler picture |
| Under way | a striped blue pole whose stripes slide |

## Motion

There's next to none, as there was none: menus, rows and buttons change in one frame. A window comes up 10 px in 110 ms, a
message comes down, the pole's stripes slide. All of it stands still with Reduce Motion.

## What each part is modelled on

- **Sidebar:** the Deskbar in its expando form: the leaf's place is the space's name, then the tray, then the list.
- **Favorites:** Replicants in the tray. **Player:** the CD player, its tab, its display in seven segments and its other keys there under the pointer. **Spaces:** the Workspaces board, one row, no names.
- **Page:** a NetPositive window: site's icon, address, green arrows. In a split each pane has a tab of its own.
- **Command bar:** Tracker's Find. **Library, New Tab, a closed folder's card:** folder windows, with column heads. (No count in the corner: a theme can't be sure of one.)
- **Settings:** the preferences panels: groups, labels at the right of their column, check boxes, pop-ups.
- **Edit Theme Color:** Backgrounds, the colors on its monitor. **Questions:** the alert, a dark stripe with its icon half over it.
- **Waiting:** the Status window; where one button helps, the alert. **Hints:** the pale yellow ones.
- **Easels:** a folder of icons; an open one is a paint program with no tab, as its name is typed in its bar. **Boosts:** a small window of tools.

## Its options

**Colors:** Yellow; The space's (the tab in a light tone of its color); Ember (Haiku's dark orange on a brown desktop).
**Drawn:** Flat, as Release 5; Soft, as Haiku (a light from above on what stands up; nothing moves).
