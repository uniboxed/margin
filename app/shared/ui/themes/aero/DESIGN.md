# Windows 7 (`aero`)

What this theme is drawn after, and the few numbers it's built on. Everything here is redrawn for Margin: no artwork, icon,
sound or wallpaper of Microsoft's, nor its flag; the letters are Selawik, which is free to use. Numbers with a link are from
Microsoft's Windows 7 design guide; the ones without were set by eye, from memory of the system.

## The system

- **Type.** Segoe UI 9 pt, black; a window's main instruction 12 pt in `#003399`; a group's head 11 pt in the same
  ([fonts](https://learn.microsoft.com/windows/win32/uxguide/vis-fonts)). Here Selawik, drawn to Segoe UI's widths (SIL Open
  Font License): 13 px in lists, fields and buttons, 12 for what's said quietly, 15 to 18 for a head. Two weights.
- **Measures.** Buttons 75 × 23, fields and drop-downs 23 high, a progress bar 15; 11 round a dialog, 7 between things that
  belong together, 11 between things that don't
  ([layout](https://learn.microsoft.com/windows/win32/uxguide/vis-layout)). A command link 41 high with one line, 58 with two
  ([command links](https://learn.microsoft.com/windows/win32/uxguide/ctrl-command-links)). Here buttons are 25 to 27 high, so
  24 points are always there to hit, and rows 28.
- **The frame.** 7 px of glass on every side, 43 over the page with the address in it, 31 when the page has a toolbar of its
  own; the strip of commands 31, the taskbar 40.
- **Corners.** A small window 7, a menu's jump list 7, buttons, rows and the page's tools 3, fields, menus and panes 0.
- **Colours.** Blue starts and commits, green goes, yellow warns, red stops
  ([colour](https://learn.microsoft.com/windows/win32/uxguide/vis-color)): so progress and the Control Panel's names are
  green, a head and a link blue (`#003399`, `#0059b8`), a notice's edge yellow, Close red. A button is two grays with a step in
  the middle (`#f4f4f4` to `#d1d1d1`, edge `#707070`), light blue under the pointer (`#eaf6fd` to `#a7d9f5`, edge `#3c7fb1`).
  What's chosen in a list is a pale blue pane with a fine rounded edge.
- **Glass.** The frame, the small windows and the title of each are the space's own colour, 44 % of it in light and 32 % in dark, with
  two slanting streaks and a glow at the corner: one picture of gradients across the whole window, and no blur, so a swipe costs
  nothing. Words on it have a soft pale light behind them, as the system's
  ([window frames](https://learn.microsoft.com/windows/win32/uxguide/win-window-frames)). The taskbar is the same glass, deeper. A
  background or picture of the space's shows through all of it; the panes keep their own white and their own ink.
- **Dark.** The system had none. This one is the same room at night: panes `#15202b`, the glass a deep slate of the space's
  colour, the heads a light blue, the taskbar nearly black. The pictures keep their colours and lose their dark edge.
- **States.** Under the pointer: a pane of light blue; on the glass, a light that comes up (blue on the window's buttons, red on
  Close, the space's own colour on its button in the taskbar). Pressed: the light gone, a step darker. With the keys: a 2 px ring,
  white with blue round it where it lies on the glass. The one Return presses: a blue line inside its edge. A page in a split
  with the keys: a line in its space's colour. Behind another window: the glass paler, Close without its red. Off: gray on pale gray.
- **A name edited in place** stays where it was, only its marking in the system's blue. (Explorer drew a box round it. Margin's own
  rule is that nothing moves or gets a line when it's edited.)
- **Motion.** The taskbar's lights come in 90 ms and take 220 to go; small windows open in 150 to 170 with a slight step up
  in size, menus fade in 90 to 120. A page on its way: a band of green light runs through the address, as Explorer's did. Only place and
  opacity move. With less motion asked for, the green stands still in the middle and nothing turns.
- **Icons.** On 24 by 24: things in their colour with a darker edge and light on their upper half; signs in the ink of what they're on.

## What each surface is

| Here | There |
|---|---|
| The window | Explorer: Back and Forward as two joined balls of glass, the address as a path (the page's picture, then the site), Refresh a box at its end, the window's buttons hanging from the top edge, the strip with Organize under it |
| The sidebar | its navigation pane: Favorites with the star, the space's folders and pins as a tree with small triangles, Today a group |
| The switcher | the taskbar: the round button with Margin's mark, the Library, a button a space with its picture (its name is over its pins), "+", the clock over the date, the sliver at the end. A file coming in fills the Library's button with green from its left, as a window's button did while it copied. Many spaces: narrower buttons, then the row scrolls |
| The command bar | the Start menu: what's found on white with the field under it, Margin's own places on dark glass, the space's picture over its edge. From the address: the list under the address |
| New Tab | the desktop: pins with their names under them, and one window at the right, where the gadgets were, with what was closed last |
| What plays | the details pane: a picture, a name, the round blue button between its neighbours |
| The Library | Explorer's libraries: the pane, groups with a blue head and a line; Spaces are windows on a desktop, each in its glass |
| Settings | the Control Panel: a blue pane of pictures with green names under a search box, a page of groups with a blue head and a line; on or off is a check box before its words, a list or a button stands in one column at the right |
| The theme store | the Control Panel's page of themes: its name in blue, the groups on Explorer's strip, each theme a picture with its name under it; the options are joined buttons, the one chosen pressed in |
| Edit Theme Color | "Window Color and Appearance": a row of glass squares, then the field and the sliders |
| Create a Space | a wizard's page: a question in blue, its answer, the window colour as glass squares, Next at the lower right |
| Questions | a task dialog: the question in blue, what to do as a [command link](https://learn.microsoft.com/windows/win32/uxguide/ctrl-command-links) with its arrow, Cancel in the gray foot |
| A notice, a toast, a new version | a [balloon](https://learn.microsoft.com/windows/win32/uxguide/ctrl-notifications) with its tail at the clock (at the page's lower corner, where the system had them, not its upper one); a small balloon over the taskbar's end; the pale yellow bar |
| Menus, tooltips | gray with the line beside the pictures; the "+" menu a jump list in glass; a pale sheet with a gray edge |
| The preview card, Quick Tab, a quick window's bar, a folder's card | small windows of glass with one red button |
| The page's toolbar, site controls | the strip of commands again, on the page's own colour; a sheet out of the taskbar |
| A split | two windows snapped to the halves of the screen, a caption of glass over one that's under another |
| Media, Downloads, Easels, Link Routing, Boosts | Explorer's list of things: a blue name, pictures with a white edge, rows with a sheet of paper, a gray foot |
| An Easel, a Boost, the icons to choose from | a window of glass round white paper, Explorer's strip with the tools, notes as the desktop's sticky ones; a small window with a red button; the box Change Icon opened |
| A theme being tried | the browser's news bar, white with a golden line |
| Loading, starting | the blue ring and the green bar; the sign-in screen's blue with four lights round the button |

Kept apart from its neighbours: Windows XP (`luna`) has a solid blue title bar, a tan strip, blue task panes and a green button;
Windows 95 (`gray`) raised gray and a dotted tree; Windows 11 (`fluent`) flat layers and one thin line.
