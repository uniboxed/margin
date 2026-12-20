# A Safari window its pages can't find again is found by elimination when every window of its copy is Margin's, the engine's asks by an old id go to the new one, and a main window lost for good is made again (`feat/arcadia-library`, 2026-12-20)

Seen on the real screen (Tirth's logs, 2026-12-20). A split of three Safari tabs was shown: main held the first pane, pane1 and pane2 the others. After each restart of Safari's extension background (Safari gives every window a new id then), the core's relearn found pane1 and pane2 again by their pages. It never found main:

```
hosted: Safari window of s-default's main: its id 176 gone (its copy started again), not found among its copy's windows: left as it was
```

Main's id 176 stayed stale for hours. It was last found around 17:15 the day before. Every new tab was refused from then on: `its tab wasn't shown (Invalid call to tabs.create(). Window not found.)`. The sidebar row appeared and the page didn't change. Also seen repeatedly: `Safari window 266 brought in front by its copy: Invalid call to windows.update(). Window not found.`. 266 was an old id of pane2, which had since been renamed three times (266→374→483→673).

## Why main was never found again

1. **Its pages can't tell.** `relearn.rs` `match_windows` finds a stale window only by the stored library addresses of the items open in it. Main's page had moved within its tab, from google.com to about.google. Either the move happened while the copy restarted, or it was dropped (see 2). The stored address therefore matched no tab, and main held no other page Margin knew.
2. **Nothing could catch up, so the loss lasted for good.** `visits.rs` `visit` drops a visit whose window isn't one of Margin's (`safari_windows`). Main's real window had a new id that Margin didn't know, so every visit from it was dropped and its items' addresses never caught up. `retag_safari_items` asked the copy about main by its stale id, which found nothing, so main's tabs were never tagged again either. Each later relearn met the same out-of-date addresses.
3. **The old-id front came from the engine.** It keeps the copy's id it was told when a window was made (`HostSafariWindow.id`) and asks the core by that id (`safariFocus`, `safariFullScreen`, `closeWindow`, `safariPageLayout`). `hosting.rs` passed the id to the copy as it was. `window_now`, which follows the renames, was used only by shows.

## Done

- **Found by elimination (`relearn.rs` `by_elimination`).** This runs after the page match. One stale role may be left unmatched, and one of the copy's windows unclaimed. The role is matched to that window only when both of these hold:
  - the copy's list is whole: as many windows as Margin has of that profile (its roles plus its item windows), and fewer than the copy's cap (`WINDOWS_LISTED`, 50);
  - the engine still hosts that role's window, so it can't have been closed meanwhile.

  Each listed window is then one of Margin's, so the last one can be no other's. This is a count, not a guess, and it keeps the module's "never guessed" rule. It's said as `found again as N by elimination`. A window of the person's beside them, or a role whose window the engine lost, means nothing is matched. Once main is found again, its retag and visits work again, so its addresses catch up.
- **An old id mapped to the current one (`hosting.rs` `id_now`).** `safari_focus`, `safari_full_screen` and `close_window` follow `window_now` and say when they do. `safari_page_layout` follows it unsaid, because it's asked on every drag.
- **A main window lost for good is made again (`requests.rs` `show_web`, `main_window_again`).** Relearn keeps each stale id it couldn't find (`windows_lost`), but only when the copy actually listed its windows. If a show is then refused in that main window and isn't overtaken, the old main window is given up the same way a closed one is, once per show:
  1. the engine closes it, out of sight;
  2. `host_gone` runs, so its items have no page and its split's panes are let go;
  3. the main window is hosted again, which asks the copy for a new window (`newWindow`, at the item's address);
  4. the tab is shown there.

  If the copy didn't answer its list, nothing is known lost, and nothing is made.

## Tests

Added to `relearn_tests.rs`:
- the elimination rule on its own;
- the live split (main's page moved): found by elimination;
- never found beside another window of the copy's, nor when the engine lost main's window;
- each of the engine's four asks made by an id two renames old;
- a show refused in a lost main window: engine close, new window, tab shown;
- no window made when the copy's list is unknown.

The three tests of behaviour fail with their fixes taken out. margin-core passes: 1161 tests.

## Left

- **The old window can't be closed by its copy.** Margin gave it up, so the engine's close by the copy uses a dead id. The engine keeps it in `leftSafariWindows` and tries again every 2 s, until that Safari quits. It stays out of sight with its tabs, and nothing of the person's is closed. An item whose tab was there opens again at its stored address in the new window.
- **The elimination needs the copy's list to be all Margin's windows.** A window of the person's in the same profile, or a woken one not closed yet, still leaves main unfound. A show then makes it again (above).
- **The layout path (`layouts.rs` `show_tab`) doesn't make a lost main window again.** A split shown in it says its pane wasn't shown. The next single show of a tab recovers it.
- Needs a check on the real screen (Safari can't run here): restart Safari's extension background with a split shown whose main page moved. Main should be `found again … by elimination` and new tabs should show. With an extra Safari window of the profile, a new tab should make a new main window.
