# What a person does to the sidebar can be undone, and Clear leaves pins and favorites open (`fix/sidebar-undo`, 2026-12-28)

## Undo

- **One undo for the library** (margin-core `library/actions/undo.rs`), in memory while Margin runs, the last 30 changes,
  shared by every window. Each keeps only what the action changed, record by record. Undoing puts back what it removed,
  removes what it made, and of a record it changed only the fields that are still as it left them. So a page's new title,
  or a tab opened since, stays. No copy of the whole library is ever put back.
- **Only what a person asked for** is kept. The session marks those requests (`undo` in the payload, session/ui.rs);
  what Margin closes by itself, the auto-archive's tabs, is never offered.
- **What it says**: the core writes the words ("Closed 15 Tabs", "Unpinned Tab", "Moved to Work"), and the window that did it
  shows them as a toast with an Undo button for 6 s, longer with the pointer on it.
- **When it says nothing**: one page closed (⇧⌘T brings it back anywhere, and a toast at every ⌘W would be noise), and
  rows dragged or renamed in place, whose result is in sight. ⌘Z undoes those too. One app closed does say so: ⇧⌘T can't
  bring an app back.
- **⌘Z** (Ctrl+Z on Windows) is the sidebar's only while Margin has the keys and no field of its does. A page or an app that has them
  keeps its own.
- **Closed pages come back as rows that aren't open**, in their places, and only the one that was in front is shown again.
  What was typed in a page is lost with it, as with ⇧⌘T.
- **For Margin's own code elsewhere**: a request with `undo: { words, group }` in its payload is kept whatever its action
  is, and requests with the same `group` are one change.

## Clear

- **Clear closes the rows the list shows and no others.** Pins' and favorites' pages stay open, and so does a tab at a
  pin's or favorite's address, which is drawn as that one. DECISIONS.md already said so ("the window's space's tabs that
  no pin shows"); the code had closed them too. The shared vectors held the old answer and were answered anew.
- **Each cleared page is asked to close as its own ✕ would** (`closeTab`, one each). The one request for them all named
  only ids that the library no longer had, so their pages stayed open out of sight and an app kept running with no row.
- What's shown next is what any close shows: the page used last of those that stay.

## Dropping pins and favorites

- **Nothing dropped in the list is lost, one row or several.** A pin or favorite that isn't open, dropped on the tabs, is a tab that isn't open, with
  its name. Unpin and Remove from Favorites in their menus still take it away, with Undo.
- **Such a drop undone after its tab was opened** keeps the tab, as the pin's or favorite's open page: taken away, its page
  would be on screen with no row.
- **A favorite dropped on the pins** is a pin there. **A pin or folder dropped on a space's icon**, or "Move to …" in its menu,
  goes to the end of that space's pins with its open pages. A page pinned there already stays out: a pin isn't moved and
  says why, a folder leaves that one behind.
