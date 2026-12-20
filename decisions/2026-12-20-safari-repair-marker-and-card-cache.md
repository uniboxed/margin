# Margin puts back only the Safari toolbars its own pin hid, only to the person's value, and split cards read their theme's look only when it changes (`feat/arcadia-library`, 2026-12-20)

This follows [With Safari bare, the toolbar on gives every split pane its own bar, and Margin puts back a toolbar Safari saved hidden](2026-12-20-safari-bare-toolbar-on-and-saved-hidden.md) and [a split's gaps show the background](2026-12-20-split-gaps-show-background.md). A code review of those commits found the bugs below.

## The repair: a marker of the pin, the person's own value

- **The bug:** `SafariBare.repair` set `TB Is Shown` to true for every pinned identifier saved hidden. It couldn't tell Safari's bad save (from Margin's launch-argument pin) from the person hiding a toolbar themselves.
- **Now** (`SafariBare.Marker`, Margin's own settings, key `MarginSafariBarePin`):
  - Each time Margin starts Safari pinned (`arguments()`), it records the pinned identifiers, the time, and each one's `TB Is Shown` as the person had it before the pin.
    - Nothing saved counts as shown (Safari's default).
    - A value saved as text is the argument's own (Safari writes a boolean). It was saved by a pinned Safari before any marker existed, so it counts as shown. That's the one form of earlier damage recognised.
    - An identifier an earlier marker still holds keeps that marker's value, since what's saved now may be the damage.
  - `repair` acts only while the marker exists, only on its identifiers, only on one saved hidden, and only back to the recorded value. A toolbar the person hid stays hidden; its text modes become numbers again.
  - The marker is cleared after a repair that read and settled every identifier it holds, written through the preferences daemon (`CFPreferencesAppSynchronize` true), with no pinned Safari running. That means after the pinned Safari quit, or before Margin starts Safari.
  - Still nothing repaired under tests. The marker logic is tested with a defaults suite and a stand-in for Safari's preferences (`repair(ids:final:defaults:preferences:)`).
- **Not done:** a `false` boolean saved by a pinned Safari before this change is indistinguishable from the person's choice, so it's left. Older builds' damage of that form needs the person to show the toolbar once in Safari.

## The repair after Safari quits now runs

- **The bug** (HostEngine `bareSweep`): the 5 s gate also held the check after quit, and `bareRan` was cleared anyway, so it usually never ran. A check asked while one was under way was dropped. Polls stop with nothing hosted, so a pinned Safari that outlived its panes was never checked.
- **Now:**
  - `bareTick`: once the last pinned Safari is gone, it checks at once, with no gate. While one runs, it checks every `bareRepairEvery`.
  - A check asked while one is under way runs as soon as that one ends (`bareRepairAgain`; the after-quit flag wins).
  - The pinned Safari's exit is heard through `HostSystem.onAppQuit` (NSWorkspace's termination notice; the test world's `quitNow`) via `appQuit` → `bareGone`.
  - While a pinned Safari runs, a timer of its own (`bareTimer`, 5 s; none under tests, where the test calls `bareTick`) keeps checking whether anything's hosted or not.
  - `safariBareRepair` now takes whether the Safari is gone, which clears the marker.
- **Before every Safari start Margin makes** (ShellHost `safariBareArguments`): the repair runs first, whatever `MarginSafariBare` says (`repairBeforeLaunch`). Damage from an earlier pinned run is put back with the flag off too. There's nothing to do (one read of Margin's settings) without a marker.
- **What `arguments()` builds from:** after the repair, each pinned configuration is read from the preferences daemon (`CFPreferencesCopyAppValue`, the same domain as the repair's writes), over the file read (`current`). The file now only says whether Safari's preferences are readable at all (Full Disk Access).

## Split cards and bands

- **Cards** (`toolbar.ts` `lookOf`):
  - Before: each `place()` (every frame of a divider drag) toggled `m-tools-card` and read `getComputedStyle` for every pane.
  - Now the pane's box-shadow and radius are cached by what they hang on:
    - the theme;
    - the system's light or dark;
    - the pane's attributes (`m-focused`);
    - the theme root's attributes: its class, `data-sidebar`, `m-appearance`, `m-space-blend-*`, and its inline style (the space's colour, a slide's blend), with the Library's offsets left out.
  - It's read again (the attribute toggled once) only on a miss.
  - A change made with no render restyles the cards at once: the root's attributes are watched (MutationObserver), and so is `prefers-color-scheme`.
  - A hidden probe `m-pane` was rejected: `split.ts` and `chrome.ts` count every `m-pane` in the page, and the theme's selectors need the real place in `m-page[m-split]`.
- **Band height** (`split.ts` `bandOf`): the stacked bar's height now follows the same rule as the top bars. It reads the root's `m-page-toolbar` mark, which `toolbar.ts` `beforeLayout` sets, using the incoming theme during a theme change and not compact on a developer site. If there's no mark, it uses the same rule (`pageBarHeight`). It's part of the layout key.
- **Gap:** `gapOf` reads the divider's layout size (`offsetWidth`/`offsetHeight`, untouched by transforms), else the computed `--m-split-gap`.
- **Pane corners** (`render.ts` `measurePaneCorners`): radii are cached per pane element by the theme root's attributes (blend and Library offsets left out), light or dark, and the pane's attributes.
- **Tests:**
  - `tests/split-view.test.ts`: the bar rule and developer sites.
  - `tests/theme/pane-toolbars.test.ts` (Arcadia and Material, WebKit and Chromium):
    - With a developer site in front, the stacked bar is as tall as the top one (40 in Arcadia).
    - A root value changed with no render restyles the cards, and they come back.
- **Not checked on the real screen:** nothing here was run in Margin.app with Safari (the screen was someone else's). Needs a manual check:
  - a toolbar hidden in Safari by the person stays hidden after a pinned run;
  - the check after Safari quits shows in the log ("as it quit").
