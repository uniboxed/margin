# IBM Carbon (`carbon`)

What it's drawn from: the Carbon Design System, IBM's open one for dense, serious tools (its White and Gray 100 themes).
Everything here is drawn anew for a browser: no file of Carbon's icons or code is in it, and no logo. IBM Plex is IBM's own
open type (`fonts/SOURCES.txt`). The theme is made in Carbon's manner; IBM has nothing to do with it.

## The idea

A tool, not a toy. Everything stands on one grid, square, edge against edge, told apart by layers of gray and hairlines
rather than by gaps, corners and shadows. One blue says what's chosen, what has the keys and what the main thing to do is;
nothing else has a color. What's a list is a table.

## Facts it keeps to

- **Grid** ([2x Grid](https://carbondesignsystem.com/elements/2x-grid/overview/)): 8 px units. Controls are 32, 40 or 48
  high, signs 16 or 20, words 16 from an edge.
- **Color** ([color](https://carbondesignsystem.com/elements/color/overview/)): White: page `#fff`, layer `#f4f4f4`, chosen
  `#e0e0e0`; Gray 100: page `#161616`, layer `#262626`, chosen `#393939`. Interactive blue `#0f62fe`, `#78a9ff` for words and
  lines on dark. Red, green and yellow only say how something went.
- **Type** ([type sets](https://carbondesignsystem.com/elements/typography/type-sets/)): 14/18 for nearly all, semibold for
  headings of that size, 12/16 for what helps, 20/28 regular and 28/36 or 32/40 light for a page's name. No tight tracking.
- **Motion** ([motion](https://carbondesignsystem.com/elements/motion/overview/)): 70, 110, 150 and 240 ms; in with
  `(0, 0, .38, .9)`, out with `(.2, 0, 1, .9)`, about `(.2, 0, .38, .9)`. A ring goes round once in 690 ms.
- **UI shell** ([header](https://carbondesignsystem.com/components/UI-shell-header/usage/)): a header of 48, dark in both
  modes, of cells of 48: the menu's button, the product's name with its prefix in regular, a search, actions at the end.
- **Tabs** ([tabs](https://carbondesignsystem.com/components/tabs/usage/)): contained ones have the line on top of the one shown.
- **Data table** ([data table](https://carbondesignsystem.com/components/data-table/usage/)): a gray head in semibold, rows
  with a hairline under each, a toolbar with a search and one main button at its end.
- **Buttons** ([button](https://carbondesignsystem.com/components/button/usage/)): words at the start, room or a sign at the
  end; in a dialog a set runs along the whole foot, 64 high, the main one last.
- **Notifications** ([notification](https://carbondesignsystem.com/components/notification/usage/)): square, dark on light, a
  3 px edge in the color of what it says.

## Its values

| | |
| --- | --- |
| Fonts | IBM Plex Sans 300, 400, 600; IBM Plex Mono 400 for addresses, keys, counts and times |
| Heights | rows 32, menus and fields 40, header, tiles and the foot 48, a dialog's buttons 64 |
| Corners | 0. Round only: a tag, a toggle, the ring that goes round |
| Lines | hairlines `#e0e0e0` / `#393939`; under a field `#8d8d8d` |
| The bar | 4 px at the start of the row in front, 2 px on top of the tab in front, both in the accent |
| Accent | the space's color, blue without one: `--c-fill` as deep as white needs, `--c-link` and `--c-line` as each ground needs |
| Shadow | one, `0 2px 6px`, for what lies over something: a menu, the command bar, a notice, the sidebar out over the page; in the dark with a hairline round it |

**States.** Under the pointer one gray further; chosen the next; pressed two further. With the keys: a 2 px ring inside the
edge, white in the header and in the dark. Off: a gray, no line.

**A space's own background** shows through the tabs, tiles and table, in the inks Margin works out for it. The header, the
player and the buttons on the bottom edge stay solid.

## What each part is modelled on

| Part | In Carbon |
| --- | --- |
| The top | the UI shell's header: the sidebar's button, "Margin **Space**", Back, Forward, Reload, the address as the shell's search, the window's buttons as its last three cells |
| Spaces | contained tabs, signs only (one without: its letters); the name in a tooltip under them |
| Favorites | tiles with a hairline between them |
| Pins and tabs | a compact data table with "Pinned" and "Today" as heads; folders open as a tree view's branches. A sidebar of 340 or wider has a second column, *Site*, in Plex Mono |
| The foot | a button set: the Library (secondary), **New tab +** (primary), and a cell that opens what else can be made |
| Player | a tile 48 high: the cover flush at its corner, play at the other; with the pointer on it, a row of cells |
| Command bar | a search over a data table with a head, tags for where each thing is, and a line that says the keys |
| Menus | the overflow menu: rows of 40, a hairline between groups, red words that turn into a red row |
| New Tab | a page with a large light greeting and tiles on the grid, an arrow at a tile's foot |
| Settings | the side navigation and a form: a label of 12 over each field, lists to choose from, toggles with On or Off beside them, what a setting does in small under it |
| Library | the side navigation and a page: a title, the table's toolbar, a head for each day. Spaces are tiles with their color along the top |
| Create or edit a space | a form in a side panel, its button set along the foot |
| Question | a small modal: a label, a heading, a set of two buttons edge to edge |
| Notice, toast, update | inline and toast notifications with the colored edge |
| Site's panel | a panel of the header, structured lists and a small toggle |
| Easel | a page under the header, a sheet of dots 16 apart, its tools in one bar of cells |
| Boosts | a panel with the header, fields and tiles; its gallery's two lists are a content switcher |
| Opening | the large loading ring; a page put away shows its sign, a sentence and one button |

## Its icons

Drawn for it on a grid of 16 with a line of 1.15, square ends and corners, a few angles of 45°; `icons/SOURCES.txt` says how.
They keep to the idea of Carbon's and to none of its outlines.
