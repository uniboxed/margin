# Independent window hosting on macOS 27 and later

**Since 2026-12-23 Margin hosts ordinary windows on a Desktop of its own (`docs/WINDOWED-HOSTING.md`): what this plan calls
the fallback, for every app.** Still holds: hosting from macOS 27 on, a process assigned its Space, the rules for permission,
prompts and recovery, and the release matrix as a list of what to try. History: "Full screen comes first", the single
full-screen Space and its group.

**Design proposal, 2026-12-14 · M2.10**

Build for macOS 27.0 and later on Apple silicon. Keep the current host available until the replacement
passes the checks below. This proposal leaves the installed app and current release minimum unchanged.

**Full screen comes first.** Keep Margin in native full screen and use a full-height guest whenever
the system supports it. A document must fill its page up to the toolbar and sidebar insets. A smaller
desktop-sized rectangle is a fallback. Windowed Margin remains an independent destination.

On display 1 with 27.3 (26C62), ordinary placement lost 103 points of height. The
[single-Space prototype](../tools/hosting-lab/README.md#joining-a-native-full-screen-document)
kept full height through four layouts and three round trips to a local surface. Asking the guest
to exit first made its desktop current. In a [follow-up experiment](../tools/hosting-lab/README.md#separating-and-exchanging-native-documents)
the shell expanded first and the document returned to its desktop in the background.

The [three-to-five-document experiments](../tools/hosting-lab/README.md#three-through-five-full-height-documents-2026-12-16)
preserved full height while switching. Independent closure left placeholders, and controlled
release interrupted focus. A [five-document follow-up](../tools/hosting-lab/README.md#five-documents-with-verified-removal)
removed a verified placeholder after each background process exited and rebuilt ownership after
the base process died. A separate case returned four live documents to their
original desktop frames while the fifth kept focus. With all five apps
present, Mission Control showed the desktop and one full-screen group on
the disposable display. These tests used controlled AppKit documents.
The group depends on private behavior verified on 26C62. Its creation
and cleanup use temporary Spaces and are slower than a change of focus.

In the [bundled interface case](../tools/hosting-lab/README.md#timing-the-bundled-sidebar-and-toolbar)
keep one panel and one web view in place, and change focus and publish the
selected document in parallel. Check both the address and the active tab
against the same selection. This worked for the controlled group. Before
enabling it for users, handle a focus refusal after publishing a selection,
an intervening click, or a guest showing a sheet during the change. A stale
completion must never undo a later selection.

**Target one native full-screen Space per full-screen Margin window.** Select an
admitted app by changing focus inside that group. Keep its sidebar and toolbar
in place. The [per-app Space implementation](../decisions/2026-12-15-occupied-app-spaces.md)
is temporary. Retire it once the signed replacement passes the release matrix
and can recover sessions written by the old host. Do not maintain two competing
implementations of full-screen switching or create a separate Space on a failed
warm switch. Windowed mode and the browser connections have separate responsibilities.

Use the [live drag case](../tools/hosting-lab/README.md#live-resize-in-one-space)
to test the shared group. In the signed app, compare the selected document's
first correct frame and input against the same deadlines. A background document
in this design stays in the group. Prove it is behind the foreground document,
fits the final page, receives no unintended input and creates no extra Space.
An empty Space list is only a valid parking check for a host that actually
removes inactive documents from all Spaces. Keep those older checks intact
until the replacement can be tested independently.

## The user experience

Two Margin windows should behave like two independent windows. Keep a document open on the left,
browse on the right and switch the right window to Settings without disturbing the document. Move
either window to another display. Returning to the first should need only focus if it is still in place.

**Keep each real Margin window where the user put it.** A Margin Space is a selection of items and
pane layouts inside that window. Changing it should usually mean selecting a browser tab or ordering
an existing native window. Only the user putting Margin into native full screen should create a
[full-screen macOS Space](https://support.apple.com/en-sg/guide/mac-help/mh14112/27/mac/27).
A guest is the actual app or browser window that receives input in a pane. Use native full screen
for a full-screen destination when the guest can fill the page and return safely. Use ordinary
placement on a desktop or as a verified fallback.

- **Windowed.** Two or more Margin windows can be visible on one desktop, including overlapping
  windows. A click goes to the topmost visible pane. Moving or minimizing one leaves the others alone.
- **Full screen.** Keep the real full-screen Margin window. Target one full-screen entry per such
  window and no blank guest Spaces, detours or automatic redirects. Two full-screen windows on one
  display occupy separate system Spaces. For simultaneous views there, use windows or Margin splits.
- **Limits.** Native apps may impose a minimum size, present a sheet, require their own Space or
  decline control. Keep prompts accessible, fit the safe area when possible and offer a visible
  “Open in app” action otherwise. Count that as a fallback. Never conceal a broken placement by
  bouncing focus back to Margin.

## Why change the current host?

| Observed in the current design | Consequence for the replacement |
| --- | --- |
| [Session state](../app/shared/core/src/session/state.rs) knows each window's selection but has one `hosting_window`. [prepare](../app/shared/core/src/session/layouts.rs) parks the other window and replaces its item with a card. | Give each pane its own presentation. Resolve conflicts only when two panes ask for the **same real window**. |
| [HostModel](../app/shared/core/src/host/model.rs) and [HostEngine](../app/platforms/macos/shell/HostEngine.swift) share a current placement, focus and switching state. A bundle or browser profile can have several real windows. | Keep one inventory of processes and windows, with independent placement and pending work per destination. |
| The engine records `shown` before the final focus and `untilDrawn` steps. Its logged switch time can miss a 250 ms wait. | Preserve the old timing for comparison. Measure through the first accepted input and count draw timeouts separately. |
| [Direct tile transfer](../decisions/2026-12-14-native-app-tiles.md) recovered full height on 27.3. Its source Space must stay available for return. [Ordinary placement](../decisions/2026-12-14-process-placement.md) previously lost height in some apps. | Reproduce both problems first. Prove geometry **and** Mission Control behavior before replacing either route. Never destroy a guest's source Space. |
| [Cross-process grouping](../tools/window-group-lab/README.md) failed on 27.2.1. The bridge could return success without moving a window on 27.3. | Check actual membership, bounds, order and focus after a change. Treat unknown observations as unknown. |

Borrow the idea of logical workspaces from [Paneru](https://github.com/karinushka/paneru).
Keep windows on real displays. Parking at distant coordinates risks showing a sliver on another display
or stranding a window after unplugging it. No off-screen desktop, live video copy, fake input, guest
reparenting, new background helper or permanently warm browser is part of this design.

## Prove placement before rewriting the host

Start with the existing [Chameleon test app](../tools/screen-tests/apps/Chameleon/) and a disposable
shell. Record the current build, OS build, display settings and before/after state for comparison.
Use only test windows and stop on a bad restore. Test these in increasing order of risk.

1. **Same desktop.** Position an ordinary resizable window in the measured page rectangle. Put
   Margin's controls above it and an opaque Margin backing surface below it. Switch to a second
   guest, place the outgoing one below that backing surface and verify it cannot receive input.
   Try ordering Margin's own windows relative to the verified guest first. Raising a foreign
   window through Accessibility does not guarantee that the rest of the stack stays together.
   Try two documents in one process and an unrelated third document. Check overlap, dragging,
   minimizing, hiding Margin, switching apps, Mission Control and Stage Manager. An opaque surface
   alone cannot hide a window extending outside it or keep the pair together when reordered.
2. **Native full screen.** Reproduce the ordinary guest height limit as a control. For a fresh
   full-screen guest, test joining its existing Space with the shell. Treat a single-owner Space
   and a split as different states. Verify the split by both window IDs, process identities and
   the exact two tiles. Preserve one Space and stable shell identity through local pages,
   guest replacement and release. Include toolbar on/off, both sidebar edges, minimum size,
   a fixed chooser replaced by a document, sheets and a second display. Compare against the
   existing full-height tile path on the same OS.
3. **Switch and release.** Try A → B → A, rapid A → B → C, two destinations on one display, then
   one on each display. Move the shell during a pending launch. Disconnect a screen, close a pane,
   quit and simulate a crash of the test host. Verify every original document and desktop afterward.

**Pass per route and OS build.** Require the intended first visible frame and stable bounds within
one point of the intended fit, working corner clicks and keyboard input, no hidden prompt, no exposed
inactive content, no unrelated window movement, and a complete restore. Inspect Mission Control
during opening, while hosted, after switching and after release. Compare the set of full-screen Spaces
and owners per display against the starting set plus deliberate user changes. A clean count at exit
can miss the empty Space. Check previews and input manually as well as through the fixture.

**Stop condition.** If an ordinary window cannot fill the page, stay correctly ordered or switch away
without leaking onto the desktop, that route fails for this configuration. Keep the previous verified
behavior for that configuration during development. A tile transfer that leaves an empty Space is
a compatibility path with a known defect, never a pass. A desktop success does not establish native
full-screen support. Decide the unresolved configurations before changing defaults.

## One shared coordinator, independent presentations

Keep policy and transactions in Rust. Swift observes macOS and executes validated actions. Extend
the existing host incrementally so observers, browser links, scheduling and recovery stay shared.

The first [presentation model](../app/shared/core/src/host/presentation.rs) runs only when
`MARGIN_OBSERVE_PRESENTATIONS=1` is set at launch. The [Mac adapter](../app/platforms/macos/shell/HostPresentations.swift)
shares a single coordinator across participating windows. It observes the main native app slot
during placement and return. The existing host executes the writes. A discrepancy logs a diagnostic
and cannot redirect input. Tests can drive separate panes and independent windows through the same
typed interface. The production shell still has one main slot per engine. Browser connections,
local pages, independent session routing, draw acknowledgements and crash recovery remain to be
connected before the coordinator can direct placements.

| Identity | Lifetime and responsibility |
| --- | --- |
| Item | Stable saved tab, app or local page. Keep existing IDs, shortcuts, URLs, profiles and theme contracts. |
| Destination | Margin window lifetime plus pane ID. Track display, current system Space, shell mode, page rectangle, visible item, request generation and layout generation. Reopening a window gets a fresh lifetime. |
| Process | Bundle, PID and verified launch identity. Track whether Margin started it, its other documents, prompts and one shared set of observers. PID alone grants no authority. |
| Guest | Process identity, verified window number and incarnation. Browser guests also require the connected copy, connection generation, profile and browser window ID. Track the original placement, current presenter and last confirmed state. |

- **Ownership.** One guest can be presented by one destination at a time. Distinct verified windows
  of one app can appear side by side. For the same window or tab, focus its current presenter by
  default. An explicit move reserves both panes, commits the new one, then marks only the source
  item as elsewhere. If it fails, return it to the source. Never infer a document from bundle or title.
- **Launch.** Subscribe before requesting a launch. Match the resulting process and wait for a real,
  ordered window. Keep a chooser or consent sheet reachable. Bind a replacement document only when
  that launch and window are unambiguous. Otherwise let the user choose. Borrow an already running
  window only on an explicit request. Dock hiding is optional and must yield to usable placement.
- **Browser demand.** Reuse the profile's linked window for sequential tab switches. Create another
  only for simultaneous independent content when the engine supports it. Preserve tab identity,
  history, profile isolation, split panes, cards, picture-in-picture and popup ownership. Keep the
  extension in charge of browser tabs. Never close a user tab to free a window. Release empty windows
  created for the extra demand. A reconnect invalidates old acknowledgements. Bound missing-profile
  retries to their launch. Verify Safari toolbar masking and native dialogs separately. If a second
  profile is in a shared process and its window cannot reach a different Space independently, keep
  the first window untouched. Offer the second on its desktop and flag the case as unsupported.
- **Local pages.** Settings and other local items render in their own Margin window without waiting
  for guest discovery, activation or browser replies. Commit their toolbar, theme and page together.
- **Focus.** Only the frontmost interaction owns keyboard focus. Route ⌘T, ⌘W, the sidebar close
  button, dialogs and extension popovers to their originating window. A background launch completing
  must never raise itself above a newer selection or dismiss a sheet. Give an explicit user focus
  change precedence over a delayed activation event.

### Switch transaction

1. Resolve the destination and item, advance its request generation and reserve the guest. If the
   guest, tab, geometry and order already match, only change focus if requested. A resize updates
   layout generation without restarting the launch.
2. Prepare the target while the previous presentation stays valid. When the previous window must
   move first, cover only that pane with the existing local loading surface. Keep controls responsive.
   Never hold all displays while waiting for an app. Record recoverable state before the first change.
3. Recheck identity and destination before every write and after each asynchronous result. Apply the
   latest geometry once, verify actual membership and order, and correlate browser selection and
   the UI's drawn acknowledgement with this window, request and layout. Skip a draw wait only for
   an already acknowledged, unchanged surface. Keep a deadline and a visible way out on failure.
4. Reveal the matching page and toolbar together. Confirm focus only when requested and still due.
   Retire only the displaced guest. On failure restore the prior presentation or show the explicit
   fallback. A stale result can release its own reservation, never hide or close a newer owner's
   window. Reconcile late OS side effects from fresh observations.

Serialize conflicting writes to one guest and any process-wide operation against **all** its windows.
Unrelated windows continue during a slow launch. Use one event loop with bounded asynchronous work,
one in-flight placement and one replaceable pending rectangle per guest. Avoid holding locks across
callbacks. A timeout ends the attempt. Retry only on new evidence or a fresh user action.

## macOS placement, permissions and recovery

Choose the least disruptive eligible action. Cache the resolved functions once and invalidate runtime conclusions
when process identity, authorization, display, mode or OS build changes. Validate the observed effect
of a real request. Never probe by moving a user's unrelated window.

| Situation | Permitted action |
| --- | --- |
| Existing eligible guest in the right Space | Use normal AppKit controls for Margin and [settable Accessibility attributes](https://developer.apple.com/documentation/applicationservices/1459972-axuielementisattributesettable) for the guest. Skip unchanged writes. Verify fit and input order. |
| Different Space | Prefer verified individual placement where available. A process-wide assignment is a last experiment for a fresh, exclusively owned launch with a verified return path and no other window. Never assign a shared browser process, borrowed app, or process serving another pane. |
| Switching away | First prove containment behind the owning window's backing surface. Before that cover can move, disappear or expose the guest, require independently verified concealment or release. Allow app-wide hiding only for an exclusive Margin launch with no live presenter, outside window or prompt. |
| Cannot contain a window safely | Keep the last safe presentation. Offer to focus or open the real window on its desktop. Do not repeatedly resize, minimize a borrowed document, change the user's Dock settings, or steal focus to fix ordering. |
| Unsupported full-screen placement | Keep the tested tile implementation behind an explicit compatibility switch during migration. Never silently try several disruptive routes during one selection. |

**The process boundary is critical.** `SLSProcessAssignToSpace` is private and affects future windows.
It cannot independently place two documents in different Spaces. Recheck all windows before assignment,
observe new windows and invalidate an exclusive claim immediately on an unexpected document or prompt.
Stop new writes, verify a safe return and surface an unresolved conflict if reversal could move someone
else's work. If the test cannot prevent collateral moves, exclude process assignment from that route.
Do not rely on a successful return code for this operation ([independent report](https://github.com/asmvik/yabai/issues/2853)).

- Split [HostCalls](../app/platforms/macos/private/HostCalls.swift) and [startup](../app/platforms/macos/shell/ShellHost.swift)
  into independent checks for identity, Space reads, ordering, window moves, process assignment and
  tiles. Missing tile functions must leave local UI and any independently verified desktop route usable.
  Keep private calls in the Mac adapter. Require verified window identity even where that needs a
  private AX mapping. If identification fails, allow opening externally only.
- [HostDestination](../app/platforms/macos/shell/HostDestination.swift) currently uses a 27.3 boundary.
  Retain known failures as exclusions. On 27.0, 27.1 and 27.2 keep working individual operations only
  where tested. On 27.3 exclude the ineffective bridge operations. On a new OS build start with
  independently verifiable ordinary placement and keep unverified private writes off. Never assume a
  newer version behaves like 27.3 just because its symbols resolve.
- Use only existing grants. Handle [macOS 27.3 changes to app control](https://developer.apple.com/news/?id=oqng0zjk)
  per target, including denied, limited, ask-every-time and revoked access. Do not prompt in a retry
  loop or require Screen Recording, Input Monitoring, Full Disk Access or changes to system protections.
  A denied app must leave other apps and Settings usable.
- Keep one coordinate conversion at the Swift boundary. Take the theme's page rectangle in window
  points, account for toolbar and safe insets once, convert through the actual screen to AX coordinates,
  and round edges at that screen's scale. Track display identity separately from Space ID. Observe
  [screen, scale and occlusion changes](https://developer.apple.com/documentation/appkit/nswindow),
  wake and Space changes. Recompute only affected layouts. During a move across displays or unplug,
  invalidate old writes, re-resolve the destination and return to a reachable desktop if necessary.
- Persist the original frame, mode, display, Space, visibility, ownership proof and pending changes
  before changing recoverable state. Extend [hosted.json](../app/platforms/macos/shell/Host.swift) and
  [recovery](../app/shared/core/src/host/recovery.rs) with atomic, versioned records. Read old records.
  Journal ownership changes, never each drag frame. On close, quit or recovery, revalidate identity
  and undo only changes still attributable to Margin. If the user moved the window, respect that.
  A borrowed window returns to the desktop. Quit an owned app only when safe and honor save prompts.
  Replaying recovery twice must be harmless. Keep uncertain records for explicit recovery.

## Speed and resource limits

Keep [the adaptive scheduler](../app/shared/core/src/host/schedule.rs) shared. Route events by process
and window, coalesce bursts, and limit slow AX calls to bounded work off the UI thread. Do no process
inventory scan on the steady switch or resize path. Share a safety check across active hosts, with
no timer when empty. Never add a timer per pane, a permanent display link or a web view per item.
Extend [live resize](../app/shared/core/src/host/model/live.rs) with a demand-driven frame callback
per active display. Follow that display's refresh, skip duplicate frames, flush the final rectangle
and stop immediately. Keep the [allocation test](../app/platforms/macos/ffi/tests/no_alloc.rs).
Drop observers, transient surfaces, callbacks and cached identities with the last reference.

Measure the current route and the candidate on the same hardware, OS, display mode, app set and page
sizes. Alternate their run order. Log monotonic timestamps and opaque IDs in a bounded test trace.
Record request, process ready, first window, placement, UI acknowledgement, reveal, focus and first
successful fixture input. Count timeouts, stale results, AX calls, writes and retries. Separate app
launch time from Margin's own work. The [UI acknowledgement](../app/shared/core/src/page/drawn.rs)
says a frame is on its way. It does not prove the guest painted. Inspect the first visible frame too.

| Check | Acceptance criteria for rollout |
| --- | --- |
| Warm switching | Three runs of at least 20 switches per case. Report median, p95 and worst request-to-input time, including failures separately. Require improvement in the affected slow path and no reproducible regression elsewhere. Keep Margin's own work below 16 ms and the existing [99 ms switch check](../tools/screen-tests/suite/LiveResize.swift) with correct first geometry and 300 ms of stability. |
| Cold starts | At least five fresh test launches per route. Report the range and each phase. Investigate every draw deadline, including the existing 250 ms cap in `untilDrawn`. No fixed dwell after confirmed readiness. No warm spare to game the result. |
| Drag, swipe and resize | Measure frame intervals and missed frames at 60 Hz, 120 Hz and variable refresh where available. No added stutter, stale theme, input interception, gap or stationary toolbar. A single slow guest must not stall another display. |
| Idle and memory | Sample 60 seconds after 20 switches. Retain the [original budget](ARCHITECTURE-PLAN.md) of under 0.5% of one core idle and roughly 150 MB for Margin. Record the main process and all Margin processes, wakeups, physical footprint, guest and WindowServer cost separately. Repeat after 100 open/switch/close cycles. No sustained growth, added idle polling or repeatable increase at equal workload. |

Report the marginal cost of a second genuinely visible window separately. Compare like-for-like work,
including CPU time per switch and peak footprint during transitions. If the baseline already exceeds
a budget, flag that before rollout. Missing hardware, noisy results or skipped checks remain unverified.

## Move the Mac release floor to 27.0

Target **macOS 27.0 and later, arm64** for new Mac builds. This retires pre-27 releases and Intel
support ([compatible Macs](https://support.apple.com/en-us/127255), [Xcode 27 architecture defaults](https://developer.apple.com/documentation/xcode-release-notes/xcode-27-release-notes)).
The SDK version can be newer. Keep Windows targets and shared data formats intact. Make the following
one reviewable packaging change, independently reversible from window hosting.

1. Define the floor and Mac architecture once. Apply them to both generated Xcode targets, Rust FFI,
   connector, Swift helper and test fixtures. Replace the pre-14 substitution in [make-xcode.sh](../scripts/make-xcode.sh),
   invalidate the generated project stamp in [safari.sh](../scripts/safari.sh), and update both local
   and release modes of [build-core.sh](../scripts/build-core.sh). Remove Mac Intel compilation and
   universal merges. Audit callers of the universal output directory, deployment overrides, availability
   checks and cached artifacts. Keep compatibility paths required by **27.0–27.2**.
2. Check [CI](../.github/workflows/ci.yml) and [release](../.github/workflows/release.yml) runners
   for an appropriate SDK and runtime before building or executing tests. Replace the existing mandatory
   Intel and 14.0 assertions. On a clean archive inspect Margin, the Safari extension, `margin-connector`
   and `margin-helper` for arm64 only and Mach-O `minos 27.0`, and both bundle plists for a 27.0 minimum.
   Preserve signing, entitlements, notarization and native messaging checks. Test clean and cached builds.
3. Reject an incompatible install **before** [app swap](../scripts/app-swap.sh), registration, quit
   or data changes. Cover this with a simulated older host in [swap tests](../tests/app-swap.test.ts).
   Keep the previous compatible artifact available and verify its version before linking it. Update
   [requirements](../README.md), [store copy](store-listing.md), install guidance and release notes.
   Check older app and newer browser extension combinations. Do not strand existing profiles or
   require a browser update to understand a Mac-only deployment change.

## Implementation order and exit criteria

1. **Evidence first.** Add the baseline trace and disposable placement tests above. Test the two
   hardest cases first within each mode, full-height input and hiding one of two documents without
   disturbing the other. Publish outcomes per configuration. Stop the affected route on failure.
2. **Ship the floor separately.** Exercise clean install, upgrade, unsupported-host rejection and
   rollback on disposable data. Confirm that the Mac package works on 27.0 before dropping older
   targets from production. A deployment setting alone supplies no runtime evidence.
3. **Independent model behind an internal flag.** Update [session routing](../app/shared/core/src/session/requests.rs),
   loading, events, opener selection, page geometry and recovery together. Add generation-checked,
   typed handles to the [FFI](../app/platforms/macos/ffi/include/margin_ffi.h) without JSON per frame.
   Preserve existing callers. Run the new decision logic against recorded events without making
   duplicate OS calls. Test out-of-order callbacks, reused IDs, simultaneous claims, layout changes,
   mixed browser profiles, permission revocation, late success after timeout and crash at each step.
4. **Connect one desktop presenter, then two.** Replace global selection and freeze dependencies in
   [Host](../app/platforms/macos/shell/Host.swift), [HostedSession](../app/platforms/macos/shell/HostedSession.swift)
   and [shell glue](../app/platforms/macos/shell/ShellHostedGlue.swift). Route [drawn replies](../app/shared/ui/host-app.ts)
   and focus by destination. Extend [host tests](../app/platforms/macos/shell/tests/host-tests.swift).
   Prove app, browser and local switches with a slow or unresponsive neighbor before enabling more
   routes. Preserve the single-window path for other platforms.
5. **Add only proven full-screen configurations.** Run the matrix below on the candidate and the
   previous build. For each record OS build, route, authorizations, displays, app, results and costs.
   A fallback does not count as hosted success. Require explicit review of failures and missing runs.
6. **Roll out by configuration.** Pick one implementation before taking ownership. To roll back, stop
   accepting claims, finish or cancel pending moves, restore and verify guests, then restart the host
   with the previous path. Do not run both writers or pass a new recovery file to an older binary
   that cannot read it. Retain a tested compatible build until release and recovery tests pass.

### Release matrix

- Exercise 27.0, 27.1, 27.2 (including 27.2.1), 27.3 and each newly supported build. Include clean
  permission setup and upgrades. Repeat with optional private calls missing, denied, delayed and
  reporting false success. Simulations cover these failures without certifying the real OS.
- On each OS, exercise windowed and native full screen, single and multiple Margin windows, a split,
  a card, two documents in one app, two independent apps, a user-owned document and a modal sheet.
  Include an app with a detached toolbar, launch chooser, fixed size and slow first window.
- Verify Safari profiles and connection loss, Chrome and Edge, extension popups, Print and Save,
  focus, close, quit and recovery. Use test profiles and disposable documents only.
- Include overlap, two displays at different scales and refresh rates, a display left of or above
  the main one, rearrangement, unplug, sleep/wake and native full-screen entry and exit. Test both
  states of [Displays have separate Spaces](https://support.apple.com/en-gb/guide/mac-help/mchlp1119/mac)
  and Stage Manager where supported. Respect linked display behavior. Never change a user's settings.
- Use `npm test`, `npm run test:e2e`, `npm run test:rust`, `npm run test:app` and `npm run test:webkit`
  for implementation changes. Follow [the real-screen rules](../TESTING.md) for the separate
  [screen suite](../tools/screen-tests/README.md). Extend `app-startup`, `app-switching`, `live-resize`
  and `idle-cost` with the above assertions. Chromium and stand-ins cannot certify Safari or Mission Control.
