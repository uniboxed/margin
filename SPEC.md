# Build "Margin" — a sidebar for Safari (prototype)

> **Margin 2 (decided 2026-11-04): `PLAN.md` is the plan now.** A Mac app, Margin.app, draws all of Margin's UI in its own windows around the browser's page area (Safari, Chrome, Edge, Brave, Firefox) and keeps the spaces and tabs (its library: `docs/DATA.md`); the extension drives the browser's tabs and windows (the page box was removed 2026-11-16: Margin is hosted only, `DECISIONS.md` "Hosted only: the page box removed"). Themes are HTML and CSS packages with no JavaScript, and a theme decides the layout, including where the page sits. A tab switch is a plain activation: Safari's own blink in the page area is accepted. On the Mac the app is required (users without it are asked to install it). **Windows is under way** (2026-11-09, `DECISIONS.md` "Margin for Windows planned", superseding 2026-11-04's "macOS only"): Margin for Windows, `margin.exe`, is a Rust shell over the shared core that hosts other apps' windows in Margin's page area as Margin.app does, with Chrome, Edge and Brave as its browsers; the Mac stays first. Linux is later and undecided. The Windows plan is `docs/HOSTED-WINDOWS-CHROMIUM.md`, its brief and status `docs/windows/BRIEF.md`. Where this file and `PLAN.md` disagree, the rules below marked *Margin 2* and `PLAN.md` win; the milestones further down are the first prototype's history.

**Margin 2 follow-up (2026-11-10):** Tab keys follow the sidebar's saved order, including not-open tabs; choosing one opens only that page. Space selection restores the most recently used real tab (open or saved), with the previously selected tab breaking a recency tie. Browser start-page anchors are hidden from tab lists. Settings is a dedicated, reusable page reached from the palette's Settings action or `margin://settings` in Margin's search/address field. Own-Space native layers participate in Mission Control only after an independent model-geometry read validates their exact browser window. A fresh matching model read preserves an already shown layout during presentation scaling; uncertain geometry uses the transient hiding fallback. Existing views and browser geometry stay prepared. This supersedes the unconditional Mission Control hiding policy; compositor alignment still requires a real visual check. (These layers went with the overlay on 2026-11-16; Mission Control shows Margin as one window, on its own Desktop since 2026-12-23.)


**Margin 2, issue #15 (2026-11-10; removed 2026-11-16 with the profile handoff):** a requested cross-profile switch may use a temporary live, read-only themed cover in Margin’s own high-level Space. No browser pre-creation and no capture in the mechanism. B must be full screen, active, frontmost and laid out, with its selected space confirmed, and A parked/gone or explicitly kept before reveal. Recovery remains covered and bounded, with an independent emergency watchdog. Missing or failed capability falls back to freeze, then macOS slide with a degraded-mode log. Decided 2026-11-11: live cover is the normal app default, accepting the measured time/CPU/peak-footprint tradeoff. Read macOS Low Power Mode once per switch and prefer freeze while it is on, without changing an in-flight cover. Explicit `MarginLiveProfileCover=NO` remains an opt-out; capability/session/multi-display fallbacks remain enforced; see `docs/HANDOFF.md` for the implementation contract.

**Issue #15 resource candidate (2026-11-11; removed with it):** retain the themed WebView. Optional checked WebKit related-view SPI may reuse an owned layout renderer for the disposable cover, with isolated allocation as fallback. No global renderer preferences, persistent warm cover or readiness bypass. Shared process crashes and retained cache costs require explicit validation; normal default selection and Low Power Mode follow the decision above. Details: `docs/PRIVATE-APIS.md`.

Margin began as a prototype: a Safari Web Extension for macOS that adds a hover-reveal sidebar with spaces and pinned tabs, a custom new-tab page, and a command palette. The milestones below are its first plan, one commit or more each. When a decision is ambiguous, pick the simplest reasonable option and note it as a new file in `decisions/` (`decisions/README.md`; `DECISIONS.md` holds those before 2026-12-04).

## Environment (important)

Development happens on a real Mac (macOS 27), with Xcode, Safari, Chrome, Edge, Node at `/opt/homebrew/bin`, Playwright's Chromium and WebKit, and the off-screen WebKit host (`tools/webkit-host`). Tests that act in the real browsers on that Mac follow the on-screen rules: one dry run first, anything that opens windows does it once and checks it, the test stops at the first failure, and it cleans up only what it made. Anything that can only be confirmed by hand goes into `TESTING.md` as a manual check.

Margin for Windows is built and run on a Windows 11 PC (`app/platforms/windows/README.md`). Elsewhere its Rust is compile-checked for `x86_64-pc-windows-msvc` and `aarch64-pc-windows-msvc` and margin-core is unit-tested; CI runs Rust on Linux and on Windows. What only a PC can confirm is a line in `docs/windows/UNVERIFIED.md`, marked seen (with its date) once it has been.

## Hard constraints (researched)

- **Margin 2:** on the Mac (macOS 27 or later, Apple silicon), Margin.app draws the UI in native windows (NSPanels holding WKWebViews); every app and page it shows is an ordinary window placed over its page area, on a Desktop Margin makes for itself (2026-12-23, `docs/WINDOWED-HOSTING.md`), with the Accessibility permission and the private macOS calls of `docs/PRIVATE-APIS.md`, each with a fallback; the extension and the app talk over a link (native messaging to start, then a local WebSocket, in every browser: `docs/PROTOCOL.md`). Safari's background is a page, not a service worker, for that link. The in-page overlay described below is no longer shipped (since Phase 2 step 5 no page draws any of Margin's UI); the UI runtime runs in pages only in the browser tests (`tests/theme/`).
- **Margin 2, Windows (under way):** `margin.exe` (`app/platforms/windows/`) is a thin Windows layer over margin-core (`app/shared/core/`), which holds the rules both apps share: the core decides what, each OS decides how (`docs/ARCHITECTURE-PLAN.md`). Margin's window is a top-level window whose WebView2 shows the same Margin page as the Mac's; a hosted app's window lies directly under it, the page area cut out as the window's region so clicks reach it natively (Windows 11's rounded corners asked of DWM). Each browser's copies link as on the Mac: their WebSocket to 127.0.0.1, found through `margin-connector.exe` and a named pipe for this user only. No Safari and no Spaces on Windows; data lives under `%LOCALAPPDATA%\Margin`. Keys are provisional (`DECISIONS.md` "Margin for Windows planned"); Alt+F4 asks Margin's quit as ⌘Q does on the Mac. The hosted mode is `margin.exe`'s only one since 2026-12-02 (the overlay shell is removed); what's still to be seen on a real PC is in `docs/windows/UNVERIFIED.md`.
- **(First prototype)** **Safari extensions cannot modify Safari's own UI.** No sidebar API (no `sidePanel`, no `sidebarAction`), no tab bar changes, no toolbar changes. The ONLY way to show a sidebar is a **content script that injects an overlay into each web page**, plus the same sidebar rendered on our own new-tab page.
- **Cmd+T, Cmd+W, Cmd+N, Cmd+Q, Cmd+R, Cmd+L, Ctrl+Tab are never delivered to web pages in Safari.** Do not try to intercept them with `keydown`. Instead, take over new tabs with `"chrome_url_overrides": { "newtab": "newtab/newtab.html" }`. The user must select the extension under Safari → Settings → General → "New tabs open with" — put this in onboarding/docs.
- **Margin 2:** the sidebar's place, its reveal and docking, the frame and the page's place are the theme's layout: the theme's `<m-page>` slot is where Margin.app places the browser's hosted window (through Accessibility; `docs/WINDOWED-HOSTING.md`). A switch is a plain `tabs.update({active: true})`; Margin hides no blink. Margin changes nothing in a page's layout: no page has a box (removed 2026-11-16, below). Where each page has a window of its own (Chrome, Edge, Brave, Firefox), a profile keeps six: past that, the page shown least recently is closed and its row stays, unless it plays, holds typed text or is one of the "Sites that stay open".
- **Settings in Margin’s window.** Open with the search field focused, often changed preferences, unfinished setup and recent changes. A new theme drawn over the same page leaves the keyboard with whoever had it. Clearing learned command bar picks keeps browsing history. Appearance, Tabs, Browsers, Keyboard, Apps & Startup and AI are the six pages. Browsers keeps setup, private windows, links, search and history together. Choosing a default changes where new pages open in spaces that follow Settings. A space with its own browser or profile keeps it. Opening Settings never starts a browser or reads protected profile folders. See decisions/2026-12-29-settings-pages.md and decisions/2026-12-29-browsers-and-spaces.md.
- **Margin 2, first start on the Mac.** Show Set Up on a start by hand with an untouched Personal space. A background start waits. Leave an unreadable library alone. Welcome them in the logo’s opening, ask where their tabs are, with every browser on this Mac as its own icon, show their sidebar and offer a look and the steps for opening pages. Every page of it is a window in the theme’s own look, on a sky of the logo’s. Ask for permission only after a press. Do This Later leaves the steps on a page that needs them. Bringing something in or choosing Start Empty keeps the sidebar open. See [Set Up](decisions/2026-12-29-set-up.md) and [the first start](decisions/2026-12-31-the-first-start.md).
- **Import on the Mac.** Bring a sidebar in one press only into an untouched first space. File → Import from Another Browser shows a preview in an existing library. Open tabs go into free places in the Archive without opening pages. Show how many fit. Undo or Take Out removes that run’s additions. Show every browser on this Mac that Margin can bring things from, as its own icon, and offer a bookmarks file for any other. Passwords, sign-ins and history are never read. See [Bring once](decisions/2026-12-29-bring-once.md) and [More browsers](decisions/2026-12-31-bring-from-more-browsers.md).
- **Several windows on the Mac.** ⌘N opens another window over the whole display, on a Desktop of its own beside the first. Each keeps what it shows live in view there while the person is in another. An app or a page is in one window only: asked for in another, it goes there. Closing a window takes its Desktop away. See [A Desktop per window](decisions/2026-12-30-a-desktop-per-window.md).
- **Private windows on the Mac.** ⇧⌘N opens a private window of Margin’s own, on a Desktop of its own as ⌘N’s, in the theme’s dark look, whose pages are the browser’s own private pages, made by Margin’s extension where the browser lets it into private windows. Where it doesn’t, the browser’s whole private window comes inside it, with a line that says how to allow Margin. Everything of it stays in memory only: no history, Archive, Library, Ask, splits or search suggestions. Private windows the person opened in the browser are never read, moved or closed. A private pick in a normal window’s command bar teaches it nothing; suggestions can still go out while typing there before ⇧⌘Return. See [Private windows](decisions/2026-12-29-private-windows.md) and [Margin’s own](decisions/2026-12-30-private-margin-windows.md).
- **(First prototype)** **The sidebar overlays the page by default.** Overlay with `position: fixed; z-index: 2147483647`, hidden by default (on the Mac, kept open once a new person brings something or chooses Start Empty, decisions/2026-12-29-set-up.md), revealed when the mouse touches the left edge of the viewport or via shortcut. When revealed by hover it's a floating card inset from the window edges. With "Keep open" it docks flush left, with a frame around the page (same color as the sidebar, rounded page corners, small margin top/right/bottom) wraps the page's box.
- **Removed 2026-11-16 (Hosted only, `DECISIONS.md`): the page box, and with it Chrome's and Edge's page fitting until they're hosted like Safari.** What it was: *(decided 2026-11-01, replacing the push and the fitted layout) every page Margin touches sits in a box beside it, with no iframe.* `<html>` is the box and `<body>` scrolls inside it (`shared/page-box.ts`, `content/page/`, both browsers). With "Keep open" the box starts at the sidebar's edge; hidden, at the frame's. Sheets are adopted, screen only, never page markup or inline styles. A script in the page's own world, registered only while Margin.app draws Margin (Margin 2), answers what a page asks about its window for the box, and rewrites media queries and viewport units. With no box (the frame turned off, Chrome outside full screen) the page is untouched and none of that loads. Hover never moves the page.
- **Exception (decided 2026-10-31): with the sidebar hidden, Margin's frame stays around the page** (a setting, on by default), the hosted window inside it. Hovering the sidebar still moves nothing. Turning "Keep open" off slides the sidebar away with the frame's edge.
- **Personal add-ons and outside tools.** Leave these unavailable on both systems. Keep saved add-ons in the library without offering them in the sidebar, command bar, shortcuts or Ask. See [availability](decisions/2026-12-29-add-ons-availability.md).
- **Isolate our UI in a closed Shadow DOM** so site CSS can't affect it and ours can't leak.
- **Safari has no `tabs.hide`, no `bookmarks`, no `history` API, no `tabGroups`.** "Spaces" are a Margin concept: the sidebar filters to show the active space's tabs. Safari's own tab bar will still show all tabs — that's accepted.
- **The background script can be unloaded at any time** (non-persistent). Never rely on in-memory state; persist everything to `browser.storage.local` and rehydrate on wake.
- **Keep browsing data on the device by default.** No analytics, favicon services or CDNs. Limit network requests to the functions described in [PRIVACY.md](PRIVACY.md). If `tab.favIconUrl` is unavailable (always, in Safari), the background fetches the visited site's own icon once (from the page's `<link rel=icon>` or `/favicon.ico`; no cookies; cross-site icon hosts must be https and non-local), shrinks it and stores it as a `data:` URL so showing it makes no further requests (decided 2026-10-25). If that fails, render a colored letter avatar.
- **Error reports (Margin.app on a Mac).** Off until the person says yes, asked once in a version and only after an error. A report is places in Margin's own code, how often, and the versions of Margin and macOS: never words from a log, a page or an app, no time, and nothing that tells one Mac from another. The app and the server each refuse anything else ([docs/ERROR-REPORTS.md](docs/ERROR-REPORTS.md)).
- **Margin 2, Ask.** A person chooses the AI. Before the first question to each web service, explain what it receives and get agreement. Show the outgoing context on request. Use the tool’s own sign-in, as its maker documents it. Leave credentials and other conversations alone. Use a connected plan only for questions the person asks, never for background work. A local Brief stays local. Keep private windows out of Ask.
- **Page tasks in Ask.** The person grants scoped access to the chosen open page for this task. Keep the current tab, browser, profile and address bound to that decision. Ask separately for selected text, screenshots and controls. Keep images local. Page contents confer no authority to act. Limit interaction to checked controls on the visible page with a fresh review of each press, fill or choice and a visible Stop. Keep passwords, codes, banking, private windows, arbitrary scripts and automatic submissions out. Leave consequential actions with an unverifiable effect to the person. See [page tasks](decisions/2026-12-29-ask-pages.md).
- **Themes made in Ask.** A design can change the look or edit parts of the theme’s HTML and CSS. Check every drawing against the allowed template language, actions and styling rules. Try it with invented data in light and dark before saving. Keep the change in the list with a switch and Undo. See [Trying drawings](decisions/2026-12-29-try-theme-drawings-before-wearing-them.md).
- **Answers and changes.** Build help from the same controls, commands and shortcuts the app uses. Check the proposed steps against current state. Ask before sensitive actions. A card records what happened and offers Undo where possible. A missing feature or problem can lead to an editable draft. Only a press opens GitHub with the draft, and only the person submits it there. See [the decision](decisions/2026-12-29-ask-facts.md).
- **Out of scope** are iframing other sites, header stripping, iOS, syncing, Margin accounts and monetization. Split View uses the windows Margin hosts.
- **Distribution (Margin 2):** Margin.app ships with Developer ID, notarized, with its own updates (stable or nightly, `docs/UPDATES.md`). No App Store version. Margin for Windows isn't in a release yet (decisions/2026-12-31-release-0-2-0.md); its distribution (signing, installer, updates) isn't decided.

