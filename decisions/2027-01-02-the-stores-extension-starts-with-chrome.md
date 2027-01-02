# The store's extension starts with the browser, window or not (`fix/chrome-wakes-margin`, 2027-01-02)

Margin starts Chrome, Edge and Brave with no window and waits for its extension to link. Nothing happens in a browser started that way that would start an extension's background, unless the extension listens for the start itself, and Chrome's copy didn't. So with Margin from the Chrome Web Store, no page opened: "Chrome didn't answer", after 30 seconds. It was found on a clean Mac on the day the store's first working version went live.

- **It listens for the start** (`runtime.onStartup`), as Firefox's copy always has: `listensForStart`, `extension/engines/chromium/capabilities.ts`. Its background runs 0.3 s after the browser starts.
- **Why no test showed it:** Chrome starts the background of an extension loaded from a folder at every start, as if it had just been installed. Every test, and everybody who tried Margin in Chrome, had it from a folder.
- **A test with the extension as the store gives it** (packed, no key, the browser started with no window): `tests/e2e/chromium-start.test.ts`. It fails without the change.
- **The store is offered from 0.2.2 on** (`STORE_FROM`), and the folder until Google has approved that one. Who has 0.2.0 or 0.2.1 from the store gets the newer one from there.
- **Turned down:** the browser started with a window for the older copies to notice. It would flash up, or come back with yesterday's tabs, to help versions the store replaces by itself.
