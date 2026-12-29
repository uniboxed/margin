# The hidden sidebar goes with the pointer (`fix/peek-closes`, 2026-12-29)

"Sometimes the sidebar is not closing by itself." With the sidebar hidden and brought out at the window's edge, it stayed out for good
when the last word of the pointer was a wrong one, or none came. Found, each with a check now:

- **The last place of a fast move was never told** (places were told at most 30 times a second, the one between them dropped), nor any place
  while a menu, Mission Control, the Dock or another window had the pointer.
- **Over one of Margin's own pages** (the new tab, Settings, Themes, the Daily Brief), a notice or a split's divider the pointer counted as on
  the sidebar.
- **Up into the menu bar or down onto the Dock** from the edge counted as a push against the edge.
- A space of another theme chosen in it: the new theme's page didn't know it was out.
- A press on the page never took back one brought out by its key: nothing said so. A drag let go where nothing heard it, or a panel over the page
  (Boosts, Easels, the media list), held it out.

## What holds now

- **Where the pointer is decides, and nothing else.** On the sidebar, on what hangs from it (a menu, a folder's card, an editor), or between it and
  the window's edge: it stays. Within 16 px of it, beside it or over the window's top or bottom edge (the window's buttons are right under that), or
  up to 40 px past the edge it came out at: 600 ms. Anywhere else, or not over Margin's window as it's seen: 150 ms (300 before), never less than
  300 ms after it came out. Out by the top edge of a page that's alone: 1.5 s to reach it, as before.
- **While something is under way in it** (a name typed, a drag, a menu, Create a Space) or the Library is open in its place it stays; as that ends,
  where the pointer is decides at once, with no move. A drag let go where nothing heard it is over 0.4 s after the first word that no button is held.
- **Margin.app looks by itself** where the pointer is (`NSEvent.mouseLocation`) every 0.12 s while the sidebar is out over the page, and every
  0.5 s while something of Margin's is lit under the pointer (a row, a tooltip, a folder's card), so neither is left behind. Neither runs otherwise.
- **It comes out** at the very edge at once, however fast; elsewhere in the zone after 80 ms, so a pointer on its way through doesn't bring it.
  Not for a pointer that's out of the window: on its way over the edge to a display beside it, or under another window.
  Not with a button held (a selection, a scroll bar), nor as it's let go there; and put away with the pointer in the zone, not before that has left
  it. The very edge itself is the way round: come to since, or still pushed against 0.3 s after, it brings the sidebar out.
- **Brought out by its key**, it stays until the key again, Escape, or a press on the page. Once the pointer has been on it, it goes with the pointer
  like any other, and the key and Escape still take it back. (Arc's key docks its sidebar, which Margin's Keep open does; for one that floats over
  the page there's nothing to copy, and a second way of staying out that the pointer can't end is what this was about.)
- **A space of another theme** takes it over as it was: out while the pointer is on it, no frame without it. The next theme's window is drawn ahead,
  the sidebar still hidden then: nothing in that drawing moves by itself any more (it slid in, half seen, over the one there), and the sidebar
  before goes over the last third of the change, under the next one (what of it was beside a narrower one stood there to the last frame).

Windows' app takes real pointer events and has its own watch for a pointer that left; it shares the rule (`behaviors/peek.ts`), not the looking.
