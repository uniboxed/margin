# Wait for the last pinch before checking picture-in-picture controls (`feat/page-toolbar`, 2026-12-11)

The toolbar PR's Chromium run recorded a size change among the button actions. The test was accepting any
earlier width of at least 400, including one from the much larger pinch on the second display. The box can
reach its rounded width before the page receives its final size. Record the action count before ending the
pinch and wait for its own 400-point width in device pixels. The exact button sequence and production
motion stay unchanged. The test passed in both WebKit and Chromium with the workspace controls included.
