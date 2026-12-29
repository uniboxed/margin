# Give the name room before the profile, and the spaces before the ends of their row (`fix/spaces-room-b`, 2026-12-29)

This supersedes the width rule in 2026-12-29-spaces-seen-on-any-ground.md.

- Five spaces fit at each theme's own minimum. Seven have at least 20 px each at 200 px or the minimum if it's higher,
  Arcadia included. The buttons at the ends draw in first. Below that, where seven no longer fit, the row scrolls or
  draws the others as dots. The dots have to read on a pale space too.
- Over a space, keep the name and its keys together inside the sidebar. The profile gives up room first. In Arcadia
  this card still comes up only over a crowded row.
- A low window and a sidebar out over the page ask for the same small heading as a narrow column. The heading's
  container reads both the column's width and that request. In Windows Phone the application bar and heading read
  the same width so exactly one has the menu. The next names appear only beside the page from 300 px on.
- The checks in `tests/theme/many-spaces.test.ts` use each theme's minimum. Asking for less gives the default width,
  which used to leave the narrowest layout untested.
