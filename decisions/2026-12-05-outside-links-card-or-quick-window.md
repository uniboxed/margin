# An outside link opens in the preview card while the person is in Margin, else in a quick window where they are (`feat/quick-window`, 2026-12-05)

Tirth (2026-12-05): "quick window should work when someone clicks on a link from outside of Margin, but let's say if an
app is open inside Margin, we should just show peek instead." Design: docs/LINK-ROUTING.md "Where an outside link
opens"; the rule is margin-core's (session/links.rs `link_way`, session/quick.rs), the Mac's part mechanism only.

- **In Margin** (one of its windows on the active Space, Margin or an app it shows there the one the person was in):
  the preview card over the item shown, its Expand into the space the link's rules choose. Nothing hosted (the
  launcher): a new item, as before.
- **Elsewhere:** a quick window where the person is, matching Little Arc as measured on this Mac (Arc 1.174.3): an
  ordinary window (never kept above other apps), on the current Space, focused, 78.4% × 86.3% of the visible area at a
  third of the spare width and 20 pt under the menu bar, each further one 30 right and 25 down.
- **Its page is a real Safari window of the space's profile** (its logins), made by that profile's copy; only the copy
  knows it (its tagged tab), never one of Margin's hosted windows, so the engine never touches it.
- **Its chrome is Safari's own toolbar** plus Margin's toolbar button, enabled only there: "Open in ⟨space⟩ (⌘↩)";
  and ⌘↩ in its page. Safari can't hide its toolbar in a window outside Margin's Space, and a window of Margin's laid
  over it would come apart from it on every raise and move (different processes' windows can't be grouped). Little
  Arc's ⌘O is Safari's Open File…, so the card's ⌘↩ is used.
- **Open in Margin** moves its tab into the profile's main window (`tabs.move`, no reload) as a new item of the space,
  shows it in Margin's window and makes Margin active; with no main window of that profile yet, the item opens at its
  address (a load) and the quick window closes.
- **Where a part can't work, as before:** the copy not linked or refusing, Windows (it passes neither where the person
  was nor a display area yet), a link that starts Margin: a new item in Margin's window, shown.
- **Seen on the real Mac (2026-12-05, Stage Manager on):** Finder in front, a link: a quick window in front on the
  desktop (Safari at x 221, right of Stage Manager's strip, 1185×764), its keys the page's; ⌘↩ in it: an item of its
  space shown in Margin, its page loaded once (the same "loaded at" before and after); with no main window of its
  profile yet, the item opened at its address (a load) and the quick window closed. Margin in front showing an item, a
  link: the preview card over it. Safari 27.2 started the extension's background again as Margin became the active app
  (three asks in four before the fix): asked once more, and the copy keeps its quick windows in the session's storage.
- **Margin's own bar (Tirth's choice, later on 2026-12-05): built,** after a second round of research he asked for.
  First found not reachable (the window server groups no two processes' windows; a bar moved by frame changes comes
  apart in Stage Manager's springs), then reached by following the window's composed transform: every millisecond its
  `SLSGetCatenatedWindowTransform` (read of another app's window, no permission) gates a read of its drawn box, and the
  bar's own `SLSSetWindowTransform` lays it over the window's top at its scale (docs/PRIVATE-APIS.md rows 46-47; without
  them the bar hides through a spring). Stage Manager sets (WindowManager's) can't be joined from outside: per-app
  random window identifiers, a private entitlement for stub windows. Measured on real Safari 27.2 (Stage Manager on):
  drags 0-2 pt; springs median 0-0.4 pt, 5-8% of 4 ms samples over 5 pt at a spring's start. docs/LINK-ROUTING.md has
  the mechanism, the numbers and what was ruled out. The bar is the theme's `quick-bar` part; the rules are the core's
  (`quick_bar`, `quick_press`, ⌘O's `guards_quick_keys`); Safari's toolbar `action` is gone.
- **Found on the real Mac while building it, and fixed:** the quick window, made Safari's main window to bring it in
  front, was taken by the host engine as the hosted item's replacement (and once parked as a waking profile's window):
  the core's kinds now never host a quick window, and from the link's handing over until its number is known the
  engine adopts nothing and takes the app's unhosted windows for quick ones; a copy that starts again under the ask is
  waited for 6 s (one took 4.1 s), not 3; a regular app's panel is swept into Stage Manager's strip as its own (the bar
  is `canJoinAllApplications`); a bar ordered in on the wrong Space comes back to its window's.
- **Turned off in Settings › Browsing** ("Open links from other apps in a quick window", on unless turned off; the
  Mac's own window): then a link from elsewhere opens in Margin's window, as before. The core reads it with each link
  (session/quick.rs `QUICK_SETTING`).
- **A link that starts Margin, or reaches one started at sign-in and never opened: Margin's window, as before
  (decided).** A quick window there needs the session started without Margin's window and a cold Safari's copy linked
  first (about 12 s on the real Mac, 2026-11-15): seconds after the click, by a start path nothing else uses.
- **Windows' CI (test 59, a link from another app with Margin running):** the platform passes neither `front` nor
  `area`, so its links open as before; the check read the item's popup once as its title came, before it was placed
  (passed at 707 ms on main, failed at about 370 ms here): it now waits for it at its place, as the other links' checks do.
- **Open for Tirth:** the bar's look in each theme on his screen; the few frames at a spring's start where the bar
  trails its window (Safari's toolbar can show for a frame or two).
