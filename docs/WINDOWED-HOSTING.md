# How Margin shows apps and pages on the Mac (since 2026-12-23)

Every app and every web page in Margin is an ordinary window, placed over the page area of Margin's own window, on a
Desktop Margin makes for itself. There are no full-screen Spaces and no tiles. Why, what was measured and what's left:
`decisions/2026-12-23-own-desktop.md` and the five files of that day beside it. This document is for finding one's way in
the code. `docs/MARGIN-APP.md` and `docs/HOSTING-CORE.md` hold the plan and the history before it.

It needs macOS 27 or later (`HostDestination.hostsAppsHere`), as all of Margin.app does since 0.2.0
(`scripts/mac-target.sh`). The code for before that is still there: nothing hosted, and Margin's window in a full screen of its own.

## The windows, from the front

| Window | Level | What it is |
|---|---|---|
| `DesktopLook.Band` | 25 | only on a display with a camera: black over the menu bar's strip and beside it, as in any app's own full screen; it fades as the menu bar comes down. Margin's ground over the first points of its window, where the hidden menu bar throws its shadow |
| `Band.under` | 23 | the plain ground behind the menu bar while it's down. macOS lays its own picture of the wallpaper over it where an ordinary window reaches into the bar's strip: the bar is asked to be plain itself then (`DesktopLook.setPlain`), and with a hosted app's menus in it those pages go down out of the strip (`HostEngine.clearsBar`) |
| `MarginPanel` | 1 | Margin's UI, see-through where the page is. Level 0 while another app is in front, or another window of an app shown is let in over the page (its settings, a dialog) |
| the apps and pages shown | 0 | each placed over its page and a little larger, so its edge, corners and shadow are under the panel: an app's 4 pt on every side (`HostEngine.crop`), a page's 1 pt at its sides and below (`line`: the browser is started with square corners, `squareArguments`), and its title bar above. Where macOS doesn't take that, 2 pt at the sides (`side`) and below as far as the page area's own corner asks (`low`). A preview card's window isn't larger |
| a `Plate` under each pane that lies over the rest of another's window | 0 | the page's ground: that window isn't seen through a see-through app (`placePlates`) |
| two `TurnStop`s | 0 | empty windows that ⌘\` stops at, in place of what lies behind Margin |
| `MarginWindow`, the base | 0 | opaque: the page's ground. It never has the keys. Mission Control leaves it out (`.transient`), and the panel's panes are filled meanwhile (`PaneFill`). Its Desktop's own (`.managed`) while another Desktop is shown, a link's small window is open or Margin has more than one window: a transient one is taken along to the Desktop shown (`own`) |
| the apps and pages not shown | 0 | where they were, under the base. With Stage Manager on, those with a Dock icon are hidden instead |
| the third `TurnStop` | 0 | behind everything, for ⇧⌘\` |

`MarginWindowController.stand()` puts them in this order and `settle()` looks again until it holds. `HostEngine` raises
what's shown; nothing is moved or resized for a switch.

An ordinary window whose place is asked for has its top no higher than the menu bar's height (34 pt on a Mac with a camera, 30
on a display without one, whether the bar is in sight or not): its own app puts it back. With Margin's toolbar off a page's title bar is really taken out of its page all the same (next
section), and painted over where that doesn't work.

## The title bar out of the page

With Margin's toolbar hidden the page area starts right under the band, and a page's window has its title bar above its page: 33 pt
in Safari, 33 to 65 in Chrome's, Edge's and Brave's popups, 73 in Firefox's. `PageLift.swift` puts the window that much higher, behind
the band, or past the display's top edge where there is none.

- **Who keeps it down.** The browser's own AppKit, never the window server (27.3): as a place is asked for, as it hears that the
  window moved, and each time the window is ordered. Not for a window whose edge is being pulled, nor for one being dragged.
- **How.** Its app is told both, by events posted to that app alone (`CGEvent.postToPid`): the drag's beginning (AppKit-defined,
  subtype 20), a press a point above the window's lower edge, a pull of a point. Its place is then asked for by Accessibility as ever, and
  the pull is let go of 0.05 s later (0.25 s after a drag's last step). The pointer doesn't move and nothing comes in front.
- **A pull is delivered with the display's next frame**, unless something follows it: subtype 20 again. A browser that's busy hears it later:
  its own word for where it has the window says so at once, and it's pulled again with twice the time (0.06 s at most); the next pulls have
  half as much time again, less and less of it as they hold.
  Its place and size are looked at for 26 ms after they were last asked for: a browser that was late can go back to where it was
  pulled from, or to the height it had then, a frame after it was right.
- **Brought forward** (`AXRaise`, `AXMain`) its app has it at the line again, and lower too where it's higher than the room there.
  `HostAX.forward` puts it back in the same pull and looks in the same way, the screen held still
  meanwhile (`HostEngine.rises`), as it is for a size a busy browser took late. A real click, another app in front and back, and the one step of `fronts` leave it up. So a press in a split's other
  pane gives that window the keys with nothing raised (`PaneFocusing.isUp`), and one with the person's button held in it is left alone.
- **Not lifted** (`HostEngine.lifts`): an app's own window, a card, a page with its browser's toolbar lent for a moment, one that Stage Manager
  hides, and under another display with one Desktop over both. Stage Manager's are the browsers with a Dock icon, which one Margin started
  gets as soon as anything opens it through macOS: Margin's own message to Safari's extension did (`SafariWaker.invitesAfter`).
- **Safari's toolbar, where it isn't Margin's to take off** (no Full Disk Access: `SafariBare`; or no View › Tab Layout, as on 27.0), goes up
  with the title bar: 52 pt, and 38 more with a row of tabs from the window's second one on. Nothing tells of that row, so how much is above
  the page is read again while it's shown (`HostSafari.keepsTops`). For one of its buttons the window comes down for as long (`overToolbar`).
- **Where it doesn't work** the window is at the line, and its title bar is painted over as before (`Host.flat`). Most often its browser was
  only busy, so it's tried again after 1, 4, 15 and 60 s, then every five minutes (`HostEngine.staysFlat`); after three misses in a row no
  other page of that browser's is tried in between. One that comes down four times in 20 s is left for a minute, longer each time.
  Down once by itself, its title bar is painted over at once and it's put up again (`HostEngine.putBack`).
- **Posted to one app, these events count as input for macOS's idle timer** (`HIDIdleTime`), and for nothing else: no event tap, no monitor,
  no button's state and no "last click" hears them (measured, 27.3). So a test can't tell by that timer whether somebody's at the Mac.
- **What it costs** (27.3, processor time of the browser with its helpers): 1.5 to 7 ms more for a new size, 5 to 15 ms more as it's
  brought forward, nothing while it's up there.
- `defaults write <Margin's id> MarginNoLift -bool YES` turns it off.

