# Rows dropped, moved and kept in sight (`fix/ux-tabs`, 2026-12-29)

These choices cover tabs, pins, folders and favorites in the sidebar.

- **The page in front moved to another space leaves its window at the next one**, as closing it does, and isn't followed: moving
  a page away is tidying up. With nothing left in the space the window goes along, there being nothing else to show.
  (margin-core `library/actions.rs` `after_leaving`.)
- **A space is deleted at once, with Undo**, from its menu and its editor. The toast now offers Undo, so the editor and the menu can skip the confirmation
  from decisions/2026-12-28-spaces-icons-and-colors.md. Older themes can still call `space.askDelete` to delete a space. "Really delete?" is left for the archive, which has no undo.
- **A pin or favorite goes where the line is**: between two of today's tabs, and onto the page as a tab does, open or not. In a split a pin
  leaves the pinned area with its page (a split's pages are tabs, and the page was in the sidebar twice); a favorite stays one, and
  only the split's row is lit.
- **Folded pins keep the one in front in sight**, as a closed folder does. A new pin or folder unfolds them. A pin made out of sight says
  "Pinned Tab" with Undo, and the list stays where it is; only a name about to be typed is scrolled to.
- **A folder's name waits 220 ms for a second click** before the folder opens or closes, so that a double-click only renames. The icon,
  empty room after the words and the rest of the row respond immediately.
- **A tab or pin name holds 80 UTF-16 units, a folder, space or favorite name 40**, as in the library. For a longer page title
  the field starts with as many whole words as fit, keeping surrogate pairs together. Leaving it unchanged preserves the
  original title. A toast explains the limit when the field runs out of room.
- **A drag scrolls only to the last row.** `behaviors/drag.ts` handles the mouse press so WebKit can't scroll past it
  on the way to a space's icon.
- **A drag's copy is beside the pointer, at 86% of its size**, under the line it points at, not on top of it.
- **The row whose menu is open keeps the look it has under the pointer** (`m-menu-row`). The Mac keeps its hover mark.
  In a window with native hover the theme's `:hover` rules also apply to that row.
- **More Actions fits “Always Open … in This Space”** in the theme's own font. The site name is shortened in the middle and
  the hint keeps it whole. Only that submenu can grow beyond the theme's usual width, up to the edges of the window.
- **Tab stops once at each list** of favorites, pins and tabs. Arrows, Home and End move within each list.
  Return opens a row, F2 renames it and ⌃Return opens its menu. When a focused row closes, focus moves to the row
  in its place. A click elsewhere ends keyboard navigation, so a later close or change of space leaves focus alone.
- **Keyboard focus is easier to see** with a darker accent in light mode and a lighter one in dark mode. This applies
  to Arcadia and Liquid Glass, and to the active tab in Ubuntu and BeOS. On the sample green space in Arcadia's dark mode,
  the ring has a contrast of 3.7 to 1 against the active favorite and 4.8 to 1 against a closed one.
- **A name takes the direction it is written in** (`dir="auto"`), still at the left beside its icon.
