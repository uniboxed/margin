// A page that says nothing: Safari's own warnings ("This Connection Is Not Secure") and error pages, a PDF. Margin's
// script runs in none of them, so the bar over one kept the theme's white, and Back and Forward stayed lit with nowhere to
// go. Once such a page is in an item's tab, in front, its colour is read from the copy's own picture of it, and where the
// tab can go is worked out from what it has said before. A page that does speak is never looked at.
import { PAGE_COLOR } from './hosted.ts';
import type { HistoryEnds } from '../shared/tab-history.ts';

/** How long a page gone to has to say something (its script speaks as it comes), and one looked at too soon. */
export const SILENT_AFTER_MS = [400, 1200];
const KEPT = 300;
type Tab = { id?: number, windowId?: number, url?: string, active?: boolean, incognito?: boolean };
type Spot = [number, number];
export type SilentDeps<T extends Tab> = {
  /** One of the app's items' tabs. */
  ours: (tab: T) => boolean,
  tab: (id: number) => Promise<T | null>,
  capture: (windowId: number) => Promise<string | null>,
  read: (picture: string, spot: Spot) => Promise<string | null>,
  color: (tab: T, url: string, color: string) => unknown,
  history: (tab: T, url: string, ends: HistoryEnds) => unknown,
  /** Whether a page of the tab's has said its place. */
  spokeBefore: (tabId: number) => boolean,
  now?: () => number,
  wait?: (ms: number) => Promise<unknown>,
};
/** A page's first word can come before the tab is said to be loading, by no more than this. */
const EARLY_MS = 1500;
const page = (url: string) => url.split('#')[0];
const CORNER: Spot = [0.99, 0.01];

export function createSilentPages<T extends Tab>({ ours, tab: tabNow, capture, read, color, history, spokeBefore, now = Date.now, wait = (ms) => new Promise((r) => { setTimeout(r, ms); }) }: SilentDeps<T>) {
  const tabs = new Map<number, { spoke: { url: string, at: number } | null, loads: number, look: object | null, silent: Set<string>, made: boolean }>();
  const of = (id: number) => {
    let t = tabs.get(id);
    if (!t) {
      tabs.set(id, (t = { spoke: null, loads: 0, look: null, silent: new Set(), made: false }));
      if (tabs.size > KEPT) tabs.delete(tabs.keys().next().value!);
    }
    return t;
  };
  const said = (id: number, url: string) => { const { spoke, loads } = of(id); return !!spoke && spoke.url === page(url) && spoke.at > loads - EARLY_MS; };
  async function look(id: number, url: string) {
    const t = of(id), mine = {};
    t.look = mine;
    const still = async () => {
      const is = () => t.look === mine && !said(id, url), tab = is() ? await tabNow(id).catch(() => null) : null;
      return tab && is() && tab.url === url && tab.active === true && tab.windowId != null && ours(tab) ? tab : null;
    };
    try {
      for (const ms of SILENT_AFTER_MS) {
        await wait(ms);
        const tab = await still();
        if (!tab) return;
        // (A tab made here, gone nowhere else: nowhere to go to. One that had a page before: back there is.)
        t.silent.add(page(url));
        if (spokeBefore(id) || t.silent.size > 1) history(tab, url, { back: true, forward: null });
        else if (t.made) history(tab, url, { back: false, forward: false });
        const picture = await capture(tab.windowId!).catch(() => null);
        if (!picture || !await still()) continue;
        const drawn = await read(picture, CORNER).catch(() => null);
        if (drawn && PAGE_COLOR.test(drawn)) color(tab, url, drawn);
      }
    } finally {
      if (t.look === mine) t.look = null;
    }
  }
  return {
    /** A tab made while this copy runs. */
    made(tab: T) { if (tab.id != null) of(tab.id).made = true; },
    /** A page's own word: it isn't one of these. */
    spoke(tab: T, url: unknown) {
      if (tab.id == null || typeof url !== 'string') return;
      const t = of(tab.id);
      t.spoke = { url: page(url), at: now() };
      t.look = null;
    },
    /** A tab's page is there, or the tab in front. */
    there(tab: T) {
      if (tab.id == null || tab.incognito || !tab.active || !/^https?:\/\//i.test(tab.url ?? '') || !ours(tab)) return;
      if (!said(tab.id, tab.url!)) void look(tab.id, tab.url!);
    },
    /** A tab goes somewhere, or loads its page again: what was said before was another one's. */
    loads(tabId: number) { const t = of(tabId); t.loads = now(); t.look = null; },
    removed(tabId: number) { tabs.delete(tabId); },
  };
}
