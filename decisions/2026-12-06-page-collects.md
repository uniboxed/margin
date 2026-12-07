# Margin's page's garbage is collected at a quiet moment once it's grown 40 MB (`perf/page-collects`, 2026-12-06)

The memory pass (Tirth's Mac, 2026-12-06, `footprint` sampled every second): Margin's page process held 237 MB at rest, 168 MB
of it WebKit Malloc (65 MB on 2026-12-01). It had taken 712 state pushes in 52 minutes, and its peak since launch was 738 MB.
A WebKit probe reproduced it: Margin's real `overlay.html` in an off-screen `WKWebView`, served over `margin-app://` with
the app's policy, answered like Margin.app, with a library of real size.

- **What grows:** each push of a *changed* `state` leaves about 1.2 MB of JavaScript behind (the library parsed and the
  view built from it). 200 changed pushes took WebKit Malloc from 55 to 290 MB, and it stayed at 290 MB for 2 minutes idle.
  One full collection (`_garbageCollectJavaScriptObjectsForTesting`) brought it to 56 MB, so it was garbage.
  JavaScriptCore's young collections don't reach it, and while the page idles no full collection runs.
  None of these grew: identical pushes, small pushes (`pageState`), or changed states parsed but not drawn.
  With `getBoundingClientRect` stubbed out it still grew to 290 MB.
- **The rule (`PageGarbage`, Swift, `OverlayWebView.swift`):** when the page says it drew a push (`drawn`), its process's
  footprint is read (`proc_pid_rusage`). WebKit's collection is asked for only if both hold:
  - the footprint is 40 MB over the lowest it's been since the last collection;
  - there has been no key, press or pointer move anywhere for 2 seconds (`CGEventSource`), so no switch, slide or
    gesture is under way.

  The low is then forgotten and read again. Event-driven: no timer.
- **Why 40 MB and only at a quiet moment:** a full collection pauses the page's main thread for longer the more garbage
  it finds. Measured in the probe (frames 16 ms apart), the longest frame around a collection was 19 ms with nothing to
  collect, 25 ms at 26 MB of garbage, 54 ms at 147 MB and 57 ms at 235 MB. Collecting early keeps each pause to a few milliseconds, and it never lands during motion.
  JavaScriptCore can still run a full collection at a moment of its own choosing, as before.
- **Why in Swift, not the core:** the call and the process are WebKit's. Windows' WebView2 has neither, and its own
  collector decides.
- **Off switch:** `defaults write com.unibox.margin MarginPageCollects -bool NO`. If WebKit drops the call, one warning
  is logged and nothing more happens (`docs/PRIVATE-APIS.md`).
- **Tests:** `tests.swift` `pageGarbage` covers the rule:
  - the first reading only sets the low, and a lower reading lowers it;
  - under 40 MB over the low, nothing happens;
  - over it while the user isn't still, nothing happens;
  - over it while still, it collects;
  - after a collection the low is read again;
  - a new process gets its own low.

  It also checks the footprint and idle readings against real processes.
- **In the probe, the rule driven by the page's own `drawn` words:**

  | Scenario | Without the rule | With it |
  |---|---|---|
  | 200 changed pushes, 300 ms apart | JavaScriptCore kept up by itself (WebKit Malloc 56 → 53 MB) | one collection, at 45 MB over the low (56 → 52 MB) |
  | Five bursts of 40 pushes, 50 ms apart, each followed by a quiet push | JavaScriptCore collected by itself after the second burst (peak 368 MB total) | held 31 MB over the low, under the threshold, so nothing collected (peak 265 MB) |

  JavaScriptCore's own full collections come or don't; the rule bounds what's held between them.
- **Before (measured on Tirth's Mac):** the page's process at rest, 237 MB (WebKit Malloc 168 MB), and 738 MB at its peak.
- **After, first look:** measured on the installed build (main 561d7027 with this change and `perf/pushed-heads`), sampled
  every minute for 65 min after launch. Margin sat idle the whole time: its log shows only the launch. The page's process
  stayed at 78–81 MB (WebKit Malloc 44–46 MB), and no collection was asked for. That's right, since no garbage was made,
  but it measures no saving. The saving can only be read after real use. Each collection logs its footprint when asked
  and at the next reading (`/usr/bin/log show --predicate 'subsystem == "com.unibox.margin" AND eventMessage CONTAINS
  "garbage"'`). Compare that with the page's footprint at the same uptime before: 237 MB at 52 min, 245 MB at about
  100 min.
