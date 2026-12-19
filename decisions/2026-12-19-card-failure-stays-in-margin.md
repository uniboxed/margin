# A preview card that can't be shown opens its page as a tab of its space, and a failed open brings Margin's Space back (`feat/arcadia-library`, 2026-12-19)

Follows `decisions/2026-12-19-card-window-route27.md`.

## Seen

Tirth: "i clicked on a link and it opened preview but it couldn't open so it opened safari outside", and "are we
opening every link in a preview"? The log, 2026-12-18 23:43:32 to 23:43:54: three plain clicks on Google results in
the pinned tab "jkkj - Google Search" (`t-erbx0zbsco`, `pinnedBy`).
- Each was answered "shown", and the card failed (the window fault of `2026-12-19-card-window-route27.md`).
- The screen was left on Safari's full-screen Space.
- Each link was dropped. Margin had taken the click from the page, so the page didn't open it either. A toast said
  "Not enough room for that card", which wasn't the reason.

## Which links open a card (unchanged)

The same as Arc. Arc's help: a link from a pinned tab or Favorite to a new site opens in Peek instead of a new tab,
and Peek can be turned off ([Peek: Preview Sites From Pinned
Tabs](https://resources.arc.net/hc/en-us/articles/19335302900887-Peek-Preview-Sites-From-Pinned-Tabs)). In Margin
(`extension/content/peek.ts`, `extension/shared/peek.ts` `shouldAutoPeek`), a card opens for:
- a plain click from a pinned tab or Favorite, on a link to another site (not the same site, not a sign-in flow), the
  setting `autoPeekPins` on;
- a Shift-click on any link of a page Margin shows.

Every other click is the page's own: checked on the real Mac 2026-12-19 00:53, a plain click in an unpinned tab
opened the page in that tab, inside Margin.

## Decided

- **A card the engine couldn't show opens its page as a new tab of its space** (`open_card_as_tab`, card.rs), as a
  click does with no preview:
  - its opener's space, else the window's;
  - nested under its opener where tabs nest;
  - shown in that Margin window as a pick is, in Safari's main window.

  No toast then. One that can't be made (not a web address, the library refused it) is said, with the toast
  "Couldn't open that preview".
- **A failed open or show brings Margin back** (`awayFromMargin`, `backToMargin`, HostEngine). If, before its window
  is closed, the screen was on the failed app's own full-screen Space or a Desktop, or the failed app was in front
  over Margin's Space:
  - Margin's Space is shown again (as `placeProcess` does after a move from another Margin window);
  - its window is brought in front;
  - it's said.

  It's read before the close because the app's own Space goes with its window. Never done for another app's Space
  the person went to meanwhile (the "moved after focus" check stays).

## Checks

- **Rust (`card_tests.rs`):** the engine fails the card's layout. Its page becomes a new item of the card's space and
  is shown in Safari's main window. No card is left, and no toast.
- **Swift (`session1405Tests`):** a card whose window never leaves its own full-screen Space fails. Margin's Space is
  current again, Margin's window is asked in front, and main is still a member.
- **The real Mac, 00:53:** a Shift-click card shown (2170 ms) and closed. A plain click in an unpinned tab opened in
  that tab, inside Margin, with no card and nothing outside it.

## Left open

- **A hosted tab's own navigation isn't recorded.** After the 00:53 plain click, the tab showed Walmart's page, but
  Margin's address field and the library still had the Google search 30 s later. Not looked into here.
