# What's on a page stays in its place while an extension's panel is open (`feat/windowed-trial`, 2026-12-26)

An extension's panel, and in Safari a site's settings, open only from the browser's own toolbar, so that comes in for as long as the panel is open and the page starts lower: up to 55 points in
Chrome and Edge, 14 or 52 in Safari. Tirth: "research more about the extension panel and very deep on how to get rid of that while keeping the cpu/ram as low as possible and no screenshots
hacks". **The page is scrolled by just as much in the same frame**, and back afterwards: only its top edge goes under, as beneath a bar that comes in over it.

## Why not the box itself

macOS holds every window's top at the menu bar's line or lower, in the browser's own process: tried with each kind, style and level of window, by Accessibility, and by an extension's
`windows.create` and `windows.update`. A panel opens only in a window with the toolbar. So the page's box has to start lower on a full page. In a split's lower pane too, or the toolbar would
stand over the pane above.

## How

- Just before the toolbar comes, and before it goes, the page's own copy is told (`hostHold`, `background/hold.ts`). Its page listens for the change itself, 2.5 s at most, and scrolls by the
  difference. Two short calls for each panel, nothing in between, nothing on any other page.
- The page's largest scrolling part counts, whether that's the page or a part of it (a chat's list under its header).
- The change of a side panel after that (its frame at the foot, a window grown to the least it takes) isn't followed: the page's top doesn't move for it. In Safari the window goes up a little
  once its toolbar is in, and that is.

## The other small things, put right with it

- **Chrome's own menu is never seen** before a panel: the page's plain colour stays over it until it's gone. Some 0.2 s from the press to the panel. It was 0.4 to 1.2 s: reading all of a window
  just made has Chrome stand still for 0.44 s, waiting for the window server. Margin goes straight down to the toolbar now and reads nothing else.
- An extension pinned in the browser's own toolbar is pressed there, without the menu (0.13 s).
- Chrome shuts its menu by itself now and then, a few hundredths of a second after it opened, and takes no press for 0.1 s after: it's pressed again, twice at most.
- **Edge's frame** (4 points on three sides, and Chrome's 8 beside a side panel) is out of sight: the window is that much larger, and the page's round corners are filled with its own colour.
- The strip above the page beside a side panel, with Margin's toolbar off, is the page's own colour.
- An extension that opens a page of its own: that has its window after 0.2 s, no longer after 1.3 s.

## Tried

A Margin of its own with Chrome for Testing 159 and Edge 159, an empty profile each, macOS 27.3: panels, side panels, an extension with a page of its own and one that only does something; Margin's
toolbar on and off; one page, side by side, one above the other; a page at its start, its middle and its very end, with a header that stays, with a scrolling part of its own, and one that doesn't
scroll. Each time everything was back exactly where it was.
Safari 27.3 with a site's settings: one page and both kinds of split, Margin's toolbar on and off, filmed frame by frame: no line of text moves in any frame. An extension's own panel in Safari
goes the same way, not tried again by hand.

## Left

Short pages, the plain colour and small panes: [2026-12-26-panels-in-small-panes-and-short-pages.md](2026-12-26-panels-in-small-panes-and-short-pages.md), later the same day.

- A header that stays at the top gets taller for as long.
- Firefox isn't hosted at all yet.
