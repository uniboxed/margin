# Margin's quit makes every group member's spare at once (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-18-install-waits-for-quit.md`.

## What was slow

Margin's quit with 16 hosts on the real Mac, 2026-12-18 04:12:01:
- **Moving out:** 15 group members were moved out of Margin's Space in 2,594 ms, about 175 ms each.
  - Each member's spare was made by a companion (a one-tile full-screen Space of its own) and waited for.
  - Then the member was detached into it and the move waited for, all before the next member started.
- **Leaving full screen:** the exits were then asked at once. They still ended about 160 ms apart, over 2.4 s. That's
  the Dock taking full-screen exits one at a time, which Margin doesn't control.

## Decision

- **Spares at once.** `returnGroupAtOnce` makes every leg's companion first. It waits for all their spares together,
  in one wait as long in all as one at a time could take, which ends as soon as every spare is there.
- **Detaches in turn.** Only the detaches go one at a time, as before: group members share one ordered list, and each
  detach has to see the previous one's result.
- **No spare, no change.** A member whose spare didn't come, or whose detach failed, still goes to its own return,
  with its companion closed.
- **The log** says how long the spares took: "moved out of Margin's Space in N ms (their spares in M ms)".

## Tests

- A quit with a group of five: every spare's companion is made before the first member is moved out, and everything
  is given back.
- The real-Mac timing is checked by installing with many apps hosted.
