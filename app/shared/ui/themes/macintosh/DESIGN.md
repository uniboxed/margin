# Macintosh

One small black and white screen of 1984, all of it in one window: a menu bar, a patterned desktop seen as joints of 6 px, and small windows standing on it. The tabs are a folder's window, the page is the document in front. Drawn for Margin from measured pictures of System 1.1 (guidebookgallery.org/screenshots/macos11) and Apple's own guidelines of the time (dev.os9.ca/techpubs/mac/HIGuidelines); nothing of Apple's is in it: no logo, picture, sound or face.

## One bit
- Two values: ink `--blk` `#000000` and paper `--wht` `#ffffff`. At night they change places. Nothing between: no gray, no see-through, no soft shadow, no smoothing.
- Where another theme has a gray there's a pattern, a stripe or a dotted line. The patterns (`--p-…`) are gradients of whole points, 2 to 8 px wide. The desktop at night is every fourth point, or it would shimmer.
- **Black means chosen**, never "under the pointer". The pointer gets a dotted frame inside the thing, a press a frame of two points, the keys a frame of one. Menus are the exception: there the pointer is the choice.
- **Stripes on one title bar at a time.** A preview, a folder's card or the space editor opens: the page's bar goes plain and loses its boxes.
- Can't be used, or asleep: every other point (`--thin` over a picture, `--dim-word` in a word).
- Color comes only from pages, photographs and films, and from an accent or a wash someone asks for in the theme's options.

## Type
Carouge, drawn for this theme, three faces on a grid of points, so 1 point is 1 px: only 16 px (weight 400 for rows and text, 700 for titles, menus, buttons and folders) and 12 px (weight 300: names under pictures, facts, small notes). Lines 14, 16, 18 or 20 high, always whole. Kerning, ligatures and made-up bold are off.

## Sizes
- Menu bar 20, joints 6, title bars 18, the page's bar 26 with its double line, rows 24 (`--k-row`), favorites 58 (`--k-tile`), pictures 16 and 32, scroll bars 16.
- Push buttons 20 high, 59 wide at least; the ring round what Return presses is 3 px, 1 px away. Check boxes 12.
- Corners are steps cut with `clip-path`: 2, 1 on a push button; 5, 3, 2, 1, 1 on the player and the ring. Everything else is square.
- A window: a frame of 1 and a shadow of 1. A question: 1 black, 2 white, 2 black. A menu's shadow begins 3 px in.
- Every length is whole and even where something is centred in it; a box that sizes itself is rounded (`round()`).

## What each surface is
| In Margin | Then |
|---|---|
| The menu bar: File, Edit, Space | the menu bar; each opens a menu Margin has (+, the tab in front, the space) |
| Sidebar | a folder's window: title, a line of facts ("Tabs: 13", "Pinned: 2", "Folders: 3"), its scroll bar always there |
| Favorites | a folder seen by icon |
| Spaces | the window's bottom scroll bar, a box for each space between its arrows. In a narrow sidebar the arrows sit above Library and New. With Ask, the five keys share a row below the spaces. The window still resizes from its edge |
| A space's color | its desktop pattern: eight colors, eight patterns |
| Page | the document in front: close box (closes the tab), title in six stripes, zoom box (puts the sidebar away) |
| An empty space | the bare desktop; the zoom box waits at the end of the menu bar |
| Command bar, Quick Tab, New Tab | the Open box |
| Player | a desk accessory: black at its head, its corners off, keys on a pattern |
| Questions | an alert: a sign, Cancel ringed when the other one takes something away |
| Settings | the Control Panel: sections as pictures, framed cells on a black board, check boxes with a × |
| Library | a folder by name; its spaces are windows on the desktop |
| Loading | the wristwatch, its hand in quarters; a track with a step going along it |
| Easel | a paint program: tools in two columns at the left |

Later than 1984, and here because Margin needs them: the zoom box (1986), pop-ups and submenus (1987), the column of sections in Settings, tooltips.

## Icons
Own ones on grids of 16 and 32, lines of 1 px. A site's picture is grayed, made black or white and laid over the paper by difference so it turns over with its row and at night. In favorites and rows, a check pattern gives the middle tones of the tile enough contrast with a dark or a white sign. Elsewhere `--bit-pic` cuts at a light gray to keep white signs visible. A space's or a folder's sign in color (`.mac-sign`) gets a pattern of four steps first, so its grays stay.

## Motion
In steps, never a fade: a menu's line blinks once and the menu is gone, the sidebar comes out in nine steps, a new thing's outline runs, the watch's hand goes round in quarters. Spaces slide by whole points while the desktop stands. With Reduce Motion nothing moves; the watch and the tracks stand still, filled.

## Its options
Screen (white, a phosphor's blue-white, a 1989 portable's), Desktop pattern (each space its own, or one for all), Icons (black and white, or in their colors): `ui/theme-own-options.ts`.
