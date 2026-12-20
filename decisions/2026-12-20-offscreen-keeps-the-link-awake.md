# Safari 27.3's offscreen document keeps the extension's process, and its link to Margin.app, at foreground priority (`feat/arcadia-library`, 2026-12-20)

## What 27.3 brings to the link, and what it doesn't

Asked: now that the Mac is on 27.3, is there a better and quicker way to link Margin.app with its Safari extension?

- **Native messaging: nothing new.** SafariServices in the macOS 27.3 SDK declares nothing newer than Safari 17's
  `SFExtensionProfileKey`. `dispatchMessage`, the extension handler and `sendNativeMessage`/`connectNative` are as
  they were, so the link's handshake (appUp, wantLink, the socket) stays.
- **WebKit's bug is still there.** Safari 27.3 (22626.1.17.11.6) still takes the background page's "Web Extension
  background content" foreground activity on a throttler that never gets a process (`[PID=0, …]`, 15:10:15.613 and
  15:33:10.591), and the page's own process runs at priority 4 (RunningBoard's Background). The report is
  docs/LINK-RESILIENCE.md §4, seen first on 27.2.
- **New in Safari 27.3: the `offscreen` API** (Safari 27.3 release notes, Web Extensions). In WebKit
  (`WebExtensionContextAPIOffscreenCocoa.mm`), `createDocument` makes one hidden web view in a zero-size window that's
  never ordered in, takes a "Web Extension offscreen document" foreground activity for it, and never unloads it on its
  own: only `closeDocument`, a crash of its process or the extension unloading end it. It's throttled no more than the
  background page is (`WebViewPurpose::Offscreen`). In Safari it loads in the extension's own process, the one the
  background page runs in, and its activity lands there (`[PID=365, …]`, `[PID=3081, …]`), unlike the background's.

## Decided

Safari's background keeps one offscreen document open: `foreground.html`, blank, with no script
(`extension/engines/webkit/safari/foreground.ts`, called at the top of `background.ts`, owner or not). Safari's
manifest asks for `offscreen`. A Safari without the API (before 27.3) does nothing. Chrome's build has neither the call
nor the permission. The background notes "extension process kept in front (an offscreen document)" in Margin.app's log,
or why not.

Safari granted the new permission on update without asking, and the extension stayed on (`Extensions.plist`).

## Measured (the real Mac, macOS 27.3 26C62, Safari 27.3)

A temporary probe timed a 250 ms timer in the background page, and in an offscreen document made 150 s after start, in
one Safari session. Load was 16 `yes` processes on 10 cores, as on 27.2.

| | Background's process | Timer late, average | Worst |
|---|---|---|---|
| No offscreen document, under load | priority 4 | 200–370 ms | 0.5–2.1 s |
| No offscreen document, idle | 4 | 130 ms | 202 ms |
| Offscreen document open, under load | 47 | 2 ms | 5 ms |

Each "10 s" of timer ticks took 18–25 s without it.

Margin quit and opened again with Safari quit, under the same load, twice each:

- **Without** (15:37, 15:39): it linked about 3 s and 2.4 s after the open, then the extension reported "paused 36.2 s
  (a link check ran late)" and "paused 41.4 s". For that long it read nothing from Margin.app.
- **With** (15:47, 15:48): linked in 1.5 s and 2.6 s, and no pause or late check in the 50 s after.

How long the first link takes is about the same either way. Most of it is Safari's own start and its extension
handler's first launch (0.2–0.5 s). What changes is that the link no longer stalls once it's up, while the Mac is busy:
after login, during a heavy build. The offscreen window is a 0 × 0 window that's never on screen, and Margin's window
reads logged nothing when it came.

## Left

- The first link after Safari starts: the background page itself loads at about 1.3 s, after Safari's own start (its
  code-signature checks: follow-ups "Safari at launch"). The offscreen document is made by that page, so it can't
  come sooner.
- WebKit's own fix (taking the background's activity after the page commits, or following the swap) is still the
  real one. When a Safari has it, this page does nothing harmful and can go.
