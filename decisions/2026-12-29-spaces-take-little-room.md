# Spaces and names take little room (`fix/spaces-room-a`, 2026-12-29)

The tab list used to get as little as half the sidebar. NeXT's shelf stood three rows high, and MS-DOS and Ubuntu repeated
the current space's name. The measurements and exceptions are in “How much room the spaces take” in `app/shared/ui/themes/README.md`.

- **One row of icons or one rail.** Seven spaces fit at 200 px with 20 px each. A scrolling row keeps the current one in view
  (`behaviors/fit.ts`). On Macintosh the arrows sit above Library and New in a narrow window so all four controls stay in reach.
- **One name.** Keep it where it's edited, in the list's title. Other names fit in a taskbar across the window. In the sidebar,
  a tooltip can wrap a long name without taking a row from the list. Place it outside the scroller and above the player.
- **A clear mark.** The default ✨ almost disappeared on pale backgrounds. An outline brings it to at least 3:1 in the affected
  switchers. A space without an icon can show its initial on its color, a folder, a drive or a number.
- **A player takes up to 56 px of the list.** It can open over the list with the pointer or keyboard, keeping the other tracks
  and buttons available. NeXT keeps the full player beside its menu where the menu already takes the height. Out over the page
  the menu folds to its title and the player gets a strip underneath. Clipping the menu keeps its cells in the tab order.
- **Checks.** `tests/theme/spaces-room.test.ts` measures the room and checks the controls from 160 to 500 px. It compares the
  default icon's pixels with the same ground behind it. `tests/theme/every-theme.test.ts` checks that space names show in front
  of the player and the window's size box.
