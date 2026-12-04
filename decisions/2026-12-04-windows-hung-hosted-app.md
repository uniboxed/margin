# A hosted app that stops responding never holds Margin: its window asked without waiting (`test/windows-unverified-several-windows`, 2026-12-04)

Found on the PC while checking docs/windows/UNVERIFIED.md's "Several Margin windows" ("a window that's truly hung").
The new test app `margin-test-app-hung.exe` stops answering its messages 2.5 s after its window shows. With it hosted
and Windows calling it not responding (`IsHungAppWindow`), showing another app blocked Margin's own thread, and the
log said `switch: 10274 ms`. Margin only went on when the run ended the hung app. The cause: `ShowWindow`,
`SetWindowPos` and `SetWindowPlacement` on another thread's window wait until that thread takes the change, and a
hung thread never does. While it waited, Margin's page, its keys and its other windows were all stuck.

The fix (hosting/win32.rs): before each of those calls on a hosted window, Margin asks whether the window answers.
Windows must not call it hung, and an empty message (`WM_NULL`, `SMTO_ABORTIFHUNG`) must come back within 200 ms. A
window that answers is asked as before, so nothing changes for the apps that do. One that doesn't is asked without
waiting: `ShowWindowAsync`, `SWP_ASYNCWINDOWPOS`, and `SetWindowPlacement` split into those two. Each window's
answer is kept for 250 ms (`Answers`), so the calls of one switch (show, place, z-order) ask it once, and a busy window
costs a switch at most 200 ms. The log says it once as the window stops answering and once as it answers again, not
at every call (MacPro's review). The change takes effect once the app runs again. Until then the
reconciler reads its window as it is and treats it as any window that refused (its retries, then window mode). A
browser's start window, hidden as it's found, is now always hidden with `ShowWindowAsync`, since nothing reads it back.

At most a switch waits 200 ms per window that's busy but not hung, where before it waited for as long as the window
took. Checked by the e2e: the hung app hosted, another app shown over it and it shown again, Margin's page answering
throughout.
