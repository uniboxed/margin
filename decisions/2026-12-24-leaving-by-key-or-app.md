# Leaving two apps side by side by a key or another app is known as it begins (`feat/windowed-trial`, 2026-12-24)

With Stage Manager on, one of two apps side by side (with Dock icons) is on every Desktop, and has to be back on Margin's before
another Desktop is seen. A trackpad's swipe says so as it begins (`2026-12-24-swipes-splits-and-mission-control.md`). ⌃←, ⌃→,
⌘Tab and a click in the Dock didn't: the apps slid in on the person's Desktop too, for about half a second.

- **The keys** are those of System Settings › Keyboard Shortcuts › Mission Control, as the person has them (`DesktopKey`), and
  only with a Desktop on that side. A second tap for key presses is on only while two such apps are shown; it passes every key on
  untouched and keeps none. From there it's a swipe begun (`swipeBegan`), taken back after 0.9 s if the Desktop didn't change.
- **Another app in front** whose windows are all on other Desktops means that macOS goes there now, unless the person has that off
  (`AppleSpacesSwitchOnActivate`): the same (`goesAway`).

Filmed frame by frame for ⌃←, ⌃→ and an app brought in front: neither app seen on the other Desktop, before for 0.5 s each time.
Public calls only.
