# Extending Margin

Where a new browser, a new OS, a new browser ability or a new feature goes. Shared code never asks "is this Chrome" or "is this the Mac": it asks one of the lists below. A list that is missing an answer stops the build or fails `tests/one-table.test.ts`, which names the file.

| What differs | Its one list | Who asks it |
|---|---|---|
| The browsers: names, engine, app, data folder, how their pages get windows | `app/engines/browsers/src/lib.rs` `ALL` | the core, the connector, the Mac's app (`Browsers.swift`), Windows, the page (its hello's `platform.browsers`) |
| The browsers a person's things can be brought from, Margin's or not | `app/engines/browsers/src/sources.rs` `SOURCES` | the core (`app/shared/core/src/bring/`), the Mac's app |
| What a browser lets an extension do | `extension/engines/<engine>/capabilities.ts` | the extension's shared code (`extension/shared/capabilities.ts`) |
| What an OS's app can do that not every one does | `app/shared/core/src/page/features.rs`, and each app's own list: `app/platforms/macos/ffi/src/features.rs`, `app/platforms/windows/src/features.rs` | the page (`host.platform.features`) |
| What the core asks of an OS's window engine | `app/shared/core/src/session/engine_op.rs` | each app's engine, which matches the whole list |
| What the core reads of an OS and tells it | the trait `Ports`, `app/shared/core/src/session/mod.rs` | each app's session |
| What can be changed about a theme | `app/shared/ui/theme-fields.ts` `FIELDS` | the theme store, a theme's sheet, the core (the table as data) |
| The keys | `Os`, `app/shared/core/src/shortcuts.rs` | the core and Settings |
| The AIs somebody can choose, and how each is spoken to | `app/shared/core/src/chat/providers.rs` `PROVIDERS`, and its wire in `chat/wire/` | the chat's machine, Settings (the rows it's sent) |
| What an AI may do in Margin | `app/shared/core/src/chat/steps.rs` `STEPS`, and `PLACES`: the step for each action Margin has, or none | the chat's machine, its instructions |

## Add a browser

**One built on an engine Margin has** (Vivaldi: Chromium; Brave was added so, decisions/2026-12-27-brave.md):

