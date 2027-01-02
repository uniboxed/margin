# A second display (`feat/windowed-trial`, 2026-12-25)

Tried on the real Mac with a simulated one (1920 × 1080, right of the built-in): Margin on either, the other one with the person's
own Desktop and an app on it. Margin's windows are all on its one Desktop, so on one display at a time, and that Desktop goes to another
display as any does (dragged in Mission Control's row).

**What macOS does (27.3, "Displays have separate Spaces" on):** a window whose centre is past a display's edge belongs to the display
there, and jumps over to it whole. Exactly half stays.
That's so on the display with the menu bar. On any other a window can't be put where a fifth of its width (or height, the neighbour below) or more would be over the
edge to its neighbour: it stays where it was, at 600, 1020 and 1500 points wide, 500 and 700 high alike. (Past an edge with no display behind it: as far as asked.)

- **An app wider than its pane at the edge** (`2026-12-24-panes-past-their-apps-least.md`) was thrown onto the other display. With one
  beside or below Margin's, half of the app at least stays on Margin's (four fifths on a second display): its place is held 4 points
  short of that (`inside`), and
  its pane goes no smaller than that (`floor(of:)`, told to the page with the app's least size: `[w, h, floor w, floor h]`). Unplugged,
  the floor is gone within a second. Without such a display nothing changes. Displays that share their Desktops aren't held to it.
- **Margin's Desktop dragged to the other display** left an app its old size there: all of it is placed anew, and looked at 0.5, 1 and
  2 s later (`onDisplay`). Moved while another Desktop was shown and opened a while after, it's all looked at again then
  (`unsettled`). A pane that stood empty while macOS did nothing asked of it is asked for again after 0.3 s, not after five (`mendAgain`).
- **A click on an app on the other display** was undone 1.3 s later. Margin took it for the way to another Desktop, hid nothing, and
  came back in front as "given up". An app with a window in view on another display goes nowhere (`goesAway`).
- **A link clicked over there** opened in Margin: made the active app by the link, Margin gave the keys to the app it shows before
  the link was there. It waits for the link with the pointer on another display, as with another Desktop shown (`unlessLink`), and where
  the person was is what was in front until less than a second before (`LinkFront.left`).
- **The link's small window** is Safari's, which opens it where its own window in front is: with Margin on the second display and a page
  shown there, over Margin instead of on the laptop the link was clicked on. It's put on that display (`LinkFront.place`), asked for
  up to 0.7 s, as a window just made takes no place at first.
- **That small window's bar** was on Margin's Desktop, seen by nobody: Margin's process is assigned to it. Laid out again once it's
  ordered in, it's on the display of its window (`comesIn`), and looked at after (`apart`). With one display that way it was seen nowhere:
  there it moves to the Desktop shown as it did before, and it takes the one way or the other by where it's found (`joins`). Its window put
  or dragged on another display, it's laid out there first: it goes by its own frame.
- **Its keys** are Safari's and the bar's while it's in use, not Margin's, though Margin is in view (`besidePid`): ⌘W did nothing in it.
  (Safari's pages made ready ahead lie under Margin, first in Safari's order at times: they never count as the window in use, `unseen`.
  ⌘W in the small window had closed a tab of Margin's.)
  The same for a window of an app of Margin's that the person has on the other display. Closed, the app the link came from is in front.

**Found with it, on one display too:** Safari's first small window after a start in hiding is made twice (the first one goes 0.1 s
later), and the bar stayed with the first: it goes to the next one (`gone`). It's brought in front once macOS lists it, for a second,
where that was tried once; and where Stage Manager put it, not where it was asked to be.

- **Safari made the front app** for that window brought all its windows forward, one of Margin's pages over the app Margin showed on its own
  display. That window comes alone now where there's a call for it (`givesFront(to:_:)`), and one that came over what's shown all the same is
  under it again while the person works beside Margin too (`strayed`).

**Swiped back from Margin to the person's Desktop, a link's small window open there** (one display): Margin came straight back, half of
its split hidden. Its base and the plates, which Mission Control leaves out (`.transient`), float over the Desktops as the strips do
(2026-12-23), and macOS took them along to the small window's bar: Margin seemed to be there. They're their own Desktop's while such a window
is open (`own`), and Margin is where its panel is (`isSeen`).

**Not made: Margin live on two displays at once.** Each would need a Desktop of its own and its own set of apps. macOS shows an app's
windows on one Desktop per app as Margin assigns them, so one app could be on one of them only.
