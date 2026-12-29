# Nothing OS, how it's drawn

Like Nothing's phones: a dot-matrix display and the instruments that carry one, a black or a white face, widgets on it, and one red light.
Every letter, sign and widget is Margin's own drawing; none of theirs is copied.

**One rule.** What's read at a glance is made of dots: a space's name, the time, a count, a title, every sign. What's read as
words is a plain grotesque: rows, addresses, help, buttons. Red is one dot at a time: the row in front, the page loading, a switch
that's on, the button that goes. What's chosen in a list is turned round, white on black in light and black on white in dark.

## Measures

| What | Size |
|---|---|
| Dots | Margin Dots, five by seven round dots to a letter, ten dots to the em: 15 px for a small word (status, a day, a heading), 20 for a title and the space's name with little room, 30 for a name or what's typed (dots 3 apart), 40 for a page's title (4), 100 for the clock (10). Always one of these, so the dots stay round |
| Words | Hanken Grotesk: 14/20 rows and text, 15 in the command bar and for a setting's name, 13 and 12 for quiet words; 450 at rest, 500 to 650 for names and buttons |
| Signs | nine by nine dots, 18 px (dots 2 apart); 13.5, 27 and 54 where they're smaller or larger, never between |
| Unlit dots | the field behind a display, 3, 4, 6 or 10 apart as its letters are, so a lit dot stands on an unlit one |
| Ground and gaps | 10 from the window's edge, 8 between two widgets, 5 to 8 inside one |
| Corners | half a control's height for whatever is pressed; 18 to 28 for a widget; the page 22 |
| Rows | 34 in the sidebar, 32 in a menu, 44 in the command bar, 48 in the Library; favorites 52 round |
| Lines | one hairline round a widget; a line of dots between two parts of one; no shadow but under what floats |

## Colors

Ground `#e3e3e5` and `#000`, widgets `#fff` and `#141416`, words `#0b0b0c` and `#f2f2f3`, quiet words `#5b5b60` and `#a3a3a9`
(at least 4.5 : 1 on every face, on a chosen row too), hairlines `#cfcfd4` and `#2f2f33`, red `#d71921` (as words `#c2131b` and
`#ff6066`). A space's color tints the ground by 2 % and is the dot on its card and in its editor; an option makes it the red
dot's too. On a space's own colors or its picture the ground shows between the widgets, which stay black or white.

## States

At rest a face and a hairline; under the pointer a gray 5 to 8 % over it; pressed darker, or turned round for a round button; a
key's focus a ring of 2 in the words' color; asleep, quiet words and the icon at half strength; loading, three dots at the
row's end; dropped on, turned round; can't be used, 45 %.

## Motion

Lights, not movement: a wave runs out through the rings of dots while something opens, a lit dot runs along five while Margin
itself starts, a red light runs along the page's top edge while it loads, the meter's columns go up and down while something plays. A menu or a card comes in 140 to 200 ms from 94 %
of its size and goes in 90. A switch's dot takes 180. With Reduce Motion nothing runs and nothing grows: what's under way is a
row of lit dots.

## What each surface is modelled on

| Surface | Model |
|---|---|
| Sidebar's head, Library's head | a two-line character display: the status small above, what matters large below. Under 240 across, out over the page and in a window under 820 high the sidebar's is one line, the name and how many are open |
| Favorites, the site's panel | the round keys of a pocket instrument |
| Pins and today's tabs | a widget each, a plain list in it |
| Player | a line with its picture and its words; with the pointer on it, its buttons and a level meter: sixteen columns of dots; more than one, the next one's edge shows over it, and open they are one tall widget |
| Command bar, Quick Tab | a till's or a synthesizer's display you type on, its answers under it |
| New Tab | a station clock made of lamps, dark lamps and all |
| Window's buttons | three indicator lamps that come apart into their signs |
| A file coming in | a line of lamps lit as far as it is, and a ring of twenty round the Library's key |
| Loader | rings of lamps, as a test picture for a round display |
| Settings | an instrument's setup menu: the name of the page on the display, a switch or a knob to a line |
| Library's Spaces | a board of instruments, each with its name on its own display |

About such displays: [dot-matrix displays](https://en.wikipedia.org/wiki/Dot-matrix_display), the
[HD44780's five-by-eight characters](https://en.wikipedia.org/wiki/Hitachi_HD44780_LCD_controller) and
[flip-disc displays](https://en.wikipedia.org/wiki/Flip-disc_display).

## What's ours

The letters (`fonts/margin-dots.txt`) and the signs (`icons/icons.txt`) are drawn for Margin, dot by dot, and made into a font and
an icon file by `scripts/dots-drawings.ts`. No company's widget, logo or letters were copied. Hanken Grotesk is Alfredo Marco
Pradil's, under the SIL Open Font License.

## Not to do

No space's color as a fill. No red word where nothing is wrong, no second red dot in a list. No letters made of dots under
15 px or for a sentence. No square dot, no pixel edge, no glow, no letter-spacing, no words in capitals only. No field of dots
behind plain words.
