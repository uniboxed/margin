# The app's engines

What differs per browser on Margin.app's side, by engine. The rest of `app/` is what every browser shares (`shared/`) and each OS's own code (`platforms/`: `macos/`, `windows/`). The extension's side of each engine is in `extension/engines/`.

| Folder | What it holds | Built into |
|---|---|---|
| `browsers/` | The one table of the browsers Margin works with (Rust, crate `margin-browsers`): each one's name, engine, app, data folder and how its pages get windows | the core, the connector and both apps |
| `webkit/safari/` | Safari's side of the Mac app (Swift): its menus through Accessibility, its files and profile names, keeping its sidebar closed in the windows Margin hosts, the dev hooks; `handler/`, its extension handler (the extension's target, copied by `scripts/make-xcode.sh`); `tests/`, its checks (`tools/app-tests/run.sh`) | Margin.app: every `*.swift` of the folders `app/platforms/macos/swift-sources.txt` lists, this one among them (its own files only, not `handler/` or `tests/`) |
| `chromium/` | Chromium's side, every OS (Rust, crate `margin-chromium`): its browsers (Chrome, Edge, Brave, their channels, Chromium), where their native-messaging host files go and what they say; `mac/`, what Settings knows of them from their own files, and their own controls for a hosted page (Swift) | the connector (`app/shared/connector/`, `margin-connector --install`), a crate of the root `Cargo.toml`; `mac/` into Margin.app |
| `gecko/` | Firefox's side: where its native-messaging host file goes and what it says (Rust, crate `margin-gecko`); `mac/`, what Settings knows of it from its own files, and its own controls for a hosted page (Swift) | as Chromium's |

Only these folders may ask which browser this is; the rest of the app asks the table what it does (`tests/one-table.test.ts`). Adding a browser or an engine: `docs/EXTENDING.md`.
