# The next/previous-tab keys go through everything in the sidebar, in line (`fix/tab-keys-in-line`, 2026-12-29)

They went only through rows with a page already: a pin that wasn't open was skipped, a closed folder's too, and favorites
weren't in it at all. Now they go through all the sidebar shows for the space.

- **One line, top to bottom**: the favorites as their grid reads, the pins as drawn with a folder's own where the folder
  stands (one in it the same), then the tabs. It wraps at both ends, and up is the same way back. One rule,
  `extension/shared/view.ts` `tabLine`, says each row's key, how it opens and whether its page is open; `stopAt` and
  `stepLine` say where a press goes. `cycleTab` and `pickNavTab` are gone.
  In a theme that draws the favorites away from the column (a dock or a taskbar: NeXTSTEP, One UI, Plasma, Ubuntu,
  Fluent) they are first all the same: the order is one, whatever the theme.
- **A closed folder's tabs are stops too.** The one stood on shows under its folder, as the tab in use already does; the
  folder stays closed. Skipped, a person going down the list would pass over rows they know are there.
- **The pinned area folded away** (its header clicked) is the one part gone past: nothing of it is drawn, so a stop there
  would light nothing.
- **A page is one stop**, where its row is: a favorite's or a pin's own, else the list's. A split is one row, landing on
  its pane used last. Where one of its panes is also a pin's or favorite's page, that pin is a stop of its own, and the
  press from either never lands on the other's same page (2026-12-20). The keys know which of the two they landed on, so
  up is the way back there too.
- **What isn't open is opened as its click opens it** (`favorite.open`, `pin.open`, `tab.activate`), at once on a single
  press. In a run (a held key, or a press within 300 ms of another) it's only gone past, highlighted with nothing asked
  for, and opened once the run rests on it for 250 ms. So a key held over ten closed pins doesn't start ten apps. The
  first press of a hold is a press like any other: the row it lands on opens.
- **margin-core's own hold** for an app that isn't running (`cycle_hold`, 0.35 s) is counted from the key now, not from
  when the page asks: one wait, not one after the other. The page asks for nothing the keys only go past, so the core
  can't tell from what is asked next that the first press's app was gone past: pressed again, it's held on until the row
  rested on is asked for, or 1 s after the last press with none asked for (`passed_over`). A pin or favorite never opened
  has no item to name yet, and counts as the newest asked for all the same (`asks`).
- **Anything else in between ends the run**: a click, another key of Margin's, a space switch, the page in front closed or
  changed by something else. What was waiting is dropped and the highlight is where the page in front is.
- **The highlight is at once for every kind of row**: a favorite with no page yet, a split's row, a pin under its closed
  folder. A favorite's page open in another space is highlighted where it's shown, without that space's list flashing by.
- **It can be seen on every kind of row, in light and dark.** A favorite's tile has a fill of its own, and in dark the lit
  one was hardly different from it in Arcadia and shadcn, the same with Linear's and Adwaita's tiles (seven favorites or
  more), and not different at all in 8-Bit while its page wasn't open. The highlight goes over the tile's fill now, not
  in its place. `tests/theme/tab-keys.test.ts` measures it in every theme (2% of the row at 1.2 to 1 or more).
- **The menu's Next Tab and Previous Tab** are the keys: the core is told they are a cycle's too, and one held repeats.
