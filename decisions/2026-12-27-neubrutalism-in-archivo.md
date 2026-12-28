# Neubrutalism's words in Archivo, and a damaged site icon gives way to its letter (`feat/theme-store`, 2026-12-27)

**The font.** Neubrutalism's rows, menus and buttons were in Space Grotesk, a face seen everywhere by now. They're in
Archivo: the plain face of the family whose heavy cut, Archivo Black, the theme's labels already use, so the theme has one
voice. It's a little narrower, and more of each title fits a row. Four faces were drawn in the real theme, light and dark
(Archivo, Familjen Grotesk, Schibsted Grotesk, Chivo): Familjen sat low and small in the rows, Schibsted and Chivo were
as wide as before. The sizes, weights and spacing are unchanged. Both files are variable (weights 300 to 700), SIL Open
Font License 1.1, their addresses in `themes/neubrutalism/fonts/SOURCES.txt`. They weigh 68 KB, the old ones 41 KB.

The theme store's pictures of it are drawn again, its Font option still replaces the rows' face and leaves the labels'
heavy one, and the portfolio of the tests' own web uses the new files. The boards in `docs/phase6/` stay as drawn.
`tools/boards/render.mts` draws them with the system's font where it no longer has theirs, and says so.

**The icon.** Every theme shows a site's letter where it has no icon. An icon that arrived but can't be drawn (a file
cut off on its way, a kind the engine doesn't read) had the right form, so its row showed an empty box. Now the page
says when an icon's image fails (`ui/runtime.ts`), that icon counts as none from then on (`ui/sanitize.ts iconFailed`),
and the row has its letter. A good icon that comes later is drawn as always. At most 300 failed icons are remembered,
until the page is loaded again, and none longer than 64,000 characters.

**Tests.** `tests/theme/row-icons.test.ts` (each template, WebKit and Chromium), `tests/theme-sanitize.test.ts`.
