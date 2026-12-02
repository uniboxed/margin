// A copy's stored state as the collections Margin.app's import reads (importSetFrom: the app's `importSet`, asked
// once per profile, read only; margin-core library/import.rs). Pure: no browser APIs (the background calls it:
// background/handlers.ts importSet).
//
// The data set's sync with the app (its queue of changes, the app's set and changes taken in) went in the TS copy's
// retirement, step f2: the library is margin-core's. dataSetFromStorage and stateFromDataSet stay for the Mac app's
// tests' stand-in copy (tools/app-tests/fake-extension.mts), which still speaks the old data messages.
//
// What isn't in the data set: what only the running browser has (tab and
// window ids, which tab is open in which window, each window's space, the
// owner lease of Margin's copies), and what's this device's alone (a site's
// page zoom, the sidebar's scroll, the theme package's cached copy).
import { backgroundOf, normalizeState, themeIdOk } from '../state/model.ts';
import { fromStorage } from './stored.ts';
import { DATA_FORMAT, isName, liveValues } from './data-merge.ts';
import type { State } from '../../types/margin';

// A space's background to spread into its value: `{ background }` when it reads as one, else nothing (as its theme).
const backgroundKey = (v: unknown) => { const background = backgroundOf(v); return background ? { background } : {}; };

// The collections, and for each the state keys it's made from. User themes are kept in storage under keys of their own
// (ui/theme-loader.ts) and only the converter reads them.
export const SOURCES = Object.freeze({
  spaces: ['spaces'],
  pins: ['pins'],
  folders: ['folders'],
  tabs: ['tabs', 'tabSpace', 'keptTabs'],
  archive: ['archive'],
  settings: ['settings'],
  themeSettings: ['settings'],
  siteIcons: ['favicons'],
});
// Each collection's times in storage.local, a key each, as an older build wrote them (none writes them now).
export const metaKey = (collection: string) => `dataMeta:${collection}`;

const isWeb = (url: string) => /^(https?|file):/i.test(url ?? '');
const finite = (v: unknown, or = 0): number => (Number.isFinite(v) ? v as number : or);

// ---- the items, from the state --------------------------------------------------

/**
 * One collection's items from the state: { id: value }.
 * */
export function collectionFrom(state: State, collection: string): Record<string, any> {
  switch (collection) {
    case 'spaces':
      return Object.fromEntries(state.spaces.map((s, i) => [s.id, { name: s.name ?? '', emoji: s.emoji ?? '', color: s.color ?? '', order: i, ...(themeIdOk(s.theme) ? { theme: s.theme } : {}), ...backgroundKey(s.background) }]));
    case 'pins':
      return Object.fromEntries(state.pins.map((p, i) => [p.id, { spaceId: p.spaceId, url: p.url, title: p.title ?? '', folderId: p.folderId ?? null, pos: finite(p.pos, i) }]));
    case 'folders':
      return Object.fromEntries((state.folders ?? []).map((f, i) => [f.id, { spaceId: f.spaceId, name: f.name ?? '', open: f.open !== false, pos: finite(f.pos, i) }]));
    case 'tabs': {
      // Margin's tabs, open or not (state/model.ts): an open one by its
      // Margin id, with its space; only web pages (as only they're kept).
      const out: Record<string, ReturnType<typeof tabValue>> = {};
      for (const t of Object.values(state.tabs ?? {})) {
        const spaceId = state.tabSpace?.[t.id];
        if (typeof t.mid !== 'string' || !isWeb(t.url) || typeof spaceId !== 'string') continue;
        out[t.mid] = tabValue(t, spaceId);
      }
      for (const k of Object.values(state.keptTabs ?? {})) out[k.id] = tabValue(k, k.spaceId);
      return out;
    }
    case 'archive':
      return Object.fromEntries(state.archive.map((a) => [a.id, { url: a.url, title: a.title ?? '', spaceId: a.spaceId ?? '', icon: a.favIconUrl ?? '', closedAt: finite(a.closedAt) }]));
    case 'settings':
      return Object.fromEntries(Object.entries(state.settings ?? {}).filter(([key]) => key !== 'themes'));
    case 'themeSettings':
      return { ...(state.settings?.themes ?? {}) };
    case 'siteIcons':
      return Object.fromEntries(Object.entries(state.favicons ?? {}).map(([origin, icon]) => [origin, { data: icon.data, href: icon.href ?? '', at: finite(icon.at) }]));
    default:
      return {};
  }
}
const tabValue = (t: { url: string, title?: string, favIconUrl?: string, order?: number, index?: number, lastActive?: number, active?: boolean, wasActive?: boolean }, spaceId: string) => ({ url: t.url, title: t.title ?? '', icon: /^(https?|data):/.test(t.favIconUrl ?? '') ? t.favIconUrl : '', spaceId, order: finite(t.order, finite(t.index)), lastUsed: finite(t.lastActive), selected: !!(t.active ?? t.wasActive) });

