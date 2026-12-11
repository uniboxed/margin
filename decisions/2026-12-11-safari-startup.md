# Cut work before the first Safari page and a profile's first window (`perf/safari-startup`, 2026-12-11)

Continues 2026-12-10-quick-safari-start.md, 2026-12-10-prepared-window-at-the-page.md and
2026-12-10-woken-window-on-the-desktop.md. Keep the same window and process lifetimes. There is no speculative
profile wake, extra retained window or change to the user's Safari configuration.

- Start the native link once the owning copy has loaded and synced. Repair of restored tabs still follows sync
  with its own retries. Read link metadata and the previous page state together. A missing session link needn't be
  read twice. Keep the last-stop read after those reads because a pending write can otherwise be missed, as the
  restart test showed. The first native exchange reports elapsed times since the script began, without page data.
- Keep asking for a normal main window at the item's URL, then place it once identified. We tried asking
  for full screen at creation with the screen protected. The stand-in passed, but on this Mac Safari's reply
  left two candidate windows whose bounds didn't distinguish them. The first hello arrived at 2.984 s,
  identification timed out after 12 s and the automatic recovery showed the page at 17.582 s. Removed that
  experiment for both launch and cross-profile opens. Never guess which window belongs to Margin.
- Stop looking through File's submenus at the matching command. Recheck for a link after activation and after
  the protected menu press. Keep the temporary window cleanup. For the sidebar, try View first and fall back
  to the other menus, always by identifier. Still check Safari's main window before touching its sidebar.
- When resuming the last item, defer the first auto-archive pass until the resume ends and the shell has had a
  turn to deliver the reveal. Re-evaluate which items are in use then. The previous launch archived 32 items
  between browser preparation and reveal. No new recurring timer is needed.

The off-screen swipe timer reported 1,064 ms in a run where the entire theme transition took 227 ms. Its
2 ms poll woke late in the off-screen web view. Measure removal of the moving frame with a MutationObserver,
still requiring completion of the swap, the correct theme and dismissal of the native cover. The same 300 ms
limit passed at 213 ms. This is a change to the measurement only.

**On this Mac** (one launch per build, times from process start). Main at f2ca3a45 connected to Safari
at 5.874 s, with another test process active. The corrected build started Safari at 0.429 s. Safari reported
launch at 1.938 s. The extension began at 2.432 s and used 348 ms to establish ownership, 28 ms more to
request the link and 137 ms for the reply. The first hello arrived at 2.995 s. The sidebar check took 11 ms
(2 ms for the window and 9 ms for the menu), previously 308 ms. Different system load and restored items
rule out attributing the whole difference to these changes.

The corrected launch resumed a native app. GitHub Desktop gave no window in 12 s. The link was already up,
but making Safari's window shares the session's queue with that open (start.rs, step 4). The one Safari
window request succeeded. Preparing it took 1.198 s once scheduled and finished 14.519 s from launch.
No web page was selected for a comparable reveal time. Leave placement serialized because two placements
would compete for focus and the current Space. Check a web item and a profile needing a menu wake separately
(TESTING.md). There was no real menu wake in these samples. No background instance was added.
