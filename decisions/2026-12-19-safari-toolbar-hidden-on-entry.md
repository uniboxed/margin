# An ordinary Safari window can lose its toolbar for good if Safari's own toolbar toggle runs while it enters full screen (`feat/arcadia-library`, 2026-12-19)

This follows [Only a Safari popup window is free of a toolbar in full screen](2026-12-19-safari-popups-no-toolbar.md). The question was whether a normal window, with its tabs, can be free of a toolbar in full screen. A toolbar that is only auto-hidden doesn't count. Tested on macOS 27.3 (Safari 27.3), outside Margin, with Safari launched with Margin's arguments.

## Why it works

- **Popups.** A popup is an ordinary `BrowserWindowController` whose `NSToolbar` is switched off (`setToolbarsVisible:NO`). AppKit's forced reveal under a sheet acts on the full-screen toolbar companion. A window with its toolbar off has no toolbar companion, only an invisible 32-pt title bar. That is why nothing came down in a popup.
- **Safari's own toggle.** View › Always Show Toolbar in Full Screen sends `toggleLocationBar:` → `_toggleLocationBar:suppressToolbarConfigurationAutosave:`.
  - If `isInFullScreenMode` (state 3) is set, it flips auto-hide (`AutoShowToolbarInFullScreen`).
  - Otherwise it calls `_toggleToolbarIgnoringCurrentEvent:` → `toggleToolbarShown:`, which really switches the window's toolbar off.
  - The menu item is enabled only while `isEnteringOrInFullScreenMode` (state 2 or 3).
  - Safari sets state 2 in `windowWillEnterFullScreen:` and state 3 in `windowDidEnterFullScreen:`. So for the whole entry animation (about 1 s) the item is enabled and pressing it switches the toolbar off.
  - The autosave is suppressed while entering, so Safari's saved toolbar settings (`TB Is Shown`) don't change. This was checked against a copy of the preferences, including after a quit.
- **Nothing turns it back on.** Safari shows a hidden toolbar again only in `windowDidLoad` (`_ensureLocationBarIsVisibleIfWindowIsNotInFullScreen`). Leaving and re-entering full screen keeps it off. So does showing the window outside full screen, where it has just its title bar.

## What was seen in full screen with the toolbar off

The window list held only the page (0,34 1710×1073) and the 32-pt title bar at alpha 0. No toolbar window existed, and no `AXToolbar` was in the window.

- **Nothing came down at the top for:**
  - hover at the top edge;
  - ⌘P (twice, once after leaving and re-entering full screen), ⌘S, ⌘L, ⌘D;
  - the geolocation and camera prompts;
  - the file picker;
  - Save Password.
- **⌘F:** the find bar shows inside the page, as it does in a popup.
- **Tabs still work:**
  - ⌘T opened a tab in the same window;
  - `target=_blank` opened a background tab in the same window;
  - ⌘⇧[ and ⌘⇧] switched tabs.
- **Lost with the toolbar:**
  - Safari › Settings for (site)… does nothing, because its popover anchors to the toolbar;
  - the toolbar's extension buttons;
  - Edit › Extension Actions lists only extension commands (Margin's own), not their buttons.

## The timing

- **The press must land in state 2.** An Accessibility press goes by the menu item's last validated state, and Safari validates its menus only on input events.
  - **Started with ⌃⌘F, Safari in front:** the item read enabled at 140–165 ms. Pressing it then switched the toolbar off in 3 out of 3 fresh windows, plus 1 earlier run.
  - **Started with `AXFullScreen`, or Accessibility's press of View › Enter Full Screen:** the window jumps to full size at once. The item reads enabled only at about 1 s, after state 3.
  - **Refreshing the menu didn't help.** Neither a Shift press nor a lone key release sent to Safari refreshed it.
  - **Neither did a shortcut.** A shortcut given to the item through `-NSUserKeyEquivalents` (launch arguments only) works in full screen, but sent 0–300 ms after `AXFullScreen` it did nothing.
  - **Safari in the background.** ⌃⌘F sent to its process doesn't start full screen.
- **A late press is harmful.** In state 3 the press flips auto-hide instead. The window's toolbar then stays shown, and `AutoShowToolbarInFullScreen = 0` is written to the person's Safari preferences. Because Margin passes `-AutoShowToolbarInFullScreen YES`, every later press writes NO again, so it can't be undone until Safari relaunches.
  - Restored here from a copy.
  - Margin would have to press only in a window it has just seen start entering, or drop that launch argument once windows have no toolbar.

## Left open

Building it into Margin. Each Safari window would need this once, on its first entry into full screen:

- **Main window.** Margin starts its entry; to use this route it would send ⌃⌘F with Safari in front, instead of `AXFullScreen`.
- **Panes born in full screen.** Safari makes these full screen itself, so Margin would need its own way in, or to take them out and back.
- **Replacements for what lived in the toolbar:**
  - site settings: Margin's permissions and settings tools press the toolbar today;
  - third-party extension buttons;
  - a window that is still showing its toolbar after a failed press: detect it and retry.
