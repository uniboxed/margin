# Keep Safari's startup questions with their windows (`feat/arcadia-library`, 2026-12-15)

This extends [Safari startup and theme switches](2026-12-15-faster-safari-and-themes.md).

In one timed launch on macOS 27.3 the Safari process started 0.86 s after opening Margin.
The extension connected at 4.09 s. Safari restored four tabs in one window. While Margin
was closing that window, Safari raised a website access question for the extension.
Accessibility reported a modal dialog, but its window had no Space and no visible panel.
Margin declined to move the new window and closed it. The run never produced a usable tab.
The timing alone cannot identify which operation triggered the question.

The shell now forwards the real window server's Space lists through its deferred engine.
Make those operations explicit on each engine so missing forwarding fails the build.
Both paths that close restored windows check the launch, extension connection, window
ownership and dialog state before each close. Leave the window alone when a check fails.

For the first main window of a Safari launch Margin owns, check for questions after
linking and after requesting a window. Only a foreground request may bring Safari forward.
Give a visible panel the existing time for an answer. Stop early if no panel appears.
An unanswered question stays with Safari. Release the launch and any new window from
hosting, keep it excluded from cleanup and tell the requesting window what happened.
Margin never selects a permission or changes a site setting.

The linked Safari extension skips page repair and direct page messages for windows the
app first reports as outside Margin. The saved link state still reaches those pages.
Repair the active page when its window becomes hosted. Skipping all repair before a
positive reply broke updates with an older host that never sends window bindings.
Allow one settling interval for the first reply in background repair only, then retain
the existing fallback for those hosts. Startup and tab selection do not wait for repair.

The simulated window manager covers visible, hidden and interrupted prompts. The WebKit
scenarios cover extension updates, draft preservation and a separate browser window.
The signed correction still needs the [live checks](../TESTING.md) on a fresh launch.
