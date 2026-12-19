# A parked card's window goes aside, past the display's edge, not into the Dock (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real screen, macOS 27.3).** The preview card's window, parked as the card closed, was minimized
(decisions/2026-12-19-card-window-route27.md: on 27 a window-mode window is drawn over the member whatever the order),
and a minimized window shows in the Dock beside Safari's icon, which Safari has while Margin hosts it.

**Measured.** macOS keeps part of a window on its display when it's moved by Accessibility: at most to x = the
display's right edge − 1 (or its left edge + 1 − the window's width) and y = its bottom − 52 (a title bar's height):
a 1 × 52 pt sliver at the corner, which Margin's opaque frame covers (the page area stops 8 pt before the edge). A
window moved further is put back at a larger sliver (40 pt).

**Decided.**

- **Parked aside (`parkAside`):** past the right edge (else the left), at the bottom, kept only when Accessibility's
  read says nothing of it is in the page area and none of it is on another display (a display beside that edge, from
  `displayFrames()`, rules that edge out). Otherwise minimized as before. Its next placement puts it back at its rect.
- **Put back in sight, parked again:** macOS put the parked card window fully back on the display as a split's pane
  window went into its own full-screen Space and back (02:42, drawn over the page). Each poll looks at the windows
  parked aside, and one seen on the display is parked aside again (else minimized).
- **A split's pane after the card:** Safari's process is assigned to Margin's Space already (the card's window), and
  assigned there again macOS moves nothing, so the pane's window stayed on the Desktop ("process placement did not
  reach"). For a new Safari window placed the first time (under the screen's cover), the process is assigned to that
  Desktop first, then to Margin's Space.

**Checked.** host-tests "card from a member: closed: … moved aside past its display's right edge (not minimized)", "…
put back in sight: parked aside again by the poll", "… another display on each side: … minimized", "split pane after
the card: …". On the real Mac the closed card's window sat at 1709,1055, nothing of it seen; the card came back from
there in 31 ms. A split's pane opened after the card, closed, showed in 1.3 s ("its process assigned to Margin's
Space already: assigned to its window's Desktop 1 first, then back"); the parked card's window came back in sight at
515,225 as it did and was parked aside again 16 ms after the poll saw it (twice).

**Left open.** Safari's Window menu still lists the parked window. ⌘` in Safari could bring keys to it (it isn't in
sight); Margin doesn't take ⌘` from Safari.
