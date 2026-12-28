# DuckDuckGo: not yet (`feat/brave-duckduckgo`, 2026-12-27)

Tirth asked for DuckDuckGo beside Brave. Its Mac browser is built on the system's WebKit, not on Chromium or Safari, so nothing Margin
has for the others fits it as it is.

**Read, not run:** their published source (`duckduckgo/apple-browsers`, commit `21805d6`, 2026-12-24) and the app's version 1.220.0.

- **Margin's extension can't be put in it.** It takes only the extensions of its own list, fetched with its settings and limited to those its
  code knows: Bitwarden, 1Password, LastPass and iCloud Passwords; four more password managers for its own staff. Any other is refused
  ("Unsupported extension"). There is no Developer mode and no loading from a folder.
- Its staff have a way round the list. Using it would mean Margin passing as DuckDuckGo's staff: never.
- **From outside there's too little.** A link sent to it opens as a tab of the window last used, never a window of its own; it can't be
  scripted (no AppleScript words, no Shortcuts actions found); each window has its tab bar and address bar. Margin would have no icons, no
  sound, no links between items, and no sure way to open, show or close one page.
- **If Margin were on the list, much is there:** popup windows and new tabs made by an extension, and native messaging (it looks for host files in its
  own folder, then in other browsers'). A tab moves only into an ordinary window or an empty popup.

**Recommended to Tirth:** not listed as a browser until Margin's extension can run in it. DuckDuckGo works in Margin as any app does. What
would change it: DuckDuckGo adding Margin to its list, or letting people load extensions themselves. Then it's a row with `Engine::WebKit`
and `Pages::Windows`, and its own code beside `app/engines/webkit/safari/` (docs/EXTENDING.md).
