# Arcadia brought to Arc's look from Cra's readings of Arc (`feat/arcadia-library`, 2026-12-18)

## What was asked

Tirth: Cra (github.com/VictorKildahl/cra, MIT) is the open-source browser whose UI is closest to Arc's. Arc's code isn't
open, so read Cra's UI and bring Arcadia's look and feel to it, that is, to Arc's. Do it without causing issues.

## How

- Cra's sources were read as data, never built or run (a shallow clone at commit a3b3517, in a scratch folder).
  - Its own Arc measurements: `docs/arc-reverse-engineering.md` and `docs/arc-parity.md`.
  - Its constants: `Theme.swift` `CraMetrics`, CraCore's `SidebarTones`, `SidebarRowPress`, `CommandBarPlacement`, `ShinyToast`, `ArcTooltip`, `LoadingIndicator` and the rest.
- Only measurements, colours, timings and easings were taken, written in Arcadia's own CSS. No code, symbol paths or images were copied: Cra draws SF Symbols, which stay out of themes (Apple's licence).
- Each Arcadia value was compared with Cra's, three areas side by side:
  - the sidebar;
  - the frame, the page card and the colours;
  - the command bar, the menus, the tooltips, the toast and the site controls.
- **The rule where two readings disagreed:**
  - Arcadia had a deliberate departure from Arc, or Cra has a newer reading of Arc (the command bar's, Arc 1.175–1.178): Cra's value.
  - Margin's own screen measurement of Arc and Cra's disagree on the same thing (the row title's font and inset, a folder's name weight, the × size, the Today line, the card's shadow, the dark hover, the "+" menu's fade): Margin's measurement is kept. Each was fitted in WebKit against Arc's screenshots (docs/ARC-SIDEBAR.md), and the tests hold it.

## Decision

- **The frame.** The page card sits 10 pt in from the window's right and bottom, Arc's (it was 8, Tirth's choice of 2026-11-25). Its top is 8 pt down, level with the top of the top row's buttons' hover square (Tirth's choice, the same day): those buttons moved half a point down to 8–40 pt (Arc's 7.5), so the window's buttons centre on 24 pt (Arc's 24) and the address pill stays at 46. Its corner stays Arc's 6 pt.
- **The floating sidebar** (hidden, out over the page): Arc's own panel, 5 pt from the window's edges with a 12 pt corner. Before, it was in the card's frame with the card's corner (also Tirth's 2026-11-25 choice).
- **Colours.**
  - The ground under the space's colour is a neutral grey: #f0f0f0 (it was #f1f0f3, faintly violet) and #2a2a2a in dark (it was #1c1c20, darker than Arc's material ever is). `ui/theme-grounds.ts` follows.
  - Words in light are the space's colour at 13.5% of its brightness, as Arc's ink, not a fixed near-black.
  - In dark: words white at 92%, quiet words 60%, icons 55%.
  - The tab shown in dark is white at 13% over the ground, with no shadow. In light it has Arc's 16% shadow, 1 pt down.
- **The page-load pill:**
  - 3 pt from the window's top, the ink at 76%.
  - It breathes as Arc's: in by 0.7 s, out by 1.35 s, nothing until 1.6 s.
  - Past 3 s it opens to a 130 pt track at 18% with a stroke sweeping along it every 1.12 s.
- **The sidebar's top row:**
  - Buttons have a 6 pt corner and a hover fill that fades over 150 ms.
  - A press shrinks the fill to 0.93; Back's arrow moves 1.5 pt back, Forward's 1.5 pt on.
- **The address pill:**
  - A 12 pt corner, 13 pt regular text 13 pt in (black 87%, white 65%), its end faded, not cut with "…".
  - Darker under the pointer (150 ms). Its tools fade in over 140 ms.
- **Rows:**
  - A press shrinks a tab, a pin or "+ New Tab" to 0.992 on Arc's spring (response 0.2 s, damping 0.5); a folder doesn't move.
  - The × fades its hover in over 100 ms.
  - The title's chevron turns in 120 ms.
  - Inactive spaces' icons are 20% colour at 45%.
  - The list keeps Arc's 121 pt of room after its last row (Cra's `SidebarListHeight.spaceAfterLastRow`, asked for by Tirth): a list that fits with it doesn't scroll.
  - Its scroller is macOS's overlay one at its small size (`scrollbar-width: thin`): a 4 pt knob 3 pt in from the sidebar's edge on the real Mac, Cra's `SidebarScroller` (Tirth found the regular one too wide). It hides when still, as Arc's, and is gone while a swipe between spaces moves the list (Arc's knob hides then instead of sliding along). Its colour stays macOS's: a custom scroller would take its width from the rows and never hide.
- **The command bar:**
  - Its top is 168.5 pt above the window's middle at any height (it was 32.2% of the height, right at one height only).
  - Arc's neutral greys, no space colour in them.
  - Arc's deep shadow (black 41%, σ 44 pt, 24 pt down).
  - A 12 pt magnifier, an 18 pt medium field whose text starts 52 pt in (as the titles), a 1 pt hairline 16 pt in.
  - 13 pt medium titles, regular details.
  - Rows at a 6 pt corner, 12 pt under the last.
  - The selected row is the space's colour at 86%.
  - A 24 pt arrow box at a 4 pt corner; the site pill and the Tab key cap at Arc's sizes.
- **The toast**, Arc's:
  - 8 pt under the page card's top, 9 pt in from its right.
  - 42 pt tall, a 12 pt corner, 14 pt semibold white words.
  - The space's colour (deepened for white words) at 80% under a black wash.
  - It springs open from 0.4, with no fade.
- **Tooltips:** a 28 pt capsule, 12 pt medium, in the space's deepest shade (light or dark), with a white hairline and no shadow. Keys are caps, 10 pt bold.
- **Site controls:** 262 pt wide, Arc's neutral greys, 7 pt corners, grey quiet words, Arc's gaps.
- **The "+" menu:** a 12 pt corner, 7 pt row corners, semibold titles, keys 12 pt medium spaced 2.5 pt (its tail kept at 6 pt: the runtime places the menu by it).

## Tests

- `tests/theme/arcadia.test.ts` holds the new values:
  - the card 10 pt in at the right and bottom, its top at 8 pt, level with the top row's buttons;
  - the list's 121 pt after its last row, its thin scroller, none during a swipe;
  - the floating sidebar 5 pt in at a 12 pt corner;
  - the command bar's top 168.5 pt above the middle;
  - the swipe copies' palette the root's.
- `tests/theme/steady-controls.test.ts`: five rows make a 328 pt command bar (Arc's 328.5), as steady while typing as before.
- The other theme tests are unchanged and pass, in WebKit and Chromium.

## Not changed

These are Margin's own measurements of Arc, kept where Cra's differ:
- the row title's 13.5 px at 450, 35 pt in;
- the × (26 pt, 4.5 pt in);
- the Today line's 30 pt;
- a folder's semibold name;
- the card's shadow;
- the dark hover's 10%;
- the "+" menu's 50 ms fade.

Not done:
- **The space switcher's hover square:** still 28 pt, with no fade.
- **The scroll-edge hairlines** (Arc's lines at a scrolled list's top and bottom): left for later. They need scroll-driven animations, not yet checked in both engines Margin draws with.
- **Tooltip delay and position:** Margin's runtime places tooltips and sets their delay (`ui/behaviors/hints.ts`), not the theme. Arc's 1.6 s delay, and placement off the control's corner, are left for it.
- **Toast and command bar motion:** the toast's 80 ms exit and its bump on a repeat, and the command bar's scope bounce and site-colour splash, need hooks the runtime doesn't give a theme yet.
- **Arc's material** (the blurred desktop under the sidebar's colour) can't be drawn by a page. The neutral grey stands in.
