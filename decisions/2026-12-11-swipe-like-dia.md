# A swipe between spaces ends as Dia's: the next spaces drawn at the touch, a space's theme faded in over 0.2 s, held while the swipes go on (`perf/dia-swipe`, 2026-12-11)

Tirth (2026-12-11): Dia's swipe between spaces feels faster and follows the fingers, short swipes too; ours was slower
and "gets stuck when I swipe multiple spaces". He asked for Dia's exact speed and feel, from Dia itself.

**What Dia does (Dia 1.60.1, reverse-engineered from its binary; 1.58's notes in memory, unchanged):**
- Its swipe's numbers (ARCUI's `PageSwipeController`) are the ones Margin already uses (`shared/space-swipe.ts` ARC and
  FEELS): half the fingers' distance, the spring's 0.25 s response, 5 px/s to commit a short swipe, the rubber band, the
  settle as keyframes every 1/240 s. Nothing to change there; a short swipe moving at its lift goes on to the next space
  in both.
- What makes it feel faster is around them: its neighbour pages stay loaded (`PagingContainerViewController`'s
  `loadedPages`), so a swipe's first move draws nothing; a swipe caught as it settles goes on from there
  (`coreAnimationSettling.continuationPageID`); and a space has no theme of its own to draw as it lands, only a tint
  that moves with the slide, and a fade of the space left as the swipe settles (TabStrip's
  `TabStripSpacePagingController.settleFadeDuration`: the distance still to go × 0.2 s, between 0.06 and 0.2 s).

**What Margin's swipe did, measured on his Mac (the dev hook's in-page swipes, `swipe=` plans):**
- Every swipe to a space with another theme (his: each space has its own) drew the theme as the swipe landed: its read
  and its sidebar took the page 86-164 ms, then the transition chosen (his Shuffle: snap, cloth, shatter, burn, ripple)
  ran 1.2-1.9 s over the window after each swipe.
- A theme swap that began between two swipes of a run (the fingers lifted, the next touch ~100-300 ms later) took the
  page as the next swipe began, then gave way to it (`DEFERRED`), its read wasted; the next swipe's first frames were
  late (frame gaps of 56-113 ms mid-run, one swipe landing ~700 ms after it was asked).
- A swipe's first move drew the next space's sidebar off screen (10-18 ms), and a caught settle did it again.

**Decided:**
- A swap to the theme of a space a swipe went to (`m-swipe-switch`, ui/behaviors/swipe.ts → app/shared/host/overlay.ts
  `swiped`) is revealed as Dia ends its swipe: the old theme's picture faded out over 0.2 s, ease in and out (Dia's
  longest settle fade), never the transition chosen. Off chosen: at once. Switches no swipe made keep the transition
  chosen (circle, fade, the effects, Shuffle).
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
it changed); tools/app-tests/e2e-hosted.swift (a swipe's theme held through its momentum, then Dia's fade of 200 ms; a
flick's momentum never ended held 0.7 s at most; a switch of no swipe's keeps the transition chosen).
