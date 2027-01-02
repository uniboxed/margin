# A Safari profile on the members route is hosted again (`fix/safari-members-route`, 2026-12-05)

On a real Mac on 2026-12-05 (17:17–17:25), a test build's adoption loop held the second Safari profile at members
(routes.json), and from then on every open of it failed. The hold itself is #136's (a hold names the build that made
it). This is the route: a profile that really steps down to members must still be hosted. Each failure, from the
log, and what was wrong:

- **"place … attempt 1: its window 149429 not listed by the window server (gone?)"** (17:17:49). Not a window id mix-up:
  "window 338 (by the window server)" in the opened line is the time it took, 338 ms. 149429 was a window Safari was
  still restoring in full screen as Margin started it. Its full-screen Space wasn't listed yet when the profile linked,
  so the link didn't close the restored windows first (only with such a Space, since 2026-11-25). The poll's sweep
  closed them meanwhile, as Margin asked for its own window: the restored one appeared after the list the new window is
  told apart from, was taken for Margin's, and was closed by the sweep 100 ms later. Its place then failed.
  - **Fix** (`SafariWaker.closeRestored`): in a Safari Margin started, a profile's restored windows are always closed
    and seen gone from its copy's windows before it's said linked, so before Margin's window is asked. That includes
    the ones the sweep is closing already, which used to go on unwaited. It waits `restoredWait` at most and ends on
    the evidence. It costs one round trip per restored window, only when Safari restored any.
- **"the early full screen fell back … no new full-screen Space listed" → "full screen failed: no full-screen Space
  of its own within 6 s"** (17:18:11, 17:21, 17:24 ×4). Safari opened Margin's window inside Margin's Space, beside the
  window it had restored there (a member of Margin's Space when Safari last quit). A normal window standing in a
  full-screen Space gets no full-screen Space of its own from macOS. The copy's ask only moved a window out of a
  full-screen Space that wasn't Margin's. Window mode's "full screen tried again" had the same window in Margin's
  Space, and failed every 8 s. It isn't the members route itself: on tiles the same window failed the same way (the
  stand-in test plays both).
  - **Fix** (margin-core `host/acquire.rs` `copy_ask_from`, the rule; `enterFullScreen`, the move): a Safari window
    in Margin's Space that isn't a member, or in another full-screen Space it doesn't fill, goes onto its display's
    Desktop first (out of sight), then its copy asks. One that Accessibility reads full screen in Margin's Space stays
    where it is.
- **"shown, found out of Margin's Space … brought back", "strip 149558 3 times within 5 s, on window mode, nothing
  safer below"** (17:22). Two causes:
  - A transient window of Safari's was adopted as its replacement, and the hosted window came back as window mode
    while it was still full screen. `ownToolbar` recognized a window's full-screen toolbar only in full-screen mode, so
    its own toolbar was parked as a strip, which takes its window with it, every round. **Fix:** a toolbar once seen as
    its window's stays so in window mode too, and a new one is when Accessibility reads the window full screen. Margin
    taking the window out of full screen forgets them (a toolbar left after that is a strip).
  - The "put away … the person's own window 149486" ones at 17:20:40 and 17:21:15 are the try build's
    (feat/quick-window): its quick-window set had Safari's full-screen toolbar window in it (`app.quick`, kinds.rs
    "a quick window of Margin's (never hosted)"), so the toolbar was put on the Desktop and took the hosted window
    with it. Not on main. Fix it there before it merges.
- **"window failed: Safari's extension wasn't asked for a window (no link)"** (17:18:50). This isn't the route. The
  session gave up the window ask 80 ms after the profile linked ("not made (given up (no longer wanted))", core
  session `ask_held`), with no other pick in the log. Its next try a second later made the window, and the open
  succeeded, but Weather flashed back in between. Its "wanted" judgement is left for a follow-up.
- **A failed open quit Safari** ("closed (its open failed) … quit 169"). The rule already quit only a Safari Margin
  started that no other host shares (core `close::quits`). Its gap: a window of Safari's the person opened isn't a
  host. **Fix:** a Safari Margin started isn't quit by a close (a failed open's, a row's) while another of its windows
  is open in a user Space (`others_open`, close facts bit 18). Not counted: windows below the first one Margin hosted
  in that Safari, which it restored as it started and which are Margin's to close; parked ones; its toolbar. Margin's
  own quit quits it as before.

**A flake found on the way (main's too)** — `closed while placed again (in no Space, not put back)`, both variants, failed
the merge queue (run 47587201736) and feat/quick-window's CI (47587701987). The poll read the shown window as strayed
and queued a bring-back; the placing then failed, found the window gone (closed by the person while it was placed
again) and started the reconciler's grace; the bring-back ran after it, placed the gone window again, and fell back to
window mode. **Fix** (core `host/model/watch.rs` `stray`): a host marked gone is never brought back. Stressed under load,
the suite alone: main failed 10 times (both variants, CI's message among them), the fix none, over about as many runs.

**Tests:** `app/platforms/macos/shell/tests/safari-members-tests.swift` (the profile held at members, and on tiles: its
window opened in Margin's Space; window mode with its toolbar; a failed open, and a row's close with and without the
person's window). `hosted-tests.swift` covers restored windows closed before the link with no full-screen Space, and
the sweep's closes waited for. Core: `acquire.rs`, `api.rs` and `close/tests.rs`. Each Swift check failed before the
fix, with the real log's own lines ("no full-screen Space of its own within 6 s", "strip 51 3 times within 5 s").

**Not checked on the real screen.** Reproducing it needs Safari to restore a member window into Margin's Space, which
means quitting a person's Safari mid-hosting. The stand-ins play the window server as the log shows it.

**Left:** adoption keeps a window that's still full screen in window mode. With its toolbar now its own it stays put,
but its next "full screen tried again" asks a window that's already full screen. Treating such an adopted window as a
member is the better fix, for apps too: not done here.
