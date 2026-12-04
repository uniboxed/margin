# Motion checks apart from behaviour checks (`test/motion-apart`, 2026-12-04)

- **The rule** (TESTING.md "Motion and behaviour", tests/support/motion.ts): a slow frame (a loaded machine) never
  fails a behaviour test. What judges motion or timing (frame pacing, a slide's duration or frame count, a frame caught
  mid-slide or part of the way, per-frame keeping-up, a wall-clock budget, a real-clock timer's upper bound) is a
  motion check of its own (`motion(t, name, fn)`: the subtest `motion: <name>`; Swift `motion(label, ok, detail)`);
  the behaviour test keeps the outcomes (end state, classes, what's shown, declared timings from styles or
  `getTiming()`, per-frame invariants a dropped frame can't break). No claim dropped: each timing claim is a motion check.
- **`MARGIN_MOTION`** (`judge` | `log`) replaces `MARGIN_FRAME_BUDGET` everywhere (ci.yml, the theme tests, e2e.swift's
  `realTimeBudgets`, the shell tests' `costBudgets`). Unset: `judge` without `CI` (a person's Mac, `npm run gate`,
  `npm run test:quick`), `log` with it. `log` runs the check and, if it fails, prints `motion (logged, not judged):
  <name>: <message>` (the test's diagnostic; the job's summary under GitHub Actions) and passes. CI: `log` on every pull
  request, push and merge queue (the self-hosted Mac judged its budgets on every run before: no longer), `judge` on the
  nightly run (`schedule`) on our own Mac; the Linux browser job always `log`. Anything else is an error. This supersedes
  "Frame pacing judged on a real Mac only" (2026-12-01) and the 2026-12-03 `costBudgets` note.
- **Behaviour reads made load-proof** (instead of catching a moment): a read in the task that sets it (a switch's
  classes and spring, a folder's row animations, the lift and its trace, the second switch a frame into the first's
  slide, the Library swipe begun in the task that starts the Spaces slide); fixed sleeps that assumed a slide or fade was
  over became condition waits (tests/support/wait.ts), and the `waitForTimeout` baseline went down by 19.
- **Moved to motion checks** (the behaviour part kept as a plain check):
  - tests/theme/intents.test.ts: a click's row lit/gone "on the next frame" (frames ≤ 2; behaviour: drawn before the
    answer, `rtWatchedFirst` no longer gives up at frame 3); the close's rows still sliding one round trip later and
    their fills read then; the next row seen over ≥ 2 frames (behaviour keeps "each frame higher"); the 50-row close's
    median work < 16 ms (not gated before) and longest frame gap < 50 ms (behaviour: each row gone); a space's switch
    lighting the core's pick within the slow host's 400 ms (was the wait's own unscaled timeout; behaviour: lit). Fixed 300 ms /
    `SLOW × 2 + 200` / 500 ms waits → `rtSliding()` / `rtSlowAnswered()` conditions.
  - tests/theme/arcadia.test.ts: the swipe held over > 5 frames; the settle over > 3 frames, its animation caught
    running, a frame on its way (behaviour: offset, linear() spring, fills `forwards` whenever read, never back); the
    settle caught (parts 1-3, each a motion check that a frame landed there; what's caught stays behaviour); the
    tooltip not yet at 300 ms, shown by 560 (behaviour: declared 0.47 s delay, shown, placed); still sliding one round
    trip after a click's switch; the colour blend part of the way, in step with the slide frame by frame, last frame
    the landed ground, the background part of the way (behaviour: 0 to 1 never back, the colour coming in, the copy's,
    two grounds, gone as it lands); the folder unfolded at rest within 300 ms and the closed row's copy gone within
    350 ms; the Library's slide over within 45 frames; into Spaces and out: frames between, > 2 frames, over within 50
    frames (traces now run till the slide is over); the box button's frames on Arc's curve per timestamp and a frame
    part of the way. Also: "one space" swipe reads and "short of half: back" waited on, not read at once / after 700 ms.
  - tests/theme/background.test.ts: the cross-fade over within its 3 s sample (behaviour: both sets at the switch and
    for its 300 ms, then the new one alone, waited on).
  - tests/theme/liquid-glass.test.ts: the peek at rest within 320 ms (watched on the page; behaviour: where it rests).
  - tests/theme/page-state.test.ts: the 260 ms sleep → `loaderFaded` (its declared ≤ 150 ms fade, then none left).
  - tests/theme/picker.test.ts: "opened once it's shown" waited on (was a 100 ms sleep); the others are "nothing
    happens within N ms" checks, kept.
  - Unit: link.test.ts (linked < 1 s; busy-wait gaps < 120 ms; no-link gaps < 150 ms and the doubling's growth; dropped
    ≤ 900 ms; the lower bounds stay behaviour: a late wait isn't counted in the doubling by design, link.ts
    `lateInTry`), link-relink.test.ts (< 1.5 s twice), handoff-copy.test.ts (< 200 ms), cut-off.test.ts (< 1 s),
    security/payloads.test.ts (each crafted SVG < 200 ms), switching.test.ts (a chain's ms < 100: a real clock),
    e2e/site.test.ts (the report's first part < 500 ms).
  - Swift: pane-click's tap decision < 20 µs, panes-active's keeper < 50 µs and engine < 100 µs (behaviour: nothing
    read or sent); e2e-glue's switch back < 120 ms (behaviour: no loader, hole kept, hosted window); e2e-hosted's theme
    drawn anyway < 600 ms and held one taken before the 300 ms fallback (< 290; behaviour: covered, ≥ 290 ms, drawn).
- **Left as they are:** lower bounds (a slow machine only lengthens them: "both for the whole fade", `slid.ms >= 240`,
  backoff gaps' minimums, the report's last part ≥ 2.2 s); "nothing happens within N ms" checks (picker, link's drops);
  e2e-glue's hover pushes ≤ elapsed × 120 + 2 (scales with what elapsed); tools/screen-tests (never in CI).
- **tests/flaky.json** keeps its entries as history: arcadia's colour blend (2026-12-02) and liquid-glass's page box
  with the peek (2026-12-02) are the kind this split takes out of the behaviour tests.
- **Checked under load** (Chromium's CPU throttled with CDP `Emulation.setCPUThrottlingRate`, arcadia + intents,
  `MARGIN_MOTION=log`, a hack not kept): at 6× every behaviour and motion check passes; at 20× (with
  `MARGIN_E2E_SLOW=3`, as CI) intents' behaviour all passes and 6 motion checks are logged (the 50-row close's work,
  a space's pick within 400 ms, the folder's unfold, the Library's frames part of the way and into Spaces); the same
  tests before this change failed 7 there. Three arcadia behaviour checks still fail at 20×, none of them motion: the
  settle caught's "two quick swipes, a third space" and the Library's "swipe back out" (trackpad gestures whose
  events, 16 ms apart in real time, arrive as a slower gesture: the input itself changes) and "↓ Clear" shown under
  the pointer within 6 s; the first and last failed the same way before.
