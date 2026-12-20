# Margin's own full-screen entries leave no moment to take Safari's toolbar off (`feat/arcadia-library`, 2026-12-19)

This follows [An ordinary Safari window can lose its toolbar for good](2026-12-19-safari-toolbar-hidden-on-entry.md). There, the toolbar came off when Safari's View › Always Show Toolbar in Full Screen ran while a window was entering full screen, at Safari's state 2. Building that into Margin was tried on macOS 27.3. Nothing was changed in Margin.

## Safari's states and the toggle

- **States.** `prepareForWindowToEnterFullScreen` sets 1, `windowWillEnterFullScreen:` sets 2 and `windowDidEnterFullScreen:` sets 3.
- **Menu validation.** The menu item is enabled at 2 or 3.
- **The toggle.** At 3 it flips auto-hide. Below that it switches the window's toolbar off.
- **Nothing outside can tell 2 from 3.**
  - `isTogglingFullScreenMode` (2 or 5) is read only by `constrainFrameRect:toScreen:` and the address field.
  - The window's `AXToolbarButton` has no value.
  - AppKit's toolbar context menu never offers Hide Toolbar (`_allowsShowHideToolbarContextMenuItem` returns NO).

## Ways to send the toggle, and what happened

- **Accessibility press.**
  - An Accessibility press runs later, in a block on Safari's main thread, and goes by the item's last-validated enabled flag.
  - Safari validates its menus only on input events. During an entry started by `AXFullScreen` or Accessibility's press of View › Enter Full Screen, the flag stayed stale until about 1 s, after state 3.
  - Neither a Shift press nor a lone key release sent to Safari refreshed it.
  - A normal window raised through the Window menu re-validated to disabled, so a stale enabled flag can't be counted on either way.
- **Keyboard shortcut.** A shortcut for the item (`-NSUserKeyEquivalents`, launch arguments only) is validated when the key arrives.
  - Sent straight after the entry key, it arrived at state 1 and did nothing.
  - ⌃⌥⇧⌘ with F18 or F19, sent through the HID stream, often never reached Safari. Stage Manager handed the front to another app after each exit, and global shortcuts can take such combinations.
  - Keys need Safari in front with the window key; sent to a background Safari's process they do nothing.
  - Giving Enter Full Screen its own shortcut takes ⌃⌘F away from entering; Exit Full Screen keeps ⌃⌘F.
- **In Margin itself.** Margin was relaunched with a monitor pressing the toggle the moment each Safari window started entering.
  - **The main window**, entering straight into its tile: the press found the item disabled and did nothing.
  - **Both split panes**, which AppKit puts straight into full screen as they're made: the presses reached Safari about 400 ms after each pane appeared, after its entry had finished. They flipped auto-hide, so the panes' toolbars stayed shown, and `AutoShowToolbarInFullScreen = 0` was written to the person's Safari preferences.
  - Restored from a copy and checked; Margin was relaunched as before.

## Decided

Nothing is built. Margin keeps today's auto-hidden toolbar under its cover.

## Left open

The only entry seen to leave a long enough state 2 is an animated one into a Space of the window's own, started from the keyboard with Safari in front: about 1 s, with the item enabled from about 150 ms.

A window keeps a hidden toolbar through later exits and entries, tab moves and new tabs. So one way remains: prepare each Safari window once, by entering its own Space, hiding the toolbar and leaving again, then reuse it. For a pane, that means moving its tab into a prepared window rather than making a new one. It costs a visible Space animation and a few seconds per window, and keys sent while Safari is in front. That is the person's call.
