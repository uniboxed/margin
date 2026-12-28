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
- **Rules to move to the core** (decisions/2026-12-27-one-list-per-difference.md): they decide the same thing on every OS
  but live in the Mac's Swift alone. Move each when a second OS needs it, its tests with it, in this order: Smart
  Intelligence's switches (`ShellBrief.swift` `smartEnabled`; the page has its own copy, `ui/brief-settings.ts`
  `smartState`), what changed between two excerpts (`ChatComparison.swift`), app activity's limits and expiry
  (`BriefActivity.swift`: seven days, 128 apps, 32 summaries; keep its file as it is), Ask's conversation
  (`SmartChat.swift`), an app's learnt least size and its place in a pane (`HostEngine.swift`; Windows has its own in
  `hosting.rs`, which differs). Leave Spaces, full screen, Stage Manager and handing over the keyboard: only the Mac's.
- **Windows, found while reading, not fixed** (the same decision): closing the row of an app that runs with no window
  hosted leaves the app running (`hosted/engine.rs` `EngineOp::Close` finds no window and answers at once; the Mac quits
  the app), and a split's pane whose app quit isn't drawn as such (`hosted/ports.rs`; its hello always says none). The
  two fixed there, Close Window and a theme's full-screen button, want a try on the Windows laptop.
- **A Chrome or Edge the person opened** (decisions/2026-12-18-mac-chromium-hosting.md): its show fails "already open
  outside Margin" and Settings › Browser offers Quit. Safari's restart question (margin-core session/restart.rs)
  could cover them too: Restart Chrome, Margin starting it again with no window of its own.
- **A Chromium profile per space on the Mac** (decisions/2026-12-18-browser-settings.md): spaces name none, so every
  Chrome item opens in the first copy linked. Windows learns each copy's folder (host/browser_start.rs); the Mac could
  too, and the space editor could offer the browser's profiles.
- **A Safari main window given up as lost** (decisions/2026-12-20-safari-main-window-relearn.md): its copy can't close it by
  its dead id, so after six asks the engine presses its own close button (2026-12-24). A split's show makes a lost window again
  too (2026-12-25). Check on the real screen: a moved main page found again by elimination after the
  copy restarts.
