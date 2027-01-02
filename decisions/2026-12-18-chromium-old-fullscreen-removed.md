# Chrome's "Margin full screen" and "only in full screen" removed: they predate the hosted design (`feat/chromium-browsers`, 2026-12-18)

Supersedes, for the extension's Chromium engine, `DECISIONS.md` "Chrome: \"Margin full screen\", full screen without a
toolbar (2026-10-26)" and "Chrome: Margin only in full screen (2026-10-26)". Asked as part of making Chrome and Edge
work in Margin on the Mac: review the Chromium code from old Margin (Margin inside the browser), keep what fits the
hosted design, and say what went and why.

## What went

- **`extension/engines/chromium/fullscreen.ts`, whole.** `followFullscreen` turned any Chrome window that went full
  screen (the green button, ⌃⌘F) into the copy's own full screen (`windows.update({ state: 'fullscreen' })`), leaving
  it first; `toggleMarginFullscreen` did it on a palette action; `isFullscreen` and `tellTabs` told pages. Old Margin
  drew its sidebar inside Chrome's pages, so Chrome's toolbar sliding down on each tab change was Margin's problem
  there. In the hosted design Margin draws nothing in the person's own windows (DECISIONS.md "Hosted only"), and the
  windows it hosts are Margin.app's to place: the copy never changes their state by itself (that guard already
  existed, `isHosted`; Windows' overlay shell, the last place the follow still ran, is gone: `margin.exe` starts
  hosted). So it only ever changed the person's own windows, against their own choice.
- **The `marginFullscreen` capability**, the `toggleFullscreen` and `windowState` page requests, the hello's
  `fullscreen`, the action table's `window.fullscreen` → `toggleFullscreen` branch (the window's own full-screen button
  is the host's everywhere now, as it already was in Margin.app), and the `onBoundsChanged` listener in
  `background.ts`.
- **"Only in full screen" (`fullscreenOnly`)** in content/core.ts: a page in a window not in full screen took no
  keys or gestures, asking the background after every resize. What a page does is already gated by `marginHere()`
  (a window Margin.app draws: hosted), which is what "in full screen" stood for; hosted windows counted as full screen
  whatever their state. The resize listener and its round trip went with it.
- **Two settings:** "In full screen, hide Chrome's toolbar" (`marginFullscreenAuto`) and "Use Margin only in full
  screen" (`fullscreenOnly`): out of the model's defaults, `types/margin.d.ts`, Settings › Browsing, the copy's page
  settings (`PAGE_SETTINGS`) and the core's (`page_settings.rs`). Saved values are left unread.

## What stays (it fits the hosted design)

- The service worker, `search` (`chrome.search.query`), `nativeMessaging` and the fixed `key` (the extension's ID the
  host files name).
- Hosted windows (`hosted.ts`: `newWindow { hosted, mark, itemId, windowType }`, `windowAround`, `popupFor`,
  `navigationTarget` → `hostTabOpened`, `adopt`, `hostMayClose`, `closeWindow { keepTabs }`), `setWindowState` (the
  app's own ask), discards for sleeping tabs, the link through the connector.
- `content/keep-fullscreen.ts` (Esc never takes a hosted window out of full screen): Safari's reason, harmless in
  Chromium, where Esc leaves only a page's own full screen.

## Checks

- `tests/hosted-chromium.test.ts`: a hosted window's full screen and the person's own window's are never changed by the
  copy, and the two old requests are gone (replaces the two tests of the removed behaviour).
- `tests/build.test.ts`: neither build has `followFullscreen` or `toggleMarginFullscreen`.
- `tests/settings-form.test.ts`, `tests/ui-actions.test.ts`: no full-screen pair, the button the host's.
