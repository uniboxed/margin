# A reinstall keeps the single-Space trial (`feat/arcadia-library`, 2026-12-17)

Follows [the signed single-Space path](2026-12-16-signed-single-space.md).

## What happened

Opened with Music as its last tab, Margin left Music's window outside.
Every Margin started after a `npm run safari` at 07:58 lacked the
"single-Space placement selected" line. The trial is on only with
`MARGIN_SINGLE_SPACE=1` in Margin's environment. The installed copy got
that from an `LSEnvironment` entry added by hand to its Info.plist. The
script doesn't write the entry, so the reinstall turned the trial off.

Without the trial, a fresh Music launch fails both ways it restores:

- A window restored into its own full-screen Space isn't listed by
  Accessibility while that Space isn't current: "restored document not
  verified, AX windows 0".
- A window restored on the desktop refuses AXFullScreen ("full-screen
  request declined"). After that, process placement can't confirm the
  launch.

With the trial on, the same two launches go through its admission and
are placed.

## Decision

`scripts/safari.sh` writes `LSEnvironment` `MARGIN_SINGLE_SPACE=1` into
the installed build in either case:

- `MARGIN_SINGLE_SPACE=1` is set, or
- the copy it replaces had the entry.

`MARGIN_SINGLE_SPACE=0` leaves the entry out. A `--no-install` (release)
build never gets it. The entry is written before the app's final signing.
The trial stays opt-in.

The ordinary route's handling of a fresh launch that restores into its
own Space, or refuses AXFullScreen on the desktop, is unchanged. That
route still fails both launches above.

## Checks

- `MARGIN_SINGLE_SPACE=1 npm run safari`: the installed Info.plist has
  the entry, and `codesign --verify --deep --strict` passed. The log
  shows "single-Space placement selected".
- Music as the last tab, restored into its own full-screen Space: placed
  ("in one Space with 1 guests").
- Margin quit (Music quit from the final pair, no Space left over), then
  reopened: placed. App Store and Games opened after it were placed in
  the same Space.
