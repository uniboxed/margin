# CLAUDE.md

- `SPEC.md` is the source of truth. Follow it, including its Working rules (Conventional Commits, subject line only, no attribution of any kind).
- Before starting, check progress: read `DECISIONS.md` and run `git log --oneline`. Commits are scoped per milestone (e.g. `feat(m3): ...`).
- Shared code lives in `extension/`, what differs per browser in `extension/engines/<engine>/` (manifest, capabilities, own modules), Margin.app in `app/` (`shared/`, `platforms/` with `macos/` and `windows/`, and `engines/<engine>/` for its per-browser side), the Rust workspace in the root `Cargo.toml`. `npm run build` generates `dist/` (`webkit/`, `chromium/`, `app/`, one build per engine); it's not committed (ignored since 2026-11-06), and the test scripts and `npm run safari` build it first.
- Continue from the next unfinished milestone. While working, run `npm run test:quick` before each commit: it runs only the tests the change reaches (usually under a minute).
- Before merging to `main`, `node scripts/merge-gate.mts <base>...<branch>` says which check the branch needs:
  - `ci` (every file Windows-only or documentation): open a pull request and merge it through the pull request once every one of its CI checks is green (Linux unit, Rust on Linux and Windows; the Mac app's jobs don't run for Windows' own shell, which can't reach them). No local gate.
  - `local` (anything that can reach the Mac: the shared core, the extension, the Mac app, the UI, the build, tests, workflows): the full gate, `npm run gate` (unit, theme, security, app, e2e, WebKit host), on a Mac. Branches ready at the same time are merged into one candidate and gated once. While a gate runs, other work goes on with heavy commands under `nice -n 15`; a failure in the known flaky group is rerun alone before it's called a flake.
- Playwright: use the preinstalled Chromium (`/opt/pw-browsers`) if present; do not run `playwright install`. If no Chromium is available, keep unit tests, skip E2E, and record it in `DECISIONS.md`.
- Never put `claude/` (or any assistant/tool name) in a branch name, commit, or PR. Name branches `type/short-description`.
