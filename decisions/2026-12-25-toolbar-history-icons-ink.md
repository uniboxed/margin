# Back and Forward fade with nowhere to go, extensions have their icons, and the ink is Arc's (`feat/windowed-trial`, 2026-12-25)

Tirth, of the three things the toolbar still did differently from Arc (2026-12-25-toolbar-as-arc.md): "can you fix all of that properly as well".

## Back and Forward

- **No browser tells an extension** whether a tab can go back. Its page knows its own site's entries and how many the tab has in all
  (`navigation`, `history.length`). So each page says its place, and Margin's extension keeps the places in order for each tab, by each entry's
  key (`extension/shared/tab-history.ts`): right across sites too.
- **A page's word isn't lost** (found in the installed app the same evening: the first build's words never arrived, their field `type`
  taking the message's own name, which only a test of the whole built extension could show: `tests/e2e/chromium-hosted.test.ts` checks it
  now). A message's name is sent last. A page says its place, its colour and which window it's in again when the extension wasn't there to
  hear it (macOS restarts it at times), and when a preview becomes a tab. The app keeps a word that comes before it knows the item's tab
  (`route.rs` `tab_known`) instead of dropping it. Chrome's and Edge's pages are heard as Safari's.
- **Never a guess**: not known, the button stays lit. A page that says nothing (a PDF, an error page) leaves it lit until the next page.
- **Not by Accessibility**: reading Safari's hidden toolbar made Safari save it hidden into the person's own settings
  (2026-12-20-safari-bare-toolbar-on-and-saved-hidden.md).
- One small message for each page gone to, in memory only. Off means off: a faded button can't be pressed. In the bar, a split pane's own bar, site
  controls and the sidebar, in every theme.

## The page's colour

- Colours written the newer ways (`oklch()`, which many sites' style sheets use now, `oklab`, `lab`, `lch`, `color()`) are read
  (`page-color.ts`): the bar was left white over a dark page that wrote its colour so (iana.org, seen in the installed app).
- **Safari's own dark mode for light pages** (Adaptive Dark Mode, Safari 27.3) paints a light page dark and hides it from the page: its
  styles still say the light colour, so the bar was light over a dark page. The page can't tell, so the extension looks: at one spot of its
  own picture of the tab (`tabs.captureVisibleTab`, as for the app's pictures; no Screen Recording), only while the Mac is dark and the page's
  colour is light or none, once for each site and colour (twice at most), kept in memory (`background/drawn-colors.ts`). The first page of a
  colour never seen shows its own colour for a moment.

## The pinned extensions' icons

- Safari gives a button's name and identifier. The identifier names the extension inside its app, so its icon is read from the app
  (`SafariExtensionIcons.swift`): a public call, no permission, only in the folders apps are installed in. One colour: drawn in the bar's ink, as Safari does.
  None found: its letter.
- An icon an extension changes as it runs (a count, a site's state) isn't seen.
- **With Safari's toolbar hidden (Full Disk Access: 2026-12-20-safari-bare-built.md) no extension can be listed or opened from Margin**, as before:
  Safari opens one only from its toolbar. The panel says so now, where it told people to look in Safari's settings. (Ended the same day:
  2026-12-25-safari-toolbar-for-a-moment.md, which also has the pages that say nothing and a page's first moment.)
- An identifier with its team's id after it (`WebExtension-… (TEAMID)`) was turned down for its space. Taken now.

## The ink

- Black at 60% or white at 85% on every colour, as Arc's, whichever reads better there. This ends "contrast stays at least 4.5:1": on middle
  colours it's as low as about 3:1. The Mac's Increase Contrast setting brings the 4.5:1 back.
- Which of the two Arc takes on a middle colour isn't known (no picture of one): ours is the more readable.
