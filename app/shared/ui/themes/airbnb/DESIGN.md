# Airbnb

Airbnb's look since its 2025 summer release, on the web and in the phone app: small 3D things that move, a round search, photos
on cards with round corners, soft white space, nearly everything black on white and the red kept for the one button that matters.
Measured on [airbnb.com](https://www.airbnb.com/), its [results](https://www.airbnb.com/s/Lisbon--Portugal/homes), its
[sign-in](https://www.airbnb.com/login) and its [release page](https://www.airbnb.com/release) on 2026-12-29, in a browser without a
window, by their computed styles and published colour variables; the app after the pictures of its
[newsroom](https://news.airbnb.com/product-releases/airbnb-2025-summer-release/) and
[It's Nice That](https://www.itsnicethat.com/articles/airbnb-app-redesign-140525).

Nothing of theirs is in it: not the logo, not their typeface (Cereal; Figtree stands near it, SIL Open Font License), not their icons,
pictures or words. The 3D things and the line icons are Margin's own.

## The numbers

- **Type**: Figtree for Cereal. 14/18 at 500 for rows and fields, 600 for what's in front; 12/16 at 500 for tabs' and cards' names and the
  search's little headings; 11/13 under the tab bar's icons; 16/20 at 600 for a small heading and for a sheet's title; 22/28 at 600 for a
  section (a space's name); 26/30 and 32/36 at 600 for a page's title. Second lines are regular, in gray. No capitals.
- **Grid**: 4 px, 16 at the sidebar's sides, 24 in cards and sheets. The header is 64 high (52 with the page's own toolbar), the round search 48,
  opened 66; category tabs 40. Tabs are 30 high, 1 px apart; pins, with their site under the name, 38; folders
  and apps as tabs; menus' rows 36; favorites 40; the tab bar 52; buttons 48, small ones 34 to 36. The site itself is roomier: these are its
  proportions at the size of a sidebar, so that a day's tabs still fit.
- **Corners**: pills are whole. A row 10, a button 8 to 12, a favorite 14, the page 16, a menu 12, cards 16 to 20, the
  opened search's card, sheets and windows 32 (24 where they're small).
- **Lines**: one px, `#dddddd` round a card or a pill, `#ebebeb` between rows; two px of black round what's chosen.

## Colours

The site's own names for them, light and the dark it publishes beside them (it doesn't show the dark one yet).

| | light | dark | where |
|---|---|---|---|
| paper | `#ffffff` | `#111111` | the window |
| raised | `#ffffff` | `#191919` | cards, menus, the search |
| soft | `#f7f7f7` | `#1f1f1f` | under the pointer, the chosen row |
| fill | `#f2f2f2` | `#2c2c2c` | round buttons, a row's picture |
| ink | `#222222` | `#f7f7f7` | words, the line round what's chosen, the black button |
| gray | `#6c6c6c` | `#a6a6a6` | second lines |
| line, hair | `#dddddd`, `#ebebeb` | `#3f3f3f`, `#2c2c2c` | |
| red | `#da1249` | the same | the round button; the main button runs `#e61e4d`, `#e31c5f`, `#d70466` |

The small pictures of a search's suggestions stand on pale tints, one after another: rose, sky, sage, sand, lilac.

## The things

Twenty-six, modelled as solids and lit alike (one light from the top left, a soft shadow to the right), each drawn 18 times through one short
move: the door opens, the tent's flap lifts, the kite dips, the camera's lens comes out. `scripts/airbnb-things.ts` draws them (the models:
`airbnb-things-models.ts`) into strips, `images/`. At rest the first picture stands still; pointed at or chosen, a thing plays its move
once, 620 ms, by moving the strip (`transform` alone), and stops where it began. None with Reduce Motion.

A space keeps the sign it was given; where we have a thing for that sign (🏠 the door, 📚 the books, ▲ the tent: `look.css`), the thing is drawn
instead. A space with no sign has a thing by its place. Any other emoji is drawn as it is and hops.

## Motion

`cubic-bezier(.2, 0, 0, 1)` for what moves on the screen, `cubic-bezier(.1, .9, .2, 1)` for what comes in, both the site's own; a light spring for
what's pressed. A press shrinks a thing a little (to 92 to 97 %). The search opens out of its pill in 300 ms.

## What each part is after

| part | after |
|---|---|
| the header, the round search | the site's header scrolled a little: the small pill with its red button in the middle |
| the window's buttons | the round steppers beside "Guests" |
| the spaces | the category tabs: a 3D thing each, a black line under the one chosen, whose name is the heading under them; another's name on a small card in the sidebar's middle |
| favorites | listing cards: a picture with round corners, the heart in its corner, the name under it |
| the space's name | a section's heading with its small round arrow |
| the tabs | the search's list of places: a small picture, a name, a gray line; the one in front like a chosen option card |
| the tab bar | the phone app's |
| the command bar | the search opened: the big pill with the round red button, a card of its own under it |

## When there's less room, and more

- The category tabs are one row of things, 40 high, and a small card names the one pointed at. More than fit are 32 apart and the row
  scrolls. (With "Names only" a docked sidebar has the names, 50 px each at least, where they all fit.)
- Under 236 px of width what stands in the first row over the page takes a second one; under about 206 the tab bar is its icons. A window as
  narrow as its sidebar has the search under the buttons.
- In a short window menus' rows get lower (32, then 27), the tab bar loses its words and the big things of empty lists stay away.
- A space with a colour or a picture: the sidebar takes it, the header, cards, menus and the Library stay on paper, and words on the colour
  are full black or full white. With more contrast the lines darken and the grays go to ink.

## Its own options

Spaces' icons (small and 3D, as you chose them, names only), hearts on favorites, sites under pinned tabs. A chosen accent takes the red's
place, darkened until white words on it can be read; a space's own colour only colours the space.
