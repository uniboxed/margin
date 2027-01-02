# Keep the window buttons out of the first full-screen slide (`feat/arcadia-library`, 2026-12-14)

- This updates the first reveal in `2026-12-05-faster-start.md`. The three dots were reported at the
  position of the native close, minimize and zoom buttons. On two launches the page measured a
  windowed layout at the final size, switched to full screen and took another 70 and 71 ms after
  entry to reveal. The window was transparent during that wait.
- Hide the native controls before the first full-screen request. Restore the buttons hidden by Margin
  with the page, including the windowed fallback. Leave a regular windowed launch alone.
- Give the theme the destination mode from its first load. AppKit still decides when the Space is
  ready for hosting. Once the invisible window is ordered at the display's full-screen size, the
  existing panel can ask WebKit for the same numbered draw during the slide. Reuse it only if
  acknowledged, current and still at the correct size on entry. Otherwise use the post-entry draw
  and its original deadline. No new windows, screen captures, polling or warm process.
- The off-display test window can have its animation frames suspended. The first check waiting for
  those frames timed out. The tests now use WebKit's actual layout and control the draw receipt,
  including an old size, delayed entry and a refused entry followed by a successful retry.
- On one such retry the window server reported the new backdrop at the parent's raised level.
  Reapply its requested level once after an unsafe read and require confirmation that it is below
  the apps. A second unsafe or missing reading still removes it. A normal attachment uses one read.
- A real launch still needs visual confirmation. The OS controls the Space animation and can show
  black until the page is ready. The startup trace records when the draw during the slide was used.
