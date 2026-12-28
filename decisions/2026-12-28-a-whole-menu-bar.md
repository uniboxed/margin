# Margin's menu bar has what Margin can do, with the keys it holds (`fix/shell`, 2026-12-28)

A page, and an app started with no Dock icon, has no menu bar of its own: Margin's is the one there. It had New Tab, New Window, Close and
Toggle Sidebar.

**Decided:**

- **Tabs, Spaces and Help are new**, and File and View fuller: Reopen Closed Tab, Add Split View, Back, Forward, Reload Page, next and
  previous tab and space, Pin or Unpin Tab, Edit and Copy Address, every space by name, Keyboard Shortcuts, and macOS's Services. What needs
  a page or a tab is gray without one.
- **Each shows the key Margin holds for it now** (`MarginMenu.setKeys`), Settings › Shortcuts' changes too. Toggle Sidebar said ⌃⌘S, which
  only the menu had: it's ⌥S everywhere, and ⌃⌘S is gone.
- **Only what works.** Find, Print and the page's zoom are the hosted browser's, with no way to ask it for them yet, so they aren't there.
  Zoom is left out while Margin is on its own Desktop: its window can't be. Minimize is Margin's own there.
- **Its windows have names** ("Work – Mail"), for the Window menu and VoiceOver. The panel's own title stays empty: Mission Control draws that.
- **Its Dock icon's menu** has New Window and New Tab.
