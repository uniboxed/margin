# A closed folder's card, as Arc's (`feat/arcadia-details`, 2026-12-27)

Tirth: "you don't have a bunch of other stuff properly not looking or behaving like arc either [...] and the list goes on". Side by side,
what Margin's sidebar lacked altogether: Arc shows a closed folder's tabs in a small card as the pointer rests on it.

**Decided** (its look measured on a picture of Arc; its timing isn't written down anywhere, so ours):

- The pointer on a closed folder for 0.4 s shows its tabs beside the sidebar: 239 pt wide, a 48 pt search field, 44 pt rows (icon, name,
  a second line), its middle at the folder's row, kept inside the window. Another folder pointed at while it's up: its card after 0.14 s.
- It goes 0.22 s after the pointer has left both, at a press elsewhere, a scroll, a drag or Escape. A folder just pressed has none until the
  pointer has left it (a press opens or closes the folder, as ever). An open or empty folder has none.
- **The keys.** Arc's field has them at once. Ours has them once the pointer is in the card, so resting on a folder never takes them from a
  page being typed in. In a page's own document only a press on the field gives them. With something typed it stays wherever the pointer is.
- Typing finds by name and site; ↓ ↑ or the pointer choose; Return or a click opens; a right-click is the pin's own menu (Rename opens the
  folder, where its row is).
- The second line is when the tab was last in front, and its site for a pin with no tab open: Margin keeps no such time for those.
- Built once (ui/behaviors/folder-card.ts, the `folder-card` part) on the pointer Margin's hints and menus already follow: nothing runs until
  a folder is pointed at. Arcadia and the 13 looks on it draw it; the four themes with a layout of their own don't yet.

Tests: tests/theme/folder-card.test.ts.
