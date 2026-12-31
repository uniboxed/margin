# Teenage Engineering, how it's drawn

Like Teenage Engineering's instruments: a small machine you could hold, with square keys on a strict grid, a black display, tiny
lamps and one orange knob. Every key, sign and drawing is Margin's own; none of theirs is copied, and nothing here is official.

**One rule.** Three materials, each with one meaning. The **machine** (gray tiles, a dark hairline between each two, keys that
stand up by one edge of light) is whatever is pressed. **Glass** (black, thin letters, a scale) says what is on: the page, what
plays, what's typed, what just happened. **Paper** (a printed card with a drawn side) is what floats: menus, questions, cards.
Orange is for what's on, and for the one knob.

## What it's modelled on

Seen and measured on their public pages on 2026-12-29:

| Here | There |
|---|---|
| The tiles and their hairlines, round caps in square tiles, the speaker's holes, the four controls and the numbered groups | the OP-1 and its guide's layout page: https://teenage.engineering/products/op-1, https://teenage.engineering/guides/op-1/original/layout |
| Dark square pads with a figure in the corner and a lamp, light gray plastic, the orange knob, figures in segments | the EP-133: https://teenage.engineering/products/ep-133 |
| Two reels, a counter, tape that runs while it plays | the OP-1's tape and the TP-7: https://teenage.engineering/guides/op-1/original/tape-mode, https://teenage.engineering/products/tp-7 |
| The black machine in dark | the OP-XY and TX-6: https://teenage.engineering/products/op-xy, https://teenage.engineering/products/tx-6 |
| Settings' numbered index, black bars for its parts, the card with a drawn side | the EP-133's guide: https://teenage.engineering/guides/ep-133 |
| The Library's parts list, name and number under a tile | their store: https://teenage.engineering/store |
| The theme's page in the store: light headline in the middle, short text, an orange link, bands of gray and black | any product page, as https://teenage.engineering/products/op-1 |

Their pages are set in a light neutral grotesque of their own (weights 100 and 300), lowercase, nothing spaced out, no round
corner anywhere, on `#e5e5e5`, `#f0f0ef`, white and black with ink `#0f0e12`; links are a plain orange or blue word.

## Measures

| What | Size |
|---|---|
| Words | Inter Tight: 13/18 rows and menus, 14/20 text, 17 light for the page's name on the display, 19 to 44 light for a title; 420 at rest, 500 to 550 for a name in front, 300 when large |
| Labels on the machine and the glass | Jura 600 for 12 px track numbers (01, 02) and 11 px key numbers, Jura 500 for labels at 11 or 12 px |
| Figures on a display | DSEG7: the time and a count; nothing else |
| The body | 6 round the machine and between it and the page; its corners 6, out over the page 12 |
| Tiles | one hairline apart: the top row 40, the display 80 (62 without its day and time), a pad 50, a row 30, the player 44 and with the pointer on it 79, the foot 88 with the knob, 40 with the fader |
| Keys | 3 to 5 inside their tile, corners 4 or 5, or round; pressed they go down 1 at once |
| The knob | 46 across; the spaces on an arc of 58 by 50 round it, 44° apart at most, 200° in all; nine and more are dots over 236°. Only docked, 249 across and more, in a window 820 high and more: else the list has the room and the spaces are one row, a fader under them with its cap at the one in front |
| Paper | no round corner, a line of 1, a side drawn 5 deep to the right and down |
| Hairlines | 1, `--seam` between tiles, `--k-line` between rows |

## Colors

Body `#bdbcb7` and `#0b0b0c`, tiles `#dddcd8` and `#1c1c1e`, keys `#eeedea` and `#2c2c2f`, pads `#2d2c2f` and `#434347`, paper
`#f4f3f0` and `#202022`, glass `#0c0b0e` in both. Ink `#121114` and `#ededeb`, quiet words `#53514d` and `#a5a5a2` (at least
4.5 : 1 on what they stand on). Orange `#ff4b14` with dark ink on it; as a word `#ad3208` and `#ff8a5c`. A lamp says one thing by
its color: orange in front, blue under way, green playing, ochre away from its address, dark at rest, a ring when asleep.

## States

Under the pointer a key is a little lighter, pressed it's down and darker; the row in front is a key that stands up, its number
orange and its lamp lit; in a menu, the command bar and Settings the chosen line is turned round (ink on paper, light on glass);
a key's focus is a ring of 2 in dark orange; what can't be used is dark or half strength.

## Motion

A key goes down at once. The knob's pointer runs to the next mark in 220 ms, a little past it and back. Lamps switch, they don't
fade. Reels turn only while something plays or opens, the needle runs along the scale only while a page loads. A card comes up or
down 6 to 14 px in 100 to 170 ms. With Reduce Motion nothing turns or runs.

## To choose

| Option | Choices |
|---|---|
| Body | Gray; Black, in light and dark alike, on the same table, as their black machines; In the space's color, the tiles in a quiet tint of it |
| Knob | In the accent color; White; Black; In the space's color |
| Display | Black glass; Gray LCD, dark figures on gray green, as on a pocket calculator |

A space's own background or picture is the table the machine stands on: it shows round the machine, never under its words.

## Fonts

Inter Tight, Jura and DSEG7 Classic, all under the SIL Open Font License 1.1 (`fonts/SOURCES.txt`).
