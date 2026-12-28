# Mac OS 9: a desktop of windows, its letters drawn here (`feat/theme-platinum`, 2026-12-28)

- The theme `platinum` is several windows on a desktop, made of the shapes there were (`foot` for the bottom edge, `lid` for the page's own bar and
  strip). Its parts and sources: `app/shared/ui/themes/platinum/DESIGN.md`.
- No free face looks like the system's, so it has two bitmap faces of its own, CC0. The drawings are text (`fonts/platinum-*.txt`, a `#` a
  square); `node scripts/platinum-fonts.ts` makes the two woff2 files from them. Change a letter there, never in the font.
- A theme with a strip on its page's box (`lid`) may have the sidebar's button on that strip, and the strip may be lower under Margin's toolbar:
  `tests/theme/looks.test.ts` and `chrome.test.ts` measure it there now, as the themes guide already said.
- With the Library open the list's window rolls up to its bar over it, so the window's three buttons stay where they were.
