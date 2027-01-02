# Select tabs in one window and apply a group edit together (`feat/arcadia-library`, 2026-12-14)

- Keep the selection in the desktop window's shared theme runtime. A modified
  press selects without switching. A plain press on a selected row waits for
  the click, so dragging the group leaves the page in front. Ranges follow the
  current Space's displayed pins and tabs, including rows outside a long list's
  viewport. Skip hidden rows, favorites, other windows' live tabs and split panes.
- Use durable library IDs and one action with the source Space and ordered
  targets. Validate the whole edit before publishing changes. A stale target or
  duplicate pin fails the group. Closing chooses the next page outside the group
  once, keeps pins, and uses the usual archive and hosted app close paths.
- Reuse the menu, command bar, drag targets and shortcut settings. Keep selection
  out of sync and storage. The native window receives just the active flag so
  Close Tab can ask that window's page to act on its current selection. A delayed
  request with no selection does nothing. Reload clears the flag.
- Browser checks alone missed the Mac bridge wrapping the active flag in a JSON
  string. Keep the off-screen native window test that presses two rows and invokes
  Close Tab. Check the computed selection outline in every built-in theme. Test
  the Windows window model and compile both Windows targets on the Mac. A physical
  Windows keyboard and live hosted apps remain outside these checks.
