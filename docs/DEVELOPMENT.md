# Developing Margin

The developer's guide: installing a development build, building for Safari, the architecture, and adding a theme. The project's front page is the [README](../README.md); how to contribute is in [CONTRIBUTING.md](../CONTRIBUTING.md).

Margin.app draws all of Margin (the sidebar, the command bar, menus, notices) in its own window, with apps and pages as
ordinary windows over its page area ([WINDOWED-HOSTING.md](WINDOWED-HOSTING.md)). The extension follows the browser's
tabs and windows, opens and closes them for Margin, and links to the app; it draws nothing in a page. What Margin does and why is in
[SPEC.md](../SPEC.md), [DECISIONS.md](../DECISIONS.md) and [decisions/](../decisions/), what's still open in
[decisions/follow-ups.md](../decisions/follow-ups.md), and what goes online in [PRIVACY.md](../PRIVACY.md).

## Install in Safari, signed (stays on, updates in place)

```sh
npm run safari
```

Builds Margin, signs it with your Apple Developer team, installs it as `~/Applications/Margin.app` and registers it with Safari (`scripts/safari.sh`). Signed, Safari keeps it on, with its data, across relaunches; run the same command again after a change or a `git pull` and Safari takes the new build as an update (nothing to remove or turn on again; pages get the new copy as they're shown). The first time, turn Margin on in Safari → Settings → Extensions and allow it on every website.

It needs Xcode 27.3 or later (the macOS 27.3 SDK), Node 26 and Rust. What's built is for macOS 27.0 and later on Apple silicon: `scripts/mac-target.sh` is the one place that says so, for the app, its extension, the Rust in it and the release's check.

The team comes from Xcode → Settings → Accounts (add your Apple ID once; a free Personal Team works), or `MARGIN_TEAM`, or `xcode/.team`. It builds from `xcode/` (made by `scripts/make-xcode.sh` if missing; regenerate it when files under `dist/webkit/` are added or removed) and unregisters other Xcode builds of Margin, so Safari has one copy.

## Install for development (temporary extension, no Xcode)

The fastest loop: Safari loads `dist/webkit/` straight from the repo (run `npm run build` first: it isn't committed). There's no Xcode build and no "Allow unsigned extensions" toggle.

1. Safari → Settings → Advanced → enable **Show features for web developers**.
2. **Develop → Add Temporary Extension…** → choose this repo's `dist/webkit/` folder.
3. Safari → Settings → Extensions → Margin → website access **Always Allow on Every Website**.

**After `git pull`:** run `npm run build`, then reload Margin from Safari → Settings → Extensions (or remove it and add the folder again), then reload open pages. After editing files yourself, run `npm run build` first. A temporary extension doesn't survive quitting Safari, so add it again after a relaunch.

A temporary extension can't link to Margin.app (the link needs the packaged extension handler): use `npm run safari` to see Margin.

**Don't run both copies.** If the Xcode-built Margin app is also installed, turn that one off in Safari → Settings → Extensions. Two copies fight over the new-tab page.

## Firefox (macOS)

`npm run build` makes `dist/gecko/`. Everyday Firefox keeps only add-ons Mozilla has signed. `scripts/sign-firefox.sh` has them
sign what's committed (unlisted: not in their store), with the two keys of
[addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/), read from the Mac's Keychain (the script says under
which names) or from a file each; the add-on comes to `dist/signed/`, and Firefox installs it by **Install Add-on From File…** as below. `--dry` does all but the sending.

**For a release**, on the Mac that has the keys (GitHub never gets them):

1. `scripts/sign-firefox.sh <commit>`: the commit released, or an earlier one whose add-on is the same. Mozilla answers in some minutes.
2. The release build makes the draft, with an unsigned add-on on it.
3. `scripts/release-firefox.sh v<version>` puts the signed one in its place and its line into `SHA256SUMS.txt`. It takes only the same add-on,
   file for file, and only a draft. `--dry` shows what it would do.
4. Published, it reaches every Firefox that has Margin's add-on within a day, by itself ([UPDATES.md](UPDATES.md)). Published
   without step 3, they stay on the one they have.

A Margin.app built on that Mac has the signed add-on in it, and its Settings install it from there. The one GitHub builds has none.

An unsigned one is tried in Firefox Developer Edition or Nightly. Margin starts the one its add-on is on in, looked up as Margin
starts:

1. `(cd dist/gecko && zip -qr ../margin-firefox.xpi .)`
2. In `about:config` set `xpinstall.signatures.required` to `false`.
3. `about:addons`, the gear, **Install Add-on From File…**, the `.xpi`.

`about:debugging` can load `dist/gecko/` into everyday Firefox, until it quits; Margin starts a Firefox of its own, without it.

## Building for Safari (local, macOS)

`npm run safari` (above) is the way: it makes the Xcode project when it's missing or out of date, builds, signs and installs. What it runs, for doing it by hand: the Xcode project is generated locally and not committed (`xcode/` is git-ignored). From the repo root, after `npm run build`:

```sh
scripts/make-xcode.sh
open xcode/Margin/Margin.xcodeproj
```

The script runs Apple's converter on the Safari build:

```sh
xcrun safari-web-extension-converter dist/webkit --project-location xcode --app-name Margin --bundle-identifier com.unibox.margin --macos-only --swift --no-open
```

It then fixes the bundle IDs (the converter names the app `com.unibox.Margin`, the extension `com.unibox.margin.Extension`, and Xcode refuses an extension whose ID isn't prefixed by the app's: the script sets the app to `com.unibox.margin` and `extensionBundleIdentifier` in the app's Swift to match), turns the app's App Sandbox off (Developer ID: it listens on 127.0.0.1), and adds Margin.app's own code: `app/platforms/macos/startup/` (the app delegate), the folders `app/platforms/macos/swift-sources.txt` lists (the link to the extension, Margin's window, placing the others over it) and the window's page (`dist/app/`, built from `app/shared/host/` and `app/shared/ui/`). Choose the **Margin (macOS)** scheme and Run (⌘R), with the same Team on both targets under Signing & Capabilities.

**After pulling new changes,** re-run `npm run safari`. By hand: re-run `scripts/make-xcode.sh` whenever files under `dist/webkit/` or `app/` are added or removed, else just Run again in Xcode.

**Setting Margin up.** Opened by hand, Margin.app shows its own window. The very first start is a few pages of its own in that window (what to bring over, then the steps for the browser), and Margin › Set Up Margin… opens the steps again (Settings › Browsers, once every step is done). The same steps are always in Settings › Browsers: Margin's permission from macOS, the browser web pages open in, and what each browser needs, every one with a check that comes by itself and a button where Margin can help. Started by the extension, Margin.app runs in the background with no window and no Dock icon, and quits a while after the last browser has gone.

## Architecture

Margin.app draws all of Margin and owns the library (spaces, pins, settings); the extension owns the live tab state and does what only a page or the browser can.

```
extension/              The extension's shared source, as ES modules (browsers load the bundles in dist/)
  manifest.json         MV3: tabs, storage, alarms, scripting, webNavigation; <all_urls>; newtab override; commands.
                        Each engine adds its own (extension/engines/<engine>/manifest.json)
  background.ts         Registers every listener; routes pages' and Margin.app's requests
  background/           Its parts: store, handlers (the message protocol), link and app-link (Margin.app), hosted (the
                        windows Margin shows), tabs, sleep, private pages, media, notices, site icons, and more
  state/model.ts        Pure state functions (no browser APIs), unit tested
  shared/               Pure helpers both sides use: capabilities, stored (the storage format), search, shortcuts, sleep
  content/              Margin on web pages (core.ts), which draws nothing there: gestures, drafts, icons, media, links
  newtab/               The new-tab page: hands over to Margin's command bar, or to the browser's own new tab
  engines/              What differs per browser (engines/README.md): webkit/safari/, chromium/ and gecko/ (Firefox), each its
                        manifest, capabilities (what the browser can do) and own modules. Each build takes only its own
app/                    Margin.app
  shared/core/          The rules, in Rust: the library, the session, links, hosting, keys, Ask
  shared/connector/     The small program Chrome, Edge, Brave and Firefox start to reach the app (Rust)
  shared/host/          The page of Margin's window
  shared/ui/            What that page runs: view model, renderer, sanitizer, actions, behaviors
    themes/             The built-in themes, and how to write one (themes/README.md)
  platforms/            Each OS's own code: macos/ (Swift: startup/, shell/, private/, helper/; ffi/ joins the core),
                        windows/ (Rust), linux/ later
  engines/              The app's per-browser side: browsers/ (the one list of them), webkit/safari/, chromium/, gecko/
docs/                   PROTOCOL.md (the link), DATA.md, WINDOWED-HOSTING.md, PRIVATE-APIS.md, EXTENDING.md, windows/
cloud/                  The two small servers: the theme catalog and shared Easels
dist/                   What `npm run build` makes (not committed): webkit/ for Safari, chromium/ for Chrome, Edge and Brave,
                        gecko/ for Firefox, app/ for Margin.app's pages
scripts/                build.ts, safari.sh (install), make-xcode.sh, rust-test.sh, margin-log.sh (`npm run log:app`), and the
                        themes' and icons' own tools
tests/                  *.test.ts unit tests; theme/ browser tests of the runtime and themes (Playwright);
                        e2e/ the real extension linked to a stand-in Margin.app, on a local test site
tools/                  app-tests/ (Margin.app's checks), webkit-host/ (Safari's extension engine, off screen),
                        screen-tests/ (on a real screen)
```

**Data flow:** the background is the only writer of the extension's storage, which pages read (their tab, window and settings) and Margin.app gets as a snapshot and deltas over the link. The lasting data (spaces, pins, folders, Margin's tabs, the archive, settings, icons) is Margin.app's, on the Mac in `~/Library/Application Support/Margin/`; the extension's copy is a cache (`docs/DATA.md`). The background can be unloaded at any time: it serializes writes through one queue and rehydrates from storage.

