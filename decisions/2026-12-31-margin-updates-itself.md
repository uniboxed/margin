# Margin updates itself: in by itself, in place at the next quit (`feat/app-updates`, 2026-12-31)

Until now a new version had to be downloaded and dragged into Applications. 0.1.0 can't do better, so its people download 0.2.0 by hand once; from there on Margin does it. How it works: `docs/UPDATES.md`.

- **Sparkle does the download and the swap** (2.11.2, pinned by its checksum), since it's been doing exactly that on Macs for years, and a swap that goes wrong leaves somebody without the app. Everything seen is Margin's own: Sparkle's
  windows never come up. When to look, what may come and what is said are margin-core's, so Windows can use them. Its XPC services are taken out, as only sandboxed apps need them.
- **In place at the next quit, whatever the person answers.** Margin never restarts by itself and never asks twice for a version. "Later" is no "no": the version waits and is there the next time Margin starts.
- **Two signatures.** Sparkle takes an app whose archive is signed with the update key, whoever signed the app. Margin also asks that it meets the running app's own signing requirement. A leaked key alone can't put another app in Margin's
  place, and macOS keeps Accessibility for one that passes. The feed is signed too, and one that isn't is refused, always.
- **Our own address for the feed,** `updates.margin.style`: it can't change once a version is out that asks there, and a repository can be renamed or moved. It hands on a file from the `updates` branch, writes nothing down, and passes on
  nothing about who asks. The branch's file is asked for itself when the address isn't there.
- **Nightlies are `<last stable>.<commits since>`,** `0.2.0.14`: browsers want numbers and dots, no `-nightly`. Counted from the last stable version, so the number is there without anybody choosing the next one.
- **Never an older version.** From Nightly back to Stable, Margin waits for a stable one that's newer. An older Margin may not know what a newer one wrote into the library.
- **A copy that can't be replaced where it is** (a disk image, a download not moved yet) offers to move itself to Applications. A build made here never updates: it isn't one Margin gave out.
- **A restart brings back every window** on its space, on a Desktop of its own; the one used last comes last and shows again what it showed. The others wait on their space with nothing opened, so that nothing the person didn't ask for starts.
  Before, any quit for a new build brought back one window. An ordinary quit still does.
- **margin-helper is put right after an update.** macOS notes where an app that asks about its login items runs from. An installer that moves the running Margin aside, puts the new one there and deletes the old one leaves the helper with
  a place that's gone: launchd tried to start it every 10 s for days on one Mac (`78: EX_CONFIG`). Margin's own update waits for the quit first, so it doesn't cause this. Each start asks whether the helper is still known, once more a
  minute later (an installer's last steps come after the start), and adds it again if not. Never when the person turned it off. macOS may also know nothing of the helper any more, with launchd alone still trying (a real Mac, the same day): launchd's own is ended then, and it's added anew. Proven with a stand-in and the real helper: lost by such an install, running again after the next start
  (`npm run test:updates -- helper`).
- **The sidebar's card asks one thing, "Restart to Update".** Beside it an "i" with what's new in that version, on Margin's website, and a cross that puts the card away for now. How versions come isn't asked there: it's chosen once, in Settings, and downloading by
  itself is on from the start. "For now" is a day: many people never quit Margin, and a version that's never spoken of again would never get in place. The notice at the start is still said once.
  The card was drawn before anything stood behind it: half of the 31 themes dimmed its buttons and one laid its player over them. Every button in it looks and answers like each theme's others now (`tests/theme/update-card.test.ts`).

**Found by the tests:** Move to Applications quit from inside a job of the main queue. A quit waits for that same queue, so Margin would have hung there. It quits from the run loop now, as everything else does.
