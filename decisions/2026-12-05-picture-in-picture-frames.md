# Picture in picture draws the video's frames in Margin's window, not a small Safari window (`feat/picture-in-picture`, 2026-12-05)

Tirth: "we would need all the features of picture in picture that Arc has, like being able to move its position, make
it bigger using gesture, etc." Design and status: docs/PICTURE-IN-PICTURE.md.

- **Decided:** the playing video's frames are read in its page (`VideoFrame`), encoded there as H.264 by WebCodecs
  (constrained baseline, `avc1.42e028`), sent over the copy's link, and decoded and drawn by Margin's window's page in
  its own `<m-pip>` element. The rule (when it starts and ends, which window) is margin-core's `session/pip.rs`; the
  look and the motion the shared page's (`ui/pip.ts`, `ui/pip-motion.ts`); the Mac adds nothing.
- **Why not the tab moved into a small Safari window** (the brief's first candidate, which keeps protected video): a
  Safari window is at least 574×220 pt (Safari 27.2, Margin's kept minimums), Arc's picture in picture is 442×249 by
  default and goes down to about 200 wide. A larger window would show beside its box over the page area, and each frame
  of a drag or pinch would move a full-screen tile and lay Safari out again.
- **Measured on the real Mac** (Safari 27.2, a local test video): a hidden tab playing with sound goes on, its frames
  are read, and `requestVideoFrameCallback` goes on (~28 a second) while its timers run once a second; a muted video
  pauses as its tab is hidden. So the frames are read on the video's own callback, and picture in picture starts only
  for video with sound (Arc's default too). About 2% of a core for the hidden tab at 480×270.
- **What it can't show:** protected video and another site's without CORS (`SecurityError`): its title and "This video
  can't be shown here", its buttons still working.
- **Its spring:** Arc's `firmSlow` (0.35 s, 0.90) for the glide, `firm` for a resize; Arc's own picture in picture
  wasn't measured on screen (the shared Mac at a load of 125–176, Arc's window on another Space): a follow-up.
- **Tirth, after trying it (2026-12-05):** it keeps starting by itself by default (Settings › Browsing's "Picture in
  picture when you leave a playing video" stays on), and its picture is sharp enough for now: the CPU levers
  (frames at points rather than pixels, 24 or 20 a second) are not taken in this pass.
