# The window goes to the theme when the fingers lift (`feat/website-launch`, 2027-01-01)

Changes one thing in `2026-12-31-the-dial-rolls-and-the-ending-holds.md`. There the window went to the theme only once the dial
had stopped rolling. The maintainer tried it live and found that changing the theme by a swipe had become slower. It had: 0.6 to
0.9 s before the dial rolled, 1.1 to 2.2 s after.

- **The dial works out where a swipe will end when the fingers lift,** 0.1 to 0.25 s after it began, and tells the window then.
  The window slides while the dial rolls out to the same theme. The new theme is there after 0.7 to 1.1 s.
- **Rolling stays.** One theme a swipe, at once, was the faster way still, but then the wheel doesn't move with the scroll.
- **A swipe goes a little less far than before** (most three to six themes, seven at most), so that the wheel needn't race there.
- **Fingers that go on after all are noticed,** so that a slow drag isn't cut short and quick light swipes each count.
- **The themes around the one that's worn are fetched when the mouse comes onto the dial,** one after the other, and not for
  somebody who has asked their browser to save data.
