# Windows' Chrome and Edge hosting checked on the PC with a throwaway Edge (`test/windows-unverified-chromium`, 2026-12-04)

- **Made e2e checks** (docs/windows/UNVERIFIED.md, "Chrome and Edge for the hosted design"): the covered route followed
  through Margin's window maximized and restored, read by points (`WindowFromPoint`: the window's middle its own, the
  strip over its band Margin's); a switch from a covered Edge item to an app (the strip's point the app's); two items
  asked at once (each its own popup, one page of Edge's per address); five tabs a page opens one right after another
  (five items).
- **Edge's popup blocker:** a page gets one `window.open` per user gesture, so "many tabs at once" is checked as five
  gestures back to back (what a real page can do), not one script opening five.
- **Margin starting Edge itself can't be checked on a throwaway:** the test's copy is unpacked, loaded with
  `--load-extension`, and Edge disables it at its profile's next start (`disable_reasons` 1 << 24 in Secure
  Preferences; developer mode on changes nothing; seen with a fresh throwaway folder of its own, outside Margin). Only a
  profile's first start loads it, and the run's Edge already made that start. The starter's items stay for a person to
  check, in their own Edge and Chrome with Margin's copy installed; 2026-12-01's "seen" was a first start.
- **Chrome** isn't used by the checks (throwaway Edge only); its items stay for a person to check.
