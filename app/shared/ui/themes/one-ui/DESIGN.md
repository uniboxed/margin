# One UI: what it's built on

A Samsung tablet with its windows open: what the hand reaches is low down, what the eye reads is large and at the top. How
things are placed is read from Samsung's own guidelines; every color, size and icon here is Margin's, and none of Samsung's
artwork, type or marks is used.

- The idea, a viewing area over a touching area: <https://design.samsung.com/global/contents/one-ui/>
- The guidelines: <https://developer.samsung.com/one-ui/index.html>
- The large name that gives way to a small one: <https://developer.samsung.com/one-ui/comp/app-bar.html>
- Questions from the bottom edge: <https://developer.samsung.com/one-ui/comp/dialog.html>
- What's done with a page, low down: <https://developer.samsung.com/one-ui/comp/bottom-bar.html>
- Toasts of a line, with one button at the right: <https://developer.samsung.com/one-ui/comp/toast.html>
- Windows and a taskbar on a large screen: <https://developer.samsung.com/samsung-dex/overview.html>

## Facts

| | |
| --- | --- |
| Type | Figtree. Rows 14.5 at 500, the one in front at 700; headings 13.5 bold; large names 28 to 34 at 600 or 700, in the middle; the clock 76 |
| Ground | `#f1f2f6` / `#0b0b0d` with 4% of the space's color. Cards `#ffffff` / `#1b1c20`, what floats `#ffffff` / `#25262b` |
| Ink | `#0a0a0c` / `#fafafc`; quieter words `#62636b` / `#a4a5ad` |
| Accent | the space's color, blue `#0381fe` without one. Under white words (`--fill`) no lighter than `oklch` .55; as words and signs (`--key`) .47 in light, .8 in dark; behind words (`--wash`) .945 and .33 |
| Dark in both | the Now Bar and a toast, `#23242b` / `#33343c`, white on them |
| Corners | windows 26, cards 24, sheets and menus 28 to 34, rows 18, whatever is a pill half its height |
| Icons | rounded squares, 22 in a row, 30 with a color in Settings and the Library, 60 on the home screen |
| Sizes | row 40, a row of Settings 46 and more, address 32 in the page's bar, 46 in the sidebar, taskbar's pills 50, the page's bar 48 |
| Lines | between rows of a card only, from where the words begin; no line round anything, but a hairline of light round what floats in dark, where a dark page would swallow it |
| Shadows | only under what floats: a pill `0 3px 14px` at 11%, a sheet `0 8px 30px` at 20% |
| States | under the pointer 5% of the ink, chosen 7%, pressed 10% (8, 11 and 15% in dark), or the pale wash with the accent's words; focus is a ring of 2 |
| Motion | 180 to 320 ms, `cubic-bezier(.22, .25, 0, 1)`, a small spring on what's pressed; sheets and pills come up from below; transform and opacity only, none with reduced motion |

## What each surface is modelled on

| Surface | Model |
| --- | --- |
| Window | the tablet's screen: a list beside a pop-up window, the taskbar under both |
| Page's bar | a pop-up window's with a browser in it: a handle in the middle, the address under it, minimize, full screen, close in a pill at the right |
| Space's name | the expanded app bar: a large name in the middle, how many are open under it; it shrinks as the list goes up. Under 240 across, out over the page and in a window under 820 high it's the small one from the start |
| Pins and tabs | Settings' groups: white cards with lines between rows |
| Address | a pill in the middle of the page's bar; with the toolbar hidden, and out over the page, the browser's address bar at the bottom of the phone, over the end of the list |
| Taskbar | the button of all apps (the Library), the spaces (one without a sign: its letters on a disc of its color), +; favorites as its apps in the middle; the clock at the end |
| Mini player | the Now Bar: a dark pill, one behind another |
| Command bar | the Finder: a sheet with the field at its foot and what's found in a card over it |
| New Tab | the home screen: a clock, the pins as apps, what was archived in a card, the Finder's pill low down |
| Menus | the drop-down list: large rows, no line round it |
| "+" | the quick panel's tiles: a round sign over a name |
| A folder's card | a folder of the home screen, its search under its apps |
| Site panel, quick controls | the quick panel: tiles, and wide pills for what's on or off |
| Questions | a dialog at the bottom, its answers as words side by side |
| Notice | a notification's card from the top |
| Toast | a dark pill low down, its one button white |
| Settings | the tablet's own: a colored sign for each place in groups, the search under them |
| Library | My Files, its places by color; its Spaces are the recent apps, each card with its sign and name over it |
| Create a Space | the first pages of a new phone: a large name, a small picture, the next step as a wide pill low down |
| Edit Theme Color | the color sheet: the plane in a card, the palette's pills under it |
| A preview, Quick Tab | a pop-up window with a handle |
| Icons | drawn for Margin: a grid of 24, lines of 1.9, a soft fill inside (icons/SOURCES.txt) |

## Kept apart from Material

The two share a phone. Here there's no tonal ground, no floating action button, no ripple, no pill behind an icon alone; cards
are plain white on gray, names large and in the middle, and the search and the answers at the bottom.

## Different on purpose

- The guidelines want words alone for tabs at the bottom, five at most. Margin's spaces have signs and can be many, so each is
  its sign, the one in front on a pill (its name is the large one over the list); when they don't fit, the others are dots.
- Rows are 40 high, not the phone's 56 and more: they're for a pointer, and a list of tabs is long.
- Clear, in a list's heading, and a page's Back stay at the top, where the thing they act on is.
- With a picture or a color of the space's own as its background the large name doesn't shrink: it would need a ground under it.
- The first pill of the taskbar is as wide as the list over it, but never under 196 (240 with five spaces or more): a space stays
  large enough to hit beside the narrowest list.
- In a page under 480 wide Settings keeps both its columns, the places as their signs alone, whole again while one is looked for.
