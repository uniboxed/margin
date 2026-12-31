# Windows 11 (`fluent`)

What this theme is drawn after, and the few numbers it's built on. Everything here is drawn for Margin: no artwork, wallpaper,
sound or font of the system's; its line icons are Microsoft's own open set (Fluent UI System Icons, MIT), its type is Selawik
(OFL, made with Segoe UI's measures).

## The system

- **Type.** Regular and semibold, nothing else: 12/16 for what's said quietly, 14/20 for everything, 14/20 semibold for headings,
  20/28 for a dialog's and a section's title, 28/36 for a page's ([type ramp](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography)).
- **Corners.** 8 for what floats (menus, dialogs, cards over the page), 4 for what's in a page (buttons, rows, fields, tooltips), none
  where two edges meet ([geometry](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/geometry)): so the page is round only at the pane's corner.
- **Measures.** A title bar with things in it is 48 high ([title bar](https://learn.microsoft.com/en-us/windows/apps/design/basics/titlebar-design)); the window's cells 46 by 32
  with 10-point signs; controls 32; rows 36; a taskbar 48 with 24-point pictures in 40-point plates; the accent's line 3 by 16.
- **Colours.** The fills are black or white at a few percent, so they lie on any space's color: 4.5% under the pointer, 2.5% pressed, 6% chosen.
  A field has a stronger lower line, the accent's while it's typed in. The space's color is the accent: dark enough for white words by day, light with
  black words at night. Red is `#c42b1c`, for the close cell and what can't be undone. The window's ground is the space's color at 8% with a wash of it from the pane's
  corner ([Mica](https://learn.microsoft.com/en-us/windows/apps/design/style/mica)); flyouts are opaque, as the page behind may be another app's window, which can't be blurred.
- **States.** What's in front keeps its plate and has the accent's short line at its edge (under it in a bar). Pressed is paler than under the pointer. The keys: a line of 2 in the ink. Off: gray on a paler plate.
- **Motion.** 83, 167 and 250 ms, in with `cubic-bezier(0, 0, 0, 1)` ([motion](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/motion)). Menus drop from above, what belongs to the taskbar rises from it, a dialog comes from 105%. With less motion all of
  it is a fade or nothing.
- **Dark** is the system's own: `#202020` grounds, `#2c2c2c` flyouts, the fills in white: 6, 4 and 9%.

## What each surface is

| Here | There |
|---|---|
| The window | an app with its content in the title bar: the pane's button, Back, Forward, Reload, the spaces as top navigation, the search box in the middle, the window's cells |
| The sidebar | a navigation pane: headings, a plate and the accent's line for the one in front, yellow folders with a chevron at the row's end |
| The taskbar | the start button (a new tab) and the favorites as pinned apps in the middle, a mark under one that's open; the Library where the widgets are; the clock and date |
| The command bar | for a new tab, the search over the taskbar: a pill to type in, the best match, what's chosen shown large at the right; for the address, the list that drops from the box |
| New Tab | the start menu: Pinned in a grid, what was archived under it |
| Settings | the Settings app: who it is and a search box over the navigation, where you are in the title, a card for each setting ([guidelines](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings)) |
| The Library | the store's rail of signs with small names, the page beside it on its own layer |
| Its Spaces | a small window a space |
| Create a Space, the space editor | a form of the settings' controls; the new space as a small desktop in its color |
| Edit Theme Color | the Colors page: segments, accent colors in squares, the color ring, sliders |
| Menus, tooltips, a folder's card | flyouts; a jump list |
| Questions | a content dialog: the words on a white sheet, buttons of one width on the strip below, the main one first |
| Notices, a short message | a notification at the lower corner; the plate the system shows for its volume |
| What plays | the media card of the quick settings |
| A preview, a quick window | a window with its title bar and cells; Open in Space is a split button |
| A split | snapped windows with the short grip between them |
| Something opening | the splash screen: the icon, the progress ring |

Kept apart from Windows XP, 7 and 95, which are themes of their own: no glass, no gloss, no bevels, no words on the taskbar.
