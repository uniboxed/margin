# The command bar

⌘T's bar: open a page, search, jump to any tab or space, run any action. What it does, where each rule lives and why. The
bar is each theme's to draw; the sizes here are Arcadia's.

## 1. Place and look

- Its top **168.5 pt above the window's middle** at any height, centred across it, 766 pt wide at most, growing down with
  its rows: it never moves as the list changes.
- The field's row about 64 pt tall: the selected row's icon (a magnifier for a search), then the text. A hairline under it.
- Rows 46 pt tall, 4 apart, 10 in from the sides, corners 6: icon, title, a quieter subtitle after a dash (a site's domain,
  a page's address), and on the right where it is in words (a favorite's space, "Switch to Tab") and an arrow button. The
  selected row has the space's colour; in a site's search, the site's.
- It opens and closes at once, with no motion.

## 2. Completion

The rest of the selected row's text is written after what's typed, selected, so the next key replaces it, and Return takes
the whole. The field's icon is that row's. ↑ and ↓ move the selection and rewrite both. After a Backspace nothing is
completed, so a deleted letter stays deleted.

## 3. Rows

A site's row is its title and its domain, from open tabs, pins, favorites and the best-known sites. An open tab says
"Switch to Tab". Then the plain search and the search engine's suggestions. A history row can be deleted.

## 4. Site search

Typing a site's name offers its own search: **Tab** enters it. The field shows a pill with the site's name in its
colour, and the list is emptied. Backspace at the start leaves it with what was typed before put back; Escape leaves
it with the field emptied, and a second Escape closes the bar. The sites are in `extension/shared/site-search.ts`.

## 5. Commands

- **Where the rules live.** The palette's ranking and matching are the page's (extension/shared/search.ts
  `rankPalette`: every row of the bar is ranked there, and the page can't ask the core between keystrokes), so the
  split is: **margin-core** (`library/commands.rs`) holds the catalogue (each command's title, its other names, its icon,
  its key's command), what a window can run now (its space, the item in front, the open rows' sound: a greyed row where it
  can't), what each one runs (the UI's own actions, ui/actions.ts) and the phrases each is matched by (title and other
  names with a space's or folder's name in them); it says them in every Margin window's state (`"commands"`, after
  `picks`), for the window the session draws. **The page** draws them (view-model rows: icon, title parts with capsules,
  key caps from Margin's shortcut settings over the core's defaults, greyed) and ranks them with its other rows; a run
  goes through `palette.run` → `palette.command` → each step's action, checked and run as Margin's own (`dispatch`),
  never a side path.
- **Commands in:** Focus on <space> (key ⌃1–9), Move to <space> and … and Switch There, Pin / Unpin Tab (⌘D),
  Favorite / Unfavorite Tab, Pin to <folder> (a pinned tab: Move to <folder>), Open <folder>, Create New Folder (the
  sidebar's own name field), Collapse / Expand All Folders, Rename Current Tab…, Duplicate Current Tab, Copy URL (⇧⌘C),
  Reload Page, Go Back, Go Forward, Reset Pinned Tab (a favorite: Reset Favorite), Close Tab (Archive Tab), Restore Last
  Closed Tab (⇧⌘T), Clear Unpinned Tabs, Add Split View (⌃⇧=: a new split, or a pane more), Flip Split View (to Stacked /
  to Side by Side), Close This Split Pane, Separate Page from Split View, Mute / Unmute All Tabs (the open rows of the
  window drawn, `muteTab` each), Toggle Sidebar (⌥S), Show / Hide Toolbar (⇧⌘D), Full Page (or Full Screen), New Window
  (⌘N), Close Window, View History, Media History, Downloads, Boost Gallery, Edit Site Boost, Create Easel, View Easels,
  New Quick Tab (⌥⌘N), New Private Window (⇧⌘N), Picture in Picture, New Space…, View Library, View Archive, Settings,
  Import from Another Browser, Set Up Margin, Themes, each Settings category (Appearance, Tab, Browser, Apps & Startup,
  AI, Link Rules, Edit Keyboard Shortcuts; one the platform's Settings doesn't draw is left out).
- **Undo and Redo** are the sidebar's since 2026-12-28 (`decisions/2026-12-28-undo-and-clear.md`, ⌘Z and a toast's button).
- **The Actions scope**: **Tab with nothing typed** (as Tab enters a site's search; Tab again with nothing typed leaves it;
  Backspace on nothing or Escape too): its pill "Actions" in the space's colour, commands only, all of them in the
  catalogue's order before anything is typed.
- Outside the scope, commands come from two characters typed, matched when every typed word starts a word of the title or
  another name (three letters or more: anywhere in it, or its letters each starting a word). No commands with nothing typed.

## 6. Ranking