## The parts

| Part | File (`app/platforms/macos/`) |
|---|---|
| Opening, switching, splits, cards, closing, giving back, quitting | `shell/HostEngine.swift` |
| Web pages: a Safari of Margin's own, its windows with no toolbar | `shell/HostSafari.swift`, `shell/SafariWaker.swift`, `engines/webkit/safari/SafariBare.swift` (under `app/`) |
| Web pages of Chrome, Edge, Brave and Firefox: a popup window per page | `shell/HostBrowser.swift` |
| A page's title bar out of its page | `shell/PageLift.swift`, and in the engine `lifts`, `staysFlat`, `rises` |
| What the engine asks of macOS, and a test's stand-in for it | `shell/HostSystem.swift` |
| What a hosted app does by itself: a window moved, closed, opened, resized | `shell/HostObserver.swift` |
| One window in front with the keys, no other of its app's raised | `shell/PanesActive.swift`, `private/PaneRecords.swift` |
| The screen held still while a split or a small app comes in | `shell/HostEngine.swift` (`hold`), `private/Freezer.swift` |
| Margin's own windows: their order, the page's holes, the ⌘\` stops | `shell/MarginWindowController.swift`, `shell/MarginWindow.swift` |
| Margin's Desktop: made, shown, left, removed | `shell/OwnDesktop.swift`, `private/DesktopCalls.swift` |
| Its name in Mission Control | `shell/DesktopName.swift` |
| Nothing of Margin's moved while Mission Control is open, and the panes filled till all is back | `shell/MarginWindowController.swift` (`isHeld`, `misses`, `lands`, `clears`), in the engine `overview`, `landed` |
| The Dock, the menu bar, the strip at the top | `shell/DesktopLook.swift`; the Dock kept away at its edge: `shell/DockEdge.swift`; the menu bar out of sight on Margin's Desktop: `BarAway`, `private/BarCalls.swift` |
| Stage Manager | `shell/StageStay.swift`, and in the engine `beside`, `mark`, `inPlaceOf`, `holdsItsStage` |
| Other apps opened from Margin's Desktop: on the person's | `shell/HostOutside.swift` |
| Two apps side by side as the person goes to another Desktop (a swipe, its keys, another app) | `shell/SwipeTap.swift`, `StageStay.Ties`, and in the engine `swipeBegan`, `swipeEnded`, `untuck` |
| A pane whose app's window can't be seen in it | `shell/PaneFill.swift` |
| Presses: a first click in the other pane, windows that can't be dragged | `shell/PaneClickTap.swift`, `shell/StayPut.swift` |
| When a click ended and ⌘ was let go, to tell a person's step from an app's own | `shell/InputTimes.swift` |
| The three buttons and the corners painted over in the app's own colours | `private/AppColorFill.swift`, `private/AppColorCorners.swift` |
| A link's small window on the person's Desktop, and its bar | `shell/LinkFront.swift`, `shell/QuickBar.swift` |
| Public calls in the place of a private one that's gone, or of all of them | `shell/PublicOnly.swift` |

Every private call, with what happens without it: `docs/PRIVATE-APIS.md`.

## Its Desktop

macOS has no call that makes one, so `DesktopCalls` presses Mission Control's own + through Accessibility, under a cover of
Margin's (`OwnDesktop.cover`). It's one job at a time (`work`; what's asked meanwhile waits in `next`), with a limit of 3 s: if
anything fails, Margin opens on the Desktop shown.

- **Before the permission** Margin is an ordinary window on the Desktop shown, the Dock and the menu bar as they are
  (`MarginWindows.asWindow`, `standsAsWindow`, `decisions/2027-01-01-an-ordinary-window-until-allowed.md`). It looks twice a second
  whether it may place windows by now (`looksWhetherAllowed`), and goes to a Desktop of its own then (`fillsDisplay`).
- **Made** as the first window opens (`enter`), or as the permission is there (`entersAfterAll`), right after the Desktop the person is on. Its uuid is kept (`MarginOwnDesktop`), so that one a crash left
  is used again.
- **Not made** (`whyNot`, said in the log, and once in Margin's window for the ones the person can change, `Reason`): two displays that share their Desktops, 16 Desktops already, another person's
  screen, Mission Control not among the apps Margin may use (a per-app choice from macOS 27.3), or two starts in a row
  without one (not tried again for a day). While the screen is locked it waits.
- **Later** (`missed`): with macOS's Dock hung as Margin opens, its window is on the Desktop shown first and goes to its own once the
  Dock answers, or as Margin's icon is clicked (`decisions/2026-12-24-a-hung-dock-doesnt-hold-margin-up.md`).
- **Kept to it:** Margin's own process and every app it holds are assigned to that Space (`keep(on:)`, `HostSystem.assign`).
  If a window of Margin's is found on another one, the assignment is lifted and set again, which brings all of them back.
- **The menu bar** is out of sight on it. Beside a camera a band lies over it. Without one Margin's window goes up to the top and the
  bar is hidden on that Desktop alone (`BarAway`, `decisions/2027-01-01-no-camera-from-top-to-bottom.md`), another app in front or not.
  It comes down at the top edge, and a press in it is the bar's (`barDown`).
- **The Dock** hides as Margin's Desktop slides into view, and is back as another one is shown. It's made to forget a pointer that was in
  it as the Desktops changed, or it would stay up over Margin (`DesktopLook` `forgetsPointer`,
  `decisions/2026-12-24-dock-forgets-the-pointer.md`).
- **Hidden** (⌘H, another app's Hide Others): what Margin holds is hidden with it and the person's Desktop is shown.
- **Removed** as the last window closes (not while a link's small window is open: Safari's pages would be on the person's) and
  as Margin quits, through Mission Control. macOS then shows the one beside it, and
  Margin goes on to the one the person was on, if that's another.
- **Its display** is the one that Desktop is on (`OwnDisplay`). Unplugged, macOS moves the Desktop to another one, and back once
  it's plugged in again: Margin's windows go with it, looked at again 1 and 3 s after such a change. The person can drag it to
  another one in Mission Control: every app is placed anew there (`onDisplay`). macOS takes only a Desktop that isn't shown over that
  way, and puts the one shown back in its place. So Margin moves it there itself once it's let go over another display, and has it
  shown there, under its cover (`DesktopName.grabs`, `OwnDesktop.moves`,
  `decisions/2027-01-02-margins-desktop-goes-to-another-display.md`). Without a Desktop of its
  own, Margin goes back to its display by itself.
- **Another display beside or below it** (`HostEngine` `beyond`, `decisions/2026-12-25-two-displays.md`): macOS gives a window whose
  centre is past the edge to the display there. An app wider than its pane at that edge keeps its centre on Margin's (`inside`),
  and its pane a floor of half its size: four fifths where Margin isn't on the display with the menu bar, as macOS puts nothing there
  with a fifth of its width or height past the edge to a neighbour. An app in front with a window in view over there leaves Margin's as it is (`goesAway`),
  and has its own keys (`besidePid`). A link clicked over there opens over there (`LinkFront.place`).
- **Taken away by the person** in Mission Control: Margin goes on where macOS put its windows, and makes a new one the next
  time its first window opens.

### Another window: another Desktop

⌘N and ⇧⌘N open a window over the whole display on a Desktop of its own, made right after the one in use as the first one was, and
shown (`OwnDesktop.more`, `decisions/2026-12-30-a-desktop-per-window.md`). The person goes from one to the other as between any
Desktops, or by ⌘`. Each keeps in view what it shows, live, whichever is shown.

