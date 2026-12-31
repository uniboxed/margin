# Contributing to Margin

Thanks for helping. This page covers setting up, testing and sending a change. How Margin is put together is in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md); why things are the way they are is in [DECISIONS.md](DECISIONS.md) and, since 2026-12-04, one file each in [decisions/](decisions/).

## Setting up

- **macOS** with Xcode (for Margin.app and Safari), **Node 26**, and **Rust** (stable, from [rustup](https://rustup.rs)).
  On Linux or Windows you can work on the extension (Chromium) and the Rust code.
- `npm ci` once. `npm run build` builds the extensions into `dist/` (`webkit/` for Safari, `chromium/` for Chrome, Edge
  and Brave, `gecko/` for Firefox) and the host page into `dist/app/`; `npm run safari` builds and installs Margin.app.

## Where things go

- Code every browser shares: `extension/`. What one browser does differently: `extension/engines/<engine>/`, and
  shared code asks what the browser can do (`extension/shared/capabilities.ts`), never which browser it is.
- Margin's app: `app/shared/` for every OS, `app/engines/` per browser, `app/platforms/<os>/` per OS.
- A module's tests go next to it, in its folder's `tests/`; whole-system tests are in `tests/` and `tools/`.

## Testing

| Command | What it runs | When |
|---|---|---|
| `npm run test:quick` | light: the build, type checks and the unit tests your change reaches (about a minute); the heavy parts it reaches are left to CI (`--full` runs them here) | before each commit |
| `npm test` | type check and unit tests | any time |
| `npm run test:rust` | Rust: format, clippy, tests, the Windows targets | Rust changes |
| `npm run gate` | everything: unit, Rust, theme, security, the app's checks, end-to-end, the WebKit host | to check a big change yourself; CI runs what a change reaches |

The browser tests run headless and the Mac app's tests run off screen: nothing should appear on your screen. CI runs
the same checks on every pull request, each only where the change reaches (a theme's folder runs that theme's
browser tests, the UI runtime the theme-agnostic ones in Arcadia: `MARGIN_TEST_THEMES=reference npm run test:theme`
does the same locally), and everything, every theme, every night.

## Commits and pull requests

- **Conventional Commits**, subject line only: `type(scope): what changed`, lower case, for example
  `fix(sleep): a tab playing audio stays awake`. Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`,
  `ci`, `chore`. Release notes are made from `feat`, `fix` and `perf` subjects, so write those for a reader.
- **Branches** are named `type/short-description`, from `main`.
- Keep a pull request to one change, with its tests. Say what you checked, and what you couldn't (another browser or
  OS, for example).
- Behaviour that a test can't reach, or that only a real browser shows, goes in [TESTING.md](TESTING.md) as a check
  to do by hand.

## Privacy rules for code

Keep addresses, titles, page contents, prompts, answers and credentials out of diagnostic logs and fixtures.
[Privacy](PRIVACY.md) describes what stays on this computer, what can leave and when. Update it with any change
to those boundaries. Ask excludes private windows. Get agreement for each online provider before sending a question.
Use the provider’s own sign-in. Leave credentials alone. Keep automatic Brief updates on the Mac.

## Checking an answer in Ask

Run `npm run build` before the core tests to include the actual help file. The build reads Settings, the command
list, shortcuts and theme controls. Add alternative words to Settings search. For an explanation in
`scripts/facts-help.ts`, name the action or setting that makes it true. For a gap, describe what would close it.
Add a question and an expected fact or step to `tests/fixtures/wishes.json`. Unit tests play scripted replies
against an invented library, with no AI account.

For a manual trial, replace `<id>` with a connected plan’s id from the provider table. Run
`npm run ai:try -- <id> --only questions --count 5` to see the number of questions without sending any.
Add `--run` in a terminal to spend that many questions on your plan. A question can take several replies.
Use `--only themes` or `--only other` for changes, and `--first 6` to start at the sixth item. Without a
selection the trial covers the entire set. It uses a different app name and a fresh invented library.
Score each response for meaning and check what changed. Record a confident mistake separately. Run this only
by hand with your own plan. Never run a live trial in CI.

## License of contributions

Margin is licensed under the [GPL, version 3 or later](LICENSE). By sending a contribution you agree that it's your
own work (or that you may share it) and that it's licensed the same way.

## Working with AI coding agents

`AGENTS.md` and `CLAUDE.md` hold the project's rules for coding agents; the same rules apply to human contributors.
