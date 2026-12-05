# Picture in picture in Margin's window (design and status, 2026-12-05)

Tirth (2026-11-06, again 2026-12-05): "we would need all the features of picture in picture that Arc has, like being able
to move its position, make it bigger using gesture, etc." Margin's own picture in picture, not Safari's: Safari's needs a
click or a key in the page and can't be restyled. It starts by itself when he leaves a playing video; it moves with a
drag or two fingers (glides, rests in a corner), a pinch resizes it, it tucks to an edge, its buttons show under the
pointer. Never Arc's names in the product: it's **Picture in Picture**, its buttons Back to Tab, Close, Play, Pause.

## Arc's picture in picture (Arc 1.174.3, read 2026-12-05)

Read from Arc's own binary (`Arc.app/Contents/MacOS/Arc`, its arm64 slice: Swift field metadata, `__swift5_fieldmd`,
parsed for every type; strings; `otool -tv`), and its saved state. Numbers only go into Margin.

| What | Arc |
|---|---|
| Where it lives | Its own module (`PictureInPicture`): `PIPWindowController` with a `MovableWindow` (ARCUI): `windowFrame`, `contentFrame`, `isStashed`, `interactionState` |
| Moving it | `MovableWindowContentView`: a pan gesture (`MinimumPanGestureRecognizer`: a drag past a few points), `onScroll` (two fingers move it), `onPinch` (`NSMagnificationGestureRecognizer`), `onCommandScroll`, `onClick`; a `VelocityTracker` for the throw |
| Where it rests | `WindowPosition.Corner`: top left, top right, bottom left, bottom right; its last place kept (`LastPiPPosition`, his: `{"screen":{"_0":{"bottomRight":{}},"_1":[442,249],"_2":0}}`: the bottom right corner, 442×249, the first screen) |
| Tucked | `isStashed`, `wasStashedAtGestureBegin` (the option `stashable`; `swipeToDismissAtEdge` is the other, "Only one of stashable or swipeToDismissAtEdge can be present") |
| Its motion | three springs (`Motion.SpringAnimation`): `contentFrameAnimation` (the glide), `dragAngleAnimation` (a tilt while it's dragged), `engageAnimation`; Arc's house springs are its seven presets (docs/ARC-MOTION.md). The host layer's own constants weren't identified in the stripped code (near its file's assertion: 80, 0.35, 60, 300, π/4, 0.15, ±14, unlabelled) |
| Its sizes | `PIPSizeClass`: tiny, small, normal, large (its buttons laid out for each) |
| Its buttons | Back to Tab (a pill with the page's title), Close, Minimize; Play/Pause, an animated skip back and on, previous and next track, a scrubber (drag with a speed label), mute; a meeting's (microphone, camera, hang up) for Google Meet |
| When it starts | Leaving a video tab, its setting "Enable Picture in Picture when you leave a video tab"; also on switching to another app (`autoPIPOnAppSwitchDisabled`); per site turned off after a close (`autoPipDisabledForHosts`, `autoPipDisabledDeadlines`); a site's own config can let a silent video start it (`activatesWhenInaudible`) or hide a button |
| Its states | pending active, active, pending hidden, hidden, removed, user requested close or minimize, closed, failed |

**Not done tonight: Arc on screen.** The shared Mac was at a load average of 125–176 (CI and three other agents) and
Arc's main window was on another Space; opening a page in Arc from outside opened its small window, which doesn't
start one. So Arc's glide wasn't measured frame by frame; Margin takes Arc's `firmSlow` spring (0.35 s, 0.90) for the
glide and `firm` (0.25 s, 0.90) for a resize's settle, to be measured against Arc's own with the frame tracker
(scratchpad `track.swift`: the test video's red and green corner marks give the box each frame).

## The route: frames, not Safari's window

Two ways were weighed (the brief's candidate first):

- **The tab in a small Safari window** (moved there with `tabs.move`, placed at a corner rect in Margin's Space like the
  preview card): no frame copying, protected video works. **Ruled out:** a Safari window is never narrower than 574 pt
  nor shorter than 220 (Margin's `minimums.json`, Safari 27.2), and Arc's is 442×249 by default, down to about 200
  wide. A window wider than its box would show over the page area beside it (Margin's window shows hosted windows
  through holes; the page area is one), and every frame of a drag or a pinch would be a full-screen tile moved and
  Safari laid out again.
- **The video's frames drawn in Margin's window** (chosen). The page's own `VideoFrame` → a canvas at the size shown
  → its hardware H.264 encoder (WebCodecs) → the copy's link → margin-core → Margin's window's page → its hardware
  decoder → a canvas in `<m-pip>`. Any size, any place, moved and resized by Margin's own page at the display's rate,
  over everything in the window, no Safari chrome, nothing private.

Measured in Safari 27.2 on the real Mac (2026-12-05, a local test page: 1280×720 30 fps H.264 with a silent AAC track,
`VideoFrame` read and encoded at 480×270, decoded again in the page):

- Shown: 28–31 frames a second read, encoded and decoded; about 30 KB a second.
- **Its tab hidden** (another tab shown in its window, as leaving an item does): a video playing with sound goes on
  playing, `new VideoFrame(video)` still reads it, and `requestVideoFrameCallback` goes on at about 28 a second, while
  the page's timers run about once a second. So the frames are read on the video's own callback.
- **A muted video pauses** as its tab is hidden (WebKit's rule for video without sound). So leaving a muted video
  leaves nothing to show: picture in picture starts only for video with sound, as Arc's does by default.
- Its cost there: the hidden tab's web process at about 2% of a core while it read, encoded and decoded 480×270 (on a
  Mac at load 125); the whole of it in Margin is measured below.
- WebKit's decoder holds its last frame until the next comes (Playwright's WebKit held every frame until `flush()`
  in a burst test): so a paused video's last frame is flushed out (`ui/pip.ts`), and the codec is constrained baseline
  (`avc1.42e028`: no frames reordered).

What it can't show: a protected video (DRM), another site's video served without CORS (its pixels can't be read:
`SecurityError`), and a video in a frame (Margin's page script runs in a page's top frame only: an embedded player
isn't seen, as the mini player doesn't see it). Then the box shows the page's title and "This video can't be shown here", with its buttons working
(play, pause, seek, back to the tab).

## How it's built

| Piece | Where | What |
|---|---|---|
| The rule | margin-core `session/pip.rs` (one copy, both OSes) | when it starts and ends, which window, what the page and the copy are told |
| The page's source | `extension/content/pip.ts` | the video picked, its frames read and encoded, its state, the buttons done on it |
| The copy | `background/hosted.ts` `pip`, `handlers.ts` `hostPip`, `pipChunk`, `pipState` | the item's tab asked; only that tab's frames passed on |
| The look and motion | `app/shared/ui/pip.ts` (`<m-pip>`, Margin's own element), `app/shared/ui/pip-motion.ts` (geometry, spring) | drawn by Margin's window's page; its box is the pointer's (`overlay.ts` hits) |
| The Mac | nothing but a frame not kept in the tests' list of pushes | the frames go through the window's usual push |

**The protocol** (docs/PROTOCOL.md): the app's request `hostPip { itemId, tabId?, command, arg?, fps? }` (`start`,
`stop`, `toggle`, `play`, `pause`, `seek`, `skip`, `mute`, `keyframe`, `size`), answered `{ ok, why? }`; the copy's pushes
`pipFrame { itemId, tabId, seq, key, ts, data, width, height, codec }` (`data`: one encoded frame, base64) and
`pipState { itemId, tabId, playing, ended, muted, time, duration, aspect, unavailable, title }`; the media push's
sources say `video` (a video with a picture of at least 160×90 plays). Margin's window's page gets `{ type: 'pip', pip }`
(`id` the UI's number for the item, `title`, `host`, `manual` and the state; `null`: gone) and `{ type: 'pipFrame', … }`,
and says `pip.toggle`, `pip.play`, `pip.pause`, `pip.seek { arg }`, `pip.skip { arg }`, `pip.mute`, `pip.size { width,
height }`, `pip.keyframe`, `pip.back`, `pip.close` and `pip.open`.

## What it does

- **Starts** when a web item playing a video with sound leaves the screen in a Margin window: another item picked,
  another space, a split left (an item in a split's pane is on screen). Settings › Browsing "Picture in picture when you
  leave a playing video" (on). By hand: the command bar's **Picture in Picture** for the page in front (it shows it there
  while the page stays; again: it's closed); nothing plays: a toast says so.
- **One at a time.** Another video left replaces it; the first goes on playing (the mini player has it).
- **Ends** when its item is on screen again (picked anywhere, a pane too), closed, its page has no video any more,
  at Close (its video paused), at Back to Tab (its item shown in that window, which ends it), and with its Margin window.
  **A video that ends** stays, at its last frame, paused: Play starts it again.
- **A space switch** leaves it where it is (it's the window's, not the space's); the item leaving the screen by the
  switch is what starts one.
- **Its place**: it opens in the bottom right corner of the page area, 16 pt in, 30% of the page area's width (320–480),
  the video's shape. **A drag** (from anywhere on it, its buttons too: past 3 pt it's a drag) moves it with the pointer;
  let go, it glides on the spring to the corner nearest where the throw would coast (its speed over the last 100 ms,
  0.2 s of it). **Two fingers** move it the same way, the trackpad's own phases (Margin.app's `wheelPhase`) saying when
  they lift; the momentum after is the spring's. **Tucked**: thrown so more than a quarter of it would end past the left
  or right edge, it rests there with 28 pt showing and a chevron; a click (or a drag) brings it out. **A pinch** (the
  trackpad's magnify, or ⌃ with two fingers) resizes it about the fingers, between 200 pt wide and 70% of the page area;
  then it rests at the corner nearest. Its width is kept while the window's page lives. **A double-click**: Back to Tab.
  The page area changed (a resize, the sidebar): at its corner again, its size within bounds. Reduce Motion: placed at
  once, a fade.
- **Its buttons** (while the pointer is over it, or while it's paused): Back to Tab, Close, 10 s back, Play/Pause, 10 s
  on, the scrubber with the time (a click seeks), mute. Under 280 pt wide: the skips, the time and the pill's words go.
- **Its frames** are its box's pixels (`pip.size` once a move or a pinch settles), never more than the video's own nor
  1920, at the video's rate; a key frame every 2 s and when the window asks (a new decoder, a frame missed: at most once
  a second). Nothing while it's paused.

## Checked on the real Mac (2026-12-05, this branch installed, Safari 27.2)

A local test page (the 1280×720 video above, played with sound by a click), shown in Margin, then another item picked:

- **It starts**: "Picture in picture: … in Margin's window 1" in Margin's log, the box in the bottom right corner of the
  page area with the video live (its frame counter advancing about 33 a second between two recorded frames).
- **A throw** (a 300 ms drag up and left, let go moving): it glided to the top left corner, about 150–200 ms from the
  release to rest in the recording (60 fps), the video playing throughout. Dragged back and held: the bottom right.
- **Its buttons** under the pointer (a crop at 2×: Back to Tab, Close, 10 s back and on, Pause, the scrubber with
  0:22 / 2:00, mute); Pause, +10 s and Play pressed on screen did each in the page (its own log: paused at 29.16, 39.16,
  playing again). **Back to Tab** showed the item, and the picture in picture ended ("its item is on screen again").
- **Two fingers** (a synthetic phased scroll) moved it, but no lift came through and it stayed where the fingers left
  it, partly off the page area: since then it also settles once the wheel is quiet for 10 display frames (not checked
  on screen again).
- **Not checked on screen**: a real pinch (the engines' tests do it with ⌃ and the wheel), a tuck, a space switch, two
  videos, a video's end, the item closed (the core's tests do each).

**What it costs** (`top`, three 3 s samples, the machine at a load of about 18 from other work): with the picture in
picture playing at 371×209 pt (742×418 pixels encoded and drawn, 30 fps), against the same video shown in its tab:

| Process | PiP on | The video shown in its tab |
|---|---|---|
| Safari's GPU process (the frame read, the canvas, the encoder) | 23.7% | 3.9% |
| Margin's web view's GPU process (the decoder, the canvas) | 17.2% | ~0 |
| Margin's web view's page | 5.7% | — |
| Safari's page with the video | 4.9% | 0.3% |
| Margin | 4.0% | 0.8% |
| Memory | Margin's page 122 MB, its GPU process 46 MB | |

About half a core in all while it plays, nothing while there's none (no timer, no frames) and little while it's paused
(a state word a second). The levers, not taken yet: frames at the box's points rather than its pixels (a quarter of
the work, softer on a Retina display), 24 or 20 frames a second, and the copy and decode done without a canvas each side.

## Mac only, for now

The rule is the core's, the look the shared page's. A Chrome or Edge copy's `media` push doesn't reach the core's
media rule yet (`route.rs` takes the UI pushes from Safari's copies only), and the Settings toggle is the Mac's
(`features.pip`). Windows: to check on a real PC before it's turned on.

## Tests

- margin-core `session/pip_tests.rs`: starts as a video item leaves (not for sound alone, the setting off, an item
  closed), ends as it comes back (a pane too), frames passed only from its own tab and checked, its page's word,
  `gone` ends it, its buttons, close pauses, back shows its item, a second video replaces it, the window closed, the
  command bar's word, a page that didn't start it.
- `tests/pip.test.ts`: the geometry and spring, the throw's rest and tuck, the velocity, the page's source on stand-in
  WebCodecs (a key frame first and every 2 s, nothing for an unchanged picture, a protected video, stopped), the copy's
  `hostPip`, the media report's `video`.
- `tests/theme/pip.test.ts` (WebKit and Chromium): where it opens, a throw to a corner (glided), tucked and brought back,
  two fingers and their lift, a pinch (bigger, its shape kept, never below 200), its buttons, paused, its close; real
  H.264 frames encoded by the engine decoded into its canvas (WebKit; Playwright's Chromium has no H.264).

## Left

- Arc's glide and pinch measured on screen and Margin's spring matched to them (see above).
- Arc's drag tilt (`dragAngleAnimation`) and its size classes' layouts; a minimize; Google Meet's meeting buttons.
- Picture in picture over other apps when Margin isn't in front (Arc's app-switch PiP): Margin's window is its own
  Space; a floating panel of Margin's own would be needed.
- A site turned off after its picture in picture is closed (Arc's per-host deadlines).
- Hosted Mac apps' video (MediaRemote is closed to other apps since macOS 15.4).
- Chrome and Edge (Mac and Windows) as above.
