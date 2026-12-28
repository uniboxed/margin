# The preview card closes in its page's own colour (`fix/page-split`, 2026-12-28)

A card over a dark site turned into a light sheet for the 0.15 s it takes to close (2026-12-27-the-preview-card-without-a-bar.md left it open).

- The card's page said its colour already; the copy dropped it. It now says it to the app at once (`peekColor { url, color }`), which passes it
  to the window the card is in, and the card's root has it as `--m-peek-color` while the card is at that site.
- The copy still answers that it wasn't taken: a card made a tab says it again, for its own quiet loader.
- A page that says no colour (a picture for a ground) closes in the theme's, as before.

Tests: tests/hosted-tabs.test.ts, routing_tests.rs, tests/theme/peek-card.test.ts.
