# The command bar runs only what's named, stays still under the hand, and what covers a message gives it back (`fix/ux-bar`, 2026-12-29)

## What Return does

- **A command is first only by its own name**: three fifths of its title ("setti", "settings") or of one of its names of
  several words ("quick t"), or a two-word title's first word that is one of its names ("pin", "reload", "close"). An
  everyday word a command is also known by ("memory", "search", "back", "smart") is searched: Return opens the results,
  the command is the row right below, over the engine's suggestions. Picked once for that word, it comes first, as
  anything learned. Before, "memory" and Return opened a page of Margin's. **A space's or folder's name alone is
  searched too**, "home" as "new york" or "machine learning" (with a folder of that name, Return pinned the page in
  front into it). Its command is right below, and first with its verb: "go to home", "new york space", "pin recipes".
  Rust and TypeScript hold the same rule (`own_name`, `ownName`), checked by `tests/fixtures/ranking.json`. The
  commands' other names all stay: they still find them.
- **Half an address is searched.** With `https://` before it, only a whole address opens; a space in its path is encoded.
  An ending of one letter ("U.S.") is words. What is a site's address and a file's name as well ("readme.md", "Mr.Bean")
  opens as before, with "Search for …" as the second row.

## Nothing moves under the hand

- **The rows down to the chosen one stay** as the engine's answers come late, chosen by key or by pointer: new ones go
  below. One of the answers chosen stays too when the next answer lacks it. Typing lets them go.
- **The list keeps its height while typing goes on** and settles once, 0.4 s after the last letter with the answers in, or
  1 s without them.
- **The players keep their order** while the pointer or the keys are on them.

## Messages

- **A toast with a button isn't lost** when another comes over it: it's back once that one goes, for what was left of
  its time and at least 2 s. A newer Undo takes the older one's place for good. Three at most wait. No list of past
  messages: the undo itself is still ⌘Z.
- **A download done with the sidebar away** is told by a toast with Open. It doesn't name the file, which a theme never gets
  (2026-12-28-downloads-seen.md); its card's 8 s begin once the sidebar is there.
- **A notice stands over the open command bar**, and its button, or a toast's, leaves the bar as it was, what's typed
  and the keys still in its field: answering Margin costs no words. In a small window, where its corner is the bar's
  too, it's at the window's foot while the bar is open, clear of the field. Under a question of Margin's (a password, a
  theme to add) neither the bar nor Quick Tab opens: its field would take the keys unseen.
