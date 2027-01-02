# The thirteen looks and Smart Intelligence join the Arcadia branch (`chore/join-themes-and-smart`, 2026-12-27)

`feat/ui-choices` (thirteen looks on Arcadia, Edit Theme on Settings' Appearance page) and
`feat/smart-intelligence-controls` (the Brief, chat, comparing, the calendar, and a switch for each) were joined with
Arcadia's branch and gone through. Local only, not pushed.

## Changed in the joining

- **Morning updates need Local Brief.** The switches' own decision (2026-12-26-smart-intelligence-switches.md) had them
  on their own. But a morning run writes the local Brief, and with Local Brief off no page shows one: it would have
  asked the on-device model every morning for nobody. Local Brief off is Morning updates off, in the app
  (`Shell.smartEnabled`) and on the page, and its switch only shows while Local Brief is on.
- **App activity off leaves app names out at once**, also those already noted: of the Brief page, and of the Brief a
  chat attaches. What was noted stays until it's cleared or runs out, as before.
- **A switch works at once.** Morning's timer follows its switch and Local Brief's without a page opened or a start, and a
  conversation goes with Ask. (Told by the settings' own word, `onKeys`: the library's observers don't hear of settings.)
- **"Ask Smart Intelligence…" shows only where it works**: neither in the page's menu nor alive in the menu bar while Ask
  or all of it is off.
- **⌃⌘I works while an app is shown.** It was only the View menu's shortcut, and with an app or a page shown the menu
  bar is that app's, so it could never be pressed where it's meant for. It's now one of Margin's own keys, let go while
  Ask is off, changed or turned off in Settings › Keyboard. The row is also in the shown pin's and favorite's menus.
- **The calendar's entitlement.** Margin.app is signed with the hardened runtime, which refuses the calendar without
  `com.apple.security.personal-information.calendars`, whatever the person answers. make-xcode.sh sets
  `ENABLE_RESOURCE_ACCESS_CALENDARS` for the app's target alone; the extension doesn't get it.
- **The Brief is a page of Margin's own**: `margin://brief` in the address, its own icon, and never offered by the command
  bar from another space.
- **"Everything runs on this Mac" is gone from Settings.** The Test button does ask the provider a person chose (a made-up
  question). It now says that pages, text and events stay on this Mac.
- **A provider that stops with `schema_enforcement_failed`** is told apart as an answer in the wrong shape.

## Found on the way, older than both branches

- **Chrome's and Edge's site settings and extensions page closed right after opening.** The browser says the new window's
  tab before it answers with the window, so since the Firefox work (`faf9ceb8`) Margin took it for a page the person had
  opened, made room for that one, and closed its own. It now waits to know its own window first.
- **The app's end-to-end checks didn't build after the merge** (the Brief's used a stand-in that has another name since the
  windowed hosting), so the Brief's scenario hadn't run with it. It does now.

## Looked at

Settings › Smart Intelligence and the Brief page in all 18 themes, light and dark. A switch's help text is drawn by no
theme (true of every switch in Settings), so nothing a person must know may stand only there.
