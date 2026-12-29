# The sidebar out over the page fits the page card (`fix/peek-shape`, 2026-12-29)

Tirth: "their radius and height sometimes don't match." With the frame round the page the panel and the card under it differed in 20 of 31
themes: 3 to 8 points higher, wider at the side, rounder, so bits of the card and the frame showed round it.

- **On a framed page the panel lies exactly on the card:** same top, bottom and side, the card's corners at the window's side, as wide as
  docked. One rule in Arcadia (`--panel-x`, `--panel-top`, `--panel-bottom`, `--panel-radius`) works it out for every look, from the card's
  own numbers, so a changed gap or corner option moves both. Arcadia too: Arc's 5 pt / 12 pt panel (decisions/2026-12-18-arcadia-as-arc.md)
  is now what it has with no frame.
- **With no card round the page** (the frame off; Crowd, Plasma, Vercel, whose page fills the window) it's the theme's own floating panel, the
  same way in on all three sides.
- **Flush with the window instead, top to bottom and square:** Adwaita (an overlay pane, on the same ground as the frame), Ubuntu (the dock is
  the window's edge), BeOS (a strip of the desktop with the Deskbar in its corner), DOS (its double line is the window's), Carbon and Metro
  (no frame at all). Blocks, Aero, Luna, Gray, NeXTSTEP, Macintosh and Platinum looked better on the card: their page is a window of its own,
  and the sidebar is then one more on it, frame on frame. Platinum's list and its strip were two pieces with the page between them; they're one now.
- **One line and one shadow round them both.** The card's own line stays, the panel's is only at the page. Its shadow falls on the page alone
  (`--panel-shade`): any on the frame read as a second, larger shape.
- **No going past its place on a card.** Arc's spring overshoots by 1.5%, 4 points, and the card showed at the window's side meanwhile. There
  it's the same speed without that (Duolingo's bounce went for the same reason); floating with no frame, Arcadia keeps Arc's spring.
- **A point tighter than the card's corner.** Turned at the very same curve, a white card is seen as a hair of light in the panel's softened edge.
- **Its width** is the docked sidebar's in every theme (BeOS was 5 points narrower), held by `tests/theme/panel-shape.test.ts`. The 280 against
  264 once seen on the real screen wasn't found: the width has one source (`sharedSidebarWidth`, laid over each theme's own), and nothing in a
  theme, the page or the app adds to it. What did reach further out is gone: a floating panel's edge was 264 plus its inset, and its shadow, from the window's.
