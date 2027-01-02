# Transit Map, how it's drawn

A city's transit map, and its stations' signs. The sidebar is the map: the space is a line, what's in it are its stops. All that
stands over the map or the page is a sign.

**One rule.** Three materials and no more. The map's *paper* is light or dark. A *sign* is black with white words in both, a band
of the line's color along its top. A *line* is a strong color with white stops. What's chosen turns the other way round: a black
plate on paper, a white one on a sign. No glass, no tint of a tint, no gradient but a line.

## Measures

| What | Size |
|---|---|
| Type | Barlow: 500 for text, 600 for names, 700 for a station's own (the space, a notice's heading). 14/20 in lists, 15 on a sign's rows, 19 a sign's title, 26 the board's. Italic for one thing: the river's name |
| The window's sign | 46 high across the whole window, the band 4 of it; a badge 26, the name 20 |
| The line | 6 wide, its middle 20 from the sidebar's edge; a branch 13 beside it, joined at 45° |
| Stops | a ring of 12 (black, white inside), 16 with a dot in the line's color for the one in front; a pin that sleeps is a tick |
| Rows | 26; 23, 20.5 and 18.5 as tabs add up (an option), no gap between them |
| Signs | corners 6, a hairline round them, the band 5; buttons 30 high with corners of 4, a plate for a pictogram 26 to 32 |
| Icons | our own pictograms: solid shapes and strokes of about 2 with cut ends, arrows of 2.3 with mitred points |

## Colors

Paper `#f7f7f4` and `#181b20`, 5 % of the space's color in it. Signs `#14171b`, a second black `#2a2f36` for a field or a button.
Yellow `#ffc917` is the way out and what the keys are on; amber `#ffc94a` is a display's light (times, what plays, a toast); red
`#d6262b` deletes or closes; the river `#cbe3f1` / `#1c3a4c`. Each tab's part of the line has its site's color (an option).

What's written on a line's color is white or black, whichever reads better on it. A light line (a yellow one) has a thin darker
casing on light paper, as on a printed map; no other has one.

## States

Under the pointer a plate comes and goes at once; pressed, a darker one. A sleeping tab's stop is gray, one that changed is
yellow, one that loads blinks. The keys' focus is a ring of 2: yellow on a sign, blue on light paper. Can't be used: 40 to 45 %.

## Motion

A sign is lowered 10 px in 140 ms, a display rises as far, a list is there at once. While a page loads a white train runs along the
band; an app that opens has one on the line under its name. Three arrows run on the display while something plays. With Reduce
Motion the train and the arrows stand still and nothing is lowered.

## What each surface is modelled on

| Surface | Model |
|---|---|
| The window's top | the sign over a platform: line badge, station, "→ to", a clock, three round signs for the window |
| Sidebar | a transit map: favorites are interchanges across the line, folders its branches, Today is the river it crosses, New Tab a stop still planned |
| The spaces, below | the map's key: a round badge to each line |
| Command bar, Quick Tab, New Tab | a journey planner: From, To, and what it finds |
| An empty space | the whole network, its lines at 0°, 45° and 90° only |
| Menus, the site's card, the space editor | a hanging sign, white pictogram plates on it |
| Library | the departures board: sections as stops of a line, a row to a page, its site at the right, days in yellow, the way out at the head |
| Spaces, a folder's card | strip maps, as over a carriage's doors |
| Create a Space | a line under construction: dashed, a stop to each thing asked |
| Settings | a station's directory sign and, beside it, a printed notice |
| Notices, a theme on trial | black on yellow, as for works |
| Player, toasts, what opens | the display in a carriage and on a platform |
| Split view | two platforms: a white capsule joins them, as an interchange does |
| Theme store | a corridor's posters, framed in white |
| Edit Theme Color | a sign with a round badge to each line; strength and grain are lines with a stop where they stand |
| Easels | a map's sheet with its grid, its notes labels with a line's color at the head |
| Boosts | a narrow sign, the color's field a piece of map with two stations on it |

## How its rules are written

Each is under the theme's class, so nothing of it reaches another theme's window beside it in a slide. Most say `:where(.crowd)`,
which adds no weight: a rule wins or loses as if the class weren't there. What hangs on the window's own state has it on the
same element (`.m-dragging:where(.crowd) …`).

## What's ours

The icons, the network behind an empty space and every sign are drawn for Margin. Nothing here is an agency's: no roundel, no
bullet with a line's letter, no map or station that exists. Type: `fonts/OFL-Barlow.txt`.
