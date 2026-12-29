# The sidebar out over the page fits the page card (`fix/peek-shape`, 2026-12-29)

Tirth: "their radius and height sometimes don't match." With the frame round the page the panel and the card under it differed in 20 of 31
themes: 3 to 8 points higher, wider at the side, rounder, so bits of the card and the frame showed round it.

- **On a framed page the panel lies exactly on the card:** same top, bottom and side, the card's corners at the window's side, as wide as
  docked. One rule in Arcadia (`--panel-x`, `--panel-top`, `--panel-bottom`, `--panel-radius`) works it out for every look, from the card's
  own numbers, so a changed gap or corner option moves both. Arcadia too: Arc's 5 pt / 12 pt panel (decisions/2026-12-18-arcadia-as-arc.md)
  is now what it has with no frame.
- **With no card round the page** (the frame off; "Space around the page" at 0; Crowd, Plasma, Vercel, whose page fills the window) it's the
  theme's own floating panel, the same way in on all three sides, with its own line and shadow. `.framed` says which of the two it is, so it
  follows the room round the page as well as the setting: with the frame on and no room it floated dressed as if on a card, and Crowd with room
  lay on one dressed as if floating. Crowd's loading bar with the sidebar hidden is seen again (it was drawn 8 points over the window's top).
- **Blocks' frame is its line.** On a space's own background the frame is that background, and the panel had no black at its three outer sides.
  It brings the line with it now, as broad as the frame. Its tools fill their row: at 280 a strip of 18 points beside the last one looked like a button cut off.
- **The command bar's layer begins where the panel ends**, flush or not: beside Adwaita's, and Ubuntu's in a window, a strip of the page
  wasn't dimmed (BeOS, which dims nothing, had the same wrong place), and Omarchy's shade lay on the panel too.
- **Flush with the window instead, top to bottom and square:** Adwaita (an overlay pane, on the same ground as the frame), Ubuntu (the dock is
  the window's edge), BeOS (a strip of the desktop with the Deskbar in its corner), DOS (its double line is the window's), Carbon and Metro
  (no frame at all). Blocks, Aero, Luna, Gray, NeXTSTEP, Macintosh and Platinum looked better on the card: their page is a window of its own,
  and the sidebar is then one more on it, frame on frame. Platinum's list and its strip were two pieces with the page between them; they're one now.
- **One line and one shadow round them both.** The card's own line stays, the panel's is only at the page. Its shadow falls on the page alone
  (`--panel-shade`): any on the frame read as a second, larger shape.
- **No going past its place on a card.** Arc's spring goes some 6 points past, and the card showed at the window's side meanwhile. There
  it's the same speed without that (Duolingo's bounce went for the same reason); floating with no frame, Arcadia keeps Arc's spring.
- **A point tighter than the card's corner.** Turned at the very same curve, a white card is seen as a hair of light in the panel's softened edge.
- **Its width** is the docked sidebar's in every theme (BeOS was 5 points narrower), held by `tests/theme/panel-shape.test.ts`. The 280 on the real
  screen against 264 in our own pictures is no fault: 280 is the width Tirth has set (the four themes measured on his screen all have it), 264
  what our pictures are drawn with. One setting (`sharedSidebarWidth`) is all of it; no theme, page or part of the app adds to it.
- **Many spaces stay in the panel.** Aero's and Platinum's buttons for them went on past its edge over the page with more than about seven, or five
  in a narrow one: Aero's close up, Platinum's row scrolls.
