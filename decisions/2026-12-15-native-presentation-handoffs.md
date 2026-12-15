# Verify native handoffs and observe independent presentations (`feat/arcadia-library`, 2026-12-15)

Follow the [window hosting plan](2026-12-14-macos-hosting-plan.md) and
[display experiment](2026-12-14-display-hosting-probe.md). Retain the existing full-height
path. Keep the new AppKit separation and transaction calls in the [disposable lab](../tools/hosting-lab/README.md#separating-and-exchanging-native-documents).

On display 1 with macOS 27.3 (26C62) expanding a joined shell first let its document exit
full screen in the background. The shell retained its Space and keyboard focus. The child
temporarily occupied a separate Space. Two observed returns took 617 and 651 ms, including
test observation time. The shipping path has a different starting arrangement
with an empty return Space. Applying the same action there could strand that Space.

An ordinary second child entering full screen switched desktops even when its tile was moved
early. Two independently launched full-screen children exchanged tiles four times with a
brief obstruction. A longer trial stopped on the third of 20 planned switches. The child
received a directed key but another window intercepted the pointer for the rest of the
observation. Both displays were restored. The warm control also needs one
extra occupied Space. Neither result meets the single-Space release criteria. An interrupted
run left the test desktop selected. Cleanup yields to user input and later runs verified both
displays back at their original selections.

## Changes

- On the existing path, verify the display, launch, exact shell and document, tile order,
  current selection and geometry around transfers. Recheck for prompts before returning a
  tile. Treat stale membership as inconclusive and skip desktop frame writes during an
  unconfirmed native exit.
- Start the shared Rust coordinator under `MARGIN_OBSERVE_PRESENTATIONS=1` in a test build.
  Issue window lifetimes and per-pane requests with separate layout generations. Check for
  conflicting reservations across windows. Confirm only a matching observation. Retire
  a specific request on cancellation or return. The observer never moves or focuses an app.
- The shell currently supplies native app placements in the main slot. Tests use multiple
  destinations, rejection, timeout, resize, stale callbacks and window recreation. The
  adapter uses the host's saved launch identity and window number. A separate document
  incarnation, browser and connection identity, independent session routing and recovery
  are still required before this can become the owner of placements.

No new app permissions, idle timers, retained spare apps, display links or captures.
The checks at handoff add reads. Measure latency, CPU and memory in the installed app before
making performance claims. Verify first visible frames, physical input, prompts, crash recovery,
Mission Control and the remaining macOS 27 display matrix before switching presenters. The
deployment floor and installed build remain unchanged.
