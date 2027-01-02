# Margin's page panel follows its window's own height on a notched display (`feat/arcadia-library`, 2026-12-17)

## What happened

After the external display was unplugged, Margin opened on the MacBook's built-in, notched display (the real Mac,
27.3, 18:05). It opened nothing in its page area, neither Warp nor Safari. Every open was refused with "no page area
(its page measured at 1710×1074, its content 1710×1073)".

- **The window and the safe inset disagreed by a point.** Margin's full-screen window was 1073 pt tall. The
  display's safe inset put the area under the notch at 1074. This is the drift of a point that
  `interfaceFrame` already allows for.
- **The panel kept the inset's height.** While nothing was hosted, the panel that holds Margin's page was framed
  from the inset, at 1074.
- **Hosting then pinned the window's height.** Turning hosting on pinned the window's own 1073 (`hostDisplay`), so
  the content frame became 1073. The panel is only reframed when the window resizes, so it stayed 1074.
- **So the two never agreed.** The page measured its web view at 1074. A page area exists only when the page
  measured the content's size, within a point (core/page/area.rs `measured_at`), so there was none, at every open.

## Decision

- **The window's own height comes first.** The interface's height on a notched display
  (`MarginWindowGeometry.interfaceHeight`) is the window's own when the area under the inset is a point off it.
  Otherwise it is the area hosting pinned, when that is a point off. Otherwise it is the area as it is. The panel,
  its web view and the page's measure then match the content frame.
- **The panel is refitted when that frame changes without a window resize.** That is hosting turning on or off,
  and a display change (`fitPanel`). The page then measures again.

## Checks

- **Height rule.**
  - Inset 1074 with the window at 1073 gives 1073, pinned or not.
  - A window that isn't a point off, such as one mid-transition or a split half, falls back to the pinned area, or
    to the area.
- **The failure itself.** A page measured at 1074 has no area in 1073 of content, and has one in 1074.
