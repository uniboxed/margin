# A page's media counts only once heard (`fix/media-only-heard`, 2026-12-07)

**Decision (2026-12-07).** A page tells the mini player about an `<audio>` or `<video>` only once it has played with
sound: playing, with data enough to go on (`readyState` 3 or more), not muted, its volume above 0
(`content/media.ts`, `heardNow`). From then on it counts, also once paused or muted, until its source changes
(`emptied`: a player that loads its next video into the same element). A video playing muted on its own (a page's
background video, a preview on hover, a feed's or an ad's) and a `play()` that never got its first data are never said.
So no mini player and no picture in picture for them. The mini player's buttons act on the heard element only, and
picture in picture takes the largest video playing with sound before a larger muted one (`content/pip.ts` `pickVideo`).

**Why.** Tirth, 2026-12-07: a page with a video he never played showed it in the sidebar's mini player as he went to
another tab. The page reported any element not paused, so a muted video playing on its own counted, and once said it
stayed for 30 s as paused after it stopped (a hover preview, a feed scrolled past).

**What doesn't change.** Media played with sound shows as before. Unmuted while it plays, a video counts from then.
Safari's `audible` for a tab still stands in for media the page's script can't see (in a frame, an `Audio()` object):
that is sound, so it counts. Picture in picture already started only for video with sound (margin-core
`session/route.rs`; WebKit pauses a muted video in a hidden tab, docs/PICTURE-IN-PICTURE.md).

**Tests.** `tests/media-player.test.ts` ("only media heard counts") and `tests/pip.test.ts` (the one with sound before a
larger muted one). Both failed before the change.
