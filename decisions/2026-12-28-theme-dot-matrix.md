# Dot Matrix, an instrument's display (`feat/theme-dots`, 2026-12-28)

- **The letters and signs are ours, made from text.** `fonts/margin-dots.txt` and `icons/icons.txt` are drawn as dots in a grid;
  `node scripts/dots-drawings.ts` makes the font and the icon files from them. A new sign is a few lines there, never a file by
  hand.
- **Dotted letters have five sizes: 15, 20, 30, 40 and 100 px** (dots 1.5, 2, 3, 4 and 10 apart). Between them the dots blur. So the
  option "Text size" changes the words of rows and leaves the dots alone, and "Space's name" goes from 30 to 20.
- **A lit dot stands on an unlit one.** The field behind a display has its letters' own pitch and starts at their corner. What
  moves a display's words by a pixel has to move its field.
- **Dots for what's read at a glance, a plain grotesque for the rest.** A row, an address and help are never in dots.
- **A space's color is the ground between the widgets, not in them.** They stay black or white on any color, picture or texture, so
  every word keeps its contrast there.
- **One red.** The row in front, the page loading, a switch that's on. The option "The dot" can make the row's the space's own color.
- **The meter doesn't measure.** Margin knows that something plays, not how loud: the columns only move while it does.
- **An indent isn't called `--in`.** The option "Corners" changes that name's pixels (`theme-options.ts` OPTION_NAMES), and folders lost
  their steps with square corners.
