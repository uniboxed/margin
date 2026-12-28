# The theme store shows pictures (`feat/theme-store`, 2026-12-27)

docs/THEME-STORE.md had no pictures for now: the server can't draw them on its free plan, and one an uploader sends could
show anything. The user asked for a store with pictures. For the built-in themes neither problem is there.

- **Each picture is the theme itself**: `scripts/theme-pictures.ts` draws its real package in the runtime, in Safari's
  engine, over one invented library (`app/shared/ui/theme-store/sample.ts`): sites at `.example` addresses with icons drawn
  for it. Nothing of anyone's own, no company's mark, no emoji (Apple's art).
- **Six of each, light and dark**: the card, the whole window, the sidebar and the command bar up close, a split, Settings.
  216 pictures, WebP. AVIF was about a fifth smaller and slower to open.
- **Kept in the repository**: a build has no browser to draw them with. They're 5.1 MB together and go to Margin.app only,
  in a folder of their own the app reads from as each is shown; Windows' app keeps the page's other files in memory, never
  these. Limits a theme's pictures must stay under are in `tests/theme-pictures.test.ts`.
- **Never older than the theme**: a hash of what each was drawn from is written beside them, and the test fails when the
  theme has changed since. A change to the runtime's own drawing isn't in the hash; drawing them all again takes ten seconds.
- **Words**: a theme says its own in `theme.json`: a new `tagline` (one line, 60 characters) and its `description`. An
  older Margin ignores the tagline. The groups (Design systems, Retro, Made for a job, Margin's own) are Margin's table,
  not a theme's to claim.
