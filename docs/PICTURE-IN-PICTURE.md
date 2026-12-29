# Picture in picture in Margin's window (design and status, 2026-12-05)

Tirth (2026-11-06, again 2026-12-05): "we would need all the features of picture in picture that Arc has, like being able
to move its position, make it bigger using gesture, etc." Margin's own picture in picture, not Safari's: Safari's needs a
click or a key in the page and can't be restyled. It starts by itself when he leaves a playing video; it moves with a
drag or two fingers (glides, rests in a corner), a pinch resizes it, it tucks to an edge, its buttons show under the
pointer. Since Tirth's hand test (decisions/2026-12-05-picture-in-picture-anywhere.md): it rests wherever two fingers or
a slow drag leave it (a throw still goes to a corner), a pinch resizes it from any app in front, and it starts as he
leaves Margin with the video showing. Never Arc's names in the product: it's **Picture in Picture**, its buttons Back to Tab, Close, Play, Pause.

## Arc's picture in picture (Arc 1.174.3, read 2026-12-05)

Read from Arc's own binary (`Arc.app/Contents/MacOS/Arc`, its arm64 slice: Swift field metadata, `__swift5_fieldmd`,
parsed for every type; strings; `otool -tv`), and its saved state. Numbers only go into Margin.

| What | Arc |
|---|---|
| Where it lives | Its own module (`PictureInPicture`): `PIPWindowController` with a `MovableWindow` (ARCUI): `windowFrame`, `contentFrame`, `isStashed`, `interactionState` |
| Moving it | `MovableWindowContentView`: a pan gesture (`MinimumPanGestureRecognizer`: a drag past a few points), `onScroll` (two fingers move it), `onPinch` (`NSMagnificationGestureRecognizer`), `onCommandScroll`, `onClick`; a `VelocityTracker` for the throw |
| Where it rests | `WindowPosition`: `screen` (a `Corner`: top left, top right, bottom left, bottom right; a size; a display), `offscreen` (stashed) or `absolute` (a free place); its last place kept (`LastPiPPosition`, his: `{"screen":{"_0":{"bottomRight":{}},"_1":[442,249],"_2":0}}`: the bottom right corner, 442×249, the first screen) |
| Tucked | `isStashed`, `wasStashedAtGestureBegin` (the option `stashable`; `swipeToDismissAtEdge` is the other, "Only one of stashable or swipeToDismissAtEdge can be present") |
| Its motion | three springs (`Motion.SpringAnimation`): `contentFrameAnimation` (the glide), `dragAngleAnimation` (a tilt while it's dragged), `engageAnimation`; Arc's house springs are its seven presets (docs/ARC-MOTION.md). The host layer's own constants weren't identified in the stripped code (near its file's assertion: 80, 0.35, 60, 300, π/4, 0.15, ±14, unlabelled) |
| Its sizes | `PIPSizeClass`: tiny, small, normal, large (its buttons laid out for each) |
| Its buttons | Back to Tab (a pill with the page's title), Close, Minimize; Play/Pause, an animated skip back and on, previous and next track, a scrubber (drag with a speed label), mute; a meeting's (microphone, camera, hang up) for Google Meet |
| When it starts | Leaving a video tab, its setting "Enable Picture in Picture when you leave a video tab"; also on switching to another app (`autoPIPOnAppSwitchDisabled`); per site turned off after a close (`autoPipDisabledForHosts`, `autoPipDisabledDeadlines`); a site's own config can let a silent video start it (`activatesWhenInaudible`) or hide a button |
| Its states | pending active, active, pending hidden, hidden, removed, user requested close or minimize, closed, failed |

**Arc on screen** (2026-12-05 afternoon, his Arc's empty "test" space, a local test video with a near-silent tone:
Arc starts its picture in picture only for a tab that's really audible, as Chromium measures sound; a silent track
gave its sidebar's mini player instead), its window's frames read from the window server every 2 ms:

- **Its window:** at the floating level (3), like Margin's panel; 442×249 (his saved size), resting **10 pt** from
  the visible frame's edges; corners about 10 pt; a dark hairline and the system's window shadow.
- **Its glide:** a throw to the top left (released moving at about 2,500 pt/s) is a spring of **0.42 s response,
  0.92 damping** carrying the throw's speed (fitted to 60 frames, 0.007 RMS of the way), about 20 ms after the
  release; within 1.5 pt of rest 0.42 s after it, a 2 pt overshoot. Margin's spring is now that one.
- **Two fingers** (synthetic, no momentum phases) move it 1:1 with the scroll, then it glided back to its corner. Tirth
  wants it to stay where two fingers leave it, and Arc's `absolute` place says it can: Margin's stays (a real
  two-finger move with momentum, a drag let go still and a tuck couldn't be measured in the evening's session: Arc's
  picture in picture couldn't be brought up, decisions/2026-12-05-picture-in-picture-anywhere.md).
- **No tuck** from a drag held 39% past the left edge, from a fast throw there, nor from two fingers: Arc's `stashable`
  wasn't seen; Margin keeps its tuck (Tirth's ask), at 25% past an edge.
- **Not readable by synthetic input:** its hover controls (they didn't show for synthetic moves). Its pinch wasn't
  either then: a synthetic magnify does reach a session tap and the active app, but never a panel that isn't key (why
  a panel of our own got none, and why his real pinch did nothing: decisions/2026-12-05-picture-in-picture-anywhere.md).

## The route: frames, not Safari's window

Two ways were weighed (the brief's candidate first):

- **The tab in a small Safari window** (moved there with `tabs.move`, placed at a corner rect in Margin's Space like the
  preview card): no frame copying, protected video works. **Ruled out:** a Safari window is never narrower than 574 pt
  nor shorter than 220 (Margin's `minimums.json`, Safari 27.2), and Arc's is 442×249 by default, down to about 200
  wide. A window wider than its box would show over the page area beside it (Margin's window shows hosted windows
  through holes; the page area is one), and every frame of a drag or a pinch would be a Safari window moved and
  laid out again.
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
isn't seen, as the mini player doesn't see it). Then the box shows the page's title and "This video can’t be shown here", with its buttons working
(play, pause, seek, back to the tab).

## How it's built

| Piece | Where | What |
|---|---|---|
| The rule | margin-core `session/pip.rs` (one copy, both OSes) | when it starts and ends, which window, what the page and the copy are told |
| The page's source | `extension/content/pip.ts` | the video picked, its frames read and encoded, its state, the buttons done on it |
| The copy | `background/hosted.ts` `pip`, `pipAgain`, `handlers.ts` `hostPip`, `pipChunk`, `pipState`, `link.ts` `awake` | the item's tab asked (found again by its address after the copy restarts); only that tab's frames passed on; Safari kept from slowing its page while they come |
| The look and motion | `app/shared/ui/pip.ts` (`<m-pip>`), `app/shared/ui/pip-motion.ts` (geometry, spring, size classes), its page `app/shared/host/pip.ts` + `pip.html` | where it rests, how big, how it moves, its buttons, its glass |
| The Mac | `app/platforms/macos/shell/PipPanel.swift`, `PipGestureTap.swift`, `ShellHostedGlue.swift` `reportPresence` | the floating panel only (decisions/2026-12-05-picture-in-picture-panel.md): the core's `pip` pushes routed to it from Margin's windows (`MarginWindowController.push`); its web view passes the drag, the scroll's phases and the pointer to its page; its own event tap takes a pinch over it from the app in front; its place kept in Margin's defaults; the facts of whether Margin's windows are seen said to the core (`presence`) |

**The protocol** (docs/PROTOCOL.md): the app's request `hostPip { itemId, tabId?, url?, command, arg?, fps? }` (`start`,
`stop`, `toggle`, `play`, `pause`, `seek`, `skip`, `mute`, `keyframe`, `size`), answered `{ ok, tabId?, why? }`; the copy's pushes
`pipFrame { itemId, tabId, seq, key, ts, data, width, height, codec, flow? }` (`data`: one encoded frame, base64; `flow`: how it came, for the log) and
`pipState { itemId, tabId, playing, ended, muted, time, duration, aspect, unavailable, title }`; the media push's
sources say `video` (a video with a picture of at least 160×90 plays). Margin's window's page gets `{ type: 'pip', pip }`
(`id` the UI's number for the item, `title`, `host`, `manual` and the state; `null`: gone) and `{ type: 'pipFrame', … }`,
and says `pip.toggle`, `pip.play`, `pip.pause`, `pip.seek { arg }`, `pip.skip { arg }`, `pip.mute`, `pip.size { width,
height }`, `pip.keyframe`, `pip.back`, `pip.close` and `pip.open`.

## What it does

- **Starts** when a web item playing a video with sound leaves the screen in a Margin window: another item picked,
  another space, a split left (an item in a split's pane is on screen); or stops being seen as the person leaves Margin
  with it showing (the core's `Presence::seen`): another Dock app brought in front (⌘-Tab, a click), Margin's Space left
  (a three-finger swipe, Mission Control), Margin hidden. A hosted app in front in Margin's Space, a launcher's panel
  over it, the preview card or a split's pane still showing it: not a leave. Settings › Browsing "Picture in picture when you
  leave a playing video" (on). By hand: the command bar's **Picture in Picture** for the page in front (it shows it there
  while the page stays; again: it's closed); nothing plays: a toast says so.
- **One at a time.** Another video left replaces it; the first goes on playing (the mini player has it).
- **Ends** when its item is on screen again (picked anywhere, a pane too; seen again as the person comes back to
  Margin: one asked for with the command bar stays then), closed, its page has no video any more, at Close (its video
  paused), at Back to Tab (its item shown in that window, which ends it; Margin brought in front if the person had
  left it), and with its Margin window.
  **A video that ends** stays, at its last frame, paused: Play starts it again.
- **A space switch** leaves it where it is (it's the window's, not the space's); the item leaving the screen by the
  switch is what starts one.
- **Its panel**: a floating panel of its own over every app, on every Desktop (Margin's own and the person's) and over other
  apps' full-screen windows (a three-finger swipe to another desktop or app takes it along), never activating Margin, never taking the keys
  (decisions/2026-12-05-picture-in-picture-panel.md).
- **Its place**: the first one opens in the bottom right corner of the visible frame (below the menu bar, clear of the
  Dock) of the display Margin's window is on, 10 pt in (Arc's), 30% of the display's width (320–640), the video's
  shape; after that, where the last one rested (Arc's `LastPiPPosition`): that display while it's there (else Margin's
  window's), that corner or free place, the person's width. **A drag** (from anywhere on it, its buttons too: past 3 pt
  it's a drag) moves it with the pointer, onto another display too; let go slowly (under 500 pt/s), it stays where it's
  left; thrown, it glides on the spring to the corner of its display nearest where the throw would coast (its speed over
  the last 100 ms, 0.2 s of it). **Two fingers** move it the same way and it stays exactly where they lift (the
  trackpad's own phases saying when, or the wheel quiet for 10 frames); the momentum after moves nothing. Wherever it's
  left it's kept inside its display's visible frame. **Tucked**: left or thrown so more than a quarter of it would end
  past its display's left or right edge, it rests there with 28 pt showing and a chevron; a click (or a drag) brings it
  out. **A pinch** (the trackpad's magnify over it, taken by its tap from whichever app is in front, as a scale)
  resizes it live between 200 pt wide and 90% of its display's visible frame: resting in a corner, it grows out of that
  corner and stays there; left somewhere, about the fingers, and it stays there (kept inside; never tucked). ⌃ with two
  fingers does the same. **A double-click**: Back to Tab. The displays changed: at its place again, its size within
  bounds. Reduce Motion: placed at once, a fade.
- **Its size classes** (Arc's four, by its width): tiny under 260 (play and close), small under 380 (no skips, no
  time, no words on Back to Tab), normal, large from 640 (bigger buttons).
- **Its buttons** (while the pointer is over it, or while it's paused): Back to Tab, Close, 10 s back, Play/Pause, 10 s
  on, the scrubber with the time (a click seeks), mute; Back to Tab, Close and Play/Pause on macOS's glass.
- **Its frames** are its box's pixels (`pip.size` once a move or a pinch settles), never more than the video's own nor
  1920, at the video's rate; a key frame every 2 s and when the window asks (a new decoder, a frame missed: at most once
  a second). Nothing while it's paused.

## Checked on the real Mac: the panel (2026-12-05 afternoon, this branch installed, Safari 27.2)

- **It starts and floats**: leaving the playing test video, the panel came at the floating level, 454×255 in the
  bottom right corner of the display, the video live (about 30 fps from two captures a second apart).
- **It follows across Spaces and over a full-screen app**: Arc brought in front on its own full-screen Space (`open -a
  Arc`), the panel was there over Arc, the video playing. (⌃→ and ⌃←, synthetic, didn't change Spaces on this Mac; a
  three-finger swipe needs his hands.)
- **Never activating**: every press on it (a drag, a click on the tucked strip, its Close) left Arc the front app.
- **Tucked and back**: dragged past the right edge, it rested with 28 pt and its chevron showing; a click brought it
  back to its corner.
- **Its glass**: Back to Tab, Close and Play/Pause on macOS's own glass (the lens and refraction showed over the
  video), its buttons shown where the panel said the pointer was.
- **Close**: its video paused, the panel and its page let go of ("its panel let go of" in the log).
- **The pinch**: not checkable with synthetic input (above); the off-screen check sends real magnify events to its
  web view and its page resizes it. Needs his fingers.
- **What the panel costs** (`footprint`, `top`: three 3 s samples at a load of about 28 from other work): with it
  playing, Margin's page process 115 MB against 103 MB with none (the panel's page shares that process: +12 MB), its
  GPU process 44 MB against 20 MB (+24 MB), Margin itself unchanged (100 MB); CPU: Margin's page process 0.9%, its GPU
  process 1.2%, Margin 0.9%; Safari's GPU process 5.2% and the video's page 2.0% (the frames read and encoded).
  Nothing while there's no picture in picture (the panel and its page let go of).

## Checked on the real Mac: the first version, in Margin's window (2026-12-05, Safari 27.2)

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
(`features.pip`). Windows: not wired (no panel of its own there yet: the core's `pip` pushes would reach a Margin
window's page, which draws nothing for them); to build and check on a real PC.

## Tests

- margin-core `session/pip_tests.rs`: starts as a video item leaves (not for sound alone, the setting off, an item
  closed), ends as it comes back (a pane too), frames passed only from its own tab and checked, its page's word,
  `gone` ends it, its buttons, close pauses, back shows its item, a second video replaces it, the window closed, the
  command bar's word, a page that didn't start it.
- `session/pip_tests.rs` also: leaving Margin (another app in front, its Space left) starts it once and coming back
  ends it; a hosted app or a panel in front doesn't; a split's pane; one asked for stays; Back to Tab brings Margin in
  front.
- `session/pip_tests.rs`, while away: every request carries the item's address and the tab its copy answers is the one
  kept; a copy started again (a new link epoch): its page's frames from a new tab taken and its buttons sent there, the
  old id's dropped, the same epoch's other tab dropped; frames for none running have that page told to stop, once, never
  for an ended one's frames still on their way; Margin placing a hosted window: its Space off screen with Margin or a
  hosted app in front starts none, another app does, a Space still left once the placing ends does; a window's word
  from before its copy restarted replaced by its new id's (each of these failed before the fix).
- `tests/pip.test.ts`: the geometry and spring, the throw's rest and tuck, a place left anywhere (kept inside, tucked
  past a side), a throw against a slow release, the pinch's anchor (its corner, or the fingers), the kept place, the velocity, the page's source on stand-in
  WebCodecs (a key frame first and every 2 s, nothing for an unchanged picture, a protected video, stopped), the copy's
  `hostPip`, the media report's `video`; each frame's `flow` and item, the copy's check of a flow; after a copy
  restarted: a tab from before taken only at the item's address, else found by it (the audible one of several, two:
  none), a page still running taken again for the item it names, another told to stop once.
- `tests/link.test.ts`: `awake` uses the native port at most every 2 s, only on its calls, nothing before the start or
  after the stop. `tests/media-player.test.ts`: a page's media said again (once, coalesced) for a copy that restarted.
- `tests/theme/pip.test.ts` (WebKit and Chromium): its page in a stand-in panel: where it opens on its display, a
  throw to a corner (glided, the panel put at each frame), a drag let go anywhere staying there (and kept inside the
  frame), onto a second display, tucked at that display's edge and brought back, two fingers staying where they lift
  (and a quiet wheel), the app's pinch (about the fingers where it was left, out of its corner when it rests in one,
  its shape kept, as large as 90% of the display, never below 200), the next one opening at the kept place, its size classes, the pointer as the app says it, its
  buttons, paused, its close (the panel taken away); real H.264 frames decoded into its canvas (WebKit).
- `app/platforms/macos/shell/tests/pip-panel-tests.swift` (off screen, its real page): the pinch tap's decision (a
  magnify begun over it is its own until it ends, its rotate too, nothing else) and a record it took told to its page;
  its kept place given back in `hello`; the `presence` front's kind, and Margin placing a hosted window said (and said
  again when only it changes); the panel's kind; a web view
  with its magnification off: what WebKit gives its page of a magnify (none in the first runs, all three in the evening's: said, not checked); made at the first `pip`,
  nothing for a frame or a close before; its page loaded, shown and put at its box; a magnify on it told to its page
  as a scale since it began and the panel resized, WebKit's own zoom untouched; its buttons to the session; let go of
  when it's gone.

## Checked on the real Mac: anywhere, the pinch, leaving Margin (2026-12-05 evening)

See decisions/2026-12-05-picture-in-picture-anywhere.md for the pinch's cause, measured with a panel of the same kind
(another app in front: no magnify reaches the panel's app at all; its own app active: AppKit gives it to the key window
only). What was checked on screen with this branch installed is in that file's "Left" and the pull request.

## Controls (2026-12-11)

The return pill shows the page title or host. Minimize tucks the video to the nearer edge and the exposed strip
restores it. The scrubber previews the time during the drag and sends a single seek on release.

## Left

- A real pinch over it with another app in front, a real three-finger swipe away from Margin and back with a video
  playing, and a two-finger move with real momentum, by his hands.
- Arc's drag tilt (`dragAngleAnimation`) and its size classes' layouts, plus Google Meet's meeting buttons.
- Arc's two-finger and slow-drag rest and its tuck, measured on screen (not readable this time).
- Windows: its shell doesn't say the `presence` facts yet (every window counts as seen there).
- A site turned off after its picture in picture is closed (Arc's per-host deadlines).
- Hosted Mac apps' video (MediaRemote is closed to other apps since macOS 15.4).
- Chrome and Edge (Mac and Windows) as above.