- **The rule, one copy: margin-core `library/ranking.rs`** (its words in full there). Every row that matches (each
  typed word in its title or address, a command's in one of its phrases) scores
  `match + prior + recency + often + visits + domain + app + learned − current − searchPage` (`visits`: a history row's,
  section 7):
  - `match`: per typed word, a title's start 160, another word's start 120,
    inside a word 100, letters in order (5 next to the last, 1 apart, +3 at a word's start); +2 a letter typed, −0.1 a
    place in, −0.01 a letter of the field; the address 10 lower than the title; a command all its words in one phrase,
    its title 5 above its other names, inside a word only from three letters and 40 lower, scattered only when each letter
    starts a word ("nqt": New Quick Tab; since 2026-12-28); an app only by a word's start of its name.
  - `prior`: an open tab of this space 30, of another 10; a tab not open 25 / 8;
    a pin 20 / 8; an archived page 0; an app 0; a command 12, greyed −30 more.
  - `recency`: `10 × day / (day + age)`, halved a day after the last use.
  - `often`: `20 × f`, f the core's `N / (N + 3)` of the row's picks (each count decayed).
  - `domain`: +40 when what's typed is the site's domain or its first label ("github").
  - `app`: +100 its name typed in full, +20 from its start.
  - `learned`: `150 × max(w × rel)` over the row's picks: rel 1 for the same
    text, 0.75 typed further than then, 0.4 typed less; w the core's weight now: `0.5^(age / 14 days)` ×
    `(1 + 0.1 × min(n − 1, 5))` × (1 for its text's last pick, 0.5 for an older one). 75 or more makes it the top hit;
    the search itself (the go row or a suggestion) picked for the text keeps a top hit off.
  - `current` (the tab in front) −25; a page of search results −60.
  - Order: a command typed in full first of all, the top hit (a clear match or learned), the typed text's own row, the
    engine's suggestions, the rest by score (six with the top hit), three archived pages; ties by last use. A command is
    either only by its own name (since 2026-12-29): three fifths of its title or of a name of several words, or the first
    word of a title of two ("pin"); an everyday word it's also known by ("memory", "search", "open") is searched, the
    command right below, until it's picked for that word. A space's or folder's: with its verb and some of the name
    ("go to new york", "pin recipes"), the name alone, of one word or more, being searched the same. The top hit
    is never the tab in front (Return would do nothing), nor a command that closes tabs or a window (`CLOSES`: only its
    words in full put it first; "cl" and Return closed the tab; since 2026-12-28); a tab or pin that fits may come first
    instead, another command not.
- **Where each part lives.** The rule and weights: ranking.rs. What was learned: the core (`library/learned.rs`),
  beside the library's files (`data/app/command-bar/learned.json`), never in its set (so never synced to a copy),
  the last 500 picks, each forgotten as its weight falls under 0.02. The core says it to each Margin window in the
  state (`"learned":{"picks":[[text, row, w]],"often":{row: f}}`, weights already decayed; no key when nothing's
  learned). The page ranks each keystroke with `extension/shared/ranking.ts` (the same rule in TypeScript) and reports
  a pick (`palettePicked { query, key }`, ui/host-app.ts) through the normal request path (session/ui.rs → the library
  object, which learns it and tells its observers).
- **No drift:** the core's test writes and checks `tests/fixtures/ranking.json` (its WEIGHTS and its answer, rows,
  order and scores, for 64 cases: titles, addresses, accents, other scripts, emoji, apps, commands, the Actions scope,
  learning); `tests/command-bar-ranking.test.ts` runs every case through the TypeScript and asks for the same answer and
  the same weights. Either side changed alone fails. Text is compared by UTF-16 units on both sides.
- **Privacy:** typed text stays in Margin.app's folder; the log says counts only; Settings › Browsers has "Clear What
  It Learned" (`paletteForget`: the file and its backup removed).
- **New Window** is the core's command (⌘N's key cap), `window.new` → `newWindow` → the core's `newWindow` route →
  the app's own way to open one (as ⌘N; the Mac's MarginWindows.open). An app with one window says `newWindows: false`
  and it's greyed there.

## 7. History

