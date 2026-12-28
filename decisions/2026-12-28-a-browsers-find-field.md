# A browser's find field is seen through Margin's toolbar (`fix/page-split`, 2026-12-28)

⌘F in a page of Chrome's or Brave's hangs its find field from the top of the page's window, whose title bar lies under Margin's toolbar: its
upper half couldn't be seen.

- **Margin's own is cut out just where it lies**, as for an app's popover that reaches past the page (HostEngine `letsThrough`), the pointer let
  through with it, and whole again at once as it goes. A browser's windows were left out of that, and so was any under 60 pt high.
- **What counts:** an ordinary window of the browser's, attached to its page's window, over that page's top edge. So a browser's own question
  (a site asking for the camera) is seen whole too. Not while its toolbar is there for a moment: what hangs from that has its own way.
- **Nothing is polled for it.** It's looked for when the browser says its windows or its keys changed, and at the regular look every 1.5 s.
- **Why not the page lowered instead:** its title bar would come into view under the toolbar, and the page would move at each ⌘F.

**Not seen on the real screen.** What to look at: that the field is there at once and not after a second and a half (then its browser says
nothing as it opens it), and that no edge of the browser's own shows round it (then the hole needs that much less, as an extension's panel has).

Tests: engine-browsers-tests.swift (`chromiumFindField`).
