# The films

Recorded from the live window (`src/pages/window.astro`: Margin's real interface over made-up tabs, with the pictures of real pages and apps from `src/others/`) with its clock held, so every frame is a 60th of a second after the one before. Nothing of anyone's screen is in them.

Make them again when the interface, a theme in them or a page in them changes. In `website/site`, with any folder outside the repository for the frames:

```sh
npm run build
film() { play=$1 name=$2 width=$3; shift 3; node tools/film.ts frames /tmp/film/$name $play "$@" && node tools/film.ts make /tmp/film/$name $name $width "$@"; }
film themes themes 1984
film split split 1488 from=1.4
film follow swipe 1488 from=1
film bar bar 1488 from=2
film peek peek 1488 from=2.2
film room room 1488
film begin begin 1488 round
film apps apps 1488 from=2.5
film pins pins 1488 round near=0,0,775,500 from=5
film tidy tidy 1488 round near=0,0,946,610 from=5.6
film player player 1488 round near=0,480,496,320 from=3.1
film store store 1488 round from=1.6
film ask ask 1488 round from=11
film say say 1488 round from=9.5 size=820,560
film hand hand 1488 from=7.4 size=820,560
npm run build
```

- `from`: where in its round a film begins. A page shows its first frame until it plays, so that's the moment that says what it's about: the bar open, the card up.
- `round`: a play that can't end where it began fades into its first frame. `near`: only a part of the window, close up.
- `size`: a smaller window, where the film is shown small and has to be read: `say` and `hand` stand side by side on the homepage.
- The answers in `ask` and `say` were written for the films (`src/scripts/live/scenes.js`), and the pages say so. What it does to the window is Margin's own doing. `player`'s pieces are Erik Satie's, and no sound is in it.
- No film is about a theme named after somebody's product: `store` picks Transit Map.

`FILM_DIST=<folder>` films another build than `dist/`, so one can be worked on while the other is filmed.

The first screen's layers (`layers/`) are pictures from the same window: `node tools/layers.ts`, then build again.

The films show what's on that list too: when something is taken out there, make them again. Look at the frames before the films.

Liquid Glass isn't in them: its glass is the Mac's own, and a browser can't draw it.
