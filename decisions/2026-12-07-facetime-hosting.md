# FaceTime hosted: its exit waited for, windows drawn nowhere never chosen, a frame of its own kept (`fix/facetime-hosting`, 2026-12-07)

**Decision (2026-12-07).** Three changes so FaceTime (36, a Mac Catalyst app) opens in Margin and stays put. Window
mode is right for it: it has only a zoom button, and `AXFullScreen` can't be set (-25200), even with its Dock icon.

1. **A quit is waited for while the process runs.** `quitAsk` treated an app NSWorkspace no longer lists by its pid as
   gone, even while its process was still running. FaceTime starts its own termination as its last window closes, and
   its process ends 0.6–0.9 s later. In that time `NSRunningApplication(processIdentifier:)` reads it as terminated,
   while its bundle's list still has it. On the real Mac at 22:29:05, the Dock-icon trial closed its window ("closed
   ... quit 4" ms). 18 ms later the open found the dying process, took it for "an app the person opened", and chose a
   window Accessibility never listed. Now `quitAsk` also asks `processRuns`, and the exit is waited for like any other.
2. **A window drawn nowhere is never chosen.** FaceTime keeps the windows it closed listed by the window server, in
   their Desktop but ordered out. Its 500×500 spare is ordered out in no Space. On the real Mac, a closed window
   (15413) was chosen as "the window server's front one", and another (15423) was adopted as "the newer" main window.
   Accessibility listed neither. A new private call, `SLSWindowIsOrderedIn`, tells them apart from a live window on
   another Space, which reads ordered in. The rule is in margin-core (`host::choice::drawn_nowhere`): a window ordered
   out, in a user Space, with its app not hidden, all three read. Such a window is left out of the candidates
   (`host.candidates`) and is classified `Transient` (`kinds`), unless it's hosted or minimized. Windows in no Space are
   kept: the Phone's window (Chameleon's "ordersOut untilActive") is ordered out until its app is activated. A hidden
   app's windows are kept too, since they're all ordered out.
3. **The window bringing-forward ladder takes the window its app made.** When a never-listed window (the spare)
   is still chosen, FaceTime's reopen makes a new main window, but only the spare was looked for (22:29:23). After each
   rung (activate, reopen), `take` asks for the app's window by Accessibility's word. If that's another window, it's
   hosted instead, and the one looked for is put back in its Desktop.
4. **A window that keeps a frame of its own is never asked its page area again.** FaceTime keeps its video's aspect
   ratio: asked for 1254×933, it takes 1253×783, then moves itself 2–3 pt. That started a resize fight in window mode
   ("told again" 147 times, 01:14:43). In margin-core (`host::layout`), a resizable window asked for its page area that
   takes less on some axis and more on none keeps a frame of its own for that page area (`learn_own_frame`). It then
   counts as at its page area (`at_page_area`) when it fits inside and its centre is within 6 pt
   (`OWN_FRAME_SLACK`). Otherwise it's centred again at its own size, moved and never resized (`window_frame`). In
   another page area, it's asked for the page area again.

**Tests.** Rust tests for each rule: `drawn_nowhere`, the candidates, four `kinds` rows taken from the real Mac's
windows, and the frame of its own. Each failed with its rule turned off. Swift engine tests in the fake world (a UIKit
app quitting 0.6 s after its last close, closed windows kept listed, a never-listed spare with a reopen that makes a new
main window, a 1.6 aspect ratio with nudges and a drag), each failing first. On-screen: the `real-apps-facetime` part
(`npm run test:screen -- --real-apps --part real-apps-facetime`) hosts the person's FaceTime twice across Margin's quit,
through Margin's dev hook only, never into its content.
