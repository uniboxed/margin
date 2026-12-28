# One card says why a page or an app isn't there (`fix/messages`, 2026-12-28)

An app or a page that couldn't be opened ended as the empty New Tab, with the reason in the log only. Margin's permission missing, its
extension turned off in Safari, a browser that didn't start, an app with no window: all looked the same, as if nothing had been pressed.

- **One card in the page area** (`PageState::Failed`, margin-core `session/failed.rs`), beside the ones for a minimized app and for one open
  outside Margin: what happened, what to do, one button. The core gives a code (`why`), the page has the words and the button
  (`app/shared/ui/page-card.ts`), one table for every app, browser and theme. The item picked is the row in front, and what was shown before is put away.
- **Every show that ends with nothing shown has it**, unless it was given up (another pick, its row or window closed, Margin quitting). No reason known: "Couldn't
  open", Try Again. A window that comes late after all takes the card's place by itself, as it took the empty page's.
- **A split says the same in its pane's box**, with the same button, so there is no corner notice for any of it any more: `browser-start`, `browser-profile`,
  `browser-outside` and `safari-restart` are gone.
- **The person's own Safari is treated as any other browser.** It was asked about in a notice while the page waited behind its loader; its answer could be
  kept for a later page, and then quit Safari without a word. Now the card says it's open outside Margin and what quitting it loses (as decided on 2026-11-26: always said
  first). Its button asks it to quit, the card says what that waits for ("Safari is still open. It may be asking you something first.", Show Safari), and the page comes by itself once
  it's gone, whoever quit it. `session/restart.rs` and the engine's `restartSafari` went with it.
- **Margin without its permission** (Accessibility; System & App Protection Override from macOS 27.3): on the card of a failed open only, never at the start, since a permission
  given for some apps can still read as not given. Looked at once a second while that card is up.
- **Margin's extension off in Safari:** macOS is asked once the link is 5 s late, and again every 5 s. Off ends the wait. On, or not known, never does; after 10 s the loader says Safari is
  taking a while. **In Chrome, Edge, Brave and Firefox** their own files are read before the browser is started: "missing" or "off" is said at once, anything else is waited for as before (30 s), then the files are asked again.
- **A browser that quits under its page** gets the card too (Open Again). An app that quits doesn't: that is the person's own act, or macOS says it.
- **While a browser is started for a page** its loader is there from the pick. Nothing was seen of it for as long as the start took.
- **Notices:** a question stays until it's answered, closed or timed out, and the next waits. Being replaced is no answer any more ("Not Now" was taken from it, and the question about the default
  browser never came again). That one gives way to everything else, and is asked only once something has been shown.

**Not checked on the real screen:** that macOS's word on the permission changes without Margin being started again (27.3), that Safari's Extensions settings come in front of Margin, and that a browser shown from
its card takes the person to its Desktop.
