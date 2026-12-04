# Windows: a shown window the person closes stays shown until its item closes (`fix/windows-closed-while-put-back`, 2026-12-04)

- **Found on the PC** (the e2e's single-instance check, once in a full run): the person closed a hosted window 0.2 s
  after it was shown. Windows hides a window before it destroys it, so the next look saw the shown window hidden and
  asked for it back (`putBack`); by then it was gone, and the failed placement set the host's `placed` to false. The
  adapter then read the host as `preparing`, and the core's reconciler rightly takes a window gone while preparing as
  lost (Reopen, which Windows doesn't do, then the fallback "no window to host"), so the item wasn't closed and the
  next pick reopened the app.
- **The fix is the adapter's, not the core's:** the core's rule (a shown window that went: another main window waited
  for during the grace, then its item closed) was right; the host was shown. A placement whose window is gone leaves
  `placed` as it was (hosting.rs `place`), so the host stays shown and the grace runs.
- **Checked:** hosting/tests.rs reproduces it (a shown window hidden, then gone when the placement asks for it): put
  back, the grace, the item closed, never a fallback. Not added to the flaky list.
