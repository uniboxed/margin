# The per-app tile and native document routes are gone on 27.3 (`feat/arcadia-library`, 2026-12-17)

Follows [single-Space as the route](2026-12-17-single-space-default.md).
That decision said these two routes would go in a separate change. This
is that change.

## What went

On macOS 27.3 and later, single-Space is now the only full-screen route.
When the group isn't set up, `tryDirect` returns `.ordinary` straight
away. Two routes that ran only without the group were removed:

- **The per-app tile.** A guest's full-screen tile was moved into
  Margin's Space beside the shell, one app at a time (`transferTile`
  outside a group). Removed:
  - `sizeBaseTile`, from `HostSystem` and the calls behind it;
  - the tile's own layout, verify, reset and return paths in
    `HostEngine`.
- **The independent native document.** A guest kept its own full-screen
  Space, and a Margin panel followed it there. Removed:
  - from `HostEngine`: `host.native`, `NativeDocument`, `NativePanel`,
    `NativeTab`, `confirmNative`, `makeNativePanel`, `nativeArrival`,
    `nativeHome`, `followNativeSelection`, `nativeSpaceChanged`,
    `sizeParkedDocuments`, the exit-surface close path, and the
    document fields in the marker;
  - from `MarginWindowController`: `documentPanel` and
    `prepareNativePanel`;
  - from `HostedSession`: `confirmedNative`, `nativeArrival` and
    `nativeHome`;
  - from `ShellHostedGlue`: the `MARGIN_INDEPENDENT_APPS` wiring;
  - from the session core (Rust): the `nativeArrival` and `nativeHome`
    inputs, and `LibraryEdit::select_arrived`.

## What stays

- **Ordinary placement (process placement).** It handles windows that
  can't go full screen, a windowed Margin, and any Mac where the group's
  startup checks fail.
- **The whole route before 27.3** (`processPlacement` off). It is
  unchanged until single-Space is checked on those versions.
- **Everything the group uses:**
  - admission, leaving, return and switching;
  - the toolbar and live-resize code;
  - `SpaceSweep`;
  - `transferTile`, `tileSpacing` and `setTileSpacing`;
  - `NativeFocus`;
  - the optional presentation observer.
- **`ownsNativeDocument`.** The check for a restored launch still uses
  it.
- **The `sizeTile` lookup in `HostCalls.hasDirectTiles`.** It still
  decides whether tiles are available, so keeping it means no Mac
  changes route.

Some group conditions used to test `makeNativePanel != nil`, which was
always true in the app when the group ran. They now test the group or
nothing, so the group behaves exactly as before.

## Tests

- **Swift host tests.**
  - Removed every check of the native document: 112 `check` calls in
    `host-tests.swift`, and the native session in
    `multi-host-session-tests.swift`.
  - 15 per-app tile blocks now run in the group world, where they pass.
  - 10 blocks failed in the group world and were removed. The same 24
    checks also failed on the previous commit once moved into the group
    world. So they depend on how the tile route works, and are not
    regressions.
- **Group assertions.** `direct?.grouped == true` became
  `direct != nil`.
- **Stand-in `restore-display` scenario.** It now runs the ordinary way,
  so its desired-state check expects a return Space only for direct
  guests.
- **Rust.** One test removed (`requests_tests.rs`).
- **Screen suite.** Its `app-relaunch` part no longer expects a
  document Space. The suite wasn't run.
- **Follow-up: coverage put back.** The first pass also removed checks
  for code single-Space still runs. 36 of them now run again in the
  group world, with expectations that match single-Space; one also runs
  in the ordinary world. They cover:
  - the cross-display launch, and a restored document;
  - the fresh launch's prompt and focus reads;
  - a refused admission and its retry;
  - a grouped switch's focus;
  - crash recovery and the three-guest quit.

  The checks left deleted test only the removed routes: native panels
  and tabs, the per-app tile's slot, `sizeBaseTile`, the exit surface,
  and the presentation request (the group never keeps one).

  Some old checks fail in group mode, in the same way on the previous
  commit. They were reported for a decision; all but the windowed shell
  are fixed and tested in
  [group-mode fixes](2026-12-17-group-mode-fixes.md):
  - a guest that left full screen by itself can't be shown again;
  - a stale membership is left after the shell's Space is gone;
  - a park misses a modal question that only Accessibility can read;
  - one lost prompt read cancels a switch;
  - the windowed shell can't place a former guest;
  - at quit, an app is asked to quit while its document shows a sheet.

## Checks

- **`npm run test:quick -- --base origin/main --swift --rust`:** passed
  in 274 s.
  - Swift: 3246 checks passed, with no app warnings at the Xcode
    settings.
  - Rust: 1449 tests passed, with clippy clean, Windows targets
    included.
- **Screen suite:** type-checks with no warnings.
- **Live, after `npm run safari` on this Mac:** the log said
  "single-Space placement selected". The last tab, Freeform, was
  restored and placed ("in one Space … with 1 guests", "native result
  placed").
