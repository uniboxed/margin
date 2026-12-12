# Local Easels, folder icons and quick windows that remember a link (`feat/arcadia-workspace`, 2026-12-11)

The request for Easels supersedes DECISIONS.md “No Easels” (2026-11-27). Keep the board inside Margin so collecting
a thought, link or sketch needs neither a new account nor a service. The references were the installed Arc and Dia
apps, the measurements in docs/ARC-SIDEBAR.md and docs/PICTURE-IN-PICTURE.md, and the existing preview and swipe
studies. The new icons are drawn for Margin.

- **Easels** open from +, the command bar and Arcadia's Library. Margin owns the editor, the keys and the pointer
  while it is open. Each built-in theme has its own treatment. Boards are local to this library and available across
  spaces. A tab snapshot carries no drawings. An explicit request reads a board, and only choosing Preview loads a
  link. The editor takes notes, HTTP(S) links, the current tab's address and freehand strokes. It supports undo,
  moving cards, pan, zoom, fitting the contents, search by title and deletion. No remote embeds, captures, sharing
  or synchronization. Limit each library to 128 boards and each board to 200 items and 128 KiB. A stale revision
  can be saved as a separate copy. It cannot silently replace another window's edit or restore a deleted board.
- **Folders** keep the four-level model. The same optional emoji follows a folder through moves and theme changes.
  Default Folder clears it and restores the theme's artwork. Creating a subfolder from the sidebar reveals its
  parent for renaming. Arcadia's space chevron folds the pinned group in that window without changing the folders.
- **Preview** lets the person choose a destination space through the existing Expand path. **Quick windows** reuse
  an exact current URL in the same profile and destination space only after the extension checks the live tab.
  A missing or changed window falls through to the normal open. The toolbar keeps its profile and copy feedback.
- **Picture in picture** uses the existing floating panel. Minimize tucks it against the nearer edge and the
  exposed handle brings it back. During a scrub the label follows the pointer and only the release seeks.

The platform boundaries remain. Quick windows and the floating video need a manual run with Safari on macOS.
See TESTING.md for the checks. The automated theme tests use WebKit and Chromium with a test host. Rust tests
exercise the library across a restart and the quick-window routing separately.
