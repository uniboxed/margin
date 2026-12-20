# A Safari window left by an update is found by its place, and that Safari stays Margin's for the next build (`feat/arcadia-library`, 2026-12-20)

## What was seen

The real Mac, macOS 27.3, an install at 15:43 with a split of four Safari panes shown:

1. The install reloads Margin's extension: every Safari window got a new id twice (15:43:22 and 15:43:30). Margin found
   each again by its pages (session/relearn.rs), and its asks by the old ids were translated (`window_now`).
2. Margin quit for the new build. Two panes' returns from the single Space weren't confirmed ("refused to close an
   unconfirmed group member"), and one pane's question state couldn't be read ("its app left running, not asked to
   quit"): Margin let go of the Safari it had started, and its quit ended with the two panes' windows open.
3. The marker kept those two windows by their ids from before the renames (212 and 245). The renames are the core's,
   held by that Margin only, and the extension started once more as the new build opened (15:43:45).
4. The new build asked its copy to close 212 and 245 every 2 s ("Window not found") for as long as it ran.
5. Its marker had no app, so the new build took that Safari for one the person had opened: every show of a Safari item
   failed, "com.apple.Safari is already open outside Margin" (15:43:51), and its quit left Safari running.
6. An install at 16:14, from a build with the first decision below, still ended the same way, for another reason. The new
   build's recovery quit the Safari the last one left, which exited at 16:15:07.820. But two things looked at Safari
   before or around that exit:
   - The browser made ready at launch looked at 16:15:07.649, saw that Safari still running and not started by this
     Margin, and called it the person's ("browser not prepared: Safari was opened outside Margin").
   - The link's first message (`appUp`, 16:15:07.578) waited for that Safari's exit, as `SafariDispatch` does since
     2026-12-18. Then it asked NSWorkspace whether a Safari still ran, and NSWorkspace's list still had the one that had
     just exited. The message went out at 16:15:07.879, reached no Safari, and SafariServices' ExtensionHelper started a
     new one (16:15:09.8). Margin took that Safari for the person's.

## Decided

- **A left window's id that its copy no longer lists is not asked again.** The window server's number for it is kept with
  the entry, and that number stays the same while that Safari runs, whatever the extension does. When the copy is linked
  and lists no window by the entry's id, the window is found among the copy's windows by its place: the one window the
  copy lists at the window server's bounds of it, within a point, with no window Margin hosts at the same bounds. That
  window is made normal and closed by its new id. When none is there, or more than one, nothing is closed (never a
  guess). After 3 such tries while linked, about 6 s, the entry is forgotten and the window is left as it is, said once.
  While the copy isn't linked, the entry is kept as before (`HostEngine.closeLeftSafariWindows`, `leftWindowByPlace`).
  The copy's bounds come from the window list it already sends (`windowList`: `left`, `top`, `width`, `height`), now
  read into `ExtWindow.bounds`. The extension is unchanged.
- **At a quit for another build, a Safari Margin started stays Margin's.** The app tells the engine
  (`quitForAnotherBuild`, from `AppDelegate`'s SIGTERM or BundleWatch quit). A Safari the quit couldn't verify is still
  left running, as decisions/2026-12-16-signed-single-space.md says. It's also kept in the marker's apps, so the build
  that starts next asks it to quit in its recovery, as this quit would have, and starts its own. That Safari's leftover
  windows go with it. An ordinary ⌘Q is unchanged: the person may use that Safari for hours before Margin opens again, so
  it's left to them.
- **What looks at Safari at launch waits for the recovery.** The engine keeps the recovery's run while it runs
  (`HostEngine.recovery`, `recovered()`). The browser made ready at launch waits for it (`prepareBrowserOnce`). So do
  the link's messages to Safari, 10 s at most (`SafariDispatch.recovering`), then for the exit of a Safari the marker
  lists, as before. The recovery itself never waits on a link (it closes left windows only through a copy already
  linked), so the two can't wait on each other.
- **Whether a Safari runs is its process's word.** `runningSafaris()` keeps only Safaris whose process answers
  `kill(pid, 0)` (`processLives`), as HostSystem's `processRuns` does, and every check before a dispatch uses it.
- **A launch read as nothing at placement is read again.** With the above, the 16:30 install reached the placement of
  Margin's own new Safari, and its launch read as nothing for an instant (16:30:31.001), 50 ms before that Safari made
  itself a normal app. The placement failed and Margin quit it. While the process runs, its launch is now read again
  every 50 ms for up to 0.5 s before the placement gives up (`placeProcess`).

## Checked

- Swift unit checks, 3602:
  - A left window whose copy started again is found by its place and closed by its new id, and the marker is gone.
  - One its copy lists nowhere is forgotten after 3 tries, never closed by a guess.
  - One whose copy isn't linked is kept.
  - A quit for another build with a split of Safari panes whose question state is unread after their return: Safari
    left running, and kept in the marker. At an ordinary quit, the same Safari isn't in the marker.
  - The next build's recovery quits that Safari, and what waits for the recovery sees no Safari after it.
  - A process that exited isn't taken as running.
- The real Mac, three installs with the four-pane split shown:
  - 16:30, from a build with the first two decisions:
    - The quit left its Safari in the marker, and the new build's recovery quit it.
    - The link's messages waited for that recovery ("not handed to Safari: the launch's recovery over 644 ms on, no
      Safari running"). No stray Safari was started, and no "Window not found" loop followed.
    - That run then hit the placement read above.
  - 16:39, from a build with every decision but the last: the split was shown again in Margin's own new Safari. There
    was no "outside" and no failure.

## Left

- The 16:30 run's second placement, "process placement did not reach Space", wasn't seen again at 16:39. It's left to be
  watched.

- The quit's order itself: a pane whose return isn't confirmed is refused its close at the quit, and only asked again
  after the links stop. Its window then waits for the next build's recovery (with its Safari) or the place match above.
