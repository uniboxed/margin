# An install reopens Margin's window when the one it replaces had it open, and Margin's quit asks its own Safari to quit when Safari's return is refused (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-18-safari-left-by-an-install.md`.

## Seen

Tirth asked to check the logs after the installs of 2026-12-18. Three faults:

- **23:30:10, the install.** The installer sent SIGTERM to the running Margin (its window open) and started the new
  build with `--background` (`scripts/app-swap.sh`), so no window opened. Once Safari was gone, IdleQuit quit that
  Margin 60 s later (23:32:16): Margin vanished from under the person.
- **22:22, 23:30 and 23:50, the quits.** Safari's main window was a member of Margin's Space. As the extension
  reloaded, its copy wasn't linked, so its return was refused ("normal not asked of its copy (not linked)", "refused to
  close an unconfirmed group member"). The quit's `askQuit` skips the app of any host still a member, so the Safari
  Margin started was never asked to quit and stayed.
- **23:50:11, the first message's wait.** `12ce13f9` made the new Margin's first message wait for the Safari its
  recovery quits. It never matched on the real Mac. LaunchServices publishes no `launchDate` for the dockless Safari
  Margin starts, and the wait compared launch dates.

## Decided

- **A note for the next build (`ReopenNote.swift`).** A quit by SIGTERM (an installer, or a newer Margin's
  `endOthers`), or by the bundle replaced on disk (`BundleWatch`), with a Margin window open, leaves an empty file
  `reopen` in Application Support/Margin.
  - The next start (not at login) takes it if it's at most 120 s old, and opens Margin's window instead of starting
    in the background (Option held: the set-up window, as before).
  - Not waiting for a browser (`watching` off), since the person's window is open. The extension's start note is read
    and removed, as this start is the person's.
  - A quit any other way (⌘Q, the menu) leaves no note.
- **Margin's quit asks its own Safari to quit even when its return was refused.** In `quitAll`'s `askQuit`, a pid
  that still has a member host is skipped as before, unless every host of it is a Safari window Margin started
  (`safariOnlyCopies`):
  - the launch is the one Margin recorded, still that process;
  - none is asking anything;
  - nothing of the person's is open in it (`safariOthersOpen`).

  That Safari is asked to quit, and it's said: "the Safari Margin started (pid …) asked to quit, its window still in
  Margin's Space (its return refused)". Its window is Margin's own, made for hosting, so nothing of the person's goes
  with it.
- **The first message's wait reads launch dates as the host engine does.** `SafariDispatch` uses
  `app.launchDate ?? StartTrace.started(pid)`, the fallback `HostSystem.hostApp` already uses, for both the running
  Safaris and the marker's match.

## Checks

- **Unit:** `reopenNote()` in `tests.swift`, 6 checks:
  - none when there's no file;
  - left, its folder made;
  - taken fresh, and read once (removed);
  - stale past 120 s, and removed;
  - its place, Application Support/Margin/reopen.
- **Host:** a `session1405Tests` block. A grouped Safari member, its copy unlinked and its exit refused. `quitAll`
  asks that Safari to quit exactly once and says so.
- **The real Mac, 2026-12-19:** installs at 00:05:49 and 00:13:00, each with Margin's window open.
  - The old Margin: "quits for another build with its window open".
  - Its quit: "the Safari Margin started (pid 48499 / 53965) asked to quit". No Safari was left after either install.
  - The new Margin: "started again after an update with its window open before", its window opened at once.
  - The 00:05 install's Safari started 30 s late because Shift read as held. That was the test tool's own click (a
    Shift flag with no key-up), not Margin's fault. The tool was fixed.
