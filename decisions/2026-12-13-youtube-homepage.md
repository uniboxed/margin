# Open the YouTube homepage directly in hosted Safari tabs (`feat/arcadia-library`, 2026-12-13)

Entering `youtube.com` in the palette opened a hosted tab. Safari's log showed a cached redirect,
a service worker returning HTTP 200 with `text/html`, then the main navigation converted to a
download. A later visit reached the homepage successfully. The log establishes what happened on
that load and leaves the reason for Safari's download decision open.

The Safari extension sends the plain HTTP or HTTPS homepage straight to
`https://www.youtube.com/` for the app's tab creation, navigation and page-window requests.
The first show and the new window must agree even before the browser reports a URL. Do this at
the engine boundary so search, displayed addresses, history, other engines and normal downloads
keep their existing behavior. Pass through paths, queries, fragments, ports and other hosts.
No extra network request, background task, permission or browsing-data change.

Tests check the calls to the browser, first-tab reuse and the Chromium build. With the built
extension in the off-screen WebKit host and a temporary nonpersistent store, the live HTML page
loaded both on first show and after navigating away and back. A repeat in the affected Safari
profile remains in TESTING.md. The original HTML file was left in place.
