# The next space comes in in its own theme (`feat/arcadia-details`, 2026-12-27)

Tirth: "switching between 2 space with different theme is not as smooth as switching between one arcadia to another arcadia
theme, i want the same smoothness in every theme regardless of where i am switching".

**Its fade is gone the same day** ([the next space is one solid window](2026-12-27-the-next-space-is-one-solid-window.md)): what's
below about a drawing made ahead, compared with what comes after, holds; how it moves is written there.

**Why it wasn't.** The slide was drawn by the theme on screen, the next space in that theme too. Only once it had landed did
the other theme come: a wait for the fingers, a picture of the old theme over the window, the new one read and drawn, then its
own transition. Two motions one after the other, about a second.

**Decided:**

- **One slide, the next space in its own theme from the first frame** (`app/shared/ui/next-space.ts`). A still drawing of the
  whole window in that theme, made by the same code as the page's own (`createRuntime`, `still`), lies hidden over the page. In
  the slide its list moves beside the one shown, and all of it fades in with the fingers, whole by two thirds of the way. It
  isn't a picture of anything: it's the theme drawn, up to date at the touch.
- **It is exactly what comes after.** Landed, it stays in front until the page has drawn that theme under it, then goes, unseen.
  The tests compare both pictures for all 18 themes, in light, in dark and from one to the other, in both engines.
- **In its space's own light or dark.** The window takes a space's light or dark as it's switched to, so the drawing has its own
  until then: the theme's CSS with what asks for the page's answered (`scheme-css.ts`).
- **The page's own drawing goes out of sight once the next is whole and the app has switched to its space**, or a theme with a bar over the
  page showed through another's page area; any sooner, the window's bare ground was seen where Settings had been.
- **What's in the page area stays until the next space's own is there.** The drawing is open where both spaces have a window (each pane of
  a split by itself), so the line between two panes fades with the rest; a space with nothing in front keeps the windows shown, as the app
  does. The app's own colour between panes follows as the slide lands.
- **Its windows are placed once.** The request for a space carries the page area it has in its own theme (`setSpace` with `layout`,
  Margin.app's page to its window only), said to be for a hosted window, the only one the app places one at. It's sent once the next theme
  is as good as in; for a split as the slide lands, since the app holds the whole screen still while it lays one out, and the slide stood
  still with it.
- **What covers a window's title bar and buttons stays a tenth of a second after the last window goes** (`MarginWindowController.leave`): the
  window is on the screen a frame or two longer, and its three buttons were seen there.
- **Clicks and keys slide too**, faded in over 180 ms.
- **What it costs.** At most two drawings kept, for the spaces beside the one shown, and only where the theme is another; four themes
  kept read. Made while nothing goes on; hidden they aren't drawn and run nothing.
- **"With the slide" is the transition's default now** (`spaceTransition: fade`). The others in Settings › Appearance (the circle and the
  effects) are as they were: they play after the slide, by design. So is a switch with less motion asked for.
- Margin's own windows only: a browser page's overlay has one theme. On Windows the app doesn't give a theme ahead yet, so a switch
  there is as before.

Also found: a swipe caught on its way and swiped back before the app had answered brought in an empty list, with one theme too. The
neighbour's drawing followed the tab being switched to, not the space it was made for.

Tests: tests/theme/next-space.test.ts, tests/next-space.test.ts, tests/host-materials.test.ts, tools/app-tests/e2e-hosted.swift (the page
area with the request). Seen on the real screen, frame by frame: an app's page, Settings, a split and an empty space sliding into one another
in other themes; by click, and with the sidebar hidden, from a page to Settings to a split; a swipe turned back; three in a run.
