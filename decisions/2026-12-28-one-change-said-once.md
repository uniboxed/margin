# A change goes to Margin's page once, and only what's new in it (`perf/shell`, 2026-12-28)

One tab switch told Margin's page the whole sidebar two or three times: the library, the session and the settings each say
they changed, and each of those sent everything, site icons and all, to every window.

- **Gathered.** `MarginWindows.sourceChanged` only marks the windows. The state goes out as the core's call that made the
  change ends (`HostedSession.onCallOver`, before the engine's first step, which can hold the main thread), as a request of the
  page's is answered, or with the turn of the main thread, whichever is first. Not simply at the turn's end: a pick's row would
  then be drawn in front only after the engine's first Accessibility calls.
- **The numbers stay in order.** A switch's freeze, the first window's showing and the hole of a page that goes all wait for the
  last number given (`decisions/2026-12-04-host-show-one-call.md`, `app/shared/core/src/page/drawn.rs`). So a state that waits is
  sent before anything else its page is told, and before that number is read (`drawnMark`, never `core.drawnMark`).
- **The same again: not sent,** and no number taken. The space's light or dark, the window's name and its theme are still looked at.
- **Site icons apart.** They're most of the text and seldom change. The state goes without `favicons` while they're the ones the
  window has (`iconsRev`); the page keeps its own (`ui/host-app.ts`). A hello has everything. A diff of the rest isn't worth it.
- **One change in several words** (`together`: Settings opened over a page is the page hosted no more, sliding again and its
  card's state) is one message with one number, drawn once. Only `setHosting` uses it. Not a wait for the next frame in the page:
  the app holds the screen until a numbered push is drawn, and a hidden window gets no frames.
- Margin for Windows sends its state as before.
