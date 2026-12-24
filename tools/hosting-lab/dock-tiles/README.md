# Dock tiles and the raised cover (macOS 27.3, 26C62)

These disposable programs back `decisions/2026-12-17-dock-tile-admission.md`. They use only their own windows: no
Accessibility, no other app. Build each with `swiftc -O <file>.swift -o <name>`. They briefly change the primary
display's Space, so run them on an idle Mac.

| Program | What it shows | Result on the real Mac, 2026-12-17 |
| --- | --- | --- |
| `cover-space.swift`, `zoom-guest.swift`, `analyze-cover.py` | A full-screen panel in a private Space at absolute level 100, while a test app's window goes into full screen and back. Recorded with `screencapture -v`, then each frame measured. | **Level 100:** 0% of the guest in any frame while the cover was up, and its spinner never stopped. **Level 0** (the control, where a panel cover sits): the guest filled 96% of the screen, and the spinner stood still in most frames. |
| `background-guest.swift`, `add-tile-host.swift` | The Dock's add-tile request: a host in full screen asks for a background app's ordinary window to join its one-tile Space. It's sent over AppKit's shared `com.apple.dock.fullscreen` connection, resolved by name. | **Accepted in 6–9 ms.** The guest's own will/did-enter full screen came 9 ms apart, with no zoom. There was no new Space and no Space change, and the screen showed the split within two frames. |
| `add-tile-second.swift` | A second guest. The Dock refuses a parent with two tiles, so the guest goes into a companion's one-tile Space (made through the restore path, never shown), and its tile is moved into the host's Space. | **Refused for the two-tile parent, as expected.** The companion's Space came in 79 ms, the add-tile took 4 ms and the tile moved in under 51 ms. The current Space never changed. |
| `translucent-guest.swift`, `backing-order.swift` | An opaque window of the host's put between two apps' tiles, so a translucent guest shows it, not the app behind. | **Failed.** The host's window can be put in the full-screen Space, and `SLSOrderWindow` returns 0, but the window server keeps it in front of the other app's tile. |

`add-tile-second.swift` and `backing-order.swift` call AppKit's own senders by their unslid 26C62 addresses
(`_NSFullScreenDockConnectionSendCanAddTileForParentSpace` 0x18a75bc14, `…SendAddTileForParentSpace` 0x18a75bd10). They
are for this build only. `add-tile-host.swift` builds the same requests itself, as Margin did until 2026-12-23 (`DockTiles.swift`,
removed), and runs on any build where the methods' signatures match.
