# Each theme's own options (`feat/theme-store`, 2026-12-27)

After the twelve options themes share (decisions/2026-12-27-theme-options.md), what only one of them can have. All 18 have at least one;
docs/THEME-STORE.md §4 lists them, first on a theme's page after light or dark.

- **A color scheme is one function from color to color** (`ui/theme-own-options.ts` `paint`). It's used on every color written in the
  theme's checked styles, on the ground Margin itself draws under a swipe (`ui/theme-grounds.ts`), on Margin's own page and panels in that
  theme (`ui/easel-style.ts`), and on the samples beside its name. One list of colors a scheme would have been some sixty for Luna alone,
  and four places to keep the same.
- **Lightness is kept, the hue changes.** So white on Luna's title bar is read in Olive as in Blue. Held by the test: words in each scheme,
  in the window, the command bar and a question of Margin's, light and dark, over a light and a dark space's color.
- **The person's own accent comes after**: it isn't painted over.
- **Liquid Glass' solid panels are its Reduce Transparency look**, already made and tested, for this theme alone.
- **Dots' red dot is an option of its own.** The accent changed it at first: two things under one name.
- **Crowd's rows can stay as high** however many tabs there are, and its lines can do without the sites' colors.
- **Not taken**: arcs, curves and other shapes of a theme's own, its icons in another style (each has its own set, drawn for it), sounds.
- Reading a sheet again with a scheme takes 2 ms at most (Luna's 240 KB; 3.5 the first time): on screen in the next frame, as the others.
