# Duolingo: what it's after

The language app's own look, as its site and its app draw it: a white ground, lines two pixels thick, bright flat colors, and
things to press that stand on a darker edge and sink onto it. Nothing here is theirs: no mascot, no character, no sign, no
picture, no letter face of theirs. Every sign in `icons/` is drawn for this theme.

## Where the facts come from

Read on 2026-12-29 from the style sheets of <https://www.duolingo.com/> as they were served (sizes, colors, motion). Its own
pages about the same things: <https://design.duolingo.com/> (color, type, buttons), <https://blog.duolingo.com/>.

| What | Theirs | Here |
| --- | --- | --- |
| Main button | 50 high, corners 12 (16 for some), 700 15 px capitals 0.8 px apart, an edge of 4 px under it, pressed 4 px down with the edge gone, brighter under the pointer | `.d-btn`: 42 to 46 high, the same edge, the same way down |
| Second button | white, a 2 px line, 2 px of edge, blue letters | `.d-btn.plain` |
| A button that can't be pressed | gray, gray letters, already down | the same |
| Card | a 2 px line, 4 px at the bottom, corners 12 | the page, the cards, the lists |
| Chosen card or menu row | `#ddf4ff` ground, `#84d8ff` line, `#1899d6` words | `--pick`, `--pick-line`, `--key`, worked out of the accent |
| List | corners 14, a 2 px line round all of it and between the rows | Library, Settings |
| Popover | corners 15, a 2 px line, a turned square of 14 px as its arrow | menus, hints |
| Dialog | corners 16, 24 px inside | the question, Quick Tab |
| Check box | 20 px, a 2 px line, corners 5 | Settings |
| Progress | a gray track, a green bar with a light stripe on it, both fully round, 0.4 s | loading, downloads, the ring round a coin |
| Answer bar | from the bottom edge, 0.2 s, `cubic-bezier(.35, 1.8, .35, .83)` | the toast |
| Pop | from nothing to full in 0.3 s | `duolingo-pop` (a smaller start: things here are larger) |
| Type sizes | 13, 14, 15, 17, 19, 25, 32, 48 | close to them: 13 to 19 for words, 20 to 46 for titles |

## Colors, light and dark

Theirs by name: Owl `#58cc02` / `#93d333`, Tree Frog `#58a700` / `#79b933`, Macaw `#1cb0f6` / `#49c0f8`, Whale `#1899d6`,
Cardinal `#ff4b4b` / `#ee5555`, Fire Ant `#ea2b2b` / `#d84848`, Bee `#ffc800`, Camel `#e7a601`, Fox `#ff9600` / `#ffab33`,
Guinea Pig `#cd7900` / `#d79433`, Beetle `#ce82ff`, Snow `#ffffff` / `#131f24`, Polar `#f7f7f7` / `#202f36`, Swan `#e5e5e5` /
`#37464f`, Hare `#afafaf` / `#52656d`, Wolf `#777777` / `#dce6ec`, Eel `#4b4b4b` / `#f1f7fb`, Sea Sponge `#d7ffb8`, Walking
Fish `#ffdfe0`.

Three of them are changed, all so that words can be read (4.5 to 1):

- White on Owl is 2.1 to 1. Words on a bright color are that color's own deepest shade, which is what their dark mode does.
- Wolf on white is 4.4 to 1: here `#6b6b6b`.
- Blue words on the pale blue are 2.8 to 1: `--key` is the accent, darker (lighter in the dark).

## Letters

Their face isn't free. Nunito (SIL Open Font License, `fonts/OFL-Nunito.txt`) is the nearest free one: round ends, the same
wide `o`, the same open `a`. 700 for what's read, 800 for names, titles and buttons. Capitals only on buttons and the two small
words over a list, as theirs.

## What stands for what

- The space's name is a unit's banner, in the space's color, one line of 32, its menu the button at its end.
- Favorites are the path: coins that wind, in the units' six colors; the one in front has the ring.
- The sidebar's rows are its left menu: what's in front is pale blue in a blue line.
- The page's head is a lesson's: the way back, the address where the bar is, the counters (tabs, playing, downloads), which
  only ever count what's there.
- The command bar is an exercise: the field, answers as cards, and the green button that does what Return does.
- The toast is the answer bar.

- Clear on Today's line is the end of a lesson: a few flat pieces fly off the button, once, for half a second. Only that press
  does it (not a last tab closed, not a space that's empty), and not with Reduce Motion.

Left out on purpose: streaks, points, hearts, reminders and anything else that asks to come back.

## Its own options

- **Button color**: green, blue, purple, orange or the space's. The edge and the letters follow (letters in the color's deepest
  shade, white on a dark space's color).
- **Favorites' path**: winding or straight.
- **Counters over the page**: on or off.
