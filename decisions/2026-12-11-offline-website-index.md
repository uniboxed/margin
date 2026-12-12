# Look up popular homepages in a read-only native index (`perf/theme-input`, 2026-12-11)

Extends [the first Website row](2026-12-11-palette-websites-and-hover.md). Keep the hand-picked names and
aliases first, including Google products and sites whose name differs from their address. A prefix of at least
four letters can offer a built-in site search destination such as GitHub for `gith`. The larger directory matches
only an exact name. Personal matches stay first. An existing homepage still wins and Return keeps its default.

## Source and tradeoffs

The first sample of the Majestic Million included groups of nearly identical gambling domains. Link counts
alone were a poor proxy for destinations people visit. Keep root names present in both that list and the global
Chrome UX Report top million, with an observed HTTPS origin at the root or www. Use the highest CrUX popularity
band first and Majestic rank to break ties. The [notice](../app/shared/core/websites/NOTICE.txt) ships with the
app and identifies the source snapshots, licenses, transformations and maintenance command. No refresh runs
on a user's machine or during a normal build.

The snapshot has 122,095 names. One global choice per name can miss a regional site. The directory includes
64 common suffixes, omits internationalized labels and filters some unwanted names. The lists cannot guarantee
quality, current ownership or availability. Show the actual hostname and require an explicit choice. Never visit
a site or fetch an icon to check it as someone types.

## Cost and checks

A flat list of these hostnames takes about 2.14 MB before parsing. The binary uses 1,093,640 bytes per native
architecture. The first two characters pick one of 1,369 buckets by byte offset. A binary search compares the
remaining bytes in place. One byte ends each record and encodes its suffix and www flag. The executable maps
the bytes read-only. There is no startup pass, per-window copy, idle timer or cache. The OS can keep touched
pages resident. A miss uses a stack buffer and a hit allocates the returned hostname.

The existing `search.suggest` reply carries at most one hostname to the window, even with online suggestions
and history off. The host checks it against the typed name. Engine pushes supply search terms only. Query and
scope checks still apply when drawing and dispatching. This adds no request to the engine or native bridge.
The website can cause a results update when it arrives. The check measures lookup work separately from that draw.

The native test looks up every entry. An independent pass through the page's matching and deduplication rules
caught 12 unusable labels (www and digits with hyphens). Removed those at generation and verified every remaining
name. The Mac off-screen test types `jupyter` through the web view and checks the rendered host. See TESTING.md
for the installed-app check.

On this Mac, a standalone optimized build of the lookup ran one million calls per case, cycling twelve known
names and twelve misses with the result passed through `black_box`. Hits averaged 308 ns, misses 232 ns.
The first lookup in each process took 5.9 and 22.7 microseconds respectively. Peak RSS from `/usr/bin/time -l`
was 1,916,928 bytes for rejected inputs, 2,146,304 for hits and 2,162,688 for misses. The largest difference was
240 KiB for this small working set. This is not a ceiling or a measurement of the whole app.
