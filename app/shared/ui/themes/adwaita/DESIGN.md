# GNOME: what it's built on

libadwaita as GNOME itself ships it (GNOME 47 and later), not a distribution's: no dock, no colored panel, no orange. Sizes and
strengths are read from libadwaita's own style sheets, colors from its documentation; nothing of its artwork is used.

- Colors: <https://gnome.pages.gitlab.gnome.org/libadwaita/doc/main/css-variables.html>
- Style classes: <https://gnome.pages.gitlab.gnome.org/libadwaita/doc/main/style-classes.html>
- Sizes: <https://github.com/GNOME/libadwaita/tree/main/src/stylesheet> (GNOME's read-only mirror)
- Header bars, sidebars, toasts, type: <https://developer.gnome.org/hig/>
- Alert dialogs: <https://gnome.pages.gitlab.gnome.org/libadwaita/doc/main/class.AlertDialog.html>

## Facts

| | |
| --- | --- |
| Type | Inter (Adwaita Sans is a build of it). Body 14/20, captions 12, headings 14 bold, titles 19 and 25 at 800 |
| Ground | sidebar `#ebebed` / `#2e2e32`, page `#fafafb` / `#222226`, header bar `#ffffff` / `#2e2e32`, card `#ffffff` / white at 8%, popover `#ffffff` / `#36363a` |
| Ink | `rgb(0 0 6 / 80%)` (82% here) / white; dimmed 55% there, 62% and 66% here: 4.5:1 |
| Fills | of the ink: hover 6%, chosen 9%, pressed 14%; a button 8, 12, 26%. In dark 7, 11, 16 and 10, 15, 30% |
| Accent | the space's color, blue `#3584e4` without one. As a fill it's no lighter than `oklch` .56, so white on it is 4.5:1; as words, .5 in light and .82 in dark |
| Corners | buttons, entries, rows 9; cards 12; popovers, sheets 15; alerts 18; pills round |
| Sizes | header bar 47, button 34, row 34 (36 there), boxed row 50, menu row 32, window button 24 in 34 |
| Shadows | a card `0 1px 3px 1px` at 7% and `0 2px 6px 2px` at 3%; a popover `0 1px 5px 1px` at 9% |
| States | focus is a ring of 2 in the accent; disabled is half as strong; behind another window the header bar goes grey, its buttons faint |
| Motion | 120 to 250 ms, ease-out-quad `cubic-bezier(.25, .46, .45, .94)`; opacity and transform only; none with reduced motion |

## What each surface is modelled on

| Surface | Model |
| --- | --- |
| Window | a navigation split view: two panes, a header bar over each |
| Page's header | `AdwWindowTitle`: the title in bold, the site under it; Back and Forward at the start, New Tab and minimize, full screen, close at the end |
| Sidebar | a navigation sidebar: rows of 9, the chosen one grey, sections with a heading or a line |
| A folder | `AdwExpanderRow`: an arrow that turns, in the accent while open |
| A split's row | `AdwToggleGroup`, the page with the keys raised |
| Spaces | `AdwViewSwitcherBar`, its icons alone: the name in front is the list's heading |
| Mini player | the shell's media controls |
| Command bar | a search dialog: an entry over one boxed list, the chosen row in the accent at a quarter |
| New Tab | GNOME Web's overview: cards with their names under them |
| Menus | `GtkPopoverMenu`: words alone, no pictures |
| Questions | `AdwAlertDialog`: centered, answers side by side, the way out first |
| Toast | `AdwToast`: a dark pill at the bottom, in the middle |
| Notice | a notification bubble at the top |
| Tips | `GtkTooltip` |
| Settings | GNOME Settings: a pane of places, preferences groups as boxed lists |
| Library | a navigation page pushed over the sidebar; its Spaces are the tab overview's cards |
| Create a Space, an empty space | `AdwStatusPage`: a large icon, a title, a pill |
| Edit Theme Color | the color chooser's plane in a popover |
| A preview, Quick Tab | `AdwDialog`: a sheet with a header bar of its own |
| Something opening | a status page with a spinner |
| Icons | drawn for Margin in the manner of symbolic icons: a grid of 16, lines of 2 |

## Different on purpose

- Full screen and minimize stand beside close: GNOME shows close alone, Margin needs all three.
- Rows are 34 high, 2 less than GNOME's, so a long list of tabs shows more.
- Dimmed words are darker than GNOME's, and red ones too, to be read.
- The ground has 1.5% of the space's color in it, so two spaces differ a little; "Space's color in the window" takes it out.
- The window is dragged beside the page's title and along the top of the sidebar's bar, never by the title or the space's name:
  they're buttons here.
- Create Space is a plain grey button until it can be pressed; GNOME fades the blue one.
