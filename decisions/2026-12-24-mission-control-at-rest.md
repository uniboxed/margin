# Nothing of Margin's jumps in Mission Control, and its name stays over "Desktop 2" there (`feat/windowed-trial`, 2026-12-24)

Tirth, 2026-12-24: "i still see desktop 2 written in the title sometime, i shouldn't see it at all and also there are some jumps
between the windows when i open missions control vis 3 finger swipe ups sometimes."

## The jumps

Every window Margin ordered again, hid or showed while Mission Control was open made macOS lay all of them out anew; swiped to
Margin's Desktop in there, they jumped three and four times.

- **Margin does nothing to a window while it's open** (`MarginWindows.isHeld`, `HostEngine.overview`). What came meanwhile, another
  Space or another app in front, is noted (`misses`) and seen to once as it closes (`goesOn`).
- **The panes stay filled till the windows have landed** (`lands`, `HostEngine.landed`): as it closes each comes back at its own
  pace, for a third of a second, and the desktop picture was seen through the empty panes. A second at most.
- **Margin's base and the plates under a split are see-through from the opening till then** (`clears`). They aren't in Mission
  Control, but macOS brings them in again by itself: opened right after a swipe to Margin's Desktop, it makes Margin the active app in
  the middle of it, and the base came over the wallpaper and all the windows for half a second, dark, till everything jumped to its
  place. And as it closes both fade in where they belong, over the windows still on their way.
  App Exposé the same (`DesktopName.alone`): there they stood as dark blocks behind the app's windows. (0.45 s after the opening, at
  rest: drawn anew as the row comes down they cost macOS a frame of that.)
- **Looked at once all have landed** (`hasLanded`, `HostEngine.look`): is every window shown over Margin's base? Once in some 150 random
  rounds macOS had raised one of a split's three alone, another app's window came over the rest, and they stayed under the base, their panes
  empty, for good. A split's order is put right then too, and no longer while it's open.
- **A press in the row** (`SwipeTap.hearsPresses`, a tap that's on only while the row is there): another Desktop's picture perhaps, so
  what a swipe does before macOS goes there. Two apps of a split with a Dock icon are on all Desktops with Stage Manager on, and
  were seen on the one pressed for four frames.
- **All that from the fingers' first step or the key** (`DesktopName.opens`), not only once the row is there: what's done as a
  Desktop comes in fell into those first frames.

## The name

- **Its keys are heard** (⌃↑ or the person's own, and the function key), so the name is there from the first frames, not 0.3 s
  later. When exactly the row sets off is read off the windows, whose drawn size the public window list tells (`SetsOff`): they go by the
  same spring. Till the row can be read, a twentieth of a second, the name is where it was the last time (`guesses`).
- **Desktop to Desktop in there** (`SlideAlong`). Every window slides along with its Desktop while the row stands still, so the name
  goes the other way in its window by as much, in the same frame: with the fingers as the tap hears them, and after them by the
  Dock's own spring, read off the window list. Past the first or last Desktop there's nothing to go to, and it gives a little.
- **Out of an app's full screen** that Space shrinks to its picture with every window on it. A window that's on all Desktops and
  can't be on such a Space (`.fullScreenPrimary`) isn't taken along: the name is in that one, only as far as the app's picture
  isn't in front of it. It's there only while there's another app's window on each other Desktop, and goes as the fingers go
  sideways: on an empty Desktop macOS would take Margin for the app in front.
- **Off such a Space again in there** the name's window is drawn whole Desktops further left; a second one stands as many further
  right (`Cover.far`). One display only.
- **On its way by itself macOS moves it** (`glides`, a Core Animation of the same spring): the hosted apps come back in the same
  moment, and Margin's main thread was busy with that for four frames.
- **An opened row closed by the fingers** goes up a tenth less far than they do.

- **Opened right after a swipe between Desktops** the name's window has to be on the new one before: ordered in as Mission Control
  sets off, it fades in for a quarter of a second. So it's on all of them from the moment a sideways swipe or key begins until the
  slide is over (`leaves`, `roams`), if another app's window is to be seen on each other Desktop (`beside`: as it was when last shown,
  the first one before Margin's is made). Over a full-screen app just swiped to, the row may be the plain one or the one with
  pictures, depending on whether the slide was over: which one, the row itself says (`behind`, `wasNone`).
- **A row slow to come** (macOS busy: half a second) is waited for, 3 s at most, with the name where it was the last time. That place
  is kept for the next start (`MarginDesktopNamePlaces`, by the kinds of Spaces in the row and the display's size).
- **Opened by its key** macOS drops a frame as it sets off, two with several windows there: the first two frames are drawn a frame
  ahead, and the number is covered further up and down while the row goes by itself (`CoverShape.further`). The masks for that are made
  beforehand (`prepares`): 19 ms, the very first time.
- **Closing** the row has made its first step before Margin can tell, and with the fingers macOS waits one to three frames and then
  makes up for them. So it's covered that much further for the first tenth of a second (`isLeaving`), and follows the fingers 0.9 of a frame
  later (0.1 with an opened row). The windows' sizes are read again when the row has opened: they're others then, and the name went by the wrong ones.
- **At rest in an opened row** the name's ground is drawn once more, as small as it can be, and fades to its sides: the shape on the way was
  left there, a grey patch over the edge of Margin's picture.
- **A press in the row** makes the name's window the shown Desktop's alone (`picks`): on all of them it went into the picture that
  grew, and macOS's number was there for four frames.

Only public calls are new here but for one more field of the Dock's swipe, its speed as the fingers let go (docs/PRIVATE-APIS.md
row 58), and one that was there is asked more often (row 6). Without any of it macOS's number is seen, as before.

## Left

- Between two Desktops there's a gap of 64 points in which nothing but the desktop is drawn, no window at all. As it passes the
  name, macOS's own number is seen for two or three frames.
- Opened by a corner of the screen or its icon, macOS tells nobody till it's at rest: 0.3 s.
- An empty Desktop beside Margin's, or one not shown since Margin started: opened less than half a second after a swipe, the name
  fades in there (0.3 s).
- With the fingers, about one frame in a hundred is a step off: Margin and the Dock drawn on either side of the display's beat.

## Tried on the Mac (27.3.1, one display, Stage Manager on)

Filmed frame by frame from Desktop 1, Margin's Desktop and a full-screen app, by the fingers and by the key, at rest and 0.1 to 0.6 s
after a swipe; closed by both, by a press on a window and on a Desktop in the row, closed and opened. 180 random rounds of opening, swiping about in it and closing with split and single apps, web pages and Margin's
Settings: all of Margin's windows in their places after each but the one above, put right since, 14 more with Stage Manager off. Not tried: a second display, an empty
Desktop beside Margin's.
