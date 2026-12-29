# Windows Phone (`metro`)

What it's drawn from: Windows Phone 7 to 8.1. Everything here is drawn anew for a browser; no icon, tile or font of
Microsoft's is in it. Words from Microsoft's own pages are linked; what's marked *seen* is how the phones looked, not
something their pages say.

## The idea

Content, not chrome. Type does the work of boxes and lines; a word that runs off the edge says there's more that way.
Flat color, no shadow, no gradient, no round corner but the application bar's circles.

## Facts it keeps to

- **Type** ([theme resources](https://learn.microsoft.com/en-us/previous-versions/windows/apps/ff769552(v=vs.105))): on a
  480 px wide screen 18.7, 20, 22.7, 25.3, 32, 42.7, 72 and 186.7 px. Titles semilight, words regular, small words in a
  subtle color. Margins 12, strokes 3.
- **Color** ([themes](https://learn.microsoft.com/en-us/previous-versions/windows/apps/ff402557(v=vs.105))): a black or a
  white page and one accent. There's a contrast pair, the page's opposite, for what has to stand off it, and a chrome
  color for the bars.
- **Application bar** ([guidelines](https://learn.microsoft.com/en-us/previous-versions/windows/apps/ff431813(v=vs.105))):
  72 px high, in the chrome color, up to four round outlined buttons, "…" at its end, a list of words that rises from it.
- **Tiles** ([guidelines](https://learn.microsoft.com/en-us/previous-versions/windows/apps/hh202948(v=vs.105))): small,
  medium, wide; a white sign on a flat color, never gradients, bevels, shadows or round corners.
- **Panorama** ([guidelines](https://learn.microsoft.com/en-us/previous-versions/windows/apps/hh202912(v=vs.105))): the
  title moves slower than what's under it; the next page's edge shows.
- **Waiting** ([indicators](https://learn.microsoft.com/en-us/previous-versions/windows/apps/hh202884(v=vs.105))): at the
  top of the screen. Five dots, quick at the edges and slow in the middle (*seen*).

## Its values

| | |
| --- | --- |
| Font | Selawik (free, the same widths as Segoe UI): light 300, regular 400, semibold 600 |
| Sizes | 14 small · 15–17 words · 20 rows · 25 · 28–32 headings · 38–50 titles · 72 a page's name |
| Case | Lower case for names, titles, buttons; sentences and what a person typed stay as they are |
| Grid | 14 pt from the sidebar's edges; tiles 6 apart; rows 36 high, 54 where there are two lines |
| Strokes | 2 on boxes, buttons and circles, and round the pane in front; 3 round the tile, color or space chosen |
| Corners | 0. Circles only for the bar's buttons |
| Page | `#fff` / `#000` |
| Chrome | `#dedede` / `#1f1f1f`: the bar, the "+" list, the site's panel, notices, questions |
| Accent | the space's color: `--fill` darkened until white is read on it, `--accent-ink` darkened or lightened until it's read on the page |
| Tiles | accent, `#d80073`, `#c04a00`, `#008000`, `#6a00ff`, `#007674`, `#0050ef`, by turns |

**States.** Under the pointer: a gray band from edge to edge. Pressed: the accent, or the button turned inside out, and a
slight tip away from the finger. In front: the accent's ink, regular where the others are light. On a space's own colors
the accent isn't read, so the one in front is semibold. With the keys: a 2 px stroke in the page's ink. Off: half as strong.

**Motion.** Ease out hard, `cubic-bezier(.1,.9,.2,1)`, 160 to 340 ms, `transform` and `opacity` alone. Lists rise 18 px;
menus swing down on their top edge; bands fall in from the top; a pressed tile tips 8°. With Reduce Motion nothing moves.

## What each part is modelled on

| Part | On the phone |
| --- | --- |
| Window's buttons | a phone has none: three flat squares at the row's end, thin signs, close last and red under the pointer. Too narrow for all seven, Back, Forward and Reload have a row of their own |
| Space's name | a panorama's title, the next spaces' names after it; a long one runs off the edge, without an ellipsis. Under 240 across, out over the page and in a window under 820 high it's one line of 25; narrow or out over the page, without the others' names; under 240 its menu, …, stands beside it |
| Favorites | live tiles: one medium, two small, a wide one; small ones alone, four across, when it's narrow, and all in one row out over the page |
| Tabs and pins | the app list's words, without icons; a folder is a jump list's square |
| Address, spaces, Library, + and … | the application bar, at the bottom. The spaces are one row of signs, a tile of its own color for one without. More than fit are small squares, the one in front whole; the Library's circle fills from its foot while something downloads |
| A download | a flat tile over the bar, a line of the accent along its foot |
| What plays | a speaker at the row's end, or in the tile's corner; crossed out while it's muted |
| Player | a wide tile over the bar, 56 high |
| Command bar | the search page: the accent, a white box, large words; the picked one a white band |
| New tab | the start screen, with the list beside it as the panorama's next page |
| A row's menu | the context menu, in the contrast pair (*seen*) |
| + menu, site's panel | what rises from the application bar |
| Settings | a pivot: small capitals, then the pages' names, the one shown first; under a setting's name what it's set to, large, and what it does, small; switches with On or Off beside them (*seen*); a box to search at the top |
| Library | a hub: a row of tiles, the name of the chosen one large under it |
| Create a Space, a space edited | a form's page: label over a square box |
| Question | the message box: a band across the whole screen, the rest dimmed (*seen*) |
| Toast | an accent band at the top, its button outlined in white |
| Notice | a block flush in the page's corner, in the chrome color with the accent down its start: it stays, so it leaves the page's top free |
| Opening, minimized, elsewhere | an app's splash: its icon on a tile, large words, the dots |
| Link's preview | a page over the page, the bar at its top |
| Edit Theme Color | the page of accent colors: square on square, in the chrome color |
| The icons to choose from | a list that rises from the application bar |
| Media, Downloads, Easels, Boosts, Link Routing | lists under the hub's large name; what to show of them a pivot at the foot |
| Theme store | the phone's shop: a large title, the groups a pivot, square pictures |
| Easel | a bare page; its tools the application bar |
| A theme tried | a toast that stays |
| Icons | drawn for this theme on a 24 grid with 2 px strokes, square ends and flat fills |
