# The old theme's picture during a switch is Margin.app's own, not WebKit's view transition (`fix/theme-switch-memory`, 2026-12-08)

Supersedes the picture of `decisions/2026-12-08-space-switch-motion.md` (its motion is unchanged) and the held swap's
view transition of 2026-11-20 (`94552d77`).

**What happened.** After the space-switch motion was installed, Tirth switched back and forth between two or three spaces
with different themes, and Margin's memory reached about 3 GB. Margin's page process read 2567 MB with `footprint -p`:
2104 MB "Owned physical footprint (unmapped) (graphics)" and 410 MB WebKit Malloc. It stayed there 13 minutes later, idle.

**Cause: WebKit keeps every view transition's pictures for good.** Measured in a WKWebView off every display
(tools/glass-shots's `shot`, a page of plain `document.startViewTransition` class toggles at 1512 × 982, nothing kept by
the page):
- with no transition, the graphics read 94 MB;
- each transition added about 46 MB, and none was let go of: 1 → 140 MB, 3 → 231, 10 → 550, 20 → 1005;
- `::view-transition-old(root)` drawn costs ~46 MB a switch, about 2 × 23.7 MB, the picture and its drawing; not drawn
  (`display: none`), ~23 MB;
- none of these freed them: a full garbage collection (WKProcessPool `_garbageCollectJavaScriptObjectsForTesting`,
  three times), the transition's object never kept, no update callback, frames drawn afterwards, or 20 s idle.
- Only WebKit's own trimming once its process is past about 1 GB freed some (40 transitions read 948 MB, 80 read 608).

WebKit's source agrees: `ViewTransition::clearViewTransition` never empties `m_namedElements`, whose `CapturedElement`s
hold the old `ImageBuffer`s. Whatever keeps the finished transitions isn't the page's JavaScript, since a collection
doesn't free them. Margin's page had a switch every 1–3 s, each with the root's picture and our frame's.

**What changed.** The page asks Margin.app for the picture first (`cover`, app/platforms/macos/shell/ThemeCover.swift):
1. `show`: the web view's own snapshot (`WKWebView.takeSnapshot`, its see-through hole kept), put over it in a view
   that takes no pointer, before the new theme is drawn.
2. `cut`: cut out at the card each frame.
3. `reveal`: gone in a circle growing from the new card's centre. This is a Core Animation path animation on an even-odd
   mask, the page's REVEAL_MS and curve, started after WebKit's next presentation update so the new theme is on screen
   under it.
4. `end`: gone.

The held swap (motion off, or the circle alone) holds the old theme with the same cover. Margin for Windows answers
`cover` false, so a view transition (Chromium's) stays its way, and the browser tests keep that path. Ten snapshots in
the same off-screen host left the page's process at 89 MB, its baseline, and the app's at 42 MB: freed as soon as the
layer lets go. Each snapshot took 30–55 ms, about what a view transition's capture waits.

**Visible difference.** With a view transition, our card frame was drawn over both pictures. Under the app's cover it's
seen where the cover is cut (the card) and inside the circle, so the new card's shadow past its box shows as the circle
reaches it (Neubrutalism's hard shadow, a few frames later than before).

**Safety.** The cover ends with its page's `end`, at another `show`, when the window closes, when its page leaves its
window or its process dies, and after 6 s at most if its page never ends it. A window not on screen skips the wait for a
presentation update and the circle (the app's e2e harness is off every display).

**Tests.**
- tests/theme/space-switch-motion.test.ts: the cover's steps in WebKit and Chromium (no view transition; cut from the
  old card to the new; the circle once the new theme is drawn; ended every way), and the view transition when no cover
  is given.
- theme-cover-tests.swift: the masks' paths and the page's box.
- tools/app-tests/e2e-hosted.swift: the swap pictured by the cover, which is gone afterwards.
