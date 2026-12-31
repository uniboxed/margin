# Margin needs macOS 27 or later, on a Mac with Apple silicon (`chore/release-0-2-0`, 2026-12-31)

From 0.2.0 on Margin.app opens on macOS 27.0 and later only, and is built for Apple silicon alone. 0.1.0 opened on macOS 14
and on Intel Macs.

- **Why.** What Margin is now, pages and apps inside its own window, works from macOS 27 on. Before that the window came up
  and pages opened in the browser beside it: somebody new would have taken that for a fault. macOS 27 itself runs on Apple
  silicon only, so the half of every program for Intel could never be used.
- **One place says it:** `scripts/mac-target.sh`. The app and its extension, the Rust linked into it, the browsers' connector,
  the helper, the Xcode project, the release's check and the test app all read it. The release build fails if a program in
  the app is for another kind of Mac, asks for another macOS, or if that file no longer says 27.0 and arm64: then the words
  people read have to change too.
- **The Swift checks compile for that macOS,** not for the building Mac's own (`tools/app-tests/run.sh`), so a call that only
  27.3 has, and isn't asked for first, fails there and not in the release build.
- **A fork's pull request** runs on GitHub's Macs with Xcode 27 (`xcode-27`), as the release does: `macos-latest` is an
  older macOS with an older Xcode, and Margin neither builds nor starts there.
- **Not taken out yet:** the app's own code for older systems (`follow-ups.md`). It does nothing on macOS 27, and the days
  before a release are the wrong ones to touch it.
- **0.1.0 stays on its release page** for anyone on an older Mac. The notes and README say so in one line.

Replaces what 2026-12-31-release-0-2-0.md said about macOS 14.
