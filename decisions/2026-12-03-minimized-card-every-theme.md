# The minimized card seen in every theme: no launcher over it, Show it here under its words (`fix/minimized-card-launcher`, 2026-12-03)

- **Found on the PC** (the Windows e2e's new check, each built-in theme in Margin's real window): the minimized card's
  words weren't drawn in any theme. The card comes with nothing hosted, and Margin's window drew its launcher whenever
  nothing was (host-app.ts `launcher`), so the theme's opaque launcher covered the card; only Margin's own Show it here,
  above everything, was seen. The theme tests never saw it: their harness sets `launcher` itself.
- **The launcher:** never drawn while the page state is a card's (`minimized`, `elsewhere`), hosted or not
  (tests/ui-host-app.test.ts checks it from a push and from the hello).
- **Show it here's place:** its middle 100 px below the page's centre (`m-page-restore`'s `padding-top` 200 px, was
  96): at 48 px it sat on Arcadia's words (2 px apart) and Material's (10 px), whose words sit below their mark. Now
  16 px (Material) to 131 px (Neubrutalism) under the words. A theme whose words sit lower moves it (themes/README.md).
- **Kept from coming back:** the theme tests (page-card.ts) check each theme's words are seen with nothing over them
  and Show it here at least 8 px under them; the Windows e2e checks the same in Margin's own window for each built-in
  theme and keeps a picture of each (`--keep`).
