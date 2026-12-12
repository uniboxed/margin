# Recheck the selection and Safari's windows before requesting a window (`perf/safari-startup`, 2026-12-11)

Continues 2026-12-11-profile-waits.md and 2026-12-10-woken-window-on-the-desktop.md. During a
profile switch, Accessibility can yield between the window server's list and the extension request.
It can also omit a window on another Space. A window appearing in that interval already existed when
Margin asked for its own, even if both windows have the same frame.

- Keep the first list, the Accessibility result and a final window server list just before the request.
  If the final read fails, retry it once. If it still fails, give up before asking the extension to
  create anything. The earlier list alone cannot rule out a late arrival. A valid empty list is
  different from an unreadable one. The normal path adds one read only on a new window request.
- Recheck the originating window's selection after waiting for the link and before requesting a window.
  A superseded open lets the next pick proceed without bringing the previous app forward. An actual
  failure while the pick is still wanted keeps the usual recovery. Release any freeze on either path.
- Once Safari has made the window, finish placing it even if the selection changed during the request.
  The next pick can park it normally. Keep the existing cleanup on failure and the matching rules for
  multiple windows that arrive after the request. No extra windows or longer timeouts.

The stand-in covers identical bounds, an unavailable list, recovery between reads, a pick during a
successful or failed link, a pick during the window read and a pick as Safari answers. This narrows
the timing gap. It doesn't establish when the two windows in the December 10 Desktop report appeared.
Leave that follow-up open until a real profile switch can be checked.
