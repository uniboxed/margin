# Safari's toolbar comes in for a moment, and the bar is right over pages that say nothing (`feat/windowed-trial`, 2026-12-25)

Tirth, of what the page toolbar still couldn't do (2026-12-25-toolbar-history-icons-ink.md): "fix the remaining things properly as well".

## Extensions and site settings where Safari's toolbar is hidden

- Safari lists and opens extensions, and a site's settings, only from its toolbar, and Margin hides that one on a Mac with Full Disk Access.
  So Margin **shows it for as long as it's needed**: Safari's other Tab Layout is chosen in its own View menu, whose toolbar isn't
  hidden, that one is read or pressed, and the person's own layout is chosen again after. A *hidden* toolbar is still never read or pressed (2026-12-20-safari-bare-toolbar-on-and-saved-hidden.md). Safari's saved settings were
  compared before and after: the same.
- **Nothing of it is seen**: Margin's window covers the top 90 points (the toolbar and the row of tabs) before it comes, and is opened only where Safari's own
  panel hangs, as long as that panel is whole. The page moved down a little while a panel was open; since
  2026-12-26 it stays (2026-12-26-safari-panel-page-stays.md).
- The extensions turned on are read from Safari's own answer. None on: the list has "Manage Extensions" alone.
- If the toolbar can't be shown, the panel says "Quit and reopen Margin once to use this."
- **Not tried**: another maker's extension opened this way. None is turned on on the Mac this was made on.

## A page's first moment

- A page that hasn't said its colour yet is drawn by Safari on a dark Mac as #1e1e1e, and so is the bar, in place of white. A page still coming with no
  colour says nothing yet.
- Safari's dark mode for light pages, once seen at work, is remembered (`safariPaintsDark`: yes or no, no site, no colour), and a light page's
  colour is told as Safari will paint it from the first word (`paintedDark`, fitted to 57 colours, within 10 of each part). The look at the page's
  picture stays and puts a wrong guess right (a site left out). Three pages in a row left light end it.
- A page that says itself how it goes with a dark Mac (`color-scheme` with `dark` or `only`) is never painted, so never guessed.
- **A corner that is a picture or a gradient** has no colour in any style: the bar was white over a black page. It's looked at as well, light or dark, and teaches
  nothing about Safari's dark mode.

## Safari's own pages

- **Errors and PDFs**: no script runs there, but the tab has an address and is done, so the extension takes the colour from its own picture and says there
  is nowhere to go in a tab made for it (`background/silent-pages.ts`).
- **"This Connection Is Not Secure"**: Safari tells extensions nothing (the tab loads for good, its address empty or the page before's, no picture). It isn't
  a web page: the window's Accessibility tree has text and buttons and no web area. The bar asks the app for that while a shown page
  loads and while the warning is up. Its colour is Safari's fixed one (#1e1e1e, light #f6f6f6); Back goes where the tab has a page, Forward nowhere.
- **A link opened from under such a warning was lost**: Safari takes the first address given to the tab as leaving the warning, and shows the page beneath. It's sent again when that
  happened (`goTo`, `background/hosted.ts`).
- Left: over a warning reached by a link inside a page, the bar shows the page before's address, the only one Safari gives.

## Back and Forward after a page's own entries

- WebKit counts an entry a page adds itself (`pushState`) about 2 ms late, half the time, so the page's place was kept wrong and Back or Forward stayed lit where
  there was nowhere to go, or it wasn't known. The page says its place 12 ms after, and looks once more if the count is as before
  (`content/tab-history.ts`). Found by `tests/theme/tab-history.test.ts` failing two times in five; 25 of 25 passed after.
