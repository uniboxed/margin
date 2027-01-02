// A private Margin window (⇧⌘N): Margin's own window over private pages alone (the core's session/private_window.rs, whose
// state says so: `privateWindow`). What's different about it in the page is here: its pages drawn as tabs, what its
// buttons, menus and command bar may do, and what the page may ask the app for. The app checks each request again.

import { SHARED_SIDEBAR_WIDTH } from './theme-schema.ts';
import { TOOLBAR_KEY } from './toolbar-shown.ts';

/** What the app says of a private window: whether Margin is allowed in its browser's private windows (null: not known), and
 *  whether the line about it was put off (`notNow`). */
export type PrivateWindow = { access: boolean | null, browser: string, notNow: boolean };
type Row = {
  id: string, name?: unknown, active?: unknown, bare?: unknown, spaceId?: unknown, url?: unknown, title?: unknown, icon?: unknown,
  loading?: unknown, audible?: unknown, muted?: unknown, back?: unknown, forward?: unknown, lost?: unknown, opening?: unknown,
};
/** One Margin can steer: a page of its own, there (`opening`: not yet), and still known (`lost`: no longer). The others are only
 *  shown and closed. */
const steers = (row: Row) => row.bare === true && row.opening !== true && row.lost !== true;

export const PRIVATE_SPACE = 'private';
/** Under a private window's New Tab page (docs/PROTOCOL.md "Private windows"). */
export const KEEPS_NOTHING = 'Margin keeps nothing you open here. Files you download stay.';
/** Its answer to what it may not ask, the core's words. */
export const REFUSED = Object.freeze({ ok: false, code: 'refused', error: 'Not in a private window.' });

export function privateWindowOf(state: unknown): PrivateWindow | null {
  const said = (state as { privateWindow?: { access?: unknown, browser?: unknown, notNow?: unknown } } | null)?.privateWindow;
  if (!said || typeof said !== 'object') return null;
  return { access: typeof said.access === 'boolean' ? said.access : null, browser: typeof said.browser === 'string' ? said.browser.slice(0, 40) : '', notNow: said.notNow === true };
}
export const isPrivateWindow = (state: unknown): boolean => !!privateWindowOf(state);

/** What a browser that doesn't let Margin into its private windows keeps from them, in a private window and in Settings. */
export const LOOK_NEEDS = 'To have private pages in Margin’s own look, allow Margin in private windows.';
export const settingsOf = (browser: string) => (browser ? `Open ${browser}’s Settings` : 'Open Its Settings');
export const ACCESS_NOTICE = 'private-access';
/** Its row in Settings (`privateLook:<browser>`), under the browser private windows open in. */
export const PRIVATE_LOOK = 'privateLook:';
/** The line that says how private pages come in Margin's look, while its browser doesn't let Margin in there. */
export function accessNotice(state: unknown) {
  const said = privateWindowOf(state);
  if (said?.access !== false || said.notNow) return null;
  return {
    id: ACCESS_NOTICE, text: LOOK_NEEDS,
    actions: [{ id: 'allow', label: settingsOf(said.browser), primary: true }, { id: 'notNow', label: 'Not Now' }],
  };
}

/** A private page's number, its tab's in this window's page alone (`private-3`: 3). */
const numberOf = (id: unknown): number | null => {
  const m = typeof id === 'string' ? /^private-(\d{1,12})$/.exec(id) : null;
  return m ? Number(m[1]) : null;
};
const text = (v: unknown, most: number) => (typeof v === 'string' ? v.slice(0, most) : '');
// (Only a picture the app sent along: one at an address would be asked for by this page.)
const pictureOf = (v: unknown) => (typeof v === 'string' && v.length <= 100_000 && /^data:image\/[a-z0-9.+-]+[;,]/i.test(v) ? v : '');

// Its commands, each run as Margin's buttons run it here, whatever the list says (margin-core library/commands.rs has them).
type Front = { tab: number | null, url: string, steered: boolean, whole: string | null };
const COMMANDS: Record<string, (front: Front) => [string, unknown] | null> = {
  'new-tab': () => ['tab.new', null],
  'private-window': () => ['private.new', null],
  'new-window': () => ['window.new', null],
  'close-tab': ({ tab, whole }) => (tab != null ? ['tab.close', tab] : whole ? ['private.close', whole] : null),
  reload: ({ steered }) => (steered ? ['nav.reload', null] : null),
  'go-back': ({ steered }) => (steered ? ['nav.back', null] : null),
  'go-forward': ({ steered }) => (steered ? ['nav.forward', null] : null),
  'copy-url': ({ tab, url }) => (url ? ['tab.copyUrl', tab] : null),
  'toggle-sidebar': () => ['sidebar.toggle', null],
  'toggle-toolbar': () => ['toolbar.toggle', null],
  'full-page': () => ['window.fullscreen', null],
};
const FRONT = new Set(['close-tab', 'reload', 'go-back', 'go-forward', 'copy-url']);

