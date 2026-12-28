# A page's new tab in Chrome, Edge and Brave comes as Margin's own window (`feat/brave-duckduckgo`, 2026-12-27)

A page of theirs is in a popup window, and a popup takes no new tab: a link with `target=_blank` made an ordinary window, seen for about 0.2 s. In
Brave, which opens its last session's windows unless told otherwise, they came back with it, over the page. Firefox's pages have opened
a popup themselves since 2026-12-26; Chrome's, Edge's and Brave's now do too (`extension/content/new-tabs.ts`), on the Mac.

- **In front** (a link, `window.open` with no size, ⇧⌘-click): the page opens a popup over its own window. That one has an address bar, as any a page
  opens, so the copy makes one without round its tab at once, in the page's place, and says it's `there`. The app takes it over where it is: no loader, no
  window moved. The first is 6 points shorter, so the app never takes it for the second.
- **Behind** (⌘-click, the middle button): made by the copy, with neither the keys nor the front. A page's own came over the page for a tenth of a second.
  **The cost:** the new page isn't told which page it came from (no referrer), as for an address typed. If the copy can't, the page opens it.
- A window with a size (a sign-in) is the browser's own as before.

Seen: 20 of 20 links right (12 in Brave, 8 in Chrome), the window in place 14 to 50 ms after it's made; ⌘-click filmed 4 times, no frame of the page
changed. In one of Chrome's 8 the first popup was let in front for an instant by the log; nothing was seen.

## Left

- "Open Link in New Tab" in the browser's own menu, a form sent to a new tab, and a page's `window.open` during a ⌘-click still make an ordinary window.
- Windows: as before, tried on the Mac only.
