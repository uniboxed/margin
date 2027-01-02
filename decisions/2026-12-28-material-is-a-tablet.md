# Material is Android on a tablet: a bar, a rail, a list (`feat/theme-material`, 2026-12-28)

The theme `material` was Arcadia in tonal colors, with pills for rows. It now owns all its parts (`themes/material/parts/`): one bar across the
window with the search bar and the window's round buttons in it, a navigation rail (New Tab as its big button, the spaces with their names, +,
the Library) beside the list, rows as groups of soft cards, Settings as Android's on a tablet. What each is modelled on is in
`themes/material/DESIGN.md`.

Every shade still comes from the space's color, each role at a lightness of its own, so words are readable in any space, yellow or black too.

The rail takes room the list had, so the sidebar can't be narrower than 240 here and starts at 336 (`theme.json` `layout`). Someone with a
narrower sidebar gets 240 in this theme; their width in the others stays.

Its icons stay Material Symbols (Apache licence, `icons/SOURCES.txt`): they're the look's own and may be used. Three that were drawn twice alike
(Quick Tab and Zap, Copy and Duplicate, Move and Forward) are drawn for Margin.
