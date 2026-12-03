// A copy's stored state as the collections Margin.app's import reads (importSetFrom: the app's `importSet`, asked
// once per profile, read only; margin-core library/import.rs). Pure: no browser APIs (the background calls it:
// background/handlers.ts importSet).
//
// The data set's sync with the app (its queue of changes, the app's set and changes taken in, the converter and the
// refill the Mac app's tests' stand-in copy spoke them with) went in the TS copy's retirement (steps f2 and after,
// 2026-12-02): the library is margin-core's.
//
// What isn't read: what only the running browser has (tab and window ids, which tab is open in which window, each
// window's space, the owner lease of Margin's copies), and what's this device's alone.
import { backgroundOf, normalizeState, themeIdOk } from '../state/model.ts';
import { fromStorage } from './stored.ts';
import type { State } from '../../types/margin';

// A space's background to spread into its value: `{ background }` when it reads as one, else nothing (as its theme).
const backgroundKey = (v: unknown) => { const background = backgroundOf(v); return background ? { background } : {}; };

const isWeb = (url: string) => /^(https?|file):/i.test(url ?? '');
const finite = (v: unknown, or = 0): number => (Number.isFinite(v) ? v as number : or);

// ---- the items, from the state --------------------------------------------------

/**
 * One of the import's collections from the state: { id: value } (`IMPORT_COLLECTIONS`; any other: none).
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
    default:
      return {};
  }
}
const tabValue = (t: { url: string, title?: string, favIconUrl?: string, order?: number, index?: number, lastActive?: number, active?: boolean, wasActive?: boolean }, spaceId: string) => ({ url: t.url, title: t.title ?? '', icon: /^(https?|data):/.test(t.favIconUrl ?? '') ? t.favIconUrl : '', spaceId, order: finite(t.order, finite(t.index)), lastUsed: finite(t.lastActive), selected: !!(t.active ?? t.wasActive) });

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
