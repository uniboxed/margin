# A site's settings, extensions and developer tools for Firefox's pages (`feat/firefox`, 2026-12-26)

What [2026-12-26-firefox-pages.md](2026-12-26-firefox-pages.md) had left. The page toolbar's buttons do for a Firefox page what they do for Safari's, Chrome's and Edge's. Tirth: "fix the remaining things
properly as well please".

## How

- **An extension** opens as in Chrome (2026-12-26-chromium-site-settings-extensions.md): the copy makes an ordinary window round the page's tab, Margin presses the extension's own button by Accessibility, and
  the page has a popup round it again once the panel is closed. What's on the page stays where it is.
- **Which there are, and their icons**: read from the files of the profile Margin's Firefox holds open (`GeckoExtensions`: `extensions.json` and each add-on's own manifest). Nothing is written there.
- **What a site may do**: Firefox's own Page Info window, at its Permissions. **Its add-ons and developer tools**: Firefox's own page and tools.
- **Firefox's buttons are known by names of their own** (`AXDOMIdentifier`: `unified-extensions-button`, `<add-on>-BAP`), the same in every language. A menu item is known by its keys.
- **Firefox builds its Accessibility tree only once an app asks for it**, and keeps it until it quits, which costs it some work. So Margin asks as one of these buttons is pressed, never before.

## Margin's windows among "Recently Closed Windows"

Firefox keeps a few closed windows, and each page closed in Margin pushed one of the person's own out. The copy takes its own out again (`closed-windows.ts`). That needs the `sessions` permission, which Firefox
words "Access recently closed tabs". Only windows of Margin's with one page or none are looked for, by the moment they closed.

## Tried

Firefox Developer Edition 163, an empty profile and a small extension with a panel, macOS 27.3: one page and both halves of a split, a pane of 30 %, Margin's toolbar on and off.

## Left

- The icons of add-ons people really have weren't looked at, only the test one's.
- **Firefox's icon stays in the Dock** while its pages are open. Firefox puts itself there with its first window, whatever it was started as, and has no setting for it.
