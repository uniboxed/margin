# Apps are hosted on macOS 27 and later, by the single-Space route from 27.0 (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-17-single-space-default.md` and `decisions/2026-12-17-remove-tile-and-document-routes.md`.
Those kept the whole route before 27.3 (`processPlacement` off) "until single-Space is checked on those versions".
This is that check. It was made by reading the system files, not by running Margin on those versions.

## What was checked

Apple's own install images for macOS 27.0 (26A428) and 27.2 (26B123) (27.1 has none of its own), read with `ipsw`:
the shared library cache for Mac16,13, and the Dock's binary pulled out by HTTP ranges. They were compared with this
Mac's 27.3 (26C62).

| What the single-Space route uses | 27.0 | 27.2 |
| --- | --- | --- |
| The 37 SkyLight calls Margin resolves (Spaces, tiles, transactions, spacers, transitions, window queries) | all there | all there |
| `-[NSWindow _joinTiledFullScreenSpace:usingPosition:]` (`B`, two `Q`), `_enterFullScreenModeForRestoration`, `_windowLayerContext` | same types | same types |
| `-[CAContext createFencePort]` | there | there |
| `+[NSDockConnection connectionWithServiceName:]`, `-sendMessage:synchronous:replyHandler:` | same types | same types |
| AppKit's own senders, `_NSFullScreenDockConnectionSendCanAddTileForParentSpace` and `…SendAddTileForParentSpace` | message 16 and 17, keys `message`, `wid`, `spid`, `left` | the same |
| The Dock: `com.apple.dock.fullscreen` and the keys `spid`, `switching`, `left`, `success` | there | there |
| LaunchServices and HIServices calls (`_LSOpenURLsWithCompletionHandler`, `_LSASNCreateWithPid`, `_LSModifyNotification`, `_LSScheduleNotificationOnQueueWithBlock`, `GetProcessForPID`, `GetProcessPID`), the front-process calls | there | there |

AppKit itself sends the Dock's add-tile request on 27.0, so the Dock of 27.0 answers it. The 27.3 Dock adds one
class, `TileDragInteraction` (dragging a window onto a full-screen Space), which the request doesn't use.

Not checked: that the window server and the Dock behave the same on 27.0–27.2 (tile limits, the placeholder rule, the
Dock's answers). A macOS VM needs about 40 GB this Mac doesn't have free.

## Decision

- The single-Space route and process placement run on macOS 27.0 and later (`HostDestination.requiresProcessPlacement`:
  major version 27 or more). The checks at startup still decide each part: a call missing or changed turns that part
  off, as on 27.3.
- Before macOS 27, nothing is hosted (`startHost` says so once). Web items are unaffected. App hosting was only ever
  built and tested on macOS 27, though Margin builds for macOS 14.
- The route before 27.3 is no longer reached in the app. Its code and the tests that use it (178 blocks in
  host-tests.swift alone start from the old route's default) are removed in a separate change.