/** The user themes in storage.local (`userTheme:<id>`): { id: stored package }. */
function userThemesFrom(raw: Record<string, any>) {
  return Object.fromEntries(Object.entries(raw ?? {}).filter(([key, v]) => key.startsWith('userTheme:') && v && typeof v === 'object').map(([key, v]) => [key.slice('userTheme:'.length), v]));
}

// ---- the whole data set ------------------------------------------------------------

/**
 * The data set from the state: every item with its time (an older build's meta's; `now`
 * for one the meta doesn't have), and the meta's tombstones. User themes from
 * storage (`userThemes`: userThemesFrom), at `now`.
 */
export function dataSetFrom(state: State, { metas = {}, now = 0, userThemes = {} }: { metas?: Record<string, any>, now?: number, userThemes?: Record<string, any> } = {}) {
  const items: Record<string, any> = {};
  for (const collection of Object.keys(SOURCES)) {
    const meta = metas[collection];
    const list: Record<string, any> = {};
    for (const [id, value] of Object.entries(collectionFrom(state, collection))) list[id] = { updatedAt: meta?.items?.[id]?.[0] ?? now, value };
    for (const [id, at] of Object.entries(meta?.gone ?? {})) if (!(id in list)) list[id] = { updatedAt: at, deleted: true };
    items[collection] = list;
  }
  items.userThemes = Object.fromEntries(Object.entries(userThemes).map(([id, value]) => [id, { updatedAt: now, value }]));
  return { format: DATA_FORMAT, items };
}

/**
 * The converter (tools/app-tests/fake-extension.mts's): extension storage (all of storage.local, as `get(null)`
 * returns it) as a data set. Times from an older build's meta where storage has it, else `now`.
 */
export function dataSetFromStorage(raw: Record<string, any>, { now = 0 }: { now?: number } = {}) {
  const state = normalizeState(fromStorage(raw ?? {}));
  const metas = Object.fromEntries(Object.keys(SOURCES).map((c) => [c, raw?.[metaKey(c)] ?? null]).filter(([, m]) => m));
  return dataSetFrom(state, { metas, now, userThemes: userThemesFrom(raw) });
}

/** The collections Margin.app's import reads of a copy's set (margin-core library/import.rs `import_values`). */
export const IMPORT_COLLECTIONS = Object.freeze(['spaces', 'pins', 'folders', 'tabs', 'archive'] as const);

/**
 * A copy's set for Margin.app's import, read only (the app's `importSet`, asked once per profile: margin-core
 * library/import.rs): the state's collections the import reads, as their live values. Nothing else (no icons, no
 * settings: the app has its own), nothing written.
 */
export function importSetFrom(raw: Record<string, any>) {
  const state = normalizeState(fromStorage(raw ?? {}));
  return { values: Object.fromEntries(IMPORT_COLLECTIONS.map((c) => [c, collectionFrom(state, c)])) };
}

/**
 * The extension's state refilled from a data set (tools/app-tests/fake-extension.mts's), keeping what only the running browser has: its open tabs
 * (each keeps its browser tab; its space and place come from its Margin tab,
 * if the set has it), each window's space, the owner. Margin tabs the set has
 * that aren't open are kept tabs. A collection the set doesn't have at all
 * stays as the state has it.
 * */
