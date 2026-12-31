# The browsers' own title bar is out of the page, not only painted over (`feat/arcadia-library`, 2026-12-31)

Tirth, of Hide Toolbar: "we are just covering safari/chrome/etc browsers's top toolbar", "i need you to research on removing teh toolbar
not just hiding it", with an external screen too, and then "build it properly for all browsers and make sure to have fallback to our
current methods if the private api fails". It was said here before that macOS lets no window lie higher. That was wrong: it's
the browser's own AppKit that puts it back, and not while its edge is pulled or it's being dragged.

- **The window goes up by its title bar**, behind the black band, or past the top edge of a display without one. The page has its whole height,
  and nothing is drawn over it. How: `docs/WINDOWED-HOSTING.md`, "The title bar out of the page".
- **Safari, Chrome, Edge, Brave and Firefox alike.** Firefox needs nothing set up in its profile for it, as had been thought. Brave
  isn't on this Mac: it's Chrome's own window.
- **Public calls, two numbers aside** (the drag's beginning and end, `docs/PRIVATE-APIS.md`). They were chosen over the private way
  that did the same with fewer steps.
- **Painted over as before wherever it doesn't work**: refused, no answer, down again. Seen by the window server's own bounds each time,
  never by an error alone. Asked no more after a few, so nothing is fought over. `MarginNoLift` turns it off.
- **The screen is held for a moment as such a page is brought forward** (about 30 ms): its app has it down in between.
- **Tried** with this code on test copies of Chrome and Apple's test Safari at the top of the Mac's own screen, and of Edge and Firefox
  past its edge: brought forward, made the main window and resized 40 times each, dragged 50 steps. All of it up at the end but one:
  Chrome went down once in 40 as it was brought forward. That came 5 times in some 1,700 there, never in Edge, Safari or Firefox, and
  never in 240 switches from another app. Its cause isn't known. Margin has it painted over at once and up again a moment later.
  Not yet inside Margin on a real screen, nor on a real external one.

Set aside: a style in Firefox's profile that takes its bar away (one more thing to set up, and only Firefox), the page's window without
a title bar (only its own app can), pictures of the page (turned down before).
