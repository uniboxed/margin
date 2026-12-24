# Nothing of the wallpaper, or of another app, in what Margin shows (`feat/windowed-trial`, 2026-12-24)

Tirth, 2026-12-24: sidebars of Apple's apps look orange, a see-through app (Warp) shows the app beside it, and the strip over the
menu bar shows the wallpaper for a while on the way back to Margin's Desktop.

**The apps' own tint.** macOS mixes the wallpaper's colour into sidebars and window grounds ("Tint window background with wallpaper
colour"). It reads the wallpaper itself: a plain window of ours at the Desktop's level changes nothing, tried. So an app Margin starts
is started with that setting off for itself, `-AppleReduceDesktopTinting YES`, and is plain grey or white beside Margin's theme.

- **Which apps:** Safari, macOS's own, and sandboxed ones that carry no runtime of their own (`RealHostSystem.acceptsDefaults`: no
  Electron, Chromium, Qt, Java, Flutter). Others may open the arguments as a document or refuse them, so they get none; they
  seldom have such sidebars. An app that was open before Margin took it in keeps its tint until it's opened by Margin.
- The person's own setting is never touched, and the app opened outside Margin looks as ever.

**Behind a see-through app.** A pane goes smaller than its app, so the rest of one window lies under the next one, and a see-through
one showed it. Between the two there's now a plain window in the page's ground (`MarginWindowController.placePlates`), as large as the
upper one, taking no press and no key. Only in a split where something does lie under something else. Behind an app shown alone, or
beside others that fit, that ground was there already.

**The strip over the menu bar.** For 1.5 s after a swipe to Margin's Desktop its strips were that Desktop's own (else macOS fades them
in), and macOS lays its copy of the wallpaper over such a strip once the menu bar shows. They're the Desktop's own only while the
menu bar isn't in view (`own`). Filmed: black from its first frame.
