# The command bar's ⏎ with modifiers opens a row as Arc's does: ⌥ in a split, ⌘ behind, ⌥⌘ in the preview card (`feat/command-bar-modifiers`, 2026-12-05)

Step 8 of docs/ARC-COMMAND-BAR.md. Arc 1.174.3's command bar was driven on screen (a test space of Tirth's Arc, emptied
again after) and each combination pressed on an address, a search and an open tab's row:

| Keys | Arc 1.174.3 (⌘T's bar) | Margin |
|---|---|---|
| ⏎, ⇧⏎ | a new tab, in front (⇧ changes nothing) | as before |
| ⌥⏎, ⌥⇧⏎ | a split with the tab in front, the new pane on the right, focused; in a split a pane more; an open tab's row moves that tab into the split | the same: `newTab`/`search` with `split` (the core makes the item and the split as one change), an item's row `addToSplit` |
| ⌘⏎ | a new tab behind, at the top of the tabs, the bar staying open with what's typed (again: another; an open tab's row: its page again, behind) | the same: `newTab`/`search` with `background` (a kept item, not shown, never picked) |
| ⌥⌘⏎ | Little Arc at the page | the preview card at it (Quick Tab's way, `peek.go`) |
| ⇧⌘⏎ | nothing | nothing |
| ⌃⏎ | the text field's context menu (AppKit's, not Arc's) | nothing |

⌘L's bar (Arc's replaces the current tab): ⇧⏎ and ⌥⏎ both open a new tab in front instead of replacing the page, and
⌘⏎ opens behind as ⌘T's does. Margin's ⌘L bar opens a new tab with ⏎ alone (it has never replaced the page), so its
⇧⏎ and ⌥⏎ follow ⌘T's (⌥⏎ a split): **open for Tirth** whether ⌘L's ⏎ should replace the page as Arc's does; if so,
⇧⏎ and ⌥⏎ become "a new tab" there.

- **One copy of the rule:** `extension/shared/palette-ways.ts` (the keys → a way; Ctrl is ⌘ on Windows); each way's
  request `app/shared/ui/actions.ts` `paletteWayRequest`; the core's `newTab` takes `background` and `split`
  (library/actions.rs), its `search` passes them on (session/ui.rs). A click on a row with the keys held does the same.
- **Behind** is Margin's kept item (its sidebar row, not open, loaded when picked: Margin.app shows one page at a time
  and keeps the rest closed-and-kept), never marked used: it isn't a space's front, a close's next or a split's partner.
- **A split** needs a page in front (not Margin's start page or Settings): with none, ⌥⏎ opens as ⏎. One that wouldn't
  fit is refused with Add to Split View's toast, the bar kept open. The tab in front's own row: as ⏎.
- **Rows of no page** (an installed app, a command, Margin's own pages): as ⏎ alone, whatever the keys (but the keys that
  open nothing).
- **Escape in a site search** now leaves it with the field emptied, the bar open (Arc's, seen the same day); Backspace in
  the empty field still leaves it with what was typed back.
- **Checked on the real screen** in Margin.app (this branch installed): ⌥⏎ a split at once, ⌘⏎ a kept row with the bar
  open, ⇧⌘⏎ nothing, ⌥⌘⏎ the preview card, ⌥⏎ on a kept tab's row the tab moved into the split.
