# Margin for Windows, end to end

`margin.exe` (hosted, its default launch) driving real windows, checked from outside: the Windows counterpart of the Mac's
`tools/app-tests` e2e. CI runs it on GitHub's Windows runners ("Margin for Windows end to end" in
`.github/workflows/ci.yml`, planned by `scripts/ci-plan.mts`'s `windows_e2e`).

## What's here

- `test_app.rs`: Margin's own test app (the Mac's Chameleon), a plain Win32 window; never a person's app. Its title
  says who it is and its state (`Margin Test App B [open]`, `[asking]` while its close asks to save). Its name and
  mode come from its file's name, so renamed copies are other apps to the Start menu: `margin-test-app-a.exe`,
  `-b.exe`, `-ask.exe` (its close asks "Save changes?"), `-slow.exe` (its window made 3 s after it starts) and
  `-private.exe` (it refuses to be captured, `SetWindowDisplayAffinity`), `-two.exe` (a second window beside its
  first), `-minimized.exe` (its window made minimized), `-single.exe` (one instance: a second start hands over to the
  first, and its window's close leaves its process running), `-stays.exe` (its window refuses to be hidden),
  `-fixed.exe` (no sizing border), `-pushy.exe` (it raises its own window to the top every 0.4 s, never activating it),
  `-found.exe` (the run starts it itself, as a person would, never Margin) and `-hung.exe` (2.5 s after its window
  shows, its thread stops answering for 60 s: an app not responding).
- `probe.rs`: what the harness reads of the screen and does to it, each a command printing JSON (windows front to
  back with their frames, the window at a point, the foreground, keys (the arrows among them), a dialog's button,
  close, minimize, restore, maximize, whether Windows calls a window not responding, the monitors with their work areas and scales, a window moved).
  Every key chord lets go of every modifier after it.
- `run.mts`: the harness (Node, no packages). It drives Margin's page over WebView2's DevTools port and Edge's copy
  over Edge's, reads windows through the probe and Margin's log, and prints `ok N - …` / `not ok N - …`.

The test app and the probe are built only with `--features e2e` (`required-features`): a release never has them.

## Run it

```powershell
npm run build
cargo build --release -p margin-windows -p margin-connector --features margin-windows/e2e
node app/platforms/windows/e2e/run.mts
```

`--only apps` or `--only edge` runs a part (`--only edge` ends with the Edge part: the quit, sign-in and crash checks
build on the apps part's); `--keep` leaves the run's folder (its logs); `--budgets` runs none of the
checks and measures the budgets at rest instead (three test apps hosted: Margin's own processes' CPU over 60 s by
process, a page-sized motion's frames, 20 switches timed by the core's `switch: N ms` lines, private bytes after them,
and again with another app in front for 30 s). It fails when Margin's own share (margin.exe and its watchdog) is over
its budget or WebView2's processes are over their baseline's regression line (docs/HOSTED-WINDOWS-CHROMIUM.md §5); the
switch's time is said, never failed on. `MARGIN_E2E_SLOW` multiplies
every wait's cap (1 here, 3 on CI); a wait is for evidence (a log line, a window, the page's state), never a fixed
sleep. Timings are said in the output, never failed on.

## What it never touches

(But one thing: each Margin it starts writes the browsers' host files, as any start does, so on a PC they name
`target\release`'s connector until another Margin is started.)

- Margin's own data: everything goes under the run's folder (`MARGIN_DATA_ROOT`, a test override Margin says in its
  log at start). The page's DevTools open on a port of the run's own (`MARGIN_TEST_DEVTOOLS_PORT`, the same kind).
- Edge: a throwaway `--user-data-dir` in the run's folder, with `dist/chromium` loaded; its processes ended after.
  Margin is told that folder too (`MARGIN_TEST_BROWSER_DATA`), for any browser it starts itself; a test run naming
  none starts none. After every check the run lists Edge's and Chrome's main processes started since it began and
  fails on any not on its own folder (the person's own browser, never).
- The Start menu: a `Margin E2E` folder of shortcuts to the test apps, removed after the run whatever happened (CI
  removes it again in a step that always runs).
- Keys go only into a window of the run's own once it has the keyboard (the probe reads the foreground first).
- Margin's registration as a browser and to open at sign-in: under the run's own key (`MARGIN_TEST_RUN_KEY`), removed
  after; Windows Settings is never opened by a test run (said in the log instead).
- ApplicationFrameHost is stopped only on CI (it frames packaged apps' windows, the person's among them on a PC), and
  Settings and Windows Security are opened there only, then closed (by Margin, and ended after whatever happened).

## The checks

Margin's window and page; the browsers' host files written at its start (at least 4); the page's script dialogs
returning at once (`alert`, `confirm`: none shown); a fetch to the web refused by the page's policy (`connect-src`); the
test apps among its apps; a browser profile's set (written before the first start)
imported into the library once; an app hosted at the page area under Margin's window;
another, the first parked; back to the first; New Window (a second Margin window on the first's space, moved onto
another monitor where the PC has one, an app shown there inside it moving the engine with it and the first window's
card with its app's picture, the first in front taking its app back, the second in front again and closed while it hosts: held while its app
parks, then gone with Margin running); a window that refuses capture: its card alone; a Margin window closed while it hosts a window that refuses to hide
(its close held with its cap said, answered as the park is asked, the refusal said after, the window left on screen); Margin minimized and restored (its title bar's command and ShowWindow); Windows' keys with the hosted app holding the
keyboard: Win+↓ (Margin minimized with it, restored: back), Win+↑ (Margin maximized, the app at its new page area,
restored: both back), Win+D twice (both out of sight, then both back; never pressed a third time); full screen and back; a setting kept in Margin's own store; a space's picture (chosen in its picker, dropped, served
by its id alone, junk refused, removed at the next start when no space names it); auto-archive; opening at sign-in (under
the run's own key, never the person's Run key; Settings' switch off and on; Windows' Startup switch said); Copy Link
on the clipboard; a theme imported, previewed, used and removed;
a split side by side, then stacked;
Ctrl+W in Margin's page (its Close Tab); a close that asks (the app shown with its question, answered); an app slow
to show its window started once; an app with two windows (its frontmost hosted, the other left on screen); an app
whose only window opens minimized (its card says so with Show it here, its app never quit; Show it here restores the same window and hosts it); a
window that can't be resized (hosted at its own size, centred, never stretched); an app that raises its own window
again and again (put back under, then left in front at the third time within 5 s, said); Margin moved by the keyboard
to a monitor at another scale and back where the PC has one (the page area laid out again, the app at it); an app the
person opened, maximized, hosted and given back as it was found; the hole (the page area's middle the hosted app's, Margin's
frame beside it Margin's); a
single-instance app's window closed by the person (its item closed; opened again, a second process hands over and the
first's new window is hosted; picked again within the grace: reopened, the new window adopted onto the same host); Ctrl+F4 in a
hosted app; Ctrl+T with a hosted app holding the keyboard (the palette opened, Margin's window given the keyboard, the
keys typed in its field); Alt+F4 with a hosted app holding the keyboard (Margin's quit prompt, never the app's close;
Escape cancels it; not pressed where another program holds the hot key, said); another virtual desktop letting Margin's
keys go; a hosted app that stops responding (Margin's page answering all the while, another app shown over it and it
shown again); no connection of the web view's to an address off the PC; `margin.exe` started as a browser's host exiting at
once; on GitHub's runner only, an open right after ApplicationFrameHost restarted (Settings opened, closed by
Margin and its frame gone, ApplicationFrameHost stopped, Windows Security opened: its frame hosted with the new
process's pid, never the stopped one's; skipped on the PC, where ApplicationFrameHost frames the person's own apps); Edge's copy linked and its profile named on the page; a setting of the pages' reaching it; an Edge item in its own popup, its row following its page's title; a link opening a new tab (a new item in a popup of its
own); two Edge items stacked with the band between them; the card from Quick Tab, expanded in place, another closed;
an Edge item's card in window 1 with its picture while another Margin window covers it; Ctrl+Alt+↓ with an Edge item in front
(the next row, Margin's);
Alt+F4 (Margin's quit prompt, Alt+F4 again quits); Margin's window's close; a start at sign-in (its window out of
sight until a second launch shows it, the second saying once that another Margin is running); a crash with its watchdog (`margin.exe --watch`: the hidden window given back at
once, Margin not started again; every quit leaves no watchdog running); a crash that takes the watchdog too and the
next start's recovery. With Edge's copy linked: the link's socket turning away an upgrade without the token, or with it
from no extension (403, said, no welcome); links from other apps, `margin.exe --link` called as Windows would (the
PC's default browser never changed; docs/LINK-ROUTING.md): Margin's registration as a browser under the run's own key,
a link handed to the running Margin and opened in the space it came from (its Edge item hosted, its address never
logged), an address holding `"` and flags taken whole, `javascript:` and `file:` refused, a rule's link said with Open
Here Instead and brought back by it, and two links while Margin starts (the one that started it, one handed over
before its window takes messages: no second Margin); Margin quit and started again with Edge open, its copy told goodbye at each quit (its worker's own words) and linking
again each time (3 times; `MARGIN_E2E_RESTARTS` for more); the connector's version check (another version's exits at Margin's welcome, Margin's own stays linked); its connector this build's, started by Edge's main process through
`cmd.exe /d … /c`; the copy reloaded: its native port's connector gone within a second of the port's close (its exit
time read from its own process, opened before), the copy linking again; Margin ended by force and started again as
many times, the copy linking again each time; every link the run made with Nagle turned off (never said otherwise);
a covered Edge item with Margin's window maximized and restored (its window following, its middle its own, the strip
over its band Margin's); from a covered Edge item to an app (the strip's point the app's, the app at the whole page
area); two Edge items asked at once (each its own popup, never "not told apart"); five tabs a page opens one right
after another (five items, none lost). Margin starting Edge itself isn't checked: Edge disables the test's unpacked
copy at its profile's next start (docs/windows/UNVERIFIED.md).