## Development

`npm run build` copies `extension/` into `dist/<engine>/` with that engine's manifest and capabilities, bundles each context's scripts into one file with esbuild (`content/content.bundle.js`, `background.bundle.js`, `newtab/newtab.bundle.js`) and builds Margin.app's pages into `dist/app/`. Run `npm ci` once. Node 26.

```sh
npm run build       # after any change under extension/, app/shared/host/ or app/shared/ui/: make dist/ again
npm run test:quick  # before a commit: the build, the type checks and the unit tests the change reaches
npm test            # type check (tsc, TypeScript 7; types/*.d.ts), then unit tests (node --test, from the .ts files)
npm run test:theme  # the UI runtime and the themes in headless WebKit and Chromium
npm run test:rust   # Rust: format, clippy, tests, the Windows targets
npm run test:app    # Margin.app's shell: unit checks and end to end against a fake extension, off screen
npm run test:webkit # Margin's Safari build on WebKit's own extension engine, off screen (tools/webkit-host/README.md)
npm run test:e2e    # the whole thing in headless Chromium and WebKit, on a local site of realistic pages (TESTING.md)
npm run log:app     # Margin.app's and the extension's lines in the system log
npm run disk-picture # the picture in the window of Margin's download, after a change to scripts/disk-picture.ts (Mac)
npm run icons       # Margin's icon in every size and place, and the skies to choose from (Mac with Xcode)
```

### Adding a theme

A theme is HTML and CSS, no JavaScript: a package in `app/shared/ui/themes/<id>/` (`theme.json`, `theme.html`, `theme.css`, bundled fonts), listed in `themes/packages.ts`. `app/shared/ui/themes/README.md` is the guide.
