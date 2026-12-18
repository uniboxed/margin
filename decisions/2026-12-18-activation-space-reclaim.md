# Margin's Space taken back from an app's own activation, and a windowless app reopened (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-17-dock-tile-admission.md` and `decisions/2026-12-07-outside-apps.md`.

## What went wrong

Tirth opened a batch of apps on the real Mac, 2026-12-18 10:17–10:20, and the same happened again in a test at
10:29:
- **Music, GitHub Desktop and Cursor** didn't open on the first click. The screen went to another Space, and the
  second click worked.
- **HostsMachine** (running with no window) never opened until it was quit.
- **The Dock** sometimes stayed visible over Margin's Space after an open.

The Dock's own log gave the cause. When an app orders its window front while that window is in a Space that isn't
visible, the Dock switches to that Space itself ("switching to space X for window … ordered on non-visible space").
During a Dock admission, the window sits in its one-tile pair Space, which isn't visible, so an app activating
then took the screen to the pair's Space. Other apps made the Desktop current the same way. Margin's admission then
found the wrong Space current and stopped, at "could not verify the source pair (docked)" or "placed in Margin's Space
but not fitted". On the way out:
- **The Dock left showing.** The failed admission asked the window out of the pair's Space while that Space was
  current. The Dock fell back to the Desktop (it believed space 1), while the window server made Margin's Space
  current, so the Dock showed over Margin's Space until the next real switch.
- **The next click carded it.** The window then landed on the Desktop. The settle back read "window not its own" (its
  owner unread for about 30 ms after the exit). The open gave up and forgot Margin's launch, so the next click showed
  the "open outside Margin" card.

**HostsMachine** was running with no window, and an app the person started always got the "already open outside
Margin" card. Open in Margin needs one Desktop window to take, which a windowless app doesn't have.

## Decision

- **Take Margin's Space back.** While an admission runs, its pair's Space or the Desktop can be made current by the
  app's activation: as the pair is made, as it's read, as its companion goes, or as it's placed. Margin's Space is
  made current again by a real change the Dock hears:
  - from the Desktop: a current-Space change with the Desktop as the launch Desktop;
  - from the pair's Space: Margin's Space shown in its place.

  The pair's Space is never destroyed while it's current. This happens at most `reclaimLimit` (6) times in one
  admission, and the log says "made current … (its app's own activation): Margin's Space current again (n)".
- **The same on a row's close.** A close or give-up (`releaseDirect`) that began with Margin's Space current leaves
  it current. This applies when the app's activation left its exit Space or the Desktop current. It never applies at
  Margin's quit, or for a move to another destination.
- **A failed admission leaves Margin's Space current.** If the pair's Space is current when the window has to be asked
  out of it, Margin's Space is made current first ("the Dock's Space X current as its admission failed").
- **A short owner gap isn't a lost window.** The settle back waits through a moment where only the window's owner
  read fails (the host, the launch and the open all still current). A window back alone on a Desktop is asked from
  there ("its window back on its Desktop … asked from there"), not given up.
- **The reason is logged.** "window not its own" names which read failed. "could not verify the source pair" names
  every check that failed: the readings, the question state, the loan, current, separation, the group.
- **A windowless app is reopened.** This applies to an app the person started that runs with no window. That means it
  isn't hidden, the window server lists no layer-0 window of 100×100 or more that is on screen or ordered in, and
  Accessibility lists none. Its open, or Open in Margin, sends it a reopen and borrows the one document it makes, in
  Margin's Space or on a Desktop, with no card. Its process stays the person's: never assigned, hidden or quit by
  Margin.
  - A window the app closed but keeps is ordered out, though still listed in the Space it left (HostsMachine's
    1020×732, still listed in the Desktop's Space), so it isn't a window.
  - An app with a window of its own still gets the card (`2026-12-07-outside-apps.md`).

## Verified on the real Mac (10:58–11:13)

- **Six apps opened on the first try:** Music, Cursor (`com.todesktop.230313mzl4w4u92`, which had failed like GitHub
  Desktop before), Postman, Slack, Discord and Antigravity.
  - Margin took its Space back for Postman (from its pair's Space), Discord (from its Desktop) and Antigravity.
  - After each open, the Dock's last state was hidden in Margin's full-screen Space.
- **HostsMachine,** running with no window, opened on its row's first click: "its app ran with no window: reopened,
  its new window 102558 borrowed", shown in 1.7 s.
- **Row closes:** three closes didn't race the Dock that time. The case (Slack's close at 11:03:12, the Desktop left
  current) is covered by the unit checks.

## Not fixed here

- **Podcasts' first-run sheet.** Its "What's new" sheet makes its parking refuse ("a member that's asking isn't
  parked"). Each later open then fails with "park failed: the one shown before … couldn't leave Margin's Space".
- **An app that relaunches itself as it starts.** Discord updating at launch exits ("exited before opening a window").
  Its new process then shows its window on the Desktop and takes the screen there.
- **A hang after Margin's quit.** Margin's quit finished at 10:54:48 but AppKit's termination didn't end within about
  2 s, so the installer killed it once the quit beat stopped. The next install quit cleanly.

## Tests

- **Docked admissions:** the pair's Space or the Desktop made current as the pair is read or as it's placed, admitted
  on the first ask. A pair's Space made current more times than the limit is never current as the window is asked out.
- **A window whose owner is unread** just after the stop is asked of the Dock again and placed.
- **A windowless app,** at its open and at Open in Margin, and one whose closed window is kept ordered out: reopened,
  borrowed, placed, and left running at Margin's quit. One with a Desktop window is carded.
- **A member's row closed** with its exit Space or the Desktop made current: Margin's Space is current again. At
  Margin's quit, it never is.
