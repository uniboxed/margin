# An extension update is taken in while nobody is at the Mac (`feat/margin-0-2-1`, 2027-01-01)

A browser puts a new extension in place once the old one is idle. Linked to Margin it never is, so an update that Google or Mozilla had approved would have waited for the browser's next start, for some people for weeks.

- **The app says when, not the extension.** The extension can't tell whether somebody is looking at Margin; the app can. It waits for a locked or dark screen, or 10 minutes with nothing touched, seen twice. Turned down: at once (the link is gone for a moment, in the middle of somebody's work), and a notice with a button (one more question, about something nobody has to know).
- **What can't be found again isn't risked:** private windows, the small window for a link, and sound wait.
- **The app says when to look, too.** It knows from its feed what the Chrome Web Store has, and asks a browser with an older one to look there now. By itself the browser would get to it hours later.
- **Tried in Chromium:** started again, linked again in under a second, the same window and tab, what was typed still there (`tests/e2e/chromium-hosted.test.ts`). How a store's own update arrives can only be seen with the first one the store gives out.

How it works: `docs/UPDATES.md` "The extension's turn".
