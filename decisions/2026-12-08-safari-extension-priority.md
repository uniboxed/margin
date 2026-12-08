# Safari 27.2 runs Margin's extension at background priority: no fix of Margin's own, the WebKit bug report updated (`docs/webkit-bug-evidence`, 2026-12-08)

**What Tirth saw.** "Loading Safari and this tab" for several seconds on a switch to a Safari tab, though Safari was
open and its window ready.

**What it is.** The bug found on 2026-11-24 (`docs/LINK-RESILIENCE.md` §4), now pinned down further from Safari's own
log (`process == "Safari" AND category == "ProcessSuspension"`):
- **The activity is lost at start.** At Safari's start WebKit takes the "Web Extension background content" foreground
  activity once per profile. Neither lands on the process that hosts a background page: one throttler never connects,
  the other is invalidated 0 ms later.
- **The background pages stay at background priority.** Their processes sit at assertion type 1 (Background) from a
  second after start, for good: `ps -o pri` read 4 an hour later, against 31 for a normal process.
- **Safari's windows make no difference.** One late request was sent with a Safari window of that profile as the
  last thing shown (the Nov 24 note that a visible window seemed to help doesn't hold).
- **Nothing after the start raises it.** In Safari's log, no tab switch, extension event or API call took an activity
  on that process.

So the extension gets almost no CPU when the Mac is busy, and Margin's requests are read late. That day's late reads
all lined up with load:
- 55.8 s and 6.0 s twice, during CI runs on the same Mac;
- 2.6–2.8 s just after Safari started;
- 5.1 s after 8.6 s of held-key switching between apps.

Idle, the same requests are read in under 100 ms.

**Decided.**
- **No change to Margin for this.** A process's priority is Safari's to set. Margin has no permission-free way to
  raise it, and the extension has nothing that does. The link-resilience rules (2026-11-24) already keep Margin from
  getting stuck, and the loader shows meanwhile.
- **The WebKit bug report updated** with the new evidence (`docs/LINK-RESILIENCE.md` §4). Tirth files it.
- **Tracked in issue #175,** with the evidence, the checks for each new Safari release, and two optional steps that
  wait for Tirth's call:
  - test whether Margin's own extension page in a tab shares and lifts the background page's process;
  - run CI's Mac jobs at background priority (a slower CI against fewer stalls while the Mac is in use).
- **Less load from Margin itself.** #174, the cheaper tab-switch work, leaves the extension more CPU during fast
  switching.
