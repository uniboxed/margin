# Store listings

What stands on the Chrome Web Store's page (and, later, Edge Add-ons). It can only be changed by hand, in the [dashboard](https://chrome.google.com/webstore/devconsole); new versions of the extension get there by themselves ([UPDATES.md](UPDATES.md) "The Chrome Web Store"). A change of the page goes through Google's review too: send it with **Publish automatically** off while a release is being made.

**Pictures**, since 0.2.0 (sent 2027-01-01): the icon (the logo at 96 × 96 in a clear 128 × 128, as the store asks), five pictures of 1280 × 800 ("Not another browser.", "Thirty-one looks.", "Type it, and there it is.", "Two things at once.", "A space for each part of life."), the small tile (440 × 280) and the marquee (1400 × 560). They're Margin's real interface from the website's live window, over the website's own skies, with its font. The pages in them are invented: nobody else's name, logo or page is on the store's page.

## Listing

**Name:** Margin

**Summary** (the manifest's description, 132 characters at most):
A new interface for the browser you already use: spaces, pinned tabs, folders and a command palette.

**Category:** Productivity (Workflow & Planning)

**Language:** English

**Description:**

Margin is a new interface for the browser you already use. It's not a new browser, and it's not another sidebar: it draws its own interface around your pages, and your browser, its profiles, extensions and passwords stay as they are.

• Spaces: separate sets of tabs, pins and folders for home, work or a trip, switched with a click, a swipe or a key.
• Pinned tabs and folders in each space, kept between sessions.
• A command palette on ⌘T: open a page, search, jump to any tab or space, or run any action.
• Split view: two pages, or a page and a Mac app, side by side in one window.
• Sleeping tabs that free their memory, and an archive of tabs closed for being idle, so a long day doesn't pile up.
• Themes: 31 built in, from Arcadia to Liquid Glass and 8-Bit, with pictures and options in a theme store, and themes of your own (HTML and CSS, sandboxed: no scripts, no network).
• Private: no account, no analytics, no ads. Your tabs, spaces, history and settings stay on your Mac. Search suggestions come from the search engine set in Safari or in Margin's Settings, and you can turn them off.

Margin needs its free companion app, Margin.app: it draws the interface around your pages. Get it at https://margin.style. It needs macOS 27 or later, on a Mac with Apple silicon.

See it, and try it in the page: https://margin.style
Margin is free software under the GNU GPL, version 3 or later: https://github.com/uniboxed/margin

**Homepage:** https://margin.style
**Support:** https://github.com/uniboxed/margin/issues

## Privacy practices

**Single purpose:**
Margin replaces the browser's tab interface with its own: a sidebar of spaces, pinned tabs and folders, and a command palette, drawn around the pages by its companion Mac app.

**Permission justifications:**

- `tabs`: To show the window's tabs (titles, addresses, icons) in Margin's sidebar and palette, and to switch, open, move, close and reorder them when the user asks, keeping each tab in its space.
- `storage`: To keep the user's spaces, pinned tabs, folders, archive and settings on the device.
- `alarms`: To close the private windows Margin opened a short while after its companion app is gone, even if the browser has put the extension's worker to sleep by then.
- `scripting`: To start Margin in pages that were already open when it was installed or updated, to stop a page's loading or put an unused tab to sleep when the app asks for it, and to open a page's new tab as an item of Margin's instead of a separate browser window.
- `webNavigation`: To know which page opened a new tab, so Margin puts it in the same space, and when a tab leaves its page, so the mini player stops showing what played there.
- `nativeMessaging`: To talk to Margin.app, the companion app on the same Mac that draws Margin's interface around the browser window. The two talk on this computer only.
- Host permission (all sites): Any site can be open in Margin. The content script tells the app what its interface shows of a page (what's playing, its background color, its place in the tab's history), whether something typed isn't sent yet, so that tab isn't put to sleep, and which link was clicked to open something new. To show the cover of what's playing, the extension fetches the picture the page names, without cookies.
- New tab page: In a window of Margin's, a new tab opens Margin's command bar over the page. In any other window it goes on to the browser's own new tab page.

**Remote code:** No, I am not using remote code. (All scripts are in the package. Themes are HTML and CSS only, shown sandboxed with no scripts.)

**Data usage** (Chrome counts data handled on the device too):

- Tick **Web history** (the addresses of open, pinned and archived tabs) and **Website content** (their titles and icons). Both are kept on the user's Mac: in the extension's storage and in Margin.app, over native messaging. None of it comes to us. If the user chooses an AI for Margin's Ask (beta), what they ask it can include site names and shortened tab titles, once they've agreed (PRIVACY.md).
- Tick all three certifications: not sold or transferred to third parties (outside the approved use cases), not used for purposes unrelated to the single purpose, not used for creditworthiness or lending.

**Privacy policy:** https://github.com/uniboxed/margin/blob/main/PRIVACY.md

## Notes for the reviewer

Margin's interface is drawn by its companion app, Margin.app (macOS 27 or later on a Mac with Apple silicon, signed and notarized): https://github.com/uniboxed/margin/releases/latest. To try it: install Margin.app, open it, install this extension, and pick Google Chrome in Margin's Settings › Browsers. Margin opens on a Desktop of its own: press ⌘T, type an address, and the page opens beside the sidebar. Without Margin.app, the browser works as it does without the extension, and a new tab is the browser's own.

## Distribution

Public, all regions. Free.

## The first upload

The first upload keeps the extension's ID (`njeebbcmlenfopaecfbphgcfihbdmkec`, the one Margin.app's connector allows): the zip has no `key` in its manifest and the private key as `key.pem` at its root, in PKCS#8 (`BEGIN PRIVATE KEY`, as Chrome writes it; the store can't read `BEGIN RSA PRIVATE KEY`: `openssl pkcs8 -topk8 -nocrypt` converts it, same key, same ID). Later uploads need neither: the store keeps the ID, and `scripts/chrome-store.mts` leaves the `key` out.
