# Integrate the single-Space path in the signed host (`feat/arcadia-library`, 2026-12-16)

Extend [the real application checks](2026-12-16-real-native-hosting.md).
Run the signed implementation on arm64 build 26C62 with
`MARGIN_SINGLE_SPACE=1`. Require the complete set of private calls, the
expected method signatures and a verified sole base. The shell receives
the same choice as the engine. The ordinary installed configuration
keeps its current behavior until the replacement passes its release checks.

## Admission and selection

Keep the existing launch, permission, layout and document ownership
checks. Admit at most five exclusive launches. Keep a temporary window
in the source during admission and verify that the source disappears.
Keep the interface and all admitted documents in one full-screen Space.
Switch a correctly sized parked document by focus. Confirm the window
and launch again before publishing selection. Reuse the core's group
geometry on resize. There is no new idle timer or page capture.

Weather sometimes starts in its own restored full-screen Space. An
inactive restored window can be absent from Accessibility's window list.
On a covered launch, select only the verified source and retry missing
reads within a bound. Continue to refuse ambiguous windows or prompts.

## Release

Detach members serially because they share a divider and tile order.
Close the temporary companion before requesting a full-screen exit.
Moving the final guest out of the pair re-homed the base on this Mac
and stranded the empty parent. Keep that pair intact and request a
normal quit from a verified exclusive launch at shutdown. Leave a
refused quit alone. Never use the catch-all quit pass to override a
failed identity or prompt check.

## Checks

A signed four-app run with Music, Games, Dictionary and Weather on the
physical display held all four at page size, listed one additional
full-screen Space and retired every Space on quit. The input check failed.
An active process alone can leave the previous app under the pointer.
Check the center of the document before committing a selection. A missing
hit does not authorize moving or activating an unrelated window.

The real-app runner needs AppKit initialized to read hit targets. A
separate toolbar counts only with a matching owner, association, Space
and strip geometry. A Notification Center overlay is reported separately.
A measurement below such an overlay does not prove unobstructed input.
No clicks or keystrokes are sent into these real applications.

Earlier development builds left empty parents that required targeted
cleanup. Never generalize that cleanup to an arbitrary empty Space.
One run left four test records when Safari reopened the test copy before
its hook was ready. Verified the four IDs against the launch log and
removed them through the hook. Retry only the run's new app items on
the same background copy, within three seconds.

On the first optimized run Music was active at 36 ms. All five pointer
probes still hit the interface panel after 450 ms. The panel covers the
display and accepts events when the cursor is on the sidebar. Use the
same press routing as the sidebar to decide whether the center of the
page passes through that exact panel. Read the destination window below
it once. Check again after reading keyboard focus. The test runner
independently verifies the panel PID, page opening and Space. A probe
covered by Notification Center still fails the direct-input check.

## Release status

The arm64 optimized build and the screen runner self-check passed.
The Mac suite passed 3,394 checks. The JavaScript suite passed 1,287
tests and Chromium passed 20 end-to-end tests.

Two subsequent optimized diagnostics stopped before the switch sequence.
Games failed source-pair verification once. On the repeat it passed,
then Weather retained its 1,274 by 1,440 split frame instead of taking
the requested 2,292 by 1,392 page. The host rolled back. The affected
app in each run remained open past the quit check and was gone after
test cleanup. Both display selections, the Space lists and the test
app entries were verified restored before reopening the installed build.

Keep the replacement gated. Reproduce delayed companion attachment and
stale split frames independently. Require repeated clean admissions,
all four real switches within 99 ms, live resize in both directions,
ordinary last-tab removal, unexpected guest exit and recovery on both
displays before retiring the installed route. The latest panel change
has off-screen coverage but no completed real switch sequence.
