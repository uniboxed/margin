# Rows dropped, moved and kept in sight (`fix/ux-tabs`, 2026-12-29)

Everything one can do with a tab, a pin, a folder and a favorite was gone through by hand; these are the choices behind the fixes.

- **The page in front moved to another space leaves its window at the next one**, as closing it does, and isn't followed: moving
  a page away is tidying up. With nothing left in the space the window goes along, there being nothing else to show.
  (margin-core `library/actions.rs` `after_leaving`.)
- **A space is deleted at once, with Undo**, from its menu and its editor. The question came before anything could be undone
  (decisions/2026-12-28-spaces-icons-and-colors.md); now it can, and the toast says where its tabs went. `space.askDelete` stays for
  themes made before, and deletes too. "Really delete?" is left for the archive, which has no undo.
- **A pin or favorite goes where the line is**: between two of today's tabs, and onto the page as a tab does, open or not. In a split a pin
  leaves the pinned area with its page (a split's pages are tabs, and the page was in the sidebar twice); a favorite stays one, and
  only the split's row is lit.
- **Folded pins keep the one in front in sight**, as a closed folder does. A new pin or folder unfolds them. A pin made out of sight says
  "Pinned Tab" with Undo, and the list stays where it is; only a name about to be typed is scrolled to.
- **A folder's name waits 220 ms for a second click** before the folder opens or closes, so that a double-click only renames. Its icon
  and the rest of its row answer at once.
- **A drag's copy is beside the pointer, at 86% of its size**, under the line it points at, not on top of it.
- **The row whose menu is open keeps the look it has under the pointer** (`m-menu-row`), in every theme with no rule of its own.
- **By the keyboard each list is one stop**: Tab to the favorites, the pins, the tabs; the arrows, Home and End inside; Return opens, F2 renames,
  ⌃Return opens the menu. Rows can be stopped at only once Tab is pressed, so a click on one never takes the keys from the page.
- **A name takes the direction it is written in** (`dir="auto"`), still at the left beside its icon.