/**
 * A private window's state as every part of the page reads it: its pages are open tabs of its one space (rows, keys, address
 * and command bar as any tab's; one whose window isn't there yet too, `unsteered` till it is), the browser's own whole window
 * stays a private row. Nothing else a window has is in it, whatever came. Any other window's: as it is.
 */
export function asPrivateWindow<T extends Record<string, any>>(state: T | null, windowId: number | null): T | null {
  if (!state || !isPrivateWindow(state)) return state;
  const space = (Array.isArray(state.spaces) ? state.spaces : [])[0];
  if (!space) return state;
  const tabs: Record<number, any> = {}, tabSpace: Record<number, string> = {}, whole: Row[] = [];
  const front: Front = { tab: null, url: '', steered: false, whole: null };
  let at = 0;
  for (const row of (Array.isArray(state.private) ? state.private : []) as Row[]) {
    const id = numberOf(row?.id);
    if (id == null) continue;
    if (row.bare !== true && row.opening !== true) {
      whole.push({ ...row, spaceId: space.id });
      if (row.active === true) front.whole = row.id;
      continue;
    }
    const url = /^https?:\/\//i.test(text(row.url, 8192)) ? text(row.url, 8192) : '';
    if (row.active === true) Object.assign(front, { tab: id, url, steered: steers(row) });
    tabs[id] = {
      id, windowId, index: at, order: at++, url, title: text(row.title, 500) || text(row.name, 500), favIconUrl: pictureOf(row.icon),
      active: row.active === true, private: true, lastActive: 0, ...(steers(row) ? {} : { unsteered: true }),
      ...(row.loading === true ? { loading: true } : {}), ...(row.audible === true ? { audible: true } : {}), ...(row.muted === true ? { muted: true } : {}),
    };
    tabSpace[id] = space.id;
  }
  const said = state.commands?.list;
  const list = (Array.isArray(said) ? said : []).filter((c: any) => Object.hasOwn(COMMANDS, c?.id)).map((c: any) => {
    const run = COMMANDS[c.id](front);
    return { ...c, on: !!run, run: run ? [run] : [], front: FRONT.has(c.id) };
  });
  return {
    ...state, spaces: [{ ...space, order: 0 }], activeSpaceByWindow: windowId == null ? {} : { [windowId]: space.id },
    tabs, tabSpace, private: whole, commands: { item: null, row: front.tab, list },
    pins: [], favorites: [], folders: [], splits: [], archive: [], keptTabs: {}, airTraffic: [], awayByWindow: {},
    learned: undefined, undo: undefined, addOns: undefined, history: null, search: null, apps: undefined, favicons: {},
  };
}

/** What each of its pages says of its history, for Back and Forward (page-history.ts); not known: it can, as in a normal tab.
 *  (Neither, while it loads: as it was.) */
export function privateHistory(state: any): { tabId: number, url: string, back: boolean, forward: boolean }[] {
  if (!isPrivateWindow(state)) return [];
  return ((Array.isArray(state.private) ? state.private : []) as Row[]).flatMap((row) => {
    const tabId = row?.bare === true ? numberOf(row.id) : null;
    if (tabId == null || typeof row.url !== 'string' || (row.back == null && row.forward == null && row.loading === true)) return [];
    return [{ tabId, url: row.url, back: row.back !== false, forward: row.forward !== false }];
  });
}

/**
 * What this window's page asks the app for, as the app takes it from a private window (its allow-list), null: not at all.
 * A page is named by its row's id there, not by a tab.
 */
