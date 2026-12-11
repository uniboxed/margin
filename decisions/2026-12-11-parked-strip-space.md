# A full-screen window's own toolbar is never parked, hosted or not (`fix/parked-strip-space`, 2026-12-11)

Tirth (2026-12-11): while he swiped between spaces, the Music space kept flashing: Music, shown, went off screen and
was placed again under the screen cover, about a second each time, six times in two minutes (08:22-08:23).

**What the log showed (his Margin only; the same lines from CI's test processes on this Mac are fakes, not this):**
- Each time, Safari had just made a window of a profile Margin doesn't host (1512×949, `auxiliary`) in a full-screen
  Space of its own, its toolbar window (1512×52) at its top in the same Space. The toolbar was classified a strip (the
  page area's width, at most 150 pt tall) and the speaking host of Safari (a parked profile window) parked it (`park
  strip`). The window then went to no Space at once, its Space gone while the display still showed it: the display read
  Margin's Space but showed nothing, Margin's window and Music's off screen. `backOnScreen` found Margin's Space already
  current, so nothing brought them back but taking Music out of full screen and placing it again.
- It's the 2026-11-07 finding again (memory: never move, park or reorder Safari's toolbar window: it breaks the
  full-screen window). The hosted windows' own toolbars were already left alone (`ownToolbar`); a window of the app that
  isn't hosted wasn't covered.
- Those windows piled up broken: the profile's copy listed 11 windows by 08:23:18.

**Decided:**
- A strip that's the full-screen toolbar of another window of its app (in a full-screen Space, exactly that window's
  Spaces, at its top edge: kinds.rs `toolbar_of`), that window neither a strip nor transient, is that window's own and
  never parked (reconciler.rs `Other::toolbar_of`, `parkable_strip`; read by HostEngine `toolbarWindow`). A strip left
  behind (no window at its frame: Mail's 1512×88 after a backed-out full screen) is parked as before.
- The log names it: `strip 37475 (window 37474's toolbar)`.

**Not known yet:** what makes Safari open those windows (11 in two minutes in one profile, none asked by Margin or its
extension as far as the log shows). If the windows still come once their toolbars are left alone, a new full-screen
Space of Safari's still takes the display: `backOnScreen` then makes Margin's Space current again (no re-place).
