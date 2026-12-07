# Window-server reads off the main thread while Margin's page moves (`perf/live-follow-hitches`, 2026-12-07)

**Decision (2026-12-07).** Four changes so Margin's page keeps its frames while the Library slides and the sidebar's
edge is dragged with a hosted window following (issue #14):

1. **A poll's window-server reads are taken off the main thread** just before it (`HostSystem.prefetch`, `PollReads`
   in `HostSystem.swift`; `Shell.track`): both window lists, the managed Spaces and the hosted windows' Spaces. The
   poll's `batch` uses them if under 0.25 s old; any read they don't hold is made as before. One prefetch at a time; a
   poll asked for meanwhile runs once it's done.
2. **Safari's chrome look runs at rest pace (1.5 s) within 2 s of Margin's page moving** under a live follow, unless
   something of Safari's chrome is up (margin-core `schedule::chrome_look_due`), instead of on every 0.1 s poll. Outside
   that it stays on every poll: it's the net under an event of Safari's missed (the keys left in the address field,
   `chrome-tests.swift` G).
3. **Margin's Space is told it's live resizing only once a frame resizes a tile** (margin-core
   `live_resizes`, `HostEngine.sendLive`), not at the drag's start. A Library slide moves the page and never resizes
   it, so its Space is never told, and the end that cost a frame never comes.
4. **Margin's window controller reads a hosted window's bounds from SkyLight's model** (`modelBounds`), falling back to
   `CGWindowListCopyWindowInfo` only without it.

**Why.** `CGWindowListCopyWindowInfo` (and the Spaces reads with it) first syncs with the caller's own Core Animation
transaction (`SLSConnectionSynchronizeSLSCATransaction`), which carries WKWebView's page frames. Called on Margin's main
thread every 0.1 s for 2 s after any activity, each poll held that thread 8–26 ms, and the page missed one or two
frames each time. Clock stamps on the frame probe's long frames matched poll starts one to one; the same reads from
another process cost nothing (the sync is only with one's own connection). SkyLight's model bounds don't sync.

**Measured** (frame probe, three runs of 4 Library open/close and 3 drags each, 120 Hz): long frames (over 2.5 frames)
past each motion's first frame went from about 4 per motion to 0.1 (Library) and 0.0–0.8 (drag).

**Not fixed.** The first frame of each motion still takes about 27–40 ms. Margin's main thread and its WebContent are
idle in it (about 1 ms of style and layout), and skipping the live-resize signal doesn't change it: likely the window
server or WebKit's GPU process. Left open on issue #14.

**Tests.** margin-core `safaris_chrome_read_at_rests_pace_only_just_after_a_motion` and
`a_live_resize_told_only_once_a_frame_resizes_a_tile`; `live-resize-tests.swift` (a drag tells the Space at its first
resize, a slide never). Prefetch is off under tests (`PrivateCalls.inTests`), so the stand-in polls read as before.
The frame probe now lists each long frame with Margin's script time and the page clock (TESTING.md).
