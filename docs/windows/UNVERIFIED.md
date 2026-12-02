# What isn't verified yet

Written against Microsoft's documentation and checked only by compiling for Windows on the Mac (and the OS-neutral
parts, the link's listener among them, by tests on the Mac). One line each: what, why it might be wrong, how to check.
Log: `%LOCALAPPDATA%\Margin\logs\margin.log`.

## margin-windows (the Windows layer)

### The link's WebSocket (tcp.rs, margin-core socket.rs)

- **Windows Firewall doesn't ask about a listener on 127.0.0.1.** It prompts for programs that listen on other
  addresses; a loopback-only one shouldn't. Check: the first launch of a fresh `margin.exe` shows no "Windows Defender
  Firewall has blocked some features" dialog; margin.log says `listening on 127.0.0.1:<port>`.
- **Loopback is reachable by every local user and process, so the token carries it.** Another user's session on the
  same PC (fast user switching, Remote Desktop) can connect to the port; only the token (32 random bytes, in the
  `link`, which only this user's connector gets) lets a socket in. Check: from another user's PowerShell,
  `(New-Object Net.Sockets.TcpClient).Connect('127.0.0.1', <port>)` connects, and a WebSocket request without the token
  gets `403` (margin.log: `socket refused: wrong token`); never a `welcome`.
- **Antivirus, proxies or "web protection" on loopback.** Some security products inspect or block local HTTP and
  WebSocket traffic, or slow it. Check: with Windows Security (and any other antivirus) on, the link comes up within a
  second of Chrome starting; margin.log has no `socket ended before its hello` lines in normal use; `tick`/`tock` keep
  the link up over an hour.
- **Chrome's service worker opens `ws://127.0.0.1` with Origin `chrome-extension://<id>`.** Chrome may send another
  Origin from a worker, or none. Check: margin.log says `socket open` then `hello: chrome:p-…`, never
  `socket refused: not from Margin's extension`. Same in Edge (`hello: edge:p-…`).
- **Nagle off (`set_nodelay`) on the accepted socket.** Check: dragging a tab in the sidebar feels as quick as on the
  Mac (no 40 ms steps); margin.log never says `a connection's Nagle couldn't be turned off`.
- **The listener made again.** A bind that fails is tried every second, an accept failing for 5 s makes it again on a
  new port (`listener waiting`, `listener still waiting after 5 s: made again`). Check after sleep and wake, and a
  network change (Wi-Fi off and on, a VPN): the link comes back; a new port's `listening on` line if it was made again.
- **The `bye`s on quitting.** Dropping the listener gives queued writes 0.3 s. Check: quit Margin with the copy linked;
  its log says the app said goodbye (the overlay pages' `link: off` at once, not after 6 s).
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
  at chrome.exe's main process (the one with no `--type=`); same for Edge.
- **The connector, a console program, flashes no console window** when Chrome starts it (Chrome hides its hosts'
  consoles), nor when the app runs its `--install` (`CREATE_NO_WINDOW`). Check: nothing flashes at Margin's start or
  when a page opens.
- **The pipe's checks of both ends.** The app lets in only `margin-connector.exe` beside `margin.exe`
  (`GetNamedPipeClientProcessId` → `QueryFullProcessImageNameW`); the connector links only to the `margin.exe` beside it
  (`GetNamedPipeServerProcessId`). Paths compare case-insensitively without `\\?\`, but 8.3 short names, a `subst`
  drive or a symbolic link may make them differ. Check: margin.log never says `relay: refused pid N: not Margin's
  connector` for your own; try from a folder with a space and an accent in its path.
- **The pipe's DACL (`D:P(A;;GA;;;<SID>)`) lets this user's connector in and nobody else.** Check: linking works at
  all; another user's `margin-connector.exe` can't open the pipe.
- **`FILE_FLAG_FIRST_PIPE_INSTANCE` refuses a pipe someone else made first.** Check: in PowerShell
  `$s = New-Object IO.Pipes.NamedPipeServerStream('Margin-<your SID>')`, then start Margin: margin.log says
  `relay: Chrome and Edge can't find the app: the pipe couldn't be made` (`whoami /user` shows the SID).
- **Overlapped I/O with cancellation (CancelIoEx, then waiting for the result) never hangs or crashes.** Check:
  restart the app 20 times (`taskkill /im margin.exe`, start it) while Chrome is open; each time the copies link again
  (the connector waits for the app and says `waited`; the app answers `appUp`).
- **The connector starting the app outlives the connector.** Chrome may run hosts in a job that kills its processes
  when the host exits and refuses `CREATE_BREAKAWAY_FROM_JOB`. Check: quit Margin, open a new tab in Chrome (the copy
  asks; the connector starts the app); close the tab: `margin.exe` must still be running in Task Manager.
- **The connector inherits none of Chrome's handles to the app.** Otherwise Chrome's port wouldn't close when the
  connector exits. Check: after `port.disconnect()`, the connector process is gone within a second.
- **The version check.** Built with the same `MARGIN_APP_VERSION`, both link; another version's connector exits on
  the app's welcome (the browser starts the new one next time). Built without it, the connector isn't checked.

### The host registration, one instance, sign-in (connector `--install`, app.rs, instance.rs)

- **Chrome Beta, Dev and Canary read `HKCU\Software\Google\Chrome\NativeMessagingHosts`.** Canary may use its own
  key (`Google\Chrome SxS`). Check: the link comes up in each; "Specified native messaging host not found" in the
  service worker's console means not.
- **Brave and Chromium's keys.** Check the same way in each.
- **The host file's `path` with spaces or non-ASCII letters.** JSON-escaped, absolute. Check: install under a folder
  with a space and an accent.
- **The install at each launch.** margin.log says `the browsers' host files written: N` (the registry keys are written
  every time, so N is at least 4), never `weren't written` or `no connector beside margin.exe`.
- **An older registration naming `margin.exe`** (from before the connector): Chrome starting it makes it exit at once;
  the app's next launch points the browsers at the connector. The old `NativeMessagingHosts\com.unibox.margin.json`
  under `%LOCALAPPDATA%\Margin` is left behind, unused.
- **`Local\Margin-<SID>` is one per sign-in session.** Fast user switching gives each session its own app (wanted).
  Check: double-click `margin.exe` twice; margin.log says "another Margin is running" once.
- **Opening at sign-in through the Run key.** Settings › Apps › Startup can turn it off apart (`StartupApproved`),
  which `opens_at_login` doesn't read. Check: turn it on, sign out and in; margin.log says "starting at sign-in".

### Windows (browsers.rs, screens.rs)

- **The frame filter finds exactly the browser windows.** `Chrome_WidgetWin_1`, no owner, not a tool window, visible:
  picture-in-picture, undocked DevTools, installed web apps and popup windows are such windows too. Check: with each
  open, `browser_windows()` against `chrome.windows.getAll()`; add a filter (topmost for PiP) where they differ.
- **Bounds: DWM's visible frame vs. `windows.get`'s GetWindowRect.** They may differ by invisible resize borders, and
  by 8 px each side for a maximized window. Check: compare `BrowserWindow::bounds`/`outer` with `windows.get` for a
  normal, a maximized and a snapped window; the binder matches on whichever agrees.
- **DIPs on monitors at different scales.** The layout follows Chromium's shape (screens.rs) but its offset rule may
  differ. Check: a window on a 100% monitor beside a 150% primary; compare `bounds` with `windows.get` (left, top).
- **Elevated browsers.** `OpenProcess` on a Chrome running as administrator fails from a normal Margin: not found.
  Check: start Chrome "as administrator": no overlay (expected), no errors in the log.
- **The window events.** Out-of-context hooks: foreground for every process, the rest per browser pid (the browser
  process owns all its top-level windows). Check: move, resize, minimize, restore, switch virtual desktops
  (EVENT_OBJECT_CLOAKED), open and close windows: each makes the shell read again.
- **EnumWindows' order is the z-order, front to back.** Check: two Chrome windows overlapping; the front one has the
  lower `order`.

### Overlays, pointer, keys (overlay.rs, pointer.rs, hotkeys.rs)

- **`WS_EX_LAYERED` (alpha 255) with `WS_EX_NOREDIRECTIONBITMAP` and a DirectComposition visual.** The web view must
  show, with its transparent pixels showing the browser. Check: an overlay over Chrome with a theme; if it's black or
  invisible, drop `WS_EX_LAYERED` (and find another pass-through) or use `SetLayeredWindowAttributes` differently.
- **`WS_EX_TRANSPARENT` turned on and off takes effect at once.** Check: clicks over the page slot reach the page,
  clicks over the sidebar don't, moving quickly between them.
- **Kept just above the browser window.** `SetWindowPos` after the window above the browser's, from a background
  process; the browser coming forward on a click puts the overlay under it until the shell restacks on the
  foreground event. Check: click the browser, switch apps with Alt+Tab, overlap another app's window: no frame
  without the overlay that a person would notice.
- **Taking the keyboard: `SetForegroundWindow` on the overlay.** Allowed only while Margin got the last input (a hot
  key, a click in it). Check: the palette key, then typing goes to the palette; Escape gives it back to Chrome. Note:
  Chrome's window shows as inactive meanwhile (no non-activating key windows on Windows).
- **A click in the overlay never takes the keyboard from Chrome** (`WS_EX_NOACTIVATE`, `MA_NOACTIVATE`). Check: click
  the sidebar, then Ctrl+L: Chrome's address bar takes it.
- **Touch and pen.** Only mouse messages are forwarded (Windows promotes touch to mouse); `SendPointerInput` isn't used.
  Check on a touch screen: taps work; pinch and pen pressure won't.
- **The pointer poll's rate.** `SetTimer(16 ms)` follows the system timer: ~64 Hz, or ~32 Hz on some machines.
  Check: log the samples' spacing; if 32 Hz, use a multimedia or waitable timer.
- **WM_HOTKEY on a message-only window.** Check: a hot key while Chrome is in front reaches the shell.
- **Held keys repeat, and the repeats are marked.** RegisterHotKey without `MOD_NOREPEAT` repeats at the keyboard's
  rate; `repeat` is true until the key is let go (polled every 30 ms). Check: hold the next-tab key.
- **Printable keys in other layouts.** The key's scan code → the layout of the window in front. Check on AZERTY:
  the palette's Ctrl+T is the key in the T place of a US keyboard, as on the Mac.
- **Win-key combinations.** Windows keeps most for itself: they fail to register (reported). Check the log.

### The web view (webview.rs, serve.rs, bridge.rs)

- **Nothing reaches the network.** `WebResourceRequested` with `*`, all contexts and (where the runtime has
  `ICoreWebView2_22`) all request sources, workers included, answers every request; `--disable-background-networking` and SmartScreen off for the runtime's own.
  WebSockets aren't seen by that event (the CSP's `connect-src 'none'` blocks them). Check: Resource Monitor's Network
  tab or Wireshark, filtered to `msedgewebview2.exe`, while the overlay runs: no connections.
