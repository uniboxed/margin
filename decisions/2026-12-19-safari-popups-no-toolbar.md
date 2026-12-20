# Only a Safari popup window is free of a toolbar in full screen; an ordinary window's toolbar is forced down by every sheet (`feat/arcadia-library`, 2026-12-19)

Asked whether Safari can be shown in full screen with no toolbar at all, one that never comes down, not on Print, Save or anything else, rather than a hidden one. Tested on macOS 27.3. Safari was launched with Margin's own arguments (`HostEngine.safariArguments`), outside Margin, against a local test page with a button for each trigger. A sampler recorded every on-screen Safari window every 15 ms, with its frame and alpha.

## An ordinary window: no

- **Disassembly (AppKit, 27.3).**
  - `-[_NSFullScreenMenuBarCompanionController windowDidChangeSheetNotification:]` calls `_enableFullScreenForceVisibleForToolbar:` on every `NSWindowWillBeginSheetNotification` of the window.
  - It checks only the controller's own state. There is no preference, user default or delegate answer that skips it.
  - About 650 AppKit defaults were listed. None of them turns this off.
- **What brings the toolbar down over the page.** The toolbar rests at y −18 and comes down to y 34. These triggers bring it down:
  - Print (⌘P and `print()`), Save (⌘S), ⌘L, ⌘F, ⌘D;
  - the geolocation, notification and camera prompts;
  - a file input;
  - Safari's Save Password sheet.
- **What doesn't.** These are drawn in the page or don't use a sheet:
  - hover at the top edge (with `-NSMenuEnableMenuBarAgent NO`);
  - `alert`, `confirm` and `prompt`, HTTP auth, the download prompt and the download itself;
  - a link opening a new tab;
  - ⌘W, ⌘[, the leave-page prompt;
  - element full screen.

## A popup window: yes

A popup is a window made by `window.open(url, name, 'popup,…')` or by an extension's `windows.create({type: 'popup'})`.

- **There is no toolbar to come down.** Opened from a full-screen window, a popup opens straight into full screen in its own Space:
  - the page fills 0,34 1710×1073;
  - its only companion is a 32-pt title bar, which stayed at alpha 0.00 throughout.
- **Nothing showed at the top for any of these:**
  - hover at the screen edge and over the page's top 32 pt;
  - Print (⌘P and `print()`), Save (⌘S), ⌘L (does nothing), ⌘D;
  - the geolocation and camera prompts (notifications didn't prompt, because that site was already denied);
  - a file input;
  - Save Password.
- **Clicks at the page's y 11 and y 30 reached the page.** The bar at alpha 0 doesn't take them.
- **⌘F is the one exception.** It shows Safari's find bar inside the content area, about 23 pt tall, pushing the page down. It is not a toolbar.

## What a popup route would cost

- **One tab per window.**
  - Every item would be its own popup, taken in as its own tile.
  - A link that opens a new window from a popup (`target=_blank`) makes an ordinary Safari window, with a toolbar, in its own full-screen Space. Safari slides to that Space. It would have to be caught and turned into a popup.
  - Moving a tab out of a popup was refused in the 27.2 lab (`docs/SAFARI-TOOLBAR.md`).
- **Extension buttons.** A popup has no toolbar, so it has no extension buttons. Margin presses those through Safari's toolbar (`SafariChrome.swift`).
- **Untested so far:**
  - popups made by the copy, not a page;
  - popups in a Safari profile;
  - how a popup takes back/forward, zoom and Reader;
  - whether `windows.create({type: 'popup'})` from a full-screen window lands in full screen the same way.
- **Existing code.** The Chromium and Windows engines already open each item as an extension popup (`extension/background/hosted.ts`, `popupFor`), so a Safari trial can start from that path.

## Left open

Whether to build a toolbar-free Safari mode on popups is the user's call. It changes how every Safari item is hosted.
