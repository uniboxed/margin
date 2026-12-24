# Links from other apps with Margin on a Desktop of its own (`feat/arcadia-library`, 2026-12-23)

Follows `2026-12-23-own-desktop.md`; the rules themselves (`docs/LINK-ROUTING.md`) are as they were. A link opens where the
person is: the card or a new item in Margin when Margin's Desktop is shown, a small window of its own elsewhere.

**What macOS does with a link** (27.3, read with a test app): the app that takes it is made the active one first, and is
handed the link 30 to 53 ms later. The Desktop shown doesn't change, and a hidden app is unhidden. So Margin, made active from
elsewhere, waits 0.1 s before it goes to its Desktop, and stays where the person is if a link came (`unlessLink`,
`linkCame`). Margin hidden, with no window, or on its way there: its own window with a new item.

**The small window is on the person's Desktop**, while Safari as a whole is kept on Margin's. So Safari is let off that while a
small window comes or is open, and kept there again after (`HostSafari.roam`). Its bar goes with it; Margin's panel and strips
don't (`floats`). Margin hidden or its last window closed meanwhile: the small window stays. An app hides as a whole, so Safari is
hidden only once the last of them is closed, and Margin's Desktop stays until Margin opens again or quits.

**As it closes** the app the link came from is in front again, as what lies behind any window that closes. Left to macOS its
browser stayed the active app with no window there.

**A Safari that Margin started** puts back the windows of its last run, each on the Desktop it was on. They're closed, as
decided on 2026-11-15.

Tried on the real Mac: by a link while Margin is shown, hidden, without a window and not running; two links in a row; ⌘O, ⌘W and
the bar's own buttons; and from Margin's Desktop to the person's and back by swipes, the Dock and ⌘Tab, with and without a
small window.
