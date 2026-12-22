# Testing Margin

Margin is hosted only since 2026-11-16 (DECISIONS.md, "Hosted only: the overlay over Safari removed"): Margin.app's own window, Safari and other apps hosted in its page area. The app-side checks of the overlay drawn over the person's Safari windows (opening Margin into its browser, the slot, the profile handoff and its live cover, prepared layouts across full-screen Spaces, the startup splash and covers) went with it; older sections below that describe them are history.

## Windowed apps on macOS (2026-12-21)

- [ ] Open Calculator, then Phone, in Light and Dark, with Screen Recording off: the page around the app and the place of
  its three buttons have the app's own colours, with no border and no click asked. Scroll Phone's list for a while, then
  leave the pointer still over it: the colours and the button cover never go away, nothing smears into the strip below,
  and what slides under the buttons is seen around them. A right-click round the app opens no menu. Switch the system's
  appearance with each shown.
- [ ] Open and close Calculator's history (its sidebar button) several times, quickly too, in Light and Dark: the page stays
  one colour, no key is cut off as it opens, nothing of the Desktop shows past its edge. Then click Margin's Dock icon
  and do it again: the same, and Calculator takes digits with no click first.
- [ ] Drag Calculator by its title bar and by an empty spot: it stays put. Its buttons and keys work as you do.
- [ ] Split HostsMachine with Calculator, both ways round. HostsMachine fills its half. Click, type and scroll in each,
  back and forth: the screen never slides to the Desktop. Drag the divider, then collapse to each.
- [ ] Split Calculator with Phone, then with a web item opened by Margin. Try both orders, including adding
  Calculator to a live browser pane. Click and type in each pane, resize, replace a pane, collapse to the
  secondary item and restore the split. Check each app's colours stay in its own pane, the divider is clear
  and there is no second instance of the app. Try a four-pane layout and repeat after switching away.
- [ ] With a sheet open on a test document, try adding a utility. Confirm the sheet is preserved. If the new
  pane cannot be presented, the original document should stay usable. Check that leaving the split and
  quitting take Margin's backing off the Desktop and restore the original Space.
- [ ] Leave Screen Recording off and use Margin's usual Accessibility access. With Calculator quit, open it
  from Margin in a single page. Check the sidebar stays usable, the live window is centred and typing digits
  works. Switch to a web item and back twice. The result should persist. Repeat with Phone when it is safe
  to quit it, without placing a call.
- [ ] In Light and Dark appearance, look at the page around the app, the corners and the area over the window
  buttons. Verify the covered buttons don't accept clicks. Change the app's size or mode. Check for stale masks, unintended click targets and other windows
  showing through. A custom toolbar may have a different tint.
- [ ] `npm run test:screen -- --part windowed-apps` and `-- --real-apps --part real-apps-windowed` (nobody at the Mac).
- [ ] Open Calculator from a hosted full-screen app and from an empty page. No slide between Spaces, no Dock or
  menu bar over Margin, no black or blank page. No border or shadow round the app, in Light and Dark. Its own window
  edges still resize it where it can be resized. Close its row, then open it again.
- [ ] Enter digits in Calculator, then swipe to the Desktop and back, and once through Mission Control. On return
  Calculator is in the page again with the same digits, its keypad works and its row is still selected. Repeat
  three times, and after 30 seconds on a third Space.
- [ ] With two full-screen apps parked, switch between them and Calculator in every order. Neither may show over
  Calculator, and each comes back at the page's size with no jump. Quit Margin from Calculator: both return.
- [ ] With Calculator shown, press ⌘Tab to an app on the Desktop, then come back. Repeat after switching from
  Calculator to a full-screen app. The app is in front on its Desktop at once, nothing of Margin's over it, and Margin
  comes back with Calculator in its page. `npm run test:screen -- --part windowed-apps` runs this with test apps.
- [ ] Repeat the swipe with a web item and Calculator in a split. Both original windows, their sizes and the focused
  pane come back. Then choose a different row, close the split and quit. Check for a leftover backing on the Desktop,
  a stranded window or an unexpected Space switch.
- [ ] With HostsMachine running and its last window closed, open it from Margin. If the Dock switches to its
  Desktop, confirm Margin keeps the transition covered and the document opens in the selected row. Check
  that the app remains running when the row closes. Repeat with an existing full-screen document and with
  a sheet open. Margin must leave them alone. During a fresh reopen, switch to another app and stay there.
  Margin must respect the switch.

## Live split resizing across apps on macOS (2026-12-20)

- [ ] In a disposable workspace place a browser tab beside a native document. Repeat with two native apps,
  two tabs in separate hosted windows, and a fixed-size utility. Drag both ways, pause without releasing,
  then reverse and release. Text should reflow while moving and drafts, focus and window identities should
  survive. Check the 8 pt gap with a theme that uses it. Check clicks and scrolling on both sides.
- [ ] Place one pane above three on the built-in display, then on a secondary display. With the toolbar
  both on and off, drag each divider and the sidebar. Record the entire display with test content only.
  Inspect the sidebar top, the opposite edge, backdrop, rings, toolbar cards, grips and page contents together.
  Check for a translated panel, duplicate seams, other windows showing through and pauses in a moving clock.
  Count visible movements and long pauses separately from successful placements in the log.
- [ ] Release during a quick reversal and immediately start a second drag. Switch Spaces, change displays
  and cancel an app sheet between drags. Check that Margin stays in its Space, the backing stays below the
  apps, all controls work again and a closed or replaced window never receives a delayed resize.

## Resizing and restoring Safari splits on macOS (2026-12-20)

- [ ] Restore one Safari pane above three, with the page toolbar off. Check the gap between rows stays at the theme's
  divider width as each pane appears. Only the new panes should show loaders. Watch for any glimpse of the Desktop.
- [ ] Drag the horizontal divider slowly, reverse quickly, then release at a different height. Repeat with a column
  divider and the sidebar. Check the gap, corners, and a narrow pane beside a wider one. Use a responsive page
  and a playing video or a clock in different panes. Before releasing the pointer, check that the text rewraps,
  the video or clock keeps moving, and the panes reach the pointer when it pauses. Check for a flash of another
  pane or a gap when reversing. On release, click and scroll in every pane, including the focused one.
- [ ] Try a very short drag, immediate second drag, and a drag back to the starting size. Switch tabs and full-screen
  Spaces. Check for any lagging pane or clicks going to the previous layout. Confirm that resize diagnostics
  report live window placements and no page pictures requested by the gesture.
- [ ] Repeat with a native app beside Safari and with the page toolbar on. Check live resizing and release. Open
  Print and Save, then cancel each. Check the sheet and the rest of the split stay usable.
- [ ] If Mission Control already shows an empty Space after a window closed, reopen Margin. Once a page appears,
  background cleanup must never switch away from it. An empty Space may remain if Margin cannot cover the transition.

## Chrome and Edge hosted on the Mac (2026-12-18)

decisions/2026-12-18-mac-chromium-hosting.md, decisions/2026-12-18-browser-settings.md. Needs the person's OK: it
installs Margin (`npm run safari` quits Margin and every app it opened) and starts and quits Chrome and Edge. Margin's
log: `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'`.

**Set up:** quit Chrome and Edge. `npm run safari`. Load `dist/chromium` unpacked in each (`chrome://extensions`,
Developer mode; its ID `njeebbcmlenfopaecfbphgcfihbdmkec`), then quit them again. In each, View › Always Show Toolbar
in Full Screen: try once on, then off.

- [ ] Settings › Browser: Safari, Google Chrome and Microsoft Edge listed (one not installed says so and can't be
  chosen). Each installed Chromium browser's rows: registered ✓, Margin added and on ✓, the toolbar row as its menu
  item is, open outside Margin ✓ (quit), linked "links when Margin opens it". Turn Margin off in Chrome: the row says
  so (after Margin comes back in front) and Open Chrome's Extensions page opens it. Delete
  `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.unibox.margin.json`: the row says not
  registered; Register puts it back (the row turns ✓ within 3 s).
- [ ] Choose Chrome. Open a new tab (⌘T, an address): the log says `chrome's copy linked … after it was asked`, then
  `chrome:p…@<item>: shown`. Chrome started with no window of its own and no Dock icon; **no Chrome toolbar, tab strip
  or address field is ever seen** over the page: at the open, on switching to another Chrome item and back, with the
  pointer at the top edge of the screen over the page, after a reload. With Always Show Toolbar on, Settings says ✗ and
  the toolbar shows (the known cost).
- [ ] Navigation from Margin: back, forward (the toolbar's buttons, ⌘[ ⌘], the swipe), reload (⌘R), an address and a
  search typed in Margin's bar, ⌘L, a link clicked, a link that opens a new tab (its own item and window), a page's
  `window.open` popup (where it lands, and whether a toolbar shows on it: note it).
- [ ] Margin's keys over a Chrome page: ⌘T, ⌘W, ⌘1–9, ⌘D, ⌘L; ⌘P opens Chrome's own print preview in the page.
- [ ] Three or more Chrome items, switching between them fast: only windows move, never a tab change in one.
- [ ] Quit Margin (Quit with Margin): Chrome, started by Margin, quits with it; with Chrome opened by hand before,
  Margin's show says it's open outside Margin, Settings › Browser's Quit Chrome quits it, and the next show starts it.
- [ ] The same with Edge, and back to Safari: a Safari item still opens as it did (Safari's behaviour unchanged).

## Safari launch and theme switching (2026-12-15)

- [ ] With Safari closed, resume a web item. Compare the start of the full-screen slide, Safari launch,
  extension connection, first window and first usable tab in the log. Check the window stays inside
  Margin and there is only one launch. Repeat with a restored full-screen Safari window.
- [ ] In a disposable Safari profile with an ordinary restored page, leave any site access question
  unanswered. Check that Margin never clicks it, quits that Safari process, or closes the window
  carrying the question. If no panel appears, look for a short message in the requesting Margin
  window. Try again after answering in Safari. Check that the new tab is usable and has the right keys.
- [ ] Update the extension with an open page and an unsaved draft. Check that a hosted page still
  responds to Margin, the draft survives and a separate Safari window keeps its own shortcuts.
- [ ] Switch to Settings during startup. Check that an unused launch exits. Reopen with Settings
  selected, then with Safari already running outside Margin. Check the outside windows stay untouched.
- [ ] Switch between spaces with different themes, including Settings, a split and a hosted page.
  Try Fade, Circle, Off, Reduce Motion and one longer effect. Interrupt a fade with another switch.
  Check that the final toolbar, page, active row and hit targets agree and no old layer remains.
- [ ] Lift after a fast swipe, then try consecutive swipes and reverse direction. Check the last selected
  theme appears promptly after landing without replacing the sidebar while fingers are still moving.

## Independent window hosting prototype (2026-12-14)

Run the [display 1 lab](tools/hosting-lab/README.md) separately on a test desktop. Its automatic
checks use window metadata and directed keys. The following need a live review before rollout.

- [ ] Run `tools/hosting-lab/run.sh --joined-return` on an idle primary display. Confirm the
  shell stays frontmost, the child regains its original desktop frame, the temporary Space
  disappears and both displays return to their starting selections after cleanup.
- [ ] Run `tools/hosting-lab/run.sh --exchange` separately. Verify 20 handoffs with the
  page and title strip receiving input and both test apps released. This control needs one
  occupied background Space. Count it when comparing against the single-Space goal.
- [ ] Compare the same native switches with and without `MARGIN_OBSERVE_PRESENTATIONS=1` on
  launch. Check for a presentation disagreement in diagnostics. Confirm identical writes,
  stable input through rapid reversals, and safe handling of a save prompt and a display change.
- [ ] Watch the first visible frame, switch to a smaller document, drag and resize. Check for
  an exposed old edge, blank frame or detached toolbar. Click all four page corners.
- [ ] With a second independent window open, overlap, minimize, restore and quit the first.
  Verify the other document stays usable. Repeat with a sheet, an external app and a browser profile.
- [ ] On a dedicated setup, check Mission Control previews and selection during hosting and after
  release, including a host crash. Look for empty Spaces or focus bouncing back to Margin.
  Repeat across the [OS, display and performance matrix](docs/MACOS-HOSTING-PLAN.md#release-matrix).

## Arcadia pointer movement and command bar (2026-12-13)

Use a test Space and disposable tabs. The automated checks in `tests/theme/steady-controls.test.ts`
run off screen. Check these interactions on the Mac when a live review is appropriate.

- [ ] Drag a tab slowly across Clear, out over the page and back. Cancel with Escape. Repeat and
  drop between two tabs. Clear and the divider stay still. Only one insertion line should appear.
- [ ] With the hosted page focused, sweep across adjacent tabs, the + menu and a right-click menu
  on a high-refresh display. Repeat with Margin focused. Check for gaps and two simultaneous
  highlights. Rest on the sidebar toggle to see its configured shortcut. Move off to dismiss it.
- [ ] Open the command bar, scroll down, then quickly type and backspace through `github`. The
  homepage should be among the first four choices. With online suggestions off, also try `jupyter`.
  With them on, check the selection after a delayed answer and try a composing input method.
- [ ] Check the site panel in light, dark and automatic appearance with a pin, then without one.
  Check a narrow window and Developer Mode. The usable controls remain reachable. Disabled tools
  must not send commands. Try keyboard navigation in a submenu and cancel a confirmation.
- [ ] Repeat with Reduce Motion. Check frame intervals during a sweep and confirm that idle CPU
  returns to baseline after the pointer stops. Compare memory after repeatedly closing the panels.

## Arcadia and the other built-in themes (2026-12-11)

Run `node --test --test-concurrency=1 tests/theme/{easels,nested-indent,peek-card,quick-bar,pip}.test.ts`.
For the hand checks use a test library in Margin.app on macOS with Safari hosted.

1. In Arcadia, use **+ → New Easel**. Name it, sketch, undo and redo, add the current tab and drag a note.
   Pan away, press the zoom percentage to fit the board, choose Done and relaunch. Find it in **Library → Easels**.
   Open the same board in two windows, edit each in turn and check the second offers Save a Copy.
2. Preview the saved link. Pick another space with the arrow beside Open in Space and verify the tab lands there.
   Repeat with the other themes using **View Easels** in the command bar. Check light and dark, a narrow window,
   Escape, editing with the keyboard, and that the hosted page gets focus back after Done.
3. Right-click a closed folder and make a subfolder. Give it an icon, move it, change themes and restore Default
   Folder. In Arcadia fold the pins from the space title, switch spaces and return. Creating a folder reveals it.
4. With Margin in the background, open the same outside link twice. Check the second press raises the same quick
   window without a reload. Navigate away and repeat. The new link should leave that page alone. Copy its link
   and use the space menu to promote the tab.
5. Start picture in picture on a playing video. Drag the scrubber beyond either end, release, minimize and restore
   from the edge. Check the source title brings its tab forward and the play, mute and close controls still work.
   Cycle the rate from 0.5× to 2× and confirm the scrubber and the source page stay in step.
6. Create an Easel from a folder with a folded subfolder. Verify every saved web link appears. Add an image
   from the file picker, drop one, paste a screenshot and draw a shape. Export both formats, cancel a save,
   reopen the files offline and check the full note text and clickable links in the web page.
7. Use the address sliders in Arcadia or **Edit Site Boost** in any theme. Set a color, typeface and page size.
   Reopen the page, then check a subdomain and a window outside Margin. Only the chosen site inside Margin
   should change. Disable and remove the rule. Check that the page regains its original appearance.
8. Type part of a pin name in Quick Tab. Choose a result by arrow and Return and again with the pointer.
   Open a preview in Split View and check the new pane is next to its opener. Verify a refused split leaves
   the preview in place. Check Archive search with the seven-day filter and return to All time.

9. Launch with an explicitly empty `MARGIN_WORKSPACE_URL`, open **Boost Gallery**, try Paperback, copy its code and use it on a second site.
   Verify the site stays unchanged until Save Boost. Community and Share should explain that sharing is off.
10. Start the local [workspace service](cloud/workspace/README.md) and use the same URL in two Mac windows. Share a
    copy of an Easel and paste the invite in **View Easels → Join**. Move a card in one window and type in the
    other. Check both changes arrive. Edit the same text at once and recover a separate copy. Stop sharing,
    check the link no longer works and reopen the local original. Publish a Boost and try it from Community.
11. Play a video and a song in hosted tabs. Click an explicit download link and cancel the transfer. Search
    **Media History** and **Downloads**, preview the source, switch off Keep history and clear it. Check that
    unrelated Safari windows never appear. Choose a test folder containing images, files and partial downloads.
    Reveal a completed file in Finder, refresh after moving it and disconnect. Check that files are untouched.

The 2026-12-11 live Mac check used a signed test copy, a separate library, a loopback page and a hosted Safari
window. The app's development hooks opened Media, Downloads, Boost Gallery and Easels, checked each panel was
open and dismissed it. Safari remained on screen and regained input after each dismissal. This exercised the
window and panel handoff. Native file dialogs, Finder, floating video and capture from real browsing still
need the hand checks above. The installed copy was restored.

## Automated (cloud / any machine with Node 22)

**GitHub CI** runs the affected checks on each pull request and again on the proposed merge in the queue.
On a push to `main`, look in **What changed** for a link to the successful queue run. CI skips duplicate
test jobs only when that run covered the same commit and previous `main` revision. A direct push without a
match, an unavailable lookup or a different base gets the normal test plan. The small planning and
`CI result` jobs still appear. Use **Run workflow** on CI to run everything again. The nightly suite and
the separate release workflow are independent of this lookup.

```sh
npm run test:quick  # before each commit: light, the build, type checks and the unit tests a change reaches (about a minute)
npm run gate        # once, before merging to main: every suite below, in order (about 10-15 min)
npm test            # unit tests: node --test tests/*.test.js
npm run test:e2e    # builds dist/, then the e2e suite: headless Chromium and WebKit, two files at a time
```

**The quick tier** (`scripts/quick-test.mts`) compares the branch with `main` (its commits since it left `main`, plus anything staged, unstaged or untracked). It always runs the build and the type check. Since 2026-12-04 it's **light** by default: it runs only the first two kinds below (the unit tests) and lists the heavy parts the change reaches as left to CI, which runs them once on the same Mac's runner (`decisions/2026-12-04-light-quick-tests.md`). `--full` runs everything below here; `--theme`, `--swift`, `--rust` and `--e2e` add one heavy part (to reproduce a CI failure). It runs:
- the JS tests whose imports reach a changed file, followed through every relative import;
- the tests that name a changed theme, page or fixture file;
- every theme test when a theme or the UI runtime changed (two at a time: more made the drag tests flaky);
- the Swift unit checks when `app/platforms/macos/shell`, `app/platforms/macos/startup` or `tools/app-tests` changed (compiled on every core);
- any e2e file that itself changed.

At the end it lists what only the gate runs: the e2e suite, the WebKit host, the app's e2e checks. Options:
- `--dry`: the plan only;
- `--files a b …`: these files instead of git's;
- `--base REF`: compare with REF instead of `main`;
- `--all`: every quick test.

Measured on 2026-11-07: a shared JS module 29 s, a Swift file (with its recompile) 36 s, a theme's CSS 50 s, a doc nothing but the build and type check.

## Waiting

One rule for every TypeScript test (unit, theme, e2e), in `tests/support/wait.ts`: **wait on a condition or an event,
never for a fixed time and then act.** Real time passes only through `elapse(ms, why)`, and every timeout of a wait for
what does come is scaled for slow machines by `MARGIN_E2E_SLOW` (GitHub-hosted runners: 3; a real Mac: 1).

- `until(check, { timeout = 5000, interval = 20, what })`: checks until `check` gives something truthy and resolves with
  it; on timeout it throws, naming `what` and the scaled timeout.
- `untilOr(check, opts)`: the same, giving `false` on timeout: only where the test goes on, or asserts the result
  itself, when the condition never came.
- `eventually(assertion, { timeout = 3000, interval = 30 })`: retries a throwing assertion until it passes; on timeout
  it throws the last error.
- `elapse(ms, why)`: real time on purpose, never scaled: a timer under test, a fake's own latency, a deliberate
  "nothing happens within N ms" check. `why` is required; `'unexamined: was a fixed wait'` marks the old fixed waits
  still to be turned into conditions.
- `tick()`: yields once (what's queued runs: promise jobs, a due zero timer).
- `SLOW`, `scaled(ms)`: the factor and a timeout scaled by it (a Playwright wait: `{ timeout: scaled(3000) }`).
- `tests/support/frames.ts` `frames(page, n = 2)`: waits for a page's animation frames from Node.

A page's own code (inside `page.evaluate`, the theme harness) can't import the module; it waits on frames or its own
events. `tests/wait-rule.test.ts` keeps the rule: a test file that defines its own sleep, until or eventually, awaits a
bare timer (`new Promise((r) => setTimeout(r, ms))`) or reads `MARGIN_E2E_SLOW` itself fails it; so does a file with
more Playwright `waitForTimeout(` calls than `tests/wait-rule-baseline.json` allows, or fewer (lower the baseline:
the count only goes down).

## Motion and behaviour

**A slow frame never fails a behaviour test.** A loaded machine (a busy Mac, a CI runner) draws late, so anything that
judges motion or timing lives in its own **motion check**, apart from the behaviour test it came from; the behaviour test
keeps only outcomes: the end state, the classes, what's shown, the timing values the theme declares (read from styles or
an animation's `getTiming()`: not real time), and per-frame invariants a dropped frame can't break (never back, every
frame cut where the card is). A motion check is frame pacing, a slide's frame count or duration, a frame caught
mid-slide, a frame drawn part of the way, a wall-clock budget, a timer's upper bound on a real clock. No claim is
dropped: each timing claim is a motion check.

- TypeScript: `tests/support/motion.ts` `motion(t, name, fn)` runs `fn` as the subtest `motion: <name>`. Prefer reading
  the data during the behaviour test's own run and asserting on it inside `fn` (no extra run). A read that only makes
  sense mid-animation goes inside the motion check; the behaviour test asserts the end, or reads what was set in the
  task that set it (a `page.evaluate` that dispatches and reads in one go).
- Swift: `motion(label, ok, detail)` beside `check` in tools/app-tests/e2e.swift and
  app/platforms/macos/shell/tests/tests.swift.
- `MARGIN_MOTION`: `judge` (a failing motion check fails) or `log` (it runs; a failure prints `motion (logged, not
  judged): <name>: <message>`, the test's diagnostic and the job's summary under GitHub Actions, and passes). Unset:
  `judge` without `CI` (a person's Mac: `npm run gate`, `npm run test:quick`), `log` with it. CI sets `log` on every pull
  request, push and merge queue, and `judge` on the nightly run on our own Mac (`.github/workflows/ci.yml`). Anything
  else is an error.

Everything below "The e2e suite" is **manual, in Safari on macOS**. The automated tests prove the extension and the overlay work in Chromium and WebKit, against a stand-in Margin.app. `npm run test:webkit` and `npm run test:app` cover the extension on WebKit's own engine and the real app, off screen: the WebKit host's window stays at −20000, −20000 for the whole run, never on a display (until 2026-11-06 AppKit moved it to the top left of the main display, in front of your windows). Sections marked superseded test what Margin 2 removed: they're kept as history.

## The e2e suite

`tests/e2e/`. Since 2026-12-02 (the TS copy's retirement, step f2: DECISIONS.md) the old overlay suite is gone: its
stand-in Margin.app (`tests/e2e/harness/`: the shell, the native messaging relay, the seeding) and the files that drove
the copy's own spaces, tabs, palette, sleep, data sync and the overlay in each theme. What those checked that people
still have is checked elsewhere: margin-core's Rust tests (the library's rules, the data merge's vectors), the theme
suite (`npm run test:theme`: each theme's rows, palette, notices), the unit tests (site icons, gestures, the link), and
the Mac app's own (`npm run test:app`, `npm run test:webkit`). What runs:

- **The pages:** a local site of 20 realistic pages on 17 made-up `.test` sites (`tests/e2e/site/`). Nothing leaves the machine: other hosts don't resolve, and search engines are answered locally.

How to run it:

- `npm run test:e2e`: the build, then every file, two at a time.
- One file: `node scripts/build.ts && node --test tests/e2e/chrome-build.test.ts`.
- One test: add `--test-name-pattern="..."`.
- Headless only. Nothing shows on screen. Never run `playwright install`.
- Screenshots go to `$MARGIN_E2E_SHOTS/<file>-<test>/` (default `$TMPDIR/margin-e2e-shots`), never the repo (`tests/e2e/build-helpers.ts`).
- `node tests/e2e/site/shoot.mts [dir]` photographs every page of the test site.

What each file covers:

| File | What |
|---|---|
| `chrome-build` | the Chrome build on its own |
| `chromium-relay` | Chrome's and Edge's copy linked through the real connector to a stand-in app: the link, the state mirror (`snapshot`, `delta`, the windows) |
| `chromium-hosted` | Chrome and Edge hosted like Safari: a window made for an item, the item shown, its picture, full screen, closed |
| `site` | the test site itself |

Tests marked `todo` found a product bug: they stay in, failing, until it's fixed. `DECISIONS.md` lists them.

What the suite can't see (covered by `npm run test:app` and `npm run test:webkit`):

- the window server, Spaces, pointer pass-through and the app's hot keys;
- WebKit's own extension engine, Safari reloading Margin, tab ids changing on a relaunch;
- the app's data files and the real Swift link.

## The real-screen suite (2026-11-17)

`npm run test:screen` (tools/screen-tests/README.md): Margin hosting the behaviour test app, Chameleon, on the real window server, one scenario per behaviour class of docs/HOSTING-CORE.md plus check10's steps; opt-in, the person's own apps (`-- --real-apps`). Required before every install; never in CI. It refuses to start unless the Mac has been idle 180 s and isn't locked, prints its whole plan first, stops at the first sign of the person and puts everything back (Margin's defaults, the test apps removed, the starting Space). `-- --dry-run` prints the plan and touches nothing. Each part runs under a hard 10-minute limit; all the Chameleon parts take about half an hour. Many behaviour scenarios fail against today's engine: that's the baseline the reconciler turns green. Rule: a real-screen bug isn't fixed until its behaviour class exists in Chameleon, the stand-in world (`app/platforms/macos/shell/tests/behaviour-world.swift`) and the suite, and the suite fails without the fix. The behaviour scenarios are defined once for both worlds, in `tools/screen-tests/apps/Chameleon/BehaviourScenarios.swift`: one added there is played by the real-screen suite and by the off-screen stand-in tests (`host-behaviour-tests.swift`, `tools/app-tests/run.sh unit`) alike.

### Following native full-screen apps on Mac

- [ ] On macOS 27.3 or later run `npm run test:screen -- --part app-relaunch` on an idle Mac.
  The first quit should release the shell and test document. On relaunch check that
  the test app and controls come back together. After the second quit compare the
  starting Space lists and selections on both displays and check for placeholders.
- [ ] On macOS 27.3 or later run `npm run test:screen -- --part app-switching` on an idle Mac.
  Check that three Chameleon documents occupy separate Spaces and selecting each one
  brings its exact tab and the controls together, with the app still receiving keys.
  Close the middle app while it is parked. Check the selection and input again, then
  switch both ways between the remaining apps.
- [ ] With a disposable app that restores a full-screen document, repeat the launch with
  and without a sheet attached to that document. Check that Margin reuses the original
  Space only after the sheet is gone. Leave the sheet pending and select another tab.
  Verify the prompt stays unanswered, the app stays open, and Margin leaves focus alone.
- [ ] Launch two full-screen-capable apps from different Margin Spaces in one Margin window.
  Switch between their actual thumbnails in Mission Control, swipe between them, then select
  the Margin thumbnail. Check the sidebar selection, toolbar and keyboard focus. The last
  selection should stay on Margin until you choose a tab or press the return card.
- [ ] Repeat with the toolbar off and the sidebar on the right. Resize it, open a split,
  return to a desktop window and quit. Check for gaps, stranded panels or changed insets.
  Leave a second display and an unrelated document open and verify both keep their placement.

### Starting hosted apps on Mac

- [ ] With two displays using separate Spaces, put an unrelated app full screen on display 2
  and start on display 1. Run `npm run test:screen -- --part app-displays` on an idle Mac.
  The test document should open on display 2, appear in Margin on display 1 on the first
  selection and leave the other full-screen window and its Space unchanged. Confirm the
  launch position is restored on close. Repeat with a desktop on display 2.
- [ ] Block placement briefly with a startup prompt. Retry the same document after dismissing
  it. A second document, an unrelated launch or a different window must stay outside.
- [ ] With a hosted app or Safari focused, press × on a tab, move slightly within the button and release.
  Just that tab should close. Repeat over a background tab. Drag off × onto the title before releasing and
  check neither tab closes or switches. Compare closing a selected tab with ⌘W.
- [ ] With a page toolbar, open a resizable app from a cold start, then close and reopen it.
  Check the whole title row and controls on the built-in and external displays. Resize the sidebar.
- [ ] From a project chooser or splash, open a temporary document. Check it fills the page without a second selection.
- [ ] Leave a first-run question up for 15 seconds. Check the app has the keys and the question stays visible.
  Answer it and check the first document lands in the page. On a separate run switch away while the alert is up.
  The question must remain unanswered and its app must stay open.
- [ ] Check an app started separately goes back to its desktop when its Margin row closes. Keep any second document
  and background service running. Check a fixed-size app stays inside the page at its supported size.
- [ ] Quit the last hosted app from its own menu, then quit Margin. Check Mission Control for an empty full-screen Space.

### Page toolbar in Safari on Mac

- [ ] In a profile that has used YouTube, enter `youtube.com` in the palette for a new tab, then in an
  existing tab's address field. Repeat with the site already open. Check the homepage loads and no HTML
  file appears in Downloads. Check a video link with a timestamp still opens at the requested time.
- [ ] With the sidebar pinned, turn the page toolbar on and off, then enter and exit Developer Mode. Check that the sidebar toggle stays at the same spot in the sidebar header, appears only once and works after revealing an auto-hidden sidebar. Try both sides and a narrow window.
- [ ] In Arcadia, enable the page toolbar and alternate between light, dark and saturated sites. Check the link and domain stay centered with pins on either side, the text stays readable and a site changing its colors leaves Site controls open. Try a page with no declared or solid top color under Light, Dark and Auto.
- [ ] Enable Developer Mode for just one of those sites. Check the striped bar shows the Space color, protocol icon and full URL. Edit the Space background, switch to another site and return. Check the page meets the bar through both height changes, including in a split.

- [ ] With a contrasting page and Space background, open Library by clicking and with a short trackpad swipe. Watch the far edge as the page leaves the window. The rounded frame should give way directly to the page, with no flash below the toolbar. Check the right edge for a left sidebar, then the left edge for a right sidebar. Repeat with the toolbar off.
- [ ] With a contrasting space background, open Library, expand Spaces, then close and reverse midway. The toolbar and page should travel together without a stripe of background between them. Check both sidebar sides, a split and Settings. The page should meet the toolbar with square upper corners and keep its rounded bottom corners. Turn the toolbar off and check that the top corners return.

- [ ] With the page toolbar on, switch between Spaces with different themes, sidebar sides and widths. Use both a click and a swipe. Watch both ends of the bar and its join with the page through the switch. The bar should travel with the page, stay readable and take the new theme's styling. Try a gradient background, light to dark and Reduce Motion.
- [ ] Swipe from a dark site with a centered domain to Settings in Pixel, then back. The Settings address and bordered field should appear together. The site should return with its centered domain and site tint, without a light full URL flashing first. Watch for a second resize as the sidebar lands. Reverse mid-swipe, then repeat with a Developer Mode site and another profile's pinned extension. Check the buttons belong to the visible tab and respond once.
- [ ] Start with the sidebar. Turn on **Show toolbar above the page** under Settings › Appearance. Change themes and sidebar sides, hide the sidebar, resize a split and open Find and Print. Check the page starts below the bar and the print sheet receives clicks.
- [ ] Switch between a website, a native app, Settings and New Tab. The bar should keep its height with the current address, no leftover site color or website controls on other views, and no overlap during loading or restore. Turn the preference off from Settings and check that the page reclaims the space immediately.
- [ ] Leave Settings selected in a second Space. Switch there from a website and from an app by click and swipe. The form and `margin://settings` should appear together, with no launcher or loader in between. Click a category immediately, reverse quickly, and repeat with different themes and Reduce Motion. Check the outgoing app never gets the click and the returning page has no leftover Settings controls.
- [ ] Swipe from a site to Settings in a Space with a different built-in theme. The destination form should already be visible as the sidebar settles. Check that the theme picker names the destination. Open Tabs immediately, scroll and type in the never-sleep list. The category, scroll, focus and draft should survive the end of the slide. Undo the test edit. Reverse before landing and check the website takes input again.
- [ ] Leave Settings selected in both Spaces, with different themes and opposite sidebar sides. Choose Browsing and swipe back and forth. Check the form and address stay visible through the slide, the same category takes input when the new theme appears, and a quick reversal never shows a blank background or changes a setting.
- [ ] Click a local address or press ⌘L. Check the whole address is selected. Copy it and open it from the command bar. Try `margin://settings`, `margin://newtab`, `margin://newspace` and `app://notes`. With two apps of the same name, check that each full address opens its own app and the short address waits for a choice.
- [ ] Open a site with a solid header. Change its light/dark setting, follow a same-site link, return, and switch to another site and back. Watch for a delayed color change or a flash of another site's color. A site without a usable color should use the current appearance. Repeat in Developer Mode and check the Space background stays in place.
- [ ] Turn the global setting off. Use Site controls to enable Developer Mode for one host. Check its full URL, Inspector and Console, switch to a subdomain and back, then turn it off. A fresh localhost should stay in the sidebar. With Safari developer features off, expect guidance and no preference changes.
- [ ] Copy a screenshot from a focused split pane and paste it into Preview. Check the correct viewport, with no sidebar or other pane. Switch tabs during capture and check the old image is discarded.
- [ ] Open Site permissions. Verify Safari shows the current site. Open Extensions, pin an exposed extension, switch profiles and back, then unpin it. Check an extension removed from Safari can be unpinned and that an unavailable command gives guidance without a new access request.

## Track 2 — Arc/Dia Feature Suite (2026-11-20)

Manual verification checklist in real Safari + Margin.app (automated unit, Rust, security, theme, and headless E2E suites verify model/state/view-model/UI/layout logic; real macOS window hosting, the mini player in real Safari pages, and Safari Web Extension behavior require manual verification):

- [ ] **M2.1 QoL & Shortcuts:** Press `⇧⌘C` on any web page → URL copied to clipboard and a `"Copied URL"` toast pill fades in/out. Press `⌘L` → palette opens pre-filled and selected with the current URL. Press `⌘D` → toggles pin. Press `⇧⌘T` → reopens last archived tab. Press `⌃1`–`⌃9` → jumps to Spaces 1–9; `⌘1`–`⌘9` → jumps to Favorites then Pins then Today tabs. Right-click a tab → Mute/Unmute, Duplicate, and Unload (Sleep) work cleanly.
- [ ] **M2.2 Sticky Pins, Inline Rename & Nested Folders:** Open a pinned tab and click a link to a subpage → tab stays bound to the pin row (does not jump to Today), shows a drifted reset button (`pin.reset`), and clicking reset navigates back to the pinned root URL. Closing a sticky pinned tab unloads it without archiving it. Double-click or choose Rename on a tab/pin → custom title persists across reloads. Create subfolders up to 4 levels deep (`depth` 0–3); verify depth 5 is refused and drag-and-drop rejects cycles.
- [ ] **M2.3 Favorites Grid:** Add up to 12 web tabs and macOS apps to Favorites via context menu or dragging into the Favorites grid. Switch Spaces → global Favorites remain fixed above Space swipes. Switch Settings → Tabs → Favorites scope to `Per-profile` and confirm per-profile filtering. `⌘1`–`⌘9` jumps to Favorites first.
- [ ] **M2.4 Background Mini Player (Safari tabs in Margin.app):** In a Margin window, play audio/video in a web item (YouTube, YouTube Music, Spotify Web, SoundCloud), then show another item (a web item or a Mac app) → the mini player appears in the sidebar with the title, artist and artwork (the page's Media Session artwork; the site icon or a letter while it loads, or when Safari won't let the copy read it); returning to the playing item hides it. Play/Pause, Mute and the title (shows the item) work on every site; Next and Previous where the site has its own Next/Previous buttons (Previous otherwise restarts the track). Pause from the mini player → it stays (paused) for 30 s, then goes. Close the playing item, or navigate it to another site → the mini player goes at once. Quit and reopen Safari (tab ids change) and update Margin with media playing → the mini player comes back once the page plays (or at once after an update, as the content script is put in again). Media inside a frame (an embedded player) or an `Audio()` never put in the page: shown from Safari's `audible` (the tab's title), Play/Pause may do nothing there. Check that the Safari copy has the "Allow on every website" permission for artwork from other sites. Hosted Mac apps (Spotify, Music) in the mini player: later (MediaRemote is closed to third parties since macOS 15.4), not part of this check.
- [ ] **M2.5 The preview card and Quick Tab (Margin.app, real Safari; DECISIONS.md "Peek and Little Arc in Margin.app", their first names).** Auto-preview is on by default on this branch. Watch Margin's log alongside: `/usr/bin/log show --predicate 'process == "Margin"' --last 5m --style compact | grep -E "Preview|Quick Tab|layout:|card"`.
  - [ ] **Shift+click a link** in a web item → the page area dims (the item still visible through it), the card scales in (≈150 ms) with its bar; the first time, its page area shows a spinner until Safari's card window is in place, then the page shows through, exactly inside the card frame (no gap, no Safari toolbar showing). Log: `Peek asked by a page: shown`, `Safari window N made for hosting (its card)`, `layout: 2 item(s) shown`. Nothing of the page card's own loader ever covers the item under the card.
  - [ ] Shift+click the same kind of link again after closing → the card comes back fast (no new window: no `made for hosting (its card)` line), the item under it never flickers or reloads.
  - [ ] **Auto-preview:** in a pinned tab or a favorite, click a link to another site → card; a link to the same site → navigates as usual; a Google/Apple/Microsoft sign-in link → navigates as usual (never a card). A link the page handles itself (Gmail's message list, a menu, a range selection with Shift) works as before. In a Safari window of your own (not Margin's) nothing is intercepted.
  - [ ] **Not drawn by Margin:** quit Margin.app and Shift+click in Safari → nothing intercepted (Safari's own Shift+click: Reading List). Back in Margin, a link in a window Margin doesn't host (a Safari window of your own) → Safari's own behaviour, at most a ½ s pause the first time (the app refuses: log `Peek asked by a page: refused (not a window Margin hosts)`), then the link opens once (a `target=_blank` one in a new tab).
  - [ ] **Bar:** Back, Forward (the card's own history), Copy URL (toast; paste it), the host text follows navigation inside the card, Open in Space (Expand: the page becomes the space's tab in the sidebar, shown as the main page, logged in still, same scroll; the card goes; log `Peek: expanded into item`), ✕ closes (reverse animation, then gone; log `Peek: the card closed (its close)`).
  - [ ] **Close every way:** Esc in the card's page (not while typing in a field there; a page that uses Esc itself, e.g. a lightbox, keeps it), ⌘W while the card has the keys (closes the card, never the item under it: check the sidebar still has it), a click on the dimmed area around the card. After each, typing goes to the item under it again.
  - [ ] **⌘↩** in the card's page (not in a field) expands it.
  - [ ] **Keys/focus:** with the card open, type in the card's page (keys reach it); open the palette (⌘T) and Esc it → the keys come back to the card, not the item under it.
  - [ ] **Attached to its opener:** with a card open, pick another item in the sidebar → the card goes (no animation glitch), the other item shows alone; pick the first item again → the card is back with its page as it was. Pick an item in another space and come back → same.
  - [ ] **A new tab inside the card** (a `target=_blank` link in the card's page) → the card shows that page (no extra Safari tab shows up anywhere).
  - [ ] **Quick Tab (⌥⌘N):** the card's field appears over the item, focused; type an address → Return → the card loads it; type words → a search with Safari's engine; Esc or a click outside closes the field. With nothing hosted (the launcher), ⌥⌘N then an address → it opens as the space's new tab (decided: there's no page under a card there).
  - [ ] **Look:** all five themes (Settings → Appearance), light and dark: the bar drawn in the theme, the dim over the page area only (not over the sidebar), the card's corners; Reduce Motion (System Settings → Accessibility → Display) → a fade only.
  - [ ] **Its window:** never Safari's empty new-tab page with its toolbar down in the card; Safari's own full-screen toolbar of the card window never shows over the page or moves (log: no `park strip` for it; `host: … its full-screen toolbar` lines only). Leave the card closed 15 minutes → its Safari window is closed (log `the card window unused for 15 minutes: closed`); quitting the item's Safari window (closing its last tab from Safari) closes the card window too.
  - [ ] **Resize:** with the card open, drag the sidebar's edge or change theme → the card's window follows its new place (or is placed once the drag ends).
  - [ ] **Over a split (M2.7):** in a split of a web page and an app, Shift+click a link in the web pane → the card over both panes, both still visible (dimmed) at their places; ⌘W → only the card closes, the split stays with the pane that had the keys focused; open it again and drag the sidebar's edge → the panes and the card all land at their new places; click the dim → the card goes, the split stays. Log: `layout: 3 item(s) shown`, then `layout: 2 item(s) shown`.
  - [ ] **Card over a split, the card window's FIRST open (fix/screen-card):** quit Safari's card window first (or start fresh); a STACKED split [web page (main), Notes below], main focused; Shift+click a link in main → the card's page shows the linked page only (never main's page in its top half), no dark stripe across it where the panes meet, and with the pointer left still where it was (just above the card's page, under its bar) no Safari tooltip ("Tab Group picker") appears. Window server order (front to back) must have the card's window and its toolbar above main's. A line `focused, not in front of the other visible hosts once fronted … raised again` in the log means a raise didn't take (say so). Then add a third pane (Add to Split View): its window in front, its own band above it, the keys in it.
- [ ] **M2.6 Link Rules:** Right-click a tab → `Always Open <host> in This Space` adds a link rule. Open a link matching that host from another Space → tab auto-routes and switches to the target Space. Edit/disable/remove rules in library/settings.
- [ ] **Live page resize in a hosted Safari tile.** Use a Google results tab and a page with wrapping text.
  Drag the sidebar slowly and quickly on both sides, reverse direction, then release. Check the divider between
  two tabs side by side and stacked. The page should change size during the drag, keep its text scale and end
  aligned with the frame. Try a link at each edge. Switch between two spaces with different page widths in both
  directions, including a second switch before the first finishes. Watch for a dark strip, repeated flicker or a
  final jump. Try Reduce Motion too. Check that CPU settles after release and memory stays stable over repeated runs.
  Compare the page's own changes with the window bounds in Margin's `host: live resize` log.
- [ ] **M2.7 Split View in Margin.app (docs/PEEK-SPLIT.md §4, feat/split).** Read Margin's log alongside:
  `/usr/bin/log show --last 10m --style compact --predicate 'subsystem == "com.unibox.margin"'` (or `scripts/margin-log.sh 10`).
  Each step says what the log should have; "nothing" lines must not appear.
  1. **Two Safari tabs.** In a space with two web items A and B (same profile), right-click B → **Add to Split View**.
     A and B side by side, an 8–12 pt gap between them with the theme's grip, B focused (ring). Log: `hosted: layout: 2
     item(s) shown in Margin's window <n>, <B> focused`, `Safari window <id> made for hosting (its pane1)` the first time,
     `host: layout: safari:p… main shown, safari:p…#pane1 pane shown`, `Margin's window <n>: 2 hosted windows visible`.
     The pane window shows B's page from its first frame; **Safari's toolbar never comes down over either pane** (no
     address field focused). Never: `didn't lay its panes out`, `not laid out`, `below its window's minimum`.
  2. **An app pane.** Right-click a Mac app item (TextEdit, Notes) → **Add to Split View**: three panes, the app at the
     right (`host: layout: … app:com.apple.TextEdit pane shown`). Typing goes to the app.
  3. **Keys and focus.** Click in A: the ring moves to A, the sidebar's capsule lights A, typing goes to A. Click in the
     app: the same for it. ⌘L, ⌘T, the palette closed with Escape: the keys go back to the pane that had them, never
     another.
  4. **Divider.** Drag the divider between A and B: with tiles on, both windows follow live (`host: live resize: …
     followed …`), the holes follow without a black gap; with tiles off (a plain member), the windows stay put, then
     jump to the new sizes under the loader at release (`hosted: page area changed`). A divider stops where a pane would
     go below its window's minimum (Weather, Maps have one). Double-click: equal sizes. Quit and relaunch: the ratios kept.
  5. **Sidebar drag.** Drag the sidebar's edge: every pane follows (live with tiles), the sidebar stops where the panes
     wouldn't fit.
  6. **Stacked.** Right-click a pane's row in the capsule → **Stacked**: the panes one above the other; **Side by Side**
     back. **Swap Panes**: the first two change places (in a split of two, each window keeps its tab: no page reloads).
  7. **Leaving and coming back.** Pick an item outside the split in the sidebar: it alone, the panes' windows gone from
     sight (not in Mission Control, not on the Desktop). Click a pane in the capsule: the whole split again, that pane
     focused, no new Safari window (`made for hosting` not said again).
  8. **⌘W.** With three panes, ⌘W in the focused pane: its tab closes, the other two stay split, the next pane focused.
     ⌘W again: one item left, shown alone (in the profile's main window; `Safari window … made` not said). The pane
     window, unused, is closed 15 minutes later (`Safari window of …'s pane1 unused for 15 minutes: closed`).
  9. **Remove / Break Out.** On a pane: **Remove from Split View** shows the rest; **Break Out of Split View** shows that
     pane alone.
  10. **⌃⇧=.** With a tab in front and another used before: ⌃⇧= splits them (the one used last added). In a space with
     only one item: the palette opens; the tab picked there is added beside the one in front.
  11. **No room.** In a small window (or with 3 panes), add a pane that can't fit: a toast "Not enough room for another
     pane", nothing changes.
  12. **All 5 themes**, light and dark: the gap, the grip (hover, drag), the focused ring, the capsule row.
  13. **Real use (fix/split-real-use, 2026-11-21).** Display 1512×982, page area 1264×933 (sidebar 240).
     a. **Split from a Safari page, its first pane window.** A shown alone; right-click B → **Add to Split View**. Seen:
        no slide to another Space and back; A stays full width while B's box shows "Opening …" over A's right part, then A
        and B appear side by side together. Log: `hosted: Safari window <id> made for hosting (its pane1)`;
        `host: safari:p…#pane1 opened (…): window … (by the window server, under the freeze from its ask)` (maybe
        `1 Space change undone under the freeze`); `host: safari:p…#pane1: full screen by the early path in … ms (born in
        full screen, listed …, reserved …, …, the freeze let go …, in place, its Space gone …), under the freeze`;
        `host: layout: safari:p… laid out again with safari:p…#pane1 in … ms, once it was in place`. Side by side, never
        `out to a private Space and back` for pane1 (fix/pane-fronting: panes that don't overlap aren't ordered; step g).
        Never: `place safari:p…#pane1 attempt`,
        `its tile sized to the page area 240,41 628×933` before pane1's lines, `pane1, focused, not in front`, `its copy
        asked to bring it in front`. The Dock's log (`/usr/bin/log show --last 2m --predicate 'process == "Dock"' | grep
        becameCurrent`): a `becameCurrent` of the new Space, if any, is never seen on screen (it falls between pane1's
        ask and its `the freeze let go` mark), and Margin's Space is current after. The freeze (the loader's spinner still)
        lasts about the time the window took to open plus ~0.1–0.3 s.
     b. **A third Safari pane.** With A and B side by side, right-click C → Add to Split View: the toast "Not enough room
        for another pane", nothing opened (no `made for hosting (its pane2)`, no `#pane2` line at all). Once per Safari
        version: `host: com.apple.Safari …: its windows' minimum 574×220 kept for it`. Quit Margin, relaunch, split A and B
        again, add C: refused at once (the minimum from minimums.json beside routes.json, before any pane window exists).
     c. **Stacked that can't fit.** In a small page area (a wide sidebar) with two panes whose minimums don't fit stacked,
        **Stacked** from the pane menu: the toast "Not enough room to stack these panes", nothing changes.
     d. **A pane that fails** (hard to cause by hand; if it happens): `hosted: split …: <item>: out of the split (…)`, a
        toast "… couldn't open in Split View" (or "Not enough room for …"), the rest re-laid with no empty box; one left:
        `host: layout: safari:p… left alone of the layout asked: at the page area 240,41 1264×933`.
     e. **Divider drag between two Safari panes**, ~10 s back and forth. Log: `hosted: a split's divider dragged in
        Margin's window <n>: 2 hosted windows follow it live` (never "the hosted window follows it live"), then `host: live
        resize: in … ms: <n> page area changes (every … ms, p95 …), <m> sent to every window that follows (… coalesced),
        followed … (median … ms, p95 … ms) …; <x> of <y> sends with more than one window at once; each: safari:p… <k> sent,
        landed median … ms, p95 … ms; safari:p…#pane1 …`. Compare with 13:26:47's `median 26.0 ms, p95 48.8 ms` (each
        window's own median now; a sidebar drag with one window was 4–5 ms) and send the line to Claude. Never a pane
        below 574 wide (the divider stops).
     f. **Nothing else changed**: the preview card over the split (Shift+click), stacked bands (Stacked: the 52 pt band
        with the pane's name above the lower Safari pane), ⌘W in each pane, an item outside the split then a pane again
        (the whole split back, no `made for hosting`), a sidebar drag with the split up (both follow), a single item
        shown alone (as before).
     g. **A new pane fronted once, its toolbar never over it (fix/pane-fronting).** As a: A shown alone (B's tab open in
        A's window, as at 14:29:59), Add to Split View for B, side by side. Seen: B's box keeps "Opening …" a little longer
        (until its page is in), then B appears with **no Safari toolbar over its top** at any moment; A untouched. Log
        (one first open): `host: safari:p…#pane1: full screen by the early path … born in full screen …`, `host: layout:
        safari:p… laid out again with safari:p…#pane1 …`, `host: layout: safari:p… main shown, safari:p…#pane1 pane shown,
        focused safari:p…#pane1 in … ms`, `hosted: layout: 2 item(s) shown …`, then `hosted: page area changed: 1264×933`
        with nothing between them about pane1's order. If its toolbar was still out when its tab came in: `host:
        safari:p…#pane1: its full-screen toolbar out over its page by 52 pt at its reveal: resting after … ms` (under
        ~150 ms; `still out (revealed anyway)` after 500 ms means it didn't go back up: send the log). The toolbar trace
        (`its full-screen toolbar 2xxxx (first seen)`) should say `resting above its window` at its first read, never `OUT
        over its window` after the reveal. Never, for pane1: `out to a private Space and back`, `focused, not in front of
        the other visible hosts`, `its copy asked to bring it in front`, `brought in front by its copy`. Typing goes to B
        right away (its keys). Then Stacked from the pane menu, and a card over the split (Shift+click a link in A): the
        card in front of both panes on its first open (its out and back may still show for the card: that's expected).
     h. **The first click in another pane goes through (feat/pane-click-tap, DECISIONS.md 2026-11-21).** One click, never
        two, in the pane WITHOUT the keys. Read the log alongside; each held click says one line: `host: <id>: a click in
        its pane while <other id> had the keys: its window <n> key in <ms> ms (in its own app | its app made the front
        app): the click delivered`. Expect about 5–15 ms within Safari, 25–80 ms across apps, up to ~65 ms the first click
        after the split appears. When the split appears: `pane clicks: on (an event tap on left presses, its own
        thread): …`; when it goes (one pane, another item, another Space for a second): `pane clicks: off (no split shown
        on the current Space)`; at quit `pane clicks: off (Margin quits)`. Never: `not key within`, `macOS turned the
        event tap off`, `the event tap wasn't made`, `Accessibility isn't granted`.
        - **Safari + Safari** (two web items side by side, A focused): click a **link** in B: it opens in B at once;
          **Shift+click** a link in B: the preview card at once (one click); click B's page's **text field** and type:
          the letters in B's field; **double-click** a word in B: selected (and a page's dblclick fires); **drag-select**
          text in B from a press in B: the selection follows the drag; then ⌘W: B's tab closes (the clicked pane had the
          keys and the sidebar's highlight moved to it with the click).
        - **Safari + Notes** (Notes the app pane): with Safari focused, click into a note's text in Notes: the caret where
          clicked, typing goes there; double-click a word in Notes: selected; drag-select in Notes. With Notes focused,
          click a link in Safari: it opens at once; Shift+click: the card; type in a Safari field after one click.
        - **Unchanged:** ⌘-click and right-click in the other pane (as before: Safari takes them without the keys); a
          click in the pane that has the keys (no log line); the divider's drag, a double-click on the divider; the
          stacked band; the sidebar and its edge's drag; the card's bar and the dim around a card (closes it); the
          palette over a split (a click in a pane closes it as before); a menu or popup of the focused pane over the other
          one (a `<select>`'s list, a context menu: the item picked, never the pane under it focused; its line says `a
          click in its pane over another window there (window …, layer 101): let go as before`); a hosted app's own
          menus and sheets; a single item shown (no `pane clicks: on` at all); scrolling the other pane (never held).
        - **Costs:** with the split up and nothing touched, Activity Monitor's Margin CPU at 0 as before (the tap waits
          for presses only); `npm run test:screen -- --part pane-clicks` says Margin's idle cost with the tap on.
     i. **Every pane draws active (feat/panes-active, DECISIONS.md 2026-11-21 "Every pane of a split draws active").**
        At launch the host's line ends `…; panes active ok` (else `panes active off: <why>`: then only the focused pane
        draws active, as before; send the line). Read the log alongside: each change says one line, `panes active: <id>
        kept active (its window <n> (pid <p>)) … (the keys: <id>; <n> kept)`, or `<id> let go (<why>; …)`.
        - **Safari + Notes** side by side, Safari focused: Notes draws active too (its toolbar not greyed, its text
          caret blinking where it was, its selection highlighted in colour, not grey), and Safari's page is active (its
          field's caret, a blue selection). `panes active: app:com.apple.Notes kept active …` when the split appears.
        - **Typing goes to the last pane clicked, only there:** type: the letters go to Safari; click once into a note
          in Notes and type: the letters go to Notes only, Safari's caret still showing (it stays active, the line says
          `safari:… kept active`); back and forth a few times. The menu bar always shows the last clicked app's menus
          (Safari's, then Notes'); ⌘C/⌘V act in the last clicked pane.
        - **The ring:** the focused pane's ring is the only one, in every theme, light and dark (Arcadia's has a thin
          edge in the frame's text colour).
        - **The moment between:** with each click across apps, watch the pane that had the keys: at most one frame of an
          inactive look (the research measured ~30 ms between macOS deactivating it and Margin activating it again).
          Report any visible flicker.
        - **⌘-Tab away and back:** ⌘-Tab to an app outside Margin (Finder): both panes inactive at once (`… let go
          (another app in front …`); ⌘-Tab back to Margin: both active again.
        - **Two panes of one app** (Safari + Safari): only the focused one active (as before: AppKit has one key window per
          app); nothing in the log for them.
        - **The split hidden:** pick another item: about a second later `… let go (its pane gone …`; the split again:
          kept again. A preview card over the split (Shift+click): nothing in the log for the panes under the dim.
        - **Quit Margin** with the split up: `… let go (Margin quits …` before the quit's lines; afterwards no app draws
          active but the front one (Notes and Safari as usual).
        - **Crash recovery:** with the split up, `kill -9` Margin's process (Activity Monitor › Force Quit): Notes (the
          kept one) still draws active although another app is in front: that's the crash. Open Margin again: its log
          says `panes active: a crashed Margin kept 1 app active: 1 let go (deactivated) …` and Notes draws inactive.
        - **Costs:** with the split up and nothing touched, Margin's CPU at 0 in Activity Monitor; `npm run test:screen
          -- --part panes-active` says the idle cost with both panes active. `defaults write com.unibox.margin
          MarginPanesActive -bool NO` and a relaunch: only the focused pane draws active again (`panes active: off
          (MarginPanesActive is NO)…`).
- [ ] **M2.8 All 5 Built-in Themes:** Switch Spaces through **Arcadia**, **Liquid Glass**, **Material**, **Neubrutalism**, and **Pixel** and inspect Favorites grid, nested folders, drifted pin reset, combined Split View row, background Mini Player, Peek modal, and Toast pill in light and dark appearance (and macOS 26 system glass for Liquid Glass).

## Safari startup (2026-11-10)

- [ ] With Safari closed, Activity Monitor shows only the resident `margin-helper`. Open Safari: a second `margin-helper --splash …` briefly shows a small “Getting things ready for you” card before Margin.app's full-window cover/layout. The child goes when the app draws. Switching to another app after the card appears or quitting Safari dismisses it; a failed startup dismisses it within six seconds. No Dock icon or keyboard-focus change.
- [ ] Close all supported browsers and wait for Margin.app's existing idle quit. The splash child is gone; the resident helper remains small, with no window, WebKit process or periodic CPU use. Installing an update restarts an already loaded helper; a disabled login item stays disabled.
- [ ] With the installed build updated (`npm run safari`), quit and reopen Safari restoring two full-screen windows from different profiles. As each window is identified, a native “Getting things ready for you” splash appears until Margin's layout is ready; there is no empty color panel. Repeat in light and dark appearances.
- [ ] Both windows get the correct profile's sidebar, including after a signed/unsigned build change. Visit their Spaces and check the tabs belong to that profile.
- [ ] Open a window with Margin disabled: no splash. A normal window is left alone. Quitting Safari while a splash is up removes it; a startup failure releases the cover after at most six seconds.
- [ ] Read `npm run log:app -- 5`: `Accessibility: window … is …` must name the currently linked profile, followed by `overlay page drawn … in … ms`, `overlay shown over …`, and `startup layout over window … ready after … ms` when a splash was used. A link reaching the app and an overlay drawing do not themselves prove that the overlay was shown.

(Superseded 2026-11-16: the splash and the covers were removed with the overlay over Safari; `npm run test:app` still checks historical copy IDs against the current Safari mapping and ambiguous profile names.)

`tools/app-tests/helper-test.sh` tests the real helper against a fake browser and a fake Margin.app: it starts Margin as the browser opens, and at once when it's open already, and stays small. (Its splash child went with the overlay on 2026-11-16.)

## Prepared layouts across full-screen Spaces (2026-11-10)

Known open issue: the user confirmed detached/scaled Mission Control thumbnails while the live layout is correct after exiting. The stationary-policy experiment did not fix it and was reverted. `tools/window-group-lab/README.md` records the bounded native-grouping investigation; automated policy/group checks do not prove a correct preview.

- [ ] **Mission Control thumbnails:** with the browser in full screen, swipe up with three fingers or press Control-Up. Margin's layout may disappear on entry and come back during exit (accepted 2026-11-10: see "Installed candidate `595c83cc`" below); it must never show as a separately scaled sidebar, a detached palette, a duplicate tile or a full-size overlay covering Mission Control, and it's back, aligned, before Safari finishes returning. Repeat from the Desktop while the browser Spaces are in the background. Exit with Escape, select a Space, and try a partial swipe/reversal: the layout is immediately usable, clicks reach the correct page, and keyboard focus stays correct. Repeat on another display, if available. This compositor check is manual; off-screen tests cannot establish it.
- [ ] Restore two or three browser windows in separate full-screen Spaces. Leave the first in front while their layouts draw, then visit each of the others within five seconds. Its sidebar and frame should already be drawn as its Space slides in, without a black gap followed by the layout appearing.
- [ ] Swipe back and forth twenty times, including partial swipes and quick reversals, then use Mission Control and the keyboard to visit them. Each window keeps its correct layout; none appears on the Desktop or in another app's Space. Repeat with Safari profiles, Chrome and Edge.
- [ ] **End-of-switch flicker (2026-11-10):** switch between Margin space chips/shortcuts and between full-screen macOS Spaces. The destination sidebar must stay selected after the browser tab lands, with no flash of the previous space's rows or color. Try rapid reversals and profile changes. The user confirmed the earlier sideways bounce is gone; this separate flicker still needs an installed visual result. Existing native traces now include `concealed`, `toolbar` and `orders` alongside logical `shown`/frame, only when those values change, to distinguish native conceal/stacking from a UI redraw. A trace is metadata, not visual proof.
- [ ] Close one window, exit full screen, resize, move a full-screen window between displays, and use a page's video full-screen mode. Margin hides or follows as appropriate; there must be no leftover sidebar or invisible pointer catcher in the previous Space.
- [ ] Leave the browsers open but idle, then quit them. The resident helper's idle behavior and the app's existing idle quit stay as before. No additional web views or screenshot cache are used for switching.

(Superseded 2026-11-16, its automated check removed with the overlay:) `MARGIN_E2E_ONLY=window-ready tools/app-tests/run.sh e2e` was: Real off-screen WKWebViews and Shell run against stand-in windows and a fake Space bridge. A ready background layout must be placed within one second of its ready callback; twenty Space visits reuse both native windows and their pages without another Space move. Missing batch reads retain the layout only with fresh independent window/owner/size and full-screen Space confirmation for all active overlay panels. Unknown membership, a closed/resized/reused window number, or a misplaced panel/catcher must still conceal. Real Space move refusals keep their five-second cooldown. These tests never move a real browser or call the real private bridge; they do not measure macOS's compositor or guarantee a cold window is drawn before WebKit is ready.

## Chrome and Edge on the Mac (2026-11-09)

Margin.app now links Chrome's and Edge's copies the way it links Safari's (docs/PROTOCOL.md "Transport (Chrome and Edge, on the Mac)"). Margin.app's log: `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'` (zsh's `log` is a builtin).

**Set up once:**
- `npm run safari` (it builds the connector, Rust, into Margin.app). Margin.app has it write the host files at launch (`margin-connector --install`): `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.unibox.margin.json` and Edge's (`Microsoft Edge/NativeMessagingHosts/`), naming `…/Margin.app/Contents/Helpers/margin-connector`. Chrome or Edge open while you install an older build's update: quit and reopen them once, so they start the new connector.
- `npm run build`, then in Chrome: `chrome://extensions` → Developer mode → Load unpacked → `dist/chromium`. Its ID must be `njeebbcmlenfopaecfbphgcfihbdmkec` (the build's fixed key; another ID can't reach the connector). Edge: `edge://extensions`, the same. A Chrome build you loaded before this one had another ID: it comes back as a new extension, and the old one's data stays with the old one.

**Check:**
- [ ] Margin.app's log says `hello: chrome:p-…` (Edge: `edge:p-…`), and no `relay: refused`.
- [ ] Put a Chrome window in full screen: Margin's sidebar is drawn over it, the page sits in the theme's slot, and clicks, scrolling and typing reach the page.
- [ ] ⌘T opens Margin's palette; the tab and space keys switch; a click on a tab in the sidebar switches to it.
- [ ] The same in Edge, and with Chrome, Edge and Safari all open at once: each window's sidebar shows its own browser's tabs.
- [ ] Quit Margin.app with Chrome open, then open it again: Chrome's windows get their sidebar back within a few seconds, without reloading anything.
- [ ] With Margin.app not running, open Chrome's new tab page and press Start: Margin.app starts and the page changes once it's linked.
- [ ] Two Chrome profiles: switching to the other profile's space opens or focuses that profile's window (the close-based switch; Safari's handoff is Safari's only). With the other profile not open, the notice says to open one of its windows from Chrome's profile menu.
- [ ] A Chrome window that isn't in full screen: nothing drawn over it, as with Safari.

## The overlay's frame rate (issue #14, 2026-11-10, updated 2026-12-07)

On a Mac with a 120 Hz (ProMotion) display. Margin's page draws at the display's rate by default since 2026-11-16
(`MarginOverlayFullFrameRate -bool NO` keeps WebKit's 60 fps); the probe is off unless set. Each needs Margin.app
restarted.

1. `defaults write com.unibox.margin MarginFrameProbe -bool YES`, restart Margin.app, then with a hosted Safari page
   in front open and close the Library a few times and drag the sidebar's edge both ways. `scripts/margin-log.sh` (or
   `/usr/bin/log show --last 5m --predicate 'subsystem == "com.unibox.margin"'`) shows `frame probe (…): N frames,
   median X ms (Y fps)`, then each frame longer than 2.5 frames as `G at +T (ours X) @clock`: its gap, when in the
   motion, Margin's own script time in it, and the page clock (to match against the shell's log lines).
2. Expected (2026-12-07): median near 8.3 ms; past the first frame, about one long frame in ten motions, none with
   Margin's script time in it. The first frame of a motion still takes about 27–40 ms (open on issue #14).
3. Then `defaults delete com.unibox.margin MarginFrameProbe`.

## Classic scroll bars (issue #17, 2026-11-10)

In real Safari, with System Settings → Appearance → Show scroll bars: **Always** (set it back afterwards):

- [ ] On a site with a fixed top bar, a cookie banner or a chat bubble (any big news or shop site): the bar ends at the
  scroll bar's left edge, not under it; the bubble sits just left of the scroll bar, as in Safari without Margin.
- [ ] A page that locks scrolling (open a site's menu or a modal): the page doesn't jump sideways when its scroll bar
  goes, nor when it comes back.
- [ ] With the setting back on "Automatically" (overlay scroll bars): everything looks as before.

## Safari behaviors to confirm first

None of these can be tested in the cloud. The code feature-detects each one and degrades as described, and DECISIONS.md records each fallback. Do these right after setup, and write the results into DECISIONS.md.

| # | Check | How to tell | If it fails |
|---|-------|-------------|-------------|
| 1 | `chrome_url_overrides.newtab` works in this Safari | After setup step 7, ⌘T shows Margin's launcher (search field, sidebar on the left) | No launcher. The overlay sidebar, palette, and archive still work on websites, and the palette replaces the launcher |
| 2 | `tab.favIconUrl` is populated | Sidebar rows show site favicons, not just colored letters | Letter avatars are the built-in fallback. Nothing to do |
| 3 | `commands` shortcuts work, and which combos are free | On a normal site, Option+K opens the palette and Option+S toggles the sidebar, including while a text field has focus. Also look for shortcut settings under Safari → Settings → Extensions → Margin | If Option+K does nothing, choose another combo in new tab → Settings → Command palette shortcut, then record the one that works in DECISIONS.md (M5) so the default can change |
| 4 | `browser.alarms` is available to the background | The background console (Develop → Web Extension Background Content → Margin) logs `[margin] auto-archive via browser.alarms` | It logs `via tab events` instead, and auto-archive runs on wake and on tab switches (at most every 5 min). Record which one (M6) |
| 5 | How fast the background unloads, and whether a content script's `sendMessage` wakes it | Note when the background console disconnects while idle. After that, hover the left edge on an already-open page and click a tab row | If clicks do nothing until you open a new tab, `sendMessage` isn't waking it. Record it (M2) |

Additional Safari-only checks:

| # | Check | How to tell | If it fails |
|---|-------|-------------|-------------|
| A | The background service worker starts (classic worker, `importScripts('state/model.ts')`) | Develop → Web Extension Background Content → Margin shows no errors, and the console shows `[margin] installed` and `[margin] auto-archive via …` | Record the error in DECISIONS.md. The likely fallback is concatenating `state/model.ts` into `background.ts` |
| B | Sidebar CSS loads inside the shadow root on a strict-CSP site (github.com) | The sidebar is styled, not raw HTML | A constructable stylesheet with `<style>` fallback is already in place. If both fail, record it |
| C | Restart rebuild | Pin a site into a non-default space, quit Safari with windows restored, relaunch | The pinned site's tab appears under that space, and other tabs under the first space |

### Results on the development Mac (2026-10-24)

| # | Result |
|---|--------|
| 1 | ✅ Works once Safari → Settings → General → "New tabs open with" is set to Margin. Safari still focuses its address bar on the new tab, as expected |
| 2 | ❌ Safari gives extensions no favicon: `tab.favIconUrl` is `""` for every tab. Since 2026-10-25 Margin fetches each site's own icon itself; see "Site icons" below |
| 3 | ✅ Option+K opens the palette and Option+S toggles the sidebar. (Option+S did nothing while "Keep open" was on: fixed, it now switches back to auto-hide) |
| 4 | ✅ `browser.alarms` is available (`[margin] auto-archive via browser.alarms`) |
| 5 | ✅ Background shows "not loaded" when idle and starts on demand. Tab events reach it (`tabs`/`tabSpace` stay populated) |
| A | ✅ The classic background worker loads without errors |
| B | ✅ Sidebar is styled on github.com |
| C | Not yet checked |

Also observed: with "Keep open" on, on github.com the sidebar appears only once the page finishes loading, not at `document_start`. Not yet investigated.

## One-time setup

**Recommended: temporary extension** (no Xcode, no "Allow unsigned extensions").

1. Safari → Settings → Advanced → enable **Show features for web developers** (older Safari: "Show Develop menu in menu bar").
2. **Develop → Add Temporary Extension…** → choose the repo's `dist/webkit/` folder (not `extension/`). Redo this after every Safari relaunch. After pulling changes, reload Margin in Safari → Settings → Extensions, then reload pages.
3. Safari → Settings → Extensions → Margin → set website access to **Always Allow on Every Website**.
4. Safari → Settings → General → **New tabs open with** → **Margin**. Set **New windows open with** to Margin too if you like.
5. If an Xcode-built Margin is also installed, turn it off in Safari → Settings → Extensions so only one copy runs.

**Alternative: Xcode-built app** (for testing the real packaged app).

1. Run `scripts/make-xcode.sh`, open `xcode/Margin/Margin.xcodeproj`, choose the **Margin (macOS)** scheme, and Run (⌘R). The container app opens. You can close it.
2. Safari → Settings → Developer (older Safari: the Develop menu) → enable **Allow unsigned extensions**. You'll be asked for your password. **This resets every time Safari quits.**
3. Then steps 3–4 above, after checking **Margin** in Safari → Settings → Extensions.
4. If Margin disappears from the Extensions list: press ⌘R in Xcode again, quit and reopen Safari, and toggle "Allow unsigned extensions" off and on. Re-run `scripts/make-xcode.sh` only when files under `dist/webkit/` are added or removed. Regenerating is what most often leaves Safari pointing at a deleted app.

## M1 smoke check

- [ ] Open any website (e.g. https://example.com). In Web Inspector → Elements, there's a `<margin-sidebar-host>` element at the end of `<html>` with a `#shadow-root (closed)`.
- [ ] Press ⌘T. The page is Margin's new tab (title "New Tab"), not Safari's Start Page.

## M2 sidebar overlay

- [ ] On a normal site, the sidebar is hidden. Move the cursor to the very left edge: it slides in over the page (the page does not shift).
- [ ] Move the cursor right, past the sidebar: it hides after about 300ms. Moving back in before that keeps it open.
- [ ] Sites with fixed headers or sticky elements (e.g. github.com, nytimes.com) look unchanged while the sidebar is open.
- [ ] Tab rows show favicon (or letter), title, and close button on hover. Clicking a row switches to that tab, clicking × closes it.
- [ ] Right-click (or ⌃-click) a tab: a menu with Pin Tab, Move to <each other space>, Close Tab. No 📌 on hover. Pin Tab pins it; the pin appears above the divider. Right-click a pin: Unpin (and Close Tab if it's open). Esc, or a click anywhere else, closes the menu; ↓/↑ and Return work in it. Clicking the pin focuses its tab; after closing the tab, clicking the pin reopens it.
- [ ] Space chips at the top switch which tabs are listed (this window only).
- [ ] "+ New tab" opens Margin's new tab page.
- [ ] The sidebar is the same neutral gray (like Arc's) on every site, in every space, and in both Light and Dark Mode. Text is easy to read.
- [ ] Option+S (toggle command) opens the sidebar; Esc or a click on the page closes it. If the shortcut does nothing, check Safari → Settings → Extensions → Margin for shortcut settings and note what works.
- [ ] "Keep open" in the sidebar footer keeps it visible on every page until clicked again ("Auto-hide").
- [ ] No sidebar appears on Margin's own new tab page except the built-in one.

## M3 new-tab page

- [ ] ⌘T shows the sidebar on the left (always open) and a centered search field. Safari puts focus in the address bar first: **this is expected**. Click the field to type.
- [ ] Typing `example.com` + Return opens https://example.com in the same tab.
- [ ] Typing `hello world` + Return searches with Safari's search engine. Before you've searched from Safari's address bar since installing Margin, that's Google (Safari's default); Settings says so.
- [ ] Change Safari → Settings → Search → Search engine (e.g. to DuckDuckGo), search once from Safari's address bar, then search from Margin (launcher or palette ⌥K): it uses the new engine, and Settings names it. There's no engine picker in Margin's Settings.
- [ ] A search typed on an engine's own site (e.g. on duckduckgo.com) doesn't change which engine Margin uses.
- [ ] If Margin doesn't pick up a change: open Develop → Web Extension Background Content → Margin, set the console to show Debug messages, search from Safari's address bar again, and copy the `[margin] … search not from Safari's address bar` line (it shows the URL Safari made).
- [ ] Pin a page (right-click its tab in the sidebar → Pin Tab). New tab shows it as a tile. Clicking the tile focuses the open tab, or opens the page in this tab if it's closed.

## M4 spaces and pins

- [ ] "+" in the chip row creates a space and opens its editor with the name selected. Type a name, set an emoji (Ctrl+⌘+Space), pick a color, Save. The chip updates.
- [ ] Right-click a chip: the editor opens. Rename and recolor work. (If Safari shows its own context menu instead, double-click the chip.)
- [ ] Delete: the first click shows "Really delete?", the second deletes. That space's tabs and pins now show under the first space.
- [ ] With only one space, Delete is disabled.
- [ ] Drag a tab row onto another space's chip: it disappears from the list and appears when that space is selected.
- [ ] Two windows can show different spaces at the same time.
- [ ] Typing in the space editor on github.com doesn't trigger GitHub's keyboard shortcuts.

## M5 command palette

- [ ] Option+K on a website opens the palette, centered, with the cursor in the field. Esc closes it and focus returns to the page.
- [ ] Typing part of a tab title (letters can be scattered, e.g. `gthb` for GitHub) lists it. Tabs from the current space rank above other spaces, and other-space tabs show the space name.
- [ ] ↑/↓ move the highlight, and Enter switches to the tab.
- [ ] Pins and archived tabs show up in results (archive only after typing).
- [ ] "New tab," "Pin current tab," "Toggle sidebar," and "Switch to space …" all work.
- [ ] Typing `example.com` → first row "Open https://example.com" → Enter opens it in a new tab. Typing words → last row "Search for …".
- [ ] On the new tab page, Option+K opens the palette too (click the page first, because the address bar has focus). Entering a URL navigates that tab.
- [ ] New tab → Settings → Command palette shortcut: click, press e.g. ⌃⇧P. It updates there and on already-open websites.

## M6 auto-archive

- [ ] New tab → Settings → "Archive tabs not used for" shows 12.
- [ ] Fast check: set the value to `0.001` (about 4 seconds), open two sites, switch to one, wait 5 seconds, then in the background console run `margin.archiveNow()`. The other tab closes and appears under "Recently archived" on the new tab. Set the value back to 12 afterward.
- [ ] Pinned tabs and the active tab are never archived.
- [ ] × in the sidebar also archives the tab.
- [ ] Clicking an archived entry on the new tab reopens it in that tab, in its original space. In the palette, typing its title shows an "Archived" row, and Enter reopens it in a new tab.
- [ ] More than 12 archived entries shows "Show all N".

## Arc frame and Keep open push

> Superseded (Margin 2, Phase 3, 2026-11-05): the fitted layout, the narrow rail and the per-width first-paint placeholders are gone; the page's box and its first paint come from Margin.app's layout (Phase 3). Kept as history; don't run these checks.


- [ ] Hover the left edge (anywhere within about 10px): the sidebar slides in as a floating rounded card with a shadow, 8px from the window edges. There's no frame and the page doesn't move. Moving right past the card hides it.
- [ ] Full-screen window (⌃⌘F): Margin opens about 24px before the edge, so moving left and stopping there doesn't trigger Safari's own sidebar (that only opens when resting at the very edge, which Margin can't block). Window → Fill: Safari's sidebar never opens from the edge.
- [ ] Turn on "Keep open": the sidebar docks flush left, the Arc frame appears, and the page reflows to start right after the sidebar, nothing is hidden behind it on normal sites, and there's no horizontal scrollbar.
- [ ] With "Keep open" on, load a new site (e.g. github.com): the sidebar and push are there right away, before the page finishes loading, with no slide-in and no unstyled flash. To measure: Web Inspector on the page → Console → enable **Debug** messages, and after the page loads look for `[margin] timing (ms) injected=… storage=… rendered=… | page DOMContentLoaded=… load=…`. `rendered` should be well below `load` (Chromium: about 20–45 vs 1,500 on a slow page).
- [ ] Sticky headers (github.com, conventionalcommits.org) stay inside the frame. Note any site whose fixed header sits under the sidebar or that looks broken.
- [ ] With "Keep open" on, open a fast site (google.com): the page appears already shifted inside the frame from its very first frame (the sidebar's contents may fill in a split second later). There should be no visible jump from full width to pushed.
- [ ] ⌥S or "Auto-hide" removes the push immediately and the page goes back to full width.
- [ ] Print preview (⌘P) shows the page without the shift.
- [ ] The new tab page uses the same frame look.

## Highlighted tab

- [ ] Open five or six pages in a row (e.g. several searches from the new tab), then switch between them from the sidebar and with Safari's own tab bar or ⌃Tab. Every time, exactly one row is highlighted: the page you're on.

## Tab and space shortcuts

- [ ] On a website, ⌘⌥↓ switches to the next tab in the sidebar's order (open pins first), and ⌘⌥↑ to the previous. Both wrap around at the ends.
- [ ] ⌘⌥→ / ⌘⌥← switch to the next/previous space. In auto-hide mode the sidebar peeks open for about a second showing the new space. With "Keep open" it just switches.
- [ ] Both work on Margin's new-tab page (click the page first; Safari focuses the address bar on a new tab).
- [ ] Note any of the four combos that Safari or macOS swallows (nothing happens). Record them in DECISIONS.md.

## Site icons

- [ ] Visit a few sites (github.com, google.com, youtube.com). Within a second or two of each page loading, its sidebar row shows the real site icon instead of a letter. Icons also show in the palette, on pinned tiles on the new tab, and for closed pins and archived tabs.
- [ ] Check what was stored: background console → `browser.storage.local.get('favicons').then(s => Object.entries(s.favicons).map(([o, f]) => [o, f.data.length]))`. Entries are `data:image/png…` of roughly 1–3k characters (larger means Safari couldn't shrink them; note it).
- [ ] A site whose icon can't be fetched still shows a colored letter, with no errors in the page.

## ⌘T / ⌘N

- [ ] On a website, ⌘T: the new tab disappears (it may flash briefly), you're back on the page, and the command palette is open. Note whether you can type straight away or the cursor is in Safari's address bar. Typing a URL or search + Enter opens it in a new tab.
- [ ] ⌘N: a new window opens showing Margin's new-tab page with the palette open, and the sidebar shows the same space as the window you came from.
- [ ] "+ New tab" in the sidebar opens the palette.
- [ ] Palette → "Margin start page & settings" opens the launcher page (with Settings) and it stays open.

## Which ⌘⌥-arrow keys reach Margin

- [ ] On a normal website, open Web Inspector → Console and paste:
  `addEventListener('keydown', e => e.key.startsWith('Arrow') && console.log('[key]', e.key, 'cmd', e.metaKey, 'opt', e.altKey), true)`
  Then click the page and press ⌘⌥↑, ⌘⌥↓, ⌘⌥←, ⌘⌥→. Every combo that prints a `[key]` line reaches Margin; one that prints nothing is taken by Safari or another app first. Also look in Safari's **Window** menu for shortcuts shown next to "Show Previous/Next Tab", and check apps like Rectangle, Magnet, Raycast or BetterTouchTool for ⌘⌥ arrow bindings.

## Resizing the sidebar

- [ ] Hover the sidebar's right edge: the cursor becomes ↔ and a light rounded line appears just inside the sidebar edge, running the height of the page, almost touching it (like Arc). Drag: the sidebar resizes live between about the widths in the two Arc reference screenshots (160–500), and stops at both ends.
- [ ] With "Keep open" on, the page and the frame move with the edge while dragging. Release: other tabs use the new width, and newly opened pages appear at the new width from their first frame (no jump from the old width).
- [ ] In hover mode the sidebar stays open while you drag, and the page doesn't move.
- [ ] Double-click the edge: back to the default width.
- [ ] At the narrowest width the footer shows "+ New tab" and just the ⇤/⇥ icon, all on one line.

## Keyboard shortcuts (settings) and ⌘N

- [ ] New tab → Settings → Keyboard shortcuts shows: palette ⌥K, next tab ⌥⌘↓, previous tab ⌥⌘↑, next space ⌃⌘→, previous space ⌃⌘←.
- [ ] On a website: ⌥⌘↓/↑ move through the sidebar's tabs; ⌃⌘→/← switch spaces (the sidebar peeks open).
- [ ] If one doesn't work: click its field in Settings and press it. If the field stays empty, Safari or macOS keeps that combination. Record another, and note the one that was swallowed in DECISIONS.md.
- [ ] ⌘N in a **normal** window opens a new window with the palette. In **full screen**, macOS turns ⌘N into a tab (System Settings → Desktop & Dock → "Prefer tabs when opening documents"). Use ⌥⌘N or palette → "New window" there, or set that option to *Never*.
- [ ] Background console after ⌘T / ⌘N: a `[margin] new tab … in window …: …` line explains what Margin did.

## Command bar look

- [ ] ⌥K or ⌘T: a dark, slightly see-through panel about half the window wide, a third of the way down, with "Search or Enter URL…". Rows show favicon, title, the space name and an arrow button. The selected row is filled with the current space's color.

## Navigation shortcuts (⌃⌘ + arrows everywhere; ⌥⌘↓/↑ on pages)

- [ ] Settings shows ⌥⌘↓ / ⌥⌘↑ for next/previous tab (also after upgrading from a version that showed ⌃⌘; shortcuts you changed yourself stay).
- [ ] ⌃⌘↓ / ⌃⌘↑ switch to the next/previous tab in the sidebar's order, also when pressed quickly several times in a row, and right after a page starts loading.
- [ ] ⌥⌘↓ / ⌥⌘↑ do the same once you've clicked into a page. If they do nothing, run the check in "Which ⌘⌥-arrow keys reach Margin" below.
- [ ] ⌃⌘→ / ⌃⌘← switch spaces (the sidebar peeks open).
- [ ] They also work while the address bar has focus and on pages where Margin has no sidebar (e.g. a PDF). That's the extension-command path: if they don't work there but do on normal pages, Safari isn't delivering the commands, so note it.
- [ ] Holding ⌥⌘↓ repeats (page path) on normal pages.

## Trackpad gestures (Safari)

- [ ] On a normal page, two-finger swipe left/right does **not** go back/forward. Vertical scrolling is unaffected, and so are things that scroll sideways (a carousel, a wide table, a horizontally scrolling page): they scroll.
- [ ] Pinching in (two fingers together) at normal zoom does **not** open the all-tabs overview, on web pages and the new-tab page.
- [ ] If the overview still opens: on that page, open Web Inspector → Console, paste
  `['gesturestart','gesturechange','gestureend'].forEach(t => addEventListener(t, e => console.log(t, e.scale.toFixed(2), 'blocked:', e.defaultPrevented, 'zoom:', visualViewport.scale)))`
  then pinch in once and send the lines. "blocked: true" on all of them while the overview still opens means Safari doesn't let pages stop it.
- [ ] Same on the new-tab page.
- [ ] New tab → Settings → "Block Safari's swipe back/forward and pinch for all tabs" off: both gestures work again on pages you then use.
- [ ] Known gaps: over an embedded frame (e.g. a YouTube video inside another page) the gestures still work; a swipe that starts mostly up/down and turns sideways can still go back.

## Vertical scrolling (Safari)

- [ ] Scroll to the bottom of a long page and keep scrolling: the page stops, with no rubber-band and no dark gap below it. Same at the top.
- [ ] Safari's own pull-to-refresh spinner never appears.
- [ ] At the top of a page, pull down with two fingers (scroll up) and hold: a dark round badge slides down from the top of the page, its ring filling. Past the threshold the arrow flips up; let go and it spins and the page reloads. Let go before that: it slides away, no reload.
- [ ] A quick flick up at the top, or scrolling up from further down the page into the top, never reloads. A mouse wheel never reloads.
- [ ] Scrolling over the sidebar never scrolls the page. With more tabs than fit, the tab list scrolls (and stops at its ends without moving the page).
- [ ] With the palette open, scrolling moves only its results.
- [ ] Settings: "Pull down at the top of a page to reload" off: pulling does nothing. "Block Safari's swipe… and page bounce" off: the bounce and Safari's own pull-to-refresh come back (Margin's is then off).

## Pinch to zoom and swipe back/forward (Safari)

- [ ] Swipe right with two fingers (back): a dark round badge with ← appears on the page's left edge, darkening as you swipe; let go past the point where it's fully dark and the page goes back. Swipe left: → on the right edge, forward. A short swipe, or one over a carousel/wide table that scrolls sideways, doesn't navigate.
- [ ] Settings → "Swipe sideways with two fingers to go back or forward" off: no badge, no navigation.

## Optional feature flags (Safari → Settings → Feature Flags)

- [ ] "CSS corner-shape property" on or off: corners look the same, rounded (Margin doesn't use it; Safari's experimental version draws squares).
- [ ] "Threaded Time-based Animations" on: sidebar slide/badges stay smooth while a heavy page is loading.
- [ ] A fresh tab with no history: swiping back shows no badge. After clicking a link, swiping back works.
- [ ] Settings toggles look like macOS switches.

## Page card (Keep open)

> Superseded (Margin 2, Phase 3, 2026-11-05): the fitted layout, the narrow rail and the per-width first-paint placeholders are gone; the page's box and its first paint come from Margin.app's layout (Phase 3). Kept as history; don't run these checks.


- [ ] The page's corners are rounded (small, about 6pt, like Arc's), not square. Same on the new-tab page.
- [ ] A soft shadow around the page, a little stronger along the bottom edge. No thin outline.
- [ ] Opening a page: the corners and shadow are there from the first frame and don't change when Margin finishes loading. Resizing the sidebar: they move with the edge.

## Page-load indicator

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] With "Keep open" on, reload a page (⌘R): a small dark pill appears centered in the gray strip above the page, pulses gently while it loads, and fades out when done. Click a link to another page: same.
- [ ] In auto-hide mode the pill shows at the very top of the page, centered on the window.
- [ ] It never blocks clicks, and very fast pages don't leave it behind.
- [ ] Press ⌘R on a slow page (e.g. YouTube): the pill appears right away, on the current page, and stays until the page has reloaded, without blinking off in between (Keep open). In auto-hide mode, a short gap right as the new page appears is expected.
- [ ] Click a download link: the pill may appear; it goes away on your next click or key press (or after 10s).

## Fitted layout with Keep open (Safari 27)

> Superseded (Margin 2, Phase 3, 2026-11-05): the fitted layout, the narrow rail and the per-width first-paint placeholders are gone; the page's box and its first paint come from Margin.app's layout (Phase 3). Kept as history; don't run these checks.


Retired 2026-11-01: there's no iframe now. Kept for its list of sites to try.

Setup: load `dist/webkit/` (Develop → Add Temporary Extension…), allow Margin on every website, turn **Keep open** on, then reload the tabs you test in. Turning Keep open on doesn't refit pages that are already open. To see why a page wasn't fitted, open its Web Inspector console with Debug messages shown: `[margin] fitted layout: …`.

**Layout**
- [ ] github.com, youtube.com, google.com, a news site: the page sits in the card beside the sidebar, and nothing is cut off on the right. Pinned headers span exactly the card, and the site's narrow (tablet) layout kicks in when you widen the sidebar. Dragging the sidebar edge re-lays the page out live.
- [ ] Sites that refuse to be framed load normally: gist.github.com, pypi.org, accounts.google.com.
- [ ] macOS full screen (green button): same layout. A YouTube video's own full-screen button fills the screen, and Picture in Picture works.
- [ ] A page opens without flashing an empty gray card: the previous page stays until the new one is ready.
- [ ] No blank moment between pages: click links on a few sites (a news site, GitHub, YouTube). The previous page stays until the new one appears with its sidebar; nothing goes white or gray in between. The same after ⌘R and Back.

**Navigation and Safari's UI**
- [ ] Click links A → B → C, then Back, Back, Forward: each lands on the right page. Long-press Back: the titles are right. History menu: the visits are there.
- [ ] The address bar, tab title, favicon and Safari's tab color match the page. The loading bar and stop button work while a page loads.
- [ ] ⌘R reloads in place and keeps the scroll position. Back to a logged-in page (Gmail, a bank) also keeps the scroll position.
- [ ] GitHub: open a repo, click files and folders (in-page navigation), then Back and Forward. YouTube: open videos from the home page, then Back.
- [ ] A link to a section (#heading): it scrolls there, the address bar shows the #, and Back scrolls back.
- [ ] GitHub (its CSP limits frames): click files, folders, commits and a link with a #fragment; submit the search; ⌘-click a link (opens a background tab next to the page, in click order for several), ⌘⇧-click (foreground tab), ⌘⌥-click (new window); download a raw file or a release asset. No "Refused to load … frame-src" leaves you stuck.
- [ ] ⌘-click opens a link in a new tab. Option-click downloads. A download link downloads. mailto: opens Mail.
- [ ] Space, arrows, ⌘F and the page's own keyboard shortcuts (YouTube k/f/j/l) work right after a page opens, without clicking it first.

**Margin's own features on a fitted page**
- [ ] ⌥K palette, ⌥S toggle (Keep open off: the page widens to the whole window and the sidebar floats over it on hover; ⌥S again: back beside it), ⌘⌥↓/↑ tabs, ⌃⌘→/← spaces, all with the focus in the page.
- [ ] Pull down at the top to reload, two-finger swipe back/forward, pinch to zoom, the loading pill.
- [ ] Palette → "Show this site without fitting it beside the sidebar": the page reloads with the push layout. Palette → "Fit this site beside the sidebar again": it reloads fitted.
- [ ] Settings → "With Keep open, fit pages beside the sidebar" off: the next page loads with the push layout.

**Logins and forms**
- [ ] Log in on a site with Safari's saved passwords: AutoFill offers the password, and a new login offers to save it.
- [ ] A passkey login (e.g. github.com with a passkey).
- [ ] A search or comment form posts and shows the result. ⌘P prints the page (not the sidebar).

**Known and accepted** (DECISIONS.md, "Fitted layout"): Reader and Hide Distracting Items, other extensions that only act on the top of a page, File → Print, progressive rendering of slow pages, typed form fields on Back without Safari's page cache, text-fragment highlights.

## Option+S and the tab menu (Safari)

- [ ] ⌥S shows and hides the sidebar on any page, including while a text field has focus. Settings → Keyboard shortcuts → "Show or hide the sidebar" can change it.
- [ ] Right-click a tab in the sidebar → Pin Tab: it moves to the pinned section. Right-click → Move to another space, and Close Tab: both work. Same on the new-tab page's sidebar.

## Switching tabs and Margin updates

- [ ] Clicking a tab in the sidebar (or the palette, a pin, ⌃⌘↓/↑) switches without a black frame, including to tabs you left minutes ago: the previous tab stays until the new one is drawn.
- [ ] A tab Safari unloaded (after quitting and reopening Safari, or one unused for a long time): the sidebar and frame appear right away and the page fills in, with at most a brief empty moment while Safari fetches it.
- [ ] After reinstalling or updating Margin, the tab you're on has one working sidebar right away (clicking tabs in it switches at once), and reloads by itself once you leave it; the other open tabs reload by themselves within a few seconds; each comes back fitted (with Keep open) and doesn't reload again. A tab with text typed into a field isn't reloaded.
- [ ] Allowing or denying Margin on a site in Safari's settings doesn't reload any tab.

## After the restructuring (bundles, modules, background split; 2026-10-25)

Files were added under `dist/webkit/`, so re-run `scripts/make-xcode.sh`, then Run in Xcode.

- [ ] Sidebar appears on a fresh page; tabs, pins and spaces render; drag-resize works.
- [ ] Option+K opens the palette on a web page and on the new-tab page; ⌘T hands off to the palette over the previous tab.
- [ ] Switching tabs from the sidebar, palette and ⌃⌘↓/↑ (and ⌥⌘↓/↑); spaces with ⌃⌘→/←.
- [ ] "Keep open" with fitted pages: pages load fitted, links and forms work, no blank flash.
- [ ] Pin, close (archives), restore from the archive, create/rename/delete a space, move a tab to a space.
- [ ] Settings on the new-tab page save (shortcuts, gestures, archive hours).
- [ ] Pull-to-refresh and two-finger swipe back/forward; pinch zoom.
- [ ] Site icons appear for new sites.
- [ ] After changing Margin's website access in Safari's settings, Option+K still opens the palette once (not open-then-close).

## Themes: Arcadia in its own folder (2026-10-25)

Files were added and moved under `dist/webkit/`: re-run `scripts/make-xcode.sh`, then Run in Xcode. Nothing should look or behave differently.

- [ ] After installing, pages you open show the sidebar as before (it now comes from `themes/arcadia/`). Also right after relaunching Safari: the first restored tabs still get it (they ask the background for the theme if Safari hasn't loaded its registrations yet).
- [ ] "Keep open": the first paint already shows the frame (placeholder), pages push or fit as before, and resizing still saves the width (it's now Arcadia's own setting; your old width carries over).
- [ ] The new-tab page looks the same; Settings has a new "Theme" row showing Arcadia.
- [ ] ⌘T still hands off to the palette over the previous tab (the new tab now closes without drawing the launcher first); ⌘N's first tab opens the palette over the launcher.
- [ ] Loader pill, pull-to-refresh and swipe badge look and behave as before.

## Sites that don't want a frame (2026-10-26)

With Keep open on:

- [ ] Outlook (outlook.office.com) and its sign-in page load once and stay; no reloading.
- [ ] docs.new creates one document and opens it; no loop. Docs, Teams, Outlook and claude.ai show in the normal (pushed) layout, Teams with its top bar.
- [ ] GitHub: open a commit through in-page navigation (repo → file → its latest commit), then click files in the commit's file tree: it scrolls to that file's diff and stays on the commit.
- [ ] YouTube: the address bar follows videos you open; ⌘R reloads the video you're on.
- [ ] (Retired.) On a fitted site, the sidebar footer shows ▢; clicking it reloads the site in the normal layout and shows ▣; clicking ▣ fits it again.
- [ ] Known (WebKit): after switching away from a fitted tab and back, its scrollbar may not draw until the next load; scrolling still works.

## Chrome: Margin full screen (2026-10-26)

Reload Margin in chrome://extensions after pulling.

- [ ] Open the palette, type "full screen", Enter: the window goes full screen with no toolbar.
- [ ] Switching tabs from Margin's sidebar, opening a tab from the palette, ⌘-clicking a link: the toolbar never shows.
- [ ] Moving the pointer to the top of the screen: what happens (expected: nothing)?
- [ ] Esc, and the palette action again: which ones leave Margin full screen, and the window comes back as it was?
- [ ] Starting from Chrome's own full screen (green button): the action leaves it and enters Margin full screen.
- [ ] Going full screen with the green button, Globe-F (Fn-F) or ⌃⌘F: after a short extra animation, the window is in Margin full screen (no toolbar on tab changes).
- [ ] A YouTube video's full-screen button: the video goes full screen as usual (Margin leaves it alone), and Esc brings it back.
- [ ] Settings → "In full screen, hide Chrome's toolbar" off: the green button gives Chrome's own full screen again.

## Chrome: Margin only in full screen (2026-10-26)

Reload Margin in chrome://extensions after pulling.

- [ ] In a normal window: no sidebar. Moving the pointer to the left edge, ⌥K or ⌥S shows "Margin works in full screen." at the top left.
- [ ] Its "Go full screen": the window enters Margin full screen and the sidebar works.
- [ ] Leaving full screen (Esc): the sidebar goes away again.
- [ ] ⌘T in a normal window: the new tab shows the "Margin works in full screen" card; ⌘T in full screen: the palette as before.
- [ ] "Use in windows too" (toast or card): Margin works in normal windows; Settings → "Use Margin only in full screen" turns it back on.

## Chrome: fitted layout (2026-10-26)

> Superseded (Margin 2, Phase 3, 2026-11-05): the fitted layout, the narrow rail and the per-width first-paint placeholders are gone; the page's box and its first paint come from Margin.app's layout (Phase 3). Kept as history; don't run these checks.


Retired 2026-11-01, as above.

Reload Margin in chrome://extensions after pulling. Keep open on, in Margin full screen.

- [ ] YouTube, GitHub, Figma, Google Maps, BBC, Stack Overflow: the page fits beside the sidebar, nothing under the sidebar or cut at the right.
- [ ] Links, Back/Forward, the address bar and ⌘R behave as without Margin (GitHub: open a file, then its commit, then Back).
- [ ] Your password manager fills a login on a fitted page (e.g. GitHub sign-in). If not, say which one.
- [ ] Signed in: Gmail, Notion, Figma work normally. Teams, Outlook, Docs stay in the normal (pushed) layout.
- [ ] The sidebar footer's ▢ "Show this site normally" reloads the site unfitted; ▣ fits it again.
- [ ] Leaving full screen: newly loaded pages are normal; with one window in full screen and another not, pages in the other window aren't fitted.

## The narrow rail (2026-10-26)

> Superseded (Margin 2, Phase 3, 2026-11-05): the fitted layout, the narrow rail and the per-width first-paint placeholders are gone; the page's box and its first paint come from Margin.app's layout (Phase 3). Kept as history; don't run these checks.


Keep open on (Safari, and Chrome in Margin full screen), signed in:

- [ ] Teams, Outlook, Google Docs: a narrow icon rail on the left, the page pushed by it only. Are their left app bars and top-right buttons (profile, settings) usable?
- [ ] Clicking a tab icon in the rail switches tabs; resting the pointer on the rail opens the full sidebar over the page; moving away folds it back.
- [ ] Fitted sites (YouTube, GitHub, Figma) keep the full sidebar.
- [ ] Settings → "show a narrow sidebar of icons" off: those sites are pushed by the full sidebar again.

## One sidebar across pages (2026-10-26)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Leave a tab alone for a while (or for hours), open several tabs elsewhere, go back to it: its sidebar lists them all at once, no reload needed.
- [ ] Scroll the sidebar's tab list on one page, switch tabs: the next page's sidebar is at the same position; a new page too.
- [ ] Hover the left edge, click a tab in the sidebar: the next page shows the sidebar still open (it closes when the pointer moves away); going back, the first page's sidebar isn't left open.

## ⌘T and "+ New Tab", Arc-style (2026-10-26)

- [ ] ⌘T: the palette opens over the page you're on (no new tab left in the tab bar); the sidebar highlights "+ New Tab" fully and your tab softly (lighter than "+ New Tab"). Typing works at once (keyboard not stuck in the address bar).
- [ ] Escape, or clicking outside the palette: your tab is fully highlighted again.
- [ ] Typing a URL and Enter: it opens in a new tab; the highlight goes straight from "+ New Tab" to the new tab (never back to your tab in between).
- [ ] ⌘T on a non-web page (Settings, a PDF, Margin's start page): the palette opens on the new tab instead; clicking outside closes that tab and you're back.
- [ ] Margin's start page: its "+ New Tab" row highlights, and a typed address opens in a new tab (the start page stays).
- [ ] Safari: close a tab, ⌘T then Escape, then ⌘⇧T (Reopen Last Closed Tab): the tab you closed comes back, not an empty new tab.
- [ ] The sidebar's "+ New Tab" row does the same, with no flicker at all.
- [ ] Tabs are newest first, pins on top, "+ New Tab" right below them.
- [ ] How much of a flash do you still see on ⌘T (first one after launching vs later ones)?

## Command palette at Arc's size (2026-10-26)

- [ ] In Safari full screen, ⌥K or ⌘T: the palette matches Arc's command bar in size and place (765 wide, centered on the window, about a third of the way down, five rows).
- [ ] With more than five results, the arrow keys scroll the list and the selected row is never cut off; no scrollbar shows.
- [ ] On a page zoomed in or out in Safari (⌘+ / ⌘−), note whether the palette grows or shrinks with the page (it's drawn inside the page).

## Switching without black; ⌘T and "New tabs open with" (2026-10-26)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Switch through the sidebar, the palette and ⌥⌘↓/↑ to tabs you haven't used for a few minutes: fewer black flashes than before; switching never feels slower than about half a second.
- [ ] Start page → Settings → Switch log (development) → Copy, after a session of switching, and send it along with any black flash you saw (and roughly when).
- [ ] Safari Settings → General → "New tabs open with" → Margin, then ⌘T: Margin's palette over the page.
- [ ] With it on Homepage instead: ⌘T twice (each opening the homepage) shows a note on the second about where to set it; "Don't show again" stops it.

## Instant feedback on switching (2026-10-26)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Click a tab in the sidebar: it's highlighted at once (your page's tab softly) before the page changes.
- [ ] Switching to a tab you haven't used for a while: if it takes a moment, the small loading pill shows at the top; quick switches never show it.
- [ ] ⌥⌘↓/↑ and the palette: the same.
- [ ] Clicking your own tab again during a slow switch keeps you where you are.

## Narrow rail off (2026-10-27)

> Superseded (Margin 2, Phase 3, 2026-11-05): the fitted layout, the narrow rail and the per-width first-paint placeholders are gone; the page's box and its first paint come from Margin.app's layout (Phase 3). Kept as history; don't run these checks.


- [ ] With Keep open, a page Margin can't fit (Teams, Outlook, Docs, or "Show normally" on a site): the full sidebar beside it, no narrow icon rail; the start page's Settings has no rail switch.

## Arc's sidebar and folders (2026-10-27)

- [ ] The sidebar looks like Arc's: toggle at the top left, the space's name, folders and pins, "+ New Tab" and tabs in one list, the bottom bar (archive, spaces, +).
- [ ] "+" → New Folder: type a name, Enter. Right-click a tab → Pin to 📁 that folder; drag another tab onto the folder; drag a pin out; drag pins to reorder; drag a pin onto the tabs to unpin it.
- [ ] Click a folder to close it; with one of its tabs shown, that pin still shows under it. Double-click renames.
- [ ] An open pinned tab's × closes the tab, the pin stays. Right-click → Unpin.
- [ ] Bottom bar: click a space's emoji to switch; right-click or double-click the space name to edit it; the archive button opens "Recently archived".

## Instant switching; spaces show their last tab (2026-10-27)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Switch between two tabs in the sidebar: the highlight jumps in one go (no soft step), no tooltip pops up, and the page follows almost at once.
- [ ] Rest the pointer on a row, switch away with the keyboard, switch back without moving the mouse: no hover or × on that row until you move.
- [ ] Click another space's emoji: that space's last tab comes to the front; an empty space opens the start page; ⌃⌘←/→ the same.
- [ ] Close the tab you're on (× or ⌘W): you stay in the same space, on its last used tab.

## A tab that slept through an update (2026-10-27)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Rebuild Margin with a few tabs open, leave one unused (asleep) during the rebuild, then switch to it: its sidebar works (switching from it lands), no stuck highlight or pill.
- [ ] If Margin ever stops responding on a page, a note offers Reload after a few seconds; Reload fixes it.

## An empty screen while switching (2026-10-27)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Click another tab in the sidebar: the page you're leaving turns into a plain gray card at once (no flash of its content), a spinner shows in the middle if it takes a moment, then the other tab appears.
- [ ] Switch back and forth quickly: coming back to a tab never shows the gray card or a spinner before its page.
- [ ] Same from Margin's new-tab page, from the palette, with the sidebar on auto-hide (the whole page goes gray), and on a fitted site.
- [ ] ⌘T and "+ New Tab" show no gray card.
- [ ] Hold ⌃⌘↓: the tabs go by with their content (no gray cards); one press to a slow tab shows the gray card after a moment.
- [ ] Tab overview: tabs you left through the sidebar may look gray there (accepted); say if that bothers you.

## A tab shown for the first time (2026-10-29)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] ⌘T, an address of a busy site (youtube.com, a Google search), Enter: as the new tab comes up there's no dark frame at all; record the screen and step through it frame by frame around the switch.
- [ ] While the new tab loads behind, nothing flickers: not the page you're on, its cover or highlight, nor Safari's tab bar or address bar if they're showing.
- [ ] ⌘-click a few links (they open behind), wait a few seconds, then click their rows in the sidebar: no dark frame either.
- [ ] With a video playing in the page you're on, ⌘T and an address: the video doesn't pause and resume as the new tab is introduced.
- [ ] After the new tab is shown: the sidebar highlights it and stays in its space; ⌃⌘↓ goes on to the next tab, ⌃⌘↑ back.
- [ ] If anything above goes wrong, say so: Safari's log (Console, process Safari, `hideContentUntilPendingUpdate`) and Margin's switch log (`introduced` on those switches) show what happened.

## Tabs of the space kept ready (2026-10-29)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Use a few tabs of a space, leave one for a minute or more, then switch back to it with Safari's own tab bar or ⌃Tab: no dark flash. The same from Margin's sidebar.
- [ ] Settings › "Keep the tabs of the space you're in ready…" shows 30; set 0 and the flashes from Safari's own switching come back after a minute; set it back.
- [ ] After 30 minutes without using Safari, Activity Monitor's Energy tab shows Safari's web content processes going quiet again.
- [ ] A tab Safari unloaded (shown as reloading when you click it) still loads only when clicked.

## A new tab from ⌘T shows once it has loaded (2026-10-28)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] On a page, ⌘T, type an address of a slow site (youtube.com), Enter: the page you were on stays, covered by the empty screen with its spinner, and the new tab's row appears in the sidebar at once, highlighted; no dark empty tab. Once the site has loaded it comes to the front, the sidebar open and scrolled as before.
- [ ] The same with a search (words, Enter): the results come to the front once loaded; Margin's search engine (Settings) doesn't change because of it.
- [ ] Meanwhile, click your own tab's row: you stay; the new tab stays in the sidebar, loaded, and shows when clicked. Same if you pick another tab in Safari's tab bar.
- [ ] Meanwhile, close the new row with its ×: nothing comes to the front, no notice.
- [ ] In a text field (a comment box), ⌘T, an address, Enter, then type: nothing goes into the field; Escape: you stay, the new tab stays behind. ⌘T again while it loads: the palette opens and the new tab stays behind.
- [ ] A site that keeps loading and draws nothing (or a very slow one): it comes to the front after about 5 seconds, as far as it got. (2026-11-02: a site that has drawn comes to the front then, loaded or not.)
- [ ] ⌘T, Enter, then switch to another app or window before it loads: Margin doesn't pull the window forward; back in it, the new tab is in front.
- [ ] From Margin's start page (`#launcher`) "+ New Tab": an address there behaves the same.
- [ ] In a fitted site (Keep open + Fit pages beside the sidebar): the same, the cover over the page only.
- [ ] (2026-10-29) As the new tab comes to the front there's no dark flash: the same cover, then the page fading in. Try a busy site (youtube.com, a Google results page) and record the screen if anything flickers.
- [ ] A site that focuses its search or login field (github.com/login, duckduckgo.com): typing goes into the field once it's shown.
- [ ] ⌘-click a link (it opens behind), then click its row in the sidebar: no dark flash either.

## Switching, getting ready, one copy in charge (2026-10-28)

Install the build once, then **quit and reopen Safari** (an earlier copy of Margin can keep running until Safari quits).

- [ ] Quit and reopen Safari, allow unsigned extensions: while Margin starts, a page you're looking at shows "Getting your tabs ready…" over everything for a moment (or nothing, if it's quick), then the sidebar with your spaces. Clicking another tab right away switches to it once and stays there.
- [ ] After that relaunch: are your spaces, pins and folders still there? (Safari may clear an unsigned build's data at each launch: Start page → Settings → Switch log, look for `emptyStorage`.)
- [ ] Switch to a tab Safari hasn't loaded since the launch: Safari shows its empty view briefly, then the page; Margin's sidebar on it shows that tab highlighted, in its own space, open if the sidebar was open, from its first frame.
- [ ] Switch among loaded tabs with the hover sidebar open and its list scrolled: the next page shows the same sidebar (scroll, open, highlight) with no jump. Leave a tab unused for a few minutes and switch to it: the old page stays covered until it's ready, no black frame.
- [ ] Close a tab from another window or Safari's tab bar, then click its row in a sidebar that still lists it: "That tab is no longer open." and the row goes; no highlight sitting on it.
- [ ] Rebuild in Xcode while Safari runs, then click rows in pages that were open: they switch (no 2–3 s highlight going back). A tab that was asleep through the rebuild shows the current sidebar when you switch to it (not the old one first).
- [ ] Spaces stay right: move tabs between spaces, rebuild, relaunch, switch from the palette to a tab in another space: the sidebar shows that tab's space at once and the tab stays in it.
- [ ] After a rebuild, a hidden page whose address has a `#` (Gmail) reloads once in the background; the tab in front of a minimized window too; no page keeps reloading (Safari's log: no repeated loads of the same hidden tab).
- [ ] A notice's Reload button reloads a page whose address has a `#`.
- [ ] Start page → Settings → Switch log (development) → Copy: switches show `preparation.outcome: "ready"` for loaded tabs; errors only for tabs that closed.

## Swipe between spaces (2026-10-27)

- [ ] With two or more spaces, swipe two fingers left over the sidebar: the list follows your fingers, the next space slides in, and on letting go it's shown with its last tab in front.
- [ ] Swipe right: the previous space. A short, slow swipe slides back. A quick flick switches.
- [ ] At the first or last space the list only stretches a little and comes back.
- [ ] Scrolling the tab list up and down still works; a sideways swipe on the page itself still goes back/forward.
- [ ] Same on Margin's new-tab page and with the sidebar on auto-hide: while it's out, swiping keeps it out on the page that comes forward (clicking a space's icon too).
- [ ] Swipe, then right away swipe again or scroll the list: it responds at once (not after a pause).

## Like the browser's own UI (2026-10-27)

- [ ] ⌘+ / ⌘− on a page: the page zooms, the sidebar and the frame stay the same size; the page still starts right after the sidebar; resizing the sidebar, its menus and swiping still line up.
- [ ] Pinch over the page zooms it; pinch over the sidebar does nothing.
- [ ] On Margin's new-tab page, ⌘+ zooms the launcher only.
- [ ] Try to select or drag text/icons in the sidebar, palette or new-tab page: nothing. Typing and selecting in the space name, rename fields, the palette and Settings fields still works.
- [ ] Right-click: on a tab, pin or folder, Margin's menu; anywhere else on the sidebar, the frame strips or the new-tab page, nothing; in a text field, the usual Cut/Copy/Paste.

## Tabs keep their spaces (2026-10-27)

- [ ] Put tabs in two or three spaces, rebuild Margin in Xcode: every tab is still in its space.
- [ ] Quit Safari with tabs in several spaces and reopen it (tabs restored): every tab is back in its space, and clicking a space brings its last-used tab.
- [ ] If Safari opens with a new window: History › Reopen All Windows from Last Session: the reopened tabs go back to their spaces.

## ⌘T with no flicker (2026-10-27)

- [ ] With Safari's "New Tab" moved to another shortcut (System Settings › Keyboard › App Shortcuts): ⌘T on a page opens Margin's palette at once, no tab appears, nothing flickers; Escape leaves you where you were; choosing a page opens one new tab.
- [ ] ⌘T on Margin's new-tab page and in a fitted site: the same.
- [ ] ⌘T with the address bar focused, on Safari's own Start Page or a PDF: a new tab with Margin's palette opens (Margin's ⌘T shortcut, app-wide).
- [ ] ⌃⌘← (previous space) still works on web pages; ⌃⌘→ everywhere.

## The set-up window (2026-10-28)

Run `scripts/make-xcode.sh`, then Run in Xcode (the reports need the packaged app; turn off a temporary copy of Margin).

- [ ] The window opens titled "Set up Margin", fits the screen, can be resized and minimized, and keeps its place after ⌘H and back.
- [ ] Turn Margin off and on in Safari's Extensions: the first step follows within a few seconds; "Open Safari Settings" opens Margin's page there.
- [ ] Load a page in Safari: "every website" turns done or to do to match Edit Websites… (change it, load a page within a minute: it follows).
- [ ] "Test: ⌘N, then +": with both new-window and new-tab settings on Margin it says "It works." and the step is done; with "New tabs open with" on Homepage, it fails naming the new-tab setting; on Start Page, it times out naming it.
- [ ] Quit and reopen Safari: the new windows and tabs step is to do again until a new window and tab open Margin's page.
- [ ] "Test: press ⌘T in Safari": with the App Shortcut set, passes; without it, fails ("Safari opened a new tab…") when new tabs open Margin. Clicking Safari's + afterwards leaves ⌘T done.
- [ ] Quit the app, use Safari a while, reopen it and run a test at once: it still hears Safari.
- [ ] "Copy “New Tab”" and "Copy Karabiner rule" put the text on the clipboard; "Open Keyboard Settings" opens Keyboard settings.
- [ ] Dark mode looks right.

## A tab Safari hasn't loaded (2026-10-29)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Quit and reopen Safari with several tabs in a few spaces (Safari brings them back unloaded), then:

- [ ] Click rows of tabs you haven't opened since the relaunch: the page you're on stays, covered by the empty screen with its spinner, the row highlighted; then the tab comes up drawn. No dark window at any point; record the screen and step through it frame by frame.
- [ ] The same with ⌃⌘↓ / ⌃⌘↑, a space chip in the sidebar (its last tab unloaded), ⌃⌘→, a tab picked in the palette, and closing the tab you're on with its ×.
- [ ] Hold ⌃⌘↓ over several unloaded tabs: the highlight keeps moving, nothing dark shows for the tabs passed; where you let go, that tab comes up once loaded.
- [ ] While one loads, click another unloaded row: that one comes up, drawn; the first shows at once when clicked later. Double-click a row, or click it again while it loads: the cover stays until it comes up, no dark frame.
- [ ] A heavy site unloaded (a news site, YouTube): no dark frame as it comes up, not even a short one.
- [ ] A space chip whose last tab is unloaded, then Escape while it loads: you stay on the page and space you were on.
- [ ] From a PDF or Safari's Start Page in front, ⌃⌘↓ to an unloaded tab: it comes up at once, as before (dark while it loads: nothing can cover a page Margin doesn't run in).
- [ ] An unloaded tab in another window, picked in the palette: that window comes forward at once, covered, and the tab comes up once loaded.
- [ ] The tab keeps its history: Back goes where it went before the relaunch; it's scrolled where you left it.
- [ ] While it loads, nothing flickers: not the page you're on, its cover, nor Safari's tab bar or address bar if they're showing.
- [ ] A slow site (youtube.com) unloaded: it comes up once it has drawn (2026-11-02; it waited for the load before), or about 1.5 s after it started loading, as far as it got.
- [ ] ⌘-click a link to a slow site, then click its row at once: the page you're on stays covered until it has loaded, then it comes up drawn.
- [ ] If a dark window still shows: Start page → Settings → Switch log (development) → Copy, and look at `restored` and `introduced` on those switches (`not loaded`: Safari didn't load it behind; after two of those Margin stops trying until Safari restarts). Safari's log (Console, process Safari) around them: `restoreFromSessionState`, `Not dispatching`, `hideContentUntilPendingUpdate`.

## A press on a tab switches (2026-10-29)

- [ ] Press (don't release yet) on another tab's row: it highlights and comes to the front while the button is still down; releasing does nothing more. The same for a pin whose tab is open.
- [ ] Click quickly through several tabs: each switches once, nothing flickers or switches back.
- [ ] Double-click a tab's row: one switch.
- [ ] ⌃-click or right-click a row: its menu, no switch. A click on a row's ×: it closes, no switch.
- [ ] Drag the tab in front to a space chip, into the pinned area, into a folder: it works. Pressing another tab and dragging: it comes to the front, nothing drags.
- [ ] Drag a pin that isn't open, and a folder: they move, nothing opens.
- [ ] With the sidebar open over the page (hover): a press switches and the sidebar stays open on the next page.

## Margin installed with `npm run safari` (2026-10-29)

- [ ] Safari → Settings → Extensions: one Margin; turn it on, allow it on every website.
- [ ] Quit and reopen Safari: Margin is still on, with your spaces and pins; no "Allow Unsigned Extensions" needed.
- [ ] Change something (or `git pull`), `npm run safari` again: Margin stays on, and pages show the new build as you switch to them.
- [ ] Run `npm run safari` again: right after it, Safari → Settings → Extensions still lists Margin, turned on (the script adds it again until the system lists it; it warns if it never does).

## Margin 2: the profile handoff, live in Test A and Test B (2026-11-06)

(Superseded 2026-11-16: the profile handoff, its live cover, the dev hook's switch kinds and `tools/handoff-lab/` were removed with the overlay over Safari; the lab and its results are in git history before that date. Kept as history.)

The freeze-based switch between profiles, with the window you leave parked out of sight (`docs/HANDOFF.md`). Build Margin.app from `feat/profile-handoff`. **Only in Safari's Test A and Test B profiles**, never your own. Each switch holds the whole screen still for about a second.

Set-up:
- Margin.app has Full Disk Access (for Safari's profile names). Test A and Test B have one window each, Test A's in full screen with Margin's sidebar.
- Turn the handoff on, then quit and reopen Margin.app (it's read at launch):
  `defaults write com.unibox.margin MarginHandoff -bool YES`
- Keep the log open:
  `/usr/bin/log stream --style compact --predicate 'subsystem == "com.unibox.margin"' | grep -E 'handoff|private calls|profile switch|dev hook'`
- At launch it says `handoff: on (MarginHandoff is set)`, `private calls on macOS …: freeze ok, spaces ok, park ok (…)` and `private calls: cross-process self-test park N ms, …`. A `park off` or `freeze off` there: stop, and send me the line.
- Margin's lines hold ids, window numbers, counts and milliseconds only, never a page's title or address. Send me any line that shows one.

The honest numbers, until gate G16 measures them:
- **A parked window:** about 1.0-1.45 s of still screen behind the cover (Safari Technology Preview: 1.09-1.32 s).
- **The first switch to a profile** since Safari started (a new window): about 1.3-1.7 s.
- **A slow switch:** still for 1.7 s (Margin's limit), then you see the rest of Safari's slide.
- **"Close windows to save memory":** about 1.1-1.7 s still, then about 0.3 s of the new window, then about 0.15 s still again as the old one closes. Not measured yet (gate G3). Pages reload when you come back.
- **More than one display:** today's slide, 0.4-0.65 s.
- **For comparison, before:** a 0.4-0.65 s slide, with Margin's sidebar gone for about 180 ms.

**Switching.**
- [ ] Switch Test A → Test B and back ten times (⌃⌘→ / ⌃⌘←, or a space of the other profile in the sidebar). Each time: "Switching to Test B…" covers the page, the screen holds still for about a second, then Test B's window is there in full screen with its sidebar. No slide. Mission Control shows one Safari full-screen Space, not two.
- [ ] Each switch is one `handoff:` line: `safari:…#N → safari:…#M (park+freeze, parked target), frozen T ms (result 0): …`. Send me every line with `late`, `recovered` or `aborted`, and the frozen times.
- [ ] Each window comes back as you left it: its tab, its scroll, text you typed, a video's place.
- [ ] Swipe the sidebar from Test A's last space into Test B's: the slide finishes first, then the screen holds still. It never freezes mid-slide.
- [ ] Type in a page during a switch: the letters go to the window you're leaving until Test B is asked for full screen, then to Test B. Margin's keys queue: ⌃⌘→ pressed during a switch is another switch after it. ⌘T during a switch does nothing (the log says `… key mid-switch: dropped`).
- [ ] Hold ⌃⌘→: at most one switch to the other profile per press.

**Media.**
- [ ] Play a video with sound in Test A, start Picture in Picture (it needs a click in the page), switch to Test B: the PiP window stays over Test B and the sound goes on. Switch back: the video is where it was.
- [ ] Not Margin's: AirPods that switch to another Mac can pause what's playing. If media pauses as you switch, check whether the AirPods moved (Control Centre's sound menu) before telling me.

**Windows coming back.**
- [ ] With Test B parked, a link from another app (Mail, Messages) that Safari opens in Test B: Margin switches to Test B's window, with that tab in front. The log says `used while parked (tab …)`. If Safari opens it in Test A's window, nothing moves.
- [ ] ⌘` and the Window menu: choose Test B's parked window. Margin switches to it (`used while parked (focus …)`). No second switch follows by itself.
- [ ] ⌘W on the window shown, then click Safari in the Dock. To you it's one window: about 0.5 s after the ⌘W, every parked window closes too, with no drafts check (`the shown window N … closed by the person: the 1 parked close too`, then `… 1 parked closed`). Their tabs are kept as Margin tabs that aren't open. The Dock click opens Safari's own new window. Switching to Test B then makes a new window with its tabs from Margin's records (about 1.3-1.7 s).
- [ ] Put the Mac to sleep during a switch: the screen comes back at once and one window is in front (the one you left, or Test B). After the wake, a parked window macOS brings back is parked again within 3 s, never switched to (`a wake: any of the N parked found back in the next 3 s is parked again`).
- [ ] Quit Safari with Test B parked, then open it again: the windows it restores are normal windows. Each is parked the first time a switch leaves it.

**Quitting and crashing.**
- [ ] Quit Margin.app with Test B parked: Test B's window is closed by its copy, with no drafts check (text typed there is lost). Only the shown window stays. The log says `… at quit (N ms)`. Reopen Margin.app and switch to Test B: a new window with Test B's tabs, each page back at its scroll place once.
- [ ] `npm run safari` with Test B parked: the same as a quit.
- [ ] Only if you want to try a crash: `kill -9` Margin.app's pid with Test B parked. Test B's window comes back by itself as a normal window. Open Margin.app again (Safari still running): it's parked again with no switch, and the shown one stays. The log says `Margin.app didn't quit cleanly with 1 parked window: 1 parked again`.

**Close windows to save memory.**
- [ ] Turn it on in Margin's Settings with Test B parked: Test B's window closes (unseen), unless a page in it has unsent text. Then it stays, and the notice says "Kept Test B’s window open: a page in it has text you haven’t sent." with **Close window**.
- [ ] Switch with it on: two still moments (Test B shown, then Test A closed), and Test A's pages reload when you come back.
- [ ] Type in a field in Test A without sending, then switch: Test A isn't closed. The notice in Test B says "Kept Test A’s window open: …". **Close window** closes it at once, with no other check.

**What stops a switch.**
- [ ] A dialog open in Test A (an `alert()`, "Leave page?", a permission prompt): no switch, and the notice says "Finish the dialog in this window first."
- [ ] A second Test A window you open yourself (⌘N) is left alone: never parked, never switched to. Margin's pins and tabs open in Test A's own window. A switch from your second window leaves it where it is (`the window left is one the person opened`).
- [ ] A second display (or Sidecar): switches show today's slide, and the window you leave stays in its own full-screen Space (one more Space in Mission Control). The switch's line says `keep (2 displays: kept in its own Space)`. Unplug it: the next switch freezes and parks again. Several displays will work like one later.

**Seen on purpose:**
- A recovery after a step failed: a second full-screen entry (0.8-1.0 s) you can see, then the window you left in front again, with "Couldn’t switch to Test B: …".
- A late reveal: after 1.7 s, the end of Safari's slide.
- Close mode's two still moments.

**The dev hook** (development only, Test A and Test B only, removed before production). It drives the same switches from a terminal, without clicks. Turn it on with `defaults write com.unibox.margin MarginDevHooks -bool YES` (no relaunch), off with `defaults delete com.unibox.margin MarginDevHooks`. It refuses anything unless the window shown and the target are Safari's own Test A and Test B. Every notification is one `dev hook: …` line, honoured or refused.
- [ ] `swift tools/handoff-lab/devswitch.swift switch "Test B" --wait 3`, then click into Test A's window: the switch runs as a key press would (`dev hook: switch to Test B from …`).
- [ ] `… devswitch.swift dump`: one line each for the private calls, the choices, the registry, the aftercare and the last 5 switch lines.
- [ ] `… mode --freeze off`: Test A and Test B's switches show the slide, and windows are still parked. `--old close`: close mode. `--old keep`: the window you leave stays in its own full-screen Space. `--freeze on --old park`: back to normal. These last until Margin.app quits.
- [ ] `… fail fullscreen`, then switch: the screen holds still 1.7 s, Test B's window shows as a normal window for a few seconds, then Test A is in full screen again with "Couldn’t switch to Test B: Safari’s window didn’t go full screen. Nothing was closed." Test B is parked again.
- [ ] `… fail park`, then switch: Test B shows as usual, and Test A is closed (nothing typed in it) or kept as a normal window on the Desktop. Parking is off until Margin.app quits (`park off for this session`): later switches close the window you leave.
- [ ] `… fail show`, then switch: Test B's parked window is closed by its copy (its tabs kept), and a new Test B window opens (about 1.3-1.7 s). Parking is off until Margin.app quits.
- [ ] `… fail reveal`, then switch: it looks as usual, and the log says `freeze off for this session`. Later switches show the slide.
- [ ] `… alternate 30 --every 4`: 30 switches, Test B then Test A. Gate G16 does the same from the lab (`tools/handoff-lab/README.md`).

**Before production.**
- [ ] The dev hook goes: `git grep -n DEV-HOOK` lists every part. Delete `app/engines/webkit/safari/DevHooks.swift`, `app/engines/webkit/safari/tests/devhooks-tests.swift` and `tools/handoff-lab/devswitch.swift`, and every marked line in `Shell.swift`, `Handoff.swift`, `tools/app-tests/` (`run.sh`, `tests.swift`, the fake world in `handoff-tests.swift`) and the lab's `devSwitch` (G1's `--dev-hook` and G16 need another way to drive Margin by then). Then `npm run test:app`, and `defaults delete com.unibox.margin MarginDevHooks` on every test Mac.
- [ ] The handoff's gate (`MarginHandoff`) is decided by the gates' results, not left to a default someone set.
## Margin 2 Phase 6: user themes (2026-11-06)

Build with `npm run safari`. Use a copy of a theme to import, never one of Margin's folders as it is: `cp -R app/shared/ui/themes/neubrutalism ~/Desktop/my-neo`, then in `~/Desktop/my-neo/theme.json` set `"id": "my-neo"` and `"name": "My Neo"`, and delete `first-paint.css`. Check it first: `MARGIN_THEMES=~/Desktop/my-neo npm run test:security`. Make a `.margintheme` too: `npm run theme:pack ~/Desktop/my-neo ~/Desktop/my-neo.margintheme`.

1. **Import a folder over full screen.** Safari in full screen, Margin's new-tab page, Settings › Import Theme…. The file panel shows over full-screen Safari, not on another Space. Choose `my-neo`. The window draws My Neo at once, with a dark bar at the top: "Previewing “My Neo” 1.0.0 by Margin. Use this theme?". The pages move to My Neo's box.
2. **Cancel.** Press Cancel: the theme from before comes back. Import again and press Escape: the same. Import again and wait 30 s: it ends by itself and Settings says so.
3. **Use it.** Import again, press Use Theme. Settings lists “My Neo” 1.0.0 with Remove, and the Theme menu shows My Neo. Other profiles keep their theme; their Settings list My Neo too.
4. **The `.margintheme` file.** Change the version in `theme.json` to 1.1.0, pack it again, import the file: the bar says "Replaces version 1.0.0". Use it.
5. **A broken theme.** Add an `evil.js` file to the folder and import it: nothing previews, Settings says it can't use it and names `evil.js`. Finder's Compress on the folder, renamed `.margintheme`: imports like the folder.
6. **The theme's own settings.** With My Neo in use, Settings shows "Settings of “My Neo”" with its sidebar width. Change it: the sidebar follows.
7. **Remove while in use.** Remove “My Neo” and confirm. The window goes back to Arcadia at once. A second profile that used it goes back to Arcadia too.
8. **Fallback.** Hard to make by hand: skip unless a theme goes blank. A theme Margin can't draw shows Arcadia with "Margin couldn’t draw the theme you chose…" and Settings and OK.
9. **After an import, resize the window** (or dock the Web Inspector): the pages still follow the box. (In the off-screen app tests an overlay that had the keyboard got no resize events; on screen it should.)
10. Light and dark system modes: the bar looks the same in both.

## Margin 2: Safari reliability (2026-11-05)

`npm run safari` from `fix/safari-reliability`, then `npm run log:app` (or `scripts/margin-log.sh 5`) in a terminal to watch Margin.app's log.

**Bindings through blips** (the overlay that disappeared from the third profile's window).
- [ ] Three profiles, each with one window in full screen on the same display (each in its own Space), Margin's sidebar over each. Swipe between their Spaces quickly, back and forth, for a minute, and use ⌃⌘ arrows (or Mission Control) between them too. Every window keeps its sidebar the whole time; none goes away and stays away.
- [ ] The log may show `…: window N missing from one read (kept for 3 s)` and `safari: a read of the window server without the browser's windows (…)` or `the window server gave no list (…)` during the swipes. It should never show `is no longer window N` for a window that's still open. Send me those lines with the times: they say what the window server did.
- [ ] Leave all three alone for 5 minutes, then come back to each: the sidebar is there over each one.
- [ ] Close one of the three windows (⌘W): its sidebar goes with it, and the log says `is no longer window N: closed in the browser`. Nothing is drawn over the desktop or another window.
- [ ] Quit Safari with the three windows open, then open it again: the sidebars come back as before. The log's drops say `its copy isn't linked` or `closed in the browser`, not 3 s later.
- [ ] Type in the palette (⌥K) while swiping to another Space and back: the keys still go to the palette or to Safari, and nothing is typed into an unseen field.

**An update never leaves a stale Margin.app** (the "Margin isn't connected" after an update).
- [ ] With Margin linked in every profile, run `npm run safari` again (with `npm run log:app -- --stream` open). The script prints `quit the running Margin.app (pid N)`. Within about 10 s the log shows that pid's goodbye (`link down (safari:…): stopped: Margin.app quit` for each profile), a new pid's `listening on 127.0.0.1:…`, and `hello: safari:…` for every profile, with no `SFErrorDomain` line.
- [ ] Right after that, open a window of a profile that had none: it gets its sidebar within a few seconds.
- [ ] `ps -ax | grep MacOS/Margin` shows one Margin.app (plus the grep), never two.
- [ ] Each link now shows as `wantLink: link handed to Safari (port P, #n)` and then `link #n reached the extension`. If you ever see `link #n not passed on: SFErrorDomain 1`, send me those lines with the time, and say whether you had just run `npm run safari`, quit Safari, or neither.
- [ ] Open a new tab while Margin.app is quitting after an update: it says "Margin.app isn't running" (with Start) or, briefly, "Margin.app isn't answering" (no Start), and becomes Margin's within about 10 s without a click.

**Telling same-bounds windows apart** (the empty sidebar over a page after a relaunch). Three profiles, one window each in full screen on the same display, each in its own Space; `npm run log:app -- --stream` open.
- [ ] First, what the fix rests on: whether Safari marks a full-screen window's page hidden when another Space shows, and how fast. Swipe from one profile's Space to another's, slowly, then quickly, a few times. For each swipe the log should have `the active Space changed (…)` and, from the copies, `windows report at …: N … hidden HH:MM:SS.mmm` for the window you left and `… shown HH:MM:SS.mmm` for the one you came to. Send me those lines with the Space change lines around them: how long after the Space change (or before it) each comes is what Margin waits for. If the window you left never says `hidden`, tell me: then Margin can't tell the profiles' windows apart this way, and nothing is drawn over them until a focus change, as before.
- [ ] Quit Margin.app with the three windows open and one showing, then start it again (`npm run safari`, or open Margin.app): within about 2 s of the copies linking, the sidebar is over the window you're looking at. The log says `…#N is window W: visible: its page alone says it's shown (since …), window W the only one on screen with its bounds (3 window(s) with them, all reported)`. Before, it stayed empty.
- [ ] Swipe to each of the other two: each gets its sidebar within about 2 s of the slide ending, and never another profile's sidebar (check the profile mark and the tabs). Swipe back and forth quickly for a while, then stop on one: its own sidebar comes within about 2 s.
- [ ] Open a Private window and put it in full screen on the same display. Swiping to it never shows a sidebar over it. The log says `window W (on screen, …) not bound from its page: 4 window(s) have its bounds, 3 reported (a Private window, or a profile without Margin?)`. Swipe back: the others keep theirs.
- [ ] One profile with two full-screen windows: both get their sidebar as before. The log may say `settled focus: the only window its copy calls focused …`.
- [ ] Send me any lines like `settled focus can't bind window W: …`, `focus heard at … not used: …`, `focus heard: window N at …` / `focus heard: none (WINDOW_ID_NONE) at …` and `safari: the front window: …` from a time a window stayed without its sidebar for more than a few seconds. They say what Safari's focus flags did across profiles.
- [ ] A sidebar that disappears from a window while you look at it, with `is no longer window W: its page has said it's hidden …`: tell me the time. That line means the pages contradicted the binding.

**Windows Margin.app doesn't draw over** (the empty sidebar beside a page).
- [ ] With Margin linked, open a normal (not full-screen) Safari window and load a few pages there: they fill the window as in plain Safari, with no grey area at the left and no frame. Reload one: still none, from its first frame. The log says `safari:…#N: told not drawn: not in full screen (or no theme yet) for 1.5 s`.
- [ ] Put that window in full screen: once its sidebar shows, its pages are in their box beside it (the log says `told drawn: bound, and in full screen`). Take it out of full screen: about 1.5 s after the animation its pages fill the window again.
- [ ] Three profiles in full screen on one display, as above. If a window ever shows no sidebar for more than 2 s, its page fills the window (no empty grey gutter beside it), and the log has `told not drawn` for it. When its sidebar comes back, the page goes back in its box without first jumping somewhere else.
- [ ] Swipe between the three Spaces for a while: no page loses its box or jumps as its Space slides in, and the log has no `told not drawn` line for a window that kept its sidebar.
- [ ] In a normal window (or one showing no sidebar), press ⌘T: Margin's new-tab page opens there with its address field (not nothing, as before). Use File › New Tab or the + button too: the new tab stays. In a full-screen window with its sidebar, ⌘T still opens the palette.
- [ ] Press the sidebar's key (⌥S, or yours) in a normal window: nothing happens, and the log says `toggle-sidebar heard in window N: Margin.app draws nothing over it`.
- [ ] Open a new full-screen window (⌘N in full screen) and wait: Margin's launcher and palette show as soon as its sidebar does. The log may say `palette push for window N (…): … held 1.5 s for it to show` then `given to its overlay as it showed`. Send me any `dropped: no overlay was shown there within 1.5 s` line with the time.
- [ ] Any `… reached the extension (page): the app's hot keys were …` line in the log: send it with the time. It says why the app didn't take the key.

**The new-tab page** (the "Margin isn't connected" in another profile).
- [ ] If you see "isn't running", "isn't connected" or anything like it again, note the exact words and the time, and which window (full screen or not, which profile). "Margin.app isn't running" is the new-tab page; "<Profile> isn't open in Safari" comes from switching to another profile's space.
- [ ] With Margin linked, open a new tab in a normal window: it says "Margin.app hasn't placed this window yet", with the address field and no Start button. Type an address: it opens there.
- [ ] Quit Margin.app with a new tab open in each profile's window, then open Margin.app again: each of those new-tab pages stops saying "Margin.app isn't running" within a few seconds of the link, including ones in Spaces you weren't looking at (check each when you switch to it).
- [ ] With a new tab saying "Margin.app isn't running", start Margin.app from Applications, then press Start on that tab: the page reloads as Margin's (no second app, no "didn't answer" text).

**Why a link went down, in the log** (the 19:54:53 drop nothing explained).
- [ ] Quit Safari with Margin linked, then open it again. For each profile the log has `background started (kept link: …, page state before: …, last stop: …)` from the copy, and `link down (safari:…): closed by the extension (1001 going away)` (or another code) from the app as Safari quit. Send me those lines.
- [ ] With Margin linked, put the Mac to sleep for a minute and wake it. The link stays (no `reconnecting` dimming). The log may say `paused N s (a link check ran late)` from a copy, and `listener waiting: …` or `listener still waiting after 5 s: made again` from the app. Send me those lines with the times.
- [ ] Any time a sidebar dims with "Reconnecting", send me the lines around it. They now say who closed the link and how: `closed by the extension (…)` or `dropped: … (code)`, the `kept link try n of 5 (port P): …` lines, and `socket ended before its hello …`. Notes a copy made while its native port was down come in a bunch with `(at HH:MM:SS.mmm)` in front, at their own times.

**The socket guard** (it could turn a profile's link off for good).
- [ ] Nothing to do unless it fires. If a new tab ever says "Margin turned its link off at <time> after a socket never opened", send me the log lines with `socket guard` in them (`npm run log:app | grep -i "socket guard\|sockets off"`), then press Try again: the page becomes Margin's within a few seconds.
- [ ] After updating to this build, every profile links as before. A profile that was off before this build (new tabs always said "Margin.app isn't running" there, whatever you did) links now; the log says `an old lasting off (until another version) was left: removed, sockets on again` for it.

**Safari's profile names** (Personal and Test showed as "Profile 2" and "Profile 3").
- [ ] `scripts/margin-log.sh 5 | grep "safari profiles"`: the line lists `s-8d454f81-…` under “Personal” and `s-4282ea5b-…` under “Test”, each with `(VSNN5UW99X, 2 entries)`. Send me the line if either shows another id or `no copy yet`.
- [ ] The sidebar's profile marks and the space menus say “Personal” and “Test” with Safari's symbol, not “Profile 2” and “Profile 3”. Switch to a space of a profile with no window open: the notice says "File › New Window › New Personal Window" (or Test), a menu item Safari has.
- [ ] `scripts/margin-log.sh 5 | grep "isn't any Safari profile's"` shows nothing. A line there names a copy that said hello but that no profile in Safari's files maps to: send it to me.

**A signing change** (Personal's and Test's spaces would start fresh). Only once the check above shows the right ids: the first correct read saves the link to Safari's profiles that the carry-over needs.
- [ ] `npm run safari` as usual: no question about signing.
- [ ] `npm run safari -- --unsigned`: it warns that the installed copy is signed with team VSNN5UW99X and this build would be unsigned, and asks `Build and install it anyway? [y/N]`. Press Return: it stops, and nothing is installed. Only if you want to try the carry-over: answer y, then turn on Safari › Settings › Developer › **Allow unsigned extensions** and Margin in Safari › Settings › Extensions, and open a Personal and a Test window. Their sidebars show the same spaces and tabs as before, not a fresh "Space 1". The log says `safari: s-8d454f81-… → s-… (Safari profile A8C3B0E9-…): data carried over (…)`, and the profile menus show one “Personal” and one “Test”. Then `npm run safari` (signed again, answer y): the log says `s-… → s-8d454f81-… (…): data carried over`, and the spaces are still yours. Send me the lines if a profile showed fresh spaces at any point.

**Fast tab switching** (the highlight flicker while moving through tabs fast with the keys). A window with Margin's sidebar and 8 or more tabs in its space.
- [ ] Hold ⌃⌘↓ (or your next-tab key) for about two seconds, then let go. The sidebar's highlight moves down steadily and never jumps back to a tab it already passed. It stops on the tab where you let go, and that tab is the one shown. Safari may show some of the tabs on the way, but not every one. Then hold ⌃⌘↑ the same way.
- [ ] Tap ⌃⌘↓ quickly 5 or 6 times: the highlight keeps up with the taps and ends on the 5th or 6th tab down, with no step back at any point.
- [ ] Tap ⌃⌘↓ then ⌃⌘↑ at once: the highlight goes down one and back, and stays on the tab you started from. It doesn't go down a second time.
- [ ] Tap ⌃⌘↓ twice, then click the row of the tab you started from at once: the highlight ends there and stays there.
- [ ] Single presses with pauses work as before: each one moves one tab, and none is skipped.
- [ ] With three profiles that have spaces: hold ⌃⌘→. The highlight goes through the current profile's spaces and stops before the next profile's. At most one switch to another profile's window happens per press. Press ⌃⌘→ again (not held) and it goes on to the next profile's space as before.
- [ ] One profile with several spaces: hold ⌃⌘→. The spaces go by one at a time and it stops where you let go.
- [ ] The page itself may still blink as Safari swaps tabs: that's Safari's own drawing, and this doesn't change it. Tell me if the page shows a tab that the highlight isn't on, after you let go.

**The keyboard and the launcher** (a focused field in Margin's sidebar while typing went to Safari). `npm run log:app -- --stream` open.
- [ ] In a full-screen window with Margin's sidebar, choose New Window from the palette: the new window's launcher takes what you type at once, with no click. The log has `overlay shown over …#N` and then `…#N took the keyboard`, in that order.
- [ ] ⌘N in full screen: the same. The new window's launcher takes typing without a click as soon as its sidebar shows.
- [ ] Quit Margin.app with a window showing Margin's new-tab page in full screen, then open Margin.app again: the launcher is not focused, and typing goes to Safari as before. The log has no `took the keyboard` line for it.
- [ ] Open the palette (⌥K), then take the window out of full screen (or swipe to another Space with the palette open): the palette closes, and when the sidebar is back nothing in it looks focused. Typing goes to Safari until you click a field or open the palette again. The log says `… gave the keyboard back: put away: …`.
- [ ] Open the palette and type in it, then click the page: the palette closes and typing goes to the page (the log says `gave the keyboard back: a press on the page or another app`).
- [ ] If you ever see a field in Margin's sidebar or launcher that looks focused while what you type goes to Safari, note the time and send me the lines around it with `keyboard`, `focus` or `let go` in them.

**Closing windows, links that drop, Safari's own sidebar.** `npm run log:app -- --stream` open.
- [ ] Two full-screen windows. Close one (⌘W): the other keeps its sidebar, and the log has `…: no own-Space fallback: window N left the window server's list (closed, or the browser quit)` (or nothing about it), never `overlays join every Space again`.
- [ ] Quit Safari with full-screen windows open, then open it again within a few minutes (Margin.app keeps running): the log has no `overlays join every Space again` line at the quit. Switch between the windows: the sidebar is already there as each slides in, as before the quit.
- [ ] If a line `overlays join every Space again, until no link and no overlay is left` ever comes, send it with the line before it (`…: its overlay read on screen while its window N didn't, and … ms later …`). After Safari quits, the log says `no link and no overlay left: overlays join only their window's Space again`.
- [ ] Quit Safari while Margin is linked: the sidebars go with the windows at once, not dimmed on the desktop for a few seconds. The log may say `overlay put away (…): its window is gone from the window server, while its link is reconnecting`.
- [ ] Anything that makes a sidebar dim with "Reconnecting" (an update, `npm run safari`): if you take its window out of full screen or close it meanwhile, the dimmed sidebar goes at once. If you leave the window alone and the link comes back within a second or two, the sidebar never goes away (no blink).
- [ ] Margin's sidebar docked: move the pointer to the very left edge so Safari's own sidebar slides in, then away. Margin's sidebar stays where it is, with no jump sideways and back, and the page doesn't move. The log has `…: a part on the left, N pt (guessed), appeared: the pointer at (x, y) in the window, the edge guard x 0, 4 pt wide; left under Margin's docked sidebar (… pt)`. Send me that line: the pointer's x says whether Safari's sidebar came out with the pointer over Margin's guard.
- [ ] Margin's sidebar hidden (Keep open off): open Safari's sidebar (⌘⇧L). Margin moves beside it as before, and back when it closes.
- [ ] Margin's sidebar docked: ⌘⇧L now opens Safari's sidebar under Margin's, where you don't see it, and Margin doesn't move. Tell me if you'd rather Margin moved beside it then.
- [ ] Web Inspector docked on the left (⌘⌥I, then dock left): Margin moves beside it as before.
- [ ] Open Margin.app from Applications or Spotlight: the log says `Margin.app opened by hand: set-up window shown`. With no profile linked and the set-up window open, it says once `no copy linked, but the set-up window is open: Margin.app doesn't quit by itself while it is`. After `npm run safari` with Safari open, the new build says `Margin.app started with --background: no set-up window` or `Margin.app started for a link (the extension's note): no set-up window`.

**The log for what the tests can't settle.** Before you start, open `npm run log:app -- --stream` in a terminal. Afterwards, save the whole session with `scripts/margin-log.sh 30 > ~/Desktop/margin-log.txt` and send me that file. Margin's lines carry ids, counts and times only, never a page's address or title. Use three profiles, one full-screen window each on one display, as in your report.
- [ ] **Window server blips.** Swipe between the three Spaces for a minute, quickly. Each read without Safari's windows is one line: `safari: a read of the window server without the browser's windows (E entries, M the browser's, K at layer 0; window N at layer L, alpha A, on screen …): bindings kept, nothing learned from it; the last read that told something had J at layer 0; the source gave a list` (or `an empty list`, or `nil` with `the window server gave no list`). The end of each such run is `safari: the window server's list has the browser's windows again after X ms (N reads told nothing)`. One bound window missing is `safari:…#K: window N missing from one read (kept for 3 s)`, then `safari:…#K: window N back after X ms`. Together these say whether Safari's windows leave the list, change layer, or the list itself comes back empty.
- [ ] **Why a window isn't bound.** In the same run, look for `safari: settled focus can't bind window N: …` (once per change of reason), `safari:…#K: focus heard at … not used: …` or `… agrees with its binding (…)` (one line per focus event weighed), `safari: the front window: N at …, none at …` (at most once a second), `safari: window N (on screen, …) not bound from its page: …` and `safari: the visible rule not weighed: the browser isn't in front` (or `links held (…)`).
- [ ] **What Safari tells each profile.** From each copy: `focus heard: window N at HH:MM:SS.mmm` or `focus heard: none (WINDOW_ID_NONE) at …`, `windows report at …: N focused (focus heard …) shown …`, and new: `window N hidden at HH:MM:SS.mmm (content script, tab T, heard X ms later)` (or `shown`, or `new-tab page`). Swipe from one profile's Space to another's and stop for 5 s, three times. For each swipe, compare `the active Space changed (…)` with the window you left saying `hidden` and the one you came to saying `shown`. Do they come at all, and how many ms after the Space change? Does a profile hear `focus heard` when another profile's window comes forward?
- [ ] **The link.** Run `npm run safari` once with all three linked. The script says `quit the running Margin.app (pid N)` and `started the new Margin.app in the background` (or `the new Margin.app was started for Safari`). If an old Margin.app was still running, the new one says `ended an older Margin.app (pid N) in X ms`. Look for `Margin.app was replaced on disk: quitting …`, `wantLink: link handed to Safari (port P, #n)` then `link #n reached the extension` or `link #n not passed on: …`, `link down (safari:…): …` with its close code, `socket ended before its hello (…)`, `listener waiting: …` or `listener cancelled`. From the copies: `background started (kept link: yes|no, page state before: …, last stop: …)`, `kept link try n of 5 (port P): …`, `paused N s (a link check ran late) …`, `the native port disconnected …` and `… is back after N s`, and `sockets off …` or `the socket guard turned the link off: …`.
- [ ] **Profiles.** `safari profiles: …` lists each profile's Margin entries (`(TEAM, N entries)`) and the copy it chose. A line `safari: copy s-… isn't any Safari profile's as read (…)` means a linked copy no profile maps to: send it.
- [ ] **Keys and what's drawn.** `safari:…#K: told drawn|not drawn: why`, `…: next-tab reached the extension (…): the app's hot keys were …` (with why the app didn't take it), `palette push for window N (…): …: held 2 s for it to show` or `… dropped: …`, `safari:…#K gave the keyboard back: why`, and at a show `…: shown N ms after a field of its page took the focus: the keyboard is the overlay's` or `…: its page told to let go of the focus: …`.
- [ ] **Fast switching.** Hold ⌥⌘↓ (or tap it fast) through about ten tabs, then stop. The copy writes one line per run: `key run in window W: 10 tab presses, Safari asked N times, M skipped (a newer press took their place), landed X ms after the last press (Safari's activation); highlight told backwards 0 times`. The overlay writes `overlay page (safari:…#W): switch chain: 10 targets highlighted, ended on its last target X ms after the last; the highlight went back 0 times`. Send me any run where either says backwards or back more than 0, or `ended back on a tab it had passed`.
- [ ] **The blink in the page area** is Safari's own swap. To see whether a recently shown tab still gets a dark frame, read WebKit's own lines for one fast run (reading the log only; nothing drives Safari). Note the time, do one run of about ten fast presses, say which presses showed a dark frame, then run: `/usr/bin/log show --start 'YYYY-MM-DD HH:MM:SS' --end 'YYYY-MM-DD HH:MM:SS' --info --style compact --predicate 'process == "Safari" AND subsystem == "com.apple.WebKit"' | grep -E 'visibility state changed|dispatchActivityStateChange|hideContentUntilPendingUpdate|suspend|resume|launchProcess' > ~/Desktop/webkit-run.txt`. Use the full `/usr/bin/log`: zsh's `log` is something else. Look the file over before sending it. It should only have process ids and page ids, no addresses.
- [ ] **Own Space, Safari's sidebar, the start.** `…: its overlay (window N) reads on screen while its window M is listed off screen (…): put away; looked at again in 300 ms …`, then `…: no own-Space fallback: …` or `… overlays join every Space again …`. As Safari's sidebar comes out: `…: a part on the left, N pt (guessed|measured), appeared: the pointer at (x, y) in the window, the edge guard x 0, 4 pt wide; left under Margin's docked sidebar (Y pt)` (the carve-out not applied, and why) or `carved out`. At each start: `Margin.app opened by hand: …`, `Margin.app started for a link …` or `Margin.app started with --background …`.

**Review fixes** (2026-11-06). `npm run log:app -- --stream` open.
- [ ] Three profiles, one full-screen window each on one display. Turn Margin off in one profile (Safari › Settings › Extensions), or close that profile's only window. Wait 10 s, then open a new window in another profile and put it in full screen: its sidebar comes within about 2 s, without you switching Spaces. The log says `…#N is window W: the only free window with its bounds (…)` or `… visible: …`.
- [ ] Quit Safari (Margin.app keeps running), open it again with only one profile's window, in full screen: its sidebar comes at once.
- [ ] Swipe to another profile's Space and stop: its sidebar comes within about 2 s of the slide ending, every time, including right after Margin.app started. If one doesn't, send the lines from 2 s before the swipe to 5 s after.
- [ ] One profile's tab in front on a page Margin can't run in (Safari's Start Page, a PDF): swipe to each of the other profiles' Spaces. Each gets its sidebar. The log may say `…: focus moved to it …`.
- [ ] Hold ⌃⌘↓ through about ten tabs on a busy Mac (several heavy pages loading): the highlight moves down and never jumps back, even when Safari is slow to show a tab. The overlay's line says `the highlight went back 0 times`.
- [ ] While holding ⌃⌘↓ for a few seconds, the log gets at most one `windows report at …` line a second from that profile, not one per tab.
- [ ] Right after a sidebar disappears (or in a window you just put in full screen, before its sidebar shows), press ⌘T: within about 2 s Margin's new-tab page opens in that window, with its address field and a note that Margin.app hasn't placed the window. The log says `palette push for window N (…) dropped: …; its copy asked to open Margin's new-tab page there`, then from the copy `the app couldn't show the palette over window N: Margin's new-tab page opened there`. Once the sidebar is back, ⌘T opens the palette again.

## Every profile links again after Margin.app restarts (2026-11-06)

Before: after an update or a quick quit and restart of Margin.app, often only the profile that asked last (usually Work) linked; the others stayed unlinked until Safari restarted, and the toolbar button and new pages didn't help. Checked on Test A and Test B already (`DECISIONS.md`, same title). What's left for you:

- [ ] With windows open in three or more profiles, run `npm run safari`. Within about 5 s every profile's window has Margin drawn again. In `npm run log:app` there's one `hello: safari:…` per profile.
- [ ] Quit Margin.app from its menu and open it again, once with each profile's window in front and once with another app in front. Every profile links within about 4 s each time.
- [ ] Lines like `wantLink: no answer from the extension handler within 3000 ms …` are fine (Safari lost that answer; the copy asks again). Send me any `the link's try has been under way N s …` or `unlinked with no try under way or to come …` line, with the time.

## Margin 2: iCloud Tabs (2026-11-05) — removed 2026-11-17 (to be rebuilt later); these checks no longer apply

`npm run safari` from `feat/icloud-tabs` (Margin.app changes; the Xcode project is made again because shell files were added). Margin.app has Full Disk Access. Have Safari open on at least one other device signed in to the same Apple Account (an iPhone with a few tabs is enough), and keep `npm run log:app -- --stream` open.

**The folder.**
- [ ] In a full-screen Safari window, the sidebar shows "iCloud Tabs" above "+ New Tab" (Arcadia: a blue cloud where a folder's icon would be, a count and a chevron; Neubrutalism: a card with a sky-blue head). Under it, one heading per other device (its icon, its name, "updated … ago"), and that device's tabs, each with its title over its site. This Mac isn't listed. Tell me if a device of yours is missing, or this Mac shows up.
- [ ] The tabs of a device are in the order that device has them (compare with Safari's own tab overview, "From your other devices", or the iPhone's tab view). Tell me if the order is wrong; the order comes from Safari's own position values.
- [ ] A tab pinned on the iPhone has a small pin mark.
- [ ] Sites you've opened in this Mac's Margin show their icon; others show a letter. Margin made no network request for them (nothing to check unless you watch the network).
- [ ] The log has one `icloud tabs: N other devices (…), M tabs; left out: …` line, with counts only: no titles, addresses or device names. Send me the line.
- [ ] A device you haven't used for over a week is dimmed (Neubrutalism: its tag dashed).

**Live.**
- [ ] Open a new tab on the iPhone (wait for it to sync: Safari on the Mac shows it in its tab overview): it appears in the folder within a couple of seconds of Safari having it, with no flicker of the other rows and the sidebar's scroll where it was. Close a tab there: it goes.
- [ ] Rename nothing, just browse on the Mac for a minute: the log shows no new `icloud tabs` line unless something on another device changed, and Margin.app stays near 0% CPU in Activity Monitor.

**Clicks, keys and menus.**
- [ ] Click an iCloud tab: it opens in a new tab in this window, in the space you're in, and comes to the front. Over Margin's new-tab page, it opens in that tab instead.
- [ ] Right-click (or ⌃-click) an iCloud tab: a menu with Open and Copy Link. Copy Link puts its address on the clipboard (paste it somewhere).
- [ ] Click a device's heading: its tabs fold away; click again: back. Click "iCloud Tabs": the whole folder folds, its count stays. Both stay folded after switching spaces, windows, and after quitting and reopening Safari.
- [ ] Nothing can be dragged into the folder or out of it, and dragging one of your tabs over it does nothing there.
- [ ] Tab into the folder with VoiceOver on (if you use it): the folder and devices say whether they're expanded; a tab says its title and site.

**The palette.**
- [ ] ⌘T, type part of an iCloud tab's title: below your own tabs, pins and the other matches, a heading "On <device name>" with the matching tabs from that device, then "Search for …" last. Enter on one opens it as a click does.
- [ ] Before typing, the palette shows no iCloud tabs (as before).
- [ ] A page that's open in this window already isn't offered again from another device.

**States.**
- [ ] Settings (the start page's Settings): "Show iCloud Tabs: …" is on, next to the frame setting. Turn it off: the folder and the palette's section go at once, and the log says the reads stopped (no more `icloud tabs` lines). Turn it on: they come back.
- [ ] Turn Margin.app off in Full Disk Access: within about 10 s the folder shows one row, "Margin needs Full Disk Access…", with an "Open Full Disk Access" button that opens System Settings at that list. Turn it back on: the tabs come back within about 10 s (tell me if they don't until Margin.app is reopened).
- [ ] The set-up window's Full Disk Access step is now called "Show Safari's profile names and iCloud Tabs" and says Margin reads the tabs open on your other devices.
- [ ] If you can, sign out of iCloud's Safari sync on the other devices (or test on a Mac with iCloud Tabs off): the folder says "No iCloud Tabs yet…" or "No tabs are open on your other devices."
- [ ] Chrome and Edge windows (later, Phase 5): no folder, no setting.

**Send me** the log lines of anything that didn't do as described, with the time, and a screenshot of the folder in each theme if anything looks off.

## Margin 2 Phase 3: the extension slimmed, the first paint at any layout (2026-11-05)

What changed for you: no Margin sleep page any more (Safari's sleeping tabs are closed and kept, as since step 1), a page is in its box from its first frame at whatever layout the theme gives the window (no more one file per sidebar width), and the development log and its leftovers are gone. Nothing else should look or behave differently. Install over the build you have now (`npm run safari`: the Xcode project is made again, files were added and removed) and keep `npm run log:app -- --stream` open.

**The update from the build before.**
- [ ] After `npm run safari`, every open page keeps working: switch tabs and spaces, ⌃⌘↓/↑, ⌘T, peek, a pinch, a swipe back. No page shows a frame or box that doesn't match Margin's sidebar.
- [ ] The log shows `the open-tab repair, pass 0: N tabs, …` once (a line per pass, a few seconds apart at most).
- [ ] If any tab was still on Margin's old grey sleep page (from the build before Phase 2 step 1): the log says `tab … was on the sleep page of an earlier Margin: closed, kept as its Margin tab (asleep)` for those behind, and `… in front: loaded at its address` for one in front. They're in their spaces in the sidebar, faded (not open), and open on a click. If you have none, nothing to check.
- [ ] Safari › Settings › Extensions › Margin asks for nothing new. (The build adds the `webNavigation` permission; Safari shouldn't prompt for it. Tell me if it does, or if Margin was turned off by the update.)
- [ ] Quit Safari and open it again: pages restored at launch come up in their box (or move into it within a moment as Margin.app links), as before.

**The first paint.**
- [ ] With Keep open on, open new pages (⌘T and an address, a link with ⌘-click then switch to it, a reload): the page is beside the sidebar from its first frame, never drawn at the window's edge first and then moving. Try a heavy site (YouTube, a news site) and a light one.
- [ ] Drag the sidebar's edge to another width, let go, and open new pages right away and again after 3 seconds: both are at the new width from their first frame (the first ones get the window's layout as they commit, the later ones from the registration made again once the width has settled).
- [ ] Keep open off (the frame alone), then on again: new pages are right from their first frame each time. The same after switching the theme to Neubrutalism and back.
- [ ] Two full-screen windows (two profiles, or one profile): new pages in each are right in their own window.
- [ ] Quit Margin.app (or let its link drop): within about 6 s new pages have no box at all from their first frame (the page as it is, no grey frame); `npm run log:app` shows the link dropping. Open Margin.app again (or click the new-tab page's Start button): new pages have their box again from their first frame. Do this twice in a row. If a new page ever shows a box or frame while Margin.app isn't running, or none while it is, tell me the time: WebKit keeps applying registrations it was told to drop, and this build never drops one (it's updated to no box instead), so that would be something new.
- [ ] Tell me if any page jumps at about a quarter of a second after it appears: that's Margin's content script moving a box the first paint got wrong.

**Sleeping tabs (Safari closes and keeps them).**
- [ ] Settings shows the hours and the never-sleep sites, and no "Wake all sleeping tabs" button any more (in Safari a sleeping tab is closed; each opens again as it's clicked, so there's nothing to wake).
- [ ] `margin.sleepNow(60000)` in the background's console (or a long wait): tabs unused for that long close and stay in the sidebar, faded; the log has one `sleep: N due, M put to sleep (tab … closed, kept, unused … min, its page judged by margin); skipped: …` line per pass. A tab with a draft, one playing sound and the one in front aren't put to sleep (`skipped: edited 1`, `playing 1`, `in front 1`).
- [ ] Open a sleeping Google search tab from the sidebar after changing Safari's search engine: Margin's search engine (Settings shows it) doesn't go back to the old one.

**Send me** the log lines of anything that didn't do as described, with the time.

## Margin 2 Phase 2 step 9: Safari's own profile names (2026-11-05)

`npm run safari` from the branch with step 9 (it changes Margin.app; the Xcode project is made again because a shell file was added and one removed). Margin.app has Full Disk Access already (System Settings › Device Control and Data Access › Full Disk Access). Two Safari profiles with Margin on in both, and a window of each opened once this session.

- [ ] The log says how each profile was linked: `scripts/margin-log.sh 5 | grep "safari profiles"` shows one line like `3 profiles: “Work” (DefaultProfile, person.fill) → s-default; “Personal” (A8C3B0E9-…, person.lanyardcard.fill) → s-8d454f81-… (VSNN5UW99X, 2 entries); “Test” (CDC954CA-…, …) → s-4282ea5b-… (VSNN5UW99X, 2 entries)`. Personal must list `s-8d454f81-…` and Test `s-4282ea5b-…` (the copies that say hello), never `s-5068e0e4-…` or `s-be3f2b99-…` (until "Margin 2: Safari reliability" it did, from the removed unsigned build's entries). A profile where Margin has never run says `no copy yet`. Send me the line if a profile you use says `no copy yet` or names the wrong copy.
- [ ] The sidebar's profile marks, the space menus ("Edit Profile “Work”…", "New Space in …") and the switch's words use Safari's names: your default profile shows as "Work", not "Default".
- [ ] The profile mark on another profile's chips shows Safari's symbol for it (a small white glyph in Arcadia, a black one in Neubrutalism) instead of the initial. Tell me if it's too small to read; the initial is the fallback.
- [ ] Rename a profile in Safari › Settings › Profiles: within a couple of seconds the sidebar shows the new name, with no click or switch. Change its symbol there: the mark follows.
- [ ] Edit Profile on a Safari-named profile: the name field shows Safari's name, greyed and not editable, with a line saying to rename it in Safari; change the emoji and color and Save: they stick, the name stays Safari's.
- [ ] Set-up window (open Margin.app): the "Show Safari's profile names" step is ticked and says Margin has Full Disk Access.
- [ ] Turn Margin.app off in Full Disk Access: within about 10 s the names go back to the ones typed in Edit Profile ("Default" / "Profile N" if none); the set-up window's step shows it's not given, with the Open Full Disk Access button (it opens System Settings at that list). Turn it on again: the names come back within about 10 s. If they don't until Margin.app is quit and opened again, tell me (macOS may hold the old answer for a running app).
- [ ] Add a third profile in Safari and open a window of it (Margin on there): its spaces appear with its Safari name once its copy links.
- [ ] Delete a test profile in Safari (one with a space in Margin): the log says `profile “…” (…) is gone from the browser`; the profile keeps that name in Margin (now as a typed name you can change), and can be forgotten from its menu as before.
- [ ] Nothing slows Safari: browse and switch tabs for a minute; the log shows at most one `safari profiles` line per change of names, and Activity Monitor shows Margin.app near 0% CPU while you browse (it reads Safari's database at most once a second while Safari writes it, and logs only when the names change).

## Margin 2: the layout at once on window switches, a faster inspector (2026-11-05)

`npm run safari`. Two or more full-screen Safari windows (one profile or two).

- [ ] Switch between them (three-finger swipe, ⌃→/⌃←, Mission Control, ⌘\`): Margin's sidebar is already there as the window slides in, never appearing a moment after. Also after each window has been shown once since Margin.app started (the first showing of a window may still take a moment).
- [ ] Swipe to the desktop and back: nothing of Margin's on the desktop.
- [ ] `npm run log:app`: no line "overlays join every Space again". If there is one, macOS didn't keep an overlay with its window: tell me the time, and Margin has fallen back to the earlier behaviour until Safari quits (since "Margin 2: Safari reliability"; before, for the rest of Margin.app's launch).
- [ ] ⌘⌥I docked at the bottom, then left and right: Margin moves out of its way as it opens, and follows as you drag its edge, with no noticeable wait.

## Margin 2 Phase 2 step 8: what you saw in full-screen Safari, fixed (2026-11-05)

Build and install as usual (`npm run safari`), open Margin.app's log in Terminal first: `npm run log:app -- --stream` (or `scripts/margin-log.sh 10` afterwards for the last 10 minutes). Each check says what the log shows.

- [ ] **Switching: the highlight moves once.** Click rows, use ⌃⌘↓/↑ (single presses, then held), switch spaces. The highlight goes to the new tab and stays; it never goes back to the tab you left and forward again. Safari's own blink in the page area as it draws the tab is expected now (Margin no longer hides it). Each switch is one line: `switch to tab N (activateTab, window W): asked +0, tabs.update +a, updated +b, onActivated +c, stored +d, delta out +e ms`. If the highlight ever flickers, send me the lines from that moment: `N activations heard` means something else switched too; `no onActivated within 3000 ms` means Safari never said the tab came to the front; a big `stored` means Safari's storage was slow (the highlight now waits for it, up to 2 s).
- [ ] **The palette.** ⌘T several times, from a fresh Safari window too (no click in Margin before): the palette is drawn at once, the field has the caret, and what you type appears with no lag. The log has three lines a time: `the palette's key: sent to safari:…'s overlay`, `overlay page (…): palette opened (the app's key): drawn X ms after the word, Y ms of work, its field focused`, and `… took the keyboard Z ms after the palette's key`. If it freezes: is the last line missing (the keyboard never came), is `drawn` large, or are there `slow: …` lines (the overlay page busy, with what caused it)?
- [ ] **Never over the desktop.** Swipe (or ⌃→/←) from full-screen Safari to the desktop and back, slowly and quickly; open Mission Control; switch profiles (a new window goes full screen). Margin's overlay is never left on the desktop. The log: `the active Space changed (…)`, then `overlay put away (…): the active Space changed and its window isn't on screen`, and back: `overlay shown over … : its window is on screen after the Space changed`. A profile switch's new window: `its window doesn't fill its display (going into or out of full screen)` until it's in its Space. If you still see the overlay over the desktop while the slide plays, try the experiment and tell me: `defaults write com.unibox.margin MarginOverlayOwnSpace -bool YES`, quit and reopen Margin.app (the log says `overlays join only their window's Space`): the overlay then belongs to Safari's Space and should slide away with it. Check it still shows over Safari, in every full-screen window, and after switching profiles. `defaults delete com.unibox.margin MarginOverlayOwnSpace` undoes it.
- [ ] **The left edge.** With Margin's sidebar hidden, and again docked (Keep open): move the pointer to the left edge, slowly and quickly (a fast flick from the middle of the page). Safari's own sidebar never opens; Margin's peek still comes out (hidden) and the docked sidebar still works. The top edge isn't guarded (Safari's toolbar should still come down: next check).
- [ ] **Safari's toolbar over Margin.** Pointer to the top in full screen: Safari's toolbar slides down over the page and over Margin's sidebar (all of it, not half covered), and goes back up.
- [ ] **The Web Inspector docked.** ⌘⌥I on a page, docked at the bottom, then left, then right (its dock buttons): Margin is laid out beside it (sidebar and frame in the rest of the window), nothing of Margin's over the inspector, and the inspector takes clicks, scrolling and drags everywhere (its resize handle too). Resize it: Margin follows. Close it: back to normal. The log: `Safari takes part of its window (the Web Inspector docked?): Margin draws in … of …`. Left and right are told apart by where the pointer is in the page: move the pointer over the page once after docking it on the left if Margin sits on the wrong side.
- [ ] **Generally smoother.** With the sidebar docked, the app no longer hands the overlay the pointer's moves at all (none needed); hidden, only at the edge. `slow: following the windows took …` lines (over 8 ms) should be rare.

## Margin 2 Phase 2 step 7: notices, loading and gestures drawn by Margin.app (2026-11-05)

`npm run safari` from the branch with step 7 (it changes Margin.app's shell too, so the app needs the new build). A Safari window in full screen, linked. What pages used to say or draw now comes from the window's overlay, in the theme's own notice style. `npm run log:app` shows the copy's side (`notice …`, `tab … loaded again from the notice`). Write what you see in DECISIONS.md.

**Notices** (each one at most once per page; Not now, OK or a button never brings it back for that page):

- [ ] **Margin isn't responding on this page.** Type something into a field on a page (so Margin won't reload it by itself), leave it in front, and run `npm run safari` again (Safari reloads Margin while the page stays open). Within a few seconds of the new copy linking, the overlay says "Margin isn't responding on this page (it was probably updated). Reload the page to fix it." with Reload and Not now. Reload: the page loads again (your typing is gone: you chose it) and gets its box. Not now: the notice goes and doesn't come back for that page. Switch to another tab while it's up: it goes. *If it never shows:* paste `npm run log:app` (look for `still has Margin from before it was reloaded`).
- [ ] **Margin was updated while Safari was open.** Only when Safari keeps two copies of Margin running (after some updates; the log says `a newer copy of Margin is running`): a page in front bound to the older copy shows "Margin was updated while Safari was open. Quit and reopen Safari to finish updating it." with OK. If you can't make it happen, note that; the WebKit host can't run two copies with the link either.
- [ ] **A switch that didn't happen.** Close a tab from Safari's tab bar and, quickly, click its row before the sidebar drops it (or use a row of a tab another window just closed): "That tab is no longer open." for about 4 s. Hard to hit on purpose; note it if you see any of the three ("didn't answer", "couldn't show") during normal use, with what you did.
- [ ] **Safari's New Tab setting.** Set Safari Settings › General › "New tabs open with" to Homepage (or Favorites). Open a new tab with the tab bar's + twice (not ⌘T: the app holds it). After the second, its window shows "If a new tab opened this page instead of Margin's: in Safari Settings › General, set "New tabs open with" to Margin…" with OK and Don't show again. Don't show again: Settings' "Tell me when a new tab seems to open Safari's homepage…" toggle is off (it's in the app's Settings now). Set the setting back to Margin.
- [ ] Every notice in Arcadia and in Neubrutalism (Settings › Theme): drawn in the theme's notice, its buttons clickable over the page, the page still taking clicks around it.

**Loading** (no hover needed: check with the sidebar hidden too):

- [ ] Click a link to a slow site (or ⌘R on a heavy page): Arcadia's pill in the frame's top strip shows at once, before the next page arrives, and goes when it has loaded; in Neubrutalism the striped bar above the page marches and the reload button spins. With the sidebar hidden, the pill (or the bar) still shows.
- [ ] A tab loading behind (⌘-click a link): its row's icon pulses (Arcadia) or its icon box blinks (Neubrutalism) until it has loaded.
- [ ] A "Leave page?" prompt (a page with unsaved changes, then ⌘R and Cancel): the indicator goes once you cancel.
- [ ] A single-page app navigating within itself (Gmail between folders, GitHub between tabs of a repository): the indicator shows while a slow one runs. Note sites where it shows for too long or never.

**Gestures** (Settings: Margin's trackpad gestures on):

- [ ] Pull down at the top of a page: a round badge (Arcadia; a square one in Neubrutalism) comes down over the top of the page as you pull, turns the space's color (yellow in Neubrutalism) once letting go would reload, and the page reloads when you let go. Pull a little and let go: the badge goes, no reload.
- [ ] Two-finger swipe sideways where nothing scrolls sideways: the arrow badge comes in from the left (back) or right (forward), and fills once letting go would go there. *Tell me how far it lags your fingers*: it goes page → Margin → app → overlay, about one round trip of the link.
- [ ] The badges never take a click or a scroll from the page.

**Pages' first read.** Nothing to check by hand: pages no longer read the theme's package (the WebKit host measured the read: DECISIONS.md).

## Margin 2 Phase 2 step 5: only Margin.app draws Margin (2026-11-05)

`npm run safari` from the branch with step 5. Pages never draw any of Margin's UI now, linked to Margin.app or not: what you see of Margin is the app's. The lists below for Phase 1 and step 1 that say "in-page development host" now check the app's UI (there's no in-page one to fall back to). Write what you see in DECISIONS.md.

Not linked (quit Margin.app with `killall -TERM Margin`; it starts again on demand, so check quickly, or before the next page loads):

- [ ] Pages fill the window, plain, with no box, no gray frame and no sidebar: Safari as if Margin weren't there. Develop › Show Web Inspector on a page: no `margin-app` or `margin-*-host` element, and nothing on `<html>` but, at most, `data-margin-docked="off"`.
- [ ] A page loaded now: no box or frame from its first frame. If it shows a box or the frame for a moment and then fills the window, note it: WebKit kept the first-paint registration Margin dropped (seen in the WebKit host for tabs made after it was registered, until a restart; DECISIONS.md, Phase 2 step 5).
- [ ] ⌘T (with Safari's New Tab moved to another shortcut, as the set-up window asks), and Safari's own New Tab: Margin's new-tab page, which says "Margin.app isn't running", with a "Start Margin.app" button and an address field (focused). Type an address and Return: it opens in that tab; type words: Safari's search engine (the one Settings names) searches them there.
- [ ] Press "Start Margin.app": "Starting Margin.app…", the app starts with no window and no Dock icon, and the page turns into the app's launcher (the page itself shows nothing of its own). Pages get their box back as they're shown.
- [ ] ⌃⌘↓/↑ and ⌃⌘→/← still switch tabs and spaces while not linked; ⌥S does nothing (it's typed into the page, as without Margin).
- [ ] Pinch on a page: Safari's own zoom (no box, so nothing to keep in it). Two-finger swipe and pull-to-refresh still work if they're on in Settings (with no badge: the app draws it, step 7, and it isn't linked).

Linked:

- [ ] Every page in its box, nothing of Margin's in the page (Web Inspector), the sidebar, palette, menus, notices and Settings all the app's.
- [ ] Moving between linked and not: quit the app, wait for pages to fill the window, open a page so it starts again: the box comes back on each page without a jump loop or a box stuck at the old place, also on a zoomed page (⌘+) and with Keep open on and off.
- [ ] Tell me anything you reach for that's gone (the list of what pages drew and the app doesn't yet: DECISIONS.md, Phase 2 step 5, "Gaps").

## Margin 2 Phase 2 step 6: which window is which (2026-11-05)

`npm run safari` from `feat/margin-app` with step 6 merged. Two Safari profiles with Margin on in both. After each check, `npm run log:app` (or `scripts/margin-log.sh 10 | grep -E "is window|no longer|isn't bound|kept"`) shows every binding and why; paste it in if anything is off.

- [ ] **The swap, again.** One full-screen window per profile (same display). Swipe between them ten times, slowly and quickly, and with ⌃→/⌃←. Each Space always shows its own profile's sidebar, spaces and tabs, never the other's, not even for a moment. *If wrong:* a flash of the other profile's sidebar; the log has a `(was …)` or `no longer` line at that time.
- [ ] **Two windows of one profile, same space.** Two full-screen windows of one profile showing the same Margin space: each sidebar marks its own window's tab in front (switch tabs in one; the other's highlight doesn't move). *If wrong:* the highlight follows the other window.
- [ ] **Same profile, different spaces.** Put the two windows on different Margin spaces: each shows its own space, also after swiping back and forth. *If wrong:* both show the space of whichever was focused last.
- [ ] **Different profiles.** Covered by the first check; also a profile's not-open tabs show only in its own windows.
- [ ] **Full screen and not.** One window full screen, one windowed on the desktop: the overlay only over the full-screen one; swiping to the desktop puts it away, back brings it.
- [ ] **New window.** In full screen, File › New Window (⌘N): the new window gets its own sidebar within about 2 s (the log: `focus moved` or `created together`); the old one keeps its own. Close it: the log says `closed in the browser`, nothing else changes.
- [ ] **Leaving and entering full screen.** ⌃⌘F out of full screen and back in on one of two full-screen windows: no `no longer` line in the log, and its sidebar comes back on its own window.
- [ ] **Profile switch (step 4).** Click another profile's space: the new window's sidebar shows as the slide ends (the log: `made by Margin's openSpaceWindow`), the old window's binding goes (`closed in the browser`). Both ways.
- [ ] **Mission Control.** With two full-screen windows, open Mission Control and close it (Esc), then open it and click the other Space: no overlay on the wrong window afterwards, and no `no longer` or `(was …)` line in the log.
- [ ] **Two displays.** A full-screen window on each display: each has its own sidebar at once (`the only free window with its bounds`).
- [ ] **Margin.app relaunched with windows open.** Two full-screen windows: `killall -TERM Margin`, then switch tabs to start it again. The front window's sidebar comes within about 6 s, or at the next swipe; the log says `isn't bound: 2 windows have its bounds` until then, then why it bound. *Tell me how long it took* and paste the lines: they show whether Safari's copies call only the key window focused, and whether a copy hears its window focused when it comes forward from another profile's.
- [ ] **Safari quitting** with both windows open, then reopening: the log shows each binding dropped (`gone from the window server` or `its copy isn't linked`), then made again; every window's sidebar is its own.

## Margin 2 Phase 2 step 4: spaces across Safari profiles (2026-11-05)

Needs two Safari profiles (Safari › Settings › Profiles; here "Default" and "Work"), Margin turned on in both, and step 3's checks done. Each switch to the other profile's space creates a full-screen window and closes one, with macOS's slide: ask before starting, and do one switch first and check it before doing more. Margin.app's log: `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'` (lines `profile switch: …` and `link down (…)`).

**First, the crux: does a profile's copy stay running with no window?** Safari 27.2's own code (read off screen, DECISIONS.md) says: at launch only the default profile's extensions load; a named profile's load when its first window opens, and stay loaded until Safari quits. Margin's port pings keep the background page alive.

- [ ] Open a Work window and a Default window, both full screen; both copies link (`linked: safari:s-…` twice in the log). Close the Work window (⌘⇧W). Wait 2 minutes. **Expected:** no `link down (safari:s-<Work>)`; Develop › Web Extension Background Content still lists Margin for Work. If it does go down: Margin's switch to Work works only while a Work window exists; every other time it asks the person to open one (that's the fallback built in), and a way to keep the copy alive is needed (a choice to be made).
- [ ] Quit Safari with only a Default window open, then open Safari again. **Expected (from Safari's code):** only the Default copy links (`linked: safari:s-default`), not Work's, until a Work window opens. Then the first switch to a Work space after each Safari launch shows "Work isn't open in Safari. Open one of its windows (File › New Window › New Work Window)…"; opening it (menu or Dock) shows that space there and closes the Default window. If Work's copy does link at launch without a window: the notice never shows; note it.

**The sidebar across profiles** (with both copies linked):

- [ ] Both profiles' spaces are in one row of chips, Default's first; Work's have a small badge with "P" (Profile 2, until named) and a divider before them. Hovering a chip's title says "Office · Profile 2". With one profile (Margin on in only one, or a Safari with no profiles): the chips look as before, no badges.
- [ ] Right-click a Work space: Switch to Space, Move Left/Right, Edit Profile "Profile 2"…, New Space in Profile 2. Edit Profile: name it "Work" with an emoji and a color: every window's badges follow, and `~/Library/Application Support/Margin/data/safari/browser.json` has the name (read it only when allowed to).
- [ ] Move a Default space past a Work one and back: the order sticks after a Safari relaunch; a Default window alone (Margin.app quit) shows its spaces in the same relative order.
- [ ] "+" › New Space in Work: it appears among Work's spaces at once (no switch).
- [ ] Neubrutalism: Work's chips have a dashed edge and a corner tag; the gap between profiles shows.

**The switch** (the full-screen Default window in front, a Work space not open anywhere):

- [ ] Click a Work space's chip. **Expected:** about 0.4–0.65 s: macOS slides to a new full-screen Space with a Work window showing that space's last used tab (the Work tabs that were open with it open behind a moment later); the sidebar is drawn on it with that space active; then the Default window closes. Mission Control shows one Safari Space. Note the time, any flash of the desktop, and whether the overlay was missing for long.
- [ ] Switch back (click a Default space, or ⌃⌘→/← across the boundary): a Default window comes back full screen with that space's tabs, the last used in front; Back is empty in them (expected); nothing lost from either profile's sidebar.
- [ ] The log says `profile switch: created window … (fullscreen)`. If it says `(normal)` then `asked for full screen`: Safari doesn't create full-screen windows directly; note how it looked (a window appearing, then sliding to full screen).
- [ ] ⌃⌘→/← and the two-finger swipe over the sidebar run through all spaces in the one order: within a profile as before (no window change), across with the switch.
- [ ] Switch, then switch again at once (two clicks quickly): it ends on the last one asked, with one window.
- [ ] While a switch slides, close the new window (⌘⇧W): the Default window stays (the log: `cancelled`).
- [ ] If macOS ever ends on the desktop after a switch, the log shows `not in front after the close: focused again`, and the Work window comes back within about a second.
- [ ] Quit Safari right after clicking a Work space: on reopening, Safari restores its windows (perhaps both, perhaps one); every space's tabs are still in the sidebar (open or not open). Note which windows came back.

## Margin 2 Phase 2 step 3a: the extension linked to Margin.app (2026-11-05)

`npm run safari` from `feat/margin-app` once step 3 is merged (the app's shell and the extension's end together). Margin.app needn't be open: the extension starts it.

- [ ] **Started on demand.** Quit Margin.app (or log in fresh), then open Safari: Margin.app starts by itself within a second or two, with no Dock icon flashing, no set-up window and no change of the app in front (Safari stays in front, its window doesn't dim). Activity Monitor shows one Margin, not two, also with two Safari profiles' windows open.
- [ ] Opening Margin.app yourself (Finder, Launchpad) still shows its set-up window.
- [ ] **Linked, full screen.** A Safari window in full screen: Margin's sidebar and frame are drawn around the page by the app, and nothing of Margin's is in the page (Develop › Show Web Inspector on a page: no `margin-sidebar-host` element). The page sits exactly in the theme's slot: no gap or overlap at the sidebar's edge, top, right or bottom; also with Safari's toolbar shown at the top of the screen (move the pointer up) and with Safari's own sidebar open.
- [ ] **The overlay and the page.** The app's overlay stays drawn above full-screen Safari (it never ends up behind the page). Over the page: clicks, scrolling, text selection, dragging text or an image and right-clicks all reach the page; over the sidebar they reach Margin. Near the slot's rounded corners too.
- [ ] Two Safari windows in full screen (two Spaces): switching Spaces with a three-finger swipe or ⌃→/⌃←, each window has its own sidebar with its own space, and no overlay shows on the wrong Space (a brief flash: note how long).
- [ ] **Your data moved into the app.** After the first link, `~/Library/Application Support/Margin/data/safari/` has one folder per Safari profile you've used, with `set.json` and `items/`. Your spaces, pins, folders and tabs are all still in the sidebar. Close every Safari window and quit Safari, then open it again: still all there.
- [ ] A new page in that window: how close its first paint gets to its place (expected: right with Arcadia, Keep open on, the default width; a jump at the content script otherwise: the new first-paint path is Phase 3's). Note what you see.
- [ ] **Keys.** ⌘T opens the palette in the app's overlay (typing goes there, Safari stays in front), not Safari's new tab and not a palette in the page. ⌃⌘↓/↑, ⌥⌘↓/↑, ⌃⌘→/←, ⌥S work. Change a shortcut in Settings (say the sidebar's to ⌥J): the new one works at once, the old one goes back to Safari. Choose an address in the palette: it opens; a tab: it comes to the front.
- [ ] ⌘T never makes a new tab while the app draws (if one ever appears, note it: the app's hot key lost to Safari's own).
- [ ] **Settings and the new-tab page.** The sidebar's Settings (and a new window's first tab): Margin's new-tab page comes up, its launcher and Settings drawn by the app in the page slot; typing in its field works, an address chosen opens in that tab.
- [ ] **The link dropping.** Quit Margin.app (its menu is hidden: `killall -TERM Margin` in Terminal): within a second the pages lose their box and fill the window, plain, with nothing of Margin's (the app said goodbye; since Phase 2 step 5 there's no in-page UI to come back). Force-quit it instead (`killall -KILL Margin`): the overlay is gone at once (its process is), pages keep their box for about 6 s, then fill the window. Open Safari again, or a page: the app starts again and takes over (see step 5's list below).
- [ ] **Asleep.** Leave Safari idle for 10 minutes with the app linked, then switch tabs: Margin still works at once (the extension's background stayed alive: its lasting port is used every 20 s).
- [ ] **Quitting by itself.** Quit Safari and leave the Mac for 10 minutes: Margin.app is no longer running (Activity Monitor). Opening Safari starts it again.
- [ ] Safari's console for the background (Develop › Web Extension Background Content › Margin): `[margin] link: linked on <port>`, and no errors.

## Margin 2 Phase 2 step 1: Margin's tabs (in-page development host) (2026-11-05)

Margin's sidebar is now the real list of tabs. A tab whose browser tab is gone stays in its space as a dimmed row ("not open"), and opens again when you click it. Run `npm run safari`. Have a space with a few tabs and a second space. To watch what happens, open the background's console (Develop → Web Extension Background Content → Margin). Write what you see in DECISIONS.md.

Closing:

- [ ] Close a tab with its × in the sidebar, with ⌘W, and with Safari's tab bar. Each time the row goes, and the tab is in the archive (Margin's start page, "Archive"). It's not left dimmed in the sidebar.
- [ ] Open a second window (⌘N) with a few tabs in a space, then close the window (the red button or ⌘⇧W). In the first window, show that space: its tabs are there, dimmed. Nothing new in the archive.
- [ ] A space's dimmed tabs show in every window that shows the space. In Neubrutalism, the space's tab count includes them.

Opening:

- [ ] Click a dimmed tab. It opens in this window, in front, at its address, and its row isn't dimmed any more. In Safari's tab bar it sits among the space's tabs where its row is (not at the far end). It starts fresh: no Back history, the page scrolled to the top.
- [ ] In a second window, click a dimmed tab of the same space: it opens there, not in the first window.
- [ ] Search for a dimmed tab in the palette (⌘T, type part of its title): it's listed; Enter opens it.
- [ ] Right-click a dimmed tab: Pin Tab, Pin to a folder, New Folder with Tab, Move to another space, Close Tab all work. Close Tab sends it to the archive. Pinned, it becomes the pin (the pin opens it).
- [ ] Drag a dimmed tab up or down: it takes its new place. Drag it onto another space's icon: it moves there.
- [ ] In Neubrutalism, Clear: the space's dimmed tabs go to the archive with the others.

Quitting and relaunching:

- [ ] Quit Safari (⌘Q) with windows set to come back, and open it again. Every tab is in its space, in its order, and no tab went to the archive. **Tell me** if any tab shows twice (once open, once dimmed) or went to the archive: that would mean Safari reports a quit as tabs closing one by one.
- [ ] Close a window, quit Safari, open it again: that window's tabs are still there, dimmed, in their spaces.
- [ ] If Safari doesn't bring a tab back (close it in the tab bar's overview while quitting, or quit with "Close windows when quitting" on): its row is dimmed in its space after the relaunch, not gone.
- [ ] History › Reopen Last Closed Window after closing a window: the reopened tabs are the dimmed rows coming back (no doubles), in their spaces.

Sleeping:

- [ ] Set Settings → "Put tabs to sleep after not using them for" to `0.02`, or run `margin.sleepNow(60000)` in the background's console. A tab you haven't used is closed: it's gone from Safari's tab bar, its row is dimmed, and in Activity Monitor its Web Content process is gone. It's not in the archive.
- [ ] Click it: it opens again and loads, as a closed tab reopened does.
- [ ] The tab in front, a tab playing sound, a tab with a typed draft and a site on "Never put these sites to sleep" are never closed.
- [ ] Set the hours back to 4.

Auto-archive:

- [ ] Set "Archive tabs not used for" to a small number of hours and wait (or leave a dimmed tab a day): dimmed tabs go to the archive by the same rule as open ones.

Before this build:

- [ ] Run `npm run safari` over the previous build: your spaces, tabs and pins are all still there. Tabs the previous build had lost after a relaunch (not shown before) can now appear dimmed in their spaces.

## Margin 2 Phase 1 (in-page development host) (2026-11-05)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


From `feat/ui-runtime`, run `npm run safari`. Margin now draws its sidebar, palette, menus and Settings with its new UI runtime and the Arcadia theme package. It should look like before. Switching tabs may blink: Margin 2 accepts Safari's own blink, and the switch cover is gone. Write what you see in DECISIONS.md.

The sidebar:

- [ ] Open a few pages. Each shows the gray frame around the page, as before. Nothing jumps when a page loads.
- [ ] Move the pointer to the left edge: the sidebar slides out over the page. Move back over the page: it goes after a moment.
- [ ] Press ⌥S: the sidebar comes out and stays. Press ⌥S again, or Escape, or click the page: it goes.
- [ ] Turn on Keep open (the button at the top of the sidebar): the sidebar docks and the page moves right beside it. Switch tabs: it stays docked on every page, with no jump.
- [ ] Drag the sidebar's right edge: the page follows as you drag. Reload a page: it keeps the new width from its first frame.
- [ ] Click tabs, pins and space icons: each switches at once. Close a tab with its ×.
- [ ] Clicks, scrolling and text selection on the page work everywhere inside the frame, also near its edges. The frame itself doesn't scroll the page.
- [ ] ⌘+ to zoom a page: the sidebar and frame keep their size, and the page stays inside the frame.

The palette:

- [ ] ⌘T (or "+ New Tab"): the dark command bar opens over the page. Type: rows filter; ↓/↑ move; Enter opens; Escape closes.
- [ ] A fresh ⌘T tab whose palette you close with Escape goes away again, back to the tab you were on.

Menus and drag:

- [ ] Right-click a tab, a pin, a folder and a space's name: each shows its menu, at the pointer, inside the window. The items work. Try it once with the page zoomed (⌘+).
- [ ] Drag a tab up or down in the list: a copy follows the pointer, a line shows where it lands, and Safari's tab order follows. Drag a tab onto a space's icon, into a folder, and into the pinned area. Try a drag with the page zoomed too.
- [ ] Double-click a folder's name: rename it in place; Enter saves, Escape cancels.
- [ ] "+" at the bottom: New Folder and New Space work; a new space opens in the space editor.

Settings (on Margin's start page: the palette's "Margin start page & settings", then Settings):

- [ ] Every setting is there: theme, archive hours, sleep hours, never-sleep sites, Wake all, the three gesture switches, the frame with the sidebar hidden, the ⌘T hint, and the five keyboard shortcuts with Reset. Keep-ready, the warm-up and the switch log are gone on purpose.
- [ ] Change each one: it sticks after a reload of the start page, and pages follow (for example, the frame setting).
- [ ] Click a shortcut field and press a combination: it's saved. Press one that's taken: a red note says which shortcut has it. Escape cancels.
- [ ] Wake all says how many tabs it woke.

Theme switch:

- [ ] In Settings, choose Neubrutalism: the start page redraws in it. Pages you switch to or reload draw Neubrutalism: a dotted colored ground, bordered cards, the page as a rounded card with a black border. The page must be fully visible inside the card. Expect a small jump when a page loads: first paint still uses Arcadia's frame until Phase 3.
- [ ] In Neubrutalism: the sidebar, the palette, a right-click menu, a drag, and its Settings all work. Switch back to Arcadia from its Settings.

## Sleeping tabs (2026-11-04)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's sleep page is gone: Safari's sleeping tabs are closed and kept (Phase 2 step 1, Phase 3); see the Phase 3 section. Kept as history; don't run these checks.


Margin now puts a tab you haven't used for 4 hours to sleep, to give its memory back, as Arc does. Safari has no way for an extension to unload a tab, so a sleeping tab shows Margin's own sleep page: a grey loading card with the page's title and icon. As soon as you show it (Margin's sidebar, Safari's tab bar, ⌘1–9), it goes back to its page. Margin keeps it in the sidebar as the page it was. Settings has the hours (0 = never), a list of sites that never sleep, and "Wake all sleeping tabs".

Before you start: run `npm run safari`. Have Activity Monitor open (Memory tab, search "Safari Web Content" or the site's name). To see tabs sleep without waiting 4 hours, either set Settings → "Put tabs to sleep after not using them for" to `0.02` (about a minute; the check runs every 15 minutes), or open the background's console (Develop → Web Extension Background Content → Margin) and run `margin.sleepNow(60000)` to sleep tabs unused for a minute right away. Set it back to 4 afterwards.

- [ ] Leave a heavy tab (YouTube, a big Google Doc you haven't typed in) alone for a minute, then run `margin.sleepNow(60000)`. It shows Margin's sleep page if you look at it in Safari's tab bar, with its title and icon. In Activity Monitor its Web Content process is gone, or much smaller, within a few seconds. Note the before and after numbers.
- [ ] Its row in Margin's sidebar still has its title and icon. It's in the same space, and still under its pin if it was pinned. Search and the palette find it.
- [ ] Click it in Margin's sidebar. The page you're on stays (covered) until it has loaded, then it comes up drawn, with no dark frame. In the switch log its switch has `asleep: 'address'` and `restored: 'painted'` or `'loaded'`.
- [ ] Put it to sleep again, then bring it up with Safari's own tab bar (or ⌘1–9). The grey card shows for a moment, then the page loads, as any tab loading in Safari does. Note any dark frame and how long.
- [ ] Run `margin.sleepNow(60000)` and, while it runs (the console says when it's done), click through a few old tabs with Safari's tab bar. None of the tabs you looked at goes to sleep (`used` in the `run` entry).
- [ ] After either wake, press Back. It must not send you forward again to the page you came from. It goes where the tab went before it slept, or nowhere if Safari dropped the tab's history. If Safari kept it, Back may stop on the grey card with an "Open the page" button: that's expected (Margin can't always tell Back from Forward there), and pressing Back again goes on. Then press Forward until you're back on the woken page: it must get there, the grey card on the way at most, never sent back. **Tell me which**: does Back still reach the pages the tab had before it slept? Does Back ever show the grey card, or the same page twice? Try it once on a tab with a long history (Gmail used all day).
  - After an update or a relaunch (a new copy of Margin), Back from a tab woken earlier can land once on Safari's error page for the old copy's sleep page address. That's known and can't be fixed (nothing can change a tab's history). Note it if it happens more than once in a row.
- [ ] Type something into a text field on a page (a draft, a search box) and don't send it. Leave the tab and run `margin.sleepNow(60000)`. That tab doesn't sleep (`skipped: { edited: 1 }` in the switch log's `run` entry), and the draft is still there when you come back. Do it in a React app too (a Gmail or Outlook reply, a Slack or Discord message box, a GitHub comment): the same.
- [ ] Type a comment into another site's box embedded in a page (a Disqus comment on a blog, a Typeform, a YouTube embed's search) and don't send it. The tab doesn't sleep, and the comment is still there.
- [ ] Type a draft, then run `npm run safari` (an update) without sending it. Leave the tab and run `margin.sleepNow(60000)`: it doesn't sleep (its `slept` entries, for other tabs, may say `judged: 'margin-late'`).
- [ ] With a draft kept awake, let two passes go by (30 minutes) without touching the tab: the second `run` entry says `asked lately` for it, not `edited`. Show it once, leave it, and the next pass asks it again.
- [ ] A tab playing music or a video, and the tab in front of each window: they never sleep.
- [ ] Add a site to "Never put these sites to sleep" (for example `youtube.com`). Its tabs stop sleeping, its subdomains too (`m.youtube.com`), but not a site that only ends the same (`notyoutube.com`).
- [ ] Quit Safari with a tab asleep, and open it again. The tab is still asleep, on the sleep page (Margin moves it to its new address in the first seconds), in its space. Showing it wakes it. Before Margin moves it, Safari's tab bar may show an error page for it for a moment: note it if you see one.
- [ ] `npm run safari` again (an update) with a tab asleep: the same.
- [ ] "Wake all sleeping tabs" in Settings: every sleeping tab loads its page again behind the one you're on. Setting the hours to 0 alone wakes nothing.
- [ ] A site that asks "Leave page?" when you close it: if it ever asks while its tab is going to sleep, tell me the site.
- [ ] Copy the switch log. The `kind: 'sleep'` entries: `run` (with `due`, `slept` and `skipped`, why each tab was left awake: `used` is a tab you used while the pass went on, `asked lately` one that said no within the hour, `frame unknown` a frame Margin couldn't read: send me the site for those), `slept` (`idleMin`, and `judged: 'margin'` when Margin's own watch saw the page, `'margin-late'` when that watch started after the page loaded), `woke` (`by: 'switch'`, `'shown'` or `'all'`).
- [ ] Chrome: a tab unused for the setting's hours is discarded (`chrome://discards` shows it), and comes back as it's clicked.

**Send me** the Activity Monitor numbers, what Back did, the switch log, and the times of any dark frame or error page.

## A show only into a free page, and ⌃⌘↓ on every site (2026-11-04)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Margin now shows a tab only once its page answers one more look just before the show, so a stalled page (Instagram on 2026-11-04) keeps the page before on screen instead of going dark. A press during that wait gives the show up and goes on from that tab. After a flip, a page that says it has drawn is shown about 0.6 s sooner. A tab's proof is kept in its page, so after an update the tabs Safari had already shown aren't flipped again. That starts from the next update, since this build starts cold. On web pages, ⌃⌘↓/↑ are taken by Margin before the page, so Outlook and Instagram no longer eat them. A cut-off tab in front is no longer reloaded in front: it's reloaded once you leave it.

Before you start: run `npm run safari`. Use Dark Mode, and record the screen if you can.

- [ ] On Instagram (reels) and on Outlook's message list, click into the page and press ⌃⌘↓ five times, a second or two apart. Five switches, and the reel or the selected message doesn't move.
- [ ] Do the same from a text field (Gmail's search, a compose box): ⌃⌘↓ switches tabs.
- [ ] ⌥⌘↓ still switches. If you set your own shortcut in Settings, it still works, and one you set to ⌃⌘↓ does what you chose.
- [ ] On Safari's Start Page and in the address bar, ⌃⌘↓ still switches (Safari's command).
- [ ] With a heavy tab in the cycle (Instagram with reels playing, a big Google Doc), press ⌃⌘↓ to it once. The page before stays, with its cover if it's slow, until the tab comes up with no dark frame. Then press ⌃⌘↓ twice quickly through it. The second press goes on to the next tab, and the heavy one isn't shown in between.
- [ ] Hold ⌃⌘↓: the key repeats through tabs on web pages now, as ⌥⌘↓ did.
- [ ] Leave Safari alone for two minutes (its background stops), then click into a page and press ⌥⌘↓ twice quickly. Both presses count.
- [ ] Right after `npm run safari`, with tabs open: switch through Margin to the tab in front and to the 2 tabs you used last. None is reloaded while it's in front. The background's console may say `still has Margin from before it was reloaded, and is in front`. After you leave one, it's reloaded behind; come back and it's there, with no dark frame.
  - Those tabs show the page with no sidebar while you're on them (the old copy's sidebar is put away); that's expected until you leave and come back.
  - On one of them that is Outlook or Instagram, press ⌃⌘↓: it still switches (Safari's own command now gets the key past the page). ⌥⌘↓ goes to the page there; that's expected.
  - In the switch log those switches say `cutOff: 'quiet'`, not `'reloaded'`.
- [ ] After that first round, run `npm run safari` again and switch through Margin to tabs you visited after the first install. In the switch log they show `markReason: 'proven:page'` and `introduced: false`: no flip first.
- [ ] Copy the switch log (start page → Settings → Switch log). For each `kind: 'switch'`:
  - `gate.outcome` is `free` on almost every switch. `answered` is a page that answered three looks slowly (shown then). `limit` is a page that never answered (shown as it is). `slow safari` is Safari slow, not the page (`gate.safari` is its answer). A `hurried: true` entry is a show given up for your next press, and the press after it goes to the tab after that one. `gate.stalled: true` is a tab that answered a wake moments before and then didn't.
  - `gate.pings`: their `ms` show how long the page took. Send me any over 500 ms with the time.
  - On an introduced switch, `layersBack: 'drew'` with `drewVisible` set means the page's own word ended the wait; `barrier` or `timeout` means it didn't say.
  - `showMs` is Safari's answer to the show. Over 250 ms means WebKit waited for the page.

**Send me** the switch log, the recording, and the times of any dark frame or lost press.

## No dark frame on Margin's switches (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Margin now introduces (an invisible flip to the tab and back) any tab it has no proof Safari has already shown with its page running, before it first shows it. It also never shows a tab before that tab's page has drawn again after a wake, a flip or a kick. The cost is about 0.3–0.4 s on the first Margin return to each such tab, under the cover. Switches made with Safari's own tab bar or keys can't be prepared and can still blink.

Before you start: run `npm run safari`. Use Dark Mode (the blink is the dark gray of Safari's empty view), and if you can, record the screen while you switch.

- [ ] Quit and reopen Safari. In Safari's own tab bar, click 3 tabs that come back unloaded, about a second each, then go back to the first tab. Wait a minute. Then switch to each of the 3 with Margin's sidebar, and again with ⌃⌘↓/↑. No dark frame on any of them, first return included.
- [ ] Do the same with tabs the warm-up loaded (the note said "Tabs ready"), switching to them with Margin's sidebar and with ⌃⌘↓ pressed once at a time. No dark frame.
- [ ] Hold ⌃⌘↓ so the key runs through several tabs. The highlight moves through them. Tabs Margin hasn't seen yet may be skipped as the key passes (the highlight moves on without the page changing), and the tab the key stops on comes up with no dark frame.
- [ ] Switch back and forth between two tabs you've already visited this session through Margin: they come up as fast as before, with no extra flicker or wait.
- [ ] Leave a tab alone for 2 minutes or more (Safari suspends it), then click it in the sidebar. The page you're on stays (covered) until the tab is ready, then the tab appears with no dark frame. Note it if it takes more than about 2 s.
- [ ] Right after a reboot, the same clicks: every click still switches, and none waits more than about 6 s.
- [ ] Right after `npm run safari` (a new build: Margin knows no tab yet), with Safari still open, switch through Margin to 4 tabs you had already visited before the rebuild, recording the screen. Each is flipped once first (an invisible flip to it and back). Watch for the tab you switch to appearing for a frame, then the page before coming back, then the tab: that's a flicker. Note its time if you see one. (Every flip seen so far was of a tab WebKit hadn't seen yet; these are tabs it has.)
- [ ] Press ⌘R in a tab you opened fresh (one page in its history), go to another tab, then come back through Margin. It comes up at once, with no extra wait.
- [ ] Leave a tab for 2 minutes or more right after Safari reopens (one Safari brought back, or one the warm-up loaded), then press ⌃⌘↓ once to reach it. It comes up within about half a second, with no dark frame. In the switch log, its `markReason` ends in `:kicked`.
- [ ] Copy the switch log (start page → Settings → Switch log). For each `kind: 'switch'`:
  - `introduced` is `true` on a tab's first Margin return after a relaunch or an update, and `false` with `markReason: 'proven:…'` after that. A `markReason` ending in `:kicked` means the kick that woke it was its introduction.
  - `layersBack` is `barrier` or `skipped:running` on almost every switch. A `timeout`, `skipped:capped`, `skipped:forced` or `skipped:plain-…` is a switch that may have blinked. Send me those.
  - A `markReason` ending in `:skipped:…` is a tab that needed an introduction and didn't get one. Send me those too.

**Send me** the switch log, the recording, and the times of any dark frame you see.

## After a relaunch: your likely tabs get ready on their own (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


After Safari restarts, Margin now loads up to 6 of the tabs you're likely to click next, one at a time, behind the page you're on. It waits until Safari has settled and you're not typing, clicking or scrolling. Those are the tab you used last before the one in front, the tab each other space would show, tabs open on a pin, then other tabs you used recently. The sidebar shows a small note while it does this ("Getting your tabs ready", 3 of 6), then "Tabs ready". Nothing covers the page and nothing waits for it. Anything you do comes first.

Before you start: run `npm run safari`. Then quit Safari with several windows, spaces and pinned tabs open, and open it again.

- [ ] Wait about 5 s without touching anything. With the sidebar kept open (or out over the page), the note appears above the bottom bar, counts up, says "Tabs ready", and fades. Nothing on the page flickers, goes dark or moves, and Safari's tab bar and address bar don't change while it runs.
- [ ] Then click those tabs: the tab you used last, another space's icon, a pinned tab. Each comes up at once, already drawn, with no spinner. A tab further down the list that wasn't warmed still loads behind the page as before.
- [ ] Relaunch again, and this time start typing in a page (a search box) or in Safari's address bar (⌘L) right away, and keep going for a while. Nothing is loaded while you type. Your typing isn't interrupted, the address bar keeps what you typed, and the note doesn't appear or doesn't move on. If it was up, it goes within about 15 s while you keep working, and comes back when the next tab starts.
- [ ] Relaunch with a page in front that types inside a frame (Google Docs, an embedded editor or a card field) and type there, pausing a few seconds now and then: nothing is loaded while focus is in it. With Japanese or Chinese input, a word being composed is never cut off.
- [ ] Relaunch again and click a tab in the sidebar as soon as it shows, while the note is up. The click switches as fast as usual. The warm-up waits and goes on afterwards.
- [ ] Relaunch with a video playing in the tab in front, with the Safari window minimized, or with another app in front. Nothing is loaded until you're back on the page with nothing playing. A Safari window in full screen is warmed like any other window (a video in full screen still waits).
- [ ] Click the note's ×: it fades and nothing more is loaded. Try it again after a relaunch where you leave Safari alone for a minute first (Margin's background stops), then click ×: it still stops.
- [ ] With two windows open at the relaunch, work in the other window: nothing is loaded there, and no note stays stuck in either window.
- [ ] If a site you allow to auto-play (YouTube, a radio site) is among the tabs warmed: no sound starts from a tab you didn't open. Tell me if it does.
- [ ] Settings (start page) → "After Safari restarts, quietly load this many of the tabs…": set 0, relaunch: no note, nothing loaded. Set it back to 6.
- [ ] Update Margin (`npm run safari` again) without quitting Safari: no note, nothing loaded (it's not a relaunch).
- [ ] After the relaunch checks, Activity Monitor: Safari's memory is a few hundred MB higher at most, and settles.
- [ ] Copy the switch log (start page → Settings → Switch log). Look for `kind: 'warmUp'`:
  - `step: 'plan'` lists the tabs picked and why (`recent`, `space`, `pinned`), and `evidence` (`noPage` should be most of your tabs).
  - Each `step: 'tab'` has `outcome` `painted` or `loaded` (`left` or `hurried`: you did something while it loaded; `skipped: shown`: you opened it yourself first). `waitedMs` is how long it waited before that tab.
  - `step: 'end'` has `why` (`done`, `stopped by you`, `out of time`…) and `waits`: what it waited for (`slow`, `typing`, `input`, `not focused`…).
  - If it never ran: a `step: 'not relaunch'` entry, and whether its `evidence` says `update: true`. Send me that.
  - Right after the warm-up, the next `kind: 'switch'` entries shouldn't say Safari was slow unless it really was (the warm-up no longer counts its own late timers).
- [ ] Safari's log for the minute after the relaunch, if anything looked wrong: the flips' tabs should show `restoreFromSessionState` with no `hideContentUntilPendingUpdate` on the page in front.

**Send me** the switch log, and anything that flickered, went dark, or lost what you typed.

## After a reboot: every click switches, within about 2 seconds (2026-11-03, evening)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Right after a reboot Safari is slow to answer Margin, sometimes 2–3 s for each question, and Margin's own timers run late. Margin now notices this. A switch starts from what Margin already knows about the tab instead of first asking Safari where it is. While Safari is slow, the tab comes up about 1.5–2 s after the click, still loading if it has to, as Safari itself would show it, instead of after 5–7 s. The page you clicked on also waits 3 s longer for Margin's answer, so a slow answer is never taken as "didn't switch".

Before you start: run `npm run safari`. The real test is right after a reboot (restart the Mac, open Safari with your usual windows, and start clicking as soon as the sidebar shows). Do the quick-Safari checks afterwards, once the Mac has settled.

- [ ] Right after the reboot, click 10 tabs you haven't opened since, one after another in the sidebar. Every click switches. "Margin didn't answer, so the tab didn't switch" never appears, and neither does "Margin isn't responding".
- [ ] Each of those tabs comes up within about 2 s of the click. Some come up still loading: an empty or half-drawn page that fills in, as Safari shows it. Note any that take longer than 3 s, and any that show black for more than a moment once they're up.
- [ ] No tab jumps back in front of one you clicked later.
- [ ] A space's icon right after the reboot: the same.
- [ ] From Margin's own new-tab page (⌘T, then a tab in its sidebar) right after the reboot: the same.
- [ ] Right after Safari opens, before the sidebar has redrawn, click a tab: it switches within about 2 s.
- [ ] Copy the switch log (new-tab page → Settings → Switch log). On those switches:
  - `before.resolve` should be under about 200 ms (it was 2.3–3.3 s).
  - `slow` says what showed Safari slow: `what` and `ms` of the last sign, `own: true` if it was the switch's own call to Safari, and `sources` (two or more: Safari as a whole). Most switches in the first minutes should have it.
  - `plain: 'tab'` means Safari was too slow to say where the tab was, so it was shown at once. `plain: 'late'` means the click reached Margin with less than a second left before the sidebar's deadline, and it was still shown.
  - `restored: 'cut'` means a restore behind the page ran out of its 1.1 s and the tab was shown as far as it had got.
  - `stuckAt` with `forced: true` should be rare now. Note its `shownAfter`: it should be about 2000, not 5000–7000.
- [ ] Once the Mac has settled (a few minutes later, load average under about 10), no new switch has `slow` (one tab that's slow to answer shouldn't give it to switches to other tabs). Unloaded tabs are restored behind the page again: they come up drawn, with `restored: 'painted'` or `'loaded'`, and `introduced: true` for tabs never shown.
- [ ] With Safari quick, switches feel as before: the page you're on stays until the tab is ready, with no black and no flicker.
- [ ] Optional: `uptime` in Terminal when you start clicking after the reboot, so I can match the log to the load.

**Send me** the switch log, the times of anything slow or dark, and the load average.

## Startup: clicks that start, restores that wait for the load, one introduction (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


After a Safari relaunch, Margin's check of the open tabs no longer asks every unloaded tab again and again, and it waits while you switch. A tab loaded behind the page comes up only once it has really loaded. A tab that has already come back into view after you left it, whether Safari or Margin brought it, isn't flipped again on its next switch. A tab that only came back into view because its window was uncovered still is.

Before you start: run `npm run safari`. Do this right after a reboot or a Safari relaunch with many tabs, when the Mac is busy, as on 2026-11-03.

- [ ] Quit Safari with many windows and tabs, open it again, and start clicking tabs in the sidebar as soon as it shows. Every click starts a switch: none comes back as nothing, with the row snapping back. Then copy the switch log (new-tab page → Settings → Switch log): no `activateTab` entry has `error: 'expired'`. Each switch has `before`: `left` (ms of the 7 s left as the click reached the background), `waited`, `sync` and `resolve` say what it waited for before it started. If one did expire, note those numbers.
- [ ] In the same log, the `repair` entries: the first pass (`pass: 0`) asks about as many tabs as are open, most with `noPage`; the later passes ask only a few (tabs that loaded since), and `gaveWayMs` is more than 0 if you were clicking.
- [ ] Unloaded tabs you click right after the relaunch come up drawn, with no empty view, even when they take a while. In the switch log, `restoreStart` says how the load was first seen (`loading`, `ran` or `waiting`). One with `waiting` should show `restored: 'loaded'` or `'painted'`, and you shouldn't have seen an empty view on it. If a click on an unloaded tab sits behind the spinner for about 2.5 s and the tab then still comes up empty, note the time.
- [ ] A tab you had left, brought back with Safari's own tab bar (or ⌘1–9), then left again: switching back to it with the sidebar doesn't flip it first. Look for `introduced: true` on that switch in the log: it shouldn't be there. (A tab whose page loaded in front, and was never left and brought back since, is still flipped once on its first return: WebKit hasn't marked it.)
- [ ] The tab in front at the relaunch still gets its sidebar if it loads slowly (it's checked again once loaded).
- [ ] Safari's log the same day, for the minutes after the relaunch: far fewer failing scripts than the ~450 of 2026-11-03 (two per unloaded tab per pass).
- [ ] After a relaunch, switch to another app whose window covers Safari's (or minimize the Safari window), come back, then leave the tab in front with the sidebar and switch back to it. It's flipped first (`introduced: true`, `unseen: true` in the log), and you see no empty view. Uncovering the window doesn't count as the tab coming back.
- [ ] Right after a relaunch, with the Mac busy, click a few unloaded tabs that Safari loads in front instead of behind. Each comes up within about a second, not after 2.5 s behind the spinner. In the log they say `restored: 'not loaded'`, and after two in a row Margin stops trying to restore tabs behind for that Safari session.
- [ ] Close a tab and at once click its row in another window's sidebar, before the sidebar redraws. The row snaps back, and the log has no switch entry with `No tab with id` for it.

## The kick is back, for speed (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


A switch to a tab Safari has put to sleep is quicker now. If the tab hasn't answered within about 60 ms (40 ms for one you left 8 s or more ago), Margin brings it to the front and the page you're on straight back, out of sight, so Safari wakes it at full speed. The page you're on stays in front until the tab is awake and drawn, as before. A tab kicked awake waits less for its page to draw before it comes up (0.15 s at most); a tab that woke slowly in the background before you clicked still gets up to 0.4 s, as this morning.

Before you start: run `npm run safari`, and have Terminal ready. Safari's log keeps these lines only for a few hours, so save it the same day.

- [ ] Click heavy tabs you left a few minutes ago (mail, chat, a long document), through the sidebar and with a space's icon. Each comes up with no black, and quicker than this morning (it was about 0.8 s typical, 1.7 s on the slow ones).
- [ ] As you click, the page you're on never flickers, goes blank or shows another tab for an instant. If it does even once, note the time: Margin turns the kick off for the rest of the Safari session when the page notices (the background console says "no more introductions until Safari restarts").
- [ ] Safari never freezes for an instant as you click one of those tabs (scrolling or the sidebar stops answering for a moment). If it does, note the time.
- [ ] Holding ⌃⌘↓ across tabs you left minutes ago: no flicker of the tabs passed. The tab you stop on comes up as a click does.
- [ ] ⌃⌘ and an arrow to a space whose tab you left minutes ago: if it takes a moment, the page you're on is covered within about 0.15 s, as before, never later.
- [ ] Click a heavy tab, then click its row again before it comes up: it comes up once, with no second flicker or freeze.
- [ ] Click a heavy tab, then quickly another one: the second comes up as quickly as if you'd clicked it first.
- [ ] Sites you come back to (a chat, a mail tab) behave as before: no messages marked read and no sound starting just because Margin flipped to them.
- [ ] Tabs you left less than a minute ago (kept ready) come up as fast as before, with no flicker.
- [ ] Right after quitting and reopening Safari, clicking tabs that haven't loaded yet works as before.
- [ ] Chrome: switching behaves as before.

**Send me**

- [ ] The switch log (start page → Settings → Switch log → Copy) after 20–30 minutes of use. On switches with `kicked`: `outcome` should mostly be `resumed`; `awake` means the tab was running after all and the kick wasn't needed (how often that happens says whether 40 ms is too soon). `kickMs` is how long Safari took for the flip: about 110 is normal, and near 250 means Safari held its window for that tab to draw (that's the freeze to watch for). `wakeMs` in `kicked` is how long the tab took to answer after the flip (0: during it). `barrier` entries should run at most about 150–270 ms on kicked switches, and up to 400–520 ms as before on switches with `wakeStartedBy: "hover"` or `"press"` that answered before the click. On kicked switches, `preparation.timings.known` 0 with `readMs` above 0 means the page had to read storage after the flip.
- [ ] Safari's log for the same half hour, saved right after: `/usr/bin/log show --last 35m --info --debug --predicate 'process == "Safari" AND (eventMessage CONTAINS "Selecting tab" OR eventMessage CONTAINS "dispatchActivityStateChange" OR eventMessage CONTAINS "hideContentUntilPendingUpdate" OR eventMessage CONTAINS "Unhiding layer tree" OR eventMessage CONTAINS "ProcessDidResume" OR eventMessage CONTAINS "viewIsBecomingVisible" OR eventMessage CONTAINS "updateActivityState")' > ~/Desktop/safari-kick.log`. It shows whether the page you were on ever left the window during a kick.
- [ ] The times of anything that looked wrong: a flicker, black, a freeze, a slow switch.

## "Margin isn't responding" fix: check this first (2026-11-03)

This build fixes the notice that came up on nearly every switch this morning, and the blanks after it. Run `npm run safari`. Then do the 20-minute check below, with these added. The worst case is right after a reboot or a Safari relaunch, when every tab is unloaded, so do the first part then.

- [ ] Right after quitting and reopening Safari (Margin turned on again if Safari asks), switch through Margin's sidebar to 10 tabs you haven't opened since. Each one either comes up within about 6 seconds, or Margin says "Margin couldn't show that tab. Try again." "Margin isn't responding on this page" should never appear.
- [ ] None of those switches leaves the page covered or blank for 7 seconds, then nothing.
- [ ] A space's icon right after the relaunch: the same.
- [ ] To see the real notice: run `npm run safari` again while a page is open, and click a row in that page's sidebar without switching tabs first. The notice can still appear there, since that page's copy of Margin really is gone. If Margin has already put the new copy in, there's no notice, which is fine.
- [ ] Right after the relaunch, click a tab that's slow to come up, then at once another one. The second one stays in front: the first doesn't jump back in front of it a few seconds later.
- [ ] Open an address from the palette for a slow site: it comes to the front without a dark flash, as before this round.
- [ ] In the Switch log, look for entries with `stuckAt`. `forced: true` means Margin showed the tab as it was because time ran out. `unconfirmed: true` means Safari hadn't answered the show yet when Margin answered the page. Send me those with the rest of the log.

## This round: the 20-minute check (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Start here. Run `npm run safari`, then use Safari as you normally do for about 20 minutes, on battery, with your usual tabs and spaces. Don't judge the first 5 minutes after quitting and reopening Safari.

**The setting.** On Margin's new-tab page, Settings: "Keep the tab you just left ready to show…". It now means: the tab you just left, and the one before it, are kept from going to sleep for that many minutes, at low priority (the slow cores), so switching back to them shows no black. Nothing else is kept. The 0 you set earlier was for the old setting (six tabs, at full speed, for 30 minutes after you last used Safari); this build doesn't read it. Settings should show 1. If it shows 0, set it to 1.

**What you should see**

- [ ] Switch to another tab and back within a minute, through Margin's sidebar, Safari's tab bar or ⌃Tab: no black, every time.
- [ ] A → B → C, then back to B or A within a minute: no black.
- [ ] ⌘F on a page, type a search for 10 seconds, Esc, then back to the tab you left: no black.
- [ ] ⌘Tab to another app for about 5 seconds, come back, and go back to the tab you left: no black.
- [ ] A tab you left several minutes ago, through Margin's sidebar or a space's icon: the page you're on stays (covered, a spinner after a moment) until the tab is ready, then it comes up with no black. Note roughly how long it takes on heavy tabs.

**What you shouldn't see**

- [ ] A black screen for half a second or more on a switch through Margin.
- [ ] Another tab flashing up for an instant during a switch.
- [ ] A page going black for about 2 seconds and reloading by itself. If it does, note the time.
- A tab left long ago, chosen through Safari's own tab bar, can still flash dark: Margin can't wake it before Safari shows it. Note how often.

**Activity Monitor** (CPU tab, View → All Processes, search "Safari Web Content")

- [ ] Read one page for a minute without touching anything: the hidden tabs' processes sit near 0%. Right after a switch, the tab you left may show a few % for up to a minute, then drops. None of them should sit at 15–25% for minutes, as six of them did before.
- [ ] The total for "Safari Web Content" while reading, compared with the 60–70% you had before.
- [ ] The battery drop over the 20 minutes (it was 45% to 6% in an hour before).
- [ ] Optional, in Terminal, within a minute of a switch: `ps -axo pid,pri,%cpu,command | grep '[W]ebContent' | sort -k3 -nr | head`. Hidden tabs with CPU should show a `pri` of 4 (low priority), not 31 or 47.

**Then send me**

- [ ] The switch log: on Margin's start page, the "Switch log" button, copy all of it, and paste it to me.
- [ ] The times of any black flash you saw, and whether it was through Margin, Safari's tab bar or a shortcut.

## Keep-ready: the tab just left, for a minute (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Keep-ready now keeps only the tab you just left (and the one before it) ready, for a minute, and lets go of them when you leave Safari. It used to keep up to six tabs running all the time. Settings on Margin's new-tab page: "Keep the tab you just left ready to show…". Your 0 for the old setting doesn't carry over: the new one starts at 1.

- [ ] Settings shows 1, though you had set the old one to 0. The field takes 0 to 10.
- [ ] A → B → C quickly (a click every quarter second or so), then straight back to B: no flash.
- [ ] Switch from a heavy tab (mail, chat, a long document) to another, then back within a minute: no black flash. Same through Safari's own tab bar, and with ⌃⌘→/← to another space and back.
- [ ] A → B → C, then back to A within a minute: no flash. A tab you left more than a minute ago may flash as with keep-ready off. Note how often that bothers you.
- [ ] Use Safari normally for 30 minutes, on battery. Activity Monitor → Energy, and CPU with View → All Processes: the `Safari Web Content` processes of tabs you aren't looking at sit near 0% once you've stopped switching for a minute. Compare the battery drop with yesterday's hour (45% to 6%).
- [ ] Switch to another app (⌘Tab) for a few seconds, come back, and switch to the tab you left just before: note whether it flashes. Then stay away 10 seconds or more: the hidden tabs' CPU should drop to near 0 in Activity Monitor while you're away.
- [ ] Whether Margin hears that Safari was left: switch tabs, then ⌘Tab to another app. In Activity Monitor, the tab you just left should drop to near 0% within about 5 s (if Safari tells extensions it was left) or about 15 s (if only the page says so), not after a minute.
- [ ] Click into Safari's address bar for more than 15 seconds, press Esc, then go back to the tab you left: note whether it flashes (expected now and then). Under 15 seconds: no flash.
- [ ] Type in a Google Docs document, switch tabs and back once, then ⌘Tab to another app: the tab you left drops to near 0% CPU within about 15 s, as on other pages.
- [ ] Two Safari windows side by side: switch tabs in one, click into the other, wait 5 s, click back and return to the tab you left: no flash.
- [ ] Other Safari profiles: with Safari left alone for 10 minutes, `/usr/bin/log show --last 10m --predicate 'process == "Safari" AND eventMessage CONTAINS "Starting foreground activity" AND eventMessage CONTAINS "Web Extension background content"' | wc -l` is a handful, not about 10 per profile (one a minute each before).
- [ ] Chrome: switching behaves as before.

## Switching to a sleeping tab: the page you're on stays until it's ready (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


A tab Safari has put to sleep used to be flicked to the front and straight back first (the other tab flashed for an instant), then shown after 0.15 s whether it was ready or not, which was the big black flash on heavy tabs. Now Margin wakes it and keeps the page you're on in front, under its empty screen (a spinner after a moment), until the tab is awake and has drawn, for up to about 1.6 s. Margin also starts waking a tab earlier: when the pointer rests on its row or on a space's icon, when you press, when you bring the sidebar out, and when you swipe toward a space. Test with keep-ready at 0 in Settings, or wait a minute or more after leaving the tab.

- [ ] Click a heavy tab (mail, chat, a long document) you left a few minutes ago: no black flash. The page you were on stays, covered, until the tab comes up. Note roughly how long that takes.
- [ ] The same with ⌃⌘→/← to another space, and by clicking a space's icon: the page you're on covers itself after a moment, and the space's tab comes up with no black.
- [ ] While you wait, the tab you're on doesn't flicker, and no other tab shows for an instant.
- [ ] Rest the pointer on a row for a moment, then click it: it comes up quickly.
- [ ] Bring the sidebar out (hover at the left edge, or the toggle) and click the tab you used just before: quick.
- [ ] Rest the pointer on another space's icon, then click it; and swipe to another space: quick, no black.
- [ ] A very heavy tab you left long ago, on a busy Mac: the page you're on may stay up to about 1.6 s, then the tab can still show dark. Note how often.
- [ ] Click a tab, then click another before the first comes up: the second one wins at once.
- [ ] Hold the next-tab key across tabs you left minutes ago: the highlight moves along the sidebar, the page you're on stays instead of a black screen for each sleeping tab passed, and the tab you stop on comes up with no black. Tabs that are awake still show as you pass them.
- [ ] ⌘-click a link to open it behind, read on for a minute or more, then click its row: no black, and no flicker of black just before it comes up.
- [ ] A space's icon or ⌃⌘ and an arrow onto a sleeping tab while the page you're on is busy: the tab comes up as soon as it's ready, not a moment later.
- [ ] Bring the sidebar out every few seconds for a minute without clicking anything: in Activity Monitor, the tab you used before the current one doesn't stay busy (at most a 2 s blip every 10 s).
- [ ] Rest the pointer on a row for 10 seconds without clicking: in Activity Monitor, that tab's Safari Web Content process goes back to near 0% after about 2 s (it used to stay up while the pointer stayed).
- [ ] Switch log (the start page's "Switch log" button), after 30 minutes of use: for switches with `wakeOutcome`, count `awake`, `resumed` and `capped`, and look at `waitedOnOldPage` and `wakeStartedBy` (`hover`, `press`, `reveal`, `space`, `keys`, `switch`). Send it.
- [ ] Chrome: switching behaves as before.

## Space icons switch on press (2026-11-03)

A space's icon at the bottom of the sidebar now switches as the mouse button goes down, like tab rows: the sidebar shows that space at once and its tab starts coming to the front, instead of nothing happening until the button comes up and Margin has saved the space. Margin also no longer waits for that save before bringing the tab.

- [ ] Press another space's icon and hold the button: the sidebar shows that space at once (its name, its tabs, its icon highlighted), and its tab comes to the front before you let go. Letting go does nothing more.
- [ ] Click back and forth between two spaces' icons quickly (about one a second): each click lands on the right space's tab, the sidebar never shows the space you just left on the page you come back to, and nothing blinks.
- [ ] Click a space's icon, then straight away (within 3 s) click a tab in the sidebar of the page that came, then come back to the first page: its sidebar shows its own space.
- [ ] Click the icon of the space you're in: nothing changes.
- [ ] In a space, click a tab other than the last one you used, switch to another space, and press the first space's icon at once: the tab you clicked comes back, not the one before it.
- [ ] Drag the tab in front onto another space's icon and press that icon straight away: the tab stays in front.
- [ ] Double-click the icon of the space you're in: its editor opens, as before.
- [ ] Tab to a space's icon with the keyboard (Full Keyboard Access) and press Space: it switches, as before.
- [ ] A space with no tabs: pressing its icon opens Margin's start page in it, as before.
- [ ] Swiping between spaces and ⌃⌘→/← behave as before.
- [ ] With a sleeping tab as the space's last tab: no black flash (the page you're on stays covered until it's ready, as in the entry above).
- [ ] After switching spaces, reload the page you land on (⌘R) within 2 s: its sidebar shows the space you switched to.
- [ ] Chrome: clicking a space's icon switches on press too, and the space is right after a reload.

## No crash from asking for animations (2026-11-03)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


The page in front went black for about 2 seconds and reloaded when WebKit crashed sorting a page's animations, which Margin asked for on every read of the page's layout. Margin no longer asks.

- [ ] After a day of normal use, look for new crash reports: `ls -t ~/Library/Logs/DiagnosticReports/ | grep WebContent | head`. For each one since the update, `grep -l compareAnimationsByCompositeOrder ~/Library/Logs/DiagnosticReports/com.apple.WebKit.WebContent-*.ips` should not list it. A `TypeLocationCache` crash is a different one (it was there before 2026-11-01); note it if it keeps coming.
- [ ] A tab in front that goes black and reloads by itself: note the time, and send the crash report from that minute.
- [ ] Outlook (or another mail web app): after the mail has loaded, no gap at the left, top, right or bottom. The same after toggling its folder pane or reading pane, and after changing the sidebar's width.
- [ ] Sites whose page slides or fades in as it opens (a menu that pushes the page over, a site that animates in): once it has stopped moving, the page sits right against the sidebar and the frame, with no gap or overlap.
- [ ] Sites with a footer at the bottom of a short page (a login page, a settings page): the footer is at the bottom of the box, not squeezed up, and the page scrolls all the way.
- [ ] Sites that put a bar at the very top after they open (a cookie or notice bar that slides in and pushes the page down): once it has stopped, the gap above the page is the same as before it came. Close the bar: the page goes back up.
- [ ] A few idle tabs left open for a minute, Margin's sidebar showing: in Activity Monitor (CPU tab, View → All Processes), their Safari Web Content processes sit near 0% while you don't touch them.
- [ ] Chrome (full screen): the same sites look as before.

## Round 3: the 30-minute check (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


The check for round 3 (this round's is "This round: the 20-minute check" above). It checks the whole of round 3 (faster switching, no dark frames, less CPU and memory) in about 30 minutes of normal use. The sections below go into each part. Run `npm run safari` first. Use Safari as you normally do, with 15 or more tabs in a few spaces. Don't judge anything in the first 5 minutes after quitting and reopening Safari: tabs are still coming back then, and everything is slower. Close other heavy apps if you can, and note what else was running.

**Before you start**

- [ ] Activity Monitor → CPU, search "Safari Web Content". Note the total %CPU while you read a page without touching anything for a minute.

**Normal use (25 minutes)**

- [ ] Switch with the sidebar as you normally would: rows, ⌃⌘↓/↑, the command bar. Tabs you used in the last minute come up at once, as fast as Safari's own tab bar, with no flash.
- [ ] At least five times, go back to a tab you haven't touched for 10 minutes or more. Click its row. It should come up within a moment, with no black or empty window and no flash of another tab. It may take a little longer than a recent tab. It shouldn't take a second.
- [ ] Do the same once right after leaving Safari alone for 2 minutes or more (another app in front, or just reading). That's when Safari has stopped Margin's background, and the first click starts it again. It should look the same as above.
- [ ] Rest the pointer on a row for a second or two before clicking it, for a tab you haven't used in a while. No flash or black when it comes up.
- [ ] The tab you click from never blinks or goes blank for an instant as you click.
- [ ] Hold ⌃⌘↓ through a space and stop. The tab you stop on comes up cleanly. The ones passed may flash briefly, as before.
- [ ] Open links in new tabs (⌘-click), ⌘T and type a site. New tabs come up as soon as something is drawn.
- [ ] A chat or mail tab behind whose title counts messages: its row follows within about 2 seconds.
- [ ] Each tab you land on has the right tab highlighted, the right space, and the sidebar scrolled as before, from the first frame.

**After a burst (2 minutes)**

- [ ] Click quickly through ten or more tabs, then stop and read a page. In Activity Monitor, the Safari Web Content total falls back within a few seconds to about what it was before you started, not after a minute or more.
- [ ] Then leave Safari alone for 5 minutes. The total falls further: at most about six hidden tabs keep running.

**What you shouldn't see**

- A dark or empty window when switching with the sidebar, except right after a relaunch, or when going back to Safari from another app (plain Safari does that too).
- A switch that takes a second or more to a tab that's already loaded.
- The page you click from flickering.
- Safari freezing for an instant as you click a row.

**Send me**

- [ ] Start page → Settings → Switch log (development) → Copy, at the end. Paste it into a file. Note the times of anything that looked wrong (a flash, black, a slow switch), and roughly what you clicked.
- [ ] If you can, Safari's log for the same window: `/usr/bin/log show --last 35m --predicate 'process == "Safari"' > ~/Desktop/safari-round3.log` (it's large).
- [ ] The two Activity Monitor numbers (idle before, a few seconds after the burst) and the one after 5 minutes.

What the switch log shows, per switch: `shownAfter` is the ms from the click to the show. `hiddenForMs` is how long the tab had been behind. `heldAtAsk` says whether keep-ready was holding it. `kicked` means Margin woke it with a flip out of sight first: `outcome: "resumed"` is good, and `behind: true` means an earlier wake had already brought it back slowly. `stuck: true` means it was shown without waiting.

**Chrome**

- [ ] The same clicks on loaded tabs and ⌘T. Chrome shows a new tab once it has loaded, as before. Chrome's Task Manager (⋮ → More tools) shows no Margin process using CPU while you read a page.

## Round 3's last fixes (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] Leave Safari alone for 2 minutes or more, then come back and click a sidebar row for a tab you left 10 minutes ago or more. It comes up within a moment, with no black. In the switch log that switch has `hiddenForMs` (a number, not null) and `kicked`.
- [ ] Rest the pointer on such a row for a second, then click it. No black. Its switch log line has `kicked` with `behind: true`, or no kick if the tab was still running.
- [ ] Right after coming back to Safari from a long break (30 minutes or more), click a tab you haven't used in a long while, and switch away within a few seconds. Then use seven or more other tabs of the space, one after another. Activity Monitor: once those seven are used, that first tab's process (its address in the process name) goes quiet within a few seconds, not up to 75 s later.
- [ ] Chrome: switching behaves as before.

## Switching at first paint, fewer dark frames (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Quit and reopen Safari with tabs in a few spaces, so most come back unloaded. Record the screen while you try these, and step through it frame by frame if anything flickers.

- [ ] Click rows of tabs you haven't opened since the relaunch, busy sites too (YouTube, a news site, Gmail): the page you're on is covered with the spinner, and the tab comes up about as fast as Safari shows such a tab by itself, under a second on most sites, drawn, maybe with images still coming in. No dark window.
- [ ] A site that shows nothing while its scripts start (some web apps), Keep open on and off: it comes up once its own content is drawn (not an empty page with only Margin's sidebar), or at most about 1.5 s after it starts loading, as far as it got.
- [ ] The tab that was in front when Safari opened: switch away from it with the sidebar, then back with the sidebar. No dark flash on the way back.
- [ ] Click a link in a tab, switch to another tab with the sidebar, then back: as quick as any loaded tab (its switch log line has no `unseen`).
- [ ] A local dev site with an error overlay (webpack, Vite, Next), or a site you know reports errors: switching to it from an unloaded or never-shown state shows no "ResizeObserver loop" error.
- [ ] A tab you opened by clicking it in Safari's own tab bar (it loaded as it was shown), then left: back to it from the sidebar, no dark flash.
- [ ] ⌘T, a slow site (youtube.com), Enter: it comes to the front as soon as something is drawn, not once it has finished loading. A Google search the same. No dark frame as it comes up; typing goes into its field.
- [ ] From a PDF in front, ⌃⌘↓ to an unloaded tab: it loads in front under Margin's cover, which lifts as soon as the page is drawn, not when it has finished loading.
- [ ] Switching to busy pages from the sidebar (a video playing, a big web app): no slower than before, no dark flash.
- [ ] After a long while, a tab Safari unloaded to save memory (it reloads when clicked): the same as after a relaunch.
- [ ] Chrome: ⌘T, a slow site, Enter: it comes to the front once loaded, as before.
- [ ] If a dark flash or a slow switch shows: Start page → Settings → Switch log (development) → Copy. On those switches, `restored` or `loadWait` says `painted` when Margin waited for the first paint, `unseen: true` when it introduced a tab whose page had never been on screen, a new tab's wait says what it ended on in `ready`, and `barrier` says whether the page drew before the show (`drawn`) or Margin gave up waiting (`timeout`, and how long). Safari's log around them: `DidFirstVisuallyNonEmptyLayoutForFrame`, `hideContentUntilPendingUpdate`, `Selecting tab`.

## Keep-ready: six tabs (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Keep-ready now holds the six tabs you used last in the space shown, not every tab of it, and doesn't keep trying tabs Safari unloaded.

- [ ] Use five or six tabs of a space, leaving each for a minute or more, then go back and forth among them with Safari's own tab bar or ⌃Tab, and with the sidebar: no dark flash.
- [ ] With ten or more tabs in the space, all used, wait two minutes, then switch with Safari's tab bar to the one you used longest ago: it may show dark for a moment, as in plain Safari (it was suspended). The six used last still show with no flash.
- [ ] Hidden tabs beyond six are suspended: after using Safari for a few minutes with many tabs loaded, `/usr/bin/log show --last 3m --predicate 'process == "Safari" AND eventMessage CONTAINS "didChangeThrottleState: type="'` shows web content processes going to `type=0` (suspended) or `type=1`; at most about six hidden ones stay at `type=2` (foreground) for minutes.
- [ ] Few failed scripts: after a relaunch (most tabs unloaded), switch a few times, then read one page for five minutes without switching tabs. `/usr/bin/log show --last 5m --predicate 'process == "Safari" AND eventMessage CONTAINS "Could not execute script"' | wc -l` shows a few at most: about one for each unloaded tab of the spaces shown every 10 minutes (it was 16–46 a minute). Switching to unloaded tabs still makes some (Margin asks whether the page has painted while it loads).
- [ ] If they stay high: whether they come in bursts about a minute apart (Margin's background started again by its alarm each minute: an extension's background start shows as `WebPageProxy::loadServiceWorker` in `/usr/bin/log show --last 5m --predicate 'process == "Safari" AND eventMessage CONTAINS "loadServiceWorker"'`), or right after tab updates for tabs Safari hasn't loaded. Either way, note it: keep-ready should still leave those tabs alone.
- [ ] A tab Safari unloaded still loads only when you click it, and once you've been to it and left, switching back has no flash.

## Lighter page work (2026-11-02)

Pages read less of Margin's storage, a hidden tab finishes its page's work before it's shown, and Chrome doesn't draw the sidebar where it can't be seen.

- [ ] **Icons:** visit a site you haven't been to with Margin, then go to a tab you'd left a while ago (behind, maybe suspended) and back: the new site's icon is in both sidebars, not its letter. The same after a Safari relaunch, and after updating Margin with `npm run safari`.
- [ ] Icons, tabs, spaces, pins and settings look right in every tab after switching around for a while, with Keep open on and off; and on Margin's new-tab page (⌘T).
- [ ] **Switching to tabs left behind:** with Keep open on, change the sidebar's width in one tab, then switch with the sidebar to tabs that were behind: each comes up at the new width with its page laid out for it in its first frame, with no shift, jump or flash after it. The same on sites with a layout that changes with the window's width (a news site, a docs site), and on a tab loaded behind (⌘-click a link) shown for the first time.
- [ ] Switching feels no slower on heavy sites (a big web app, a long page) than before, and the sidebar you switched from (hovered open) is still open on them as they come up. If one is slow or closes it: Start page → Settings → Switch log (development) → Copy; the switch's `preparation` says how long it took (`timeout` past 0.9 s).
- [ ] **Chrome, Margin only in full screen** (the default): in an ordinary window nothing of Margin shows, as before. Make it full screen: the sidebar is there at once with every tab, the right space and width, Keep open as it was; hover the left edge in auto-hide: it slides in with its rows, no empty sidebar first. Leave full screen and come back: the same. With Keep open on, the docked sidebar has its site icons as it comes in, not empty slots or letters filling in. With "Use in windows too" from the notice, the sidebar works in the window at once.

## Pages left don't stay in memory (2026-11-02)

Margin's listeners come off as a page is left and go back on if you come back to it with Back or Forward.

- [ ] Memory: in one tab, follow 20 or so links on one site (Wikipedia, a docs site). Activity Monitor → Memory, the tab's process (`Safari Web Content` with its address, or `ps` with the pid from `/usr/bin/log`): it goes up and down with each page, but doesn't keep climbing by about a page's size each time. If it climbs: turn Margin off, do the same, and note both.
- [ ] Back and Forward: follow a link, change something in another tab's sidebar (rename a space, pin a tab, turn Keep open on or off), come back to the first tab and press Back: the page comes back at once and its sidebar shows the change. Switching from it with the sidebar, ⌘T and ⌃⌘↓ work as before.
- [ ] Chrome: the same Back test.

## Keep-ready holds end when they're no longer wanted (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Keep-ready still keeps the six tabs used last running, but no more than six at any time, and a tab that drops out of the six is let go at once instead of after 75 s.

- [ ] Switch through ten or more tabs quickly (the sidebar, Safari's tab bar, ⌃⌘↓ held down), then stop and read for a minute. Activity Monitor → CPU, the `Safari Web Content` processes: their total falls back within a few seconds of stopping, not after a minute or more.
- [ ] Safari's log after ten minutes of normal use: `/usr/bin/log show --last 10m --predicate 'process == "Safari" AND eventMessage CONTAINS "didChangeThrottleState: type="'`. At most about six hidden processes stay at `type=2` (foreground) for long; others go to `type=0` or `type=1`.
- [ ] Going back and forth among the five or six tabs used last, with the sidebar and with Safari's tab bar: no dark flash, as before.
- [ ] A tab you go back to after switching through many others may show dark for a moment (it was let go and suspended). Note how often. The next change targets it.
- [ ] Holding ⌃⌘↓ through a space and stopping: the tab you stop on, and the one you started from, come back with no flash, also after passing more than six tabs. The ones passed through may not.
- [ ] Change space, wait 10–60 s, change back: the tab you left there shows with no flash. Wait more than 75 s and it may flash.
- [ ] Leave Margin's start page and a Safari settings page for a tab, a few times: the tabs you used just before still come back with no flash.
- [ ] Switch log (Start page → Settings → Switch log (development) → Copy): each switch has `heldAtAsk`, `hiddenForMs`, and under `preparation` a `timings` object (`lagMs`, `readMs`, `renderMs`, `catchUpMs`, `layoutMs`). Send it along with what felt slow.

## A tab Safari suspended is kicked awake (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


A switch with the sidebar to a tab you haven't been to for a while brings it to the front and straight back first, out of sight, so Safari wakes it at full speed. If it doesn't wake in time, the tab is shown at once instead of after almost a second.

- [ ] Leave a few tabs alone for 10 minutes or more (more than six tabs in the space, so keep-ready doesn't hold them all), then click them in the sidebar one at a time. No flash of another tab, no black, and no slower than clicking them in Safari's tab bar.
- [ ] The tab you click from never flickers or goes blank for an instant as you click. If it does even once, note it: Margin turns the kick off for the rest of the Safari session when it notices (the background console then says "no more introductions until Safari restarts").
- [ ] Switch log (Start page → Settings → Switch log (development) → Copy): switches to tabs left a while have `kicked` with `outcome: "resumed"` and a small `wakeMs` (under about 60). `kickMs` is how long Safari took to answer the kick: about 110 is normal; near 250 means Safari held its window waiting for that tab's page to draw. `"stuck"`, or `stuck: true` with no `kicked`, means the tab was shown without waiting. Send the log along with how those switches looked.
- [ ] While clicking tabs left alone a while: Safari never freezes for an instant (scrolling the page you're on, or the sidebar, stops responding for a moment as you click). If it does, note it with the switch log (`kickMs` near 250 on those switches): the kick would then cost more than it saves.
- [ ] Right after relaunching Safari, click tabs that haven't loaded yet: the page you're on stays, covered by the empty screen with its spinner, then the tab comes up drawn: never Safari's dark empty view, and no flip to the tab and back before the cover.
- [ ] Safari's log, right after such a switch: `/usr/bin/log show --last 2m --predicate 'process == "Safari" AND (eventMessage CONTAINS "sending ProcessDidResume" OR eventMessage CONTAINS "processDidResume")'`. For a kicked tab, the resume's reason should be a visibility or foreground one, not `WebFrame_GetFrameInfo`, and it should come before the tab's final selection.
- [ ] Sites in tabs you come back to (a chat, a mail tab) behave as before: no messages marked read, no sound starting, for being kicked.
- [ ] Hold ⌃⌘↓ through tabs you haven't used for a while: the tabs passed through aren't flipped to and back (no flicker), as before. The tab you stop on comes up as a click does.
- [ ] Chrome: switching behaves as before.

## A loaded tab is prepared without reading storage (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Switching to a tab that's loaded no longer waits for that tab's page to read Margin's storage: it draws from what it already has. A page busy with its own work is shown after about a quarter second instead of up to almost a second.

- [ ] Go back and forth among five or six tabs you've used in the last minute, with the sidebar (click rows, ⌃⌘↓/↑). Each comes up about as fast as Safari's own tab bar shows it, with no flash.
- [ ] On each tab as it comes up: the sidebar has that tab highlighted, the right space, and the list scrolled where the tab before had it, from the first frame. No row jumping or highlight moving a moment later.
- [ ] Change something in one tab's sidebar (rename a space, pin a tab, turn Keep open on or off, change the sidebar's width), then switch with the sidebar to tabs that were behind: each shows the change from its first frame.
- [ ] Hover the sidebar open, click a row: the next tab comes up with its sidebar open the same way, as before.
- [ ] A busy page (a big web app, a video page while it loads): switching to it isn't slower than before. Its sidebar may catch up a moment after it shows. Note it if that's often.
- [ ] Two windows: switch in one, then in the other. Each window's sidebar shows its own tabs and highlight.
- [ ] Change something in the sidebar and switch at once, within a second (pin a tab, then click another tab's row right away; open a link in a new tab behind, then switch): the tab you land on shows the change from its first frame.
- [ ] Click quickly through several rows, one after another, before each tab has come up, then stop on one. Go back to a tab you passed with Safari's tab bar or ⌃Tab: its sidebar isn't left open, and its rows are current from the first frame.
- [ ] Switch log (Start page → Settings → Switch log (development) → Copy): switches to loaded tabs have `preparation.timings.known: 1` and `readMs: 0` most of the time, and a small `preparation.ms` (under about 60). `known: 0` now and then is expected (right after Margin starts or is updated, a change that failed to save, or a switch right after a change, while it's still being saved: then `revSent: 0`); on most switches it should be 1. `reason: "awake budget"` means the page took over 250 ms. Send the log along with what felt slow.
- [ ] Chrome: switching behaves as before.

## Restores: never shown with no document (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


A tab Safari unloaded (after a relaunch, or one left a long time) is loaded behind the page and shown once it has drawn. It's now never shown before its page has arrived, and it comes up sooner after it has drawn.

- [ ] Relaunch Safari with many tabs, then click tabs that haven't loaded yet in the sidebar. The page you're on stays, covered, with its spinner, then the tab comes up drawn. Never Safari's dark empty view, and no flip to the tab and back.
- [ ] Do the same a while after the relaunch (not in the first five minutes), with tabs Safari unloaded on its own. Each comes up about as soon as it has drawn, sooner than before.
- [ ] A slow site (a server that takes a few seconds to answer): the spinner stays up to about 5 seconds, then the tab comes up as far as it got. Once the site does answer, it gets up to a second more to draw, so it comes up drawn, not white. Press Escape during the wait: you stay on your page at once. Click another row during the wait: that one wins at once.
- [ ] Right after a relaunch, a heavy site (Gmail, YouTube, a big news site) that's slow to get going: it comes up within about 2.5 seconds, not 5. In the switch log its `committed` is a number, not `null`.
- [ ] A site that draws most of its page and then waits on a script (a news site, a long article): it comes up once a good part of its top is drawn, not once it's done parsing, and not with only its header (a menu bar, a logo) over an empty page.
- [ ] Heavy pages restored behind (big images, an app): once a tab is shown, its spinner lifts within a moment (about a tenth of a second) and the page is there under it. A spinner that hangs on a shown tab, or a page that's still drawing after the spinner lifts, is worth a note.
- [ ] An app that builds itself after it loads (Gmail, Slack, Linear, after a relaunch): it doesn't come up as an empty shell.
- [ ] A PDF in a tab Safari unloaded: it comes up within about 5 seconds. Note how it looks.
- [ ] Switch log (Start page → Settings → Switch log (development) → Copy): restores (`restored`) have `committed`, the ms from the click to its page arriving. None should be `null` unless the site was down. `barrier` should mostly have one entry. Send the log with any restore that showed dark.
- [ ] Chrome: switching to tabs Chrome unloaded behaves as before.

## No wasted wakes (2026-11-02)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


Margin wakes fewer tabs it doesn't then show: a pointer passing over sidebar rows wakes none, a pointer resting on a row sends one small script every 1.5 s instead of two every half second, and a switch reuses a wake for longer.

- [ ] Rest the pointer on a row a moment, then click it: it comes up as fast as before, with no flash. Also after resting there 5–10 s.
- [ ] Move the pointer quickly down the sidebar and click a row you only just reached: it comes up with no flash, as before.
- [ ] ⌘-click a link so it opens in a tab behind, rest the pointer on that tab's row about a second, then click it: it comes up with no flash. Same for a tab that was hidden a while when Margin was just updated (its page still has the old copy).
- [ ] Hold ⌃⌘↓ through a space and stop, then press it again a few times, one press at a time: each tab comes up as before, including on a space of busy pages (mail, chat).
- [ ] Move the pointer up and down over a long sidebar for a few seconds without clicking. Activity Monitor → CPU: the `Safari Web Content` processes stay quiet (before, hidden tabs under the pointer woke up).
- [ ] Safari's log after ten minutes of normal use: `/usr/bin/log show --last 10m --predicate 'process == "Safari" AND eventMessage CONTAINS "sending ProcessDidResume"'`. Fewer resumes with the reason `WebFrame_GetFrameInfo` than before, for the same use.
- [ ] Chrome: hovering and switching behave as before.

## A hidden tab's changes are written together (2026-11-02)

Margin saves a hidden tab's new title, icon and load a moment later, together, instead of on every change. A new address is still saved at once. Fewer saves means less work in every open tab.

- [ ] A chat or mail tab behind whose title counts messages, or a page with a timer in its title: its row follows within about 2 seconds. The tab you're on shows its own title changes at once.
- [ ] ⌘-click a few links so they open in tabs behind: each row appears at once, and gets its title and icon within about a second of the page loading.
- [ ] Click a row whose title just changed: the tab comes up as fast as before, and every tab's row then shows its current title.
- [ ] Close a tab behind right after it changed its title (a chat getting a message): it doesn't come back in the sidebar.
- [ ] A tab in another space that goes to a new page while it's behind (a page that redirects after a moment, or a single-page app changing its address): quit Safari (⌘Q) right after and reopen it. The tab is back in its own space, not in the one shown.
- [ ] Switch log (Start page → Settings → Switch log (development) → Copy): `preparation.timings.known: 1` on most switches to loaded tabs, as before, also while a tab behind is ticking its title.
- [ ] Activity Monitor → CPU, with a ticking tab behind and 20 or more tabs open: the `Safari Web Content` processes are quieter than before when you're not doing anything.
- [ ] Chrome: rows follow titles and addresses as above.

## Cheap page fixes (2026-11-02)

Margin repeats less work in the tab in front: it no longer checks for its first-paint frame on every redraw, remembers for a second whether something fixed is outside the page's body, keeps each site's zoom in the background, and clears out what pages throw away.

- [ ] Sidebar hidden, frame on: load, reload and switch pages. The frame is there from the first frame, as before, and never doubled (a second, darker frame or shadow).
- [ ] Turn Keep open on and off, change the sidebar's width, and turn "With the sidebar hidden, keep the frame around pages" off and on, with several tabs open. Then go through those tabs: none shows a second frame, a frame at the old width, or a page box that jumps once Margin draws.
- [ ] After an update (`npm run safari` with pages open): the pages behind show one frame, at the right width.
- [ ] Keep open on, one tab zoomed to 150%: quit Safari, open it again, and go through the tabs within the first few seconds. None shows a second frame, a gray frame over the page, or a page box at the wrong size.
- [ ] A news article with a video that floats into a corner as you scroll past it: the floating player keeps playing, and stops or goes back when you scroll back up, as with Margin off.
- [ ] Sites with sticky or fixed headers that load more as you scroll (a news feed, X, YouTube, a long shop list): images and more items still load as you scroll, with Keep open and with the sidebar hidden. Resize the sidebar or toggle Keep open on such a page, then scroll: still loading.
- [ ] Zoom a site (⌘+), switch to another tab and back, open a new page on the same site: Margin's sidebar keeps its size everywhere, from the page's first frame. ⌘0 back to 100%: the same.
- [ ] Leave an app tab (Gmail, a chat, Figma) in front for an hour or more: its `Safari Web Content` memory in Activity Monitor doesn't keep growing more than with Margin off.
- [ ] Chrome (full screen, the default): the frame, the sidebar and zoom behave as before.

## The page's box, on every page (2026-11-01)

No iframe anymore, Keep open or hidden. Reload pages once after updating. Off-screen tests can't sign in or feel a trackpad, so these are yours. Note the site for anything wrong.

- [ ] Reddit: the header's right side is all there.
- [ ] Teams, signed in, sidebar hidden and Keep open: top bar and edges in place, nothing under the frame. Then Outlook, Gmail, Google Docs: compose and typing work, and the caret lands where you click.
- [ ] First paint: the frame and the page's place from the first frame on loads and reloads. Nothing jumps as the sidebar arrives.
- [ ] Keep open on and off, with the button, Option+S and the palette, on an open page: no reload needed, the place in the page kept, the slide animations as before.
- [ ] Settings → frame off, Keep open off: pages are untouched, Safari's own pinch works. Web Inspector: `html` has no transform.
- [ ] Two-finger scroll and momentum, with no double scroll bar. Space, arrows, Page Up/Down, Home and End scroll when nothing is focused, and don't when typing.
- [ ] Swipe back and pull to refresh, only at the top of the page. Back returns to where you were; reload keeps the place.
- [ ] Right-click and dropdown menus open at the pointer. Dialogs are centred on the page, side drawers open beside the sidebar rather than under it, and the page doesn't scroll behind them.
- [ ] A site with a centred column (a blog, docs, sive.rs): the column keeps its width, before and after dragging the sidebar's edge and resizing the window.
- [ ] A site that navigates without reloading (GitHub, Reddit): after a few clicks, images still load as you scroll, and Back returns to your place in the list.
- [ ] In a clicked inner pane (Gmail's list, Slack's messages): Page Down and arrows move that pane. ⌘↓ and ⌥↓ with nothing clicked scroll the page.
- [ ] Infinite scroll (Reddit, X): it loads as you near the end, not by itself at the top.
- [ ] Find, print (no frame, full width), full-screen video and back, sign-in flows. A web game or player in element full screen fills the screen.
- [ ] Known, small: a footer placed `position: absolute; bottom: 0` against a body that grows lands at the end of the first screen. A body wider than the window wraps to the box rather than scrolling sideways. A fetched sheet's rules arrive a moment after the page on a cold start. Say which sites show any of these.
- [ ] ⌘+ and ⌘−: the sidebar keeps its size, the page reflows beside it.
- [ ] Palette, switch covers, the startup cover after a relaunch, a tab Safari unloaded, a new tab from the palette: as before.
- [ ] Drag the sidebar's edge: the page follows, its layout switches about 150 ms after you stop, and a site's scripts that listen to a media query hear it this time.
- [ ] Chrome: outside full screen pages are untouched; in Margin full screen they have the box; leaving it puts them back.
- [ ] How it feels against the fitted layout: first paint, tab switches, scrolling.

Pinch, on a page with a box (Safari's own since 2026-11-07; Margin's own pinch was removed):

- [ ] Pinch out and in several times at different spots: Safari's own zoom, smooth and under your fingers, on a heavy site too. The sidebar doesn't zoom.
- [ ] While zoomed, and after zooming back: the sidebar stays its size and in place (never squeezed into a corner), and the page's box is where it was.
- [ ] Pinch in at normal size: nothing happens; Safari's all-tabs overview doesn't open (Margin's gestures on).
- [ ] Zoomed in: two fingers pan the page; pull-to-refresh and swipe back/forward don't start.

## Pinch zoom (2026-10-31)

- [ ] A page with Keep open off: pinch out and in. It follows your fingers smoothly, as in Safari, with no percentage, and the page doesn't re-lay out. ⌘+ / ⌘− stay a separate zoom.
- [ ] Pinch in at normal size: nothing happens, and the all-tabs overview never opens, right after zooming back to normal and on quick repeated pinches too.
- [ ] Pinch out several times: how often does one do nothing? A pinch whose very first movement is slightly inward is treated as pinching in, and it can't be recovered mid-pinch.
- [ ] While zoomed in on such a page: hover the left edge and press Option+S. The sidebar is part of the page there, so it's magnified with it and may be out of view. Say if that's a problem.
- [ ] Pinch in over an embedded video at normal size: the overview may open (as before: Margin isn't in that frame).

## The theme renamed to Arcadia (2026-10-31)

- [ ] The first `npm run safari` after the rename, with pages open and Keep open on: the sidebar shows on pages after reopening Safari, at the width you had. Your settings show Arcadia. New pages have their sidebar and frame from the first frame.

## One bare tag in the page (2026-10-31)

- [ ] Web Inspector on any page: the last child of `<html>` is `<margin-app>`, with `<margin-sidebar-host>` inside it, and `<margin-palette-host>` too once the palette has opened. No `style` or `data-` attributes on them (`popover` on the palette's), on Margin's new-tab page too.
- [ ] Everything works as before: the sidebar, the palette (⌘T, Option+K, Escape, a short window), page zoom with ⌘+ keeps the sidebar's size, the fitted layout, full screen.
- [ ] An update while pages are open (`npm run safari` with Safari running), including from a build before this one: one sidebar on each page, none stuck.

## The frame with the sidebar hidden (2026-10-31)

> Superseded (Margin 2, Phase 3, 2026-11-05): the fitted layout, the narrow rail and the per-width first-paint placeholders are gone; the page's box and its first paint come from Margin.app's layout (Phase 3). Kept as history; don't run these checks.


- [ ] Sidebar hidden: every page has the frame on all sides, with rounded corners, from its first frame: no pop-in on loads, reloads or tab switches. Hover the left edge: the sidebar floats over and the page doesn't move.
- [ ] With Keep open on, turn it off with the button, with Option+S and from the palette: the sidebar slides off to the left while the frame's edge travels with it to 8px from the window's edge, smoothly each time, with no jump in the sidebar's shape. The page takes its full size at the start, under the sliding sidebar: say if that jump looks wrong. Turn it off and back on quickly, too.
- [ ] The floating sidebar's corners match the page card's.
- [ ] Hover the left edge, press the sidebar's Keep open button: the floating sidebar goes off to the left, then the docked one comes in from the left with the frame's edge. The page moves as it comes in, or at the end on a page that was fitted. Do it again with the pointer moving away during it.
- [ ] Turn Keep open off in one tab, then go to another: no animation plays on arrival.
- [ ] Sites: a wide table or diagram still scrolls sideways; sticky headers stick; a dialog that locks the page still locks it; a full-height app (Gmail, Figma, a chat) shows no extra scroll. Look at what's under the frame: fixed headers and bars at the window's edge lose up to 8px, and so does the top and the bottom of the page.
- [ ] A site with full-width sections: does it now scroll a few pixels sideways?
- [ ] The scroll bar at the right edge shows and can be dragged. Clicks in the outer 8px reach the page.
- [ ] Print a page: no frame on paper.
- [ ] New-tab page → Settings → "With the sidebar hidden, keep the frame around pages" off: pages are as before, with no frame and no inset (new pages from the first frame).

## Sidebar feedback in Margin.app (2026-12-11)

- [ ] Set the global side to Left and override one theme to Right. Switch between them. Back, Forward and Reload stay together next to the page and the toggle stays on the outside. Try the narrowest windowed width and reveal the hidden sidebar. Check that the toggle remains clickable and clear of the window buttons.
- [ ] With the sidebar on the right, check the heavy left edge of Neubrutalism's page in light and dark, including a space with a background. Button and tab shadows still fall to the right. Pixel's page has its stepped shadow on the left and light edge on the right. Reset the override and check that both return to their original sides.
- [ ] With search suggestions and history off in a test profile, type `jupyter` in the command bar. The Website row opens `https://jupyter.org/`. Type `gith` for GitHub. Type another character quickly or replace the text with multiple words and check that a late result never opens the wrong site. Re-enable suggestions and check that engine replies preserve the Website row.
- [ ] In the command bar, type `github` without a GitHub tab or homepage in history. Check that `github.com` appears as a Website below any matching apps and history. Highlight it, then press Return. Repeat with `wikipedia`, an existing homepage and a deeper page. Check plain Return on the initial row, Tab for site search, and a query with multiple words.
- [ ] Sweep down a context menu and reverse, move off it, then use the arrow keys. Check that only one item lights at a time. Repeat over palette results, favorites, and the toolbar in all five themes. Move the window between displays with different refresh rates if available. Check that idle CPU settles after the pointer stops.
- [ ] With the hosted browser focused, sweep quickly down a long list of tabs, reverse, stop on a row, then leave for the page. Only the current row lights up and the highlight clears on exit. Repeat after focusing a Margin field and returning to the page. Check all five built-ins and an imported theme with an immediate hover fill.
- [ ] With three spaces and the sidebar on either side, flick twice before the first swipe settles. Reverse mid-slide and lift immediately. The visible pane follows the fingers without a blank strip or a jump. After landing, check that the correct row opens and that the next swipe shows any recent rename.

## Sidebar efficiency: scrolling, redraws, wheel (2026-10-31)

> Superseded (Margin 2, Phase 3, 2026-11-05): Margin's UI is no longer drawn in pages, and the anti-blackout switching (wakes, holds, introductions, kicks, restores behind, covers, keep-ready, the warm-up) is gone (Phase 2 steps 5 and 8). Kept as history; don't run these checks.


- [ ] **Looks the same.** With Keep open: the sidebar, the frame around the page, the card's rounded corners and shadow are where they were, at 100%, after ⌘+ and ⌘−, and after resizing the window. Hover mode: the sidebar slides in from the left edge as before. A long tab list still scrolls; a row's menu opens beside it.
- [ ] With System Settings → Appearance → "Show scroll bars: Always" (try it, then set it back): the frame's right edge meets the page's scroll bar as before. The loading pill, the pull-to-refresh badge and the zoom readout are centred over the page card.
- [ ] Badges and covers: reload a page (the pill at the top), pull down at the top of a page (the badge comes down, spins on reload), swipe back and forward (the round badge at the edge), switch tabs from the sidebar (the switch cover): each shows, fades out, and leaves nothing behind.
- [ ] **Smooth-scrolling sites** (a page whose own script scrolls, e.g. one with a smooth-scroll library) with Keep open: scrolling isn't heavier than with Margin off (Activity Monitor: Safari's "Graphics and Media" process stays low while scrolling).
- [ ] **Redraws:** with many tabs, the sidebar updates when a tab's title or icon changes, a tab opens, closes or moves, a pin or folder changes, or a space is renamed (also from another window), and the row under the pointer keeps its hover. A tab whose icon failed to load shows its letter, and the icon once it loads.
- [ ] Rename a folder while another tab loads (its title changes): the field keeps its text and caret.
- [ ] Swipe between spaces on the sidebar: the neighbour shows during the swipe, and the space you land on is right.
- [ ] **Wheel:** on Margin's new-tab page → Settings, turn off "Use Margin's trackpad gestures instead of Safari's": Safari's own swipe back and pinch work again, on pages already open too; turn it on: they're Margin's again, and Margin's pull-to-refresh and swipe work.

## Pages open while Safari reloads Margin (2026-10-31)

- [ ] **An update reloads Margin in Safari**, and so does opening Margin.app (the system registers the app again each time it's opened). With some pages open (one with something typed in a field), run `npm run safari`, then look at those pages: the one in front and the ones behind are loaded again within a second or two (the background's console says `tab … still had Margin from before it was reloaded: loaded again`); the one with something typed keeps it and shows no sidebar until you reload it.
- [ ] Then switch tabs from the sidebar (to a tab Safari unloaded too), open a new tab from the palette, and wait a minute: no spinner that stays, no rows missing, and no ⌘R needed.
- [ ] With Margin's new-tab page open in a tab during the update: switch to it, it's loaded again (its address ends in `?again`), stays open, and its sidebar has every tab.

## Rows press and drag as in Arc (2026-10-29)

- [ ] Press and hold a tab, a pin, a folder, "+ New Tab": the row shrinks a little; let go: it springs back.
- [ ] Drag the tab in front up and down the tab list: the row stays, a copy follows the pointer, a line in the space's color with a ring shows where it goes; let go: the copy glides into its place and the rows around it slide. Safari's own tab bar (if shown) has the same order.
- [ ] Drag pins and folders to new places, a pin into a folder (open and closed), a pin out to the tabs, the tab in front into the pinned area and onto another space's icon: each lands where the line was.
- [ ] Drop it nowhere (outside the list), or press Escape mid-drag: the copy glides back.
- [ ] With a long list, drag toward the top or bottom edge: the list scrolls.
- [ ] Zoomed page (⌘+), the overlay sidebar, Keep open, Margin's new-tab page: the copy stays under the pointer and lands in place.

## The instant link and margin-helper (2026-11-10)

After `npm run safari`:
- [ ] System Settings › General › Login Items lists Margin (its helper) under "Allow in the Background", and Margin.app itself is no longer under "Open at Login".
- [ ] Quit Safari: Margin.app quits about a minute later (Activity Monitor), and `margin-helper` stays (about 9 MB).
- [ ] Open Safari: Margin's UI comes as soon as Safari's windows do, with no 6 s blank; `npm run log:app` (or `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'`) says `wantLink: the link in the extension handler's answer (N ms)` and no `SFErrorDomain`.
- [ ] Safari's Start Page, an empty window, and a window opened from Safari's Dock menu with no other window: linked all the same.
- [ ] Log out and back in with Safari set to reopen its windows: Margin is there with them.


## Sidebar restore, Settings and Mission Control fallback (2026-11-10, superseded below)

The user chose hiding the separate native layers in Mission Control after the stationary preview experiment failed. The earlier faithful-composition check is superseded for this candidate: only Safari should be arranged. Native tests verify transient flags on all layers and repeated Space visits retaining the same views; the compositor result remains a manual check.

- [ ] Visit each full-screen Safari Space once. Swipe up; no detached Margin layer in the small thumbnails or desktop arrangement. Cancel, choose the same Space, choose another browser Space, and reverse the swipe: Margin is already aligned on return, with no new loading screen. Test multiple displays too. Browser page insets intentionally stay prepared; entering Mission Control does not reflow the page.
- [ ] Restore a space after Safari quit/crashed with its pages not reopened. Its previously highlighted page loads, not a New Tab page; only that saved page reopens.
- [ ] Use the tab up/down keys through interleaved live and unloaded rows, including fast repeats and reversals. Follow sidebar order; each selected missing page opens once. After restoring a reordered Safari session, the sidebar's order stays, and selecting a tab repairs its browser position without blocking activation.
- [ ] Open the palette, search Settings, then try `margin://settings` there. Both open a named Settings page with its form and no start-page search/archive. Repeat: reuse the same page in that window. Verify controls save and the form scrolls in Arcadia, Pixel and Neubrutalism. The alias is handled by Margin's fields; it does not register a macOS-wide URL protocol.
- [ ] New-tab keys show the palette. No inactive internal New Tab/start-page row appears in sidebar or palette; new windows and empty spaces still offer the palette. Archive remains reachable separately.

Live desktop capture remains unavailable (previous ScreenCaptureKit -3811 result). No automated compositor observation is claimed.

## Mission Control model geometry candidate (2026-11-10)

The user observed a return gap with the transient fallback. The new candidate validates an independent model rectangle before enabling native preview participation. During a displayed-size discrepancy, a fresh matching model rectangle preserves an already shown layout. Failure retains transient hiding; a genuine resize, closed/reused owner or unknown placement retains conservative handling. The prior stationary experiment and unconditional transient policy are superseded for validated own-Space bindings.

- [ ] Visit each full-screen browser Space once, swipe up and pause: frame/sidebar remain aligned with the browser thumbnail, with no independent tile or full-sized layer. Return by Escape, selecting that Space and selecting another Space; no bare Safari frame before Margin draws.
- [ ] Repeat partial swipes, reversals, rapid Space changes, background browser Spaces, multiple browsers/profiles and displays. Check clicks, palette focus, browser resize/full-screen exit and page full-screen.
- [ ] Launch diagnostics say `geometry ok`. A scaled CG rectangle logs `model stays ...: native geometry retained`; the trace's logical overlay frames remain full size, and return needs no hide/show or placement. A getter failure logs the hidden fallback. These logs establish the code path, not visual composition.

(Superseded 2026-11-16, removed with the overlay.) Automated native playback used real off-screen panels/WebViews, injected model bounds and a fake Space bridge. Twenty scaled reads retain the same frames/windows/WebView time origins; ordinary reads add no model IPC; changed or unavailable geometry is conservative. Run `WINDOW_RUNS=50 VISIBLE_RUNS=80 tools/app-tests/run.sh`. It does not drive Safari or prove compositor alignment. Capture failed with ScreenCaptureKit -3811; computer-control calls timed out, so visual confirmation remains required.

Installed candidate `595c83cc`, user visual result (2026-11-10): full layout is present before Safari finishes returning from Mission Control. Layout still disappears on entry and reappears during exit; the user accepts this for now. Continuous aligned preview visibility is **not** verified. Real product logs show 11 model-retention/return episodes without an order-out/show cycle or getter error; the native trace retains canonical dimensions. Keep the broader display/browser/reversal checklist open.

## Reload with focus in Margin (2026-11-10)

- [ ] In full-screen Safari, click a tab in the sidebar and press ⌘R: the selected page reloads once. Repeat with a palette/search field, a rename field and Settings focused; the underlying selected browser tab reloads while Margin's field text/focus stay in place.
- [ ] With two browser windows/profiles on different pages, reload from each one's focused layout: only its own selected page reloads. Hold ⌘R briefly: it must not build up repeated reload requests. Confirm ordinary page-focused ⌘R still uses the browser's behavior. Repeat in Chrome/Edge.

(Superseded 2026-11-16, removed with the overlay.) `MARGIN_E2E_ONLY=keyboard tools/app-tests/run.sh e2e` exercised AppKit's key-equivalent entry point on the actual off-screen WKWebView with a focused field and the real native link to a fake extension. It verifies the scoped reload, same layout page/time origin, focus/draft retention, and repeat suppression. Modifier/key-up checks are in native unit tests. The fixture never activates a real browser or injects desktop key events.

## Small snap after a Space swipe (2026-11-10)

- [ ] Swipe from full-screen Safari to a different Space and back several times in both directions, including slow/partial swipes. As the slide settles, Margin stays aligned with the page without a final sideways bounce. Repeat after visiting each window, on another display and browser if available.
- [ ] A real browser move/resize, display arrangement change, full-screen exit and page full-screen still update or hide Margin appropriately.

The provided recording measured a two-pixel reversal on a Retina recording at roughly 3.125, 6.317 and 9.692 seconds; native trace frames show a corresponding logical one-point move and reversal. The off-screen `MARGIN_E2E_ONLY=window-ready` regression (removed with the overlay, 2026-11-16) replayed the positional tail without hiding or moving the layout, verifies no model reads once settled, and checks that a genuine one-point model move remains followed. It supplements the real visual check rather than proving compositor behavior.

### Issue #15: gated live profile cover

(Superseded 2026-11-16: the profile handoff, its live cover, the dev hook's switch kinds and `tools/handoff-lab/` were removed with the overlay over Safari; the lab and its results are in git history before that date. Kept as history.)

The implementation is opt-in (`MarginLiveProfileCover`, read at app launch), default off until acceptance. Private capability/setup failure logs a degraded freeze/slide fallback. No PR is authorized for this work.

Automated coverage: native fake-clock tests independently hold page preparation, activation, B front identity, destination layout and selected-space echoes, and A parking/close; recovery, stale callbacks, setup failures, sleep, reconnect and cancellation are checked separately from FreezeRules. An off-screen native integration loads the actual read-only page through its bridge and checks cancellation/session refusal. Theme checks run all three themes in Chromium and WebKit, including hostile text, reduced motion, immutable recovery text, missing/invalid contexts, no network/browser commands and no renderer animation loop. These are not compositor acceptance.

On-screen runbook: `tools/handoff-lab/README.md`, LIVE gate. Approval is recorded for exactly two Test A/Test B switches. Initial attempts stopped during setup or were refused by the dev hook; do not count them as successful switches. The dated report preserves each attempt. The product needs its own installed visual check after the lab, including normal switches, failure recovery, quit, lock/sleep, display changes, dialogs and unlinked profiles. Several displays intentionally use the degraded path. A physical-camera recording remains independent of the lab frame checks.

Measure requested-switch-to-usable-B time and app/WebKit memory against the old freeze using comparable prepared profiles. Include cover setup time and verify no cover panel/Space remains after success/failure and no cover WebView/animation exists at idle. A fast blue lab panel does not establish the product theme page's cost. Helper-only startup must stay small/event-driven; this change does not add work to its resident process.

For an unlinked profile that Margin cannot open automatically, the whole-display live cover must disappear immediately before the manual-open prompt; it must not remain for the emergency watchdog. A manually opened profile then follows the logged visible fallback for that run. Prepared-but-unshown cover pages must also be disposed immediately on sleep, Safari quit and app quit. The live summary's `request to reveal` includes preparation; per-step times share the live transition origin and must be numeric rather than `-`.

The two originally approved Test A/Test B switches are complete. The blue-panel return gate on 26B131 passes: 159 captured frames, 148 changes and zero uncovered points across the 90% grid, with A handled/B ready and cleanup verified. The first transition succeeded at the app but lost its frame measurements to a lab log-filter bug; do not count it as a visual pass. `--return-to-a` ran only the remaining approved return. Actual themed-cover comparison and physical-camera verification are still pending; feature remains off.

The four additionally approved comparison requests are also complete: both freeze baseline requests passed; the first actual themed-cover request passed state/timing checks, but its return exhausted readiness and covered recovery. No visual acceptance is claimed. The run stopped and the feature preference was restored to absent; the new app launch confirms live cover off. The dated report includes timing and sampled memory/CPU, with unequal cache/process baselines and the failed return clearly separated. The next approved diagnostic run must retain exact stacking metadata and cached R1–R5 progress; normal-state recovery after the return failure is still unresolved. These approvals authorize no further switch.

The subsequent two-switch diagnostic approval has used one request. It stops at the first failure and restores the flag. Exact metadata establishes R4's false rejection of a toolbar ending exactly at the page's top: no page overlap, yet order was required below it. The real off-screen Shell replay fails on old code and passes with the fix; a toolbar overlapping by one point remains strict, as do foreign obstruction and unknown exact order. Unit coverage includes fractional overlap and off-screen/transparent toolbar cases. The identity/Space matcher is unchanged; only a drawing toolbar becomes an ordering anchor.

- [ ] In installed full-screen Safari, reveal and hide the native toolbar: its visible controls stay above Margin, without repeated layout restacking once hidden. Repeat the profile transition with the pointer away from and near the toolbar before enabling live-cover mode by default.

The remaining approved Test B → Test A request passes with the correction installed: cover ready 218.5 ms, request-to-reveal 2,007 ms, 2,519 ms through fresh final-state checks, no freeze/recovery, outgoing window parked and focus OK. All latest two diagnostic requests are consumed. The original absent flag is restored and fresh launch verifies live cover off. Final checks: 1,031 unit, 150 browser, 2,223 native logic, 541 integration and 14 lab parser/plan checks pass. This verifies the new-window readiness correction; physical-display and broader performance/edge acceptance remain open. No PR is created.

### Comprehensive validation preparation

The current prepared candidate passes 1,031 unit, 150 browser, 2,243 native logic
and the latest 545 native integration checks, 35 pure plan/parser checks and 18
synthetic sampler/report checks. The actual owned off-screen component probe
passes three rounds. The earlier unexplained lifetime-read failure and the
unchanged assertion's diagnostic/rerun evidence are recorded in DECISIONS.md.

The [validation protocol](tools/handoff-lab/VALIDATION.md) defines a separately
approved maximum 50-request Test A/Test B experiment with balanced same-process
controls, 30 measured normal live transitions, pre/post-idle, covered recovery
and close fallback. It stops at the first unexpected failure and checks actual
resource cleanup after every request. No requests in this new batch have run.
The signed candidate is built only; the installed live feature remains off.

Native fake session/display events, the owned alpha/cleanup probe and read-only
metadata do not establish physical lock delivery, sleep/display changes, a
physical-camera result or the complete real 20-second watchdog path.

### Approved validation result — first warmup failed

The approved 50-request batch stopped after request 1, a freeze-control warmup.
The target native Safari window was full screen, but the matcher assigned it
to the profile's older normal extension window before the new report arrived.
The summary reported a full-screen timeout/recovery, with a 1,707 ms watchdog
and 1,788 ms request-to-reveal. No live, matched, idle, deliberate-fault or close
request ran. The sampler was stopped before restoring the original absent flag
and restarting Margin; live cover remains off. See the latest VALIDATE entry
in [the dated lab report](tools/handoff-lab/results/26B131-2026-11-10.md).

The off-screen trace replay fails four new checks on the old matcher. Its
correction requires geometry agreement for the exact-profile shortcut and
prevents weaker binding rules from overriding this read's contrary profile
identity. Both the Swift matcher and shared Rust implementation cover the
lagged report, immediate new-window binding and delayed old-window identity.
Local verification and a signed corrected candidate precede another real run;
the failed warmup establishes no performance or reliability acceptance.

- [ ] Repeat the guarded real validation after the matching correction;
  verify the new target binds to its own extension ID, cleanup stays balanced,
  and complete matched timing/resource, recovery and close-mode checks.

The corrected candidate's initial source guard was **not run**, with zero
additional switch requests. A cached unprefixed title had provisionally named
the real Test A window as the default profile. The exact binder input now
excludes that inference; named-title evidence can upgrade it without adding
metadata calls. Additional checks cover this confidence boundary. The three
remaining warmups and all 42 normal/four fault-or-close requests remain unused.

### Completed live-only observation

The confidence fix passes 2,251 native logic and 545 integration checks. The
real matched attempt then passes its two live warmups but stops at a late
freeze-control watchdog. That matched experiment stays failed. A separate
36-request live-only observation stays inside the original 50-request approval:
40 total requests consumed, ten unused. See the [detailed results](tools/handoff-lab/results/26B131-2026-11-10-live-validation.md).

- [x] 30/30 normal live transitions with exact destination/source state.
- [x] Covered fullscreen-failure recovery, both close cases and park-failure close fallback.
- [x] Cleanup after every live-only request; final 36/36 disposed, zero resources/failures; no contradictory AX drops.
- [x] Pre/post-idle resource capture before faults, complete attribution in 800 samples; helper identity and CPU separately tracked.
- [x] Clock-origin mismatch diagnosed; raw data retained, explicit wall alignment used; future raw Mach clock independently checked against native uptime. All 22 resource tests and 52 lab parser/plan checks pass.
- [ ] Matched performance acceptance: earlier controls failed. The November 11 prospective capture now provides descriptive same-process comparison, but live is slower/costlier and the full batch fails its final protected close-fallback case; no default-on acceptance.
- [ ] Review transient/retained memory cost: median per-switch peak 601 MiB, maximum 623 MiB; idle footprint 362→376 MiB. Similar idle CPU is not a whole-system energy or long-term leak check.
- [ ] Physical animation/pixel coverage, actual lock/sleep/display delivery and multiple displays/OS builds. User was not watching the latest batch closely; continuity remains unverified.

November 11 follow-up: the real production 20-second Native watchdog passes
while its own main thread is blocked, independently observed hidden at 20.030 s;
cancel/reuse also passes across the cancelled deadline, all resources balanced.
Fresh MATCHED capture completes four warmups, 42 normal measurements, covered
fullscreen recovery and two actual-close checks. Final park fault keeps a source
with two unknown tabs and correctly fails the close-fallback check. All 54
approved requests (four aborted instrumentation warmups plus fresh 50) are
consumed. Original flag restored off. Detailed timings/resource caveats and
raw evidence paths: `tools/handoff-lab/results/26B131-2026-11-11-native-acceptance.md`.

- [x] Separately approved FALLBACK request after guarded real draft readiness: one real tab, two empty drafts/unknown observations, independent fresh production check, actual source close, target readiness and balanced cleanup. Earlier failed MATCHED batch remains failed.
- [x] User confirms continuous cover and aligned sidebar in the follow-up's one normal live and one live fault transition; no external panel/capture. This does not certify two normal directions or broader physical behavior.

Follow-up report: `tools/handoff-lab/results/26B131-2026-11-11-observed-followup.md`.
All three actual approved switches are consumed, including an instrumentation
mistake that used freeze; one earlier same-target notification was refused with
no browser transition. The final two live checks pass state/cleanup and scoped
human observation. Original absent/off flag restored. No further on-screen run
is authorized.

Real OS follow-up: corrected lock and actual lid sleep/wake now pass their
scoped event/source/cleanup checks; the first failed lock remains failed.
Monitor connection/MULTI are still unrun. The lab clock fix uses native uptime
and actual cover removal, with 48 evidence fixtures; see
`tools/handoff-lab/results/26B131-2026-11-11-system-validation.md` for exact
allowance consumption, setup refusal and expired monitor cue. Default off.

- [x] Corrected real lock/unlock: unchanged Safari and exact original source, bounded early secure-login protection, balanced cover cleanup.
- [x] Real lid sleep/wake: actual will-sleep/wake, exact source restoration, zero pending calls/aftercare and balanced cover cleanup.
- [ ] Actual monitor connection during a cover and exact recovery with two displays.
- [ ] Actual two-display public-slide/keep degraded path with no live allocation.

Prepared remaining real-system protocol: `tools/handoff-lab/SYSTEM-VALIDATION.md`.
EVLOCK/EVSLEEP/EVDISPLAY require actual OS callbacks during independently shown
cover and exact source recovery/cleanup; MULTI checks the declared two-display
public-slide/keep degraded path with no allocation. Native lab compile, 24
event-evidence fixtures and all explicit/default dry runs pass; no OS phase has
run. Each requires the new bounded batch approval and a per-phase timing cue.

The original absent live-cover flag is restored and the installed matching
corrections remain active. The experimental cover stays off by default. No PR.

### 2026-11-11: default live cover and Low Power Mode

The user accepts the measured live-cover cost for normal use. An absent
`MarginLiveProfileCover` preference now enables the feature; explicit NO keeps
the freeze baseline/opt-out. Native regressions cover all three preference
states, Low Power Mode selecting freeze without preparing a live page, returning
to live on the next request without restart/demotion, and finishing an existing
live cover safely if power mode changes mid-switch. The public power-state
property is read once per request, with no timer or observer.

Manual follow-up: with one display, compare a normal profile switch, a switch
requested with macOS Low Power Mode on, and one after turning it off. Existing
multi-display/capability/session fallbacks still apply. The physical setting
was not toggled by automated tests for this change. Earlier measured costs and
failed full-batch cases remain recorded in the handoff lab reports; the default
change is a user decision, not a new full-batch or energy/performance pass.

Fresh policy-change validation: 1,031 JS unit, 150 headless browser, 2,355 native
unit and 555 native integration checks pass; handoff lab compile and signed
Release build pass. Installed via the standard same-team updater and verified
with deep/strict codesign checks. No browser was running at the final check,
so this update does not claim a new real switch or physical power-toggle run.

## Margin as the app, joined (2026-11-15)

`defaults write com.unibox.margin MarginHosted -bool YES` (off again: `-bool NO`). Smallest first; stop at the first thing that's wrong. After each: Mission Control lists one Space (Margin's), nothing new on the Dock, `defaults read` of the hosted app unchanged.

1. **An app (TestPane, the kit's).** Open Margin: its window, the library's spaces (or Personal in the space editor the first time). ⌘T, type TestPane, Enter: Margin's window goes full screen, narrows to the sidebar, TestPane fills the rest (no title strip, no Dock icon). The sidebar's TestPane row is lit. The sidebar's resize handle is gone while hosting (its width doesn't change while Margin's window is a tile). Close its row (×): TestPane quits, Margin's window its whole width again.
2. **Safari Technology Preview** (`defaults write com.unibox.margin MarginHostedSafari com.apple.SafariTechnologyPreview`, STP not running, Margin's extension on in it). ⌘T, type an address: STP starts with no Dock icon, its copy links (up to 20 s), a window of its own comes in beside the sidebar, the page loads in it, no toolbar band. A second address: a tab switch (no Space animation). The TestPane row: TestPane back, STP parked; the STP row: STP back. Quit Margin: STP quits.
3. **The fixes of 2026-11-15 (after Tirth's first try).** (a) Open Margin with nothing hosted: its page area is the theme's launcher, opaque, the window's edges opaque and its corners rounded, in Arcadia, Neubrutalism and Pixel. (b) Host an app, then a web item, switch back and forth five times: the log's `reserving` is the same every time (never growing), `tile` is about 0 ms after the first (`narrowed … in N ms` only the first time, under 600), each switch's total about 2 s less than before, no `no full-screen layout from its page`, no `switch chain … back on a tab it had passed`. (c) With an app shown, ⌃⌘F (or the green button): the app is gone at once (`parked, nothing shown`), no Space of its own in Mission Control, no Dock icon; click its row: Margin full screen again, the app back beside it. (d) Click the hosted app, then ⌘T or File › New Tab: the palette's field has the keys. (e) Quit with a Safari window shown, and again with it parked: the log says `closed by its copy (Margin quits)`, no `wasn't closed`; Safari has no window of Margin's left.
4. **Real Safari** (only with Tirth's OK while he's away, as before): the same with Safari not running, then with Safari open the normal way (a new window of Margin's own in it, his windows untouched, Safari not restarted, its Dock icon stays).

## Window mode and apps already open (2026-11-15)

`MarginHosted` on. Before: `defaults read com.apple.FaceTime | grep "NSWindow Frame"` and the same for `com.apple.calculator` and `com.apple.mobilephone`, kept to compare. Stop at the first thing that's wrong. After each: those lines unchanged, Mission Control one Space (Margin's), no new Dock icon.

1. **FaceTime, not running.** ⌘T, FaceTime: no Dock icon, the log says `shown in window mode` (not `full screen failed` after 6 s unless its AXFullScreen read settable); its window fills Margin's page area (its own title bar on top), Margin's window its whole width (no narrowing), the sidebar beside it. Click the sidebar: FaceTime stays in front of Margin's page area. Click Margin's page area outside FaceTime (if any shows): FaceTime has the keys. Toggle the sidebar: FaceTime follows the page area. Close its row: FaceTime quits; its `NSWindow Frame` line is the one from before.
2. **Calculator, not running.** Centred in the page area at its own size, no launcher around it, its keys its own (type digits). Switch to a full-screen app's item (TestPane) and back twice: Calculator comes back centred, TestPane beside the sidebar's tile each time, Margin's window narrows only for TestPane. Quit Margin: Calculator quits, its saved frame unchanged.
3. **Phone, already running** (only with Tirth's OK: it's his running app). Its window on his Desktop; note where it is. Its row: Phone in the page area (window mode), its Dock icon still there. Close its row: Phone's window back on his Desktop exactly where it was, Phone still running. Again, then quit Margin: the same. Its saved frame unchanged.
4. **An app the person has in full screen** (any, in its own Space): picking it says why it isn't hosted; its window and Space untouched.
5. **Tile → window, quit with an iPad app parked** (after the 20:37 fixes). TestPane's row, then Calculator's: shown in well under a second, the log's `Margin's window` step small and either `its page measured there after N asks` or `worked out from its docked layout` (then the sizes it read). FaceTime's row, then Calculator's (FaceTime parked), then quit Margin: the log says `its window closed before its quit` for FaceTime and its quit takes well under a second, no `now a normal app with a Dock icon`, no Dock icon seen, FaceTime's `NSWindow Frame` unchanged. FaceTime's own log (`/usr/bin/log show --last 2m --predicate 'process == "FaceTime" && category == "Lifecycle"'`) has no `Watchdog: App took too long`.


## Hosted apps as members (2026-11-15)

`MarginHosted` on. Only the kit's own test apps: TestPane (`/tmp/margin-toolbar-test/kit/TestPane.app`) and its second copy, bundle id `test.margin.pane2` (`/tmp/margin-toolbar-test/kit/TestPane2.app`), both registered (`lsregister -f`) and not running. Stop at the first thing that's wrong. After each step: Mission Control (`SLSCopyManagedDisplaySpaces`, or the kit's `mc()`) lists Margin's Space only, no new Dock icon, and the log has no `Mission Control still lists`.

1. **Always full screen.** Open Margin: no windowed frame is seen, it comes up in full screen (`into full screen before it's seen`, then `shown, in full screen`). View has no Enter/Exit Full Screen; ⌃⌘F does nothing (`leaving full screen refused`). ⌘N: the new window comes up in full screen the same way.
2. **First open.** ⌘T, TestPane: its row lit at once and the theme's loading bar on the page card's top edge (no spinner), then TestPane fills exactly the page area with the theme's frame (borders, spacing) around it, Margin's sidebar its whole width. The log's `shown in N ms (...)` has every step; `full screen` small, one freeze.
3. **Instant switch.** ⌘T, TestPane 2 (its first open, same as 2). Then click the two rows back and forth ten times: each `switched in N ms` well under 100, no spinner, no frozen screen, no Space animation; the one clicked has the keys (type in it).
4. **The theme's frame.** Switch themes (Arcadia, Neubrutalism, Pixel) with TestPane shown: the loading bar shows, TestPane is placed again at the new page area (`placed again`); click TestPane 2: placed again then (lazily), then switches instant again.
5. **macOS takes Margin out of full screen.** Green button (if offered) or Mission Control's drag out: Margin goes straight back into full screen and TestPane comes back (`back in full screen: … hosted again`); Mission Control Margin's Space only.
6. **Quit.** With TestPane shown and TestPane 2 parked: both leave full screen and quit (`defaults read test.margin.pane` / `test.margin.pane2` `NSWindow Frame` not the page area's), nothing left in Mission Control. Then kill Margin (`kill -9`) with both hosted and open it again: the log's `a marker from a Margin that didn't quit cleanly`, both apps out of full screen and quit, nothing left.
7. **Resizing a member (one try, to settle the open question).** With TestPane shown, the kit's AXSize on its window (a size 100 pt narrower): note whether its bounds change and whether it stays full screen; then quit as in 6.

## Hosting: Dictionary, the loading bar, Margin's keys, the corners (2026-11-15)

`MarginHosted` on. TestPane and TestPane2 only, except step 1 (Dictionary, run by the main session while Tirth is away: `defaults read com.apple.Dictionary` before and after, its `NSWindow Frame` lines unchanged). Stop at the first thing that's wrong; after each step Mission Control lists Margin's Space only and no new Dock icon.

1. **Dictionary, not running.** ⌘T, Dictionary: its window never seen on its own over Margin (Margin's page with the loading bar until it's in place); the log has `its app was hidden: unhidden` and `Accessibility found its window in Margin's Space` (or `… after AXEnhancedUserInterface was on`), then `shown`. Its row closed: Dictionary quits. If it isn't hosted, the log says why and its window never shows over Margin while it quits (`its window out of sight before its quit`).
2. **The loading bar.** ⌘T, TestPane (first open): the theme's bar on the page card's top edge while it opens, gone once it's shown; TestPane's row lit at once. ⌘T, type a slow address (a web item): the bar while Safari's tab loads, gone when it's loaded. Switch back and forth between TestPane and TestPane2: no bar (instant).
3. **Margin's keys.** With TestPane in front (type in it first): ⌥⌘↓ and ⌥⌘↑ go to the next and previous item of the space (TestPane2, a web item…), each shown as a sidebar click would; held, they repeat. ⌘T opens Margin's palette, Escape closes it. With Margin itself in front, the same. Switch to Finder (⌘-Tab): ⌥⌘↓ and ⌘T are Finder's again (no Margin log line `Margin's keys held`). TestPane never also gets the press (type ⌘T in a TestPane field: no new TestPane window or tab).
4. **The page card's corners.** TestPane shown, Arcadia: the card's four corners rounded over TestPane's window (zoom in with the screenshot tool), the frame's grey around them, nothing else of TestPane's covered; click right at a corner: TestPane gets the click. Neubrutalism: its ink border and the bottom right's ink shadow round the corners; Pixel: square corners, nothing drawn. Open TestPane's own menu and a sheet: both above the corners. Switch Spaces (another Desktop): no corner squares there or over any other app; back: they're there. Close TestPane's row (nothing hosted): no corner squares left.

## Hosting: the window chosen, the corners again (2026-11-16)

`MarginHosted` on, dark mode. Stop at the first thing that's wrong.

1. **Dictionary, not running** (as step 1 above): hosted full screen at the page area. The log says `its window N chosen as …` (Accessibility's main window, or the one in a Space) and, if it was started hidden, maybe `chosen again before it's moved`; never a 3 s wait then `didn't list its window`.
2. **The corners, Arcadia, TestPane shown.** Zoomed screenshot of each of the four corners: rounded at the card's own radius (compare with the launcher's corners with nothing hosted), the frame's grey outside, no dark arc or line anywhere along the page area's edges; TestPane's window flush with the page area (the log's `place` line and the window's bounds the same rect). Switch to another Desktop and back, then ⌘-Tab away and back: the corners still there. Neubrutalism: the ink border and bottom-right shadow round the corners; Pixel: square, nothing drawn. Calculator (window mode): the page area around it the window's own colour, not the frame's grey.

## Hosted: the quit prompt and the sidebar's edge (2026-11-17)

On the real screen, with the kit's TestPane (a full-screen member), Calculator (window mode) and one web item open in Margin. None of this could be seen off screen: what the eye sees, and the window server's timing. Stop at the first thing that's wrong; after each step Mission Control lists Margin's Space only and Margin is still full screen.

**The quit prompt.** Before: `defaults read com.unibox.margin MarginAskBeforeQuit` (not set, or 1).

1. **⌘Q with a hosted app in front** (click in TestPane first, then in a Safari page): Margin's prompt in the middle of Margin's window, above the app (and above the page card's corners), the app still the active one (its menu bar title unchanged). It reads "Are you sure you want to quit Margin?" and a line with numbers only (`Margin will close N open tabs and quit N apps it opened…`), no title, address or app's name. The log: `⌘Q with Margin or an app it hosts in front: Margin's quit prompt (…)`.
2. **Cancel.** Escape: the prompt goes, nothing closed, typing goes to the app again at once. Again, then click in the app, in Margin's sidebar, and on another display or Desktop: gone each time, never left up. Again, then ⌘-Tab to Finder: gone.
3. **Light and dark.** System Settings › Appearance, each way: a light card with dark text, a dark card with light text; the red Quit button in both. Switch while it's up: it follows.
4. **⌘Q with Margin itself in front** (click the sidebar first): the same prompt. Margin's menu › Quit Margin (clicked) and the Dock's Quit: no prompt, Margin quits (as before).
5. **Quit.** ⌘Q, then Return (and once more with ⌘Q twice): Margin quits as before (`Margin's quit … gave every host back`), TestPane and Calculator quit, their saved frames unchanged (`defaults read test.margin.pane | grep "NSWindow Frame"`), nothing left in Mission Control or the Dock.
6. **An app Margin doesn't host** (Finder, TextEdit opened from the Dock): ⌘Q quits that app as ever, no prompt. The person's own Safari window on a Desktop (Safari opened the normal way, with a hosted window of Margin's in it too): ⌘Q there is Safari's.
7. **Always quit.** ⌘Q, click Always quit: Margin quits; `defaults read com.unibox.margin MarginAskBeforeQuit` is 0. Open Margin, host a web item, ⌘Q in it: no prompt, and Margin quits as a whole (everything given back; never Safari alone: DECISIONS.md "The quit key after Always quit"). With Margin's sidebar clicked first: Margin's own Quit, the same. Back on: `defaults delete com.unibox.margin MarginAskBeforeQuit`, then ⌘Q asks again within a second (no relaunch).

**The sidebar's edge.** In Arcadia, then Neubrutalism and Pixel. The handle is the last few points of the sidebar's right edge (the part over the page area is the hosted app's).

1. **A full-screen member shown (TestPane), wider.** Drag the edge right, slowly: the sidebar follows the pointer, TestPane stays in sight and is covered by the sidebar as it grows (clipped by the page card, its corners round), never drawn over the sidebar. No flash as the drag begins (the moment Margin's window comes in front). Let go: the page area in the frame's colour with the theme's loading bar, then TestPane at the new page area in about 1–1.5 s, once (`the sidebar's edge dragged…`, one `placed again`, one `page area changed`), the corners at the new page area.
2. **Narrower.** Drag left: the gap between the sidebar and TestPane is the frame's colour (never black, never the Desktop); let go: one placing, as above.
3. **Safari's window shown.** The same two drags over a web page. Let go: Safari's window leaves and comes back once at the new size, its page not reloaded.
4. **Window mode (Calculator, FaceTime).** The same: in sight while dragged, moved (FaceTime: resized) once when let go, with no blank page area in between; its saved frame unchanged after Margin quits.
5. **A parked one.** After a drag with TestPane shown, click the web item's row: it's placed for the new page area as it comes in (the loading bar, once, about as long as step 1), never seen at its old size; back to TestPane: an instant switch.
6. **Double-click on the handle:** the theme's default width, one placing. A press on the handle with no move: nothing happens.
7. **Still full screen.** Through all of it Margin never leaves full screen (no `out of full screen by macOS`), its window its whole width, `host: place … reserving` the new page area's edges alone each time (never growing), nothing reserved on Margin's own Space.
8. **Kept.** Quit Margin and open it again: the sidebar as wide as it was left (`defaults read com.unibox.margin MarginWindowThemeSettings`).
9. **Fast and odd drags.** A fast flick; a drag past the theme's minimum and maximum; ⌘-Tab away mid-drag; a drag while an app is still opening (its loading bar): the sidebar never sticks, Margin's window always ends right below the hosted one (the app takes clicks again), one placing at most per drag.

## Edit Theme Color's ticks (M2.9 step 6, 2026-11-25)

Margin.app, Arcadia's panel, then Material's picker; the built-in trackpad, then the Magic Trackpad; a mouse when one
is at hand. The logic was tested off screen; nothing here was felt or heard. Note each step's answer, as these settle
the spike's open question (which evidence tap-to-click gives).

1. **A physical click.** Settings › Appearance › Edit Theme Color's ticks: Automatic. Open the panel and press each
   appearance button with a real click: a haptic tick each time, no sound.
2. **Tap-to-click.** The same with a tap (System Settings › Trackpad › Tap to click on): a haptic, or a click sound?
   (Either is acceptable; note which.)
3. **Dragging.** Drag the slider across its tenths, and the dial's ring round its steps: a tick at each, never a
   buzz-pile, nothing doubled. A fast drag: fewer ticks, not late ones.
4. **The dial's texture.** Click the dial: a different, firmer haptic (the level's change). Scroll on the dial with two
   fingers: ticks as its amount steps.
5. **A mouse** (when one is at hand), or the Magic Mouse: the same gestures give a soft click (or, on a Magic Mouse,
   possibly silence: note it). Haptics only: nothing heard with the mouse.
6. **Settings.** Sound: clicks on the trackpad too. Off: nothing. With System Settings › Sound › "Play user interface
   sound effects" off: no clicks in Automatic or Sound, the haptics still in Automatic.
7. **Material.** Its segmented buttons, chips and sliders tick the same.
8. **macOS's haptics off.** System Settings › Trackpad › Point & Click › "Force Click and haptic feedback" off, then
   within 10 s press in the panel on the trackpad: a click sound in Automatic, not silence; nothing in Haptics only.
   Turn it on again: haptics again in Automatic (within 10 s).

## A space's picture (M2.9 step 7, 2026-11-25)

Margin.app, Arcadia first, then Material, Neubrutalism and Pixel (their own pickers); a hosted app shown, and the
launcher. Off screen: the store, the scheme and the page's requests (`tools/app-tests/run.sh unit|e2e`), the panel and
the drawing in WebKit and Chromium (`tests/theme/picker-picture.test.ts`, `background-picture.test.ts`); none of this
was seen on the real screen. Stop at the first thing that's wrong and note which step.

1. **Choose one.** Edit Theme Color… › Add Picture…: the file picker comes over Margin's full-screen window (not on
   another Space), titled Choose a Picture; only pictures can be picked. Pick a large photo from Photos or an iPhone
   HEIC: within a second or two the space's background is the photo, filling the window; the panel shows its
   thumbnail, Fill chosen. The log says `backgrounds: a picture kept (chosen)`, no name or path.
2. **The keys after.** With the file picker closed, the panel still open: Escape puts back what the space had (and
   closes it); open it again, ⌘Z steps back. If a hosted app was shown, it has the keys again once the panel closes.
3. **Text reads.** Sidebar text over a dark photo and a light one, in light and dark appearance: always readable (the
   photo washed only as much as it needs); a busy photo still recognisable. The window resized (leave full screen if
   needed): still right.
4. **Fit, Tile, Fill.** Each drawn so (Fit: the whole photo, the underlay round it; Tile: at its own size from the
   top left). Cancel the file picker: nothing changes. A GIF or a PDF: not pickable, or refused with words under the
   row.
5. **Drop.** Drag a photo from Finder onto the open panel: dashed outline while it's over, then the photo. A text file
   dropped: "That isn't a picture.", nothing else changes; Margin's window never opens the file itself.
6. **Remove, and after.** Remove Picture: the colours as they were (or the theme's own ground, with none). Quit and
   open Margin: a picture still used is kept; one no space uses is gone from
   `~/Library/Application Support/Margin/data/app/backgrounds/` (the log: `… picture file(s) no space names removed`).
7. **Themes.** In Material, Neubrutalism and Pixel: their own Add Picture…, the fit and Remove Picture, the refusal's
   words in their own look; in Safari's sidebar (the extension): no picture controls at all, a space with a picture
   drawn with its colours only.

## A theme's own Edit Theme Color (M2.9 step 5b, 2026-11-24)

Margin.app (or Safari's sidebar), Material, then Neubrutalism, then Pixel; light and dark where the theme has both. Off screen they were drawn by the real runtime in WebKit (`tools/glass-shots/run.sh <dir> material`, the `picker` pictures); none of this was seen on the real screen.

1. **Its own.** Right-click a space's chip › Edit Theme Color…: the theme's picker (Material's dialog, Neubrutalism's card, Pixel's dialog), not Margin's glass panel; where the menu was, inside the window; no `overlay system appearance … on` in the log.
2. **Everything works.** Drag in the field (Pixel: the knobs jump from cell to cell); −/+; the rule; a preset; the pages; the intensity (Material and Neubrutalism: the bar, dragged; Pixel: a block); a texture (Material: a chip; Neubrutalism: a tile; Pixel: the arrows); an amount (Material: its slider; the others: a block); the background changes as you go, each change saved once.
3. **Keys.** Tab moves through the picker and stays in it; Escape puts back what the space had; ⌘Z a step back; arrows on the field's key and on a slider.
4. **Closing.** Done; a click outside; switching spaces.
5. **Looks.** Material in its space's colours, light and dark; Neubrutalism light in both modes; Pixel dark in both. Labels readable everywhere, nothing clipped at the window's edge, the picker scrolls if the window is short.

## Edit Theme Color's glass (M2.9 step 5, 2026-11-24)

Margin.app on macOS 26 or later, Arcadia. Off screen it was measured (`DECISIONS.md` "M2.9 step 5 spike") and photographed (`tools/glass-shots/run.sh <dir> arcadia`, the `picker` pictures); none of this was seen on the real screen. Stop at the first thing that's wrong and note which step.

1. **The glass.** Right-click the space's chip › Edit Theme Color…. The log says `overlay system appearance (system materials: a theme's, or Edit Theme Color's glass): on`. The panel is real glass: the sidebar and the space's colours blur through it, with a bright rim, and no shadow ring round it. Done: the log says `… off`, and nothing else in the window changed while it was open or as it closed.
2. **Light and dark.** Give the space a dark appearance (☾) while the Mac is light, and the other way round: the glass follows the space (smoky with ☾, milky with ☀), every label readable on it.
3. **Over the page.** With a Safari tab hosted beside it, open the picker so that it lies over the page area: what shows through is what's under it in Margin's window.
4. **Settings.** Open Margin's Settings tab, then the picker from the space's menu: the panel is solid (no `on` in the log). Open the picker first and then Settings (⌘,): the picker closes, the log says `off`. With Neubrutalism in Dark Mode and Settings shown, the number fields keep their ⌃⌄ steppers throughout.
5. **Accessibility.** Increase Contrast on: the panel is solid. Reduce Transparency on: the glass turns solid by macOS's own doing; text readable.
6. **Liquid Glass.** The picker there is glass too (its switch is on throughout: no `on`/`off` lines as it opens and closes).
7. **Off.** `defaults write com.unibox.margin MarginSystemAppearance -bool NO`, restart: the picker is solid. `defaults delete` it again.

## Liquid Glass (2026-11-17)

Margin.app on macOS 26 or later, Settings › Theme › Liquid Glass. Nothing of this was seen on the real screen; off screen it's `tools/glass-shots/run.sh` (pictures and each glass layer's box). Stop at the first thing that's wrong and note which step.

1. **The switch.** Choose Liquid Glass. The log says `overlay system appearance (system materials: a theme's, or Edit Theme Color's glass): on` once. The sidebar is real glass: it bends and blurs the ground's colors at its edges, with a bright rim. Choose Arcadia: the log says `… off`, Arcadia looks exactly as before. Back to Liquid Glass: glass again, at once, with no flash of the plain look.
2. **Other themes untouched.** With Neubrutalism in Dark Mode, open Settings: the number fields' steppers and the page's scroll bars are light, as before this change (they'd be dark if the switch leaked).
3. **The shapes.** The panel is 8 pt in from the window's left, top and bottom edges and stops 8 pt short of the page card; its glass is exactly that box (no glass under the gap or past the window's edge). The address pill, the back/forward/reload capsule and the space switcher are quieter glass inside it; the tab in front is a lit capsule; no other row has glass.
4. **Light and dark, each space.** Switch spaces: the ground's colors change, the glass picks them up. Labels readable over every space color in both modes (dark text on the milky light glass, white on the smoky dark one), secondary text too.
5. **The command bar** (⌘T): a large glass panel in the middle, what's under it blurred through it; the typed text and each row readable; the selected row a faint fill; Escape closes it. Then with a Safari tab hosted: what the panel shows over the page area (the hosted window is under Margin's then).
6. **A menu** (right-click a tab), **the space editor** (right-click a space chip › Edit Space…), **a notice** (click a tab closed elsewhere): each a glass panel of its own, over the sidebar's glass without looking doubled. Menu items highlight in the accent.
7. **Moving.** Scroll the tab list so the lit tab passes under the list's top and bottom: its glass is cut cleanly, never drawn over the header or the space switcher. Drag a tab: its copy under the pointer is plain, the drop line in the accent. Swipe between spaces: the lit tab slides with the list. Resize the sidebar by the gap beside the panel: the glass follows without lag.
8. **Smoothness and cost.** Scroll a long list and move the pointer over rows for a minute: no dropped frames (`MarginFrameProbe`), no fan; compare Activity Monitor's GPU and Energy for Margin with Arcadia.
9. **Accessibility.** System Settings › Accessibility › Display: Reduce Transparency on (the glass should turn solid by macOS's own doing; text still readable), Increase Contrast on (the theme's plain look: solid fills, stronger text and hairlines, no glass), Reduce Motion on (the loading light is a still bar, the reload button doesn't spin).
10. **Off.** `defaults write com.unibox.margin MarginSystemAppearance -bool NO`, restart Margin: Liquid Glass draws its plain look (translucent fills, hairlines), the log says `off: MarginSystemAppearance is NO`. `defaults delete` it again.
11. **Loading.** Load a slow page: a light runs along the gutter above the page card, the reload button turns, the row's icon breathes.

## Margin's window in front of what it hosts (2026-11-17)

Nothing of this was seen on the real screen. `/tmp/margin-toolbar-test/hosted/check10.swift` checks the numbers there (the window order, where clicks land, the page card's alpha, two drags in a row) with the kit's test panes; these steps are what only eyes can judge. Arcadia first, then Neubrutalism, Pixel and Liquid Glass. The log: `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'`.

1. **Open Margin and that's it.** Quit Safari and Margin. Open Margin: its window in full screen with the theme's sidebar and launcher at once, never a see-through or black page area, and nothing of Safari seen at any moment (no window of Safari's flashing over Margin while `host: com.apple.Safari started with no Dock icon, to be prepared` and `browser prepared` go by in the log). The log says `in front by its level (1, held by the window server)`; if it says `its raised level isn't held … kept in front by its order instead`, note it (everything below should still hold).
2. **The first web item.** Click a tab's row: the app's page in the page area within a blink, no loader (`switched in N ms`, then `page shown`). It stays: no `parked, nothing shown` a second later, no launcher coming back, no second click needed. If the log says `shown, found out of Margin's Space (…): brought back`, copy that whole line (it says what moved the window); the page should not have flickered to the launcher.
3. **The frame over the app.** With a page shown: the theme's frame all round it and the page card's rounded corners are drawn over the page, all four, always (scroll, switch tabs, switch to another app and back, ⌘-Tab away and back, click in the page): the border never disappears. No dark sliver at any edge; no pixel of the app outside the card's curve.
4. **The pointer.** Click, scroll, select text, drag an image, hover links (the pointing hand, tooltips) right up to each edge of the page area and in its corners: all the app's. On the sidebar, the frame's strip and the resize handle: Margin's (a scroll over the sidebar never scrolls the page). Start a text selection in the page and drag out over the sidebar: it stays the page's. Move from the page onto a sidebar row and click at once: the click lands on the row (if the first click after crossing is ever lost, note it: the pointer's hand-over is decided as it moves).
5. **⌘T over a hosted app.** With Safari's page in front and its field focused, ⌘T: the palette appears over the page at once, typing goes to it. Escape: it's gone and typing goes to the page again without a click. ⌘T, pick another item: it opens. A right-click menu on a tab row, the space editor, a notice: each drawn over the page where it reaches there, clickable.
6. **A first open** (an app not opened yet, from the palette): the page card turns opaque with a spinner and "Opening <name>…" at once, the app appears only when it's in place (no window of it seen flying in, no Desktop, no black), the card fades out over it in about a tenth of a second. With Reduce Motion on: no fade, no spin.
7. **Switches.** Between two items already open (two apps, an app and a tab): instant, no loader flash, nothing of Margin's page area seen between them.
8. **The sidebar's edge.** Drag it wider over a hosted page: the sidebar slides over the page live, smoothly, the page still (it doesn't follow until you let go); narrower: the gap is the frame's colour. Let go: the card turns opaque with the loader, the page comes back at the new size (about a second), once. Drag again right away, three times in a row, also within a second of the last one: the page always comes back; the window is never lost; no `full screen failed` in the log. If it ever says `kept as it was` (the page still at its old size, a gap or the sidebar over its edge) or `not shown again after its placing failed` (the launcher, the tab's row still there: click it), note the lines before it.
9. **A hosted app's other windows.** In a hosted Safari: ⌘, (Settings), a download's "Show in Finder" sheet, File › New Window. A window that reaches over Margin's sidebar comes in front of Margin within a quarter of a second (`another window (N) in its Space: let in front of it`) and Margin's window is in front again once it's closed; one wholly inside the page area just works. A pop-up menu, a tooltip, the colour panel: above Margin's window always.
10. **Mission Control, ⌘-Tab, Spaces.** Mission Control still lists one Space for Margin and shows its window; swiping to a Desktop and back, ⌘-Tab to another app and back, the Dock's icon: Margin's window comes back whole, the hosted page under it. Nothing of Margin's floats over another app's windows on a Desktop.
11. **Idle cost.** With a page shown and nothing moving for a minute: Margin's CPU in Activity Monitor at rest (0.0-0.3%), as before; moving the pointer over the page: no more than before (the pointer's hand-over is one comparison per move).
12. **The other way.** `defaults write com.unibox.margin MarginFront order`, restart Margin: steps 3-5 again (the frame may blink for a frame after a click in the app: that's why the level is the default). `defaults delete com.unibox.margin MarginFront`.

## Margin in front, after the real screen (2026-11-17)

Three fixes after check10's four runs (DECISIONS.md, the entry of the same name). None has run on the real screen. `/tmp/margin-toolbar-test/hosted/check10.swift` asserts the numbers with the kit's test panes: Margin in full screen whatever Space it was opened from (it says which), the hosted window on screen and in Margin's Space only a second after the first show, after a prepared switch and after each of five placings in a row, and Margin opened again showing the test pane by itself. Run it once from another app's full-screen Space and once from a Desktop. By hand:

1. **Opened from another app's full-screen Space.** With another app in full screen and in front (as his Mac usually is), open Margin from Spotlight or the Dock. Nothing of Margin is seen windowed at any moment: macOS slides to a Desktop, then to Margin's own Space, and the first thing seen of Margin is its themed full-screen window. The log: `full screen not asked yet (… on the current Space false …): waiting`, then one ask, no `macOS didn't take it to full screen`. If it's refused, it says `asked again` 0.3 s later, then less often; note how many times. If Margin is ever seen windowed (`shown as it is`, after 10 s), note the lines before it.
2. **Left behind.** Open Margin from that Space and go straight back to the other app (⌘-Tab) before Margin shows. Margin doesn't pull you back more than three times in the first seconds, and not at all after. Go to Margin later: it goes full screen then.
3. **The last item.** With a tab shown, quit Margin and open it: the page card is opaque with the loader and that tab's name from the first frame, its row lit in the sidebar, never the launcher; then the page (a cold Safari takes 4-5 s behind the loader). The same with an app as the last item. With nothing ever shown in the space: the launcher. Click another row while the loader is still up: that one opens, the first is dropped.
4. **It stays.** After every open, and after every drag of the sidebar's edge (five in a row), the page is there a second later and stays: never an empty page area with the frame around nothing. The log has no `in no Space`; if it says `its window was in no Space after its move into Margin's (N times): put back` or `shown, found out of Margin's Space (its window in no user Space …): brought back`, copy the line and say whether the page blinked.
5. **The pace.** A first open's full-screen step and a placing after a drag take about 0.85 s, every time (never the quick 0.25 s ones: those lost the window), with the screen held still on the loader meanwhile; a switch between open items is as instant as before.
6. `defaults write com.unibox.margin MarginResumeLast -bool NO`, open Margin: the launcher, as before. `defaults delete com.unibox.margin MarginResumeLast`.


### After check10's fifth and sixth runs (2026-11-17)

The check now also says how Margin came to the front at each launch (by itself, after `open` named it again, or after System Events), and where a hosted window isn't where it should be, what the window server has: both windows in its on-screen list or not, each display's current Space and whether it's listed. Its step R makes sure Margin is in front before it asserts. By hand, besides the steps above:

7. **No other Space flashes.** Open an app not open yet, then drag the sidebar's edge a few times: at no moment is another Space, the Desktop or the app's own full-screen Space seen; the loader stands still for under a second, then the page. The log's line has `in its Space N, …, macOS's switch undone N, moved in N` in that order and `under the freeze`, never `moved in` before `in its Space`.
8. **Nothing lost.** After ten placings in a row the page is there each time. If the log ever says `shown, not on screen (…)`, copy the whole line (it has both windows, their Spaces and each display's current Space) and the one after it (`on screen again in N ms`, or `out of full screen and placed again`), and say what the screen showed. The same for `host: poll: …` (a read that isn't what it should be) and `macOS made Space N current … once the engine was done`.
9. **It doesn't pull you back.** With a page shown, swipe to another Space or a Desktop, and open Mission Control and leave it: Margin never switches the Space back by itself. Minimize or hide (⌘H) the hosted app: nothing is placed again; the log says once that its window is off screen.
10. **Opened by a script.** From Terminal in another app's full-screen Space: `open -a Margin`. Margin comes to the front by itself within about two seconds (`brought forward by its own activation`, then `through LaunchServices` in the log if the first didn't do it) and goes full screen with the last item behind the loader.

## Swiping Spaces with Margin hosting (2026-11-17)

His session of 06:24-06:36 (DECISIONS.md, "Margin in front: the person's own Spaces, and a fallback that stayed"): Margin let his own full-screen apps' windows of other Spaces in front as he swiped, then went on by its order for good, so Safari came over Margin's window at every activation. `/tmp/margin-toolbar-test/hosted/check10.swift` step s swipes with the kit's test panes (Mission Control's ⌃← / ⌃→, read from his settings); these steps are the person's own. Have Safari hosted with a page shown, and at least two other apps in full screen in their own Spaces (his Claude app, Arc). The log: `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'`.

1. **Swipe away and back.** Three-finger swipe (or ⌃→ / ⌃←) from Margin's Space to the next full-screen app and back, ten times, fast and slow, and once stopping half-way and going back. Each time back: the theme's frame and the page card's four rounded corners over the page, the page under it. The log has no `another window (N) in its Space: let in front of it` at all (no window of another app is ever let in front), and no `isn't held by the window server`.
2. **Mission Control.** Open it from Margin's Space (F3, the swipe up), hover the other Spaces, pick Margin's again; then pick another app's Space and come back with ⌘-Tab. Same as step 1.
3. **⌘-Tab to his own apps.** From a page in Margin, ⌘-Tab to his Claude app (its own full-screen Space) and back to Safari (Margin's Space), five times. Back in Margin: Margin's frame over the page, ⌘T draws the palette over the page at once, Escape gives the page the keys.
4. **Then Safari again and again.** After the steps above, click in the page, ⌘-Tab away and back, click a link: the corners never go and ⌘T is always over the page. If the log ever says `kept in front by its order instead`, copy the line and the ten before it; within about 5 s it should say `its raised level held by the window server again` (Margin tries the level again), and until then the corners may blink after a click.
5. **A hosted app's own window still comes in front.** In the hosted Safari, ⌘, (Settings) or File › New Window over the sidebar: it comes in front within about half a second (two polls; `let in front of it` names it) and Margin's frame is over the page again once it's closed.
6. **While on another Space.** Stay on his Claude app's Space for a minute, activate apps there: nothing of Margin's changes there (no line `let in front`, `in front again` or `in front of it again` while away). Back in Margin's Space: as step 1.

## An app that restores its window in full screen (2026-11-17)

DECISIONS.md, "Hosting: an app that restored its window in full screen, a refused ask, a fallback tried again". With Maps not running and last quit in full screen (open it from the Dock, make it full screen, quit it), pick Maps in Margin: the loader, then Maps full screen in the page area within about a second; the log says `its window came up in full screen in a Space of its own (…): placed from there`, never `shown in window mode`. Mission Control afterwards lists Margin's Space only. If the log ever says `backed out, shown in window mode (it can go full screen: tried again the next time it's shown)`, pick another item and Maps again: the loader, then full screen. A window-mode app whose frame Accessibility refuses (the Phone after a park): copy the line `Accessibility refused its frame (error N)`.

## Margin's UI never makes the hosted app inactive (2026-11-17)

His recording: every use of Margin's sidebar put the hosted Messages in its inactive look (grey selection, a dim band in its top bar) and a click in it brought it back. Margin's UI is now a non-activating panel over its full-screen window (DECISIONS.md, the entry of the same name). Nothing of this has run on the real screen. `/tmp/margin-toolbar-test/hosted/check10.swift` asserts the numbers with the kit's test panes (k1, c1, c1b, c2: the frontmost app, the panel key or not, the palette's field length, a plain key reaching the pane); these steps are what only eyes and hands can judge. Host Messages (or any app with a selection and a toolbar: Mail, Notes, Finder-like lists) and Safari with a page. The log: `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'`.

1. **The sidebar.** With Messages shown and a conversation selected, click around Margin's sidebar: an empty spot, a space's name, a folder's arrow, the scroll of the list, the resize handle (drag it). Messages keeps its active look the whole time: its selection blue (not grey), its top bar never dimmed or blurred, its window's traffic lights in colour. No flicker at any click. The menu bar stays Messages'. Then type at once (no click in Messages): the letters go to Messages' message field.
2. **Hover and the pointer.** Without clicking, move over the sidebar's rows: their hover look follows the pointer, the pointing hand over buttons, tooltips if the theme has them, while Messages is the active app. Scroll the sidebar's list with the trackpad: it scrolls (Messages doesn't). A right-click on a row: the theme's menu, its items clickable, Messages still active.
3. **A switch.** Click another item's row (Safari's page): the page shows and Safari is the active app (its menu bar), with its active look; click back to Messages: the same.
4. **The palette.** ⌘T with Messages shown: the palette over the page, its field focused with a blinking caret, Messages still the active app (its menu bar) and still in its active look. Type: the letters go to the palette, not to Messages. Try an accented letter with a dead key (⌥E then E: é), the Japanese or Chinese input source if installed (the candidate window by the field), ⌘A, ⌘C, ⌘V, ⌘X, ⌘Z in the field, ← → and ↑ ↓ through the results, Return to open one. Escape: the palette goes, and typing goes to Messages again at once, no click.
5. **Other fields of Margin's.** Double-click a row to rename it, open the space editor, Settings' fields: each takes the typing while the app shown keeps its active look; Return or Escape, then type: the app has the keys again. Click the hosted page while a rename is open: the rename ends and the page has the keys.
6. **What still makes Margin active, on purpose.** Margin's Dock icon or ⌘-Tab to Margin: Margin's menu bar, the hosted app inactive (as any app switch). Use one of Margin's menu items (File › New Tab, View › Toggle Sidebar): it runs and the app shown is the active one again right after. Settings › Import Theme…: the file picker in front (Margin active), and after it closes the app shown is active again. ⌘Q's prompt over a hosted app: the app stays active behind it; Cancel, then type: the app has the keys.
7. **Nothing hosted.** With the launcher (no item shown), a click in it makes Margin the active app (its menu bar), typing in its field works as before.
8. **Still in front, still whole.** Every step of "Margin's window in front of what it hosts" above (the frame and rounded corners over the page, the pointer through the page area, the loader, the sidebar's drag, a hosted app's own Settings window in front, Mission Control showing Margin's Space with its UI, swiping Spaces) holds as before. In Mission Control, Margin's Space's thumbnail shows its UI, and the sidebar is never left on another Space or a Desktop after a swipe. If the log ever says `its panel wasn't its child any more`, `wasn't on screen` or `wasn't in Margin's Space`, copy the line and the five before it. If it says `didn't become key for a field of Margin's … as a last resort`, note what you'd just done (the hosted app then goes inactive, as before this change).
9. **Cost.** With a page shown and nothing moving, Margin's CPU in Activity Monitor as before (0.0-0.3 %); its memory within a few MB of before.

### After check10's run with the panel (2026-11-17)

The panel kept the keys from Margin's launch on, so a key after a click in the sidebar, or after the palette's Escape, went to Margin instead of the app shown (DECISIONS.md, "Margin's UI in a panel: the keys after check10's run"). By hand, besides the steps above:

10. **Right after launch.** Open Margin with an item shown by itself (the last item), click nothing, type: the letters go to the app shown. The same after Margin's Dock icon, then a click in the page.
11. **A key right after a click.** Click an empty spot of the sidebar and type at once, fast (within a tenth of a second): every letter reaches the app shown, none is lost or beeps. If the log says `a key reached Margin while the keyboard is the app shown's … sent on to it`, note how fast you typed: those letters went on to the app (none should be missing in it).

## His session of 14:05: Maps, the Phone, Mail, a woken Safari window (2026-11-17)

DECISIONS.md, "Hosting: his session of 14:05". Nothing of this has run on the real screen. The log: `/usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'`. `/tmp/margin-toolbar-test/hosted/check10.swift` step x covers step 4's refusal and step 5 with the kit's test panes (written, not run; it needs the panes rebuilt from `kit/testpane.swift`); the rest only his real apps can show.

1. **A Safari profile with no window, at launch.** With a space whose Safari profile has no window open (or Safari not running) and an app as the last item (Maps): open Margin. Maps shows behind the loader; no Safari window is ever seen, in the page area or anywhere. The log says either `not woken (what it was for isn't wanted any more)` with `browser not prepared`, or, if it was woken first, `the window … it opened only to wake a profile parked out of sight` and, within about 5 s, `the window opened to wake the profile closed (…): ok`. Afterwards Safari has no empty "Margin.app hasn't placed this window yet" window (its Window menu, or Mission Control's Desktop if Safari is his own).
2. **Maps parked for a while.** Show Maps, switch to another item, leave it two minutes or more, then click Maps: it switches in at once. The log never says `app:com.apple.Maps quit, not by Margin` while Maps still runs (Activity Monitor), and never `an app the person opened` for it; it may say `its app was said to have quit, its process N still runs: kept, still Margin's` (copy it: that was the termination attempt, now harmless). Margin's ⌘Q quits Maps.
3. **The Phone (window mode).** Show the Phone. Nothing jumps and the sidebar stays. If the log says `shown in window mode, not on screen though it's in Margin's Space, the current one (…)`, copy the whole line (it names any other window of the Phone's that is on screen): that is the window Margin should have chosen. It never says `Margin's Space made current again` for it.
4. **Mail, not running.** Quit Mail, then pick it in Margin: the loader, then Mail full screen in the page area. The log may say `Accessibility didn't take its full screen at first (…): taken at try N` or `went into full screen all the same`; never `shown in window mode` with Mail at the display's size, never a strip across the top over Margin's frame, the sidebar never covered. If it does fall back: Mail either fits the page area or isn't shown at all (the launcher, Mail's row kept, the log `kept out of sight, tried again at its next show`); click it again.
5. **A hosted app's window over the sidebar.** In Mail, open a new message and drag its window over most of Margin's sidebar: it stays under the sidebar (no `let in front of it`). Drag it so it only reaches a little past the sidebar's edge: it comes in front within half a second, as before (step 5 of "Swiping Spaces with Margin hosting" now holds only for a window like that).
6. **If the sidebar ever disappears.** The line `Margin's keys let go: another app is in front (<bundle id>)` now names the app that took the front: copy it with the five lines before it.
