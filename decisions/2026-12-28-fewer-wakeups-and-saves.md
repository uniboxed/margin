# Margin at rest: fewer wakeups, fewer saves (`perf/shell`, 2026-12-28)

- **A quick window's bar** looked at its window a thousand times a second for as long as it was open, seen or not. Now every
  millisecond only as the window moves or may be about to (a press, its app or the Space changed) and half a second after; 30 times
  a second while it's still, so a move nobody told of (macOS's tiling) is a frame or two late at most; 4 while hidden. Its box every
  250 ms, as before. The moves and presses it asks of the browser go from a queue of its own, only the newest place kept, so a
  browser that hangs holds nothing of Margin up.
- **A title that keeps changing** (a timer, a chat's "(1) New message") is said to the app at once, then once a second at most, its
  last always.
- **The library's saves** within two seconds after one are written as one. Each was five full flushes of the disk. At most two
  seconds are lost in a crash; a quit, sleep and an update write what waits first. The tests' store and Margin for Windows write
  as before.
- **Locked, or the displays asleep:** the regular look comes every 30 s instead of 1.5. Not stopped: it also lets go of apps that
  ended. An unlock or a wake is looked at once, and one macOS doesn't tell of is found out by asking. (Heard only while a browser's
  copy is linked, as those notices were.)
- **The icon check** has room for all the icons the app keeps (4 MB): with half of that it forgot all of them in the middle of every
  drawing.
