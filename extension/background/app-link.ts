// This copy's link to Margin.app (background/link.ts), with what it needs
// from the rest of the background: the store (ownership, the data set and
// its queue), the active theme's package, Safari's command keys. One per
// background; background.ts starts it once the copy knows it owns the state.
import { createLink } from './link.ts';
import { adoptAppSet, api, isOwner, onDataChanges, pendingQueue, takeDataChanges, thisCopy } from './store.ts';
import { activeThemeId, STORED_THEME, themePackage } from './theme-package.ts';
import { dataSetFromStorage } from '../shared/data-set.ts';
import { commandKeys } from '../shared/shortcuts.ts';

export const appLink = createLink({
  api,
  isOwner,
  copy: thisCopy,
  instanceId: globalThis.crypto?.randomUUID?.() ?? null,
  commandKeys,
  data: {
    pendingQueue,
    // The converter (docs/DATA.md): all of storage as a data set, for an app that has none.
    snapshot: async () => dataSetFromStorage(await api.storage.local.get(null), { now: Date.now() }),
    adopt: (set, options) => adoptAppSet(set, options),
    take: takeDataChanges,
    onChanges: onDataChanges,
  },
  // The active theme's package: as stored for pages, else read.
  theme: async () => {
    const got = await api.storage.local.get(['settings', STORED_THEME]);
    const id = activeThemeId(got.settings);
    return got[STORED_THEME]?.id === id && got[STORED_THEME]?.pkg ? got[STORED_THEME].pkg : themePackage(id);
  },
});

// Where Margin acts on its own (DECISIONS.md "Nothing outside Margin's windows", 2026-12-01): only in a window Margin.app
// draws (linked or reconnecting, and not said `drawn` false: the Mac's hosted windows, Windows' overlay windows, which
// it says nothing of). In the person's own windows (`drawn` false: the Mac's rule for every window it doesn't host,
// Safari's and Mac Chrome's and Edge's alike), and in a copy not linked to the app, the browser is as it is without
// Margin: no keys, no archive or sleep, no tab moved, focused or reloaded for Margin's spaces. Read at each call (the
// tests stand in for the link's answers on `appLink`).
export const marginWindow = (windowId: number | null | undefined) => appLink.drawsWindow(windowId);
// Whether the copy's own archive and sleep passes may act on a tab in this window: one the app said it draws
// (`drawn` true), in a copy whose windows it doesn't host. Never a tab that isn't open (null), nor a window the app
// said nothing of (Windows' overlay shell, gone: every window Margin draws is hosted now), nor the person's own
// (`drawn` false: Mac Chrome's and Edge's copies, linked and not hosted, keep nothing: DECISIONS.md 2026-12-02). A
// hosted copy's items are the app's (Margin.app's library, margin-core's rules: the archive, the item windows' cap with
// `hostMayClose`): it runs neither.
export const copyKeeps = (windowId: number | null | undefined) => windowId != null && !appLink.hosts() && appLink.drawn(windowId) === true;
