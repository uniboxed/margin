# Margin's own pages run without WebKit's JavaScript JIT by default, a switch in Settings › Tabs, WebKit's default kept where the switch is missing or fails (`perf/pages-jit-off`, 2026-12-09)

Tirth, after a day of the trial (2026-12-08's local `MarginOverlayJIT` defaults key): ship it, on by default, with a
switch in Settings, and keep the JIT on if the private API doesn't work.

- **What:** the one configuration Margin's pages are made from (`OverlayPages`: every window's page, picture in
  picture's, the quick windows') gets a process pool whose JIT is off, made with WebKit's private
  `_WKProcessPoolConfiguration` (docs/PRIVATE-APIS.md). One pool, so the windows still share one page process.
- **Why:** memory. Measured 2026-12-08 off screen: the page started at 99 MB instead of 113 and peaked at 121-159 MB
  instead of 214-290 between collections; in use about half (~170 MB against 300-440). The cost: Margin's scripts run
  about twice as long (a theme drawn in ~140 ms instead of ~60, a key in the palette ~11 ms instead of ~5.5). The
  trial's skipped highlights on a held ⌘⌥↓ came before #174 made a tab switch's page work cheaper (at 1,302 tabs with
  the JIT off: the update 40→28 ms, the hit walk 25→14 ms).
- **The switch:** Settings › Tabs, "Use less memory for Margin's sidebar and pages" (`saveMemory`, on unless turned
  off; Margin.app's window on the Mac only, `features.saveMemory`). A process pool is chosen before any page is made
  from it, so a change applies at Margin's next start; the field says so, and says when this start differs from the
  setting (the app lays this start's over the settings drawn as `pageJIT`, never kept). The Tabs category's line now
  says it's also how much memory Margin uses (sleeping tabs are the other half of that).
- **Fallbacks:** each step of the switch is checked (both classes, the setter and getter, the initializer's type
  encoding, the value read back, the pool made); anything missing leaves WebKit's default, the JIT on, and Settings
  shows the switch off and unavailable on that macOS. And because pages that stopped at every start would leave no
  Settings to turn it back on from: if the pages' process stops within 30 s of a page starting to load, twice in a run
  with the JIT off (one stop of every window's page counting once), Margin keeps that macOS's build
  (`MarginPagesJITOffFailed`) and starts with the JIT on there from then on, Settings saying why; a new macOS tries
  again. A stop long after a load (macOS taking memory back from a page left alone) never counts.
- **Tests:** the app's unit checks (`pagesJIT()`): the choice from the setting and a kept failure, the pool's JIT off on
  macOS 26 and later, its pages loading and running a script, the windows in one process, and the stops counted only
  as above; `tests/settings-form.test.ts` the field's states; `tests/ui-host-app.test.ts` where it's offered. The app's
  end-to-end checks run with it as the app's default (JIT off), as Margin ships.
- **Left:** the trial's `MarginOverlayJIT` defaults key is gone (Settings is the one place); a Mac that set it keeps a
  harmless leftover key.
