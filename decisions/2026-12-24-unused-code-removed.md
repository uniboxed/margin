# The code nothing used any more is gone (`feat/arcadia-library`, 2026-12-24)

Tirth, 2026-12-24: "remove the dead code that we don't use anymore and all as well properly, quickly, but accurately
please". Most of it was the full-screen design's, left over since every app and page is an ordinary window
(`2026-12-23-own-desktop.md`). Each part went only once nothing called it, on either system.

- **Private calls:** the four that cleaned up after full-screen Spaces, with `SpaceSweep.swift` and `GroupCalls.swift`.
- **The core as the Mac sees it** (`app/platforms/macos/ffi/`): 152 of its 339 functions, and in the shared core what only
  they reached (`host/` `model`, `causes`, `chrome`, `gone`, `leftovers`, `minimums`, `schedule`, `sheet`, `docked`). The
  core's reconciler and window kinds stay: Margin for Windows runs on them.
- **Margin's own cards over Safari's page dialogs, find bar and sheets** (`hostChrome`, `chromeAction`, `chromeDrawn`), in the
  page, the five themes and the Mac app. Safari's own are used now. The bar over a Chrome or Edge window's top band on
  Windows (`hostStrip`, `<m-chrome-bar>`) stays, and is all that's left in `behaviors/chrome.ts`.
- **Small ones:** the "simpler route" notice, the wait for a full-screen toolbar to rest, the Mac's way back for a minimized
  window (the engine brings it back as it opens), and helpers of the extension and the page that only their tests called.
- **The lab for full-screen tiles** (`tools/hosting-lab/`), at Tirth's word the same day, with what of the core only it
  called (`presentation.rs`, `margin_layout_group`) and the tile and reservation maths of `host/layout.rs`. What it
  measured is in the decisions that name it; the lab itself is in git until `b6237127`.

A theme that styles `m-chrome-dialog`, `m-chrome-find`, `m-chrome-button` or the like still loads; those rules match nothing.
