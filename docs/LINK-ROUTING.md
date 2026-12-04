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
  its own confirmation). Turned off: Safari is made the default again.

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
  `Clients\StartMenuInternet` with `Capabilities` (`URLAssociations` for `http` and `https`; no file types, as the Mac
  leaves HTML files to Safari) and its line in `RegisteredApplications`, so Settings › Apps › Default apps lists it.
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

## Later

The quick window (a small preview window for an outside link, docs: memory "peek-quick-window") takes this same entry
point.
