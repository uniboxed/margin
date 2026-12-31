# The first start goes through the logo's opening, one page at a time, with every browser's own icon (`feat/arcadia-library`, 2026-12-31)

- **Asked for:** the browsers' real icons where Margin asks what to bring, and a first start as good as the best browsers', not words on a plain color.
- **The pages:** Welcome, where your tabs are, what came over, a look, letting pages open, and all set. One thing is asked on each. The dots at the top say how far it is; Back goes one page back, and what was picked stays picked.
- **The sky.** Welcome shows the logo's round opening with the sun coming up in it. Get Started goes through it, and each page after it stands on another of the logo's skies (`app/shared/ui/start/scene.ts`, the list the Dock icons are made from). It's behind Margin's own page only, never behind a website.
- **Each page is a window in the theme's own look:** its frame, bar, buttons and type, from the same pieces its other panels have (`app/shared/ui/own-surfaces.ts`). A look picked there changes the page around it at once.
- **The icons are the apps' own, read from the browsers on this Mac.** None is kept in this project. A browser whose app is gone but whose files are still here shows its first letter. A browser that isn't on this Mac has nothing to bring, so it isn't listed. Any Other takes a bookmarks file: its page says where that comes from, with some of those browsers by name (`others`, `2026-12-31-bring-from-more-browsers.md`).
- **All looks are there to pick from,** where there were six. Six come first.
- **What System Settings will show is drawn in plain shapes,** so the switch to press is known before it opens. No pictures of other programs.
- **Turning a page:** the next one comes in over the last, which stays until it's covered, so the window never goes away in between. The next sky fades in over the last one the same way. Only opacity and transform move. With less motion everything is simply there.
- **A name of its own for every variable of the page (`--start-…`):** `--soft` was also Vercel's, and its buttons turned dark under the pointer.
- **Checked:** `tests/theme/start.test.ts` walks every page in every theme, WebKit and Chromium, light and dark, wide and narrow: every word at 4.5:1, none cut, every button named and big enough, the dots on the bar. And the whole way by keyboard, with Undo, Back and taking things out again.
- **Not yet seen:** the welcome in the real app on a new Mac.
