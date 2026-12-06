# Follow-ups (open; read first)

Things to revisit. Remove an item once it's done.

- **Archive/palette E2E is intermittent.** On 2026-11-10, `archive.test.ts`'s palette restore sometimes failed waiting for the dashboard in front or its highlighted row. The startup work changed no extension or browser-harness code; isolated runs also failed, then an isolated run and a full 149-test run passed unchanged. Not fixed by the startup work; investigate the remaining restore/close ordering (see the startup decision in DECISIONS.md).
- **Safari's search engine still needs a better answer.** Margin learns it only from a search made in Safari's own address bar, so after changing Safari → Settings → Search, Margin keeps the old engine until one such search (see "Searches use the browser's search engine"). Safari gives extensions no search API and no access to its settings. Ideas to explore: a better first-run default or prompt; detecting the engine some other way; an optional manual override. Flagged (2026-10-25): "we will have to do something about this."
- **Squircle corners, once Safari draws them.** Safari's "CSS corner-shape property" flag (Testable) made Margin's squircles draw as squares, so they were removed. When a shipping Safari has corner-shape on by default (stable in WebKit's development version already) and it draws correctly, re-add `border-radius: 11px; corner-shape: squircle` for the page card (fitted to Arc: error 0.34 vs 3.06 for the 6.25px circle) and ×1.75 radii elsewhere. Gate it on that Safari, not on `@supports`. The removed code is in commit "feat(ui): use squircles, navigation api, top layer and switches where supported"; see "Squircles removed" in DECISIONS.md.
- **Trackpad gestures are a first version to improve later** (the note: "we will improvise it more later"): pull-to-refresh, swipe back/forward and pinch-zoom feel and thresholds (shared/pull.js, shared/gestures.js).
- **Picture in picture** (docs/PICTURE-IN-PICTURE.md "Left"): Tirth took the hand checks as done (2026-12-06: the pinch with another app in front, the three-finger swipe away and back, the two-finger move). Still open: Arc's two-finger and slow-drag rest and its tuck measured on screen; Arc's drag tilt and minimize; Chrome and Edge; Windows' presence facts; a site turned off after a close.
- **The quick window's open ends (`feat/quick-window`, 2026-12-05).** Built: Margin's own bar over it, kept on its window by the follower (docs/LINK-ROUTING.md "Margin's bar over the quick window: built"). Still to check or decide: a spring's first frames where the bar trails its window; the copy's `quickClosed` lost when its background starts again at that moment (the core's record is kept, at most 16); closing a quick window or activating Safari otherwise once put Safari's main window (Margin's Space) in front (not seen again with ⌘W or the bar's close on 2026-12-05); a fresh Margin's own start (its last item shown) taking the screen to its Space right after a link; Windows' Chrome and Edge (no `front` nor `area` passed yet).
- **Arcadia's theme.css is at the sanitizer's size limit** (12 bytes under 262,144 after the preview card's grow,
  2026-12-05): the next rule added to it fails every theme check. Make room first (its long comments, repeated
  declarations), or decide whether a built-in's readable source should be measured against the limit at all (the
  shipped copy is minified: about 30% smaller).
- **A Safari window ask given up right after its profile linked** (2026-12-05 17:18:50,
  decisions/2026-12-05-safari-on-the-members-route.md): "not made (given up (no longer wanted))" 80 ms after the
  link with no other pick, so the open failed ("no link") and the app before flashed back, a second before the
  session's next try made the window. Find what turned `wanted` false (core session `ask_held`). Not found from that
  log (one sidebar pick, no preparation noted; it ran the try build with the quick window and picture in picture): the
  note now says why (`link_unwanted_why`: the launch's preparation, or the item asked for since and where). Read the
  next one's reason before changing the rule.
- **A window adopted while it's still in full screen goes to window mode** (same decision): its next show asks a
  full-screen window into full screen. Adopt it as a member instead, for apps too.
