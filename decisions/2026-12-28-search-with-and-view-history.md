# Search with, View History, and what the command bar lists (`fix/command-bar`, 2026-12-28)

**Search with** (Settings › Browsing, `searchWith`): "Same as Safari" (as before: macOS's record), Safari's five engines, or Brave
Search. A space that opens in Chrome, Brave or Firefox still searched with Safari's engine, which that person may never open. One
engine for every space, for the command bar's searches, its suggestions and its words. Brave Search is in a list of its own
(`suggest.rs MORE`), as the record never names it.

**View History** (`activity.history`): every page visited, by day, in the panel Media and Downloads already use: searched by any words
in any order, a page opened in a new tab, or deleted with its ✕. Not a scope of the command bar: five rows are too few to look
through. The page asks the core for it (`history.activity`, kind `pages`, at most 500); nothing of it is in a window's state.

**The rows:**
- A tab, pin or favorite is found by the name its person gave it and by its page's own title, and shown by that name.
- A favorite with no tab has a row, learned under `fav:<id>`. A pin or favorite and its tab are one row, with the pin's key.
- "node.js", "package.json" and other file names are searched ("Open node.js" second); müller.de, mybox:8080 and nas.local are
  opened. Both sides read `tests/fixtures/typed-addresses.json`.
- A browser's own pages (chrome://…) say Margin can't open them; they went to the search engine.

**The ranking** (`library/ranking.rs`, `shared/ranking.ts`, the shared vectors):
- A command that closes tabs or a window is first only with one of its names typed in full: "cl" and Return closed the tab.
- The tab in front is never the chosen row: Return on it did nothing.
- A tab or pin that fits may take such a row's place, another command not: "cl" would have opened Archived Tabs.
- A command's letters in order count only when each starts a word: "nqt" is New Quick Tab, "print" no longer Picture in Picture.
- New commands: Reload Page, Go Back, Go Forward, Reset Pinned Tab, Browser Settings, Smart Intelligence Settings, View History.

**Browsers in the app list:** picking one opens a new page in that browser (the ones Margin hosts, by their exact bundle id). Chrome
Beta, Canary and web apps installed from Chrome open as ordinary apps: not checked on the real screen yet.

**Left alone:** Quick Tab stays with the favorites, pins and tabs in view (decisions/2026-12-11-arcadia-tools.md), now matched and
ordered as the command bar's. A greyed command still does nothing on Return, as a menu's.
