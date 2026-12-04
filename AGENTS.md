# AGENTS.md

- `SPEC.md` is the source of truth. Follow it, including its Working rules (Conventional Commits, subject line only, no attribution of any kind).
- Record a decision as its own new file in `decisions/` (`YYYY-MM-DD-short-name.md`, `decisions/README.md`); never add to `DECISIONS.md`, which is closed so pull requests don't clash.
- Before starting, check progress: read `DECISIONS.md` and `decisions/` (each decision since 2026-12-04 is its own file there, open follow-ups in `decisions/follow-ups.md`) and run `git log --oneline`. Commits are scoped per milestone (e.g. `feat(m3): ...`).
- Shared code lives in `extension/`, what differs per browser in `extension/engines/<engine>/`, Margin.app in `app/` (`shared/`, `platforms/` with `macos/` and `windows/`, and `engines/<engine>/` for its per-browser side). `npm run build` generates `dist/` (`webkit/`, `chromium/`, `app/`); it's not committed.
- Continue from the next unfinished milestone. Run `npm test` (unit) and `npm run test:e2e` (Playwright, headless Chromium) before each commit, then push.
- Playwright: use the preinstalled Chromium (`/opt/pw-browsers`) if present; do not run `playwright install`. If no Chromium is available, keep unit tests, skip E2E, and record it as a decision file in `decisions/`.
- Never put `Codex/` (or any assistant/tool name) in a branch name, commit, or PR. Name branches `type/short-description`.
