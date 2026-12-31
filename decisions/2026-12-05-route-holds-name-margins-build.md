# A hosted app's step down names the build of Margin that made it (`fix/route-holds-margin-build`, 2026-12-05)

Seen on a real Mac (2026-12-05): a test build of the quick window made Margin adopt one of the person's Safari profile's
windows again and again; the loop guard stepped that profile down from tiles to members ("adopt 148902 3 times within
5 s") and routes.json kept it for Safari 27.2. The members route then failed for that profile (its window not found,
its full screen failed, Safari quit and started again) on every build after, though the fault was Margin's, not
Safari's. Cleared by hand (routes.json backed up first).

- **The rule (margin-core host/routes.rs):** a hold names the build of Margin that made it (`Held.margin`). Routes loaded
  by another build drop the holds it didn't make (`Routes::loaded_by`), so the app tries its best route again; the
  same build keeps them. Holds saved before they named a build are tried again once.
- **A build of Margin (the Mac's `HostCore.marginBuild`):** its version, its build and when its executable was made,
  since a local build keeps the version. `loadRoutes` is called even with no routes.json yet, so the first hold names
  this build.
- **Still kept per app version**, as before: a new version of the app tries its best route again.
- **Not changed:** docked.json and minimums.json (what an app needs or measures, not a step down from a fault).
- **Left for later (decisions/follow-ups.md):** the members route failing for a Safari profile (its window "not listed
  by the window server", full screen failed within 6 s, Safari quit by the failed open); a stepped-down profile should
  still be hosted.
