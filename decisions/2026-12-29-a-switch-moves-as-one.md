# A switch between spaces moves as one (`fix/switch-motion`, 2026-12-29)

Tirth: the tab list has to move right when the space changes, in every theme. Filmed frame by frame in all 31 (`tests/theme/film-switch.ts`),
what slid was mostly fine; what was wrong was around it, all of it at the landing.

- **What belongs to the space slides, what belongs to the window stays and turns half way.** The icon is marked and the row in front lit from
  the press on (with the fingers: once the other space has most of the sidebar, and back again if they turn round). From half way on the bar, the
  favorites and the prompts are in the coming space's colors (`m-space-coming`) and a name in a title bar is its name (`data-swipe-swap`).
  All of it changed in the one frame the space landed in, which is what looked like a flicker.
- **A click slides with the sidebar out over the page too.** It only did so docked: out over the page, the way most of a full-screen day goes, the
  list was swapped at once.
- **A name is cut only where something is.** Linear's ran under its search button, Nothing OS's past its display, Windows Phone's names were cut in the
  middle of the window: its page and name now go as one, and the names after it are away meanwhile. (Its panorama at half the speed is
  given up for it; the names never met their pages at the end.)
- **A list's frame stays, its rows slide in it** (Windows 95's sunken box).
- **What stands between the rows goes with them** (`ui/row-motion.ts`): Today's line, New Tab and a card around rows jumped to their new
  place while the rows were still on their way. Rows moved by a menu or a key slide too; let go by hand they're where they were put.

Checked by numbers in every theme by `tests/theme/switch-motion.test.ts`; `film-switch.ts` and `film-rows.ts` draw the same for the eye.
