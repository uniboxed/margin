# Follow-ups (open; read first)

Things to revisit. Remove an item once it's done.

- **Archive/palette E2E is intermittent.** On 2026-11-10, `archive.test.ts`'s palette restore sometimes failed waiting for the dashboard in front or its highlighted row. The startup work changed no extension or browser-harness code; isolated runs also failed, then an isolated run and a full 149-test run passed unchanged. Not fixed by the startup work; investigate the remaining restore/close ordering (see the startup decision in DECISIONS.md).
- **Safari's search engine still needs a better answer.** Margin learns it only from a search made in Safari's own address bar, so after changing Safari → Settings → Search, Margin keeps the old engine until one such search (see "Searches use the browser's search engine"). Safari gives extensions no search API and no access to its settings. Ideas to explore: a better first-run default or prompt; detecting the engine some other way; an optional manual override. Flagged (2026-10-25): "we will have to do something about this."
- **Squircle corners, once Safari draws them.** Safari's "CSS corner-shape property" flag (Testable) made Margin's squircles draw as squares, so they were removed. When a shipping Safari has corner-shape on by default (stable in WebKit's development version already) and it draws correctly, re-add `border-radius: 11px; corner-shape: squircle` for the page card (fitted to Arc: error 0.34 vs 3.06 for the 6.25px circle) and ×1.75 radii elsewhere. Gate it on that Safari, not on `@supports`. The removed code is in commit "feat(ui): use squircles, navigation api, top layer and switches where supported"; see "Squircles removed" in DECISIONS.md.
- **Trackpad gestures are a first version to improve later** (the note: "we will improvise it more later"): pull-to-refresh, swipe back/forward and pinch-zoom feel and thresholds (shared/pull.js, shared/gestures.js).
- **Picture in picture** (docs/PICTURE-IN-PICTURE.md "Left"): Tirth took the hand checks as done (2026-12-06: the pinch with another app in front, the three-finger swipe away and back, the two-finger move). Still open: Arc's two-finger and slow-drag rest and its tuck measured on screen; Arc's drag tilt and minimize; Chrome and Edge; Windows' presence facts; a site turned off after a close.
- **The quick window's open ends (`feat/quick-window`, 2026-12-05).** Built: Margin's own bar over it, kept on its window by the follower (docs/LINK-ROUTING.md "Margin's bar over the quick window: built"). Still to check or decide: a spring's first frames where the bar trails its window; the copy's `quickClosed` lost when its background starts again at that moment (the core's record is kept, at most 16); closing a quick window or activating Safari otherwise once put Safari's main window (Margin's Space) in front (not seen again with ⌘W or the bar's close on 2026-12-05); a fresh Margin's own start (its last item shown) taking the screen to its Space right after a link; Windows' Chrome and Edge (no `front` nor `area` passed yet).
- **A Safari window ask given up right after its profile linked** (2026-12-05 17:18:50,
  decisions/2026-12-05-safari-on-the-members-route.md): "not made (given up (no longer wanted))" 80 ms after the
  link with no other pick, so the open failed ("no link") and the app before flashed back, a second before the
  session's next try made the window. Find what turned `wanted` false (core session `ask_held`). Not found from that
  log (one sidebar pick, no preparation noted; it ran the try build with the quick window and picture in picture): the
  note now says why (`link_unwanted_why`: the launch's preparation, or the item asked for since and where). Read the
  next one's reason before changing the rule.
- **A window-mode app with a Dock icon slides the display to the Desktop each time it's shown** (2026-12-07, real
  screen). Calculator hosted Dock-less, then opened by the person (Dock, Spotlight, `open -a`): LaunchServices gives it
  its Dock icon, and from then on each activation in Margin (Margin's switch, the keys handed back, the person's own
  open) slides to the Desktop 0.3-0.5 s on, Margin's window out of sight. The Dock logs "app ordered front with no
  windows" and follows the app to the Space it last had it in front on: a window-mode window in Margin's full-screen
  Space isn't one of that Space's tiles (its Space data lists Chess's tile, never Calculator), so it finds none. Tiles
  never do it (promoted Chess, three tries from a Desktop memory: stayed). An app with no Dock icon never does (the Dock
  keeps nothing for it). Tried and dropped: undoing the switch (`setCurrentSpace` at once) loops, the Dock following
  again at each hand-back (2 to 7 bounces for an older process, 28+ with no end for a freshly promoted one, every
  0.5 s); `SLSManagedDisplayIsAnimating` never reads true during its slide; the Dock binary is stripped Swift. Leads:
  the 11-28 remedy for Dock-icon window-mode apps (quit quietly, opened again Dock-less: `HostStep.redock`) applied when
  an outside open promotes one Margin started (costs the app's state); the person's own window-mode apps with a Dock
  icon have it too (pre-existing, Margin never quits them).
