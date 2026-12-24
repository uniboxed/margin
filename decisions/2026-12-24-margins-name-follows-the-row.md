# "Desktop 2" is never seen as Mission Control opens (`feat/arcadia-library`, 2026-12-24)

Tirth, 2026-12-24: "in the 3 finger swipe up the marign lable style is still not the same as other apps exactly like i can style
see some shadow", and "when i swipe up it renames deskktop 2 to marign after sometime, i shouldn't see desktop 2 at all".

macOS lets nobody name a Desktop, so Margin draws its name over macOS's number (`shell/DesktopName.swift`). It came once the row
was at rest, half a second late, and on glass a little darker than the row.

- **From the first moment.** The tap on the trackpad's swipes (`SwipeTap`) hears those up and down too while Margin has a Desktop of
  its own. The row comes down from over the display's top edge with the fingers, and then goes on by itself; Accessibility gives only the
  place it ends in. Filmed at several speeds, held and let go, the row moves as a spring with nothing to swing, so the name is moved by the
  same one (`Slide`), within three points of it. An opened row (pictures) goes up by its whole height and back to the
  display's middle; opening to its pictures and closing to its names has a spring of its own.
- **One window, always there.** It lies along the display's top edge, empty until it's of use, and only what's in it moves. A
  window moved during Mission Control is drawn a tenth of a second late, and one ordered in then fades in.
- **No colour of its own.** It's clear glass whose filter is set to leave every colour as it is, so only macOS's number is softened
  away (`docs/PRIVATE-APIS.md` row 67). On the pill macOS puts under the shown Desktop's number it's exactly the pill. At rest it's
  within a step or two of the row's own colour. (Tried and left: a plain blur and an effect view, both grey in an opened row.)

## Left

- Opened by its key, a corner of the screen or the Dock, macOS tells nobody until the row is at rest: the number is seen for 0.3 s.
- A swipe from one Desktop to another inside Mission Control takes every window along with its Desktop while the row stands still.
  The name is put away for it and is back once it has landed, 0.4 s later.
