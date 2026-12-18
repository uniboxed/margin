# From macOS 27, Safari is started hidden behind Margin's window at its start, with no window made ready (`feat/arcadia-library`, 2026-12-18)

## Why

Tirth asked: "are we not opening safari in the background when we open margin and an app is opening?" We weren't.
Margin's launch preparation (core `prepare_browser`, 2026-11-16) makes Safari's window ready out of sight: it parks the
window in a private Space. That route was removed for macOS 27 (`2026-12-18-remove-route-before-27.md`). Since then,
every start said "browser not prepared: the early full screen isn't available" and started nothing.

So when an app was the item shown again at launch, Safari started only at the first web tab. On the real Mac on
2026-12-18 at 14:56, that first web tab took about 5 s: 3.3 s for Safari to start and its copy to link, then 0.6 s to
place it. A tab whose Safari already runs and has linked only asks a window.

## Decided

When nothing can be made ready out of sight (`prepares_out_of_sight` false, macOS 27), the preparation becomes
`start_browser_behind` (core `session/start.rs`). It runs in this order:

1. **Wait for Margin's window.** It must be in full screen, within `prepareWindowWait`.
2. **Skip if a web item is shown again.** That item's show starts Safari itself (`startSafariDuringEntry`, unchanged).
3. **Wait for that item to be in place.** Nothing may be resumed (`resuming`) or opened (`hosting`), so the app's own
   launch and placing aren't slowed.
4. **Ask the engine to `start` Safari.** The new `HostEngine.startBehind` launches it hidden with no Dock icon, as
   Margin's launch (`makeReady`, `hidden: true`). It doesn't start if:
   - any Safari runs, the person's included (whose first web tab still asks about restarting it);
   - keys are held;
   - Margin quits;
   - the screen is away;
   - a start of Safari's is already pending.
5. **No more than that.** No profile is woken, so no window opens through Safari's menu. No window is asked. Nothing
   is hosted.

After that:
- Safari's copies link by themselves, as they did at 15:29:48 with no window.
- The poll's sweep closes the windows Safari restored, as it does for any Safari Margin starts (SafariWaker `sweep`,
  2026-11-15).
- The launch is kept as `enteringSafari`. The first web item's open takes it the way it takes the entry's start: it
  unhides Safari and marks it as Margin's launch, so the log says "launched before its window was asked (at Margin's
  start)".
- If that Safari exits first, it's forgotten (`appQuit`).

## Risks to watch on the real screen

- A restored full-screen Safari window makes a Space of its own as Safari starts. Safari is hidden and never
  activated, so the display shouldn't move to that Space. The sweep closes the window and the Space goes. To be
  confirmed on the real screen.
- If the person never opens a web tab, Safari runs hidden all session. At Margin's quit it's one of Margin's apps, so
  it's in the quit list.

## Checks

- **margin-core:** `on_macos_27_the_browser_is_only_started_behind_margins_window`, covering a start, an engine
  refusal said, and no window in full screen. The four-step test no longer has its "not out of sight" row.
- **Swift (hosted-tests.swift):** Safari is launched hidden and without a Dock icon, as Margin's. No window is asked
  and nothing is hosted. A second run with Safari running starts nothing and says why.
- The Swift unit run passes, 3,375 checks.

## The Safari the last Margin asked to quit is never revived by the new one's first message

There was a second reason no start was ever prepared today: every start after an install said "browser not prepared:
Safari was opened outside Margin". The real Mac, 2026-12-18 15:29:

1. The install quit Margin, and Margin's quit asked its Safari (pid 18510) to quit without waiting.
2. The new Margin started at 15:29:44.5. Its first message to the extension (`appUp`, `SFSafariApplication.dispatchMessage`)
   went to that dying Safari.
3. The message reached no Safari, so macOS started a new one to take it (pid 37859, at 15:29:45). That Safari was
   regular, with its Dock icon and its restored window, and Margin took it for the person's.

Now `SafariDispatch` reads the last Margin's marker (`hosted.json`, `SafariDispatch.lastMarker`, set before the link
starts; never in a harness). When the running Safari is the same launch the marker says was asked to quit
(`quitAsked`), Margin waits up to `quittingWait` (10 s) for it to exit before dispatching.
- If it's gone, nothing is dispatched, as when no Safari runs. Margin starts its own (`start_browser_behind`), whose
  copies link by themselves.
- If it's still running (it didn't quit: unsaved work), the message is dispatched to it as before.
