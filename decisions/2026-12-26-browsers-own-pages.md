# The browser's own pages open over the page (`feat/firefox`, 2026-12-26)

⌘, (settings), ⌘U (a page's source) or the extensions' page, pressed in a Chrome, Edge or Firefox page of Margin's, are tabs of the browser's. A popup takes no tabs, so they opened in an ordinary window
outside Margin, on whichever Desktop the browser had one last. In Firefox with "Open previous windows and tabs" that window brought the person's saved tabs along.

**Now they come in a window over the item's page** (`ownPage`, hosted.ts), and stay there until closed, or until a page of the browser's has the keys again. The copy sees such a tab made just after an item's page had the keys, and makes a window
of its own round it. The ordinary window it came in is closed if it was made for that tab alone; one of the person's is left as it was, and macOS brought back to Margin's Desktop.

- Only the browser's own addresses (`about:`, `chrome:`, `edge:`, `view-source:`), never a new tab's, a start page or an error page, and only within 1.5 s of the item's page having the keys. A tab the person opens
  in a window of their own is never touched.
- Safari isn't asked: its settings are a window of its own already (`ownPagesOver`).

## Left

- In Firefox with "Open previous windows and tabs" the first such page of a run shows Desktop 1 for 0.1 to 0.6 s: Firefox puts the person's window back on the Desktop it was on, and macOS goes along.
- The same setting and ⌘U as the first thing in a run: one more New Tab page in the person's window. Firefox does that by itself too.
