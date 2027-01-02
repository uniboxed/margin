# Require verified real app returns in a single Space (`feat/arcadia-library`, 2026-12-16)

Keep the [one-Space target](2026-12-16-single-space-live-resize.md).
The lab and the signed app answer different questions. A successful lab
run alone cannot switch the installed architecture.

## Return and quit

In the signed build, quitting with Music open hung in a synchronous
cross-app preferences read for `NSQuitAlwaysKeepsWindows`. Even the
separate preferences export could time out. Let the real application
decide which documents to restore on normal quit. Treat an unknown policy
as preserving documents, so Margin skips pressing Close before Quit.
Only the four exact disposable bundle IDs in a developer test can provide
a restoration policy. The next signed run quit in 0.79 s. No permission
answer was needed.

## Full-screen group on arm64 26C62

A local test used the bundled page, the shared presentation coordinator,
Dictionary, Games and three disposable apps on a temporary display. No
key or click was sent to either real app. The real apps received ordinary
window-management requests. The real and disposable checks differ at the
end of a switch. For a real app, verify the focused window and pointer
targets. For a disposable app also verify a directed key. Neither measures
when the real app paints.

The test admitted all five full-height windows into one group. All 45
switches and four live returns completed. The 1,335 removal observations
found no selection, frame, pointer target or Space change. The page reply
took 29.60 ms median and 51.51 ms p95. The combined selection checks took
49.95 ms median and 105.60 ms p95 with four above the 99 ms limit. The
four drag results reached the correct edges without a missed hit, but
p95 was 64–220 ms. These were loaded-machine observations. They fail
the deadlines and cannot be used as idle-machine estimates.

One earlier run stopped with Dictionary back at its original frame but
still in transition at 910 ms. In the combined run its return took
1,148 ms and Games took 50 ms. Verify actual desktop membership, identity,
frame and removal of the helper Space under a bounded watch. Continue
checking the selected document while waiting.

Two earlier interruptions required manual test recovery. Music changed
the selected desktop during launch. In another run an empty Games tile
survived process exit. Its recorded window and tile, absence of a live
owner and original Space list were verified before closing the disposable
replacement. The mixed run also changed the active display after exit.
Both displays, their Space lists and the active display were restored.
The temporary real-app probe stays out of the release and the disposable
lab. Closing a real app while it is in the group still needs an automatic
recovery path that can prove the exact window, tile and process identity.

## Release checks

Use the [opt-in signed test](../tools/screen-tests/README.md) for fresh
launches, real switches, shared membership, two live drags, quit and
cleanup. Stop after the first failed check. Record the original display
selections and only count observed launches for release. Never promote a
build on the strength of a successful quit alone. The signed group still
needs recovery after an interrupted admission and an unexpected guest
exit, physical display and session restoration, a browser handoff and
passing switch and resize timings.

## Fresh launches and input

The signed arm64 review build uses the existing host. Music, Games and
Dictionary reached their page frames together in one run. Weather came
up short by roughly the Dock's height in that run and filled its page
on a separate launch. That separate run failed the Space count check.
A repeat also found Finder briefly in front after Games activated its
desktop. An accepted activation request is insufficient.

For a new regular application with a single controlled document, verify
the display, launch and window again before asking for full screen on
its own desktop under the cover. Bound the activation and any desktop
change by the same deadline. Never make a second display current.
Retry one missing prompt read for the new window. Leave any question
alone and stop if the target or user selection changes. Ordinary warm
switches still cannot request a desktop.

A queued drag release must describe the same selection, even if the
user visits another app and returns to the same document. The optional
coordinator observes the final layout and checks both admissions.
Reject reuse of a visible or pending window number by another launch.
There is no additional timer or per-frame observer in the signed host.

After each switch and drag in the signed group test, require the same
launch dates, process IDs and window numbers. Verify the foreground
process, all the page frames, and the input owner at the center and four
inset corners. Never post an input event to a real application.

In the lab, check both windows against one tile order per drag sample and
one list of displays. On admission and return require a positive read
of exactly the original desktop and the selected group on the disposable
display. Treat missing, partial and duplicate Space lists as unknown.
Save the original parent UUID before joining, including for a partial
admission. Recheck the active parent UUID before leaving a test Space.

## Geometry and launch races

The five-window test now consumes a layout from the shared hosting core.
Pass the actual page, the available area, the base width and the number
of guest slots, including any temporary replacement until its verified
removal. Compute both divider positions and the reservation from those
inputs every time. A background fit cannot accumulate the last trailing
inset. Reuse the plan for a whole group after a drag. Keep the independent
window frame and input checks in the lab. Tests include a right sidebar,
a top strip, a display with a negative origin and a change of guest count.
Only the 48-point base on the test display has been tried on screen.

