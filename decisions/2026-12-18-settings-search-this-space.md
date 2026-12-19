# The command bar never offers another space's Settings tab (`feat/arcadia-library`, 2026-12-18)

## What was asked

Tirth: searching "settings" while Settings is open in another space offered that tab, so choosing it always took you to that space. Offer the current space's Settings instead.

## Decision

- The command bar's rows (`extension/shared/search.ts` `paletteItems`) leave out a Settings tab in another space, whether open or kept. That means Margin.app's `margin://settings` and, over a browser, the new tab page's `#settings`.
- The Settings command stays, first for "settings". It already opens this space's Settings tab (the core's `openMarginPage`: the space's last one, else a new one).
- A Settings tab in this space is still offered as a tab.

## Tests

- `tests/search.test.ts`: Settings open in Work, or kept there, is never a row while Personal is shown; the command comes first; Personal's own Settings tab is offered.
