# A window-mode app Margin started, made a Dock app by the person's open, is quit and opened again with no Dock icon (`fix/redock-promoted-window-mode`, 2026-12-07)

Tirth's call (2026-12-07), after the Dock's follow was found (`decisions/follow-ups.md`): LaunchServices makes a
running app with no Dock icon a Dock app when the person opens it (the Dock, Spotlight, Finder, `open -a`), and
nothing outside the app can undo that. As a Dock app in window mode, each activation in Margin slid the display to the
Desktop. Such an app Margin started is now quit and opened again with none, its item shown, as `HostStep.redock` does
for an app whose Dock icon didn't let it go full screen (2026-11-28). The cost: the app restarts (0.6-0.8 s on the real
screen, Calculator) and loses what it held, as at a quit. The person's own apps are never quit: theirs stays a gap.

- **The rule** (margin-core host/gone.rs `redock_promoted`): an app's window, window mode, started by Margin with no
  Dock icon, now a Dock app, and an open of the person's heard (`outsideOpens`). One made a Dock app with no open heard
  isn't: Margin's own start of it again never loops.
- **Parked** (the redirect of #162/#163): at its show (`bringIn`), quit quietly (unsaid to the session) and opened as a
  first open, behind the loader. Its type read there if the open was heard and LaunchServices' 561 hasn't come yet.
- **Shown alone** (no show follows: it's in sight): at once, in the queue. Margin's Space made the current one (opened
  from another Space), then Margin made the front app and the open's own activation of the app waited for
  (`openActivationWait`, 0.5 s at most; it came 48-166 ms after LaunchServices' notices on the real screen), then
  Margin made the front app again and the app quit. Quit while it's the front app, macOS gives the activation to another
  app and the display goes to that one's windows (Finder: the Desktop, 0.8 s there, seen 20:36:59 and 20:47:00).
- **Its window kept for its start again** (host/close.rs `reopens`, bit 19): never closed by its close button first. An
  app keeping its windows across a quit restores none otherwise, and starts with no window (Calculator: 1.5 s, then
  Margin's reopen).
- **Never launched while macOS still lists an ended instance** (host/launch.rs `closing`, now also held right before
  the launch): LaunchServices refused Calculator's launch 21 ms after its exit, NSWorkspace still listing it, and the
  open failed after 10 s. The Mac passes an ended instance still listed as `closing`; seen listed 22 ms on the screen.
- **Checked on the real screen** (Calculator, Chess behind it): parked and shown, each from Margin's Space and from the
  Desktop: never off Margin's Space (from the Desktop: taken there 20-30 ms after the open), Calculator a UIElement again
  each time; then six switches, no slide.
