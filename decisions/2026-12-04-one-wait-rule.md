# One waiting rule for the tests (`test/one-wait-rule`, 2026-12-04)

- **The rule** (tests/support/wait.ts, TESTING.md "Waiting"): a test waits on a condition (`until`, `untilOr`,
  `eventually`) or an event, never for a fixed time and then acts. Real time passes only through `elapse(ms, why)` (a
  timer under test, a fake's own latency, a deliberate "nothing happens within N ms"), never scaled; every timeout of
  a wait for what does come is scaled by `MARGIN_E2E_SLOW` (`SLOW`, `scaled(ms)`), read in that one place.
- **Why:** each file had its own copy: 24 one-line sleeps (`sleep`, `wait`, `later`, `sleepMs`, `tick`, `flush`,
  `settle`), 4 `until`s (two giving false, two throwing, none scaled), 6 `eventually`s (one scaled), 4 reads of
  `MARGIN_E2E_SLOW`, 14 hand-made poll loops (the `store.isSynced()` loop in 7 files), 8 copies of a two-frame wait in
  the theme tests, and 116 literal Playwright timeouts in tests/theme that a slow runner never got more of.
- **What changed, each call site's meaning kept:** the sleeps became `elapse(ms, why)` (117 calls) or `tick()` (a zero
  wait); 36 of the `elapse`s whose purpose wasn't clear from the test say `'unexamined: was a fixed wait'`, the next ones
  to turn into conditions. The `until` copies that gave false (link, link-relink: `assert.ok(await until(…))`) use
  `untilOr` with their old 2000 ms default passed; the throwing ones `until`; the `eventually` copies `eventually` with
  their old default (2000 ms in split-drop and favorites-drop); the poll loops that went on silently `untilOr` with
  their old cap (iterations × interval), the unbounded one in cut-off `until`. The theme tests' `{ timeout: N }` are
  `{ timeout: scaled(N) }`. With `MARGIN_E2E_SLOW` unset (a real Mac, CI's unit job) every wait is as long as before;
  only the GitHub-hosted browser jobs (3) wait longer for what does come. The frame waits are tests/support/frames.ts
  `frames(page)`; the copies that read something back (pixel, liquid-glass, neubrutalism: the layouts; page-card.ts,
  through its own `ev`) stay as they were.
- **Kept:** `tests/wait-rule.test.ts` fails on a test file's own sleep, until or eventually, an awaited bare timer, or
  its own read of `MARGIN_E2E_SLOW` (a page's code and the page-side theme harness are left out: Node's modules don't
  load there); and Playwright's `waitForTimeout(` counts per file are held at `tests/wait-rule-baseline.json` (128 in 24
  files): more fails, fewer fails until the baseline is lowered, so it only goes down. `tests/support/` reaches the
  e2e plan in CI (scripts/ci-plan.mts) and its tests run with the unit tests (npm test, the quick tier).
- **Next:** the `waitForTimeout` batch (each one a condition, or `elapse` with its reason), then the 36 unexamined
  `elapse`s. Windows' e2e (app/platforms/windows/e2e/run.mts) keeps its own scaled `until`: its own session's.
