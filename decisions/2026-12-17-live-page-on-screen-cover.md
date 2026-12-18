# Margin's live page on the screen's cover, in the freeze's place (`feat/arcadia-library`, 2026-12-17)

## What happened

Opening an app, the loader looked stuck for a moment before the app showed (Tirth, the real Mac, 27.3). Two things
held it still:

- **The freeze.** The window server holds every frame still while the app's window moves into Margin's Space. That
  usually takes 0.4–0.6 s, and the freezer's watchdog ends it at 1.7 s at the latest.
- **The screen's cover.** It's a picture of Margin's windows over every Space, so macOS's slide to the app's own Space
  isn't seen. Being a picture, its loader doesn't move. Since the staged-launch fix (2026-12-17 "staged launch covered
  from launch"), a staged launch is covered for up to 2 s.

A loader drawn natively on the cover was turned down: it would look the same in every theme.

## Decision

- **Margin's page is lent to the cover while it's up** (MarginWindowController `lendPage`, MarginWindows
  `screenCover`).
  - It's the same web view, moved to the cover at the same place on the screen, over the picture. It isn't drawn
    again or loaded again, so the theme's own loader goes on from where it was.
  - The cover stays put over every Space, so the page goes on drawing while macOS changes Space under it.
  - The picture stays under the page for any frame it doesn't draw.
  - Presses on the cover are still the cover's own. Nothing under it, the page included, is meant to be pressed then.
- **No freeze while the live cover is up** (HostEngine `holdFreeze`, `screenHeld`).
  - The freeze's holds are held by the cover instead (`freezeVirtual`). The steps that need the screen held take the
    live cover as held.
  - A freeze already held when the cover goes up is let go once the cover is over the screen.
  - As the cover goes, the screen is frozen again for any holds left, and the page goes back under that freeze.
- **The page goes back as the cover goes**, whatever lets it go: its last hold, its 40 s cap, or the window closing.
  - It's put back in its panel, on top, at its size.
  - The cover's panel goes 0.05 s later, so the window never shows a frame without the page.
  - Asked again in those 0.05 s, the cover stays and the page is lent again.
- **Not lent** while the page is out of its window (hidden 30 s), before it's ready, or while a hosted window shows
  through its page area (no cover is taken then, as before). The page isn't taken out of its window while it's lent.
- **The per-app record of apps that open into their own Space is dropped.** It was only meant to keep the still
  picture short. With the page live, a staged launch stays covered from its launch.

## Also

- The app's e2e suite still called the native document panel that `433ae30f` removed (`prepareNativePanel`,
  `documentSpace`), so it no longer built. Those checks went with the route they checked.

## Checks

- **The engine, with a live cover** (a launch, Open in Margin, a staged launch): never frozen while the cover is up,
  placed in Margin's Space, the covers `[true, false]`, nothing frozen at the end. With the live hold switched off,
  all three fail.
- **Where the page goes:** the same place on the screen, on a display left of the main one too.
- **The window (e2e, CI):**
  - Lent, the web view is on the cover at the panel's place and size, and it's lent only once.
  - Back, it's in its panel, on top, at its size.
  - It's the same page throughout (a mark set before lending is still there), never loaded again.
- **Not checkable here:** how the move looks on the real screen. That's for Tirth's look after the install.
