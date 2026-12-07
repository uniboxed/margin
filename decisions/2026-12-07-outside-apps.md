# An app open outside Margin is asked for first; a hosted app the person opens brings Margin in front (`feat/outside-apps`, 2026-12-07)

**Decision (2026-12-07, Tirth's ask).** Margin no longer silently takes a window the person already has open, and
opening an app Margin hosts from outside Margin goes to Margin.

**1. The outside card.** An app item's own open (the session's `host()`, `asksFirst`) that would take a window of an
app the person opened themselves takes nothing: the engine's open fails `outside` before anything is moved (margin-core
host/acquire.rs `asks_first`: the person's app, the window found theirs, no reopen of Margin's made it). The page card
says "<App> is open outside Margin." with **Open in Margin** (`PageState::Outside`, session/outside.rs, the `outside`
page state in every theme, Margin's own `<m-page-restore>` button). Its click (`outside.take`) shows the item again
without asking, so the window is taken as before. Not asked:

- Safari's windows (Margin makes its own).
- An app running with no window: Margin's reopen makes one, as before. A window found after a reopen of Margin's
  counts as Margin's; an unhide shows only the person's own windows, so it still asks.
- Split panes and layouts: there's no card in a pane, so they keep today's behaviour.
- An app with only minimized windows keeps the minimized card.

The one shown before stays parked, as for the minimized card (host/show.rs `show_previous_after_open`).

**2. Back to Margin.** When the person opens an app Margin hosts themselves (from the Dock, Spotlight, Finder,
Launchpad, ⌘-Tab, or a notification), the engine looks at it once the operation under way is over. It looks on two
signals: LaunchServices' open request (659), or its app made the front one. The core decides (host/gone.rs
`to_margin`): an app's window (not Safari's), parked when heard and still parked, shown in Margin before, its app still
the front one, nothing of it in sight, and no window of it outside Margin. Outside means the same windows an open would
find; macOS goes there, as it always did. Then the engine's `broughtForward` reaches the session
(session/outside.rs `bring_forward`):

- The item used last of that app is shown (`activateTab`) in the Margin window showing its space (the hosting one
  first), else the hosting window, else the front one.
- That window is brought in front (the `front_window` port). On the Mac this is the window server's front process with
  that window key, as a click makes it, because AppKit's activation is refused while another app is active. A platform
  with no way to front one window makes Margin active instead (the port's default).

Margin's own shows never count: the host is shown by the time its activation is looked at.

**Why.** Taking a window the person was using without a word moved it out of their Desktop, and an app opened from
the Dock or Spotlight while Margin hosted it showed nothing (its window parked out of sight).

**Windows.** The rules are the core's, and Windows' engine ignores `asksFirst` for now; the `set_outside` and
`front_window` ports have defaults. Its mechanism (asking first in its window search, `broughtForward` from its
activation hook) is the Windows session's to add.
