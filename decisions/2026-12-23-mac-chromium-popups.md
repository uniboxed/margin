# Chrome's and Edge's pages on the Mac are popups, as on Windows (`feat/arcadia-library`, 2026-12-23)

Follows `2026-12-23-own-desktop.md`. Supersedes `2026-12-18-mac-chromium-hosting.md` where it makes them ordinary windows in
full screen, with the browser's own "Always Show Toolbar in Full Screen" turned off for them.

Nothing takes the toolbar off an ordinary window of Chrome's or Edge's. A window an extension makes with
`windows.create({ type: 'popup' })` has none: a title bar of 32 pt and no more, as a Safari page's (read on 27.3 with Playwright's
Chrome for Testing). Margin for Windows makes each item's window so already (`Options::item_popups`), so the Mac asks for the
same (`HostedSession.Options.itemWindowType`): one popup for an item, its title bar under Margin's toolbar or painted over.

The browser is a run of Margin's own, started with no window and no Dock icon, and quits with Margin. One the person has open
already is left alone, and the page's card says so. (`HostBrowser.swift`.)

## Found with a real Chrome, and settled

- **No profile named.** Chromium gives an extension no profile id, so an item meant for Chrome is its browser's first linked
  copy's (`browser_profile_now`). While none is linked its pane keeps its loader, with the browser's own icon.
- **The link came late.** Chrome's copy asks for the link as Chrome starts, and the answer went out before the connector of its
  lasting port was up: it asked again 5 s later. A `link` now goes to a connector that says hello up to 3 s after it too
  (`LATE_RELAY`): linked 1.5 s after the press in place of 8, the page in at 2.2 s.
- **The title bar takes 33 pt** (`HostEngine.titleBand`), told to margin-core as the band above each item's page (`itemBand`). In
  a split with one page above the other it lies in the gap and under the upper page's end.

## Tried, and not

On the real screen with Playwright's Chrome for Testing 159 and Margin's own extension: opening with Chrome not running, side by
side and one above the other, the sidebar and a divider dragged (155 frames, none with a button), typing and shortcuts in either
page, a sign-in popup over its page, rows closed shown and hidden, another space and back, and quitting (both pages closed, the
browser gone, nothing left running).

Not tried: Edge, a person's own Chrome with several profiles, and a Chrome without Margin's extension (its page waits 30 s, then
its card says so).

Left: a link that opens in a new tab makes Chrome open an ordinary window first, with tabs and toolbar, seen for about 0.2 s
before the page has its popup.
