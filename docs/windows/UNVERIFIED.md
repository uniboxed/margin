# What isn't verified yet

Written against Microsoft's documentation and checked only by compiling for Windows on the Mac (and the OS-neutral
parts, the link's listener among them, by tests on the Mac). One line each: what, why it might be wrong, how to check.
Log: `%LOCALAPPDATA%\Margin\logs\margin.log`.

## Checklist: what only a person on the PC can check (2026-12-04)

Everything else in this file is checked, by the e2e, a unit test or a one-off on the PC, or marked not yet. Each item
below says how; the section named after it has the detail. Settings changed for a check go back after it.

**Your own Edge and Chrome, with Margin's extension installed in a real profile** (the runs use throwaway Edge only:
Edge disables an unpacked copy at its profile's next start, so Margin starting a browser can't be tested that way):
- [ ] Margin starting Edge for a space, steps 1–6: Edge closed; open with another profile; Startup boost on; a profile
  restoring its last session; Margin quit, and ended by force ("Chrome and Edge for the hosted design").
- [ ] The same, and everything else, with Chrome: its copy's hello (`chrome:p-…` in the log), its connector started
  through `cmd.exe` by Chrome, the copy linking again after Margin restarts, a hot key with Chrome in front, Chrome's
  own Start menu shortcut opened from the palette ("The connector and the pipe", "Keys", "--hosted").
- [ ] Items' popups: an item moved from the main window keeps its page (scroll, a typed field); Margin's quit with your
  own Edge window closed, then open; Edge's own popup rules (full screen, `window.resizeTo`, "Open in new window").
- [ ] The card: a real Shift+click in an item's page; a link in the card that opens a tab; the card at quit and after a
  crash; Edge's favorites bar, side panel and vertical tabs with an item shown.
- [ ] Chrome Beta, Dev, Canary, Brave, Chromium, if you want them: install one, open Margin, the link comes up.

**Margin as the default browser** (Settings › Apps › Default apps › Margin › Set default; your browser back after):
- [ ] A link clicked in Mail: Margin comes to the front with the link's item.
- [ ] Default apps lists Margin with its icon, offering http and https; Margin's Settings › Browsing switch opens that
  page and shows on when you come back.
- [ ] An internet shortcut (`.url`) picked in Margin's palette opens once, as a web item; a link from a sandboxed
  (AppContainer) app arrives, or the log says it didn't take it in time.

**Display settings** (Settings › System › Display and Personalization; back after):
- [ ] 100 %, 125 % and 150 % scale: hosted windows at the page area to the pixel, an item moved to a window on that
  monitor, the card's band under the theme's 52 pt bar, the text sharp after a move between scales.
- [ ] Dark mode, then Margin's first launch (a new data folder): no white before the page draws.
- [ ] An HDR monitor: a card's picture of a hosted window looks right.

**By hand and by eye:**
- [ ] Drag Margin by its title area, and across the monitors' edge (Windows' suggested size mid-drag).
- [ ] Drag a tab in the sidebar: as quick as on the Mac (no 40 ms steps).
- [ ] Hold the next-tab key: it repeats at the keyboard's rate.
- [ ] Watch Margin's start and pages opening: no console window flashes.
- [ ] An app that raises itself over Margin's window: at most one frame over it (a 120 fps recording: a camera or a
  capture card).
- [ ] A space's picture from a phone's turned photo, and from a HEIC: shown upright.
- [ ] A real app set to start minimized (a shortcut with Run: Minimized): its card, Show it here.

**Your session and the PC's settings:**
- [ ] Sign out and in with Margin set to open at sign-in: the log says "starting at sign-in".
- [ ] Sleep and wake; Wi-Fi off and on; a VPN: Edge's copy links again (a new `listening on` line if made again).
- [ ] Another keyboard layout (AZERTY): Ctrl+T is the key in the T place of a US keyboard.
- [ ] An app, and Chrome, started as administrator (answering the UAC prompt): never hosted, the refusal in the log.
- [ ] Which program holds Alt+F4: quit Deskflow, then Lenovo's hot key tools, one at a time, starting Margin after each;
  when hosted.log no longer says "Alt+vk0x73 didn't register", that one held it. Then Alt+F4 with a hosted app in
  front: Margin's quit prompt.
- [ ] An hour of normal use with Edge's copy linked: the link stays up, no `socket ended before its hello`.

**Another Windows account** (fast user switching):
- [ ] Each account gets its own Margin (its own `Local\Margin-<SID>`).
- [ ] From that account, Margin's pipe refuses its connector, and its port answers a WebSocket upgrade without the token
  with `403`.

## Questions answered (2026-12-03)

- **An app whose only window opens minimized: answered (2026-12-03), done.** Its card on Margin's page says it's
  minimized, with Show it here when its window can be brought back (not when its app runs as administrator); its app
  is never quit for it. Show it here restores the same window (without activating it) and hosts it. The app shown
  before is parked so the card takes the page area. Checked by the e2e on the PC (56/56): the test app opened
  minimized over another app shown, its card, Show it here pressed, the same window hosted (DECISIONS.md, "Windows: an
  app with only minimized windows, its card and its way back"). **Not yet:** a real app that starts minimized (a
  shortcut set to "Run: Minimized"). The card's words in each theme: checked (below, "The real-PC pass").
- **The budgets' restatement: answered (2026-12-03), done.** §5 now budgets Margin's own share (margin.exe and its
  watchdog: < 150 MB, idle < 0.5 % CPU) and holds WebView2 at its measured baseline as a regression line (< 240 MB
  private in front, < 30 MB working set behind another app, < 1 % CPU at rest); the e2e's `--budgets` fails over either.
  (Below: "The budgets at rest".)
- **Alt+Tab to a hosted app: answered (2026-12-03), done: as it is.** Checked by hand, Alt held through Tabs never
  reaches the hosted app (removing its taskbar button also takes it out of Alt+Tab on this Windows 11); kept so:
  Margin's entry brings it back with Margin. The plan is corrected. (Below: "Alt+Tab".)