- **The CSP header on the app's own responses is applied.** Check: in the page, `fetch('https://example.com')` fails
  with a CSP error in the console (open DevTools only in a debug build).
- **The transparent background.** `DefaultBackgroundColor` alpha 0 and `WEBVIEW2_DEFAULT_BACKGROUND_COLOR=00000000`
  (its format may want another spelling). Check: no white flash as an overlay first shows.
- **Mouse forwarding.** Wheel deltas (signed, as `mouseData`), horizontal wheel, X buttons, double clicks, leave, the
  capture while dragging, and the page's cursor. Check: scroll the sidebar, drag a tab, hover links (hand cursor).
- **Keyboard focus by `MoveFocus` under visual hosting.** Check: after `take_keyboard` and `focus`, the palette's field
  takes typing.
- **Script dialogs off without a handler.** `alert()` should return at once. Check: `alert(1)` in the page.
- **The page's bridge.** `overlay.ts` speaks WebKit's `messageHandlers` only: the WebView2 side (`postMessage({ id, op
  })`, replies as `message` events) is a reviewed change to shared code still to make (BRIEF.md). Check after it.
- **The rasterization scale follows the overlay's monitor.** Check: drag a browser window to a monitor of another
  scale: the overlay's text stays sharp.

### The app's start (app.rs, log.rs)

