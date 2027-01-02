# Every quick swipe over the sidebar counts (`feat/website-launch`, 2027-01-01)

Goes on from `2027-01-01-the-dial-changes-the-window-at-once.md`, which said the sidebar's own swipe was never slower. That was tried
with single swipes only. The maintainer: ten quick ones barely move it. Measured in Safari's engine, ten swipes 150 to 340 ms apart,
twelve times: 2 to 10 spaces, 6.8 on average, with one change of theme, at the very end.

- **Three causes.** A touch right after the last one was often not heard (`live/fingers.js`: its soft start was taken for the last
  swipe running out, a slanted swipe wasn't one, a busy page is handed several turns as one). Margin's own slide takes a theme only
  once nobody swipes. And the row of six spaces ran out.
- **Touches are read by pace.** A sudden fall after a short break and a rise after it is a new touch. On made swipes none are missed on
  a calm page (1.7 % before, about 25 % of slanted ones) and about 1 % on a busy one (about 20 % before). All recorded ones count right.
- **The first swipe is Margin's own slide, those right after it are the page's.** Each counts as one space as soon as its way is clear,
  the dial shows it at once, and the window goes to the newest theme, as it does from the dial. Ten swipes, twelve times: 118 of 120
  count in Safari's engine, and in Chromium 60 of 60 (36 before). Three to nine themes are seen on the way, and the last one is there
  0.4 to 0.8 s after the last touch.
- **Not on an overloaded computer.** With a build running beside it, ten swipes went 5 to 9: a page that stands still is handed several
  swipes as one, and they can't be told apart any more. For after the release.
- **The Library stays Margin's.** It's before the first space at the start; a swipe to it or from it is never one of the page's.
- **A finger on glass.** The sidebar is drawn anew while a finger is on it, and a browser then tells the rest of that touch only to
  what is gone. It's listened for there too: five quick ones went two spaces, now five.
- **Margin's app isn't changed.** There the Mac tells it of every touch.
- **Not taken:** ending Margin's own slide early for the next swipe. It drew themes twice and lost swipes.
