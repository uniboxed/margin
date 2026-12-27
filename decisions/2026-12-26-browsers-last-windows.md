# A browser set to go on where it was (`feat/firefox`, 2026-12-26)

Chrome and Edge with "Continue where you left off" put the person's last tabs into the first ordinary window made in a run, whoever makes it. For an extension's panel Margin makes one, round the page's tab
(`hostToolbar`). So the first press in a run brought all their tabs into Margin's window, over the page.

**The browser opens them itself first, where they were.** Before the first such window of a run Margin reads from the profile's files whether it's set so (`ChromiumExtensions.opensLast`; in either of its two files),
asks the copy whether an ordinary window is there (`hostOrdinaryWindow`), and if not presses the browser's own New Window in its menu. The person's windows open as they do by themselves, on their Desktop. The copy
says when they're all there, and the panel opens over the page as at any other time.

- Once per run, and only with that setting. Otherwise nothing is made.
- The page's own window is known by being the one made last, for one of the person's that lands in the same place (`newWindow`).
- Firefox's setting of that kind is seen to by its copy (2026-12-26-browsers-own-pages.md).

Tried with Chrome for Testing 159 and Edge 159, an empty profile each with two windows left from the run before: they were in their own windows, the saved session whole, the page back in its place.

## Left

- That first press takes a second or so longer, with many tabs more.
