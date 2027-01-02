# The app's platforms

Margin.app's code for each operating system: what only that OS does. What every OS shares is in `app/shared/`
(core, the connector, the host page), and what differs per browser in `app/engines/`.

| Folder | What it holds |
|---|---|
| `macos/` | Swift: `shell/` (the link, Margin's windows and what they host, keys, data), `private/` (macOS's private calls, the freezer, Space reads), `startup/` (the app delegate), `helper/` (the small program that starts Margin when a browser opens); `ffi/`, Rust: the core for Swift; `swift-sources.txt` lists the folders compiled into the app and its tests; each folder's checks in its `tests/` |
| `windows/` | Rust (`margin.exe`): Margin's window hosting apps and Chrome's, Edge's and Brave's windows (`src/hosted/`), WebView2 for its page; `e2e/`, its checks on Windows; what isn't verified yet: `docs/windows/UNVERIFIED.md` |
| `linux/` | later |

Each app says what it can do in its own list (`macos/ffi/src/features.rs`, `windows/src/features.rs`), and Margin's page offers
only that. Adding an OS, or a feature to one: `docs/EXTENDING.md`.
