# A windowed app beside a full-screen one, its clicks, its place and its colours (`feat/arcadia-library`, 2026-12-22)

Tirth, 2026-12-22, on the build of `2026-12-21-windowed-apps-beneath.md`: HostsMachine added to a split with Calculator
"turned into a windowed app and also kept sliding the window to home"; the page round a windowed app and its three buttons
should take the app's colours by themselves, with no recording permission and no click; and a windowed app shouldn't move
when it's dragged. Supersedes how `2026-12-21-windowed-splits-and-colors.md` puts every pane of such a split on the
Desktop, and its draggable title bar.

## A split keeps its tiles

Every pane was moved to the Desktop as soon as one needed it, from when Margin's own interface moved there too. With
the Desktop drawn beneath Margin's Space that isn't needed: a tile is drawn over it at its own pane, the windowed app
shows in the other. So an app that can be a tile stays one, or is taken in as one (`placeProcess`), and only the windowed
ones share the Desktop. Clicking the tile no longer ends the windowed pane (`shown`).

A tile lies over the Desktop, so one wider than its pane would cover the windowed app. HostsMachine is never under 1020 pt,
so its pane isn't either (`floor(of:)`). When both don't fit (Calculator's history open), the tile keeps its width and the
windowed app has what's left, cut past the display's edge.

## No press is routed to a windowed app

The log had the Dock change to the Desktop at each click on HostsMachine there: the window server activates the app a
press goes to, and the Dock follows it to its Desktop. The press tap (`PaneClickTap.swift`) now takes every press on a
windowed app, whatever has the keys, and hands it to the window as a record, as it does for a cut pane
(`PaneClickScene.Pane.beneath`): its app made the front one with no window raised, then the press, its drags and its
release. Measured with a test app: a first click 40 ms, later ones 2 ms, each click, double click, drag and release
reaching it, the Space never changing.

On 27.3 Notification Center lists a window over the whole display (layer 23) that lets the pointer through, and the tap
let every press in a split go for it. A window listed over a whole pane is now checked with the hit test. The first click
in a split's other pane goes through again.

## It stays where Margin puts it

A drag handed over as records doesn't start the window server's own window drag: a title bar dragged 120 pt left the
window where it was. An app that moves its own window has the drag ended at its first step, and any window moved another
way goes back as the button is let go (`windowDragged`). Keeping a dragged place (`draggedIn`) is gone.

An app that sizes its own window (Calculator's history: 230 pt wide to 450, its left edge kept, some 40 pt every 33 ms) is
left where that puts it while it still fits the page, and centred again the next time it's shown or the page changes
(`inPlace`). Tirth's recording that day: its keys cut off as it grew, Margin's hole following by looks 0.1 s and more apart.
Now
its frame is read every millisecond while it changes, off the main thread (`followSize`, `HostSystem.changed`), and what
Margin draws round it is put on the screen at once, in the same frame as the window's own step. The app says it changed up
to 0.1 s after its first step, so a press in a windowed app has its frame read for 0.8 s after it too (`windowPressed`). In a
split its pane is laid out again instead.

Read frame by frame on the live screen, 28 openings and closings by real clicks: the page one colour throughout, and 17 of
713 frames a step behind, one frame at a time. Reads at the screen's rate on the main thread were behind at every step.
Opening Margin's part 120 pt ahead of the window was tried and taken out: no key was cut, but what lay beyond the window's
edge showed, a white strip in the light appearance.

**Its backing.** Those frames also showed System Settings' window behind Calculator, for an instant past its edge, and
pressing Margin's Dock icon over Calculator blanked it for up to 3 s and left it without its keys. AppKit brings every window
of an app forward as it's activated that way, and Margin's own `unhide` did the same, so the backing came up over the app it
lies under. Margin as the active app can't order it back, since the Dock would change Space for it. So the backing is hidden
just before Margin is activated and stays so until the app has its keys again, which Margin now gives back itself once its
Space is seen still (`hideForActivation`, `activeOverDesktop`, `keepDesktopBeneath`); `unhide` is only called when Margin is
hidden. Pressed or opened five times over: Calculator never covered, its keys back in half a second.

## Its colours, with no pixel read

Margin can't read another app's pixels without Screen Recording, and doesn't. The window server draws them itself: backdrop
layers, as under any blurred material, each with a mesh that draws what lies at one spot of the window somewhere else
(`AppColorFill.swift`, docs/PRIVATE-APIS.md row 59). Live, in light and dark, with nothing to pick: the menu for matching a
colour by hand (`2026-12-21-windowed-splits-and-colors.md`) is gone, and what it saved is removed. `MarginAppColors` NO, or a
macOS without the layers: the system's window colour and material.

**The page round it.** One colour, the middle one of three spots by the window's corners, for red, green and blue each
(lighten and darken, blended by the window server). A corner over something else, a sidebar, a toolbar's end, a photo
scrolled there, is outvoted by the other two. The first build ran each edge on outwards instead. Calculator's history is
glass, a little different at every point of its edge, so half the page was patches and stripes, and its keys' colours
streaked across as it opened (Tirth's recording, 2026-12-22). Two spots are on the right, as sidebars are on the left; only
one is at the right edge, which an app closing its sidebar has left before Margin is told.

**Its buttons.** Phone has no toolbar of its own colour: its list slides under the buttons. One patch over all three
couldn't match that. Only the three circles are painted out now, each filled from what lies right above, below, left and
right of it, blended. Around and between them is the app's own window, see-through as it is.

**Always drawn whole.** Tirth, the same day, on the first build of this: scrolling in Phone, the colours and the cover went
away until the pointer was moved to the sidebar. As an app changes, the window server draws only that part of the screen
again and gives a backdrop only that part to read, so a mesh that draws it elsewhere drew nothing. Seen with a test app and
the live screen read as a stream (a screenshot has the whole screen drawn and never shows it). None of the layer's own
settings helped (`ignoresScreenClip`, `marginWidth`, `preallocatesScreenArea`, `inverseMeshed`, …), and a small blur on the
sheets left them stale. A blur that reaches right across, at a twentieth of the scale and too faint to see, has the window
server draw each set whole with every change (`AppColorReach`): every frame right, the strip following the window's edge.
The page is four parts, one a side, so an app that fills it has only thin ones drawn again as it scrolls. The plain window
colour lies under them: were they ever not drawn, the page is that, never see-through.

The three spots share one reading of the screen, and all the blurs another. With one each, a list scrolling at Phone's size
took about four times as much more of the GPU as with them shared. Phone itself, scrolled: about 400 mW, 170 with the
colours off. Nothing at rest. A coarser reading saved no more, and a narrower blur left the colours stale.

**An app too busy to answer.** Two reads of its buttons in a row that it didn't answer, as it scrolled or loaded, counted as
"it has none" and took the cover away. No answer is told apart from none now, and the cover stays.

Not used, though it would give numbers: the same layer can report the brightness behind it, even through a colour
filter. That would be reading the app's pixels round the permission.

## Limits

- The page is one colour: beside a sidebar of another colour the sidebar's edge is seen, as in the app's own window.
- An app sizing its own window can be a frame ahead of Margin at a step: a key cut, or a strip of the backing past its edge,
  for a sixtieth of a second. One that does so with no click (a shortcut) can be up to 0.1 s ahead at its first steps.
- A sharp shape sliding under a button is softened where the button was.
- In a split of three or more, a tile wider than its pane could still lie over a windowed app's pane.
- With the records refused, presses are routed as before, and one can take the person to the Desktop.