- **DPI awareness from `SetProcessDpiAwarenessContext` rather than a manifest.** Some APIs read the manifest only. Check:
  on a 150% monitor, overlays line up with Chrome's windows to the pixel; else embed a manifest (`dpiAwareness`
  PerMonitorV2) with a build script.
- **The log rotating.** Rust opens files with FILE_SHARE_DELETE, so a rename while the file is open should work.
  Check: margin.log rotates to margin.1.log at about 1 MiB.

## The shell's glue (margin-core `shell`, margin-windows `host.rs`)

Ported from Shell.swift and tested on the Mac with fake inputs; what only Windows can confirm:

- **The hello's browser and pid.** The copy says its browser by its user agent (`Edg/`: `edge`) and the pid its
  connector told it (the browser's main process), and the shell trusts them, as the Mac does; Edge's copy is
  `edge:<profile>` (its data under `data\edge\…`). Check: Edge and Chrome linked at once; margin.log says
  `hello: edge:p-…` and `hello: chrome:p-…`, and each overlay's `platform.browser` is right.
- **A link's windows are its hello pid's process tree.** Chromium's top-level windows belong to its main process (the
  connector's grandparent); the driver maps each window's process to its main one (same executable up its parents).
  Check: Chrome and Chrome Beta (or two user-data folders) open at once: each binds only its own windows (margin.log's
  binder lines).
- **Windows that aren't in full screen get an overlay too** (decided 2026-11-09: `Options::windowed_too` on in
  host.rs; off on the Mac), over the page area only (`planner::windowed_frame`): the viewport's size, centred between
  the frame lines, its bottom on the visible frame's. Check: a normal and a maximized Chrome window: the sidebar sits
  under the tabs and address bar, never over them, flush with the page's left edge and bottom (no gap, no overlap of
  a few pixels); F11 then puts it over the whole window, and leaving F11 back under the toolbar.
