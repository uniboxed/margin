# Back-to-back swipes: the trackpad's phases placed by their own times, a lift's moves told by the app (`fix/swipe-phase-times`, 2026-12-11)

Tirth (2026-12-11): back-to-back two-finger swipes between spaces often didn't take: a swipe stopped in the middle or
sprang back, and he had to swipe again. He also said the swipe still doesn't feel as smooth as Dia's.

**What a trace on his Mac showed (the page's view of every wheel event and phase, four runs of his own swipes):**
- **About one swipe in three sprang back.** Catching a settle renders the next space (~50 ms on the page's main
  thread). Meanwhile WebKit merges the wheel events it hasn't handed on, and hands the merged one on after the lift's
  phase message (a separate channel: `evaluateJavaScript`). It was taken for the lift's momentum and dropped, or read
  as one event with speed 0, so the swipe settled back.
- **Stray events after a lift began a gesture that never ended.** The next real swipe was let go as that one, with its
  distance (0).
- **Every touch was placed 10-30 ms late during a run of swipes.** The page's clock was matched to the app's from the
  last few messages, all late while the page was busy, so a swipe's first move looked like one before its touch.

**Decided:**
- Margin.app tells each phase's own time (the event's `timestamp`, with its own clock at sending). The page places
  phases on its clock using the least delay it has ever seen; the clocks keep step, so that offset holds. It's learnt
  again only if every one of the last 12 messages is half a second over it (a Mac woken from sleep). A wheel event is
  placed by its own `timeStamp` against those phase times (ui/behaviors/swipe.ts `phaseAt`), so merged moves that come
  after the lift's message still count as the fingers'. A touch's own move, told with it, is the touch's (2 ms slack).
- At a lift, Margin.app also sends the gesture's finger moves as it saw them: their sideways sum and their last
  0.15 s. When the page saw fewer moves than the app did, the swipe is decided from the app's sum and its speed over
  Arc's 100 ms. When a caught settle's gesture moved only in the app's view, it's let go from there too.
- Anything after a lift (its momentum, or a stray event before it) is never a swipe's input. A touch's first move that
  lets go a gesture still tracked from before a caught settle is never handed to the new swipe.
- Measured on his Mac, his own swipes: springs back fell from 43 of 107 releases (before), to 42 of 137, to 6 of 69
  (the clock fix), the last six all the case the final rule covers.

**Not done:** the ~50 ms render as a settle is caught (the next space drawn on the page's main thread), the remaining
difference from Dia's feel. Next lead: render the caught space off the swipe's first frames.
