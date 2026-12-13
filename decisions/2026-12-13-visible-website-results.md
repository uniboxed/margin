# Keep website destinations visible when search suggestions arrive (`feat/arcadia-library`, 2026-12-13)

Extends [the offline index](2026-12-11-offline-website-index.md) and
[the Website row](2026-12-11-palette-websites-and-hover.md). A typed search and four engine
completions occupied all five visible rows. Even with no personal matches, `github.com` and
`jupyter.org` landed in row six. A full result limit could omit them entirely.

Keep the top hit and typed action. For a recognized site, make room for the homepage by the
fourth row after the strongest personal matches. Engine terms follow, preserving their order
and omitting searches that repeat that homepage. Reuse an existing navigation or history
action for the same page. When history returns that exact page late, keep the already offered
Website choice stable. A typed URL, site search and Actions keep their own handling.

Familiar prefixes of four or more letters can complete to a small set of names, including
the destinations already offered with Tab. A later directory response for `yout` used to
change the suggested destination from YouTube to another domain. Keep the familiar hint,
while an explicit `yout.com` remains an ordinary address. Broad prefix matching would wrongly
complete Audi to Audible. Keep the large index exact-only. No extra request, disk read,
native bridge message, background job or per-window index.

Both native directory tests passed. In a separate local run, each of 122,095 entries produced
a visible destination with four engine terms and a five-row limit on an empty library.
Curated names or hints took priority for 241 of them. A sweep of 1,375 combinations of tabs,
apps, pins, archives and history kept the homepage position and default through the engine
update. Median time per ranking in Node was 19.8 µs before and after in seven alternating
batches of 2,800 mixed queries on this Mac. This excludes rendering, memory and native messaging.
Short windows and custom themes may display fewer rows. The installed profile still needs
a visual check.
