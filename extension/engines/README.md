# The extension's engines

What differs per browser on the extension's side, by engine: WebKit (Safari), Chromium (Chrome, Edge, Brave and the rest) and Gecko (Firefox). The rest of `extension/` is what every browser shares. Margin.app's side of each engine is in `app/engines/`.

```text
extension/engines/
  webkit/safari/        Safari (WebKit's only browser, so its code is Safari's)
  chromium/             every Chromium browser; one browser's own differences later in chromium/<browser>/
  gecko/                Firefox
```

Each engine's folder has:

| File | What it holds |
|---|---|
| `manifest.json` | its manifest changes: they replace top-level keys of `extension/manifest.json`, except `add_permissions`, appended to the shared list (`scripts/build.ts`, `MANIFESTS`) |
| `capabilities.ts` | what its browser can do (fetch site icons, sleep tabs by closing or discarding, the link's socket guard, default shortcuts…) |
| `engine.ts` | its own modules, for shared code to call; `null` for what another engine has |
| `tests/` | its own unit tests (`npm test` runs `extension/engines/**/tests/*.test.ts`) |

| Engine | Its own modules | Build |
|---|---|---|
| `webkit/safari/` | `onboarding.ts` (what it may do in Safari, told to Margin.app for Settings › Browser), `newtab-hint.ts` (the note when ⌘T no longer reaches Margin). Its manifest: the background as a page, native messaging, its commands | `dist/webkit/` |
| `chromium/` | `new-tabs.ts`, `new-tabs-page.ts` (a content script of its own: a page's new tab opened as a popup, `content/new-tabs.ts`, as Chromium would put it in an ordinary window; and the page's own `window.open`, reached in the page's world in Margin's windows alone). Its "Margin full screen", `fullscreen.ts`, went with the hosted design: decisions/2026-12-18-chromium-old-fullscreen-removed.md. Its manifest: the service worker, `search` (`chrome.search.query`), `nativeMessaging`, and the fixed `key` that gives Margin its extension ID. Edge tells itself apart by its user agent, Brave by `navigator.brave` (`capabilities.ts`) | `dist/chromium/` (Chrome, Edge, Brave and every other Chromium browser) |
| `gecko/` | `new-tabs.ts`, `new-tabs-page.ts` (the same of Firefox's: its own ways for `content/new-tabs.ts`), `closed-windows.ts` (Margin's windows out of its recently closed ones). Its manifest: the background as an event page, native messaging, `sessions` (for those), the add-on's id, what data it says it handles, and a policy without `upgrade-insecure-requests` (the link is `ws://127.0.0.1`) | `dist/gecko/` |

**Only this folder may ask which engine or browser this is**; shared code asks what the browser can do (`extension/shared/capabilities.ts`). Adding a browser, an engine or a capability: `docs/EXTENDING.md`.

**Each build takes only its own engine.** Shared code reaches an engine's modules as `engine` from `#engine` (`engine.fullscreen`, null in other builds) and its capabilities as `#engine/capabilities`. The root `package.json` `"imports"` maps both: `scripts/build.ts` builds each engine with its condition (`margin-webkit`, `margin-chromium`, `margin-gecko`), so the other engine's code isn't in its bundles, and it never copies this folder into a build; unbuilt (unit tests in Node, `tsc`), `default` resolves them to `extension/shared/any-engine*.ts`, which pick either engine's by the extension's URL. A new module of one engine: put it in its folder and add it to its `engine.ts`, with `null` for it in every other engine's.

Don't edit `dist/` by hand: change `extension/`, then run `npm run build`. Load `dist/webkit/` in Safari and `dist/chromium/` in Chrome, Edge or Brave; Firefox: docs/DEVELOPMENT.md "Firefox".