On the signed path in the 19:10 run, Music, Games, Dictionary and Weather
each held the full page for three seconds. Four extra full-screen Spaces
remained while they were open. On quit, three processes were still running.
Recheck the original launch, desktop, server window, Accessibility document
and absence of a prompt during simultaneous full-screen exits. A known
second document, conflicting owner, reused PID or prompt ends the attempt.
When the window inventory lags, allow a bounded transition. Never repeat
the exit request. The suite also uses normal quit for its own launches
during cleanup, and checks the original Spaces again after the run.

The 19:21 and 19:28 runs stopped at Games. A focus request accepted on
another Space can be superseded when the desktop arrives with Finder
in front. Finder still had focus at the half-second deadline. Select the
verified launch desktop under the cover before requesting focus. Recheck
the origin, target and launch on the AX queue. Stop on new keyboard or
mouse-button input. Do not loop over activations or extend the deadline.

With desktop selection first, the 19:37 signed run passed launch and
three-second page checks for all four apps again. Music, Games and
Dictionary quit normally. Weather could not be verified on return and
was left running until the test cleanup. All four original processes
were absent afterward and both display snapshots matched the baseline.
This run still had four extra Spaces, so it stopped before timed switches
and drags. The next build retries an unavailable prompt or window read
only inside the same bounded exit check and reports the specific reason
for a refusal.

A four-pane idle step measured 77.73 µs under load against the unchanged
50 µs limit. Choose the last eligible window per app directly during the
scan, keeping the last key window when eligible. Skip sorting only after
eligibility has been reevaluated and the foreground, pending releases,
touched apps and activation notifications all allow it. Cover a repeated
PID, changes to the eligible windows, intervening activations and quit.

The group test now checks the target for prompts before publishing a
selection and again before confirming it. Recheck the launch and group
after the AX reads. A refusal cancels only the pending ticket. Restore
the controls only for the previous admission, layout and page sequence,
after checking focus, bounds, prompts and input ownership. Never switch
Spaces or activate another app on refusal. Failure still stops the lab.
The signed host still needs to reconcile a late change in actual focus.

## Timed group checks

Two five-fixture runs on the isolated display completed 90 selections
and eight drags. All 423 issued fits arrived from 600 page events. Both
display snapshots matched after exit. The 886 removal observations
reported no misses, focus changes, frame changes or Space changes. Three
switches exceeded 99 ms and all eight drags missed the 25 ms p95 goal.

On the second run the page reply took 33.67 ms median and 62.27 ms p95.
The directed key took 53.37 ms median and 79.44 ms p95. The longest took
225.17 ms, including 122.78 ms after focus confirmation. The longest
fit took 86.10 ms, with 61.91 ms before the write. That includes the
lab's checks and any wait on the previous fit. Load averages were over
150. Retain the deadlines. Remove the duplicate grip check immediately
after a verified cover and reuse the vertical coordinate within one scan.

The server names the fixture after the built executable. Capture the
app name, tile UUID and original window ID while ownership is verified.
Check that evidence again during empty-slot recovery. Never infer
ownership from the name of the executable alone.

The installed session reopened between signed checks. Leave it alone.
The bounded retry for Weather still needs a signed real-app run. Earlier
recovery incidents, performance under load, supported OS builds, signed
admission, live return and migration remain release blockers.

The 20:42 run used the recorded owner checks and the updated grip scan.
All ten off-screen selections and the two refusal cases passed. On the
temporary display 45 switches completed, all 228 writes arrived and 455
removal observations found no changes to focus, frame, Space or input
targets. Both display snapshots matched. Directed keys took 49.64 ms
median and 72.80 ms p95. The first selection took 176.31 ms. Each drag
missed the deadline with p95 between 47.61 and 85.91 ms. The lab exited
24. No signed group is enabled or installed.

The native unit run passed 3,367 of 3,368 checks. Its observer poll
measured 3,015 µs against 2,000 µs under load. An isolated repeat also
failed, taking 6.77 s elapsed and 0.64 s of CPU for three observer suites.
With less contention the same executable passed all 84 checks across
three runs at 304.5–342.2 µs per poll. The native end-to-end run passed
464 checks. A repeat of the original unit binary passed all 3,368 checks
with 794.1 µs per poll. The live group timing failures are independent.

The extension test for disconnected notes let the reconnect timer fire
during its five-millisecond sleep. Queue both notes in the same turn,
vary only their simulated timestamps and check both timestamps exactly.
Keep the real reconnect event. The reruns passed 1,287 unit tests and 20
end-to-end tests after the release build finished blocking the connector.
