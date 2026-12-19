# The preview card's Safari window keeps its own toolbar under the card's bar (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real screen, macOS 27.3).** The preview card showed Safari's own title bar and toolbar (its window
buttons, profile button and address field) under Margin's card bar. On route 27 the card's window is a normal Safari
window in window mode (decisions/2026-12-19-card-window-route27.md), and a normal Safari window's title bar and
toolbar are 52 pt (QuickBarMath.defaultChrome). Every theme's card bar is at least 52 pt for that reason (Arcadia's
`.preview-bar`, card.rs `default_card_rect`).

**Decided.** While the engine hosts with full-screen groups, the card's Safari window (not a member) is placed at the
card's page area extended up by the toolbar's room (`HostLayout.underBar`, `options.toolbarRoom`, 52 pt): its title bar
and toolbar lie under the card's bar, which Margin's panel draws over them, and its page fills the card's page. The
hole stays the card's page area.

**Checked.** host-tests "card from a member: its window's toolbar under the card's bar, its page in the card's page".
On the real Mac the card showed Margin's bar directly over the page, no Safari toolbar.

**Left open.** A split's Safari panes have no bar of their own above them: decisions/2026-12-19-pane-toolbar-covered.md.
A Safari main window in window mode (the launch's fallback) still shows Safari's toolbar.
