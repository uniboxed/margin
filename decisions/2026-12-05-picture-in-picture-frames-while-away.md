# Picture in picture keeps Safari from slowing its page, finds its tab again after the copy restarts, and isn't started by Margin's own Space moves (`feat/picture-in-picture`, 2026-12-05)

Brief: "Fix picture in picture's video frames so they keep flowing smoothly while the person is away from Margin, in
another app or another Space." Design and status: docs/PICTURE-IN-PICTURE.md "While the person is away".

## Measured first (the real Mac, Safari 27.2, this branch with the hop-by-hop log, a local test page)

Each frame now carries its page's stamps (`flow`: when its page sent it, the gap since the frame before, what read it,
its tab hidden, how long the chunk before waited for the copy) and the copy's (`copyAt`); margin-core says in Margin's
log the first frame's delay after a start and every gap over 1 s while the video plays, hop by hop, and the frames and
gaps when it ends. The test page posted its own clocks once a second (requestVideoFrameCallback, rAF, a 250 ms timer).

- **Leaving for Finder (Margin's Space left too):** its first frame 477 ms after the start (page to copy 40 ms, copy
  to Margin 1 ms); no gap over 1 s in 250 s, the copy's background never paused in that run. But the frames were few:
  2,803 in 250 s (11 a second). The page's own clock said why: hidden, its timers ran once a second and rAF not at all;
  `requestVideoFrameCallback` ran 26–30 a second for the first ~57 s, then **3 a second**, except for about 5 s every
  20 s at 25–28. Those 5 s were exactly when Safari held a foreground-priority assertion on Margin's extension handler
  (runningboardd: `PreventTaskSuspend PreventTaskThrottleDown WantsForegroundResourcePriority`, acquired at each of the
  copy's 20 s native port pings and released 5.3 s later, 20:10:38, :58, 20:11:18, :38, …). So the hop that stops is
  the page's read: Safari slows the hidden page's video callbacks once it's been out of sight a minute, unless a native
  message of the copy has it hold that assertion.
- **Coming back to Margin restarted the copy's background** (Safari closed its link "1001 going away" as Margin came in
  front, 20:14:02): every tab and window got a new id. The next start ("Space left") was refused at once: "its page
  didn't start it (no tab)": the copy's tags were gone and the tab id Margin sent was the old one. The earlier "(its
  page didn't)" is the same with an old id that another tab has now.
- **The previous run's stalls** (19:13–19:16, CI's e2e suite on the same Mac): the copy's background paused 7–23 s
  even with Margin in front ("request 9 (hostShow) answered in 37317 ms"); a start's own work in the copy took 4.7 s
  (the page told late), so its panel showed only its title card.
- **The 50 ms flip** at a launch (19:12:51): "none on a Space shown, in front: an app Margin hosts" for 53 ms while a
  Safari window Margin had just made was put in full screen (its host preparing), then back.

## Decided

- **The copy keeps Safari from slowing its page while picture in picture's frames come** (extension/background/link.ts
  `awake`, called from `pipChunk` and a playing `pipState`): the native port is used when it hasn't been for
  `AWAKE_MS` (2 s, inside the 5.3 s Safari holds its assertion after each message). On the frames' own events, never a
  timer: nothing runs once they stop. No new permission; the port is the one the link already keeps.
- **The tab found again after the copy restarts** (rule in margin-core `session/pip.rs`, mechanism in
  `background/hosted.ts`): every `hostPip` carries the item's address; the copy takes its tag, else the tab named only
  when it shows that address, else the one untagged tab at it (the audible one of several), never a guess, and answers
  with the tab it used (Margin keeps it, with the link's epoch). Its page names the item with each frame and word, so a
  restarted copy that remembers nothing takes them for that item again (`pipAgain`), and Margin learns the new tab from
  them only when the copy's link epoch changed since (the same epoch: another tab's frames are another page's and
  dropped). Frames for no picture in picture running (a page whose stop was lost in a restart) have that page told to
  stop once. The copy's word on a window's videos under an id from before its restart is replaced by the new id's, and
  pages say what they play again when their copy links with a new epoch (content/media.ts `again`).
- **Margin's own Space moves aren't a leave** (margin-core `Presence::seen`): the Mac says whether it's placing a hosted
  window (a host preparing); while it is, Margin's Space off screen with Margin or a hosted app in front is Margin's own
  doing, judged again once the placing ends (the facts are said again then). Another app brought in front is the
  person's at once, placing or not. Not a fixed delay.

## Left

See the docs' "Left": the on-screen numbers after the fix are in the docs.
