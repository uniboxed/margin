# The page moves a little while Safari's panel is open (`feat/windowed-trial`, 2026-12-26)

A site's settings and an extension's button open only from Safari's own toolbar, brought in for as long as the panel is open (2026-12-25-safari-toolbar-for-a-moment.md). It pushes the
page down by 14 points, or by 52 with several tabs. For a day Margin hid that under pictures of the page, taken again and again so films, glass, games and maps went on in them
(`32d0b3f6`, `cdce4a7e`). Tirth: "hmm, i didn't really like that workaround". **Taken out**: the page is always the real one, and it moves.

## Why

- Some 1,000 lines, for a small move, in one browser, in a panel seldom open, resting on how Safari draws and measures today.
- While a panel was open Margin took a tenth of one core, a quarter to a half over a game or a map, which ran at 4 to 8 pictures a second.
- Chrome and Edge have no such toolbar in Margin's windows, so nothing of it would have served them.

## Looked for first, on Safari 27.3

- The toolbar can't be made lower than 52 points, and the row of tabs under it comes as soon as a window has two.
- No window's top goes above y = 34, by Accessibility or by an extension's `windows.update`, and its height is cut to the screen's.
- The toolbar can't go while the panel stays: the panel closes with it. The vertical Tab Layout is as tall.

## Kept from it

- Pressing a Tab Layout twice in a row leaves a row of tabs in Safari's windows for good, the pages 38 points lower. When a press got no answer, Margin looks first whether a toolbar is still there.
- A press in Margin beside the panel closes it, as one in the page does.
- The panel is whole where it hangs over the other page of a split, and its corners are as round as Safari's.

## Left

- The move itself: the page's box still starts lower, but what's on it stays in its place now, with no pictures: 2026-12-26-page-held-under-a-toolbar.md.
- Chrome's and Edge's pages: 2026-12-26-chromium-site-settings-extensions.md.
