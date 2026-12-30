# Another window is another Desktop: ⌘N and ⇧⌘N open Margin over the whole display on one of its own (`feat/arcadia-library`, 2026-12-30)

Tirth, of the small window ⌘N opened: "when i said a new window on cmd+n and cmd+shift+n, i meant a new desktop window like we
have for fullscreen margin right now, not just create a small floating window on top of current desktop window and overlay
fullscreen it".

Supersedes `2026-12-30-new-window-seen.md`, and in `2026-12-30-private-margin-windows.md` how that window opens ("small over the
one in use"). Changes `2026-12-25-several-margin-windows.md`: two windows lie on one Desktop only where macOS gives no other.

- **What opens.** A window over the whole display, on a new Desktop right after the one in use, shown at once, with its command bar
  open. ⇧⌘N the same, private. The first window's Desktop was made that way already (`2026-12-23-own-desktop.md`); it's now one of
  several, each with a number of Margin's.
- **Every window stays live.** The one gone away from keeps its app or page in view on its own Desktop, so a swipe back shows it all
  the way, never an empty page or a card. Before, one window at a time had something in it.
- **How.** The engine keeps what each Desktop shows apart (`HostEngine` `Stage`) and is turned to the one in use; the core has which
  window shows what on which (`session/desks.rs`). Going from one to the other opens, hides and places nothing.
- **An app or a page is in one window.** An app has one window, and a page is one tab. Asked for in another Margin window it goes there,
  and the one that had it has its card, until it's in front again and takes it back. As before.
- **One browser in two windows.** macOS moves all of a process's windows to another Desktop or none of them; one alone is refused
  for another app's, and Margin leaves it at that. So a browser with pages on two Desktops is kept to neither, and its new windows
  are asked for only while the right Desktop is shown. A Safari profile's pages were tabs of one window: a second Margin window
  has one of its own for them. A page goes from one to the other with its tab, without loading again.
- **Closing one** takes its Desktop away, and the one used last before it is shown. With one deleted in Mission Control its window
  goes to the one in use, under it, with its card.
- **No room for another** (macOS has at most 16), or none made in time: the window opens on the Desktop in use, over the one there, and
  a line in it says why when there's no room.
- **Desktops and not macOS's own full screen**, for a new window as for the first: other apps' windows can't be put in a full screen.

Turned down: one Desktop for all with the page area empty or a picture in the windows not in use (the page is what one swipes to see),
and a browser process of its own for each window (the person's logins are in the one).

Not perfect, and left so: with Stage Manager on, two displays and a split in both windows, one of the splits can go to the strip; with
Safari's pages seen on two displays, the first page of another window can move the seen one for half a second.
