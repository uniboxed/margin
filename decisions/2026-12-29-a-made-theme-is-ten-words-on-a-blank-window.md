# A made theme is ten words on a blank window (`feat/theme-making`, 2026-12-29)

- **Asked for:** themes made by asking, each with a UI of its own and not one window in other colors.
- **Ten words, our table does the taste:** a theme is said as a name, a background, a button color, its light, letters, corners, rows, a pattern, what tabs look like, and a strength (`ui/theme-words.ts`, `wordsLine` / `wordsOf`). What it's made of, its window's shape, its icons, its favorites and the face of a space's name come from a hand-made table that reads the wish and the ten words. So a small AI, or none, still makes a whole theme.
- **Which color wins:** a code in the wish, then a color's name in it, then the ten words', then the wish's scene, then the background's own hue.
- **One table of what can be changed:** `ui/theme-fields.ts`. A made theme keeps only values out of it, in the theme's settings under the keys the options have had. Nothing of an AI's is ever CSS.
- **The blank window** (`ui/themes/blank/`) is put together with the looks and never offered: not in the store, not in Settings, not one of the 31. A made theme's sheet is written when it's worn (`ui/theme-made.ts`): variables, then one recipe for each thing that is drawn some way (`recipes/<field>-<value>.css`).
- **Every pair of colors can be read:** two colors make a palette (`ui/palette.ts`) with words at 7 to 1, quiet ones at 4.5 and buttons at 3; `tests/palette.test.ts` tries all pairs. A pattern counts as part of the ground. The night comes from the day; a deep background is a painted wall with light words by day too.
- **In place or anew:** colors, letters and sizes change in the window as it is. Icons and the window's shape are in its template, so the window is drawn anew, in the usual blend.
- **Sixty ready looks** (`ui/ready-looks.ts`), each a line of ten words with our own description: the answer with no AI, examples for a small one, and what's offered when nothing works.
- **Faces** are the Mac's own by name, each with others behind it: none is shipped but the pixel one that was here. Windows shows the ones behind.
- **How it's checked by eye:** `node scripts/theme-wishes.ts --out <folder>` draws twenty wishes that have nothing to do with each other, five surfaces each; `node scripts/theme-audit.ts "blank:Harbor"` measures one.
- **Left out:** a picture as a pattern, and shapes of tabs that need other parts than the window has.