- **The page's box in a windowed window lines up with the sidebar.** The layout's insets are measured from a window
  placed where the copy takes its page to be (`windowed_frame`'s second rect: `boxFromLayout` takes all of the
  missing width, 16 points of invisible borders on Windows, to be on the left). Check: the page's content starts
  exactly at the sidebar's edge, at 100 %, 125 % and 150 % display scale; if it's off by the border width, the copy's
  viewport isn't what windowed_frame assumes.
- **A maximized window binds.** `GetWindowRect` reaches 8 px beyond the screen when maximized (`windows.get` reports
  that); the binder's tolerance is 8 points, exactly that at 100 %. Check: a maximized window gets its overlay at
  100 % and 150 %; if not, margin.log's binder lines say why.
- **Dragging or resizing a windowed window:** the overlay follows from the location events' 30 Hz bursts, so it can
  trail the window by a frame or two. Check: drag a window around quickly; resize it from each edge.
- **Other apps' windows over a windowed browser** stay over Margin's overlay too (it's just above its browser
  window). Check: a Notepad window half over Chrome: Notepad covers the sidebar where it overlaps.
- **The front window while an overlay has the keyboard.** Windows makes the overlay the foreground window (the Mac's
  panel never is); the shell then takes the overlay's browser as in front, so the keys stay held. Check: Ctrl+T, type
  in the palette, Ctrl+T again closes it; Escape gives the keyboard back to Chrome.
