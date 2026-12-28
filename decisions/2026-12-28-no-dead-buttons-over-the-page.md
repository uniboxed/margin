# Nothing over the page is drawn that does nothing (`fix/page-split`, 2026-12-28)

Arcadia drew Arc's controls Margin didn't have yet, inert (Tirth's choice of 2026-11-25). In the site panel that left Share and Capture Text
looking like working buttons, Automatic Picture-in-Picture "Unavailable" while it was on, and two dead tools in Developer Mode's bar. That
choice ends here: a control works or isn't drawn.

- **Share** opens macOS's own share menu under the site controls' button (`PageShare.swift`, NSSharingServicePicker), with the page's address
  and title. Margin is made the active app for it; the keys go back to the page as it closes, unless another app came in front by what was picked.
- **Capture Text** reads the words in the same picture Copy Screenshot takes (the browser's own, never the screen) with macOS's Vision, on this
  Mac, and copies them as lines.
- **Auto Picture in Picture** is the setting Settings has under another name (`autoPip`), one for all sites, and says so. (The full "Automatic
  Picture-in-Picture" was cut off in four themes' fonts.)
- **Network Inspector and Inspect Element** are gone, their icons too: the browser's inspector has both.
- **One way to each thing.** "Notifications", the Settings heading's button and "Site Permissions…" all opened the browser's settings for the
  site: one row now, Site Settings. Of the extensions' three buttons the one beside the pins is left.
- **One press at a time.** The same control pressed again before it's answered is not an error: its button stays pressed till then. One pressed
  while the list of extensions is being read waits for that. The app answers `busy` to one that comes while another is under way.
- **Pins past the fourth** (the second beside the sidebar's address) are a press away: a puzzle piece after them, and the panel says which show.

**A pane's Split View Options never opened for an open page:** its menu looked for the split by the tab's number, and a split names its panes by
their items. Only the tests' splits were named by numbers.

Not seen on the real screen: Share's menu (whether it stays as Margin comes in front), Capture Text on a real page.

Tests: tests/theme/toolbar-arc.test.ts, chrome.test.ts, tests/split-view.test.ts, session-rules-tests.swift.
