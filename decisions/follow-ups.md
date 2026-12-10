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
- **The person's own window-mode apps with a Dock icon slide the display to the Desktop each time they're shown**
  (2026-12-07, real screen). The Dock logs "app ordered front with no windows" and follows such an app to the Space it
  last had it in front on, 0.3-0.5 s after its activation: a window-mode window in Margin's full-screen Space isn't one
  of that Space's tiles, so it finds none. Tiles never do it; apps with no Dock icon never do. Margin's own (started
  with none, given one by the person's open) are quit and opened again with none since
  `decisions/2026-12-07-redock-promoted-window-mode.md`; the person's own are never quit, so theirs remains. Tried and
  dropped: undoing the switch (`setCurrentSpace` at once) loops, the Dock following again at each hand-back;
  `SLSManagedDisplayIsAnimating` never reads true during its slide; the Dock binary is stripped Swift. Also left: a
  Margin-started one made a Dock app while it's a pane of a split or a peek is redocked only at its next show alone.
- **A full-screen ask sometimes refused, and one made where it always is** (2026-12-07,
  `decisions/2026-12-07-full-screen-ask-again-front.md`). The first ask from Margin's Space was refused for two of the
  person's apps on the real Mac (Music 15:43:34, Notes 22:33:33), inactive, while the same Notes window took it at
  15:43:27: why isn't known (the Dock logged nothing; Notes' Accessibility state couldn't be read then). The ask again,
  its app now really in front and its Desktop current, recovers about 1.5 s later. And a host shown again after a
  failure is unparked onto its Desktop, which isn't current, so its first ask is always refused there
  (`placeFullScreenNow`): asking it from Margin's Space, as a first open does, would save that 1.5 s (Safari's, through
  its copy, goes full screen from its Desktop: never changed for it).
- **WebKit's view transitions keep their pictures** (`decisions/2026-12-08-theme-switch-memory.md`): report it to
  WebKit (Feedback Assistant or bugs.webkit.org) with the measuring page, about 46 MB kept per transition at 1512 × 982
  that nothing a page does frees. When a fixed WebKit ships, the cover could go back to a view transition (its frame over
  the picture again). Also measure Chromium's own (Margin for Windows still uses view transitions for the switch).
- **Safari at launch** (decisions/2026-12-10-quick-safari-start.md, decisions/2026-12-10-prepared-window-at-the-page.md):
  the first page still waits ~3 s for Safari to start and its extension to link, most of it Safari's own checks of
  every installed extension's code signature (1.8 s with a 500 MB one installed) and its extension background starting
  at background priority. Starting Safari before Margin's window, keeping it running between Margin runs, asking people
  to turn extensions off and a picture of the page in its place were each ruled out (Tirth, 2026-12-10); Safari's
  no-restore launch flags measured no gain. What's left: a way into Safari's start that none of those need.
- **Safari not listed at its prepare** (decisions/2026-12-10-prepared-window-at-the-page.md): once in three launches
  on 2026-12-10 (18:51:30), the launch's preparation found no running Safari 3.5 s after Margin started it (its copies
  had linked), asked LaunchServices to start it again, was refused ("couldn't be started with no Dock icon") and gave
  up the preparation, so the page came by the slower show (~3 s later). Why `NSRunningApplication` didn't list it then
  isn't known; a Safari Margin started (`launched`) could be reused by its pid when the list is empty.
