# A window adopted while it's in full screen stays in full screen (`feat/outside-apps`, 2026-12-07)

**Decision (2026-12-07).** When a hosted app replaces its window and the new one is already in full screen, Margin
hosts it in full screen (margin-core `HostModel::adopted` → `Adopted::FullScreen`), never in window mode:

- In Margin's Space (a member already): kept as it is when it's at the page area; else placed again in full screen
  (out of it and in, once), as a member placed for another page area is.
- In a full-screen Space of its own: placed from there (its Space reserved, moved in, destroyed), as a first open's.
- Its host parked: moved into its private Space as a member, placed again at its next show.

It's never asked into full screen again (`retry_full_screen` off), and its frame isn't kept to give back (a
full-screen window's bounds are its Space's).

**Why.** The follow-up from `2026-12-05-safari-on-the-members-route.md`: Safari's transient window, made its main while
still full screen, was adopted in window mode; its next show asked a full-screen window into full screen.

**Tests.** margin-core `the_full_screen_ladder_once_per_host_per_run`; `host-behaviour-tests.swift` "a full-screen
member replaced by a window already in full screen" (at the page area: nothing asked; at the display's frame: out of
full screen and in once). Both Swift checks failed before the change (window mode, the second left at the display's
frame). Not checked on the real screen.
