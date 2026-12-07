# The tests' list of what Margin's window pushed keeps a large push as its head only (`perf/pushed-heads`, 2026-12-06)

The memory pass (Margin's own process on Tirth's Mac, 2026-12-06): `heap <Margin's pid>` found 27 whole copies of the
`state` push (seq 686–712, 168 kB each, 4.9 MB) and Arcadia's theme push (298 kB). They were held by
`MarginWindowController.pushed`, the last 50 pushes kept for the Swift tests. At 50 states that's 8.4 MB on this library,
and more as a library grows. The tests only ever read small pushes from it (toasts, peeks, notes, `command`, `settings`).

- **`pushedNote`:** a push of 4,096 bytes or less is kept whole, as before. A bigger one keeps its first 200 characters
  (its `type` is in them) and its size. What reaches the page is unchanged.
- **Tests:** `tests.swift` `pushedNotes` (a toast kept whole, a 168 kB state as its head with its type and size, one at
  the limit whole). The tests that read `pushed` look only for small messages, so they read the same.
- **Before (measured):** `heap` on the installed Margin: 27 `Swift.StringStorage` of 180,224 bytes, each a whole state,
  4.9 MB live. `footprint`: Margin 107 MB at rest, 46 MB of it Malloc Small.
- **After (measured):** the installed build was main 561d7027 with this change and `perf/page-collects`, measured 66 min after
  launch.
  - `heap`: 8 strings of 100 kB or more (2.2 MB), down from 37 (6.7 MB). Of them, 4 are state-sized (168 kB), down from 27
    or more; those are the current state's own copies, and `pushed` holds no whole state by construction.
  - `footprint`: Margin 87 MB (Malloc Small 26 MB), down from 112 MB (51 MB).
  - Not all of that footprint drop is this change: the build before was an earlier main (#148 to #150 came between), and
    Margin was idle in the hour after. The saving that is this change's is the states `pushed` no longer keeps: 4.5 MB as
    measured, up to 8.4 MB (50 states) with this library in use.
