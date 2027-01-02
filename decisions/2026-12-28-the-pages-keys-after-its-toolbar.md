# A page has its keys again once its browser's toolbar has gone (`feat/brave-duckduckgo`, 2026-12-28)

Found on the real screen in Brave; Chrome's way is the same.

- **What was wrong.** An extension's panel closed, the page looked right, and the next key went into the address bar of an ordinary Brave window
  behind it (the one its first press of a run leaves there). macOS gives the keys to that window as the toolbar's own closes, some 10 ms after the page's
  new window had them. Margin did look 30 ms later whether the app's keys were with a window in view, but that one lay between the page and Margin's base, and
  counted as in view.
- **Now** (`keysBack`): for half a second after the toolbar has gone, the keys are the page's again if a window behind it has them. One of the
  browser's own in front of the page keeps them, and so do a field of Margin's, another pane and another app.
- **A page's new tab that comes in its place** (`comesOver`) no longer leaves its mark behind when its open ends some other way (there already, failed, never
  begun): with it left on, that browser's own windows over a page weren't let in front any more.

Seen on the real screen the same night, a test build with an empty Brave and once with Chrome for Testing: the page hears the next key after each panel
closed with Escape or a click, Shields' too, with Margin's toolbar above the page or not, right after a tab was renamed or not.
