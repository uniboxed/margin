# Give Settings the page while the outgoing window parks (`feat/arcadia-library`, 2026-12-12)

On this Mac the window logged Settings being selected 17–35 ms before it stopped hosting the previous
window in a run of repeated switches. The form was local, but it could only draw after that second event.

- Once the session accepts the local target, name Settings first, then return the page area and input to
  Margin. Park the old window as usual on the serial queue. Other windows keep their pages. A switch
  superseded before its turn never takes the page.
- The host remembers the local page name while covered. The hosting change draws the form and toolbar
  together, saving a redundant render in each direction. No extra web view, hidden form, cache or polling.
- A theme waiting for the next hosted window or its larger frame can proceed when Settings owns the
  page. Skip the browser resize handshake for Settings. Keep the requested theme and the existing swipe
  settling rules so a gesture in progress keeps its sidebar.

The session tests pause parking, reverse the switch and exercise a second window. The Mac window test
delivers Settings during a pending frame wait and checks it ends before a timer can fire. The adapter
test counts renders. The real-screen check is in TESTING.md.

In two off-screen WebKit runs per version with a simulated 25 ms park, the median time to the next
animation frame with the form and address laid out was 33 ms before and 16 ms after. A forced theme
wait with no incoming window took 375–376 ms before and 52 ms after. Over 30 round trips in each run,
Chromium renderer task time went from 409–413 to 316–323 ms and the JavaScript heap after collection
stayed near 5.3 MiB. These fixtures measure the overlay. Live Safari timing and whole-app resource use
still need a check on screen.
