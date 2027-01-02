# A link opened over a page is in its space's own browser, and the preview card works in all of them (`feat/brave-duckduckgo`, 2026-12-27)

Two faults, there since Chrome's pages came to the Mac, found with Brave as a space's browser.

- **A link from another app, and Quick Tab's choice, went to Safari** in a space whose browser is another one and that names no profile, as a space does
  until the person picks one. Safari was started for it. Now the browser's own copy is used, as a new item's is there (`space_profile_now`). That browser
  not linked yet: the link opens as an item, which starts it, and no card.
- **The card was never laid out** in Chrome, Edge or Firefox on the Mac: the core's name for its window ends in `#card`, the Mac's didn't, so the window
  that came was nobody's. `HostTarget.browserWindow` has a role now, as Safari's has.

Seen in Brave: laid out in 128 to 145 ms, Esc closes it, ⌘↩ makes it an item with the page kept (215 ms).

**Quick windows stay Safari's** (2026-12-05-outside-links-card-or-quick-window.md): a link from elsewhere in another browser's space is an item.
