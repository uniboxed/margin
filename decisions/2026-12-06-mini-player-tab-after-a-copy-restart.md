# The mini player's buttons reach the item's own tab after its copy starts again (`feat/picture-in-picture`, 2026-12-06)

Safari gives every tab a new id when a copy's extension background starts again (coming back to Margin did it,
2026-12-05 20:14:02, decisions/2026-12-05-picture-in-picture-frames-while-away.md). The mini player's play or pause,
previous, next and mute (`hostMedia`) named the tab the item's last `media` push gave. Until the page pushed again,
that id was from before the restart and could be another tab's now. The copy took it if no item had tagged it, so a
button could play or pause the wrong page.

- **One lookup for an item's tab** (`background/hosted.ts` `itemTab`), used by `hostMedia` and `hostPip`: the item's
  tag; else the named tab only when it shows the item's address; else the one untagged tab at that address (the audible
  one when several are). More than one: none, never a guess. The tab found becomes the item's tag.
- **margin-core** (`session/requests.rs` `mediaControl`): the request carries the item's address beside the tab it
  knows, and the tab the copy answers with becomes the item's known tab.
- **Answers:** `hostMedia` now says the tab it acted on (`tabId`), as `hostPip` does.
- Not changed: a copy with no address sent (an older Margin.app) gets the old behaviour (the named tab when untagged).
