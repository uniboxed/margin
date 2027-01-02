# Margin's Desktop goes to the display it's dragged to in Mission Control (`fix/chrome-wakes-margin`, 2027-01-02)

Taken to another display in Mission Control, Margin's Desktop went back to where it was as it was let go. macOS does that with any
Desktop that's shown at that moment: one that isn't shown goes over, as always (macOS 27.0.1 with two displays, no Margin running). People
open Mission Control on the Desktop they're on, so Margin's was nearly always the one shown.

- **Margin finishes the move.** It hears the press in the row already (for the name it has there). If that press took its own
  button and the pointer is let go over another display, and macOS hasn't moved the Desktop by then, Margin does, with the private
  call it has for putting its Desktop beside the person's (`SLSMoveManagedSpaceToDisplayIndex`). That one takes the Desktop shown too.
- **It's shown there at once:** its button in the other display's row is pressed. The Desktop was in view before, so that's what
  the person means by moving it. Measured with a window on it: moved within 0.3 s, shown 0.2 s after the press.
- **Under Margin's cover,** as when its Desktop is made, until its window is drawn at the other display's size.
- **Anywhere on the other display will do,** not its row alone.
- **The display it came from** shows a Desktop of its own again, by macOS. Nothing of the person's is moved.
- **If it can't be moved,** Mission Control stays as it was, and so does the Desktop.
- **One that isn't shown** is left to macOS, which moves it and doesn't show it.

Tried on macOS 27.0.1 with a stand-in's Desktop and window. Margin itself with two displays is for the release's try on a clean Mac.