- **A lost foreground blurs the page** (the Mac's `blur`): clicking the browser while the palette has the keyboard
  closes it. Check: open the palette, click the page: it closes, and Chrome takes the typing.
- **`conceal` is alpha 0 on the layered window** (`Overlay::set_alpha`), the pointer passing through: a window missing
  from one read, or its page (a video) in full screen. Check: a video full screen in a full-screen Chrome: no sidebar
  over it, only the tab and space keys held; back: the sidebar again.
- **Restacking.** Each read checks the overlay is just above its window (`stacked_above` over EnumWindows' order) and
  restacks it if not. Check: click Chrome's page; the overlay is back above it within a read (at most 250 ms).
- **Reads coalesced to 60 a second** (`READ_GAP`): a drag's location events are one read per 16 ms. Check: drag a
  window: CPU stays modest.
- **Reconnecting.** A socket gone (the service worker restarted, `closed by the extension (1006, no close frame)`):
  the overlays stay 6 s with `link: reconnecting`, then close; the copy linking again within that takes them back.
  Check: reload Margin in `chrome://extensions`: the overlay dims and comes back.
- **The theme picker** is `IFileOpenDialog` on its own thread, owned by the overlay's window: `.margintheme` files, or a
  theme folder's `theme.json` (its folder imported). Check: Settings › Import theme: the dialog comes up in front of
  full-screen Chrome; a folder through its theme.json imports; Cancel does nothing.
- **`copyText`** writes `CF_UNICODETEXT`. Check: copy a link from the overlay, paste it in Notepad.
- **The quit.** On WM_QUIT the shell says `bye` on each link and closes the connectors' pipes; the listener gives the
  `bye`s 0.3 s to go. Check: quit Margin; the copy's log says the app said goodbye.
- **The profile switch** (close-based, `ProfileSwitch`) with Chromium's words (`BrowserWords::chromium`): a profile
  with no window can't be opened by Margin yet (`--profile-directory` isn't wired). Check: two Chrome profiles' spaces
  in one sidebar; a switch opens the other profile's window full screen and closes the old one (or keeps it with a
  draft); a profile with no window says how to open one.