- **A crash or a power cut leaves Margin's Desktop** (decisions/2026-12-23-own-desktop.md): nobody takes it away until
  Margin is opened again, which uses it, and removes it as it closes. (The Dock is given back at once, by a second process:
  `DockKeeper`; not after a power cut, until Margin's next start.) Why that process
  leaves the Desktop: decisions/2026-12-24-last-small-things.md.
- **A System Settings dialog left open flashes over a split** for about 70 ms at the end of a swipe back to Margin
  (2026-12-24): once its Desktop was seen, macOS 27.3 has such a sheet on whichever Desktop is shown, over Margin's page until the
  split is brought in front.
- **Mission Control opened by its key, with an app shown,** has Margin's plain ground behind the windows for its first 0.3 s,
  then the desktop picture at once: macOS takes a transient window away only then. With the fingers it fades.
- **macOS's number for Margin's Desktop** is still seen in Mission Control for two or three frames as the gap between two Desktops
  passes the name, and 0.3 s when it's opened by a corner of the screen or its icon
  (decisions/2026-12-24-mission-control-at-rest.md).
- **A hosted app that puts in its own toolbar** has its three buttons seen until they're read at their new place: about two frames
  after a press since 2026-12-24 (decisions/2026-12-24-small-leftovers.md), up to 1.5 s after a key or a menu does it.
- **The buttons' cover takes the mouse, not the keys** (decisions/2026-12-23-buttons-and-corners-covered.md): Full Keyboard
  Access can still reach a hosted app's three buttons under it.
- **"Open Link in New Tab" in Chrome's, Edge's and Brave's own menu**, a form sent to a new tab, and a page's `window.open` during a
  ⌘-click still show that browser's own window for about 0.2 s, and in Brave bring its last windows back
  (decisions/2026-12-27-a-pages-new-tab-in-chromium.md). Any other new tab no longer does.
- **The browser's own window at ⌘,**: seen for about 50 ms before its settings are in Margin's small one (Brave, 2026-12-27; Chrome's way is the same).
- **The browser's find bar (⌘F) is half under Margin's toolbar** in Chrome and Brave (seen 2026-12-27, older). Margin's own, or the page lowered while it's open.
- **Brave, not done** (decisions/2026-12-27-brave.md): the first press of an extension in a run leaves an ordinary Brave window behind Margin; Beta,
  Nightly and Origin aren't hosted; the list there of what wasn't tried.
- **Margin starts on an empty New Tab** when the page shown last was Chrome's, Edge's, Brave's or Firefox's; Safari's and an app come back
  (`last_item` in app/shared/core/src/session/start.rs: Safari's only, for now; seen 2026-12-28).
- **The space's colour panel after its picture chooser is cancelled**: Escape goes to the page, so only Done closes it (2026-12-28).
- **DuckDuckGo** (decisions/2026-12-27-duckduckgo-not-yet.md): look again if it lets people load extensions, or lists Margin's.
- **The Swift unit runs leave empty settings files** in `~/Library/Preferences` (`margin-private-calls-tests-*`, `margin-safari-bare-tests-*`, `margin-tests-*`;
  2,865 on 2026-12-28): each test's own suite should be taken away with its file at its end.
- **The pane with the keys throws a shadow on a pane lower in order** (measured 2026-12-24: 13 % darker at that pane's edge,
  gone 35 points in; the panes without the keys: none to be seen). Why it's left: decisions/2026-12-24-small-leftovers.md
  and decisions/2026-12-24-last-small-things.md.
- **A page keeps its keys only by taking them back** as the last of a split's apps hides (Stage Manager on, apps with a Dock icon,
  decisions/2026-12-24-a-splits-apps-hide-in-turn.md): they're away for about 50 ms, 0.45 s after the switch.
- **Not tried yet, of 2026-12-24's changes:** a click on a real notification from Margin's Desktop.
- **With public calls only** (`MarginPublicOnly`) a preview card over a page beside an app is behind that page for about 0.13 s.
- **The real-screen suite still expects full-screen tiles** (`npm run test:screen`, tools/screen-tests/): its scenarios judge
  Spaces, tiles and parked Spaces that aren't there any more, so a red run says nothing of the windowed design (`ordersOut-after`
  even expects the opposite of what's decided now). Until it's brought over, TESTING.md "Windows on Margin's own Desktop" is
  the check by hand.
- **A link's small window is dragged by the bar around its field only** (seen 2026-12-25): the field is nearly as wide as the bar, and a
  press on it copies the link. It could drag too, once moved a few points.
- **With public calls only, Margin opened over another app's full screen** had its base on the person's Desktop and its panel not
  (once, 2026-12-25; nothing of the system's says there which Desktop a window is on). Left there: that mode stands in for calls macOS still has.
- **Firefox (decisions/2026-12-26-firefox-pages.md, 2026-12-26-firefox-add-on-signed.md):** the signed add-on in a release, and one
  that updates by itself; "Open Link in New Tab" of its own menu, whose ordinary window stays under
  Margin's; Windows and Linux.
- **A new person's first look at Margin.app is an empty dark window** (seen 2026-12-26): its sidebar starts hidden, as SPEC.md says for a
  new space, so the first space's naming card isn't seen. To decide: the sidebar shown at the very first start.
- **A double-click on the sidebar's empty part with a menu open elsewhere** closes the menu and opens the command bar (seen 2026-12-26,
  Arcadia and the looks on it): the first press closes the menu, and the pair still counts.
- **Two of the new themes carry another's name** (One UI, shadcn: decisions/2026-12-26-thirteen-looks-on-arcadia.md): settle their names
  before a release.
- **A closed folder's card** (decisions/2026-12-27-a-folders-card.md): a pin with no tab open shows its site, not when it was last used
  (the library keeps no such time).
- **A split among the pinned tabs, or in a folder** (Arc's; decisions/2026-12-27-a-splits-row-as-arcs.md): the library's record has the
  fields (`pinned`, `folderId`, `pos`), nothing sets or draws them yet.
- **A preview card closes in the panel's colour, not its page's** (decisions/2026-12-27-the-preview-card-without-a-bar.md): a dark page's
  turns light for the 0.15 s it takes. The extension would have to say the card's colour, as it does a tab's (`toolbarTint`).
- **After Margin ends by itself** the next one quits the apps it had opened (`HostEngine.recover`), Safari with its pages among them, and
  ends again after a minute with nothing open (seen 2026-12-27, decisions/2026-12-27-never-ask-margin-about-itself.md). It could take
  them back in place, and stay open. To decide.
- **Small things left of a switch between spaces** (seen frame by frame, decisions/2026-12-27-the-next-space-in-its-own-theme.md): from
  Settings to an app, "Opening …" is white for two frames before the app fades in (within one theme too); from an empty space with no
  background to a split in another theme, the line between the panes has its colour at once, not with the slide; to a split, a 1 px line at that
  gap's left edge stays 0.2 s after the landing; a swipe to a space with Settings in front, turned back within half a second, shows Settings
  once more for a frame.
- **A theme from somebody else drawn in the store** (decisions/2026-12-27-theme-drawings.md): Margin for Windows has no store of them yet
  (its host would answer `theme.package`), and in its engine a theme that only asks `prefers-color-scheme` would be drawn in the system's.