- **Its number** (`MarginWindowController.desk`, `OwnDesktop.all`; `at`: the one in use). Margin's own windows are each put on theirs
  (`homes`); as all of Margin comes back from hiding they're kept together until the one in use is there (`gathers`, `spreads`).
- **The engine is on one at a time** (`HostEngine` `desk`, "what's in view on Margin's other Desktops"). What it says is shown is that
  one's; the others' are kept as they were left (`Stage`), and nothing is done to them: not hidden, not put under the base, not asked
  to the front. The session turns it as another window comes in front (`turn`, margin-core `session/desks.rs`), and then no window is
  opened, hidden or placed.
- **An app or a page is in one window only.** Asked for in another one, it goes there, and the one that had it has its card until it's
  in front again.
- **One browser in two windows.** macOS moves all of a process's windows to a Desktop, or none (`docs/PRIVATE-APIS.md`, row 56). So a
  browser with pages in view on two is kept to neither: each window stays where it is, and a new one comes up on the Desktop
  shown (`home`, `comesUpHere`). Safari's pages are tabs of one window a profile, so a second Margin window has another Safari
  window for its own (`#pane4`, `#pane8` …), closed a minute after its last page left it. A page asked for in the other window goes
  there with its tab, live. A page with a browser window to itself (any browser's but Safari's) that can't come along gets a new one round it
  there, and the old one is closed (`forget`).