export function privateRequest(type: string, payload: Record<string, any> | null | undefined, { windowId, rows }: { windowId: number | null, rows: unknown }): { type: string, payload: Record<string, any> } | null {
  const p = payload ?? {}, list = (Array.isArray(rows) ? rows : []) as Row[];
  const of = (tab: unknown) => (Number.isSafeInteger(tab) ? list.find((r) => numberOf(r?.id) === tab) : null) ?? null;
  const ask = (name: string, body: Record<string, any> = {}) => ({ type: name, payload: { windowId, ...body } });
  const act = (row: Row | null | undefined, what: string) => (row && steers(row) ? ask('private.act', { id: row.id, do: what }) : null);
  const words = (v: unknown, most: number) => (typeof v === 'string' && v.trim() ? v.slice(0, most) : null);
  const address = (v: unknown) => (typeof v === 'string' && v.length <= 8192 && /^https?:\/\//i.test(v) ? v : null);
  switch (type) {
    case 'activateTab': { const row = of(p.tabId); return row ? ask('private.show', { id: row.id }) : null; }
    case 'closeTab': { if (p.tabId == null) return ask('closeTab'); const row = of(p.tabId); return row ? ask('private.close', { id: row.id }) : null; }
    case 'muteTab': { const row = of(p.tabId); return act(row, row?.muted === true ? 'unmute' : 'mute'); }
    case 'goBack': case 'goForward': case 'reload': case 'stop': {
      const row = p.tabId != null ? of(p.tabId) : list.find((r) => r?.active === true);
      return act(row, type === 'goBack' ? 'back' : type === 'goForward' ? 'forward' : type);
    }
    case 'navigateTab': {
      const row = of(p.tabId), url = address(p.url), query = words(p.query, 2000);
      // (A page that can't be sent there, one not there yet: the app opens another.)
      return row && (url || query) ? ask(type, { id: row.id, ...(url ? { url } : { query }) }) : null;
    }
    // (Nothing said of where: a new page here is all it can be.)
    case 'newTab': { const url = address(p.url); return url ? ask('newTab', { url }) : null; }
    case 'search': { const query = words(p.query, 2000); return query ? ask('search', { query }) : null; }
    case 'private.open': { const url = address(p.url); return p.url == null ? ask(type) : url ? ask(type, { url }) : null; }
    case 'private.show': case 'private.close': return typeof p.id === 'string' && list.some((r) => r?.id === p.id) ? ask(type, { id: p.id }) : null;
    case 'private.dismiss': case 'private.outside': case 'private.notNow': case 'private.allow': return ask(type);
    case 'newWindow': return ask(type, { fromWindowId: windowId });
    // (A page's card, Show in Settings: a normal window's, the app's to bring.)
    case 'openLauncher': return p.settings === true ? ask(type, { settings: true }) : null;
    case 'copyUrl': { const url = address(p.url); return url ? ask(type, { url }) : null; }
    case 'updateSettings': {
      const asked = p.patch && typeof p.patch === 'object' ? p.patch : {}, patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(asked)) {
        if (k === 'sidebarPinnedOpen' && typeof v === 'boolean') patch[k] = v;
        // (Every theme's one width, theme-schema.ts.)
        else if (k === SHARED_SIDEBAR_WIDTH && Number.isFinite(v)) patch[k] = v;
        else return null;
      }
      return Object.keys(patch).length ? ask(type, { patch }) : null;
    }
    // (Its toolbar shown or hidden, in the theme it has: nothing else of a theme's.)
    case 'updateThemeSettings': {
      const patch = p.patch && typeof p.patch === 'object' ? p.patch : {}, shown = patch[TOOLBAR_KEY];
      return typeof p.themeId === 'string' && p.themeId && Object.keys(patch).length === 1 && (shown === 'shown' || shown === 'hidden')
        ? ask(type, { themeId: p.themeId, patch: { [TOOLBAR_KEY]: shown } }) : null;
    }
    default: return null;
  }
}

/** What the page may have the app do itself there (`perform`): the window's own buttons, and the cards'. */
export const PRIVATE_PERFORMS: ReadonlySet<string> = new Set([
  'window.close', 'window.minimize', 'window.fullscreen', 'copyUrl', 'sidebar.resizing', 'haptic.alignment', 'haptic.level',
  'startup.retry', 'startup.skip', 'minimized.restore', 'outside.take', 'failed.retry', 'failed.fix', 'browser.fix',
]);

// The buttons, keys and menu items that do something in a private window (ui/actions.ts). The rest are left out of what a
// theme draws there, and refused if asked for all the same.
const ACTIONS: ReadonlySet<string> = new Set([
  'tab.activate', 'tab.close', 'tab.mute', 'tab.new', 'tab.copyUrl',
  'nav.back', 'nav.forward', 'nav.reload', 'nav.stop', 'nav.reloadOrStop',
  'palette.open', 'palette.close', 'palette.run', 'palette.scope',
  'menu.open', 'menu.run', 'menu.close', 'sidebar.toggle', 'toolbar.toggle',
  'notice.run', 'notice.close', 'prompt.run', 'prompt.close', 'toast.run',
  'window.close', 'window.minimize', 'window.minimise', 'window.fullscreen', 'window.new',
  'private.new', 'private.show', 'private.close',
]);
/** `arg`: a menu's name (`menu.open`): the row in front's alone, a private window has no space's and nothing to add. */
export const privateMay = (action: string, arg?: unknown): boolean =>
  ACTIONS.has(action) && (action !== 'menu.open' || arg === 'tab');

// What the app can do that a private window has no use for (the platform's `features`), off there.
const OFF: Record<string, unknown> = {
  ask: false, briefAi: false, themeStore: false, themeChanges: false, importing: false, firstStart: false, addOns: false, pip: false,
  quickWindows: false, mediaFolders: false, easelFiles: false, newSplit: false, appSearch: false, history: false, nestedTabs: false,
  splitPanes: false, newTabHint: false, blockGestures: false, sleepTabs: false, importThemes: false, saveMemory: false, defaultBrowser: false,
};
export const privateFeatures = <T extends Record<string, unknown>>(features: T): T => Object.assign(features, OFF);