1. Its row in `app/engines/browsers/src/lib.rs`. Its `id` is saved in libraries, so it never changes afterwards. `program` is what its program's name has in it: the connector says the browser by it, and the copy takes the connector's word. `private` is how a private window of it opens on the Mac: its own word for one, its menu's key and the way (never a switch that could open a normal window instead: read the browser's source).
2. Where it looks for native-messaging host files: `app/engines/chromium/src/lib.rs` `BROWSERS`, by its data folder, and `mac_hosts` with the row's `hosts` where it looks in another's (Brave: Chrome's). See it in the browser itself, with a host file in each place: a folder that looks right may never be read.
3. How its copy of the extension knows itself with no word of the connector's: `browser` in the engine's `capabilities.ts`, and `BrowserName` in `extension/shared/capabilities.ts`. There too, what differs in it: its own new tab (`ownNewTab`; open the address in it and look).
4. The two copies of the list the test compares: `app/platforms/macos/helper/main.swift` and `tests/support/app-platform.ts`. The Mac's tests that say the whole list: `session-rules-tests.swift`, `hosted-tests.swift`, `chromium-setup-tests.swift`.
5. On the Mac, try what the engine's folder does for every browser of it: how it's started, its settings page, its toolbar (`app/engines/chromium/mac/`).

Its copies called themselves Chrome's until then: what a library has of one becomes the new browser's at its first link (`Library::copy_browser`), nothing to do for it.

**One on a new engine**: the same, with `Engine` a value more, and:

1. `extension/engines/<engine>/` (its README lists the files), its build in `scripts/build.ts`.
2. `app/engines/<engine>/`: a crate for its host files, `mac/` for how it's started and driven (add the folder to `app/platforms/macos/swift-sources.txt`, and the engine to `HostTarget.itemBrowsers` in `Host.swift`).

A second WebKit browser is a new row with `Pages::Windows`, or `Pages::Tabs` if it keeps one window per profile as Safari does. `app/engines/webkit/safari/` is Safari's alone; its own code goes beside it.

## Add a browser to bring things from

1. Its row in `app/engines/browsers/src/sources.rs`: how it's read is one word (`Way`), what its files are another (`Format`). Its `id` begins the ids of everything that came from it, so it never changes afterwards. No reader yet: `Way::Saved`, a bookmarks file only. Its bundle id, folder and format come from its source, its own documentation or a real file, never a guess: a browser without proof gets no row, and a bookmarks file works for it. The page hears of it by itself, on this Mac or not (`rows` and `others`).
2. Files of another kind than the formats there: a `Format` more, a reader in `app/shared/core/src/bring/read/` (bytes in, a `Plan` out, no file opened) and its line in `READERS` (`read/mod.rs`), with tests from made-up files, never a person's. Leaving a reader out is taking its line away.

## Add an ability to a browser

A field in `Capabilities` (`extension/shared/capabilities.ts`), named for what it does, not for a browser. Every engine's `capabilities.ts` must then give it a value, or `npm run typecheck` fails.

## Add a feature to an OS's app

1. If the page should offer it only where it's there: a line in `app/shared/core/src/page/features.rs`, the same name in `app/shared/ui/platform.ts` `FEATURES`, and the page asks `host.platform.features.<name>`.
2. Carry it out in the app, then name it in that app's list. An OS that doesn't have it says nothing, and its page doesn't offer it.

What every OS needs decided the same way (a rule, a limit, a saved format) goes in the core, with its tests, never in one app.

## Add an action

An action of the page (`app/shared/ui/actions.ts`) or the library (`library/actions.rs`) also gets a place in `chat/steps.rs` `PLACES`: the step an AI reaches it by, `Hand` (only the person's own press), or `Never`. A test fails until it has one.

## Add an AI

1. Its row in `chat/providers.rs`: its program, where that lands, who signs it, how it says it's signed in, the switches that keep Margin's questions out of its own list of chats, its quick model. How to read what it says about being signed in: `chat/setup.rs` `signed_in`; its maker's page: `page_in`.
2. How it's spoken to: one of the wires in `chat/wire/`, or a new file with the trait `Wire`. A wire only turns lines into words, usage and troubles; it decides nothing.
3. Recorded lines in `chat/wire/samples/` (made up like the program's own, nobody's names): an answer in pieces, a stop, a limit reached, signed out.
4. Try it on a Mac where it's signed in: `chat/real_tests.rs`.

## Add an OS

Linux is the likely one; `app/platforms/linux/README.md` has its open question (Wayland).

1. `Os` in `shortcuts.rs`, a value more: the compiler lists each key and name to decide.
2. `app/platforms/<os>/`, a crate that depends on `margin-core`, and in it:
   - `Ports`, the `Command`s and every `EngineOp` (Windows: `hosted/ports.rs`, `hosted/win32.rs`, `hosted/engine.rs`). One it can't do yet gets an answer that says so.
   - `HostAdapter` (`app/shared/core/src/host/driver.rs`): finding, moving, showing and closing other apps' windows. The rules on top (what to close, how long to wait, what to give back after a crash) are the core's.
   - a window with a web view showing `dist/app`, its messages read by `Page::said` and its first message made by `Page::hello`.
   - its hot keys, its list of installed apps, its log.
   - `features.rs`, its own list: start with none and add each as it works.
3. The browsers it can host: a field beside `mac` and `windows` in the table's rows, and where their host files go (Linux's are in `app/engines/chromium` already; Firefox's is to be added in `app/engines/gecko`).
4. Its copies of the extension link to the app: `linksApp` in each `capabilities.ts`.
5. `scripts/merge-gate.mts` and `scripts/quick-test.mts`: which checks a change of its folder runs.

Words that name an OS's own things ("macOS asks you to confirm") are in `extension/shared/notices.ts` and `app/shared/ui/settings-form.ts`.

## Add something a made theme can wear

A theme made from words is drawn on the blank window (`app/shared/ui/themes/blank/`, decisions/2026-12-29-a-made-theme-is-ten-words-on-a-blank-window.md).

1. A value more in its field in `app/shared/ui/theme-fields.ts`: its name, what a change to it is called, and words people say for it.
2. How it's drawn. A tab shape, favorites, a feel, a window's shape, the tab in front: `blank/recipes/<field>-<value>.css`, with the variables of `madeSheet` (`theme-made.ts`); a tab shape says its height in `THING` there. A pattern: a line in `theme-patterns.ts`, and in `SHADE` how much darker its darkest spot is. A picture at the bottom: a case in `footOf` there, land made with `near`, `mid` and `far`, which keep the words on it readable. Icons: a set in `themes/packages.ts` `ICON_SETS`, drawn for Margin.
3. When it's chosen: a rule in `theme-words.ts` (what people say, and what it goes with), and a ready look or two in `ready-looks.ts`.
4. Look at it: `node scripts/theme-wishes.ts --out <folder> --only "<ready look>"`, light and dark, and `node scripts/theme-audit.ts "blank:<ready look>"`.

A new color: `NAMED` in `palette.ts`, with the names people have for it.

## Let Ask draw another part of a theme

Start in `app/shared/ui/theme-code/piece.ts`. Give the part a name in `parts` using its template attribute or class. `guide` reads the current clean tree. Asking for `window sidebar top rows` opens those groups together so a change can move something from one to another. A `data-keep` span refers to a whole existing part. Keep the protected slots and their ancestors out of the drawing layer.

A new button uses the action table in `ui/actions.ts`. Any button may be left out of a drawing, its action being in a menu, the keys or the command bar too; an action with no other way in goes in `STAYS` (`piece.ts`), and what people call a button goes in `called` there. Keep inputs, labels, list bindings, the window controls and the ways to reach Settings, Ask, tabs and spaces.

Use `draw_theme` with a part alone for its description, then the same part with a short name and HTML, CSS or both. List requested removals in `remove`. The window returns faults or a verdict through `ask.drawing`. The core saves its own copy as one change. Never put the code in a change's label.

Exercise a new part in `tests/theme-code.test.ts` and `tests/theme/theme-code.test.ts`. Check both lights and a failing answer with the same invented data. `ui/theme-code/measure.ts` also runs inside the audit page. Keep `look` self-contained there.

## What is checked

`tests/one-table.test.ts`, with the unit tests: no browser named in shared code, no OS asked for but where keys and words need it, nothing of one OS in the core, and every copy of a list the same. If it fails, add to the list it names instead of to its exceptions.

`tests/theme-made.test.ts`, `tests/palette.test.ts`: every value of every field draws something else, passes the checks of a theme from outside, and every color is read on every other.