- **ApplicationFrameHost restarted: answered (2026-12-03), closed.** The check stays CI-only (#93, merged; it passed on
  GitHub's runner), skipped on the PC since ApplicationFrameHost frames the person's own apps there.

### The Windows work of 2026-12-02 and 12-03

Each item merged to main through its pull request's CI or the Mac gate; DECISIONS.md has the detail.

- **The link checked on the PC:** the socket turns away a wrong token, a missing one and a web page's Origin; Margin
  started again with Edge already open links; the pipe held first still links.
- **The web view's guards and the connector checked end to end:** alert and confirm return at once, the page's
  `connect-src` refuses the web, Nagle is off on every link; Edge starts the connector through `cmd.exe`, and its
  process ends within a second of the copy's reload.
- **The runs' reads checked:** an app with two windows, one opening minimized (never hosted, the question above), a
  single-instance app, and one that refuses to hide.
- **Window keys checked end to end** (Win+Down, Win+Up, Win+D twice). Two placement bugs they found are fixed: a
  maximized window restored learned a wrong minimum size, and a correction held by the loop guard was never made.
- **A hosted window closed by the person:** heard and said in the log; picked again within the 1 s grace, the app is now
  reopened (through the core's own rule, shared with the Mac) instead of being answered "shown" with no window.
- **A switch between hosted apps: 53 ms → 30 ms → 15 ms** (median of 20, the budget is 16 ms). ApplicationFrameHost's
  pids are kept instead of listing every process each switch, and a host Margin itself parked is no longer taken for a
  lost window. The crash marker's write (about 4 ms) stays: each switch really changes it.
- **CI's Mac jobs now run on a self-hosted Mac** for this repository's own pull requests: a runner in its own macOS
  user (#53; DECISIONS.md, "The Mac jobs on our own Mac"). Pull requests from forks still go to
  GitHub's Macs.
- **Not done then:** Chrome (only Edge was used, on throwaway profiles), and anything needing another account on
  the PC. The ApplicationFrameHost restart check (above) merges once its first run on the runner passes.

### The real-PC pass of the day's merged changes (2026-12-03)

The full e2e on the PC against main (b97890ea and later): 56/56, the ApplicationFrameHost restart check skipped as on
every PC run. Throwaway Edge profiles and the run's own test apps only.

- **An app started minimized:** its card, Show it here (the same window restored and hosted, one process), and the
  card that can't bring it back: checked. **Found and fixed (#104):** in Margin's real window the card's words were
  drawn in no theme. The launcher, drawn whenever nothing is hosted, covered the card; and Show it here sat on
  Arcadia's and Material's words. The e2e now goes through each built-in theme in Margin's window (words seen, nothing
  over them, Show it here on top and at least 8 px under them, a picture of each kept with `--keep`); all five read
  right by eye after the fix.
- **Hosted with no arguments, hidden at sign-in, the Settings switch:** checked (the sign-in check starts Margin with
  `--login` under the run's own Run key: its window kept out of sight, shown when opened again; the switch turns the
  registration off and on; Windows' own Startup switch is said, never overridden). **Not checked:** a real sign-in
  (signing out of the PC's session), and the person's own Run key (tests never touch it).
- **A reopen never starts an app Margin started again, its window waited for:** checked (the slow app, its window 3 s
  after its start: started once, hosted when its window comes).
- **After the overlay shell's removal:** open, switch, split (side by side and stacked), Alt+F4 → the quit prompt →
  Alt+F4 quits with every window given back: all checked.

## margin-windows (the Windows layer)

### The link's WebSocket (tcp.rs, margin-core socket.rs)

- **Windows Firewall doesn't ask about a listener on 127.0.0.1.** It prompts for programs that listen on other
  addresses; a loopback-only one shouldn't. Check: the first launch of a fresh `margin.exe` shows no "Windows Defender
  Firewall has blocked some features" dialog; margin.log says `listening on 127.0.0.1:<port>`. **Checked (2026-12-04, the
  PC):** a running Margin's only listener read as `127.0.0.1:<port>` (`Get-NetTCPConnection`), and Windows holds no
  firewall rule naming a Margin program after hundreds of e2e runs from new folders (the prompt, answered either way,
  leaves one).
- **Loopback is reachable by every local user and process, so the token carries it.** Another user's session on the
  same PC (fast user switching, Remote Desktop) can connect to the port; only the token (32 random bytes, in the
  `link`, which only this user's connector gets) lets a socket in. Check: from another user's PowerShell,
  `(New-Object Net.Sockets.TcpClient).Connect('127.0.0.1', <port>)` connects, and a WebSocket request without the token
  gets `403` (margin.log: `socket refused: wrong token`); never a `welcome`. **Checked for this user (2026-12-03, e2e
  "the link's socket turns away…"):** on the real listener, with Edge's copy linked, raw upgrades to its port:
  - no token, and a wrong one of the same length: `403`, `socket refused: wrong token`;
  - the copy's own token with a web page's Origin, and with none: `403`, `socket refused: not from Margin's extension`;
  - never a welcome, and the copy stays linked.

  **Needs a person:** from another user's session (never run here: another account).
- **Antivirus, proxies or "web protection" on loopback.** Some security products inspect or block local HTTP and
  WebSocket traffic, or slow it. Check: with Windows Security (and any other antivirus) on, the link comes up within a
  second of Chrome starting; margin.log has no `socket ended before its hello` lines in normal use; `tick`/`tock` keep
  the link up over an hour. **Checked (2026-12-04, the PC, Defender's real-time protection and network inspection
  on):** 114 kept e2e runs' logs, 544 links (Edge's copy), no `socket ended before its hello`. **Needs a person:** an hour's
  link in normal use (the e2e's are minutes); another antivirus.
- **Chrome's service worker opens `ws://127.0.0.1` with Origin `chrome-extension://<id>`.** Chrome may send another
  Origin from a worker, or none. Check: margin.log says `socket open` then `hello: chrome:p-…`, never
  `socket refused: not from Margin's extension`. Same in Edge (`hello: edge:p-…`). **Seen for Edge** (every Windows
  e2e run since 2026-12-01, `feat/hosted-links`; the e2e's "Edge's copy linked" check, and since 7083acac its socket
  checks: the worker's own upgrade let in, never refused). **Needs a person:** Chrome (its own profile).
- **Nagle off (`set_nodelay`) on the accepted socket.** Check: dragging a tab in the sidebar feels as quick as on the
  Mac (no 40 ms steps); margin.log never says `a connection's Nagle couldn't be turned off`. **Checked (2026-12-03,
  e2e "every link the run made had Nagle turned off", `test/windows-webview-guards`):** never said over a run's links
  (Edge's copy, its restarts, the refused sockets). **Needs a person:** a drag in the sidebar felt by a person.
- **The listener made again.** A bind that fails is tried every second, an accept failing for 5 s makes it again on a
  new port (`listener waiting`, `listener still waiting after 5 s: made again`). Check after sleep and wake, and a
  network change (Wi-Fi off and on, a VPN): the link comes back; a new port's `listening on` line if it was made again.
  **Needs a person:** the PC's sleep and its network changed (never done by a run).
- **The `bye`s on quitting.** Dropping the listener gives queued writes 0.3 s. Check: quit Margin with the copy linked;
  its log says the app said goodbye (the overlay pages' `link: off` at once, not after 6 s). **Checked (2026-12-04,
  e2e, `test/windows-unverified-link-socket`):** at each of the restarts' quits, Edge's copy's worker says "the app
  said goodbye" (read from its console), never a link found gone by its timeout.
- **Ending a connection.** `end` writes what's queued, shuts down sending, and waits up to 2 s for the copy's end.
  Check: a wrong token's 403 reaches the copy (its log says refused, not a timeout), and Task Manager's thread count
  for margin.exe stays steady over a day of links coming and going.

### The connector and the pipe (pipe.rs, app/shared/connector/src/windows.rs)

**Seen on the PC (2026-12-01, feat/hosted-links, `margin.exe --hosted`, Edge 158 on a throwaway profile with the
unpacked build, never the person's):** Edge starts the connector (its native port's, and one per `wantLink`); both
pass the pipe's checks (no `refused`); the relay hands the link on (`wantLink: link handed to Edge`) and the copy's
WebSocket says hello (`linked: edge:p-…`) within a second of the browser's start; Margin's quit tells it `bye` and
exits in 0.2 s. Found and fixed on the way: a connector that opened the pipe's next instance before the server waited
on it (`ConnectNamedPipe`'s ERROR_PIPE_CONNECTED) left the accept loop waiting forever, every later connector
`PIPE_BUSY` and the quit hung in the server's drop (DECISIONS.md, "The copies' links in `--hosted`"). Still
unseen: Chrome (its branded build ignores `--load-extension`: a test needs Chrome for Testing, not downloaded), the
items below not named here.
- **Chrome starts the host through `cmd.exe /d /c`, so the browser is the connector's grandparent.** If Chrome starts
  it directly or through something else, `browser` or `pid` is wrong. Check: the copy's hello in margin.log
  (`hello: chrome:p-…`) and its windows getting overlays; the connector's pid's parent chain in Process Explorer ends
  at chrome.exe's main process (the one with no `--type=`); same for Edge. **Checked for Edge (2026-12-03, e2e
  "Edge's copy's connector…", `test/windows-connector-checks`):** every connector of the run's Edge is this build's,
  its parent `cmd.exe /d /s /c …`, whose parent is Edge's main process. **Needs a person:** Chrome.
- **The connector, a console program, flashes no console window** when Chrome starts it (Chrome hides its hosts'
  consoles), nor when the app runs its `--install` (`CREATE_NO_WINDOW`). Check: nothing flashes at Margin's start or
  when a page opens. **Needs a person:** watched by eye at Margin's start and as pages open (a flash is too brief for a
  run's reads).
- **The pipe's checks of both ends.** The app lets in only `margin-connector.exe` beside `margin.exe`
  (`GetNamedPipeClientProcessId` → `QueryFullProcessImageNameW`); the connector links only to the `margin.exe` beside it
  (`GetNamedPipeServerProcessId`). Paths compare case-insensitively without `\\?\`, but 8.3 short names, a `subst`
  drive or a symbolic link may make them differ. Check: margin.log never says `relay: refused pid N: not Margin's
  connector` for your own; try from a folder with a space and an accent in its path. **Checked (2026-12-03):** the
  whole Windows e2e (41/41, Edge's copy linking through the connector included) from a copy of the build in
  `%TEMP%\margin-path-…\Margin Tést Ünï`, deleted after. The run registered the browsers' host file to that folder's
  connector, and the next start of the usual build put it back. **Not yet:** 8.3 short names, a `subst` drive, a
  symbolic link.
- **The pipe's DACL (`D:P(A;;GA;;;<SID>)`) lets this user's connector in and nobody else.** Check: linking works at
  all; another user's `margin-connector.exe` can't open the pipe. **Needs a person:** another user (never run here:
  another account).
- **`FILE_FLAG_FIRST_PIPE_INSTANCE` refuses a pipe someone else made first.** Check: in PowerShell
  `$s = New-Object IO.Pipes.NamedPipeServerStream('Margin-<your SID>')`, then start Margin: margin.log says
  `relay: Chrome and Edge can't find the app: the pipe couldn't be made` (`whoami /user` shows the SID). **Checked
  (2026-12-03, one-off, no other Margin running, a throwaway data folder):**
  - with the name held first by PowerShell, Margin's log says `links: Chrome and Edge can't find Margin: the pipe
    couldn't be made: 0x800700e7 All pipe instances are busy` (the words are hosted mode's now);
  - with the pipe let go, the next start makes its own (the name listed under `\\.\pipe\`, no warning);
  - no Margin left running.
- **Overlapped I/O with cancellation (CancelIoEx, then waiting for the result) never hangs or crashes.** Check:
  restart the app 20 times (`taskkill /im margin.exe`, start it) while Chrome is open; each time the copies link again
  (the connector waits for the app and says `waited`; the app answers `appUp`). **Checked with quits (2026-12-03,
  e2e "Margin quit and started again…"):** Margin quit by its window and started again 20 times with the throwaway
  Edge open (`MARGIN_E2E_RESTARTS=20`; CI does 3):
  - each start: Edge's copy linked again, its page drawn, no `the pipe couldn't be made`;
  - a quit at most 550 ms;
  - 21 s in all.

  **Checked with kills (2026-12-03, e2e "Margin ended by force and started again…", `test/windows-connector-checks`):**
  Margin ended by `TerminateProcess` (its watchdog left to recover) and started again 3 times with the throwaway Edge
  open: each start, Edge's copy linked again, its page drawn, no `the pipe couldn't be made`. **Needs a person:** Chrome.
- **The connector starting the app outlives the connector.** Chrome may run hosts in a job that kills its processes
  when the host exits and refuses `CREATE_BREAKAWAY_FROM_JOB`. Check: quit Margin, open a new tab in Chrome (the copy
  asks; the connector starts the app); close the tab: `margin.exe` must still be running in Task Manager. **Checked for
  Edge (2026-12-04, one-off on the PC):** no Margin running, a throwaway Edge (a new folder, the unpacked build) given a
  test run's Margin environment (its own data folder, run key and browser folder) and no `MARGIN_CONNECTOR_NO_LAUNCH`.
  Its copy's connector started `margin.exe` (the connector its parent); Margin kept running after that connector
  exited, and after Edge was ended by force; then ended by the script, nothing left running. **Needs a person:** Chrome.
- **The connector inherits none of Chrome's handles to the app.** Otherwise Chrome's port wouldn't close when the
  connector exits. Check: after `port.disconnect()`, the connector process is gone within a second. **Checked for Edge
  (2026-12-03, e2e "Edge's copy reloaded…", `test/windows-connector-checks`):** the copy's worker reloaded (its port
  closed), each of its connectors' exit time read from its own process: gone 6 to 8 ms after the port's close; the
  copy linked again. **Needs a person:** Chrome.
- **The version check.** Built with the same `MARGIN_APP_VERSION`, both link; another version's connector exits on
  the app's welcome (the browser starts the new one next time). Built without it, the connector isn't checked.
  **Checked (2026-12-04, e2e, `test/windows-unverified-connector`):** two connectors started as a browser starts one,
  their versions told by `MARGIN_CONNECTOR_VERSION`: another version's exits at Margin's welcome (code 0); Margin's
  own stays, its ping answered by Margin (`appOpen`).

### The host registration, one instance, sign-in (connector `--install`, app.rs, instance.rs, margin-core sign_in.rs)

- **Chrome Beta, Dev and Canary read `HKCU\Software\Google\Chrome\NativeMessagingHosts`.** Canary may use its own
  key (`Google\Chrome SxS`). Check: the link comes up in each; "Specified native messaging host not found" in the
  service worker's console means not. **Needs a person:** none of them is on the PC.
- **Brave and Chromium's keys.** Check the same way in each. **Needs a person:** neither is on the PC.
- **The host file's `path` with spaces or non-ASCII letters.** JSON-escaped, absolute. Check: install under a folder
  with a space and an accent. **Checked for Edge (2026-12-03, `test/windows-link-checks` 7083acac):** the e2e run
  from `…\Margin Tést Ünï` (above, the pipe's checks): Margin's start wrote the host file naming that folder's connector, and Edge started it and linked.
  **Not yet:** Chrome.
- **The install at each launch.** margin.log says `the browsers' host files written: N` (the registry keys are written
  every time, so N is at least 4), never `weren't written` or `no connector beside margin.exe`. **Checked (2026-12-03,
  e2e "the browsers' host files written at the start", `test/windows-webview-guards`):** N at least 4, no warning, on
  the PC and on CI's runner.
- **An older registration naming `margin.exe`** (from before the connector): Chrome starting it makes it exit at once;
  the app's next launch points the browsers at the connector. The old `NativeMessagingHosts\com.unibox.margin.json`
  under `%LOCALAPPDATA%\Margin` is left behind, unused. **Checked (2026-12-04, e2e, `test/windows-unverified-older`):**
  `margin.exe` started as a browser starts a native host (`chrome-extension://<id>/ --parent-window=0`) exits at once,
  never reaching the running Margin or making a window.
- **`Local\Margin-<SID>` is one per sign-in session.** Fast user switching gives each session its own app (wanted).
  Check: double-click `margin.exe` twice; margin.log says "another Margin is running" once. **Checked (2026-12-03, e2e
  "at sign-in…", `test/windows-connector-checks`):** a second launch while Margin runs says it once, shows the first's
  window and exits. **Needs a person:** fast user switching (another account).
- **Opening at sign-in through the Run key.** Settings › Apps › Startup can turn it off apart (`StartupApproved`),
  which `opens_at_login` doesn't read. Check: turn it on, sign out and in; margin.log says "starting at sign-in".
  (The e2e starts Margin with `--login` and checks it kept out of sight; a real sign-out would end the PC's session the
  checks run in, so it's left to a person: 2026-12-02.) **Needs a person:** a sign-out and sign-in.

### Links from other apps (browser.rs, args.rs `link_of`; docs/LINK-ROUTING.md)

Checked by the e2e on the PC under the run's own key, by calling `margin.exe --link` as Windows would (the PC's default
browser is never changed): the registration's values, a link handed to the running Margin and opened in the space it
came from, an address holding `"` and flags taken whole, `javascript:` and `file:` refused, a rule's link with Open
Here Instead, and two links while Margin starts (the one that started it, one handed over before its window took
messages). Not checked here (**Needs a person:** each needs Margin as the PC's default browser, or Settings, never
changed by a run):

- **Windows itself starting Margin for a link.** Only once Margin is the default browser, which the PC never is in a
  test. Check: on a PC of your own, Settings › Apps › Default apps › Margin › Set default, then click a link in Mail:
  Margin's window comes to the front with the link's item; set the old browser back after.
- **Margin listed in Default apps with its icon and words.** The registration is written for the person only by a
  real (non-test) Margin. Check: open Margin once, then Settings › Apps › Default apps: "Margin" is there, its page
  offers http and https.
- **The switch's page.** `ms-settings:defaultapps?registeredAppUser=Margin` should open Margin's own page; on a
  Windows that doesn't know the parameter it opens Default apps. Check: Settings › Browsing › Open links from other
  apps in Margin, turned on.
- **The switch drawn again when Margin comes back to the front** (Margin reads Windows' choice then). Check: choose
  Margin in Settings, go back to Margin: the switch is on.
- **An internet shortcut (`.url`) in the Start menu, picked in Margin's palette, with Margin the default:** reaches
  Margin once, as a link, and opens as a web item (one hop, no loop). Not checkable without Margin the default.
- **`AllowSetForegroundWindow` for the running Margin.** A link from an app in front should bring Margin's window
  forward, not only flash its taskbar button. Check with Margin the default browser.
- **A lower-integrity sender** (an app sandboxed at low integrity starting the link): Windows' message filter may
  stop its `WM_COPYDATA`; the link is then lost, said in the second launch's log ("it didn't take the link in time").
  Check: a link from a sandboxed app (an AppContainer one) with Margin the default.
- **Removing the registration.** There's no installer yet; an uninstall should remove `MarginURL`, Margin's
  `StartMenuInternet` key and its `RegisteredApplications` line.

### Windows (browsers.rs, screens.rs)

- **DIPs on monitors at different scales.** The layout follows Chromium's shape (screens.rs) but its offset rule may
  differ. Check: a window on a 100% monitor beside a 150% primary; compare `bounds` with `windows.get` (left, top).
  **Needs a person:** 100 % and 150 % (the PC is at 200 % and 300 %, its display settings left as they are).
- **Elevated browsers.** `OpenProcess` on a Chrome running as administrator fails from a normal Margin: not found.
  Check: start Chrome "as administrator": not hosted (expected), no errors in the log. **Needs a person:** an elevated
  start.
- **The window events.** Out-of-context hooks: foreground for every process, the rest per browser pid (the browser
  process owns all its top-level windows). Check: move, resize, minimize, restore, switch virtual desktops
  (EVENT_OBJECT_CLOAKED), open and close windows: each makes Margin read again. **Checked in the hosted design (e2e):**
  Margin's window moved, maximized, minimized, restored, full screen, on another virtual desktop, and its apps' windows
  opened and closed: each followed.
- **EnumWindows' order is the z-order, front to back.** Check: two Chrome windows overlapping; the front one has the
  lower `order`. **Checked (e2e):** the probe lists windows by `EnumWindows` front to back, and every check of a
  hosted window under Margin's reads that order.

### Keys (hotkeys.rs)

- **WM_HOTKEY on a message-only window.** Check: a hot key while Chrome is in front reaches Margin. **Checked (e2e,
  2026-12-04):** with another app in front (a hosted test app holding the keyboard), Ctrl+F4 and Ctrl+T reach Margin
  (its Close Tab, its palette). **Needs a person:** Chrome in front.
- **Held keys repeat, and the repeats are marked.** RegisterHotKey without `MOD_NOREPEAT` repeats at the keyboard's
  rate; `repeat` is true until the key is let go (polled every 30 ms). Check: hold the next-tab key. **Needs a person:**
  a key held down (the run's probe presses and lets go).
- **Printable keys in other layouts.** The key's scan code → the layout of the window in front. Check on AZERTY:
  the palette's Ctrl+T is the key in the T place of a US keyboard, as on the Mac. **Needs a person:** another keyboard
  layout on the PC.
- **Win-key combinations.** Windows keeps most for itself: they fail to register (reported). Check the log.

### The web view (webview.rs, serve.rs, bridge.rs)

- **Nothing reaches the network.** `WebResourceRequested` with `*`, all contexts and (where the runtime has
  `ICoreWebView2_22`) all request sources, workers included, answers every request; `--disable-background-networking` and SmartScreen off for the runtime's own.
  WebSockets aren't seen by that event (the CSP's `connect-src 'none'` blocks them). Check: Resource Monitor's Network
  tab or Wireshark, filtered to `msedgewebview2.exe`, while the overlay runs: no connections. **Checked (2026-12-04,
  e2e, `test/windows-unverified-older`):** after the apps part's checks (the page's fetches, pictures, themes, splits),
  none of Margin's WebView2 processes holds a TCP connection to an address off the PC (`Get-NetTCPConnection` by its
  processes, every descendant of margin.exe). A snapshot: a connection opened and closed in between isn't seen.
- **The CSP header on the app's own responses is applied.** Check: in the page, `fetch('https://example.com')` fails
  with a CSP error in the console (open DevTools only in a debug build). **Checked (2026-12-03, e2e "the page can't
  reach the network…", `test/windows-webview-guards`):** the fetch fails and the page's `securitypolicyviolation` names
  `connect-src`.
- **The transparent background.** `DefaultBackgroundColor` alpha 0 and `WEBVIEW2_DEFAULT_BACKGROUND_COLOR=00000000`
  (its format may want another spelling). Check: no white flash as an overlay first shows.
- **Mouse forwarding.** Wheel deltas (signed, as `mouseData`), horizontal wheel, X buttons, double clicks, leave, the
  capture while dragging, and the page's cursor. Check: scroll the sidebar, drag a tab, hover links (hand cursor).
- **Keyboard focus by `MoveFocus` under visual hosting.** Check: after `take_keyboard` and `focus`, the palette's field
  takes typing. **Checked (2026-12-04, e2e, `test/windows-unverified-hosted-mode`):** Ctrl+T's palette, its field
  focused, the keys typed in it, from a hosted app holding the keyboard.
- **Script dialogs off without a handler.** `alert()` should return at once. Check: `alert(1)` in the page.
  **Checked (2026-12-03, e2e "the page's script dialogs return at once", `test/windows-webview-guards`):** `alert` and
  `confirm` together return in about 10 ms, `confirm` answering false, nothing shown.
- **The page's bridge.** `overlay.ts` speaks WebKit's `messageHandlers` only: the WebView2 side (`postMessage({ id, op
  })`, replies as `message` events) is a reviewed change to shared code still to make (BRIEF.md). Check after it.
  **Done since and checked:** the page speaks to Margin through `chrome.webview` (the e2e drives every check through it).
- **The rasterization scale follows the overlay's monitor.** Check: drag a browser window to a monitor of another
  scale: the overlay's text stays sharp. **Needs a person:** sharpness to the eye (the e2e checks the layout at 200 %
  and 300 %).

### The app's start (app.rs, log.rs)

- **DPI awareness from `SetProcessDpiAwarenessContext` rather than a manifest.** Some APIs read the manifest only. Check:
  on a 150% monitor, the windows Margin hosts line up with its page area to the pixel; else embed a manifest (`dpiAwareness`
  PerMonitorV2) with a build script. **Checked at 200 % and 300 % (e2e):** hosted windows at the page area to the pixel
  on both monitors. **Needs a person:** 150 % (the display settings stay as they are).
- **The log rotating.** Rust opens files with FILE_SHARE_DELETE, so a rename while the file is open should work.
  Check: margin.log rotates to margin.1.log at about 1 MiB. **Checked (2026-12-04, unit test):** rotation at the limit,
  and with another writer holding the same file open (`rotates_while_another_writer_holds_the_file_open`).

## Hosting (the hosted design, 2026-11-22)

docs/HOSTED-WINDOWS-CHROMIUM.md §4. Compile- and clippy-checked for `x86_64-pc-windows-msvc` and
`aarch64-pc-windows-msvc`; the logic unit-tested against a simulated Windows on the Mac (`hosting/tests.rs`, `hole.rs`,
`marker.rs`, `chromium.rs`, `hostcheck.rs`). Nothing here has run on Windows. Most checks use the dev mode
`margin.exe --host-check <program | window>` (hostcheck.rs): Margin's window, plainly painted, with a sidebar's room
(280 pt) and a title band (48 pt), one window hosted in its page area; its log is
`%LOCALAPPDATA%\Margin\logs\host-check.log` (one line per correction and per look, with its time in µs). Quit Margin
(the normal app) first. A window handle for `<window>` comes from Spy++ or `Get-Process | ? MainWindowTitle | ft Id,
MainWindowHandle` (decimal is fine).

**First real-PC run (2026-11-30):** Windows 11 build 26300, one display 3840 × 2160 at 300 % (29 Hz), x64; the checks
by computer use (screenshots, clicks, keys) and Win32 reads (DWM's frame bounds, `GetWindowRgnBox`, z-order,
`WM_NCHITTEST` asked at points, the foreground window). Marked below: **Seen**, **Fixed** (with its branch), **Not
yet**. Windows 10 and Arm: not on this PC (untested).

### Margin's own window (appwindow.rs)

- **The frame drawn by the theme.** `WM_NCCALCSIZE` gives the client the whole window; DWM's shadow from a 1 px
  extended frame. Check: `margin.exe --host-check C:\Windows\System32\charmap.exe`: a dark window with no white title
  bar, a shadow, rounded corners on Windows 11; no 1 px light line along its top on Windows 10 (if there is, extend the
  frame by 0 and draw the top line in the page instead).
  **Seen:** with the hole's window region, DWM draws no frame at all for the window (no shadow, square corners) and
  DefWindowProc painted its classic caption (icon, title, square buttons) and a light border over the theme; the same
  window without a region is dark with Windows 11's rounded corners and border. **Fixed** (`fix/app-window-frame`):
  `WM_NCACTIVATE` with lParam -1 and `WM_NCPAINT` left unpainted: no caption through activation, maximize, restore,
  minimize. No DWM shadow or rounded corners while a region is set: the theme's frame is all of it (DECISIONS.md "The
  hole on Windows is the window region"). Also **fixed** (`fix/host-check-window-shown`): the window opened at its size in
  pixels (1400 × 900 px, a third of it at 300 %); its size is in points now, centred in the work area.
- **Its hit test.** The top band drags it (`HTCAPTION`), double-click maximizes; the rightmost 138 pt of the band are
  minimize, maximize, close (thirds); the edges resize it (8 pt). Check each, and hover the maximize third on Windows
  11: the snap layouts flyout comes. Maximized: no resize edges, and nothing of the window past the monitor (the
  overhang trimmed in `WM_NCCALCSIZE`).
  **Seen:** `WM_NCHITTEST` right at each point (caption 2, minimize 8, maximize 9, close 20, left 10, right 11, bottom
  15, client 1); a double-click on the band maximizes and restores; the snap layouts flyout comes on the maximize third;
  maximized, the client is the work area (3840 × 2016) in a window overhanging it by 18 px. But a press on the three
  controls did nothing (Windows runs none of them for a window whose client is the whole window): **fixed**
  (`fix/app-window-frame`, `hole::button_command`): minimize, maximize, restore and close each seen working.
- **Per-monitor DPI.** Drag it to a monitor of another scale: it takes Windows' suggested size (no jump), the page area
  is laid out again at the new scale and the hosted window follows.
  **Checked (2026-12-04, e2e, `--hosted`):** the PC has a 300 % monitor beside its 200 % one now. Win+Shift+→ and
  Win+Shift+← move Margin's window across and back with an app hosted: each time the page area is laid out again at
  the new scale and the app is placed at it (its share of Margin's window within 3 % of what it was). New Window's check
  (2026-12-03) moves a second Margin window there too. A drag with the mouse across the monitors' edge (the same
  `WM_DPICHANGED`, its suggested rect at every step): not checked.

### The hole (hole.rs, `SetWindowRgn`)

- **Clicks in the page area reach the hosted window; the rest of Margin's window is Margin's.** Check: in the check's
  window, click, type and scroll in the hosted app; click the sidebar's room: nothing reaches the app. The 10 pt squares
  at the page area's corners are Margin's (a click there does nothing): that's expected.
  **Seen:** clicks and typing reach Character Map through the hole; a click in the sidebar's room reaches nothing of it.
  But that click left **no** foreground window (`GetForegroundWindow` 0, the keys reaching nothing): `MA_NOACTIVATE`
  keeps Margin's window from activating, not the foreground from moving to its thread. **Fixed** (`fix/app-window-frame`):
  while margin-core's `page::press::keys_stay` says the keys stay, the press is followed by `SetForegroundWindow` of the
  shown host (`hole::hand_back`); typed keys after sidebar clicks reach the host. Maximized, the region was in client
  coordinates (the hole 18 px up and left of the page area, an 18 px strip of the desktop showing through the window's
  right and bottom): **fixed** (`hole::window_region`, the window's own coordinates).
- **The region over DirectComposition content** (the real app, with its web view, `WS_EX_NOREDIRECTIONBITMAP`): the
  check paints with GDI instead, so this one waits for the session's step (docs/HOSTED-WINDOWS-CHROMIUM.md §11 step 6).
  What to look for then: the page's transparent pixels show the hosted window, the theme's rounded corners are smooth,
  clicks in the hole reach the hosted window. If the region clips the composition wrongly, the fallback is
  `WS_EX_TRANSPARENT` toggled from the pointer's place (the overlays' way).
  **Tried instead of the region (2026-11-30, GDI-painted check window):** a layered window keeps DWM's frame (shadow,
  rounded corners), but `WS_EX_TRANSPARENT` turned on and off from `EVENT_OBJECT_LOCATIONCHANGE`/`OBJID_CURSOR` sent
  clicks near the hole's edge to the wrong side: Windows makes the cursor's event as it processes input, not as the
  pointer moves, so a pointer at rest can hold the old state until the click itself (a click into the hole after 0.3 s
  at rest went to Margin, its toggle 4 ms after the press); without `SWP_FRAMECHANGED` after each toggle, even clicks
  200 ms after arriving landed wrong. 4 of 9 wrong in the last sweep, with the host in front. Not taken: DECISIONS.md "The
  hole on Windows is the window region".
  **Checked (2026-12-04, e2e, `--hosted`, the real app's web view):** the point at the page area's middle is the hosted
  app's window (`WindowFromPoint`), one in Margin's frame beside the page area Margin's; and every run hosts, types into
  and answers dialogs of apps through the hole. The theme's rounded corners over a hosted app, by eye: **not yet**.

### The hosted window (hosting.rs, hosting/win32.rs)

- **Placed under Margin's window at the page area, its visible frame exactly there.** Check: with charmap or a window of
  Notepad, its visible edges line up with the page area (Windows' invisible borders outside it: compare
  `DWMWA_EXTENDED_FRAME_BOUNDS` with the page area in the log's placement line); Margin's window's sidebar is never
  covered.
  **Seen:** Character Map's visible frame equals the page area to the pixel at 300 % (windowed and maximized), Margin's
  window directly above it. `--host-check <program>` never hosted it at first (its window comes to the front before it's
  shown, and the shown event of a process not yet watched isn't heard): **fixed** (`fix/host-check-window-shown`), as
  was a watch set from inside the window events' sink, which did nothing.
- **Its taskbar button goes while it's hosted, and comes back when given back** (`ITaskbarList::DeleteTab` on another
  process's window). Check: the taskbar shows only Margin's button while hosting; close Margin's window: the app's
  button is back.
  **Seen:** only Margin's button while Character Map is hosted. (The app Margin started is closed when given back, so
  its button coming back is the adopted-window check's, **not yet**.)
- **A click in the hole raises it over Margin's window; it's put back under at once** (the foreground event, then
  `SetWindowPos` after Margin's window, the keyboard kept). Check: click into the app 10 times quickly: the app keeps
  the keyboard, the log says `restacked 1` each time and never `left in front`; look for a frame where the app covers
  Margin's frame (record the screen at 120 fps if you can): none, or one frame at most.
  **Seen:** 10 of 10 `restacked 1` (each look 3.6–5.6 ms), never `left in front`, the app keeping the keyboard. A frame
  of the app over Margin's: **not yet** (no 120 fps recording; the display runs at 29 Hz). **Needs a person:** a screen
  recording at 120 fps or more (a camera or a capture card), which the checks can't make.
- **An app that raises its own window again and again** is stopped at the third time in 5 s (`restack 3 times within
  5 s: left in front`). Hard to make on purpose; note it if the log ever says so.
  **Checked (2026-12-04, e2e, the test app `pushy`, which raises its window to the top every 0.4 s without activating
  it):** put back under Margin's window, then left in front at the third time (1.2 s after its show), said once, and
  over Margin's window after.
- **Alt+Tab.** **Decided (2026-12-03): as it is.** Margin's window alone is listed: the hosted window has no
  entry of its own (its taskbar button removed takes it out of Alt+Tab too, checked by hand below), and Margin's entry
  brings it back with Margin, the hosted one under it (the plan's §4 item 7 and decision 1, corrected).
  **Seen:** Alt+Tab from the hosted app to Margin: Margin's window in front, the app under it. Picking the hosted app's
  own entry: **not yet** (it needs Alt held through several Tabs). **Tried (2026-12-03, `--hosted`):** one Alt+Tab
  from Margin, with the app the last window used before it, went to another app's window: the hosted app isn't next
  in Windows' order (its taskbar button removed). Picking its entry needs the switcher read, so it's left to a person.
  **Checked by hand (2026-12-03, asked for: both entries kept):** a throwaway Margin with test app A hosted, an
  unhosted test window, A activated and then Margin. Alt held through 1, 2 and 3 Tabs from Margin (SendInput, every
  modifier let go after; computer use couldn't send them: it minimizes windows of apps not granted to it, the test
  app's and WebView2's among them, and their grant was refused) went to the unhosted test window (1 and 2) and then
  to the person's next window (3), **never to A**. A is an ordinary top-level window (no owner, no `WS_EX_TOOLWINDOW`);
  the only thing Margin does to it there is `ITaskbarList::DeleteTab`, which on this Windows 11 also takes it out of
  Alt+Tab. The plan's "both listed" didn't hold; it was kept so (no entry of its own), and the plan now says so.
- **Minimize, restore, maximize.** Minimize Margin's window (its button, Win+↓, the taskbar): the hosted window is
  hidden with it; restore: both back, the app at the page area. Win+↓ while the app has the keyboard: Margin's window
  minimizes too (`MinimizeMargin`). Win+↑ while the app has it: Margin's window maximizes (`MaximizeMargin`) and the
  app is placed at the new page area. Win+D, then Win+D: both back, in order.
  **Seen:** minimize (the theme's button, once fixed) parks the app and Margin's taskbar button brings both back;
  maximize and restore place the app at the new page area (2.6–4.2 ms); Win+D hides both (`park again`) and Margin's
  taskbar button brings both back. Win+↓/Win+↑ with the app's keys and a second Win+D: **checked (2026-12-03, e2e,
  `test/windows-window-keys`)** in `--hosted`: Win+↓ minimizes Margin with the app, Win+↑ maximizes it with the app
  at the new page area, Win+D then Win+D hides both and brings both back. Found and fixed on the way: Win+↑'s
  restore-and-place learned the restore's read-back (4 × 15 px larger than asked) as the app's minimum, so a split's
  pane never took (DECISIONS.md, "Windows: Win+↑ and a burst of corrections").
- **A window that can't be resized** (charmap): centred in the page area at its own size. A window with a minimum wider
  than the page area (make the check window narrow): at its minimum, its right edge at the page area's, the rest under
  the sidebar's room; never a fight (the log settles after one look).
  **Seen, wrong:** Character Map (no sizing border, 1461 × 1295 of its own) is stretched to the page area (2430 × 1842):
  `SetWindowPos` resizes any window, so the read-back never shows it can't be resized. To fix with margin-core's
  `layout::window_frame` and the window's own size from before its first placement (its own branch).
  **Fixed since** (a window without a sizing border keeps its own size, read before its first placement) and
  **checked (2026-12-04, e2e, the test app `fixed`, no sizing border):** hosted at its own size, centred in the page
  area to 2 px, never stretched to it.
- **Its window closed by the person** (the app's own close, Alt+F4 into it): the check ends (`closeItem` after 1 s).
  **Checked (e2e, `--hosted`):** a single-instance app's window closed by the person closes its item (the grace, then
  `windowClosed`), and one closed within its show too (fixed 2026-12-04, #107: it had been taken for a lost window).
- **An elevated app.** Start Notepad as administrator, then `--host-check <its window>`: `not hosted: Elevated`, nothing
  moved. Also check `process::integrity` reads a normal app as 0x2000 and the elevated one as 0x3000 (or fails: then
  the refusal comes from `SetWindowPos` failing instead; the log says `Windows refused`).
  **Needs a person:** starting an app as administrator asks the PC's own consent (UAC), which the checks never answer.
- **Virtual desktops.** Move Margin's window to another desktop (Task View, right-click, Move to): the log says
  `OtherDesktop` once. What the session does then is step 6's.
  **Found and fixed (2026-12-04, #114):** with an app hosted, another desktop made current (Win+Ctrl+D) left the hosted
  app on screen there, alone, and nothing was said: Windows shows a window whose taskbar button was removed on every
  desktop. Margin now reads its own window's desktop: away, its hosts are hidden with it and `OtherDesktop` said once;
  back, they're placed again. An e2e check makes and closes a desktop of its own (closed only once Margin's window
  reads cloaked). Task View's Move to: not checked (the same reading).
- **Given back as found.** Host an already open, maximized window (`--host-check <window>`), then close Margin's window:
  the app is maximized again, where it was, with its taskbar button.
  **Checked (2026-12-04, e2e, `--hosted`):** an app the run opened as a person would, maximized, then hosted and its
  item closed: maximized again at the same frame, the same window, its app still running. Its taskbar button: not read
  (no check reads the taskbar's own list).
- **Crash recovery.** Host a window, then `taskkill /f /im margin.exe`: the hosted window stays hidden or under where
  Margin was (expected). Start `margin.exe --host-check` again (any target): the log's first lines say `recovery: window
  … given back: true` and the window is back as it was; `%LOCALAPPDATA%\Margin\hosted.json` is gone after.
  **Checked (e2e, `--hosted`, since 2026-12-02):** a crash's hidden windows given back at once by Margin's watchdog,
  and, when the crash takes the watchdog too, by the next start; the marker gone after.
- **The budgets.** At rest with a window hosted: `typeperf "\Process(margin)\% Processor Time" -si 1 -sc 60` reads 0
  (no timer runs at rest; only window events wake it); Task Manager's private memory for margin.exe in the check is a
  few MB. A look's time in the log (µs) after a click in the hole or a move of Margin's window: under 16 ms (16000 µs).
  **Seen:** a restack 3.6–5.6 ms, a placement after maximize or restore 2.4–4.2 ms, a park 4.7–9.7 ms; but the first
  placement of a window 44–56 ms and showing it again after a park 18–31 ms, over the budget: which call costs is
  **not yet** timed. The idle CPU and memory: **not yet**. **Timed in `--hosted` (2026-12-03,
  `perf/windows-frame-host-pids`):** the Win32 calls of a placement are about 2.5 ms, a park 1.3 ms, the taskbar's
  DeleteTab 4 to 8 ms (first show only). The rest of a switch was a process snapshot after every engine call, now
  kept: a switch 27 to 35 ms (DECISIONS.md, "Windows: ApplicationFrameHost's pids kept"). host-check itself wasn't
  timed again. The idle CPU and memory: **checked (2026-12-03, the e2e's `--budgets`, #95)** in `--hosted` against
  the restated budgets (docs/HOSTED-WINDOWS-CHROMIUM.md §5), a switch 15 ms.

### Brave (its row in app/engines/browsers, 2026-12-27)

Never run on Windows: the row's `brave.exe` and `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\User Data` are from Brave's source.
To see on a PC with Brave:

- **Its host file.** By its source a Chromium-branded build reads `HKCU\Software\Chromium\NativeMessagingHosts`, then Chrome's
  key, both of which `margin-connector --install` writes; Brave's own key, which it writes too, may never be read.
- Its windows by the covered route (its top band's height, Shields and the wallet in it), and its frame class.
- `--no-startup-window`, the profile's folder learned at its start, and what's left as Margin quits.
- A page's new tab is an ordinary window there as before (the popup from the start is the Mac's alone, for every Chromium browser): Brave
  puts its last windows back with the first of a run unless told otherwise.

### Chrome and Edge for the hosted design (chromium.rs, browsers.rs `candidates`, the extension's `newWindow { mark }`)

**Seen on the PC (2026-12-01, feat/hosted-browser-window, Edge 158 on a throwaway profile):** an Edge space's item
opened in Margin's page area: the session asked the copy for a window (`newWindow { hosted, mark }`, answered in
124 ms), the engine found it by the mark in its title among Edge's windows that weren't there before (87 ms later; the
profile's own window left alone), hosted it at the page area (the window route: Edge's toolbar shown) under Margin's
window with the keys, and the item's tab shown in it (Example Domain). Margin's quit has its copy close it. **Not yet:**
the framed and covered routes, Chrome (not testable here: below). A browser not running: below.
- **Chrome or Edge started for a space's profile** (feat/browser-start, `hosted/starter.rs`, DECISIONS "Chrome or Edge
  started for a space's profile"). **Seen (2026-12-01, throwaway Edge folders only):** Edge not running started in
  `Default` with its start window off the screens, found by its mark and hidden within a second, its copy linked and its
  folder learned into `browser.json`; an ask for another profile answered `why: "start"` at 30 s with the
  `browser-start` notice; Margin's quit closed the start window and Edge went with it. Edge started with no window
  (`--no-startup-window`) while not running quits at once (exit 0): why the start window. **Not yet, for a person's own
  Edge and Chrome (Margin's copy installed in a profile, never a throwaway):**
  1. Edge closed, an item of that profile's space picked: Edge starts with no window on any screen (none in the
     taskbar or Alt+Tab; a flash is a fail), the item shows in Margin's page area, and margin.log says "a copy's folder
     learned" (once; `browser.json` in `%LOCALAPPDATA%\Margin\data` has the profile's folder).
  2. Edge closed again, the item picked again: the same, with "its folder known".
  3. Edge open with that profile closed (another profile's window open): the item picked: its folder known, the profile
     loads with no window, the item shows; with its folder not known yet: the page's card (`profile`).
  4. Edge's "Startup boost" or "Continue running background extensions" on: Edge counts as running (its `lockfile`
     held): nothing learned, the page's card (`profile`) until the profile's folder is known.
  5. A profile set to open its previous session ("Open tabs from the previous session"): whether its windows restore
     on the desktop when Margin starts Edge (the start window's URL doesn't stop a restore).
  6. Margin quit: Edge's start window gone, Edge itself gone when it has no window of the person's; Margin ended by
     force: Edge left running with its start window hidden (open: closed at the next start, or left).
  7. The same with Chrome (`chrome.exe` from App Paths, `%LOCALAPPDATA%\Google\Chrome\User Data`).

  **Why a throwaway can't stand in for 1–6 (found 2026-12-04):** the test's copy is unpacked, loaded with
  `--load-extension`, and Edge disables such a copy at its profile's next start (its Secure Preferences:
  `disable_reasons` 16777216, 1 << 24; its pages an error; developer mode on changes nothing). So only a profile's first
  start can load it, which is why 2026-12-01's start worked: Margin started a throwaway Edge again later, the copy
  never linked and the item gave up at 30 s. These need Margin's copy installed in a person's own Edge and Chrome, as
  listed; the e2e checks only what a first start shows.
- **The covered route** (feat/covered-route, DECISIONS "The covered route for Chrome and Edge on Windows"). **Seen
  (2026-12-01, throwaway Edge, 200 %):** an Edge item's window with its band (160 px) under Margin's window, the page's
  bar drawn over the strip (72 points), Margin's region opaque above the hole and the hole below the strip. **Not yet:**
  1. Seen with eyes: no line of Edge's band at the strip's bottom edge, at 100 %, 125 %, 150 % and 200 %.
  2. Edge's favorites bar shown (a taller band), and a side panel open (a second render widget): the band follows.
  3. Margin's window resized, maximized and restored with a covered window shown: the strip and the window follow.
  4. A switch from a covered Edge item to an app: the strip gone, the app's window at the whole page area.
  5. Chrome (its band, its render widget's class).
  6. Margin's window dragged high, its top above the screen's: Edge's window above the monitor's top (Edge may refit
     it).

  **Checked (2026-12-04, e2e, throwaway Edge):** 3, maximized and restored (Win+↑, Win+↓) with a covered Edge item
  shown: its window inside Margin's new frame each time, its middle its own and the strip over its band Margin's
  (`WindowFromPoint`), back at its frame once restored; 4, a switch from a covered Edge item to an app: the strip's point
  the app's now, the app from the page area's top (below where the covered window starts) to the same bottom. **Needs
  a person:** 1 (display scales other than this PC's 200 % and 300 %: changing them is the person's), 2 and 5 (their own
  Edge's favorites bar and side panel, and Chrome), 6 by eye.
- **An item's own window a popup** (feat/item-popups, DECISIONS "An item's own window a popup on Windows"). **Seen
  (2026-12-01, throwaway Edge):** an item's popup made around its address, bound by its bounds and title, covered (a
  21-point strip); Margin's quit moved its tab into the throwaway's own normal window. **Fixed (feat/new-tab-items):** a `target=_blank` link or `window.open` from a page in a popup is a new item of
  Margin's (below).
  **Not yet:**
  1. An item open in the profile's main window first, then given its own popup: its page kept (scroll, a typed field),
     no reload.
  2. Two items opened quickly one after the other: each bound to its own popup (never "2 candidates" for long).
  3. Margin's quit with the person's own Edge window closed: a normal window made around each popup's tab, not focused;
     with it open: the tabs in it.
  4. A popup's page that changes its title while it's being found (a page still loading): bound by bounds alone when
     the copy had no title for it; a title that changed after the answer: the open fails at 5 s (the Try Again card).
  5. Edge's own popup rules: a popup asking for full screen, a site's `window.resizeTo`, Edge's "Open in new window".
  6. Chrome.

  **Checked (2026-12-04, e2e, throwaway Edge):** 2, two items asked at once: each its own popup (one page of Edge's per
  address), each hosted when shown, never "not told apart". Not yet: 1, 3, 4, 5; 6 needs a person's Chrome.
- **New tabs from a hosted item's page** (feat/new-tab-items, DECISIONS "New tabs from a hosted Chrome or Edge item
  become Margin items"). **Seen (2026-12-01, throwaway Edge):** `window.open` → a new item right below its opener,
  shown, its popup made around its tab; a Ctrl+click and a middle click (trusted, the debugging port's input) → items
  opened parked, hidden, the item in front staying in front, one picked → shown by window moves alone; a page's sized
  `window.open` → left as the browser's, in front of Margin. **The flash:** the person's own Edge window in front for
  320 ms before Margin is again (Chromium activates it as it adds the tab). **Not yet, for a person:**
  1. With eyes, on their own Edge with Margin's copy: the flash of its window (and whether it's the real window that
     comes up, with its tabs), a link's new item shown with its page as it was opened (logged in, no second load).
  2. A real Ctrl+click and middle click with the mouse; Shift+click (Chromium makes a new normal window: a new item
     too); a link that opens in a named target twice (`target="x"`): the second into the same tab, no second item.
  3. An OAuth or sign-in window (e.g. "Sign in with Google" on a site): it works, and stays above Margin while its
     item is shown (feat/item-own-popups): a click back into Margin while it's active leaves it above Margin; a switch
     to another item hides it, back shows it; it closes itself when signed in, Margin never closes or moves it.
  4. A page that opens many tabs at once: each an item, none lost; the item windows' cap (6) and sleep's checks.
  5. Chrome.

  **Checked (2026-12-04, e2e, throwaway Edge):** 4 in part, five tabs opened by a page one right after another (a user
  gesture each: Edge's popup blocker lets one `window.open` through per gesture, as any page meets it): five items, none
  lost. The item windows' cap and sleep: not yet. 1–3 and 5 stay a person's.
- **The mark in the window's title.** In Chrome with Margin's extension linked (the overlay app), the copy's
  `newWindow { mark: "abcd1234" }` opens a window whose title is `Margin abcd1234 - Google Chrome` (Edge:
  `Margin abcd1234 - <profile> - Microsoft Edge`) until an item is shown there. **Seen for Edge** (above): the window found
  by it. Chrome: **not yet**.
- **Chromium's own full screen held at a rect** (the framed route): `windows.update({ state: 'fullscreen' })` from the
  copy, then `SetWindowPos` to the page area. Does Chrome keep it there, or refit it to its monitor (then the covered
  route: the adapter steps down after two placements that didn't hold, `SteppedDown`)? Does a "Press F11/Esc to exit full
  screen" bubble show, and for how long? Same for Edge.
- **`--no-startup-window`.** `chrome.exe --profile-directory="Profile 1" --no-startup-window` with Chrome not running:
  no window opens, the profile's copy links (margin.log `hello: chrome:p-…`), and a later `newWindow` opens one window
  with no restored session around it. Same for `msedge.exe`.
  **Seen for Edge (2026-12-01, above):** not running, it quits at once with no window (exit 0): why Margin starts it
  with an off-screen window of its own instead. Chrome: not yet.
- **App Paths.** `chromium::executable("chrome.exe")` and `("msedge.exe")` find both browsers on a stock install
  (per-user Chrome installs register under HKCU).
  **Read on the PC (2026-12-04):** both registered machine-wide (HKLM `App Paths`), their files there; Edge's found and
  started by Margin in every e2e run. A per-user Chrome install (HKCU): not on this PC.
- **A copy ↔ its profile folder** (the mark opened from the command line: `chrome.exe --profile-directory="Profile 1"
  chrome-extension://njeebbcmlenfopaecfbphgcfihbdmkec/newtab/newtab.html?mark=abcd1234`): does Chrome open an extension
  page from its command line, in that profile? If not, the plan's mapping needs another way (§3.3).
  **Not needed now:** the copy's folder is learned when Margin starts its browser (starter.rs, "a copy's folder
  learned"), and its windows are found by the mark in `newWindow`'s title; nothing opens an extension page from the
  command line.

### `--hosted`: Margin's window driven by the core's session (step 6a-1, hosted/)

**Seen on the PC (2026-11-30):** `margin.exe --hosted` shows Margin's window; its page asks for its state (the core's
hello) and, once the library has a space, draws Arcadia, bundled with the page, in the space's colour with the launcher.
A request the page sends (`createSpace`, sent through its own bridge over the web view's debugging port) goes through
the core's route (`ui`) to the library, which makes the space; the page draws it without a reload. Closing the window goes
through the session (`its items stay open (parked)`) and Margin quits. With margin-core's window source: Settings'
`updateSettings { theme: 'pixel' }` (sent the same way) draws Pixel at once, kept in `window-settings.json` and drawn again
at the next launch.

- **The first launch** (feat/hosted-first-run): **seen** the core making "Personal" and opening its editor in the page.
  **Not yet:** the editor seen on screen: Arcadia's sidebar, which holds it, is hidden in the windowed window until the
  pointer reveals it at the window's edge (done since feat/hosted-pointer, below; the first launch not run again since).
- **The window's own chrome:** the theme's window controls and drag regions (the page's `chrome` op, page coordinates
  times the scale) under the pointer: minimize, maximize, close, a drag by the title area, Windows 11's snap layouts on
  maximize. Arcadia draws them in its sidebar, hidden until the pointer is at the window's left edge. **Seen
  (2026-12-01, feat/hosted-pointer, at 200 %):** the pointer at the left edge (the window's resize border) brought the
  sidebar out (the frame's moves are the page's too), over a hosted app it went; resting on the controls (the snap
  layouts' flyout up over maximize) it stayed, the controls lit; the sidebar out over Calculator was Margin's, the rest
  Calculator's; minimize, maximize (Calculator following) and restore pressed. **Since fix/windows-snap-flyout:** the
  controls are the window's client, pressed by Margin: no snap layouts' flyout over them on a rest (Win+Z opens it),
  each control pressed after a 1.5 s rest (maximize and restore three of three, twice over), close too (DECISIONS.md,
  "The theme's window controls on Windows"). **Needs a person:** a drag by the title area (a person's mouse drag; the
  run's keys never drag). **Open:** right after a restore by
  the control, the sidebar comes out a move late (the page draws its hidden sidebar only at the next input).
- **A resize, a maximize, a move to a monitor at another scale:** the web view follows the window's size; the page lays
  out again. **Seen (2026-12-01):** eight resizes in a row, each followed (the page's size and the page area); a
  maximize (the page 1280 × 752, the hosted window at the new page area to the pixel) and a restore. A monitor at
  another scale: **seen (2026-12-02, e2e)** for a second Margin window moved by `SetWindowPos` onto a 300 % monitor
  beside the 200 % one (DECISIONS.md, "Windows: the PC's checks of pictures and windows"). **Needs a person:** a person's
  drag across the monitors' edge (Windows' suggested size mid-drag).
- **A field of Margin's taking the keys** (the palette, a rename): the window takes the keyboard (`take_keyboard`).
  **Found failing and fixed (2026-12-04, `test/windows-unverified-hosted-mode`):** with a hosted app holding the
  keyboard, Ctrl+T opened the palette and focused its field, but Windows refused Margin's window the foreground (the
  hot key was the app's input), so the keys typed went to the app. Now, within a second of a key of Margin's own, the
  window takes the keyboard after an input of its own (decisions/2026-12-04-windows-field-takes-keys-from-hosted-app.md).
  **Checked (e2e):** Ctrl+T with the app holding the keyboard: Margin's window the foreground, the palette's field
  focused, the keys typed in it. **Not yet:** a rename's field (the same `keyboard` op).
- **Chromium's occlusion check off** (`--disable-features=CalculateNativeWinOcclusion`, `--hosted`'s environment only, in
  its own user data folder `%LOCALAPPDATA%\Margin\WebView2Hosted`): with it on, the shown window's page was `hidden` and
  drew nothing. With it off, nothing pauses Margin's page when it's covered or minimized: its idle CPU then, **not yet**
  measured (step 6f). If the page never learns it's hidden it may keep animating behind other windows: then the window
  tells it itself, on `WM_SIZE` minimized and when it's cloaked (another virtual desktop), through the core's page-out
  and `visible` facts, as the Mac's `pageOut` rule does. **Seen (2026-12-01):** minimized, the page still says
  `visible`. **Measured (2026-12-03, 6f, `test/windows-budgets` 1559fd47):** with the occlusion check off and another app in front, nothing on the page
  runs (no animation, no caret); margin.exe uses at most one clock tick a minute, WebView2's own processes about 1 %
  of a core (DECISIONS.md, "Windows' budgets at rest, measured"). **Not yet:** a page animating while minimized (none
  of the themes' rest states animate today).
- **The budgets at rest:** **measured (2026-12-03, 6f, the e2e's `--budgets`: `test/windows-budgets` 1559fd47,
  `perf/windows-webview-at-rest` 5cfff283, `feat/core-switch-time` 8f189a71)**, DECISIONS.md "Windows' budgets at rest,
  measured" and "WebView2 at rest on Windows: one tuning pass":
  - CPU: margin.exe 0 to 16 ms a minute; WebView2's own baseline about 1 % of a core, over §5's 0.5 %;
  - memory with Margin in front: 210 to 246 MB private bytes, margin.exe about 10 MB of it, over §5's 150 MB; behind
    another app, WebView2's working set drops to about 75 MB (`MemoryUsageTargetLevel` low);
  - a switch, as the core says it (`switch: N ms`): 49 to 62 ms from the request to its window shown; 27 to 35 ms
    (median 30) since `perf/windows-frame-host-pids` (DECISIONS.md, "Windows: ApplicationFrameHost's pids kept"); 14 to
    17 ms (median 15, within the 16 ms budget) since `perf/windows-switch-replacements`.

  **Restated (2026-12-03; `perf/windows-budgets-restated`):** Margin's own share budgeted, WebView2's baseline
  held as a regression line, both checked by `--budgets` (docs/HOSTED-WINDOWS-CHROMIUM.md §5, its tables). On four runs
  that day: margin.exe and its watchdog 11.6 to 12.5 MB, 0 ms CPU a minute; WebView2 198.8 to 201.3 MB in front, 0.38
  to 0.68 % CPU, 21.4 to 21.9 MB working set behind another app (the ~75 MB above is margin.exe's and WebView2's
  together).
- **The ground before the page draws** (feat/hosted-window-ground): seen in light mode (the system's white on a first
  launch, then the core's ground, kept). **Needs a person:** dark mode's first launch (the system's colour should be
  dark: the PC's own setting), and whether a flash of it shows at all to the eye between the window's showing and the page's first frame.
- **The apps** (feat/hosted-apps): **seen** the palette's list in the hello (124 hostable of the shell's 146, Explorer's
  order) and Character Map and Notepad started by their ids and hosted. **Not yet:** an app whose window isn't its own
  process' (Calculator, Settings: a UWP app's window is ApplicationFrameHost's), found by evidence (step 6b-2); a desktop
  app the shell starts without giving its process; the apps' icons (none sent yet); Margin listed as itself (needs a
  Start menu shortcut with `Unibox.Margin`).
- **Margin's keys** (feat/hosted-keys): **seen** held with Margin in front and let go with another app in front,
  Ctrl+T's palette, typing into it, Enter to the session. **Checked (2026-12-04, e2e):** a hosted app in front holding
  them (Ctrl+F4 as Margin's Close Tab, Ctrl+T's palette, above); Margin's window on another virtual desktop letting them
  go (`Margin's keys let go`); Alt+F4's guard with a hosted app in front (Margin's quit prompt, cancelled by Escape, the
  app left open), on GitHub's runner: on the PC another program holds Alt+F4 (below), so the check says so and doesn't
  press it. A key another app holds: **found** said at every change of the front window (Alt+F4's warning, the run's
  log), now said once each (`test/windows-unverified-hosted-mode`). **Not yet:** a held tab key's repeats at the
  keyboard's rate.
- **The quit prompt** (feat/hosted-quit-prompt): **seen** Alt+F4's prompt, Cancel, Quit, Always quit and Left with
  Margin in front. **Checked (2026-12-04, e2e, GitHub's runner):** with a hosted app in front (Alt+F4 through the hot
  key). **Needs a person:** the same on the PC, where another program holds Alt+F4 (which one, and whether a low-level
  keyboard hook should stand in, is open); its look in dark mode; a note of three lines.
- **Which program holds Alt+F4 on this PC** (RegisterHotKey: "already registered"): not named. Windows has no API that
  says a hot key's owner, and naming it for sure means quitting programs or hooking into them. The candidates in the
  session: Deskflow (`deskflow-core`, user-set hot keys: the first suspect), Lenovo's `FnHotkeyUtility` and
  `FnHotkeyCapsLKNumLK`, `sw2_tray`, `SmartSenseController`, `AutoModeDetect`, and the Claude desktop app. **The check
  (a person's, one at a time):** quit one, start `margin.exe --hosted`, and look in hosted.log: when "Alt+vk0x73 didn't
  register … already registered" is gone, that one held it.
- **The runs' reads** (feat/hosted-engine-ports): **seen** Calculator (packaged, UWP) and Character Map. **Checked
  (2026-12-03, e2e, `test/windows-runs-reads`; DECISIONS.md "Windows: the runs' reads checked"):**
  - an app with two windows: its frontmost hosted (`main`, Windows' reading), the other left on screen as it was;
  - an app whose only window opens minimized: never hosted (the core's acquire: only minimized windows, never), the
    open's failure said at 12 s and the app Margin started asked to quit.

  - a single-instance app's shown window closed by the person, its process left running (`fix/windows-destroyed-window`):
    heard, its item closed after the grace (said: `told (windowClosed)`); opened again, Windows' reopen starts a second
    process that hands over and exits, and the first's new window is hosted.

  - that item picked again within the grace (`fix/windows-in-grace-pick`): reopened (the core's bring-in Start: its
    window gone), the hand-over's new window adopted onto the same host and hosted; never answered `shown` without it.

  A desktop app whose Start menu shortcut names its executable (as Chrome's does): **checked by the e2e** (each test
  app is opened through such a shortcut, `Margin E2E`, and hosted). **Needs a person:** Chrome's own shortcut (its
  profile is the person's).
- **A host's close and Margin's quit** (feat/hosted-close): **seen** an app Margin started closed by its item (given
  back, `WM_CLOSE`, gone) and Margin's quit closing Paint before the window went. An app asking something as it's
  closed: **checked by the e2e** (`margin-test-app-ask.exe`, "Save changes?": shown to the person with its question,
  closed once answered); Paint's own prompt, below. The core's `asking` (a Mac app's sheet or alert) has a Windows equivalent: a modal dialog the app's
  window owns (an enabled window owned by the hosted one, with the hosted one disabled, `IsWindowEnabled` false). Read,
  it would make a row's close ask the app to quit at once and leave its window where it is (`QuitAtOnce`), as on the
  Mac; until then `asking` is always false, so its window is given back and pressed while its dialog is up (the dialog
  stays; the app may ask to save). Also **not yet:** the apps a row's close asked that didn't quit taken back
  (`TakeBackOverdue`), and the unfinished hosts kept for the crash marker (recovery).
  **Seen (2026-12-01):** Character Map's own close (its window's `WM_CLOSE`) ended its item (`its app quit`). Paint
  with a stroke not saved, closed by its row: given back to where it opened (under Margin's window), pressed, still
  open after the press (`its window closed first: stillOpen`), the item forgotten; and no save prompt at all. Paint
  doesn't act on a `WM_CLOSE` while it isn't the active window: the same message once it was brought in front showed
  "Do you want to save your work?". So the app is left running behind Margin's window with nothing asked. Its prompt is
  in its own window (XAML), not a window it owns, so reading `asking` wouldn't see it either. **Open:** how Windows
  answers it (the window brought in front before its press, or after a press that left it open). The take-back
  **seen:** 6 s after the row's close, `pid … didn't quit within its wait: Margin's again`; it quit once its prompt
  was answered (its exit heard).
- **The stray count** (refactor/windows-stray-count): **seen (2026-12-01)** Character Map, parked behind Calculator and
  shown again from outside (`ShowWindow`), hidden again by Margin before the first read 4 ms later.
- **Minimize, restore, maximize of Margin's window while hosting** (`WM_SYSCOMMAND`, as its taskbar button and
  Win+arrows send): **seen (2026-12-01)** minimized, the hosted window hidden with it; restored, back at its rect under
  Margin's window; maximized, at the new page area to the pixel.
- **Windows at their own size and at their minimum:** **seen (2026-12-01)** Character Map (no sizing border) centred at
  its own size (954 × 826 in a 2168 × 1328 page area), Paint at the page area to the pixel. Calculator's minimum
  depends on its layout and is large at 200 % (a window of it 1404 wide held 2189 tall): hosted, it's at the minimum
  it was learned at (4 px wider and 15 px taller than the page area, right edge and top at the page area's; that
  offset is the read-back of a restore-and-place, learned as a minimum until `test/windows-window-keys`, so it may
  not be Calculator's own: to look at again), and with
  Margin's window made small it stays that size, its left part past Margin's window on the desktop (`layout::fit`'s
  rule). A learned minimum is never lowered at one scale (an app whose minimum shrinks stays larger than it needs); at
  another it's scaled by the ratio (DECISIONS.md, "Windows: the PC's checks of pictures and windows").
- **Crash recovery** (feat/hosted-recovery): **seen again (2026-12-01)** with a packaged app: Calculator hosted, Margin
  ended by force, at the next start its frame given back (maximized, as found), the app asked to quit and gone 100 ms
  later, the marker gone.
- **The crash watchdog** (watch.rs, `margin.exe --watch <pid> <start>`, fix/windows-crash-watchdog): **checked
  (2026-12-03, e2e)**:
  - Margin ended by force (TerminateProcess) with one test app hosted and one parked (hidden): the parked one is on
    screen again in about 160 ms, Margin not started again. The watchdog's log (`watch.log`, capped like Margin's)
    says the end and each window given back. The apps Margin started are left running (on screen, the person's now),
    the marker is cleared, and the watchdog ends.
  - Margin and its watchdog both ended by force: the next start gives the windows back and quits the apps, as before.
  - Every quit in the run leaves no watchdog running (checked after each).
  - Its cost (6f's `--budgets`, `test/windows-budgets` 1559fd47): 1.6 MB private bytes and no CPU.

  **Not yet:**
  - an installer's update right after a quit (the image released once the watchdog ends: it ends with Margin);
  - a watchdog started inside a job that refuses breakaway (it then runs in Margin's job: Chrome's connector starts
    Margin with breakaway, so not expected);
  - the taskbar button given back (COM is now initialized before either recovery; before 2026-12-03 the start's ran
    first, so its `ITaskbarList` couldn't be made and a removed button stayed removed until the window was shown
    again: unseen either way).

  **Limits, by decision (2026-12-03):**
  - a Margin that hangs without ending never wakes it (no heartbeat);
  - `taskkill /f /im margin.exe` ends the watchdog too (the same image name), so that case recovers at the next start.
- **A check's own tool:** computer use (a screenshot, even a pointer move) minimizes the web view's own top-level window
  (msedgewebview2's `Chrome_WidgetWin_1`, titled "Margin", a tool window at Margin's window's frame) to mask it: the
  page then says `hidden`, draws nothing new and no longer follows Margin's window's size (`SetBounds` still called);
  `ShowWindow(SW_SHOWNOACTIVATE)` on it brings it back. The checks above use Win32 reads, UI Automation and the page's
  debugging port instead. **Not yet:** whether anything a person does (Win+M, a "minimize all") minimizes it too.
- **Chrome's and Edge's splits** (feat/windows-splits, feat/windows-stacked-splits): **seen (2026-12-01, throwaway
  Edge, 200 %)** stacked: the Edge item popups' band read as 58 px (29 points), the page's band between the panes 29
  points (`hostBand`), the lower popup's frame starting where the upper one ends (724 px), its band in the gap under
  Margin's window; the upper pane's page below the covered strip with its bar; Margin's window above both, no restack
  loop; the split's own drawing shown once both frames came (no 1.5 s fallback). **Not yet:** a real profile's popups
  (another band height: a profile's own window with tabs is taller, kept as the tallest covered band); 100 % and 150 %
  scales; a theme whose `--m-split-gap` is wider than the band; a divider dragged with stacked Edge panes (their
  windows follow only at the drag's end on Windows: `follows_page` isn't Windows' yet); flipping a shown split between
  side by side and stacked; three panes, a row inside a column. **For the check:** a run's own
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (the debugging port) replaces Margin's own `--disable-features=CalculateNativeWinOcclusion`:
  add it to the variable (the page was seen `hidden` after a computer-use screenshot, above, so the two weren't told apart); and the page is read from
  `target\release\app`, which `npm run build` doesn't refresh (copy `dist\app` there).
- **Chrome's and Edge's card** (feat/windows-card): **seen (2026-12-01, throwaway Edge, 200 %)** as in DECISIONS.md.
  **For a person:** the card popup's band stays under the theme's 52 pt bar at 100 %, 125 % and 150 % and with Edge's own
  title-bar settings (its vertical tabs, a title bar shown or not): the log's `top band (N points)` line refuses a card
  past 52; a real Shift+click in an item's page (the click the person makes, not a debugging one): the item never left
  above Margin's window; a link in the card's page that opens a new tab (it opens in a normal window: not the card's);
  Chrome's popup (only Edge's seen); the card at quit and after a crash.

### A space's picture (pictures.rs, WIC; webview.rs's `margin-app` scheme)

- **Turned upright by its EXIF orientation.** WIC's metadata names tried: `/app1/ifd/{ushort=274}` (JPEG),
  `/ifd/{ushort=274}` (TIFF), `/heifProps/{ushort=274}` (HEIF); the turn and flip are margin-core's `upright`. A JPEG's
  orientation 6 is **checked (2026-12-02)**: pictures.rs's test writes one through WIC's own metadata writer
  (DECISIONS.md, "Windows: the PC's checks of pictures and windows"). **Needs a person:** a phone's own photo (its maker's
  EXIF layout), and a HEIC's orientation (`/heifProps`): WIC's HEIF encoder on the PC writes no orientation (tried
  2026-12-04), so a turned HEIC can't be made here; a test photo from a phone is needed.
- **HEIC needs Windows' HEIF extension, WebP its codec.** Without them WIC can't decode it: refused ("Margin couldn't
  read that picture."). **With them, checked (2026-12-02):** an opaque HEIC made by the PC's HEIF encoder is kept, as
  JPEG. **Not yet:** a PC without the HEIF Image Extensions (taking them off the PC would change it for its person):
  refused, said.
- **The scheme from the page's https origin.** `margin-app` registered as secure, its allowed origin the page's, the
  policy's `img-src` naming it. Check (the e2e does): the picture loads in an `<img>`; nothing else of the scheme.
- **A large picture's time.** Decoding and encoding a 48-megapixel photo on its own thread; the page waits for the
  answer. **Checked (2026-12-02):** an 8000 × 6000 JPEG made in 0.44 s (release; pictures.rs's ignored
  `a_large_photos_time`). **Not yet:** the page's picker seen waiting meanwhile.

### Several Margin windows (New Window: hosted/win32.rs)

- **A hosted app that stops responding:** **found failing and fixed (2026-12-04,
  `test/windows-unverified-several-windows`):** with a hung app hosted (the test app's `hung`, Windows calling it not
  responding), showing another app held Margin's own thread until the app was ended (`switch: 10274 ms`): showing,
  hiding and moving another thread's window wait for that thread. Now a window that doesn't answer within 200 ms is
  asked without waiting (decisions/2026-12-04-windows-hung-hosted-app.md). **Checked (e2e):** the hung app hosted,
  another app shown over it and it shown again, Margin's page answering in about 30 ms throughout.
- **A card's picture from the window's own surface** (window_picture.rs; DECISIONS.md, "A card's picture: the
  window's own on Windows, the copy's on the Mac"): **seen (2026-12-02, e2e)** for a test app's window, an Edge
  item's covered by another Margin window, and a window that refuses capture (its card alone). A window that's truly hung: hosted and parked
  without holding Margin (above); its card's picture (PrintWindow with `PW_RENDERFULLCONTENT` reads DWM's surface,
  never asking the window: a test app stuck on `WM_PRINT` was pictured all the same; the 400 ms cap is unit-tested)
  **not yet** read for the hung test app; the picture as the page draws it, faded (only its arrival is checked:
  `pagePicture` sent, the log's "with its page's picture"). **Needs a person:** an elevated app's window (never hosted);
  HDR or 10-bit surfaces (the picture is GDI's 8-bit read).
- **An item moving to a window on another monitor or scale:** **checked (2026-12-02, e2e)**, window 2 on the PC's
  300 % monitor beside the 200 % one (DECISIONS.md, "Windows: the PC's checks of pictures and windows"). **Needs
  a person:** 100 % and 150 % (the PC's display settings stay as they are).
- **A close held while what it shows is parked:** **checked (2026-12-02, e2e)**, window 2 closed while it hosts: held,
  its app parked, then gone, the hold answered by the core's `Done` (never its cap). **Checked (2026-12-03, e2e,
  `test/windows-runs-reads`):** with a window that refuses to hide (the test app's `stays`), the hold is answered as
  the park is asked (about 160 ms, its cap said: `CLOSE_HOLD_MS`, 3000), the refusal found after by the reconciler and
  the window left on screen. So the cap is for a park never answered at all. **Not yet:** the cap itself (no test
  stands for an engine that never answers).

