# ⌘N opens a Margin window on the space it came from with its palette open, and a window closed gives its apps back first (`feat/arcadia-library`, 2026-12-18)

## What was asked

Tirth, after per-window groups (`2026-12-18-group-per-window.md`):

- ⌘N opens a Margin window on the same space (and so the same profile) as the window it came from.
- The new window shows nothing selected: the empty new-tab view, its palette already open to search.
- An app open in another Margin window, picked here, moves here; picked back there, it moves back.
- As many Margin windows as the person opens, each tracked properly.

## Decision

- **The window it came from.**
  - A new window of ⌘N, New Window or the command bar's New Window says which window it came from:
    - the one ⌘N was pressed in;
    - for Margin's keys while an app is in front, the window the keys go to (the one hosting, else the one in front: the core's `run_key` now answers `{ newWindow, window }`).
  - `windowOpened` carries it as `from`, so the core's `window_space_at_open` sets that window's space, quietly: nothing shown, nothing taken from the window that hosts.
- **Its palette.**
  - Once its page is drawn, the new window gets the same `palette` command ⌘T sends.
  - Margin's window opens it on "+ New Tab" (`paletteKeyOptions`).
  - The first window of a launch is unchanged: it resumes the item it showed last.
- **Held while an app opens.**
  - New Window doesn't open while the host engine is opening or placing an app (`HostEngine.busy`), or while the first window is showing its last item again (the core's `resuming`). That covers ⌘N in Margin and in a hosted app, the menu and the command bar (`MarginWindows.openNew`).
  - Opened then, the new window's Space became current and the app couldn't join its own window's Space (the real Mac, 17:13:00).
  - Instead a toast in the window it was asked in, at its top right: "Still opening an app. Try New Window again in a moment." (Tirth: "we shouldn't allow that until it all settles … show a toast").
  - The real Mac, 18:22:13: ⌘N 1.5 s after Margin opened was held with its toast, and TextEdit placed in the first window 0.8 s later. ⌘N at 18:22:33 opened the second window.
- **Margin's keys go to the window looked at.**
  - Margin's keys (⌘T, ⌘N, the tab keys) went to the window hosting, even when the person was in another Margin window's Space.
  - The real Mac, 17:14:38: ⌘T in the first window, the second hosting Music, opened the second window's palette. Its pick took the person there.
  - Now, with a Margin window on the Space shown and the one hosting not there, the keys go to the shown one: the key window if it's shown, else the first shown. The core's `key_window` reads Picture in picture's presence.
- **A window closed with apps in its Space.**
  - A Margin window holds its close while its Space holds members of its group, even when another window hosts. Before, only a hosting window held its close.
  - Each member is given back out of that Space (`HostEngine.releaseGroup`), then parked on its Desktop (its app hidden).
  - An app whose exit from full screen leaves a window of its own up a moment is hidden once that window has gone, 2 s at most (`releaseSettleWait`). The real Mac, 18:12:16: TextEdit's exit left a window on its Desktop. Margin doesn't hide an app with a window it doesn't know, so TextEdit stayed in sight ("not hidden on its Desktop"); window 1 happened to take it back at once.
  - The hold is up to 3 s + 2 s per member.
  - Another window's show takes the app in from that Desktop (`departedTo`), as a member returned to a Desktop is.
  - One that couldn't be given back stays a member, left to `forgetDeparted` once the Space is gone. Before, macOS was left to take down a Space still holding tiles.
- **Moves between windows.**
  - These are per-window groups (`2026-12-18-group-per-window.md`): out of one group, into the other.
  - The real Mac, 17:23:01: Music was the only app in the first window's group and was asked of the second. Its exit from full screen (the final pair's) ran with its app not the active one and its Space not shown. Its window ended in no Space ("last return incomplete").
  - The quit had the same failure and the same fix (`2026-12-18-group-per-window.md`, TextEdit at 13:28:22): its app is made the active one before that exit.
  - Now the same is done whenever that Space isn't the one shown, and as a closing window gives its apps back.
  - A move from another window's Space runs under the screen's cover until it's placed. The Space switch the app's activation makes is out of sight, and the destination window's Space is made current again after.
  - The test world now models the failure (`inactiveExitLost`): an exit while its app isn't active leaves its window in no Space. The new test fails with the fix taken out, its window in no Space as on the real Mac.
  - Activation alone wasn't enough: the real Mac at 17:34:29 still lost the window. The exit had been asked while the activation's own switch to that Space was still under way. Now that Space is made current and settled (0.3 s) first, then the app is activated, then the exit is asked. Placed at 17:39:43 and every run after.
  - That momentary switch made the first window key, and its "brought in front" took the item back the moment the move was over (17:39:44: Music moved straight back). The core's `focused` now ignores a window brought in front while another window is being shown that same item (`requested`). The person's own return, once that show is over, takes it back as before. Real runs: window 1 → 2 → 1 → 2, each move about 2 s under the cover.
- **Closing a window.**
  - Close Window (⇧⌘W with Margin in front) was AppKit's `performClose`. In full screen it found no window, so it was never enabled. It's now Margin's own item, for the Margin window on the Space shown.
  - Once a window the person was looking at closes, another Margin window's Space is made current, never the Desktop macOS falls back to. That window takes its item back from the Desktop the closed window's apps were given to (real run, 18:12:16: two apps given back in 1.6 s, the first window shown, TextEdit in it 0.8 s later).
  - The core's elsewhere card (`elsewhere.rs`) takes the item back when its window is in front again.
  - A direct tile move from one window's Space into another's was not tried: no read of it on macOS 27.3 yet.

## Tests

- `host-tests.swift`, each with the Dock's add-tile and with a companion's pair:
  - Three Margin windows: an app moves from the first window to the second and the third. The third gets an app of its own. The app goes back to the first window; each window's Space keeps only its own members. Margin's quit gives every member of every group back.
  - The first window's only app asked of the second, the person on the second's Space, its app not active: made active for its exit, then placed in the second's Space, the first's Space as it was.
  - A Margin window closed while another hosts: its two apps go out of its Space to their Desktop, hidden, never asked to quit. The first window's member is kept. One of them, shown in the first window afterwards, joins that window's group.
  - The same close where each app's exit from full screen leaves a window of it up a moment: each is hidden once that window is gone, never left in sight. With the fix taken out, it fails as the real Mac did ("not hidden on its Desktop").
- `start_tests.rs`: a window brought in front while another is being shown its item takes nothing back; once that's over, it does.
- `margin-window-tests.swift`: ⇧⌘W is Margin's own Close Window.
- `keys_tests.rs`:
  - ⌘N's answer names the window hosting.
  - With another Margin window on the Space shown, the palette and ⌘N go to that one.
  - With the hosting one shown, they go to it again.

## Not changed

- An app still launching for one window when the person swipes to another Margin window that's already open still can't join its window's group: ⌘N is held, but a swipe isn't. It fails as before (that window's launcher, the app's window on its Desktop), and picked again it's taken in from there (1.1 s at 17:13:19).
- A hosted app's own ⇧⌘W still does nothing (it would take its window out of Margin). Close Window needs Margin in front (a click in Margin's page area, or Margin's menu).
- Calculator and other apps that can't go full screen fail in window mode ("process placement did not reach Space"), as at 13:27:33 with a single window: not from this change.
- One Margin window still hosts at a time. A window whose item another window took shows its card until it's in front again.
