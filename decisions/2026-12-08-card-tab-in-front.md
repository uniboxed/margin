# An item's card makes its tab the one in front, and closing that tab moves its window on (`fix/card-tab-in-front`, 2026-12-08)

Tirth, 2026-12-08: Music was opened from the Dock, outside Margin. Picking Music's tab in Margin showed the card ("open
outside Margin", with Open in Margin), but the Music tab wasn't highlighted in the sidebar.

**What happened (the real Mac, 00:08:32).** Margin parked the app shown before and asked to open Music. The open
failed with `outside` ("open outside Margin: asked first, nothing taken"), and the card was drawn for the item. The
failed open was no longer asked for (`requested` cleared), and nothing was shown in the window (`settle_hosting`
cleared `shown`). The sidebar's tab in front (session/ui.rs `live_plan`) was the one asked for, else the one shown,
so it had none. The minimized card (an app with only minimized windows) had the same gap.

**Decision.** The item a window's card is for (`outside.rs` `card_item`, for the outside card and the minimized one)
is that window's tab in front. A newer pick still comes first. The card comes before an older item shown there,
because a card is what its window draws: that item stays parked under it.

The card now goes whenever the window shows anything. An app's show already took it off (`host`). Margin's own page
(Settings) shown in `show_in` and a split shown (`layouts.rs`) now take it off as well, so an old card never keeps its
tab in front.

Since the card's tab is now the one in front, closing it has to act like closing a shown tab. What comes next (the
close's `next`) is shown in that window. With nothing next, the card goes. Closing never reaches the person's own app
outside Margin: the engine closes only an app it hosts.

**Checks.** `an_items_card_makes_it_the_tab_in_front_and_its_close_shows_what_comes_next` and
`an_items_card_goes_when_its_tab_is_closed_with_nothing_next` (session/start_tests.rs). Both failed on the code
before this change. The second also checks that showing Margin's own page takes a card off.
