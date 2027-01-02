# Windows XP (`luna`)

What this theme is drawn after, and the few numbers it's built on. Everything here is redrawn for Margin: no artwork,
icon, sound, wallpaper or font of Microsoft's.

## The system

- **Type.** Tahoma 8 pt for everything, 9 and 11 for larger; a title bar in Trebuchet MS Bold 10 pt with a dark shadow a
  pixel down and right ([fonts](https://windowsdevops.github.io/docs/fonts.htm),
  [visual guidelines](https://learn.microsoft.com/en-us/previous-versions/ms997617(v=msdn.10))). Here: Tahoma 13 px in the
  lists and fields, 12 on buttons, 11 for what's said quietly; Trebuchet MS 13 to 14 px bold on title bars. Both come
  with macOS.
- **Measures.** Buttons 75 × 23, 14 dialog units high like a one-line field; 7 units round a dialog
  ([controls](https://windowsdevops.github.io/docs/controls.htm)). Here 24 to 26 px high, and 9 to 11 px round.
- **Corners.** A window's top corners 8, its bottom ones square; buttons 3; the panels' heads 4; fields, lists and menus 0.
- **Colours.** Title bar `#0997ff` to `#003dd7`, a dialog's tan `#ece9d8`, a field's edge `#7f9db9`, a button's `#003c74`, the
  orange light under the pointer `#fbc761` to `#e5a01a`, what's chosen `#316ac5` (here `#2d66c0`:
  Silver lifts it), a group's words `#0046d5`, a note's yellow `#ffffe1` ([XP.css](https://botoxparty.github.io/XP.css/) has most of them measured). The space's own colour is in its
  picture, its card in the Library and a little in the tan. White words need a blue of 4.5:1, so the taskbar's buttons, its
  lighter end, the Control Panel and the windows behind are a step darker than theirs.
- **Blue, olive, silver.** The system had three colours ([.NET's names for them](https://learn.microsoft.com/en-us/previous-versions/dotnet/netframework-3.5/aa972127(v=vs.90)));
  they're this theme's Color scheme in the store.
- **Dark.** It had none. This one is the blue scheme at night: the tan a deep navy (`#2a3350`), the title bar and taskbar
  dimmed, the green, red and orange kept.
- **Behind another window.** The title bar goes a pale, grayer blue, its words and buttons with it, all still there to press.
- **States.** Under the pointer a button's inside is lit orange, a link underlined, a row pale blue. Pressed: sunk, the
  light gone. With the keys: a dotted line inside. The one Return presses: lit blue. Off: grey on pale tan.
- **Motion.** Next to none: menus and windows fade in 80 to 160 ms. The green blocks step along while a page loads.
- **Icons.** On 24 by 24: a shape in its colour, its edge a darker one of it, a light at its upper left
  ([how the system's were drawn](https://learn.microsoft.com/previous-versions/ms997636(v=msdn.10))).

## What each surface is

| Here | There |
|---|---|
| The window | a window of Internet Explorer 6: title bar with minimize, maximize and a red ✕ at its right end, tan toolbar, round green arrows, "Address", the box at the end that moves while a page loads (Margin's own mark in it) |
| The sidebar | Explorer's task panes: periwinkle, a head with a round double chevron, links on pale blue; Favorites is the one with the dark head |
| The switcher and New Tab | the taskbar across the whole window: the green button, a button a space (the one in front says its page, as a window's did), the lighter end with the Library, "+" and the clock |
| The command bar | from New Tab the Start menu ([its two sides](https://devblogs.microsoft.com/oldnewthing/20050616-57/?p=35303)): what's found on the left, an address under a name as its first entries had, the spaces and Margin's own places on the right; from the address, the address' own list |
| Settings | the Control Panel: categories with pictures, the one shown a dialog with group boxes |
| The Library | Explorer's side bar with the Open dialog's column of places; lists in groups; Spaces as small windows |
| Create a Space, the space editor, a folder's card, the preview card, Quick Tab, a quick window's bar | windows, each with a title bar, its ✕ red |
| Edit Theme Color | the Edit Colors box: colours in sunken boxes, a slider with green ends, option buttons |
| The Brief | the help centre's page: a blue band with an orange line, each subject a group box |
| Questions | a message box: the round "?" or the yellow "!", its buttons in the middle |
| Tooltips, notices, a new version, Undo, the bar while a theme is tried | yellow notes; a notice is a balloon from the taskbar's end, its ✕ at its corner |
| Site controls, extensions | small windows let down from the address |
| Menus, the icons to choose from | a menu's white sheet; the icons with a field at its top and flat tools along its foot |
| The theme store | a folder in Explorer: a tool strip, the kinds of themes in a blue pane, the themes as its pictures; pointed at, a card is a yellow note |
| An Easel, their gallery | Paint: its name on the blue bar, a tool strip, the sheet; the gallery as Explorer's tiles |
| Boosts | a tool window: sunken wells, a grid of letters |
| Downloads | the box a file is copied in: green blocks filling a trough; the same blocks, small, under the Library's sign |
| Lists, check boxes, sliders, scroll bars | the system's own controls, redrawn: `margin-controls` in look.css, once for all |
| Quitting, picture in picture | a window's tan and its blue rim |
| A split | windows side by side with Explorer's tan splitter between them, the one with the keys in a rim of the space's color |
| The small player | the media player's blue strip |
| Starting, an empty window | the boot screen's three blocks; the welcome screen with the space's picture |

Kept apart from Windows 95 (`gray`), which has property sheets with tabs, raised grey squares and the Run dialog.
