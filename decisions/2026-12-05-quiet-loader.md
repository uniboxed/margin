# A wait only on a browser's open tab is covered by its page's colour, not the loader (`feat/quiet-loader`, 2026-12-05)

Issue #43. Tirth: "let's build this properly"; he'd asked whether holding the screen longer or taking pictures would do.

- **What it was** (real Mac, 2026-12-04, Safari 27.2): a pick that changes the page area's layout (into, out of or
  between splits) holds the screen while Safari brings the item's tab to the front. Safari is often 50–240 ms late
  (its own `tabs.update`, its late answers), so at 120 ms (`TAB_UNDER_HOLD`) the hold was let go and the page area's
  loader put up at once: its icon, "Opening …", its spinner, gone a moment later. A flash in 0 to 6 of 24 such switches.
  A plain tab switch waits 400 ms (`SWITCH_GRACE`) with the page before still shown, and flashed less often.
- **The rule** (margin-core `session/quiet_loader.rs`, both platforms'):
  - **Quiet:** a web item's show whose window is open already (a tab switch, its own window moved in), and the page
    area's cover when a pick's hold is let go for a slow tab (the pick's items, a split's panes). Every other loader is
    as before: an app's, a window made or launched, Margin's start, a copy slow for `slowSay` (its words).
  - **What's drawn:** before that loader, the Margin window's page is told the items and their pages' colours
    (`pageQuiet`). While it's `loading`, Margin's own `<m-page-quiet>` covers the page's place over any theme's
    loader, in the page's colour (a split's panes each their own, in their boxes; the gaps and a colour not known: the
    theme's loader's colour). After `QUIET_FOR` (1 s) it fades and the loader shows. The page shown before then: it
    fades out over the page in 0.12 s, and the theme's loader under it goes at once (no fade of its own). A wait's
    fill comes once: drawn again while still loading, never again for that wait.
  - **The colours:** each page says its background colour (the root's, else the body's, else white; nothing for an
    image, a see-through colour, or the browser's own dark canvas) to its copy when it changes, only in a window
    Margin.app draws. The copy keeps it per tab in memory and gives it with that tab's next `hostShow` answer
    (`color`); the core keeps it per item in memory. No message of its own on a switch.
- **Why not a picture:** a picture of the page being switched to is out of date for anything that moves (a video, new
  messages, a scroll), and swapping it for the live page is a jump of its own; Safari refuses it on some sites; it
  costs work all along, and it's slowest exactly when Safari is (its background paused: 1–10 s pictures measured
  2026-12-04). **Why not a longer hold:** the whole screen stops answering meanwhile (Tirth's worry). **A window per
  item** (the other way out): ruled out by Tirth for its memory, 2026-12-04.
- **Tests:**
  - **Core:** session/quiet_loader_tests.rs. A tab switch told quiet before its loader and over after its show; a colour
    not known; never an app's or a first open's; a loud loader after a quiet one ends it, said once; a slow tab under
    a pick's hold covered with each pane's colour; colours checked and capped. With quiet off, 5 of the 6 fail.
  - **Copy:** tests/hosted-tabs.test.ts (kept per item tab, given with its next show, never the card's, capped) and
    tests/page-color.test.ts (the colour read).
  - **Page:** tests/ui-host-app.test.ts (the push checked), and tests/theme/page-state.test.ts in both engines for every
    built-in theme: over the page's place and on top, its colour, the loader through after its time and never again
    that wait, gone at once when it isn't quiet, fading out over a page shown with the theme's loader gone under it, a
    split's panes each their own colour, never at Margin's start. With the loader's fade or the once-a-wait rule
    taken out, it fails in both engines.
- **Left:** the real-screen measure of 24 page ↔ split switches as before (#43), with a recording: no frame of the
  loader's words or icon for a wait under 1 s.
