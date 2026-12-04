# Windows' hosted window checked on the PC: its unverified items made e2e checks (`test/windows-unverified-hosting`, 2026-12-04)

- **Why checks, not a one-off look:** docs/windows/UNVERIFIED.md's Hosting items were checked on the PC by making each
  one an e2e check where a script can make it, so they're checked again on every run (the PC and GitHub's runner), not
  only once.
- **The new checks:** a window that can't be resized (the test app `fixed`: hosted at its own size, centred, never
  stretched); an app that raises its own window again and again (`pushy`: put back under, then left in front at the
  third time within 5 s, said); Margin moved by the keyboard (Win+Shift+→ and ←) to a monitor at another scale and back,
  where the PC has one (the page area laid out again, the app at it; skipped with one monitor or one scale); an app the
  person opened, maximized, then hosted and given back as it was found (`found`, started by the run itself); the hole
  over the page's own composition (`WindowFromPoint`: the page area's middle the hosted app's, Margin's frame beside it
  Margin's).
- **The probe** reads and presses a little more: `maximize`, and the arrow keys in a chord. A mouse drag across the
  monitors was tried and left out: the keyboard's move reaches the same `WM_DPICHANGED`, with no guess at where hosted
  Margin's draggable band is.
- **Found on the way:** another virtual desktop left a hosted app on screen alone (fixed apart,
  `fix/windows-virtual-desktop-hosts`, with its own check).
- **Left for a person** (UNVERIFIED.md says what each needs): an elevated app (the PC's UAC consent), a frame of the
  app over Margin's at 120 fps (a recording), the theme's rounded corners by eye, a hosted window's taskbar button read
  back after it's given back.
