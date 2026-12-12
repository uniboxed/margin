# End an exited app's window wait and act on Safari profile events (`perf/safari-startup`, 2026-12-11)

Continues 2026-12-11-safari-startup.md. On the affected launch the system started GitHub Desktop at
18:56:20.032 and recorded its termination at 18:56:20.201. Margin tried to reopen it at 18:56:21.565
and only stopped looking for its window at 18:56:32.085. Safari had linked at 18:56:21.770. The two
window placements share a queue, so that dead process held up Safari for over ten seconds.

- A Mac app's acquisition is tied to one PID. Once the process check says it exited, end acquisition
  immediately and forget the launch. A newer selection still takes precedence. An absent app list entry
  or a slow launch is insufficient evidence. Keep the full wait for a live process and keep placement
  serialized. Windows can match a window from a different process and keeps its previous behavior.
- A Safari link change or applied snapshot/window list interrupts the pending sleep for that profile.
  Recheck the actual link and window lists. Keep polling for missed events, cancellation, OS state and
  retry pacing. Preserve the deadline even under repeated notifications. Check that the menu press is
  still needed after moving to the Desktop. No advance wake or extra retained browser window.
- A new extension owner writes its claim and the previous tabs' unmatched flag together. Keep the
  ownership reads ordered. If rewriting the old tabs fails, check the owner again before falling back
  to writing the claim alone. Timing varied considerably even on the previous build. Two launches
  without an install spent 58 and 31 ms deciding ownership, versus 348 ms just after an install.

The stand-in simulates an app exiting after 170 ms while still listed, and separate arrivals of a profile
link and its first window list. This Mac has five Safari spaces, all default or unassigned, and no web
item explicitly targeting another profile. Leave them as configured. The real cross-profile check in
TESTING.md still needs a library with two Safari profiles.

**Installed check on this Mac.** One cold launch after the signed update, from process start at
19:13:36.511. Margin resumed its Settings page at 0.290 s and started Safari at 0.413 s. Safari
reported launch at 1.775 s. The extension script started at 2.147 s, decided ownership in 148 ms,
asked for a link at 193 ms and received a first response at 652 ms from script start. Margin received
the hello at 2.826 s. The single window request took 149 ms and the sidebar check 8 ms. Browser
preparation finished at 4.567 s, including 1.689 s preparing the window. Settings needed no web
page reveal. The exited app case and profile wake were exercised off screen. The different resumed
items and variable extension startup times preclude inferring a launch speedup from this sample.
