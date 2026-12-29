# Link routing: links from other apps through Margin (2026-11-30)

Tirth's "air traffic control". Link Rules (DECISIONS.md "Link Rules", the library's `airTraffic` collection, a rule = a
site pattern → a space) already route a new tab opened inside Margin: the library's `newTab` puts an address that
matches an enabled rule in the rule's space. Links clicked in other apps (Mail, Slack, Messages, Notes) never reach
Margin: they go to the Mac's default browser, Safari. This makes Margin able to be that default browser, so every
outside link comes to Margin and the same rules decide where it lands.

## Decided (Tirth, 2026-11-30)

- A link no rule matches opens where it was opened from: an outside link, in the space of the Margin window in front.
- A rule picks a space only: the space's own profile (and browser) is the link's, as for any item of that space.
- A link a rule moved to another space says so: a short notice in the theme, "Opened in Work (a link rule for
  github.com)", with **Open Here Instead** (the item moved to the space it was opened from, shown there) and OK. A link
  opened where it was opened from says nothing.
- Margin as the default browser: asked once (a notice after the start, while Margin isn't the default), and a switch in
  Settings › Browsing, "Open links from other apps in Margin", that shows and changes macOS's own setting (macOS asks
  its own confirmation). Turned off: the browser that was the default before Margin is again (kept as Margin becomes it),
  Safari where there was none or it's gone (2026-12-28).

## The shape (where each part goes: docs/CORE-REFACTOR.md)

