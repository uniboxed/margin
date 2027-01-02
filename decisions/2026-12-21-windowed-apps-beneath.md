# Draw a windowed app's Desktop beneath Margin's own Space (`feat/arcadia-library`, 2026-12-21)

This supersedes how `2026-12-21-windowed-apps.md`, `2026-12-21-windowed-app-returns.md` and
`2026-12-21-windowed-panel-placement.md` present the app. Which apps are eligible, who owns their windows and the
colours of `2026-12-21-windowed-splits-and-colors.md` are unchanged.

## What was wrong

Those versions made the app's Desktop the current Space and moved Margin's interface there in a second panel. The
Desktop brought its menu bar and Dock over Margin, macOS slid between the Spaces, and each return depended on moving
the panel and the web view again: a blank page, a black rectangle, **Resume**, a wait on "Opening…".

## Why the window can't come to Margin's Space

The window server lets a window into a full-screen Space only if its tag bit 45 is set. A window that opts out of full
screen (`.fullScreenNone`: Calculator, Phone, HostsMachine) lacks it. On 27.3 (26C62) none of these moved one: a process
assignment, adding it to the Space, or a private Space between the two.

## What's done

- Margin's full-screen Space stays the current one. The app's Desktop is made current and Margin's Space again at
  once after it, in one go (`SLSManagedDisplaySetCurrentSpace` twice, `RealHostSystem.showBeneath`). The window server
  then goes on drawing the Desktop under Margin's Space, with no slide, no Dock and no menu bar of its own.
- The app shows through the page hole of Margin's ordinary panel, as every hosted app does. No second panel, no
  painted return view, no **Resume**.
- An opaque backing of Margin's lies in that Desktop right under each document (`WindowAppBackings`), so no other
  window or wallpaper shows round it. AppKit orders a new window into Margin's Space, so the window server moves it
  (`DesktopPlacer`, docs/PRIVATE-APIS.md row 57).
- macOS stops drawing the Desktop after a Space change of its own (a swipe, Mission Control). It's shown again when
  Margin's window says its Space is back, and by the poll after two reads in a row.
- At the same level a window of the full-screen Space is drawn over every Desktop window, whatever their order. A parked
  full-screen member would cover the app, so it's laid out past the display's right edge first, its size kept
  (`setMembersAside`), under the transition's freeze. Its next show lays it out at the page as usual. Tried without
  effect: a Space's ordering weight, a tile's absolute level, hiding a tile.
- The app's own edge, the light line round a window, is drawn over by the page's surround: 3 pt along each edge that's
  the window's own, the corners following it (`MarginWindowController.rimless`). It was the border left round
  Calculator; its shadow was already under the surround. 3 pt left no pixel of the line at Calculator's 230 × 408 with
  16 pt corners. Only what's drawn changes: clicks still reach the whole window. An edge the page cuts the window at,
  and a full-screen window (square corners), are left alone.

## What the real screen showed (2026-12-22)

Measured on 27.3 (26C62) with test windows, the suite's `windowed-apps` part and the real Calculator and Phone:

- **Accessibility lists no window** of an app whose Desktop isn't the current Space, only its main one, and that only
  once the app has been the active one. So the app is brought in front first, then its window is read. Moving, resizing
  and closing it work with the Desktop only drawn beneath.
- **The Dock changes Space for a window ordered in on a Desktop it doesn't count as shown**, when the active app orders
  it ("switching to space 1 for window … ordered on non-visible space", its own log). Three cases of it:
  - Margin's backing, ordered as the person came back to Margin with ⌘Tab. It's never ordered while Margin is the
    active app (`WindowAppBackings.mayOrder`): the app shown gets the keys first.
  - An app with a Dock icon activating itself. It's made the front one by the window server, no window ordered
    (`keysInPlace`), and Margin remembers that its Dock icon got it no full screen (docked.json), so its next launch has none.
  - An app that makes itself the active one as it comes out of hiding (Phone). Its Desktop is the current Space for that
    moment, the screen held, then Margin's Space over it (`placeProcess`). Apps seen not to do it skip this.
- **Margin's Space still sliding in** when its Desktop was asked for beneath: the Dock took the Desktop away again at the
  slide's end. Margin's window is waited for where it belongs first (`spaceStill`).
- **Another app of that Desktop brought to the front** (⌘Tab, the Dock) stays behind Margin, since macOS counts that
  Desktop as shown. Margin asks the Dock for the change a trackpad swipe makes (`HostEngine.uncoverDesktop`,
  `DockSwipe`, docs/PRIVATE-APIS.md row 58), one Space at a time: about 0.4 s from ⌘Tab, nothing sliding. Since macOS 27
  the Dock takes such an event only with the trackpad's own records in it; without them nothing happened.
- **A leftover Space of placeholders** (`2026-12-18-placeholder-tiles.md`), once made current by the window server for
  the Dock's exit, stayed drawn over every Desktop after a failed exit: a grey card over the person's windows. Margin
  leaves it by the Dock's own change now, which ends that. The Space itself still stays until logout.
- **Closing a tab in the background** left its app in front for a moment as it left its tile, and macOS then gave the
  front to an app on a Desktop, taking the display there. The app shown gets the keys back first, with no window raised.
- **Event records on 27.3** say 0x120 bytes instead of 0xf8, every field where it was (docs/PRIVATE-APIS.md rows 40-45,
  `PaneRecords.lengths`; left open in `2026-12-18-route27-panes.md`). The launch check takes both now, so the front app can
  be changed there with no window raised. Keeping a split's other panes active stays off on 27.3: Notification Center
  keeps a window over the display, the press tap lets every press go on because of it, and one into a pane kept active
  lost its release.
- A switch to a windowed app takes 0.2-0.35 s, back to a full-screen one about 0.1 s. At rest with one shown: 0.4% CPU,
  about 50 MB. The title buttons are read every 6 s instead of every 1.5 s once they stay put.

## What's left

- An app that must keep its Dock icon (Settings, "Hide apps from the Dock" off) and activates itself can still take the
  person to its Desktop. So can the first open of an app Margin still tries with its Dock icon, once.
- A placeholder tile (an app that quit) isn't moved aside. If one covers the page, the windowed app fails to open.
- A window above the normal level on that Desktop (a floating utility) can show over Margin's page.
- With other full-screen Spaces between Margin's and the Desktop, each is passed through on the way, for a frame or two.
