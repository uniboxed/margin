# Private windows of Margin's own, tried in Safari and Chrome (`feat/arcadia-library`, 2026-12-30)

`2026-12-30-private-margin-windows.md` was built with stand-in browsers. Tried since on the real screen, in Safari 27.3 and Chrome for
Testing, with a copy of Margin that has its own data.

**As decided there:** both give a private window with only a title bar, and it sits under Margin's toolbar like any page. A page shows in
0.2 to 0.5 s. Links, titles, a second tab, ⌘L, ⌘W, ⌘N from a private window, ⌘` and ⇧⌘W work, and nothing private is left in Margin's
files. In Chrome also Back and Forward, a link and a script that open a new tab or window, Margin let in while Chrome runs, and Chrome's
whole window with its line where Margin isn't let in.

**What was wrong, and is changed:**

- **Back and Forward in Safari.** A page Safari brings back still says how it was reached the first time, says its beginning 1 ms off, and is
  announced before it can be asked. A page older than the one left, or at a place known already, now counts as gone back or forward to,
  and each page is looked at once more 300 ms after its last change. In the toolbar a half that isn't known counts as "can".
- **A link that opens a new tab in Safari** landed in the normal window: Safari never says which page a new tab came from
  (`saysOpener`, `extension/shared/capabilities.ts`). In Margin's own private pages the page tells of such a link itself, and Margin opens
  the address in the same private window. A window a script opens can't be told of: the app takes it into the private window in use, as
  the browser's whole window, by Safari's count of private windows being more than Margin made. It's taken there only with a private
  page of that browser in view.
- **Closing a second private window** brought the normal one forward. With ⌘ still held, AppKit gives the keys to one of the windows
  that stand for ⌘` as a window closes, which read as ⌘`. Not taken for it in the 0.3 s after a window closes.

**Left as it is:** Safari's rows show the theme's letter in place of a site's icon, and Safari asks before an `http:` page in private.

Installed since, and tried in Safari: Back and Forward, and a link that opens a new tab, are right there too.

**Not tried:** Edge, Brave and Firefox; "Leave page?" as a window closes.
- **A window there before its browser's copy is linked** isn't taken for the person's own (2026-12-31). On a slow Mac Safari's own
  first window stood for five seconds until the copy answered; it had a row and was shown over Set Up for a second, then closed as
  every start window is. It waits for the copy now, 15 seconds at most.
