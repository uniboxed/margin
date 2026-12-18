# Single-Space: ask a launch into full screen again when another app took the front (`feat/arcadia-library`, 2026-12-17)

## What happened

Warp, opened from Margin's sidebar with Music already in the single Space, never reached Margin (the real Mac,
27.3, 11:31:39 and 11:31:50). Margin asked Warp's window into full screen. macOS made Warp's Desktop current for the
ask, and that Desktop's last app, System Settings (open from granting Accessibility), came to the front. Warp took
the ask but never began the transition. At the refusal check (`fullScreenRefusal`, 1.5 s) its window was still on
its Desktop and not full screen, so the single-Space route declined. Window mode followed, and on 27.3 that can't
put a window into a full-screen Space, so the open failed. Earlier the same day Warp was admitted each time, with no
other app on that Desktop to take the front.

The ordinary route already handled this (`askAgainProperly`: its Desktop current, its app in front, the ask
again). The single-Space route had no such step.

## Decision

At the single-Space route's refusal check, if another app is read in front, ask once more: Warp's Desktop current
(under the screen cover, taken again if its watchdog let go), its app brought to the front the way the launch's
own focus does (`focusLaunch`), then the ask again, with a new refusal check. A second refusal declines as before.

It is asked again only:

- when another app is read in front. With its own app in front, or the front unread, the refusal is its app's,
  and window mode follows at once as before (the existing "idle refusal" and "refused" checks hold);
- for one fresh launch of Margin's (not a retry, a loan, or a window it took before);
- once per placement;
- with nothing pressed since.

Admission into the group (`admitGroup`) also now logs why it stopped at each of its checks that said nothing
before. Warp's later attempts entered their own Space and then stopped there with no reason given.

## Checks

The fake world gains `frontOnlyFullScreen` and `frontTakenAtAsk`. With the front taken once, the launch is asked
again and admitted, and Margin's Space is current after. With the front taken at both asks, there are two asks and
no admission. Both checks fail without the change.