**margin-core** (the rules, one copy for the Mac and Windows):
- `openLink` (session/requests.rs, a flow beside `openApp`): an `http`/`https` address only (anything else refused
  and noted); the front Margin window (none yet: the link kept, at most 20, and opened in the first window that opens,
  `windowOpened`, after the item it shows again: one copy of that rule for both OSes); the rule it matches (the library's `routeUrl`); the library's
  `newTab` for the window (which applies the same rule); when the rule's space isn't the window's, the notice
  (`hostNote` `link-routed`: the space's name, the rule's pattern) and the item kept as the one the notice is about.
- `linkHere` (session/ui.rs, the notice's Open Here Instead): that item moved to the space it was opened from
  (`moveTabToSpace`) and shown in the window; nothing when the notice is about no item any more.
- The ask-once rule for the default browser: asked when Margin isn't the default and it was never asked
  (`defaultBrowserAsked`, a lasting setting), at most once per start.

**Mac** (mechanism only):
- Info.plist (scripts/make-xcode.sh): `CFBundleURLTypes` for `http` and `https` (role Viewer) and `CFBundleDocumentTypes`
  for HTML, as a browser declares them, so macOS lists Margin as a web browser.
- AppDelegate `application(_:open:)`: Margin's window shown (which makes the session), each `http`/`https` address
  handed to the shell, which hands it to the session's `openLink`; the core keeps it until the window's opened. The
  shell's own `linksWaiting` holds only what comes before the session is made (the first run's setup window).
- The default browser read and set through `NSWorkspace` (`urlForApplication(toOpen:)`,
  `setDefaultApplication(at:toOpenURLsWithScheme:)` for `http` and `https`).

**Windows** (mechanism only, app/platforms/windows/src/browser.rs; 2026-12-03):
- Registered for this user at every start (HKCU, no installer yet), rewritten only where it differs, Windows told only
  when something was written: the `MarginURL` class (`"<margin.exe>" --link %1`), Margin under
  `Clients\StartMenuInternet` with `Capabilities` (`URLAssociations` for `http` and `https`; no file types: the Mac,
  which can't leave them out, opens an HTML file in the browser chosen in Margin) and its line in `RegisteredApplications`, so Settings › Apps › Default apps lists it.
  `UserChoice` is never touched. A test run registers under its own key (`MARGIN_TEST_RUN_KEY`), never the person's.
- The address: everything after `--link `, taken from the whole command line (`GetCommandLineW`), never split into
  arguments, as Chrome's `--single-argument` (args.rs `link_of`): an address holding `"` can't add flags of its own.
- Margin running: the new launch waits for the running Margin's ready event (`Local\Margin-Ready-<SID>`, set once its
  message window takes messages, at most 30 s), hands the address over (`WM_COPYDATA`, Margin's tag, at most 32 KiB;
  a sender outside the session or another tag dropped without a word) and exits; the running Margin shows its window
  and calls `openLink`. Not running: the launch is Margin, and its link waits in the core for its window.
- The default browser read as Windows says it (`AssocQueryStringW`: `https`'s class is `MarginURL`), at the start and
  when Margin comes to the front. Windows lets only the person choose it: the switch and the question's Use Margin
  open Margin's page in Settings (`ms-settings:defaultapps?registeredAppUser=Margin`, Set default); off opens Default
  apps, to pick another browser.

**Page** (app/shared, the themes): the two notices' words (extension/shared/notices.ts `link-routed`,
`default-browser`, its `{how}` by the OS), their buttons' answers (app/shared/host/overlay.ts `local`), the Settings
switch (app/shared/ui/settings-form.ts, its help by the OS).

## Not looping

Margin never opens a web address through the system: its app launches are of app bundles (Windows: AppsFolder ids),
its own pages load only `overlay.html` (MarginWindowController's navigation policy), and web items open in Safari
(Windows: Chrome and Edge) through Margin's own copy. So a link that reaches Margin never goes back to the default
browser, which is Margin. The one way round on Windows, a Start menu entry that is an internet shortcut (a `.url`)
picked in Margin's palette, reaches Margin once through Windows and opens as a web item: one hop, no loop.

## Reopening an outside link (2026-12-11)

On the quick-window path the core checks the latest matching window in that profile and space. The extension
compares the requested address with the current or pending URL of its tracked tab in the same window.
A match raises the window without navigating. If the tab moved on or the window is gone, normal opening continues.

## Where an outside link opens: the card or a quick window (2026-12-05)

Tirth (2026-12-05): "quick window should work when someone clicks on a link from outside of Margin, but let's say if an
app is open inside Margin, we should just show peek instead." Studied against Arc's Little Arc (Arc 1.174.3, on this
Mac; Arc's names never in the product).

**The rule (margin-core session/links.rs `link_way`, one copy):** the platform says, with each link, where the person
was (`front`: `margin` or `elsewhere`; nothing said: as before) and the display area they're on (`area`: only a
platform that makes quick windows gives one). The space is chosen as before (a link rule's, else the front window's,
else that of the item it shows), and with it the profile (that space's).

| Where the person was | Margin's window shows | The link opens |
|---|---|---|
| In Margin (its window in front, the app or page it shows active; on macOS 27, where Margin has a Desktop of its own: that Desktop shown, whichever app is in front there) | an item | **the preview card** over it (PEEK-SPLIT.md §2), its Expand into the chosen space; Esc, ⌘W, a press around it close it |
| In Margin | its launcher (nothing hosted) | a new item there, as before |
| Elsewhere (another app, on another Desktop) | anything | **a quick window** where they are, when the chosen space's browser can make one and its copy is linked |
| Elsewhere, Margin hidden or with no window open, on its own Desktop otherwise | | Margin's window, with a new item (2026-12-23: macOS shows a hidden browser again itself as it hands it a link) |
| Elsewhere, no quick window possible (the copy refused or isn't linked; Windows) | anything | a new item in Margin's window, shown, as before |
| Margin not running (the link starts it) | | as before: Margin's window opens with the link (decided: "A link that starts Margin" below) |
| Quick windows turned off (Settings › Browsing) | anything | a new item in Margin's window, shown, as before |

A rule's space, where the card or quick window opens, says nothing more (no `link-routed` notice): the card's Expand
and the quick window's button name where it goes.

**Little Arc, measured (2026-12-05, a 1512×982 display, the menu bar 33 pt):** an ordinary window (window layer 0:
never above other apps' windows; it goes behind them like any window), on the Space the person is on, made focused,
1185×819 at (103, 53) of the 949-pt visible area (78.4% of its width, 86.3% of its height, a third of the spare width
to its left, 20 pt under the menu bar), the next one 30 right and 25 down, every one the same size (none remembered in
Arc's defaults). Its one bar, 47 pt: the traffic lights, a field with the profile and the page's host, then the
extension and copy-link buttons, and **Open in ⟨space⟩ ⌘O** with a menu of the other spaces. Several can be open.

**The quick window on the Mac (mechanism: background/quick.ts, the Shell's LinkFront.swift):**
- **Where the person is:** Margin is "in front" when one of its windows is visible on the active Space and the app the
  person was in is Margin or an app Margin shows there (its visible hosts' processes). LaunchServices makes Margin the
  active app before it hands the link over (measured: Margin activated 33 ms before `application(_:open:)`), so the app
  the person was in is the one active before that activation, as long as nothing was pressed or typed in Margin since
  (`LinkFront`). The display is the one under the pointer (a link is clicked where the person is): its visible area,
  top-left origin, as the browsers' window bounds are.
- **Made:** margin-core's `quick_rect` (Little Arc's share and place of the visible area, at least 420×320, never past
  it; each further one a step right and down, back to the first place when a step would leave the area) asked of the
  profile's copy (`hostQuickWindow { quickId, url, left, top, width, height, title }`): `windows.create({ url, focused:
  true, type: 'normal', left, top, width, height })`, so Safari makes a normal window on the current Space. Margin's
  window isn't shown, nor Margin's Space. (With Stage Manager on, macOS puts it right of its strip: asked at x 103, it
  was at 221 on the real Mac.)
- **With a Desktop of Margin's own (2026-12-23; decisions/2026-12-23-own-desktop.md):**
  - LaunchServices makes Margin the active app 30 to 53 ms before it hands the link over, and macOS stays on the person's
    Desktop. Margin goes to its own as it becomes the active app, so it waits a tenth of a second for a link first
    (`MarginWindows.unlessLink`).
  - What Margin holds is kept on its Desktop, Safari too: a quick window would come up there. As long as one is on its way
    or open, Safari is on none in particular (`HostEngine.roam`); a page opened in Margin meanwhile waits until its Desktop
    is shown.
  - The bar is a window of Margin's on the person's Desktop. Gone to that one by a swipe, macOS took Margin's panel and the
    strips at the display's top along, over the windows there: they're above the ordinary level, and those float over the
    Spaces. They belong to Margin's Desktop as ordinary windows do while a quick window is open
    (`MarginWindowController.floats`); Mission Control on Margin's Desktop then shows them as windows of their own.
  - Margin hidden, or its last window closed, while a quick window is open: the quick window stays. An app hides as a whole, so
    Safari isn't hidden with what Margin holds until the last quick window is closed (`HostEngine.goAway`), and Margin's
    Desktop stays, empty, with Safari's other windows on it (`MarginWindows.holdAway`).
- **In front:** a Safari Margin started has no Dock icon, and its new window, focused or not, stays behind the app
  that was in front (with Stage Manager, in its strip); Safari activated then would take the person to its main window,
  in Margin's Space (both seen on the real Mac, 2026-12-05). So the core says back where Safari put it, and the shell
  makes that window Safari's main one (Accessibility: raise, main) before activating Safari (`LinkFront.front`).
  Without Accessibility, or the window not found: left where Safari put it, and the app the person was in given the
  front back that the link's open took from it.
- **The copy starting again:** Safari 27.2 starts the extension's background again as Margin becomes the active app
  (as a link's open makes it), and every window and tab gets a new id then (issue #124). The core asks once more, with
  the same id, once the copy links again (at most `QUICK_RELINK_WAIT`, 6 s, a cap: the link is the event; one took 4.1 s on the real Mac); the copy
  keeps its quick windows in the session's storage and finds them again by their page (the one tab at that address
  alone in a window Margin doesn't host), so a second ask answers the window made already, never a second one.
- **Kept on top:** not kept above other apps: as Little Arc, an ordinary window, behind whatever the person brings in
  front after it.
- **Told apart from the person's own Safari windows:** only the copy knows it, by its window and its tagged tab
  (`quick:<id>`, never a library item's tag). It's never one of Margin's hosted windows (not `madeForApp`, not in the
  core's `safari_windows`), so the engine never places, parks, covers or closes it, Margin's page features never run in
  it (the copy's `hostedWindow` is false), and the restored-window sweep (session/restored.rs) only runs at a profile's
  first link of a Safari run, before any quick window. A copy started again forgets it: from then it's the person's.
- **Its chrome: Margin's own bar (Tirth, 2026-12-05), Little Arc's**, laid over Safari's title bar and toolbar (their
  height read by Accessibility: 52 pt on Safari 27.2; 32 once Margin has taken the toolbars out of Safari's windows, all at
  once: read again then) in a panel of Margin's (QuickBar.swift), drawn by the theme's
  `quick-bar` part (themes/README.md; Margin's own when a theme has none): its window's three buttons, a field with
  the profile and the page's host (a press copies the link: "Copied" for a moment; a drag of it moves the window, as the
  rest of the bar does), **Open in ⟨space⟩ ⌘O** and a menu of the other spaces. In Arcadia it's Little Arc's as measured
  (decisions/2026-12-27-little-margins-bar.md): in that space's own colour or background, and the menu, every space, typed
  in: the bar's panel is key while it's open, Margin never the app in front, and Safari has the keys back after. What it shows and does is the core's (session/quick.rs `quick_bar`, `quickBar` pushes; its
  presses `quick.open`, `quick.close`, `quick.copy`); minimize and zoom press Safari's own window buttons (Accessibility).
  Zoom is Safari's own full screen: the bar hides there and the window is Safari's until it's back. ⌘O is Margin's only
  while a quick window has the keys (core shortcuts.rs `guards_quick_keys`: Safari's own Open File… everywhere else);
  ⌘↩ in its page too. Every other key is Safari's (⌘W closes it as Safari does). Safari's toolbar button of the
  first build (`action`) is gone.
- **Kept on its window** (the follower, research below): every millisecond while the window moves or may be about to (30 times a
  second while it's still, 4 while it's hidden: `QuickBarPace`) the window's composed transform
  (`SLSGetCatenatedWindowTransform`, row 46 of PRIVATE-APIS.md) is the cheap gate; only while it changes is the
  window's drawn box read (the window list) and the bar's own transform set to lie over its top at its scale
  (`SLSSetWindowTransform` on Margin's panel, row 47). Moved by a drag of the bar (Accessibility moves the window: 1.6 ms
  a step on Safari 27.2, the bar following it; the next drag starts from there), brought in front by a press on the bar (its
  app, then its window raised; not by its own three buttons, nor with ⌘ held), resized by Safari's own edges (the bar laid out again), sprung into
  Stage Manager's strip and out (the bar on its thumbnail, taking no press there), covered by other apps (an ordinary
  window, ordered just above Safari's, and again for about a second after a press or another app in front: Safari raises
  its window a moment later), hidden with it (minimized, its app hidden, another Space, full screen, closed) and back
  with it. Out of Mission Control and the window cycle (`transient`): Mission Control shows the Safari window
  with its own toolbar. Without the two calls: the bar hides while the window's box isn't its size (Safari's toolbar
  shows through a spring) and comes back once it is.
- **Never the host's:** its window's number is told to the host engine as it's found (Stage Manager may have moved it:
  the app's window of that size, the newest), and until then, from the link's handing over (15 s at most), the engine
  adopts no window and parks no new window as a waking profile's (the real Mac: made Safari's main window, the quick
  window was taken as the hosted item's replacement, and once parked as a wake's window). The core's quick set is
  exactly the bars' windows: a number joins it as its bar is made and leaves it as the core drops the bar or the bar
  reads its window gone; no window is taken for one on its way, and the core never takes a hosted window, a strip, a
  tiny or a woken window for one, whatever the set says (the real Mac, 2026-12-05 17:20: taking every window Margin
  didn't host for one on its way made the hosted window's full-screen toolbar, and other apps' strips, the person's;
  put away to the Desktop, the hosted window went with it and out of full screen).
- **One page:** a link its page opens in a new tab becomes its page, the one before closed (as the card's).
- **Open in Margin** (core `quick_expand`): a new item of its space at its page now, its tab moved into the profile's
  main window as that item's (`hostPromoteQuick`: `tabs.move`, no reload; the quick window closes with its last tab),
  shown in Margin's front window, Margin made the active app. With Margin hidden, or its last window closed, that window comes
  first (`Shell.windowForQuick`). No main window of that profile yet: the item opens at its address there (a load) and the
  quick window is closed (`hostQuickClose`).
- **Closed:** Safari's close button or ⌘W; its copy says so (`quickClosed`) and the core forgets it. The app the link came
  from is in front again, or the one whose window lay behind it (2026-12-23): Safari stayed the front app with no window
  there, its others Margin's pages on another Desktop.
- **Never broken:** a copy that can't make it (refused, not linked) leaves the link to Margin's window, as before; the
  core says the way back to the platform (`openLink`'s reply `way`), which shows Margin's window for anything but
  `quick`.

**Windows (Chrome, Edge):** the rule is the core's, but the platform passes neither `front` nor `area` yet, so a link
opens as before. Its items are popups already (a quick window there would be a popup at `quick_rect`, its Open in
Margin the same `hostPromoteQuick`, made `inPlace` as the card's Expand is): later, with the Windows session.

**Turned off:** Settings › Browsing › "Open links from other apps in a quick window" (on unless turned off; Margin.app
on the Mac only: `features.quickWindows`): off, a link from elsewhere opens in Margin's window, as before (core
session/quick.rs `QUICK_SETTING`, read with each link).

**A link that starts Margin (not running), or reaches a Margin started at sign-in and never opened: Margin's window, as
before, decided (2026-12-05).** A quick window there would need Margin's session (where the rule runs, made today with
Margin's window) started without its window, Safari started with no Dock icon and hidden, and its copy linked before the
ask: a cold Safari's copies linked in about 12 s on the real Mac (MARGIN-APP.md, 2026-11-15), so the window would
come seconds after the click, by a start path nothing else uses. Margin's window opening with the link shows the person
something at once; revisit with a windowless start of the session.

**Not yet:** Windows (above).

## Margin's bar over the quick window: built (2026-12-05, after the research below)

Tirth asked for more research before giving up on the bar; the follower (below, "Following the spring") was proven in
the lab and on real Safari, and built. Measured on this Mac (macOS 27.2.1, Safari 27.2, Stage Manager on), the bar's
box against where it should be (the top 52 pt of the window's drawn box, at its scale), every 4 ms:

| | samples | median | 90th | worst | over 5 pt |
|---|---|---|---|---|---|
| Spring into the strip (3 runs) | 390 each | 0.4 pt | 1.0 pt | 66-82 pt | 26-27 (7%) |
| Spring out of the strip (3 runs) | 372-389 | 0.0 pt | 0.9-2.0 pt | 49-84 pt | 19-31 (5-8%) |
| A drag of the bar (60 steps) | 332 | 0.0 pt | 0.0 pt | 2 pt | 0 |

The misses are the spring's first frames, when the window moves most between two of the window server's frames (the
bar a frame behind); at rest, in the strip and after each spring it's exact. Two quick windows at once: each bar just
above its own window. Mission Control: the window alone (the bar is `transient`), the bar back after. The lab's
recordings (stand-in windows) put the bar within 1-3 px of the window's top in most frames, a few frames 10-17 pt off
at a spring's start.

## Margin's bar over the quick window: what was measured (2026-12-05)

Tirth chose Margin's own compact bar (Little Arc's: close, the profile and host, Open in ⟨space⟩ ⌘O with the other
spaces) over Safari's toolbar. It needs the quick window to feel like one ordinary window: moving and raising together,
covered by other apps, in Stage Manager, Mission Control and ⌘-Tab as one. Nothing reached it:

| Mechanism | What happened | Verdict |
|---|---|---|
| Margin's bar joined to Safari's window by the window server (`SLSAddWindowToWindowOrderingGroup`, `SLSAddWindowToWindowMovementGroup`, then `SLSMoveWindowWithGroup`, `SLSOrderWindowWithGroup`) | across two processes every call returns 0 and nothing follows: the other process's window moved 40 pt and raised, the bar stayed (both ways round: bar as parent, bar as child); in one process the same calls move both | dead: windows of two processes can't be grouped |
| Margin's bar window kept on Safari's toolbar by Margin (AX moves, the app's activation, a press, AX main/focused window) | a drag of the bar moving the other window by AX: 12 of 418 samples (4 ms) a step apart, at most 4 pt (AX move 0.4 ms on the stand-in). **Stage Manager (on here, used daily):** every switch to another app sends the window to the strip and every switch back grows it out again, a 0.6–0.7 s spring (its top moving about 20 pt a frame at the start); the bar isn't moved with it, whatever its collection behaviour (`canJoinAllApplications`, `auxiliary`, `transient`); kept in step it either hides for the spring (Safari's toolbar shown, then the bar over it) or chases it a frame or more behind (about 20 pt). Mission Control and the strip show the window without the bar (a `transient` bar) | fragile: comes apart on every app switch with Stage Manager; not shipped |
| One window: Safari's window in its own full screen (no toolbar), sized by its Space's reserved edges and made a member of the desktop Space (memory "floating-pane-windowed") | one window under Stage Manager, but: a full-screen entry per quick window (the screen left for its Space once, seen 2026-11-14), moved and sized only through its reserved edges (each change crossfades: no drag), its own full-screen Space listed in Mission Control while it can move, and Margin's bar would have to be drawn inside the page, over its top (the page box is gone) | not built |
| Both windows in a private Space of Margin's | the Space is drawn as one layer above every app's windows: never covered by another app (not an ordinary window); the 2026-11-12 input repairs | ruled out |

First verdict (superseded the same day by the follower, "built" above): keep Safari's toolbar. The table's second row
missed what the follower does: a frame change can't keep up, but the window server's own transform can.

