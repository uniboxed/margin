# A tab switch's page work made cheaper: per-text answers kept, the hit walk without closures, sharing without copies (`perf/sidebar-update-cost`, 2026-12-08)

**Why.** Tirth tried Margin's pages with the JavaScript JIT off (a local trial, about half their memory). Holding
⌘⌥↓ skipped some tab highlights. Each key repeat (about 90 ms apart) sends a tab switch, and the page's work for one
switch had doubled without the JIT: Margin.app logged 57–62 ms "taking the app's word" per update. A highlight is lost
when the next switch arrives before the page has drawn the last one.

**Where the time went.** Measured off screen with Margin's page in a WKWebView, the JIT off, and a made-up library the
size of his (1,302 tabs, 7,520 elements). Each switch had two costs:
- **The update** (`receive` → the view model → the render): about 40 ms. Most of it was building every row's view again
  (each parsing its address with `new URL` and running a pattern over its icon's whole base64), then `share` walking
  every field of every row against the last model.
- **The hit walk** (`hitRects`, what the theme draws over the page slot): about 25 ms a pass. Of a 15 ms walk with
  clean layout, only 3 ms was the native box reads; the rest was the interpreter (six closures per element, an
  iterator per child list).

**What changed.**
1. `extension/shared/per-text.ts`: `perText(fn)` keeps a function's answer per text. It's used for `originOf`,
   `hostOf`, `searchQueryOf`, `letterAvatar` (its object answer frozen; every caller destructures it) and the icon
   check behind `checkIconUrl`. The cache holds its own copies of the texts (each update's state is parsed anew), so it
   is bounded: all answers are dropped past 4,000 of them or past 1 M characters (2 M for icons), and a longer text is
   never kept.
2. `hitRects`: one small record per element with children (fields, not closures), an indexed loop, and the slot test
   written out. Same rules, same results.
3. `share`: plain values are compared in the loop rather than passed to a call, and an object is copied only once a
   field differs (one that's the same as last time allocates nothing). Same output, same objects reused, all frozen.

**Measured** (that WKWebView, JIT off, 1,302 tabs, two runs each): the update's median went from 39–40 ms to 28–29 ms,
and the hit walk from 24–25 ms to 14 ms a pass. With the JIT on, the walk went from 5.8 to 3.8 ms.

**Checked to be the same.**
- `hitRects`, old against new on the real page in Chromium: 5 themes × both hosts (Margin's window, the overlay) ×
  4 states (as loaded, lists scrolled, palette, a row's menu) × 63 slots (3 fixed, 60 random) × `keepEqual` both ways ×
  each root. That's 10,080 comparisons with the 217-tab library and 10,080 more with the 1,302-tab one, and none
  differed.
- `buildViewModel`, old against new in Node over 60 updates per library size (switches, a title changed, a tab closed,
  a tab made audible, the palette, the sidebar hidden, a rename). The same JSON, the same objects reused from the last
  model at every path, and all of it frozen.

**Tried and dropped: skipping a subtree whose clips all shut out the slot.** It isn't safe. Every theme's sidebar list
clips its rows, but none gives them a containing block for `position: fixed`, so a fixed box inside a row escapes the
list's clip and can lie over the page. Proving a subtree holds no fixed box means reading every element's style, which
made the walk twice as slow. A test now pins this case (`tests/ui-host-app.test.ts`, "a row's `fixed` box still
escapes").

**Left.** Reusing a whole row when its inputs are unchanged would make `fresh` and `share` nearly free on a switch, but
the row reads the state (the installed apps, the site icons), so it would tie row building to the last model. Not done:
the switch now fits well inside the key repeat.
