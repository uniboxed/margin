# A launch Margin can't place is quit or started again with its Dock icon, never left adrift (`feat/arcadia-library`, 2026-12-18)

Tirth's report, the real Mac 2026-12-18 12:53–12:56: Antigravity "opened outside" Margin. ChatGPT didn't open, then
showed up in a window and stayed on top of every app. The log showed two failed first opens. In both, Margin had started
the app and then left it running:

- **Antigravity** (`com.google.antigravity`, an Electron app, started with no Dock icon). It had no window at 2 s, so
  Margin sent a reopen. The window then came back straight into Antigravity's own full-screen Space. The restored-launch
  check ran 0.14 s later and failed. The log only said "AX windows 1, full true", so which read failed is unknown. The
  open failed and the app stayed in that Space. Every later open said "already open outside Margin".
- **ChatGPT** (`com.openai.codex`, started with no Dock icon). It had no window at 2 s, so Margin sent a reopen. The
  window server listed a window at 7.6 s, but the window never ordered in ("launch did not order in a verifiable
  window"). The open failed and the app was left running with no Dock icon. Its window then came up as a panel app's
  over every app. Later opens again said "already open outside Margin".

The single-Space failure path (`bringIn`'s `giveUp` for a new show) dropped any launch whose window wasn't on the Desktop
of Margin's display (`launched[pid] = nil`). It never quit or retried it.

## What changed (HostEngine.swift)

- **A restored full screen gets time to settle.** If the restored document's checks fail, they're read again for up to
  `restoredSettleWait` (1.5 s). This only happens while the app's Space and Margin's are unchanged and nothing is asked.
  If the checks still fail, the log now names each one that failed (`launchUnverified`).
- **A restored full screen can be left once.** This applies to Margin's own launch whose only window is the restored
  document (Accessibility lists that one window, nothing modal or minimized, nothing asked, `accountedWindows`). That
  window is taken out of its full screen. Once it's on a Desktop, it's admitted as any new launch is
  (`tryDirect(retry: true)`). This is done once per host (`restoredLeft`).
- **A launch left adrift is quit.** `launchAdrift` covers two cases: its window never ordered in, or it was restored in
  a full-screen Space of its own and not taken out. The quit applies only when all of these hold:
  - Margin started the process for this open (`freshLaunch`).
  - Nothing of the person's is in it (not borrowed, no open from outside, not promoted, not an update's relaunch).
  - Nothing is asked: the model, and Accessibility for the app as a whole and for its window.
  - It has no window but that one (`accountedWindows`).

  Margin is made the front app first, then the app is asked to quit and Margin waits (`quitApp`). The card says "Could
  not place this app in Margin, so it was quit." A launch with another document, or one that's asking something, is
  left alone as before. That's still the rule of `2026-12-17-group-mode-fixes.md`: a quit could take a document the
  person still has open.
- **Started again once with its Dock icon.** This applies when the quit launch was started without a Dock icon, and
  docked.json either knows nothing of this version or would start it with its icon. Its next start becomes a docked
  trial (`needs: false, testedAtLaunch: false`), and `.failed(.redock)` makes `openNow` start it again behind the loader.
  The app shown before stays parked meanwhile. This happens once per app per session (`dockRetried`). If that docked
  trial fails too, docked.json records it (`needs: false, testedAtLaunch: true`), so later opens aren't started with
  the icon for that version. Those opens are still quit if they're left adrift. The core's `startsDocked` answer now
  also gives `known` (docked.rs `known`) for this.

## Not changed

- The launch kept as Margin's when its one document is on the Desktop of Margin's display (Warp, 2026-12-17) is still
  kept. That window is where the person can see it, and the next open takes it in again. The quit is only for the two
  adrift cases above.
- Without Accessibility, `asking` reads nil, so nothing is quit. The app is left as before.

## Checks

The Swift unit run passes, 3,371 checks. New ones (host-tests.swift):

- A launch whose window is in no Space is quit, started again with its Dock icon, and placed.
- When the docked start fails too, both starts are quit and nothing is left running. The next open isn't started with
  its icon, and it's quit as well.
- A restored launch with an extra window for 0.5 s is admitted once that window goes.

The existing checks that a launch with another document, or one asking something, is never quit or moved still pass
unchanged. The margin-core docked API test covers `known`.

The real-screen run with Antigravity and ChatGPT is still to be done. The screen was locked while this was written.
