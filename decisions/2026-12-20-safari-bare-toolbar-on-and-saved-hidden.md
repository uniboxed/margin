# With Safari bare, the toolbar on gives every split pane its own bar, and Margin puts back a toolbar Safari saved hidden (`feat/arcadia-library`, 2026-12-20)

This follows [Safari's windows in Margin are made with no toolbar at all](2026-12-20-safari-bare-built.md). Asked (Tirth, once Margin had Full Disk Access): "make sure it works properly with toolbar on and showing toolbar in all of the split windows".

## The toolbar on: a bar for every pane, stacked ones too

- **Before:** a stacked pane had a bar of its own only in the band above a Safari pane, which was there to hide Safari's toolbar. Once Safari's windows were bare there was no band, so a stacked pane had no bar (and an app's stacked pane never had one).
- **Now** (`split.ts` `paneBars`, `banded`, `bandOf`; `toolbar.ts` `splitBars`): with the toolbar on, in Margin's own window on the Mac, every stacked pane has a band above it for its bar, a Safari pane's or an app's.
  - Bare Safari: the band is the page toolbar's height plus the theme's gap (`PAGE_BAR`: 32 in Arcadia, 40 otherwise, render.ts `--m-bar-height`, kept equal by a unit test). The stacked pane's bar is then as tall as the top panes' bars.
  - Safari with its toolbar (no Full Disk Access): the band stays Safari's 52 pt where that's taller.
  - The toolbar off: as before, the gap alone with bare Safari.
- **Checked live** (Full Disk Access, 18 configurations pinned across 4 profiles, a tab split in three):
  - toolbar on: a bar over each pane, the top windows at 74 pt (42 + the 32-pt bar), the stacked one 40 pt below the panes above it (bar 32 + gap 8);
  - a click on the stacked pane's bar focused it, and its site controls opened from it;
  - toolbar off again: windows back at 42 pt, the 8-pt gap, the sidebar showing the focused pane's address.
- tests/theme/pane-toolbars.test.ts (Arcadia and Material, WebKit and Chromium): bare and stacked, the band stays, its bar as tall as the top one's; the toolbar off, no band.

## Safari saves a pinned window's toolbar hidden into the person's own settings

- **Seen:** after one run, Safari's saved `NSToolbar Configuration BrowserToolbarIdentifier-v6` had `TB Is Shown` = 0. Once it was the argument's own value (its numbers as text), once Safari's typed `false`. The items stayed the person's.
- **The trigger reproduced:** opening Margin's site controls, which lists Safari's extension buttons by reading the window's toolbar through Accessibility (`SafariChromeAX.toolbar`). The hidden toolbar was saved 2 s later. Quitting Margin and its Safari wrote nothing.
- **Why it matters:** saved hidden, a window Safari opens in full screen outside Margin would start with no toolbar. A normal window shows it again (Safari's `_ensureLocationBarIsVisibleIfWindowIsNotInFullScreen`) and saves it shown.
- **Done:**
  - Margin no longer reads or presses a bare Safari's toolbar (`SafariTool.onToolbar`: the extension list and buttons). The site controls show no extension buttons, as before.
  - `SafariBare.repair` puts `TB Is Shown` back to true (and the argument's text modes back to numbers) for each identifier Margin pinned whose saved value is hidden. It writes through the preferences daemon (`CFPreferences`, Safari's container domain), as Safari's own writes go, never the file. It runs:
    - before Margin starts Safari pinned (`arguments()`);
    - every 5 s while a pinned Safari runs, and once after it's gone (HostEngine `bareRepair`, off the engine's queue).
  - It touches only `TB Is Shown` and the three modes. A saved hidden toolbar is one Safari itself shows again at its next normal window, so putting it back changes nothing the person chose for good.
- **Checked live:**
  - The bad value set before launch: "1 saved hidden by a pinned Safari before, put back shown", typed again.
  - Set again while the pinned Safari ran: put back within 5 s ("Safari saved its toolbar hidden into its own settings: put back shown: BrowserToolbarIdentifier-v6"). The running windows kept no toolbar.
  - The site controls opened with no write.
  - Afterwards every saved `TB Is Shown` was true and `TabBarStyle` 1.
