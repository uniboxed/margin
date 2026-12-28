# The command bar opened for a split says so and makes the pane at once (`fix/page-split`, 2026-12-28)

⌃⇧= (and the Split View button) adds the tab used last, as decided 2026-11-21. With no other tab in the space the ordinary command bar opened, with
its ordinary words, and what was picked filled the window before it shrank into the split; after 15 s it was just a tab.

- The bar's field says "Open in Split View…", and ⏎ or a click takes a row as ⌥⏎ always has: a site, a search, a pin or a tab is a pane from the
  start. ⌘⏎ and ⌥⌘⏎ do what they do anywhere. Over a page that can't be split (Settings) it's an ordinary new tab.
- Left as it was: an app the space doesn't have yet. It only opens in front, and is added once it's there.

Tests: tests/theme/split-view.test.ts.
