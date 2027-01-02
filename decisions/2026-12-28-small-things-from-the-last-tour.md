# A ring on the close button, the engine's own menu, the command bar over a preview (`feat/arcadia-details`, 2026-12-28)

Seen while going through the app on the real screen.

- **A blue ring round the window's close button after ⌘T and Escape,** staying there. As a window first has the keys, AppKit goes to its next view and WebKit then focuses the page's first button, unseen. The command bar gave the focus back to it, by then with the keyboard's ring. The panel's first responder is now said as it's made (`MarginWindowController`), and the command bar and a menu give the focus back only to what the keyboard had reached, or to a field (`ui/focus-back.ts`). A question gives it back to the button pressed for it, as before.
- **"Reload" at a right-click where Margin has no menu** (New Tab, the sidebar's empty part): WebKit's own, and it made Margin's page anew. In Margin's windows the page now refuses it (`ui/own-menus.ts`), but for a field's (Cut, Copy, Paste) and selected words'; the web view leaves out what still comes (`OverlayWebView.keepsMenu`). On Windows none came up already.
- **The command bar half behind a preview card** in Ubuntu, KDE Plasma, Macintosh and Carbon, whose bars reach over its header or edge: its layer (`.palette-layer`, 5) lay under the card's (50) in every theme. It's 55 now, under a toast's 60.
- **No icon for Phone, Notes, Books or Margin's own Settings in Macintosh:** its one-bit pictures were cut at half brightness, where a white sign on a yellow or a green tile is all white. They're cut at 0.82 now (`--bit-pic`), tried on 27 apps' icons: of some with a gray sign on black (Warp, Calculator) only the tile is left.
- **Material: the mark of a space without an icon** had its pill's own green while the space was in front. It's in the pill's ink then.
- **A small window dragged a second time** jumped back to where it had first come up, and went on from there: the bar kept the place it was
  laid out at and took each drag's start from it. It keeps where its window is now, so its menu opened after a drag, and its Desktop
  shown again, have it in the right place at once too. Without the calls that place it (public functions only) it's laid out again as the window moves;
  it stayed behind before.
- **A press on a small window's bar with another app's window over it** brought up the bar alone, its page still behind. The whole window comes in
  front with the keys now, as from any title bar; not for its own three buttons, nor with ⌘ held.
- **⌘O in a small window** put its page into Margin and left the person on their own Desktop (the bar's button went there): ⌘ was still down as
  Margin came in front, which was taken for macOS's ⌘`, and that never changes Desktops. Only on Margin's own Desktop it's taken for one now,
  and not as that Desktop arrives with ⌘ still held (the next switch to another app was undone once then).
  The key is Margin's until ⌘ is let go: held a little long it repeats, and Safari put up its Open panel for each repeat.
- **⌘Z after Clear did nothing** until a field of Margin's had been used once: with nothing shown and Margin in front, AppKit gave the keys to an
  empty window that's there for ⌘` only. The sidebar's panel has them then, so Tab gets to the toast's Undo too; the page shown next takes them.
- **The quit question, picture in picture and Ask were in Margin's own look in every theme.** Each theme's was drawn and told, but the page hands the
  app its messages as text, unread, but for the ones on a list, and these weren't on it: the theme's look, and the page's word that its first
  drawing was whole (so each start waited for a second one). A test reads both sides' lists now. What only showed then: a theme's font came from the file with nothing
  but accented letters in 14 themes, so the words were Helvetica's (the theme's own list of its fonts says which file now); raised edges on
  flat and on round themes (only square corners with two different colours have them); the light half read as dark with the Mac dark; "Opened by you" and Omarchy's
  title cut at their ends.

A second reading of these fixes found what they left or brought:

- **The look's light or dark** was only known for a space with colours or a picture: a space (or a theme) set to Light or Dark alone had the quit question,
  Ask and picture in picture as the Mac is. Picture in picture's buttons were dark in a light space on a dark Mac, and in Helvetica (its page read the
  theme's list of fonts where it's still text). It kept the look of the window that spoke last, with two windows in spaces of different themes, and
  an open Ask kept its colours as the space's changed.
- **⌘O in a small window on another display,** Margin's Desktop in view on the first, was still taken for macOS's ⌘`: not when Margin itself asked to be in front.
  And a ⌘` right after coming back by the Dock icon did nothing for 1.5 s: that wait is only for a ⌘ held as Margin was called.
- **After ⌘` from a Margin window with nothing shown to one with a page,** the next switch to another app was undone 14 ms later: macOS gave the keys back to
  the invisible window ⌘` lands on, and Margin in front with it. It gives them up before the next window comes.
- **A small window's menu closed at once** when the press that opened it also brought the window in front: its window got the keys a moment later. The menu takes them back.
- **Macintosh on Phosphor or Portable** had sites' and apps' icons in full white: dimmed with the rest again.
- **Selected words in the theme store** had lost their right-click menu in WebKit, which tells nobody of a selection in a closed root.

**A row under what a theme draws over its list's ends:** BeOS's arrow bars and Mac OS 9's bar of the part you're in lay over a row the keyboard went to, half of it or
all; Mondrian's player lay over the foot of one. They say so now (`scroll-padding`), and every theme's rows are looked at there (tests/theme/every-theme.test.ts). Pressed with the mouse, a row half in sight stays
where it is: the list doesn't move under the pointer.

**Tried:** the menu emptied in the web view alone: macOS then put its AutoFill in it, over the command bar's list.

**Looked at, right as it is:** a new folder made right before a quit, a stop signal and a hard kill was there after each start; the window's three buttons; Margin put away and back; Cloth, Burn and Ripple, 60 frames a second each.

Tests: tests/theme/every-theme.test.ts (the bar over a card, in all 25), tests/theme/focus-back.test.ts, tests/theme/engine-menu.test.ts, app/platforms/macos/shell/tests/tests.swift.
