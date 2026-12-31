# The repository says what Margin does, and nobody's name (`chore/public-ready`, 2026-12-31)

Margin's code, notes and history of decisions are read by people who don't know the project. So before 0.2.0
every tracked file was read once, and what was only for the people who made it is out.

- **People:** no name, account, email, home folder or machine of anybody's. Where a person is needed it's "the
  maintainer". A date alone says when something was decided. Conversations aren't quoted: the decision is written down.
- **Other browsers:** named where Margin works with them or brings a person's things over from them. Not as the model for
  something: a text or a comment says what Margin does, its sizes and its times, not where else it's seen.
- **Test data is invented:** people, profile ids, tabs and sites.
- **`DECISIONS.md` and older files here were edited for this, once.** Their decisions, dates, numbers and reasons are as
  they were; names, quotes and a few headings are not. `tests/decisions.test.ts` has the new hash. From here on the rule
  holds again: a later change is a new file.
- **Renamed:** the notes on the command bar and the sidebar are [docs/COMMAND-BAR.md](../docs/COMMAND-BAR.md) and
  [docs/SIDEBAR.md](../docs/SIDEBAR.md); three decision files and two test files have names that say what's in them. The
  note on motion is gone: the numbers in use are in the code beside what they move.
- **No `.mailmap` and no `CODEOWNERS`:** no rule of `main` asked for a code owner's review.
- **Left as they are:** whatever is saved or sent. Setting keys, message names, theme ids, a few theme CSS values and
  template keys still have the word they were first given: a library or somebody's theme has it in it. New ones are named
  for what they do.
- **The themes keep their names.** They're Margin's own drawings in the style of the things they're named after; the
  README, the theme guide and the theme store say so, that the names belong to their owners and that Margin isn't
  connected with them.
- **Boosts and Easels keep their names too:** ordinary words for what they are.
- **Copyright: "The Margin authors"**, in the README and in Margin.app's About window (`scripts/make-xcode.sh`).
- **The empty Library's texts** are Margin's own words now.
- **Not touched, for good:** the history of the repository, its tags and its branches. Rewriting it would break every
  copy people have.
