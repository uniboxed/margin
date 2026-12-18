# Gather leftovers' placeholder tiles into one Space; ⌘Q was already Margin's (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-18-placeholder-tiles.md`. Its "What's left" named two ways to fewer leftovers: route ⌘Q and
⌘W of a hosted app through Margin, and gather every placeholder into one Space with a helper. This records what came
of each.

## ⌘Q never reached a hosted app

⌘Q (and ⌥⌘Q) in a hosted app has been Margin's since 2026-11-17: the quit guard (`ShortcutSet.guardsQuit`, a hot key
held while Margin or an app it hosts is in front with Margin's window on the current Space) opens Margin's quit prompt,
and Margin's quit gives every app back from the group with no placeholder (ShellQuit.swift). On the real Mac a ⌘Q
posted with Calendar hosted and in front opened that prompt; Calendar never saw the key.

So the earlier note was wrong: ⌘Q isn't how placeholders come. They come from an app's own quit that Margin can't see
before it happens: the app menu's Quit clicked, the Dock's Quit, an AppleScript quit, a crash, or its window closed.

An event tap on key presses was built to take ⌘Q for a hosted app before the guard, then dropped. The guard takes the
key first (the tap never saw it on the real Mac), so the tap would only matter with a hosted app in front and Margin's
Space not current, which is rare. It would also watch every key press system-wide, which Margin has avoided until now
(PaneClickTap.swift: "no keyboard tap"). ⌘W isn't routed: in most apps it closes a tab or a document inside the app,
not the window Margin hosts.

## Restarting the Dock removes nothing

`killall Dock` with eight leftovers listed: all eight still listed after the Dock came back.

## Gathering works

A process can move a placeholder tile out of an ownerless leftover into a full-screen Space it owns
(`SLSSpaceTileMoveToSpaceAtIndex`, the Space's limit raised first). Moving into an ownerless Space is still refused.
The emptied leftover holds no tile then, and the sweep removes it like any empty one. The mover's own tile goes when it
exits, which leaves its Space holding only the placeholders.

| Step (real Mac, 27.3 26C62) | Result |
| --- | --- |
| Lab: two one-placeholder leftovers gathered into the lab's own Space, then the lab exits | Both emptied; the lab's Space left holding the two placeholders and nothing else |
| The sweep helper on the two emptied ones | Both removed |
| Margin's launch with seven leftovers holding 14 placeholders | All 14 gathered into one Space in 1.2 s; the seven removed; 6.5 s in all |
| Calendar quit from outside with four guests, then Margin quit and relaunched | macOS showed the Desktop after the quit (never the leftover). At launch Margin's old Space and the earlier gathered one were merged: 15 placeholders, one Space |

## Decision

- **The sweep helper gathers before it sweeps** (SpaceSweep.swift `gather`). When it's handed leftovers that still hold
  placeholder tiles, two or more on one display, it makes a companion (its own full-screen Space, never made current).
  It moves every placeholder into that Space (`GroupCalls.gather`, `tileLimit` 16 a run) and takes over the emptied
  leftovers like the empty ones. The companion stays open until the helper exits. Its watchdog went from 15 s to 25 s,
  and Margin's wait for it from 20 s to 30 s.
- **Margin hands them over** (HostEngine `destroyDeadSpaces`, at each launch). When two or more leftovers hold
  placeholders, they go to the helper along with the empty ones. A single one is left as it is. The log names how many
  are left afterwards.
- Every check of the sweep stays the same: a leftover is touched only while it's listed, full screen, owned by nobody,
  not the one shown on its display, and holding no window of a running app.

The result: after any session, at most one leftover full-screen Space is listed in Mission Control, holding every
placeholder until the person logs out. Before, there was one per session in which an app quit by itself.

## What's left

- That one Space can't be removed either. No call takes a placeholder away (the earlier record's table), and a Space
  holding one outlives its owner.
- Between Margin's quit and its next launch there can be two (its own Space and the earlier gathered one). The next
  launch merges them. In the test above Margin was started again in the background 5 s after its quit (seen once).
