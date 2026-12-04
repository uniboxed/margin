# A hosted app hidden with Margin while another virtual desktop is shown (`fix/windows-virtual-desktop-hosts`, 2026-12-04)

- **Found on the PC** (docs/windows/UNVERIFIED.md's "Virtual desktops", made an e2e check): with an app hosted,
  another virtual desktop made current (Win+Ctrl+D) left Margin's window behind, cloaked as it should be, but the hosted
  app's window on screen on the new desktop, alone, at the page area's place. Windows shows a window whose taskbar
  button was removed (`ITaskbarList::DeleteTab`, which Margin does to a hosted window) on every desktop, and answers
  `IsWindowOnCurrentVirtualDesktop` true for it, so the old per-window read never saw it go and `OtherDesktop` was never
  said.
- **Margin's own window says where Margin is** (hosting.rs `follow_desktop`, `WinOs::margin_on_desktop`): it's Margin's
  process's window, tracked by the desktops as any. Away, every shown host is hidden at once and parked as when Margin
  is minimized (`parked_all`), said once each (`OtherDesktop`); back, placed again at its rect. The per-window desktop
  read (one COM call per window per look) is gone.
- **Checked:** hosting/tests.rs (Margin's window away: the host hidden, said once; back: shown at the page area; away
  again: said again), failing first with the old read; the e2e (Win+Ctrl+D with A hosted: A hidden with Margin, said
  once; the run's own desktop closed with Win+Ctrl+F4, only once Margin's window reads cloaked: Margin and A back).
