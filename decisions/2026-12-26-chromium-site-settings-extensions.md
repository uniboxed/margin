# A site's settings and extensions for Chrome's and Edge's pages (`feat/windowed-trial`, 2026-12-26)

The page toolbar's two buttons answered only for Safari's pages. Tirth: "yes, get those buttons working for chrome and edge properly please". They do the same there now, by the
browser's own panels and pages: no pictures of a page, and nothing runs once they're closed.

## How

- **A site's settings, and Manage extensions**: the browser's own page (`chrome://settings/content/siteDetails`, `chrome://extensions`) in a small window over the page. It goes as
  something else has the keys (`hostBrowserPage`).
- **Which extensions there are, and their icons**: read from the files of the profile Margin's copy is in (`ChromiumExtensions`). Pins are kept for each browser and profile.
- **An extension**: it opens from the browser's toolbar and nowhere else, and a page's window is a popup, which has none. The kind of a window is given at its making. So the copy makes an
  ordinary window round the page's tab (nothing is loaded again), Margin presses the extension in the browser's Extensions menu by Accessibility, waits while its panel is open or a side panel
  lies beside the page, and has a popup made round it again (`hostToolbar`, `overBrowserToolbar`). Margin draws over the toolbar as over Safari's.

## Seen on the way, all put right

- The new window is black for two or three frames: the page's own plain colour lies over it for about 0.1 s.
- The new window isn't its browser's main one by itself. macOS gives the keys to the main one as a menu or panel closes, so another page, out of sight, stood over this one for up to 0.3 s,
  and in a split the panel shut as it came. It's made the main one before anything is pressed.
- In a split's lower pane the toolbar stood over the pane above, Safari's too. It goes no higher than the title bar did now, and the page starts lower for it.
- The split's other pane pressed: the panel closes and that pane has the keys. A side panel stays.
- Chrome calls a row "Reader, Ask on every visit", Edge "Reader Allowed only when clicked". One that can't be told for sure is left to the person, in the open menu.

## Tried

In a Margin of its own with Chrome for Testing 159 and Edge 159 (an empty profile each), macOS 27.3. With Margin's toolbar on, and in Chrome and Safari with it off: one page and both halves of a
split. Also Chrome with the sidebar hidden and the toolbar off. The person's own profiles weren't used.

## Left

- The page starts up to 55 points lower while an extension's panel is open, as Safari's does. With Margin's toolbar off and a side panel open, a plain strip stays above the page.
- Edge draws a thin dark frame with round corners about its page as long as its toolbar is there.
- Firefox isn't hosted at all yet.
