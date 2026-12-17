# Single-Space is the route on macOS 27.3 and later (`feat/arcadia-library`, 2026-12-17)

Supersedes [the gated trial](2026-12-16-signed-single-space.md) and
[the install setting](2026-12-17-install-keeps-single-space.md). Tirth
chose this. Without the trial, Margin on 27.3 couldn't host a freshly
launched Music in either way it restores, and it left the window outside.

## Decision

On arm64 with macOS 27.3 or later, Margin uses its single full-screen
Space for hosted apps. The `MARGIN_SINGLE_SPACE` variable and the check
for build 26C62 are gone. The startup checks remain:

- every group call resolves with its expected signature;
- the host's calls pass their check;
- direct tiles are available.

If any check fails, Margin keeps the route it would use without the
group. `MarginTiles` NO still turns tiles off. The leftover-Space sweep
and the screen suite no longer pass the variable. `scripts/safari.sh`
no longer writes `LSEnvironment`.

Macs before 27.3 keep the original route. Single-Space hasn't been run
there, and the earlier route still works on those versions. Each version
switches only after single-Space is checked on it. Doing that needs
macOS virtual machines, and this Mac lacks the disk space for them, so
the check is deferred.

The routes single-Space replaces on 27.3 are removed in a separate
change: the per-app full-screen tile and the independent native
document. Ordinary placement stays for windows a full-screen group can't
hold: windows that can't go full screen, and a windowed Margin.

## Not yet checked

These are the trial's open release checks:

- repeated clean admissions;
- four real switches within 99 ms;
- live resize in both directions;
- removing the last tab;
- an unexpected guest exit;
- recovery on both displays.

A macOS update past 26C62 is accepted on the signature checks alone.

## Checks

- Installed with a plain `npm run safari`: no `LSEnvironment`, the
  signature verified, and the log shows "single-Space placement
  selected". The restored last tab (Freeform) was placed into Margin's
  Space.
- `npm run test:quick -- --swift` passed. The screen suite type-checks.
