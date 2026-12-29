# Private windows open inside Margin (`feat/private-windows`, 2026-12-29)

⇧⌘N opens a private window of a browser's as an item of the space it's pressed in. The Mac only.

- **It's the browser's own window, whole**, in the pane: its tabs, toolbar and address field, as an app's window is shown. Not a
  page of Margin's with the history off: only the browser can forget what was done in it. What's inside the pane looks as the
  browser draws it, dark or purple in some; the row, the frame and the mark are the theme's.
- **It's in memory only** (margin-core `session/private.rs`): its row is always "Private Window", with no title, address, icon or
  sound, never in a split, a folder or the pins. It's in no library, history, archive, crash record or window title, not in the
  command bar, and the chat can't read it. The log has its browser, the window's number and times. The command bar
  doesn't learn a pick made with ⇧⌘Return or a pick of New Private Window. Suggestions still run while typing.
- **Never a normal window in a private one's place, and never another browser's.** What can't open says why on its card. So the
  command line's `--incognito` isn't used: where private windows are turned off, Chromium opens a normal window for it.
- **How each is asked**: Chrome, Edge and Brave by Margin's add-on in the space's profile (`hostPrivateWindow`; the browser answers
  an add-on that isn't allowed in private windows with nothing, which means it was made), and by the menu's item where no copy is
  linked yet; Safari by its menu's item; Firefox by its menu's item (⇧⌘P: its ⇧⌘N opens the last closed window), with an address by
  starting it once more with `-private-window`. A cold start uses an empty private window. Margin checks that the menu
  allows private browsing before entering the address in that window. The menu is found by its key through Accessibility. One that's gray
  or gone means they're turned off. Which way, word and key: the browser table (`app/engines/browsers`).
- **The window is found by what's new**: the browser's one new window near the pane that isn't a page's. Two at once and it's nobody's,
  rather than a guess.
- **Its keys are its browser's**: ⌘T, ⌘W, ⇧⌘W, ⌥⌘W, ⌘L, ⌘D, ⇧⌘C, ⇧⌘T and ⌘1–9 go to it, so what's typed never lands in a normal
  tab. ⇧⌘N, ⌘N, ⌥⌘N, the arrows, ⌃1–9, the split's keys, ⌘Q, ⌘M, ⌘H and ⌃⌘F stay Margin's.
- **Settings › Browsers, "Open private windows in"**: the same browser as web pages, or one chosen.
- **It closes by its own close button**; the row stays until the window is gone (a page may ask first). With its space deleted it
  closes; when Margin quits it's closed before its browser is, since Safari would open it again otherwise.
- **One Margin didn't ask for** (⇧⌘N pressed in the browser itself, a link opened in a private window, one left by a crash) gets a row
  too, "Safari Window" with the browser's icon: which kind it is can't be known, and nothing of it is read.
- **Safari's private toolbars are left as they are** (changes `2026-12-20-safari-bare-built.md`: three of the identifiers
  it hides were a private window's): its address field is the only one there is.

Left for later: a private window in a split; Windows.
