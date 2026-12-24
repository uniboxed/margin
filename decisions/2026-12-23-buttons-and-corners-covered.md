# A hosted app's buttons and corners are covered at every moment (`feat/arcadia-library`, 2026-12-23)

Tirth, 2026-12-23: "we need to hide those 3 buttons in realtime cuz when i resize the apps, the buttons show up sometimes", and
"i see a black dot on top left of hostmachine so i don't think we are covering all the apps properly?" Adds to
`2026-12-21-windowed-splits-and-colors.md`, whose way of taking the app's own live colours (`AppColorPatch`) stays.

## The three buttons

Each is painted out with what lies beside it, by the window server, so it's the app's own colour whatever it shows. The covers
are now where the buttons are at every step, not only at rest:

- **Before a window goes anywhere** Margin's covers for its new place are up (`HostEngine.moving`, `windowGoes`), and those at
  the old one stay until it has left. A window's own bounds are ahead of what's on the screen by one or two frames, so the
  places left in the last 34 ms stay covered as well.
- **In a drag** (the sidebar's edge, a split's divider, the window's edge) the ground between the panes is drawn by the panel
  and moves with the drag. The windows follow, so no strip of bare ground and no button shows between them.
- **An app that changes its own toolbar** has its buttons read again as the press that did it ends, and as it says it changed.

Read frame by frame on films of the sidebar, of dividers and of small apps (Calculator): no frame with a button and none with
bare ground, before that up to half of them.

## The black dot

The app window's own rounded corner. The window reaches only 4 pt past the page, and its corners are 16 pt round, so 1.4 pt of
what lies behind it showed at each end of the title bar, 3.9 with the light line macOS draws round a window. `AppColorCorners`
fills such a corner, row by row, from what lies right beside it past that line: the app's own colours, live. A window whose
corners are rounder (20 or 26 pt, read where the window server says) is filled further.

Looked at on twelve apps, third-party ones among them: HostsMachine, ChatGPT, Font Book, Dictionary, Maps, Books, TextEdit,
App Store, Calculator and a test app of plain colours: clean.

## What an app opens beside its window

A popover, a sheet or a panel of an app's own can reach past the page. Margin's panel gives way to exactly that part, for as
long as it's there (`isAttached`, `letsThrough`): what Accessibility says of a sheet or a popover, the window server's group for
the rest. The buttons under a popover stay covered.

## Left

- An app that puts a toolbar into its window while it's used shows its buttons at their new place for about five frames.
- With a preview card open over a split of a page and a small app, the colour round the app is gone until the card closes.
