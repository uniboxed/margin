# A theme from outside is saved as a file, and says what its theme.json does (`feat/theme-store`, 2026-12-27)

- **Save a Copy…** on a theme's page writes the theme as Margin keeps it, as a `.margintheme` file where the person says
  (the save panel, its name offered). The packer is the one Share uses (margin-core `theme_zip`), so a file saved is byte
  for byte the file shared, and Import reads it back. It needs no author and no open store.
- Offered for a theme that was imported, is followed in a folder or came from the store. **Not for Margin's own**: a
  copy would need an id of its own (Import refuses a built-in's), and the licenses of the fonts and icons it carries,
  which the packages in the app leave out. Somebody who wants to start from one has the repository and
  `app/shared/ui/themes/README.md`.
- **The index of a person's themes keeps what each says of itself** (tagline, description, license, the sides its sidebar
  can be on), so its page has them without its whole file being read. Themes stored before are filled in once, from
  their own files, when Margin starts.
- **What isn't known isn't shown.** An author who named no license: "Not said". A theme whose light and dark, icons or
  letters Margin can't tell: no such line. Never a guess.
- **Use Theme is always answered.** The app sent a kept theme's package only when the space's theme changed, so an
  update, or a theme removed and added again, waited ten seconds and said the space didn't switch. Now the window that
  asked is always sent it, and every other window that draws it when it changed.
