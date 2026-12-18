# Chrome and Edge hosted on the Mac as Safari is: one window per web item, asked of its copy, its toolbar Chrome's own full-screen one (`feat/chromium-browsers`, 2026-12-18)

Asked: make Google Chrome and Microsoft Edge work in Margin on the Mac as well as Safari does, generically for Chromium
browsers: their windows in Margin's page area with no toolbar, tab strip or address field, navigation from Margin, a
Browser category in Settings. Windows already hosts them (decisions/2026-12-04-windows-chromium-hosting-checked.md);
the Mac had the transport (the relay, RelayLink.swift) and margin-core's whole Chromium session (`HostTarget::BrowserItem`,
`Options::item_windows`, `browser_linked`) but hosted Safari only.

## What was decided

- **The same flow as Safari's, with Windows' per-item windows.** A Chrome or Edge web item has a window of its own
  (`item_windows: ["chrome", "edge"]`, margin-core's, as on Windows; at most `ITEM_WINDOWS` a profile), normal
  windows, not popups. Its window is asked of its copy (`newWindow { hosted, mark }`, the core's `requestWindow` with the
  item), found by the copy's bounds among the windows that weren't there before (`newSafariWindow`, already generic:
  the core's `new_browser_window`), and hosted as a Safari copy window is: a tile in Margin's full-screen Space, closed
  by its copy, quit with Margin when Margin started the browser (the close rules' `safari` fact means "a copy window"
  now). Switching items moves windows only: no tab switched in a shared window, so Chrome never shows its toolbar for
  a tab change.
- **No toolbar: Chrome's own full-screen one.** A tile in a full-screen Space is a full-screen window to Chrome, which
  hides its toolbar and tab strip there unless View › Always Show Toolbar in Full Screen is on (the profile's
  `browser.show_fullscreen_toolbar`, on by default). Margin never writes the person's browser files; Settings › Browser
  reads it and says to turn it off (decisions/2026-12-18-browser-settings.md). Safari's own `AutoShowToolbarInFullScreen`
  launch argument has no Chromium twin: Chromium reads bare arguments as addresses to open.
- **Started with no window.** A browser Margin starts gets `--no-startup-window` only (HostEngine `chromiumArguments`;
  HostSystem passes a Chromium browser its own arguments, never AppKit's `-Key value` pairs). Its copy links by itself
  (the browser loads its last profile; its service worker starts and its relay connects); the session waits for it
  (`HostedSession.browserLinked`, the core's `ensureLinked { profile, browser }`, `browserLinkWait` 30 s). Never staged
  (`stageLaunch`): its window comes when asked.
- **Its profile.** Spaces on the Mac don't name a Chromium profile (Settings picks the browser, not its profile), so a
  Chrome item with none opens in its browser's first copy linked, else the one its start links (margin-core
  `Options::any_browser_profile`, on for the Mac only; Windows still says "no … profile" as before).
- **A browser the person opened** is the person's, as any app: never started again, its windows never taken; the show
  fails "already open outside Margin" and Settings › Browser offers to quit it. Safari's restart question
  (session/restart.rs) isn't extended to it yet: a follow-up.
- **Margin's start** prepares nothing out of sight for Chrome or Edge (`prepare_browser`: "chrome starts at its first
  web item's show"). Safari's behaviour behind Margin's window at its start stays Safari's.
- **Kept Safari's only:** its sidebar hidden through Accessibility (`hideSidebar`), its startup question, its
  `AutoShowToolbarInFullScreen` read, the restored-window sweep, ⌘P and ⌘S under Margin's backdrop (Chrome's print
  preview is in its page). Margin's browser keys (⌘L, ⌘D, ⌘1–9) are Margin's over a Chrome or Edge window too
  (`ShortcutSet.hostIsBrowser`).

## Where

margin-core: `session/choice.rs` (Chrome and Edge in the table, `browser_bundle`), `session/start.rs`,
`session/requests.rs` and `session/hosting.rs` (`any_browser_profile`, `not_linked`), `session/mod.rs`
(`any_browser_profile`), `session/app_settings.rs`. margin-ffi: `profiles(browser)` asks `browserProfiles`. Swift:
`Host.swift` (`HostTarget.browserWindow`, its id the core's, logged with its profile hashed), `HostEngine.swift` (a few
lines: the bundle, the copy-window branch, `isSafari` meaning a copy window, the arguments), `HostSystem.swift`,
`HostedSession.swift` (the target's parse, `browserLinked`, `requestBrowserWindow`, the options), `ShellHostedGlue.swift`
(a link found by its profile in any browser).

## Checked

Stand-ins only: margin-core's session tests (a Chrome item with no profile, its copy linked or started or not), the
engine's (a Chrome and an Edge item window asked, found, hosted, started with `--no-startup-window`), the session's
(`browserLinked`: linked, started, outside Margin, never linking). Nothing on the real screen yet: TESTING.md "Chrome
and Edge hosted on the Mac (2026-12-18)" says what to run and what to look for.
