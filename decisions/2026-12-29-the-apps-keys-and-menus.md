# The app's keys and menus do what they show, over a page too (`fix/ux-shell`, 2026-12-29)

Found by using Margin as a person does, over a page and over an app, and by reading what each key and menu item does there.

- **⌥S is held over a page and an app too** (changes `DECISIONS.md`'s "the sidebar stays docked while hosting", which no longer
  holds: it hides over any page). With the sidebar hidden and a page in front, its key did nothing at all.
- **⇧⌘W closes Margin's window when it's the only one** (changes `2026-12-25-several-margin-windows.md`, "With one window ⇧⌘W stays
  the app's"). The key was held and dropped, so it was neither's, and File shows it beside Close Window. Letting it through would
  close the browser's window under the page, with its tabs. ⌥⌘W still does nothing, for the same reason: no menu shows it, and what
  it closes in a browser is every window.
- **⌘W, ⌘M, ⌘H, ⌃⌘F, ⌘Q and ⌘O are guarded by their letter**, wherever the keyboard in use has it, read again as it changes. They are
  macOS's own, which go by the letter; held by the place on a US keyboard, a French ⌘Z closed the tab. Margin's own keys stay as they
  were recorded, by place.
- **⌘W, ⌘M and ⌘H are Safari's own** in the Safari Margin brings up for the person (its Extensions), while nothing of it is shown.
- **A menu item shows its key only while the key is Margin's.** Over an app that leaves out ⌘L, ⌘D, ⇧⌘T; over a page and an app ⌘,.
  Who gets which key is as it was. Back, Forward and Reload show ⌘[ ⌘] ⌘R, every browser's own, over a page as in Margin.
- **The menus work with no window**: New Tab, New Quick Tab, Reopen Closed Tab, a space, Set Up and Keyboard Shortcuts open one and
  do it there. Quick Tab is in File, a split's panes are in View. Close Tab is gray with nothing to close.
- **Edit's items go to who has the keys**: a field of Margin's, another window of its own, else the page or app shown, which is sent
  the item's key as the keyboard would (`CGEvent.postToPid`, as the key relay does). They had no target, and on the Desktop AppKit
  finds none.
- **An HTML file from the Finder opens in the browser chosen in Margin**, Safari if it's gone (changes 2026-11-30's "to Safari", from
  before another one could be chosen).
- **Margin asked for while it's quitting starts again once it's gone**, with the link clicked meanwhile.