export function stateFromDataSet(state: State, set: { items?: Record<string, Record<string, any>> }): State {
  const has = (c: string) => !!set?.items?.[c] && typeof set.items[c] === 'object';
  const next = { ...state };
  if (has('spaces')) {
    const spaces = Object.entries(liveValues(set, 'spaces')).sort((a, b) => finite(a[1].order) - finite(b[1].order)).map(([id, s]) => ({ id, name: s.name, emoji: s.emoji, color: s.color, ...(themeIdOk(s.theme) ? { theme: s.theme } : {}), ...backgroundKey(s.background) }));
    if (spaces.length) next.spaces = spaces;
  }
  if (has('pins')) next.pins = Object.entries(liveValues(set, 'pins')).map(([id, p]) => ({ id, spaceId: p.spaceId, url: p.url, title: p.title, ...(p.folderId ? { folderId: p.folderId } : {}), pos: finite(p.pos) }));
  if (has('folders')) next.folders = Object.entries(liveValues(set, 'folders')).map(([id, f]) => ({ id, spaceId: f.spaceId, name: f.name, open: f.open !== false, pos: finite(f.pos) }));
  if (has('archive')) next.archive = Object.entries(liveValues(set, 'archive')).sort((a, b) => finite(b[1].closedAt) - finite(a[1].closedAt)).map(([id, a]) => ({ id, url: a.url, title: a.title, spaceId: a.spaceId, favIconUrl: a.icon ?? '', closedAt: finite(a.closedAt) }));
  if (has('settings') || has('themeSettings')) {
    next.settings = { ...state.settings, ...(has('settings') ? liveValues(set, 'settings') : {}), ...(has('themeSettings') ? { themes: { ...state.settings.themes, ...liveValues(set, 'themeSettings') } } : {}) };
  }
  if (has('siteIcons')) next.favicons = liveValues(set, 'siteIcons');
  if (has('tabs')) {
    const tabs = liveValues(set, 'tabs');
    const openIds = new Set<any>();
    const records = { ...state.tabs };
    const tabSpace = { ...state.tabSpace };
    for (const r of Object.values(state.tabs)) {
      const t = typeof r.mid === 'string' ? tabs[r.mid] : null;
      if (!t) continue;
      openIds.add(r.mid);
      if (next.spaces.some((s) => s.id === t.spaceId)) tabSpace[r.id] = t.spaceId;
      if (Number.isFinite(t.order) && t.order !== r.order) records[r.id] = { ...r, order: t.order };
    }
    const keptTabs: Record<string, any> = {};
    for (const [id, t] of Object.entries(tabs)) {
      if (!isName(id) || openIds.has(id) || !next.spaces.some((s) => s.id === t.spaceId)) continue;
      const had = state.keptTabs?.[id];
      keptTabs[id] = { ...(had ?? { keptAt: finite(t.lastUsed), why: 'app' }), id, url: t.url, title: t.title ?? '', favIconUrl: t.icon ?? '', spaceId: t.spaceId, order: finite(t.order), lastActive: finite(t.lastUsed), wasActive: t.selected === true };
    }
    Object.assign(next, { tabs: records, tabSpace, keptTabs });
  }
  // A tab in a space the set took away (one open before the set came in, in
  // the copy's default space): it joins its window's space, or the first.
  if (next.spaces !== state.spaces) {
    const known = (id: string) => next.spaces.some((s) => s.id === id);
    const home = (tabId: string) => {
      const id = next.activeSpaceByWindow?.[next.tabs?.[tabId as unknown as number]?.windowId as number];
      return known(id) ? id : next.spaces[0].id;
    };
    const stray = Object.entries(next.tabSpace ?? {}).filter(([, sid]) => !known(sid));
    if (stray.length) next.tabSpace = { ...next.tabSpace, ...Object.fromEntries(stray.map(([tabId]) => [tabId, home(tabId)])) };
  }
  return next;
}
