# 8-Bit

A calm console role-playing game's menu screen, used as a window for the web. Not one game's: the grammar they share.

## What it's built on

- A console of the time drew everything from tiles of 8 × 8 dots on a screen of 256 × 240, a tile in at most four colors, one
  of 16 × 16 dots sharing a palette ([NESdev: attribute tables](https://www.nesdev.org/wiki/PPU_attribute_tables),
  [nametables](https://www.nesdev.org/wiki/PPU_nametables)). So: rows of 32 pt (two tiles), icons on 12 × 12 dots in an ink and
  one or two colors, shade by checkerboard, no gradients.
- Its menus are windows of tiles, described by a height and a width in tiles, a place, a line spacing and whether they have a cursor
  ([Dragon Warrior's menu data](https://datacrystal.tcrf.net/wiki/Dragon_Warrior/ROM_map)). So: every surface is such a window, and
  what's chosen has a ▶ beside it, never only a color.
- The icons' second colors are from the PICO-8's sixteen (#ff004d, #ffa300, #ffec27, #00e436, #29adff, #ff77a8, #ffccaa).

## The grid

- Frames, headings, sprites: 1 dot = 2 pt. Words and icons: 1 dot = 1.5 pt (3 pixels on a Retina screen). Small labels: 1 pt.
- A frame is 2 pt of ink with its corner dots missing. A window of the menu has a second line 2 pt inside it.
- Row 32, menu row 28, choice 34, key 28 to 32, slot 40. Gutter for the ▶: 20 to 24.

## Type

| | Face | Size |
|---|---|---|
| Names of windows and spaces, what's typed | Ark Pixel | 20/24 to 28 |
| Everything read | Ark Pixel | 15/20 |
| Headings of lists, counts | Press Start 2P, capitals | 8/12 |

One weight. No letter is made bold or slanted by the browser (`font-synthesis: none`), no joined letters.

## Color

- Day: cream paper (#f3eee2, windows #fffdf6), violet ink (#2b2340). Night: violet (#1d1b36, windows #151331), and what floats is deep
  blue (#151240) with a white second line.
- The space's color: the plate its name stands on (held at a lightness of .5 at most, so white reads on it), the ▶, the chosen row's
  wash, the hills. Danger is #b0133a, at night #ff8fa8.
- "Palette" in the theme's options turns every paper, ink and line (chroma under .1); the game colors stay.

## States

Under the pointer: a faint ▶ and a wash. Chosen: the ▶ whole. Pressed: down one dot, a key's lip gone. A slot that's chosen is held in
four corners. Focus: 2 pt of the accent. Disabled: 45%. Asleep: a z over the icon. Highlights come and go at once.

## Motion

In steps, never eased: a window comes down 6 pt in three (80 to 100 ms), never scaled, so what is in it can be pressed at once, what goes fades in two (60 ms). Only a space's slide, the
sidebar coming out and the Library follow the fingers and stay smooth. Loops run while something opens, or a few seconds as music
starts. With Reduce Motion everything stands where it lands.

## What each part is modelled on

| Part | In the game |
|---|---|
| Sidebar | the menu screen: a head-up line, item slots, the list in a window with a name plate, coins for its tabs |
| Spaces | places on a map, joined by a path; stones when there are too many |
| Command bar | a message with a portrait (what's chosen), and the window of choices |
| Menus | the action menu |
| Question | a dialogue box, its answers in a second window |
| The window's buttons | three sprites, red, orange and green: raised as keys when the pointer comes to any, pale when another window is in front |
| Toast | "you got a …": a banner with a star; what it can take back is a key beside the words |
| Notice | someone at the page's corner holds up a sign; the answers are keys in a row |
| Settings | Options: a window for each group, its name on a plate; [ON] [OFF], lines of dots from word to setting, what it does under it |
| The Brief | a quest log: the same windows, one for each part of the day |
| Library | the inventory; its spaces are party members side by side, each with a name plate |
| A tab that plays | a speaker beside its icon; on a favorite, a tag hung on the slot's corner |
| Something coming in | a meter that fills, in the sidebar and under the bookshelf |
| Player | a cassette, its reels turning as it starts |
| Opening | the app comes walking, its icon for a body |
| New tab | a title screen with nobody in a hurry |
| Edit Theme Color | a paint box: squares, ten blocks of strength |
| Create a Space | a flag on a hill, and a name to enter |

## What Margin draws itself

Media, Downloads, Easels, Boosts, the site's panel, the shop of themes, the activity window, the icon picker, the question before
quitting, picture in picture and the chat are Margin's own HTML. The theme speaks to them in two ways:

- `--own-*` tokens on the root give them the paper, the ink, the face and square corners.
- `@layer margin-controls` and `margin-panels` (`look.css`) make their controls the game's: keys with a lip, sunken fields, square
  check boxes, a ▶ before the row that's chosen, a plate for a title. What one of them needs of its own is in its part
  (`parts/easels.css`, `boosts.css`, `theme-store.css`, …).

The rule for all of them: a button is a key, the one that goes ahead is a key in the space's color, a field is a hollow, a list
stands in a window with two lines. Page surfaces (`site-panel`, `page-cards`) say what differs again in their own block, since Margin's
rules for them are by id.

Colors a person picks from, and pictures, keep their own look: the round knobs in a Boost's color field are the page's colors, not keys.

All drawn for Margin: no game's own art, sounds or letters.
