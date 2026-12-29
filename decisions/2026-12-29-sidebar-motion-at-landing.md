# The last frame of a space switch (`fix/switch-motion`, 2026-12-29)

The last frame of the incoming list should look like its first frame at rest. That includes the window around it.
A few things matter when changing a look.

- Put `data-swipe-swap` on each part that changes in a fixed title, including the icon and the class for an absent icon.
  Match the parts by name so an address without a site can still turn its other words. The old and new words crossfade
  in the runtime, including when the fingers turn back. The runtime also fades in the arrow back to the current tab.
- Let the incoming list use the same container rules as the list at rest. The list's last row decides the lower edge
  once it has most of the room. Use the incoming ground's ink for its words and outlines, even over a picture.
- For a player coming or going, open or close its actual room once. This lets the frame, its status bar and the rows
  follow it without scaling their contents. Mark a separate button that goes with the player with `data-player-control`.
  With reduced motion these changes are immediate.

The checks in `tests/theme/switch-motion.test.ts` hold the page's clock. Missing the last frame is a failure.
`tests/theme/film-switch.ts` records the positions alongside its pictures, and `tests/theme/film-rows.ts`
plays the changes within a space.
