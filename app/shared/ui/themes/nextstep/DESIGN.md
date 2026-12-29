# NeXTSTEP: the design

A gray workstation of 1989 to 1997. Four grays, one black line and two bevels of whole pixels, light from the top left; colour is in the pictures and in the
workspace behind, nowhere else. The window is a small workspace with separate things standing on it: a menu, a player, a File Viewer, the page, a Dock.
What the real system never had is marked *own*: it's made from its pieces. All pictures, icons and digits are drawn for Margin; none is the system's.

## Measures
| | |
|---|---|
| Type | Aileron (CC0, a free Helvetica): 13 px words, 12 px status, 11 px under Settings' pictures, 18 px headings and big fields; bold only in title bars and column titles. Liberation Sans ("Workspace Sans") for what it lacks |
| Grays | `#000 #555 #aaa #fff`; second words `#333` (`#555` is 3.2:1 on the gray, so only for what isn't available) |
| Workspace | the space's hue at the slate's depth: OKLCH L 0.46, chroma to 0.055; dark L 0.27, to 0.045. Nothing else takes the space's colour |
| Title bar | 23 px with its black lines; keys 15 × 15, 4 px in |
| Resize bar | 9 px, notches 28 px from its ends |
| Menu | 114 wide, title 21 px, cells 20 px |
| Rows | 22 px, 16 px icon (real: 15, too low to hit) |
| Keys | 24 px high; navigation 26 × 24 |
| Fields | 2 px `#555` top and left, white bottom and right; 24 px, 32 px in Find or Open |
| Scroller | 18 px and a line, always at the left; both arrows below; no knob when nothing scrolls |
| Dock | tiles 64 × 64, touching, 3 px from the edge. Over the page they fill the width of each column |
| Between things | 8 px of workspace |
| Corners | square; round (5 px) only on the white plate of a chosen place |

**Bevels** (four hard lines): raised is white at the top and left, then `#555` inside black at the bottom and right. Sunken isn't its mirror: `#555`, then
black at the top and left, white at the bottom and right.

## States
- **Chosen**: white with black words, in dark too. **In front**: the one black title bar on the whole screen; a panel over a window turns that window's bar `#555`;
  another app in front turns every bar gray.
- **Under the pointer** (*own*; the real one had none): a row rises by one bevel; a key gets a white and gray grain. **Held**: white and sunken, in one frame.
- **With the keyboard**: the grain on keys with a sign, an inner line of 2 or 3 px on rows and keys with words.
- **Not available**: the words go `#555`. **Default**: ⏎ on the key, at the lower right. Never on one that deletes.
- **Asleep**: the icon paler. **Not open** in the Dock: three dots.
- **Dark** (*own*): the CD player's slate spread over everything; the same bevels.
- **Motion**: none, or steps (the disc, the recycler). Spaces slide as a whole window, as in every theme. With reduced motion the disc stands still.

## What each thing is modelled on
| In Margin | There |
|---|---|
| The bar's buttons | the main menu, a column of words ([desktop](https://guidebookgallery.org/pics/gui/desktop/full/openstep42.png)) |
| The sidebar | the File Viewer, one shelf of spaces without names, Ask beside it while it scrolls; out over the page the menu is folded to its title ([File Viewer](https://guidebookgallery.org/pics/gui/system/managers/filemanager/openstep42.png)) |
| Favorites, clock, Archived Tabs | the Dock; its recycler |
| Player | [CD Player](https://guidebookgallery.org/pics/gui/applications/multimedia/cdplayer/openstep42.png), beside the menu in a roomy window, otherwise a strip under it with its well and the key at work, the rest folded under them |
| Command bar, the empty page, a quick window | the [Finder panel](https://guidebookgallery.org/pics/gui/system/features/search/openstep42.png) ("Find or Open") |
| Menus | the main menu's lists: a black title, raised cells, single letters for keys |
| Settings | [Preferences](https://guidebookgallery.org/pics/gui/settings/appearance/openstep42-1-1.png): a scroller of pictures, framed groups, pop-ups, checks |
| Library | a File Viewer window: its places in the first column of a sunken browser |
| Space editor, a site's panel, colours | the Inspector and the Colors panel |
| A question | the attention panel: an empty black bar, a picture, an etched line, words centred ([Log Out](https://guidebookgallery.org/pics/gui/startupshutdown/logout/openstep42.png)) |
| A folder's card | the next column of the [browser](https://guidebookgallery.org/pics/gui/interface/dialogs/openfile/openstep42.png) |
| Loading | the spinning disc on the workspace; an app that's opening: its Dock tile white, its picture faint |

Rules from [OpenStep User Interface Guidelines, 1996](https://www.gnustep.org/resources/documentation/OpenStepUserInterfaceGuidelines.pdf); sizes checked against
[GNUstep's drawing code](https://raw.githubusercontent.com/gnustep/libs-gui/master/Source/GSThemeDrawing.m).

## How it's put together
- `look.css`: the tokens (`--n-*`), the panels' kit (`.nx-key`, `.nx-ret`, `.nx-pop`, `.nx-check`, `.nx-field`, `.nx-box`, `.nx-scroll`, `.nx-strip`, `.nx-place`), the pictures as `--p-*`.
- Its shapes (`packages.ts`): `side`, the Dock; `lid`, the page's title bar; `cards`. Out over the page both are rows of the sidebar.
- Options (`theme-own-options.ts`): Workspace, Display (MegaPixel: every colour through a table of four grays, so **a new colour here needs its line in `GRAYS`**), Dock.
- The workspace's colour is worked out twice, in `look.css` and in `theme-grounds.ts`: change both.
