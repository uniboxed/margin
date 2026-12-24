# Follow-ups (open; read first)

Things to revisit. Remove an item once it's done.

- **Archive/palette E2E is intermittent.** On 2026-11-10, `archive.test.ts`'s palette restore sometimes failed waiting for the dashboard in front or its highlighted row. The startup work changed no extension or browser-harness code; isolated runs also failed, then an isolated run and a full 149-test run passed unchanged. Not fixed by the startup work; investigate the remaining restore/close ordering (see the startup decision in DECISIONS.md).
- **Safari's search engine still needs a better answer.** Margin learns it only from a search made in Safari's own address bar, so after changing Safari → Settings → Search, Margin keeps the old engine until one such search (see "Searches use the browser's search engine"). Safari gives extensions no search API and no access to its settings. Ideas to explore: a better first-run default or prompt; detecting the engine some other way; an optional manual override. Flagged (2026-10-25): "we will have to do something about this."
- **Squircle corners, once Safari draws them.** Safari's "CSS corner-shape property" flag (Testable) made Margin's squircles draw as squares, so they were removed. When a shipping Safari has corner-shape on by default (stable in WebKit's development version already) and it draws correctly, re-add `border-radius: 11px; corner-shape: squircle` for the page card (fitted to Arc: error 0.34 vs 3.06 for the 6.25px circle) and ×1.75 radii elsewhere. Gate it on that Safari, not on `@supports`. The removed code is in commit "feat(ui): use squircles, navigation api, top layer and switches where supported"; see "Squircles removed" in DECISIONS.md.
- **Trackpad gestures are a first version to improve later** (the note: "we will improvise it more later"): pull-to-refresh, swipe back/forward and pinch-zoom feel and thresholds (shared/pull.js, shared/gestures.js).
- **Picture in picture** (docs/PICTURE-IN-PICTURE.md "Left"): Tirth took the hand checks as done (2026-12-06: the pinch with another app in front, the three-finger swipe away and back, the two-finger move). Still open: Arc's two-finger and slow-drag rest and its tuck measured on screen; Arc's drag tilt; Chrome and Edge; Windows' presence facts; a site turned off after a close.
- **The quick window's open ends (`feat/quick-window`, 2026-12-05).** Built: Margin's own bar over it, kept on its window by the follower (docs/LINK-ROUTING.md "Margin's bar over the quick window: built"); which Desktop it's on, and what's in front as it closes, are settled since 2026-12-23 (decisions/2026-12-23-links-and-small-windows.md). Still to check or decide: a spring's first frames where the bar trails its window; the copy's `quickClosed` lost when its background starts again at that moment (the core's record is kept, at most 16); Windows' Chrome and Edge (no `front` nor `area` passed yet).
- **A Safari window ask given up right after its profile linked** (2026-12-05 17:18:50,
  decisions/2026-12-05-safari-on-the-members-route.md): "not made (given up (no longer wanted))" 80 ms after the
  link with no other pick, so the open failed ("no link") and the app before flashed back, a second before the
  session's next try made the window. Find what turned `wanted` false (core session `ask_held`). Not found from that
  log (one sidebar pick, no preparation noted; it ran the try build with the quick window and picture in picture): the
  note now says why (`link_unwanted_why`: the launch's preparation, or the item asked for since and where). Read the
  next one's reason before changing the rule.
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
- **Chrome and Edge on the Mac, on the real screen** (decisions/2026-12-23-mac-chromium-popups.md): their pages are popup
  windows now, checked with stand-ins and Playwright's Chrome for Testing only. TESTING.md "Chrome and Edge hosted on the Mac"
  lists what to run: the popup's title bar never seen over the page, a link opening a new window, navigation, keys.
- **A Chrome or Edge the person opened** (decisions/2026-12-18-mac-chromium-hosting.md): its show fails "already open
  outside Margin" and Settings › Browser offers Quit. Safari's restart question (margin-core session/restart.rs)
  could cover them too: Restart Chrome, Margin starting it again with no window of its own.
- **A Chromium profile per space on the Mac** (decisions/2026-12-18-browser-settings.md): spaces name none, so every
  Chrome item opens in the first copy linked. Windows learns each copy's folder (host/browser_start.rs); the Mac could
  too, and the space editor could offer the browser's profiles.
- **A Safari main window given up as lost** (decisions/2026-12-20-safari-main-window-relearn.md): its copy can't close
  it by its dead id. Since 2026-12-23 the engine finds a page's window by its place too (`copyWindowByPlace`), and one that's
  left is asked for a few times, then stays on Margin's Desktop under its window, with its tabs, until that Safari quits
  (`hasLeftSafariWindows`). The engine could close it by its window-server number instead. A split's show (`layouts.rs`
  `show_tab`) doesn't make a lost main window again yet. Check on the real screen: a moved main page found again by
  elimination after the copy restarts.
- **A mouse's wheel doesn't scroll a web page in Margin** (macOS 27.3, found 2026-12-23, in earlier builds too; a trackpad does).
  `extension/shared/gestures.ts` puts a wheel listener that can cancel and `overscroll-behavior-y: none` on every page, and this
  WebKit then drops every wheel event without a phase, a mouse's; either of the two alone is fine. The way out: start Margin's
  Safari with `-AppleEnableSwipeNavigateWithScrolls NO` (no swipe back or forward of Safari's own to cancel any more), tell the
  extension so, and let it add passive listeners only there. Tried in a plain web view, not in Safari: it needs the changed
  extension installed.
- **HostsMachine doesn't quit when asked** (it answers "User canceled"): after Margin quits it stays open on the person's
  Desktop. It stays Margin's in the marker file (`quitAsked`), so its next open should work; not checked since 2026-12-23.
- **A crash or a power cut leaves Margin's Desktop** (decisions/2026-12-23-own-desktop.md): nobody takes it away until
  Margin is opened again, which uses it, and removes it as it closes. (The Dock is given back at once, by a second process:
  `DockKeeper`; not after a power cut, until Margin's next start.) That process could remove the Desktop too.
- **An app kept on every stage stays on the screen for the length of a swipe away** (Stage Manager on, `StageStay`): two apps
  with a Dock icon side by side, or one shown with another app's window over Margin, stand still while Margin slides off
  under them, and are let go only once the other Desktop is shown.
- **⌘` between two Margin windows** shows the other one's page about 0.12 s before the sidebar's highlight is on its row.
- **A hosted app that shows its own toolbar shows its three buttons for about 85 ms** (five frames), until they're read at
  their new place and painted over (decisions/2026-12-23-buttons-and-corners-covered.md "Left").
- **An app that restarts itself after an update** is Margin's again (for 60 s its new process is taken for its own) and shown by
  itself if it comes up in front; one that doesn't rests until its row is picked: `endedByItself` could pass `shown`, as a window
  that comes late does. On a slow restart it comes up with a Dock icon.
- **The buttons' cover takes the mouse, not the keys** (decisions/2026-12-23-buttons-and-corners-covered.md): Full Keyboard
  Access can still reach a hosted app's three buttons under it.
- **A colour patch goes while a preview card is open** over a split of a page and an app smaller than its pane: round the app
  the plain ground is seen until the card is closed.
- **A link that opens a new tab in a Chrome or Edge page** shows that browser's own window for about 0.2 s before Margin has
  made it an item (decisions/2026-12-23-mac-chromium-popups.md). The page's window could be kept in front of it until then.
- **A split with one slow app waits for it**: the ready half stays behind its loader too, up to 12 s.
- **An app that quits within 1.5 s of the person going on to another app** brings them back to Margin's Desktop.
- **Parts of the full-screen design that may be dead now**, each to be checked and removed by itself: `SpaceSweep.swift`
  (nothing starts it any more: docs/PRIVATE-APIS.md, row 66), `GroupCalls.swift`, `HostedSession.dragLine`, `PassThrough.decide`, the core's
  `sheetKey` and `route-simpler`, and 145 of the 339 functions the core gives the Mac app (app/platforms/macos/ffi/src/:
  model.rs, visible.rs, live.rs, panes.rs, presentation.rs, watch.rs, close.rs and parts of lib.rs). The core's own reconciler,
  window kinds and model stay: Margin for Windows runs on them.
- **With public calls only** (`MarginPublicOnly`) a preview card over a page beside an app is behind that page for about 0.13 s.
- **Split dividers could be resized live now.** They show a preview and place the windows on release by decision
  (decisions/2026-12-21-split-resize-preview.md), made because windows that followed the drag each showed another step of
  it, with gaps between them. In the sidebar's drag the windows follow now and the panel draws the ground between them.
- **The real-screen suite still expects full-screen tiles** (`npm run test:screen`, tools/screen-tests/): its scenarios judge
  Spaces, tiles and parked Spaces that aren't there any more, so a red run says nothing of the windowed design (`ordersOut-after`
  even expects the opposite of what's decided now). Until it's brought over, TESTING.md "Windows on Margin's own Desktop" is
  the check by hand.
