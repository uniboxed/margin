# AI says it's in beta, where people meet it (`feat/arcadia-library`, 2026-12-31)

Ask and the AIs behind it are the newest part of Margin and can get things wrong, so 0.2.0 says so before somebody relies on them.

- **A small "Beta" badge** stands beside AI in Settings (in the list and over the page), beside Ask's name in its panel, and
  beside Ask on the first start's last page.
- **Settings › AI says why in one sentence**: "This part is new and can get things wrong."
- **Every theme draws the badge its own way** (`.beta` in its `parts/settings.css`): a pill, a ruled box, a cell of the screen.
  A theme knows which page is new from `isBeta` (`app/shared/ui/settings/table.ts` `beta`), so ending the beta, or starting
  another, is one word there. Ask's panel and the first start take it from the theme's corners and colours.
- Not chosen: "AI (Beta)" in plain words, which reads as the page's name, and the badge without the sentence, which doesn't
  say what it means for the person.