- **One clock.** The shell runs on the wall clock (`time::now`, as the copies' `focusedAt` are); a clock change while
  it runs shifts its timers once. Check: change the time in Settings while linked: nothing sticks.
- **Hosting apps (2026-11-18, `src/hosting.rs`).** margin-core's reconcile driver (`host::driver`) with Windows's own
  calls: a hosted window kept at the page area with `SetWindowPos` and shown with `SW_SHOWNOACTIVATE`, parked with
  `SW_HIDE` (no taskbar button; DWM's cloak is refused for another process's windows), a minimized one put back, one
  whose window went closing its item. Only window mode exists here (no Spaces, no full screen of the Mac's kind).
  Compile-checked for both Windows targets and unit-checked (what a window's facts mean as a situation); not wired into
  the Windows shell's loop yet, never run on Windows. Check: an app hosted at the page area, parked and shown again,
  minimized and put back, its window closed by the person, its taskbar button gone while parked; `SetWindowPos` on an
  elevated app's window (refused: said, not retried).
  *Superseded 2026-11-22 by "Hosting (the hosted design)" below: a minimized shown window is now Margin's minimize.*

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
  **Not yet:** one display on this PC (a second needs the laptop's lid open: Tirth's).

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
  of the app over Margin's: **not yet** (no 120 fps recording; the display runs at 29 Hz).
- **An app that raises its own window again and again** is stopped at the third time in 5 s (`restack 3 times within
  5 s: left in front`). Hard to make on purpose; note it if the log ever says so.
- **Alt+Tab.** Margin's window and the hosted window are both listed (decision 1 in the plan). Pick the hosted one: it
  comes in front with the keyboard and Margin's window goes back over it (`restacked 1`). Pick Margin: its window, the
  hosted one under it.
  **Seen:** Alt+Tab from the hosted app to Margin: Margin's window in front, the app under it. Picking the hosted app's
  own entry: **not yet** (it needs Alt held through several Tabs).
- **Minimize, restore, maximize.** Minimize Margin's window (its button, Win+↓, the taskbar): the hosted window is
  hidden with it; restore: both back, the app at the page area. Win+↓ while the app has the keyboard: Margin's window
  minimizes too (`MinimizeMargin`). Win+↑ while the app has it: Margin's window maximizes (`MaximizeMargin`) and the
  app is placed at the new page area. Win+D, then Win+D: both back, in order.
  **Seen:** minimize (the theme's button, once fixed) parks the app and Margin's taskbar button brings both back;
  maximize and restore place the app at the new page area (2.6–4.2 ms); Win+D hides both (`park again`) and Margin's
  taskbar button brings both back. Win+↓/Win+↑ with the app's keys and a second Win+D: **not yet**.
- **A window that can't be resized** (charmap): centred in the page area at its own size. A window with a minimum wider
  than the page area (make the check window narrow): at its minimum, its right edge at the page area's, the rest under
  the sidebar's room; never a fight (the log settles after one look).
  **Seen, wrong:** Character Map (no sizing border, 1461 × 1295 of its own) is stretched to the page area (2430 × 1842):
  `SetWindowPos` resizes any window, so the read-back never shows it can't be resized. To fix with margin-core's
  `layout::window_frame` and the window's own size from before its first placement (its own branch).
- **Its window closed by the person** (the app's own close, Alt+F4 into it): the check ends (`closeItem` after 1 s).
- **An elevated app.** Start Notepad as administrator, then `--host-check <its window>`: `not hosted: Elevated`, nothing
  moved. Also check `process::integrity` reads a normal app as 0x2000 and the elevated one as 0x3000 (or fails: then
  the refusal comes from `SetWindowPos` failing instead; the log says `Windows refused`).
- **Virtual desktops.** Move Margin's window to another desktop (Task View, right-click, Move to): the log says
  `OtherDesktop` once. What the session does then is step 6's.
- **Given back as found.** Host an already open, maximized window (`--host-check <window>`), then close Margin's window:
  the app is maximized again, where it was, with its taskbar button.
- **Crash recovery.** Host a window, then `taskkill /f /im margin.exe`: the hosted window stays hidden or under where
  Margin was (expected). Start `margin.exe --host-check` again (any target): the log's first lines say `recovery: window
  … given back: true` and the window is back as it was; `%LOCALAPPDATA%\Margin\hosted.json` is gone after.
- **The budgets.** At rest with a window hosted: `typeperf "\Process(margin)\% Processor Time" -si 1 -sc 60` reads 0
  (no timer runs at rest; only window events wake it); Task Manager's private memory for margin.exe in the check is a
  few MB. A look's time in the log (µs) after a click in the hole or a move of Margin's window: under 16 ms (16000 µs).
  **Seen:** a restack 3.6–5.6 ms, a placement after maximize or restore 2.4–4.2 ms, a park 4.7–9.7 ms; but the first
  placement of a window 44–56 ms and showing it again after a park 18–31 ms, over the budget: which call costs is
  **not yet** timed. The idle CPU and memory: **not yet**.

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
  (`--no-startup-window`) while not running quits at once (exit 0): why the start window. **Not yet, for Tirth on his
  own Edge and Chrome (Margin's copy installed in a profile, never a throwaway):**
  1. Edge closed, an item of that profile's space picked: Edge starts with no window on any screen (none in the
     taskbar or Alt+Tab; a flash is a fail), the item shows in Margin's page area, and margin.log says "a copy's folder
     learned" (once; `browser.json` in `%LOCALAPPDATA%\Margin\data` has the profile's folder).
  2. Edge closed again, the item picked again: the same, with "its folder known".
  3. Edge open with that profile closed (another profile's window open): the item picked: its folder known, the profile
     loads with no window, the item shows; with its folder not known yet: the `browser-profile` notice.
  4. Edge's "Startup boost" or "Continue running background extensions" on: Edge counts as running (its `lockfile`
     held): nothing learned, the `browser-profile` notice until the profile's folder is known.
  5. A profile set to open its previous session ("Open tabs from the previous session"): whether its windows restore
     on the desktop when Margin starts Edge (the start window's URL doesn't stop a restore).
  6. Margin quit: Edge's start window gone, Edge itself gone when it has no window of the person's; Margin ended by
     force: Edge left running with its start window hidden (open: closed at the next start, or left).
  7. The same with Chrome (`chrome.exe` from App Paths, `%LOCALAPPDATA%\Google\Chrome\User Data`).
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
- **New tabs from a hosted item's page** (feat/new-tab-items, DECISIONS "New tabs from a hosted Chrome or Edge item
  become Margin items"). **Seen (2026-12-01, throwaway Edge):** `window.open` â†’ a new item right below its opener,
  shown, its popup made around its tab; a Ctrl+click and a middle click (trusted, the debugging port's input) â†’ items
  opened parked, hidden, the item in front staying in front, one picked â†’ shown by window moves alone; a page's sized
  `window.open` â†’ left as the browser's, in front of Margin. **The flash:** the person's own Edge window in front for
  320 ms before Margin is again (Chromium activates it as it adds the tab). **Not yet, for Tirth:**
  1. With eyes, on his own Edge with Margin's copy: the flash of his Edge window (and whether it's his real window that
     comes up, with his tabs), a link's new item shown with its page as it was opened (logged in, no second load).
  2. A real Ctrl+click and middle click with the mouse; Shift+click (Chromium makes a new normal window: a new item
     too); a link that opens in a named target twice (`target="x"`): the second into the same tab, no second item.
  3. An OAuth or sign-in window (e.g. "Sign in with Google" on a site): it works, and stays above Margin while its
     item is shown (feat/item-own-popups): a click back into Margin while it's active leaves it above Margin; a switch
     to another item hides it, back shows it; it closes itself when signed in, Margin never closes or moves it.
  4. A page that opens many tabs at once: each an item, none lost; the item windows' cap (6) and sleep's checks.
  5. Chrome.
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
- **App Paths.** `chromium::executable("chrome.exe")` and `("msedge.exe")` find both browsers on a stock install
  (per-user Chrome installs register under HKCU).
- **A copy ↔ its profile folder** (the mark opened from the command line: `chrome.exe --profile-directory="Profile 1"
  chrome-extension://njeebbcmlenfopaecfbphgcfihbdmkec/newtab/newtab.html?mark=abcd1234`): does Chrome open an extension
  page from its command line, in that profile? If not, the plan's mapping needs another way (§3.3).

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
  "The theme's window controls on Windows"). **Not yet:** a drag by the title area. **Open:** right after a restore by
  the control, the sidebar comes out a move late (the page draws its hidden sidebar only at the next input).
- **A resize, a maximize, a move to a monitor at another scale:** the web view follows the window's size; the page lays
  out again. **Seen (2026-12-01):** eight resizes in a row, each followed (the page's size and the page area); a
  maximize (the page 1280 × 752, the hosted window at the new page area to the pixel) and a restore. A monitor at
  another scale: **not yet**.
- **A field of Margin's taking the keys** (the palette, a rename): the window takes the keyboard (`take_keyboard`).
  **Not yet** checked.
- **Chromium's occlusion check off** (`--disable-features=CalculateNativeWinOcclusion`, `--hosted`'s environment only, in
  its own user data folder `%LOCALAPPDATA%\Margin\WebView2Hosted`): with it on, the shown window's page was `hidden` and
  drew nothing. With it off, nothing pauses Margin's page when it's covered or minimized: its idle CPU then, **not yet**
  measured (step 6f). If the page never learns it's hidden it may keep animating behind other windows: then the window
  tells it itself, on `WM_SIZE` minimized and when it's cloaked (another virtual desktop), through the core's page-out
  and `visible` facts, as the Mac's `pageOut` rule does. **Seen (2026-12-01):** minimized, the page still says
  `visible`.
- **The budgets at rest** (`typeperf "\Process(margin)\% Processor Time" -si 1 -sc 60`, private memory): **not yet**.
- **The ground before the page draws** (feat/hosted-window-ground): seen in light mode (the system's white on a first
  launch, then the core's ground, kept). **Not yet:** dark mode's first launch (the system's colour should be dark),
  and whether a flash of it shows at all to the eye between the window's showing and the page's first frame.
- **The apps** (feat/hosted-apps): **seen** the palette's list in the hello (124 hostable of the shell's 146, Explorer's
  order) and Character Map and Notepad started by their ids and hosted. **Not yet:** an app whose window isn't its own
  process' (Calculator, Settings: a UWP app's window is ApplicationFrameHost's), found by evidence (step 6b-2); a desktop
  app the shell starts without giving its process; the apps' icons (none sent yet); Margin listed as itself (needs a
  Start menu shortcut with `Unibox.Margin`).
- **Margin's keys** (feat/hosted-keys): **seen** held with Margin in front and let go with another app in front,
  Ctrl+T's palette, typing into it, Enter to the session. **Not yet:** a held tab key's repeats at the keyboard's rate; a
  key another app holds said once; Margin's window on another virtual desktop letting its keys go; a hosted app in
  front holding them (step 6b-2); Alt+F4's guard and Margin's quit prompt (wave 3's words).
- **The quit prompt** (feat/hosted-quit-prompt): **seen** Alt+F4's prompt, Cancel, Quit, Always quit and Left with
  Margin in front. **Not yet:** with a hosted app in front (step 6b), where Alt+F4 needs the hot key and another program
  on this PC already holds it (which one, and whether a low-level keyboard hook should stand in, is open); its look in
  dark mode; a note of three lines.
- **Which program holds Alt+F4 on this PC** (RegisterHotKey: "already registered"): not named. Windows has no API that
  says a hot key's owner, and naming it for sure means quitting programs or hooking into them. The candidates in the
  session: Deskflow (`deskflow-core`, user-set hot keys: the first suspect), Lenovo's `FnHotkeyUtility` and
  `FnHotkeyCapsLKNumLK`, `sw2_tray`, `SmartSenseController`, `AutoModeDetect`, and the Claude desktop app. **The check
  (Tirth's, one at a time):** quit one, start `margin.exe --hosted`, and look in hosted.log: when "Alt+vk0x73 didn't
  register … already registered" is gone, that one held it.
- **The runs' reads** (feat/hosted-engine-ports): **seen** Calculator (packaged, UWP) and Character Map. **Not yet:** an
  app with several windows (`main`, `focused`), a minimized one, a desktop app whose shortcut names its executable
  (Chrome's), a second process started by a reopen.
- **A host's close and Margin's quit** (feat/hosted-close): **seen** an app Margin started closed by its item (given
  back, `WM_CLOSE`, gone) and Margin's quit closing Paint before the window went. **Not yet:** an app asking something
  as it's closed. The core's `asking` (a Mac app's sheet or alert) has a Windows equivalent: a modal dialog the app's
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
  it was learned at (4 px wider and 15 px taller than the page area, right edge and top at the page area's), and with
  Margin's window made small it stays that size, its left part past Margin's window on the desktop (`layout::fit`'s
  rule). A learned minimum is never lowered (an app whose minimum shrinks stays larger than it needs).
- **Crash recovery** (feat/hosted-recovery): **seen again (2026-12-01)** with a packaged app: Calculator hosted, Margin
  ended by force, at the next start its frame given back (maximized, as found), the app asked to quit and gone 100 ms
  later, the marker gone.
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
  **For Tirth:** the card popup's band stays under the theme's 52 pt bar at 100 %, 125 % and 150 % and with Edge's own
  title-bar settings (its vertical tabs, a title bar shown or not): the log's `top band (N points)` line refuses a card
  past 52; a real Shift+click in an item's page (the click the person makes, not a debugging one): the item never left
  above Margin's window; a link in the card's page that opens a new tab (it opens in a normal window: not the card's);
  Chrome's popup (only Edge's seen); the card at quit and after a crash.

### A space's picture (pictures.rs, WIC; webview.rs's `margin-app` scheme)

- **Turned upright by its EXIF orientation.** WIC's metadata names tried: `/app1/ifd/{ushort=274}` (JPEG),
  `/ifd/{ushort=274}` (TIFF), `/heifProps/{ushort=274}` (HEIF); the turn and flip are margin-core's `upright`. Only
  pictures without one are checked (the e2e's, made by WIC or by hand). Check: a phone's portrait JPEG (orientation 6)
  and a HEIC, chosen as a background, stand upright.
- **HEIC needs Windows' HEIF extension, WebP its codec.** Without them WIC can't decode it: refused ("Margin couldn't
  read that picture."). Check: a HEIC on a PC without the HEIF Image Extensions: refused, said; with them: kept.
- **The scheme from the page's https origin.** `margin-app` registered as secure, its allowed origin the page's, the
  policy's `img-src` naming it. Check (the e2e does): the picture loads in an `<img>`; nothing else of the scheme.
- **A large picture's time.** Decoding and encoding a 48-megapixel photo on its own thread; the page waits for the
  answer. Check: a large phone photo kept within a few seconds, the page's picker waiting meanwhile.