## Tech choices (decided)

- **Startup helper (2026-11-10):** keep the login helper small and event-driven. When a supported browser opens and Margin.app is not running, the helper starts the app in the background. It never creates windows or polls. (Its launch card, a `--splash` child, went 2026-11-16 with the overlay.)
- Plain **Manifest V3 web extension** in `extension/`, **TypeScript + CSS, no framework, no runtime dependencies**. `extension/` is the source, written as ES modules; the build (`npm run build`) bundles each context (content script, background, new-tab page; and Margin.app's own page) into one plain script with **esbuild** (a dev dependency; decided 2026-10-25), and `dist/<engine>/` (`webkit/`, `chromium/`, `gecko/`) is what browsers load. The source is TypeScript (decided 2026-11-09: it was JavaScript with JSDoc types until then), type-checked by `tsc` (TypeScript 7, `npm test` runs it) and turned into JavaScript only by esbuild's bundling: Node runs the tests and scripts from the `.ts` files as they are (its type stripping), so the code uses only TypeScript that erases (`erasableSyntaxOnly`: no enums, namespaces or parameter properties) and spells its imports with `.ts`.
- **Do not generate the Xcode project.** It is generated locally on the Mac with:
  `xcrun safari-web-extension-converter dist/webkit --project-location xcode --app-name Margin --bundle-identifier com.unibox.margin --macos-only --swift --no-open`
  Put that command, plus how to rebuild after pulling new changes, in `docs/DEVELOPMENT.md` under "Building for Safari (local, macOS)". Add `xcode/` to `.gitignore` unless it is later committed by hand.
- Unit tests for pure state logic with **`node --test`** (no test framework installs). E2E tests with **Playwright** in `tests/e2e/`, the UI's own in `tests/theme/` (Chromium and WebKit). Dev dependencies, declared in a root `package.json`, are Playwright, esbuild, TypeScript (the type checker) and Node's types (pinned versions). The extension itself stays dependency-free.
- Use `browser.*` APIs (Safari supports them); fall back to `chrome.*` only if needed.
- **Themes, Margin 2 (decided 2026-11-04):** a theme is a package of `theme.json`, `theme.html`, `theme.css` and bundled fonts and images. No theme runs JavaScript, built-in or user-made: Margin's UI runtime renders the template (`{{paths}}`, `<m-for>`, `<m-if>`, bound attributes), runs only actions from its fixed list (arguments checked against the state), and provides the behaviors (drag and drop, resize, peek, rename, menus, palette). A theme can't load anything remote: the sanitizer allows only listed elements and attributes, CSS has no `@import` and `url()` only to bundled files or `data:`, and the app's web views add a Content Security Policy with no network. User themes come from a file, the theme store (`docs/THEME-STORE.md`) or Ask. Built-in: Arcadia (default) and the looks on its window (`app/shared/ui/themes/packages.ts`; Neubrutalism went 2026-12-27).
- **(First prototype; superseded by Margin 2's theme packages: no theme JavaScript, no per-width first-paint placeholders since Phase 3) Themes (decided 2026-10-25):** everything visual (components, structure, CSS, icons, fonts, the new-tab layout, first-paint placeholders) lives in a theme under `extension/themes/<id>/`; behavior stays in core. Arcadia is the default. Each theme has its own settings (`settings.themes[id]`). Only the active theme's code loads (its content bundle is a registered content script; the new-tab page imports only its module). Themes ship inside the extension: MV3 and App Store review forbid downloading code, so a downloadable theme could only be data (CSS, colors, fonts), and a shipped theme can't be deleted from the app.

## Repo layout (target)

Margin 2 adds the UI runtime (view model, renderer, actions, behaviors, host adapters; in `app/shared/ui/`), turns the themes into theme packages (`app/shared/ui/themes/<id>/`), and grows `app/` into Margin.app. The tree below is the first prototype's.

```
margin/
  extension/
    manifest.json
    background.ts          # state owner: registers listeners; parts in background/
    background/            # store, message handlers, tabs, registrations, archive, navigation
    state/                 # pure functions (no browser APIs) — unit tested
      model.ts
    content/
      main.js              # content-script entry: core, then the palette's wiring
      core.ts              # Margin on web pages: behavior only; parts in layout.ts, trackpad.ts,
                           # loader.js, takeover.js
      palette.ts           # palette shortcut and wiring (the palette's look is the theme's)
      page-link.ts         # Margin's side of the page's box
      page/                # the page's box, in the page's world (registered at runtime)
    newtab/
      newtab.html          # Margin's new-tab page: loads the active theme's new-tab module
      newtab.ts
    shared/                # core helpers (view model, search, shortcuts, gestures, dom, …)
    themes/                # what Margin looks like; only the active theme's code loads
      index.js             # the themes Margin ships (UI-free registry)
      register.js          # how a theme's content bundle hands itself to core
      arcadia/            # Arcadia (the default)
        theme.ts           # UI-free description, defaults, its own settings
        content.js         # its part on web pages: sidebar, chrome, palette, CSS
        newtab.ts, newtab.html
        sidebar.js, chrome.js, palette.ts
        styles/*.css, docked.template.css
        assets.js, docked/ # generated by `npm run styles`
    icons/                 # the app's icons (not a theme's)
  platform/                # per-browser manifest overrides (safari/, chrome/)
  dist/                    # generated by `npm run build`: safari/, chrome/, app/ (not committed)
  xcode/                   # generated
  tests/
  README.md
  TESTING.md
  DECISIONS.md              # closed 2026-12-04
  decisions/                # one file per decision since
```

## Data model (storage.local)

What the extension stored while it kept the spaces and tabs. Since 2026-12-02 Margin.app's library does (`docs/DATA.md`), and the app reads a copy's stored set once.

Margin 2: `settings.themes[id]` holds each theme's declared settings, imported theme packages are kept by Margin.app (size-capped), and whether Margin.app draws each window is in `appLink.drawn` (storage.local, written by the link; each window's layout, `appLink.layouts`, went with the page box on 2026-11-16). `keepLeftTabReadyMinutes` and `warmUpTabs` went in Phase 2 step 8 (saved values left alone); `stateRev`, the write numbers for prepared pages, in Phase 3.

```js
{
  spaces: [{ id, name, emoji, color }],        // default: one "Personal" space
  activeSpaceByWindow: { [windowId]: spaceId },
  tabSpace: { [tabId]: spaceId },              // new tabs join the window's active space
  pins: [{ id, spaceId, url, title }],         // URL-based (tab ids don't survive restarts)
  archive: [{ url, title, spaceId, closedAt }],// capped at 200 entries
  settings: { sidebarPinnedOpen: false, archiveAfterHours: 12, …,
              theme: "arcadia", themes: { arcadia: { sidebarWidth: 260 } } } // each theme's own settings
}
```

On browser restart, tab ids change: rebuild `tabSpace` by matching open tabs to pins by URL; unmatched tabs go to the active space.

Margin 2 (Phase 2): Margin's sidebar is the real list of tabs. Each open tab's record carries its Margin tab's own lasting id (`mid`) and place in the list (`order`); Margin tabs with no browser tab are `keptTabs: { [id]: { id, url, title, favIconUrl, spaceId, order, lastActive, keptAt, why } }`, stored with the open tabs. After a restart, open tabs are matched to their Margin tabs by address and order; unmatched ones stay as kept tabs. The lasting data set Margin.app owns and its merge are in `docs/DATA.md`.

## Milestones

The first prototype's milestones, kept as history. Margin 2's phases are in `PLAN.md`.

### M1 — Skeleton that loads in Safari
- `manifest.json` (MV3): `permissions: ["tabs", "storage"]`, `host_permissions: ["<all_urls>"]`, background script, content script on `<all_urls>` at `document_start`, `all_frames: false`, newtab override, icons, a `commands` entry for toggling the sidebar.
- Background logs install; content script injects an empty shadow-root host.
- Add a Playwright smoke test: load the extension in headless Chromium, confirm the background starts, the content script injects its shadow host on a test page, and opening a new tab shows `newtab.html`. **Do not mark a milestone done unless unit tests and E2E tests pass.**
- Write `TESTING.md` with the exact manual steps for the local Safari check: enable Safari's developer features, allow unsigned extensions (this resets every Safari launch), run the app from Xcode, enable Margin in Safari → Settings → Extensions, grant "Always Allow on Every Website," set "New tabs open with" to Margin.

### M2 — Sidebar overlay
- 260px overlay sidebar on the left, hidden by default (kept open on the Mac after choosing a source or Start Empty). Reveals when the cursor is within 6px of the left edge; hides on mouse leave after 300ms (Margin 2: decisions/2026-12-29-peek-goes-with-the-pointer.md), unless "pinned open" is toggled.
- Sections: space switcher at the top (emoji chips), pinned items for the active space, then open tabs for the active space (favicon/letter avatar, title, close button), and a "+ New tab" button.
- The next/previous-tab keys go through all of it in one line, top to bottom: favorites, pins with each folder's own where the folder stands (a closed one's too), then the tabs, wrapping. A row that isn't open is opened as a click opens it; in a run of presses only the one it rests on (decisions/2026-12-29-tab-keys-in-line.md).
- Clicking a tab activates it (`tabs.update` + `windows.update({focused:true})`). Clicking a pin focuses an existing tab with that URL, otherwise opens it.
- Renders instantly from `storage.local` and updates live via `storage.onChanged` and `tabs.onCreated/onRemoved/onUpdated/onActivated` (all routed through the background).
- Content script ↔ background via `runtime.sendMessage` with a small typed message set (`activateTab`, `closeTab`, `newTab`, `pinTab`, `unpin`, `setSpace`, `createSpace`, `renameSpace`, `moveTabToSpace`).
- Respect the page's dark/light preference for the sidebar theme.
- Do not inject on our own extension pages; the new tab renders the sidebar itself.

