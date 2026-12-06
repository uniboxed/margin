# An app switch shows its window at once, its app brought in front alongside (`perf/switch-front-alongside`, 2026-12-06)

The log of Tirth's 2026-12-06 session (pid 17123) timed every app switch (HostEngine `switchIn`, a parked member shown
again) at 70-250 ms. Most of it was one step, "its app in front first": 54-242 ms of waiting for the app to answer
AXFrontmost and for AppKit's activation. That wait has been there since 2026-11-20. It kept the window from ever being
seen drawn as inactive (his "focus flicker" then): the new app was made active while the old window still covered it.

Asked whether to show the window at once and let the activation run alongside, at the cost of the window looking
inactive for that moment and keys still going to the app before, he said: "yes please do this properly without causing
any issues or errors. make no mistakes. it should look smooth and consistant please".

**Decided:**

1. `switchIn` moves the window in, then starts its app's activation (`front`) as a task of its own. It does not wait for
   it: the window shown before is retired at once, and the switch is said shown (`.shown`, the loader let go) without
   the activation. The activation's time is logged when it comes ("its app in front N ms after its window came in").
2. The engine's next operation (`serial`) waits for that activation to end before it starts (`fronting`). Two quick
   switches never have their activations overtake each other: the last app asked is the one in front, as before.
3. When the retire fails (the window shown before stays), the new window is moved back out of sight only once its
   activation is over. A window is never moved away while macOS raises it.
4. The window-order check after the activation (`orderChecks`, the first five switches of a run) is gone. It only
   checked the old ordering, which no longer holds.

Swift test: host-behaviour-tests "a switch's time". It checks that the switch is said shown before the app's
activation (a slow `activateLag`), that the activation still happens and its app ends in front, and that a switch right
after another starts only after the one before's activation ended.
