# Decisions, one file each (`docs/decisions-one-file-each`, 2026-12-04)

- **Why:** every pull request appended its section to the end of `DECISIONS.md`, so with several open at once each merge
  to main made every other one conflict on that file. Each had to merge main again, push, run CI again (about 10 min)
  and turn auto-merge back on, which GitHub drops on a conflict. On 2026-12-03/04 that happened after nearly every merge,
  with four to six pull requests open (Tirth's go to change it, 2026-12-04).
- **Now:** a decision is its own file in `decisions/`, `YYYY-MM-DD-short-name.md`, its first line the decision with its
  branch and date (`decisions/README.md`). Two pull requests add two files, so they never touch the same lines.
  `DECISIONS.md` is closed as it was: nothing added, nothing removed, so every `DECISIONS.md "<section>"` reference in
  code and docs stays valid. Its open follow-ups list moved to `decisions/follow-ups.md`, the one file edited in place.
- **Kept by** `tests/decisions.test.ts`: `DECISIONS.md`'s content (line endings aside) is the closed one, and every file
  in `decisions/` is named and headed the one way. A change to `DECISIONS.md` or `decisions/` reaches the unit tests
  (scripts/ci-plan.mts), so the check runs on such a pull request; neither reaches the Mac (scripts/merge-gate.mts).
- **Instructions changed:** CLAUDE.md, AGENTS.md, SPEC.md and CONTRIBUTING.md now say to read `DECISIONS.md` and
  `decisions/` and to record a decision as a new file there.
