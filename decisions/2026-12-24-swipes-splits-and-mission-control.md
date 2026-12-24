# Swiping away from a split, its sizes, and Margin in Mission Control (`feat/arcadia-library`, 2026-12-24)

Tirth, 2026-12-24, with two pictures: "i saw some issues with resizing and split views", "when i slide the window to home … the
apps appears in the home/main window for a while before it disappears", "when i do 3 finger swipe up, margin word shows up
highlighted … and also margin's window also looks a bit distorted".

## A split whose apps lay over each other

HostsMachine lay over half of Warp's pane. Many an app answers a new size first and lays itself out after: HostsMachine 40 ms
after, over 100 beside another app's start. Its old size, the whole page, was taken for the smallest it takes, no split had room for
that, and its window stayed as it was. Now a size is known as an app's least only once its window has held it for a while
(`learnLater`), and it's forgotten when the app takes less (`learnFloor`). With no room for every pane's least, the last window is
cut at the page's end and lies over no other pane (`floorsWithin`, `docs/PEEK-SPLIT.md` 4c); all of them were given up at once
before. What waits out of sight in a part of the page keeps to that part, whoever says where the page is now (a page made ahead
came out 74 points too wide after a few).

## A split with an app that's open outside Margin

HostsMachine was open before Margin and runs on after it. At Margin's next start its split came up with Warp alone, over a page
that said nothing was shown. Three things:

- The windowed engine left such an app where it was in a split too, and Try Again in its box as well. A pane has no card to ask on,
  so it's taken in, as decided in `2026-12-07-outside-apps.md`; as Margin quits it's the person's again, at its place and size.
- A split whose main doesn't open is laid out again with the next pane as main. With the first one still the one picked, that was
  given up as if another item had been picked since, half done (`apply_layout_in`: the panes kept in their boxes count too).
- HostsMachine lives on in the menu bar with its window put away, and only a click on its Dock icon ("reopen") brings that back.
  Margin asks an app with no window for one that way, but HostsMachine also keeps one it never showed (500 by 500, on no Desktop),
  which was taken for a window on its way: "showed no window". Windows that are all off the screen, none of them listed by
  Accessibility, count as none now (`findWindow`). An app just started gets 3 s to show what it's still making.

## A swipe to another Desktop

Stage Manager keeps one app with a Dock icon on its stage, so of two side by side Margin puts one on every stage, and that is every
Desktop (`2026-12-23-own-desktop.md`). The Dock takes its picture of the Desktop that comes in as the fingers begin to move, and
macOS says that it's another one only at the end: they were seen there for half a second and more.

- **Heard as it begins** (`SwipeTap`): a tap on the Dock's own swipe records only, there only while two such are side by side. It
  holds the first one for well under a millisecond, while the apps are put back on Margin's Desktop. One that only listens is too late
  every time.
- **One of the two has the stage itself**, the other alone is beside it. Measured: off every stage again, the one that's in front and
  has the stage stays where it is and slides away with its Desktop, as any window does; with both on every stage it was nobody's, and
  both went to the strip.
- **The other one is hidden at once**, and its pane has the app's icon on the page's ground until it's there again (`PaneFill`): as
  the way back ends, or 0.35 s after a swipe that was given up. An app's window can't be copied without Screen Recording, which
  Margin doesn't ask for.
- **Another app in front on Margin's Desktop** meanwhile, as before: on the way back the two are behind it, and under Margin's page
  again (out of hiding they lay over its edges).
- **Looked at on the way back** (`backThere`): each half's pane stays filled until its window is in its place. Once in some thirty
  picks of the Desktop in Mission Control Stage Manager had put the hidden one in its strip, and its pane stayed plain; put there on
  purpose, it's asked for again and back within half a second. (All of a Desktop is drawn small as it's picked, less than half its
  size: an app is taken for one in the strip only against Margin's own window, `offStage`.)

- **One cut at the page's end** (HostsMachine takes 1020 points at least and Warp 480, more than the page has): out of hiding macOS
  has it whole on the display, 46 points too far in. It's put back at once and its pane filled until it is (`moved`), 20 ms; it
  stood so for 0.4 s, and after a swipe given up till the next look.

Filmed in Margin Trial and with HostsMachine and Warp, away, back and given up, with either half in front: nothing of the split on the person's Desktop.

## Mission Control

- **The name** lay on a grey pill: an effect view of any material has a colour of its own. It's on clear glass now, which softens
  macOS's number away and is otherwise what's behind it but a little darker, so its edges go over into the row (`softEdges`). The
  name is at the others' height, in their size (14 pt in the closed row, 12 in the open one) and drawn as they are. While Margin's
  Desktop is the one shown macOS itself marks its name in the closed row, as it does any other's. (Changes
  `2026-12-23-desktop-named-margin.md`.)
- **Margin's window** was two there, the base a dark ghost of the panel beside it, and the desktop picture was seen through the
  panel's panes. The base is transient now, which Mission Control leaves out, and the panes are filled while it's open, the apps'
  own windows beside it, and open again the moment it begins to close. A child window would keep the two together, but an app's
  window has to lie between them.

## Left

In `follow-ups.md`: the same way out by keys or a click, and Mission Control's first 0.3 s when it's opened by its key.
