# The films

Recorded from the live window (`src/pages/window.astro`: Margin's real interface over made-up tabs, pages and apps) with its clock held, so every frame is a 60th of a second after the one before. Nothing of anyone's screen is in them.

Make them again when the interface, a theme in them or a page in them changes. In `website/site`, with any folder outside the repository for the frames:

```sh
npm run build
for f in themes:themes:1984 split:split:1488 follow:swipe:1488 bar:bar:1488 peek:peek:1488 room:room:1488 begin:begin:1488:round; do
  IFS=: read play name width round <<< "$f"
  node tools/film.ts frames /tmp/film/$name $play && node tools/film.ts make /tmp/film/$name $name $width $round
done
node tools/film.ts frames /tmp/film/phone themes phone && node tools/film.ts make /tmp/film/phone themes-phone 930
npm run build
```

The first screen's layers (`layers/`) are pictures from the same window: `node tools/layers.ts`, then build again.

Look at the frames before the films. `themes` also writes `src/data/film.json`: when each space stands still, for the live window to take over there.

Liquid Glass isn't in them: its glass is the Mac's own, and a browser can't draw it.
