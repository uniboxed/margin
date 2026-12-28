# The address edits the page in front: Return goes there in the same tab (`fix/command-bar`, 2026-12-28)

Closes what decisions/2026-12-05-command-bar-modifiers.md left open for Tirth. ⌘L opened the command bar with the page's address and
Return then opened another tab, the old page left behind; a click on the address opened the bar empty, with another tab chosen.
Arc's ⌘L replaces the page (measured 2026-12-05), as every browser's does, and Settings calls the key "Edit the address".

**What's built:**
- One way in for ⌘L, a click on the sidebar's address and a click on the page toolbar's (`ui/runtime.ts openAddress`): the bar
  with the page's whole address selected. A name and password in it are left out. In a split: the pane's own.
- Return on what's typed, a search, a suggestion, a page of the history, a website or an archived page goes there in the tab
  itself (the core's `navigateTab`: the item's address and title at once, then the browser told through `hostNavigate`, as a
  pinned tab's reset is). The tab's own Back brings the page back. The same address again loads it again.
- ⇧⏎, ⌥⏎ and ⌥⇧⏎ open a new tab in front, ⌘⏎ one behind, ⌥⌘⏎ the preview card (Arc's own table).
- Switch to Tab, pins, favorites, apps and commands do what they always do. A pinned tab or favorite may leave its page: Reset
  brings it back.
- Another tab, as before: over an app, over a page of Margin's own, over a preview card (its page has no tab yet).
- A preview card over an app or a page of Margin's: ⌘L and the key that copies the address take the card's page, as the sidebar
  shows it (they took "app://calculator", the app behind it; found on the real screen).

**Why a flag on the bar and not another bar:** rows, ranking and words are the same; only where a page's row opens differs
(`extension/shared/search.ts opens`).

The field keeps the keys while the bar is open, whatever of the bar is pressed: a click on its magnifier gave them to the page
under it, where single letters are commands. Escape closes the bar wherever the focus is.
