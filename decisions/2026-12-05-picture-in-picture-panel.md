# Picture in picture is a floating panel of its own, in every Space, resting in its display's corners (`feat/picture-in-picture`, 2026-12-05)

Tirth tried the first version by hand: it showed only in Margin's own Space (it was drawn in Margin's window), rested in
the page area's corners, looked like "a cheaper Arc picture in picture", and a pinch didn't resize it. Design:
docs/PICTURE-IN-PICTURE.md; follows decisions/2026-12-05-picture-in-picture-frames.md.

- **A panel of its own** (app/platforms/macos/shell/PipPanel.swift: the panel only). Borderless and non-activating (a
  press never activates Margin nor takes the keys from the app in front), never key, at the floating level, with
  `canJoinAllSpaces`, `canJoinAllApplications` (macOS 13: "join other apps' sets and full screen spaces … for floating
  windows and system overlays"), `fullScreenAuxiliary` and `ignoresCycle`. Its page is a transparent web view of
  Margin's own (the windows' configuration, their one web process), made at the first picture in picture and let go
  of when it ends: nothing kept while there's none. The core's pushes for it (`pip`, `pipFrame`) go to it instead of a
  window's page; the rules stay margin-core's (when) and the shared page's (where, how big, how it moves, its look).
- **Its corners are its display's:** its area is the visible frame of the display its middle is on (below the menu
  bar, clear of the Dock); it can be dragged to another display, and rests in that one's corners. Its default (30% of
  the display's width, 320–640) and its largest (90% of the visible frame) follow the display.
- **The pinch: why it didn't work.** Measured off screen (pip-panel-tests.swift): a WKWebView whose own magnification
  is off (`allowsMagnification = false`, as Margin's pages are) gives its page no `gesturestart`/`gesturechange` for a
  trackpad pinch at all, and the magnify goes up the responder chain to nothing. So the page never heard a pinch (the
  70% cap was never reached). The panel's web view now passes the magnify to its page as a scale since the pinch began
  (`pipPinch`), as it passes a press's drags with their place on screen (`pipDrag`: the panel moves under the pointer,
  and WebKit's `screenX`/`screenY` aren't the window server's: in Playwright's WebKit `screenY` counts from the bottom),
  the trackpad's scroll phases and the pointer's place (WebKit's :hover follows nothing in a window that isn't key).
- **Its look:** Arc 1.174.3's picture in picture, read from its binary and assets: a black video, rounded, a 20%
  white hairline (`DocumentPiPHairlineColor`), its buttons over the video on a material (`NSVisualEffectView` and
  SwiftUI's `ultraThin`: Arc's app links no `glassEffect`; the "Liquid Glass" strings in ArcCore are Chromium's glass
  frame for its window). Margin's buttons are on macOS's own glass (`-apple-visual-effect:
  -apple-system-glass-material`, its web view's system appearance on), a blurred dark fill where that isn't there. It's
  Margin's own page, not a theme's: it looks the same under every theme, so Arcadia's theme.css (12 bytes under its
  limit) isn't touched.
- **Its size classes** (Arc's four): tiny under 260 (play and close only), small under 380 (no skips, no time),
  normal, large from 640 (bigger buttons).
- **Arc on screen** (2026-12-05 afternoon): its window at the floating level, 10 pt in, its glide a 0.42 s, 0.92
  spring carrying the throw's speed (fitted to its window's frames): Margin's now (it was Arc's `firmSlow` preset,
  0.35 s, 0.90, before it could be measured). The panel checked on screen: over Arc's full-screen Space, never
  activating, tucked and back, its glass; the pinch and a real Space swipe need his hands.
