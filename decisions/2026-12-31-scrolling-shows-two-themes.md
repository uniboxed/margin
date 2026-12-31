# On the homepage one swipe is one step, and the first two after the window bring a theme each (`feat/website-launch`, 2026-12-31)

Supersedes "Scrolling never changes the theme" in `2026-12-31-a-shorter-homepage.md`. The maintainer tried the page and
found that a first swipe ended a little past the window's top, that nobody would learn from scrolling that the themes
change, and that the window was smaller than it could be.

- **A swipe from the first screen ends with the window in its place,** heading and all, slow or hard. Then two swipes bring
  the next two themes, and the page goes on. A really hard one goes through all of it. Up again it's the same way back.
- **Nothing is held back and nothing snaps.** What stays on screen is sticky, the page behind it is made longer while a
  swipe runs on, and once all is still it has its old length and place again, without anything to see. Snapping
  (`scroll-snap`) and stopping the wheel were looked at first: they stop a swipe in a different way in each browser.
- **Whoever has chosen a theme isn't given another one.** The dial, a swipe over the sidebar and a click count as choosing.
- **The dial never goes past where it ends.** It and the page share one way of telling one swipe from the next
  (`scripts/pushes.js`), checked against recorded trackpads, also with a page too busy to hear them in time.
- **Reduced motion:** no themes on the way, and nothing stays longer than it's scrolled.
- **The layers of the first screen** are larger, lean a little after the mouse and turn when dragged. Their names are drawn
  from the same numbers, so they can't be left behind.
- **"Enter Full Page" makes the demo fill the browser's window,** sidebar and all. In Margin it hides the sidebar; on a
  website that would only take away what there is to try. Two lines of the interface are changed while the site is built
  (`tools/app.ts`), the app's own files aren't.
- **The ending is back:** the last words inside the eclipse. They only show once it's there.
- **`/features/`:** the frame with its strip of sky stands still and the page goes on scrolling behind it, as the browser's
  own page, so the space bar, find and links work as anywhere.
