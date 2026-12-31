# Material

Drawn for Margin after Google's Material 3 in its Expressive form, as Android and Chrome have it on a tablet; not made by
Google. Its symbols are Material's open set (`icons/SOURCES.txt`). One bar across the window with the search
bar in it, a narrow navigation rail with New Tab over the spaces, lists as groups of soft cards, the page a large card beside them. The colour
is all the space's; the character is in shape, and in how shapes answer a press.

## The numbers

- **Type**: Google Sans Flex. 14/20 at 500 for rows, fields and menus (600 for what's in front and for buttons); 12/16 at 500 for a
  rail's labels; 13/18 for help; 16/24 for a bar's title; 20/28 to 24/32 for a pane's headline (the space's name 20, a
  dialog's 22, the Library's 24); 28/36 to 36/44 for a page's (Settings, the store). No capitals, no spaced letters.
- **Grid**: 4 px. The bar is 64 high (48 with the page's own toolbar), the rail 52 wide with signs of 44 (the Library's 76, with their names), the list's padding 10. Rows are 40 high
  with 2 between them, menus' rows 40 (less in a low window), search bars 48 to 64, icon buttons 36 to 40, the window's buttons 32, New Tab 40.
- **Corners**: a search bar, a button and a chosen row are whole pills. Cards in a group are 18 at the group's ends and 6 between.
  New Tab 13, a menu 18, a card 20 to 24, a dialog and the page 24 to 28, a snackbar 16, a tooltip 8, a chip 9.
- **Elevation**: colour first. A thing on the ground is a lighter tone with no line and no shadow; only what floats (a menu, a
  dialog, the panel over the page) has one.

## Colours

Every tone comes from the space's colour, each role at a lightness of its own, so a yellow space has as readable an accent as
a blue one. The store's Color style option (Tonal, Vibrant, Expressive, Neutral) changes how strong they are.

| role | light | dark | where |
|---|---|---|---|
| surface container (`--sc`) | 13 % over `#f7f7f7` | 10 % over `#161616` | the window |
| lowest (`--item`) | 2 % over white | 8 % of the words' colour over `--sc` | rows, fields |
| high (`--sc-high`) | 7 % over `#fafafa` | 10 % over `#262626` | what floats |
| primary | lightness .45 | .82 | the main button, a switch, a ring, the wave |
| primary container | .87 | .38 | icons in circles, chosen tiles, the new version |
| secondary container | .84 | .41 | the row in front, tonal buttons |
| tertiary container | .90, 60° on | .40, 60° on | New Tab, what's playing, an empty page's shape |
| error | `#b3261e` | `#f2b8b5` | what takes something away |
| inverse surface | `#2c2c2c` | `#e6e6e6` | snackbars, tooltips |

## States

A state layer of the words' own colour over the ground: 9 % under the pointer, 14 % pressed; at once, never faded in. In front: the
secondary container, a whole pill among cards, 600. The keys: a 3 px ring in the accent, 2 px off (inside where there's no room).
Off: 38 to 50 %. Pressed, a button's corners tighten; let go, they spring back.

## Motion

What opens or moves on the screen uses the emphasized easing, `cubic-bezier(.2, 0, 0, 1)`, 200 to 320 ms, from its own place; what
leaves goes in 100 to 160 ms. A shape that changes uses a light spring, `cubic-bezier(.34, 1.45, .64, 1)`, 200 to 260 ms. A page loading is a
wave along the bar's foot; a page opening, two rounded squares turning through each other. With Reduce Motion, only fades.

## What each part is after

| part | after |
|---|---|
| the bar, the window's buttons | Chrome's bar on a ChromeOS or Android tablet; round tonal icon buttons, close at the end |
| the address | the [search bar](https://m3.material.io/components/search/overview) |
| the rail, New Tab | the [navigation rail](https://m3.material.io/components/navigation-rail/overview), its [FAB](https://m3.material.io/components/floating-action-button/overview) |
| the favorites | a group of joined buttons ([button groups](https://m3.material.io/components/button-groups/overview)) |
| the tabs | an Expressive [list](https://m3.material.io/components/lists/overview) in segments, as Android 16's Settings |
| menus | [menus](https://m3.material.io/components/menus/overview) |
| the command bar | the search view, with filter [chips](https://m3.material.io/components/chips/overview) |
| questions, notices | [dialogs](https://m3.material.io/components/dialogs/overview): an icon, a headline, text buttons at the right |
| toasts, tooltips | the [snackbar](https://m3.material.io/components/snackbar/overview), the plain [tooltip](https://m3.material.io/components/tooltips/overview) |
| switches, sliders | the [switch](https://m3.material.io/components/switch/overview) with its check, the [slider](https://m3.material.io/components/sliders/overview) with its bar for a handle |
| Settings | Android's on a tablet: categories at the left, a big headline, grouped lists |
| the player | Android's media card, with its three big buttons |
| loading | the [loading indicator](https://m3.material.io/components/loading-indicator/overview) and the wavy [progress indicator](https://m3.material.io/components/progress-indicators/overview) |
| Easels' tools | the floating [toolbar](https://m3.material.io/components/toolbars/overview) |
| a split | Android's split screen, with its handle |

Shape, colour and motion as Material describes them: [shape](https://m3.material.io/styles/shape/overview-principles),
[colour roles](https://m3.material.io/styles/color/roles), [motion](https://m3.material.io/styles/motion/overview/how-it-works),
[states](https://m3.material.io/foundations/interaction/states/overview). The icons are
[Material Symbols](https://fonts.google.com/icons), rounded at weight 500, under their Apache licence (`icons/SOURCES.txt`); the few
that set lacks or draws twice alike are drawn for Margin on the same grid and weight.
