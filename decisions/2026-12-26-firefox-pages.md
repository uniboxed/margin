# Firefox's pages in Margin on the Mac (`feat/firefox`, 2026-12-26)

A web item can be Firefox's: its page is a window of Firefox's beside Margin's sidebar, as Chrome's and Edge's are (2026-12-23-mac-chromium-popups.md). Built and tried with Firefox Developer Edition 163 and an
empty profile; the add-on needs Firefox 140 or later.

## How

- Margin's extension is built a third time, for Firefox (`extension/engines/gecko/`, `dist/gecko`), and linked as the others are: `margin-connector`, whose host file goes to `~/Library/Application Support/Mozilla`.
- Each item has a popup window made around its tab. Firefox can do that without loading the page again, and the window has a title bar and nothing else, which lies under Margin's toolbar.
- Margin starts Firefox itself, as it starts Chrome, and quits it with itself. One the person has open is left alone, and said.

## Where Firefox is different

- **Its extensions run only once it has shown a window.** So it starts hidden with an empty one, which is put under Margin's as it's shown and closed when the copy has linked.
- **That window is a private one.** Where Firefox is set to open the last session's windows, the first ordinary window of a run brings them all back. A private one doesn't, and the session stays kept.
- **It takes a Dock icon with its first window** (`nsCocoaWindow::Show`), whatever it was started as, and started without one it comes to the front at that moment. So it's started with one: a Firefox icon is in the
  Dock while its pages are open. Chrome's and Edge's have none.
- **A popup's new tab goes to an ordinary window**, seen for a moment, and that window brings the last session back. So in a window of Margin's, a link or a `window.open` that asks for a new tab opens a popup
  instead (`new-tabs.ts`). Firefox gives that one an address bar, so the copy makes one without around its tab at once, in the same place, and that's the new item's window. A page's own sized window (a sign-in) is left as the page asked for it.
- **`windows.remove` isn't answered** when the window closes at once: Firefox listens for the closing only after it. `closesWindow` (handoff.ts) hears the closing itself.
- **An extension's pages may only use `wss:`** by default (`upgrade-insecure-requests`), and the link is `ws://127.0.0.1`: the add-on has a content policy of its own. Its origin, `moz-extension://<id>`, is another
  in each profile, so the app takes any: the link's token is the proof, as before.

## Found on the way, for Chrome and Edge too

- **A link opened behind its page (⌘ or the middle button) came in front**, with the row before still marked: the Mac's engine didn't know such an open. It does now (`openBehind`): the page is made ready out of sight.
- **A new item kept its address for a title** when its page had loaded before its show was answered, for an item that names no profile.

## Left

- **An ordinary Firefox keeps only add-ons signed by Mozilla**, which needs a Mozilla account. Until then: Firefox Developer Edition or Nightly with `xpinstall.signatures.required` off, or for one run `about:debugging`.
- The page toolbar's site settings and extension buttons, and the developer tools, aren't there for Firefox's pages.
- "Open Link in New Tab" in Firefox's own menu still makes an ordinary window, under Margin's.
- Firefox's own settings (⌘,) and its other pages open in an ordinary window of its own, on the Desktop Firefox had it on last, with the person's saved tabs: as Firefox does by itself.
- A page's window closed in Margin is among Firefox's "Recently Closed Windows" as any other, of which it keeps a few.
- Firefox on Windows and Linux.