- **Closed**: what it showed is put away first, what lies on its Desktop goes to the next one's, and that one is shown as the Desktop
  goes, under a cover (`leavesDesktop`, `clears`). Taken away in Mission Control: its window goes to the one in use, with its card.
- **None to be had** (macOS has room for 16, or doesn't make one in time): the new window is on the Desktop in use, over the one
  there, as with several windows before. A line in it says so when there's no room.

If Margin ends without its quit, a second process of the same program gives the Dock back (`DockKeeper`, no window: it's
given `--gives-the-dock-back` and Margin's pid). The next start goes by the record Margin keeps of what it holds (`hosted.json`,
`HostEngine.recover`): the apps Margin had started are its own again, out of sight until they're picked, its pages stay in the
windows they're in, and its window opens by itself (`decisions/2026-12-28-taken-back-after-a-crash.md`). The person's own get
their frame and Desktop back. Margin's Desktop stays until then.

## Opening an app

1. The app is started with no Dock icon ("Hide apps from the Dock" off: with one), or taken from the person's Desktop if they
   said so ("Open in Margin"). One that goes into a full screen of its own by itself as it starts (Apple TV) is taken out of
   it (`outOfFullScreen`). macOS draws the way in and out of a full screen, and the slide to it, over every window, so none of it
   can be covered: the screen is held still for the slides (`keepsStill`), Margin's own picture lies over the rest (`veil`), and the
   window leaves only once Margin's Desktop is in view again, which macOS does at once and draws nothing for. With a sheet up a
   window can't leave at all: the sheet is seen and answered through the picture, and a press beside it goes to Margin's window, so
   another row can be picked meanwhile. Which apps do so is remembered (`FullAtStart`, Apple TV always): their
   way in is held too. One that does it for the first time is seen going in, once. More than 2 s after its start it's the person's
   doing, and stays.
2. It's told to keep to Margin's Desktop, several times over its first seconds, since an app that has just started doesn't
   always hear it.
3. Its window is found through Accessibility and placed. An app that can't be resized to the page stays its own size in the
   middle (`isSmall`, `keepsSize`). The least size it takes (`learnFloor`, what a split makes room for) is known only once its
   window has held it for a while: many an app answers first and lays itself out after (`learnLater`).
4. It's raised, and the loader goes once it's in front (`present`, `bring`). Margin's page draws the holes for a split first
   (`Coming` says what lies behind them meanwhile). With one of a split still to come after 1.5 s the others are shown, a loader
   in its place (`showsReady`).
5. The screen is held still, so that nobody sees half of a change: while a split comes in or goes, from the pick on when every
   window it needs is there already (`holdPick`; margin-core session/screen.rs decides), and while a small app comes or goes,
   since the page round it is open. Let go once all of it is in front and Margin's page has drawn its part, usually after 0.1
   to 0.2 s, and at half a second whatever has come. With a window of a split still to be opened, only until the panes' loaders
   are drawn. Never over another app, or for an app that Stage Manager brings in (that takes up to 0.35 s).

A pick given up leaves its app to finish in the background, for its next pick. Each app is asked through its own queue, so a
busy one never holds up the others.

## Another app opened from Margin's Desktop

An app that isn't Margin's (its Dock icon, a notification, a file opened from Finder) goes to the person's Desktop, and the display
with it (`HostOutside.swift`, `decisions/2026-12-24-other-apps-open-on-the-persons-desktop.md`). It's assigned to that Desktop as macOS
says it's about to start, or as a window of it is seen over Margin's (`look`), and freed half a second after its window is there. Where
macOS doesn't go to it by itself, Mission Control does (`goesHomeWith`). One the person gave a Desktop of its own is left to macOS.

## A pane smaller than its app takes

A pane goes down to Margin's own least size (220 pt), whatever its app takes, both ways (since 2026-12-24,
`decisions/2026-12-24-panes-past-their-apps-least.md`).

