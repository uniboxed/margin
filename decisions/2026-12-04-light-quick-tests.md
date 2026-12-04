# The quick tests light, CI the check for the heavy parts (`chore/light-quick-tests`, 2026-12-04)

- **Why:** since 2026-12-03 CI's Mac jobs run on Tirth's own Mac (three runner copies). `npm run test:quick` before each
  commit ran the heavy parts a change reached (the theme tests, about 10 min in both engines; the Swift unit checks,
  2-3 min; the Rust checks; changed e2e files), and CI then ran the same tests on the same Mac: twice the work, with the
  Mac busy (Tirth asked why tests were running locally).
- **Now:** `npm run test:quick` is light by default: the build, the type checks and the unit tests the change reaches
  (about a minute). The heavy parts it reaches are listed as "left to CI". `--full` runs them here as before;
  `--theme`, `--swift`, `--rust` and `--e2e` add one, to reproduce a CI failure (heavy runs under `nice -n 15`), or for
  what CI can't run. CLAUDE.md, TESTING.md, CONTRIBUTING.md and the pull request template say so.
- **Safety unchanged:** nothing reaches main unless CI's `CI result` passes in the merge queue; a broken push shows up
  in CI (about 10 min) instead of locally. The Windows session's PC runs its own tests on its own machine, so the rule
  is about this Mac's load; on the PC the light default is the same command.
