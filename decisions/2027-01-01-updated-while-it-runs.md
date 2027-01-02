# An update put in place under a running Margin starts the new one by itself (`feat/margin-0-2-1`, 2027-01-01)

Sparkle looks once whether Margin runs, just after it has unpacked a new version. macOS 27 can leave a running app out of its list for an instant while other apps start: 22 of 1,257 looks on a very busy Mac, none of 377 on one at rest. Margin is taken for gone then. The new version goes in under it at once, and Margin is asked to quit. Somebody who had pressed nothing either got "Quit Margin?" out of nowhere, or Margin was simply gone.

- **Margin knows that quit** by the program that sent it: the updater inside its own app. Sparkle also says so to Margin itself, for when that program has ended before Margin comes to look.
- **It's a quit for another build,** like one after the install script: no question, every window back on its space, and the new one started by the old one once it's whole.
- **Turned down:** holding the quit off until Margin is closed (its pages would then be the new version's, drawn by the old one's code), and a change to Sparkle itself (a copy of our own to keep up with).
- **Checked** with a stand-in for Margin and an updater made to miss the running app each time: 12 of 12 times the new version came up by
  itself. By chance it's rare (0 of 224 updates at once), so whenever it happens in the update test, the same is asked there.

How it works: `docs/UPDATES.md` "Parts", `app/platforms/macos/updates/UpdateSwap.swift`.
