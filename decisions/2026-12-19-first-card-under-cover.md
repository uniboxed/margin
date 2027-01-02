# The first preview card of a session opens under the screen's cover, the page shown held by its own picture (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real screen, macOS 27.3).** The first preview card of a session took about 2 s and looked messy:
Safari's own new full-screen Space showed, then its window on the Desktop with the Dock and the menu bar, then the card.
Safari opens every new window in full screen, in a Space of its own, while its main window is full screen (a member of
Margin's Space); asked as a normal window, without focus, or minimized (`windows.create` `state: 'minimized'`, tried
on the real Mac: it answered `state: 'fullscreen'`), it does the same. The engine asks for the screen's cover over the
window's ask (ScreenCover.swift, over every Space), but the cover was refused: main shows through Margin's page area,
and a picture of Margin's own windows is see-through there (Margin may not read another app's windows: no Screen
Recording permission).

**Decided.**

- **The page's picture from its copy:** before that cover, the shell asks the shown Safari item's copy for a picture of
  its page (`hostPicture` with `whole: true`: `tabs.captureVisibleTab` at the size Safari draws it, JPEG at 80, not made
  smaller), `coverPageWait` (0.5 s) at most (HostEngine `prepareScreenCover`, Shell `takeCoverPage`). 37–80 ms on the
  real Mac. Used once, within 3 s, only for the Margin window it was taken for, and only if what it shows is unchanged.
- **Drawn as the screen has it:** the cover's picture is Margin's windows behind the hosted window (its opaque backdrop),
  then the page's picture at the window's frame (its web view at its own shape from the window's bottom), then Margin's
  windows in front (the window server's order, `ScreenCover.pictures(around:)`). Margin's live page is lent to the cover
  over it as before. Where the page's picture doesn't reach, the picture stays see-through and there's no cover, as
  before.

**Checked.** theme-cover-tests "screen cover: …" (the composite: the hole filled, Margin's backdrop under the page, a
shorter page drawn from the bottom, a picture outside the hole not covering it); host-tests "card from a member: its
main page's picture asked before the screen's cover…". On the real Mac: "its page's picture for the screen's cover taken
in 37 ms", the cover up "its hosted page's picture under it", the screen held on Margin with the card's loader until the
card showed (1.5 s), no Space, Desktop or Dock seen.

**Left open.** The card still takes ~1.5 s the first time (Safari's own Space comes and goes under the cover). A window
made ahead of time would hide that too, but Safari would put it in its own Space at the session's start.
