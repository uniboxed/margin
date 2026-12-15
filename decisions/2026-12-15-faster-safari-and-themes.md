# Overlap Safari launch with full-screen entry and shorten theme switches (`feat/arcadia-library`, 2026-12-15)

This extends [process placement](2026-12-14-process-placement.md) and changes the momentum
limit in [swipe transitions](2026-12-11-swipe-transition.md).

## Safari

One launch on macOS 27.3 restored tabs but had no extension connection after 20 seconds.
On a retry the open-tab repair took 3.1 seconds and the connection came at 4.8 seconds.
A newly created Safari window then spent six seconds waiting for a full-screen tile.
The system retired a Space just after that window appeared. The logs alone cannot establish
why the extension missed its first start or which Space the window initially occupied.

On the process placement path, only a resumed Safari tab may start an absent Safari hidden
during Margin's first full-screen animation. The normal request still owns its window.
The engine serializes those calls, matches the process and launch date, and releases an
unused launch when the resume ends. Existing sessions, held modifiers, local pages, disabled
preparation and windowed launches skip this overlap. No browser stays ready between launches.

Leave a valid app registration alone. Retain the repair for missing registrations, stray
builds and repeated dispatch failures. If the copy has yet to connect after two seconds,
send one existing appUp request for that new, unhosted run through the existing wait.
Keep the late-link and profile safeguards. Check for restored Spaces again after closing the
restored windows within the existing time budget. If a new window loses its restored Space,
revalidate the destination, process and window before one full-screen request.

The extension gives its first connection attempt and window snapshot priority over the
open-tab repair. The repair can proceed after 1.5 seconds even if the native host never
answers. Skip enumeration when there is no saved window drawing to match. Keep the last
session read ordered and write a single final reason on shutdown.

## Theme changes

The installed log showed a 36 ms draw inside a 633 ms switch. Fade requested 560 ms.
Keep the gesture's own motion and the chosen transition. Bound residual momentum to
320 ms from lift. Active touches and slides still hold the theme. Use 180 ms for Fade,
238 ms for the critically damped card and 278 ms for Circle. Preserve the individual
effects, reduced motion, and the two frame allowance for a growing hosted page. Let the
next request interrupt a pending window wait or native reveal.

In a local off-screen WebKit comparison at 1920 × 1080, ten switches per version
alternated between the same two built-in packages with the toolbar enabled. Median
completion was 686 ms at 59bdb888 and 394 ms with these changes. The harness simulated
the native fade with its requested duration and checked toolbar alignment on each frame.
This measures the transition after the gesture, excluding live Safari and the compositor.
The real launch and interaction checks are in [TESTING.md](../TESTING.md).
