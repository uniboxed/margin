# A window-mode pane or card is no taller than the screen's visible frame: the Dock's room is left empty (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real Mac, macOS 27.3, the Dock at the bottom, not hidden, tiles 84).** A split's Safari pane and
an app's pane (Contacts) ended 86 pt above their pane's bottom. The log: "its window keeps a frame of its own (707×979
for 995,34 707×1065)". The screen's visible frame was 980 pt high (the menu bar's 34 and the Dock's 93 left out), so a
window asked 1065 high at y 34 was given 979.

**Why.** On route 27 panes and cards are normal windows in window mode
(decisions/2026-12-19-card-window-route27.md), placed through Accessibility. AppKit keeps such a window within the
screen's visible frame (`constrainFrameRect(_:to:)`: a resizable window taller than it is cut to it). The Dock is
hidden in Margin's full-screen Space, but every app still reads the visible frame without it. A full-screen tile (main)
isn't cut. Nothing in Margin's process changes another app's frame clamp. The lab found that two tiles side by side
take Margin's own window out of its group (decisions/2026-12-19-split-pane-toolbars.md), so panes can't be tiles
either.

**Decided.** Nothing changed yet: the engine already takes the window's own frame (`ownFrameFor`) rather than failing
its place.

**Left open.** A pane taller than the visible frame shows the Space's ground under its window. Options to weigh:
- Margin's ground drawn under a window shorter than its pane.
- Panes laid out no taller than the visible frame.
- The Dock set to hide while Margin is full screen. That's the user's own setting, so it isn't Margin's to change.
