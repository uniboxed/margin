# ⇧⌘N opens a private window of Margin's own (`feat/arcadia-library`, 2026-12-30)

Tirth: "cmd+shift+n should open the private window in a new window right with our ui as opposed to keeping safari's ui when
margin has access to extension inside the private browsing". The Mac only. Changes `2026-12-29-private-windows.md`, whose
whole browser window stays for a browser that doesn't let Margin's extension into private windows.

- **A window of its own.** ⇧⌘N, File › New Private Window, the command bar and "Open in Private Window" open a Margin window that
  is private: small over the one in use, over the display at its first page, as ⌘N's (`2026-12-30-new-window-seen.md`). In the
  theme it was opened from, always in its dark look, with "Private" where the space's name is. Its tabs, command bar, toolbar and
  keys are Margin's. Another ⇧⌘N opens another one; ⌘N in one opens a normal window.
- **Its pages are the browser's own private pages.** The browser's copy of Margin's extension makes each in a private window with
  only a title bar (`windows.create`, `incognito: true`, type popup), and Margin places it under its toolbar as any page. Only the browser
  can forget what was done in a page, so nothing is loaded in a web view of Margin's.
- **Where the extension isn't let in** the browser's whole private window comes instead, as one row in that same private window, with a
  line that says how to let Margin in ("Open Chrome's Settings", "Not Now"). Settings › Browsers has the line too.
- **In memory only.** The window's state is a text of its own, never the library's with parts left out: no spaces, pins, history, Archive,
  Library, Ask, add-ons, Boosts, Easels, notes, splits, themes to pick or Brief. What it may ask for is one list
  (`margin-core session/private_window.rs` `MAY`), checked before anything else in the core and in the shell; what isn't on it is refused.
  Titles and addresses go in no file, log, window title, crash record or `hosted.json`. The types that hold them have no `Debug`.
- **The extension sees private pages only where Margin made them.** The rest of its background uses the browser through a gate
  (`extension/background/private-gate.ts`) in which a private tab or window doesn't exist: in no list, event or push. A private window
  the person opened in the browser stays unread, and a page moved into one is let go.
- **No suggestions**, nothing sent while typing, nothing learned. The command bar lists the window's own open pages and ten commands.
- **Links from other apps** and anything a normal window is needed for open in a normal one.
- **Closing** goes page by page, then the window; a page that asks first comes in front and the window stays. Quitting Margin closes them
  too. One left by a Margin that ended without its quit is closed at the next start only if the extension names it as one it made, or it's
  exactly where Margin asked for one: never a private window of the person's own. (Safari's extension forgets which it made
  when its background restarts, so one can stay open there.)
- **A browser that isn't running yet** is started and its copy of the extension waited for, 10 s at most, before the browser's own whole window
  comes instead.
- **What stays, as in the browser**: files downloaded and bookmarks added. No notice names a file while a private page is open, and Ask
  isn't given its name until Margin is started again.

Tested with stand-in browsers off screen. Not tried in a real one: whether each browser gives a private window with only a title bar,
Safari's above all; that window's place under Margin's toolbar; "Leave page?" as a window closes. Rows in Chrome, Edge and Brave mostly show the theme's
letter in place of a site's icon: the browser gives the icon's address, and Margin doesn't ask a site for it.
