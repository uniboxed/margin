# A theme switch's picture from the window server; one swipe, one space; only the last theme of a fast swipe drawn (`fix/theme-switch-speed-swipes`, 2026-12-08)

Follows `decisions/2026-12-08-theme-switch-memory.md` (the picture is Margin.app's own cover), after it was tried the
same evening.

**What was seen.**
1. The switch was a bit slower than before.
2. One swipe sometimes went on, slowly, to a second space.
3. A fast swipe through several spaces showed each theme in between.
4. Also asked for: no transition when the first and last spaces share a theme, and memory that stays low.

**1. Slower: WebKit's snapshot.** Margin.app's log had "theme cover: up in 44–154 ms (3024×1898)" each switch, and
"theme … drawn in 70–202 ms" against 30–100 ms before. `WKWebView.takeSnapshot` has the page's own process paint the page
again, so the switch waited for it. ThemeCover now takes the window server's picture of its own window
(`CGWindowListCreateImage`, looked up by name since its Swift name left the SDK):
- 3–4 ms (the first ~60 ms), with nothing of the page's process involved;
- its see-through parts kept, and pixel for pixel what's on screen (measured off screen: worst difference 0/255);
- cropped to the web view's frame;
- no permission needed for an app's own window.

WebKit's snapshot stays as the fallback when the window server gives none, or gives one of another size. Each cover's
log line says which picture it used.

**The Mac never falls back to a view transition.** The cover's `show` answers `true` (up) or `"none"` (no picture now).
On "none" the theme is drawn without a picture or motion, never with a view transition: those keep their pictures for
good, which was the 2.5 GB. Only an app that gives no cover at all (Margin for Windows answers `false`) uses a view
transition.

**2. One swipe, two spaces: phases lost on a new runtime.** A swap to another theme draws the theme anew, which makes a
new UI runtime. The swap waits for the swipe's settle to end, but the trackpad's momentum goes on after it. Margin.app
tells the momentum once, as it begins (`m-wheel-phase` `momentum`). The new runtime's swipe hadn't heard it, so it took
the momentum's wheel events for a swipe of its own and slid on to the next space, slowly as the momentum decays.

The phases are now the document's (ui/behaviors/swipe.ts `wheelPhases`), heard by a listener added before any
runtime's, so a runtime made mid-momentum ignores it. Fingers already down as a runtime begins make its first wheel
event a new gesture. tests/theme/arcadia.test.ts has the case: it failed in both engines before the change (the new
runtime swiping and settling on the momentum) and passes after it.

**3 and 4. A fast swipe: only the last theme drawn.** Each space a swipe lands on sends its theme, and the swaps used
to run in turn, each drawing its theme. Now `swapTheme` draws a theme only if it's still the last one the app sent
(checked before and after waiting for the swipe to land). So a fast swipe goes straight from the theme on screen to the
last one, one cover, one motion. If that last package is exactly the one drawn (the same files, and the theme's settings
as drawn; never Arcadia standing in, never a preview), nothing is drawn and nothing moves. The app already sends nothing
when two spaces in a row share a theme. Both skips are counted in `marginApp.stats().themesSkipped` and logged.

**Memory.** Nothing new is kept: the cover's picture is let go of when it ends, as before, and fewer themes are drawn.

**Checks.**
- The browser test for the cover's "none": drawn plainly, no view transition.
- The swipe test above.
- Two app e2e checks: back to the theme on screen before the one between is drawn (nothing drawn or pictured, the page
  kept); and through a theme to a third (only the last drawn, pictured once).
