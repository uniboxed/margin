# The films

Recorded from the live window (`src/pages/window.astro`: Margin's real interface over made-up tabs, with the pictures of real pages and apps from `src/others/`) with its clock held, so every frame is a 60th of a second after the one before. Nothing of anyone's screen is in them.

Make them again when the interface, a theme in them or a page in them changes. In `website/site`, with any folder outside the repository for the frames:

```sh
npm run build
for f in themes:themes:1984 split:split:1488 follow:swipe:1488 bar:bar:1488 peek:peek:1488 room:room:1488 begin:begin:1488:round; do
  IFS=: read play name width round <<< "$f"
  node tools/film.ts frames /tmp/film/$name $play && node tools/film.ts make /tmp/film/$name $name $width $round
done
npm run build
```

The first screen's layers (`layers/`) are pictures from the same window: `node tools/layers.ts`, then build again.

The films show what's on that list too: when something is taken out there, make them again. Look at the frames before the films.

Liquid Glass isn't in them: its glass is the Mac's own, and a browser can't draw it.