- **What's recorded** (margin-core `library/history.rs`, `session/visits.rs`): a visit (the address, the page's title,
  the time, the item and its space) for a page loaded in a tab Margin hosts, in any of its browsers, or in its preview
  card or a quick window. Never the browser's own history: no Full Disk Access, no folder to pick. The signal is the copy's
  (`push visit`, from the `tabs.onUpdated` the hosted module already hears: a load done, a site's own address change once
  loaded, the title after), only for its tabs tagged as items in the windows the app hosts, never a private window's or the
  person's own; the core checks the item is open in Margin for that profile (Safari: in one of its hosted windows), a web
  item, the address `http(s)` with a host and no user name (so never about:, data:, blob:, file:, an extension's or
  Margin's own page), "Keep history" on. A redirect's hops aren't said (the address the load ended on); a page that sends
  itself on with a script once loaded can't be told from a page the person went to.
- **One visit for repeated loads:** the same page (its fragment and a last `/` aside) loaded again within 10 minutes of
  its last load, in any tab, is that visit (its time moved on): a reload, a page that says it loaded twice, going back
  to it. Its title: a load's, and the title said within a minute of its load; never emptied.
- **Where:** `data/app/history/visits.jsonl` beside the library (never in its set, never synced, never in a window's
  state, the log counts only). Lines appended by a thread of its own (several waiting in one write); written whole
  (temporary file, flushed, renamed, no backup kept) when it has grown past twice its visits, when old visits went, and
  at once after a delete or a clear. Read on that thread as Margin starts. Bounded: 90 days (looked at hourly as pages
  load, and as it's read) and 50,000 visits (past that, the oldest go, down to 49,500).
- **The search:** the page sends what's typed (`history.search`, the session's request path), the core answers its
  best 8 pages, ranked by section 6's rule with a history kind: `prior` 5 (under every tab and pin), `visits` `15 × n /
  (n + 3)`, `recency` of its last visit, the exact-domain boost, what was learned (`hist:<16 hex>` keys, no address in
  learned.json); matched by a word's start, or from three letters inside a word, never by scattered letters. The pages
  the bar offers already (an item's, open or not; a pin's; a favorite's; an archived page's) are left out: an open
  tab beats its history row ("Switch to Tab"). Measured with 50,000 visits over 20,000 pages (release build):
  6.5 ms for one letter matching nearly every page, about 1 ms from two letters.
- **The rows:** title, its address after it, "History" on the right, the site's icon when Margin has it; ⏎ opens the
  page in a new tab (over Margin's new-tab page: there). The page keeps the last answer and the pages before it that
  may still match, ranks them with every keystroke by the same TypeScript rule (the shared vectors have ten history
  cases), and draws an answer's new pages below the rows already shown (the first 8), never above them; the next key
  ranks them freely. ✕ on the hovered or selected row, or ⇧⌫ on a row reached with ↑/↓ (⇧⌫ right after typing a
  capital stays a letter's delete), or ⇧⌦: the page's visits removed (`historyDelete`), the bar open.
- **View History** (the core's command, since 2026-12-28; `activity.history`): every page visited, newest first, by day,
  in the panel of Media and Downloads (`ui/behaviors/activity.ts`): searched by any words, opened in a new tab, deleted.
- **Settings › Browsers** (Margin.app): "Keep history" (on unless turned off; off: nothing more kept, no History rows
  shown (the core answers none; the store stays until cleared), and Margin's prompt offers to clear: The Last Hour,
  Today, Everything, Keep It), "Clear history" (the same ranges, Today since this computer's midnight; Everything also
  clears what the command bar learned, which has a button of its own too).

## 8. ⏎ with modifiers

One copy of the rule, `extension/shared/palette-ways.ts`, for ⏎ and for a click on a row
(`decisions/2026-12-05-command-bar-modifiers.md`);
each way's request is `app/shared/ui/actions.ts` `paletteWayRequest`. Ctrl stands for ⌘ on Windows.

| Keys | ⌘T's bar | ⌘L's bar (it edits the tab in front) |
|---|---|---|
| ⏎ | a new tab, in front | the tab in front goes there |
| ⇧⏎ | the same as ⏎ | a new tab in front, the page kept |
| ⌥⏎, ⌥⇧⏎ | a split with the tab in front, the new pane on the right; in a split, a pane more | a new tab in front |
| ⌘⏎ | a new tab behind, the bar staying open with its text | the same |
| ⌥⌘⏎ | the preview card | the preview card |
| ⇧⌘⏎ (the Mac's) | a private window | a private window |
| ⌥⇧⌘⏎, ⌃⏎ | nothing | nothing |

- **⌥⏎**: a tab's row (open or not; a pin's with its tab) `addToSplit`; an address, a past or archived page, a pin with no
  tab, a search or a suggestion `newTab`/`search` with `split` (margin-core's newTab makes the item and puts it in the
  split of the item in front as one change, shown as the split, never alone first). Needs a page in front (not Margin's
  start page or Settings): with none, as ⏎. One that wouldn't fit: refused with Add to Split View's toast, the bar
  open. The tab in front's own row: as ⏎.
- **⌘⏎**: `newTab`/`search` with `background`: a kept item in the space (a row in the sidebar, loaded when it's picked:
  Margin.app keeps one page at a time open, the rest closed-and-kept), never marked used (no space's front, no close's
  next, no split's partner). The bar stays open with what's typed and the field keeps the keys.
- **⌥⌘⏎**: the preview card at the page or search (`peek.go`, Quick Tab's own way to the card; behaviors/card.ts
  `openAt`). Without Margin.app's card: a new tab.
- A row of no page (an installed app, a command, Margin's own pages) runs as ⏎ alone (but for the keys that open nothing).
- **⌘L's bar** (and a click on the address, the sidebar's or the page toolbar's) has gone there in the tab in front since
  2026-12-28 (`decisions/2026-12-28-the-address-edits-the-page.md`); before, it opened a new tab.