- **Its window** keeps its app's least size and lies from its pane's top left corner (`lies`, `size`). The rest goes past the
  page's end and the display's, or under the windows of the panes beside it and below it (`pairs`: which lies under which).
- **That order holds whoever has the keys** (`stacked`, `pile`). Any ordinary way to give an app the keys puts its window on top,
  so the one under others gets them alone (`keysOnly`), and a press in it is given to it as the press's own record
  (`PaneClickTap` `gives`), with its drags and its release. Two pages of one browser: the one before is told that it has them no more.
- **Out of order** (⌘Tab, its Dock icon, an app that raises itself): seen within 50 ms, and only the windows that go over it are
  raised (`mend`). Not under an open menu, a held button or while typing (`mendsLater`): macOS lifts a window as a menu opens in it,
  and putting that right brings another app in front, which closes the menu.
- **Out of hiding** macOS has a window whole on the display: put back past its edge before it's seen (`rights`).
- **A swipe to another Desktop** with the keys in one that's under: the one on top has Stage Manager's stage, so that one is made
  the front app and stays, and the others are hidden (`swipeBegan`). The keys for the next Desktop and an app in front whose
  windows are elsewhere count as a swipe begun (`DesktopKey`, `goesAway`).
- **Two pages of one browser:** the one on top is made that app's main window as Margin's Desktop is left (`topIsMain`), since macOS puts
  the main one on top as it comes back; the pane in use has its keys again after (`keysToUnder`).
