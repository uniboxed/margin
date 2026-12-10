# A Safari window's slow full screen happens out of sight, under a picture of Margin's screen (`fix/slow-full-screen-out-of-sight`, 2026-12-10)

**Seen:** Tirth: Safari "opens a small window on the macOS desktop", "opens in another macOS window and shifts back to
Margin". Reproduced on screen. A new window of a Safari profile opens in Margin's Space as a normal window. HostEngine
moves it onto the Desktop for its full-screen ask, and the copy's focused `setWindowState` makes macOS show that Desktop.
The freeze hides it only ~1.7 s (its watchdog). The first window of a second profile always took the slow path (no new
Space within 1.5 s, asked again with Safari activated at 4 s), with no load at all: 2.5 s of the Desktop and the small
window, then macOS's zoom to the new Space and back. Under load (Safari's extension background at low priority,
`bg-pause-investigation`) the copy also read the second ask more than 2 s late and refused it (`notAfter`), so the open
failed, the window was closed and opened again: the same moves twice.

**Decided:**
1. A window's ask into full screen is never given up for a pick that moved on (#211). It finishes in its own Space, out
   of sight, and is kept for the profile's next show.
2. Into full screen has no `notAfter`: a slow copy still does it. The engine waits on past `fullScreenWait` while the
   copy hasn't answered, `fullScreenSettle` (3 s) after its answer, never past `copyFullScreenMax` (30 s, then failed,
   said). Out of full screen keeps its 2 s.
3. From the start of a full-screen entry to its end, a picture of Margin's own windows on the display (`ScreenCover`:
   `CGWindowListCreateImageFromArray` of Margin's windows only, no Screen Recording needed) is shown in a panel over
   every Space that stays put while macOS changes Space (`canJoinAllSpaces`, `stationary`, screen-saver level). It takes
   the presses meanwhile, never the keys. It's let go under the freeze with Margin's Space current. None when Margin's
   windows are see-through where they're seen (a hosted window through the hole would be a hole in the picture).
4. While it's up, the screen stays frozen for the whole wait, the freeze taken again each time its watchdog lets go
   (each 5 ms look). macOS's zoom into the new Space is drawn over every window, the cover too, and that Space is listed
   only once the zoom is over, so freezing when it's listed was too late (~0.5 s of the zoom still seen). A Margin that
   stopped looking is still revealed by the watchdog.

**Tried and dropped:** making Margin's Space current again as soon as the Desktop showed. Safari then never finished
full screen (it completes only with its Desktop current and its app in front), and the open failed.

**Checked on screen (frame by frame, 30 fps):** under load (8 busy processes), and with none, the first open of a second
profile: Margin's loader stays until the page is in; no Desktop, small window or zoom. The cover takes ~37 ms (one
capture at 3024 × 1964).

**Left:** that first window always takes the slow path (~5 s, the second ask with Safari activated). Asking with
Safari activated the first time could save ~3 s now that it's out of sight (follow-ups).
