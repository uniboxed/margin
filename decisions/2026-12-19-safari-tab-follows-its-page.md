# A hosted Safari tab's own navigation reaches Margin (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real screen, macOS 27.3).** A plain click in a Google page shown in Margin showed the Walmart page,
but Margin's address field and the item's row still said Google 30 s later, and history got no visit. Two causes, each
measured with log lines in the copy and the app:

1. **The link opened a new tab, and Safari says no opener.** Google's result links open in a new tab. Chromium reports
   such a tab (`webNavigation.onCreatedNavigationTarget`, or `openerTabId`), and the copy says it to the app
   (`hostTabOpened`), which makes it an item of its own (session/tab_opened.rs). Safari has neither: its new tab came with
   no opener and no address, so nothing was said. The tab showed in Margin's page area as an orphan, with Margin's
   address and row still on its opener's page.
2. **Safari restarts the copy's background often** (each time Margin comes to the front, among others), and every
   window and tab gets a new id then. The copy's tags (which tab is which item's), its windows and its pins live in
   memory only, so after a restart a load in an item's tab was never said (`visit` needs the tag). The app found its
   windows again (relearn.rs, issue #124), but not the tabs. The item's next show also made its page again in a new tab,
   and a pin's links stopped opening the card (the page asks the copy whether it's a pin's).

**Decided.**

- **A new tab's opener, when the browser says none:** in one of the app's windows (an item shown there; never the card's
  window, a popup, or one of the person's own), it is the tab Margin last showed there (`frontIn`, set by each show and
  each retag), while that tab is still an item's. Never for a tab a show is making (`showing`), a blank one a move
  leaves, or ⌘T's new-tab page. The rest is the existing path: `hostTabOpened`, the app's new item nested under its
  opener as Arc does, `hostAdoptTab`, shown in place.
- **Tags found again after a restart (`hostTags`):** once a new link's windows are looked for (relearn.rs), the app says
  what each of its windows holds: its items open there and the one it shows. For each item the copy keeps a tag still
  kept. Otherwise it takes:
  - for the item the window shows, the one untagged tab at its address, else the window's front tab, but only when no
    other item of that window is at that tab's address;
  - for each other item, the one untagged tab at its address.

  Several candidates: none, never a guess. Its windows are the app's again (the card's as the card's), a pin's tab and
  the card's are said to their pages again, and nothing is made, moved or closed. The answer gives each tab's page now;
  a page the shown item went to meanwhile (its load done) is taken as its visit would have been: its row, its address,
  history.

**Checked.**

- Unit tests:
  - tests/hosted-tabs.test.ts: retag, its refusals, the Safari opener fallback, and a show's own tabs never taken as a
    page's.
  - session/relearn_tests.rs: `hostTags` asked after `hostWindows`, its payload, tab ids kept, the page gone to taken, a
    page still loading or the same page not taken, and an old copy's refusal.
- The real screen:
  - A Google result opened in a new tab became the item "Red Bull, Sugarfree Energy Dri…" under its opener, with the
    address walmart.com.
  - A same-tab click updated the row to "Red Bull - Walmart.com".
  - After a background restart ("1 tagged again by its copy"), a click updated the row to "Google".

**Left open.** A page's thread switch that changes neither its address nor fires Safari's title event (Google's AI Mode
threads) can't be said: Safari reports nothing.
