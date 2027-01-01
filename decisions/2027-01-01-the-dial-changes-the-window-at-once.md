# The dial changes the window at once, and several swipes in a row are one way (`feat/website-launch`, 2027-01-01)

Goes on from `2027-01-01-the-window-goes-when-the-fingers-lift.md`. The maintainer still found the dial slow, above all with several
swipes one after the other, which had been quick before the dial rolled. Timed in Safari's engine, five swipes in a row: the last
theme was there 1.1 to 1.2 s after the last touch before, 1.6 to 2.3 s since, because the window finished each theme on the way.

- **No slide first.** The sidebar slid to the new space and only then the theme came. From the dial the window now goes there at once
  and the theme fades in over the last one. That's Margin's own change for a theme that doesn't slide its spaces, asked for by
  switching that one setting off for the moment of the switch. A theme is there 0.4 to 0.7 s after a swipe begins; it never was faster.
- **The newest theme asked for is the next one.** Those in between are skipped. Five swipes in a row: 0.6 to 0.9 s after the last touch.
- **Each swipe counts once.** What ran on from one was sometimes taken for the next: small swipes in a row went up to twice as far.
- **The sidebar's own swipe and clicks in it are as they were,** slide and all: that is the app, and it was never slower.
- **The page's two steps** (`2026-12-31-scrolling-shows-two-themes.md`) go the same quick way.
