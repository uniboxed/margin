# Margin's quit keeps hosted Safari windows out of sight and stops waiting for a stalled copy (`fix/quit-out-of-sight`, 2026-12-10)

**Seen** (on the real screen and in the logs, 2026-12-10):
1. **Safari's windows on the Desktop during the quit** (22:50:16, recorded with the Desktop current and Margin in its
   own Space): Safari's pages showed over another app for ~0.7 s. Each hosted Safari window was moved out of its
   private Space onto the Desktop (`toNormal`'s `unpark`) before its copy took it out of full screen and closed it.
   Kept in its private Space instead (23:29:16, 23:32:05), the pages still showed. A window leaving full screen is
   drawn over its display's Desktop, at the display's size, from the copy's ask until its close: the window server
   listed each one on screen for exactly that time.
2. **A 6 s quit** (21:06:23, also 19:12 and 19:21): one profile's copy didn't read its `setWindowState` request for
   ~4 s (its extension background was starved of time). The quit waited the whole `quitWait` (6 s) for it, then gave
   the window up and asked that copy again in the tidy step. The quit took 6.3 s. A Margin opened again in that time
   reached the quitting one, which showed its window again.
3. A normal window in a private Space is closed by its copy where it is: the woken windows were closed there 0.35 s
   after they were parked (22:45:35). The 2026-11-15 refusal was of windows still in full screen.

**Decided:**
1. **At Margin's quit a copy's window is closed where it's parked, under the freeze** (core
   `close::copy_close_in_place`, `CloseStep::ToNormal { in_place }`, `close::quit_exit_freeze`). The screen is frozen
   before its copy takes it out of full screen in its private Space, and revealed once it's closed there (one freeze
   for every host the quit closes at once). It never goes to the Desktop first. A row's close (Margin keeps running)
   is as before.
2. **A copy's window its copy didn't close, in a Safari Margin started, stays parked** (`copy_window_left_parked`,
   `CloseStep::LeftParked`). Margin's quit asks that Safari to quit, and its exit takes the window with it. The quit
   now waits for the apps that still have a window out of sight (`QuitAllRun`'s parked phase, `QuitAllFacts::parked`):
   - those windows: the ones left parked so, and a woken or start-up window still parked;
   - at most `quitWait` (6 s) after the asks;
   - an app still running then (it's asking something, as a download prompt) has those windows put on the Desktop.
   They're never left in a private Space that Margin's going takes down, which would drop them onto the screen.
   - With nothing out of sight there is no wait: an ordinary quit is as quick as before.
   - In the person's own Safari (not quit by Margin) such a window goes to the Desktop as before, closed later.
3. **A stalled copy is given up after 1 s at the quit** (session `ask_held`, option `quitUnreadWait`, 1 s). It's
   given up once its oldest request has gone unread (not acked) for that long, and nothing more is asked of it during
   this quit. A copy that reads its request in time is waited for up to `quitWait` as before. This is the only place
   where a copy's slowness decides something (LINK-RESILIENCE rule 8 keeps it to feedback elsewhere): at the quit,
   nothing waits for a copy to catch up.
4. Every move to the Desktop out of a private Space at the quit waits for the window to land before that Space is
   taken down, as `unpark` does.

**Measured** (the real screen, recorded): 3 hosted Safari profiles, quit with another app on the Desktop in front
(23:43:01): no frame showed Safari, the screen held still ~0.65 s, the quit took 889 ms. Quit from inside Margin
(23:44:03): the shown page held, then Margin's window and its Space went as before, 724 ms. A stalled copy wasn't
reproduced on screen (it came from a starved extension); the unit tests cover it: ~1 s plus Safari's exit instead of
6.3 s, nothing on the Desktop. The freezer's own watchdog (~1.7 s) still bounds a frozen screen if a copy is slower.

**Tests:** core `closing` tests (in place at the quit, `LeftParked`, the parked wait and its Desktop fallback), session
`requests_tests` (given up after 1 s unread, then nothing asked; read late, waited for anew), Swift host tests (closed
in its private Space and never on the Desktop; a Safari Margin started whose copy doesn't close: its exit waited for, or
its window on the Desktop if it doesn't quit; the person's Safari: on the Desktop as before; a clean close: no wait).
