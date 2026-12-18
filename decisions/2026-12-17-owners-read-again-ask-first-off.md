# Both owners read again after an entry; the full-screen ask from Margin's Space first turned off (`feat/arcadia-library`, 2026-12-17)

## What happened

On the real Mac (27.3, 20:56), with the build that asked from Margin's Space first:

- **Freeform was slower, not faster.** Asked from Margin's Space, it took 2.8 s to begin going into full screen, 4.5 s
  in all (20:56:33). With its Desktop made current first it had taken 2.2 s (20:27).
- **"Could not verify both owners after entry"** failed Warp's first open (20:56:24) and Safari's three in a row
  (20:56:59, 20:57:09, 20:57:19).
  - This one isn't new: App Store failed the same way at 18:23, before any of today's cover changes.
  - The check is read once, right as the window lands in its own full-screen Space, about a second after the switch
    to it. A failure said nothing of what failed.

## Decision

- **`frontBeforeAsk` is on again.** Its Desktop is made current and the app brought in front before the first ask,
  as before 2026-12-17 "full-screen asked from Margin's Space first". That way is kept, off, with its checks.
- **Both owners are read again for `tileMoveWait` (1 s) at most**, every `memberEvery`.
  - A read that passes goes on at once, and the log says how late it passed.
  - One still failing after the wait fails as before, and the log now says which reads failed: the window's
    Spaces, Margin's window's, either Space's tiles or tile windows, the new Space's owner, or no owners read.
  - A question or another item picked ends the wait.

## Checks

- **The new Space's owner read 0.3 s late:** read again, then placed. Without the wait it fails, "Could not safely
  place this app".
- **The new Space's owner read 5 s late:** failed, nothing frozen.
- **The order from Margin's Space first**, with `frontBeforeAsk` off: its checks still pass.
