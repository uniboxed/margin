# The Library's Spaces is as big as its cards, each in its space's own background (`fix/library-spaces`, 2026-12-29)

- The page of all spaces used to open across the whole window, whatever was in it, as Arc's did. It's now as wide as its
  cards need (rail, cards, a "+" after the last), up to the window but its old last strip; more cards than that scroll
  sideways with the space on screen in sight. The page beside it stays live and gives way exactly as much. The width is
  counted, not measured: each theme says what a card and what's around the cards take (`--lib-step`, `--lib-rest`), so the
  slide knows its end before the cards are drawn. `tests/theme/library-spaces-themes.test.ts` holds each theme to its
  numbers.
- A space made or deleted there moves the edge smoothly (`m-library-wide-slide="cards"`), and the host hears one size, the
  last, so a hosted page isn't resized each frame.
- A card is as high as its rows, at least 168 px, at most the row; its own list scrolls then.
- A card has its space's background: colors and grain, its picture, or, for a space with no background of its own, its
  theme's ground, with what that theme paints on its desktop (a lighter version of the wall where the words wouldn't
  read on it). Light or dark as that space is. A theme whose card is a window in the system's own colors shows it
  as the desktop around that window or as its title strip.
- Pictures on cards come small (`/background/<id>?small`, 960 px on the long side, made off the main thread, Mac): with a
  picture on every card the full ones were decoded over and over. Windows still serves the full one.
- With 25 spaces the grounds were most of the opening's work: those in the window are drawn at once, the rest four a
  frame (`ui/background.ts` `cards`).
- Words on a card are in the colors chosen for its ground (`--m-fg`, `--m-fg-2`, each at least 4.5 to 1), never thinned:
  that fell under it. The sections' names on a space's color too. A space edited on its card has a ground of the theme's own under its fields, so they read
  on a picture too.
- A card let go slides from under the pointer to its new place, the others from where they made room (`space-order.ts`
  holds them there until the new order is drawn, half a second at most, then `library-spaces.ts` slides them on). It used
  to jump back to where it came from and slide the whole way again.
- Airbnb's cards lie under its sections, not beside them: its rail is as wide as its other sections, which left a small
  window room for one card, and on the right-hand side they were squeezed to nothing.
- Not made: dragging a tab from one card to another. The cards' rows aren't a list the drag code knows; tabs move
  between spaces from their menu.