- With public calls only (`MarginPublicOnly`), or with one of the calls gone, a pane stops at its app's least size as before.

## What an app does by itself

- **Its window goes off the screen without being closed** (many apps' ⌘W, a chooser that makes way for its project): its next
  window takes the place if it comes within 3 s (an app Margin started, open for less than 20 s) or half a second (any other), or
  the row rests and the page is the space's empty one (`missing`, `lost`). It isn't asked for again until its row is picked: asking an app for a window, as a
  click on its icon in the Dock does, would bring back the chooser that has just gone. A window that comes later still (2 minutes
  at most, of an app Margin started; one of the person's own is theirs again by then, `letGo`) is taken in, and shown if the page
  has been empty and Margin in front since (`comesLate`).
- **It restarts itself** (an update) on Margin's Desktop: for 60 s the new process is taken for Margin's own again (`anew`).
- **It quits while it's a pane of a split:** the split keeps its place in the sidebar and its layout, that pane rests, and the other
  one is in front.
- **It comes in front by its Dock icon or ⌘-Tab:** shown in another pane, that pane is the one in use; not shown, its row is picked.
- **It hides itself, or the person hides it (⌘H):** all of Margin goes with it. If its window is gone meanwhile, only its row rests.

## Closing and quitting

- A row closed: an app Margin started is asked to quit; one that asks something (unsaved work) gets its row back. One of the
  person's own gets its frame and its Desktop back and runs on.
- Margin quits: the Dock and the person's Desktop are back first (4 s at most). Then the person's apps are given back, the pages
  closed by their copies, Safari quit with the toolbars it had saved put back, and the other apps given 3 s. What still runs
  stays Margin's (`quitAsked` in the marker file), so its next open works.

## Web pages

Margin starts a Safari of its own, hidden and with no Dock icon, with its toolbars switched off at the start. A new window
still draws one until View › Tab Layout has been switched away and back, which the engine does while none of its pages is
seen. Windows are made ahead so that a new page doesn't wait for one. They lie under Margin's base, where the page will be:
whatever makes the browser the front app brings the one window meant, never all of them, and one that comes over a split all the
same is put back at once. Safari restores its last session's windows by itself:
those are closed again (`SafariWaker`).

A link from another app opens in a small window where the person is, unless Margin's Desktop is the one shown:
`docs/LINK-ROUTING.md`, "With a Desktop of Margin's own".

## Trying it another way

`defaults write com.unibox.margin <key> -bool …`, then start Margin again: `MarginNoOwnDesktop` YES (on the Desktop shown),
`MarginPublicOnly` YES (no private function; `MarginStageStay` YES with it lets in the one Stage Manager needs),
`MarginWithout` with `-array <names>` (those private functions taken as gone from macOS: docs/PRIVATE-APIS.md),
`MarginAppColors` NO (the system's colours over an app's buttons), `MarginSafariBare` NO (Safari's toolbars left alone),
`MarginNoCamera` YES (as on a display without one).

## Tests

Nothing in the unit tests touches the real screen: the engine runs on a stand-in for macOS
(`shell/tests/fake-host-world.swift`). `tools/app-tests/run.sh unit` runs them.

What only the real screen can show is checked by hand: `TESTING.md` at the root, "Windows on Margin's own Desktop".
