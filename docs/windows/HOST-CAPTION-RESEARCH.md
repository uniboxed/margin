# The hosted app's title bar on Windows: the research (2026-11-30)

The question: can an app shown inside Margin lose its title bar (its caption with minimize, maximize, close and its
title), as on the Mac in full screen, while its own content (menus, toolbars, tabs) stays and it keeps working? Measured
on one PC (Windows 11 build 26300, 3840 × 2160 at 300 %, x64) in `margin.exe --host-check`, with lab switches on the
`research/host-caption` branch only (`MARGIN_CAPTION=cover|buttons|strip`, `MARGIN_CHECK_SIZE`). Test windows were opened
for the test and closed after (unchanged, so their saved sizes stay as they were); Chrome and Edge ran with throwaway
profiles; the Settings window (single instance) and the running apps were left alone.

*Kept as the research's record (2026-12-03).* The lab switches it names lived only on `research/host-caption`, deleted
once its fixes reached main through later branches. What was built is candidate e for every app: its caption stays, and
Margin covers just its buttons, taken out of the hole (`hosting/caption.rs`; `feat/host-caption-buttons`,
`fix/host-caption-first-read`; DECISIONS.md "The hosting engine on Windows"). Only a browser's page is covered (a), its tab
strip and toolbar under Margin's window (`WinRoute::Covered`). Its frame research is
docs/windows/FRAME-RESEARCH.md on `research/windows-frame`, kept unmerged on purpose.

## The fact: where an app's caption is

`WS_CAPTION` says nothing: every app tested has it, and three of five draw their caption themselves in their client.
What every app does answer is `WM_NCHITTEST` (Windows' own snap and drag rely on it): asked of the **deepest child
window** at a point (File Explorer's caption is a child window, `TITLE_BAR_SCAFFOLDING_WINDOW_CLASS`), down the window's
middle and along its right edge, it gives the caption band's height and the caption buttons' rect. UI Automation found
no title bar in any of them.

| App | Caption drawn by | Band | In the caption row |
|---|---|---|---|
| Character Map (`#32770`, fixed size) | Windows | 86 px | nothing |
| Paint (`MSPaintApp`) | Windows | 86 px | nothing |
| Calculator (`ApplicationFrameWindow`, UWP) | the app | 98 px | nothing |
| Notepad (Windows 11) | the app | 122 px | **its tabs** |
| File Explorer (`CabinetWClass`) | the app (a child window) | 98 px | **its tabs** |
| Edge, Chrome (`Chrome_WidgetWin_1`) | the app | 124 px | **the tab strip** |

Read in 5–67 ms (a 2 px scan, one sent message per point, each capped at 100 ms for a hung app): once when a window is
first hosted, never on a switch; again on a DPI change.

## The candidates

- **a. Cover:** the window placed with its caption band above the page area's top edge, under Margin's window (the
  existing `WinRoute::Covered`, its top inset the band). Margin's region covers it; the hole stays the page area.
- **e. Buttons only** (added): the window where it is; the hole is the page area less the caption buttons' rect at its
  top right, so Margin covers minimize, maximize and close and the caption row's content stays.
- **b. Strip:** `WS_CAPTION` taken off the window (`SetWindowLongPtr`, `SWP_FRAMECHANGED`), put back on give-back.
- **c.** Apps drawing their own caption: covered by a and e above (Chromium, UWP, Notepad, Explorer); Office and
  Electron apps (other than one left running) aren't installed. Chrome and Edge also have the plan's framed route
  (their own full screen: no tab strip or toolbar at all).
- **d.** Reparenting (`SetParent`) is out for the same reasons as in the frame research.

## Results

| App | a. cover | e. buttons only | b. strip |
|---|---|---|---|
| Paint | **caption gone**, its menus and toolbar at the top | — | **caption gone**; give-back: style back; **a crash: style left off** (the marker doesn't record it) |
| Character Map (fixed size) | caption still shows: a fixed window is centred in the page area *with* its caption (a layout rule to add) | — | (Windows-drawn, as Paint) |
| Calculator | **caption gone**, all its content | — | no effect (the style sticks, the app still draws its caption) |
| Notepad | caption gone **with its tabs** | **tabs kept**, the buttons covered (a notch Margin's theme paints) | no effect |
| File Explorer | caption gone **with its tabs** | (as Notepad) | no effect |
| Edge, Chrome | the tab strip gone, the toolbar at the top (Margin's sidebar has the tabs) | tab strip kept, the buttons covered | no effect |

Checked as well (cover): Notepad's File menu opens in the page area; a dialog (Notepad's Page setup) comes up in front of
Margin's window, whole; Margin maximized, a 124 px band still fits under its 144 px title band (Chrome's frame top at
y 20); give-back puts every window back as found (style, frame, place); clicks: the hole is unchanged, so they stay as
exact as the frame research measured (24 of 24), the covered caption being Margin's.

Not checked: flicker (no high-speed capture; cover is one placement, as today; strip repaints the app's frame once);
Office, Electron apps, Settings; a theme whose page area starts nearer the window's top than the band (the caption would
go above the monitor's edge, or onto a monitor above, uncovered); a band changing with DPI on a second display.

## Recommendation

**Cover (a) by default; buttons only (e) for an app with content in its caption row; no style changes (b).**

- Cover hides the whole caption of Paint, Calculator and Chromium (the browsers' tabs are Margin's sidebar's), changes
  nothing in the app, and is already a route of the plan.
- An app with its own tabs in the caption row (Notepad, Explorer, Terminal) keeps them with buttons only: Margin covers
  just minimize, maximize and close (its theme paints the notch as page ground). The caption's empty part stays the app's,
  so a drag there moves the window; the adapter puts it back (a correction, counted by the loop guard).
- Strip works only for a caption Windows draws, changes another app's style (a crash leaves it changed unless the marker
  records it), and cover already does the same for those apps without touching them.
- Where cover doesn't fit (the band taller than the room above the page area, or a monitor above): buttons only.

## Where each part would live

- **margin-core (`host/kinds`, `host/routes`):** the route from facts: the band, the buttons' rect, whether the caption
  row holds content (`HTCLIENT` spans inside the band, away from its ends), whether Windows draws it, the room above the
  page area. And in `host/layout`: a fixed-size window on the covered route centred by the part below its band (Character
  Map's case). The buttons' cut-out is a hole shape: an input to the core's `Page::place_hole` (a rect taken out of the
  hole), so the theme's ground paints it.
- **Windows (mechanism):** the fact reader (the hit-test scan, once per window and on DPI changes), the placement with
  the band as the covered route's inset (exists), the region from the core's holes (exists).
