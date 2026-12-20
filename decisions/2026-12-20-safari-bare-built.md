# Safari's windows in Margin are made with no toolbar at all, and the band above a stacked Safari pane goes (`feat/arcadia-library`, 2026-12-20)

This builds the route found in [A Safari window already in full screen loses its toolbar for good when Safari rebuilds it from a saved "hidden"](2026-12-19-safari-toolbar-rebuilt-hidden.md). Asked for: every split pane of a tab shown with no Safari toolbar and no overlay of Margin's (no 52-pt band, no title, no header).

## What Margin does

- **At Safari's start** (`HostEngine.makeReady`, only for the default Safari Margin starts itself): one launch argument per toolbar configuration, `-"NSToolbar Configuration <id>" '{…;"TB Is Shown"=0;}'` (`SafariBare.arguments`). This covers the six identifiers Safari 27.3 uses (normal and private windows: Compact, Separate, Vertical) and the three per profile, for each profile in `SafariProfiles`.
  - Each argument carries the user's own saved items, with only `TB Is Shown` set to 0. Safari's `_ensureLocationBarIsVisibleIfWindowIsNotInFullScreen` saves the whole configuration when it shows a window's toolbar, so an argument without the items would overwrite the user's toolbar. Checked after these live runs: Safari's saved toolbars were left as they were (every `TB Is Shown` still 1, the same 14 items). A later run did save one hidden, now put back by Margin: [2026-12-20-safari-bare-toolbar-on-and-saved-hidden.md](2026-12-20-safari-bare-toolbar-on-and-saved-hidden.md).
  - Values the old-style property list can't write (dates, data) are left out. Profile identifiers are only letters, digits and `-`.
- **Before each Safari window is taken in** (`bareBefore`, in `tryDirect` and in the pane-born path, and once every 2 s from the poll for a window not yet done): Accessibility presses View › Tab Layout to the other layout and back (`SafariAX.rebuildToolbars`, by the menu items' identifiers `TabBarStyleCompact` / `TabBarStyleSeparate`, which are the same in every language). Safari rebuilds every window's toolbar from the pinned configuration, hidden, and nothing shows it again.
  - It is judged by the press's answer, not the menu's check mark. The mark only updates when the menu is shown, so right after a press it still names the old layout.
  - If the press fails, the window keeps its toolbar as before: a warning in the log, and the page is told the toolbar is back.
- **The page is told first** (`hostBare`, `{"type":"hostBare","on":…}`), as soon as a pinned Safari is started, before any layout. If it were told later, the page's layout would change while the core was still placing windows, and the core drops a page-rect change at that point (seen live: windows kept the 52-pt band's layout while the page had laid out with no band).
  - With `safariBare` on, `split.ts` draws no band and no title above a stacked Safari pane (the panes keep the usual 8-pt gap). `toolbar.ts` gives no pane room for a toolbar.
- **The chrome watcher is not used for a bare Safari** (`toolbarWindow`, `toolbarOut`, `toolbarOver`, `checkToolbars`): there is no toolbar to follow.
- **A Safari window in window mode** (a card, a fallback): the tuck that hid its toolbar under the page becomes the window's own title bar height, measured by Accessibility (`safariTop`: from the window's top to the web area's scroll area). Until it is measured, the old tuck.
- **A Safari started by an earlier Margin** is recognised by its arguments (`processArguments`, `KERN_PROCARGS2`), so a relaunched Margin with Safari still running doesn't put the band back.

## What it needs

- **Full Disk Access for Margin**, to read Safari's saved toolbars (`~/Library/Containers/com.apple.Safari/…/com.apple.Safari.plist`). Without it nothing can read them: `CFPreferencesCopyAppValue`, `UserDefaults(suiteName:)` and a read of the file all came back empty in a test app with no Full Disk Access. Then Margin starts Safari as before, with no pinned arguments, and the log says why.
- **Accessibility**, for the Tab Layout press. Without it, as before too.
- `defaults write com.unibox.margin MarginSafariBare -bool NO` turns it off.
- For the on-screen check on a Mac where Margin has no Full Disk Access, a dev hook (`MarginDevHooks` and `MarginDevSafariPreferences`, a copy of Safari's property list) gives Margin the saved toolbars.

## Checked live (macOS 27.3, Safari 27.3, the dev hook, Margin with Accessibility)

- Log: pinned (6 configurations), the page told before any layout, three rebuilds each before the window was taken in (main 121 ms, pane 1 792 ms, pane 2 1105 ms), every window with no toolbar afterwards.
- On screen, a tab split in three (two side by side, one stacked below): no Safari toolbar on any pane, no band or title over the stacked pane, an 8-pt gap. The only Safari windows besides the pages are the 32-pt title strips full screen leaves at alpha 0.
- ⌘P on the stacked pane: the print sheet opened on the pane, and no toolbar came down, nor after it was closed.
- Not yet checked live: a card or other window-mode Safari window (the measured tuck), and dragging a divider.

## Costs

- **Safari's toolbar items aren't reachable in Margin's windows**: extension buttons (Margin's own extension's toolbar button shows as unavailable, `SafariChrome.toolbar` finds no toolbar), the site settings popover, anything else on the toolbar. Margin's own sidebar has the address, back, forward and reload.
- **The press changes Tab Layout and back.** If the user changed Tab Layout in Safari's Settings while Margin was running and the menu's mark has not caught up, the press could restore the earlier layout.
- **A profile made after Safari started is not pinned**: its windows keep their toolbar until Safari is started again by Margin.
- **Safari outside Margin, while Margin's Safari runs**: it is the same Safari. A new window that isn't in full screen still opens with its toolbar (Safari shows it when the window is made), but each press rebuilds every Safari window, so a window outside Margin open at that moment loses its toolbar too. View › Show Toolbar brings it back. Once Safari is quit and started again normally, its toolbars are as the user saved them.
