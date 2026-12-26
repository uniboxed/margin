# Films, glass and games go on while Safari's panel is open (`feat/windowed-trial`, 2026-12-26)

Tirth, of what 2026-12-26-safari-panel-page-stays.md left as it was: "fix the remaining small limits as well properly please".

- **Films are seen themselves**, through an opening in the page's picture, each held where it was on the screen by an animation of its own (`Element.animate`): no style or attribute
  of the page's is touched. Playing ones, and protected ones, which are black in any picture. A frame that may play a protected one counts only if it's black there. How much lower the page is
  comes from `innerHeight`: Safari's `outerHeight` and `screenY` don't notice its toolbar.
- **Glass is blurred in the picture** (`backdrop-filter`: sharp in Safari's). The page says where it is, how round, how much it blurs, and the colour of the words on it
  (`content/page-still.ts`); the app blurs what's behind and puts the words back (`Glass`). What can't be told so (a gradient, a mask, another filter) is as it was: faded in, sharp.
- **What moves goes on**, a map between its bars or a whole game. For each square of 8 px it's worked out once how much lower it is in the picture than in the page now (`Field`), and then it's
  drawn from there only. One place in the page can't be seen in two: of two squares that would both be drawn from it, the one it fits worse is under something now, and stays as it was.
  A page in motion all over that fits best drawn taller is shown as it comes.
- **All of one colour, or no picture**: a plain sheet of that colour, or of the warnings', over the page only while it goes lower and comes back. Safari leaves its own warnings out of the picture, so
  one looked like an empty page, and was gone while the panel was open. It's read there now, a little lower.
- A page says it's still the same by a number of its own. `performance.timeOrigin` isn't one: Safari works it out again each time, a millisecond off now and then, and the page was drawn whole, its foot too high.

Tried on Safari 27.3, on a page of its own and in a split: a film, one with FairPlay, Apple's glass, a WebGL game (about 8 pictures a second, 22% of one core for Margin), a wind map
(about 4 a second, 44%). Nothing is used once the panel is closed.

## Left as it is

- A game or a map runs at those few pictures a second while the panel is open: Safari takes no more. The strip of a map its bar covers meanwhile stands still.
- No picture of a private window is ever taken, and Margin shows none.
- Not tried: another maker's extension. None is turned on on the Mac this was made on.
