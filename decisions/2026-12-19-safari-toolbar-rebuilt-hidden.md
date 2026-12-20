# A Safari window already in full screen loses its toolbar for good when Safari rebuilds it from a saved "hidden" (`feat/arcadia-library`, 2026-12-19)

This follows [Margin's own full-screen entries leave no moment to take Safari's toolbar off](2026-12-19-safari-toolbar-entry-unreachable.md). That route needed a press timed to a window's entry into full screen, and Margin's entries leave no such moment. Asked for a way that works at any time, more routes were looked at on macOS 27.3 (Safari's code, AppKit's, a test app of our own, then Safari outside Margin and inside it). Nothing was changed in Margin.

## Found: a rebuilt toolbar takes its shown or hidden state from the saved setting

- **Where Safari shows a hidden toolbar again.** Only `-[BrowserWindowController windowDidLoad]`, through `_ensureLocationBarIsVisibleIfWindowIsNotInFullScreen`. It runs once, when a window is made.
- **Where Safari makes a new toolbar for a window that already exists.** Only `-[ToolbarController _rebuildToolbar]`, called by `setTabBarStyle:`, that is, View › Tab Layout. It detaches the window's toolbar and attaches a new `NSToolbar`, which reads its saved configuration. If the saved configuration's `TB Is Shown` is 0, AppKit's `_setConfigurationFromDictionary:…` hides the new toolbar with `setVisible:`, and nothing in Safari shows it again.
- **Safari's full-screen state doesn't matter.** This works on a window that is fully in full screen (state 3), the state where View › Always Show Toolbar in Full Screen only flips auto-hide. There is no race.
- **One switch rebuilds every window.** Switching View › Tab Layout to another layout and back (Compact → Separate → Compact) rebuilt the toolbars of all of Safari's windows at once. Tab Layout ends where it began.
- **The saved setting can come from launch arguments.** NSToolbar reads `NSToolbar Configuration <identifier>` from standard user defaults, so the argument domain wins over Safari's saved value: `-"NSToolbar Configuration BrowserToolbarIdentifier-v6" '{…;"TB Is Shown"=0;}'`. Tested in a Safari launched with Margin's arguments plus one such argument per identifier:
  - the window loaded with its toolbar (Safari's `windowDidLoad` showing it, as expected), then entered full screen;
  - after the two Tab Layout presses, its 52-pt toolbar window was gone;
  - nothing was written to Safari's preferences: every saved `TB Is Shown` stayed 1, `TabBarStyle` was back at 1.

## What the window is like afterwards

Read from the window server every 15 ms, Accessibility and screenshots, in Safari on its own (one window) and in Margin (a three-pane split):

- **No toolbar.** The 52-pt toolbar window is replaced by the 32-pt title strip at alpha 0, the same as a popup window's. Accessibility lists no `AXToolbar`.
- **Nothing comes down.** Print (⌘P) opened its sheet and the strip stayed at alpha 0 the whole time. ⌘S opened Save. ⌘L showed nothing.
- **The switch itself shows nothing.** During the two presses, the page windows kept their frames and no window of Safari's showed above alpha 0. The old toolbar windows stayed off-screen (y −18 or above) until they were replaced, about 0.2 to 0.5 s after the press.
- **The keys stay on the page.** The focused element was the page's web area before and after both presses.
- **It lasts.** A window that left full screen kept no toolbar as an ordinary window (title bar only), and had none when it went back into full screen.
- **It can be undone at any time.** In Margin, saving `TB Is Shown` = 1 again and switching Tab Layout twice brought all three panes' toolbars back as before.
- **Escape leaves full screen.** It does so with or without the toolbar (tested both ways), so this route doesn't change it.

## What Margin would have to do

- **Pass the arguments.** One `-NSToolbar Configuration <identifier>` per identifier Safari 27.3 can use (`_toolbarIdentifierForBrowsingMode:profileServerID:`):
  - default profile: `BrowserToolbarIdentifier-v6` (Compact), `BrowserStandaloneTabBarToolbarIdentifier-v4` (Separate), `BrowserVerticalTabBarToolbarIdentifier-v2` (Vertical);
  - private browsing: `PrivateBrowsingCompactTabBarBrowserToolbarIdentifier-v3`, `PrivateBrowsingBrowserStandaloneTabBarToolbarIdentifier-v3`, `PrivateBrowsingVerticalTabBarBrowserToolbarIdentifier-v2`;
  - each other profile: `ProfileCompactTabBarBrowserToolbarIdentifier-v3-<server id>`, `ProfileStandaloneTabBarBrowserToolbarIdentifier-v3-<server id>`, `ProfileVerticalTabBarBrowserToolbarIdentifier-v2-<server id>`.
  - Each value is the person's saved configuration for that identifier, with `TB Is Shown` = 0. This keeps their toolbar items: Safari saves the whole configuration when it shows a new window's toolbar, so an argument without their items would replace them with Safari's defaults. Where nothing is saved, `{"TB Is Shown"=0;}` is what Safari would use anyway.
  - The saved configurations and the profiles' server ids come from Safari's files, which Margin reads only with Full Disk Access (`SafariProfiles.swift`). Without that permission Margin keeps today's auto-hidden toolbar.
  - The keys found in this Mac's preferences are older versions (`-v1`, `-v2`, `-v3.1`); the other profiles have no entry under the current names yet.
- **Rebuild after each window arrives.** A new window loads with its toolbar (Safari's `windowDidLoad`), so after Safari's main window at launch and after each new pane settles in full screen, Margin presses View › Tab Layout to another layout and back, through Accessibility as it presses View › Show Sidebar. Until then the new window has today's auto-hidden toolbar. This writes `TabBarStyle` twice through Safari; if Margin stopped in between, the person's Tab Layout would be left changed, so Margin would note the layout it started from and put it back.
- **Margin's own reads of the toolbar.** In Margin the 32-pt title strip sits at each pane's top edge. Margin's sheet watcher (`toolbarWindow`, `toolbarOut`, `chromeTicked` in `HostEngine.swift`) took it for a toolbar that had come down and laid its own title header over two panes. These reads would need to tell the strip from a toolbar, and would need another sign of a sheet than the toolbar coming down (Accessibility's `AXSheet`, or the sheet's own window).
- **Lost with the toolbar, as with a popup:**
  - the extension buttons Margin lists and presses through Safari's toolbar (`SafariChrome.swift`, `toolbarPins`);
  - the site-settings tools Margin presses there;
  - Safari › Settings for (site)…, whose popover anchors to the toolbar.

## Routes that don't work

- **AppKit's toolbar sync** (`NSToolbarSynchronizeConfiguration`). With it on, a changed saved configuration is applied to live toolbars (`-[NSToolbar updateConfigurationIfEnabled]`, through `NSSynchronizedDefaults`), from another process too. It sets a flag that makes `_setConfigurationFromDictionary:` skip `TB Is Shown`. Tested in a test app of our own: the toolbar stayed shown.
- **AppKit's `toggleToolbarShown:`.** It would hide the toolbar in any state (and, with ⌥ held, every toolbar with the same identifier), but nothing outside Safari can send it: Safari's menus use its own `toggleLocationBar:`, and Safari's own path (`_toggleToolbarIgnoringCurrentEvent:`) ignores ⌥.
- **The toolbar's Accessibility element.** Only `AXShowMenu`; nothing settable.
- **Safari's other ways to hide it.** `setToolbarsVisible:` is called only for popups and locked private windows; `setDocument:` hides it only for popups; `setToolbarItemsHidden:` hides items, not the toolbar.
- **A press while a window isn't in full screen.** The toggle's menu item is validated again at the end of every full-screen transition (within 0.25 s of leaving it), so no earlier "enabled" state is left to use.
- **App Intents.** Safari.app and its frameworks hold no App Intents metadata.
- **Writing Tab Layout instead of pressing it (a rebuild without Accessibility).** `+[TabsPreferences setTabBarStyle:]` (the menu's and Settings' only way) saves `TabBarStyle` and then calls `updateTabBarLayout` on each window itself; nothing in Safari watches the saved value. In Margin's running Safari, with `TB Is Shown` = 0 saved, writing `TabBarStyle` 0 and back to 1 from outside left all three panes' 52-pt toolbars as they were, 3 s after each write. Pressing the menu straight after, with the same saved setting, took all three off. So the rebuild needs Accessibility: a browser-only Margin without it keeps the auto-hidden toolbar.

## Left open

Building it into Margin: the launch arguments, the Tab Layout rebuild after each window, Margin's toolbar reads, and what replaces the extension buttons and site settings.
