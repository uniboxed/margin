# Keep the command bar and drag targets steady while input changes (`feat/arcadia-library`, 2026-12-13)

The original drag lost sidebar hover during pointer capture. The Clear label disappeared and
the rule next to it changed width. Keep both in place through capture, make Clear inert during
a drag, and only move the insertion line when its destination changes. Extend the pointer targets
through the five-point row gaps outside a drag. Keep the visible rows and drag coordinates as drawn.

During rapid edits the measured command bar went from 326 to 176 points and back to 326 as the
engine replied. Remove mismatched actions immediately. During an edit, reserve at most the last
five visible rows for up to 150 ms while suggestions can still arrive. Release the space on a full
answer, on closing or changing scope, or at the deadline. A slow reply can still grow the list.
Keep a deliberate choice by identity, including a search term that changes position. A new edit
returns to the top. Respect marked text and the caret and reject superseded local requests, even
when the same letters come back after a backspace.

Reuse the unchanged UI model on edits and search or history replies. The creation button already
knows whether its menu is open. Use that value to rotate the plus and expose its expanded state.
Searching the whole window for an open creation menu during list mutations was expensive in
Chromium. In the Mac overlay, only recheck native hover after events that could change it.
The display link still paces motion while the hosted app has focus. Menus, hints and result rows
can now use the same changes of pointer target. No new frame loop or idle polling.

Used the supplied captures, earlier UI measurements and the local 1.176.1 reference. A read-only
catalog check of the installed 1.177.0 build found 48 catalogs. Of 45 comparable files, 33 had the
same digest and 12 changed, including the address input. These files establish available artwork
and motion examples, not exact live timing. Chose a 550 ms dwell for inline help. Show actual
shortcut settings when the host provides them. The update panel needs a positive availability
signal, which no production updater sends yet. The two extra developer tools, unavailable site
actions, and Case, Zap and Code in the compact Boost editor are disabled. The font grid uses a
fixed set of local font stacks. It neither enumerates fonts nor downloads them.

Checked isolated light and dark WebKit and Chromium windows. The rapid edit fixture held at 326
points through each letter of `github` with four replies per query. A separate local comparison
against `f2e6b9ac` used 170 rendered tabs. Each run took 14 timed batches after two warmups,
typing the six prefixes four times per batch and reading the list height after each edit.
Ran the old, new, new and old builds in order. Median scripting and forced layout time per edit
was 1.38 and 1.08 ms in WebKit, 2.28–2.30 and 0.83 ms in Chromium. The fixture excludes network,
native messaging, screen presentation and sustained resource use. Check the installed app on a
physical high-refresh display separately as described in [TESTING.md](../TESTING.md).

In a second isolated Chromium run, opened, typed the six prefixes and closed the palette 120
times. After garbage collection at 10, 30, 60, 90 and 120 cycles, node and listener counts were
constant within each build. The new build held 27 more live elements and 11 more listeners in
this fixture. At 120 cycles the JS heap was 5.85 MiB in each build, rounded to two decimals.
This check does not cover native windows, WebKit process memory or GPU resources.
