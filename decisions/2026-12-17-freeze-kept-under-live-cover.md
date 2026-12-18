# The freeze kept under the live cover (`feat/arcadia-library`, 2026-12-17)

Part of 2026-12-17 "live page on screen cover" is withdrawn.

## What happened

On the real Mac (27.3, 20:21–20:27), Tirth saw apps slide, or come over Margin, then settle in its page area. This
happened with Freeform, App Store, Music and Warp.

- **The freeze was let go for the cover.** The log says "the freeze let go for the screen's cover, Margin's page live
  on it" the moment the cover went up (Freeform 20:27:12.275, App Store 20:27:23.032). Each one's whole entry then ran
  unfrozen, 2.2–2.3 s.
- **Music was never frozen.** Its cover was up from its activation, so its 740 ms entry ran with no freeze at all.
- **Those entries change Space three times:**
  - to the app's Desktop, to bring a fresh document to the front (System Settings was in front there, 20:27:12.323);
  - to the app's own full-screen Space;
  - back to Margin's Space.
- **The cover alone doesn't hold that still.** macOS draws a window going into full screen, and the moves between
  Spaces, over the cover. There's also a race: the freeze was let go within 5 ms of the cover's panel being ordered
  in, before the cover was surely on the screen.

A picture on the cover went through a test: a web view added to the cover's view doesn't wipe the picture.

## Decision

- **The freeze is taken and held as it was before the live page:** from the window's entry, under the cover, to its
  end. It's no longer let go or skipped for a live cover (`freezeVirtual`, `screenCoverLive` removed). The steps that
  need the screen held read the freeze again.
- **The live page stays on the cover.** The theme's loader moves while the app starts, waits for its first window
  (up to 6 s) and is activated. It's held still only while the window changes Space, usually 0.5–1.5 s.
- **Unchanged from 2026-12-17 "cover until drawn and first window":** the non-opaque cover, the cover held to the first
  window, the page's drawing waited for before the cover goes, and Safari's ask covered.

## Checks

- **A launch, Open in Margin and a staged launch**: under the cover, the screen is frozen while the window goes in,
  placed in Margin's Space, with covers `[true, false]` and nothing frozen at the end. With the freeze skipped for the
  live cover (the build Tirth saw), all three fail.
