# A swipe between spaces: the next spaces drawn at the touch, a space's theme faded in over 0.2 s, held while the swipes go on (2026-12-11)

A swipe between spaces was slow to follow the fingers, and several in a row got stuck.

**Kept as they were** (`shared/space-swipe.ts`): half the fingers' distance, the spring's 0.25 s response, 5 px/s to
commit a short swipe, the rubber band, the settle as keyframes every 1/240 s. What slowed a swipe down was around them.

**What Margin's swipe did, measured on a real Mac (the dev hook's in-page swipes, `swipe=` plans):**
- Every swipe to a space with another theme drew the theme as the swipe landed: its read and its sidebar took the page
  86-164 ms, then the transition chosen (Shuffle: snap, cloth, shatter, burn, ripple) ran 1.2-1.9 s over the window
  after each swipe.
- A theme swap that began between two swipes of a run (the fingers lifted, the next touch ~100-300 ms later) took the
  page as the next swipe began, then gave way to it (`DEFERRED`), its read wasted; the next swipe's first frames were
  late (frame gaps of 56-113 ms mid-run, one swipe landing ~700 ms after it was asked).
- A swipe's first move drew the next space's sidebar off screen (10-18 ms), and a caught settle did it again.

**Decided:**
- A swap to the theme of a space a swipe went to (`m-swipe-switch`, ui/behaviors/swipe.ts → app/shared/host/overlay.ts
  `swiped`) is revealed as the swipe ends: the old theme's picture faded out over 0.2 s, ease in and out, never the
  transition chosen. Off chosen: at once. Switches no swipe made keep the transition chosen (circle, fade, the effects,
  Shuffle).
- That swap is held while a run of swipes may go on: the lifted swipe's momentum still coming (`momentum` till
  `momentumEnd`, 0.7 s from its lift at most: the next swipe of a run touches down within it, and a hard flick's 1-2 s
  of momentum doesn't keep the theme back) or the fingers down again (`mayBegin`, however long), as well as a swipe
  sliding or fingers moving as before; all at most SWIPE_WAIT_MS (4 s) after the trackpad last said anything. Only after
  a swipe: a touch alone after a click or a key holds nothing.
- The spaces either side of the one shown are drawn as the fingers touch (`mayBegin`/`began`, before they move) and
  as a caught settle goes on (both sides): the first move only places them. Each copy is good while the model and the
  app's state it was drawn from are the very same objects, and taken once; anything changed since, drawn again.

**Not done:** a swipe still draws a space with another theme in the theme on screen until it lands (its ground and
colours are the other theme's, as before): drawing two themes at once is a different design. Reading the neighbours'
themes ahead was not done either (a read is 30-70 ms and keeps the theme's fonts); the hold above keeps the read out of
a run of swipes instead.

**Tests:** tests/theme/arcadia.test.ts (the next space drawn at the touch, nothing drawn as it moves, drawn again when
it changed); tools/app-tests/e2e-hosted.swift (a swipe's theme held through its momentum, then the fade of 200 ms; a
flick's momentum never ended held 0.7 s at most; a switch of no swipe's keeps the transition chosen).
