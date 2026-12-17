# Fit parked full-screen documents on selection (`feat/arcadia-library`, 2026-12-16)

Extend [the signed trial](2026-12-16-signed-single-space.md). Keep its
build check, opt-in and five-document limit. Use one point for the base
window's minimum, maximum and layout calculation. The negative gap cancels
the base. A zero width is outside the core's valid layout range.

A sidebar drag changes only the visible document. The Space's reservation
can already be correct while an individual window still has its old frame.
For a stale selection, verify the group and both launches, put the incoming
document next to the base and move the divider once. Check both frames,
prompts and ownership again before requesting focus. A refused reorder,
timeout or superseded selection must leave the current tab selected.
A simultaneous change to the page layout still uses normal placement.
There is no extra idle work, window cache or background resize queue.

## Measurements on arm64 26C62

An isolated 1× display hosted 30 disposable documents in an extended
version of the lab. With the same one-point base, fitting all 29 parked
documents took 390–507 ms at release and the three following switches
took 205–243 ms to acknowledge a directed key. Deferring the fit took
21–27 ms to verify release and 38–76 ms to acknowledge the switches.
Revisiting the stale first document took 72 ms. All 30 frames agreed
before removal. The first key took 112 ms, the only one above 99 ms in
150 selections. Four drag p95s ranged from 45 to 72 ms. No sampled hit
missed. Both starting Spaces remained selected. After removal the active
display needed restoring, which was verified separately.

The repeatable five-document `tools/hosting-lab/run.sh --group-drag`
case measured 25–57 ms after release. The first key took 184 ms including
111 ms in the directed-key check. One drag measured 27.48 ms at p95.
Keep the 25 ms drag and 99 ms input limits. Both experiments missed
timing checks. These are window and input measurements in fixtures.
They do not establish physical paint latency, resource consumption or
a safe increase to the real app limit. The earlier admission and recovery
checks still apply.

The signed arm64 review build passed signature verification. The
off-screen Mac suites passed 3,403 unit checks and 464 end-to-end checks,
including a newly opened sheet during a pending fit and a simultaneous
toolbar size change. Project unit tests passed 1,287 cases and Chromium
passed 20. Keep the running session intact while the live timing checks
remain red.
