# The window's top in themes with a bar of their own (`feat/arcadia-details`, 2026-12-28)

Beside the camera Margin's band is black, and it reaches 8 points into the window to hide the menu bar's shadow, painted in the space's ground there. In sixteen themes the window doesn't begin with that ground: Windows XP, Omarchy, Ubuntu, Transit Map and others have a title bar, a panel or a line of their own, and the band drew a strip of another color over its top edge.

- **A theme says so itself:** `--m-own-top: 1` on its root (`look.css`). While its sidebar is there the page then names no ground, and the band ends at the window's edge. With the sidebar hidden the window's top is the page's frame again, and the band is as in every other theme.
- **With the sidebar hidden** some draw their own up there too: MS-DOS its page's title (cut in half by the band), BeOS its yellow tabs, Mac OS 9 its frame, Mondrian its black line, Ubuntu, Omarchy and Macintosh a wallpaper or a pattern. They say `--m-own-top-hidden: 1`. In the others the band ends one point before the page's box where that starts within its eight points: the page's own thin line lies there, and Windows 95, 7 and XP, GNOME, Mac OS X, shadcn and NeXTSTEP had none along the top.
- **Checked in every theme:** `tests/theme/every-theme.test.ts` compares the window's first rows of pixels with the color the page names, with the sidebar and without.

**A hosted app's three buttons:** the places of its buttons are read through Accessibility one after the other. Read while its window moved to a new place, they were counted from where it had been, and Margin's covers lay beside the buttons until the next look. The window's place is now read again after them, and all of it once more when it moved.

**An app that keeps its own size** (Calculator) is put in the middle of its page to the point. As a theme comes in the page eases to its place in steps smaller than one point, and each was taken for "there already", which left the window a point off.
