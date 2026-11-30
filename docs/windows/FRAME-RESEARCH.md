# Margin's window frame on Windows: the research (2026-11-30)

Asked by Tirth: Margin's window on Windows must look like on the Mac, smooth rounded corners and a real shadow, with
clicks in the page area always exact. Measured on one PC: Windows 11 build 26300, one display 3840 × 2160 at 300 %, x64,
in `margin.exe --host-check` (a GDI-painted window with a 280 pt sidebar room and a 48 pt band, Character Map hosted in
its page area), lab switches on the `research/windows-frame` branch only (`MARGIN_FRAME`, `MARGIN_CHECK_SIZE`).

**How it was measured.** Corners and shadows: the screen's pixels read in a small region (green channel, 0–255), so an
anti-aliased curve shows in-between values and a stair step only two; shadows read along a line out from an edge over a
flat white background (a maximized Notepad behind), beside a normal Windows 11 window's (Notepad's) read the same way.
Clicks: ±5 px either side of the page area's left edge (client 833 and 846, the edge at 840), the hosted app in front
(it has the keyboard, as while hosting), half the clicks instant after a move and half after 0.5 s at rest; Margin's
window logs every press it gets, so a click in the hole that Margin logged, or one outside it that it didn't, is wrong.

## The bar

1. Smooth anti-aliased outer rounded corners. 2. A shadow like Windows 11's own windows'. 3. Page-area clicks exact at
the edge, 0 wrong of 20 or more, host in front and at rest. 4. No system-wide mouse hook. 5. No extra CPU at rest,
nothing slower, maximized and snapped right, 100 % and 300 %. 6. The theme draws everything visible.

## What each candidate did

| | Corners | Shadow | Edge clicks | Other |
|---|---|---|---|---|
| **A** region only (`fix/app-window-frame`) | square (DWM doesn't round a window with a region by default) | Margin's own DWM shadow, lighter than Notepad's (0xbd → 0xd8 below its edge) | exact (the region) | — |
| **B** layered, no region, `WS_EX_TRANSPARENT` from the cursor's WinEvent | DWM's, rounded | DWM's | **wrong**: 4 of 9 in the last sweep, some after 100 ms at rest | Windows makes the cursor's `LOCATIONCHANGE` as it processes input, not as the pointer moves: a pointer at rest can hold the old state until the click itself |
| **G** region, plus a backdrop window of Margin's under the host for DWM's corners | DWM's, anti-aliased (through the region's cut corners) | the same as H's (it was Margin's own; the backdrop's adds nothing visible) | as A | an extra window per Margin window, kept under the host on every move and restack |
| **H** region, plus `DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND` | **DWM's, anti-aliased**, with its border line | **Margin's own DWM shadow**, Windows 11's | **24 of 24 right** | one attribute set once; nothing else |
| C colour key | not tried | | | a colour key applies to the redirection surface only: WebView2's DirectComposition content (`WS_EX_NOREDIRECTIONBITMAP`) can't be keyed |
| D the host as Margin's child (cross-process `SetParent`) | not tried | | | a shared input queue (a hung app freezes Margin), DPI-awareness mismatches, Chromium and packaged apps misbehave as children; H makes it unnecessary |
| E the host above Margin's window | not tried | | | every piece of Margin's UI over the page area (the palette, menus, the preview card, the page's own corners) would need its own window above the host; H makes it unnecessary |

### H in numbers

- **Corner** (bottom-left, Margin's frame 0x21 on wallpaper ~0xd8): along the curve 0x45, 0x53, 0x69, 0x93, 0x36, 0x60…
  between the frame's and the border's 0xab–0xaf, a curve about 22 px long at 300 %; Notepad's corner reads the same way
  (0xec, 0xdc, 0xcc… to its 0x55 border). No stair steps.
- **Shadow** (over white 0xf8, from the right edge outward, 64 px): Notepad active: border 0xa5, then 0xc8 → 0xea. H
  with Margin inactive (the host has the keyboard, the usual case): border 0xa5, then 0xc9 → 0xf2. H with Margin active:
  border 0xad, then 0xd3 → 0xf3. Below the bottom edge every window's shadow is darker (Windows offsets it downward):
  H inactive 0x93 → 0xbe. The shadow is DWM's own and follows Margin's window's activation.
- **Clicks:** 24 of 24 (12 outside reached Margin, 12 inside reached the host), with 12 restacks, none held. This needed
  two fixes found on the way: a host another window came between (`fix/host-restack-between`) and a host raised with no
  foreground change (`fix/host-raise-reorder`); without the second, the sweep lost every click after the fourth.
- **Maximized and snapped:** square corners, as Windows' own windows; the host follows to the new page area.
- **At rest:** 0.0 ms of CPU in 15 s, 2.6 MB private (the check: no web view); no window, timer or hook added.
- **Not checked:** 100 % scaling (the display's settings are Tirth's; at 300 % a 1 pt mistake is 3 px, so it's the
  stricter case); the real page (WebView2's DirectComposition content) under the region with DWM's rounding: step 6's
  first look; Windows 10 (the attribute is Windows 11's: Windows 10 has square corners for every window anyway).

## What H can't do

- **The radius is Windows'**, not the theme's: `DWMWCP_ROUND` (8 px at 100 %, the same as every Windows 11 window) or
  `DWMWCP_ROUNDSMALL` (4 px). A theme asking for another outer radius would need A's corner pieces on top (small
  per-pixel-alpha windows at the corners); on the Mac the window's corner is the system's too, so matching Windows' own
  is the same rule.
- **Inactive vs active:** the shadow is the one DWM gives Margin's window for its activation; while hosting, the host has
  the keyboard, so Margin's window shows its inactive shadow, like any window that isn't in front.

## Where it would live

- **Windows (mechanism):** `appwindow.rs`, one `DwmSetWindowAttribute(DWMWA_WINDOW_CORNER_PREFERENCE)` when the window
  is made (and the region as today). Nothing in the core.
- **The theme:** draws the whole frame as on the Mac. If a theme should choose between Windows' two radii (or none), it's
  a theme value the core passes on (a proposal for later, not needed for H).

## Recommendation

**H.** It meets every part of the bar that could be measured here, with one attribute and no window, timer or hook
added; G's backdrop gives nothing H doesn't. To check before it's final: H with the real page in step 6 (WebView2's
DirectComposition content under the region and DWM's rounding), and at 100 % on a second display when the laptop's lid
is open.
