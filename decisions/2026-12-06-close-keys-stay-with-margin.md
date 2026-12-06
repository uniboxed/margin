# A ⌘W after a pane's close goes to Margin, never to the closing app (`fix/close-hidden-window-is-closed`, 2026-12-06)

Tirth, 2026-12-06: "one time when i presses cmd+w, it made a sound and did nothing like that command was invalid and i
had to focus on that tab conten view again to press cmd+w again and then it worked". The log (pid 17123):

- 18:26:11.320: ⌘W in Music, a pane of a split with Reminders: Music's row closed (hidden first, its close going on in
  the background), and Reminders was shown alone.
- 11.333: Margin's keys let go: the front app was still Music, the one closing. The layout that showed Reminders alone
  never brought it in front: the layout run fronts only a layout that has or had several (`was_count > 1`), and Music,
  hidden by its close first, was already out of it, so it counted one before and one after.
- 12.255: Music's close button press "didn't close" its window in 721 ms, and 12.268 the close revealed it "in front of
  Margin's with its keys" as if a prompt held it. Music hides its main window at that press and keeps it (at 17:40 the
  same press left the window's Accessibility element destroyed, the window still in the window server's list). The
  close's `open` read was the window server's bounds, which a hidden window still has, so it read open.
- Music in front with no window on screen until 13.939, when he clicked the page: his ⌘W in between beeped.

**Decided:**

1. The close's `open` read on the Mac (HostEngine `read: open`): a window that was on screen when its close button was
   pressed and is still listed but off screen after is closed: its app hid it, as `closedByItsApp` already reads a
   window-mode one. The close goes on as for any closed window (its app asked to quit), never revealed. A window that
   stays on screen (a prompt holds it) reads open as before. The rule (closing.rs) is unchanged; this is the Mac's
   reading of it. Swift test: host-tests "a hidden close whose app hides its window at its press".
2. The layout run fronts (its `Front` step) when the keys are with an app neither Margin's nor one of the layout's
   **and that app is one whose row's close goes on** (`keys_away`, margin-core host/layout_run.rs). The engine reads it
   as the layout begins (front app's pid among `closingHosts`). The person's own app in front is never taken from
   them: a layout applied while they're in another app fronts nothing new.

With `fix/close-whole-split`, ⌘W on a split closes all of it; a single pane's close (the sidebar's) still takes the
path above.
