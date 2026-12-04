# A hosted app that stops responding never holds Margin: its window asked without waiting (`test/windows-unverified-several-windows`, 2026-12-04)

Found on the PC while checking docs/windows/UNVERIFIED.md's "Several Margin windows" ("a window that's truly hung").
The new test app `margin-test-app-hung.exe` stops answering its messages 2.5 s after its window shows. With it hosted
and Windows calling it not responding (`IsHungAppWindow`), showing another app blocked Margin's own thread, and the
log said `switch: 10274 ms`. Margin only went on when the run ended the hung app. The cause: `ShowWindow`,
`SetWindowPos` and `SetWindowPlacement` on another thread's window wait until that thread takes the change, and a
hung thread never does. While it waited, Margin's page, its keys and its other windows were all stuck.

The fix (hosting/win32.rs): before each of those calls on a hosted window, Margin asks Windows whether it calls the
window hung (`IsHungAppWindow`: no messages taken for 5 s). A window it doesn't is asked as before, waiting, so nothing
changes for the apps that answer, or that are only busy. One it does is asked without waiting: `ShowWindowAsync`,
`SWP_ASYNCWINDOWPOS`, and `SetWindowPlacement` split into those two. The change takes effect once the app runs again.
Until then the reconciler reads its window as it is and treats it as any window that refused (its retries, then window
mode). Each window's answer is kept for 250 ms (`Answers`), so the calls of one switch (show, place, z-order) ask it
once. The log says it once as the window stops answering and once as it answers again, not at every call (MacPro's
review). A browser's start window, hidden as it's found, is now always hidden with `ShowWindowAsync`, since nothing
reads it back.

A first version also counted a window as not answering when an empty message (`WM_NULL`) didn't come back within
200 ms. On GitHub's runner, Edge's new popup, busy as it started, missed that and was placed without waiting. It was
read back before it took the change, so the e2e's two Edge popup checks failed (`not responding`, then `answering
again` a second later). Only Windows' own word counts now. What's left: a window that stops answering within 5 s
of a call Margin makes to it holds Margin until it answers or Windows calls it hung, which a call already waiting
doesn't see.

Checked by the e2e: the hung app hosted (Windows calling it hung, read by the probe), another app shown over it and it
shown again, Margin's page answering throughout, its "not responding" said once.