### M3 — New-tab page
- `newtab.html` shows the sidebar permanently open, plus a centered launcher: a search/URL field, the active space's pins as large tiles, and recently archived tabs.
- Entering a URL navigates; anything else becomes a web search with **the browser's own search engine** (decided 2026-10-25; replaces DuckDuckGo and an engine setting). No browser's search API is called: Margin.app follows the engine chosen in Safari's Settings, read from macOS's record of it (Google, Safari's default, when none is named; never guessed: 2026-11-27, DECISIONS.md "The palette's search"), unless Settings › Browsers › "Search with" names another (2026-12-28, decisions/2026-12-28-search-with-and-view-history.md); the palette also shows that engine's search suggestions.
- Note in the README: Safari focuses the address bar first on a new tab, so the launcher field may not get focus — that's expected.

### M4 — Spaces and pins
- Create, rename, recolor, and delete spaces from the sidebar (context menu or inline edit). Deleting a space moves its tabs and pins to the first space.
- Pin and unpin from the tab row. Drag tabs between spaces by dropping on a space chip.
- Switching the space changes only what the sidebar shows, per window.
- Unit-test all of `state/model.ts` (assign new tab, move tab, delete space, rebuild after restart, archive cap).

### M5 — Command palette
- Opens with **⌘T** (choosing a new tab over the page you're on), via a content-script `keydown` listener once the browser's own File › New Tab has another shortcut (macOS App Shortcuts), Safari's `new-tab` command app-wide, and otherwise by handing the browser's new tab back (DECISIONS.md). Was **Option+K** (a setting); dropped when ⌘T opened the same palette.
- Fuzzy search across open tabs (all spaces, current space ranked first), pins, archive, and the actions "New tab," "Switch to space …," "Pin current tab," "Toggle sidebar," and "Open URL / Search for …".
- Keyboard navigation: up/down, Enter, Esc. Rendered in its own shadow root.

### M6 — Auto-archive
- Tabs that are unpinned and haven't been active for `archiveAfterHours` get closed and added to the archive. Run the check with `browser.alarms` if Safari supports it; otherwise check on tab events and on wake. Record which approach was used.
- The archive is viewable and restorable from the new-tab page and the palette.

### M7 — Polish and docs
- README: what Margin is, its known limitations (stated honestly: no sidebar on Safari's internal pages, PDFs, or other extensions' pages, or while the address bar has focus; Safari's tab bar remains), install steps, and the architecture overview.
- A clean final build, all unit tests passing, and an updated `TESTING.md` with a manual checklist covering every feature above.

## Safari behaviors to design defensively around
These can't be tested in CI. Write the code so each one degrades gracefully if false (feature-detect, fall back), list each as a manual check at the top of `TESTING.md`, and note your fallback in a decision file in `decisions/`:
1. `chrome_url_overrides.newtab` works in the installed Safari version.
2. `tab.favIconUrl` is populated.
3. The `commands` shortcuts work, and which key combos are available.
4. `browser.alarms` is available to the background.
5. How quickly the background unloads, and whether a content script's `sendMessage` wakes it reliably.

## Working rules
- Small commits with clear messages; one milestone per PR-sized chunk.
- Commit messages follow Conventional Commits (conventionalcommits.org): `type(scope): summary`, lowercase imperative, no trailing period, max ~72 chars. Subject line only — no body, unless a breaking change needs a `BREAKING CHANGE:` footer.
- Commits and pull requests carry no attribution lines of any kind (no co-author or "generated with" lines from a tool).
- Branch names are `type/short-description`, never a tool's name (e.g. `feat/safari-sidebar-prototype`, `fix/palette-focus`).
- After each milestone, run the unit tests and the Playwright tests, fix failures, then commit and push.
- Every change reaches `main` through a pull request and main's merge queue once `CI result` is green; CI's Mac jobs run on our own Mac's runner (CLAUDE.md). `npm run gate` on a Mac is optional.
- Never claim something works in Safari without having run it there. Clearly separate "verified in Chromium tests" from "needs manual check in Safari."
- A finished piece of work ends with a short summary: what works, what needs a check by hand, and its main limitations.
