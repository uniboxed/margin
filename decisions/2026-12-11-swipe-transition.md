# A swipe between spaces plays the transition chosen, as a click's switch does (`fix/swipe-transition`, 2026-12-11)

Asked for on 2026-12-11, after a swiped-to space's theme had been given a 0.2 s fade
(decisions/2026-12-11-swipe-ends-at-once.md):
the transition chosen plays after one swipe and after several, which stay smooth and fast. It may come a little later
for that, not much.

**Decided:** a swipe's switch takes the transition chosen in Settings (cloth, Shuffle, the circle, …), never a fade of
its own (app/shared/host/overlay.ts: `swipeSwap`, `swipeStyle` and `SWIPE_FADE_MS` gone). What keeps a run of swipes
smooth stays as #217 built it:
- the theme isn't drawn while a swipe is under way, the fingers are on the trackpad, or a swiped space's momentum may
  still lead to the next swipe (`swipeLanded`);
- a theme superseded during the run is never drawn ("not drawn: another came after it first"): only the last space's
  transition plays, once;
- a swipe begun during a transition ends it at once, so the fingers move the sidebar drawn, never a picture of it.

**The delay:** the momentum hold is now 0.5 s from the lift (0.7 s before), and it runs from the lift only. The settle
told the switch again as it landed (0.25-0.5 s after the lift), which restarted the hold, so the transition came about
1 s after the lift. A second report of the same space within 1 s now keeps the first time. Measured on a real Mac (dev hook
swipes, cloth): a single swipe's transition asked about 0.47 s after the lift; runs of three swipes 0.2 s and 0.4 s
apart drew only the last space's theme, its cloth asked about 0.5 s after the last lift, with no page frame gap over
80 ms during the swipes.

Tests: tools/app-tests/e2e-hosted.swift (a swiped space's theme held while the momentum comes, then drawn with the
transition chosen; a hard flick's drawn 0.5 s from its lift, not from its landing).
