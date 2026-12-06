# Closing a space's last tab shows its empty page, never a pin or Favorite (`fix/close-last-tab-empty-page`, 2026-12-06)

Tirth, 2026-12-06: he closed every tab of his Personal space with ⌘W and "at the end should've seen an empty tab view…
but i am seeing a tab called dsjkdsks, but that tab isn't even in the sidebar". The logs had it: after Voice Memos, the
space's last tab-list row, closed (18:26:20.514), the library's `closeTab` named `t-dflybp4ebr` next, the item of his
Favorite "dsjkdsks" (`favoriteId` `fav-4idv4vm19n`), and Margin showed it in Safari. The close's next was the space's
item used last but the one closed (`picks::after_close`, `kept::front_item_of`), which counted a pin's or Favorite's
item as any other. The sidebar draws those as the pin or Favorite (an icon in the Favorites row), never as a tab row,
so to him the space had no tab left and a page he didn't open came up.

**Decided** (margin-core `library/picks.rs`, one copy):

1. `is_tab_row`: an item is a row of its space's tab list as shared/view.ts `sidebar` draws it: not a new-tab page
   (`is_placeholder_page`, view.ts `isPlaceholderPage`), not bound to a pin of its space or a Favorite
   (`bound_elsewhere`), and, bound to neither, not at the address of one of the space's pins or of a Favorite the space
   can show. Which Favorites a space shows is the favorites setting's, which the library's state doesn't hold, so those
   of either scope it can have (everyone's, its profile's) count.
2. `after_leave`: once an item leaves the page area (`closeTab`, and `unloadTab`, a hosted app quit), the next is still
   its space's item used last but it, a pin's or Favorite's too (going back to the pinned tab he came from is what
   "the previously visited tab" means), **unless no other row is left in the space's tab list: then none, the space's
   empty page.** A split's pane still goes to its split's next pane first (`split_next`), as before.
3. The state's `picks.afterClose` says the same (the page draws a close's next row ahead from it): no entry where the
   next is the empty page, so the page draws none.

The library's vectors (tests/fixtures/library/cases) are edited by hand for a rule changed on purpose (their README):
30 steps (12 `closeTab`, 10 `unloadTab`, 8 `closeSplitPane`) now name no next where the space had no other tab row;
nothing else in them changed. `recorded-favorites.json` has his case exactly: Calendar closed with only Favorites left
used to bring up the Music Favorite.

**Not changed:** a split's partner when one is added with no `nextTo` (`split_partner`, `picks.splitWith`) can still
be a pin's or Favorite's item, and a switch to a space (`space_front`) still shows its item used last, whatever it is.
