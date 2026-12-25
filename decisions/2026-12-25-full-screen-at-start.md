# An app that goes into a full screen by itself as it starts comes up in its place all the same (`feat/windowed-trial`, 2026-12-25)

Tirth opened Apple TV: it came up outside Margin, its welcome sheet lay over Margin, and it didn't look right. Apple TV asks for a
full screen itself as it makes its window and puts a sheet on it. Margin's log and a stand-in app that does the same gave the rest.

- **Why it took so long.** A window with a sheet on it can't leave its full screen: macOS answers that it did, and nothing happens. Margin
  asked every 1.5 s and gave up after 6. It now sees the question (Accessibility: the sheet's own frame), waits as long as the
  person takes, and goes on at once when it's answered.
- **Why all of it was seen.** macOS draws the way in and out of a full screen, and the slide to one, over every window, whatever its level
  (30 kinds of window tried). But a window that isn't in view leaves in 0.1 s with nothing drawn. So Margin's Desktop is shown
  first, then the window leaves behind it. The two slides that are left are behind the held screen Margin already has for splits (1.7 s at
  most, no new private call), the rest behind a picture of Margin's own window, for which no Screen Recording is needed.
- **The sheet is seen in Margin.** The picture has a hole where the sheet is. A press anywhere else on it goes to Margin's window: picking
  another row leaves the question where it is, and picking the app again brings it back. Going to another app takes the picture away at
  once, and the question is there again with Margin. The picture is taken as the app's first window appears: once macOS slides it
  comes out cut at the slide's edge.
- **The keys.** macOS puts another app in front as a full screen goes. That counted as the person having gone there, so Apple TV came up
  without the keyboard. Under the picture it no longer does, unless ⌘ was used.
- **Remembered.** The way in starts before Margin can know of it, so the apps that do this are remembered. Any other app is seen going
  into its full screen the first time, for about half a second, and not after that. Forgotten only after five ordinary starts in a row:
  the real Apple TV did it at one start and not at the next. It always counts as one, at up to 0.8 s more behind the loader.
- **Left alone:** an app that goes into a full screen later than 2 s after its start. That's the person's, a film's own button.
- **On the real screen** (the stand-in, filmed): loader, sheet over Margin, loader, the app in its place, no slide in any frame; without
  the sheet 1.9 s from the click, of which the app's own way in is 0.7. Also tried: a second sheet once it's in, another row
  picked and back, another app and back, Margin quit and opened with the question up. The real Apple TV came up in its place
  in 1.7 s, that time without a full screen. Not tried: Apple TV's own sheet again, a second display.
