# A hosted app that stops responding never holds Margin: its window asked without waiting (`test/windows-unverified-several-windows`, 2026-12-04)

Found on the PC while checking docs/windows/UNVERIFIED.md's "Several Margin windows" ("a window that's truly hung").
The new test app `margin-test-app-hung.exe` stops answering its messages 2.5 s after its window shows. With it hosted
and Windows calling it not responding (`IsHungAppWindow`), showing another app blocked Margin's own thread, and the
log said `switch: 10274 ms`. Margin only went on when the run ended the hung app. The cause: `ShowWindow`,
`SetWindowPos` and `SetWindowPlacement` on another thread's window wait until that thread takes the change, and a
hung thread never does. While it waited, Margin's page, its keys and its other windows were all stuck.

The fix (hosting/win32.rs): before each of those calls on a hosted window, Margin asks whether the window answers.
Windows must not call it hung, and an empty message (`WM_NULL`, `SMTO_ABORTIFHUNG`) must come back within 200 ms.
The empty message is what catches a hang's first 5 s: Windows only calls a window hung after 5 s without its
messages, and that is the likeliest moment for someone to leave a frozen app. A window that answers is asked as before,
so nothing changes for the apps that do. One that doesn't is asked without waiting: `ShowWindowAsync`,
`SWP_ASYNCWINDOWPOS`, and `SetWindowPlacement` split into those two. The change takes effect once the app runs again.
Until then the reconciler reads its window as it is and treats it as any window that refused (its retries, then window
mode). Each window's answer is kept for 250 ms (`Answers`), so the calls of one switch (show, place, z-order) ask it
once. The log says it once as the window stops answering and once as it answers again, not at every call (MacPro's
review). A browser's start window, hidden as it's found, is now always hidden with `ShowWindowAsync`, since nothing
reads it back.

What a window was asked without waiting is remembered (`Owed`: its last show and its last place), and once it
answers again it's asked again, waiting. Windows' facts are read at every pass, and a window that owes something is
asked then, at most once per 250 ms. Without this, a window only busy for a moment missed the 200 ms and was left
where its own start-up put it. Seen on GitHub's runner: Edge's new popup, placed without waiting as it started, was
read back outside Margin's window, and the e2e's two Edge popup checks failed (`not responding`, then `answering
again` a second later). The hosting adapter re-places a window found off its rect only on the framed route, so
nothing else would have put it back. A first fix counted only Windows' own `IsHungAppWindow`; MacPro's review turned
it down, since it would hold Margin through a hang's first 5 s again.

Checked by the e2e: the hung test app hosted, another app shown over it at once (before Windows calls it hung) and
again once Windows does, it shown again, Margin's page answering throughout, its "not responding" said once. The
Edge popup checks again.
