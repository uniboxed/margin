# Ubuntu

A desktop, not a window: a black panel across the top, a dock down one edge, a still wallpaper, and on it one window with
round corners, 10 px from every edge: a list pane and the page under one header. Drawn after Ubuntu's desktop from 22.04 to
26.04 (Yaru on GNOME); the facts and their sources are at the end. Nothing in it is Ubuntu's own artwork.

## Fixed numbers

| What | Value |
|---|---|
| Type | Ubuntu Sans; text 14/20 at 473, names and buttons 600, titles and the row in front 700, small 12 and 13, dialog titles 20/26 at 800 |
| Panel | 32 high; its buttons 26 high, round |
| Dock | 44 wide, tiles 36, icons 28 (a small size of the system's own setting, so the list has the room); full: 32/26, then 28/24, then it scrolls |
| Window | 10 of wallpaper round it, corners 12, header 46, header buttons 34 |
| List | rows 34, 2 apart, corners 6, 8 inside; the row's pill and its dots in the gutter: 14 at the dock's side, 8 at the other |
| Bubbles | corners 16, 6 inside, rows 34 with corners 10, arrow 16 × 8 |
| Fields and buttons | 34 high, corners 6; a switch 46 × 26 |
| Overview | cards with corners 24, icons 56, the field 42, a pill |

## Colors

- **Always dark:** the panel and the dock `#131313`, the overview (command bar, new tab, the Library's app grid) `#222222`
  with cards of `#373737`. They have names of their own (`--u-black`, `--u-white`, `--u-sys…`), never the window's.
- **The window:** list `#ebebeb` / `#2c2c2c`, header `#fafafa` / `#252525`, menus `#fafafa` / `#1d1d1d`, boxed rows `#ffffff` /
  `#383838`; words `#3d3d3d` / `#f7f7f7`, strong ones `#1d1d1d` / `#ffffff`, quiet ones `#5d5d5d` / `#b4b4b4`.
- **The accent is three colors:** `--u-orange` for dots, rings and folders; `--u-accent-bg` behind white words; `--u-accent-fg` as
  words. All are worked out from the one, so another accent (ten to choose from, or any) is right everywhere.
- **The main button** is green beside the orange, else the accent. Red is for deleting only.

## States

- Pointed at 10 %, pressed 22 %, in front 15 % of the words' color; at once, no fade.
- Keyboard focus: 2 px of orange inside the thing's own edge. Nothing gets a border or moves.
- A window behind: its buttons lose their rounds, the signs stay.

## Motion

Only `transform` and `opacity`. Bubbles rise 6 px in 150 ms, switches 100 ms, spaces 250 ms (ease-out-cubic) over a wallpaper that
stands still. With less motion: fades, or nothing.

## What each surface is after

| Surface | After |
|---|---|
| Sidebar | the dock (favorites are apps, spaces are round), the window's list pane |
| Address | the path bar of Files: space / site |
| Command bar, new tab, icon grid | the overview: search, big icons, cards of rows |
| Menus, site panel, space editor, icon picker, Edit Theme Color | the shell's bubbles |
| A folder's card | a folder opened in the app grid |
| Dialogs | the message dialog of 22.04: two flat halves along its foot |
| Toast, notice | a notification under the clock; the banner in a window's corner |
| Settings | the Settings app: list, page, boxed rows |
| Library | Files, beside the app grid; Spaces are the overview's workspaces |
| Preview card, quick window | a second window with the same header |
| Split | tiled windows, the one in front with an orange edge |
| Margin's toolbar over the page | it's the header; the window's buttons go up into the panel |
| Theme store | the software shop |
| A page on one's own machine | the terminal's aubergine |

## Not as on the desktop, and why

- The page is another app's window under Margin's: nothing is drawn over it but whole panels, and the wallpaper is drawn in the
  pieces round it (`look.html`).
- A submenu opens beside its menu, not inside it; the command bar's rows are in Margin's one order, not under headings.
- A single page in a split has no header of its own unless Margin's toolbar is on; one under another has (`m-band-title`).

## Sources

Read 2026-12-28, checked twice; the whole list is with the drawing (`direction.md`).
[Accents](https://github.com/ubuntu/yaru/blob/master/common/accent-colors.scss.in),
[window colors](https://github.com/ubuntu/yaru/blob/master/gtk/src/default/gtk-4.0/_colors.scss),
[sizes](https://github.com/ubuntu/yaru/blob/master/gtk/src/default/gtk-4.0/_common.scss),
[window buttons](https://github.com/ubuntu/yaru/blob/master/gtk/src/default/gtk-4.0/_tweaks.scss),
[dock](https://github.com/ubuntu/yaru/blob/master/gnome-shell/src/gnome-shell-sass/_dock.scss),
[its dots](https://github.com/micheleg/dash-to-dock/blob/ubuntu-dock/appIconIndicators.js),
[bubbles](https://github.com/GNOME/gnome-shell/blob/main/data/theme/gnome-shell-sass/widgets/_popovers.scss),
[search](https://github.com/GNOME/gnome-shell/blob/main/data/theme/gnome-shell-sass/widgets/_search-results.scss),
[dialogs](https://github.com/GNOME/libadwaita/blob/1.4.0/src/stylesheet/widgets/_message-dialog.scss),
[path bar](https://github.com/GNOME/nautilus/blob/46.0/src/resources/style.css),
[spaces' motion](https://github.com/GNOME/gnome-shell/blob/main/js/ui/workspaceAnimation.js).
