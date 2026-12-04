# Decisions, one file each

Every decision since 2026-12-04 is its own file here; `DECISIONS.md` holds the ones before, unchanged. One file
each means two pull requests never edit the same lines, so recording a decision never makes another pull request
conflict.

- **Name:** `YYYY-MM-DD-short-name.md`, the day it was decided and a few words of what (`2026-12-04-one-wait-rule.md`).
  A name already taken gets a word more, never a number.
- **First line:** `# <the decision, as a sentence or a title> (`<branch>`, YYYY-MM-DD)`, then the record as in
  `DECISIONS.md`: what was decided, why, what was tried and what's left.
- **A later change** to a decision is a new file that names the earlier one (`supersedes 2026-12-04-one-wait-rule.md`),
  so each file stays as it was decided. A fix of a slip in the same pull request is fine.
- **Open follow-ups:** [follow-ups.md](follow-ups.md), the one list edited in place: add an item, remove it once done.
- **Reading them:** newest last by name (`ls decisions`), with `DECISIONS.md` before them. Reference one as
  `decisions/<name>.md`; an older one stays `DECISIONS.md "<section>"`.

`tests/decisions.test.ts` checks the names and first lines here, and that `DECISIONS.md` is unchanged.
