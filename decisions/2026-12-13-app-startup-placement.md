# Fit app windows from their first launch (`feat/arcadia-library`, 2026-12-13)

Extends `2026-12-13-app-window-handoffs.md`, `2026-12-13-attached-toolbar-rows.md` and
`2026-12-13-check-strip-associations.md`.

## Launch policy

Games kept a 1342 × 936 window in a 1342 × 1025 page. Changing its Dock policy after launch
left full screen unavailable. Starting it with its Dock icon enabled full screen. The saved
negative came from the first experiment alone.

The existing per-version memory now distinguishes a failed promotion from a failed normal
launch. Old negatives get one normal launch. Save a positive once placement succeeds. If a
newly started, resizable window with an enabled green button still refuses full screen, try
a regular start after a failed promotion and revert to the dockless route after a confirmed
negative. Limit this to two retries. Keep the Dock preference and give compatible apps their
usual start. Apps that need the icon may show it.

The retry is only for a fresh process Margin owns. Check the same launch, original window,
other windows, questions and selection again before closing. Use the core's existing launch
time tolerance and the window list across Spaces. A single-window query can miss a window
as its application changes policy. Keep borrowed windows and pending work intact.

## Window handoffs and geometry

- At the existing no-window reopen step, a selected app may need one activation before it
  creates anything. If a modal question is up, leave it for the person. Center only a
  confirmed, independently movable dialog of that app once the Space move has landed.
  Pause the ordinary 12-second window search for a confirmed alert. Check only the app
  every 200 ms while waiting for an answer, for up to one minute. Restart the search once
  when the alert closes. A changed selection, app exit or timeout stops the wait. Never
  answer a prompt or quit an app with an unanswered question.
- A short-lived dashboard can hand off to a new process at the same catalog-verified nested
  path. Only after a windowless exit during startup, allow up to three seconds for one new
  process with a single eligible window. Borrow it. Closing the row leaves the service alone.
- A resizable splash can disappear just as a fixed chooser can. Let the first eligible main
  document take the existing full-screen retry when adopted, clearing the old window's size
  and toolbar bookkeeping. Stop waiting on a destroyed window.
- A 52-point app title row could start 40 points above its tile. A width change made the
  parent lay out both windows. Use the existing window observations and verify visibility,
  ownership, group, Space and geometry first. Resize the parent once by two points and
  immediately restore it under the existing screen freeze. Leave resting title bars,
  auxiliary rows, split layouts, live drags and Safari alone. No new idle timer or resident
  helper is needed.

## Verification

The installed build reproduced the activation-only, splash, clipped toolbar and launch-policy
failures. The fixed chooser already worked. The review build passed 38 checks across six
startup cases, including the existing attached 32-point row. Each held for 30 seconds.
The suite now measures that exact row even below its usual 40-point threshold. It also verifies
the original Margin process exited using its PID. A retained running-application object still
reported it alive after macOS recorded the exit and all three hosted apps were gone.

Games filled the 1342 × 1025 page on the first selection with its old negative present.
The window and 52-point toolbar both started at (360, 74). The second run confirmed the
positive entry before the harness restored the original cache. The empty Xcode project
also fit at that size during diagnosis. The dashboard process change used a stand-in.
No service was started and no real permission question was answered.

The installed build left both windows of a disposable app's first question off screen.
The review build showed the visible one in the page, with focus. The simulated checks
cover delayed answers, switching away, an off-screen window representing a visible alert,
and an unanswered dialog whose move takes 100 ms. The close and quit suites passed all
57 checks for save sheets, cancellation and alerts.

On this Mac the installed build and the review build measured 0.04% idle CPU and 44 MB
empty. With three hosted and one visible the readings over 61 s were 0.39% and 0.38%
respectively, both 50 MB and 0.6 idle wakeups/s. This measures idle cost, before the
extra prompt wait was added. It does not bound launch cost or memory in other apps.

A system-owned prompt, an app with no usable main window or a window with strict size
limits can still need a manual step or a smaller frame. Check the affected third-party
apps on first launch and after updates. Repeat the toolbar check on an external display.
