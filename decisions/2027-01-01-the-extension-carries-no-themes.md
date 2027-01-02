# The extension carries no themes (`feat/store-first`, 2027-01-01)

Each browser's extension had every built-in theme in it: 15 of its 16 MB, three times in Margin.app, and all of it to Google for
each review. Its background read the one in use and sent it on the link (`theme`, docs/PROTOCOL.md). Now it has none and sends
none: 0.5 MB an extension.

**Nobody needs them.** The app has all built-in themes itself since 0.2.0, and took a linked copy's only where neither a space, nor
Margin's settings, nor the profile's named one it has (`ShellHosted.swift hostedTheme`); without one it draws Arcadia, the default, which
is what that copy would have sent. Windows never took one. Only 0.1.0 drew with the extension's, and an extension of 0.2.x doesn't
work with that one anyway: it shows pages in a page box that has been out of the extension since 2026-11-16.

- The app still takes the message (an older copy sends it), and its tests still play such a copy.
- What an older copy kept of it in the browser's storage (`uiTheme`, up to 3 MB) is cleared once.
- **All three engines' alike**, not the store's alone: one build less to tell apart, and every download smaller.
