# A Safari tab show makes one Safari call when its tab is where the copy left it (`perf/host-show`, 2026-12-04)

Issue #43, option 4 (Tirth, 2026-12-04: option 4 now; option 1, a Safari window per recent item, not now because of
its memory). Switching to a split of Safari pages showed the page area's loader on most switches: Margin waits
`TAB_UNDER_HOLD` (0.12 s) for the copy's `hostShow`, which took 166–365 ms on the real screen (2026-12-01), the
copy's own part 9–358 ms.

- **Where the time goes:** a show is the copy's Safari calls, one after another, each a round trip to Safari, slower
  with Safari behind Margin (DECISIONS.md, 2026-11-25: the copy's answer with Safari in the background 150–310 ms; a
  quiet `tabs.update` 25–40 ms). The usual show (the item's tab already in that window, a split's pane or main switched
  back to) made three: `tabs.get` (is its tab in another of Margin's windows, to move?), `tabs.get` again (is it in this
  one?) and `tabs.update` (to the front).
- **The rule** (extension/background/hosted.ts `showIn`, the same in every engine):
  - The copy remembers where it last showed each item (`placed`: its tab and the window), at a show's end and as Safari
    attaches the tab elsewhere (`tabs.onAttached`); forgotten when the item is closed or its window closes.
  - A show in that same window, for that same tagged tab, is one call: `tabs.update(tab, { active: true })`. Safari's
    answer says the tab's window: taken only if it's this window. Anything else (another window, the tab gone, the
    call refused) forgets it and goes the way it always went. The tag (`byItem`) still says which tab is the item's.
  - The rest of a show reads the item's tag once (was twice): in this window it's used; in another of Margin's it's
    moved here; anywhere else its tag is forgotten, as before.
  - Its own tab already in front of this window (Safari's read says so): no switch.
- **The one cost:** if the tab was moved without the copy hearing it (no `onAttached`), the switch brings it to the
  front in the window it's in now before it's moved here: what moving it would have changed in that window anyway.
- **Tests** (failing first on main): tests/hosted-tabs.test.ts counts every Safari call, reads too: shown again where
  it was left, one call (and a cancelled show none); moved without word or closed, found as before; moved by Safari,
  remembered where it is; closed window or item, forgotten; in front already, no switch. tests/peek-card.test.ts: after
  Expand its tab is in front of main's window already, so showing it there makes no call.
- **Left:** the real-screen figure (how often a Safari split switch now beats the 0.12 s wait) is to measure on Tirth's
  Mac (Margin's log: `request N (hostShow) answered in … ms`). Option 1 stays open in #43 for later.
